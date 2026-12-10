import { createFrameElements } from "@/lib/backgrounds/background-themes";
import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import {
  createLayoutObject,
  createLayoutPill,
  createLayoutShape,
  WKND_COLORS,
} from "@/lib/layouts/layout-elements";
import { gridX, LAYOUT_GRID } from "@/lib/layouts/layout-grid";
import { createLayoutText } from "@/lib/layouts/layout-text";
import { estimateComponentText, measureForLayout, type MeasureComponentText } from "@/lib/text/component-text";
import type { ImageElement, SlideElement } from "@/types/presentation";

const ID = "wknd-mockup-phone";
// The phone render includes its screen content.
const PHONE_SRC = "/assets/mockup-iphone/QA/Phone%20Mockup.png";
const PHONE_SOURCE = { width: 360, height: 740 };
const PHONE_WIDTH = 366;
const PHONE_Y = 154;
const W_SIZE = 165;
const W_ROTATION = -15;
// Content to the right of the phone runs from column 8 to the right margin.
const CONTENT_X = gridX(8);
const CONTENT_WIDTH =
  gridX(LAYOUT_GRID.columns) + LAYOUT_GRID.columnWidth - CONTENT_X;
const CARD_TOP = 306;
const CARD_PADDING = 32;
const HEADER_HEIGHT = 76;
const ROW_HEIGHT = 75;
const ICON_SIZE = 32;
const COLUMN_PITCH = 152;
// Device columns are centred, the last one 110px in from the card's edge.
const LAST_COLUMN_CENTER = CONTENT_WIDTH - 110;
const DIVIDER_COLOR = "#EDE6D6";
const NAME_SIZE = 22;
const HEADER_SIZE = 18;
const LEGEND_SIZE = 19;
const LEGEND_ICON = 22;
const PILL_PADDING = 48;

const STATUS = {
  pass: { fill: WKND_COLORS.blue, glyph: "✓", color: WKND_COLORS.white },
  fail: { fill: WKND_COLORS.orange, glyph: "✕", color: WKND_COLORS.white },
  minor: { fill: WKND_COLORS.yellow, glyph: "!", color: WKND_COLORS.black },
} as const;

export const MATRIX_STATUSES = ["pass", "fail", "minor"] as const;
type Status = (typeof MATRIX_STATUSES)[number];
export const MATRIX_MIN_DEVICES = 2;
export const MATRIX_MAX_DEVICES = 5;
export const MATRIX_MAX_TESTS = 6;

export interface MatrixLabels {
  testCase: string;
  pass: string;
  fail: string;
  minor: string;
}

export interface MatrixTest {
  name: string;
  results: readonly Status[];
}

export const MATRIX_DEFAULT_LABELS: MatrixLabels = { testCase: "Test case", pass: "Pass", fail: "Fail", minor: "Minor issue" };
export const MATRIX_DEFAULT_DEVICES = ["Lorem", "Ipsum", "Dolor", "Sit amet", "Consectetur"];
export const MATRIX_DEFAULT_TESTS: readonly MatrixTest[] = [
  { name: "Lorem ipsum", results: ["pass", "pass", "pass", "pass", "pass"] },
  { name: "Dolor sit amet", results: ["pass", "fail", "pass", "minor", "pass"] },
  { name: "Consectetur", results: ["pass", "pass", "minor", "pass", "pass"] },
  { name: "Adipiscing elit", results: ["pass", "pass", "pass", "pass", "minor"] },
  { name: "Sed do eiusmod", results: ["minor", "fail", "pass", "pass", "pass"] },
  { name: "Tempor", results: ["pass", "pass", "pass", "fail", "pass"] },
];

const phone: ImageElement = {
  id: `${ID}-phone`,
  type: "image",
  x: gridX(1) + 20,
  y: PHONE_Y,
  width: PHONE_WIDTH,
  height: Math.round((PHONE_WIDTH * PHONE_SOURCE.height) / PHONE_SOURCE.width),
  rotation: 0,
  opacity: 1,
  locked: false,
  visible: true,
  src: PHONE_SRC,
  originalWidth: PHONE_SOURCE.width,
  originalHeight: PHONE_SOURCE.height,
  cornerRadius: 0,
  fit: "contain",
};

// Perched on the phone's top-right corner. Rotation pivots on the top-left
// corner, so offset it to turn the object about its centre.
function createW(): ImageElement {
  const center = { x: 498, y: 170 };
  const angle = (W_ROTATION * Math.PI) / 180;
  const half = W_SIZE / 2;

  return {
    ...createLayoutObject({
      id: `${ID}-object`,
      file: "3d-w.png",
      size: W_SIZE,
      x: Math.round(center.x - half * Math.cos(angle) + half * Math.sin(angle)),
      y: Math.round(center.y - half * Math.sin(angle) - half * Math.cos(angle)),
    }),
    rotation: W_ROTATION,
  };
}

function createStatusIcon(
  id: string,
  status: Status,
  x: number,
  y: number,
  size: number,
): SlideElement[] {
  const { color, fill, glyph } = STATUS[status];

  return [
    createLayoutShape({
      id: `${id}-circle`,
      shapeType: "circle",
      x,
      y,
      width: size,
      height: size,
      fill,
    }),
    createLayoutText({
      id: `${id}-glyph`,
      text: glyph,
      x,
      y,
      width: size,
      height: size,
      fontSize: Math.round(size * 0.55),
      fontWeight: 700,
      lineHeight: 1,
      align: "center",
      verticalAlign: "middle",
      color,
    }),
  ];
}

// Legend entries side by side, each as wide as its label.
function createLegend(labels: MatrixLabels, measure: MeasureComponentText): SlideElement[] {
  const top = 237;
  const height = 46;
  let x = 20;
  const items = MATRIX_STATUSES.map((status) => {
    const labelWidth = Math.ceil(measureForLayout(measure, labels[status], LEGEND_SIZE));
    const item = { status, label: labels[status], x, labelWidth };
    x += LEGEND_ICON + 9 + labelWidth + 24;
    return item;
  });
  const last = items[items.length - 1];

  return [
    createLayoutShape({
      id: `${ID}-legend`,
      shapeType: "roundedRectangle",
      x: CONTENT_X,
      y: top,
      width: last.x + LEGEND_ICON + 9 + last.labelWidth + 20,
      height,
      cornerRadius: height / 2,
      fill: WKND_COLORS.cream,
    }),
    ...items.flatMap((item) => [
      ...createStatusIcon(
        `${ID}-legend-${item.status}`,
        item.status,
        CONTENT_X + item.x,
        top + (height - LEGEND_ICON) / 2,
        LEGEND_ICON,
      ),
      createLayoutText({
        id: `${ID}-legend-${item.status}-label`,
        text: item.label,
        x: CONTENT_X + item.x + LEGEND_ICON + 9,
        y: top,
        width: item.labelWidth + 8,
        height,
        fontSize: LEGEND_SIZE,
        verticalAlign: "middle",
        color: WKND_COLORS.muted,
      }),
    ]),
  ];
}

// Columns line up from the right, so fewer devices leave a wider name column.
function columnCenter(index: number, count: number) {
  return CONTENT_X + LAST_COLUMN_CENTER - (count - 1 - index) * COLUMN_PITCH;
}

const rowX = CONTENT_X + CARD_PADDING;
const nameWidth = (count: number) => Math.round(columnCenter(0, count) - COLUMN_PITCH / 2 - rowX - 8);

function createMatrix(devices: readonly string[], tests: readonly MatrixTest[], labels: MatrixLabels): SlideElement[] {
  const rowsTop = CARD_TOP + HEADER_HEIGHT;
  const cardHeight = HEADER_HEIGHT + tests.length * ROW_HEIGHT + 16;
  const rowWidth = CONTENT_WIDTH - CARD_PADDING * 2;
  const count = devices.length;

  return [
    createLayoutShape({
      id: `${ID}-card`,
      shapeType: "roundedRectangle",
      x: CONTENT_X,
      y: CARD_TOP,
      width: CONTENT_WIDTH,
      height: cardHeight,
      cornerRadius: 28,
      fill: WKND_COLORS.cream,
    }),
    createLayoutText({
      id: `${ID}-header-test`,
      text: labels.testCase,
      x: rowX,
      y: CARD_TOP,
      width: nameWidth(count),
      height: HEADER_HEIGHT,
      fontSize: HEADER_SIZE,
      verticalAlign: "middle",
      color: WKND_COLORS.muted,
    }),
    ...devices.map((device, index) =>
      createLayoutText({
        id: `${ID}-header-device-${index + 1}`,
        text: device,
        x: columnCenter(index, count) - COLUMN_PITCH / 2,
        y: CARD_TOP,
        width: COLUMN_PITCH,
        height: HEADER_HEIGHT,
        fontSize: HEADER_SIZE,
        align: "center",
        verticalAlign: "middle",
        color: WKND_COLORS.muted,
      }),
    ),
    ...tests.flatMap((test, rowIndex) => {
      const id = `${ID}-row-${rowIndex + 1}`;
      const top = rowsTop + rowIndex * ROW_HEIGHT;

      return [
        createLayoutShape({
          id: `${id}-divider`,
          shapeType: "rectangle",
          x: rowX,
          y: top,
          width: rowWidth,
          height: 1.5,
          fill: DIVIDER_COLOR,
        }),
        createLayoutText({
          id: `${id}-name`,
          text: test.name,
          x: rowX,
          y: top,
          width: nameWidth(count),
          height: ROW_HEIGHT,
          fontSize: NAME_SIZE,
          fontWeight: 600,
          verticalAlign: "middle",
        }),
        ...test.results.flatMap((status, columnIndex) =>
          createStatusIcon(
            `${id}-result-${columnIndex + 1}`,
            status,
            columnCenter(columnIndex, count) - ICON_SIZE / 2,
            top + (ROW_HEIGHT - ICON_SIZE) / 2,
            ICON_SIZE,
          ),
        ),
      ];
    }),
  ];
}

const nonEmpty = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;

// Deck spec: draws the legend and the matrix from `devices`, `tests` and
// `labels`, and reports text that doesn't fit its column.
export function arrangePhoneMatrix({ content, elements, error, id, measure }: StaticArrangeContext) {
  const labels = { ...MATRIX_DEFAULT_LABELS };
  if (content.labels !== undefined) {
    if (typeof content.labels !== "object" || content.labels === null || Array.isArray(content.labels)) error("labels", "Use an object with testCase, pass, fail and minor.");
    else for (const key of Object.keys(labels) as (keyof MatrixLabels)[]) {
      const value = (content.labels as Record<string, unknown>)[key];
      if (nonEmpty(value)) labels[key] = value.trim();
    }
  }
  const { devices, tests } = content;
  if (devices === undefined || tests === undefined) return;
  if (!Array.isArray(devices) || devices.length < MATRIX_MIN_DEVICES || devices.length > MATRIX_MAX_DEVICES || !devices.every(nonEmpty)) {
    error("devices", `Use an array of ${MATRIX_MIN_DEVICES}–${MATRIX_MAX_DEVICES} device names.`);
    return;
  }
  const names = devices.map((device) => device.trim());
  names.forEach((device, index) => {
    if (measureForLayout(measure, device, HEADER_SIZE) > COLUMN_PITCH - 12) error(`devices[${index}]`, "Too long for its column: about 14 characters fit. Shorten it.");
  });
  if (!Array.isArray(tests) || tests.length < 1 || tests.length > MATRIX_MAX_TESTS) {
    error("tests", `Use an array of 1–${MATRIX_MAX_TESTS} test cases${Array.isArray(tests) ? `; got ${tests.length}` : ""}.`);
    return;
  }
  const read: MatrixTest[] = [];
  tests.forEach((test, index) => {
    const path = `tests[${index}]`;
    const { name, results } = (typeof test === "object" && test !== null ? test : {}) as Record<string, unknown>;
    if (!nonEmpty(name)) error(`${path}.name`, "This field is required.");
    else if (measureForLayout(measure, name.trim(), NAME_SIZE, 600) > nameWidth(names.length)) error(`${path}.name`, `Too long for the name column with ${names.length} devices. Shorten it.`);
    const valid = Array.isArray(results) && results.length === names.length && results.every((result) => MATRIX_STATUSES.includes(result as Status));
    if (!valid) error(`${path}.results`, `Use an array of ${names.length} results, one per device, each ${MATRIX_STATUSES.join(", ")}.`);
    if (nonEmpty(name) && valid) read.push({ name: name.trim(), results: results as Status[] });
  });
  if (read.length !== tests.length) return;
  for (const key of [...elements.keys()]) {
    if (["legend", "card", "header-test", "header-device-", "row-"].some((prefix) => key.startsWith(id(prefix)))) elements.delete(key);
  }
  for (const element of [...createLegend(labels, measure), ...createMatrix(names, read, labels)]) elements.set(element.id, element);
}

export const WKND_MOCKUP_PHONE_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "Device Matrix",
  category: "iphone",
  slide: {
    id: `layout-${ID}`,
    background: WKND_COLORS.orange,
    darkMode: true,
    elements: [
      ...createFrameElements(ID, "light"),
      phone,
      createW(),
      ...createLayoutPill({
        id: `${ID}-pill`,
        text: "Lorem ipsum",
        x: CONTENT_X,
        y: 84,
        width: Math.ceil(estimateComponentText("Lorem ipsum", 22)) + PILL_PADDING,
        height: 46,
        fontSize: 22,
        color: WKND_COLORS.white,
      }),
      {
        ...createLayoutText({
          id: `${ID}-title`,
          text: "Lorem ipsum dolor sit.",
          x: CONTENT_X,
          y: 150,
          width: CONTENT_WIDTH,
          height: 76,
          fontSize: 66,
          fontWeight: 600,
          lineHeight: 1,
          color: WKND_COLORS.white,
        }),
        letterSpacing: -3,
      },
      ...createLegend(MATRIX_DEFAULT_LABELS, estimateComponentText),
      ...createMatrix(MATRIX_DEFAULT_DEVICES, MATRIX_DEFAULT_TESTS, MATRIX_DEFAULT_LABELS),
    ],
  },
};
