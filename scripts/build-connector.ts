// Builds the web connector into out/connector/, next to the online editor it
// serves, so `npm run deploy` publishes both together:
//
//   out/connector/install.sh, install.ps1   from public/connector/ (the commands the editor shows)
//   out/connector/launcher.cjs              connector/launcher.ts
//   out/connector/connector-<build>.zip     the signed bundle the launcher runs
//   out/connector/latest.json               which bundle is current
//
// The bundle holds the services (connector/service.ts), the AI bridge, the MCP
// server, the wknd-deck CLI and skill, the playbook and a copy of the web app
// without its images, which the connector fetches on first use (Cloudflare
// serves files of at most 25 MiB). It is signed with the desktop bundles' key:
// WKND_DECK_SIGNING_KEY or ~/.wknd-deck/bundle-signing-key.pem.
//
//   npx tsx scripts/build-connector.ts   after `next build`

import { createPrivateKey, sign } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { build, type BuildOptions } from "esbuild";
import JSZip from "jszip";

import { sha256, type BundleManifest } from "../electron/bundles";
import { CONNECTOR_BUNDLE_API, CONNECTOR_PATH, LAUNCHER_VERSION } from "../connector/constants";

const root = resolve(__dirname, "..");
const outDir = join(root, "out");
const targetDir = join(outDir, CONNECTOR_PATH.slice(1));
// Left out of the bundle's web copy: images (fetched on demand), test files
// and the connector's own downloads.
const WEB_EXCLUDED = ["assets", "test-data", "connector"];

const common: BuildOptions = {
  bundle: true,
  platform: "node",
  target: "node22",
  tsconfig: join(root, "tsconfig.json"),
  logLevel: "warning",
  legalComments: "none",
};
const esmBanner = { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" };

async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(entries.map(async (entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  }));
  return files.flat();
}

async function signingKey() {
  if (process.env.WKND_DECK_SIGNING_KEY) return process.env.WKND_DECK_SIGNING_KEY;
  const file = join(homedir(), ".wknd-deck", "bundle-signing-key.pem");
  return existsSync(file) ? readFile(file, "utf8") : null;
}

async function main() {
  if (!existsSync(join(outDir, "index.html"))) throw new Error("out/ is missing. Run `next build` first.");
  const key = await signingKey();
  if (!key) throw new Error("No signing key: set WKND_DECK_SIGNING_KEY or add ~/.wknd-deck/bundle-signing-key.pem. The connector only runs signed bundles.");

  const bundleDir = join(tmpdir(), `wknd-deck-connector-${process.pid}`);
  await rm(bundleDir, { recursive: true, force: true });
  await mkdir(bundleDir, { recursive: true });
  try {
    await build({ ...common, entryPoints: [join(root, "connector/service.ts")], format: "cjs", outfile: join(bundleDir, "connector.cjs"), external: ["electron"] });
    await build({ ...common, entryPoints: [join(root, "scripts/ai-bridge.mjs")], format: "esm", outfile: join(bundleDir, "ai-bridge.mjs"), banner: esmBanner });
    await build({ ...common, entryPoints: [join(root, "scripts/deck-mcp.ts")], format: "esm", outfile: join(bundleDir, "deck-mcp.mjs"), banner: esmBanner });
    await build({ ...common, entryPoints: [join(root, "scripts/wknd-deck.ts")], format: "esm", outfile: join(bundleDir, "wknd-deck.mjs"), banner: esmBanner });
    await cp(join(root, "skills/wknd-deck"), join(bundleDir, "skills/wknd-deck"), { recursive: true });
    await cp(join(root, "docs/agent-guide/playbook.md"), join(bundleDir, "playbook.md"));
    await cp(outDir, join(bundleDir, "web"), {
      recursive: true,
      filter: (source) => !WEB_EXCLUDED.includes(relative(outDir, source).split(/[\\/]/)[0]),
    });

    const packageJson = JSON.parse(await readFile(join(root, "package.json"), "utf8")) as { version: string };
    const buildNumber = Number(process.env.WKND_DECK_BUILD ?? Math.floor(Date.now() / 1000));
    if (!Number.isSafeInteger(buildNumber) || buildNumber <= 0) throw new Error("WKND_DECK_BUILD must be a positive integer.");

    const files: Record<string, string> = {};
    for (const file of (await listFiles(bundleDir)).sort()) {
      files[relative(bundleDir, file).split("\\").join("/")] = sha256(await readFile(file));
    }
    const manifest: BundleManifest = {
      format: 1,
      build: buildNumber,
      version: packageJson.version,
      shellApi: CONNECTOR_BUNDLE_API,
      createdAt: new Date().toISOString(),
      files,
    };
    const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2));
    await writeFile(join(bundleDir, "manifest.json"), manifestBytes);
    await writeFile(join(bundleDir, "manifest.sig"), sign(null, manifestBytes, createPrivateKey(key)).toString("base64"));

    const zip = new JSZip();
    for (const file of await listFiles(bundleDir)) {
      zip.file(relative(bundleDir, file).split("\\").join("/"), await readFile(file));
    }
    const zipBytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 9 } });
    if (zipBytes.byteLength > 24 * 1024 * 1024) throw new Error(`The connector bundle is ${(zipBytes.byteLength / 1048576).toFixed(1)} MiB; Cloudflare serves at most 25 MiB.`);

    await mkdir(targetDir, { recursive: true });
    for (const name of await readdir(targetDir)) {
      if (/^connector-\d+\.zip$/.test(name)) await rm(join(targetDir, name));
    }
    const file = `connector-${buildNumber}.zip`;
    await writeFile(join(targetDir, file), zipBytes);
    await build({
      ...common,
      entryPoints: [join(root, "connector/launcher.ts")],
      format: "cjs",
      outfile: join(targetDir, "launcher.cjs"),
      loader: { ".pem": "text" },
    });
    await writeFile(join(targetDir, "latest.json"), JSON.stringify({
      build: buildNumber,
      version: packageJson.version,
      api: CONNECTOR_BUNDLE_API,
      launcher: LAUNCHER_VERSION,
      file,
      sha256: sha256(zipBytes),
      size: zipBytes.byteLength,
    }, null, 2));
    console.log(`Built out/connector/ (build ${buildNumber}, ${Object.keys(files).length} files, ${(zipBytes.byteLength / 1048576).toFixed(1)} MiB, signed)`);
  } finally {
    await rm(bundleDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
