import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";

it("points Firefox to the release's xpi", () => {
  const folder = mkdtempSync(join(tmpdir(), "stall-rescue-updates-"));
  try {
    const xpi = join(folder, "project.xpi");
    writeFileSync(xpi, "abc");
    const script = fileURLToPath(new URL("../scripts/updates.mjs", import.meta.url));
    const { addons } = JSON.parse(execFileSync(process.execPath, [script, "v1.2.0", "someone/project", xpi]));
    const { gecko } = JSON.parse(readFileSync(new URL("../extension/manifest.json", import.meta.url))).browser_specific_settings;
    assert.deepEqual(addons, {
      [gecko.id]: {
        updates: [{
          version: "1.2.0",
          update_link: "https://github.com/someone/project/releases/download/v1.2.0/project.xpi",
          update_hash: "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
          applications: { gecko: { strict_min_version: gecko.strict_min_version } },
        }],
      },
    });
  } finally {
    rmSync(folder, { recursive: true });
  }
});
