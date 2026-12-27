// Writes the files browsers read to find updates: node scripts/updates.mjs <tag> <owner/repo> <folder>
// The folder has the signed .xpi and the .crx. It gets updates.json, for Firefox, and updates.xml, for Chrome and Edge.
// Each extension's update_url is where the latest release has its file.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readCrx } from "./crx.mjs";

const [tag, repository, folder] = process.argv.slice(2);
const version = tag.slice(1);
const url = (file) => `https://github.com/${repository}/releases/download/${tag}/${file}`;
const manifest = JSON.parse(readFileSync(new URL("../extension/manifest.json", import.meta.url)));
const { id, strict_min_version } = manifest.browser_specific_settings.gecko;

const xpi = "twitch-stall-rescue.xpi";
const update = {
  version,
  update_link: url(xpi),
  update_hash: `sha256:${createHash("sha256").update(readFileSync(join(folder, xpi))).digest("hex")}`,
  applications: { gecko: { strict_min_version } },
};
writeFileSync(join(folder, "updates.json"), `${JSON.stringify({ addons: { [id]: { updates: [update] } } }, null, 2)}\n`);

const crx = "twitch-stall-rescue.crx";
writeFileSync(join(folder, "updates.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<gupdate xmlns="http://www.google.com/update2/response" protocol="2.0">
  <app appid="${readCrx(readFileSync(join(folder, crx))).id}">
    <updatecheck codebase="${url(crx)}" version="${version}" prodversionmin="${manifest.minimum_chrome_version}"/>
  </app>
</gupdate>
`);
