// The slide renderer of the desktop app: a hidden Electron window loads the
// app's /render page and takes a picture of it. Runs in the main process next
// to the deck service; the window closes after a minute without renders.

import { BrowserWindow } from "electron";

import { RENDER_HEIGHT, RENDER_STATE_SCRIPT, RENDER_TIMEOUT_MS, RENDER_WIDTH, withTimeout, type SlideRenderer } from "@/lib/deck-service/render-contract";

const IDLE_MS = 60_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createElectronRenderer(): SlideRenderer {
  let window: BrowserWindow | null = null;
  let idle: NodeJS.Timeout | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  let waiting = 0;

  function open() {
    if (window && !window.isDestroyed()) return window;
    window = new BrowserWindow({
      show: false,
      width: RENDER_WIDTH,
      height: RENDER_HEIGHT,
      useContentSize: true,
      frame: false,
      enableLargerThanScreen: true,
      // Offscreen rendering paints at exactly 1920×1080, whatever the screen.
      webPreferences: { offscreen: true, contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    window.webContents.setZoomFactor(1);
    window.on("closed", () => { window = null; });
    return window;
  }

  function close() {
    if (window && !window.isDestroyed()) window.destroy();
    window = null;
  }

  async function captureNow(url: string) {
    const target = open();
    await target.loadURL(url);
    const deadline = Date.now() + RENDER_TIMEOUT_MS;
    for (;;) {
      const [state, message] = await target.webContents.executeJavaScript(RENDER_STATE_SCRIPT) as [string | null, string];
      if (state === "ready") break;
      if (state === "error") throw new Error(message || "The slide could not be drawn.");
      if (Date.now() > deadline) throw new Error(`The slide did not finish drawing within ${RENDER_TIMEOUT_MS / 1000} seconds.`);
      await sleep(100);
    }
    const image = await target.webContents.capturePage({ x: 0, y: 0, width: RENDER_WIDTH, height: RENDER_HEIGHT });
    const size = image.getSize();
    const picture = size.width === RENDER_WIDTH ? image : image.resize({ width: RENDER_WIDTH, height: RENDER_HEIGHT, quality: "best" });
    return new Uint8Array(picture.toPNG());
  }

  return {
    capture(url) {
      clearTimeout(idle);
      waiting++;
      // A capture that hangs closes the window; the next one opens a new one.
      const run = queue.then(() => withTimeout(captureNow(url), RENDER_TIMEOUT_MS + 15_000, close));
      queue = run.catch(() => undefined).then(() => {
        waiting--;
        // Only once nothing is queued, so the window never closes mid-render.
        clearTimeout(idle);
        if (waiting === 0) idle = setTimeout(close, IDLE_MS);
      });
      return run;
    },
    async close() {
      clearTimeout(idle);
      close();
    },
  };
}
