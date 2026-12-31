// ==UserScript==
// @name         Twitch Stall Rescue
// @namespace    https://github.com/Mahir007/twitch-stall-rescue
// @version      1.0.0
// @description  Gets Twitch streams and chat going again when a connection stalls.
// @author       Mahir007
// @license      MIT
// @homepageURL  https://github.com/Mahir007/twitch-stall-rescue
// @supportURL   https://github.com/Mahir007/twitch-stall-rescue/issues
// @icon         https://raw.githubusercontent.com/Mahir007/twitch-stall-rescue/main/extension/icons/128.png
// @match        https://*.twitch.tv/*
// @run-at       document-start
// @grant        none
// @inject-into  page
// @updateURL    https://raw.githubusercontent.com/Mahir007/twitch-stall-rescue/updates/twitch-stall-rescue.user.js
// @downloadURL  https://raw.githubusercontent.com/Mahir007/twitch-stall-rescue/updates/twitch-stall-rescue.user.js
// ==/UserScript==

// Some networks silently drop open connections. The player gets no error, so it waits for the rest of
// the video and freezes. New connections still work, so this downloads the same piece again.
(() => {
  const log = (part, message) => {
    // These colours are readable in both light and dark consoles.
    const styles = ["color: #9c5cff; font-weight: bold", "color: #808080", ""];
    console.info(`%cTwitch Stall Rescue%c ${part}%c ${message}`, ...styles);
  };

  // The player downloads video in a web worker, where content scripts can't run. This function is
  // copied into the worker as text, so it can't use anything outside itself.
  function rescueVideo(log) {
    const VIDEO = /^https:\/\/[\w.-]+\.(ttvnw|live-video)\.net(:\d+)?\/(\w+\/)?v1\/(segment|playlist)\//;
    const SILENCE_MS = 1000; // healthy downloads never paused for more than about 900 ms
    const PLAYLIST_SILENCE_MS = 3000; // on a slow connection, playlists often wait over 1 s behind video
    const MAX_RETRIES = 3;
    const MAX_PER_MINUTE = 12; // so a bad network can't cause a flood of requests
    const nativeFetch = self.fetch;
    const recentRetries = [];

    const mayRetry = () => {
      const now = performance.now();
      while (recentRetries.length && now - recentRetries[0] > 60000) recentRetries.shift();
      if (recentRetries.length >= MAX_PER_MINUTE) return false;
      recentRetries.push(now);
      return true;
    };

    const fetchVideo = (input, init, signal) => new Promise((resolve, reject) => {
      const isPlaylist = String(input.url ?? input).includes("/v1/playlist/");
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
        // The next copy of a playlist can be a newer one, which doesn't continue the first.
        if (retries >= MAX_RETRIES || (isPlaylist && delivered)) return;
        const left = (isPlaylist ? PLAYLIST_SILENCE_MS : SILENCE_MS) - (performance.now() - lastActivity);
        if (left > 0) {
          timer = setTimeout(watch, left);
        } else if (mayRetry()) {
          retries++;
          lastActivity = performance.now();
          run(true);
          watch();
        } else {
          timer = setTimeout(watch, SILENCE_MS);
        }
      };

      // The silent request stays open during a retry. Whichever brings new data first wins.
      const run = async (isRetry) => {
        const attempt = new AbortController();
        attempts.add(attempt);
        let isNew = isRetry;
        let position = 0;
        try {
          const options = { ...init, signal: attempt.signal };
          if (isRetry) options.cache = "no-store"; // otherwise it waits for the silent request
          const response = await nativeFetch(input, options);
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
            resolve(Object.defineProperty(new Response(body, response), "url", { value: response.url }));
          }
          const reader = response.body.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (attempt.signal.aborted) return; // data can still arrive after another request has won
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
            if (isNew) {
              isNew = false;
              const seconds = ((lastActivity - lastData) / 1000).toFixed(1);
              log("video", `Continued with a new request after ${seconds} s without data`);
            }
            for (const other of attempts) {
              if (other === attempt) continue;
              attempts.delete(other);
              other.abort();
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

    self.fetch = function fetch(input, init) {
      const method = init?.method ?? input?.method ?? "GET";
      const signal = init?.signal ?? input?.signal;
      if (method !== "GET" || !VIDEO.test(input?.url ?? input) || signal?.aborted) return nativeFetch(input, init);
      return fetchVideo(input, init, signal);
    };
  }

  const withFix = (url, options) => {
    if (!String(url).startsWith("blob:") || options?.type === "module") return url;
    try {
      const request = new XMLHttpRequest();
      request.open("GET", url, false); // the page may revoke the blob straight after this
      request.send();
      return URL.createObjectURL(new Blob([`(${rescueVideo})(${log});\n`, request.responseText], { type: "text/javascript" }));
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
