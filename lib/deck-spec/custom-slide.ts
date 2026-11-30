import { createFrameElements } from "@/lib/backgrounds/background-themes";
import { customElementIds } from "@/lib/deck-spec/custom-ids";
import { type CustomBaseBuilder, placeGroup, templateParts, type TemplatePart } from "@/lib/deck-spec/custom-parts";
import type { DeckSpecIssue, DeckTextMeasure } from "@/lib/deck-spec/deck-spec";
import { createLayoutPlaceholderImage, createLayoutShape, getRotatedOrigin } from "@/lib/layouts/layout-elements";
import { gridHeight, gridWidth, gridX, gridY, LAYOUT_GRID } from "@/lib/layouts/layout-grid";
import { createLayoutText } from "@/lib/layouts/layout-text";
import { contrastRatio } from "@/lib/themes/apply-theme";
import {
  DECK_THEMES,
  type DeckTheme,
  get3dObjectRole,
  get3dObjectSrc,
  getDeckTheme,
  type ThemeId,
  WKND_3D_OBJECTS,
  WKND_3D_SOURCE_SIZE,
  type Wknd3dObject,
} from "@/lib/themes/deck-themes";
import { PRESENTATION_HEIGHT, PRESENTATION_WIDTH, type Slide, type SlideElement, type TextElement, type ThemeBase } from "@/types/presentation";

// Custom slides: elements an agent places on the 24 × 12 brand grid, for
// content no template fits. Only brand tokens are accepted: grid slots, color
// roles that the slide's theme resolves, named text styles and the WKND 3D
// objects. The agent-facing contract is skills/wknd-deck/references/custom-slides.md.

export { CUSTOM_LAYOUT_ID, customElementIds } from "@/lib/deck-spec/custom-ids";
export const CUSTOM_DEFAULT_THEME: ThemeId = "cream";
export const CUSTOM_MAX_ELEMENTS = 12;

export const CUSTOM_ELEMENT_TYPES = ["text", "shape", "image", "object3d", "cards"] as const;
export type CustomElementType = (typeof CUSTOM_ELEMENT_TYPES)[number];

// Taken from the templates' typography, so custom slides match them.
export const CUSTOM_TEXT_STYLES = {
  display: { fontSize: 200, fontWeight: 600, lineHeight: 1, letterSpacing: -8, use: "one huge word or figure, at most one per slide" },
  title: { fontSize: 80, fontWeight: 600, lineHeight: 1.08, letterSpacing: -3.2, use: "the slide's claim, one per slide" },
  heading: { fontSize: 36, fontWeight: 600, lineHeight: 1.2, letterSpacing: -0.72, use: "titles of columns, cards or blocks" },
  lead: { fontSize: 28, fontWeight: 500, lineHeight: 1.35, letterSpacing: 0, use: "an intro or subtitle under the title" },
  body: { fontSize: 22, fontWeight: 400, lineHeight: 1.55, letterSpacing: 0, use: "paragraphs" },
  caption: { fontSize: 16, fontWeight: 400, lineHeight: 1.35, letterSpacing: 0, use: "sources, notes and labels under images" },
  eyebrow: { fontSize: 24, fontWeight: 400, lineHeight: 1.2, letterSpacing: 0, use: "a small outlined pill above the title, 1–3 words" },
} as const;
export type CustomTextStyle = keyof typeof CUSTOM_TEXT_STYLES;

export const CUSTOM_COLOR_ROLES = ["text", "muted", "accent", "surface", "onSurface", "onAccent"] as const;
export type CustomColorRole = (typeof CUSTOM_COLOR_ROLES)[number];

const SHAPES = ["rectangle", "rounded", "circle", "line"] as const;
const ALIGNS = ["left", "center", "right"] as const;
const CARD_COLORS = ["surface", "accent"] as const;
const ELEMENT_FIELDS: Record<CustomElementType, readonly string[]> = {
  text: ["style", "text", "align", "color"],
  shape: ["shape", "color"],
  image: ["rounded"],
  object3d: ["object", "tilt"],
  cards: ["items", "numbered", "color"],
};

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{0,31}$/;
const CORNER_RADIUS = 24;
const IMAGE_RADIUS = 20;
const PILL_PADDING = 48;
const PLACEHOLDER_PHOTOS = 5;
// How far a 3D object's slot may run off the grid, and how much of the object
// must stay on the slide.
const OBJECT_BLEED = { minCol: -6, minRow: -4, maxCol: 30, maxRow: 16, onSlide: 0.25 };
// Text, cards and photos may cover at most this share of the grid's cells.
const MAX_FILL = 2 / 3;

const CARD = { gap: 24, padding: 36, numberWidth: 53, numberHeight: 34, numberGap: 32, titleGap: 12, bodySize: 20, bodyLineHeight: 1.5, maxTitleLines: 3 };

export interface CustomSlideContext {
  measure: DeckTextMeasure;
  errors: DeckSpecIssue[];
  warnings: DeckSpecIssue[];
}

interface Box { x: number; y: number; width: number; height: number }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const oneOf = <T extends string>(values: readonly T[], value: unknown): value is T => typeof value === "string" && (values as readonly string[]).includes(value);
const list = (values: readonly (string | number)[]) => values.join(", ");

function slotBox(slot: { col: number; row: number; cols: number; rows: number }): Box {
  return { x: gridX(slot.col), y: gridY(slot.row), width: gridWidth(slot.cols), height: gridHeight(slot.rows) };
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const containsCenter = (outer: Box, inner: Box) => {
  const cx = inner.x + inner.width / 2;
  const cy = inner.y + inner.height / 2;
  return cx >= outer.x && cx <= outer.x + outer.width && cy >= outer.y && cy <= outer.y + outer.height;
};

// Lines a text needs at a width, or null when one word is wider than the box.
function countLines(text: string, width: number, size: number, weight: number, spacing: number, measure: DeckTextMeasure) {
  const lineWidth = (value: string) => measure(value, size, weight, spacing);
  let lines = 0;
  for (const paragraph of text.split("\n")) {
    lines++;
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      if (lineWidth(word) > width) return null;
      const next = line ? `${line} ${word}` : word;
      if (line && lineWidth(next) > width) {
        lines++;
        line = word;
      } else {
        line = next;
      }
    }
  }
  return lines;
}

// The box a text actually fills: its widest line and its lines, inside its
// element. Template text boxes are often much larger than their words.
function textExtent(element: TextElement, measure: DeckTextMeasure): Box {
  const lineWidth = (value: string) => measure(value, element.fontSize, element.fontWeight, element.letterSpacing);
  let widest = 0;
  let lines = 0;
  for (const paragraph of element.text.split("\n")) {
    let line = "";
    const close = () => { widest = Math.max(widest, lineWidth(line)); lines++; };
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && lineWidth(next) > element.width) {
        close();
        line = word;
      } else {
        line = next;
      }
    }
    close();
  }
  const width = Math.min(widest, element.width);
  const x = element.align === "right" ? element.x + element.width - width : element.align === "center" ? element.x + (element.width - width) / 2 : element.x;
  return { x, y: element.y, width, height: Math.min(element.height, lines * element.fontSize * element.lineHeight) };
}

const rowsFor = (height: number) => {
  let rows = 1;
  while (gridHeight(rows) < height && rows < LAYOUT_GRID.rows) rows++;
  return gridHeight(rows) >= height ? rows : null;
};

function colorOf(theme: DeckTheme, role: CustomColorRole) {
  return theme.colors[role];
}

// Elements keep their own colors as their theme base, so the editor's theme
// picker recolors them like template elements and loading changes nothing.
function withThemeBase<T extends SlideElement>(element: T): T {
  const base: ThemeBase = element.type === "text" ? { color: element.color }
    : element.type === "shape" ? { fill: element.fill, stroke: element.stroke }
      : { src: element.src };
  return { ...element, themeBase: base };
}

interface Parsed {
  id: string;
  type: CustomElementType;
  raw: Record<string, unknown>;
  box: Box;
  path: string;
  // Text this element shows, for the overlap check.
  hasText: boolean;
}

// A template part's slot, size or look, set by an element entry without a type.
interface PartChange { part: TemplatePart; raw: Record<string, unknown>; path: string }

const PART_FIELDS = ["id", "slot", "style", "color", "align", "hidden"];

function readSlot(raw: unknown, at: string, bleed: boolean, error: (at: string, message: string) => void) {
  const ints = isRecord(raw) && ["col", "row", "cols", "rows"].every((key) => Number.isInteger(raw[key]));
  if (!isRecord(raw) || !ints) return error(at, "Use { \"col\", \"row\", \"cols\", \"rows\" } with whole numbers.");
  const value = raw as { col: number; row: number; cols: number; rows: number };
  if (value.cols < 1 || value.rows < 1) return error(at, "cols and rows are at least 1.");
  if (bleed) {
    const { minCol, minRow, maxCol, maxRow } = OBJECT_BLEED;
    if (value.col < minCol || value.row < minRow || value.col + value.cols - 1 > maxCol || value.row + value.rows - 1 > maxRow) {
      return error(at, `A 3D object's slot may run off the slide: col from ${minCol}, row from ${minRow}, ending by column ${maxCol} and row ${maxRow}.`);
    }
  } else if (value.col < 1 || value.row < 1 || value.col + value.cols - 1 > LAYOUT_GRID.columns || value.row + value.rows - 1 > LAYOUT_GRID.rows) {
    return error(at, `The slot runs off the grid: col is 1–${LAYOUT_GRID.columns}, row is 1–${LAYOUT_GRID.rows}, col + cols − 1 ≤ ${LAYOUT_GRID.columns} and row + rows − 1 ≤ ${LAYOUT_GRID.rows}.`);
  }
  return value;
}

// A square 3D object centered in `box`, turned `tilt` degrees, or an error
// message when too little of it stays on the slide.
function placeObject(box: Box, tilt: number) {
  const size = Math.min(box.width, box.height);
  const square = { x: box.x + (box.width - size) / 2, y: box.y + (box.height - size) / 2 };
  const visible = Math.max(0, Math.min(square.x + size, PRESENTATION_WIDTH) - Math.max(square.x, 0)) * Math.max(0, Math.min(square.y + size, PRESENTATION_HEIGHT) - Math.max(square.y, 0));
  if (visible < size * size * OBJECT_BLEED.onSlide) return `Only ${Math.round((visible / (size * size)) * 100)}% of the object is on the slide; keep at least ${OBJECT_BLEED.onSlide * 100}%.`;
  const origin = getRotatedOrigin({ center: { x: square.x + size / 2, y: square.y + size / 2 }, width: size, height: size, rotation: tilt });
  return { ...origin, width: size, height: size, rotation: tilt };
}

export function buildCustomSlide(content: Record<string, unknown>, path: string, themeId: ThemeId | undefined, context: CustomSlideContext, buildBase?: CustomBaseBuilder): Slide | null {
  const { errors, warnings, measure } = context;
  const error = (at: string, message: string) => errors.push({ path: at, message });
  const warn = (at: string, message: string) => warnings.push({ path: at, message });

  const unknown = Object.keys(content).filter((key) => key !== "elements" && key !== "base");
  if (unknown.length) warn(path, `Ignored unknown field${unknown.length === 1 ? "" : "s"} ${unknown.join(", ")}. A custom slide takes: base, elements.`);

  // A custom slide built on a template keeps the template's look, and its
  // elements change the template's parts or add to them.
  let base: ReturnType<CustomBaseBuilder> = null;
  if (content.base !== undefined) {
    const raw = content.base;
    if (!isRecord(raw) || typeof raw.layout !== "string" || (raw.content !== undefined && !isRecord(raw.content))) {
      error(`${path}.base`, "Use { \"layout\": \"<template id>\", \"content\": { … } }.");
      return null;
    }
    base = buildBase?.(raw.layout, (raw.content as Record<string, unknown> | undefined) ?? {}, `${path}.base`) ?? null;
    if (!base) return null;
  }
  // Without a theme, roles take the colors of the theme the template's
  // background belongs to.
  const theme = getDeckTheme(themeId ?? DECK_THEMES.find((item) => item.colors.background.toUpperCase() === base?.slide.background.toUpperCase())?.id ?? CUSTOM_DEFAULT_THEME);
  const parts = base ? templateParts(base) : [];

  const rawElements = content.elements ?? (base ? [] : undefined);
  if (!Array.isArray(rawElements) || (!base && rawElements.length === 0)) {
    error(`${path}.elements`, `Use an array of ${base ? "" : "1–"}${CUSTOM_MAX_ELEMENTS}${base ? " or fewer" : ""} elements${Array.isArray(rawElements) ? `; got ${rawElements.length}` : ""}.`);
    return null;
  }
  const added = rawElements.filter((raw) => !isRecord(raw) || raw.type !== undefined).length;
  if (added > CUSTOM_MAX_ELEMENTS) {
    error(`${path}.elements`, `Use up to ${CUSTOM_MAX_ELEMENTS} elements; got ${added}.`);
    return null;
  }

  const ids = customElementIds(rawElements);
  const parsed: Parsed[] = [];
  const changes: PartChange[] = [];
  const seen = new Set<string>();
  rawElements.forEach((raw, index) => {
    const at = `${path}.elements[${index}]`;
    if (!isRecord(raw)) return error(at, "Each element is an object with a type and a slot.");
    const id = ids[index];
    if (raw.id !== undefined && (typeof raw.id !== "string" || !ID_PATTERN.test(raw.id))) error(`${at}.id`, "Use up to 32 letters, digits and dashes, starting with a letter or digit.");
    if (seen.has(id)) error(`${at}.id`, `Another element already has the id "${id}".`);
    seen.add(id);
    const part = parts.find((item) => item.id === id);
    if (raw.type === undefined && base) {
      if (!part) return error(`${at}.id`, `The template has no part "${id}". Its parts: ${parts.map((item) => item.id).join(", ")}. A new element needs a type.`);
      const extra = Object.keys(raw).filter((key) => !PART_FIELDS.includes(key));
      if (extra.length) error(at, `A template part takes: ${PART_FIELDS.slice(1).join(", ")}. Its text is in base.content.`);
      return changes.push({ part, raw, path: at });
    }
    if (part) return error(`${at}.id`, `"${id}" is a part of the template. Use another id for a new element, or leave out its type to change the part.`);
    if (!oneOf(CUSTOM_ELEMENT_TYPES, raw.type)) return error(`${at}.type`, `Use one of: ${list(CUSTOM_ELEMENT_TYPES)}.`);
    const type = raw.type;
    const extra = Object.keys(raw).filter((key) => !["id", "type", "slot", ...ELEMENT_FIELDS[type]].includes(key));
    if (extra.length) warn(at, `Ignored unknown field${extra.length === 1 ? "" : "s"} ${extra.join(", ")}. A ${type} element takes: ${["id", "slot", ...ELEMENT_FIELDS[type]].join(", ")}.`);

    const value = readSlot(raw.slot, `${at}.slot`, type === "object3d", error);
    if (!value) return;
    parsed.push({ id, type, raw, box: slotBox(value), path: at, hasText: type === "text" || type === "cards" });
  });

  const elements: SlideElement[] = [];
  let photo = 0;
  const textStyles: CustomTextStyle[] = [];
  const elementId = (id: string, part?: string) => `custom-${id}${part ? `-${part}` : ""}`;

  for (const item of parsed) {
    const { raw, box, path: at, id } = item;
    if (item.type === "text") {
      if (!oneOf(Object.keys(CUSTOM_TEXT_STYLES) as CustomTextStyle[], raw.style)) {
        error(`${at}.style`, `Use one of: ${list(Object.keys(CUSTOM_TEXT_STYLES))}.`);
        continue;
      }
      const style = raw.style;
      const spec = CUSTOM_TEXT_STYLES[style];
      textStyles.push(style);
      const text = typeof raw.text === "string" || typeof raw.text === "number" ? String(raw.text).trim() : "";
      if (!text) {
        error(`${at}.text`, "Use a text string.");
        continue;
      }
      if (raw.align !== undefined && !oneOf(ALIGNS, raw.align)) error(`${at}.align`, `Use one of: ${list(ALIGNS)}.`);
      if (raw.color !== undefined && !oneOf(CUSTOM_COLOR_ROLES, raw.color)) error(`${at}.color`, `Use a color role: ${list(CUSTOM_COLOR_ROLES)}.`);
      const align = oneOf(ALIGNS, raw.align) ? raw.align : "left";
      const color = colorOf(theme, oneOf(CUSTOM_COLOR_ROLES, raw.color) ? raw.color : "text");

      if (style === "eyebrow") {
        if (text.includes("\n")) error(`${at}.text`, "An eyebrow is one line.");
        const width = Math.ceil(measure(text, spec.fontSize, spec.fontWeight)) + PILL_PADDING;
        if (width > box.width) error(`${at}.text`, `Too long for its slot: the pill is ${width} px wide and the slot ${box.width} px. Shorten it or widen the slot.`);
        const height = LAYOUT_GRID.rowHeight;
        const x = align === "center" ? box.x + (box.width - width) / 2 : align === "right" ? box.x + box.width - width : box.x;
        elements.push(withThemeBase(createLayoutShape({ id: elementId(id, "outline"), shapeType: "roundedRectangle", x: Math.round(x), y: box.y, width: Math.min(width, box.width), height, cornerRadius: height / 2, fill: "transparent", stroke: color, strokeWidth: 2 })));
        elements.push(withThemeBase(createLayoutText({ id: elementId(id, "label"), text, x: Math.round(x), y: box.y, width: Math.min(width, box.width), height, fontSize: spec.fontSize, align: "center", verticalAlign: "middle", color })));
        continue;
      }

      const lines = countLines(text, box.width, spec.fontSize, spec.fontWeight, spec.letterSpacing, measure);
      const lineHeight = spec.fontSize * spec.lineHeight;
      if (lines === null) {
        error(`${at}.text`, `A word is wider than the slot (${box.width} px at ${style} size). Widen the slot or use a smaller style.`);
      } else if (lines * lineHeight > box.height + 0.5) {
        const rows = rowsFor(lines * lineHeight);
        error(`${at}.text`, `Too long for its slot: it needs ${lines} line${lines === 1 ? "" : "s"} at ${style} size, and the slot holds ${Math.max(0, Math.floor((box.height + 0.5) / lineHeight))}. ${rows ? `Give it ${rows} rows, widen the slot, or shorten it.` : "Shorten it, widen the slot, or use a smaller style."}`);
      }
      const element: TextElement = {
        ...createLayoutText({ id: elementId(id), text, x: box.x, y: box.y, width: box.width, height: box.height, fontSize: spec.fontSize, fontWeight: spec.fontWeight, lineHeight: spec.lineHeight, align, color }),
        letterSpacing: spec.letterSpacing,
      };
      elements.push(withThemeBase(element));
      continue;
    }

    if (item.type === "shape") {
      if (!oneOf(SHAPES, raw.shape)) {
        error(`${at}.shape`, `Use one of: ${list(SHAPES)}.`);
        continue;
      }
      if (raw.color !== undefined && !oneOf(CUSTOM_COLOR_ROLES, raw.color)) error(`${at}.color`, `Use a color role: ${list(CUSTOM_COLOR_ROLES)}.`);
      const fill = colorOf(theme, oneOf(CUSTOM_COLOR_ROLES, raw.color) ? raw.color : raw.shape === "line" ? "muted" : "surface");
      if (raw.shape === "line") {
        elements.push(withThemeBase(createLayoutShape({ id: elementId(id), shapeType: "rectangle", x: box.x, y: box.y, width: box.width, height: 1, fill })));
      } else if (raw.shape === "circle") {
        const size = Math.min(box.width, box.height);
        elements.push(withThemeBase(createLayoutShape({ id: elementId(id), shapeType: "circle", x: box.x + (box.width - size) / 2, y: box.y + (box.height - size) / 2, width: size, height: size, fill })));
      } else {
        elements.push(withThemeBase(createLayoutShape({ id: elementId(id), shapeType: raw.shape === "rounded" ? "roundedRectangle" : "rectangle", ...box, ...(raw.shape === "rounded" ? { cornerRadius: CORNER_RADIUS } : {}), fill })));
      }
      continue;
    }

    if (item.type === "image") {
      if (raw.rounded !== undefined && typeof raw.rounded !== "boolean") error(`${at}.rounded`, "Use true or false.");
      elements.push(withThemeBase(createLayoutPlaceholderImage({ id: elementId(id), ...box, cornerRadius: raw.rounded === false ? 0 : IMAGE_RADIUS, file: `img ${(photo++ % PLACEHOLDER_PHOTOS) + 1}.png` })));
      continue;
    }

    if (item.type === "object3d") {
      if (!oneOf(WKND_3D_OBJECTS, raw.object)) {
        error(`${at}.object`, `Use one of: ${list(WKND_3D_OBJECTS)}.`);
        continue;
      }
      const tilt = raw.tilt ?? 0;
      if (typeof tilt !== "number" || !Number.isFinite(tilt) || tilt < -30 || tilt > 30) {
        error(`${at}.tilt`, "Use a number of degrees from −30 to 30.");
        continue;
      }
      const object = raw.object as Wknd3dObject;
      const placed = placeObject(box, tilt);
      if (typeof placed === "string") {
        error(`${at}.slot`, placed);
        continue;
      }
      elements.push(withThemeBase({
        id: elementId(id),
        type: "image",
        ...placed,
        opacity: 1,
        locked: false,
        visible: true,
        src: get3dObjectSrc(object, theme.object3d[get3dObjectRole(object)]),
        originalWidth: WKND_3D_SOURCE_SIZE,
        originalHeight: WKND_3D_SOURCE_SIZE,
        cornerRadius: 0,
        fit: "contain",
      }));
      continue;
    }

    // Cards: equal cards side by side across the slot.
    const items = raw.items;
    if (!Array.isArray(items) || items.length < 2 || items.length > 4) {
      error(`${at}.items`, `Use an array of 2–4 cards${Array.isArray(items) ? `; got ${items.length}` : ""}.`);
      continue;
    }
    if (raw.numbered !== undefined && typeof raw.numbered !== "boolean") error(`${at}.numbered`, "Use true or false.");
    if (raw.color !== undefined && !oneOf(CARD_COLORS, raw.color)) error(`${at}.color`, `Use ${list(CARD_COLORS)}.`);
    const fillRole = oneOf(CARD_COLORS, raw.color) ? raw.color : "surface";
    const fill = colorOf(theme, fillRole);
    const ink = colorOf(theme, fillRole === "accent" ? "onAccent" : "onSurface");
    const numbered = raw.numbered === true;
    const width = Math.floor((box.width - CARD.gap * (items.length - 1)) / items.length);
    const heading = CUSTOM_TEXT_STYLES.heading;
    items.forEach((card, index) => {
      const cardPath = `${at}.items[${index}]`;
      if (!isRecord(card) || typeof card.title !== "string" || !card.title.trim()) {
        error(cardPath, "Each card is { \"title\", \"body\" } with a title.");
        return;
      }
      const x = box.x + index * (width + CARD.gap);
      const inner = width - CARD.padding * 2;
      elements.push(withThemeBase(createLayoutShape({ id: elementId(id, `card-${index + 1}`), shapeType: "roundedRectangle", x, y: box.y, width, height: box.height, cornerRadius: CORNER_RADIUS, fill })));
      let y = box.y + CARD.padding;
      if (numbered) {
        const label = String(index + 1).padStart(2, "0");
        elements.push(withThemeBase(createLayoutShape({ id: elementId(id, `card-${index + 1}-number-outline`), shapeType: "roundedRectangle", x: x + CARD.padding, y, width: CARD.numberWidth, height: CARD.numberHeight, cornerRadius: CARD.numberHeight / 2, fill: "transparent", stroke: ink, strokeWidth: 1 })));
        elements.push(withThemeBase(createLayoutText({ id: elementId(id, `card-${index + 1}-number-label`), text: label, x: x + CARD.padding, y, width: CARD.numberWidth, height: CARD.numberHeight, fontSize: 16, align: "center", verticalAlign: "middle", color: ink })));
        y += CARD.numberHeight + CARD.numberGap;
      }
      const title = card.title.trim();
      const titleLines = countLines(title, inner, heading.fontSize, heading.fontWeight, heading.letterSpacing, measure);
      if (titleLines === null || titleLines > CARD.maxTitleLines) {
        error(`${cardPath}.title`, `Too long for a card ${inner} px wide: keep it to ${CARD.maxTitleLines} lines or fewer, or widen the slot.`);
        return;
      }
      const titleHeight = Math.ceil(titleLines * heading.fontSize * heading.lineHeight);
      elements.push(withThemeBase({
        ...createLayoutText({ id: elementId(id, `card-${index + 1}-title`), text: title, x: x + CARD.padding, y, width: inner, height: titleHeight, fontSize: heading.fontSize, fontWeight: heading.fontWeight, lineHeight: heading.lineHeight, color: ink }),
        letterSpacing: heading.letterSpacing,
      }));
      y += titleHeight + CARD.titleGap;
      const body = typeof card.body === "string" ? card.body.trim() : "";
      if (card.body !== undefined && typeof card.body !== "string") error(`${cardPath}.body`, "Use a text string.");
      if (!body) return;
      const bodyHeight = box.y + box.height - CARD.padding - y;
      const lines = countLines(body, inner, CARD.bodySize, 400, 0, measure);
      const capacity = Math.max(0, Math.floor((bodyHeight + 0.5) / (CARD.bodySize * CARD.bodyLineHeight)));
      if (lines === null || lines > capacity) {
        error(`${cardPath}.body`, `Too long for its card: about ${capacity} line${capacity === 1 ? "" : "s"} fit${lines ? `, and it needs ${lines}` : ""}. Shorten it, or give the cards more rows.`);
      }
      elements.push(withThemeBase(createLayoutText({ id: elementId(id, `card-${index + 1}-body`), text: body, x: x + CARD.padding, y, width: inner, height: Math.max(bodyHeight, 0), fontSize: CARD.bodySize, lineHeight: CARD.bodyLineHeight, opacity: 0.8, color: ink })));
    });
  }

  // Changes to the template's parts.
  const final = new Map((base?.slide.elements ?? []).map((element) => [element.id, element]));
  const hidden = new Set<string>();
  // Text elements that moved or changed, with where to report a problem.
  const changed = new Map<string, { path: string; label: string }>();
  const seenParts = new Set<string>();
  for (const { part, raw, path: at } of changes) {
    if (seenParts.has(part.id)) {
      error(`${at}.id`, `Part "${part.id}" is changed by another element entry already; put all its changes in one.`);
      continue;
    }
    seenParts.add(part.id);
    if (raw.hidden !== undefined && typeof raw.hidden !== "boolean") error(`${at}.hidden`, "Use true or false.");
    if (raw.hidden === true) {
      part.members.forEach((id) => hidden.add(id));
      continue;
    }
    const isText = part.kind === "text";
    for (const key of ["style", "align"] as const) {
      if (raw[key] !== undefined && !isText) error(`${at}.${key}`, `Only text parts take ${key}; "${part.id}" is ${part.kind === "group" ? "a list item" : `a ${part.kind === "pill" ? "pill" : part.kind}`}.`);
    }
    if (raw.color !== undefined && !isText && part.kind !== "pill") error(`${at}.color`, `Only text parts and pills take color; "${part.id}" is ${part.kind === "group" ? "a list item" : `a ${part.kind}`}.`);
    const members = part.members.map((id) => final.get(id)!);
    const main = final.get(part.main)!;

    if (raw.slot !== undefined) {
      const slot = readSlot(raw.slot, `${at}.slot`, part.kind === "object", error);
      if (slot) {
        const box = slotBox(slot);
        if (part.kind === "object") {
          const placed = placeObject(box, main.rotation);
          if (typeof placed === "string") error(`${at}.slot`, placed);
          else final.set(main.id, { ...main, ...placed } as SlideElement);
        } else if (part.kind === "group") {
          const height = Math.max(...members.map((element) => element.y + element.height)) - Math.min(...members.map((element) => element.y));
          if (height > box.height + 0.5) error(`${at}.slot`, `"${part.id}" is ${Math.ceil(height)} px tall, so it needs ${rowsFor(height) ?? "more than 12"} rows; the slot has ${slot.rows}.`);
          else for (const element of placeGroup(members, box.x, box.y, box.width)) final.set(element.id, element);
        } else if (part.kind === "pill") {
          const dx = box.x - Math.min(...members.map((element) => element.x));
          const dy = box.y - Math.min(...members.map((element) => element.y));
          for (const element of members) final.set(element.id, { ...element, x: element.x + dx, y: element.y + dy } as SlideElement);
        } else {
          // The text or photo takes the slot; what belongs to it (a quote
          // mark, a label) moves along.
          const dx = box.x - main.x;
          const dy = box.y - main.y;
          for (const element of members) final.set(element.id, element.id === main.id ? { ...element, ...box } as SlideElement : { ...element, x: element.x + dx, y: element.y + dy } as SlideElement);
        }
      }
    }

    const current = final.get(part.main)!;
    if (current.type === "text" && (isText || part.kind === "pill")) {
      let next: TextElement = current;
      if (isText && raw.style !== undefined) {
        if (!oneOf(Object.keys(CUSTOM_TEXT_STYLES) as CustomTextStyle[], raw.style) || raw.style === "eyebrow") error(`${at}.style`, `Use one of: ${list(Object.keys(CUSTOM_TEXT_STYLES).filter((style) => style !== "eyebrow"))}.`);
        else {
          const { fontSize, fontWeight, lineHeight, letterSpacing } = CUSTOM_TEXT_STYLES[raw.style];
          next = { ...next, fontSize, fontWeight, lineHeight, letterSpacing };
          textStyles.push(raw.style);
        }
      }
      if (isText && raw.align !== undefined) {
        if (!oneOf(ALIGNS, raw.align)) error(`${at}.align`, `Use one of: ${list(ALIGNS)}.`);
        else next = { ...next, align: raw.align };
      }
      if (raw.color !== undefined) {
        if (!oneOf(CUSTOM_COLOR_ROLES, raw.color)) error(`${at}.color`, `Use a color role: ${list(CUSTOM_COLOR_ROLES)}.`);
        else {
          const color = colorOf(theme, raw.color);
          next = { ...next, color, themeBase: { color } };
          if (part.kind === "pill") for (const element of members) if (element.type === "shape") final.set(element.id, { ...element, stroke: color, themeBase: { fill: element.fill, stroke: color } });
        }
      }
      final.set(next.id, next);
      if (isText && (raw.slot !== undefined || raw.style !== undefined || raw.align !== undefined)) {
        changed.set(next.id, { path: at, label: part.id });
        const lines = countLines(next.text, next.width, next.fontSize, next.fontWeight, next.letterSpacing, measure);
        const lineHeight = next.fontSize * next.lineHeight;
        if (lines === null) error(at, `A word of "${part.id}" is wider than its box (${next.width} px). Give it a wider slot or a smaller style.`);
        else if (lines * lineHeight > next.height + 0.5) {
          const rows = rowsFor(lines * lineHeight);
          error(at, `"${part.id}" doesn't fit: it needs ${lines} line${lines === 1 ? "" : "s"} and its box holds ${Math.max(0, Math.floor((next.height + 0.5) / lineHeight))}. ${raw.slot === undefined ? "Give it a slot" : rows ? `Give it ${rows} rows` : "Give it a wider slot"}, use a smaller style, or shorten the text in base.content.`);
        }
      }
    }
  }

  // New elements and moved template text never sit on other text. Template
  // text is measured by the words it shows, not its (often wider) box.
  if (base) {
    const newTexts = new Map<string, { path: string; label: string }>();
    for (const item of parsed) if (item.hasText) for (const element of elements) if (element.id === elementId(item.id) || element.id.startsWith(`${elementId(item.id)}-`)) newTexts.set(element.id, { path: `${item.path}.slot`, label: item.id });
    const texts = [...final.values(), ...elements].filter((element): element is TextElement => element.type === "text" && element.role !== "background" && !hidden.has(element.id) && element.text.trim().length > 0);
    const extents = new Map(texts.map((element) => [element.id, newTexts.has(element.id) ? element as Box : textExtent(element, measure)]));
    const owner = (id: string) => changed.get(id)?.label ?? newTexts.get(id)?.label ?? parts.find((part) => part.members.includes(id))?.id ?? id;
    const reported = new Set<string>();
    for (const [id, where] of [...changed, ...newTexts]) {
      for (const other of texts) {
        if (other.id === id || owner(other.id) === where.label || (newTexts.has(id) && newTexts.has(other.id))) continue;
        const key = [where.label, owner(other.id)].sort().join("|");
        if (reported.has(key) || !overlaps(extents.get(id)!, extents.get(other.id)!)) continue;
        reported.add(key);
        error(where.path, `"${where.label}" overlaps the text of "${owner(other.id)}". Text never sits on other text.`);
      }
    }
  }

  // Composition checks.
  const texts = parsed.filter((item) => item.hasText);
  texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => {
    if (overlaps(a.box, b.box)) error(`${b.path}.slot`, `Overlaps the text of element "${a.id}". Text never sits on other text.`);
  }));
  for (const item of parsed) {
    if (item.type !== "text") continue;
    const below = parsed.slice(0, parsed.indexOf(item)).reverse().find((other) => (other.type === "shape" && other.raw.shape !== "line") || other.type === "image" || other.type === "cards" ? containsCenter(other.box, item.box) : false);
    if (below?.type === "image") {
      warn(`${item.path}`, `Sits on photo "${below.id}" without a shape behind it; it may be hard to read. Put a shape between them or move the text.`);
      continue;
    }
    if (below?.type === "cards") continue;
    const backdropRole = below?.type === "shape" && oneOf(CUSTOM_COLOR_ROLES, below.raw.color) ? below.raw.color : below?.type === "shape" ? "surface" : null;
    const backdrop = backdropRole ? colorOf(theme, backdropRole) : theme.colors.background;
    const style = oneOf(Object.keys(CUSTOM_TEXT_STYLES) as CustomTextStyle[], item.raw.style) ? item.raw.style : "body";
    const color = colorOf(theme, oneOf(CUSTOM_COLOR_ROLES, item.raw.color) ? item.raw.color : "text");
    const minimum = CUSTOM_TEXT_STYLES[style].fontSize >= 36 ? 3 : 4.5;
    const ratio = contrastRatio(color, backdrop);
    if (ratio < minimum) {
      warn(`${item.path}.color`, `Weak contrast (${ratio.toFixed(1)}:1, aim for ${minimum}:1) on ${backdropRole ? `${backdropRole === "accent" ? "an" : "a"} ${backdropRole} shape` : `the ${theme.id} slide`}.${backdropRole === "surface" ? " Use onSurface." : backdropRole === "accent" ? " Use onAccent." : ""}`);
    }
  }
  for (const style of ["display", "title"] as const) {
    const count = textStyles.filter((item) => item === style).length;
    if (count > 1) warn(`${path}.elements`, `${count} ${style} texts; a slide has one focal point, so use ${style} once.`);
  }
  const cells = new Set<string>();
  for (const item of parsed) {
    if (item.type !== "text" && item.type !== "cards" && item.type !== "image") continue;
    const slot = item.raw.slot as { col: number; row: number; cols: number; rows: number };
    for (let col = slot.col; col < slot.col + slot.cols; col++) for (let row = slot.row; row < slot.row + slot.rows; row++) cells.add(`${col}:${row}`);
  }
  const share = cells.size / (LAYOUT_GRID.columns * LAYOUT_GRID.rows);
  if (share > MAX_FILL) warn(`${path}.elements`, `Text, cards and photos cover ${Math.round(share * 100)}% of the grid; leave room to breathe (at most about ${Math.round(MAX_FILL * 100)}%).`);

  if (base) {
    return { ...base.slide, elements: [...[...final.values()].filter((element) => !hidden.has(element.id)), ...elements] };
  }
  const frame = createFrameElements("custom", theme.tone === "dark" ? "light" : "dark").map(withThemeBase);
  return {
    id: "custom-slide",
    background: theme.colors.background,
    darkMode: theme.tone === "dark",
    themeId: theme.id,
    elements: [...elements, ...frame],
  };
}

// The example the catalog and `layouts show custom` give.
export const CUSTOM_SLIDE_EXAMPLE = {
  elements: [
    { type: "text", style: "eyebrow", text: "Hasil pilot", slot: { col: 1, row: 1, cols: 6, rows: 1 } },
    { id: "figure", type: "text", style: "display", text: "[X]%", slot: { col: 1, row: 3, cols: 11, rows: 4 } },
    { type: "text", style: "title", text: "lebih sedikit\npembeli berhenti\ndi checkout", slot: { col: 13, row: 3, cols: 12, rows: 4 } },
    { type: "text", style: "caption", color: "muted", text: "Sumber: [Data pilot, Bulan 2026]", slot: { col: 1, row: 12, cols: 10, rows: 1 } },
  ],
};
