import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import { createJournalAnswer, createJournalFrame, createJournalKicker, createJournalShape, createJournalText } from "@/lib/layouts/journal-frame";
import { JOURNAL_COLORS } from "@/lib/layouts/journal-tokens";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import { arrangeJournalHeader } from "@/lib/layouts/wknd-journal-content-layout";
import type { ShapeElement, SlideElement, TextElement } from "@/types/presentation";

const ID = "wknd-journal-two-stacks";
// From the demo (s17): what each option is made of, as two stacks of pill
// layers standing on the same line. The first layer listed is the bottom
// one. The recommended base is filled blue and twice as tall; a layer whose
// label starts with "+" (such as "+ many more add-ons") is drawn faded.
const STACKS = { left: 64, right: 1036, width: 820, bottom: 940, top: 420 } as const;
const LAYER = { height: 72, baseHeight: 156, gap: 12 } as const;
const STYLE = {
  plain: { fill: "transparent", stroke: "#3A4058", text: JOURNAL_COLORS.nightText },
  faded: { fill: "transparent", stroke: "#4A5068", text: JOURNAL_COLORS.nightFrame },
  base: { fill: JOURNAL_COLORS.blue, stroke: JOURNAL_COLORS.link, text: JOURNAL_COLORS.nightText },
} as const;
export const JOURNAL_STACK_MAX_LAYERS = 6;
const LEFT_LAYERS = ["Hosting", "The platform", "Add-on one", "Add-on two", "Add-on three", "+ many more add-ons"];
const RIGHT_LAYERS = ["The platform: hosting, speed, basics", "Our theme", "1–2 add-ons", "", "", ""];

type Side = "left" | "right";

function layout(labels: readonly string[], base: boolean) {
  let bottom = STACKS.bottom;
  return labels.map((label, index) => {
    const isBase = base && index === 0;
    const height = isBase ? LAYER.baseHeight : LAYER.height;
    const y = bottom - height;
    bottom = y - LAYER.gap;
    const style = isBase ? STYLE.base : label.trim().startsWith("+") ? STYLE.faded : STYLE.plain;
    return { y, height, style, radius: height / 2 };
  });
}

function stack(side: Side, labels: readonly string[], base: boolean): SlideElement[] {
  const x = side === "left" ? STACKS.left : STACKS.right;
  const boxes = layout(labels, base);
  return labels.flatMap((label, index) => {
    const id = `${ID}-${side}-${index + 1}`;
    const { height, radius, style, y } = boxes[index];
    // Empty slots in the template draw nothing until they get a label.
    const visible = label !== "";
    return [
      createJournalShape(`${id}-pill`, { x, y, width: STACKS.width, height }, { fill: visible ? style.fill : "transparent", stroke: visible ? style.stroke : "transparent", strokeWidth: 1.3, cornerRadius: radius }),
      createJournalText({ id: `${id}-label`, text: label, x, y, width: STACKS.width, height, fontSize: 22, lineHeight: 1.2, align: "center", verticalAlign: "middle", color: style.text }),
    ];
  });
}

// Two options compared by what they are made of.
export const WKND_JOURNAL_TWO_STACKS_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "Two Stacks",
  category: "journal",
  slide: {
    id: `layout-${ID}`,
    background: JOURNAL_COLORS.night,
    darkMode: true,
    elements: [
      ...createJournalFrame(ID, { tone: "night", section: { text: "( Proposal )", auto: true }, pageNumber: true, source: "( Layers stack from the bottom; height = how much each layer carries )" }),
      createJournalAnswer(ID),
      ...createJournalKicker(ID, { x: 64, y: 128, text: "WHAT EACH IS MADE OF", color: JOURNAL_COLORS.nightText, markColor: JOURNAL_COLORS.link }),
      createJournalText({ id: `${ID}-title`, text: "Option A is added piece by piece.\nOption B has the basics built in.", x: 62, y: 168, width: 1400, height: 133, fontSize: 56, lineHeight: 1.05, letterSpacing: -2, color: JOURNAL_COLORS.nightText }),
      createJournalText({ id: `${ID}-left-name`, text: "OPTION A", x: STACKS.left, y: 380, width: STACKS.width, height: 22, fontSize: 14, fontWeight: 600, lineHeight: 1, letterSpacing: 1.4, color: JOURNAL_COLORS.nightFrame }),
      createJournalText({ id: `${ID}-right-name`, text: "OPTION B", x: STACKS.right, y: 380, width: STACKS.width, height: 22, fontSize: 14, fontWeight: 600, lineHeight: 1, letterSpacing: 1.4, color: JOURNAL_COLORS.nightFrame }),
      ...stack("left", LEFT_LAYERS, false),
      ...stack("right", RIGHT_LAYERS, true),
    ],
  },
};

// Stacks each side's layers from the bottom: the base side's first layer is
// the filled base, "+" layers are faded. Too many layers to fit is an error.
export function arrangeJournalTwoStacks(context: StaticArrangeContext) {
  arrangeJournalHeader(context);
  const { choices, content, elements, error, id } = context;
  for (const side of ["left", "right"] as const) {
    const list = content[side];
    if (!Array.isArray(list)) continue;
    const labels = list.map((_, index) => (elements.get(id(`${side}-${index + 1}-label`)) as TextElement | undefined)?.text ?? "");
    const boxes = layout(labels, choices.base === side);
    if (boxes.length && boxes[boxes.length - 1].y < STACKS.top) {
      error(side, `Too many layers to stack: ${choices.base === side ? "with the base, five fit" : "six fit"}.`);
      continue;
    }
    labels.forEach((_, index) => {
      const { height, radius, style, y } = boxes[index];
      const pill = elements.get(id(`${side}-${index + 1}-pill`)) as ShapeElement | undefined;
      const label = elements.get(id(`${side}-${index + 1}-label`)) as TextElement | undefined;
      if (pill) elements.set(pill.id, { ...pill, y, height, fill: style.fill, stroke: style.stroke, cornerRadius: radius });
      if (label) elements.set(label.id, { ...label, y, height, color: style.text });
    });
  }
}
