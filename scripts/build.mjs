import { execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { packCrx, readCrx } from "./crx.mjs";
import { buildApp } from "./safari.mjs";
import { userscript } from "./userscript.mjs";
import { packZip } from "./zip.mjs";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const git = (...args) => execFileSync("git", args, { encoding: "utf8", env: { ...process.env, TZ: "UTC" } }).trim();
const version = process.argv[2] ?? `0.0.0-dev+${git("rev-parse", "--short=7", "HEAD")}`;
const isFast = /-(dev|alpha|beta)/.test(version);

const manifest = JSON.parse(git("show", "HEAD:extension/manifest.json"));
manifest.version = version.split(/[-+]/)[0]; // browsers only accept numbers here
manifest.version_name = version;

const name = "dist/twitch-stall-rescue";
const time = git("log", "-1", "--format=%cI");
mkdirSync("dist", { recursive: true });
const sources = execFileSync("git", ["ls-tree", "-r", "-z", "--name-only", "HEAD:extension"], { encoding: "utf8" })
  .split("\0").filter((path) => path && path !== "manifest.json")
  .map((path) => [path, execFileSync("git", ["cat-file", "blob", `HEAD:extension/${path}`])]);
const pack = (manifest) => packZip([
  ["manifest.json", Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`)],
  ["LICENSE", execFileSync("git", ["cat-file", "blob", "HEAD:LICENSE"])],
  ...sources,
], { level: isFast ? 1 : 9, time });

// Only a .crx can use update_url. Browsers don't update an unpacked zip.
const crxZip = pack({ ...manifest, update_url: new URL("updates.xml", manifest.browser_specific_settings.gecko.update_url).href });
const zip = pack(manifest);
if (!process.env.CRX_KEY) console.warn("CRX_KEY isn't set, so the .crx gets a different extension ID in every build.");
const crx = packCrx(crxZip, process.env.CRX_KEY || generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey);
writeFileSync(`${name}.zip`, zip);
writeFileSync(`${name}.crx`, crx);
// Firefox warns about version_name. Mozilla signs the .xpi in release.yml.
writeFileSync(`${name}.xpi`, pack({ ...manifest, version_name: undefined }));
writeFileSync(`${name}.user.js`, userscript({ manifest, version, code: git("show", "HEAD:extension/rescue.js") }));

const files = [`${name}.zip`, `${name}.crx`, `${name}.xpi`, `${name}.user.js`];
if (process.platform === "darwin") {
  const temp = mkdtempSync(join(tmpdir(), "stall-rescue-src-"));
  git("archive", "--format=tar", `--output=${temp}/safari.tar`, "HEAD:safari");
  execFileSync("tar", ["-xf", `${temp}/safari.tar`, "-C", temp]);
  await buildApp({ version, isFast, extensionZip: `${name}.zip`, sources: temp, archive: resolve(`${name}-safari.tar.xz`), time });
  rmSync(temp, { recursive: true });
  files.push(`${name}-safari.tar.xz`);
}

for (const file of files) {
  const hash = createHash("sha256").update(readFileSync(file)).digest("hex");
  writeFileSync(`${file}.sha256`, `${hash}  ${file.slice(5)}\n`);
  console.log(`${hash}  ${file}`);
}
console.log(`Version ${version}, extension ID ${readCrx(crx).id}`);
