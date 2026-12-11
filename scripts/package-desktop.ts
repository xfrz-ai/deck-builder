// Packages dist-desktop/ (from build-desktop.ts) into the desktop app for the
// machine it runs on:
// - macOS: dist-desktop/app/WKND Deck-<version>-arm64.dmg (Apple Silicon) and
//   WKND Deck-<version>-x64.dmg (Intel), each with a .zip, plus the .apps in
//   dist-desktop/app/mac-arm64/ and mac/.
// - Windows: dist-desktop/app/WKND-Deck-Setup-<version>-x64.exe, an installer
//   that needs no admin rights (it installs for the current user).
// WKND_DECK_APP_OUT writes them elsewhere, e.g. while a release upload is
// still reading dist-desktop/app/.
//
// The app holds only the shell and the bundle (no node_modules: everything is
// bundled). The Mac app is ad-hoc signed, which Apple Silicon requires to run
// at all; with a Developer ID certificate it can later be signed and
// notarized. The Windows installer is unsigned, so SmartScreen asks once
// ("More info" → "Run anyway") until it is signed with a code signing
// certificate.

import { existsSync } from "node:fs";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Arch, build, Platform } from "electron-builder";

const root = resolve(__dirname, "..");
const outDir = join(root, "dist-desktop");
const stage = join(outDir, "stage");
const appDir = process.env.WKND_DECK_APP_OUT ? resolve(process.env.WKND_DECK_APP_OUT) : join(outDir, "app");

async function main() {
  const rootPackage = JSON.parse(await readFile(join(root, "package.json"), "utf8")) as {
    version: string;
    devDependencies: Record<string, string>;
  };

  // A minimal app folder, so electron-builder doesn't pack the web project's dependencies.
  await rm(stage, { recursive: true, force: true });
  await mkdir(stage, { recursive: true });
  await cp(join(outDir, "shell.cjs"), join(stage, "shell.cjs"));
  await writeFile(join(stage, "package.json"), JSON.stringify({
    name: "wknd-deck",
    productName: "WKND Deck",
    version: rootPackage.version,
    description: "WKND presentation builder with your own Claude Code or Codex.",
    author: "WKND",
    main: "shell.cjs",
  }, null, 2));

  const windows = process.platform === "win32";
  // Mac: one app per architecture, Apple Silicon and Intel.
  const arches = windows ? [Arch.x64] : [Arch.arm64, Arch.x64];
  for (const arch of arches) await packageFor(arch, windows, rootPackage.devDependencies.electron);
  console.log(`Packaged ${appDir}`);
}

async function packageFor(arch: Arch, windows: boolean, electronVersion: string) {
  // The installed Electron only fits this machine's architecture.
  const installedElectron = join(root, "node_modules/electron/dist");
  const reuseElectron = existsSync(installedElectron) && Arch[arch] === process.arch;
  await build({
    targets: windows ? Platform.WINDOWS.createTarget(["nsis"], arch) : Platform.MAC.createTarget(["dmg", "zip"], arch),
    projectDir: stage,
    config: {
      appId: "com.weekendinc.wknd-deck",
      productName: "WKND Deck",
      electronVersion,
      // Reuse the installed Electron instead of downloading it again; for the
      // other architecture, or where npm left none (as on CI),
      // electron-builder downloads the same version.
      ...(reuseElectron ? { electronDist: installedElectron } : {}),
      directories: { output: appDir },
      files: ["shell.cjs", "package.json"],
      extraResources: [{ from: join(outDir, "bundle"), to: "bundle" }],
      asar: true,
      mac: {
        category: "public.app-category.productivity",
        // 1024px PNG with the artwork already in the macOS rounded shape
        // (824px, centred); electron-builder makes the .icns from it.
        icon: join(root, "electron/icon.png"),
        // Ad-hoc signature: free, enough to run on Apple Silicon. Gatekeeper
        // still asks once ("Open Anyway") for downloaded copies.
        identity: "-",
        hardenedRuntime: false,
        notarize: false,
      },
      // Arch in every name, so the Intel DMG reads "-x64" instead of none.
      dmg: { title: "WKND Deck", artifactName: "${productName}-${version}-${arch}.${ext}" },
      win: {
        // The full square artwork; electron-builder makes the .ico from it.
        icon: join(root, "electron/icon-source.png"),
        artifactName: "WKND-Deck-Setup-${version}-${arch}.${ext}",
      },
      nsis: {
        oneClick: true,
        perMachine: false,
        shortcutName: "WKND Deck",
      },
      publish: null,
    },
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
