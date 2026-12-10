import { createFrameElements } from "@/lib/backgrounds/background-themes";
import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import {
  createLayoutObject,
  createLayoutPill,
  createLayoutShape,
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
import { estimateComponentText, measureForLayout, type MeasureComponentText } from "@/lib/text/component-text";
import type { SlideElement } from "@/types/presentation";

const ID = "wknd-sow-overview";

export const SOW_OVERVIEW_MIN_GROUPS = 2;
export const SOW_OVERVIEW_MAX_GROUPS = 4;

// Summary panel on columns 1–8; cards in two 8-column columns on 9–16 and
// 17–24, all between the top of row 1 and the footer.
const CARD_TOP = gridY(1);
const CARD_BOTTOM = 944;
const CARD_GAP = 24;
const CARD_WIDTH = gridWidth(8);
const COLUMNS = [gridX(9), gridX(17)];
const PADDING = 30;
const PILL: SowPillStyle = { height: 44, fontSize: 18, gapX: 10, gapY: 8 };
// A lower card is at least this tall; one under this height has a smaller count.
const MIN_LOWER = 228;
const SHORT_CARD = 300;

type Swatch = "cream" | "yellow" | "orange" | "outline";
// By group: the first is cream, then yellow, orange and a white outline.
const SWATCHES: readonly Swatch[] = ["cream", "yellow", "orange", "outline"];

interface CardFrame {
  x: number;
  y: number;
  height: number;
}

const countSize = (height: number) => (height < SHORT_CARD ? 72 : 112);
// Pills start below the title and the count.
const pillsOffset = (height: number) => Math.max(100, 26 + countSize(height)) + 16;

function pillsHeight(items: readonly string[], measure: MeasureComponentText) {
  return -flowSowPills({ id: "measure", items, x: 0, width: CARD_WIDTH - PADDING * 2, bottom: 0, style: PILL, measure }).top;
}

// A column of one card, or of two: halves when both fit, otherwise the
// lower card as tall as its pills need.
function stackColumn(x: number, upper: SowModule, lower: SowModule | undefined, measure: MeasureComponentText): CardFrame[] {
  const total = CARD_BOTTOM - CARD_TOP;
  if (!lower) return [{ x, y: CARD_TOP, height: total }];
  const half = (total - CARD_GAP) / 2;
  const need = (module: SowModule, height: number) => pillsOffset(height) + pillsHeight(module.items, measure) + PADDING;
  let lowerHeight = half;
  if (need(upper, half) > half || need(lower, half) > half) {
    const small = pillsOffset(MIN_LOWER) + pillsHeight(lower.items, measure) + PADDING;
    lowerHeight = small < SHORT_CARD ? Math.max(MIN_LOWER, small) : need(lower, SHORT_CARD);
  }
  const upperHeight = total - CARD_GAP - lowerHeight;
  return [
    { x, y: CARD_TOP, height: upperHeight },
    { x, y: CARD_TOP + upperHeight + CARD_GAP, height: lowerHeight },
  ];
}

// Groups fill the left column top to bottom and the right one, in the
// order 1 (left top), 2 (right top), 3 (left bottom), 4 (right bottom).
function cardFrames(modules: readonly SowModule[], measure: MeasureComponentText): CardFrame[] {
  const [left, right] = [0, 1].map((column) => stackColumn(COLUMNS[column], modules[column], modules[column + 2], measure));
  return modules.map((_, index) => (index % 2 === 0 ? left : right)[Math.floor(index / 2)]);
}

// Filled swatch, or a white outline for the last group.
function createSwatch({ height, id, swatch, width, x, y }: { height: number; id: string; swatch: Swatch; width: number; x: number; y: number }) {
  const outline = swatch === "outline";
  return createLayoutShape({
    id,
    shapeType: "roundedRectangle",
    x,
    y,
    width,
    height,
    cornerRadius: height / 2,
    fill: outline ? "transparent" : WKND_COLORS[swatch],
    stroke: WKND_COLORS[outline ? "white" : swatch],
    strokeWidth: outline ? 2 : 0,
  });
}

function createCard(frame: CardFrame, module: SowModule, index: number, measure: MeasureComponentText) {
  const id = `${ID}-module-${index + 1}`;
  const right = frame.x + CARD_WIDTH - PADDING;
  const size = countSize(frame.height);
  const titleWidth = CARD_WIDTH - PADDING * 2 - 220;
  const problems: SowProblem[] = [];
  const titleText = measure(module.title, 34, 600, -34 * 0.02);
  if (titleText > titleWidth) problems.push(titleTooLong(index, Math.floor((module.title.length * titleWidth) / titleText)));
  const pills = fitSowPills(
    { id: `${id}-item`, items: module.items, x: frame.x + PADDING, width: CARD_WIDTH - PADDING * 2, bottom: frame.y + frame.height - PADDING, measure },
    [PILL],
    frame.y + pillsOffset(frame.height),
  );
  if (!pills.fits) problems.push(tooManyModules(index));
  const elements: SlideElement[] = [
    createLayoutShape({
      id: `${id}-card`,
      shapeType: "roundedRectangle",
      x: frame.x,
      y: frame.y,
      width: CARD_WIDTH,
      height: frame.height,
      cornerRadius: 28,
      fill: WKND_COLORS.cream,
    }),
    ...(module.product ? [
      createLayoutText({
        id: `${id}-product`,
        text: module.product,
        x: frame.x + PADDING,
        y: frame.y + 32,
        width: 240,
        height: 20,
        fontSize: 16,
        color: WKND_COLORS.muted,
      }),
    ] : []),
    {
      ...createLayoutText({
        id: `${id}-title`,
        text: module.title,
        x: frame.x + PADDING,
        y: frame.y + 58,
        width: titleWidth,
        height: 42,
        fontSize: 34,
        fontWeight: 600,
        color: SOW_CARD_INK,
      }),
      letterSpacing: -34 * 0.02,
    },
    {
      ...createLayoutText({
        id: `${id}-count`,
        text: padCount(module.items.length),
        x: right - 240,
        y: frame.y + 26,
        width: 240,
        height: size,
        fontSize: size,
        fontWeight: 700,
        lineHeight: 1,
        align: "right",
        color: WKND_COLORS.blue,
      }),
      letterSpacing: -size * 0.06,
    },
    ...pills.elements,
  ];
  return { elements, problems };
}

// Segmented bar: one capsule per group, as wide as its share of the total.
const BAR = { x: gridX(1), y: 618, width: gridWidth(8), height: 24, gap: 4 };

function createBar(modules: readonly SowModule[]): SlideElement[] {
  const total = modules.reduce((sum, module) => sum + module.items.length, 0);
  const usable = BAR.width - BAR.gap * (modules.length - 1);
  let x = BAR.x;
  return modules.map((module, index) => {
    const last = index === modules.length - 1;
    const width = last ? BAR.x + BAR.width - x : Math.round((usable * module.items.length) / total);
    const segment = createSwatch({ id: `${ID}-bar-${index + 1}`, swatch: SWATCHES[index], x, y: BAR.y, width, height: BAR.height });
    x += width + BAR.gap;
    return segment;
  });
}

// Two-column legend under the bar, in the cards' order: groups 1 and 3
// left, 2 and 4 right.
const LEGEND = { top: 658, rowHeight: 26, columns: [gridX(1), gridX(5)] };

function createLegend(modules: readonly SowModule[], measure: MeasureComponentText): SlideElement[] {
  return modules.flatMap((module, index) => {
    const x = LEGEND.columns[index % 2];
    const y = LEGEND.top + Math.floor(index / 2) * LEGEND.rowHeight;
    const label = `${module.title} ${padCount(module.items.length)}`;
    const labelWidth = Math.ceil(measureForLayout(measure, label, 20)) + 6;
    const id = `${ID}-legend-${index + 1}`;
    return [
      createSwatch({ id: `${id}-dot`, swatch: SWATCHES[index], x, y: y + 6, width: 12, height: 12 }),
      createLayoutText({ id: `${id}-label`, text: label, x: x + 22, y, width: labelWidth, height: 24, fontSize: 20, color: WKND_COLORS.white }),
      ...(module.product ? [
        createLayoutText({ id: `${id}-product`, text: module.product, x: x + 22 + labelWidth + 6, y: y + 3, width: 120, height: 20, fontSize: 15, opacity: 0.6, color: WKND_COLORS.white }),
      ] : []),
    ];
  });
}

function createModuleElements(modules: readonly SowModule[], measure: MeasureComponentText = estimateComponentText) {
  const frames = cardFrames(modules, measure);
  const cards = modules.map((module, index) => createCard(frames[index], module, index, measure));
  return {
    elements: [...createBar(modules), ...createLegend(modules, measure), ...cards.flatMap((card) => card.elements)],
    problems: cards.flatMap((card) => card.problems),
  };
}

function totalOf(modules: readonly SowModule[]) {
  return modules.reduce((sum, module) => sum + module.items.length, 0);
}

// "modules across 2 products", or just "modules" when no group names one.
function defaultTotalLabel(modules: readonly SowModule[]) {
  const products = new Set(modules.flatMap((module) => (module.product ? [module.product] : []))).size;
  return products ? `modules across ${products} product${products === 1 ? "" : "s"}` : "modules";
}

// Deck spec: draws the bar, legend and cards for `modules`, two to four
// groups, and counts the total.
export function arrangeSowOverview(context: StaticArrangeContext) {
  const modules = readSowModules(context.content.modules, context, {
    min: SOW_OVERVIEW_MIN_GROUPS,
    max: SOW_OVERVIEW_MAX_GROUPS,
    withProduct: true,
  });
  if (!modules) return;
  const total = context.elements.get(context.id("total"));
  if (total?.type === "text") context.elements.set(total.id, { ...total, text: String(totalOf(modules)) });
  const label = context.elements.get(context.id("total-label"));
  if (label?.type === "text" && context.content.totalLabel === undefined) {
    context.elements.set(label.id, { ...label, text: defaultTotalLabel(modules) });
  }
  replaceSowElements(context, ["bar-", "legend-", "module-"], createModuleElements(modules, context.measure));
}

// Frame with the bottom-left footer in dark ink, since it sits on the W.
function createFrame(): SlideElement[] {
  return createFrameElements(ID, "light").map((element) =>
    element.id === `${ID}-footer-left` && element.type === "text"
      ? { ...element, color: SOW_CARD_INK }
      : element,
  );
}

export const WKND_SOW_OVERVIEW_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "SOW Overview",
  category: "sow",
  slide: {
    id: `layout-${ID}`,
    background: WKND_COLORS.blue,
    darkMode: true,
    elements: [
      // Yellow W in the bottom-left corner: only the top half shows, the
      // bottom half sits below the canvas, and the cards overlap its tip.
      createLayoutObject({
        id: `${ID}-object`,
        file: "3d-w.png",
        size: 900,
        x: -60,
        y: 664,
      }),
      ...createFrame(),
      ...createLayoutPill({
        id: `${ID}-eyebrow`,
        text: "SOW",
        x: gridX(1),
        y: gridY(1),
        width: 104,
        height: 48,
        fontSize: 24,
        color: WKND_COLORS.white,
      }),
      {
        ...createLayoutText({
          id: `${ID}-title`,
          text: "Scope of Work",
          x: gridX(1),
          y: 196,
          width: gridWidth(8),
          height: 58,
          fontSize: 58,
          fontWeight: 600,
          lineHeight: 1,
          color: WKND_COLORS.white,
        }),
        letterSpacing: -58 * 0.04,
      },
      {
        ...createLayoutText({
          id: `${ID}-subtitle`,
          text: "Lorem & Ipsum",
          x: gridX(1),
          y: 254,
          width: gridWidth(8),
          height: 58,
          fontSize: 58,
          fontWeight: 600,
          lineHeight: 1,
          color: WKND_COLORS.yellow,
        }),
        letterSpacing: -58 * 0.04,
      },
      {
        ...createLayoutText({
          id: `${ID}-total`,
          text: String(totalOf(SOW_DEFAULT_MODULES)),
          x: gridX(1) - 8,
          y: 346,
          width: gridWidth(8),
          height: 200,
          fontSize: 230,
          fontWeight: 700,
          lineHeight: 0.92,
          color: WKND_COLORS.white,
        }),
        letterSpacing: -230 * 0.06,
      },
      createLayoutText({
        id: `${ID}-total-label`,
        text: defaultTotalLabel(SOW_DEFAULT_MODULES),
        x: gridX(1),
        y: 568,
        width: gridWidth(8),
        height: 32,
        fontSize: 26,
        color: WKND_COLORS.white,
      }),
      ...createModuleElements(SOW_DEFAULT_MODULES).elements,
    ],
  },
};
