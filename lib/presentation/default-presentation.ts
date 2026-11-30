import { createFrameElements } from "@/lib/backgrounds/background-themes";
import { createJournalBlankSlide, syncJournalFrame } from "@/lib/layouts/journal-frame";
import { instantiateSlideLayout } from "@/lib/layouts/layout-definition";
import { SLIDE_LAYOUTS } from "@/lib/layouts/layout-registry";
import { getLayoutStyle, type TemplateStyleId } from "@/lib/layouts/template-styles";
import {
  PRESENTATION_ASPECT_RATIO,
  PRESENTATION_HEIGHT,
  PRESENTATION_WIDTH,
  type Presentation,
  type Slide,
} from "@/types/presentation";

// What a new deck starts with: a blank slide of its template set, or one of
// the set's templates.
export type PresentationStart = "blank" | { layoutId: string };

function firstSlide(style: TemplateStyleId, start: PresentationStart): Slide {
  if (start !== "blank") {
    const layout = SLIDE_LAYOUTS.find((item) => item.id === start.layoutId && getLayoutStyle(item) === style);
    if (layout) return instantiateSlideLayout(layout);
  }
  if (style === "wknd-journal") return createJournalBlankSlide();
  return { id: "slide-1", background: "#ffffff", elements: createFrameElements("slide-1") };
}

// A new deck in one template set. Without arguments: WKND 3D with a blank
// framed slide, as decks always started.
export function createDefaultPresentation(style: TemplateStyleId = "wknd-3d", start: PresentationStart = "blank"): Presentation {
  const slide = firstSlide(style, start);
  return {
    schemaVersion: 1,
    id: "presentation-1",
    title: "Untitled Presentation",
    aspectRatio: PRESENTATION_ASPECT_RATIO,
    width: PRESENTATION_WIDTH,
    height: PRESENTATION_HEIGHT,
    ...(style === "wknd-3d" ? {} : { style }),
    slides: style === "wknd-journal" ? syncJournalFrame([slide]) : [slide],
  };
}
