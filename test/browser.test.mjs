import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import https from "node:https";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { startBrowser } from "./browsers.mjs";

// A folder, an .xpi for Firefox, or "installed" if the browser already has the extension.
const { EXTENSION = fileURLToPath(new URL("../extension", import.meta.url)) } = process.env;
const extension = EXTENSION === "installed" ? undefined : resolve(EXTENSION);
const SIZE = 400_000;
const requests = {};
let server, port;

// Like Twitch's player: a worker from a blob that is revoked straight away.
const PAGE = `<!doctype html><script>
  const code = "onmessage = async ({ data }) => {" +
    "const body = await (await fetch(data)).arrayBuffer();" +
    "postMessage([body.byteLength, new Uint8Array(body).every((byte, i) => byte === i % 251)]) }";
  const url = URL.createObjectURL(new Blob([code]));
  const worker = new Worker(url);
  URL.revokeObjectURL(url);
  window.download = (piece) => new Promise((resolve) => {
    worker.onmessage = ({ data }) => resolve(data);
    worker.postMessage("https://video.ttvnw.net:" + location.port + "/v1/segment/" + piece);
  });
</script>`;

function certificate() {
  const folder = mkdtempSync(join(tmpdir(), "stall-rescue-cert-"));
  try {
    const [key, cert] = [join(folder, "key.pem"), join(folder, "cert.pem")];
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2",
      "-subj", "/CN=twitch.tv", "-keyout", key, "-out", cert], { stdio: "ignore" });
    return { key: readFileSync(key), cert: readFileSync(cert) };
  } finally {
    rmSync(folder, { recursive: true });
  }
}

before(async () => {
  const data = Uint8Array.from({ length: SIZE }, (_, i) => i % 251);
  server = https.createServer(certificate(), (request, response) => {
    if (!request.url.startsWith("/v1/segment/")) {
      const script = () => `<script>${readFileSync(join(extension, "rescue.js"), "utf8")}</script>`;
      const pages = { "/": () => PAGE, "/script": () => PAGE.replace("<script>", () => `${script()}<script>`) };
      return response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(pages[request.url]?.());
    }
    const piece = request.url.split("/").pop();
    requests[piece] = (requests[piece] ?? 0) + 1;
    response.writeHead(200, { "access-control-allow-origin": "*" });
    if (piece.startsWith("silent") && requests[piece] === 1) response.write(data.subarray(0, SIZE / 2));
    else response.end(data);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  port = server.address().port;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

it("has the expected version", { skip: !process.env.VERSION }, () => {
  assert.equal(JSON.parse(readFileSync(join(extension, "manifest.json"))).version_name, process.env.VERSION);
});

describe("in a browser", { concurrency: true }, () => {
  const chromium = { args: ["--ignore-certificate-errors", "--host-resolver-rules=MAP * 127.0.0.1"] };
  const browsers = {
    chrome: chromium,
    edge: chromium,
    firefox: { prefs: { "network.dns.forceResolve": "127.0.0.1" } },
    // Safari's driver can't give an extension permission to run on a site, so the page has the script itself.
    safari: { page: "script" },
  };
  for (const [name, { args, prefs, page = "" }] of Object.entries(browsers)) {
    const path = process.env[name.toUpperCase()];
    it(name, { skip: !path && `${name.toUpperCase()} isn't set`, timeout: 180_000 }, async ({ signal }) => {
      const browser = await startBrowser({ path, extension, args, prefs });
      signal.addEventListener("abort", browser.close);
      try {
        // An installed extension can start later than the first page.
        do {
          await browser.open(`https://www.twitch.tv:${port}/${page}`);
          while (!(await browser.evaluate("typeof window.download === 'function'").catch(() => false))) await sleep(100);
        } while (await browser.evaluate("/native code/.test(Worker)"));
        assert.deepEqual(await browser.evaluate(`download("healthy-${name}")`), [SIZE, true]);
        assert.equal(requests[`healthy-${name}`], 1);
        assert.deepEqual(await browser.evaluate(`download("silent-${name}")`), [SIZE, true]);
        assert.equal(requests[`silent-${name}`], 2);
      } finally {
        await browser.close();
      }
    });
  }
});
