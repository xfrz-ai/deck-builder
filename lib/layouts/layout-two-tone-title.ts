import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import { WKND_COLORS } from "@/lib/layouts/layout-elements";
import { createLayoutText } from "@/lib/layouts/layout-text";
import { estimateComponentText, measureForLayout, type MeasureComponentText } from "@/lib/text/component-text";
import type { TextElement } from "@/types/presentation";

const BOX_WIDTH = 1000;

interface TwoTonePlacement {
  // "center" centres the line on `x`; "left" starts it at `x`.
  align: "center" | "left";
  fontSize: number;
  x: number;
}

const letterSpacing = (fontSize: number) => -fontSize * 0.04;
const partGap = (fontSize: number) => fontSize * 0.16;

function measurePart(text: string, fontSize: number, measure: MeasureComponentText) {
  if (!text) return 0;
  return measureForLayout(measure, text, fontSize, 600, letterSpacing(fontSize));
}

// Where the yellow and the white part meet, and how wide the whole line is.
// Without a highlight the white part starts where the line starts.
function placeParts({ align, fontSize, x }: TwoTonePlacement, highlight: string, rest: string, measure: MeasureComponentText) {
  const gap = highlight ? partGap(fontSize) : 0;
  const first = measurePart(highlight, fontSize, measure);
  const width = first + gap + measurePart(rest, fontSize, measure);
  const left = align === "center" ? x - width / 2 : x;
  const split = Math.round(left + first + gap / 2);
  return {
    width,
    highlightX: Math.round(split - gap / 2 - BOX_WIDTH),
    restX: Math.round(split + gap / 2),
  };
}

// A one-line title with a yellow first part and a white rest, e.g.
// "Lorem" + "Ipsum Dolor". The parts meet at a split point placed from the
// width estimate; each has a wide box aligned towards the split, so an
// estimate error shifts the line slightly but never wraps it.
export function createTwoToneTitle({
  align,
  fontSize,
  highlight,
  id,
  rest,
  x,
  y,
}: TwoTonePlacement & {
  highlight: string;
  id: string;
  rest: string;
  y: number;
}): TextElement[] {
  const { highlightX, restX } = placeParts({ align, fontSize, x }, highlight, rest, estimateComponentText);
  const part = (
    partId: string,
    text: string,
    partX: number,
    partAlign: "left" | "right",
    color: string,
  ): TextElement => ({
    ...createLayoutText({
      id: partId,
      text,
      x: partX,
      y,
      width: BOX_WIDTH,
      height: fontSize,
      fontSize,
      fontWeight: 600,
      lineHeight: 1,
      align: partAlign,
      color,
    }),
    letterSpacing: letterSpacing(fontSize),
  });

  return [
    part(`${id}-highlight`, highlight, highlightX, "right", WKND_COLORS.yellow),
    part(id, rest, restX, "left", WKND_COLORS.white),
  ];
}

// The deck-spec `arrange` step for a two-tone title whose elements are
// "<layout>-title-highlight" and "<layout>-title": places the parts for the
// new text, and reports a line wider than `maxWidth`, since the title never
// wraps.
export function arrangeTwoToneTitle(placement: TwoTonePlacement & { maxWidth: number }) {
  return ({ elements, error, has, id, measure }: StaticArrangeContext) => {
    const rest = elements.get(id("title"));
    if (rest?.type !== "text" || !has("title")) return;
    const highlight = elements.get(id("title-highlight"));
    const highlightText = highlight?.type === "text" && has("title-highlight") ? highlight.text : "";
    const placed = placeParts(placement, highlightText, rest.text, measure);
    if (placed.width > placement.maxWidth) {
      const characters = Math.floor(((highlightText ? highlightText.length + 1 : 0) + rest.text.length) * placement.maxWidth / placed.width);
      error("title", `The title stays on one line: highlight and title together fit about ${characters} characters. Shorten them.`);
    }
    elements.set(rest.id, { ...rest, x: placed.restX });
    if (highlight?.type === "text" && highlightText) elements.set(highlight.id, { ...highlight, x: placed.highlightX });
  };
}
