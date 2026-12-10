import { createFrameElements } from "@/lib/backgrounds/background-themes";
import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import {
  createLayoutObject,
  createLayoutPhone,
  createLayoutPill,
  createLayoutShape,
  getRotatedOrigin,
  PHONE_MOCKUP_SOURCE,
  WKND_COLORS,
} from "@/lib/layouts/layout-elements";
import { gridX, LAYOUT_GRID } from "@/lib/layouts/layout-grid";
import { createLayoutText } from "@/lib/layouts/layout-text";
import { estimateComponentText, measureForLayout, type MeasureComponentText } from "@/lib/text/component-text";
import type { SlideElement } from "@/types/presentation";

const ID = "wknd-mockup-phone-shipped";
// Two tilted phones over a large W on the left; story and metrics right.
const CONTENT_RIGHT = gridX(LAYOUT_GRID.columns) + LAYOUT_GRID.columnWidth;
const TEXT_X = 1162;
const TITLE_SIZE = 80;
const TITLE_LINE_HEIGHT = 1.04;
const ROW_TOP = 641;
const ROW_HEIGHT = 62;
const VALUE_GAP = 15;
// Right-aligned value boxes, so only their right edge matters.
const VALUE_BOX = 240;

// The parts line up from the right edge by their text widths: old value
// (24px), arrow (20px), new value (36px).
const ARROW_WIDTH = 20;
const BEFORE_SIZE = 24;
const AFTER_SIZE = 36;
const AFTER_SPACING = -AFTER_SIZE * 0.02;
const LABEL_SIZE = 17;
const LABEL_PADDING = 20;
const PILL_PADDING = 48;
const METRICS = [
  { label: "Lorem ipsum dolor", before: "7", after: "1" },
  { label: "Sit amet consectetur", before: "2m 40s", after: "48s" },
  { label: "Adipiscing elit sed", before: "41%", after: "49%" },
] as const;

// Where a metric's old value, its strike and the arrow sit.
function metricGeometry(before: string, after: string, measure: MeasureComponentText) {
  const beforeWidth = Math.ceil(measureForLayout(measure, before, BEFORE_SIZE));
  const afterLeft = CONTENT_RIGHT - Math.ceil(measureForLayout(measure, after, AFTER_SIZE, 600, AFTER_SPACING));
  const arrowRight = afterLeft - VALUE_GAP;
  const beforeRight = arrowRight - ARROW_WIDTH - VALUE_GAP;
  return { beforeWidth, arrowRight, beforeRight };
}

const labelWidth = (text: string, measure: MeasureComponentText) =>
  Math.ceil(measureForLayout(measure, text, LABEL_SIZE, 600)) + LABEL_PADDING * 2;

// Each label is centred over its phone at `labelCenter`.
const PHONES = [
  {
    key: "before",
    label: "Before · v1.0",
    labelCenter: { x: 183, y: 141 },
    fill: WKND_COLORS.orange,
    width: 320,
    center: { x: 300, y: 545 },
    rotation: -7,
  },
  {
    key: "after",
    label: "After · v1.1",
    labelCenter: { x: 648, y: 87 },
    fill: WKND_COLORS.blue,
    width: 345,
    center: { x: 677, y: 555 },
    rotation: 6,
  },
] as const;

function createPhone(phone: (typeof PHONES)[number]): SlideElement[] {
  const height = Math.round(
    (phone.width * PHONE_MOCKUP_SOURCE.height) / PHONE_MOCKUP_SOURCE.width,
  );
  const labelHeight = 37;
  const width = labelWidth(phone.label, estimateComponentText);
  const labelBox = { x: Math.round(phone.labelCenter.x - width / 2), y: phone.labelCenter.y, width };

  return [
    createLayoutPhone({
      id: `${ID}-${phone.key}-phone`,
      width: phone.width,
      rotation: phone.rotation,
      ...getRotatedOrigin({
        center: phone.center,
        width: phone.width,
        height,
        rotation: phone.rotation,
      }),
    }),
    createLayoutShape({
      id: `${ID}-${phone.key}-label-background`,
      shapeType: "roundedRectangle",
      ...labelBox,
      height: labelHeight,
      cornerRadius: labelHeight / 2,
      fill: phone.fill,
    }),
    createLayoutText({
      id: `${ID}-${phone.key}-label`,
      text: phone.label,
      ...labelBox,
      height: labelHeight,
      fontSize: LABEL_SIZE,
      fontWeight: 600,
      align: "center",
      verticalAlign: "middle",
      color: WKND_COLORS.white,
    }),
  ];
}

function createMetric(
  metric: (typeof METRICS)[number],
  index: number,
): SlideElement[] {
  const id = `${ID}-metric-${index + 1}`;
  const top = ROW_TOP + index * ROW_HEIGHT;
  const centerY = top + ROW_HEIGHT / 2;
  const { arrowRight, beforeRight, beforeWidth } = metricGeometry(metric.before, metric.after, estimateComponentText);

  return [
    {
      ...createLayoutShape({
        id: `${id}-divider`,
        shapeType: "rectangle",
        x: TEXT_X,
        y: top,
        width: CONTENT_RIGHT - TEXT_X,
        height: 1,
        fill: WKND_COLORS.black,
      }),
      opacity: 0.15,
    },
    createLayoutText({
      id: `${id}-label`,
      text: metric.label,
      x: TEXT_X,
      y: centerY - 14,
      width: 360,
      height: 28,
      fontSize: 20,
      verticalAlign: "middle",
      color: WKND_COLORS.muted,
    }),
    createLayoutText({
      id: `${id}-before`,
      text: metric.before,
      x: beforeRight - VALUE_BOX,
      y: centerY - 16,
      width: VALUE_BOX,
      height: 32,
      fontSize: BEFORE_SIZE,
      align: "right",
      verticalAlign: "middle",
      color: WKND_COLORS.muted,
      opacity: 0.6,
    }),
    // Strikethrough for the old value; text has no strikethrough style.
    {
      ...createLayoutShape({
        id: `${id}-before-strike`,
        shapeType: "rectangle",
        x: beforeRight - beforeWidth,
        y: centerY,
        width: beforeWidth,
        height: 1.5,
        fill: WKND_COLORS.muted,
      }),
      opacity: 0.6,
    },
    createLayoutText({
      id: `${id}-arrow`,
      text: "→",
      x: arrowRight - VALUE_BOX,
      y: centerY - 14,
      width: VALUE_BOX,
      height: 28,
      fontSize: 20,
      align: "right",
      verticalAlign: "middle",
      color: WKND_COLORS.muted,
    }),
    {
      ...createLayoutText({
        id: `${id}-after`,
        text: metric.after,
        x: CONTENT_RIGHT - VALUE_BOX,
        y: centerY - 22,
        width: VALUE_BOX,
        height: 44,
        fontSize: AFTER_SIZE,
        fontWeight: 600,
        align: "right",
        verticalAlign: "middle",
      }),
      letterSpacing: AFTER_SPACING,
    },
  ];
}

export const WKND_MOCKUP_PHONE_SHIPPED_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "Shipped Metrics",
  category: "iphone",
  slide: {
    id: `layout-${ID}`,
    background: WKND_COLORS.cream,
    elements: [
      // Oversized W cropped by the left and bottom edges, behind the phones.
      createLayoutObject({
        id: `${ID}-object`,
        file: "3d-w.png",
        size: 1040,
        x: -245,
        y: 414,
      }),
      ...PHONES.flatMap(createPhone),
      ...createFrameElements(ID),
      ...createLayoutPill({
        id: `${ID}-pill`,
        text: "Lorem ipsum",
        x: TEXT_X,
        y: 278,
        width: Math.ceil(estimateComponentText("Lorem ipsum", 20)) + PILL_PADDING,
        height: 45,
        fontSize: 20,
      }),
      {
        ...createLayoutText({
          id: `${ID}-title`,
          text: "Lorem ipsum dolor\nsit amet.",
          x: TEXT_X,
          y: 347,
          width: CONTENT_RIGHT - TEXT_X,
          height: Math.ceil(2 * TITLE_SIZE * TITLE_LINE_HEIGHT) + 2,
          fontSize: TITLE_SIZE,
          fontWeight: 600,
          lineHeight: TITLE_LINE_HEIGHT,
        }),
        letterSpacing: -TITLE_SIZE * 0.04,
      },
      createLayoutText({
        id: `${ID}-body`,
        text: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt.",
        x: TEXT_X,
        y: 535,
        width: CONTENT_RIGHT - TEXT_X,
        height: Math.ceil(2 * 22 * 1.45) + 2,
        fontSize: 22,
        lineHeight: 1.45,
        color: WKND_COLORS.muted,
      }),
      ...METRICS.flatMap(createMetric),
    ],
  },
};

// Deck spec: the phone labels fit their text, centred over their phone, and
// each metric's values line up from the right by their widths.
export function arrangePhoneShipped({ elements, error, has, id, measure }: StaticArrangeContext) {
  for (const phone of PHONES) {
    const text = elements.get(id(`${phone.key}-label`));
    const background = elements.get(id(`${phone.key}-label-background`));
    if (text?.type !== "text" || !background) continue;
    const width = labelWidth(text.text, measure);
    const x = Math.round(phone.labelCenter.x - width / 2);
    elements.set(text.id, { ...text, x, width });
    elements.set(background.id, { ...background, x, width });
  }
  METRICS.forEach((_, index) => {
    const prefix = `metric-${index + 1}`;
    if (!has(`${prefix}-after`)) return;
    const value = (suffix: string) => {
      const element = elements.get(id(`${prefix}-${suffix}`));
      return element?.type === "text" ? element : undefined;
    };
    const before = value("before");
    const after = value("after")!;
    const arrow = value("arrow");
    const strike = elements.get(id(`${prefix}-before-strike`));
    const geometry = metricGeometry(before?.text ?? "", after.text, measure);
    // The label and the values share the row.
    const label = value("label");
    const valuesLeft = before ? geometry.beforeRight - geometry.beforeWidth : geometry.arrowRight + VALUE_GAP;
    if (label && label.x + measureForLayout(measure, label.text, label.fontSize) > valuesLeft - VALUE_GAP) {
      error(`metrics[${index}]`, "The label and the values don't fit on one row together. Shorten the label or the values.");
    }
    if (before) elements.set(before.id, { ...before, x: geometry.beforeRight - VALUE_BOX });
    if (strike) elements.set(strike.id, { ...strike, x: geometry.beforeRight - geometry.beforeWidth, width: geometry.beforeWidth });
    if (arrow) elements.set(arrow.id, { ...arrow, x: geometry.arrowRight - VALUE_BOX });
  });
}
