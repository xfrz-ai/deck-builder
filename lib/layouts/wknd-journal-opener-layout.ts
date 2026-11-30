import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import { createJournalFrame, createJournalGlow, createJournalRule, createJournalText } from "@/lib/layouts/journal-frame";
import { JOURNAL_COLORS, JOURNAL_GLOWS, type JournalGlow } from "@/lib/layouts/journal-tokens";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import { componentTextFits } from "@/lib/text/component-text";
import { type ImageElement, PRESENTATION_WIDTH, type TextElement } from "@/types/presentation";

const ID = "wknd-journal-opener";
// Five topics across the frame (the demo's longest contents row); fewer
// spread over the same width.
const TOPICS = ["What works", "Finding 1", "Finding 2", "What it means", "Next"];
const TOPICS_LEFT = 64;
const TOPICS_RIGHT = 1832;
const TOPIC_GAP = 24;
const TOPIC_STEP = (TOPICS_RIGHT - TOPICS_LEFT + TOPIC_GAP) / TOPICS.length;
const TOPIC_RULE_WIDTH = Math.round(TOPIC_STEP - TOPIC_GAP);
const TOPIC_TEXT_WIDTH = TOPIC_RULE_WIDTH - 16;
// The big chapter number sits behind the title, measured from the demo's
// render: Inter bold, in a dim shade of the glow that lets it show through.
const NUMBER_SIZE = 620;
const NUMBER_OPACITY = 0.22;
// The demo sets the two digits tighter. Konva adds the spacing after every
// character and centres the result, so the box is narrowed by twice the
// spacing to keep the first digit where the demo has it.
const NUMBER_SPACING = -34;
const NUMBER_BOX_WIDTH = PRESENTATION_WIDTH + 2 * NUMBER_SPACING;
// The title box grows upward, so a two-line title keeps its last line where
// the demo's one-line title sits (y 300).
const TITLE_SIZE = 176;
const TITLE_LINE_HEIGHT = 1.02;
const TITLE_BOTTOM = 300 + TITLE_SIZE * TITLE_LINE_HEIGHT;
// Rounded up: Konva drops a line that doesn't fully fit the box.
const TITLE_HEIGHT = Math.ceil(2 * TITLE_SIZE * TITLE_LINE_HEIGHT);
// A title that takes two lines is set smaller and higher, as in the demo.
const TWO_LINE_TITLE = { fontSize: 140, letterSpacing: -5.6, y: 210, height: 306, questionY: 536 } as const;

// WKND Journal chapter opener: the journal's title and the client question
// it answers over a glow in the journal's accent, with its topics along the
// bottom. The big number and the "( Journal 01 / 05 )" label are filled from
// its place in the deck.
export const WKND_JOURNAL_OPENER_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "Journal Opener",
  category: "journal",
  slide: {
    id: `layout-${ID}`,
    background: JOURNAL_COLORS.night,
    darkMode: true,
    elements: [
      createJournalGlow(`${ID}-glow`, JOURNAL_GLOWS.orange.src),
      createJournalText({
        id: `${ID}-number`,
        text: "01",
        x: 0,
        y: 254,
        width: NUMBER_BOX_WIDTH,
        height: NUMBER_SIZE,
        fontSize: NUMBER_SIZE,
        fontWeight: 700,
        lineHeight: 1,
        letterSpacing: NUMBER_SPACING,
        align: "center",
        color: JOURNAL_GLOWS.orange.number,
        opacity: NUMBER_OPACITY,
        locked: true,
        journalSlot: "chapter-number",
      }),
      ...createJournalFrame(ID, {
        tone: "night",
        section: { text: "( Journal 01 / 01 )", auto: true },
        pageNumber: true,
      }),
      createJournalText({
        id: `${ID}-title`,
        text: "Where you stand",
        x: 0,
        y: Math.round(TITLE_BOTTOM - TITLE_HEIGHT),
        width: PRESENTATION_WIDTH,
        height: TITLE_HEIGHT,
        fontSize: TITLE_SIZE,
        lineHeight: TITLE_LINE_HEIGHT,
        letterSpacing: -7.04,
        align: "center",
        verticalAlign: "bottom",
        color: JOURNAL_COLORS.nightText,
        journalSlot: "chapter-title",
      }),
      createJournalText({
        id: `${ID}-question`,
        text: "The question this journal answers?",
        x: 0,
        y: 520,
        width: PRESENTATION_WIDTH,
        height: 44,
        fontSize: 32,
        align: "center",
        color: JOURNAL_COLORS.nightMuted,
      }),
      ...TOPICS.flatMap((topic, index) => {
        const prefix = `${ID}-topic-${index + 1}`;
        const x = Math.round(TOPICS_LEFT + index * TOPIC_STEP);
        return [
          createJournalRule(`${prefix}-rule`, { x, y: 846, width: TOPIC_RULE_WIDTH, height: 1 }, JOURNAL_COLORS.nightRule),
          createJournalText({
            id: `${prefix}-number`,
            text: String(index + 1).padStart(2, "0"),
            x,
            y: 870,
            width: 80,
            height: 24,
            fontSize: 16,
            fontWeight: 600,
            lineHeight: 1,
            color: JOURNAL_COLORS.nightText,
          }),
          createJournalText({
            id: `${prefix}-label`,
            text: topic,
            x,
            y: 902,
            width: TOPIC_TEXT_WIDTH,
            height: 40,
            fontSize: 26,
            color: JOURNAL_COLORS.nightText,
          }),
        ];
      }),
    ],
  },
};

// The glow and its number in the journal's accent, and a two-line title set
// smaller (the template's box holds two lines at the one-line size, so a
// title that passed the fit check fits).
export function arrangeJournalOpener({ choices, elements, id, measure }: StaticArrangeContext) {
  const glow = JOURNAL_GLOWS[(choices.accent as JournalGlow | undefined) ?? "orange"];
  const image = elements.get(id("glow")) as ImageElement | undefined;
  if (image) elements.set(image.id, { ...image, src: glow.src });
  const number = elements.get(id("number")) as TextElement | undefined;
  if (number) elements.set(number.id, { ...number, color: glow.number });

  const title = elements.get(id("title")) as TextElement | undefined;
  if (!title) return;
  const oneLine = componentTextFits({ ...title, height: Math.ceil(TITLE_SIZE * TITLE_LINE_HEIGHT) }, measure, 1);
  if (oneLine) return;
  const { fontSize, height, letterSpacing, questionY, y } = TWO_LINE_TITLE;
  elements.set(title.id, { ...title, fontSize, letterSpacing, y, height, verticalAlign: "top" });
  const question = elements.get(id("question"));
  if (question) elements.set(question.id, { ...question, y: questionY });
}
