import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { userscript } from "../scripts/userscript.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");

it("puts the metadata the managers need above the extension's script", () => {
  const manifest = JSON.parse(read("extension/manifest.json"));
  const code = read("extension/rescue.js");
  const script = userscript({ manifest, version: "1.2.0-beta.1+abc1234", code });
  const [, header, rest] = /^\/\/ ==UserScript==\n((?:\/\/ @.+\n)+)\/\/ ==\/UserScript==\n\n([^]+)$/.exec(script);
  assert.equal(rest, code);
  const metadata = header.trim().split("\n").map((line) => /^\/\/ @(\S+) +(.+)$/.exec(line).slice(1));
  const values = (key) => metadata.filter(([name]) => name === key).map(([, value]) => value);
  assert.deepEqual(values("name"), ["Twitch Stall Rescue"]);
  assert.deepEqual(values("version"), ["1.2.0-beta.1+abc1234"]);
  assert.deepEqual(values("match"), manifest.content_scripts[0].matches);
  assert.deepEqual(values("run-at"), ["document-start"]);
  assert.deepEqual(values("grant"), ["none"]);
  assert.deepEqual(values("inject-into"), ["page"]);
  const latest = "https://raw.githubusercontent.com/Mahir007/twitch-stall-rescue/userscript/twitch-stall-rescue.user.js";
  assert.deepEqual([...values("updateURL"), ...values("downloadURL")], [latest, latest]);
});
