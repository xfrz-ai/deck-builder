// The slide renderer of a source checkout (`npm run deck-service`): headless
// Chrome, driven over the DevTools protocol, takes pictures of the app's
// /render page served by `next dev`. The desktop app renders with Electron
// instead (electron/slide-renderer.ts).

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { RENDER_HEIGHT, RENDER_STATE_SCRIPT, RENDER_TIMEOUT_MS, RENDER_WIDTH, RenderUnavailableError, withTimeout, type SlideRenderer } from "@/lib/deck-service/render-contract";

const CHROME_PATHS = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  ...(process.platform === "win32"
    ? [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(Boolean).flatMap((base) => [
      `${base}\\Google\\Chrome\\Application\\chrome.exe`,
      `${base}\\Microsoft\\Edge\\Application\\msedge.exe`,
    ])
    : []),
];
// Chrome closes after this long without a render.
const IDLE_MS = 60_000;

export function findChrome() {
  const configured = process.env.CHROME_PATH;
  if (configured) return existsSync(configured) ? configured : null;
  return CHROME_PATHS.find((path) => existsSync(path)) ?? null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

class Cdp {
  private next = 1;
  private pending = new Map<number, { resolve: (value: Record<string, unknown>) => void; reject: (error: Error) => void }>();
  constructor(private socket: WebSocket) {
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as { id?: number; result?: Record<string, unknown>; error?: { message: string } };
      const waiting = message.id === undefined ? undefined : this.pending.get(message.id);
      if (!waiting) return;
      this.pending.delete(message.id!);
      if (message.error) waiting.reject(new Error(message.error.message));
      else waiting.resolve(message.result ?? {});
    });
    socket.addEventListener("close", () => {
      for (const waiting of this.pending.values()) waiting.reject(new Error("Chrome closed the connection."));
      this.pending.clear();
    });
  }
  send(method: string, params: Record<string, unknown> = {}, sessionId?: string) {
    const id = this.next++;
    return new Promise<Record<string, unknown>>((resolve, reject) => {
      // A closed socket never answers, so the call would wait forever.
      if (this.socket.readyState !== WebSocket.OPEN) {
        reject(new Error("Chrome closed the connection."));
        return;
      }
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
}

export function createChromeRenderer(executable: string, appUrl: string): SlideRenderer {
  let browser: Promise<{ child: ChildProcess; cdp: Cdp; socket: WebSocket; profile: string }> | null = null;
  let idle: NodeJS.Timeout | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  let waiting = 0;

  async function launch() {
    const profile = await mkdtemp(join(tmpdir(), "wknd-deck-render-"));
    const child = spawn(executable, [
      "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
      "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
    ], { stdio: "ignore" });
    const portFile = join(profile, "DevToolsActivePort");
    const deadline = Date.now() + 15_000;
    let endpoint = "";
    while (!endpoint && Date.now() < deadline) {
      const text = await readFile(portFile, "utf8").catch(() => "");
      const [port, path] = text.trim().split("\n");
      if (port && path) endpoint = `ws://127.0.0.1:${port}${path}`;
      else await sleep(100);
    }
    if (!endpoint) {
      child.kill();
      throw new RenderUnavailableError(`Chrome at ${executable} did not start.`);
    }
    const socket = new WebSocket(endpoint);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", () => reject(new RenderUnavailableError("Could not connect to Chrome.")), { once: true });
    });
    child.once("exit", () => { browser = null; });
    return { child, cdp: new Cdp(socket), socket, profile };
  }

  async function shutdown() {
    const running = browser;
    browser = null;
    if (!running) return;
    const { child, socket, profile } = await running.catch(() => ({ child: null, socket: null, profile: null }));
    socket?.close();
    child?.kill();
    if (profile) await rm(profile, { recursive: true, force: true }).catch(() => undefined);
  }

  async function captureNow(url: string) {
    // `next dev` has to be running for the page to exist.
    try {
      await fetch(appUrl, { method: "HEAD", signal: AbortSignal.timeout(5_000) });
    } catch {
      throw new RenderUnavailableError(`Rendering needs the web app at ${appUrl}. Start it with \`npm run dev\`, or open the WKND Deck app.`);
    }
    browser ??= launch();
    const { cdp } = await browser.catch((error) => { browser = null; throw error; });
    const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" }) as { targetId: string };
    try {
      const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true }) as { sessionId: string };
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: RENDER_WIDTH, height: RENDER_HEIGHT, deviceScaleFactor: 1, mobile: false }, sessionId);
      await cdp.send("Page.navigate", { url }, sessionId);
      const deadline = Date.now() + RENDER_TIMEOUT_MS;
      for (;;) {
        const { result } = await cdp.send("Runtime.evaluate", { expression: RENDER_STATE_SCRIPT, returnByValue: true }, sessionId) as { result?: { value?: [string | null, string] } };
        const [state, message] = result?.value ?? [null, ""];
        if (state === "ready") break;
        if (state === "error") throw new Error(message || "The slide could not be drawn.");
        if (Date.now() > deadline) throw new Error(`The slide did not finish drawing within ${RENDER_TIMEOUT_MS / 1000} seconds.`);
        await sleep(100);
      }
      const { data } = await cdp.send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: RENDER_WIDTH, height: RENDER_HEIGHT, scale: 1 } }, sessionId) as { data: string };
      return new Uint8Array(Buffer.from(data, "base64"));
    } finally {
      await cdp.send("Target.closeTarget", { targetId }).catch(() => undefined);
    }
  }

  return {
    capture(url) {
      clearTimeout(idle);
      waiting++;
      // A capture that hangs (Chrome stuck or gone) restarts Chrome, so the
      // next one gets a fresh browser instead of waiting behind it.
      const run = queue.then(() => withTimeout(captureNow(url), RENDER_TIMEOUT_MS + 15_000, () => void shutdown()));
      queue = run.catch(() => undefined).then(() => {
        waiting--;
        // Only once nothing is queued, so Chrome never closes mid-render.
        clearTimeout(idle);
        if (waiting === 0) {
          idle = setTimeout(() => void shutdown(), IDLE_MS);
          idle.unref?.();
        }
      });
      return run;
    },
    async close() {
      clearTimeout(idle);
      await shutdown();
    },
  };
}
