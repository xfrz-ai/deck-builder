"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { ClientSlideRenderer } from "@/components/editor/client-slide-renderer";
import { whenImageSettled } from "@/hooks/use-loaded-image";
import { RENDER_STATE_ATTRIBUTE } from "@/lib/deck-service/render-contract";
import { loadLocalDeck, readBrowserConnection } from "@/lib/local-deck/client";
import { getCanvasFont } from "@/lib/text/measure-text";
import { PRESENTATION_HEIGHT, PRESENTATION_WIDTH, type Slide } from "@/types/presentation";

// Renders one slide of a local deck at its full size, then marks the page
// ready (or failed) on <html> for the renderer that loaded it. Konva draws
// text and images once, so fonts and images are loaded before the slide
// mounts, and the page waits for the canvas to paint.

type State = { kind: "loading" } | { kind: "drawing"; slide: Slide } | { kind: "error"; message: string };

function setRenderState(state: "ready" | "error", message = "") {
  document.documentElement.setAttribute(RENDER_STATE_ATTRIBUTE, state);
  if (message) document.documentElement.dataset.renderError = message;
}

async function prepare(slide: Slide) {
  const fonts = new Set<string>();
  for (const element of slide.elements) {
    if (element.type === "text") fonts.add(`${element.italic ? "italic " : ""}${getCanvasFont(element.fontFamily, 32, element.fontWeight)}`);
  }
  await Promise.all([...fonts].map((font) => document.fonts.load(font).catch(() => [])));
  await document.fonts.ready;
  const images = slide.elements.flatMap((element) => (element.type === "image" && element.src ? [element.src] : []));
  await Promise.all(images.map(whenImageSettled));
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

export function SlideRenderView() {
  const params = useSearchParams();
  const deckId = params.get("deckId") ?? "";
  const slideId = params.get("slide") ?? "";
  const [state, setState] = useState<State>({ kind: "loading" });
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const connection = readBrowserConnection();
      if (!connection) throw new Error("The render page needs the deck service connection in its URL.");
      const document = await loadLocalDeck(connection, deckId);
      const slide = document.presentation.slides.find((item) => item.id === slideId);
      if (!slide) throw new Error(`Slide ${slideId} is not in deck ${deckId}.`);
      await prepare(slide);
      if (!cancelled) setState({ kind: "drawing", slide });
    })().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : "The slide could not be rendered.";
      if (!cancelled) setState({ kind: "error", message });
      setRenderState("error", message);
    });
    return () => { cancelled = true; };
  }, [deckId, slideId]);

  // The renderer is loaded on demand, so wait until its canvas exists and has
  // painted twice.
  useEffect(() => {
    if (state.kind !== "drawing") return;
    let cancelled = false;
    (async () => {
      while (!cancelled && !frame.current?.querySelector("canvas")) await nextFrame();
      await nextFrame();
      await nextFrame();
      if (!cancelled) setRenderState("ready");
    })();
    return () => { cancelled = true; };
  }, [state]);

  return (
    <main style={{ position: "fixed", inset: 0, width: PRESENTATION_WIDTH, height: PRESENTATION_HEIGHT, overflow: "hidden", background: "#FFFFFF" }}>
      {/* The dev-mode badge would sit on the slide. */}
      <style>{"nextjs-portal{display:none!important}html,body{margin:0;overflow:hidden}"}</style>
      <div ref={frame} style={{ width: PRESENTATION_WIDTH, height: PRESENTATION_HEIGHT }}>
        {state.kind === "drawing" ? (
          <ClientSlideRenderer slide={state.slide} logicalWidth={PRESENTATION_WIDTH} logicalHeight={PRESENTATION_HEIGHT} scale={1} interactive={false} />
        ) : state.kind === "error" ? (
          <p style={{ padding: 40, font: "24px sans-serif" }}>{state.message}</p>
        ) : null}
      </div>
    </main>
  );
}
