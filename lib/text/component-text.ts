import type { TextElement } from "@/types/presentation";

export type MeasureComponentText = (
  text: string,
  size: number,
  weight?: number,
  spacing?: number,
) => number;

export const estimateComponentText: MeasureComponentText = (text, size, weight = 400, spacing = 0) => {
  const characters = Array.from(text);
  const weightFactor = weight >= 600 ? 1.02 : 1;
  const width = characters.reduce((total, character) => {
    const ratio = /\s/.test(character) ? 0.28 : /[ilI.,'!:;]/.test(character) ? 0.26 : /[MW@]/.test(character) ? 0.85 : 0.55;
    return total + size * ratio * weightFactor;
  }, 0);
  return width + Math.max(0, characters.length - 1) * spacing;
};

// The rough estimate runs about 8% narrow for Plus Jakarta Sans.
const ESTIMATE_CORRECTION = 1.08;

// A text width for placing things after it, such as a badge after a title
// or a run of another colour. The rough estimate is widened so they never
// overlap the text; a real measure is taken as it is.
export function measureForLayout(measure: MeasureComponentText, text: string, size: number, weight?: number, spacing?: number) {
  const width = measure(text, size, weight, spacing);
  return measure === estimateComponentText ? width * ESTIMATE_CORRECTION : width;
}

// How many lines an element's text wraps to in its width, or Infinity when
// a single word is wider than the element.
export function componentTextLines(
  element: Pick<TextElement, "text" | "width" | "fontSize" | "fontWeight" | "letterSpacing">,
  measure: MeasureComponentText,
) {
  const width = (text: string) => measure(text, element.fontSize, element.fontWeight, element.letterSpacing);
  let lineCount = 0;
  for (const paragraph of element.text.split("\n")) {
    let line = "";
    lineCount++;
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      if (width(word) > element.width) return Infinity;
      const next = line ? `${line} ${word}` : word;
      if (line && width(next) > element.width) {
        lineCount++;
        line = word;
      } else {
        line = next;
      }
    }
  }
  return lineCount;
}

export function componentTextFits(element: TextElement, measure: MeasureComponentText, maxLines?: number) {
  const capacity = Math.floor((element.height + 0.5) / (element.fontSize * element.lineHeight));
  return componentTextLines(element, measure) <= Math.min(maxLines ?? capacity, capacity);
}
