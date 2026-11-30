import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import { createJournalAnswer, createJournalFrame, createJournalKicker, createJournalRule, createJournalText } from "@/lib/layouts/journal-frame";
import { JOURNAL_COLORS } from "@/lib/layouts/journal-tokens";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import { arrangeJournalHeader } from "@/lib/layouts/wknd-journal-content-layout";
import { componentTextFits } from "@/lib/text/component-text";
import type { ShapeElement, SlideElement, TextElement } from "@/types/presentation";

const ID = "wknd-journal-two-checklists";
// From the demo (s19): two lists side by side whose rows carry one of two
// legend colors (orange, then blue), the legend at the top right, and an
// optional note under the shorter list.
const LISTS = { left: 64, right: 1076, width: 780, firstRule: 430, step: 82 } as const;
const LEGEND = { y: 136, end: 1856, gap: 40, square: 12, labelGap: 22 } as const;
const LEGEND_LABEL = { size: 14, weight: 600, spacing: 1.4 } as const;
export const JOURNAL_CHECKLIST_COLORS = [JOURNAL_COLORS.orange, JOURNAL_COLORS.link] as const;
export const JOURNAL_CHECKLIST_MAX_ROWS = 6;
const NOTE = { gap: 26, height: 160, bottom: 960 } as const;
const LEFT_ROWS = ["Update every add-on", "Test that nothing broke", "Re-check speed", "Renew licences", "Write content", "Check the reports"];
const RIGHT_ROWS = ["Write content", "Tune titles", "Check the reports"];

type Side = "left" | "right";

function row(side: Side, text: string, index: number, color: string): SlideElement[] {
  const id = `${ID}-${side}-${index + 1}`;
  const x = LISTS[side];
  const top = LISTS.firstRule + index * LISTS.step;
  return [
    createJournalRule(`${id}-rule`, { x, y: top, width: LISTS.width, height: 1 }, JOURNAL_COLORS.nightHairline),
    createJournalRule(`${id}-square`, { x, y: top + 34, width: 12, height: 12 }, color),
    createJournalText({ id: `${id}-text`, text, x: x + 32, y: top + 22, width: LISTS.width - 40, height: 40, fontSize: 28, lineHeight: 1.2, letterSpacing: -0.5, color: JOURNAL_COLORS.nightText }),
  ];
}

const noteY = (rows: number) => LISTS.firstRule + rows * LISTS.step + NOTE.gap;

// Two lists compared row by row, such as the monthly work under each option.
export const WKND_JOURNAL_TWO_CHECKLISTS_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "Two Checklists",
  category: "journal",
  slide: {
    id: `layout-${ID}`,
    background: JOURNAL_COLORS.night,
    darkMode: true,
    elements: [
      ...createJournalFrame(ID, { tone: "night", section: { text: "( Proposal )", auto: true }, pageNumber: true, source: "( Source of the lists )" }),
      createJournalAnswer(ID),
      ...createJournalKicker(ID, { x: 64, y: 128, text: "EVERY MONTH", color: JOURNAL_COLORS.nightText, markColor: JOURNAL_COLORS.link }),
      createJournalText({ id: `${ID}-title`, text: "With Option B, the team's time\ngoes to content, not upkeep.", x: 62, y: 168, width: 1400, height: 133, fontSize: 56, lineHeight: 1.05, letterSpacing: -2, color: JOURNAL_COLORS.nightText }),
      createJournalRule(`${ID}-first-square`, { x: 1500, y: 140, width: LEGEND.square, height: LEGEND.square }, JOURNAL_CHECKLIST_COLORS[0]),
      createJournalText({ id: `${ID}-first-label`, text: "UPKEEP", x: 1522, y: LEGEND.y, width: 150, height: 22, fontSize: LEGEND_LABEL.size, fontWeight: LEGEND_LABEL.weight, lineHeight: 1, letterSpacing: LEGEND_LABEL.spacing, color: JOURNAL_COLORS.nightFrame }),
      createJournalRule(`${ID}-second-square`, { x: 1660, y: 140, width: LEGEND.square, height: LEGEND.square }, JOURNAL_CHECKLIST_COLORS[1]),
      createJournalText({ id: `${ID}-second-label`, text: "CONTENT", x: 1682, y: LEGEND.y, width: 150, height: 22, fontSize: LEGEND_LABEL.size, fontWeight: LEGEND_LABEL.weight, lineHeight: 1, letterSpacing: LEGEND_LABEL.spacing, color: JOURNAL_COLORS.nightFrame }),
      createJournalText({ id: `${ID}-left-name`, text: "OPTION A", x: LISTS.left, y: 390, width: 600, height: 22, fontSize: 14, fontWeight: 600, lineHeight: 1, letterSpacing: 1.4, color: JOURNAL_COLORS.nightFrame }),
      createJournalText({ id: `${ID}-right-name`, text: "OPTION B", x: LISTS.right, y: 390, width: 600, height: 22, fontSize: 14, fontWeight: 600, lineHeight: 1, letterSpacing: 1.4, color: JOURNAL_COLORS.nightFrame }),
      ...LEFT_ROWS.flatMap((text, index) => row("left", text, index, JOURNAL_CHECKLIST_COLORS[index < 4 ? 0 : 1])),
      ...Array.from({ length: JOURNAL_CHECKLIST_MAX_ROWS }, (_, index) => row("right", RIGHT_ROWS[index] ?? "", index, JOURNAL_CHECKLIST_COLORS[1])).flatMap((elements, index) => (index < RIGHT_ROWS.length ? elements : elements.map((element) => ({ ...element, visible: false })))),
      createJournalText({ id: `${ID}-note`, text: "Optional note under the shorter list.", x: LISTS.right, y: noteY(RIGHT_ROWS.length), width: 700, height: NOTE.height, fontSize: 21, lineHeight: 1.45, color: JOURNAL_COLORS.nightMuted }),
    ],
  },
};

// Colors each list's rows (the first `leftFirst` / `rightFirst` take the
// first legend color), right-aligns the legend to its labels, and puts the
// note under the shorter list.
export function arrangeJournalTwoChecklists(context: StaticArrangeContext) {
  arrangeJournalHeader(context);
  const { choices, content, elements, error, has, id, measure } = context;
  const counts = { left: 0, right: 0 };
  for (const side of ["left", "right"] as const) {
    const rows = Array.isArray(content[side]) ? content[side].length : 0;
    counts[side] = rows;
    const first = Number(choices[`${side}First`] ?? (side === "left" ? JOURNAL_CHECKLIST_MAX_ROWS : 0));
    for (let index = 0; index < rows; index++) {
      for (const suffix of ["rule", "square", "text"]) {
        const element = elements.get(id(`${side}-${index + 1}-${suffix}`));
        if (!element) continue;
        elements.set(element.id, { ...element, visible: true, ...(suffix === "square" ? { fill: JOURNAL_CHECKLIST_COLORS[index < first ? 0 : 1] } : {}) } as SlideElement);
      }
    }
  }

  // The legend ends at the frame's right edge; the second entry is last.
  let end: number = LEGEND.end;
  for (const key of ["second", "first"] as const) {
    if (!has(`${key}-label`)) continue;
    const label = elements.get(id(`${key}-label`)) as TextElement;
    const square = elements.get(id(`${key}-square`)) as ShapeElement;
    // Spaced capitals measure short, so the box gets room to spare.
    const width = Math.ceil(measure(label.text, LEGEND_LABEL.size, LEGEND_LABEL.weight, LEGEND_LABEL.spacing) * 1.2) + 12;
    const labelX = end - width;
    elements.set(label.id, { ...label, x: labelX, width });
    elements.set(square.id, { ...square, x: labelX - LEGEND.labelGap });
    end = labelX - LEGEND.labelGap - LEGEND.gap;
  }

  if (has("note")) {
    const side: Side = counts.right <= counts.left ? "right" : "left";
    const note = elements.get(id("note")) as TextElement;
    const y = noteY(counts[side]);
    const placed = { ...note, x: LISTS[side], y, height: Math.max(0, Math.min(NOTE.height, NOTE.bottom - y)) };
    if (!componentTextFits(placed, measure)) error("note", `The note doesn't fit under the shorter list (${counts[side]} rows): shorten it, use fewer rows there, or leave the note out.`);
    elements.set(note.id, placed);
  }
}
