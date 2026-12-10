import { buildComponentSlide, buildTableData, COMPONENT_LAYOUTS, type ComponentContext } from "@/lib/deck-spec/component-layouts";
import type { CustomBaseBuilder } from "@/lib/deck-spec/custom-parts";
import { buildCustomSlide, CUSTOM_LAYOUT_ID } from "@/lib/deck-spec/custom-slide";
import type { DeckBuildResult, DeckSpec, DeckSpecIssue, DeckTextMeasure } from "@/lib/deck-spec/deck-spec";
import {
  OBJECT_FIELD,
  SIDE_FIELD,
  STATIC_LAYOUT_CONTENT,
  TABLE_HEADER_FIELDS,
  type StaticField,
  type StaticImageField,
  type StaticLayoutContent,
  type StaticTextField,
} from "@/lib/deck-spec/static-layouts";
import { createUniqueId } from "@/lib/id";
import { gridWidth } from "@/lib/layouts/layout-grid";
import { syncJournalFrame } from "@/lib/layouts/journal-frame";
import { SLIDE_LAYOUTS } from "@/lib/layouts/layout-registry";
import { DEFAULT_TEMPLATE_STYLE, getLayoutStyle, getTemplateStyle, isTemplateStyleId, TEMPLATE_STYLE_IDS, type TemplateStyleId } from "@/lib/layouts/template-styles";
import { duplicateSlideWithNewIds } from "@/lib/slides/slide-utils";
import { updateTableSlide } from "@/lib/table/table-elements";
import { componentTextFits, estimateComponentText } from "@/lib/text/component-text";
import { applyThemeToSlide } from "@/lib/themes/apply-theme";
import { get3dObjectSrc, isThemeId, parse3dObjectSrc, THEME_IDS, type ThemeId, type Wknd3dObject } from "@/lib/themes/deck-themes";
import {
  PRESENTATION_ASPECT_RATIO,
  PRESENTATION_HEIGHT,
  PRESENTATION_WIDTH,
  type Presentation,
  type Slide,
  type SlideElement,
  type TextElement,
} from "@/types/presentation";

export const MAX_DECK_SLIDES = 60;
const PILL_PADDING = 48;
const SAMPLE_TEXT = "the quick brown fox jumps over the lazy dog";

interface BuildContext extends ComponentContext {
  measure: DeckTextMeasure;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isImageSource(value: string) {
  return /^https?:\/\/\S+$/i.test(value) || /^data:image\/[a-z+.-]+;base64,/i.test(value) || /^\/assets\/\S+$/.test(value);
}

// Roughly how many characters fit in a text element, for error messages and
// the catalog.
export function estimateTextCapacity(element: TextElement, measure: DeckTextMeasure = estimateComponentText) {
  const averageWidth = measure(SAMPLE_TEXT, element.fontSize, element.fontWeight, element.letterSpacing) / SAMPLE_TEXT.length;
  const lines = Math.max(1, Math.floor((element.height + 0.5) / (element.fontSize * element.lineHeight)));
  return { lines, characters: Math.max(1, Math.floor(element.width / averageWidth) * lines) };
}

// Spreads the first `used` of a list's `max` items evenly over the width the
// full set covers, keeping the gap between items. An item's box is the span
// of the elements whose id starts with its prefix. Elements at least half as
// wide as their item, such as a card and the text inside it, grow with the
// item and keep their insets; smaller ones, such as icons, keep their size.
function spreadItems(elements: Map<string, SlideElement>, max: number, used: number, itemPrefix: (index: number) => string) {
  const items = Array.from({ length: max }, (_, index) => {
    const members = [...elements.values()].filter((element) => element.id.startsWith(itemPrefix(index)));
    const left = Math.min(...members.map((element) => element.x));
    const right = Math.max(...members.map((element) => element.x + element.width));
    return { members, left, width: right - left };
  });
  if (max < 2 || items.some((item) => !item.members.length)) return;
  const gap = items[1].left - (items[0].left + items[0].width);
  const spanLeft = items[0].left;
  const spanRight = items[max - 1].left + items[max - 1].width;
  const width = (spanRight - spanLeft - gap * (used - 1)) / used;
  for (let index = 0; index < used; index++) {
    const item = items[index];
    const left = spanLeft + index * (width + gap);
    for (const element of item.members) {
      const stretch = element.width >= item.width / 2;
      elements.set(element.id, {
        ...element,
        x: Math.round(left + (element.x - item.left)),
        ...(stretch ? { width: Math.round(element.width + width - item.width) } : {}),
      } as SlideElement);
    }
  }
}

const isChrome = (suffix: string) => suffix.startsWith("header-") || suffix.startsWith("footer-");

// The `side` option: mirrors the slide left to right. Blocks move as one, so
// a pill, title and text stay aligned with each other; their span is taken
// from the template, before any field changed a width. Other elements are
// mirrored on their own, and tilted ones tilt the other way.
function mirrorSlide(elements: Map<string, SlideElement>, template: Map<string, SlideElement>, layoutId: string, mirror: NonNullable<StaticLayoutContent["mirror"]>) {
  const suffixOf = (id: string) => id.slice(layoutId.length + 1);
  const matches = (suffix: string, pattern: string) => (pattern.endsWith("*") ? suffix.startsWith(pattern.slice(0, -1)) : suffix === pattern);
  const moved = new Set<string>();
  for (const block of mirror.blocks ?? []) {
    const members = [...template.values()].filter((element) => block.some((pattern) => matches(suffixOf(element.id), pattern)));
    if (!members.length) throw new Error(`Layout ${layoutId} has no elements for mirror block ${block.join(", ")}.`);
    const left = Math.min(...members.map((element) => element.x));
    const right = Math.max(...members.map((element) => element.x + element.width));
    const shift = PRESENTATION_WIDTH - right - left;
    for (const member of members) {
      moved.add(member.id);
      const element = elements.get(member.id);
      if (element) elements.set(member.id, { ...element, x: element.x + shift } as SlideElement);
    }
  }
  for (const [id, element] of elements) {
    const suffix = suffixOf(id);
    if (moved.has(id) || isChrome(suffix)) continue;
    const flushRight = mirror.flushRight?.includes(suffix) && element.type === "text";
    elements.set(id, {
      ...element,
      x: PRESENTATION_WIDTH - element.x - element.width,
      rotation: element.rotation ? -element.rotation : 0,
      ...(flushRight ? { align: "right" } : {}),
    } as SlideElement);
  }
}

// The `object` option: another 3D object in the same place and color, or none.
function swapObject(elements: Map<string, SlideElement>, removed: Set<string>, id: string, choice: string) {
  const element = elements.get(id);
  const parsed = element?.type === "image" ? parse3dObjectSrc(element.src) : null;
  if (!element || element.type !== "image" || !parsed) throw new Error(`${id} is not a 3D object.`);
  if (choice === "none") removed.add(id);
  else if (choice !== parsed.object) elements.set(id, { ...element, src: get3dObjectSrc(choice as Wknd3dObject, parsed.color) });
}

type StaticLooks = Pick<StaticLayoutContent, "arrange" | "mirror" | "objectElement">;

// Fills a fixed layout's template elements, which still carry their template
// ids ("<layoutId>-<element>"), from `content`.
function applyStaticFields(
  slide: Slide,
  layoutId: string,
  fields: Record<string, StaticField>,
  content: Record<string, unknown>,
  path: string,
  context: BuildContext,
  looks: StaticLooks = {},
): Slide {
  const elements = new Map(slide.elements.map((element) => [element.id, element]));
  const template = new Map(elements);
  const removed = new Set<string>();
  const choices: Record<string, string | number> = {};
  const placeholderImages: string[] = [];
  const fullId = (suffix: string) => `${layoutId}-${suffix}`;

  const remove = (suffix: string) => removed.add(fullId(suffix));
  const update = (suffix: string, changes: Partial<SlideElement>) => {
    const id = fullId(suffix);
    const element = elements.get(id);
    if (!element) throw new Error(`Layout ${layoutId} has no element "${suffix}".`);
    elements.set(id, { ...element, ...changes } as SlideElement);
    return elements.get(id)!;
  };

  const applyText = (field: StaticTextField, suffix: string, value: unknown, fieldPath: string) => {
    let text: string | undefined;
    if (field.lines) {
      if (Array.isArray(value) && value.length === field.lines && value.every((line) => typeof line === "string")) {
        text = value.map((line: string) => line.trim()).join("\n");
      } else if (value !== undefined && value !== null) {
        context.errors.push({ path: fieldPath, message: `Use an array of exactly ${field.lines} short lines.` });
        return;
      }
    } else if (typeof value === "string" || typeof value === "number") {
      text = String(value).trim();
    } else if (value !== undefined && value !== null) {
      context.errors.push({ path: fieldPath, message: "Use a text string." });
      return;
    }

    if (!text) {
      if (field.required) context.errors.push({ path: fieldPath, message: "This field is required." });
      else if (field.fallback !== "keep") {
        remove(suffix);
        field.removeWith?.forEach(remove);
        if (field.pill) remove(suffix.replace(/-label$/, "-outline"));
      }
      return;
    }

    const element = update(suffix, { text }) as TextElement;
    if (field.pill) {
      const width = Math.min(gridWidth(8), Math.ceil(context.measure(text, element.fontSize, element.fontWeight)) + PILL_PADDING);
      // Centered pills (e.g. on covers) stay centered as they resize.
      const centered = Math.abs(element.x + element.width / 2 - PRESENTATION_WIDTH / 2) < 2;
      const x = centered ? Math.round((PRESENTATION_WIDTH - width) / 2) : element.x;
      update(suffix, { width, x });
      update(suffix.replace(/-label$/, "-outline"), { width, x });
      return;
    }
    if (!componentTextFits(element, context.measure)) {
      const capacity = estimateTextCapacity(element, context.measure);
      const lines = text.split("\n").length;
      const fit = `${capacity.lines} line${capacity.lines === 1 ? "" : "s"}`;
      context.errors.push({
        path: fieldPath,
        // A line break of its own can be what overflows, not the length.
        message: lines > capacity.lines
          ? `Too many lines for this layout: only ${fit} fit${capacity.lines === 1 ? "s" : ""}, and the text has ${lines}. Remove the "\\n" line breaks or shorten it.`
          : `Too long for this layout: about ${capacity.characters} characters fit on ${fit} (got ${text.length}). Shorten it.`,
      });
    }
  };

  const applyImage = (field: StaticImageField, suffix: string, value: unknown, fieldPath: string) => {
    if (value === undefined || value === null || value === "") {
      placeholderImages.push(fieldPath);
      return;
    }
    if (typeof value !== "string" || !isImageSource(value.trim())) {
      context.errors.push({ path: fieldPath, message: "Use an https:// image URL or a data:image/… URL." });
      return;
    }
    const element = elements.get(fullId(suffix));
    if (element?.type !== "image") throw new Error(`Layout ${layoutId} has no image "${suffix}".`);
    // The renderer reads the real size once the image loads.
    const next = { ...element, src: value.trim(), fit: "cover" as const };
    delete next.originalWidth;
    delete next.originalHeight;
    elements.set(element.id, next);
  };

  for (const [key, field] of Object.entries(fields)) {
    const value = content[key];
    const fieldPath = `${path}.${key}`;
    if (field.type === "text") applyText(field, field.element, value, fieldPath);
    else if (field.type === "image") applyImage(field, field.element, value, fieldPath);
    else if (field.type === "data") {
      // The layout's arrange step reads and checks it.
      if (field.required && (value === undefined || value === null)) context.errors.push({ path: fieldPath, message: "This field is required." });
    } else if (field.type === "choice") {
      choices[key] = field.default;
      if (value === undefined || value === null) continue;
      if (field.values.includes(value as string | number)) choices[key] = value as string | number;
      else context.errors.push({ path: fieldPath, message: `Use one of: ${field.values.join(", ")}.` });
    } else {
      // A list that may be empty may also be left out.
      const list = value === undefined && field.min === 0 ? [] : value;
      if (!Array.isArray(list) || list.length < field.min || list.length > field.max || (field.counts && !field.counts.includes(list.length))) {
        const count = field.counts ? field.counts.join(", ").replace(/, (\d+)$/, " or $1")
          : field.min === field.max ? `exactly ${field.min}` : `${field.min}–${field.max}`;
        context.errors.push({ path: fieldPath, message: `Use an array of ${count} items${Array.isArray(list) ? `; got ${list.length}` : ""}.` });
        continue;
      }
      const itemPrefix = (index: number) => fullId(field.itemPrefix.replaceAll("{n}", field.keys?.[index] ?? String(index + 1)));
      // Before the text is filled, so fit checks see the final widths.
      if (field.spread && list.length > 0 && list.length < field.max) spreadItems(elements, field.max, list.length, itemPrefix);
      for (let index = 0; index < field.max; index++) {
        const itemKey = field.keys?.[index] ?? String(index + 1);
        const withKey = (suffix: string) => suffix.replaceAll("{n}", itemKey);
        if (index >= list.length) {
          const prefix = itemPrefix(index);
          for (const id of elements.keys()) if (id.startsWith(prefix)) removed.add(id);
          continue;
        }
        const item = list[index];
        const itemPath = `${fieldPath}[${index}]`;
        if (!isRecord(item)) {
          context.errors.push({ path: itemPath, message: `Each item is an object with: ${Object.keys(field.fields).join(", ")}.` });
          continue;
        }
        for (const [itemKeyName, itemField] of Object.entries(field.fields)) {
          const suffix = withKey(itemField.element);
          // Elements removed with an item's field are named per item too.
          const keyed = itemField.type === "text" && itemField.removeWith ? { ...itemField, removeWith: itemField.removeWith.map(withKey) } : itemField;
          if (keyed.type === "text") applyText(keyed, suffix, item[itemKeyName], `${itemPath}.${itemKeyName}`);
          else applyImage(keyed, suffix, item[itemKeyName], `${itemPath}.${itemKeyName}`);
        }
      }
    }
  }

  looks.arrange?.({
    elements,
    id: fullId,
    has: (suffix) => elements.has(fullId(suffix)) && !removed.has(fullId(suffix)),
    choices,
    content,
    measure: context.measure,
    error: (field, message) => context.errors.push({ path: `${path}.${field}`, message }),
  });
  const choice = (key: string) => (fields[key]?.type === "choice" ? choices[key] : undefined);
  if (looks.objectElement && choice(OBJECT_FIELD) !== undefined) swapObject(elements, removed, fullId(looks.objectElement), String(choice(OBJECT_FIELD)));
  if (looks.mirror && choice(SIDE_FIELD) !== undefined && choice(SIDE_FIELD) !== (fields[SIDE_FIELD] as { default: unknown }).default) {
    mirrorSlide(elements, template, layoutId, looks.mirror);
  }

  if (placeholderImages.length) {
    context.warnings.push({ path, message: `Placeholder photos are used for: ${placeholderImages.map((item) => item.slice(path.length + 1)).join(", ")}.` });
  }
  return { ...slide, elements: [...elements.values()].filter((element) => !removed.has(element.id)) };
}

function applyFooter(slide: Slide, footer: DeckSpec["footer"]): Slide {
  if (!footer || (footer.left === undefined && footer.note === undefined)) return slide;
  return {
    ...slide,
    elements: slide.elements.map((element) => {
      if (element.type !== "text" || element.role !== "background") return element;
      if (footer.left !== undefined && element.id.endsWith("-footer-left")) return { ...element, text: footer.left };
      if (footer.note !== undefined && element.id.endsWith("-footer-note")) return { ...element, text: footer.note };
      return element;
    }),
  };
}

// Every layout a deck spec can use, or only those of one template set.
// Custom slides are WKND 3D only.
export function getKnownLayoutIds(style?: TemplateStyleId) {
  const ids = [
    ...STATIC_LAYOUT_CONTENT.map((layout) => layout.layoutId),
    ...COMPONENT_LAYOUTS.map((layout) => layout.layoutId),
  ];
  if (!style) return [...ids, CUSTOM_LAYOUT_ID];
  return [...ids.filter((id) => {
    const template = SLIDE_LAYOUTS.find((layout) => layout.id === id);
    return template && getLayoutStyle(template) === style;
  }), ...(style === DEFAULT_TEMPLATE_STYLE ? [CUSTOM_LAYOUT_ID] : [])];
}

function unknownLayoutMessage(layoutId: string, style: TemplateStyleId) {
  const known = getKnownLayoutIds(style);
  return known.length
    ? `Unknown layout "${layoutId}". Use one of: ${known.join(", ")}.`
    : `Unknown layout "${layoutId}". ${getTemplateStyle(style).name} has no templates yet.`;
}

const COMPONENT_FIELDS: Record<string, readonly string[]> = {
  agenda: ["eyebrow", "title", "intro", "items", "date", "location", "startTime"],
  team: ["eyebrow", "title", "intro", "leader", "groups"],
  timeline: ["eyebrow", "title", "intro", "periodFormat", "phases"],
  table: [...Object.keys(TABLE_HEADER_FIELDS), "table"],
};

function warnUnknownFields(content: Record<string, unknown>, known: readonly string[], path: string, context: BuildContext) {
  const unknown = Object.keys(content).filter((key) => !known.includes(key));
  if (unknown.length) {
    context.warnings.push({ path, message: `Ignored unknown field${unknown.length === 1 ? "" : "s"} ${unknown.join(", ")}. This layout takes: ${known.join(", ")}.` });
  }
}

// Template element ids are replaced by random ones when a slide is
// instantiated, so the footer is filled while they still end in
// "-footer-left" / "-footer-note".
function buildSlide(layoutId: string, content: Record<string, unknown>, path: string, footer: DeckSpec["footer"], style: TemplateStyleId, context: BuildContext): Slide | null {
  const template = SLIDE_LAYOUTS.find((layout) => layout.id === layoutId);
  const fixed = STATIC_LAYOUT_CONTENT.find((layout) => layout.layoutId === layoutId);
  const component = COMPONENT_LAYOUTS.find((layout) => layout.layoutId === layoutId);
  if (!template || (!fixed && !component)) {
    context.errors.push({ path: `${path}.layout`, message: unknownLayoutMessage(layoutId, style) });
    return null;
  }

  if (fixed) {
    warnUnknownFields(content, Object.keys(fixed.fields), `${path}.content`, context);
    const filled = applyStaticFields(structuredClone(template.slide), layoutId, fixed.fields, content, `${path}.content`, context, fixed);
    return duplicateSlideWithNewIds(applyFooter(filled, footer));
  }

  warnUnknownFields(content, COMPONENT_FIELDS[component!.kind], `${path}.content`, context);
  if (component!.kind !== "table") {
    const slide = buildComponentSlide(component!, content, `${path}.content`, context);
    return slide && applyFooter(slide, footer);
  }

  // Tables: fixed header elements plus a generated table.
  const templateSlide = structuredClone(template.slide);
  const table = templateSlide.table && buildTableData(component!.variant, templateSlide.table.id, content, `${path}.content`, context);
  if (!table) return null;
  const filled = applyStaticFields(templateSlide, layoutId, TABLE_HEADER_FIELDS, content, `${path}.content`, context);
  return duplicateSlideWithNewIds(applyFooter(updateTableSlide(filled, table), footer));
}

// The Journal guide allows a template at most three times in a row, except a
// focus run, which is one slide per point by design.
const JOURNAL_MAX_RUN = 3;
const JOURNAL_RUN_EXEMPT = new Set(["wknd-journal-focus"]);

function warnLongJournalRuns(slides: unknown[], warnings: DeckSpecIssue[]) {
  const layouts = slides.map((slide) => (isRecord(slide) && typeof slide.layout === "string" ? slide.layout : ""));
  let start = 0;
  for (let index = 1; index <= layouts.length; index++) {
    if (index < layouts.length && layouts[index] === layouts[start]) continue;
    const run = index - start;
    if (run > JOURNAL_MAX_RUN && layouts[start] && !JOURNAL_RUN_EXEMPT.has(layouts[start])) {
      warnings.push({
        path: `slides[${start + JOURNAL_MAX_RUN}].layout`,
        message: `${run} ${layouts[start]} slides in a row; a Journal deck uses a template at most ${JOURNAL_MAX_RUN} times in a row. Split them over two journals (an opener between) or use another template for some.`,
      });
    }
    start = index;
  }
}

// Builds a WKND presentation from a deck spec. Pass the editor's canvas text
// measure in the browser for exact fit checks; elsewhere a close estimate is
// used.
export function buildDeckFromSpec(input: unknown, measure: DeckTextMeasure = estimateComponentText): DeckBuildResult {
  const errors: DeckSpecIssue[] = [];
  const warnings: DeckSpecIssue[] = [];
  const context: BuildContext = { measure, errors, warnings };
  const slides: Slide[] = [];
  const spec = isRecord(input) ? input : {};
  const title = typeof spec.title === "string" && spec.title.trim() ? spec.title.trim() : "Untitled Presentation";
  let style: TemplateStyleId = DEFAULT_TEMPLATE_STYLE;
  if (isTemplateStyleId(spec.style)) style = spec.style;
  else if (spec.style !== undefined) errors.push({ path: "style", message: `Unknown style. Use one of: ${TEMPLATE_STYLE_IDS.join(", ")}.` });
  const deckStyle = getTemplateStyle(style);
  const presentation = (): Presentation => ({
    schemaVersion: 1 as const,
    id: createUniqueId("component").replace(/^component-/, "presentation-"),
    title,
    aspectRatio: PRESENTATION_ASPECT_RATIO,
    width: PRESENTATION_WIDTH,
    height: PRESENTATION_HEIGHT,
    style,
    slides,
  });

  if (!isRecord(input)) {
    errors.push({ path: "", message: "The deck spec must be a JSON object with a slides array." });
    return { presentation: presentation(), errors, warnings };
  }
  if (spec.version !== undefined && spec.version !== 1) {
    errors.push({ path: "version", message: "Only version 1 is supported." });
  }
  const readTheme = (value: unknown, path: string): ThemeId | undefined => {
    if (value === undefined || value === null) return undefined;
    if (!deckStyle.themes) {
      errors.push({ path, message: `Themes only apply to WKND 3D decks, and this deck is ${deckStyle.name}. Leave theme out.` });
      return undefined;
    }
    if (isThemeId(value)) return value;
    errors.push({ path, message: `Unknown theme. Use one of: ${THEME_IDS.join(", ")}.` });
    return undefined;
  };
  const deckTheme = readTheme(spec.theme, "theme");
  let footer = isRecord(spec.footer)
    ? {
      left: typeof spec.footer.left === "string" ? spec.footer.left : undefined,
      note: typeof spec.footer.note === "string" ? spec.footer.note : undefined,
    }
    : undefined;
  // Journal slides show footer.left as the running title at the top left, and
  // the deck title when it is left out. They have no footer note.
  if (style === "wknd-journal") {
    if (footer?.note !== undefined) warnings.push({ path: "footer.note", message: "WKND Journal slides have no footer note, so it is not shown." });
    footer = { left: footer?.left ?? title, note: undefined };
  }

  if (!Array.isArray(spec.slides) || spec.slides.length === 0) {
    errors.push({ path: "slides", message: "Add at least one slide." });
    return { presentation: presentation(), errors, warnings };
  }
  if (spec.slides.length > MAX_DECK_SLIDES) {
    errors.push({ path: "slides", message: `A deck holds up to ${MAX_DECK_SLIDES} slides.` });
    return { presentation: presentation(), errors, warnings };
  }

  spec.slides.forEach((raw, index) => {
    const path = `slides[${index}]`;
    if (!isRecord(raw) || typeof raw.layout !== "string") {
      errors.push({ path, message: "Each slide needs a layout id and a content object." });
      return;
    }
    if (raw.content !== undefined && !isRecord(raw.content)) {
      errors.push({ path: `${path}.content`, message: "Use an object for content." });
      return;
    }
    if (raw.layout === CUSTOM_LAYOUT_ID) {
      if (style !== DEFAULT_TEMPLATE_STYLE) {
        errors.push({ path: `${path}.layout`, message: `Custom slides are for ${getTemplateStyle(DEFAULT_TEMPLATE_STYLE).name} decks; this deck uses ${deckStyle.name} templates only.` });
        return;
      }
      // Without a theme, a custom slide on a template keeps the template's
      // colors, and one without a template is cream.
      const theme = readTheme(raw.theme, `${path}.theme`) ?? deckTheme;
      const buildBase: CustomBaseBuilder = (layoutId, content, basePath) => {
        const fixed = STATIC_LAYOUT_CONTENT.find((layout) => layout.layoutId === layoutId);
        const template = SLIDE_LAYOUTS.find((layout) => layout.id === layoutId);
        if (!fixed || !template || getLayoutStyle(template) !== DEFAULT_TEMPLATE_STYLE) {
          const usable = STATIC_LAYOUT_CONTENT.map((layout) => layout.layoutId).filter((id) => {
            const item = SLIDE_LAYOUTS.find((layout) => layout.id === id);
            return item && getLayoutStyle(item) === DEFAULT_TEMPLATE_STYLE;
          });
          errors.push({ path: `${basePath}.layout`, message: `A custom slide builds on a fixed WKND 3D template: ${usable.join(", ")}. Agenda, team, timeline and table templates can't be a base.` });
          return null;
        }
        warnUnknownFields(content, Object.keys(fixed.fields), `${basePath}.content`, context);
        const built = applyStaticFields(structuredClone(template.slide), layoutId, fixed.fields, content, `${basePath}.content`, context, fixed);
        return { slide: theme ? applyThemeToSlide(built, theme) : built, layout: fixed };
      };
      const slide = buildCustomSlide(raw.content ?? {}, `${path}.content`, theme, context, buildBase);
      if (slide) slides.push(duplicateSlideWithNewIds(applyFooter(slide, footer)));
      return;
    }
    const template = SLIDE_LAYOUTS.find((layout) => layout.id === raw.layout);
    const layoutStyle = template && getLayoutStyle(template);
    if (layoutStyle && layoutStyle !== style) {
      const other = getTemplateStyle(layoutStyle);
      const hint = spec.style === undefined ? ` Set "style": "${other.id}" to build a ${other.name} deck.` : "";
      errors.push({ path: `${path}.layout`, message: `"${raw.layout}" is a ${other.name} template; this deck uses ${deckStyle.name} templates only.${hint}` });
      return;
    }
    const slide = buildSlide(raw.layout, raw.content ?? {}, path, footer, style, context);
    if (!slide) return;
    const theme = readTheme(raw.theme, `${path}.theme`) ?? deckTheme;
    slides.push(theme ? applyThemeToSlide(slide, theme) : slide);
  });
  if (style === "wknd-journal") {
    slides.splice(0, slides.length, ...syncJournalFrame(slides));
    warnLongJournalRuns(spec.slides, warnings);
  }

  return { presentation: presentation(), errors, warnings };
}
