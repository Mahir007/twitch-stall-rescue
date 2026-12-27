// Packs the committed extension: node scripts/build.mjs [version]
// CRX_KEY is the private key for the .crx, as PEM. Without it, a throwaway key is used.
import { execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { packCrx, readCrx } from "./crx.mjs";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const git = (...args) => execFileSync("git", args, { encoding: "utf8", env: { ...process.env, TZ: "UTC" } }).trim();
const version = process.argv[2] ?? `0.0.0-dev+${git("rev-parse", "--short=7", "HEAD")}`;

const manifest = JSON.parse(git("show", "HEAD:extension/manifest.json"));
manifest.version = version.split(/[-+]/)[0]; // browsers only accept numbers here
manifest.version_name = version;

const name = "dist/twitch-stall-rescue";
mkdirSync("dist", { recursive: true });
// Without autocrlf=false, Git on Windows would pack CRLF line endings.
git("-c", "core.autocrlf=false", "archive", "--format=zip", "-9", `--mtime=${git("log", "-1", "--format=%cI")}`, `--output=${name}.zip`,
  `--add-virtual-file=manifest.json:${JSON.stringify(manifest, null, 2)}\n`,
  `--add-virtual-file=LICENSE:${git("show", "HEAD:LICENSE")}\n`,
  "HEAD:extension", ":!manifest.json");

const zip = readFileSync(`${name}.zip`);
if (!process.env.CRX_KEY) console.warn("CRX_KEY isn't set, so the .crx gets a different extension ID in every build.");
const crx = packCrx(zip, process.env.CRX_KEY || generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey);
writeFileSync(`${name}.crx`, crx);
writeFileSync(`${name}.xpi`, zip); // Mozilla signs it in release.yml

for (const type of ["zip", "crx", "xpi"]) {
  const hash = createHash("sha256").update(readFileSync(`${name}.${type}`)).digest("hex");
  writeFileSync(`${name}.${type}.sha256`, `${hash}  ${name.slice(5)}.${type}\n`);
  console.log(`${hash}  ${name}.${type}`);
}
console.log(`Version ${version}, extension ID ${readCrx(crx).id}`);
