# Contributing

The extension is the `extension` folder. It has no dependencies and no compile step, and all the browsers use the same files. To try a change, load that folder with Load unpacked in `chrome://extensions` or `edge://extensions`. In Firefox, open `about:debugging#/runtime/this-firefox`, choose Load Temporary Add-on and select its `manifest.json`. In Safari's settings, turn on Show features for web developers in the Advanced tab, then choose Add Temporary Extension in the Developer tab and select the folder.

Users get the extension for Safari in an app, because Safari removes a temporary extension when it quits. An app's extension stays installed, although users have to turn it on again after Safari quits. The app's code is in the `safari` folder. To try a change to the app, commit it, because the build packs the last commit. Then run the [build](#build-and-release) on a Mac and install the app as the [README](README.md#safari) says.

## How it works

Live video comes in segments, files with a few seconds of video each. Sometimes a segment's download goes silent, and the player freezes while it waits. Twitch's player calls `fetch()` in a web worker made from a blob, where a content script can't run. So `extension/rescue.js` runs in the page before Twitch's scripts, replaces `Worker`, and adds its own `fetch()` to the start of the worker's code. The new `fetch()` passes everything through except GET requests for live video, which the `VIDEO` pattern recognises by their URL.

The `rescueVideo()` function in `rescue.js` replaces `fetch()`. It's copied into the worker as text, so it can't use anything outside itself.

When a segment gets no data for one second, it's requested again. The first request stays open meanwhile, because its data can start arriving again. The new request starts from the beginning of the segment, and the bytes the player already has are skipped. Whichever request brings new bytes first is kept and the others are closed. If the kept one goes silent too, the segment is requested again.

The servers for segments only speak HTTP/1.1, so a new request uses another connection. That can be an older one that has gone silent too, so a segment is retried up to three times, each time after another second without data. All of a player's downloads together get at most 12 retries a minute, so a bad network doesn't cause a flood of requests. At either limit, the requests already open stay open.

The one-second limit comes from measurements on live streams. The longest pause in 1,238 healthy downloads was 0.91 seconds, and with Twitch's Low Latency setting on, the player has 2 to 3 seconds of video buffered. One second is longer than any healthy pause and leaves time for a retry.

About every two seconds, the player also downloads a playlist, which lists the newest segments. If that goes silent, the player waits 30 seconds before it tries again. So a playlist is retried like a segment, but after three seconds, because on a slow connection it often waits behind video for more than one, but rarely for more than three. It's only retried while none of it has arrived, because the next copy can be a newer one that doesn't continue the first. Playlists come over HTTP/2, so the retry uses the same connection. That still helps with a router that lets data in again once the browser sends something.

Chat is a WebSocket to `irc-ws.chat.twitch.tv`. When a router stops letting its data in, no message arrives until the browser sends something on it. Chrome's TCP keep-alive does that after 45 seconds, and Twitch's own check after about 5 minutes. If that check gets no answer in 10 seconds, Twitch closes the connection, but only opens a new one when the browser says the old one is closed. On a dead connection, that took another 20 seconds in Firefox and 60 seconds in Chrome.

So `rescue.js` replaces `WebSocket.prototype.send`, watches the chat connection from the first time Twitch sends something on it, and sends Twitch's chat command `PING` after five seconds without data. The server then sends what was lost again. It waits longer before each new try, so a later ping would also mean a longer wait for its answer. If nothing arrives within ten seconds of the ping, `rescue.js` gives Twitch's code a `close` event, and Twitch reconnects after a few seconds.

Twitch's other WebSocket, `hermes.twitch.tv`, carries things such as polls and channel points. Its server sends something at least every 15 seconds, and Twitch reconnects by itself when that stops.

Besides the extension, there's a userscript, for people who use Tampermonkey, Violentmonkey or Userscripts, an app for Safari. It's `rescue.js` with a metadata block on top. `scripts/userscript.mjs` makes that block from the extension's manifest. The script has to start before Twitch makes the player's worker, or it does nothing for that player's video. Userscript managers can start a script late, after the page's own scripts, and then reloading the page gives it another chance. In Safari, there's little time to spare. In tests on live streams, Tampermonkey and Userscripts never started the script too late. Usually it was 0.2 to 0.9 seconds early, but sometimes only 0.03 to 0.05 seconds.

## Tests

The unit tests cover the extension's script, the `.crx` packing, the userscript's metadata, `updates.json` and `updates.xml` (the files browsers find updates with) and the release notes. They need Node 26 and Git:

```sh
node --test test/rescue.test.mjs test/crx.test.mjs test/release-notes.test.mjs test/updates.test.mjs test/userscript.test.mjs
```

The browser test starts a local server that stands in for twitch.tv, then loads the extension in Chrome, Edge and Firefox with a temporary profile, and tests the script in Safari through `safaridriver`. It needs `openssl` for the server's certificate. In a POSIX shell, such as Git Bash on Windows:

```sh
CHROME=google-chrome EDGE=microsoft-edge FIREFOX=firefox node --test test/browser.test.mjs
```

`CHROME`, `EDGE` and `FIREFOX` are commands or full paths, such as `'C:/Program Files/Google/Chrome/Application/chrome.exe'`. A browser you leave out is skipped.

The test loads the `extension` folder. To test something else, set `EXTENSION` to another folder, to an `.xpi` in Firefox, or to `installed` if the browser already has the extension. With a folder, you can also set `VERSION` to check the `version_name` in its manifest.

To test in Safari, run `sudo safaridriver --enable` once. Then add this line to `/etc/hosts`, which sends Safari to the local server when it opens Twitch, its video host or its chat server:

```
127.0.0.1 www.twitch.tv video.ttvnw.net irc-ws.chat.twitch.tv
```

Run `SAFARI=safaridriver node --test test/browser.test.mjs`, then remove the line, because Twitch doesn't open while it's there.

Safari asks for permission before an extension runs on a site, and `safaridriver` can't give it. So the test checks that Safari accepts the extension, then tests `rescue.js` as part of the page instead of through the extension.

No test runs the userscript in a userscript manager. After changing its metadata, [build](#build-and-release) it, turn off the extension and install the `.user.js` from `dist` in Tampermonkey, Violentmonkey and Userscripts. In Safari, test Tampermonkey too. Then open a live stream, choose the player's worker in the console's list of contexts and run `fetch.toString()`. If the script started in time, the result contains `fetchVideo`. If no context gives that result, it started too late or didn't run.

The tests don't play Twitch itself, so watch a live stream before a release, in Safari too, and check that it plays as usual.

Lint with `npx web-ext lint --source-dir extension --self-hosted`.

## Build and release

`node scripts/build.mjs [version]` packs the last commit into a `.zip`, a `.crx`, an `.xpi` and a `.user.js` in `dist`. Uncommitted changes aren't included. On macOS it also packs the app for Safari into `twitch-stall-rescue-safari.zip`. Building the app needs Xcode's command line tools (`xcode-select --install`). Without a version, the version is `0.0.0-dev` plus the commit hash. The script doesn't sign the `.xpi`, and it signs the `.crx` with the private key in the `CRX_KEY` environment variable, as PEM. Without `CRX_KEY` it uses a throwaway key, so the extension ID is different every time.

The app has an ad hoc signature, which needs no Apple account. Safari counts it as unsigned, so users have to turn on Allow unsigned extensions.

Browsers only allow numbers in the manifest's `version`, so the full version, such as `1.2.0-beta.1+abc1234`, is in `version_name`. A pre-release's `version` is the same as the final release's, `1.2.0` in this example.

To release, push an annotated tag: `git tag -a v1.2.0 -m "v1.2.0"`. A pre-release's tag is like `v1.2.0-beta.1`, with `alpha`, `beta` or `rc`. GitHub Actions builds and tests the version, then publishes it in the repository's releases. A second `-m` adds a summary to the release notes.

The release workflow needs these repository secrets, and stops before it builds anything if one is missing. A pre-release only needs `CRX_KEY`.

| Secret | What it is |
| --- | --- |
| `CRX_KEY` | The RSA private key that signs the `.crx`, as PEM |
| `AMO_API_KEY`, `AMO_API_SECRET` | The JWT issuer and secret from [addons.mozilla.org](https://addons.mozilla.org/developers/addon/api/key/) (AMO), which sign the `.xpi` |

The extension ID in Chrome and Edge comes from `CRX_KEY`, so keep a copy. With a new key the ID changes, and everyone has to install the extension again.

The workflow has Mozilla sign final releases, without listing them on its add-ons site. Pre-releases aren't sent, because Mozilla accepts each `version` once and a pre-release has the same one as its final release. A pre-release's `.xpi`, or one you build yourself, can only be installed with Load Temporary Add-on, which lasts until Firefox restarts.

## Updates

| Installed as | How it gets a new release |
| --- | --- |
| `.xpi` in Firefox | Firefox checks about once a day and installs it |
| `.crx` in Chrome or Edge | The browser checks every few hours and installs it |
| Userscript in Tampermonkey or Violentmonkey | The manager checks about once a day and installs it |
| Userscript in the Userscripts app | The user presses Check Updates |
| `.zip` or the app for Safari | The user downloads and installs it again |

Each installed copy that can update has a fixed address, and a version there that's higher than the installed one is an update. For the `.xpi` and the `.crx`, the address is `https://github.com/<owner>/<repository>/releases/latest/download/<file>`, which GitHub redirects to the file in the newest final release.

| Installed as | File at the address | Where the copy has the address |
| --- | --- | --- |
| `.xpi` | `updates.json`, with the version and where the `.xpi` is | The Firefox `update_url` in `extension/manifest.json` |
| `.crx` | `updates.xml`, with the version and where the `.crx` is | The `update_url` that the build adds to the manifest in the `.crx` |
| Userscript | `twitch-stall-rescue.user.js`, with its version in `@version` | `@updateURL` and `@downloadURL` in its metadata |

The userscript's address is `https://raw.githubusercontent.com/<owner>/<repository>/userscript/twitch-stall-rescue.user.js`. The release workflow pushes the script of each final release to that `userscript` branch. GitHub serves release files as downloads, and in Safari a userscript manager can only offer to install a script that the browser shows.

The release workflow writes `updates.json` and `updates.xml` for final releases. An update of the `.crx` has to be signed with the same key as the installed copy, the [`CRX_KEY` secret](#build-and-release).

Pre-releases aren't at these addresses, so nobody is updated to one. Until the repository has a final release, the addresses give a 404 error, and the README's links to the userscript don't work.

These copies of a pre-release aren't updated to its final release, only to a later final release, so their users have to install the final release themselves:

- The `.crx`, because the manifest's `version` is `1.2.0` for both `1.2.0-beta.1` and `1.2.0`.
- The userscript in the Userscripts app, if the final release's version ends in `.0`. The app splits a version at its dots and reads a part that isn't a plain number as 0. That makes `1.2.0-beta.1+abc1234` the same as `1.2.0`.

A pre-release's `.xpi` isn't updated either. It's unsigned, so Firefox only loads it until it restarts.

## Forks

To release from a fork, change these to your own:

- The [secrets](#build-and-release). Make a `CRX_KEY` with `openssl genrsa 2048`.
- The extension ID in the README and in `macos/allow-crx.mobileconfig`, the profile that lets Chrome and Edge on macOS run the `.crx`. `node scripts/crx.mjs <file>` prints the ID of a `.crx`, so make the key and build with it first.
- `homepage_url` and the Firefox `update_url` and `id` in `extension/manifest.json`. The [addresses the userscript and the `.crx` update from](#updates) are made from `homepage_url`. Mozilla ties each `id` to one account.
- The identifier of the profile and the app for Safari, `io.github.mahir007.twitch-stall-rescue` in the README, `macos/allow-crx.mobileconfig` and `scripts/safari.mjs`.
- The links to this repository in the README.

## Logo

The logo, `logo.svg`, is a purple and white speech bubble with a lifebuoy in it. Chrome doesn't accept SVG icons, so `extension/icons` has PNG exports of it, named after their size in pixels: `16.png`, `32.png`, `48.png` and `128.png`. After changing the logo, export all four with a transparent background. The logo is drawn on a 16-unit grid, so its straight edges stay sharp at these sizes.

The app for Safari has two icons, drawn from the same shapes on a rounded tile: `safari/AppIcon.icon` for macOS 26 and later, and `safari/AppIcon.svg` for older versions. After changing the logo, change the shapes in both and compile them on a Mac. Commit the compiled files, `safari/Assets.car` and `safari/AppIcon.icns`, too, since the build copies them into the app.

`AppIcon.icon` is a folder that Icon Composer can open. macOS uses it to draw the light, dark, clear and tinted styles of the icon. Its `Assets` folder has an SVG for each part: `frame.svg` is the purple speech bubble with a hole for the white part, `inside.svg` is the white part and `ring.svg` is the lifebuoy. Compile it with Xcode 26 or later (the command line tools alone don't have `actool`), then replace `safari/Assets.car` with `dist/icon/Assets.car`:

```sh
mkdir -p dist/icon
xcrun actool safari/AppIcon.icon --compile dist/icon --app-icon AppIcon --platform macosx --minimum-deployment-target 26.0 --output-partial-info-plist dist/icon/partial.plist
```

Export `AppIcon.svg` with a transparent background to a folder named `AppIcon.iconset`: 16, 32, 128, 256 and 512 pixels wide as `icon_16x16.png` and so on, and each at twice the size as `icon_16x16@2x.png` and so on. Then run:

```sh
iconutil -c icns AppIcon.iconset -o safari/AppIcon.icns
```
