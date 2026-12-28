// Some networks silently drop open connections. The player gets no error, so it waits for the rest of
// the video and freezes. New connections still work, so this downloads the same piece again.
(() => {
  const log = (part, message) => {
    // These colours are readable in both light and dark consoles.
    const styles = ["color: #9c5cff; font-weight: bold", "color: #808080", ""];
    console.info(`%cTwitch Stall Rescue%c ${part}%c ${message}`, ...styles);
  };

  // Runs in the page and in the player's web worker, so it can't use anything outside itself.
  function install(scope, log) {
    const SILENCE_MS = 1000; // healthy downloads never paused for more than about 520 ms
    const MAX_RETRIES = 3;
    const MAX_PER_MINUTE = 12; // so a bad network can't cause a flood of requests
    const nativeFetch = scope.fetch;
    const recentRetries = [];

    const isVideo = (input, init) => {
      try {
        const url = String(input.url ?? input);
        if (!url.includes("/v1/segment/")) return false;
        const { hostname, pathname } = new URL(url, scope.location.href);
        const method = init?.method ?? input.method ?? "GET";
        return method === "GET" && /\.(ttvnw|live-video)\.net$/.test(hostname) && pathname.startsWith("/v1/segment/");
      } catch {
        return false;
      }
    };

    const mayRetry = () => {
      const now = performance.now();
      while (recentRetries.length && now - recentRetries[0] > 60000) recentRetries.shift();
      if (recentRetries.length >= MAX_PER_MINUTE) return false;
      recentRetries.push(now);
      return true;
    };

    const fetchVideo = (input, init, signal) => new Promise((resolve, reject) => {
      const attempts = new Set();
      let output;
      let delivered = 0;
      let retries = 0;
      let timer;
      let lastData = performance.now();
      let lastActivity = lastData; // when any attempt last got bytes, new or not
      let finished = false;

      const finish = () => {
        finished = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        for (const attempt of attempts) attempt.abort();
      };
      const fail = (error) => {
        finish();
        if (output) output.error(error);
        else reject(error);
      };
      const onAbort = () => fail(signal.reason);

      // Checks the time of the last bytes when it fires, so chunks don't have to reset the timer.
      const watch = () => {
        if (retries >= MAX_RETRIES) return;
        const limit = SILENCE_MS * 2 ** retries;
        const left = limit - (performance.now() - lastActivity);
        if (left > 0) {
          timer = setTimeout(watch, left);
        } else if (mayRetry()) {
          retries++;
          lastActivity = performance.now();
          run(true);
          watch();
        } else {
          timer = setTimeout(watch, limit);
        }
      };

      // The silent request stays open during a retry. Whichever brings new data first wins.
      const run = async (isRetry) => {
        const attempt = new AbortController();
        attempts.add(attempt);
        let position = 0;
        try {
          const options = { ...init, signal: attempt.signal };
          if (isRetry) options.cache = "no-store"; // otherwise it waits for the silent request
          const response = await nativeFetch.call(scope, input, options);
          if (finished) return;
          if (!response.ok || !response.body) {
            if (isRetry || output) throw new Error(`HTTP ${response.status}`);
            attempts.delete(attempt);
            finish();
            resolve(response);
            return;
          }
          if (!output) {
            const body = new ReadableStream({ start: (c) => { output = c; }, cancel: finish });
            const { status, statusText, headers, url } = response;
            resolve(Object.defineProperty(new Response(body, { status, statusText, headers }), "url", { value: url }));
          }
          const reader = response.body.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (finished) return;
            if (done) {
              if (position < delivered) throw new Error("the new copy was shorter");
              finish();
              output.close();
              return;
            }
            lastActivity = performance.now();
            position += value.length;
            if (position <= delivered) continue;
            const newBytes = position - delivered;
            delivered = position;
            if (attempts.size > 1) {
              if (isRetry) {
                const seconds = ((lastActivity - lastData) / 1000).toFixed(1);
                log("video", `Switched to a new connection after ${seconds} s without data`);
              }
              for (const other of attempts) {
                if (other === attempt) continue;
                attempts.delete(other);
                other.abort();
              }
            }
            lastData = lastActivity;
            output.enqueue(newBytes === value.length ? value : value.slice(-newBytes));
          }
        } catch (error) {
          attempts.delete(attempt);
          if (!finished && !attempts.size) fail(error);
        }
      };

      signal?.addEventListener("abort", onAbort);
      run(false);
      watch();
    });

    scope.fetch = function fetch(input, init) {
      if (!isVideo(input, init)) return nativeFetch.call(scope, input, init);
      const signal = init?.signal ?? input.signal;
      if (signal?.aborted) return nativeFetch.call(scope, input, init);
      return fetchVideo(input, init, signal);
    };
  }

  install(window, log);

  // The player downloads video in a worker made from a blob, where content scripts can't run.
  const withFix = (url, options) => {
    if (!String(url).startsWith("blob:") || options?.type === "module") return url;
    try {
      const request = new XMLHttpRequest();
      request.open("GET", url, false); // the page may revoke the blob straight after this
      request.send();
      return URL.createObjectURL(new Blob([`(${install})(self, ${log});\n`, request.responseText], { type: "text/javascript" }));
    } catch {
      return url;
    }
  };
  window.Worker = class Worker extends window.Worker {
    constructor(url, options) {
      super(withFix(url, options), options);
    }
  };

  // Twitch itself only checks its chat connection every 5 minutes.
  const watchChat = (socket) => {
    const PING_AFTER_MS = 5000; // the longer the silence, the longer Twitch's server waits before it sends lost data again
    const ANSWER_WITHIN_MS = 10000;
    let timer;

    const waitForData = () => {
      clearTimeout(timer);
      timer = setTimeout(ping, PING_AFTER_MS);
    };
    // Sending anything makes the router let data in again, so usually nothing is lost.
    const ping = () => {
      if (socket.readyState !== WebSocket.OPEN) return;
      socket.send("PING");
      timer = setTimeout(reconnect, ANSWER_WITHIN_MS);
    };
    const reconnect = () => {
      if (socket.readyState !== WebSocket.OPEN) return;
      log("chat", "Reconnecting because the server stopped answering");
      // On a dead connection the browser's own close event comes up to a minute later, and Twitch would reconnect again.
      socket.dispatchEvent(new CloseEvent("close", { code: 1006 }));
      socket.onclose = null;
      socket.close();
    };

    socket.addEventListener("message", waitForData);
    socket.addEventListener("close", () => clearTimeout(timer));
    waitForData();
  };

  // A userscript can start after Twitch has connected to chat. This finds the connection when Twitch next uses it.
  const watched = new WeakSet();
  const { WebSocket } = window;
  const nativeSend = WebSocket.prototype.send;
  WebSocket.prototype.send = function send(data) {
    if (!watched.has(this) && /^wss:\/\/irc-ws\.chat\.twitch\.tv[:/]/.test(this.url)) {
      watched.add(this);
      watchChat(this);
    }
    return nativeSend.call(this, data);
  };
})();
