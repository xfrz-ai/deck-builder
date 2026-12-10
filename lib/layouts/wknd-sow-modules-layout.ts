import { createFrameElements } from "@/lib/backgrounds/background-themes";
import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import {
  createLayoutPill,
  createLayoutShape,
  createRotatedLayoutObject,
  WKND_COLORS,
} from "@/lib/layouts/layout-elements";
import { gridWidth, gridX, gridY } from "@/lib/layouts/layout-grid";
import { createLayoutText } from "@/lib/layouts/layout-text";
import {
  fitSowPills,
  flowSowPills,
  padCount,
  readSowModules,
  replaceSowElements,
  SOW_CARD_INK,
  SOW_DEFAULT_MODULES,
  titleTooLong,
  tooManyModules,
  type SowModule,
  type SowPillStyle,
  type SowProblem,
} from "@/lib/layouts/sow-shared";
import { estimateComponentText, type MeasureComponentText } from "@/lib/text/component-text";
import type { SlideElement } from "@/types/presentation";

const ID = "wknd-sow-modules";
const CARD_TOP = 300;
const CARD_BOTTOM = 944;
const CARD_GAP = 24;
const PADDING = 34;
// The lower card of the stacked last column is at least this tall.
const STACK_MIN_LOWER = 232;

export const SOW_MODULES_MIN_GROUPS = 2;
export const SOW_MODULES_MAX_GROUPS = 4;
export const SOW_MODULES_DEFAULT_UNIT = "modules";

type NumberStyle = "hero" | "large" | "inline";

const NUMBER_STYLES = {
  hero: { fontSize: 168, height: 168, labelGap: -6 },
  large: { fontSize: 112, height: 112, labelGap: -4 },
  inline: { fontSize: 52, height: 56, labelGap: 0 },
} as const;

// Where the pills may start, below the title and the count (and its label).
const PILLS_MIN_OFFSET: Record<NumberStyle, number> = { hero: 230, large: 176, inline: 102 };

// Larger pills first; each card takes the largest that fits. Narrow cards
// only take the smallest.
const PILL_STYLES: readonly SowPillStyle[] = [
  { height: 62, fontSize: 27, gapX: 14, gapY: 14 },
  { height: 52, fontSize: 22, gapX: 12, gapY: 12 },
  { height: 44, fontSize: 18, gapX: 10, gapY: 10 },
];
const NARROW_SPAN = 7;

interface CardFrame {
  x: number;
  y: number;
  width: number;
  height: number;
  span: number;
  number: NumberStyle;
}

const pillStyles = (frame: Pick<CardFrame, "span">) => (frame.span <= NARROW_SPAN ? PILL_STYLES.slice(-1) : PILL_STYLES);

// Pill block height of a card's modules, from the pills' own flow.
function pillsHeight(items: readonly string[], width: number, style: SowPillStyle, measure: MeasureComponentText) {
  return -flowSowPills({ id: "measure", items, x: 0, width, bottom: 0, style, measure }).top;
}

// Two groups split the width in half. Three or four use 8 + 9 + 7 columns;
// with four, the last column stacks two cards, the lower one as tall as its
// pills need.
function cardFrames(modules: readonly SowModule[], measure: MeasureComponentText): CardFrame[] {
  const full = (column: number, span: number): CardFrame => ({
    x: gridX(column), y: CARD_TOP, width: gridWidth(span), height: CARD_BOTTOM - CARD_TOP, span, number: "hero",
  });
  if (modules.length === 2) return [full(1, 12), full(13, 12)];
  const frames = [full(1, 8), full(9, 9), full(18, 7)];
  if (modules.length === 3) return frames;
  const width = gridWidth(7);
  const pills = pillsHeight(modules[3].items, width - PADDING * 2, PILL_STYLES[PILL_STYLES.length - 1], measure);
  const lower = Math.max(STACK_MIN_LOWER, PILLS_MIN_OFFSET.inline + pills + PADDING);
  const split = CARD_BOTTOM - lower - CARD_GAP;
  return [
    frames[0],
    frames[1],
    { ...frames[2], height: split - CARD_TOP, number: "large" },
    { ...frames[2], y: split + CARD_GAP, height: lower, number: "inline" },
  ];
}

function createCard(frame: CardFrame, module: SowModule, index: number, unit: string, measure: MeasureComponentText) {
  const id = `${ID}-module-${index + 1}`;
  const style = NUMBER_STYLES[frame.number];
  const right = frame.x + frame.width - PADDING;
  const numberY = frame.y + (frame.number === "inline" ? 26 : 30);
  const titleWidth = frame.width - PADDING * 2 - 200;
  const problems: SowProblem[] = [];
  const titleText = measure(module.title, 42, 600, -42 * 0.03);
  if (titleText > titleWidth) problems.push(titleTooLong(index, Math.floor((module.title.length * titleWidth) / titleText)));
  const pills = fitSowPills(
    { id: `${id}-item`, items: module.items, x: frame.x + PADDING, width: frame.width - PADDING * 2, bottom: frame.y + frame.height - PADDING, measure },
    pillStyles(frame),
    frame.y + PILLS_MIN_OFFSET[frame.number],
  );
  if (!pills.fits) problems.push(tooManyModules(index));
  const elements: SlideElement[] = [
    createLayoutShape({
      id: `${id}-card`,
      shapeType: "roundedRectangle",
      x: frame.x,
      y: frame.y,
      width: frame.width,
      height: frame.height,
      cornerRadius: 28,
      fill: WKND_COLORS.cream,
    }),
    {
      ...createLayoutText({
        id: `${id}-title`,
        text: module.title,
        x: frame.x + PADDING,
        y: frame.y + 34,
        width: titleWidth,
        height: 52,
        fontSize: 42,
        fontWeight: 600,
        color: SOW_CARD_INK,
      }),
      letterSpacing: -42 * 0.03,
    },
    {
      ...createLayoutText({
        id: `${id}-count`,
        text: padCount(module.items.length),
        x: right - 320,
        y: numberY,
        width: 320,
        height: style.height,
        fontSize: style.fontSize,
        fontWeight: 700,
        lineHeight: 1,
        align: "right",
        color: WKND_COLORS.blue,
      }),
      letterSpacing: -style.fontSize * 0.06,
    },
    ...(frame.number === "inline" ? [] : [
      createLayoutText({
        id: `${id}-count-label`,
        text: unit,
        x: right - 200,
        y: numberY + style.height + style.labelGap,
        width: 200,
        height: 22,
        fontSize: 17,
        align: "right",
        color: WKND_COLORS.muted,
      }),
    ]),
    ...pills.elements,
  ];
  return { elements, problems };
}

function createModuleCards(modules: readonly SowModule[], unit: string, measure: MeasureComponentText = estimateComponentText) {
  const frames = cardFrames(modules, measure);
  const cards = modules.map((module, index) => createCard(frames[index], module, index, unit, measure));
  return { elements: cards.flatMap((card) => card.elements), problems: cards.flatMap((card) => card.problems) };
}

// Deck spec: draws the cards for `modules`, two to four groups.
export function arrangeSowModules(context: StaticArrangeContext) {
  const modules = readSowModules(context.content.modules, context, {
    min: SOW_MODULES_MIN_GROUPS,
    max: SOW_MODULES_MAX_GROUPS,
    withProduct: false,
  });
  const unit = context.content.unit;
  if (unit !== undefined && typeof unit !== "string") context.error("unit", "Use a text string.");
  if (!modules) return;
  const label = typeof unit === "string" && unit.trim() ? unit.trim() : SOW_MODULES_DEFAULT_UNIT;
  replaceSowElements(context, ["module-"], createModuleCards(modules, label, context.measure));
}

export const WKND_SOW_MODULES_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "SOW Modules",
  category: "sow",
  slide: {
    id: `layout-${ID}`,
    background: WKND_COLORS.blue,
    darkMode: true,
    elements: [
      // Stacked W halves in the top-right corner, partly behind the cards.
      createRotatedLayoutObject({
        id: `${ID}-object`,
        file: "3d-w.png",
        size: 640,
        center: { x: 1690, y: 120 },
        rotation: -14,
      }),
      ...createFrameElements(ID, "light"),
      ...createLayoutPill({
        id: `${ID}-eyebrow`,
        text: "SOW",
        x: gridX(1),
        y: gridY(1),
        width: 112,
        height: 48,
        fontSize: 24,
        color: WKND_COLORS.white,
      }),
      {
        ...createLayoutText({
          id: `${ID}-title`,
          text: "Scope of Work",
          x: gridX(1),
          y: gridY(2),
          width: gridWidth(12),
          height: 84,
          fontSize: 80,
          fontWeight: 600,
          lineHeight: 1,
          color: WKND_COLORS.white,
        }),
        letterSpacing: -80 * 0.04,
      },
      ...createModuleCards(SOW_DEFAULT_MODULES, SOW_MODULES_DEFAULT_UNIT).elements,
    ],
  },
};
