// Each font's natural line height (ascender + descender + line gap, as a
// multiple of the font size), read from the font files. PowerPoint and Google
// Slides measure percentage line spacing against this value, while the canvas
// uses multiples of the font size, so PPTX export and import convert with it.
export const FONT_LINE_HEIGHTS: Record<string, number> = {
  Arial: 1.15,
  Georgia: 1.136,
  Inter: 1.21,
  "Plus Jakarta Sans": 1.26,
  "Times New Roman": 1.15,
};

export const DEFAULT_FONT_LINE_HEIGHT = 1.2;

export function fontLineHeight(fontFamily: string) {
  return FONT_LINE_HEIGHTS[fontFamily] ?? DEFAULT_FONT_LINE_HEIGHT;
}
