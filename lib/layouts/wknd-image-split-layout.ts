import { createFrameElements } from "@/lib/backgrounds/background-themes";
import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import {
  createLayoutPill,
  createLayoutPlaceholderImage,
  createRotatedLayoutObject,
  WKND_COLORS,
} from "@/lib/layouts/layout-elements";
import { gridX, gridY, LAYOUT_GRID } from "@/lib/layouts/layout-grid";
import { createLayoutText } from "@/lib/layouts/layout-text";
import { estimateComponentText, measureForLayout, type MeasureComponentText } from "@/lib/text/component-text";
import {
  PRESENTATION_HEIGHT,
  PRESENTATION_WIDTH,
  type TextElement,
} from "@/types/presentation";

const ID = "wknd-image-split";
// Cream copy on the left, a photo filling the right side and a portrait
// photo card straddling the seam.
const CONTENT_RIGHT = gridX(LAYOUT_GRID.columns) + LAYOUT_GRID.columnWidth;
const PHOTO_X = 1063;
const CARD = { x: 850, y: 335, width: 446, height: 616 };
const TITLE_SIZE = 130;
// The lead paragraph highlights a phrase in black within grey copy. Text
// elements take one colour, so the lead is wrapped here and each line is
// split into runs of one colour, placed by the width of the text before.
const LEAD_SIZE = 41;
const LEAD_LINE_HEIGHT = 1.29;
const LEAD_LINE = LEAD_SIZE * LEAD_LINE_HEIGHT;
const LEAD_SPACING = -LEAD_SIZE * 0.02;
const LEAD_TOP = 398;
const LEAD_WIDTH = 760;
const LEAD_SLACK = 60;
export const IMAGE_SPLIT_LEAD_MAX_LINES = 5;
const LEAD_MUTED = "#9A968C";
export const IMAGE_SPLIT_DEFAULT_LEAD = {
  text: "Lorem ipsum dolor sit amet, consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua, ut enim ad minim veniam quis nostrud.",
  highlight: "sed do eiusmod tempor incididunt ut labore",
};

interface LeadWord {
  text: string;
  highlighted: boolean;
}

// The lead's words, each marked when it is part of the first occurrence of
// `highlight`; "\n" forces a new line.
function leadWords(text: string, highlight: string): (LeadWord | "break")[] {
  const start = highlight ? text.indexOf(highlight) : -1;
  const parts = start < 0
    ? [{ text, highlighted: false }]
    : [
        { text: text.slice(0, start), highlighted: false },
        { text: highlight, highlighted: true },
        { text: text.slice(start + highlight.length), highlighted: false },
      ];
  return parts.flatMap((part) =>
    part.text.split("\n").flatMap((line, index) => [
      ...(index > 0 ? ["break" as const] : []),
      ...line.split(/\s+/).filter(Boolean).map((word) => ({ text: word, highlighted: part.highlighted })),
    ]),
  );
}

// Wraps the lead into lines and returns one text element per run of one
// colour, with how many lines it took.
export function layoutImageSplitLead(text: string, highlight: string, measure: MeasureComponentText = estimateComponentText) {
  const width = (value: string) => measureForLayout(measure, value, LEAD_SIZE, 400, LEAD_SPACING);
  const lines: LeadWord[][] = [[]];
  for (const word of leadWords(text, highlight)) {
    const line = lines[lines.length - 1];
    if (word === "break") {
      lines.push([]);
      continue;
    }
    const next = [...line, word].map((item) => item.text).join(" ");
    if (line.length && width(next) > LEAD_WIDTH) lines.push([word]);
    else line.push(word);
  }
  const elements: TextElement[] = [];
  lines.forEach((line, lineIndex) => {
    let start = 0;
    while (start < line.length) {
      let end = start;
      while (end < line.length && line[end].highlighted === line[start].highlighted) end++;
      const before = line.slice(0, start).map((item) => item.text).join(" ");
      const x = start ? Math.round(width(`${before} `)) : 0;
      elements.push({
        ...createLayoutText({
          id: `${ID}-lead-${elements.length + 1}`,
          text: line.slice(start, end).map((item) => item.text).join(" "),
          x: gridX(1) + x,
          y: Math.round(LEAD_TOP + lineIndex * LEAD_LINE),
          // Wider than the line, so a run never wraps even when it renders
          // a little wider than measured; lines are broken here.
          width: LEAD_WIDTH + LEAD_SLACK - x,
          height: Math.ceil(LEAD_LINE) + 2,
          fontSize: LEAD_SIZE,
          lineHeight: LEAD_LINE_HEIGHT,
          color: line[start].highlighted ? WKND_COLORS.black : LEAD_MUTED,
        }),
        letterSpacing: LEAD_SPACING,
      });
      start = end;
    }
  });
  return { elements, lines: lines.length };
}

// Deck spec: draws `lead` with its `leadHighlight`, or leaves the lead out.
export function arrangeImageSplit({ content, elements, error, id, measure }: StaticArrangeContext) {
  const { lead, leadHighlight } = content;
  if (lead !== undefined && typeof lead !== "string") error("lead", "Use a text string.");
  if (leadHighlight !== undefined && typeof leadHighlight !== "string") error("leadHighlight", "Use a text string.");
  for (const key of [...elements.keys()]) if (key.startsWith(id("lead-"))) elements.delete(key);
  if (typeof lead !== "string" || !lead.trim()) {
    if (typeof leadHighlight === "string" && leadHighlight.trim()) error("leadHighlight", "Give the lead it is part of.");
    return;
  }
  const highlight = typeof leadHighlight === "string" ? leadHighlight.trim() : "";
  if (highlight && !lead.includes(highlight)) error("leadHighlight", "Use a phrase that appears in the lead, written exactly the same.");
  const laid = layoutImageSplitLead(lead.trim(), highlight, measure);
  if (laid.lines > IMAGE_SPLIT_LEAD_MAX_LINES) {
    error("lead", `Too long: the lead takes ${laid.lines} lines and ${IMAGE_SPLIT_LEAD_MAX_LINES} fit, about 32 characters each. Shorten it.`);
  }
  for (const element of laid.elements) elements.set(element.id, element);
}

export const WKND_IMAGE_SPLIT_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "Split Photo",
  category: "image",
  slide: {
    id: `layout-${ID}`,
    background: WKND_COLORS.cream,
    elements: [
      createLayoutPlaceholderImage({
        id: `${ID}-photo`,
        file: "img 3.png",
        x: PHOTO_X,
        y: 0,
        width: PRESENTATION_WIDTH - PHOTO_X,
        height: PRESENTATION_HEIGHT,
        cornerRadius: 0,
      }),
      // Tilted star rising from the bottom edge, tucked behind the card.
      createRotatedLayoutObject({
        id: `${ID}-object`,
        file: "3d-stars.png",
        size: 510,
        center: { x: 798, y: 988 },
        rotation: -10,
      }),
      createLayoutPlaceholderImage({
        id: `${ID}-card`,
        file: "img 2.png",
        ...CARD,
        cornerRadius: 24,
      }),
      ...createFrameElements(ID),
      ...createLayoutPill({
        id: `${ID}-pill`,
        text: "Lorem ipsum",
        x: gridX(1),
        y: gridY(1),
        width: 190,
        height: 50,
        fontSize: 24,
      }),
      {
        ...createLayoutText({
          id: `${ID}-title`,
          text: "Lorem ipsum",
          x: gridX(1),
          y: 205,
          width: 780,
          height: TITLE_SIZE,
          fontSize: TITLE_SIZE,
          fontWeight: 600,
          lineHeight: 1,
        }),
        letterSpacing: -TITLE_SIZE * 0.04,
      },
      ...layoutImageSplitLead(IMAGE_SPLIT_DEFAULT_LEAD.text, IMAGE_SPLIT_DEFAULT_LEAD.highlight).elements,
      createLayoutText({
        id: `${ID}-body`,
        text: "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.",
        x: gridX(1),
        y: 861,
        width: 480,
        height: Math.ceil(3 * 20 * 1.5) + 2,
        fontSize: 20,
        lineHeight: 1.5,
      }),
      createLayoutText({
        id: `${ID}-intro`,
        text: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam.",
        x: 1429,
        y: 129,
        width: CONTENT_RIGHT - 1429,
        height: Math.ceil(4 * 22 * 1.55) + 2,
        fontSize: 22,
        lineHeight: 1.55,
        color: WKND_COLORS.white,
      }),
    ],
  },
};
