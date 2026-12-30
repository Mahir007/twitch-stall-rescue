import assert from "node:assert/strict";
import { randomBytes, randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import http from "node:http";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import vm from "node:vm";

const SCRIPT = readFileSync(process.env.RESCUE_JS ?? new URL("../extension/rescue.js", import.meta.url), "utf8");
const DATA = randomBytes(400_000);
const requests = {};
const pieces = {};
let port;

const server = http.createServer(async (request, response) => {
  const piece = request.url.split("/").pop();
  const seen = (requests[piece] ??= { count: 0, open: 0, cacheControl: [] });
  seen.count++;
  seen.open++;
  seen.cacheControl.push(request.headers["cache-control"]);
  response.on("close", () => seen.open--);
  const send = async (from, to, step = 20_000, pause = 10) => {
    if (!response.headersSent) response.writeHead(200, { "x-test": "yes" });
    for (let i = from; i < to && !response.destroyed; i += step) {
      response.write(DATA.subarray(i, Math.min(to, i + step)));
      await sleep(pause);
    }
  };
  await pieces[piece](seen.count, response, send);
});

const toServer = (input, init) => fetch(String(input.url ?? input).replace("https://a.hls.ttvnw.net", `http://127.0.0.1:${port}`), init);

function player({ fetch = toServer } = {}) {
  const logs = [];
  const window = {
    Worker: class { constructor(url) { this.url = url; } },
    WebSocket: class extends EventTarget {
      static OPEN = 1;
      readyState = 1;
      sent = [];
      constructor(url) {
        super();
        this.url = url;
      }
      send(data) { this.sent.push(data); }
      close() { this.readyState = 2; }
      receive(data) { this.dispatchEvent(new MessageEvent("message", { data })); }
      set onclose(listener) {
        this.removeEventListener("close", this.closeListener);
        this.addEventListener("close", this.closeListener = listener);
      }
    },
  };
  const shared = { Response, ReadableStream, AbortController, setTimeout, clearTimeout, performance, console: { info: (text) => logs.push(text) } };
  vm.runInNewContext(SCRIPT, {
    ...shared, window, CloseEvent,
    XMLHttpRequest: class { open() {} send() { this.responseText = "self.ranTwitchsCode = true;"; } },
    Blob: class { constructor(parts) { this.code = parts.join(""); } },
    URL: { createObjectURL: ({ code }) => code },
  });
  const worker = { fetch };
  vm.runInNewContext(new window.Worker("blob:https://www.twitch.tv/1").url, { ...shared, self: worker });
  const get = async (piece, behaviour, init, kind = "segment") => {
    pieces[piece] = behaviour;
    const response = await worker.fetch(`https://a.hls.ttvnw.net/v1/${kind}/${piece}`, init);
    return { response, body: Buffer.from(await response.arrayBuffer()) };
  };
  return { window, worker, logs, get };
}
const assertWhole = (body) => assert.ok(body.equals(DATA), `got ${body.length} bytes that differ from the original`);
const whole = async (response, send) => { await send(0, DATA.length); response.end(); };
const silentAfter = (bytes) => async (n, response, send) => (n === 1 ? send(0, bytes) : whole(response, send));

describe("rescue.js", { concurrency: true }, () => {
  before(async () => {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = server.address().port;
  });
  after(() => {
    server.closeAllConnections();
    server.close();
  });

  it("leaves a healthy download alone", async () => {
    const { get, logs } = player();
    const { response, body } = await get("healthy", (n, response, send) => whole(response, send));
    assertWhole(body);
    assert.equal(requests.healthy.count, 1);
    assert.equal(response.headers.get("x-test"), "yes");
    assert.match(response.url, /segment\/healthy$/);
    assert.deepEqual(logs, []);
  });

  it("finishes a download that goes silent half way", async () => {
    const { get, logs } = player();
    const { body } = await get("half", silentAfter(150_000));
    assertWhole(body);
    assert.equal(requests.half.count, 2);
    assert.match(requests.half.cacheControl[1], /no-cache/);
    assert.equal(logs.length, 1);
    await sleep(100);
    assert.equal(requests.half.open, 0);
  });

  it("finishes a download that never answers", async () => {
    const { get } = player();
    const { body } = await get("unanswered", (n, response, send) => (n === 1 ? undefined : whole(response, send)));
    assertWhole(body);
    assert.equal(requests.unanswered.count, 2);
  });

  it("copes with the retry going silent too", async () => {
    const { get } = player();
    const { body } = await get("twice", (n, response, send) => (n < 3 ? send(0, n * 100_000) : whole(response, send)));
    assertWhole(body);
    assert.equal(requests.twice.count, 3);
  });

  it("carries on when the first request wakes up during a retry", async () => {
    const { get } = player();
    const { body } = await get("wakes", async (n, response, send) => {
      await send(0, 150_000);
      if (n > 1) return;
      await sleep(1200);
      await send(150_000, DATA.length);
      response.end();
    });
    assertWhole(body);
  });

  it("ignores data that a closed request had already received", async () => {
    const streams = [];
    const fetch = async (input, { signal }) => {
      const body = new ReadableStream({
        start(controller) {
          streams.push({ controller, signal });
          signal.addEventListener("abort", () => controller.error(signal.reason));
        },
      });
      return new Response(body);
    };
    const { worker, logs } = player({ fetch });
    const response = await worker.fetch("https://a.hls.ttvnw.net/v1/segment/together");
    const body = response.arrayBuffer();
    body.catch(() => {});
    streams[0].controller.enqueue(DATA.subarray(0, 1000));
    while (streams.length < 2) await sleep(10);
    await sleep(10);
    streams[0].controller.enqueue(DATA.subarray(1000, 2000));
    streams[1].controller.enqueue(DATA.subarray(0, 3000));
    await sleep(10);
    assert.deepEqual(streams.map(({ signal }) => signal.aborted), [false, true]);
    streams[0].controller.enqueue(DATA.subarray(2000));
    streams[0].controller.close();
    assertWhole(Buffer.from(await body));
    assert.deepEqual(logs, []);
  });

  it("waits for the first request when the retry is refused or cut short", async () => {
    const { get } = player();
    const { body } = await get("refused", async (n, response, send) => {
      if (n === 2) return response.writeHead(404).end();
      if (n === 3) { await send(0, 1000); return response.end(); }
      await send(0, 150_000);
      await sleep(2500);
      await send(150_000, DATA.length);
      response.end();
    });
    assertWhole(body);
    assert.equal(requests.refused.count, 3);
  });

  it("carries on with the retry when the first request is reset", async () => {
    const { get, logs } = player();
    const { body } = await get("resetlate", async (n, response, send) => {
      await send(0, 100_000);
      await sleep(n === 1 ? 1300 : 700);
      if (n === 1) return response.destroy();
      await send(100_000, DATA.length);
      response.end();
    });
    assertWhole(body);
    assert.equal(requests.resetlate.count, 2);
    assert.equal(logs.length, 1);
  });

  it("ignores a late error from the first request", async () => {
    const { get } = player();
    const { body } = await get("late", async (n, response, send) => {
      if (n === 1) { await sleep(1300); return response.writeHead(404).end(); }
      response.writeHead(200).flushHeaders();
      await sleep(700);
      await whole(response, send);
    });
    assertWhole(body);
  });

  it("doesn't start another retry while a slow one is catching up", async () => {
    const { get } = player();
    const { body } = await get("slow", async (n, response, send) => {
      if (n === 1) return send(0, 300_000);
      await send(0, DATA.length, 10_000, 100); // passes what the player has after 3 s
      response.end();
    });
    assertWhole(body);
    assert.equal(requests.slow.count, 2);
  });

  it("passes server errors on", async () => {
    const { get } = player();
    const { response, body } = await get("error", (n, response) => response.writeHead(404).end("gone"));
    assert.equal(response.status, 404);
    assert.equal(String(body), "gone");
    assert.equal(requests.error.count, 1);
  });

  it("passes a reset connection on", async () => {
    const { get } = player();
    await assert.rejects(get("reset", async (n, response, send) => {
      await send(0, 100_000);
      response.destroy();
    }), TypeError);
    assert.equal(requests.reset.count, 1);
  });

  it("stops after three retries, and closes everything when the player gives up", async () => {
    const { get } = player();
    await assert.rejects(get("dead", (n, response, send) => send(0, 1000), { signal: AbortSignal.timeout(4500) }), { name: "TimeoutError" });
    assert.equal(requests.dead.count, 4);
    await sleep(300);
    assert.deepEqual([requests.dead.count, requests.dead.open], [4, 0]);
  });

  it("asks for a silent playlist again", async () => {
    const { get } = player();
    const { body } = await get("playlist", (n, response, send) => (n === 1 ? undefined : whole(response, send)), {}, "playlist");
    assertWhole(body);
    assert.equal(requests.playlist.count, 2);
  });

  it("gives a playlist more time than a segment", async () => {
    const { get } = player();
    await get("slowplaylist", async (n, response, send) => { await sleep(1800); await whole(response, send); }, {}, "playlist");
    assert.equal(requests.slowplaylist.count, 1);
  });

  it("doesn't join two copies of a playlist", async () => {
    const { get } = player();
    const signal = AbortSignal.timeout(4000);
    await assert.rejects(get("halfplaylist", (n, response, send) => send(0, 1000), { signal }, "playlist"), { name: "TimeoutError" });
    assert.equal(requests.halfplaylist.count, 1);
  });

  it("doesn't retry after the player cancels", async () => {
    const { worker, get } = player();
    await assert.rejects(get("aborted", silentAfter(1000), { signal: AbortSignal.timeout(800) }), { name: "TimeoutError" });
    pieces.cancelled = silentAfter(1000);
    const response = await worker.fetch("https://a.hls.ttvnw.net/v1/segment/cancelled");
    const reader = response.body.getReader();
    await reader.read();
    await reader.cancel();
    await sleep(1500);
    for (const piece of ["aborted", "cancelled"]) assert.deepEqual([requests[piece].count, requests[piece].open], [1, 0], piece);
  });

  it("sends at most 12 retries a minute", async () => {
    const { get } = player();
    const signal = AbortSignal.timeout(6000);
    const all = Array.from({ length: 40 }, (_, i) => get(`flood${i}`, (n, response, send) => send(0, 1000), { signal }));
    await Promise.allSettled(all);
    const total = Object.keys(requests).filter((piece) => piece.startsWith("flood")).reduce((sum, piece) => sum + requests[piece].count, 0);
    assert.equal(total, 52);
  });

  it("gives back the same bytes with random cuts and chunk sizes", async () => {
    await Promise.all(Array.from({ length: 60 }, async (_, i) => {
      const { get } = player();
      const { body } = await get(`random${i}`, async (n, response, send) => {
        const step = randomInt(500, 60_000);
        if (n < 3 && Math.random() < 0.8) return send(0, randomInt(DATA.length), step, 1);
        await send(0, DATA.length, step, 1);
        response.end();
      });
      assertWhole(body);
    }));
  });

  it("only touches Twitch video", async () => {
    const calls = [];
    const { window, worker } = player({ fetch: (...args) => { calls.push(args); return "untouched"; } });
    assert.equal(worker.ranTwitchsCode, true);
    const videos = [
      "https://a.hls.ttvnw.net/v1/segment/x",
      "https://a.j.cloudfront.hls.ttvnw.net/s1/v1/segment/x?dna=y",
      "https://euw11.playlist.ttvnw.net/v1/playlist/x.m3u8",
      new URL("https://a.hls.live-video.net/v1/segment/x"),
      new Request("https://a.hls.ttvnw.net/v1/segment/x"),
    ];
    for (const video of videos) {
      await worker.fetch(video);
      assert.ok(calls.pop()[1].signal, String(video.url ?? video));
    }
    const others = [
      ["https://gql.twitch.tv/gql", { method: "POST" }],
      ["https://usher.ttvnw.net/api/v2/channel/hls/x.m3u8"],
      ["https://a.hls.live-video.net/v1/segment/x", { method: "POST" }], // the player's telemetry
      [new Request("https://a.hls.live-video.net/v1/segment/x", { method: "POST" })],
      ["https://example.com/v1/segment/x"],
      ["https://evilttvnw.net/v1/segment/x"],
      ["https://a.ttvnw.net.example.com/v1/segment/x"],
      ["https://example.com/?https://a.hls.ttvnw.net/v1/segment/x"],
      ["/relative"], [undefined], [null], ["https://["],
    ];
    for (const args of others) assert.equal(worker.fetch(...args), "untouched");
    assert.equal(calls.length, others.length);
    for (const url of ["https://www.twitch.tv/worker.js", new URL("https://www.twitch.tv/worker.js")]) assert.equal(new window.Worker(url).url, url);
    assert.equal(new window.Worker("blob:x", { type: "module" }).url, "blob:x");
  });
});

describe("chat in rescue.js", () => {
  const connect = (context, url = "wss://irc-ws.chat.twitch.tv/") => {
    context.mock.timers.enable({ apis: ["setTimeout"] });
    const { window, logs } = player();
    const socket = new window.WebSocket(url);
    const events = [];
    socket.addEventListener("message", ({ data }) => events.push(data));
    socket.onclose = ({ code }) => events.push(code);
    socket.send("JOIN");
    return { socket, events, logs, wait: (ms) => context.mock.timers.tick(ms) };
  };

  it("sends a ping after 5 seconds without data", (context) => {
    const { socket, events, logs, wait } = connect(context);
    wait(4999);
    assert.deepEqual(socket.sent, ["JOIN"]);
    wait(1);
    assert.deepEqual(socket.sent, ["JOIN", "PING"]);
    wait(9999);
    socket.receive("PONG");
    wait(4999);
    assert.deepEqual(socket.sent, ["JOIN", "PING"]);
    wait(1);
    assert.deepEqual(socket.sent, ["JOIN", "PING", "PING"]);
    assert.deepEqual([events, logs], [["PONG"], []]);
  });

  it("doesn't ping while messages arrive", (context) => {
    const { socket, wait } = connect(context);
    for (let i = 0; i < 20; i++) {
      wait(4900);
      socket.receive("message");
    }
    assert.deepEqual(socket.sent, ["JOIN"]);
  });

  it("makes Twitch reconnect once when no answer comes", (context) => {
    const { socket, events, logs, wait } = connect(context);
    wait(5000);
    wait(9999);
    assert.deepEqual(events, []);
    wait(1);
    assert.deepEqual(events, [1006]);
    assert.equal(socket.readyState, 2);
    assert.equal(logs.length, 1);
    socket.dispatchEvent(new CloseEvent("close", { code: 1006 })); // the browser's own
    wait(60_000);
    assert.deepEqual([socket.sent, events], [["JOIN", "PING"], [1006]]);
  });

  it("stops when Twitch closes the connection", (context) => {
    for (const before of [1000, 5000]) {
      const { socket, events, wait } = connect(context);
      wait(before);
      socket.close();
      const sent = socket.sent.length;
      wait(60_000);
      assert.deepEqual([socket.sent.length, events], [sent, []]);
      context.mock.timers.reset();
    }
  });

  it("leaves other connections alone", (context) => {
    for (const url of ["wss://hermes.twitch.tv/v1", "wss://irc-ws.chat.twitch.tv.example.com/", "wss://example.com/?wss://irc-ws.chat.twitch.tv/"]) {
      const { socket, wait } = connect(context, url);
      wait(60_000);
      assert.deepEqual([socket.sent, socket.readyState], [["JOIN"], 1]);
      context.mock.timers.reset();
    }
  });
});
