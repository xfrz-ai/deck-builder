import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import { createJournalAnswer, createJournalFrame, createJournalKicker, createJournalRule, createJournalText } from "@/lib/layouts/journal-frame";
import { JOURNAL_COLORS, JOURNAL_FOCUS_CARD, JOURNAL_FOCUS_CARDS } from "@/lib/layouts/journal-tokens";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import { arrangeJournalHeader } from "@/lib/layouts/wknd-journal-content-layout";
import type { ImageElement, ShapeElement, SlideElement, TextElement } from "@/types/presentation";

const ID = "wknd-journal-focus";
const ITEMS = ["First point.", "Second point.", "Third point.", "Fourth point.", "Fifth point."];
export const JOURNAL_FOCUS_MAX_ITEMS = ITEMS.length;
const ITEM_X = 100;
const ITEM_Y = 236;
const ITEM_STEP = 104;
const ITEM_SIZE = 64;
// Items other than the current one fade back.
const ITEM_DIM = "#A3A3A3";
const DOT_SIZE = 10;
const CARD = { x: 1000, y: 146, width: 856, height: 480 };
// The card image fills its box ("cover"): scaled to the box's width, with
// the overflow cut evenly from top and bottom.
const CARD_SCALE = Math.max(CARD.width / JOURNAL_FOCUS_CARD.sourceWidth, CARD.height / JOURNAL_FOCUS_CARD.sourceHeight);
const CARD_CROP_TOP = (JOURNAL_FOCUS_CARD.sourceHeight * CARD_SCALE - CARD.height) / 2;
// One pixel larger than the plus sign underneath, so it covers it.
const MARKER_SIZE = Math.round(JOURNAL_FOCUS_CARD.markerSize * CARD_SCALE) + 1;
// The card's yellow square sits on row 1 of its plus grid, in the column of
// the current item (column 2 for the second item, as in the demo).
const MARKER_ROW = 1;

function markerBox(current: number) {
  const { cellStep, firstCell } = JOURNAL_FOCUS_CARD;
  const centreX = CARD.x + (firstCell.x + current * cellStep) * CARD_SCALE;
  const centreY = CARD.y + (firstCell.y + MARKER_ROW * cellStep) * CARD_SCALE - CARD_CROP_TOP;
  return { x: Math.round(centreX - MARKER_SIZE / 2), y: Math.round(centreY - MARKER_SIZE / 2), width: MARKER_SIZE, height: MARKER_SIZE };
}

// The dot sits level with the middle of the current item's text (as in the demo).
const DOT_OFFSET = 32;
const dotY = (index: number) => ITEM_Y + index * ITEM_STEP + DOT_OFFSET;

// "Things to know": a list where one point is in focus, a card with its gist
// and number, and what to know and how we handle it underneath. Made as a
// run of slides, one per point.
export const WKND_JOURNAL_FOCUS_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "Focus List",
  category: "journal",
  slide: {
    id: `layout-${ID}`,
    background: JOURNAL_COLORS.paper,
    darkMode: false,
    elements: [
      ...createJournalFrame(ID, {
        tone: "paper",
        section: { text: "( Proposal )", auto: true },
        pageNumber: true,
        source: "( Each point gets its own slide; the list shows where the reader is )",
      }),
      createJournalAnswer(ID),
      ...createJournalKicker(ID, { x: 64, y: 146, text: "FIVE THINGS TO KNOW", color: JOURNAL_COLORS.paperText, markColor: JOURNAL_COLORS.link }),
      ...ITEMS.map((text, index) => createJournalText({
        id: `${ID}-item-${index + 1}`,
        text,
        x: ITEM_X,
        y: ITEM_Y + index * ITEM_STEP,
        width: 860,
        height: 80,
        fontSize: ITEM_SIZE,
        lineHeight: 1.1,
        letterSpacing: -2.2,
        color: index === 1 ? JOURNAL_COLORS.paperText : ITEM_DIM,
      })),
      {
        id: `${ID}-dot`,
        type: "shape",
        shapeType: "circle",
        x: 68,
        y: dotY(1),
        width: DOT_SIZE,
        height: DOT_SIZE,
        rotation: 0,
        opacity: 1,
        locked: false,
        visible: true,
        fill: JOURNAL_COLORS.paperText,
        stroke: "transparent",
        strokeWidth: 0,
      } satisfies ShapeElement,
      {
        id: `${ID}-card`,
        type: "image",
        ...CARD,
        rotation: 0,
        opacity: 1,
        locked: true,
        visible: true,
        role: "background",
        // Yellow in a yellow journal, blue otherwise (see syncJournalFrame).
        src: JOURNAL_FOCUS_CARDS.blue.src,
        originalWidth: JOURNAL_FOCUS_CARD.sourceWidth,
        originalHeight: JOURNAL_FOCUS_CARD.sourceHeight,
        cornerRadius: 18,
        fit: "cover",
        journalSlot: "focus-card",
      } satisfies ImageElement,
      createJournalRule(`${ID}-card-mark`, { x: 1036, y: 182, width: 10, height: 10 }, JOURNAL_COLORS.nightText),
      {
        ...createJournalRule(`${ID}-card-marker`, markerBox(1), JOURNAL_FOCUS_CARDS.blue.marker),
        shapeType: "roundedRectangle",
        cornerRadius: 3,
        journalSlot: "focus-marker",
      } satisfies ShapeElement,
      createJournalText({
        id: `${ID}-gist-label`,
        text: "THE GIST",
        x: 1036,
        y: 230,
        width: 420,
        height: 20,
        fontSize: 15,
        fontWeight: 600,
        lineHeight: 1.15,
        color: JOURNAL_COLORS.yellow,
      }),
      createJournalText({
        id: `${ID}-gist`,
        text: "One short visual line",
        x: 1036,
        y: 258,
        width: 420,
        height: 44,
        fontSize: 34,
        lineHeight: 1.15,
        color: JOURNAL_COLORS.nightText,
      }),
      createJournalText({
        id: `${ID}-card-number`,
        text: "02",
        x: 1036,
        y: 530,
        width: 200,
        height: 70,
        fontSize: 60,
        lineHeight: 1,
        letterSpacing: -2,
        color: JOURNAL_COLORS.nightText,
      }),
      ...([
        { key: "what", x: 1000, label: "WHAT TO KNOW", labelColor: JOURNAL_COLORS.paperText, text: "What the client should know about this point, in two or three plain sentences." },
        { key: "how", x: 1440, label: "HOW WE HANDLE IT", labelColor: JOURNAL_COLORS.blue, text: "How we handle it, in one or two sentences." },
      ] as const).flatMap((column): SlideElement[] => [
        createJournalText({
          id: `${ID}-${column.key}-label`,
          text: column.label,
          x: column.x,
          y: 676,
          width: 404,
          height: 22,
          fontSize: 14,
          fontWeight: 600,
          lineHeight: 1,
          letterSpacing: 1.4,
          color: column.labelColor,
        }),
        createJournalText({
          id: `${ID}-${column.key}`,
          text: column.text,
          x: column.x,
          y: 710,
          width: 404,
          height: 240,
          fontSize: 20,
          lineHeight: 1.5,
          color: JOURNAL_COLORS.paperMuted,
        }),
      ]),
    ],
  },
};

// Puts the focus on the current item: its color, the dot beside it, the
// card's number and the yellow square on the card.
export function arrangeJournalFocus(context: StaticArrangeContext) {
  arrangeJournalHeader(context);
  const { choices, content, elements, error, has, id } = context;
  const current = Number(choices.current);
  const count = Array.isArray(content.items) ? content.items.length : JOURNAL_FOCUS_MAX_ITEMS;
  if (current > count) {
    error("current", `There are ${count} items, so current is 1–${count}.`);
    return;
  }
  for (let index = 0; index < JOURNAL_FOCUS_MAX_ITEMS; index++) {
    if (!has(`item-${index + 1}`)) continue;
    const item = elements.get(id(`item-${index + 1}`)) as TextElement;
    elements.set(item.id, { ...item, color: index + 1 === current ? JOURNAL_COLORS.paperText : ITEM_DIM });
  }
  const dot = elements.get(id("dot")) as ShapeElement;
  elements.set(dot.id, { ...dot, y: dotY(current - 1) });
  const number = elements.get(id("card-number")) as TextElement;
  elements.set(number.id, { ...number, text: String(current).padStart(2, "0") });
  const marker = elements.get(id("card-marker")) as ShapeElement;
  elements.set(marker.id, { ...marker, ...markerBox(current) });
}
