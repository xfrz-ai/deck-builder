import { createJournalFrame, createJournalKicker, createJournalRule, createJournalShape, createJournalText } from "@/lib/layouts/journal-frame";
import { JOURNAL_COLORS } from "@/lib/layouts/journal-tokens";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import type { SlideElement } from "@/types/presentation";

const ID = "wknd-journal-tiles-intro";
// From the demo (s02): the client's goals as up to four tiles, then the
// journals of this proposal in a row, like the opener's topics. Fewer tiles
// or journals spread over the same width.
const LEFT = 64;
const RIGHT = 1856;
const TILE = { y: 370, height: 380, gap: 16, fill: "#E4E2DC", inset: 28 } as const;
const TILES = ["First goal\nin 3 words", "Second goal\nin 3 words", "Third goal\nin 3 words", "Fourth goal\nin 3 words"];
const TILE_WIDTH = (RIGHT - LEFT - (TILES.length - 1) * TILE.gap) / TILES.length;
const LIST = { right: 1836, gap: 20, ruleY: 836 } as const;
const JOURNALS = ["Where you stand", "Our recommendation", "Things to know", "How it runs", "Next"];
const LIST_STEP = (LIST.right - LEFT + LIST.gap) / JOURNALS.length;

function tile(text: string, index: number): SlideElement[] {
  const id = `${ID}-tile-${index + 1}`;
  const x = Math.round(LEFT + index * (TILE_WIDTH + TILE.gap));
  const width = Math.round(TILE_WIDTH);
  return [
    createJournalShape(`${id}-card`, { x, y: TILE.y, width, height: TILE.height }, { fill: TILE.fill, cornerRadius: 6 }),
    createJournalText({ id: `${id}-number`, text: String(index + 1).padStart(2, "0"), x: x + TILE.inset, y: 396, width: 100, height: 24, fontSize: 18, fontWeight: 500, lineHeight: 1, color: JOURNAL_COLORS.paperText }),
    createJournalText({ id: `${id}-text`, text, x: x + TILE.inset, y: 600, width: width - 2 * TILE.inset, height: 130, fontSize: 46, lineHeight: 1.08, letterSpacing: -1.5, color: JOURNAL_COLORS.paperText }),
  ];
}

function journal(text: string, index: number): SlideElement[] {
  const id = `${ID}-journal-${index + 1}`;
  const x = Math.round(LEFT + index * LIST_STEP);
  const width = Math.round(LIST_STEP - LIST.gap);
  return [
    createJournalRule(`${id}-rule`, { x, y: LIST.ruleY, width, height: 1 }, JOURNAL_COLORS.paperHairline),
    createJournalText({ id: `${id}-number`, text: String(index + 1).padStart(2, "0"), x, y: 856, width: 60, height: 22, fontSize: 15, fontWeight: 600, lineHeight: 1, color: JOURNAL_COLORS.blue }),
    createJournalText({ id: `${id}-label`, text, x, y: 884, width: width - 20, height: 60, fontSize: 21, lineHeight: 1.25, color: JOURNAL_COLORS.paperText }),
  ];
}

// "What we heard": what the client told us, their goals in tiles, and the
// journals this proposal has, before the first opener.
export const WKND_JOURNAL_TILES_INTRO_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "What We Heard",
  category: "journal",
  slide: {
    id: `layout-${ID}`,
    background: JOURNAL_COLORS.paper,
    darkMode: false,
    elements: [
      ...createJournalFrame(ID, { tone: "paper", section: { text: "( Proposal )", auto: true }, pageNumber: true }),
      ...createJournalKicker(ID, { x: 64, y: 128, text: "WHAT WE HEARD", color: JOURNAL_COLORS.paperText, markColor: JOURNAL_COLORS.link }),
      createJournalText({
        id: `${ID}-title`,
        text: "One sentence on what the client told us.\nA second on what the project must protect.",
        x: 62,
        y: 168,
        width: 1500,
        height: 124,
        fontSize: 52,
        lineHeight: 1.05,
        letterSpacing: -1.86,
        color: JOURNAL_COLORS.paperText,
      }),
      createJournalText({ id: `${ID}-tiles-label`, text: "YOUR GOALS", x: 64, y: 340, width: 400, height: 22, fontSize: 14, fontWeight: 600, lineHeight: 1, letterSpacing: 1.4, color: JOURNAL_COLORS.paperFrame }),
      ...TILES.flatMap(tile),
      createJournalText({ id: `${ID}-list-label`, text: "IN THIS PROPOSAL", x: 64, y: 800, width: 800, height: 22, fontSize: 14, fontWeight: 600, lineHeight: 1, letterSpacing: 1.4, color: JOURNAL_COLORS.paperFrame }),
      ...JOURNALS.flatMap(journal),
    ],
  },
};
