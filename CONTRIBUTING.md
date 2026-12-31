# Contributing

Commits and pull request titles follow
[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/). The release notes are made
from them.

## Layout

| Path | What it is |
| --- | --- |
| `extension` | The extension. It has no dependencies and no compile step, and every browser uses the same files. `rescue.js` does all the work. |
| `safari` | The app that carries the extension for Safari, and its icons. |
| `scripts` | `build.mjs` packs everything, with `crx.mjs`, `safari.mjs`, `userscript.mjs` and `zip.mjs`. `updates.mjs` and `release-notes.mjs` are for releases. |
| `test` | Unit tests, and `browser.test.mjs`, which runs the extension in real browsers. |
| `macos` | The configuration profile that lets Chrome and Edge on macOS run the `.crx`. |
| `docs` | How to install the `.crx`, and the README's download buttons and screenshots. |
| `logo.svg` | The [logo](#logo). |

## Requirements

- Node 26 and Git.
- `openssl`, for the browser test's certificate.
- Xcode's command line tools (`xcode-select --install`), to build the app for Safari on a Mac.

## Running a change

Load the `extension` folder:

| Browser | How |
| --- | --- |
| Chrome, Edge | Load unpacked in `chrome://extensions` or `edge://extensions`, with Developer mode on. |
| Firefox | Load Temporary Add-on in `about:debugging#/runtime/this-firefox`. Select `manifest.json`. |
| Safari | Add Temporary Extension in the Developer tab of its settings, which needs Show features for web developers in the Advanced tab. |

To try a change to the app for Safari, commit it, [build](#building) on a Mac and install the app as
the [README](README.md#safari) says.

## How it works

`extension/rescue.js` runs in the page before Twitch's scripts.

### Video

Live video comes in segments, files with a few seconds of video each. Sometimes a segment's download
goes silent, and the player freezes while it waits.

Twitch's player calls `fetch()` in a web worker made from a blob, where a content script can't run.
So `rescue.js` replaces `Worker` and adds its own `fetch()` to the start of the worker's code. That
`fetch()` passes everything through except GET requests for live video, which the `VIDEO` pattern
recognises by their URL. It comes from `rescueVideo()`, which is copied into the worker as text, so
it can't use anything outside itself.

When a segment gets no data for one second, it's requested again. The first request stays open,
because its data can start arriving again. The new request starts from the beginning of the segment,
and the bytes the player already has are skipped. Whichever request brings new bytes first is kept,
and the others are closed. If the kept one goes silent too, the segment is requested again.

| Limit | Value | Why |
| --- | --- | --- |
| Silence before a segment is retried | 1 second | The longest pause in 1,238 healthy downloads from live streams was 0.91 seconds. With Low Latency on, the player has 2 to 3 seconds of video buffered, which leaves time for a retry. |
| Silence before a playlist is retried | 3 seconds | On a slow connection, a playlist often waits behind video for more than one second, but rarely for more than three. |
| Retries for each download | 3 | The servers for segments only speak HTTP/1.1, so a retry uses another connection. That can be an older one that has gone silent too, so one retry isn't always enough. |
| Retries for each player | 12 a minute | A bad network can't cause a flood of requests. |

At either limit on retries, the requests already open stay open.

About every two seconds, the player also downloads a playlist, which lists the newest segments. If
that goes silent, the player waits 30 seconds before it tries again. A playlist is only retried
while none of it has arrived, because the next copy can be a newer one that doesn't continue the
first. Playlists come over HTTP/2, so the retry uses the same connection. That still helps with a
router that lets data in again once the browser sends something.

### Chat

Chat is a WebSocket to `irc-ws.chat.twitch.tv`. When a router stops letting its data in, no message
arrives until the browser sends something on it. Chrome's TCP keep-alive does that after 45 seconds,
and Twitch's own check after about 5 minutes. If that check gets no answer in 10 seconds, Twitch
closes the connection, but only opens a new one when the browser says the old one is closed. On a
dead connection, that took another 20 seconds in Firefox and 60 seconds in Chrome.

So `rescue.js` replaces `WebSocket.prototype.send`, watches the chat connection from the first time
Twitch sends something on it, and sends Twitch's chat command `PING` after five seconds without
data. The server then sends what was lost again. It waits longer before each new try, so a later
ping would also mean a longer wait for its answer. If nothing arrives within ten seconds of the
ping, `rescue.js` gives Twitch's code a `close` event, and Twitch reconnects after a few seconds.

Twitch's other WebSocket, `hermes.twitch.tv`, carries things such as polls and channel points. It's
left alone, because its server sends something at least every 15 seconds and Twitch reconnects by
itself when that stops.

### Userscript

The userscript is `rescue.js` with a metadata block on top, which `scripts/userscript.mjs` makes
from the extension's manifest.

It has to start before Twitch makes the player's worker, or it does nothing for that player's video.
Userscript managers can start a script late, after the page's own scripts, and then reloading the
page gives it another chance. In tests on live streams in Safari, Tampermonkey and Userscripts never
started it too late. Usually it was 0.2 to 0.9 seconds early, but sometimes only 0.03 to 0.05
seconds.

### Safari app

Safari removes a temporary extension when it quits. An extension in an app stays installed, although
users have to turn it on again after Safari quits. The app has an ad hoc signature, which needs no
Apple account. Safari counts it as unsigned, so users also have to turn on Allow unsigned
extensions.

## Tests

```sh
node --test test/rescue.test.mjs test/crx.test.mjs test/release-notes.test.mjs test/updates.test.mjs test/userscript.test.mjs test/zip.test.mjs
npx web-ext lint --source-dir extension --self-hosted --warnings-as-errors
```

`RESCUE_JS` makes `rescue.test.mjs` test another copy of the script, such as the built userscript.

### In browsers

The browser test starts a local server that stands in for twitch.tv, then loads the extension with a
temporary profile. In a POSIX shell, such as Git Bash on Windows:

```sh
CHROME=google-chrome EDGE=microsoft-edge FIREFOX=firefox node --test test/browser.test.mjs
```

| Variable | Effect |
| --- | --- |
| `CHROME`, `EDGE`, `FIREFOX`, `SAFARI` | The browser's command or full path, such as `'C:/Program Files/Google/Chrome/Application/chrome.exe'`. `SAFARI` is `safaridriver`. A browser that isn't set is skipped. |
| `EXTENSION` | What to test instead of the `extension` folder: another folder, an `.xpi` in Firefox, or `installed` if the browser already has the extension. |
| `VERSION` | Check that this is the `version_name` in the manifest. Only works with a folder. |

Safari needs some setup. Run `sudo safaridriver --enable` once, and add this line to `/etc/hosts`,
which sends Safari to the local server:

```
127.0.0.1 www.twitch.tv video.ttvnw.net irc-ws.chat.twitch.tv
```

Remove the line afterwards, because Twitch doesn't open while it's there.

Safari asks for permission before an extension runs on a site, and `safaridriver` can't give it. So
the test checks that Safari accepts the extension, then tests `rescue.js` as part of the page.

### By hand

The tests don't play Twitch itself. Before a release, watch a live stream, in Safari too, and check
that it plays as usual.

No test runs the userscript in a userscript manager. After changing its metadata:

1. [Build](#building) it, turn off the extension and install the `.user.js` from `dist` in
   Tampermonkey, Violentmonkey and Userscripts. Test Tampermonkey in Safari too.
2. Open a live stream, choose the player's worker in the console's list of contexts and run
   `fetch.toString()`.

If the result contains `fetchVideo`, the script started in time. If no context gives that result, it
started too late or didn't run.

## Building

```sh
node scripts/build.mjs
```

This packs the last commit, without uncommitted changes, into `dist`. The version is
`0.0.0-dev+<commit>`, or the one you add to the command, such as `1.2.0`. Dev, alpha and beta builds
use the fastest compression.

| File | |
| --- | --- |
| `twitch-stall-rescue.zip` | The extension. |
| `twitch-stall-rescue.crx` | Signed with the private key in `CRX_KEY`, as PEM. Without it, the key is a throwaway one, and the extension ID is different every time. |
| `twitch-stall-rescue.xpi` | Unsigned. Firefox only takes it through Load Temporary Add-on, until it restarts. |
| `twitch-stall-rescue.user.js` | The userscript. |
| `twitch-stall-rescue-safari.tar.xz` | The app for Safari, only on macOS. It runs on Apple silicon and on Intel CPUs with AVX2. Dev, alpha and beta versions aren't optimised, and their debug info is in the `.dSYM` folders beside the app. |

Browsers only allow numbers in the manifest's `version`, so the full version, such as
`1.2.0-beta.1+abc1234`, is in `version_name`. The `.xpi` leaves that out, because Firefox shows a
warning about it. A pre-release's `version` is the same as the final release's, `1.2.0` in this
example.

## CI

`.github/workflows/ci.yml` runs on every push to a branch, unless only Markdown files or `LICENSE`
changed:

| Job | Does |
| --- | --- |
| lint | web-ext and actionlint |
| test | The unit tests |
| build | Builds on macOS |
| check | On Ubuntu, runs the unit tests on the built userscript, and the browser test on the zip and `.crx` in Chrome and Edge and the `.xpi` in Firefox |
| check-safari | On macOS 15, on Apple silicon and on Intel, runs the app for Safari, checks that macOS finds its extension, and runs the browser test in Safari |

Every run uploads the files and their `.sha256` files as the `release-all` artifact, kept for a day.

## Releases

Push an annotated tag: `v1.2.0`, or `v1.2.0-alpha.1`, `-beta.1` or `-rc.1` for a pre-release.

```sh
git tag -a v1.2.0 -m "v1.2.0"
git push origin v1.2.0
```

A second `-m` adds a summary to the top of the release notes. `.github/workflows/release.yml` checks
the tag, runs CI for that version, has Mozilla sign the `.xpi` and publishes CI's files. To see the
notes before pushing the tag, [build](#building) and run this in a POSIX shell:

```sh
node scripts/release-notes.mjs v1.2.0 Mahir007/twitch-stall-rescue dist/*.sha256
```

The workflow needs these repository secrets, and stops before it builds anything if one is missing.
A pre-release only needs `CRX_KEY`.

| Secret | What it is |
| --- | --- |
| `CRX_KEY` | The RSA private key that signs the `.crx`, as PEM |
| `AMO_API_KEY`, `AMO_API_SECRET` | The JWT issuer and secret from [addons.mozilla.org](https://addons.mozilla.org/developers/addon/api/key/), which sign the `.xpi` |

Keep a copy of `CRX_KEY`. The extension ID in Chrome and Edge comes from it, so with a new key,
everyone has to install the extension again.

Mozilla signs final releases without listing them on its add-ons site. Pre-releases stay unsigned,
because Mozilla accepts each `version` once and a pre-release has the same one as its final release.

To try a pre-release in Firefox, right-click its `.xpi` and choose Save Link As, because Firefox tries
to install it when you click it. Then load the file as in [Running a change](#running-a-change). To
keep the pre-release after a restart, install its `.user.js` in a userscript manager instead.

## Updates

Each installed copy that can update has an address built in, and checks the file there for a higher
version than its own:

| Installed as | File | Where the copy has the address | When it updates |
| --- | --- | --- | --- |
| `.xpi` | `updates.json`, which links to the `.xpi` in the release | The Firefox `update_url` in `extension/manifest.json` | Firefox checks about once a day |
| `.crx` | `updates.xml`, which links to the `.crx` in the release | The `update_url` that the build adds to the manifest in the `.crx` | The browser checks every few hours |
| Userscript | `twitch-stall-rescue.user.js` itself | `@updateURL` and `@downloadURL` in its metadata | Tampermonkey and Violentmonkey check about once a day. In Userscripts, the user presses Check Updates. |

The files are in the `updates` branch, at
`https://raw.githubusercontent.com/<owner>/<repository>/updates/<file>`. Don't rename or delete the
branch or its files, because installed copies keep using these addresses. The userscript is there
because GitHub serves release files as downloads, and in Safari a userscript manager can only offer
to install a script that the browser shows.

The release workflow replaces the files after publishing a final release. Until the repository has
one, the branch doesn't exist, and the README's download buttons and userscript links don't work.

Pre-releases aren't in the branch, so nobody is updated to one. Some copies of a pre-release aren't
updated to its final release either, only to a later one, so their users have to install the final
release themselves:

- The `.crx`, because the manifest's `version` is `1.2.0` for both `1.2.0-beta.1` and `1.2.0`.
- The userscript in Userscripts, if the final release's version ends in `.0`. The app splits a
  version at its dots and reads a part that isn't a plain number as 0. That makes
  `1.2.0-beta.1+abc1234` the same as `1.2.0`.

## Forks

To release from a fork, change these to your own:

- The [secrets](#releases). Make a `CRX_KEY` with `openssl genrsa 2048`.
- The extension ID in `docs/crx.md` and `macos/allow-crx.mobileconfig`. `node scripts/crx.mjs <file>`
  prints the ID of a `.crx`, so make the key and build with it first.
- `homepage_url` and the Firefox `update_url` and `id` in `extension/manifest.json`. The
  [addresses the userscript and the `.crx` update from](#updates) are made from `update_url`.
  Mozilla ties each `id` to one account.
- The identifier of the profile and the app for Safari, `io.github.mahir007.twitch-stall-rescue` in
  `docs/crx.md`, `macos/allow-crx.mobileconfig` and `scripts/safari.mjs`.
- The links to this repository in `README.md` and `docs/crx.md`.

## Logo

`logo.svg` is drawn on a 16-unit grid, so its straight edges stay sharp at small sizes. After
changing it, update the copies made from it:

| Path | Used by | How to make it |
| --- | --- | --- |
| `extension/icons` | Browsers. Chrome doesn't accept SVG icons. | Export the logo with a transparent background, 16, 32, 48 and 128 pixels wide. |
| `safari/AppIcon.icon` | macOS 26 and later | Change the shapes in its `Assets` folder: `frame.svg` is the purple speech bubble with a hole for the white part, `inside.svg` the white part and `ring.svg` the lifebuoy. Icon Composer can open the folder. |
| `safari/Assets.car` | The build, which copies it into the app | Compile `AppIcon.icon`. |
| `safari/AppIcon.svg` | macOS before 26 | Change the shapes. They're on a rounded tile. |
| `safari/AppIcon.icns` | The build, which copies it into the app | Export and compile `AppIcon.svg`. |

Compile `AppIcon.icon` on a Mac with Xcode 26 or later. The command line tools alone don't have
`actool`.

```sh
mkdir -p dist/icon
xcrun actool safari/AppIcon.icon --compile dist/icon --app-icon AppIcon --platform macosx --minimum-deployment-target 26.0 --output-partial-info-plist dist/icon/partial.plist
cp dist/icon/Assets.car safari/Assets.car
```

Export `AppIcon.svg` with a transparent background to a folder named `AppIcon.iconset`: 16, 32, 128,
256 and 512 pixels wide as `icon_16x16.png` and so on, and each at twice the size as
`icon_16x16@2x.png` and so on. Then run:

```sh
iconutil -c icns AppIcon.iconset -o safari/AppIcon.icns
```
