# Contributing

The extension is the `extension` folder. It has no dependencies and no compile step, and all the browsers use the same files. To try a change, load that folder with Load unpacked in `chrome://extensions` or `edge://extensions`. In Firefox, open `about:debugging#/runtime/this-firefox`, choose Load Temporary Add-on and select its `manifest.json`. In Safari's settings, turn on Show features for web developers in the Advanced tab, then choose Add Temporary Extension in the Developer tab and select the folder.

Users get the extension for Safari in an app, because Safari removes a temporary extension when it quits. An app's extension stays installed, although users have to turn it on again after Safari quits. The app's code is in the `safari` folder. To try a change to the app, commit it, because the build packs the last commit. Then run the [build](#build-and-release) on a Mac and install the app as the [README](README.md#safari) says.

## How it works

Live video comes in segments, files with a few seconds of video each. Sometimes a segment's download goes silent, and the player freezes while it waits. Twitch's player calls `fetch()` in a web worker made from a blob, where a content script can't run. So `extension/rescue.js` runs in the page before Twitch's scripts, replaces `Worker`, and adds its own `fetch()` to the start of the worker's code. The replacement passes everything through except GET requests for live video segments, which `isVideo()` recognises by their URL.

When a segment gets no data for one second, it's requested again. The first request stays open meanwhile, because its data can start arriving again. The new request starts from the beginning of the segment, and the bytes the player already has are skipped. Whichever request brings new bytes first is kept and the others are closed.

A segment is retried up to three times: after one second without data, then after two more and four more. All of a player's segments together get at most 12 retries a minute, so a bad network doesn't cause a flood of requests. At either limit, the requests already open stay open.

The one-second limit comes from measurements on live streams. Healthy downloads paused for 0.52 seconds at most, and with Twitch's Low Latency setting on, the player has 2 to 3 seconds of video buffered. One second is longer than any healthy pause and leaves time for a retry.

The `install()` function in `rescue.js` replaces `fetch()`. It's copied into the worker as text, so it can't use anything outside itself.

There's also a userscript, for people who use Tampermonkey, Violentmonkey or the Userscripts app for Safari. It's `rescue.js` with a metadata block on top. `scripts/userscript.mjs` makes that block from the extension's manifest. These managers can start a script after the page's own scripts. If it starts after Twitch has made the player's worker, it does nothing for that player until the page is reloaded. That didn't happen in tests on live streams, but the Userscripts app was often only about 0.03 seconds ahead of the worker.

## Logo

The logo is `logo.svg`. Chrome doesn't accept SVG icons, so `extension/icons` has PNG exports of it, named after their size in pixels: `16.png`, `32.png`, `48.png` and `128.png`. After changing the logo, export all four with a transparent background. The logo is drawn on a 16-unit grid, so its straight edges stay sharp at these sizes.

The app for Safari has two icons, drawn from the same shapes on a rounded tile: `safari/AppIcon.icon` for macOS 26 and later, and `safari/AppIcon.svg` for older versions. After changing the logo, change the shapes in both and compile them on a Mac. Commit the compiled files too, since the build copies them into the app.

`AppIcon.icon` is a folder that Icon Composer can open. macOS uses it to draw the light, dark, clear and tinted styles of the icon. Its `Assets` folder has an SVG for each part: `frame.svg` is the purple speech bubble with a hole for the white part, `inside.svg` is the white part and `ring.svg` is the buoy. Compile it with Xcode 26 or later (the command line tools alone don't have `actool`), then replace `safari/Assets.car` with `out/Assets.car`:

```sh
mkdir out
xcrun actool safari/AppIcon.icon --compile out --app-icon AppIcon --platform macosx --minimum-deployment-target 26.0 --output-partial-info-plist out/partial.plist
```

Export `AppIcon.svg` with a transparent background to a folder named `AppIcon.iconset`: 16, 32, 128, 256 and 512 pixels wide as `icon_16x16.png` and so on, and each at twice the size as `icon_16x16@2x.png` and so on. Then run:

```sh
iconutil -c icns AppIcon.iconset -o safari/AppIcon.icns
```

## Tests

The unit tests cover the extension's script, the `.crx` packing, the userscript's metadata, the release notes and `updates.json`, the file Firefox finds updates with. They need Node 26 and Git:

```sh
node --test test/rescue.test.mjs test/crx.test.mjs test/release-notes.test.mjs test/updates.test.mjs test/userscript.test.mjs
```

The browser test starts a local server that stands in for twitch.tv, then loads the extension in Chrome, Edge and Firefox with a temporary profile, and in Safari through `safaridriver`. It needs `openssl` for the server's certificate. In a POSIX shell, such as Git Bash on Windows:

```sh
CHROME=google-chrome EDGE=microsoft-edge FIREFOX=firefox node --test test/browser.test.mjs
```

`CHROME`, `EDGE` and `FIREFOX` are commands or full paths, such as `'C:/Program Files/Google/Chrome/Application/chrome.exe'`. A browser you leave out is skipped.

To test in Safari, run `sudo safaridriver --enable` once. Then add this line to `/etc/hosts`, which sends Safari to the local server when it opens Twitch or its video host:

```
127.0.0.1 www.twitch.tv video.ttvnw.net
```

Run `SAFARI=safaridriver node --test test/browser.test.mjs`, then remove the line, because Twitch doesn't open while it's there.

Safari asks for permission before an extension runs on a site, and `safaridriver` can't give it. So the test checks that Safari accepts the extension, then tests `rescue.js` as part of the page instead of through the extension.

No test runs the userscript in a userscript manager. After changing its metadata, [build](#build-and-release) it, turn off the extension and install the `.user.js` in Tampermonkey, Violentmonkey and the Userscripts app. Then run `Worker.toString()` in the console on twitch.tv. If the script is running, the result doesn't contain `[native code]`, because the script has replaced `Worker`.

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
| `CRX_KEY` | The RSA private key that signs the `.crx`, as PEM. For a fork, make one with `openssl genrsa 2048` |
| `AMO_API_KEY`, `AMO_API_SECRET` | The JWT issuer and secret from [addons.mozilla.org](https://addons.mozilla.org/developers/addon/api/key/), which sign the `.xpi` |

The extension ID in Chrome and Edge comes from `CRX_KEY`, so keep a copy. With a new key, including a fork's, everyone has to install the extension again, and the ID has to change in the README and in `macos/allow-crx.mobileconfig`, the profile that lets Chrome and Edge on macOS run the `.crx`. `node scripts/crx.mjs <file>` prints a `.crx` file's ID.

The workflow has Mozilla sign final releases, without listing them on its add-ons site. Pre-releases aren't sent, because Mozilla accepts each `version` once and a pre-release has the same one as its final release. A pre-release's `.xpi`, or one you build yourself, can only be installed with Load Temporary Add-on, which lasts until Firefox restarts.

For a final release, the workflow also writes `updates.json`, which tells Firefox the version and where its `.xpi` is. Installed copies look for it in the latest release, at the `update_url` in `extension/manifest.json`. In a fork, change `update_url` to your repository, and the `id` above it, because Mozilla ties each `id` to one account.

The userscript's `@version` is the full version, such as `1.2.0-beta.1+abc1234`. Userscript managers look for updates in the latest release, at an address made from `homepage_url` in the manifest, so change that in a fork. The Userscripts app splits a version at its dots and counts a part that isn't a plain number, such as `0-beta`, as 0. So it doesn't update `1.2.0-beta.1` to `1.2.0`, only to a later version.
