import { useSyncExternalStore } from "react";

import { notifyEditor } from "@/lib/editor/notifications";
import { exportPresentationToPptx } from "@/lib/export/pptx-export";
import type { Presentation } from "@/types/presentation";

// One export at a time, whether it started from the Export menu or a slide's
// context menu; both show it as running.
let isRunning = false;
const listeners = new Set<() => void>();

function setRunning(running: boolean) {
  isRunning = running;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePptxExportRunning() {
  return useSyncExternalStore(
    subscribe,
    () => isRunning,
    () => false,
  );
}

// Downloads the deck, or only the given slides, as a .pptx and tells the
// editor how it went.
export async function runPptxExport(
  presentation: Presentation,
  slideIds?: readonly string[],
) {
  if (isRunning) {
    return;
  }

  setRunning(true);
  try {
    const result = await exportPresentationToPptx(presentation, { slideIds });
    notifyEditor(
      result.missingImageCount > 0
        ? `${result.fileName} exported with ${result.missingImageCount} unavailable image placeholder${result.missingImageCount === 1 ? "" : "s"}.`
        : `${result.fileName} exported successfully.`,
      "info",
    );
  } catch {
    notifyEditor("PowerPoint export failed. Please try again.");
  } finally {
    setRunning(false);
  }
}
