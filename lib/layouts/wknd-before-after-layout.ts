import { createFrameElements } from "@/lib/backgrounds/background-themes";
import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import {
  createLayoutPill,
  createLayoutShape,
  createRotatedLayoutObject,
  WKND_COLORS,
} from "@/lib/layouts/layout-elements";
import { gridWidth, gridX, gridY, LAYOUT_GRID } from "@/lib/layouts/layout-grid";
import { createLayoutText } from "@/lib/layouts/layout-text";
import { createFullTextHeader } from "@/lib/layouts/wknd-full-text-shared";
import { get3dObjectSrc } from "@/lib/themes/deck-themes";
import { componentTextFits } from "@/lib/text/component-text";
import type { SlideElement, TextElement } from "@/types/presentation";

const ID = "wknd-before-after";
// Two 11-column panels under the Full Text header, an outlined "before" and
// a blue "after", with a 3D arrow in the two columns between them.
const PANEL_SPAN = 11;
const PANEL_TOP = gridY(5);
const PANEL_BOTTOM = gridY(LAYOUT_GRID.rows) + LAYOUT_GRID.rowHeight;
const PADDING = 48;
const INNER_WIDTH = gridWidth(PANEL_SPAN) - PADDING * 2;
const LABEL_Y = PANEL_TOP + 44;
const VALUE_SIZE = 96;
const VALUE_Y = LABEL_Y + 50 + 28;
const TITLE_SIZE = 32;
const TITLE_LINE_HEIGHT = 1.2;
// The value's height and the gap under it: the title and body move up by
// this much when a panel has no value.
const BEFORE_AFTER_VALUE_SPACE = VALUE_SIZE + 2 + 24;
const TITLE_Y = VALUE_Y + BEFORE_AFTER_VALUE_SPACE;
const BODY_SIZE = 22;
const BODY_LINE_HEIGHT = 1.5;
const BODY_LINES = 4;
const BODY_Y = TITLE_Y + Math.ceil(2 * TITLE_SIZE * TITLE_LINE_HEIGHT) + 2 + 16;
// Konva drops a line that overflows its box by even a fraction.
const boxHeight = (lines: number, size: number, lineHeight: number) =>
  Math.ceil(lines * size * lineHeight) + 2;

const PANELS = [
  {
    key: "before",
    column: 1,
    label: "Before",
    value: "12 days",
    title: "Every campaign started from a blank file",
    body: "Each market rebuilt its own banners and emails, so launches slipped and the brand looked different in every channel.",
  },
  {
    key: "after",
    column: LAYOUT_GRID.columns - PANEL_SPAN + 1,
    label: "After",
    value: "3 days",
    title: "One kit, shared by every market",
    body: "Templates and rules in one library let teams launch in days, and every channel finally looks like the same brand.",
  },
] as const;

function createPanel(panel: (typeof PANELS)[number]): SlideElement[] {
  const id = `${ID}-${panel.key}`;
  const isAfter = panel.key === "after";
  const x = gridX(panel.column);
  const contentX = x + PADDING;
  const ink = isAfter ? WKND_COLORS.white : WKND_COLORS.black;

  return [
    createLayoutShape({
      id: `${id}-panel`,
      shapeType: "roundedRectangle",
      x,
      y: PANEL_TOP,
      width: gridWidth(PANEL_SPAN),
      height: PANEL_BOTTOM - PANEL_TOP,
      cornerRadius: 24,
      fill: isAfter ? WKND_COLORS.blue : "transparent",
      ...(isAfter ? {} : { stroke: WKND_COLORS.black, strokeWidth: 2 }),
    }),
    ...createLayoutPill({
      id,
      text: panel.label,
      x: contentX,
      y: LABEL_Y,
      width: 120,
      height: 50,
      fontSize: 24,
      color: ink,
    }),
    {
      ...createLayoutText({
        id: `${id}-value`,
        text: panel.value,
        x: contentX,
        y: VALUE_Y,
        width: INNER_WIDTH,
        height: VALUE_SIZE + 2,
        fontSize: VALUE_SIZE,
        fontWeight: 600,
        lineHeight: 1,
        color: isAfter ? WKND_COLORS.white : WKND_COLORS.blue,
      }),
      letterSpacing: -VALUE_SIZE * 0.04,
    },
    {
      ...createLayoutText({
        id: `${id}-title`,
        text: panel.title,
        x: contentX,
        y: TITLE_Y,
        width: INNER_WIDTH,
        height: boxHeight(2, TITLE_SIZE, TITLE_LINE_HEIGHT),
        fontSize: TITLE_SIZE,
        fontWeight: 600,
        lineHeight: TITLE_LINE_HEIGHT,
        color: ink,
      }),
      letterSpacing: -TITLE_SIZE * 0.02,
    },
    createLayoutText({
      id: `${id}-body`,
      text: panel.body,
      x: contentX,
      y: BODY_Y,
      width: INNER_WIDTH,
      height: boxHeight(BODY_LINES, BODY_SIZE, BODY_LINE_HEIGHT),
      fontSize: BODY_SIZE,
      lineHeight: BODY_LINE_HEIGHT,
      color: isAfter ? WKND_COLORS.white : WKND_COLORS.muted,
      opacity: isAfter ? 0.85 : 1,
    }),
  ];
}

export const WKND_BEFORE_AFTER_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "Before / After",
  category: "text",
  slide: {
    id: `layout-${ID}`,
    background: WKND_COLORS.cream,
    elements: [
      ...createFrameElements(ID),
      ...createFullTextHeader({ id: ID, color: WKND_COLORS.black }),
      ...PANELS.flatMap(createPanel),
      // Pointing from the before panel to the after panel, over the gap.
      {
        ...createRotatedLayoutObject({
          id: `${ID}-object`,
          file: "3d-arrow.png",
          size: 240,
          center: { x: 960, y: (PANEL_TOP + PANEL_BOTTOM) / 2 },
          rotation: 48,
        }),
        src: get3dObjectSrc("arrow", "yellow"),
      },
    ],
  },
};

// A panel without a value moves its title and body up into the value's
// place, and a one-line title pulls its body up by the line it doesn't use.
export function arrangeBeforeAfter({ elements, has, id, measure }: StaticArrangeContext) {
  const titleLine = Math.ceil(TITLE_SIZE * TITLE_LINE_HEIGHT);
  for (const { key } of PANELS) {
    const title = elements.get(id(`${key}-title`)) as TextElement | undefined;
    const body = elements.get(id(`${key}-body`));
    if (!title || !body) continue;
    const valueShift = has(`${key}-value`) ? 0 : BEFORE_AFTER_VALUE_SPACE;
    const oneLine = componentTextFits({ ...title, height: titleLine }, measure, 1);
    elements.set(title.id, {
      ...title,
      y: title.y - valueShift,
      ...(oneLine ? { height: boxHeight(1, TITLE_SIZE, TITLE_LINE_HEIGHT) } : {}),
    });
    elements.set(body.id, { ...body, y: body.y - valueShift - (oneLine ? titleLine : 0) });
  }
}
