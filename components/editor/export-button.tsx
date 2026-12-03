"use client";

import {
  ChevronDown,
  Download,
  Layers,
  LoaderCircle,
  RectangleHorizontal,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  runPptxExport,
  usePptxExportRunning,
} from "@/lib/export/run-pptx-export";
import { useEditorStore, useEditorStoreApi } from "@/store/editor-store";

export function ExportButton() {
  const isExporting = usePptxExportRunning();
  const storeApi = useEditorStoreApi();
  const slideCount = useEditorStore(
    (state) => state.presentation.slides.length,
  );
  const activeSlideNumber = useEditorStore(
    (state) =>
      state.presentation.slides.findIndex(
        (slide) => slide.id === state.activeSlideId,
      ) + 1,
  );

  const exportSlides = (onlyActiveSlide: boolean) => {
    const { activeSlideId, presentation } = storeApi.getState();
    void runPptxExport(
      presentation,
      onlyActiveSlide ? [activeSlideId] : undefined,
    );
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          aria-busy={isExporting}
          aria-label="Export as PowerPoint"
          disabled={isExporting || slideCount === 0}
        >
          {isExporting ? (
            <LoaderCircle
              aria-hidden="true"
              className="size-4 animate-spin"
              strokeWidth={1.9}
            />
          ) : (
            <Download aria-hidden="true" className="size-4" strokeWidth={1.9} />
          )}
          {isExporting ? "Exporting…" : "Export"}
          {isExporting ? null : (
            <ChevronDown
              aria-hidden="true"
              className="-ml-0.5 size-3.5 opacity-70"
              strokeWidth={2}
            />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem onSelect={() => exportSlides(false)}>
          <Layers className="size-4" strokeWidth={1.8} />
          All slides
          <span className="ml-auto text-muted-foreground">{slideCount}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={activeSlideNumber === 0}
          onSelect={() => exportSlides(true)}
        >
          <RectangleHorizontal className="size-4" strokeWidth={1.8} />
          Current slide
          <span className="ml-auto text-muted-foreground">
            {activeSlideNumber}
          </span>
        </DropdownMenuItem>
        <p className="px-2.5 pb-1.5 pt-2 text-[11px] leading-4 text-muted-foreground">
          Downloads a PowerPoint file (.pptx). To use it in Google Slides,
          choose File → Import slides there.
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
