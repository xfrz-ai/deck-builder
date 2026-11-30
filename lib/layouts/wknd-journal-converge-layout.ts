import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import { createJournalAnswer, createJournalFrame, createJournalGlow, createJournalKicker, createJournalText } from "@/lib/layouts/journal-frame";
import { JOURNAL_COLORS, JOURNAL_CONVERGE } from "@/lib/layouts/journal-tokens";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import { arrangeJournalHeader } from "@/lib/layouts/wknd-journal-content-layout";
import type { ShapeElement, SlideElement, TextElement } from "@/types/presentation";

const ID = "wknd-journal-converge";
const SYMPTOMS = ["Pages load slowly", "Too many plugins", "Prices differ per page", "Hard to find a service", "Every change needs a developer"];
const PILL_FILL = "#0E0F16";
// Inside a pill: the dot, then the label from x + 44, with 12 px after it.
const LABEL_INSET = 44;
const PILL_END_PADDING = 12;
const LABEL_SIZE = 19;
const LABEL_BOX_HEIGHT = 24;
// Longest label box; its pill then ends at x 460, before the lines bend.
const LABEL_MAX_WIDTH = 340;

function createPill(index: number, text: string): SlideElement[] {
  const { firstPillY, pillHeight, pillStep, pillX } = JOURNAL_CONVERGE;
  const y = firstPillY + index * pillStep;
  const prefix = `${ID}-symptom-${index + 1}`;
  return [
    {
      id: `${prefix}-outline`,
      type: "shape",
      shapeType: "roundedRectangle",
      x: pillX,
      y,
      width: LABEL_INSET + LABEL_MAX_WIDTH + PILL_END_PADDING,
      height: pillHeight,
      rotation: 0,
      opacity: 1,
      locked: false,
      visible: true,
      fill: PILL_FILL,
      stroke: JOURNAL_COLORS.orange,
      strokeWidth: 1.3,
      cornerRadius: pillHeight / 2,
    },
    {
      id: `${prefix}-dot`,
      type: "shape",
      shapeType: "circle",
      x: pillX + 22,
      y: y + 21,
      width: 10,
      height: 10,
      rotation: 0,
      opacity: 1,
      locked: false,
      visible: true,
      fill: JOURNAL_COLORS.orange,
      stroke: "transparent",
      strokeWidth: 0,
    },
    // One line, centred in the pill, so a label that needs two lines is
    // reported as too long instead of wrapping inside the pill.
    createJournalText({
      id: `${prefix}-label`,
      text,
      x: pillX + LABEL_INSET,
      y: y + (pillHeight - LABEL_BOX_HEIGHT) / 2,
      width: LABEL_MAX_WIDTH,
      height: LABEL_BOX_HEIGHT,
      fontSize: LABEL_SIZE,
      lineHeight: LABEL_BOX_HEIGHT / LABEL_SIZE - 0.01,
      color: JOURNAL_COLORS.nightText,
    }),
  ];
}

// "Many to one": five findings as pills whose lines meet in one object, and
// the root cause they share, on the right.
export const WKND_JOURNAL_CONVERGE_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "Many to One",
  category: "journal",
  slide: {
    id: `layout-${ID}`,
    background: JOURNAL_COLORS.night,
    darkMode: true,
    elements: [
      createJournalGlow(`${ID}-glow`, "/assets/journal/converge-5.jpg"),
      ...createJournalFrame(ID, {
        tone: "night",
        section: { text: "( Proposal )", auto: true },
        pageNumber: true,
        source: "( Source of the findings )",
      }),
      createJournalAnswer(ID),
      ...createJournalKicker(ID, { x: 64, y: 128, text: "WHAT THE CHECK TELLS US", color: JOURNAL_COLORS.nightText, markColor: JOURNAL_COLORS.orange }),
      createJournalText({
        id: `${ID}-title`,
        text: "Five symptoms,\none cause.",
        x: 61,
        y: 164,
        width: 900,
        height: 130,
        fontSize: 56,
        lineHeight: 1.05,
        letterSpacing: -2,
        color: JOURNAL_COLORS.nightText,
      }),
      ...SYMPTOMS.flatMap((text, index) => createPill(index, text)),
      createJournalText({
        id: `${ID}-answer`,
        text: "One root cause,\nsaid in one\nsentence.",
        x: 1400,
        y: 470,
        width: 456,
        height: 200,
        fontSize: 52,
        lineHeight: 1.08,
        letterSpacing: -1.6,
        color: JOURNAL_COLORS.nightText,
      }),
      createJournalText({
        id: `${ID}-note`,
        text: "Why fixing the symptoms one by one won't help, in one or two lines.",
        x: 1400,
        y: 680,
        width: 436,
        height: 160,
        fontSize: 21,
        lineHeight: 1.45,
        color: JOURNAL_COLORS.nightMuted,
      }),
    ],
  },
};

// Each pill fits its label; its line, drawn from behind the pill, comes out
// at the pill's right edge. Outside the browser the text width is an
// estimate (within about 10% for Inter), so the pill gets a little room to
// spare and the label box keeps its full width, so the label never wraps.
const ESTIMATE_SLACK = 1.05;
const SPARE_ROOM = 12;

export function arrangeJournalConverge(context: StaticArrangeContext) {
  arrangeJournalHeader(context);
  const { elements, id, measure } = context;
  for (let index = 0; index < JOURNAL_CONVERGE.count; index++) {
    const label = elements.get(id(`symptom-${index + 1}-label`)) as TextElement | undefined;
    const outline = elements.get(id(`symptom-${index + 1}-outline`)) as ShapeElement | undefined;
    if (!label || !outline) continue;
    const textWidth = measure(label.text, label.fontSize, label.fontWeight, label.letterSpacing) * ESTIMATE_SLACK + SPARE_ROOM;
    const width = Math.min(LABEL_INSET + LABEL_MAX_WIDTH + PILL_END_PADDING, Math.ceil(LABEL_INSET + textWidth + PILL_END_PADDING));
    elements.set(outline.id, { ...outline, width });
  }
}
