<img src="logo.svg" alt="" width="96">

# Twitch Stall Rescue

A browser extension for Twitch streams that freeze because a connection goes silent. Some routers lose track of open connections: no more data arrives, but the browser isn't told and keeps waiting. The Low Latency option in Twitch's player settings makes the freezes worse, because less video is buffered.

When a video download gets no data for a second, the extension retries it: it requests the same piece of video over a new connection and gives the player the part it's missing. It works in Chrome, Edge and Firefox.

## Install

Download the file for your browser from the [latest release](https://github.com/Mahir007/twitch-stall-rescue/releases/latest):

- Firefox: `twitch-stall-rescue.xpi`
- Chrome and Edge: `twitch-stall-rescue.zip`. There's also a `.crx`, which on Windows and macOS needs administrator rights to set up. See [Installing the crx](#installing-the-crx).

After installing or updating, reload any open Twitch tabs. The extension updates itself in Firefox, but not in Chrome or Edge.

### Firefox

Needs Firefox 142 or later. Open the `.xpi` in Firefox and choose Add.

### Chrome and Edge

Needs Chrome or Edge 111 or later.

1. Extract the zip to a folder you'll keep. The browser loads the extension from there.
2. Open `chrome://extensions` or `edge://extensions` and turn on Developer mode.
3. Choose Load unpacked and select the folder.

To update, replace the files in the folder and press the extension's reload button on the extensions page.

## What it does and doesn't do

It only runs on twitch.tv, and only changes how live video is downloaded, not past broadcasts, clips or chat. It doesn't collect any data. There are no settings.

Each time it carries on over a new connection, it writes a message such as `[Twitch Stall Rescue] No data for 1.0 s, carried on over a new connection.` to the browser console.

## Troubleshooting

### The stream still freezes

Open the browser's developer tools (F12, or Cmd+Option+I on a Mac) and look for `[Twitch Stall Rescue]` in the Console tab around the time of a freeze.

- If it's there, the extension got the video over a new connection, but maybe too late for the player. Turn off Low Latency in the player's settings to give it more time.
- If it isn't there, check that the extension is turned on and reload the tab. If it was already on, the new connections failed too, or the cause is something else, such as a slow connection. Lowering the video quality helps with a slow connection.

### Twitch doesn't load or play

Turn this extension off and reload the page. If Twitch then works, another extension that changes the player, such as an ad blocker made for Twitch, may be clashing with it. Turn off the other extension, turn this one back on and reload.

For anything else, open an [issue](https://github.com/Mahir007/twitch-stall-rescue/issues).

## Installing the crx

`twitch-stall-rescue.crx` is the extension packed as one file, for Chrome and Edge 111 or later. Unlike the zip, it doesn't need a folder that stays on your disk.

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

To update, drag the new `.crx` onto the page. You don't have to set the policy again.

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
