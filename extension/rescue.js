// Works around routers and networks that silently drop open connections.
//
// Twitch's low latency player downloads each 2-second piece of video while it is still being
// written. If the connection is dropped without an error, no more data arrives and the player
// freezes. New connections still work, so when a download goes silent this requests the same piece
// again, skips the bytes the player already has and carries on from there.
(() => {
  // Runs in the page and in the player's web worker, so it can't use anything outside itself.
  function install(scope) {
    const SILENCE_MS = 1000; // healthy downloads never paused for more than about 520 ms
    const MAX_RETRIES = 3; // for one piece of video
    const MAX_PER_MINUTE = 12; // for the whole player, so a bad network can't cause a flood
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
      let output; // controller of the stream the player reads
      let delivered = 0; // bytes passed to the player
      let retries = 0;
      let timer;
      let lastData = performance.now(); // when the player last got new bytes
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

      // Looks at the time of the last bytes when it fires, so chunks don't have to reset the timer.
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
                console.info(`[Twitch Stall Rescue] No data for ${seconds} s, carried on over a new connection.`);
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

  install(window);

  // The player downloads video in a worker made from a blob. Load the fix there first.
  const withFix = (url, options) => {
    if (!String(url).startsWith("blob:") || options?.type === "module") return url;
    try {
      const request = new XMLHttpRequest();
      request.open("GET", url, false); // the page may revoke the blob straight after this
      request.send();
      return URL.createObjectURL(new Blob([`(${install})(self);\n`, request.responseText], { type: "text/javascript" }));
    } catch {
      return url;
    }
  };
  window.Worker = class Worker extends window.Worker {
    constructor(url, options) {
      super(withFix(url, options), options);
    }
  };
})();
