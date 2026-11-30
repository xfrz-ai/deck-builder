import { createJournalFrame, createJournalText } from "@/lib/layouts/journal-frame";
import { JOURNAL_COLORS } from "@/lib/layouts/journal-tokens";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import type { ImageElement, ShapeElement, SlideElement } from "@/types/presentation";

const ID = "wknd-journal-next-steps";
const CARD = { width: 436, height: 400, radius: 6 };
const CARD_FILL = "#E4E2DC";
const STEPS = [
  { x: 516, y: 150, title: "Share your data", body: "What we need from you to start." },
  { x: 968, y: 150, title: "Kick-off", body: "The first session together." },
  { x: 516, y: 566, title: "Plan and sketches", body: "What we bring the week after." },
  { x: 968, y: 566, title: "Build and launch", body: "Design, build and launch." },
];
const END_CARD = { x: 1420, y: 566 };

function card(id: string, x: number, y: number, fill: string): ShapeElement {
  return {
    id,
    type: "shape",
    shapeType: "roundedRectangle",
    x,
    y,
    width: CARD.width,
    height: CARD.height,
    rotation: 0,
    opacity: 1,
    locked: false,
    visible: true,
    fill,
    stroke: "transparent",
    strokeWidth: 0,
    cornerRadius: CARD.radius,
  };
}

function tile(key: "blue" | "orange", x: number, y: number): ImageElement {
  return {
    id: `${ID}-tile-${key}`,
    type: "image",
    x,
    y,
    width: CARD.width,
    height: CARD.height,
    rotation: 0,
    opacity: 1,
    locked: true,
    visible: true,
    role: "background",
    src: `/assets/journal/tile-${key}.jpg`,
    originalWidth: 872,
    originalHeight: 800,
    cornerRadius: CARD.radius,
    fit: "cover",
  };
}

// The closing slide: four next steps in a grid with two glow tiles, and the
// thank-you card.
export const WKND_JOURNAL_NEXT_STEPS_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "Next Steps",
  category: "journal",
  slide: {
    id: `layout-${ID}`,
    background: JOURNAL_COLORS.paper,
    darkMode: false,
    elements: [
      ...createJournalFrame(ID, {
        tone: "paper",
        section: { text: "( Closing )", auto: false },
        pageNumber: true,
        rules: false,
      }),
      createJournalText({ id: `${ID}-kicker`, text: "NEXT STEPS", x: 64, y: 154, width: 436, height: 22, fontSize: 14, fontWeight: 600, lineHeight: 1, letterSpacing: 1.4, color: JOURNAL_COLORS.paperFrame }),
      createJournalText({
        id: `${ID}-title`,
        text: "After you\nsay yes.",
        x: 61,
        y: 190,
        width: 436,
        height: 180,
        fontSize: 64,
        lineHeight: 1.05,
        letterSpacing: -2.2,
        color: JOURNAL_COLORS.paperText,
      }),
      ...STEPS.flatMap((step, index): SlideElement[] => {
        const prefix = `${ID}-step-${index + 1}`;
        return [
          card(`${prefix}-card`, step.x, step.y, CARD_FILL),
          createJournalText({ id: `${prefix}-number`, text: String(index + 1).padStart(2, "0"), x: step.x + 28, y: step.y + 26, width: 100, height: 24, fontSize: 18, fontWeight: 500, lineHeight: 1, color: JOURNAL_COLORS.paperText }),
          createJournalText({ id: `${prefix}-title`, text: step.title, x: step.x + 28, y: step.y + 250, width: 380, height: 40, fontSize: 28, fontWeight: 500, lineHeight: 1.15, color: JOURNAL_COLORS.paperText }),
          createJournalText({ id: `${prefix}-body`, text: step.body, x: step.x + 28, y: step.y + 300, width: 380, height: 80, fontSize: 18, lineHeight: 1.45, color: JOURNAL_COLORS.paperMuted }),
        ];
      }),
      tile("blue", 1420, 150),
      tile("orange", 64, 566),
      card(`${ID}-end-card`, END_CARD.x, END_CARD.y, JOURNAL_COLORS.paperText),
      createJournalText({ id: `${ID}-end-kicker`, text: "CLIENT NAME × WEEKEND", x: END_CARD.x + 28, y: END_CARD.y + 28, width: 380, height: 22, fontSize: 13, fontWeight: 600, lineHeight: 1, letterSpacing: 1.4, color: JOURNAL_COLORS.nightFrame }),
      createJournalText({ id: `${ID}-end-title`, text: "Thank you.", x: END_CARD.x + 28, y: END_CARD.y + 296, width: 380, height: 70, fontSize: 48, lineHeight: 1.1, letterSpacing: -1.6, color: JOURNAL_COLORS.nightText }),
    ],
  },
};
