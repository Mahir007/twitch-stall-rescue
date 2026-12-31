# Installing the .crx in Chrome and Edge

`twitch-stall-rescue.crx`, in the
[latest release](https://github.com/Mahir007/twitch-stall-rescue/releases/latest), is the extension
packed as one file.

If you don't have admin rights or don't want to set a policy,
[install the zip](../README.md#chrome-and-edge) instead. You have to update it by hand.

On Windows and macOS, the browsers block or turn off a `.crx` that isn't from their store, unless a
policy, a setting meant for administrators, allows the extension's ID. The ID of Twitch Stall Rescue
is `ecapahjpjpecjhlfddgkbabfpinenppe`. With a policy set, the browser says it's managed by your
organization and can turn off some settings, such as Secure DNS, until you remove the policy.

Linux doesn't need the policy, so go straight to [Install it](#install-it).

## Allow it on Windows

Open a terminal as administrator and run the command for your browser.

Chrome:

```powershell
reg add "HKLM\Software\Policies\Google\Chrome\ExtensionInstallAllowlist" /v 1001 /d ecapahjpjpecjhlfddgkbabfpinenppe
```

Edge:

```powershell
reg add "HKLM\Software\Policies\Microsoft\Edge\ExtensionInstallAllowlist" /v 1001 /d ecapahjpjpecjhlfddgkbabfpinenppe
```

The entries are numbered. If it asks to overwrite the value, 1001 is taken: answer no, and use
another number here and when you remove the policy.

Then restart the browser.

## Allow it on macOS

macOS only accepts the policy from a configuration profile, which you have to approve in System
Settings. [allow-crx.mobileconfig](../macos/allow-crx.mobileconfig) allows the extension in both
Chrome and Edge. Download and open it:

```sh
curl -fLO https://raw.githubusercontent.com/Mahir007/twitch-stall-rescue/main/macos/allow-crx.mobileconfig
open allow-crx.mobileconfig
```

In System Settings, go to General > Device Management (Privacy & Security > Profiles before macOS
15), double-click Allow Twitch Stall Rescue and choose Install. Then restart the browser.

## Install it

1. In the [latest release](https://github.com/Mahir007/twitch-stall-rescue/releases/latest),
   right-click the `.crx` and choose Save Link As. If you click it instead, the browser tries to
   install it from the link and shows an error.
2. Open `chrome://extensions` or `edge://extensions` and turn on Developer mode.
3. Drag the `.crx` onto the page and choose Add extension.
4. Reload any open Twitch tabs.

The browser checks for updates every few hours. To update right away, press Update on the extensions
page, which needs Developer mode. On Windows and macOS, keep the policy, or the browser turns the
extension off.

If the browser blocks it or turns it off on Windows or macOS, open `chrome://policy` or
`edge://policy`. If `ExtensionInstallAllowlist` isn't listed there, set the policy again and restart
the browser.

## Remove the policy

If you stop using the `.crx`, remove the extension on the extensions page, then the policy, so the
browser is no longer managed. Restart the browser afterwards.

On Windows, open a terminal as administrator and run the command for your browser, with your own
number if you didn't use 1001.

Chrome:

```powershell
reg delete "HKLM\Software\Policies\Google\Chrome\ExtensionInstallAllowlist" /v 1001 /f
```

Edge:

```powershell
reg delete "HKLM\Software\Policies\Microsoft\Edge\ExtensionInstallAllowlist" /v 1001 /f
```

On macOS:

```sh
sudo profiles remove -identifier io.github.mahir007.twitch-stall-rescue
```
