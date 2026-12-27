import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { packCrx, readCrx } from "../scripts/crx.mjs";

it("points browsers to the release's xpi and crx", () => {
  const folder = mkdtempSync(join(tmpdir(), "stall-rescue-updates-"));
  try {
    const crx = packCrx(Buffer.from("zip"), generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey);
    writeFileSync(join(folder, "twitch-stall-rescue.xpi"), "abc");
    writeFileSync(join(folder, "twitch-stall-rescue.crx"), crx);
    execFileSync(process.execPath, [fileURLToPath(new URL("../scripts/updates.mjs", import.meta.url)), "v1.2.0", "someone/project", folder]);

    const manifest = JSON.parse(readFileSync(new URL("../extension/manifest.json", import.meta.url)));
    const { gecko } = manifest.browser_specific_settings;
    const release = "https://github.com/someone/project/releases/download/v1.2.0";
    assert.deepEqual(JSON.parse(readFileSync(join(folder, "updates.json"))).addons, {
      [gecko.id]: {
        updates: [{
          version: "1.2.0",
          update_link: `${release}/twitch-stall-rescue.xpi`,
          update_hash: "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
          applications: { gecko: { strict_min_version: gecko.strict_min_version } },
        }],
      },
    });
    const xml = readFileSync(join(folder, "updates.xml"), "utf8");
    const attributes = Object.fromEntries([...xml.matchAll(/(appid|codebase|version|prodversionmin)="([^"]+)"/g)].slice(1).map(([, key, value]) => [key, value]));
    assert.deepEqual(attributes, {
      appid: readCrx(crx).id,
      codebase: `${release}/twitch-stall-rescue.crx`,
      version: "1.2.0",
      prodversionmin: manifest.minimum_chrome_version,
    });
  } finally {
    rmSync(folder, { recursive: true });
  }
});
