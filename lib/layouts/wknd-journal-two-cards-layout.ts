import { createJournalAnswer, createJournalFrame, createJournalKicker, createJournalShape, createJournalText } from "@/lib/layouts/journal-frame";
import { JOURNAL_COLORS } from "@/lib/layouts/journal-tokens";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import type { SlideElement } from "@/types/presentation";

const ID = "wknd-journal-two-cards";
// From the demo (s15): two points side by side in dark cards, each with a
// key such as "+1" in the journal's accent, a title and two sentences.
const CARD = { y: 420, width: 884, height: 450, inset: 36 } as const;
const CARDS = [
  { x: 64, key: "+1", title: "The first extra point" },
  { x: 972, key: "+2", title: "The second extra point" },
];

function card({ key, title, x }: (typeof CARDS)[number], index: number): SlideElement[] {
  const id = `${ID}-card-${index + 1}`;
  const textX = x + CARD.inset;
  const textWidth = CARD.width - 2 * CARD.inset;
  return [
    createJournalShape(`${id}-card`, { x, y: CARD.y, width: CARD.width, height: CARD.height }, { fill: "#0E0F16", stroke: "#2A3045", strokeWidth: 1.2, cornerRadius: 18 }),
    createJournalText({ id: `${id}-key`, text: key, x: textX, y: 452, width: 100, height: 30, fontSize: 22, fontWeight: 600, lineHeight: 1, color: JOURNAL_COLORS.yellow, journalSlot: "accent-text" }),
    createJournalText({ id: `${id}-title`, text: title, x: textX, y: 640, width: textWidth, height: 50, fontSize: 38, lineHeight: 1.1, letterSpacing: -1, color: JOURNAL_COLORS.nightText }),
    createJournalText({ id: `${id}-body`, text: "Two sentences on what it is and how it's handled.", x: textX, y: 706, width: textWidth, height: 150, fontSize: 21, lineHeight: 1.45, color: JOURNAL_COLORS.nightMuted }),
  ];
}

// Two more points, side by side.
export const WKND_JOURNAL_TWO_CARDS_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "Two Cards",
  category: "journal",
  slide: {
    id: `layout-${ID}`,
    background: JOURNAL_COLORS.night,
    darkMode: true,
    elements: [
      ...createJournalFrame(ID, { tone: "night", section: { text: "( Proposal )", auto: true }, pageNumber: true, source: "( Source of the points )" }),
      createJournalAnswer(ID),
      ...createJournalKicker(ID, { x: 64, y: 128, text: "ALSO ON OUR LIST", color: JOURNAL_COLORS.nightText, markColor: JOURNAL_COLORS.yellow }),
      createJournalText({ id: `${ID}-title`, text: "Two more things\nwe've already planned for.", x: 61, y: 168, width: 1200, height: 150, fontSize: 64, lineHeight: 1.05, letterSpacing: -2.29, color: JOURNAL_COLORS.nightText }),
      ...CARDS.flatMap(card),
    ],
  },
};
