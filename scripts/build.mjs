// Packs the committed extension, and its script as a userscript: node scripts/build.mjs [version]
// CRX_KEY is the private key for the .crx, as PEM. Without it, a throwaway key is used.
// The app for Safari is only built on macOS.
import { execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { packCrx, readCrx } from "./crx.mjs";
import { buildApp } from "./safari.mjs";
import { userscript } from "./userscript.mjs";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const git = (...args) => execFileSync("git", args, { encoding: "utf8", env: { ...process.env, TZ: "UTC" } }).trim();
const version = process.argv[2] ?? `0.0.0-dev+${git("rev-parse", "--short=7", "HEAD")}`;

const manifest = JSON.parse(git("show", "HEAD:extension/manifest.json"));
manifest.version = version.split(/[-+]/)[0]; // browsers only accept numbers here
manifest.version_name = version;

const name = "dist/twitch-stall-rescue";
const time = git("log", "-1", "--format=%cI");
mkdirSync("dist", { recursive: true });
function pack(manifest) {
  // Without autocrlf=false, Git on Windows would pack CRLF line endings.
  git("-c", "core.autocrlf=false", "archive", "--format=zip", "-9", `--mtime=${time}`, `--output=${name}.zip`,
    `--add-virtual-file=manifest.json:${JSON.stringify(manifest, null, 2)}\n`,
    `--add-virtual-file=LICENSE:${git("show", "HEAD:LICENSE")}\n`,
    "HEAD:extension", ":!manifest.json");
  return readFileSync(`${name}.zip`);
}

// Only a .crx can use update_url. Browsers don't update an unpacked zip.
const crxZip = pack({ ...manifest, update_url: `${manifest.homepage_url}/releases/latest/download/updates.xml` });
const zip = pack(manifest); // replaces the .crx one
if (!process.env.CRX_KEY) console.warn("CRX_KEY isn't set, so the .crx gets a different extension ID in every build.");
const crx = packCrx(crxZip, process.env.CRX_KEY || generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey);
writeFileSync(`${name}.crx`, crx);
writeFileSync(`${name}.xpi`, zip); // Mozilla signs it in release.yml
writeFileSync(`${name}.user.js`, userscript({ manifest, version, code: git("show", "HEAD:extension/rescue.js") }));

const files = [`${name}.zip`, `${name}.crx`, `${name}.xpi`, `${name}.user.js`];
if (process.platform === "darwin") {
  const temp = mkdtempSync(join(tmpdir(), "stall-rescue-src-"));
  git("archive", "--format=tar", `--output=${temp}/safari.tar`, "HEAD:safari");
  execFileSync("tar", ["-xf", `${temp}/safari.tar`, "-C", temp]);
  await buildApp({ version, extensionZip: `${name}.zip`, sources: temp, zipPath: resolve(`${name}-safari.zip`), time });
  rmSync(temp, { recursive: true });
  files.push(`${name}-safari.zip`);
}

for (const file of files) {
  const hash = createHash("sha256").update(readFileSync(file)).digest("hex");
  writeFileSync(`${file}.sha256`, `${hash}  ${file.slice(5)}\n`);
  console.log(`${hash}  ${file}`);
}
console.log(`Version ${version}, extension ID ${readCrx(crx).id}`);
