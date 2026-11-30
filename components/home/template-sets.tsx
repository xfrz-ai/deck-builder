"use client";

import { ChevronLeft, ChevronRight, LoaderCircle, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { ClientSlideRenderer } from "@/components/editor/client-slide-renderer";
import { Button } from "@/components/ui/button";
import { createFrameElements } from "@/lib/backgrounds/background-themes";
import { getJournalPreviewBlankSlide } from "@/lib/layouts/journal-frame";
import { SLIDE_LAYOUTS } from "@/lib/layouts/layout-registry";
import {
  getLayoutStyle,
  type TemplateStyle,
  type TemplateStyleId,
} from "@/lib/layouts/template-styles";
import type { PresentationStart } from "@/lib/presentation/default-presentation";
import { cn } from "@/lib/utils";
import {
  PRESENTATION_HEIGHT,
  PRESENTATION_WIDTH,
  type Slide,
} from "@/types/presentation";

// The Templates page: a card per template set, and a dialog to look through a
// set's templates and start a presentation from the one in view. A deck keeps
// the set it was created with.

interface StartOption {
  key: string;
  name: string;
  slide: Slide;
  start: PresentationStart;
}

const BLANK_3D_SLIDE: Slide = {
  id: "create-preview-blank-3d",
  background: "#FFFFFF",
  elements: createFrameElements("create-preview-blank-3d"),
};

function startOptions(style: TemplateStyleId): StartOption[] {
  const blank: StartOption = {
    key: "blank",
    name: "Blank slide",
    slide: style === "wknd-journal" ? getJournalPreviewBlankSlide() : BLANK_3D_SLIDE,
    start: "blank",
  };
  const templates = SLIDE_LAYOUTS.filter((layout) => getLayoutStyle(layout) === style).map((layout) => ({
    key: layout.id,
    name: layout.name,
    slide: layout.slide,
    start: { layoutId: layout.id },
  }));
  return [blank, ...templates];
}

// A slide drawn at whatever width its box has.
function SlideView({ className, slide }: { className?: string; slide: Slide }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  return (
    <div className={cn("relative aspect-video overflow-hidden bg-surface-02", className)} ref={boxRef}>
      {width > 0 ? (
        <div className="absolute inset-0">
          <ClientSlideRenderer
            interactive={false}
            logicalHeight={PRESENTATION_HEIGHT}
            logicalWidth={PRESENTATION_WIDTH}
            scale={width / PRESENTATION_WIDTH}
            slide={slide}
          />
        </div>
      ) : (
        <div className="size-full animate-pulse bg-surface-03" />
      )}
      <div className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-black/[0.04]" />
    </div>
  );
}

export function TemplateSetCard({ onSelect, style }: { onSelect: () => void; style: TemplateStyle }) {
  const options = useMemo(() => startOptions(style.id), [style.id]);
  const cover = options[1] ?? options[0];
  return (
    <button
      aria-label={`Look at ${style.name}`}
      className="group min-w-0 rounded-2xl text-left focus-visible:outline-none"
      onClick={onSelect}
      type="button"
    >
      <div className="overflow-hidden rounded-xl bg-surface-03 p-1 transition-shadow group-hover:shadow-[0_0_0_1.5px_#7b7b7b_inset,0_0_0_4px_#fcfcfc_inset] group-focus-visible:shadow-[0_0_0_1.5px_#7b7b7b_inset,0_0_0_4px_#fcfcfc_inset]">
        <SlideView className="rounded-lg" slide={cover.slide} />
      </div>
      <div className="px-1 pt-3">
        <div className="text-[15px] font-semibold tracking-[-0.02em] text-primary">{style.name}</div>
        <div className="mt-0.5 text-[13px] text-muted-foreground">
          {options.length - 1} templates · {style.fontFamily}
        </div>
        <p className="mt-1.5 line-clamp-2 text-[13px] leading-5 text-muted-foreground">{style.description}</p>
      </div>
    </button>
  );
}

function StylePreview({
  isCreating,
  onCreate,
  style,
}: {
  isCreating: boolean;
  onCreate: (start: PresentationStart) => void;
  style: TemplateStyle;
}) {
  const options = useMemo(() => startOptions(style.id), [style.id]);
  // The set's first template (its cover) is in view to begin with.
  const [index, setIndex] = useState(options.length > 1 ? 1 : 0);
  const current = options[index];
  const step = (delta: number) => setIndex((value) => (value + delta + options.length) % options.length);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") step(1);
      if (event.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  return (
    <>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,25rem)] gap-5 p-5">
        <div className="relative min-w-0 self-start">
          <SlideView className="rounded-xl" slide={current.slide} />
          {options.length > 1 ? (
            <>
              <Button aria-label="Previous template" className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-surface-01/90 shadow-popover" onClick={() => step(-1)} size="icon" variant="ghost">
                <ChevronLeft aria-hidden="true" className="size-4" strokeWidth={2} />
              </Button>
              <Button aria-label="Next template" className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-surface-01/90 shadow-popover" onClick={() => step(1)} size="icon" variant="ghost">
                <ChevronRight aria-hidden="true" className="size-4" strokeWidth={2} />
              </Button>
            </>
          ) : null}
          <p className="mt-4 text-[13px] leading-5 text-muted-foreground">{style.description}</p>
        </div>

        <div aria-label={`${style.name} templates`} className="editor-scrollbar grid min-h-0 grid-cols-2 content-start gap-2.5 overflow-y-auto pr-1" role="listbox">
          {options.map((option, optionIndex) => (
            <button
              aria-label={option.name}
              aria-selected={optionIndex === index}
              className={cn(
                "min-w-0 rounded-xl bg-surface-03 p-1 text-left transition-shadow focus-visible:outline-none",
                optionIndex === index
                  ? "shadow-[0_0_0_2px_#121212_inset,0_0_0_4px_#fcfcfc_inset]"
                  : "hover:shadow-[0_0_0_1.5px_#7b7b7b_inset,0_0_0_4px_#fcfcfc_inset]",
              )}
              key={option.key}
              onClick={() => setIndex(optionIndex)}
              role="option"
              type="button"
            >
              <SlideView className="rounded-lg" slide={option.slide} />
              <span className="block truncate px-1 pb-0.5 pt-1.5 text-[11px] font-medium text-primary">{option.name}</span>
            </button>
          ))}
        </div>
      </div>

      <footer className="flex shrink-0 items-center justify-between gap-4 border-t border-stroke-01 px-5 py-3.5">
        <span className="text-[13px] text-muted-foreground">
          {options.length - 1} templates · {style.fontFamily}
        </span>
        <div className="flex items-center gap-3">
          <span className="text-[13px] text-muted-foreground">
            Starts with <span className="font-medium text-primary">{current.name}</span>
          </span>
          <Button aria-busy={isCreating} disabled={isCreating} onClick={() => onCreate(current.start)}>
            {isCreating ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" strokeWidth={1.9} /> : null}
            Create presentation
          </Button>
        </div>
      </footer>
    </>
  );
}

// One set's templates: a large preview, every template beside it, and
// "Create presentation" for the one in view.
export function TemplateSetDialog({
  isCreating,
  onClose,
  onCreate,
  style,
}: {
  isCreating: boolean;
  onClose: () => void;
  onCreate: (style: TemplateStyleId, start: PresentationStart) => void;
  style: TemplateStyle;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => dialogRef.current?.focus());
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <div aria-hidden="true" className="absolute inset-0 bg-[#121212]/20 backdrop-blur-[2px]" onMouseDown={onClose} />
      <div
        aria-labelledby={titleId}
        aria-modal="true"
        className="relative flex h-[min(780px,calc(100dvh-48px))] w-[min(1120px,calc(100vw-48px))] flex-col overflow-hidden rounded-[1.25rem] border border-stroke-01 bg-surface-01 shadow-popover outline-none"
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <header className="flex shrink-0 items-center justify-between border-b border-stroke-01 p-3 pl-5">
          <div className="flex items-center gap-4">
            <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-primary" id={titleId}>{style.name}</h2>
            <p className="text-[13px] text-muted-foreground">Look through the templates, then start from the one in view</p>
          </div>
          <Button aria-label="Close" className="text-muted-foreground hover:text-primary" onClick={onClose} size="icon" variant="ghost">
            <X aria-hidden="true" className="size-4" strokeWidth={2} />
          </Button>
        </header>
        <StylePreview isCreating={isCreating} onCreate={(start) => onCreate(style.id, start)} style={style} />
      </div>
    </div>
  );
}
