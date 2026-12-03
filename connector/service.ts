// The web connector's services, started by the launcher (./launcher.ts) from a
// verified bundle: the desktop app's AI bridge and deck service, serving the
// online editor instead of a window.
//
//   8795  the AI bridge (child process), for paired browsers of the online editor
//   8796  the deck service (in this process)
//   8797  a local copy of the web app, which slide pictures are taken from
//
// Env, from the launcher: WKND_CONNECTOR_HOME (its folder), WKND_CONNECTOR_ORIGIN
// (the online editor), WKND_CONNECTOR_BUILD and WKND_CONNECTOR_LAUNCHER.

import { randomUUID } from "node:crypto";
import { mkdir, rename, stat, writeFile } from "node:fs/promises";
import { dirname, join, normalize, sep } from "node:path";

import { startAiBridge, startDeckService, type RunningService } from "@/electron/services";
import { fixPath } from "@/electron/shell-path";
import { startStaticServer } from "@/electron/static-server";
import { createChromeRenderer, findChrome } from "@/lib/deck-service/chrome-renderer";
import { CONNECTOR_PORTS, RESTART_EXIT_CODE } from "./constants";

const MAX_ASSET_BYTES = 50 * 1024 * 1024;

// Images aren't in the bundle, which would make it too large to serve. The
// first render that needs one fetches it from the online editor and keeps it.
export function assetCache(origin: string, cacheDir: string) {
  const pending = new Map<string, Promise<string | null>>();
  return (pathname: string): Promise<string | null> => {
    let decoded: string;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      return Promise.resolve(null);
    }
    const relative = normalize(decoded).replace(/^([/\\])+/, "");
    if (!relative.startsWith(`assets${sep}`)) return Promise.resolve(null);
    const file = join(cacheDir, relative);
    if (!file.startsWith(cacheDir + sep)) return Promise.resolve(null);

    let job = pending.get(file);
    if (!job) {
      job = (async () => {
        try {
          if ((await stat(file)).isFile()) return file;
        } catch {
          // Not fetched yet.
        }
        const response = await fetch(new URL(pathname, origin), { redirect: "error", signal: AbortSignal.timeout(30_000) });
        if (!response.ok) return null;
        const data = new Uint8Array(await response.arrayBuffer());
        if (data.byteLength > MAX_ASSET_BYTES) return null;
        await mkdir(dirname(file), { recursive: true });
        const temporary = `${file}.${randomUUID()}.tmp`;
        await writeFile(temporary, data);
        await rename(temporary, file);
        return file;
      })().finally(() => pending.delete(file));
      pending.set(file, job);
    }
    return job;
  };
}

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Start the connector with its launcher.`);
  return value;
}

async function main() {
  const home = required("WKND_CONNECTOR_HOME");
  const origin = new URL(required("WKND_CONNECTOR_ORIGIN")).origin;
  const dataDir = join(home, "data");
  const bundleDir = __dirname;
  const renderUrl = `http://127.0.0.1:${CONNECTOR_PORTS.renderSite}`;
  await fixPath();

  const services: RunningService[] = [];
  let stopping = false;
  const stopAll = async (code: number) => {
    if (stopping) return;
    stopping = true;
    await Promise.allSettled([...services].reverse().map((service) => service.stop()));
    process.exit(code);
  };
  process.on("SIGTERM", () => void stopAll(0));
  process.on("SIGINT", () => void stopAll(0));

  try {
    const site = await startStaticServer(join(bundleDir, "web"), CONNECTOR_PORTS.renderSite, { missing: assetCache(origin, join(home, "cache")) });
    services.push({ stop: () => new Promise<void>((resolve) => site.close(() => resolve())) });

    const chrome = findChrome();
    if (!chrome) console.log("Slide pictures are off: Google Chrome was not found.");
    services.push(await startDeckService({
      dataDir,
      port: CONNECTOR_PORTS.deckService,
      appUrl: origin,
      renderUrl,
      renderer: chrome ? createChromeRenderer(chrome, renderUrl) : undefined,
    }));

    services.push(startAiBridge({
      script: join(bundleDir, "ai-bridge.mjs"),
      dataDir,
      mcpBundle: join(bundleDir, "deck-mcp.mjs"),
      cliBundle: join(bundleDir, "wknd-deck.mjs"),
      skillDir: join(bundleDir, "skills", "wknd-deck"),
      playbook: join(bundleDir, "playbook.md"),
      env: {
        AI_BRIDGE_PORT: String(CONNECTOR_PORTS.bridge),
        AI_BRIDGE_WEB_ORIGINS: origin,
        WKND_CONNECTOR_BUILD: process.env.WKND_CONNECTOR_BUILD ?? "0",
        WKND_CONNECTOR_LAUNCHER: process.env.WKND_CONNECTOR_LAUNCHER ?? "0",
      },
      // A restart asked for by the editor goes through the launcher, which
      // looks for an update first.
      onExit: (code) => void stopAll(code === RESTART_EXIT_CODE ? RESTART_EXIT_CODE : 1),
    }));
    console.log(`WKND Deck connector ${process.env.WKND_CONNECTOR_BUILD ?? ""} ready for ${origin}.`);
  } catch (error) {
    console.error((error as NodeJS.ErrnoException)?.code === "EADDRINUSE"
      ? `A port WKND Deck needs (${Object.values(CONNECTOR_PORTS).join(", ")}) is used by another program.`
      : error instanceof Error ? error.message : String(error));
    await stopAll(1);
  }
}

if (require.main === module) void main();
