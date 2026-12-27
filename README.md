# Twitch Stall Rescue

A browser extension for Twitch streams that freeze because a connection goes silent. Some routers lose track of open connections: no more data arrives, but the browser isn't told and keeps waiting. It shows most with Low Latency on in Twitch's player settings.

When a video download gets no data for a second, the extension retries it: it requests the same piece of video over a new connection and gives the player the part it's missing. It works in Chrome, Edge and Firefox.

## Install

Download [twitch-stall-rescue.zip](https://github.com/Mahir007/twitch-stall-rescue/releases/latest/download/twitch-stall-rescue.zip).

### Chrome and Edge

1. Extract the zip to a folder you'll keep. The browser loads the extension from there.
2. Open `chrome://extensions` or `edge://extensions` and turn on Developer mode.
3. Choose Load unpacked and select the folder.
4. Reload any open Twitch tabs.

To update, replace the files in the folder and reload the extension on the same page.

### Firefox

Needs Firefox 142 or later. Mozilla hasn't signed this extension, so Firefox removes it when it restarts, and you have to load it again.

1. Open `about:debugging#/runtime/this-firefox`.
2. Choose Load Temporary Add-on and select the zip.
3. Reload any open Twitch tabs.

Firefox Developer Edition, Nightly and ESR can install it permanently. Set `xpinstall.signatures.required` to `false` in `about:config`, then choose Install Add-on From File from the gear menu in `about:addons`.

## What it does and doesn't do

It has no settings. Each time it helps, it writes `[Twitch Stall Rescue] No data for 1.0 s, carried on over a new connection.` to the browser console.

It only runs on twitch.tv, and only changes how live video is downloaded, not past broadcasts, clips or chat. It doesn't collect or send anything.

It retries each piece of video up to three times, and each stream up to 12 times a minute.

## Troubleshooting

### The stream still freezes

Look for `[Twitch Stall Rescue]` in the browser console (F12) around the time of a freeze. If it isn't there, either new connections went silent too or the cause is something else, such as a slow connection. If it is there, the retry worked but may have come too late for the player.

### Twitch doesn't load or play

Turn this extension off and reload the page. If that helps, it may be clashing with another extension that changes Twitch's player, such as an ad blocker made for Twitch. Turn those off and try again with this one on.
