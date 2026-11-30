import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import { arrowJournalLine, createJournalAnswer, createJournalFrame, createJournalKicker, createJournalText, wrapJournalSource } from "@/lib/layouts/journal-frame";
import { JOURNAL_COLORS } from "@/lib/layouts/journal-tokens";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import type { ShapeElement, TextElement } from "@/types/presentation";

const ID = "wknd-journal-content";
// A kicker square's own colors, for a slide that doesn't take its journal's
// accent.
export const JOURNAL_ACCENT_FILLS = { orange: JOURNAL_COLORS.orange, blue: JOURNAL_COLORS.link, yellow: JOURNAL_COLORS.yellow } as const;

// WKND Journal's plain slide: kicker and a big two-line claim at the top (the
// statement header of the recommendation), the explanation at the bottom left
// resting on the frame's lower rule. Not in the demo; composed from its parts.
export const WKND_JOURNAL_CONTENT_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "Journal Content",
  category: "journal",
  slide: {
    id: `layout-${ID}`,
    background: JOURNAL_COLORS.night,
    darkMode: true,
    elements: [
      ...createJournalFrame(ID, {
        tone: "night",
        section: { text: "( Proposal )", auto: true },
        pageNumber: true,
        source: "( Source of the facts )",
      }),
      createJournalAnswer(ID),
      ...createJournalKicker(ID, { x: 64, y: 128, text: "WHAT WE HEARD", color: JOURNAL_COLORS.nightText, markColor: JOURNAL_COLORS.orange }),
      createJournalText({
        id: `${ID}-title`,
        text: "One claim per slide,\nand what it means.",
        x: 60,
        y: 168,
        width: 1600,
        height: 194,
        fontSize: 92,
        lineHeight: 1.05,
        letterSpacing: -3.29,
        color: JOURNAL_COLORS.nightText,
      }),
      createJournalText({
        id: `${ID}-body`,
        text: "Two or three plain sentences that back the claim up: what we saw, and why it matters to the client.",
        x: 64,
        y: 640,
        width: 900,
        height: 300,
        fontSize: 26,
        lineHeight: 1.45,
        verticalAlign: "bottom",
        color: JOURNAL_COLORS.nightMuted,
      }),
    ],
  },
};

// Shared by the Journal layouts with a kicker, a source line or an answer
// line. A kicker square with a color of its own no longer follows the
// journal's accent.
export function arrangeJournalHeader({ choices, elements, error, has, id }: StaticArrangeContext) {
  const accent = choices.accent as keyof typeof JOURNAL_ACCENT_FILLS | "journal" | undefined;
  const mark = elements.get(id("kicker-mark")) as ShapeElement | undefined;
  if (accent && accent !== "journal" && mark) {
    const own: ShapeElement = { ...mark, fill: JOURNAL_ACCENT_FILLS[accent], stroke: "transparent" };
    delete own.journalSlot;
    elements.set(mark.id, own);
  }
  if (has("source")) {
    const source = elements.get(id("source")) as TextElement;
    elements.set(source.id, { ...source, text: wrapJournalSource(source.text) });
  }
  if (has("closing")) {
    if (has("source")) error("closing", "A slide ends with a source line or with the journal's answer line, not both: they share the bottom left. Leave out `source` here, or move the answer to the journal's last slide.");
    const closing = elements.get(id("closing")) as TextElement;
    elements.set(closing.id, { ...closing, text: arrowJournalLine(closing.text) });
  }
}
