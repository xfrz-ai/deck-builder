import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import { createJournalAnswer, createJournalFrame, createJournalKicker, createJournalShape, createJournalText } from "@/lib/layouts/journal-frame";
import { JOURNAL_COLORS } from "@/lib/layouts/journal-tokens";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import { arrangeJournalHeader } from "@/lib/layouts/wknd-journal-content-layout";
import type { ImageElement, ShapeElement, SlideElement, TextElement } from "@/types/presentation";

const ID = "wknd-journal-stats-shot";
// From the demo (s06): a finding with two or three numbers in outlined
// capsules on the left, a phone screen running off the right edge. The frame
// ends where the picture starts.
const FRAME_RIGHT = 1096;
const LEFT = 64;
// Measured on the demo: about 76 px each side of the number, 80 each side of
// the label.
const CAPSULE = { y: 650, height: 250, gap: 24, minWidth: 250, padding: 76, labelPadding: 80, labelInset: 24 } as const;
const VALUE = { size: 124, weight: 300, spacing: -4.13 } as const;
const LABEL = { size: 13, weight: 600, spacing: 1.4 } as const;
const STATS = [
  { value: "42", label: "MEASURED NUMBER / 100", width: 356 },
  { value: "72", label: "SECOND NUMBER", width: 288 },
  { value: "60+", label: "THIRD · HEALTHY: 30", width: 340 },
];
export const JOURNAL_STATS_MAX = STATS.length;

function stat({ label, value, width }: (typeof STATS)[number], index: number): SlideElement[] {
  const id = `${ID}-stat-${index + 1}`;
  const x = LEFT + STATS.slice(0, index).reduce((sum, item) => sum + item.width + CAPSULE.gap, 0);
  const color = index === 0 ? JOURNAL_COLORS.yellow : JOURNAL_COLORS.nightText;
  return [
    createJournalShape(`${id}-capsule`, { x, y: CAPSULE.y, width, height: CAPSULE.height }, { stroke: color, strokeWidth: 1.5, cornerRadius: CAPSULE.height / 2 }),
    createJournalText({ id: `${id}-value`, text: value, x, y: 698, width, height: 130, fontSize: VALUE.size, fontWeight: VALUE.weight, lineHeight: 1, letterSpacing: VALUE.spacing, align: "center", color }),
    createJournalText({ id: `${id}-label`, text: label, x: x + CAPSULE.labelInset, y: 838, width: width - 2 * CAPSULE.labelInset, height: 22, fontSize: LABEL.size, fontWeight: LABEL.weight, lineHeight: 1, letterSpacing: LABEL.spacing, align: "center", color: JOURNAL_COLORS.nightText }),
  ];
}

const shot: ImageElement = {
  id: `${ID}-shot`,
  type: "image",
  x: 1160,
  y: 0,
  width: 760,
  height: 1080,
  rotation: 0,
  opacity: 1,
  locked: false,
  visible: true,
  src: "/assets/journal/stats-shot.jpg",
  originalWidth: 1520,
  originalHeight: 2160,
  cornerRadius: 0,
  fit: "cover",
};

// A finding told with its numbers, next to the screen they come from.
export const WKND_JOURNAL_STATS_SHOT_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "Numbers + Screen",
  category: "journal",
  slide: {
    id: `layout-${ID}`,
    background: JOURNAL_COLORS.night,
    darkMode: true,
    elements: [
      shot,
      ...createJournalFrame(ID, { tone: "night", section: { text: "( Proposal )", auto: true }, pageNumber: true, source: "( Source of the numbers )", right: FRAME_RIGHT }),
      { ...createJournalAnswer(ID), width: FRAME_RIGHT - LEFT },
      ...createJournalKicker(ID, { x: 64, y: 146, text: "FINDING 01", color: JOURNAL_COLORS.nightText, markColor: JOURNAL_COLORS.orange }),
      createJournalText({ id: `${ID}-title`, text: "The finding,\nsaid plainly.", x: 60, y: 192, width: 1000, height: 210, fontSize: 92, lineHeight: 1.05, letterSpacing: -3, color: JOURNAL_COLORS.nightText }),
      createJournalText({ id: `${ID}-text`, text: "Two sentences on why the numbers matter. Capsule numbers only when they were measured or given by the client.", x: 64, y: 428, width: 660, height: 160, fontSize: 23, lineHeight: 1.45, color: JOURNAL_COLORS.nightMuted }),
      ...STATS.flatMap(stat),
    ],
  },
};

// Each capsule as wide as its number or label needs, side by side from the
// left; the highlighted one (the number to look at) in yellow.
export function arrangeJournalStatsShot(context: StaticArrangeContext) {
  arrangeJournalHeader(context);
  const { choices, content, elements, error, has, id, measure } = context;
  const count = Array.isArray(content.stats) ? content.stats.length : JOURNAL_STATS_MAX;
  const highlight = Number(choices.highlight ?? 1);
  if (highlight > count) error("highlight", `There are ${count} numbers, so highlight is 0–${count}.`);
  let x = LEFT;
  for (let index = 0; index < count; index++) {
    const prefix = `stat-${index + 1}`;
    const capsule = elements.get(id(`${prefix}-capsule`)) as ShapeElement | undefined;
    const value = elements.get(id(`${prefix}-value`)) as TextElement | undefined;
    const label = elements.get(id(`${prefix}-label`)) as TextElement | undefined;
    if (!capsule || !value) continue;
    const labelWidth = label && has(`${prefix}-label`) ? measure(label.text, LABEL.size, LABEL.weight, LABEL.spacing) + 2 * CAPSULE.labelPadding : 0;
    const width = Math.ceil(Math.max(CAPSULE.minWidth, measure(value.text, VALUE.size, VALUE.weight, VALUE.spacing) + 2 * CAPSULE.padding, labelWidth));
    const color = index + 1 === highlight ? JOURNAL_COLORS.yellow : JOURNAL_COLORS.nightText;
    elements.set(capsule.id, { ...capsule, x, width, stroke: color });
    elements.set(value.id, { ...value, x, width, color });
    if (label) elements.set(label.id, { ...label, x: x + CAPSULE.labelInset, width: width - 2 * CAPSULE.labelInset });
    x += width + CAPSULE.gap;
  }
  if (x - CAPSULE.gap > FRAME_RIGHT) error("stats", `The capsules need ${Math.round(x - CAPSULE.gap - LEFT)} px and the left side has ${FRAME_RIGHT - LEFT}. Use shorter numbers or labels, or two numbers.`);
}
