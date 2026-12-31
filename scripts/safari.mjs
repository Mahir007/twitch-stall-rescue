import { execFile } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";

const NAME = "Twitch Stall Rescue";
const ID = "io.github.mahir007.twitch-stall-rescue";
// Safari 18, the first to run content scripts in the page's own world, needs macOS 13.
const MACOS = "13.0";
const SAFARI = "18.0";
// haswell is x86-64-v3, a name Swift doesn't know. Every Intel Mac that runs macOS 13 has AVX2.
const CPUS = { arm64: "apple-m1", x86_64: "haswell" };

export async function buildApp({ version, isFast, extensionZip, sources, archive, time }) {
  const run = (command, args, options) => promisify(execFile)(command, args, options);
  const temp = realpathSync(mkdtempSync(join(tmpdir(), "stall-rescue-app-")));
  try {
    const app = join(temp, `${NAME}.app`);
    const appex = join(app, "Contents/PlugIns", `${NAME} Extension.appex`);
    const number = version.split(/[-+]/)[0];
    const paths = { [sources]: "safari", [temp]: ".", [process.cwd()]: "." };
    const debug = ["-Onone", "-g", ...Object.entries(paths).flatMap((map) => ["-file-prefix-map", map.join("=")]),
      // swiftc saves its own options for the debugger, with the build folder's path in them.
      "-Xfrontend", "-no-serialize-debugging-options",
      // Without this, the binary's UUID is different in every build.
      "-Xlinker", "-reproducible"];
    const dsym = (bundle) => join(temp, `${basename(bundle)}.dSYM`);

    const writeInfo = async (bundle, info) => {
      const path = join(bundle, "Contents/Info.plist");
      writeFileSync(path, JSON.stringify({
        CFBundleDevelopmentRegion: "en", CFBundleInfoDictionaryVersion: "6.0", CFBundleName: NAME, CFBundleDisplayName: NAME,
        CFBundleShortVersionString: version, CFBundleVersion: number, CFBundleSupportedPlatforms: ["MacOSX"],
        LSMinimumSystemVersion: MACOS, ...info,
      }));
      await run("plutil", ["-convert", "xml1", path]);
    };
    const compile = async (source, bundle, executable, flags = []) => {
      const slices = await Promise.all(Object.entries(CPUS).map(async ([arch, cpu]) => {
        const slice = join(temp, `${source}-${arch}`);
        await run("swiftc", ["-parse-as-library", "-module-name", source, "-target", `${arch}-apple-macosx${MACOS}`, "-target-cpu", cpu,
          ...(isFast ? debug : ["-O", "-Xlinker", "-dead_strip"]), ...flags,
          join(sources, `${source}.swift`), "-o", slice]);
        return slice;
      }));
      const path = join(bundle, "Contents/MacOS", executable);
      await run("lipo", ["-create", ...slices, "-output", path]);
      if (!isFast) {
        await run("strip", [path]);
        return;
      }
      // swiftc deletes its object files, so dsymutil can't run on the universal binary. The binary only
      // has their paths, which are different in every build.
      const dwarf = "Contents/Resources/DWARF";
      mkdirSync(join(dsym(bundle), dwarf), { recursive: true });
      copyFileSync(`${slices[0]}.dSYM/Contents/Info.plist`, join(dsym(bundle), "Contents/Info.plist"));
      await run("lipo", ["-create", ...slices.map((slice) => join(`${slice}.dSYM`, dwarf, basename(slice))), "-output", join(dsym(bundle), dwarf, executable)]);
      await run("strip", ["-S", path]);
    };

    for (const bundle of [app, appex]) {
      mkdirSync(join(bundle, "Contents/MacOS"), { recursive: true });
      mkdirSync(join(bundle, "Contents/Resources"));
    }
    await writeInfo(app, {
      CFBundleIdentifier: ID, CFBundleExecutable: NAME, CFBundlePackageType: "APPL", CFBundleIconFile: "AppIcon", CFBundleIconName: "AppIcon",
      LSApplicationCategoryType: "public.app-category.utilities",
    });
    await writeInfo(appex, {
      CFBundleIdentifier: `${ID}.extension`, CFBundleExecutable: `${NAME} Extension`, CFBundlePackageType: "XPC!",
      NSExtension: { NSExtensionPointIdentifier: "com.apple.Safari.web-extension", NSExtensionPrincipalClass: "ExtensionHandler" },
    });
    for (const icon of ["Assets.car", "AppIcon.icns"]) copyFileSync(join(sources, icon), join(app, "Contents/Resources", icon));

    const resources = join(appex, "Contents/Resources");
    await run("unzip", ["-q", extensionZip, "-d", resources]);
    const manifest = JSON.parse(readFileSync(join(resources, "manifest.json"), "utf8"));
    delete manifest.minimum_chrome_version;
    manifest.browser_specific_settings = { safari: { strict_min_version: SAFARI } };
    writeFileSync(join(resources, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

    await Promise.all([
      compile("App", app, NAME),
      compile("Extension", appex, `${NAME} Extension`, ["-application-extension", "-Xlinker", "-e", "-Xlinker", "_NSExtensionMain"]),
    ]);

    // Ad hoc signatures: Apple silicon needs one, and Safari only loads extensions that run in the sandbox.
    await run("codesign", ["--force", "--sign", "-", "--entitlements", join(sources, "Extension.entitlements"), appex]);
    await run("codesign", ["--force", "--sign", "-", app]);

    // The same files, order, owners and times give the same archive.
    const env = { ...process.env, TZ: "UTC", LC_ALL: "C" };
    const stamp = new Date(time).toISOString().replace(/^(\d+)-(\d+)-(\d+)T(\d+):(\d+):(\d+).*/, "$1$2$3$4$5.$6");
    const bundles = [app, ...(isFast ? [dsym(app), dsym(appex)] : [])].map((path) => basename(path));
    await run("find", [...bundles, "-exec", "touch", "-h", "-t", stamp, "{}", "+"], { cwd: temp, env });
    const { stdout } = await run("find", bundles, { cwd: temp, env });
    rmSync(archive, { force: true });
    await run("bsdtar", ["-cJf", archive, "--options", `xz:compression-level=${isFast ? 0 : 9},xz:threads=0`,
      "--format", "ustar", "--uid", "0", "--gid", "0", "--uname", "", "--gname", "", "--no-mac-metadata", "--no-recursion",
      ...stdout.trim().split("\n").sort()], { cwd: temp, env });
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
