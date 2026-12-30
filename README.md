<div align="center">

<img src="logo.svg" width="112" alt="">

# Twitch Stall Rescue

Gets Twitch streams and chat going again when a connection stalls.

[![CI](https://github.com/Mahir007/twitch-stall-rescue/actions/workflows/ci.yml/badge.svg)](https://github.com/Mahir007/twitch-stall-rescue/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![Works in: Chrome, Edge, Firefox, Safari](https://img.shields.io/badge/works%20in-Chrome%20%7C%20Edge%20%7C%20Firefox%20%7C%20Safari-informational)

<a href="https://github.com/Mahir007/twitch-stall-rescue/releases/latest/download/twitch-stall-rescue.crx"><img src="docs/assets/chrome-badge.svg" height="48" alt="Get it for Chrome"></a>
<a href="https://github.com/Mahir007/twitch-stall-rescue/releases/latest/download/twitch-stall-rescue.xpi"><img src="docs/assets/firefox-badge.svg" height="48" alt="Get it for Firefox"></a>
<a href="https://github.com/Mahir007/twitch-stall-rescue/releases/latest/download/twitch-stall-rescue-safari.tar.xz"><img src="docs/assets/safari-badge.svg" height="48" alt="Get it for Safari"></a>
<a href="https://raw.githubusercontent.com/Mahir007/twitch-stall-rescue/updates/twitch-stall-rescue.user.js"><img src="docs/assets/userscript-badge.svg" height="48" alt="Get it as a userscript"></a>

<img src="docs/screenshots/toolbar.png" width="620" alt="Chrome's toolbar on twitch.tv, with the icon of Twitch Stall Rescue pinned to it">

</div>

Some routers lose track of open connections. The data stops, but the browser isn't told and keeps
waiting, so the stream or chat freezes. This extension notices within seconds and gets the missing
data.

## Install

Get the file for your browser from the
[latest release](https://github.com/Mahir007/twitch-stall-rescue/releases/latest). The userscript
does the same as the extension. Don't use both, because together they can send too many requests.

| File | For | Updates |
| --- | --- | --- |
| `twitch-stall-rescue.xpi` | [Firefox](#firefox) 142 or later | By itself |
| `twitch-stall-rescue.zip` | [Chrome and Edge](#chrome-and-edge) 111 or later | By hand |
| `twitch-stall-rescue.crx` | [Chrome and Edge](#chrome-and-edge) 111 or later | By itself |
| `twitch-stall-rescue-safari.tar.xz` | [Safari](#safari) 18 or later on macOS 13 or later | By hand |
| `twitch-stall-rescue.user.js` | [Tampermonkey, Violentmonkey and Userscripts](#userscript) | By itself, except in Userscripts |

After installing or updating, reload any open Twitch tabs.

### Firefox

Click the `.xpi` in Firefox, then choose Continue to Installation and Add.

Or install it from a file:

1. Right-click the `.xpi` and choose Save Link As.
2. Open `about:addons` and choose Extensions.
3. Click the gear button at the top and choose Install Add-on From File.
4. Select the `.xpi`, then choose Add.

### Chrome and Edge

On Windows and macOS, the browser blocks the `.crx` until you set a policy that allows it, which
needs admin rights. [Installing the .crx](docs/crx.md) has the steps.

The zip doesn't need a policy:

1. Extract the zip to a folder you'll keep. The browser loads the extension from there.
2. Open `chrome://extensions` or `edge://extensions` and turn on Developer mode.
3. Choose Load unpacked and select the folder.

To update, replace the files in the folder and press the extension's reload button on the
extensions page.

### Safari

The extension comes in an app that isn't signed with a paid Apple developer account, so macOS and
Safari ask you to allow it.

1. Extract the `.tar.xz`, move Twitch Stall Rescue to the Applications folder and open it.
2. macOS says it couldn't verify the app. Choose Done, go to System Settings > Privacy & Security,
   scroll down and choose Open Anyway. The app only shows steps 3 to 6, so you can close it, but
   keep it in the Applications folder.
3. In Safari's settings, open Advanced and turn on Show features for web developers.
4. In the Developer tab, turn on Allow unsigned extensions.
5. In the Extensions tab, turn on Twitch Stall Rescue.
6. Open twitch.tv, click the extension's button next to the address bar and choose Always Allow on
   This Website.

Safari turns the extension off when it quits. The next time you open it, repeat steps 4 and 5, and
step 6 if there's a warning sign on the extension's button. Closing Safari's windows doesn't quit
it. The [userscript](#userscript) stays on.

To update, quit Safari, replace the app and follow the steps again, except step 3. To uninstall,
delete the app.

Safari 18.4 or later can also load `twitch-stall-rescue.zip` without the app, until you quit Safari
or for 24 hours at most. After step 3, choose Add Temporary Extension in the Developer tab, select
the zip and do step 6.

### Userscript

A userscript is a script that another extension, a userscript manager, runs on a website.

In Chrome, Edge and Firefox:

1. Install [Tampermonkey](https://www.tampermonkey.net/) or
   [Violentmonkey](https://violentmonkey.github.io/).
2. In Chrome and Edge, open the manager's details on `chrome://extensions` or `edge://extensions`
   and turn on Allow User Scripts.
3. Open [twitch-stall-rescue.user.js](https://raw.githubusercontent.com/Mahir007/twitch-stall-rescue/updates/twitch-stall-rescue.user.js)
   and choose Install.

In Safari on a Mac, the manager can be
[Userscripts](https://apps.apple.com/app/userscripts/id1463298887), which is free, or
[Tampermonkey](https://apps.apple.com/app/tampermonkey/id6738342400), which costs money:

1. Install the manager and turn it on in the Extensions tab of Safari's settings.
2. Open [twitch-stall-rescue.user.js](https://raw.githubusercontent.com/Mahir007/twitch-stall-rescue/updates/twitch-stall-rescue.user.js),
   click the manager's button next to the address bar and choose Always Allow on This Website.
   Tampermonkey also needs this for updates.
3. In Userscripts, click the button again, choose Click to install, then Install. With
   Tampermonkey, reload the page and choose Install on the page that opens.
4. Open twitch.tv, click the button and choose Always Allow on This Website.

To update the script in Userscripts, click its button, then the cloud button, and choose Check
Updates.

The userscript hasn't been tested on an iPhone or iPad.

## What it does

| | After | What happens |
| --- | --- | --- |
| Live video | 1 second without data | It requests the same piece of video again and gives the player the part it's missing. |
| Chat | 5 seconds without data | It checks the connection, which usually brings back the missing messages. Without an answer in 10 seconds, Twitch reconnects, and messages sent in the meantime are lost. |

Each time a new request brings the video back, there's a message in the browser's console:

<img src="docs/screenshots/console.png" width="820" alt="Chrome's console with the message: Twitch Stall Rescue video Continued with a new request after 1.1 s without data">

There's also one when Twitch has to reconnect to chat.

It only runs on twitch.tv and doesn't change past broadcasts or clips. It has no settings and
doesn't collect any data.

## Troubleshooting

### The stream still freezes

Open the Console tab of the browser's developer tools: F12, or Cmd+Option+I on a Mac. Safari only
has them with Show features for web developers turned on, in the Advanced tab of its settings. Type
`Twitch Stall Rescue` in the filter box and look for a message like the one [above](#what-it-does).

If there's one from around the time of a freeze, the video came back, but maybe too late for the
player. Turn off Low Latency in the player's settings to give it more time.

If there isn't, check that the extension or userscript is turned on and reload the tab. If it was
already on, the new requests failed too, or the cause is something else. On a slow connection, a
lower video quality helps.

### The userscript starts too late

If Twitch's player loads before the userscript, the script does nothing for the video until you
reload the tab. If this keeps happening, it depends on the manager:

| Manager | What to do |
| --- | --- |
| Tampermonkey, except in Safari | In its settings, set Config mode to Advanced. Under Security, set Content Script API to UserScripts API Dynamic and press Save. |
| Violentmonkey | In its settings, under Advanced, turn on `Alternative <page> mode`. In Chrome and Edge, the script can still be late the first time you open a channel, so reload the tab. |
| Tampermonkey in Safari, and Userscripts | Reload the tab. They have no setting for this. Userscripts is [waiting for Safari to add the API it needs](https://github.com/quoid/userscripts/issues/756). |

### Twitch doesn't load or play

Turn Twitch Stall Rescue off and reload the page. If Twitch then works, another extension that
changes the player, such as an ad blocker made for Twitch, may be clashing with it. Turn off the
other extension, turn Twitch Stall Rescue back on and reload.

### Reporting a problem

Open an [issue](https://github.com/Mahir007/twitch-stall-rescue/issues) with your browser, the file
you installed, and any `Twitch Stall Rescue` messages in the console.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) covers how it works, running a change, the tests, the build and
releases.

## License

MIT. See [LICENSE](LICENSE).
