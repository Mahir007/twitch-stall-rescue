import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/release-notes.mjs", import.meta.url));
const url = "https://github.com/someone/project";
const hashes = {};
let repo;

const git = (...args) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com",
  "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], { cwd: repo, encoding: "utf8" }).trim();
const commit = (key, ...messages) => {
  git("commit", "-q", "--allow-empty", ...messages.flatMap((message) => ["-m", message]));
  hashes[key] = git("rev-parse", "HEAD");
};
const run = (tag, ...files) => {
  const sums = files.map((file) => join(repo, `${file}.sha256`));
  files.forEach((file, i) => writeFileSync(sums[i], `${"a".repeat(64)}  ${file}\n`));
  return spawnSync(process.execPath, [script, tag, "someone/project", ...sums], { cwd: repo, encoding: "utf8" });
};
const notes = (tag) => {
  const { status, stdout, stderr } = run(tag, "project-safari.tar.xz", "project.crx", "project.user.js", "project.xpi", "project.zip");
  assert.equal(status, 0, stderr);
  return stdout;
};
const link = (key) => `([\`${hashes[key].slice(0, 7)}\`](${url}/commit/${hashes[key]}))`;

describe("release notes", () => {
  before(() => {
    repo = mkdtempSync(join(tmpdir(), "stall-rescue-notes-"));
    git("init", "-q", "-b", "main");
    writeFileSync(join(repo, "README.md"), "# Project\n\n## Quick start (all browsers)\n");
    git("add", "README.md");
    commit("first", "feat: first feature");
    git("tag", "-a", "v1.0.0", "-m", "v1.0.0");
    commit("chore", "chore: tidy up");
    git("tag", "-a", "v1.0.1", "-m", "v1.0.1");
    commit("feature", "feat(player): add a thing");
    commit("bug", "fix: stop a bug");
    git("tag", "-a", "v2.0.0-beta.1", "-m", "v2.0.0-beta.1");
    commit("speed", "perf: go faster");
    commit("docs", "docs: explain it");
    commit("contributing", "docs(contributing): explain the build");
    commit("undone", "feat: a mistake");
    commit("undo", "revert: feat: a mistake", `This reverts commit ${hashes.undone}.`);
    commit("kept", "feat: back again");
    commit("unkept", "revert: feat: back again", `This reverts commit ${hashes.kept}.`);
    commit("rekept", "revert: revert: feat: back again", `This reverts commit ${hashes.unkept}.`);
    commit("footer", "feat: change the format", "BREAKING CHANGE: convert old files\nbefore updating.\nRefs: #1");
    commit("bang", "refactor(api)!: drop the old call");
    commit("loose", "no type here");
    git("tag", "-a", "v2.0.0", "-m", "v2.0.0", "-m", "A summary.\n\nIn two parts.\n-----BEGIN SSH SIGNATURE-----\nU1NIU0lH\n-----END SSH SIGNATURE-----");
  });
  after(() => rmSync(repo, { recursive: true, force: true, maxRetries: 5 }));

  it("puts all the parts of a final release in order", () => {
    assert.equal(notes("v2.0.0"), `A summary.

In two parts.

## Download

| Browser | Download |
| --- | --- |
| Chrome and Edge | [zip](${url}/releases/download/v2.0.0/project.zip) · [crx](${url}/releases/download/v2.0.0/project.crx) |
| Firefox | [xpi](${url}/releases/download/v2.0.0/project.xpi) |
| Safari | [app](${url}/releases/download/v2.0.0/project-safari.tar.xz) |
| Userscript managers | [user.js](${url}/releases/download/v2.0.0/project.user.js) |

For how to install it, see [Quick start (all browsers)](${url}/blob/v2.0.0/README.md#quick-start-all-browsers) in the README.

## What's changed

### ⚠️ Breaking changes

- Convert old files before updating. ${link("footer")}
- **api:** Drop the old call ${link("bang")}

### ✨ Features

- **player:** Add a thing ${link("feature")}
- Back again ${link("kept")}

### 🐛 Fixes

- Stop a bug ${link("bug")}

### ⚡ Performance

- Go faster ${link("speed")}

### 📖 Documentation

- Explain it ${link("docs")}

<details>
<summary>🧰 Other changes (2)</summary>

- docs(contributing): explain the build ${link("contributing")}
- no type here ${link("loose")}

</details>

**Full changelog:** [v1.0.1...v2.0.0](${url}/compare/v1.0.1...v2.0.0)

<details>
<summary>🔒 SHA-256</summary>

Download the file's \`.sha256\` too, and run its line in the folder with both. It prints \`OK\` or \`True\` if the file is intact.

Windows, in PowerShell:

\`\`\`powershell
$hash, $file = (Get-Content 'project-safari.tar.xz.sha256') -split '\\s+'; (Get-FileHash $file).Hash -eq $hash
$hash, $file = (Get-Content 'project.crx.sha256') -split '\\s+'; (Get-FileHash $file).Hash -eq $hash
$hash, $file = (Get-Content 'project.user.js.sha256') -split '\\s+'; (Get-FileHash $file).Hash -eq $hash
$hash, $file = (Get-Content 'project.xpi.sha256') -split '\\s+'; (Get-FileHash $file).Hash -eq $hash
$hash, $file = (Get-Content 'project.zip.sha256') -split '\\s+'; (Get-FileHash $file).Hash -eq $hash
\`\`\`

macOS:

\`\`\`sh
shasum -a 256 -c 'project-safari.tar.xz.sha256'
shasum -a 256 -c 'project.crx.sha256'
shasum -a 256 -c 'project.user.js.sha256'
shasum -a 256 -c 'project.xpi.sha256'
shasum -a 256 -c 'project.zip.sha256'
\`\`\`

Linux:

\`\`\`sh
sha256sum -c 'project-safari.tar.xz.sha256'
sha256sum -c 'project.crx.sha256'
sha256sum -c 'project.user.js.sha256'
sha256sum -c 'project.xpi.sha256'
sha256sum -c 'project.zip.sha256'
\`\`\`

</details>
`);
  });

  it("warns about a pre-release", () => {
    const text = notes("v2.0.0-beta.1");
    assert.ok(text.startsWith(`> [!WARNING]\n> This is a pre-release, for trying things out before 2.0.0 is final. Please report problems in [Issues](${url}/issues).\n\n## Download`));
    assert.match(text, /\[v1\.0\.1\.\.\.v2\.0\.0-beta\.1\]/);
  });

  it("says when nothing changed for users", () => {
    assert.ok(notes("v1.0.1").includes(`## What's changed\n\nNo user-facing changes.\n\n<details>\n<summary>🧰 Other changes (1)</summary>\n\n- chore: tidy up ${link("chore")}`));
  });

  it("links all commits for the first release", () => {
    assert.ok(notes("v1.0.0").includes(`- First feature ${link("first")}\n\n**Full changelog:** [all commits](${url}/commits/v1.0.0)`));
  });

  it("refuses a file it has no row for", () => {
    const { status, stderr } = run("v1.0.0", "project.exe");
    assert.notEqual(status, 0);
    assert.match(stderr, /No download row for project\.exe/);
  });
});
