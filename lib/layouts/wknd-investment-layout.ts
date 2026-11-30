import { createFrameElements } from "@/lib/backgrounds/background-themes";
import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import {
  createLayoutPill,
  createLayoutShape,
  createRotatedLayoutObject,
  WKND_COLORS,
} from "@/lib/layouts/layout-elements";
import { gridHeight, gridWidth, gridX, gridY, LAYOUT_GRID } from "@/lib/layouts/layout-grid";
import { createLayoutText } from "@/lib/layouts/layout-text";
import { get3dObjectSrc } from "@/lib/themes/deck-themes";
import type { SlideElement } from "@/types/presentation";

const ID = "wknd-investment";
// The fee for one proposal. Left, 9 columns: title, intro and a blue card
// with the total. Right, 14 columns: up to six line items with amounts, and
// the payment terms under the last one.
const LEFT_SPAN = 9;
const RIGHT_COLUMN = LAYOUT_GRID.columns - 14 + 1;
const RIGHT_X = gridX(RIGHT_COLUMN);
const RIGHT_WIDTH = gridWidth(14);
const TITLE_SIZE = 72;
const TITLE_LINE_HEIGHT = 1.05;
const CARD_Y = gridY(8);
const CARD_HEIGHT = gridHeight(5);
const CARD_PADDING = 40;
const TOTAL_SIZE = 72;
const ITEM_TOP = gridY(1);
const INVESTMENT_ITEM_HEIGHT = 108;
const AMOUNT_WIDTH = 320;
const NAME_SIZE = 26;
const NOTE_SIZE = 20;
// The gap between the last line item and the payment terms.
const INVESTMENT_TERMS_GAP = 36;
// Konva drops a line that overflows its box by even a fraction.
const boxHeight = (lines: number, size: number, lineHeight: number) =>
  Math.ceil(lines * size * lineHeight) + 2;

const ITEMS = [
  { name: "Discovery & research", note: "Store visits, interviews and a findings workshop", amount: "Rp 85.000.000" },
  { name: "Brand identity", note: "Logo, colour, type and a brand book", amount: "Rp 140.000.000" },
  { name: "Website design", note: "Twelve templates and a design system", amount: "Rp 160.000.000" },
  { name: "Development", note: "Build, CMS setup and launch support", amount: "Rp 210.000.000" },
  { name: "Content production", note: "Photography and copy for launch", amount: "Rp 65.000.000" },
  { name: "Project management", note: "Weekly reports over 16 weeks", amount: "Rp 40.000.000" },
] as const;

function createItem(item: (typeof ITEMS)[number], index: number): SlideElement[] {
  const id = `${ID}-item-${index + 1}`;
  const top = ITEM_TOP + index * INVESTMENT_ITEM_HEIGHT;

  return [
    createLayoutText({
      id: `${id}-name`,
      text: item.name,
      x: RIGHT_X,
      y: top + 18,
      width: RIGHT_WIDTH - AMOUNT_WIDTH - 24,
      height: boxHeight(1, NAME_SIZE, 1.2),
      fontSize: NAME_SIZE,
      fontWeight: 600,
    }),
    createLayoutText({
      id: `${id}-note`,
      text: item.note,
      x: RIGHT_X,
      y: top + 56,
      width: RIGHT_WIDTH - AMOUNT_WIDTH - 24,
      height: boxHeight(1, NOTE_SIZE, 1.4),
      fontSize: NOTE_SIZE,
      lineHeight: 1.4,
      color: WKND_COLORS.muted,
    }),
    createLayoutText({
      id: `${id}-amount`,
      text: item.amount,
      x: RIGHT_X + RIGHT_WIDTH - AMOUNT_WIDTH,
      y: top + 18,
      width: AMOUNT_WIDTH,
      height: boxHeight(1, NAME_SIZE, 1.2),
      fontSize: NAME_SIZE,
      fontWeight: 600,
      align: "right",
    }),
    {
      ...createLayoutShape({
        id: `${id}-divider`,
        shapeType: "rectangle",
        x: RIGHT_X,
        y: top + INVESTMENT_ITEM_HEIGHT - 1,
        width: RIGHT_WIDTH,
        height: 1,
        fill: WKND_COLORS.black,
      }),
      opacity: 0.35,
    },
  ];
}

export const WKND_INVESTMENT_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "Investment",
  category: "table",
  slide: {
    id: `layout-${ID}`,
    background: WKND_COLORS.cream,
    elements: [
      ...createFrameElements(ID),
      ...createLayoutPill({
        id: `${ID}-pill`,
        text: "Investment",
        x: gridX(1),
        y: gridY(1),
        width: 170,
        height: 50,
        fontSize: 24,
      }),
      {
        ...createLayoutText({
          id: `${ID}-title`,
          text: "What it takes\nto launch",
          x: gridX(1),
          y: gridY(2),
          width: gridWidth(LEFT_SPAN),
          height: boxHeight(2, TITLE_SIZE, TITLE_LINE_HEIGHT),
          fontSize: TITLE_SIZE,
          fontWeight: 600,
          lineHeight: TITLE_LINE_HEIGHT,
        }),
        letterSpacing: -TITLE_SIZE * 0.04,
      },
      createLayoutText({
        id: `${ID}-subtitle`,
        text: "One team from research to launch, over sixteen weeks. Fees are fixed per phase.",
        x: gridX(1),
        y: gridY(4) + 24,
        width: gridWidth(LEFT_SPAN - 1),
        height: boxHeight(3, 24, 1.4),
        fontSize: 24,
        lineHeight: 1.4,
        color: WKND_COLORS.muted,
      }),
      createLayoutShape({
        id: `${ID}-card`,
        shapeType: "roundedRectangle",
        x: gridX(1),
        y: CARD_Y,
        width: gridWidth(LEFT_SPAN),
        height: CARD_HEIGHT,
        cornerRadius: 24,
        fill: WKND_COLORS.blue,
      }),
      createLayoutText({
        id: `${ID}-total-label`,
        text: "Total investment",
        x: gridX(1) + CARD_PADDING,
        y: CARD_Y + 44,
        width: gridWidth(LEFT_SPAN) - CARD_PADDING * 2,
        height: boxHeight(1, 24, 1.3),
        fontSize: 24,
        lineHeight: 1.3,
        color: WKND_COLORS.white,
        opacity: 0.85,
      }),
      {
        ...createLayoutText({
          id: `${ID}-total`,
          text: "Rp 700.000.000",
          x: gridX(1) + CARD_PADDING,
          y: CARD_Y + 92,
          width: gridWidth(LEFT_SPAN) - CARD_PADDING * 2,
          height: TOTAL_SIZE + 2,
          fontSize: TOTAL_SIZE,
          fontWeight: 600,
          lineHeight: 1,
          color: WKND_COLORS.white,
        }),
        letterSpacing: -TOTAL_SIZE * 0.04,
      },
      createLayoutText({
        id: `${ID}-total-note`,
        text: "Excluding VAT. Valid for 30 days from the date of this proposal.",
        x: gridX(1) + CARD_PADDING,
        y: CARD_Y + 206,
        width: gridWidth(LEFT_SPAN) - CARD_PADDING * 2,
        height: boxHeight(2, NOTE_SIZE, 1.4),
        fontSize: NOTE_SIZE,
        lineHeight: 1.4,
        color: WKND_COLORS.white,
        opacity: 0.85,
      }),
      // A sticker on the card's top-right corner.
      {
        ...createRotatedLayoutObject({
          id: `${ID}-object`,
          file: "3d-w.png",
          size: 240,
          center: { x: gridX(LEFT_SPAN) - 20, y: CARD_Y - 6 },
          rotation: 12,
        }),
        src: get3dObjectSrc("w", "yellow"),
      },
      ...ITEMS.flatMap(createItem),
      createLayoutText({
        id: `${ID}-terms`,
        text: "Payment in three parts: 40% on signing, 40% at design sign-off and 20% at launch.",
        x: RIGHT_X,
        y: ITEM_TOP + ITEMS.length * INVESTMENT_ITEM_HEIGHT + INVESTMENT_TERMS_GAP,
        width: RIGHT_WIDTH,
        height: boxHeight(2, 22, 1.45),
        fontSize: 22,
        lineHeight: 1.45,
        color: WKND_COLORS.muted,
      }),
    ],
  },
};

// The payment terms follow the last line item, so fewer items leave no gap.
export function arrangeInvestment({ elements, has, id }: StaticArrangeContext) {
  const terms = elements.get(id("terms"));
  if (!terms || !has("terms")) return;
  const count = ITEMS.filter((_, index) => has(`item-${index + 1}-name`)).length;
  elements.set(terms.id, { ...terms, y: ITEM_TOP + count * INVESTMENT_ITEM_HEIGHT + INVESTMENT_TERMS_GAP });
}
