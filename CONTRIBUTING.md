# Contributing

The extension is the `extension` folder. It has no dependencies and no compile step, and Chrome, Edge and Firefox use the same files. To try a change, load that folder as the README describes. In Firefox, select its `manifest.json` instead of a zip.

## How it works

Twitch's player downloads video with `fetch()` in a web worker made from a blob. `rescue.js` runs in the page before Twitch's scripts, replaces `Worker`, and puts its own `fetch()` in front of the worker's code. The replacement passes everything through except GET requests for live video segments.

When a segment gets no data for one second, it's requested again. The first request stays open meanwhile, because it can wake up again. Whichever request brings new bytes first is kept and the others are closed.

One second comes from measurements on live streams. Healthy downloads paused for 0.52 seconds at most, and with Low Latency on the player has 2 to 3 seconds of video buffered.

The `install()` function in `rescue.js` replaces `fetch()`. It's copied into the worker as text, so it can't use anything outside itself.

## Tests

These need Node 26 and Git:

```sh
node --test test/rescue.test.mjs test/release-notes.test.mjs
```

The browser test starts a local server that stands in for twitch.tv, then loads the extension in Chrome or Edge, and in Firefox, with a temporary profile. It needs `openssl` for the server's certificate:

```sh
CHROME=google-chrome FIREFOX=firefox node --test test/browser.test.mjs
```

`CHROME` and `FIREFOX` are commands or full paths. A browser you leave out is skipped.

The tests don't play Twitch itself, so watch a live stream before a release.

Lint with `npx web-ext lint --source-dir extension`.

## Build and release

`node scripts/build.mjs [version]` packs the last commit into `dist/twitch-stall-rescue.zip`. Uncommitted changes aren't included. Without a version, it's `0.0.0-dev` plus the commit hash.

Browsers only allow numbers in `version`, so the full version, such as `1.2.0-beta.1+abc1234`, is in `version_name`.

To release, push an annotated tag: `git tag -a v1.2.0 -m "v1.2.0"`. GitHub Actions builds and tests it, then publishes it in the repository's releases. A second `-m` adds a summary to the release notes.
