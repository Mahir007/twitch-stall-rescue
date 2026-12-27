// Prints the file Firefox reads to find updates: node scripts/updates.mjs <tag> <owner/repo> <signed .xpi>
// The manifest's update_url is where the latest release has it.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename } from "node:path";

const [tag, repository, xpi] = process.argv.slice(2);
const manifest = JSON.parse(readFileSync(new URL("../extension/manifest.json", import.meta.url)));
const { id, strict_min_version } = manifest.browser_specific_settings.gecko;
const update = {
  version: tag.slice(1),
  update_link: `https://github.com/${repository}/releases/download/${tag}/${basename(xpi)}`,
  update_hash: `sha256:${createHash("sha256").update(readFileSync(xpi)).digest("hex")}`,
  applications: { gecko: { strict_min_version } },
};
console.log(JSON.stringify({ addons: { [id]: { updates: [update] } } }, null, 2));
