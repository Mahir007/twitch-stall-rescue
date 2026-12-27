// Starts Chrome (or Edge) and Firefox with a temporary profile, or Safari with an automation session, and an extension.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const temporaryProfile = () => mkdtempSync(join(tmpdir(), "stall-rescue-"));
const removeProfile = (path) => {
  try {
    rmSync(path, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch (error) {
    console.warn(`Couldn't remove ${path}: ${error.message}`);
  }
};

// Matches replies to requests by id. Both browsers use the same message format for that.
function connection(write) {
  const pending = new Map();
  let nextId = 0;
  return {
    send: (method, params = {}, extra = {}) =>
      new Promise((resolve, reject) => {
        const id = ++nextId;
        pending.set(id, { resolve, reject });
        write(JSON.stringify({ id, method, params, ...extra }));
      }),
    receive(text) {
      const message = JSON.parse(text);
      const request = pending.get(message.id);
      if (!request) return;
      pending.delete(message.id);
      if (message.error) request.reject(new Error(message.message ?? message.error.message));
      else request.resolve(message.result);
    },
    fail(error) {
      for (const { reject } of pending.values()) reject(error);
      pending.clear();
    },
  };
}

async function startChrome({ path, extension, args, headless }) {
  const profile = temporaryProfile();
  const child = spawn(path, [
    `--user-data-dir=${profile}`, "--remote-debugging-pipe", "--enable-unsafe-extension-debugging",
    "--no-first-run", "--no-default-browser-check", "--disable-sync", "--mute-audio",
    "--autoplay-policy=no-user-gesture-required", "--disable-backgrounding-occluded-windows",
    ...(headless ? ["--headless=new"] : []), ...args, "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
  let output = "";
  child.stderr.setEncoding("utf8").on("data", (data) => { output = (output + data).slice(-3000); });
  child.stdio[3].on("error", () => {}); // the exit event says why
  const exited = new Promise((resolve) => child.once("exit", resolve));
  const { send, receive, fail } = connection((text) => child.stdio[3].write(`${text}\0`));
  child.once("error", fail);
  child.once("exit", (code, killedBy) => fail(new Error(`The browser closed (${killedBy ?? code}): ${output}`)));
  let rest = "";
  child.stdio[4].setEncoding("utf8").on("data", (data) => {
    const messages = (rest + data).split("\0");
    rest = messages.pop();
    messages.forEach(receive);
  });
  if (extension) await send("Extensions.loadUnpacked", { path: extension });
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  return {
    open: (url) => send("Page.navigate", { url }, { sessionId }),
    async evaluate(expression) {
      const options = { expression, awaitPromise: true, returnByValue: true };
      const { result, exceptionDetails } = await send("Runtime.evaluate", options, { sessionId });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    async close() {
      send("Browser.close").catch(() => {});
      await exited;
      removeProfile(profile);
    },
  };
}

async function startFirefox({ path, extension, args, headless, prefs = {} }) {
  const profile = temporaryProfile();
  const allPrefs = {
    "media.autoplay.default": 0, "media.volume_scale": "0.0", "datareporting.policy.dataSubmissionEnabled": false,
    "app.update.auto": false, "browser.shell.checkDefaultBrowser": false, "browser.startup.windowsLaunchOnLogin.enabled": false, ...prefs,
  };
  writeFileSync(join(profile, "user.js"),
    Object.entries(allPrefs).map(([name, value]) => `user_pref(${JSON.stringify(name)}, ${JSON.stringify(value)});\n`).join(""));
  const child = spawn(path, [
    "-no-remote", "-profile", profile, "--remote-debugging-port", "0", ...(headless ? ["-headless"] : []), ...args,
  ], { stdio: ["ignore", "ignore", "pipe"] });
  const exited = new Promise((resolve) => child.once("exit", resolve));
  const address = await new Promise((resolve, reject) => {
    let output = "";
    child.once("error", reject);
    child.once("exit", () => reject(new Error(`Firefox closed: ${output}`)));
    child.stderr.setEncoding("utf8").on("data", (data) => {
      output += data;
      const match = /WebDriver BiDi listening on (ws:\S+)/.exec(output);
      if (match) resolve(match[1]);
    });
  });
  const socket = new WebSocket(`${address}/session`);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const { send, receive, fail } = connection((text) => socket.send(text));
  socket.onmessage = ({ data }) => receive(data);
  child.once("exit", () => fail(new Error("The browser closed")));
  await send("session.new", { capabilities: { alwaysMatch: { acceptInsecureCerts: true } } });
  if (extension) {
    const type = extension.endsWith(".xpi") ? "archivePath" : "path";
    await send("webExtension.install", { extensionData: { type, path: extension } });
  }
  let context;
  while (!context) { // null while the first tab is still starting
    const { contexts } = await send("browsingContext.getTree");
    context = contexts[0]?.context;
    if (!context) await sleep(100);
  }
  return {
    open: (url) => send("browsingContext.navigate", { context, url, wait: "none" }),
    async evaluate(expression) {
      const options = { expression: `(async () => JSON.stringify(await (${expression})))()`, target: { context }, awaitPromise: true };
      const { result, exceptionDetails } = await send("script.evaluate", options);
      if (exceptionDetails) throw new Error(exceptionDetails.text);
      return result.value === undefined ? undefined : JSON.parse(result.value);
    },
    async close() {
      send("browser.close").catch(() => {});
      await exited;
      removeProfile(profile);
    },
  };
}

// Safari can't be headless, and its driver only works in the session of the user logged in to the desktop.
async function startSafari({ path, extension }) {
  const port = await new Promise((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
  const child = spawn(path, ["-p", port], { stdio: "ignore" });
  const exited = new Promise((resolve) => child.once("exit", resolve));
  const failed = new Promise((_, reject) => child.once("error", reject));
  failed.catch(() => {});
  const request = async (method, command, body) => {
    const response = await fetch(`http://localhost:${port}${command}`, {
      method, signal: AbortSignal.timeout(60_000), body: body && JSON.stringify(body), headers: { "content-type": "application/json" },
    });
    const { value } = await response.json();
    if (!response.ok) throw new Error(`${value.error}: ${value.message}`);
    return value;
  };
  const ready = async () => {
    while (!(await request("GET", "/status").catch(() => {}))?.ready) await sleep(100);
  };
  let session;
  const send = (command, body) => request("POST", `${session}${command}`, body);
  const close = async () => {
    if (session) await request("DELETE", session).catch(() => {});
    child.kill();
    await exited;
  };
  await Promise.race([ready(), failed]);
  try {
    const capabilities = { alwaysMatch: { browserName: "safari", acceptInsecureCerts: true } };
    session = `/session/${(await request("POST", "/session", { capabilities })).sessionId}`;
    if (extension) await send("/webextension", { type: "path", path: extension });
  } catch (error) {
    await close();
    throw error;
  }
  return {
    open: (url) => send("/url", { url }),
    evaluate: (expression) => send("/execute/sync", { script: `return ${expression}`, args: [] }), // waits for promises
    close,
  };
}

export const startBrowser = ({ args = [], headless = true, ...options }) => {
  const start = /firefox/i.test(options.path) ? startFirefox : /safaridriver/i.test(options.path) ? startSafari : startChrome;
  return start({ args, headless, ...options });
};
