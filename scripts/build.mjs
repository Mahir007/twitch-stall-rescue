// Packs the committed extension for all browsers: node scripts/build.mjs [version]
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const git = (...args) => execFileSync("git", args, { encoding: "utf8", env: { ...process.env, TZ: "UTC" } }).trim();
const version = process.argv[2] ?? `0.0.0-dev+${git("rev-parse", "--short=7", "HEAD")}`;

const manifest = JSON.parse(git("show", "HEAD:extension/manifest.json"));
manifest.version = version.split(/[-+]/)[0]; // browsers only accept numbers here
manifest.version_name = version;

const name = "twitch-stall-rescue.zip";
mkdirSync("dist", { recursive: true });
// Without autocrlf=false, Git on Windows would pack CRLF line endings.
git("-c", "core.autocrlf=false", "archive", "--format=zip", "-9", `--mtime=${git("log", "-1", "--format=%cI")}`, `--output=dist/${name}`,
  `--add-virtual-file=manifest.json:${JSON.stringify(manifest, null, 2)}\n`,
  `--add-virtual-file=LICENSE:${git("show", "HEAD:LICENSE")}\n`,
  "HEAD:extension", ":!manifest.json");
const hash = createHash("sha256").update(readFileSync(`dist/${name}`)).digest("hex");
writeFileSync(`dist/${name}.sha256`, `${hash}  ${name}\n`);
console.log(`dist/${name} ${version}\n${hash}`);
