"use client";

import { ChevronLeft, ChevronRight, FileText, LoaderCircle, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";

import { GeneratorDialog } from "@/components/editor/generator-dialog";
import { Button } from "@/components/ui/button";
import { buildDeckFromSpec } from "@/lib/deck-spec/build-deck";
import type { DeckBuildResult, DeckTextMeasure } from "@/lib/deck-spec/deck-spec";
import { notifyEditor } from "@/lib/editor/notifications";
import type { PptxImportResult } from "@/lib/import/pptx-import";
import { DEFAULT_TEMPLATE_STYLE, getTemplateStyle, isTemplateStyleId, type TemplateStyleId } from "@/lib/layouts/template-styles";
import { isPresentation } from "@/lib/presentation/validation";
import { estimateComponentText } from "@/lib/text/component-text";
import { getCanvasFont, measureTextWidth } from "@/lib/text/measure-text";
import { cn } from "@/lib/utils";
import type { Presentation } from "@/types/presentation";

const CATALOG_URL = "/deck-spec/catalog.json";
const MAX_JSON_BYTES = 50_000_000;
const ACCEPT = ".pptx,.json,application/json,application/vnd.openxmlformats-officedocument.presentationml.presentation";

// Text measured on a canvas once the template fonts are loaded, so "fits"
// means the same as in the component forms.
function useDeckTextMeasure(): (fontFamily: string) => DeckTextMeasure {
  const [fontsReady, setFontsReady] = useState(false);
  useEffect(() => {
    let mounted = true;
    Promise.allSettled(
      ["Plus Jakarta Sans", "Inter"].flatMap((family) => [400, 700].map((weight) => document.fonts.load(getCanvasFont(family, 32, weight)))),
    ).then(() => {
      if (mounted) setFontsReady(true);
    });
    return () => { mounted = false; };
  }, []);
  return useCallback((fontFamily: string): DeckTextMeasure => (text, size, weight = 400, spacing = 0) => {
    const width = fontsReady ? measureTextWidth(text, fontFamily, size, weight >= 600 ? 700 : 400) : null;
    return width === null
      ? estimateComponentText(text, size, weight, spacing)
      : width + Math.max(0, Array.from(text).length - 1) * spacing;
  }, [fontsReady]);
}

type Parsed =
  | { kind: "empty" }
  | { kind: "invalid"; message: string }
  | { kind: "spec"; result: DeckBuildResult }
  | { kind: "presentation"; presentation: Presentation };

function specStyle(spec: unknown): TemplateStyleId {
  const style = typeof spec === "object" && spec !== null ? (spec as { style?: unknown }).style : undefined;
  return isTemplateStyleId(style) ? style : DEFAULT_TEMPLATE_STYLE;
}

function Segmented<T extends string>({ label, onChange, options, value }: {
  label: string;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
  value: T;
}) {
  return (
    <div aria-label={label} className="flex shrink-0 gap-1 rounded-[10px] bg-surface-03 p-1" role="radiogroup">
      {options.map((option) => (
        <button
          aria-checked={value === option.value}
          className={cn(
            "h-7 flex-1 rounded-lg text-xs font-medium transition-colors",
            value === option.value ? "bg-surface-01 text-primary shadow-sm" : "text-muted-foreground hover:text-primary",
          )}
          key={option.value}
          onClick={() => onChange(option.value)}
          role="radio"
          type="button"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function FileButton({ accept, children, onFile }: { accept: string; children: ReactNode; onFile: (file: File) => void }) {
  return (
    <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-[10px] border border-stroke-01 px-3 py-2 text-xs font-medium text-primary transition-colors hover:bg-surface-03">
      {children}
      <input
        accept={accept}
        className="sr-only"
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(file);
        }}
        type="file"
      />
    </label>
  );
}

function slideList(slides: number[]) {
  if (slides.length > 8) return `${slides.length} slides`;
  return `${slides.length === 1 ? "Slide" : "Slides"} ${slides.join(", ")}`;
}

export type ImportDeckMode = "replace" | "append" | "new";

// Brings in a PowerPoint file as it is (every slide as editable elements),
// a deck spec, or a presentation file such as a downloaded draft. In the
// editor ("replace"/"append") the slides go into the open deck; on the home
// page ("new") they become a new presentation.
export function ImportDeckDialog({ deckStyle, onClose, onImport, target = "current" }: {
  // The open deck's template set: imported PowerPoint slides join it.
  deckStyle?: TemplateStyleId;
  onClose: () => void;
  onImport: (presentation: Presentation, mode: ImportDeckMode) => void | Promise<void>;
  target?: "current" | "new";
}) {
  const measureFor = useDeckTextMeasure();
  const [source, setSource] = useState("");
  const [pptx, setPptx] = useState<{ name: string; result: PptxImportResult } | null>(null);
  const [reading, setReading] = useState<{ name: string; slide: number; total: number } | null>(null);
  const [fileError, setFileError] = useState("");
  const [mode, setMode] = useState<"replace" | "append">("replace");
  const [previewIndex, setPreviewIndex] = useState(0);
  const readToken = useRef(0);

  useEffect(() => () => { readToken.current += 1; }, []);

  const parsed = useMemo<Parsed>(() => {
    if (!source.trim()) return { kind: "empty" };
    let value: unknown;
    try {
      value = JSON.parse(source);
    } catch (error) {
      return { kind: "invalid", message: error instanceof Error ? error.message : "The JSON is invalid." };
    }
    if (isPresentation(value)) return { kind: "presentation", presentation: value };
    return { kind: "spec", result: buildDeckFromSpec(value, measureFor(getTemplateStyle(specStyle(value)).fontFamily)) };
  }, [measureFor, source]);

  const presentation = pptx?.result.presentation
    ?? (parsed.kind === "spec" ? parsed.result.presentation : parsed.kind === "presentation" ? parsed.presentation : null);
  const slides = presentation?.slides ?? [];
  const index = Math.min(previewIndex, Math.max(0, slides.length - 1));
  const specResult = !pptx && parsed.kind === "spec" ? parsed.result : null;
  const errorCount = specResult?.errors.length ?? 0;

  const handlePptx = async (file: File) => {
    const token = ++readToken.current;
    setReading({ name: file.name, slide: 0, total: 0 });
    try {
      // Loaded on demand: the reader and its zip library only matter here.
      const { importPptxFile } = await import("@/lib/import/pptx-browser");
      const result = await importPptxFile(file, {
        style: target === "current" ? deckStyle : undefined,
        onProgress: (slide, total) => {
          if (readToken.current === token) setReading({ name: file.name, slide, total });
        },
      });
      if (readToken.current !== token) return;
      setPptx({ name: file.name, result });
      setPreviewIndex(0);
    } catch (error) {
      if (readToken.current === token) setFileError(error instanceof Error ? error.message : "The PowerPoint file could not be read.");
    } finally {
      if (readToken.current === token) setReading(null);
    }
  };

  const handleFile = async (file: File) => {
    setFileError("");
    setPptx(null);
    if (/\.pptx$/i.test(file.name)) {
      setSource("");
      await handlePptx(file);
      return;
    }
    if (/\.(ppt|key|odp|pdf)$/i.test(file.name)) {
      setFileError("Only PowerPoint files saved as .pptx can be imported. Open the file in PowerPoint, Keynote or Google Slides and save or download it as .pptx.");
      return;
    }
    if (file.size > MAX_JSON_BYTES) {
      setFileError("That file is too large for a deck spec or presentation file.");
      return;
    }
    setSource(await file.text());
    setPreviewIndex(0);
  };

  const clearFile = () => {
    readToken.current += 1;
    setPptx(null);
    setReading(null);
    setFileError("");
    setPreviewIndex(0);
  };

  const handleImport = async () => {
    if (!presentation || slides.length === 0) return;
    try {
      await onImport(presentation, target === "new" ? "new" : mode);
      onClose();
    } catch (error) {
      notifyEditor(error instanceof Error ? error.message : "The deck could not be imported.");
    }
  };

  const slideLabel = `${slides.length} slide${slides.length === 1 ? "" : "s"}`;
  const insertLabel = slides.length === 0
    ? "Import"
    : errorCount > 0
      ? "Import anyway"
      : target === "new" ? `Create presentation (${slideLabel})`
        : mode === "replace" ? `Replace deck (${slideLabel})` : `Add ${slideLabel}`;

  return (
    <GeneratorDialog
      closeLabel="Close import"
      description="Bring in a PowerPoint file as it is, or a deck spec or presentation file (JSON)."
      insertDisabled={slides.length === 0 || reading !== null}
      insertLabel={insertLabel}
      onClose={onClose}
      onInsert={handleImport}
      previewEmptyMessage={reading ? "Reading the file…" : parsed.kind === "invalid" ? "Fix the JSON to see a preview." : "Upload a .pptx file, or paste a deck spec."}
      previewNote={
        slides.length === 0
          ? "PowerPoint slides keep their layout. A deck spec uses the WKND templates."
          : pptx
            ? `Slide ${index + 1} of ${slides.length}. Every text, shape and picture can be edited after importing.`
            : `Slide ${index + 1} of ${slides.length}. Slides with errors are shown as built; you can still edit them after importing.`
      }
      previewSlide={slides[index] ?? null}
      title="Import deck"
    >
      {pptx || reading ? (
        <div className="flex items-center gap-2 rounded-[10px] border border-stroke-01 p-2.5">
          {reading ? <LoaderCircle aria-hidden="true" className="size-4 shrink-0 animate-spin text-muted-foreground" /> : <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
          <div className="min-w-0 flex-1 text-[11px] leading-snug">
            <p className="truncate font-medium text-primary">{pptx?.name ?? reading?.name}</p>
            <p className="truncate text-muted-foreground">
              {reading
                ? reading.total ? `Reading slide ${reading.slide} of ${reading.total}…` : "Opening the file…"
                : `${slideLabel} · ${pptx?.result.elementCount ?? 0} elements`}
            </p>
          </div>
          <Button aria-label="Remove file" onClick={clearFile} size="icon" variant="ghost">
            <X aria-hidden="true" className="size-3.5" />
          </Button>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <FileButton accept={ACCEPT} onFile={handleFile}>
              <FileText aria-hidden="true" className="size-3.5" />
              Upload .pptx or .json
            </FileButton>
            <a className="text-xs text-muted-foreground underline underline-offset-2 hover:text-primary" href={CATALOG_URL} rel="noreferrer" target="_blank">
              Layout catalog
            </a>
          </div>
          <textarea
            aria-label="Deck spec or presentation JSON"
            className="editor-scrollbar h-44 w-full shrink-0 resize-none rounded-[10px] border border-surface-03 bg-surface-03 p-2.5 font-mono text-[11px] leading-relaxed text-primary outline-none transition-colors focus:border-stroke-02 focus:bg-surface-02"
            onChange={(event) => {
              setSource(event.target.value);
              setPreviewIndex(0);
            }}
            placeholder='Or paste a deck spec: { "version": 1, "title": "…", "slides": [{ "layout": "wknd-cover-brand", "content": { "title": "…" } }] }'
            spellCheck={false}
            value={source}
          />
        </>
      )}

      {fileError ? <p className="rounded-[10px] bg-[#E04E2B]/10 p-2.5 text-xs text-[#B3361A]">{fileError}</p> : null}

      {slides.length ? (
        <>
          {target === "current" ? (
            <Segmented
              label="Import mode"
              onChange={setMode}
              options={[{ value: "replace", label: "Replace deck" }, { value: "append", label: "Add to deck" }]}
              value={mode}
            />
          ) : null}
          {slides.length > 1 ? (
            <div className="flex items-center justify-between">
              <Button aria-label="Previous slide" disabled={index === 0} onClick={() => setPreviewIndex(index - 1)} size="icon" variant="ghost">
                <ChevronLeft aria-hidden="true" className="size-4" />
              </Button>
              <span className="text-xs text-muted-foreground">Preview slide {index + 1} of {slides.length}</span>
              <Button aria-label="Next slide" disabled={index === slides.length - 1} onClick={() => setPreviewIndex(index + 1)} size="icon" variant="ghost">
                <ChevronRight aria-hidden="true" className="size-4" />
              </Button>
            </div>
          ) : null}
        </>
      ) : null}

      {!pptx && parsed.kind === "invalid" ? (
        <p className="rounded-[10px] bg-[#E04E2B]/10 p-2.5 text-xs text-[#B3361A]">Invalid JSON: {parsed.message}</p>
      ) : null}

      {pptx ? (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-semibold text-primary">
            {pptx.result.issues.length === 0 ? "Everything was imported as it is." : "Imported, with these differences"}
          </p>
          {pptx.result.issues.map((issue) => (
            <button
              className="cursor-pointer rounded-lg bg-surface-03 p-2 text-left text-[11px] leading-snug text-muted-foreground"
              key={issue.message}
              onClick={() => setPreviewIndex(Math.max(0, (issue.slides[0] ?? 1) - 1))}
              type="button"
            >
              {issue.message} <span className="text-primary">{slideList(issue.slides)}</span>
            </button>
          ))}
        </div>
      ) : null}

      {specResult ? (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-semibold text-primary">
            {slideLabel} built · {errorCount} error{errorCount === 1 ? "" : "s"} · {specResult.warnings.length} warning{specResult.warnings.length === 1 ? "" : "s"}
          </p>
          {[...specResult.errors.map((issue) => ({ ...issue, level: "error" as const })), ...specResult.warnings.map((issue) => ({ ...issue, level: "warning" as const }))].map((issue, issueIndex) => (
            <button
              className={cn(
                "cursor-pointer rounded-lg p-2 text-left text-[11px] leading-snug",
                issue.level === "error" ? "bg-[#E04E2B]/10 text-[#B3361A]" : "bg-surface-03 text-muted-foreground",
              )}
              key={issueIndex}
              onClick={() => {
                const slideIndex = Number(/^slides\[(\d+)\]/.exec(issue.path)?.[1]);
                if (Number.isInteger(slideIndex)) setPreviewIndex(slideIndex);
              }}
              type="button"
            >
              {issue.path ? <span className="font-mono">{issue.path}</span> : null}
              {issue.path ? " — " : null}
              {issue.message}
            </button>
          ))}
        </div>
      ) : null}

      {!pptx && parsed.kind === "presentation" ? (
        <p className="text-xs font-semibold text-primary">Presentation file · {slideLabel}</p>
      ) : null}
    </GeneratorDialog>
  );
}
