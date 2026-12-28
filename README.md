<img src="logo.svg" alt="" width="96">

# Twitch Stall Rescue

A browser extension for Twitch streams and chats that freeze because a connection goes silent. Some routers lose track of open connections: no more data arrives, but the browser isn't told and keeps waiting. The Low Latency option in Twitch's player settings makes the freezes worse, because less video is buffered.

When a video download gets no data for a second, the extension retries it: it requests the same piece of video again and gives the player the part it's missing. When chat gets no data for five seconds, the extension checks its connection. That usually brings back the missing messages, and if there's no answer within ten seconds, Twitch reconnects to chat. It works in Chrome, Edge, Firefox and Safari. There's also a [userscript](#userscript) that does the same.

## Install

Download the file for your browser from the [latest release](https://github.com/Mahir007/twitch-stall-rescue/releases/latest):

- Firefox: `twitch-stall-rescue.xpi`. See [Firefox](#firefox).
- Chrome and Edge: `twitch-stall-rescue.zip`. See [Chrome and Edge](#chrome-and-edge). There's also a `.crx`, which updates by itself. On Windows and macOS it needs administrator rights to set up. See [Installing the crx](#installing-the-crx).
- Safari: `twitch-stall-rescue-safari.zip`. You have to turn the extension on again each time you open Safari. See [Safari](#safari).
- Userscript managers (Tampermonkey, Violentmonkey and Userscripts): `twitch-stall-rescue.user.js`. In Safari, this stays on, unlike the extension. See [Userscript](#userscript).

After installing or updating, reload any open Twitch tabs. Firefox updates the extension by itself, and Chrome and Edge do if you installed the `.crx`. Tampermonkey and Violentmonkey update the userscript. For everything else, the sections below say how to update.

### Firefox

Needs Firefox 142 or later. Open the `.xpi` in Firefox and choose Add.

### Chrome and Edge

Needs Chrome or Edge 111 or later.

1. Extract the zip to a folder you'll keep. The browser loads the extension from there.
2. Open `chrome://extensions` or `edge://extensions` and turn on Developer mode.
3. Choose Load unpacked and select the folder.

To update, replace the files in the folder and press the extension's reload button on the extensions page.

### Safari

Needs Safari 18 or later on macOS 13 or later. The extension comes in an app that isn't signed with a paid Apple developer account, so macOS and Safari ask you to allow it.

1. Extract the zip, move Twitch Stall Rescue to the Applications folder and open it.
2. macOS says it couldn't verify the app. Choose Done, go to System Settings > Privacy & Security, scroll down and choose Open Anyway. The app only shows steps 3 to 6, so you can close it, but keep it in the Applications folder.
3. In Safari's settings, open Advanced and turn on Show features for web developers.
4. In the Developer tab, turn on Allow unsigned extensions.
5. In the Extensions tab, turn on Twitch Stall Rescue.
6. Open twitch.tv, click the extension's button next to the address bar and choose Always Allow on This Website.

When Safari quits, it stops allowing unsigned extensions and turns Twitch Stall Rescue off. The next time you open Safari, repeat steps 4 and 5, and step 6 if there's a warning sign on the extension's button. Closing Safari's windows doesn't quit it. The [userscript](#userscript) doesn't have to be turned on again.

To update, quit Safari, replace the app with the new version and follow the steps again, except step 3. To uninstall, delete the app.

#### Without the app

Safari 18.4 or later can also load `twitch-stall-rescue.zip`, the file for Chrome and Edge, as a temporary extension:

1. In Safari's settings, open Advanced and turn on Show features for web developers.
2. In the Developer tab, choose Add Temporary Extension and select the zip. You don't have to extract it.
3. Open twitch.tv, click the extension's button next to the address bar and choose Always Allow on This Website.

It's removed when you quit Safari, or after 24 hours. Then you have to repeat steps 2 and 3.

### Userscript

A userscript is a script that another extension, called a userscript manager, runs on a website. If you use the Twitch Stall Rescue userscript, turn off the extension, because together they can send too many retries.

In Chrome, Edge and Firefox:

1. Install [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/).
2. In Chrome, open the manager's details on `chrome://extensions` and turn on Allow User Scripts. In Edge, turn on Developer mode on `edge://extensions`.
3. Open [twitch-stall-rescue.user.js](https://github.com/Mahir007/twitch-stall-rescue/releases/latest/download/twitch-stall-rescue.user.js) and choose Install.

In Safari on a Mac, use Userscripts, which is free, or Tampermonkey, which costs money but updates the script by itself. Both are in the App Store.

With [Userscripts](https://apps.apple.com/app/userscripts/id1463298887):

1. Install Userscripts and turn it on in the Extensions tab of Safari's settings.
2. Download [twitch-stall-rescue.user.js](https://github.com/Mahir007/twitch-stall-rescue/releases/latest/download/twitch-stall-rescue.user.js).
3. Click the Userscripts button next to the address bar, then the folder button. Move the file to the folder that opens.
4. Go back to Safari and open twitch.tv. Click the Userscripts button and choose Always Allow on This Website.

To update the script, click the Userscripts button, then the cloud button, and choose Check Updates.

With [Tampermonkey](https://apps.apple.com/app/tampermonkey/id6738342400):

1. Install Tampermonkey and turn it on in the Extensions tab of Safari's settings.
2. Open twitch.tv, click the Tampermonkey button next to the address bar and choose Always Allow on This Website.
3. Click the button again, choose Dashboard and open the Utilities tab.
4. Under Import from URL, paste this address and choose Install:

   ```
   https://github.com/Mahir007/twitch-stall-rescue/releases/latest/download/twitch-stall-rescue.user.js
   ```

5. Tampermonkey asks for access to github.com, which it also needs for updates. Choose Ok, then Always Allow, then Install next to the address again.
6. On the page that opens, choose Install.

The script hasn't been tested on an iPhone or iPad.

## What it does and doesn't do

It only runs on twitch.tv, and only changes how live video is downloaded and how chat stays connected, not past broadcasts or clips. When Twitch has to reconnect to chat, messages sent in the meantime are lost. It doesn't collect any data. There are no settings.

Each time a retry brings the video back, it writes a message such as `Twitch Stall Rescue video Continued with a new request after 1.1 s without data` to the browser console. It also writes one when Twitch has to reconnect to chat, but not when the messages come back by themselves.

## Troubleshooting

### The stream still freezes

Open the browser's developer tools (F12, or Cmd+Option+I on a Mac; in Safari, first turn on Show features for web developers in the Advanced tab of its settings) and look for `Twitch Stall Rescue video` in the Console tab around the time of a freeze.

- If it's there, the extension or userscript got the video back, but maybe too late for the player. Turn off Low Latency in the player's settings to give it more time.
- If it isn't there, check that the extension or userscript is turned on and reload the tab. If it was already on, the retries failed too, or the cause is something else, such as a slow connection. Lowering the video quality helps with a slow connection.

The userscript can also start too late. If Twitch's player loads first, the script does nothing for the video until you reload the tab. If this keeps happening, it depends on your userscript manager:

- Tampermonkey, except in Safari: in its settings, set Config mode to Advanced. Then, under Security, set Content Script API to UserScripts API Dynamic and press Save.
- Violentmonkey: in its settings, under Advanced, turn on `Alternative <page> mode`. In Chrome and Edge, the script can still be late the first time you open a channel, so reload the tab.
- Tampermonkey in Safari and Userscripts: they have no setting for this, so you can only reload the tab. Userscripts is [waiting for Safari to add the API it needs](https://github.com/quoid/userscripts/issues/756).

### Twitch doesn't load or play

Turn Twitch Stall Rescue off and reload the page. If Twitch then works, another extension that changes the player, such as an ad blocker made for Twitch, may be clashing with it. Turn off the other extension, turn Twitch Stall Rescue back on and reload.

For anything else, open an [issue](https://github.com/Mahir007/twitch-stall-rescue/issues).

## Installing the crx

`twitch-stall-rescue.crx`, in the [latest release](https://github.com/Mahir007/twitch-stall-rescue/releases/latest), is the extension packed as one file, for Chrome and Edge 111 or later. Unlike the zip, it updates by itself, and you don't have to keep an extracted folder for the browser to load it from.

On Windows and macOS, the browsers block or turn off a `.crx` that isn't from their store, unless a policy, a setting meant for administrators, allows the extension's ID. The ID of Twitch Stall Rescue is `ecapahjpjpecjhlfddgkbabfpinenppe`. With a policy set, the browser says it's managed by your organization and can turn off some settings, such as Secure DNS, until you remove the policy.

Linux doesn't need the policy, so go straight to [Install it](#install-it).

### Allow it on Windows

Open a terminal as administrator. Run the first line for Chrome or the second for Edge:

```powershell
reg add "HKLM\Software\Policies\Google\Chrome\ExtensionInstallAllowlist" /v 1000 /d ecapahjpjpecjhlfddgkbabfpinenppe
reg add "HKLM\Software\Policies\Microsoft\Edge\ExtensionInstallAllowlist" /v 1000 /d ecapahjpjpecjhlfddgkbabfpinenppe
```

The entries are numbered. If it asks to overwrite the value, 1000 is taken: answer no, and use another number here and when you remove the policy.

Then restart the browser.

### Allow it on macOS

macOS only accepts the policy from a configuration profile, which you have to approve in System Settings. [allow-crx.mobileconfig](macos/allow-crx.mobileconfig) allows the extension in both Chrome and Edge. Download and open it:

```sh
curl -fLO https://raw.githubusercontent.com/Mahir007/twitch-stall-rescue/main/macos/allow-crx.mobileconfig
open allow-crx.mobileconfig
```

In System Settings, go to General > Device Management (Privacy & Security > Profiles before macOS 15), double-click Allow Twitch Stall Rescue and choose Install. Then restart the browser.

### Install it

1. Open `chrome://extensions` or `edge://extensions` and turn on Developer mode.
2. Drag the `.crx` onto the page and choose Add extension.

The browser checks for updates every few hours. To update right away, press Update on the extensions page, which needs Developer mode. On Windows and macOS, keep the policy, or the browser turns the extension off.

If the browser blocks it or turns it off on Windows or macOS, open `chrome://policy` or `edge://policy`. If `ExtensionInstallAllowlist` isn't listed there, set the policy again and restart the browser.

### Remove the policy

If you stop using the `.crx`, remove the extension on the extensions page, then the policy, so the browser is no longer managed. Restart the browser afterwards.

On Windows, in a terminal opened as administrator, run the first line for Chrome or the second for Edge, with your own number if you didn't use 1000:

```powershell
reg delete "HKLM\Software\Policies\Google\Chrome\ExtensionInstallAllowlist" /v 1000 /f
reg delete "HKLM\Software\Policies\Microsoft\Edge\ExtensionInstallAllowlist" /v 1000 /f
```

On macOS:

```sh
sudo profiles remove -identifier io.github.mahir007.twitch-stall-rescue
```
