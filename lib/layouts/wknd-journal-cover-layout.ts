import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import { createJournalFrame, createJournalGlow, createJournalRule, createJournalText, wrapJournalSource } from "@/lib/layouts/journal-frame";
import { JOURNAL_COLORS } from "@/lib/layouts/journal-tokens";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import type { TextElement } from "@/types/presentation";

const ID = "wknd-journal-cover";
// Positions from the journal demo deck.
const META = [
  { x: 64, label: "PREPARED FOR", value: "Client Name" },
  { x: 484, label: "PREPARED BY", value: "Weekend" },
  { x: 904, label: "DATE", value: "[Date]" },
];
const META_RULE_WIDTH = 396;
const META_TEXT_WIDTH = 380;

// WKND Journal opening slide: a huge two-line title over a blue glow, a
// one-line promise and up to three facts.
export const WKND_JOURNAL_COVER_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "Journal Cover",
  category: "journal",
  slide: {
    id: `layout-${ID}`,
    background: JOURNAL_COLORS.night,
    darkMode: true,
    elements: [
      createJournalGlow(`${ID}-glow`, "/assets/journal/cover-glow-blue.jpg"),
      ...createJournalFrame(ID, {
        tone: "night",
        section: { text: "( Website proposal )", auto: false },
        pageNumber: false,
      }),
      createJournalText({
        id: `${ID}-title`,
        text: "Client Name,\nonline.",
        x: 56,
        y: 300,
        width: 1500,
        height: 340,
        fontSize: 160,
        lineHeight: 1.02,
        letterSpacing: -6.5,
        color: JOURNAL_COLORS.nightText,
      }),
      createJournalText({
        id: `${ID}-subtitle`,
        text: "A one-line promise of what the project delivers.",
        x: 64,
        y: 660,
        width: 1000,
        height: 44,
        fontSize: 32,
        color: JOURNAL_COLORS.nightMuted,
      }),
      ...META.flatMap((item, index) => {
        const prefix = `${ID}-meta-${index + 1}`;
        return [
          createJournalRule(`${prefix}-rule`, { x: item.x, y: 846, width: META_RULE_WIDTH, height: 1 }, JOURNAL_COLORS.nightRule),
          createJournalText({
            id: `${prefix}-label`,
            text: item.label,
            x: item.x,
            y: 870,
            width: META_TEXT_WIDTH,
            height: 22,
            fontSize: 14,
            fontWeight: 600,
            lineHeight: 1,
            letterSpacing: 1.4,
            color: JOURNAL_COLORS.nightFrame,
          }),
          createJournalText({
            id: `${prefix}-value`,
            text: item.value,
            x: item.x,
            y: 902,
            width: META_TEXT_WIDTH,
            height: 40,
            fontSize: 26,
            color: JOURNAL_COLORS.nightText,
          }),
        ];
      }),
    ],
  },
};

// The label at the top right is written in parentheses, like every frame label.
export function arrangeJournalCover({ elements, has, id }: StaticArrangeContext) {
  if (!has("section")) return;
  const label = elements.get(id("section")) as TextElement;
  elements.set(label.id, { ...label, text: wrapJournalSource(label.text) });
}
