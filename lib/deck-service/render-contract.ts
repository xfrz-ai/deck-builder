// What the deck service's slide renderers and the app's /render page agree on.
// Kept free of Node and browser imports, so both sides can use it.

// Set on <html> by the render page: "ready" once the slide has painted,
// "error" when it could not be drawn (the message is in data-render-error).
export const RENDER_STATE_ATTRIBUTE = "data-render-state";
export const RENDER_WIDTH = 1920;
export const RENDER_HEIGHT = 1080;
// How long one slide may take to load and paint.
export const RENDER_TIMEOUT_MS = 30_000;
// Slides per render request.
export const MAX_RENDER_SLIDES = 10;

// Takes a PNG picture of the page at `url`, once it is ready.
export interface SlideRenderer {
  capture(url: string): Promise<Uint8Array>;
  close?(): Promise<void>;
}

// The renderer can't run here, such as when the web app isn't reachable.
export class RenderUnavailableError extends Error {}

export function renderPageUrl(connection: { url: string; appUrl: string; renderUrl?: string; token: string }, deckId: string, slideId: string) {
  const query = new URLSearchParams({ deckId, slide: slideId });
  const fragment = new URLSearchParams({ service: connection.url, token: connection.token });
  return `${(connection.renderUrl ?? connection.appUrl).replace(/\/$/, "")}/render?${query}#${fragment}`;
}

// A script for the renderer to evaluate in the page: the render state, and
// the error message when there is one.
export const RENDER_STATE_SCRIPT = `[document.documentElement.getAttribute(${JSON.stringify(RENDER_STATE_ATTRIBUTE)}), document.documentElement.dataset.renderError || ""]`;

// Rejects when `work` takes longer than `ms`, after calling `onTimeout` to
// tear down whatever is stuck. Renderers wrap each capture in it, because a
// browser that stops answering would otherwise hold up every render after it.
export function withTimeout<T>(work: Promise<T>, ms: number, onTimeout: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      onTimeout();
      reject(new Error(`The slide did not finish drawing within ${Math.round(ms / 1000)} seconds.`));
    }, ms);
  });
  return Promise.race([work, expired]).finally(() => clearTimeout(timer));
}
