import { JOURNAL_COLORS, JOURNAL_FOCUS_CARDS, JOURNAL_FRAME, JOURNAL_GLOWS } from "@/lib/layouts/journal-tokens";
import { duplicateSlideWithNewIds } from "@/lib/slides/slide-utils";
import type {
  ImageElement,
  JournalSlot,
  ShapeElement,
  Slide,
  SlideElement,
  TextElement,
} from "@/types/presentation";
import { PRESENTATION_HEIGHT, PRESENTATION_WIDTH } from "@/types/presentation";

// The frame every WKND Journal slide shares (thin rules, crosshairs, running
// title, section label, page number) and the pass that fills its automatic
// parts from each slide's place in the deck.

export type JournalTone = "night" | "paper";

const FONT_FAMILY = "Inter";
const FRAME_TEXT_SIZE = 15;
const FRAME_TEXT_WIDTH = 700;
const PAGE_NUMBER_WIDTH = 100;
// Glow renders are 2× the slide.
const GLOW_SOURCE = { width: 3840, height: 2160 } as const;

const FRAME_COLORS = {
  night: { text: JOURNAL_COLORS.nightFrame, hairline: JOURNAL_COLORS.nightHairline, crosshair: JOURNAL_COLORS.nightCrosshair },
  paper: { text: JOURNAL_COLORS.paperFrame, hairline: JOURNAL_COLORS.paperHairline, crosshair: JOURNAL_COLORS.paperCrosshair },
} as const;

export interface JournalTextOptions {
  align?: TextElement["align"];
  color: string;
  fontSize: number;
  fontWeight?: number;
  height: number;
  id: string;
  journalSlot?: JournalSlot;
  letterSpacing?: number;
  lineHeight?: number;
  // Frame parts are locked background elements, like the WKND 3D frame.
  locked?: boolean;
  opacity?: number;
  text: string;
  verticalAlign?: TextElement["verticalAlign"];
  width: number;
  x: number;
  y: number;
}

export function createJournalText({
  align = "left",
  color,
  fontSize,
  fontWeight = 400,
  height,
  id,
  journalSlot,
  letterSpacing = 0,
  lineHeight = 1.2,
  locked = false,
  opacity = 1,
  text,
  verticalAlign = "top",
  width,
  x,
  y,
}: JournalTextOptions): TextElement {
  return {
    id,
    type: "text",
    x,
    y,
    width,
    height,
    rotation: 0,
    opacity,
    locked,
    visible: true,
    ...(locked ? { role: "background" as const } : {}),
    ...(journalSlot ? { journalSlot } : {}),
    text,
    fontFamily: FONT_FAMILY,
    fontSize,
    fontWeight,
    italic: false,
    color,
    align,
    verticalAlign,
    lineHeight,
    letterSpacing,
    textDecoration: "none",
    padding: 0,
  };
}

// A thin filled rectangle: a rule, or one arm of a crosshair.
export function createJournalRule(
  id: string,
  box: Pick<ShapeElement, "x" | "y" | "width" | "height">,
  fill: string,
  locked = false,
): ShapeElement {
  return {
    id,
    type: "shape",
    shapeType: "rectangle",
    ...box,
    rotation: 0,
    opacity: 1,
    locked,
    visible: true,
    ...(locked ? { role: "background" as const } : {}),
    fill,
    stroke: "transparent",
    strokeWidth: 0,
    cornerRadius: 0,
  };
}

// A shape such as a card, a capsule or a pill.
export function createJournalShape(
  id: string,
  box: Pick<ShapeElement, "x" | "y" | "width" | "height">,
  { cornerRadius = 0, dashed, fill = "transparent", stroke = "transparent", strokeWidth = 0 }: { cornerRadius?: number; dashed?: boolean; fill?: string; stroke?: string; strokeWidth?: number },
): ShapeElement {
  return {
    id,
    type: "shape",
    shapeType: cornerRadius ? "roundedRectangle" : "rectangle",
    ...box,
    rotation: 0,
    opacity: 1,
    locked: false,
    visible: true,
    fill,
    stroke,
    strokeWidth,
    cornerRadius,
    ...(dashed ? { dashed } : {}),
  };
}

// A full-slide glow render behind everything, locked like a background.
export function createJournalGlow(id: string, src: string): ImageElement {
  return {
    id,
    type: "image",
    x: 0,
    y: 0,
    width: PRESENTATION_WIDTH,
    height: PRESENTATION_HEIGHT,
    rotation: 0,
    opacity: 1,
    locked: true,
    visible: true,
    role: "background",
    src,
    originalWidth: GLOW_SOURCE.width,
    originalHeight: GLOW_SOURCE.height,
    cornerRadius: 0,
    fit: "cover",
  };
}

export interface JournalFrameOptions {
  tone: JournalTone;
  // The label at the top right. `auto` labels are filled from the slide's
  // journal; others are ordinary text, such as the cover's.
  section: { text: string; auto: boolean };
  pageNumber: boolean;
  // The hairlines and crosshairs; slides filled edge to edge with cards
  // leave them out.
  rules?: boolean;
  // A source line at the bottom left, such as "( Source: your SEO tool )".
  source?: string;
  // Where the frame ends on the right, for slides with a picture that runs
  // off the right edge.
  right?: number;
}

const SOURCE_WIDTH = 1300;

// The running title keeps the id suffix "-footer-left" so the deck spec's
// `footer.left` fills it, the same way it fills the WKND 3D footer.
export function createJournalFrame(prefix: string, { pageNumber, right = JOURNAL_FRAME.right, rules = true, section, source, tone }: JournalFrameOptions): SlideElement[] {
  const colors = FRAME_COLORS[tone];
  const { bottomRule, crosshair, footerY, marginX, textY, topRule } = JOURNAL_FRAME;
  const arm = Math.floor(crosshair / 2);
  const crosshairs = ([[marginX, topRule], [right, topRule], [marginX, bottomRule], [right, bottomRule]] as const).flatMap(([x, y], index) => [
    createJournalRule(`${prefix}-cross-${index + 1}-h`, { x: x - arm, y, width: crosshair, height: 1 }, colors.crosshair, true),
    createJournalRule(`${prefix}-cross-${index + 1}-v`, { x, y: y - arm, width: 1, height: crosshair }, colors.crosshair, true),
  ]);
  const frameText = { color: colors.text, fontSize: FRAME_TEXT_SIZE, height: 24, lineHeight: 1 };

  return [
    ...(rules
      ? [
        createJournalRule(`${prefix}-rule-top`, { x: marginX, y: topRule, width: right - marginX, height: 1 }, colors.hairline, true),
        createJournalRule(`${prefix}-rule-bottom`, { x: marginX, y: bottomRule, width: right - marginX, height: 1 }, colors.hairline, true),
        ...crosshairs,
      ]
      : []),
    createJournalText({
      ...frameText,
      id: `${prefix}-footer-left`,
      text: "Client Name — Proposal",
      x: marginX,
      y: textY,
      width: FRAME_TEXT_WIDTH,
      locked: true,
      journalSlot: "running-title",
    }),
    createJournalText({
      ...frameText,
      id: `${prefix}-section`,
      text: section.text,
      x: right - FRAME_TEXT_WIDTH,
      y: textY,
      width: FRAME_TEXT_WIDTH,
      align: "right",
      locked: section.auto,
      ...(section.auto ? { journalSlot: "section" as const } : {}),
    }),
    ...(source === undefined
      ? []
      : [createJournalText({ ...frameText, id: `${prefix}-source`, text: source, x: marginX, y: footerY, width: Math.min(SOURCE_WIDTH, right - marginX), height: 22 })]),
    ...(pageNumber
      ? [createJournalText({
        ...frameText,
        id: `${prefix}-page`,
        text: "01",
        x: right - PAGE_NUMBER_WIDTH,
        y: footerY,
        width: PAGE_NUMBER_WIDTH,
        height: 22,
        align: "right",
        locked: true,
        journalSlot: "page-number",
      })]
      : []),
  ];
}

const BLANK_JOURNAL_SLIDE: Slide = {
  id: "layout-wknd-journal-blank",
  background: JOURNAL_COLORS.night,
  darkMode: true,
  elements: createJournalFrame("wknd-journal-blank", {
    tone: "night",
    section: { text: "( Journal )", auto: true },
    pageNumber: true,
  }),
};

// An empty night slide with the Journal frame, for "Blank slide" in a Journal deck.
export function createJournalBlankSlide(): Slide {
  return duplicateSlideWithNewIds(BLANK_JOURNAL_SLIDE);
}

export function getJournalPreviewBlankSlide(): Slide {
  return BLANK_JOURNAL_SLIDE;
}

function slotText(slide: Slide, slot: JournalSlot) {
  const element = slide.elements.find((item) => item.journalSlot === slot);
  return element?.type === "text" ? element.text : undefined;
}

// Gives a slide added to a Journal deck the deck's running title.
export function adoptJournalRunningTitle(slide: Slide, deckSlides: readonly Slide[]): Slide {
  const source = deckSlides.find((item) => item !== slide && slotText(item, "running-title") !== undefined);
  const title = source && slotText(source, "running-title");
  if (title === undefined) return slide;
  return {
    ...slide,
    elements: slide.elements.map((element) =>
      element.type === "text" && element.journalSlot === "running-title" && element.text !== title ? { ...element, text: title } : element),
  };
}

const twoDigits = (value: number) => String(value).padStart(2, "0");

// The accent color an opener's glow gives its journal, if it has one of the
// Journal glows.
export function journalOpenerAccent(slide: Slide): string | undefined {
  for (const element of slide.elements) {
    if (element.type !== "image") continue;
    const glow = Object.values(JOURNAL_GLOWS).find((item) => item.src === element.src);
    if (glow) return glow.accent;
  }
  return undefined;
}

// Fills the automatic frame parts from each slide's place in the deck:
// page numbers, "( Journal 02 / 05 )" on openers with their big number, and
// "( Journal 02 · <opener title> )" on the slides after an opener, whose
// kicker square and answer line take the color of the opener's glow. Slides
// before the first opener keep their label and colors. Unchanged slides (and
// the array, when nothing changed) are returned as they are.
export function syncJournalFrame(slides: Slide[]): Slide[] {
  const isOpener = (slide: Slide) => slide.elements.some((element) => element.journalSlot === "chapter-number");
  const total = slides.filter(isOpener).length;
  let chapter = 0;
  let chapterTitle = "";
  let accent: string | undefined;
  let changed = false;

  const result = slides.map((slide, index) => {
    const values = new Map<JournalSlot, string>([["page-number", twoDigits(index + 1)]]);
    if (isOpener(slide)) {
      chapter++;
      chapterTitle = (slotText(slide, "chapter-title") ?? "").replace(/\s*\n\s*/g, " ").trim();
      accent = journalOpenerAccent(slide);
      values.set("chapter-number", twoDigits(chapter));
      values.set("section", `( Journal ${twoDigits(chapter)} / ${twoDigits(total)} )`);
    } else if (chapter > 0) {
      values.set("section", `( Journal ${twoDigits(chapter)}${chapterTitle ? ` · ${chapterTitle}` : ""} )`);
    }

    let slideChanged = false;
    const card = JOURNAL_FOCUS_CARDS[accent === JOURNAL_COLORS.yellow ? "yellow" : "blue"];
    const elements = slide.elements.map((element) => {
      if (!element.journalSlot) return element;
      if (element.journalSlot === "accent-mark" || element.journalSlot === "accent-text" || element.journalSlot === "answer-line") {
        if (!accent) return element;
        if (element.type === "shape" && element.fill !== accent) {
          slideChanged = true;
          return { ...element, fill: accent };
        }
        if (element.type === "text" && element.color !== accent) {
          slideChanged = true;
          return { ...element, color: accent };
        }
        return element;
      }
      if (element.journalSlot === "focus-card" || element.journalSlot === "focus-marker") {
        if (!accent) return element;
        if (element.type === "image" && element.src !== card.src) {
          slideChanged = true;
          return { ...element, src: card.src };
        }
        if (element.type === "shape" && element.fill !== card.marker) {
          slideChanged = true;
          return { ...element, fill: card.marker };
        }
        return element;
      }
      if (element.type !== "text") return element;
      const text = values.get(element.journalSlot);
      if (text === undefined || text === element.text) return element;
      slideChanged = true;
      return { ...element, text };
    });
    if (!slideChanged) return slide;
    changed = true;
    return { ...slide, elements };
  });

  return changed ? result : slides;
}

// Wraps a source line in parentheses, the way the frame writes it.
export function wrapJournalSource(text: string) {
  const trimmed = text.trim();
  return /^\(.*\)$/.test(trimmed) ? trimmed : `( ${trimmed} )`;
}

// Starts a closing line with the arrow the journal uses for its answer.
export function arrowJournalLine(text: string) {
  const trimmed = text.trim();
  return /^→/.test(trimmed) ? trimmed : `→  ${trimmed}`;
}

// The small label above a title, with a square in the slide's accent color
// in front of it ("■ WHAT THE CHECK TELLS US").
// The square follows the accent of the journal the slide is in (see
// syncJournalFrame); `markColor` is its color before the first opener.
export function createJournalKicker(prefix: string, { color, markColor, text, x, y }: { color: string; markColor: string; text: string; x: number; y: number }): SlideElement[] {
  return [
    { ...createJournalRule(`${prefix}-kicker-mark`, { x, y: y + 6, width: 10, height: 10 }, markColor), journalSlot: "accent-mark" },
    createJournalText({
      id: `${prefix}-kicker`,
      text,
      x: x + 22,
      y,
      width: 900,
      height: 22,
      fontSize: 15,
      fontWeight: 600,
      lineHeight: 1,
      letterSpacing: 1.5,
      color,
    }),
  ];
}

// The journal's answer in one line at the bottom left, where a slide's source
// line would be ("→  …"), in the accent of the journal the slide is in. Empty
// in the template: a slide shows it only when it has an answer.
export function createJournalAnswer(prefix: string): TextElement {
  return createJournalText({
    id: `${prefix}-closing`,
    text: "",
    x: JOURNAL_FRAME.marginX,
    y: 1000,
    width: 1500,
    height: 26,
    fontSize: 19,
    fontWeight: 500,
    lineHeight: 1.2,
    color: JOURNAL_COLORS.link,
    journalSlot: "answer-line",
  });
}
