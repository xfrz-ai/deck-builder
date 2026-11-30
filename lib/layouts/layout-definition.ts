import { duplicateSlideWithNewIds } from "@/lib/slides/slide-utils";
import type { Slide } from "@/types/presentation";

export interface SlideLayoutDefinition {
  category:
    | "agenda"
    | "bento"
    | "cover"
    | "icon"
    | "image"
    | "iphone"
    // Every WKND Journal template; see template-styles.ts.
    | "journal"
    | "macbook"
    | "sow"
    | "stats"
    | "table"
    | "team"
    | "text"
    | "thankyou"
    | "timeline";
  id: string;
  name: string;
  slide: Slide;
}

export function instantiateSlideLayout(layout: SlideLayoutDefinition) {
  return duplicateSlideWithNewIds(layout.slide);
}
