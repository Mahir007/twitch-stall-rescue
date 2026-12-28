export function userscript({ manifest, version, code }) {
  const { name, description, author, homepage_url: home, content_scripts: [{ matches }], browser_specific_settings: { gecko } } = manifest;
  const raw = home.replace("github.com", "raw.githubusercontent.com");
  const latest = new URL("twitch-stall-rescue.user.js", gecko.update_url).href;
  const metadata = [
    ["name", name],
    ["namespace", home],
    ["version", version],
    ["description", description],
    ["author", author],
    ["license", "MIT"],
    ["homepageURL", home],
    ["supportURL", `${home}/issues`],
    ["icon", `${raw}/main/extension/icons/128.png`],
    ...matches.map((match) => ["match", match]),
    ["run-at", "document-start"],
    // The script has to replace the page's own Worker. "none" keeps Tampermonkey in the page,
    // and "page" does the same for the other two.
    ["grant", "none"],
    ["inject-into", "page"],
    // Userscripts only updates a script that has both.
    ["updateURL", latest],
    ["downloadURL", latest],
  ];
  const lines = metadata.map(([key, value]) => `// @${key.padEnd(12)} ${value}`);
  return ["// ==UserScript==", ...lines, "// ==/UserScript==", "", code.trimEnd(), ""].join("\n");
}
