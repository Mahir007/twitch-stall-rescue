// Prints a release's notes: node scripts/release-notes.mjs <tag> <owner/repo> <file.sha256>...
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, matchesGlob } from "node:path";

// The first matching entry decides a file's row. Without a text, the link shows the file's name.
const DOWNLOADS = [
  { glob: "!(*-safari).zip", system: "Chrome and Edge", text: "zip" },
  { glob: "*.crx", system: "Chrome and Edge", text: "crx" },
  { glob: "*.xpi", system: "Firefox", text: "xpi" },
  { glob: "*-safari.zip", system: "Safari", text: "app" },
  { glob: "*.user.js", system: "Userscript managers", text: "user.js" },
];
const SECTIONS = { feat: "✨ Features", fix: "🐛 Fixes", perf: "⚡ Performance", docs: "📖 Documentation" };
const TYPES = [...Object.keys(SECTIONS), "refactor", "style", "test", "ci", "build", "chore", "revert"];

const [tag, repository, ...sums] = process.argv.slice(2);
const url = `https://github.com/${repository}`;
const isPrerelease = tag.includes("-");
const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const attempt = (...args) => { try { return git(...args); } catch { return ""; } };

function download() {
  const files = sums.map((sum) => {
    const name = readFileSync(sum, "utf8").trim().split(/\s+/)[1];
    if (name !== basename(sum, ".sha256")) throw new Error(`${sum} is for ${name}`);
    const kind = DOWNLOADS.find(({ glob }) => matchesGlob(name, glob));
    if (!kind) throw new Error(`No download row for ${name}`);
    return { name, kind };
  });
  const rows = [...new Set(DOWNLOADS.map(({ system }) => system))].flatMap((system) => {
    const links = DOWNLOADS.filter((kind) => kind.system === system).flatMap((kind) =>
      files.filter((file) => file.kind === kind)
        .map(({ name }) => `[${kind.text ?? name}](${url}/releases/download/${tag}/${encodeURIComponent(name)})`));
    return links.length ? [`| ${system} | ${links.join(" · ")} |`] : [];
  });
  const heading = /^###? +(.*(?:quick start|install|download).*?) *$/im.exec(attempt("show", `${tag}:README.md`))?.[1];
  const anchor = heading?.toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, "").replaceAll(" ", "-");
  const readme = `${url}/blob/${tag}/README.md`;
  const install = heading ? `[${heading}](${readme}#${anchor}) in the README.` : `the [README](${readme}).`;
  return {
    names: files.map(({ name }) => name),
    text: `## Download\n\n| Browser | Download |\n| --- | --- |\n${rows.join("\n")}\n\nFor how to install it, see ${install}`,
  };
}

function commits(range) {
  const log = git("log", "--reverse", "--no-merges", "--format=%H%x00%s%x00%b%x01", range);
  const all = log.split("\x01").map((entry) => entry.trim()).filter(Boolean).map((entry) => {
    const [hash, subject, body = ""] = entry.split("\0");
    const [, type, scope, bang, description] = /^(\w+)(?:\(([^)]+)\))?(!)?: +(.+)$/.exec(subject) ?? [];
    const footer = /^BREAKING[ -]CHANGE: +((?:.+\n?)+?)(?=\n|[\w-]+(?:: | #)|$(?!\n))/m.exec(body)?.[1];
    const known = TYPES.includes(type);
    return { hash, subject, body, type: known && type, scope, description, breaking: footer?.trim().replace(/\s+/g, " ") ?? (known && bang && description) };
  });
  // Newest first, so reverting a revert brings the original commit back.
  const dropped = new Set();
  for (const { hash, body } of all.toReversed()) {
    const reverted = /This reverts commit ([0-9a-f]{7,40})/.exec(body)?.[1];
    const target = reverted && all.find((commit) => commit.hash.startsWith(reverted));
    if (target && !dropped.has(hash)) dropped.add(hash).add(target.hash);
  }
  return all.filter(({ hash }) => !dropped.has(hash));
}

function changes() {
  const previous = attempt("describe", "--tags", "--abbrev=0", "--match=v*", ...(isPrerelease ? [] : ["--exclude=*-*"]), `${tag}^`);
  const list = commits(previous ? `${previous}..${tag}` : tag);
  const sectionOf = ({ breaking, type, scope }) =>
    breaking ? "⚠️ Breaking changes" : type === "docs" && scope === "contributing" ? undefined : SECTIONS[type];
  const link = ({ hash }) => `([\`${hash.slice(0, 7)}\`](${url}/commit/${hash}))`;
  const entry = (commit) => {
    const text = commit.breaking || commit.description;
    return `- ${commit.scope ? `**${commit.scope}:** ` : ""}${text[0].toUpperCase()}${text.slice(1)} ${link(commit)}`;
  };
  const parts = ["## What's changed"];
  for (const title of ["⚠️ Breaking changes", ...Object.values(SECTIONS)]) {
    const entries = list.filter((commit) => sectionOf(commit) === title).map(entry);
    if (entries.length) parts.push(`### ${title}\n\n${entries.join("\n")}`);
  }
  if (parts.length === 1 && list.every(({ type }) => type)) parts.push("No user-facing changes.");
  const others = list.filter((commit) => !sectionOf(commit)).map((commit) => `- ${commit.subject} ${link(commit)}`);
  if (others.length) {
    parts.push(`<details>\n<summary>🧰 Other changes (${others.length})</summary>\n\n${others.join("\n")}\n\n</details>`);
  }
  parts.push(`**Full changelog:** ${previous
    ? `[${previous}...${tag}](${url}/compare/${previous}...${tag})`
    : `[all commits](${url}/commits/${tag})`}`);
  return parts.join("\n\n");
}

function checksums(names) {
  const systems = [
    ["Windows, in PowerShell", "powershell", (name) => `$hash, $file = (Get-Content '${name}.sha256') -split '\\s+'; (Get-FileHash $file).Hash -eq $hash`],
    ["macOS", "sh", (name) => `shasum -a 256 -c '${name}.sha256'`],
    ["Linux", "sh", (name) => `sha256sum -c '${name}.sha256'`],
  ];
  const blocks = systems.map(([system, language, command]) => `${system}:\n\n\`\`\`${language}\n${names.map(command).join("\n")}\n\`\`\``);
  return ["<details>\n<summary>🔒 SHA-256</summary>",
    "Download the file's `.sha256` too, and run its line in the folder with both. It prints `OK` or `True` if the file is intact.",
    ...blocks, "</details>"].join("\n\n");
}

const { names, text } = download();
console.log([
  isPrerelease && `> [!WARNING]\n> This is a pre-release, for trying things out before ${tag.slice(1).split("-")[0]} is final. Please report problems in [Issues](${url}/issues).`,
  attempt("cat-file", "-t", tag) === "tag" && git("tag", "-l", "--format=%(contents)", tag).replace(/^-----BEGIN [A-Z ]+-----$[^]*/m, "") // a signed tag's signature
    .split("\n").slice(1).join("\n").trim(),
  text, changes(), checksums(names),
].filter(Boolean).join("\n\n"));
