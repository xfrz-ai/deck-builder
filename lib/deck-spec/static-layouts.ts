import type { DeckTextMeasure } from "@/lib/deck-spec/deck-spec";
import { arrangeJournalHeader } from "@/lib/layouts/wknd-journal-content-layout";
import { arrangeJournalCover } from "@/lib/layouts/wknd-journal-cover-layout";
import { arrangeJournalConverge } from "@/lib/layouts/wknd-journal-converge-layout";
import { arrangeJournalFocus } from "@/lib/layouts/wknd-journal-focus-layout";
import { arrangeJournalGlance } from "@/lib/layouts/wknd-journal-glance-layout";
import { arrangeJournalOpener } from "@/lib/layouts/wknd-journal-opener-layout";
import { arrangeJournalStatsShot } from "@/lib/layouts/wknd-journal-stats-shot-layout";
import { arrangeJournalTwoChecklists } from "@/lib/layouts/wknd-journal-two-checklists-layout";
import { arrangeJournalTwoStacks } from "@/lib/layouts/wknd-journal-two-stacks-layout";
import { arrangeJournalRecommendation } from "@/lib/layouts/wknd-journal-recommendation-layout";
import { arrangeBeforeAfter } from "@/lib/layouts/wknd-before-after-layout";
import { arrangeIconFeatures } from "@/lib/layouts/wknd-icon-features-layout";
import { arrangeIconList } from "@/lib/layouts/wknd-icon-list-layout";
import { arrangeInvestment } from "@/lib/layouts/wknd-investment-layout";
import { arrangeImageSplit, IMAGE_SPLIT_DEFAULT_LEAD } from "@/lib/layouts/wknd-image-split-layout";
import { arrangeLaptopCallouts, LAPTOP_CALLOUT_ORDER } from "@/lib/layouts/wknd-mockup-laptop-callouts-layout";
import { arrangePhoneMatrix, MATRIX_DEFAULT_DEVICES, MATRIX_DEFAULT_LABELS, MATRIX_DEFAULT_TESTS, MATRIX_MAX_DEVICES, MATRIX_MAX_TESTS, MATRIX_MIN_DEVICES, MATRIX_STATUSES } from "@/lib/layouts/wknd-mockup-phone-layout";
import { arrangePhoneQa, QA_DEFAULT_ISSUES, QA_DEFAULT_LABELS, QA_MAX_ISSUES, QA_SEVERITIES } from "@/lib/layouts/wknd-mockup-phone-qa-layout";
import { arrangePhoneRegression } from "@/lib/layouts/wknd-mockup-phone-regression-layout";
import { arrangePhoneShipped } from "@/lib/layouts/wknd-mockup-phone-shipped-layout";
import { SOW_DEFAULT_MODULES, SOW_MAX_MODULES_PER_GROUP } from "@/lib/layouts/sow-shared";
import { arrangeSowModules, SOW_MODULES_DEFAULT_UNIT, SOW_MODULES_MAX_GROUPS, SOW_MODULES_MIN_GROUPS } from "@/lib/layouts/wknd-sow-modules-layout";
import { arrangeSowOverview, SOW_OVERVIEW_MAX_GROUPS, SOW_OVERVIEW_MIN_GROUPS } from "@/lib/layouts/wknd-sow-overview-layout";
import { WKND_3D_OBJECTS, type Wknd3dObject } from "@/lib/themes/deck-themes";
import type { SlideElement } from "@/types/presentation";

// Content fields of the fixed WKND layouts. Each field names the template
// element it fills, by its id without the layout prefix: for layout
// "wknd-full-text", element "title" is "wknd-full-text-title".

export interface StaticTextField {
  type: "text";
  element: string;
  description: string;
  required?: boolean;
  // When the field is left out: "remove" deletes the element (and
  // `removeWith`), "keep" leaves the template text. Defaults to "remove".
  fallback?: "remove" | "keep";
  removeWith?: readonly string[];
  // An outlined pill whose outline ("…-outline") grows with the label.
  pill?: boolean;
  // The value is an array of exactly this many lines, e.g. bullet points
  // next to fixed bullet dots.
  lines?: number;
}

export interface StaticImageField {
  type: "image";
  element: string;
  description: string;
}

export type StaticItemField = StaticTextField | StaticImageField;

export interface StaticListField {
  type: "list";
  description: string;
  min: number;
  max: number;
  // Item element ids use "{n}" for the item key: 1, 2, 3… unless `keys`
  // names them.
  keys?: readonly string[];
  // Elements of unused items (fewer than `max`) start with this prefix.
  itemPrefix: string;
  // With fewer than `max` items, spread the used ones evenly over the width
  // the full set covers, instead of leaving a gap. Elements as wide as their
  // item stretch with it; narrower ones keep their width and offset.
  spread?: boolean;
  // The item counts allowed between `min` and `max`, when not all of them are.
  counts?: readonly number[];
  fields: Record<string, StaticItemField>;
}

// A setting rather than text, such as which list item is the current one.
// The layout's `arrange` step applies it.
export interface StaticChoiceField {
  type: "choice";
  description: string;
  values: readonly (string | number)[];
  default: string | number;
}

// Content the layout's `arrange` step reads and draws itself, such as cards
// whose number of pills follows the content. The builder only checks that a
// required one is given; `arrange` checks the rest and reports problems.
// `catalog` describes the field to agents, like the generated descriptions
// of the other field types.
export interface StaticDataField {
  type: "data";
  description: string;
  required?: boolean;
  catalog: Record<string, unknown>;
  example?: unknown;
}

export type StaticField = StaticTextField | StaticImageField | StaticListField | StaticChoiceField | StaticDataField;

// What a layout's `arrange` step gets once its fields are filled: the slide's
// elements by template id, and the content and choices it was filled from.
export interface StaticArrangeContext {
  elements: Map<string, SlideElement>;
  // "<layoutId>-<suffix>": a template element id.
  id: (suffix: string) => string;
  // Whether an element is still on the slide (not left out with its field).
  has: (suffix: string) => boolean;
  choices: Record<string, string | number>;
  content: Record<string, unknown>;
  measure: DeckTextMeasure;
  // Reports a problem with a content field, e.g. error("current", "…").
  error: (field: string, message: string) => void;
}

export interface StaticLayoutContent {
  layoutId: string;
  purpose: string;
  fields: Record<string, StaticField>;
  // Layout-specific steps after the fields are filled, such as sizing pills
  // to their text or marking the current item.
  arrange?: (context: StaticArrangeContext) => void;
  // How the `side` field mirrors the slide left to right. Each block is a
  // group of element ids (without the layout prefix; "card-*" matches by
  // prefix) that moves as one, keeping its left alignment. `flushRight`
  // elements are mirrored on their own and turn right-aligned. Every other
  // element, except the header and footer, is mirrored on its own.
  mirror?: { blocks?: readonly (readonly string[])[]; flushRight?: readonly string[] };
  // The decorative 3D object that the `object` field swaps or removes.
  objectElement?: string;
}

const eyebrow = (element = "pill-label"): StaticTextField => ({
  type: "text",
  element,
  pill: true,
  description: "Short label in the outlined pill above the title, 1–3 words. Leave out to hide the pill.",
});

const text = (element: string, description: string, options: Partial<StaticTextField> = {}): StaticTextField => ({
  type: "text",
  element,
  description,
  ...options,
});

const title = (element = "title", description = "Slide title. Use \"\\n\" to break lines on purpose.") =>
  text(element, description, { required: true });

const image = (element: string, description: string): StaticImageField => ({ type: "image", element, description });

// Look options. Their defaults are the template's own look, so leaving them
// out never changes a slide.
export const SIDE_FIELD = "side";
export const OBJECT_FIELD = "object";
export const LOOK_FIELDS: readonly string[] = [SIDE_FIELD, OBJECT_FIELD];

const side = (visual: string): StaticChoiceField => ({
  type: "choice",
  values: ["right", "left"],
  default: "right",
  description: `Which side ${visual} on; the text takes the other side.`,
});

const object = (current: Wknd3dObject): StaticChoiceField => ({
  type: "choice",
  values: [...WKND_3D_OBJECTS, "none"],
  default: current,
  description: "The decorative 3D object, in the same place and color, or none for a calmer slide.",
});

const IMAGE_NOTE = "Image URL (https:// or data:image/…). Leave out to keep the placeholder photo.";

// The groups of modules on the SOW templates; their cards are drawn from it.
const sowModules = (min: number, max: number, withProduct: boolean): StaticDataField => ({
  type: "data",
  required: true,
  description: `${min} to ${max} groups of modules, in order. Each card's size, count and pills follow its modules; a group with many modules needs short names.`,
  catalog: {
    type: "array",
    minItems: min,
    maxItems: max,
    items: {
      title: { type: "string", required: true, description: "The group, one or two words, e.g. \"Apps\" or \"Report\"." },
      ...(withProduct ? { product: { type: "string", description: "The product or system it belongs to, e.g. \"Dashboard\". Shown small on the card and in the legend." } } : {}),
      items: { type: "array", minItems: 1, maxItems: SOW_MAX_MODULES_PER_GROUP, required: true, items: { type: "string", description: "A module name of one to three words." } },
    },
  },
  example: SOW_DEFAULT_MODULES.slice(0, max).map(({ product, ...module }) => (withProduct ? { ...module, product } : module)),
});

// Shared WKND Journal fields.
const journalKicker = (example: string, keep = false): StaticTextField => text(
  "kicker",
  `Small label in capitals above the title, ${example}.${keep ? "" : " Leave out to hide it."}`,
  keep ? { fallback: "keep" } : { removeWith: ["kicker-mark"] },
);
const journalSource = text("source", "Where the facts come from, written plainly (the parentheses are added), shown small at the bottom left. Leave out when there is none.");
const journalAccent: StaticField = {
  type: "choice",
  values: ["journal", "orange", "blue", "yellow"],
  default: "journal",
  description: "Color of the square before the kicker: the journal's accent (set on its opener), or a color of its own for this slide.",
};
// The answer line takes the source line's place, so a slide has one or the other.
const journalClosing = text("closing", "The journal's answer in one line, on the journal's last slide only (the arrow before it is added). Shown in the journal's accent at the bottom left, where the source line would be, so leave out `source` when you use it.");

export const STATIC_LAYOUT_CONTENT: readonly StaticLayoutContent[] = [
  {
    layoutId: "wknd-cover-brand",
    purpose: "Opening slide on blue with a huge one-line title, such as the client or project name.",
    fields: {
      eyebrow: eyebrow(),
      title: title("title", "One short line, about 12 characters."),
      subtitle: text("subtitle", "One-line tagline under the title."),
      object: object("w"),
    },
    objectElement: "object",
  },
  {
    layoutId: "wknd-cover-star",
    purpose: "Opening slide on black with a 3D star and a huge one-line title.",
    fields: {
      title: title("title", "One short line, about 12 characters."),
      subtitle: text("subtitle", "One-line tagline under the title."),
      side: side("the 3D object sits"),
      object: object("stars"),
    },
    mirror: { flushRight: ["title", "subtitle"] },
    objectElement: "object",
  },
  {
    layoutId: "wknd-cover-arches",
    purpose: "Opening slide on yellow with 3D letters standing on arches.",
    fields: {
      title: title("title", "One short line, about 12 characters."),
      subtitle: text("subtitle", "Tagline of up to two short lines."),
    },
  },
  {
    layoutId: "wknd-cover-d",
    purpose: "Opening slide on orange with a large 3D D and a two-line title.",
    fields: {
      eyebrow: eyebrow(),
      title: title("title", "Up to two short lines, e.g. \"Project\\nName.\""),
      subtitle: text("subtitle", "Tagline of up to two short lines."),
      side: side("the large 3D D sits"),
      object: object("d"),
    },
    mirror: { blocks: [["pill-*", "title", "subtitle", "object-arrow"]] },
    objectElement: "object-d",
  },
  {
    layoutId: "wknd-full-text",
    purpose: "Text-heavy slide on blue: title, intro, an optional pull quote and two or three numbered text columns.",
    fields: {
      eyebrow: eyebrow(),
      title: title(),
      subtitle: text("subtitle", "Intro of one or two sentences."),
      quote: text("quote", "Optional pull quote, up to two lines.", { removeWith: ["quote-mark"] }),
      columns: {
        type: "list",
        description: "Two or three numbered columns of body text. Two columns are wider: each holds about 1.5 times the limit shown.",
        min: 2,
        max: 3,
        itemPrefix: "column-{n}-",
        spread: true,
        fields: { body: text("column-{n}-body", "A paragraph of 40–60 words, or 60–90 with two columns.", { required: true }) },
      },
      object: object("w"),
    },
    objectElement: "object",
  },
  {
    layoutId: "wknd-full-text-paragraphs",
    purpose: "Text-heavy slide on cream: title, intro, up to three stacked paragraphs and a small note.",
    fields: {
      eyebrow: eyebrow(),
      title: title(),
      subtitle: text("subtitle", "Intro of one or two sentences."),
      paragraphs: {
        type: "list",
        description: "One to three paragraphs, the first may be a little longer.",
        min: 1,
        max: 3,
        itemPrefix: "paragraph-{n}",
        fields: { text: text("paragraph-{n}", "A paragraph of 30–50 words.", { required: true }) },
      },
      note: text("note", "Optional footnote of one or two lines.", { removeWith: ["note-label"] }),
      object: object("stars"),
    },
    objectElement: "object",
  },
  {
    layoutId: "wknd-full-text-statement",
    purpose: "Statement slide on yellow: a huge title on the left, on its own or above two or three numbered text columns.",
    fields: {
      eyebrow: eyebrow(),
      title: title("title", "Up to three short lines; a bold statement."),
      subtitle: text("subtitle", "Short supporting text beside the title, 2–4 lines."),
      columns: {
        type: "list",
        description: "Leave out for a statement on its own, or give two or three numbered columns of body text. Two columns are wider: each holds about 1.5 times the limit shown.",
        min: 0,
        max: 3,
        counts: [0, 2, 3],
        itemPrefix: "column-{n}-",
        spread: true,
        fields: { body: text("column-{n}-body", "A paragraph of 40–60 words, or 60–90 with two columns.", { required: true }) },
      },
      object: object("stars"),
    },
    objectElement: "object",
  },
  {
    layoutId: "wknd-image-chapter",
    purpose: "Chapter divider over a full-bleed photo, with a text card.",
    fields: {
      background: image("background", IMAGE_NOTE),
      eyebrow: eyebrow(),
      title: title("title", "Up to two lines."),
      subtitle: text("subtitle", "One line."),
      body: text("body", "Two or three sentences."),
      caption: text("caption", "Photo caption, one short line."),
      object: object("stars"),
    },
    objectElement: "object",
  },
  {
    layoutId: "wknd-image-approach",
    purpose: "Approach or key-points slide over a full-bleed photo with two or three statement cards.",
    fields: {
      background: image("background", IMAGE_NOTE),
      title: title("title", "One short line, e.g. \"Our approach:\""),
      subtitle: text("subtitle", "One line introducing the three points."),
      points: {
        type: "list",
        description: "Two or three points. Two get wider cards.",
        min: 2,
        max: 3,
        itemPrefix: "point-{n}-",
        spread: true,
        fields: { text: text("point-{n}-text", "A statement of 5–8 words.", { required: true }) },
      },
    },
  },
  ...(["text-photo", "photo-text"] as const).map((variant): StaticLayoutContent => ({
    layoutId: `wknd-image-${variant}`,
    purpose: variant === "text-photo"
      ? "Two columns: title and paragraphs on the left, one large photo on the right."
      : "Two columns: one large photo on the left, title and paragraphs on the right.",
    fields: {
      eyebrow: eyebrow(),
      title: title("title", "Up to three short lines."),
      lead: text("lead", "Optional lead under the title, one or two lines."),
      paragraphs: {
        type: "list",
        description: "One or two paragraphs.",
        min: 1,
        max: 2,
        itemPrefix: "paragraph-{n}",
        fields: { text: text("paragraph-{n}", "Two to four sentences.", { required: true }) },
      },
      photo: image("photo", IMAGE_NOTE),
    },
  })),
  {
    layoutId: "wknd-stats",
    purpose: "Key numbers: two to four big figures, such as results or market facts, each with a label and a short note.",
    fields: {
      eyebrow: eyebrow(),
      title: title(),
      subtitle: text("subtitle", "Intro of one or two sentences."),
      stats: {
        type: "list",
        description: "Two to four figures. Fewer figures get wider columns.",
        min: 2,
        max: 4,
        itemPrefix: "stat-{n}-",
        spread: true,
        fields: {
          value: text("stat-{n}-value", "The figure itself, at most about 6 characters, e.g. \"38%\", \"2.4×\" or \"Rp12M\".", { required: true }),
          label: text("stat-{n}-label", "What the figure measures, 2–4 words.", { required: true }),
          body: text("stat-{n}-body", "Optional note: source, period or context, one or two sentences."),
        },
      },
      object: object("arrow"),
    },
    objectElement: "object",
  },
  {
    layoutId: "wknd-testimonial",
    purpose: "Testimonial: one client quote, large on blue, with the person's photo, name and role.",
    fields: {
      eyebrow: eyebrow(),
      quote: text("quote", "The quote itself, without quote marks: one to three sentences, at most about 200 characters.", { required: true }),
      name: text("name", "Who said it.", { required: true }),
      role: text("role", "Their role and company, e.g. \"Head of Digital, Kopi Kita\"."),
      photo: image("photo", `Their portrait, shown as a circle. ${IMAGE_NOTE}`),
      object: object("stars"),
    },
    objectElement: "object",
  },
  {
    layoutId: "wknd-before-after",
    purpose: "Before and after: the situation before and after a change side by side, each with an optional big figure, a title and a few sentences.",
    fields: {
      eyebrow: eyebrow(),
      title: title("title", "One line."),
      subtitle: text("subtitle", "Intro of one or two sentences."),
      panels: {
        type: "list",
        description: "Exactly two panels: the \"before\" one first (outlined), then the \"after\" one (blue).",
        min: 2,
        max: 2,
        keys: ["before", "after"],
        itemPrefix: "{n}-",
        fields: {
          label: text("{n}-label", "The panel's pill, 1–2 words in the deck's language, e.g. \"Before\" and \"After\", or \"2024\" and \"2026\".", { required: true, pill: true }),
          value: text("{n}-value", "Optional big figure, at most about 8 characters, e.g. \"12 days\" or \"38%\". Give both panels one or neither."),
          title: text("{n}-title", "What it was or is, in up to two lines.", { required: true }),
          body: text("{n}-body", "Two or three sentences, up to four lines.", { required: true }),
        },
      },
      object: object("arrow"),
    },
    arrange: arrangeBeforeAfter,
    objectElement: "object",
  },
  {
    layoutId: "wknd-investment",
    purpose: "Investment for one proposal: the total in a blue card, two to six line items with amounts, and the payment terms. To compare packages, use wknd-table-packages.",
    fields: {
      eyebrow: eyebrow(),
      title: title("title", "Up to two lines, e.g. \"Investment\"."),
      subtitle: text("subtitle", "One or two sentences on what the fee covers."),
      totalLabel: text("total-label", "The card's label, e.g. \"Total investment\".", { required: true }),
      total: text("total", "The total, at most about 15 characters, e.g. \"Rp 700.000.000\" or \"€48,000\".", { required: true }),
      totalNote: text("total-note", "Optional note under the total: taxes, validity, currency. Up to two lines."),
      items: {
        type: "list",
        description: "Two to six line items, in the order of the work.",
        min: 2,
        max: 6,
        itemPrefix: "item-{n}-",
        fields: {
          name: text("item-{n}-name", "What is paid for, 2–4 words.", { required: true }),
          note: text("item-{n}-note", "Optional one-line detail."),
          amount: text("item-{n}-amount", "The amount, e.g. \"Rp 85.000.000\", \"Included\" or \"TBC\".", { required: true }),
        },
      },
      terms: text("terms", "Optional payment terms, up to two lines, e.g. \"40% on signing, 40% at design sign-off, 20% at launch.\""),
      object: object("w"),
    },
    arrange: arrangeInvestment,
    objectElement: "object",
  },
  {
    layoutId: "wknd-image-two-studies",
    purpose: "Two large photos side by side, each with a title and description.",
    fields: {
      eyebrow: eyebrow(),
      title: title("title", "One line."),
      intro: text("intro", "Two or three sentences."),
      studies: {
        type: "list",
        description: "Exactly two studies.",
        min: 2,
        max: 2,
        itemPrefix: "study-{n}-",
        fields: {
          image: image("study-{n}-image", IMAGE_NOTE),
          title: text("study-{n}-title", "Short title, e.g. \"01 Sunlit terracotta\".", { required: true }),
          body: text("study-{n}-body", "Two or three sentences.", { required: true }),
        },
      },
      object: object("arrow"),
    },
    objectElement: "object",
  },
  {
    layoutId: "wknd-image-moods",
    purpose: "Two to four photos in a row, each with a short title and one sentence.",
    fields: {
      eyebrow: eyebrow(),
      title: title("title", "One line."),
      intro: text("intro", "Two or three sentences."),
      items: {
        type: "list",
        description: "Two to four items. Fewer items get wider photos.",
        min: 2,
        max: 4,
        itemPrefix: "mood-{n}-",
        spread: true,
        fields: {
          image: image("mood-{n}-image", IMAGE_NOTE),
          title: text("mood-{n}-title", "One or two words, e.g. \"01 Warm\".", { required: true }),
          body: text("mood-{n}-body", "One sentence, up to two lines.", { required: true }),
        },
      },
      object: object("stars"),
    },
    objectElement: "object",
  },
  {
    layoutId: "wknd-image-materials",
    purpose: "Title and paragraphs on the left, a 2×2 grid of photos with captions on the right.",
    fields: {
      eyebrow: eyebrow(),
      title: title("title", "Up to two lines."),
      subtitle: text("subtitle", "One line."),
      paragraphs: {
        type: "list",
        description: "One or two short paragraphs.",
        min: 1,
        max: 2,
        itemPrefix: "paragraph-{n}",
        fields: { text: text("paragraph-{n}", "Two or three sentences.", { required: true }) },
      },
      items: {
        type: "list",
        description: "Exactly four photos.",
        min: 4,
        max: 4,
        itemPrefix: "material-{n}-",
        fields: {
          image: image("material-{n}-image", IMAGE_NOTE),
          title: text("material-{n}-title", "Short title, e.g. \"01 Terracotta\".", { required: true }),
          body: text("material-{n}-body", "One short sentence.", { required: true }),
        },
      },
      side: side("the photo grid sits"),
      object: object("k"),
    },
    mirror: { blocks: [["pill-*", "title", "subtitle", "paragraph-*"], ["material-*"]] },
    objectElement: "object",
  },
  {
    layoutId: "wknd-image-field-notes",
    purpose: "A wide photo banner under the title, with a heading and two notes.",
    fields: {
      eyebrow: eyebrow(),
      title: title("title", "One line."),
      banner: image("banner", IMAGE_NOTE),
      heading: text("heading", "Up to two short lines."),
      notes: {
        type: "list",
        description: "One or two notes.",
        min: 1,
        max: 2,
        itemPrefix: "note-{n}",
        fields: { text: text("note-{n}", "Two or three sentences.", { required: true }) },
      },
      caption: text("caption", "Photo caption, one short line."),
      object: object("w"),
    },
    objectElement: "object",
  },
  {
    layoutId: "wknd-bento-columns",
    purpose: "Two or three tall cards, each with a title, subtitle, two paragraphs and three bullet points.",
    fields: {
      title: title("title", "Up to two lines."),
      intro: text("intro", "Two or three sentences."),
      cards: {
        type: "list",
        description: "Two or three cards. Two get wider cards.",
        min: 2,
        max: 3,
        itemPrefix: "card-{n}-",
        spread: true,
        fields: {
          title: text("card-{n}-title", "One to three words.", { required: true }),
          subtitle: text("card-{n}-subtitle", "One short line."),
          body: text("card-{n}-paragraph-1", "One or two sentences."),
          detail: text("card-{n}-paragraph-2", "Two to four sentences."),
          bullets: text("card-{n}-list", "Exactly three short bullet points.", { required: true, lines: 3 }),
        },
      },
      object: object("stars"),
    },
    objectElement: "object",
  },
  {
    layoutId: "wknd-bento-grid",
    purpose: "Title, text and a button on the left with a 2×2 grid of numbered cards.",
    fields: {
      eyebrow: eyebrow(),
      title: title("title", "Up to three short lines."),
      body: text("body", "Two or three sentences."),
      button: text("button-label", "Short call to action, e.g. \"Learn more →\".", { removeWith: ["button"] }),
      cards: {
        type: "list",
        description: "Exactly four cards.",
        min: 4,
        max: 4,
        itemPrefix: "card-{n}-",
        fields: {
          title: text("card-{n}-title", "One to three words.", { required: true }),
          subtitle: text("card-{n}-subtitle", "One short line."),
          body: text("card-{n}-paragraph-1", "Two or three sentences."),
          detail: text("card-{n}-paragraph-2", "One or two sentences."),
        },
      },
      side: side("the cards sit"),
      object: object("w"),
    },
    mirror: { blocks: [["pill-*", "title", "body", "button*"], ["card-*"]] },
    objectElement: "object",
  },
  {
    layoutId: "wknd-thank-you",
    purpose: "Closing slide with a huge \"Thank you.\" and contact details.",
    fields: {
      subtitle: text("subtitle", "One closing line."),
      website: text("website-value", "Website. Leave out to keep Weekend's.", { fallback: "keep" }),
      email: text("email-value", "Email address. Leave out to keep Weekend's.", { fallback: "keep" }),
      phone: text("phone-value", "Phone number. Leave out to keep Weekend's.", { fallback: "keep" }),
      object: object("arrow"),
    },
    objectElement: "object",
  },
  {
    layoutId: "wknd-questions",
    purpose: "Closing \"Any questions?\" slide with two or three next steps.",
    fields: {
      eyebrow: text("eyebrow", "Small heading above the steps, e.g. \"What's next\".", { fallback: "keep" }),
      steps: {
        type: "list",
        description: "Two or three next steps. Two get wider cards.",
        min: 2,
        max: 3,
        keys: ["feedback", "scope", "kickoff"],
        itemPrefix: "{n}-",
        spread: true,
        fields: {
          title: text("{n}-title", "Two or three words.", { required: true }),
          body: text("{n}-body", "One sentence, up to two lines.", { required: true }),
        },
      },
      object: object("d"),
    },
    objectElement: "object",
  },
  {
    layoutId: "wknd-icon-features",
    purpose: "Four features or benefits around one photo, two on each side, each with a 3D icon, a title and a sentence or two, under a centred two-tone title.",
    fields: {
      highlight: text("title-highlight", "The title's first word or two, in yellow, e.g. \"Built\". Leave out for an all-white title."),
      title: title("title", "The rest of the one-line title, in white, e.g. \"for every shift\". With the highlight, about 22 characters in all."),
      intro: text("intro", "Intro of one or two lines."),
      photo: image("photo", IMAGE_NOTE),
      items: {
        type: "list",
        description: "Exactly four features: top left, top right, bottom left, bottom right.",
        min: 4,
        max: 4,
        itemPrefix: "item-{n}-",
        fields: {
          title: text("item-{n}-title", "Two to four words.", { required: true }),
          body: text("item-{n}-body", "One or two sentences, up to three lines.", { required: true }),
        },
      },
      object: object("stars"),
    },
    arrange: arrangeIconFeatures,
    objectElement: "object",
  },
  {
    layoutId: "wknd-icon-list",
    purpose: "Two to four features, services or principles as ruled rows, each with a 3D icon, a short title and a description of up to three lines, under a two-tone title.",
    fields: {
      highlight: text("title-highlight", "The title's first word or two, in yellow, e.g. \"How\". Leave out for an all-white title."),
      title: title("title", "The rest of the one-line title, in white, e.g. \"we work\". With the highlight, about 25 characters in all."),
      intro: text("intro", "Intro of one or two lines."),
      rows: {
        type: "list",
        description: "Two to four rows, top to bottom.",
        min: 2,
        max: 4,
        itemPrefix: "row-{n}-",
        fields: {
          title: text("row-{n}-title", "Two to four words.", { required: true }),
          body: text("row-{n}-body", "Two or three sentences, up to three lines.", { required: true }),
        },
      },
      object: object("d"),
    },
    arrange: arrangeIconList,
    objectElement: "object",
  },
  {
    layoutId: "wknd-image-split",
    purpose: "Statement on cream beside a full-height photo, with a portrait photo card on the seam: a huge one-line title, a grey lead with one phrase in black, a short note, and a white intro over the photo.",
    fields: {
      eyebrow: eyebrow(),
      title: title("title", "One short line, about 11 characters."),
      lead: {
        type: "data",
        description: "The lead paragraph, in grey: up to five lines of about 32 characters. Leave out for none.",
        catalog: { type: "string" },
        example: IMAGE_SPLIT_DEFAULT_LEAD.text,
      },
      leadHighlight: {
        type: "data",
        description: "A phrase from the lead, written exactly the same, shown in black: the part to remember. Leave out for an all-grey lead.",
        catalog: { type: "string" },
        example: IMAGE_SPLIT_DEFAULT_LEAD.highlight,
      },
      body: text("body", "A short note at the bottom left, up to three lines."),
      intro: text("intro", "Up to four lines in white over the top of the photo, so the photo should be dark there."),
      photo: image("photo", IMAGE_NOTE),
      card: image("card", `The portrait photo on the card over the seam. ${IMAGE_NOTE}`),
      object: object("stars"),
    },
    arrange: arrangeImageSplit,
    objectElement: "object",
  },
  {
    layoutId: "wknd-mockup-laptop",
    purpose: "Laptop showcase on blue: a large laptop with a sample website on screen, and a cream card with a title, a subtitle and a paragraph. The user replaces the laptop picture with a real screen in the editor.",
    fields: {
      eyebrow: eyebrow(),
      title: title("title", "Up to two short lines."),
      subtitle: text("subtitle", "One or two lines."),
      body: text("body", "A paragraph of two or three sentences, up to five lines."),
      object: object("stars"),
    },
    objectElement: "object",
  },
  {
    layoutId: "wknd-mockup-laptop-callouts",
    purpose: "A laptop in the middle with two or four numbered callout cards beside it, each pointing at the screen: features of a website or app, one card each.",
    fields: {
      title: title("title", "One line."),
      intro: text("intro", "Two or three sentences at the top right, up to three lines."),
      callouts: {
        type: "list",
        description: "Two or four callouts, numbered in reading order: left top, right top, then left bottom, right bottom. Two sit level with the laptop's middle, one each side.",
        min: 2,
        max: 4,
        counts: [2, 4],
        keys: LAPTOP_CALLOUT_ORDER,
        itemPrefix: "callout-{n}-",
        fields: {
          tag: text("callout-{n}-tag-label", "Small pill beside the number, one or two words. Leave out to hide it.", { pill: true }),
          title: text("callout-{n}-title", "Three or four words, one line.", { required: true }),
          body: text("callout-{n}-body", "One sentence, up to two lines.", { required: true }),
        },
      },
      object: object("stars"),
    },
    arrange: arrangeLaptopCallouts,
    objectElement: "object",
  },
  {
    layoutId: "wknd-mockup-laptop-website",
    purpose: "Website launch on cream: a title, subtitle and a long paragraph on the left, and a laptop on the right whose screen shows the site's hero picture under a header bar.",
    fields: {
      eyebrow: eyebrow(),
      title: title("title", "Up to three short lines."),
      subtitle: text("subtitle", "One or two lines, such as the project and launch date."),
      body: text("body", "One long paragraph, up to eight lines."),
      screen: image("screen", `The site's hero, shown on the laptop's screen under its header bar: a landscape screenshot or photo. ${IMAGE_NOTE}`),
      object: object("w"),
    },
    objectElement: "object",
  },
  {
    layoutId: "wknd-mockup-phone",
    purpose: "Device test matrix on orange: a phone on the left, and on the right a table of test cases against two to five devices, each cell pass, fail or a minor issue.",
    fields: {
      eyebrow: eyebrow(),
      title: title("title", "One line."),
      devices: {
        type: "data",
        required: true,
        description: `The column headers: ${MATRIX_MIN_DEVICES} to ${MATRIX_MAX_DEVICES} devices, browsers or platforms, about 14 characters each. Fewer devices leave a wider name column.`,
        catalog: { type: "array", minItems: MATRIX_MIN_DEVICES, maxItems: MATRIX_MAX_DEVICES, items: { type: "string", description: "A device name, e.g. \"iPhone 15\"." } },
        example: MATRIX_DEFAULT_DEVICES,
      },
      tests: {
        type: "data",
        required: true,
        description: `The rows: 1 to ${MATRIX_MAX_TESTS} test cases, each with one result per device, in the devices' order.`,
        catalog: {
          type: "array",
          minItems: 1,
          maxItems: MATRIX_MAX_TESTS,
          items: {
            name: { type: "string", required: true, description: "The test case, two or three words." },
            results: { type: "array", required: true, description: `One per device: ${MATRIX_STATUSES.join(", ")}.`, items: { type: "enum", values: MATRIX_STATUSES } },
          },
        },
        example: MATRIX_DEFAULT_TESTS,
      },
      labels: {
        type: "data",
        description: `The legend and the first column's header in the deck's language. Leave out to keep ${Object.values(MATRIX_DEFAULT_LABELS).map((label) => `"${label}"`).join(", ")}.`,
        catalog: { type: "object", items: { testCase: { type: "string" }, pass: { type: "string" }, fail: { type: "string" }, minor: { type: "string" } } },
      },
      object: object("w"),
    },
    arrange: arrangePhoneMatrix,
    objectElement: "object",
  },
  {
    layoutId: "wknd-mockup-phone-qa",
    purpose: "QA review on cream: a title and summary on the left, a phone in the middle, and one to four issue cards on the right, each numbered, with a severity badge and a marker on the phone screen.",
    fields: {
      eyebrow: eyebrow(),
      title: title("title", "Up to two short lines."),
      subtitle: text("subtitle", "One or two sentences, up to three lines, such as the build tested and what was found."),
      issues: {
        type: "data",
        required: true,
        description: `1 to ${QA_MAX_ISSUES} issues, from the top of the screen down: each card stays level with its marker, at the header, the hero, a card and the button.`,
        catalog: {
          type: "array",
          minItems: 1,
          maxItems: QA_MAX_ISSUES,
          items: {
            title: { type: "string", required: true, description: "The issue in a few words, about 22 characters; it shares a line with the badge." },
            description: { type: "string", description: "One line of about 50 characters: what happens, or a measure." },
            severity: { type: "enum", required: true, values: QA_SEVERITIES },
          },
        },
        example: QA_DEFAULT_ISSUES,
      },
      severityLabels: {
        type: "data",
        description: `The badges' words in the deck's language. Leave out to keep ${Object.values(QA_DEFAULT_LABELS).map((label) => `"${label}"`).join(", ")}.`,
        catalog: { type: "object", items: { critical: { type: "string" }, major: { type: "string" }, minor: { type: "string" } } },
      },
      object: object("stars"),
    },
    arrange: arrangePhoneQa,
    objectElement: "object",
  },
  {
    layoutId: "wknd-mockup-phone-regression",
    purpose: "Regression check on yellow: a checklist of one to three fixes on the left, and the same screen before (issues marked) and after (each marked fixed) on two phones.",
    fields: {
      eyebrow: eyebrow(),
      title: title("title", "One line, such as the version that fixed them."),
      subtitle: text("subtitle", "One or two lines."),
      beforeLabel: text("before-label-text", "The label over the first phone. Leave out to keep \"Before · v1.0\".", { fallback: "keep" }),
      afterLabel: text("after-label-text", "The label over the second phone. Leave out to keep \"After · v1.1\".", { fallback: "keep" }),
      fixes: {
        type: "list",
        description: "One to three fixes, in order; fix n is marked on the phones at the header, the hero and the button.",
        min: 1,
        max: 3,
        itemPrefix: "fix-{n}-",
        fields: { text: text("fix-{n}-text", "What was fixed, up to two lines.", { required: true }) },
      },
      object: object("arrow"),
    },
    arrange: arrangePhoneRegression,
    objectElement: "object",
  },
  {
    layoutId: "wknd-mockup-phone-shipped",
    purpose: "Shipped on cream: two tilted phones, before and after, and on the right a title, a sentence and one to three metrics, each old value struck through next to the new one.",
    fields: {
      eyebrow: eyebrow(),
      title: title("title", "Up to two short lines."),
      body: text("body", "One sentence, up to two lines."),
      beforeLabel: text("before-label", "The label over the first phone. Leave out to keep \"Before · v1.0\".", { fallback: "keep" }),
      afterLabel: text("after-label", "The label over the second phone. Leave out to keep \"After · v1.1\".", { fallback: "keep" }),
      metrics: {
        type: "list",
        description: "One to three metrics.",
        min: 1,
        max: 3,
        itemPrefix: "metric-{n}-",
        fields: {
          label: text("metric-{n}-label", "What is measured, a few words.", { required: true }),
          before: text("metric-{n}-before", "The old value, struck through. Leave out to show only the new one.", { removeWith: ["metric-{n}-before-strike", "metric-{n}-arrow"] }),
          after: text("metric-{n}-after", "The new value, short, e.g. \"48s\" or \"49%\".", { required: true }),
        },
      },
      object: object("w"),
    },
    arrange: arrangePhoneShipped,
    objectElement: "object",
  },
  {
    layoutId: "wknd-sow-modules",
    purpose: "Scope of work as two to four groups of modules or features, each a card with its module count and one pill per module.",
    fields: {
      eyebrow: eyebrow("eyebrow-label"),
      title: title("title", "One line, e.g. \"Scope of Work\"."),
      modules: sowModules(SOW_MODULES_MIN_GROUPS, SOW_MODULES_MAX_GROUPS, false),
      unit: {
        type: "data",
        description: `The word under each count, e.g. "modul" for an Indonesian deck. Leave out to keep "${SOW_MODULES_DEFAULT_UNIT}".`,
        catalog: { type: "string" },
      },
      object: object("w"),
    },
    arrange: arrangeSowModules,
    objectElement: "object",
  },
  {
    layoutId: "wknd-sow-overview",
    purpose: "Scope of work at a glance: the total number of modules, a bar and legend of their split, and two to four groups as cards with one pill per module.",
    fields: {
      eyebrow: eyebrow("eyebrow-label"),
      title: title("title", "One short line, e.g. \"Scope of Work\"."),
      subtitle: text("subtitle", "Second title line, in yellow: the project or its products, e.g. \"App & Dashboard\"."),
      totalLabel: text("total-label", "Line under the big total, which is counted for you. Leave out for an automatic one in English, such as \"modules across 2 products\": set it when the deck is in another language.", { fallback: "keep" }),
      modules: sowModules(SOW_OVERVIEW_MIN_GROUPS, SOW_OVERVIEW_MAX_GROUPS, true),
    },
    arrange: arrangeSowOverview,
  },
  // WKND Journal. The running title (top left) comes from the deck's
  // footer.left or title; page numbers and journal labels are automatic.
  {
    layoutId: "wknd-journal-cover",
    purpose: "WKND Journal opening slide: a huge two-line title over a blue glow, a one-line promise and up to three facts such as prepared for, prepared by and date.",
    fields: {
      title: title("title", "Two short lines: who it is for, then the promise, e.g. \"Client Name,\\nonline.\""),
      subtitle: text("subtitle", "One line: what the project delivers."),
      label: text("section", "Small label at the top right, written plainly (the parentheses are added), e.g. \"Website proposal\". Leave out to keep that one.", { fallback: "keep" }),
      facts: {
        type: "list",
        description: "Up to three facts along the bottom, left to right.",
        min: 0,
        max: 3,
        itemPrefix: "meta-{n}-",
        fields: {
          label: text("meta-{n}-label", "Label in capitals, e.g. \"PREPARED FOR\".", { required: true }),
          value: text("meta-{n}-value", "The value, e.g. the client's name, \"Weekend\" or \"[Date]\".", { required: true }),
        },
      },
    },
    arrange: arrangeJournalCover,
  },
  {
    layoutId: "wknd-journal-opener",
    purpose: "WKND Journal chapter opener: starts a journal with its title, the client's question it answers and its topics, over a glow in the journal's accent. The big chapter number and the \"( Journal 01 / 05 )\" label are filled automatically.",
    fields: {
      title: title("title", "The journal's title, a few words such as \"Where you stand\". One line is set huge; a title that needs two lines, such as \"Our\\nrecommendation\", is set smaller. The slides after it carry it in their label."),
      question: text("question", "The client's question this journal answers, in their words, e.g. \"What's actually wrong with our site?\""),
      topics: {
        type: "list",
        description: "The journal's topics in order, one slide each. Fewer than five spread over the full width.",
        min: 2,
        max: 5,
        itemPrefix: "topic-{n}-",
        spread: true,
        fields: { label: text("topic-{n}-label", "One to three words.", { required: true }) },
      },
      accent: {
        type: "choice",
        values: ["orange", "blue", "yellow", "mix"],
        default: "orange",
        description: "The journal's accent: the opener's glow, and the kicker squares and answer line on every slide of this journal. Orange for where the client stands today, blue for our recommendation, yellow for things to know, mix (blue and orange glows, blue accent) for how it all runs. Give neighbouring journals different accents.",
      },
    },
    arrange: arrangeJournalOpener,
  },
  {
    layoutId: "wknd-journal-content",
    purpose: "WKND Journal's plain slide: a kicker, a claim in one or two lines and a few sentences that back it up. For a finding, a point, what we heard, or anything no other Journal template fits.",
    fields: {
      kicker: journalKicker("e.g. \"FINDING 01 · SPEED\""),
      title: title("title", "The claim in one or two lines: the fact, then what it means."),
      body: text("body", "Two to four plain sentences: what we saw, and why it matters to the client."),
      source: journalSource,
      closing: journalClosing,
      accent: journalAccent,
    },
    arrange: arrangeJournalHeader,
  },
  {
    layoutId: "wknd-journal-converge",
    purpose: "WKND Journal \"many to one\": five findings as pills whose lines meet in one object, with the root cause they share on the right. Ends a diagnosis.",
    fields: {
      kicker: journalKicker("e.g. \"WHAT THE CHECK TELLS US\""),
      title: title("title", "Two lines, e.g. \"Five symptoms,\\none cause.\""),
      symptoms: {
        type: "list",
        description: "Exactly five findings, one short line each.",
        min: 5,
        max: 5,
        itemPrefix: "symptom-{n}-",
        fields: { label: text("symptom-{n}-label", "A finding in a few words, e.g. \"Pages load slowly\".", { required: true }) },
      },
      answer: text("answer", "The one root cause, in up to three short lines.", { required: true }),
      note: text("note", "Why fixing the symptoms one by one won't help, in one or two sentences."),
      source: journalSource,
      closing: journalClosing,
    },
    arrange: arrangeJournalConverge,
  },
  {
    layoutId: "wknd-journal-focus",
    purpose: "WKND Journal focus list: three to five points with one in focus, a card with its gist and number, and what to know and how we handle it. Make one slide per point, with the same items and current going 1, 2, 3…",
    fields: {
      kicker: journalKicker("e.g. \"FIVE THINGS TO KNOW\""),
      items: {
        type: "list",
        description: "The points, the same on every slide of the run.",
        min: 3,
        max: 5,
        itemPrefix: "item-{n}",
        fields: { text: text("item-{n}", "A point in two to four words, e.g. \"Stricter Google rules.\"", { required: true }) },
      },
      current: { type: "choice", values: [1, 2, 3, 4, 5], default: 1, description: "Which point this slide is about, 1 for the first; at most the number of items." },
      gistLabel: text("gist-label", "Small yellow label on the card. Leave out to keep \"THE GIST\".", { fallback: "keep" }),
      gist: text("gist", "The point as one short visual line on the card.", { removeWith: ["gist-label"] }),
      whatLabel: text("what-label", "Leave out to keep \"WHAT TO KNOW\".", { fallback: "keep" }),
      what: text("what", "What the client should know about this point, in two or three plain sentences.", { required: true }),
      howLabel: text("how-label", "Leave out to keep \"HOW WE HANDLE IT\".", { fallback: "keep" }),
      how: text("how", "How we handle it, in one or two sentences.", { removeWith: ["how-label"] }),
      source: journalSource,
      closing: journalClosing,
    },
    arrange: arrangeJournalFocus,
  },
  {
    layoutId: "wknd-journal-recommendation",
    purpose: "WKND Journal recommendation: a one-line statement and why, then each of the client's goals compared today (orange) and with the recommended option (blue).",
    fields: {
      kicker: journalKicker("Leave out to keep \"OUR RECOMMENDATION\"", true),
      title: title("title", "The recommendation as a short statement on one line, e.g. \"Move to Shopify.\""),
      text: text("text", "One or two sentences on why, in the client's terms."),
      tag: text("tag", "Yellow label over the recommended column. Leave out to keep \"RECOMMENDED\".", { fallback: "keep" }),
      goalLabel: text("goal-label", "Header of the goals column. Leave out to keep \"YOUR GOAL\".", { fallback: "keep" }),
      todayLabel: text("today-label", "Header of the orange column. Leave out to keep \"TODAY\".", { fallback: "keep" }),
      optionLabel: text("option-label", "Header of the blue column, the option in capitals, e.g. \"ON SHOPIFY\".", { required: true }),
      rows: {
        type: "list",
        description: "The client's goals, two or three, each compared today and with the option.",
        min: 2,
        max: 3,
        itemPrefix: "row-{n}-",
        fields: {
          goal: text("row-{n}-goal", "The goal in the client's words, a few words.", { required: true }),
          today: text("row-{n}-today", "How it is today, one or two short lines.", { required: true }),
          after: text("row-{n}-after", "How it works with the option, one or two short lines.", { required: true }),
        },
      },
      closing: text("closing", "The journal's answer in one line, in the journal's accent at the bottom left; the arrow before it is added."),
      panels: {
        type: "choice",
        values: ["two", "one"],
        default: "two",
        description: "two: today on an orange panel next to the option on a blue one. one: only the recommended column on a panel, today as plain muted text beside it; calmer, with smaller cells (three lines of 21 px).",
      },
      titleSize: {
        type: "choice",
        values: [92, 120],
        default: 92,
        description: "The statement title's size in px. 120 for a short statement that should carry the slide.",
      },
    },
    arrange: arrangeJournalRecommendation,
  },
  {
    layoutId: "wknd-journal-tiles-intro",
    purpose: "WKND Journal \"what we heard\" on paper, before the first opener: what the client told us, their goals as two to four tiles, and the journals of this proposal in a row.",
    fields: {
      kicker: journalKicker("e.g. \"WHAT WE HEARD\""),
      title: title("title", "What the client told us and what the project must protect, in one or two sentences on two lines."),
      tilesLabel: text("tiles-label", "Label above the tiles. Leave out to keep \"YOUR GOALS\".", { fallback: "keep" }),
      tiles: {
        type: "list",
        description: "Two to four goals in the client's words. Fewer tiles get wider.",
        min: 2,
        max: 4,
        itemPrefix: "tile-{n}-",
        spread: true,
        fields: { text: text("tile-{n}-text", "A goal in about three words, on two lines, e.g. \"Found on\\nGoogle\".", { required: true }) },
      },
      listLabel: text("list-label", "Label above the journals, e.g. \"IN THIS PROPOSAL: FOUR SHORT JOURNALS\". Leave out to keep \"IN THIS PROPOSAL\".", { fallback: "keep" }),
      journals: {
        type: "list",
        description: "The journals of this deck in order, two to five, with the titles of their openers.",
        min: 2,
        max: 5,
        itemPrefix: "journal-{n}-",
        spread: true,
        fields: { label: text("journal-{n}-label", "A journal's title, as on its opener.", { required: true }) },
      },
    },
    arrange: arrangeJournalHeader,
  },
  {
    layoutId: "wknd-journal-stacked-rows",
    purpose: "WKND Journal on paper: a claim and two sentences on the left, three big words with short notes on the right (three places, parts or moments with one pattern). Optionally a dashed slot under the claim for a screenshot the user adds.",
    fields: {
      kicker: journalKicker("e.g. \"WHERE IT HAPPENS\""),
      title: title("title", "The claim in two short lines."),
      text: text("text", "Why it matters, in two plain sentences."),
      slot: text("slot-text", "What the screenshot will show, e.g. \"A real screen of the booking flow\": a dashed box the user fills by hand. Leave out for no slot.", { removeWith: ["slot-outline", "slot-label"] }),
      slotLabel: text("slot-label", "The slot's label. Leave out to keep \"SCREENSHOT TO COME\".", { fallback: "keep" }),
      rows: {
        type: "list",
        description: "Exactly three rows.",
        min: 3,
        max: 3,
        itemPrefix: "row-{n}-",
        fields: {
          word: text("row-{n}-word", "One to three words, set huge, e.g. \"Checkout\".", { required: true }),
          note: text("row-{n}-note", "What happens there, in two short lines.", { required: true }),
        },
      },
      source: journalSource,
      closing: journalClosing,
    },
    arrange: arrangeJournalHeader,
  },
  {
    layoutId: "wknd-journal-stats-shot",
    purpose: "WKND Journal finding with two or three numbers in outlined capsules, next to a phone screen running off the right edge. Only for numbers that were measured or that the client gave.",
    fields: {
      kicker: journalKicker("e.g. \"FINDING 01\""),
      title: title("title", "The finding in two short lines."),
      text: text("text", "Why the numbers matter, in two sentences."),
      stats: {
        type: "list",
        description: "Two or three numbers. Each capsule is as wide as its number or label needs; they share the left side.",
        min: 2,
        max: 3,
        itemPrefix: "stat-{n}-",
        fields: {
          value: text("stat-{n}-value", "The number, short, e.g. \"42\", \"60+\" or \"3,4 jt\".", { required: true }),
          label: text("stat-{n}-label", "What it measures, in capitals, e.g. \"MOBILE SCORE / 100\"."),
        },
      },
      highlight: { type: "choice", values: [0, 1, 2, 3], default: 1, description: "Which number is the one to look at, drawn in yellow; 0 for none." },
      shot: image("shot", "The phone's screen picture: a portrait image that fills the right side. Leave out to keep the neutral phone screen, which the user swaps for a real one."),
      source: journalSource,
      closing: journalClosing,
    },
    arrange: arrangeJournalStatsShot,
  },
  {
    layoutId: "wknd-journal-glance",
    purpose: "WKND Journal \"at a glance\" on paper: everything we'll do on one page, as two to five numbered rows of what and how.",
    fields: {
      kicker: journalKicker("e.g. \"AT A GLANCE\""),
      title: title("title", "Two short lines, e.g. \"Everything we'll do,\\non one page.\""),
      whatLabel: text("what-label", "Leave out to keep \"WHAT\".", { fallback: "keep" }),
      howLabel: text("how-label", "Leave out to keep \"HOW\".", { fallback: "keep" }),
      rows: {
        type: "list",
        description: "Two to five rows, in order.",
        min: 2,
        max: 5,
        itemPrefix: "row-{n}-",
        fields: {
          what: text("row-{n}-what", "A piece of work in a few words.", { required: true }),
          how: text("row-{n}-how", "How we do it, in one sentence.", { required: true }),
        },
      },
      source: journalSource,
      closing: journalClosing,
    },
    arrange: arrangeJournalGlance,
  },
  {
    layoutId: "wknd-journal-two-cards",
    purpose: "WKND Journal: two more points side by side in dark cards, each with a key such as \"+1\", a title and two sentences.",
    fields: {
      kicker: journalKicker("e.g. \"ALSO ON OUR LIST\""),
      title: title("title", "Two short lines."),
      cards: {
        type: "list",
        description: "Exactly two cards.",
        min: 2,
        max: 2,
        itemPrefix: "card-{n}-",
        fields: {
          key: text("card-{n}-key", "Small key in the journal's accent. Leave out to keep \"+1\" and \"+2\".", { fallback: "keep" }),
          title: text("card-{n}-title", "The point, in one line.", { required: true }),
          body: text("card-{n}-body", "What it is and how it's handled, in two sentences.", { required: true }),
        },
      },
      source: journalSource,
      closing: journalClosing,
    },
    arrange: arrangeJournalHeader,
  },
  {
    layoutId: "wknd-journal-two-stacks",
    purpose: "WKND Journal: what two options are made of, as two stacks of layers standing on one line. The recommended option's base is filled blue and twice as tall.",
    fields: {
      kicker: journalKicker("e.g. \"WHAT EACH IS MADE OF\""),
      title: title("title", "Two lines, one per option, e.g. \"Option A is added piece by piece.\\nOption B has the basics built in.\""),
      leftName: text("left-name", "The left option in capitals. Leave out to keep \"OPTION A\".", { fallback: "keep" }),
      left: {
        type: "list",
        description: "The left option's layers, from the bottom up. A label that starts with \"+\", such as \"+ many more add-ons\", is drawn faded, as the open end of the stack.",
        min: 1,
        max: 6,
        itemPrefix: "left-{n}-",
        fields: { label: text("left-{n}-label", "The layer in a few words.", { required: true }) },
      },
      rightName: text("right-name", "The right option in capitals. Leave out to keep \"OPTION B\".", { fallback: "keep" }),
      right: {
        type: "list",
        description: "The right option's layers, from the bottom up, the same way.",
        min: 1,
        max: 6,
        itemPrefix: "right-{n}-",
        fields: { label: text("right-{n}-label", "The layer in a few words.", { required: true }) },
      },
      base: { type: "choice", values: ["right", "left", "none"], default: "right", description: "Which stack's bottom layer is the recommended base, filled blue and twice as tall; that stack holds five layers at most." },
      source: journalSource,
      closing: journalClosing,
    },
    arrange: arrangeJournalTwoStacks,
  },
  {
    layoutId: "wknd-journal-two-checklists",
    purpose: "WKND Journal: two lists side by side, such as the monthly work under each option, each row marked with one of two legend colors (orange, then blue).",
    fields: {
      kicker: journalKicker("e.g. \"EVERY MONTH\""),
      title: title("title", "The point of the comparison, in two lines."),
      firstLabel: text("first-label", "The first legend label (orange) in capitals, e.g. \"UPKEEP\". Leave out to hide it.", { removeWith: ["first-square"] }),
      secondLabel: text("second-label", "The second legend label (blue) in capitals, e.g. \"CONTENT\". Leave out to hide it.", { removeWith: ["second-square"] }),
      leftName: text("left-name", "The left list in capitals. Leave out to keep \"OPTION A\".", { fallback: "keep" }),
      left: {
        type: "list",
        description: "The left list, one to six rows.",
        min: 1,
        max: 6,
        itemPrefix: "left-{n}-",
        fields: { text: text("left-{n}-text", "A row in a few words.", { required: true }) },
      },
      leftFirst: { type: "choice", values: [0, 1, 2, 3, 4, 5, 6], default: 6, description: "How many left rows, from the top, take the first legend color (orange); the rest take the second (blue). Put the rows in that order." },
      rightName: text("right-name", "The right list in capitals. Leave out to keep \"OPTION B\".", { fallback: "keep" }),
      right: {
        type: "list",
        description: "The right list, one to six rows.",
        min: 1,
        max: 6,
        itemPrefix: "right-{n}-",
        fields: { text: text("right-{n}-text", "A row in a few words.", { required: true }) },
      },
      rightFirst: { type: "choice", values: [0, 1, 2, 3, 4, 5, 6], default: 0, description: "How many right rows, from the top, take the first legend color (orange); the rest take the second (blue)." },
      note: text("note", "Optional note under the shorter list, one or two sentences."),
      source: journalSource,
      closing: journalClosing,
    },
    arrange: arrangeJournalTwoChecklists,
  },
  {
    layoutId: "wknd-journal-next-steps",
    purpose: "WKND Journal closing slide: four next steps in a grid with glow tiles, and a thank-you card.",
    fields: {
      kicker: text("kicker", "Small label above the title. Leave out to keep \"NEXT STEPS\".", { fallback: "keep" }),
      title: title("title", "Two short lines, e.g. \"After you\\nsay yes.\""),
      steps: {
        type: "list",
        description: "Exactly four next steps, in order.",
        min: 4,
        max: 4,
        itemPrefix: "step-{n}-",
        fields: {
          title: text("step-{n}-title", "The step in two to four words.", { required: true }),
          body: text("step-{n}-body", "One sentence: what happens, or what we need.", { required: true }),
        },
      },
      endKicker: text("end-kicker", "Small label on the dark card, e.g. \"CLIENT NAME × WEEKEND\".", { fallback: "keep" }),
      endTitle: text("end-title", "Leave out to keep \"Thank you.\"", { fallback: "keep" }),
    },
  },
];

// Header fields of the table layouts; their table comes from `table`.
export const TABLE_HEADER_FIELDS: Record<string, StaticField> = {
  eyebrow: eyebrow(),
  title: title("title", "One line."),
  subtitle: text("subtitle", "One line."),
};
