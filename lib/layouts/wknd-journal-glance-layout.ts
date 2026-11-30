import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import { createJournalAnswer, createJournalFrame, createJournalKicker, createJournalRule, createJournalText } from "@/lib/layouts/journal-frame";
import { JOURNAL_COLORS } from "@/lib/layouts/journal-tokens";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import { arrangeJournalHeader } from "@/lib/layouts/wknd-journal-content-layout";
import type { SlideElement } from "@/types/presentation";

const ID = "wknd-journal-glance";
// From the demo (s11): a numbered what / how list of up to five rows; the
// numbers and the How heading are blue. A rule above each row, and one under
// the last.
const ROWS = ["First piece of work", "Second piece of work", "Third piece of work", "Fourth piece of work", "Fifth piece of work"];
export const JOURNAL_GLANCE_MAX_ROWS = ROWS.length;
const ROW_STEP = 112;
const FIRST_RULE = 390;
const rule = (id: string, y: number) => createJournalRule(id, { x: 64, y, width: 1792, height: 1 }, JOURNAL_COLORS.paperHairline);

function row(what: string, index: number): SlideElement[] {
  const id = `${ID}-row-${index + 1}`;
  const top = index * ROW_STEP;
  return [
    rule(`${id}-rule`, FIRST_RULE + top),
    createJournalText({ id: `${id}-number`, text: String(index + 1).padStart(2, "0"), x: 64, y: 418 + top, width: 60, height: 24, fontSize: 18, fontWeight: 600, lineHeight: 1, color: JOURNAL_COLORS.blue }),
    createJournalText({ id: `${id}-what`, text: what, x: 160, y: 410 + top, width: 780, height: 82, fontSize: 32, lineHeight: 1.15, letterSpacing: -0.8, color: JOURNAL_COLORS.paperText }),
    createJournalText({ id: `${id}-how`, text: "How we do it, in one sentence.", x: 1000, y: 414 + top, width: 820, height: 82, fontSize: 21, lineHeight: 1.4, color: JOURNAL_COLORS.paperMuted }),
  ];
}

// "At a glance": everything we'll do on one page, what and how.
export const WKND_JOURNAL_GLANCE_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "At a Glance",
  category: "journal",
  slide: {
    id: `layout-${ID}`,
    background: JOURNAL_COLORS.paper,
    darkMode: false,
    elements: [
      ...createJournalFrame(ID, { tone: "paper", section: { text: "( Proposal )", auto: true }, pageNumber: true, source: "( Source of the plan )" }),
      createJournalAnswer(ID),
      ...createJournalKicker(ID, { x: 64, y: 128, text: "AT A GLANCE", color: JOURNAL_COLORS.paperText, markColor: JOURNAL_COLORS.link }),
      createJournalText({ id: `${ID}-title`, text: "Everything we'll do,\non one page.", x: 61, y: 168, width: 1200, height: 150, fontSize: 64, lineHeight: 1.05, letterSpacing: -2.29, color: JOURNAL_COLORS.paperText }),
      createJournalText({ id: `${ID}-what-label`, text: "WHAT", x: 160, y: 356, width: 400, height: 22, fontSize: 14, fontWeight: 600, lineHeight: 1, letterSpacing: 1.4, color: JOURNAL_COLORS.paperFrame }),
      createJournalText({ id: `${ID}-how-label`, text: "HOW", x: 1000, y: 356, width: 400, height: 22, fontSize: 14, fontWeight: 600, lineHeight: 1, letterSpacing: 1.4, color: JOURNAL_COLORS.blue }),
      ...ROWS.flatMap(row),
      rule(`${ID}-end-rule`, FIRST_RULE + ROWS.length * ROW_STEP),
    ],
  },
};

// The closing rule goes under the last row.
export function arrangeJournalGlance(context: StaticArrangeContext) {
  arrangeJournalHeader(context);
  const { content, elements, id } = context;
  const rows = Array.isArray(content.rows) ? content.rows.length : JOURNAL_GLANCE_MAX_ROWS;
  const end = elements.get(id("end-rule"));
  if (end) elements.set(end.id, { ...end, y: FIRST_RULE + rows * ROW_STEP });
}
