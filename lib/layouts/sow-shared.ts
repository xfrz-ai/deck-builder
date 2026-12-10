import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import { createLayoutPill } from "@/lib/layouts/layout-elements";
import { estimateComponentText, type MeasureComponentText } from "@/lib/text/component-text";
import type { SlideElement } from "@/types/presentation";

// Shared by the SOW templates: groups of modules shown as cards, each with
// its module count and one outlined pill per module. The deck spec gives the
// groups as data; the card layout and the pills are computed from it.

export interface SowModule {
  title: string;
  // The product or system a group belongs to; only SOW Overview shows it.
  product?: string;
  items: readonly string[];
}

export interface SowPillStyle {
  height: number;
  fontSize: number;
  gapX: number;
  gapY: number;
}

export interface SowProblem {
  field: string;
  message: string;
}

// Text on the fixed cream cards sits one step off #111111 so toggling dark
// mode, which swaps #111111 and #FFFFFF, leaves it readable.
export const SOW_CARD_INK = "#121212";
export const SOW_MAX_MODULES_PER_GROUP = 24;

// Placeholder copy, so the template combines with any deck.
export const SOW_DEFAULT_MODULES: readonly SowModule[] = [
  { title: "Lorem", product: "Lorem App", items: ["Lorem", "Ipsum Dolor", "Sit Amet", "Consectetur", "Adipiscing", "Elit Sed", "Do", "Eiusmod", "Tempor", "Incididunt Ut", "Labore Et"] },
  { title: "Ipsum", product: "Ipsum Suite", items: ["Dolore", "Magna Aliqua", "Ut Enim Ad", "Minim", "Veniam Quis", "Nostrud", "Exercitation Ullamco", "Laboris Nisi", "Aliquip Ex", "Commodo Consequat", "Duis Aute", "Irure Dolor", "Voluptate"] },
  { title: "Dolor", product: "Ipsum Suite", items: ["Velit Esse", "Cillum", "Fugiat", "Nulla", "Pariatur", "Excepteur", "Sint", "Occaecat", "Cupidatat"] },
  { title: "Sit Amet", product: "Ipsum Suite", items: ["Proident", "Sunt In", "Culpa"] },
];

export function padCount(count: number) {
  return String(count).padStart(2, "0");
}

// Pill width from the text width; the side padding (about 0.85em each)
// also absorbs an estimate's error, so labels never wrap.
function pillWidth(label: string, fontSize: number, measure: MeasureComponentText) {
  return Math.ceil(measure(label, fontSize) * 1.02 + fontSize * 1.7);
}

// Pills flow left to right, wrap at `width` and sit on `bottom`. Returns
// where the top row starts, and whether a label is wider than a whole row.
export function flowSowPills({
  bottom,
  id,
  items,
  measure = estimateComponentText,
  style,
  width,
  x,
}: {
  bottom: number;
  // "<card id>-item": each pill is "<id>-<row>-<column>".
  id: string;
  items: readonly string[];
  measure?: MeasureComponentText;
  style: SowPillStyle;
  width: number;
  x: number;
}) {
  const rows: { label: string; x: number; width: number }[][] = [[]];
  let rowX = 0;
  let tooWide = false;
  for (const label of items) {
    const natural = pillWidth(label, style.fontSize, measure);
    if (natural > width) tooWide = true;
    const pill = Math.min(width, natural);
    if (rowX > 0 && rowX + pill > width) {
      rows.push([]);
      rowX = 0;
    }
    rows[rows.length - 1].push({ label, x: rowX, width: pill });
    rowX += pill + style.gapX;
  }
  const top = bottom - rows.length * style.height - (rows.length - 1) * style.gapY;
  const elements = rows.flatMap((row, rowIndex) =>
    row.flatMap((pill, pillIndex) =>
      createLayoutPill({
        id: `${id}-${rowIndex + 1}-${pillIndex + 1}`,
        text: pill.label,
        x: x + pill.x,
        y: top + rowIndex * (style.height + style.gapY),
        width: pill.width,
        height: style.height,
        fontSize: style.fontSize,
        color: SOW_CARD_INK,
      }),
    ),
  );
  return { elements, top, tooWide };
}

// The largest pill style whose pills fit between `minTop` and `bottom`.
export function fitSowPills(
  options: Omit<Parameters<typeof flowSowPills>[0], "style">,
  styles: readonly SowPillStyle[],
  minTop: number,
) {
  let last: ReturnType<typeof flowSowPills> | undefined;
  for (const style of styles) {
    last = flowSowPills({ ...options, style });
    if (last.top >= minTop && !last.tooWide) return { ...last, fits: true };
  }
  return { ...last!, fits: false };
}

const nonEmpty = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;

// Reads `content.modules`, reporting what is wrong with it. Returns null
// when it can't be drawn.
export function readSowModules(
  value: unknown,
  { error }: Pick<StaticArrangeContext, "error">,
  { max, min, withProduct }: { min: number; max: number; withProduct: boolean },
): SowModule[] | null {
  // A missing field is reported by the builder, as required.
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    error("modules", `Use an array of ${min}–${max} groups${Array.isArray(value) ? `; got ${value.length}` : ""}.`);
    return null;
  }
  let valid = true;
  const modules = value.map((group, index): SowModule => {
    const path = `modules[${index}]`;
    if (typeof group !== "object" || group === null || Array.isArray(group)) {
      error(path, `Each group is an object with: title, ${withProduct ? "product, " : ""}items.`);
      valid = false;
      return { title: "", items: [] };
    }
    const { items, product, title } = group as Record<string, unknown>;
    if (!nonEmpty(title)) {
      error(`${path}.title`, "This field is required.");
      valid = false;
    }
    if (withProduct && product !== undefined && typeof product !== "string") {
      error(`${path}.product`, "Use a text string.");
      valid = false;
    }
    if (!Array.isArray(items) || items.length < 1 || items.length > SOW_MAX_MODULES_PER_GROUP || !items.every(nonEmpty)) {
      error(`${path}.items`, `Use an array of 1–${SOW_MAX_MODULES_PER_GROUP} module names.`);
      valid = false;
    }
    return {
      title: nonEmpty(title) ? title.trim() : "",
      ...(withProduct && nonEmpty(product) ? { product: product.trim() } : {}),
      items: Array.isArray(items) ? items.filter(nonEmpty).map((item) => item.trim()) : [],
    };
  });
  return valid ? modules : null;
}

// Swaps a SOW template's generated elements (ids starting with one of
// `prefixes`) for new ones, which go on top in their own order.
export function replaceSowElements(
  { elements, error, id }: Pick<StaticArrangeContext, "elements" | "error" | "id">,
  prefixes: readonly string[],
  built: { elements: SlideElement[]; problems: SowProblem[] },
) {
  for (const key of [...elements.keys()]) if (prefixes.some((prefix) => key.startsWith(id(prefix)))) elements.delete(key);
  for (const element of built.elements) elements.set(element.id, element);
  for (const problem of built.problems) error(problem.field, problem.message);
}

export function tooManyModules(index: number): SowProblem {
  return {
    field: `modules[${index}].items`,
    message: "Too many modules, or names too long, to fit this group's card. Shorten the names, or split the group in two.",
  };
}

export function titleTooLong(index: number, characters: number): SowProblem {
  return {
    field: `modules[${index}].title`,
    message: `Too long for this card: about ${characters} characters fit on one line. Shorten it.`,
  };
}
