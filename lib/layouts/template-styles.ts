import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";

// The two template sets. A deck uses one set, chosen when it is created, and
// takes its templates only from that set. Code and the CLI call the set the
// deck's "style"; it is separate from a theme, which only recolors WKND 3D
// slides. See docs/drafts/wknd-journal-style.md.

export const TEMPLATE_STYLE_IDS = ["wknd-3d", "wknd-journal"] as const;

export type TemplateStyleId = (typeof TEMPLATE_STYLE_IDS)[number];

// Decks saved before styles existed have no style and are WKND 3D.
export const DEFAULT_TEMPLATE_STYLE: TemplateStyleId = "wknd-3d";

export interface TemplateStyle {
  id: TemplateStyleId;
  name: string;
  description: string;
  fontFamily: string;
  // Whether the color themes (blue, cream…) apply to this set.
  themes: boolean;
}

export const TEMPLATE_STYLES: readonly TemplateStyle[] = [
  {
    id: "wknd-3d",
    name: "WKND 3D",
    description: "The WKND brand templates: Plus Jakarta Sans, 3D brand objects and the five color themes.",
    fontFamily: "Plus Jakarta Sans",
    themes: true,
  },
  {
    id: "wknd-journal",
    name: "WKND Journal",
    description: "A proposal that reads like a journal: short chapters that each answer one client question. Inter, a thin frame on every slide, Weekend colors only as glows.",
    fontFamily: "Inter",
    themes: false,
  },
];

export function isTemplateStyleId(value: unknown): value is TemplateStyleId {
  return typeof value === "string" && TEMPLATE_STYLE_IDS.includes(value as TemplateStyleId);
}

export function getTemplateStyle(styleId: TemplateStyleId): TemplateStyle {
  return TEMPLATE_STYLES.find((style) => style.id === styleId)!;
}

// Every WKND Journal template is in the "journal" category; every other
// category belongs to WKND 3D.
export function getLayoutStyle(layout: Pick<SlideLayoutDefinition, "category">): TemplateStyleId {
  return layout.category === "journal" ? "wknd-journal" : "wknd-3d";
}

export function getPresentationStyle(presentation: { style?: TemplateStyleId }): TemplateStyleId {
  return presentation.style ?? DEFAULT_TEMPLATE_STYLE;
}
