import { createJournalAnswer, createJournalFrame, createJournalKicker, createJournalRule, createJournalShape, createJournalText } from "@/lib/layouts/journal-frame";
import { JOURNAL_COLORS } from "@/lib/layouts/journal-tokens";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import type { SlideElement } from "@/types/presentation";

const ID = "wknd-journal-stacked-rows";
// From the demo (s04, s05): the claim on the left, optionally over a dashed
// slot for a screenshot the user adds; three big words on the right, each
// with a small note.
const ROWS = [
  { word: "Place one", note: "What\nhappens here" },
  { word: "Place two", note: "What\nhappens here" },
  { word: "Place three", note: "What\nhappens here" },
];
const ROW_STEP = 220;
const SLOT = { x: 64, y: 560, width: 820, height: 380 } as const;

function row({ note, word }: (typeof ROWS)[number], index: number): SlideElement[] {
  const id = `${ID}-row-${index + 1}`;
  const top = index * ROW_STEP;
  return [
    createJournalText({ id: `${id}-word`, text: word, x: 1000, y: 300 + top, width: 560, height: 120, fontSize: 80, fontWeight: 300, lineHeight: 1, letterSpacing: -3, color: JOURNAL_COLORS.paperText }),
    createJournalText({ id: `${id}-note`, text: note, x: 1620, y: 314 + top, width: 236, height: 70, fontSize: 21, lineHeight: 1.3, color: JOURNAL_COLORS.paperMuted }),
    createJournalRule(`${id}-rule`, { x: 1000, y: 450 + top, width: 856, height: 1 }, JOURNAL_COLORS.paperHairline),
  ];
}

// Three places, parts or moments that share one pattern, next to the claim.
export const WKND_JOURNAL_STACKED_ROWS_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "Stacked Rows",
  category: "journal",
  slide: {
    id: `layout-${ID}`,
    background: JOURNAL_COLORS.paper,
    darkMode: false,
    elements: [
      ...createJournalFrame(ID, { tone: "paper", section: { text: "( Proposal )", auto: true }, pageNumber: true, source: "( Source of the claim )" }),
      createJournalAnswer(ID),
      ...createJournalKicker(ID, { x: 64, y: 128, text: "WHAT ALREADY WORKS", color: JOURNAL_COLORS.paperText, markColor: JOURNAL_COLORS.orange }),
      createJournalText({ id: `${ID}-title`, text: "One thing that\nalready works.", x: 61, y: 168, width: 900, height: 185, fontSize: 80, lineHeight: 1.05, letterSpacing: -2.86, color: JOURNAL_COLORS.paperText }),
      createJournalText({ id: `${ID}-text`, text: "Why it matters and what the project has to keep, in two plain sentences.", x: 64, y: 380, width: 700, height: 160, fontSize: 23, lineHeight: 1.45, color: JOURNAL_COLORS.paperMuted }),
      createJournalShape(`${ID}-slot-outline`, SLOT, { stroke: JOURNAL_COLORS.paperCrosshair, strokeWidth: 1.3, cornerRadius: 8, dashed: true }),
      createJournalText({ id: `${ID}-slot-label`, text: "SCREENSHOT TO COME", x: SLOT.x, y: 726, width: SLOT.width, height: 22, fontSize: 14, fontWeight: 600, lineHeight: 1, letterSpacing: 1.4, align: "center", color: JOURNAL_COLORS.blue }),
      createJournalText({ id: `${ID}-slot-text`, text: "A real screen of what works", x: SLOT.x, y: 758, width: SLOT.width, height: 30, fontSize: 20, lineHeight: 1, align: "center", color: JOURNAL_COLORS.paperMuted }),
      ...ROWS.flatMap(row),
    ],
  },
};
