import type { StaticLayoutContent } from "@/lib/deck-spec/static-layouts";
import type { Slide, SlideElement } from "@/types/presentation";

// The parts of a template that a custom slide built on it can change: one per
// text or photo field (named after the field), one per list item (the list's
// name and its number, such as "cards-2"), and the decorative 3D object.

export type TemplatePartKind = "text" | "pill" | "image" | "group" | "object";

export interface TemplatePart {
  id: string;
  kind: TemplatePartKind;
  // The element that carries the part's text, photo or object.
  main: string;
  // Every element of the part, the main one included.
  members: string[];
}

// A custom slide's base: a template built with its own fields, element ids
// still "<layoutId>-<element>".
export interface CustomBase {
  slide: Slide;
  layout: StaticLayoutContent;
}

export type CustomBaseBuilder = (layoutId: string, content: Record<string, unknown>, path: string) => CustomBase | null;

export function templateParts(base: CustomBase): TemplatePart[] {
  const { slide, layout } = base;
  const ids = new Set(slide.elements.map((element) => element.id));
  const fullId = (suffix: string) => `${layout.layoutId}-${suffix}`;
  const present = (suffix: string) => ids.has(fullId(suffix));
  const parts: TemplatePart[] = [];

  for (const [key, field] of Object.entries(layout.fields)) {
    if (field.type === "text") {
      if (!present(field.element)) continue;
      if (field.pill) {
        const outline = field.element.replace(/-label$/, "-outline");
        parts.push({ id: key, kind: "pill", main: fullId(field.element), members: [fullId(field.element), ...(present(outline) ? [fullId(outline)] : [])] });
        continue;
      }
      const followers = (field.removeWith ?? []).filter(present).map(fullId);
      parts.push({ id: key, kind: "text", main: fullId(field.element), members: [fullId(field.element), ...followers] });
    } else if (field.type === "image") {
      if (present(field.element)) parts.push({ id: key, kind: "image", main: fullId(field.element), members: [fullId(field.element)] });
    } else if (field.type === "list") {
      for (let index = 0; index < field.max; index++) {
        const prefix = fullId(field.itemPrefix.replaceAll("{n}", field.keys?.[index] ?? String(index + 1)));
        const members = slide.elements.filter((element) => element.id.startsWith(prefix)).map((element) => element.id);
        if (members.length) parts.push({ id: `${key}-${index + 1}`, kind: "group", main: members[0], members });
      }
    }
  }
  if (layout.objectElement && present(layout.objectElement)) {
    parts.push({ id: "object", kind: "object", main: fullId(layout.objectElement), members: [fullId(layout.objectElement)] });
  }
  return parts;
}

export function unionBox(elements: readonly SlideElement[]) {
  const left = Math.min(...elements.map((element) => element.x));
  const top = Math.min(...elements.map((element) => element.y));
  const right = Math.max(...elements.map((element) => element.x + element.width));
  const bottom = Math.max(...elements.map((element) => element.y + element.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

// Moves a group to (x, y) at a new width. Elements at least half as wide as
// the group, such as a card and the text in it, grow with it and keep their
// insets; smaller ones, such as icons, keep their size and their place from
// the group's left edge. The same rule spreads list items in templates.
export function placeGroup(elements: readonly SlideElement[], x: number, y: number, width: number): SlideElement[] {
  const box = unionBox(elements);
  return elements.map((element) => {
    const stretch = element.width >= box.width / 2;
    return {
      ...element,
      x: Math.round(x + (element.x - box.x)),
      y: Math.round(y + (element.y - box.y)),
      ...(stretch ? { width: Math.round(element.width + width - box.width) } : {}),
    } as SlideElement;
  });
}
