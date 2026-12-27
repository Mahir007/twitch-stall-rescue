// Makes the extension's script a userscript for Tampermonkey, Violentmonkey and Userscripts.
// Name, description and sites come from the extension's manifest.
export function userscript({ manifest, version, code }) {
  const { name, description, author, homepage_url: home, content_scripts: [{ matches }] } = manifest;
  const latest = `${home}/releases/latest/download/twitch-stall-rescue.user.js`;
  const metadata = [
    ["name", name],
    ["namespace", home],
    ["version", version],
    ["description", description],
    ["author", author],
    ["license", "MIT"],
    ["homepageURL", home],
    ["supportURL", `${home}/issues`],
    ["icon", `${home.replace("github.com", "raw.githubusercontent.com")}/main/extension/icons/128.png`],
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
