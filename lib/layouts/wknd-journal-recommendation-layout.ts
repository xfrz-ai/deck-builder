import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import { createJournalAnswer, createJournalFrame, createJournalKicker, createJournalRule, createJournalText } from "@/lib/layouts/journal-frame";
import { JOURNAL_COLORS } from "@/lib/layouts/journal-tokens";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import { arrangeJournalHeader } from "@/lib/layouts/wknd-journal-content-layout";
import { componentTextFits } from "@/lib/text/component-text";
import type { ImageElement, ShapeElement, SlideElement } from "@/types/presentation";

const ID = "wknd-journal-recommendation";
const ROWS = ["Goal one", "Goal two", "Goal three"];
export const JOURNAL_RECOMMENDATION_MAX_ROWS = ROWS.length;
const HEADER_Y = 450;
const FIRST_RULE_Y = 494;
const ROW_STEP = 150;
const PANEL_Y = 380;
const PANEL_HEIGHT = 580;
// Orange is always "today", blue always the recommended option.
const PANELS = {
  today: { x: 512, width: 564, src: "/assets/journal/panel-orange.jpg" },
  option: { x: 1100, width: 756, src: "/assets/journal/panel-blue.jpg" },
} as const;
const COLUMNS = {
  goal: { x: 64, ruleWidth: 424, textWidth: 388 },
  today: { x: 540, ruleWidth: 508, textWidth: 500 },
  after: { x: 1130, ruleWidth: 700, textWidth: 686 },
} as const;
// Rules on the panels are white at 35%, as in the demo.
const PANEL_RULE_OPACITY = 0.35;

function panel(key: keyof typeof PANELS): ImageElement {
  const { src, width, x } = PANELS[key];
  return {
    id: `${ID}-panel-${key}`,
    type: "image",
    x,
    y: PANEL_Y,
    width,
    height: PANEL_HEIGHT,
    rotation: 0,
    opacity: 1,
    locked: true,
    visible: true,
    role: "background",
    src,
    originalWidth: 1120,
    originalHeight: 1520,
    cornerRadius: 8,
    fit: "cover",
  };
}

function headerLabel(key: string, text: string, x: number, width: number, color: string) {
  return createJournalText({ id: `${ID}-${key}`, text, x, y: HEADER_Y, width, height: 22, fontSize: 14, fontWeight: 600, lineHeight: 1, letterSpacing: 1.4, color });
}

function row(index: number, goal: string): SlideElement[] {
  const prefix = `${ID}-row-${index + 1}`;
  const ruleY = FIRST_RULE_Y + index * ROW_STEP;
  const textY = ruleY + 18;
  const rule = (column: keyof typeof COLUMNS, onPanel: boolean): ShapeElement => ({
    ...createJournalRule(`${prefix}-${column}-rule`, { x: column === "after" ? 1128 : COLUMNS[column].x, y: ruleY, width: COLUMNS[column].ruleWidth, height: 1 }, onPanel ? JOURNAL_COLORS.nightText : JOURNAL_COLORS.nightHairline),
    opacity: onPanel ? PANEL_RULE_OPACITY : 1,
  });
  const cell = (column: keyof typeof COLUMNS, text: string, size: number, weight: number) => createJournalText({
    id: `${prefix}-${column}`,
    text,
    x: COLUMNS[column].x,
    y: textY,
    width: COLUMNS[column].textWidth,
    height: 126,
    fontSize: size,
    fontWeight: weight,
    lineHeight: 1.3,
    color: JOURNAL_COLORS.nightText,
  });
  return [
    rule("goal", false),
    rule("today", true),
    rule("after", true),
    cell("goal", goal, 26, 500),
    cell("today", "How it is today", 22, 400),
    cell("after", "How it works after", 22, 400),
  ];
}

// The recommendation: a statement title and why, then each of the client's
// goals compared today (orange) and with the recommended option (blue).
export const WKND_JOURNAL_RECOMMENDATION_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "Recommendation",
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
      }),
      ...createJournalKicker(ID, { x: 64, y: 128, text: "OUR RECOMMENDATION", color: JOURNAL_COLORS.nightText, markColor: JOURNAL_COLORS.link }),
      createJournalText({
        id: `${ID}-title`,
        text: "Option B, rebuilt lean.",
        x: 60,
        y: 168,
        width: 1400,
        height: 111,
        fontSize: 92,
        lineHeight: 1.05,
        letterSpacing: -3.29,
        color: JOURNAL_COLORS.nightText,
      }),
      createJournalText({
        id: `${ID}-text`,
        text: "One sentence on why, in the client's terms.",
        x: 64,
        y: 310,
        width: 900,
        height: 76,
        fontSize: 26,
        lineHeight: 1.45,
        color: JOURNAL_COLORS.nightMuted,
      }),
      panel("today"),
      panel("option"),
      createJournalText({ id: `${ID}-tag`, text: "RECOMMENDED", x: 1128, y: 404, width: 400, height: 22, fontSize: 14, fontWeight: 600, lineHeight: 1, letterSpacing: 1.4, color: JOURNAL_COLORS.yellow }),
      headerLabel("goal-label", "YOUR GOAL", 64, 436, JOURNAL_COLORS.nightFrame),
      headerLabel("today-label", "TODAY", 540, 550, JOURNAL_COLORS.nightText),
      headerLabel("option-label", "OPTION B", 1130, 686, JOURNAL_COLORS.nightText),
      ...ROWS.flatMap((goal, index) => row(index, goal)),
      { ...createJournalAnswer(ID), text: "→  The journal's answer, in one line." },
    ],
  },
};

// The bigger statement title of the demo's one-panel slide.
const BIG_TITLE = { fontSize: 120, letterSpacing: -120 / 28, x: 59, height: 142 } as const;
// One panel: only the recommended column sits on a panel, as in the demo.
// The goal and today columns share one rule, and today's text is muted.
const ONE_PANEL = {
  panel: { x: 1270, y: 400, width: 586, height: 560 },
  tag: { x: 1298, y: 424 },
  headerY: 470,
  firstRuleY: 514,
  rowStep: 120,
  rowHeight: 96,
  goal: { x: 64, ruleWidth: 1182, textWidth: 656 },
  today: { x: 760, textWidth: 450, fontSize: 21 },
  after: { x: 1300, ruleX: 1298, ruleWidth: 530, textWidth: 516, fontSize: 21 },
} as const;

// With two rows the panels end under the second one. `panels: one` moves the
// table to the one-panel layout, and `titleSize: 120` sets the bigger title;
// both check again that the text still fits.
export function arrangeJournalRecommendation(context: StaticArrangeContext) {
  arrangeJournalHeader(context);
  const { choices, content, elements, error, id, measure } = context;
  const rows = Array.isArray(content.rows) ? content.rows.length : JOURNAL_RECOMMENDATION_MAX_ROWS;
  const missing = JOURNAL_RECOMMENDATION_MAX_ROWS - rows;
  const set = (suffix: string, changes: Partial<SlideElement>) => {
    const element = elements.get(id(suffix));
    if (element) elements.set(element.id, { ...element, ...changes } as SlideElement);
    return elements.get(id(suffix));
  };
  const fits = (element: SlideElement | undefined) => element?.type !== "text" || componentTextFits(element, measure);

  if (Number(choices.titleSize) === BIG_TITLE.fontSize) {
    if (!fits(set("title", BIG_TITLE))) error("title", "Too long for the 120 px title: keep it to one short line, or use titleSize 92.");
  }

  if (choices.panels !== "one") {
    if (missing > 0) {
      for (const key of ["panel-today", "panel-option"]) set(key, { height: PANEL_HEIGHT - missing * ROW_STEP });
    }
    return;
  }

  const layout = ONE_PANEL;
  elements.delete(id("panel-today"));
  set("panel-option", { ...layout.panel, height: layout.panel.height - missing * layout.rowStep });
  set("tag", layout.tag);
  set("goal-label", { x: layout.goal.x, y: layout.headerY, width: layout.goal.textWidth });
  set("today-label", { x: layout.today.x, y: layout.headerY, width: layout.today.textWidth, color: JOURNAL_COLORS.nightFrame });
  set("option-label", { x: layout.after.x, y: layout.headerY, width: layout.after.textWidth });
  const tooLong: string[] = [];
  for (let index = 0; index < JOURNAL_RECOMMENDATION_MAX_ROWS; index++) {
    const prefix = `row-${index + 1}`;
    const ruleY = layout.firstRuleY + index * layout.rowStep;
    const textY = ruleY + 18;
    set(`${prefix}-goal-rule`, { x: layout.goal.x, y: ruleY, width: layout.goal.ruleWidth });
    elements.delete(id(`${prefix}-today-rule`));
    set(`${prefix}-after-rule`, { x: layout.after.ruleX, y: ruleY, width: layout.after.ruleWidth });
    const cells = [
      set(`${prefix}-goal`, { x: layout.goal.x, y: textY, width: layout.goal.textWidth, height: layout.rowHeight }),
      set(`${prefix}-today`, { x: layout.today.x, y: textY, width: layout.today.textWidth, height: layout.rowHeight, fontSize: layout.today.fontSize, color: JOURNAL_COLORS.nightMuted }),
      set(`${prefix}-after`, { x: layout.after.x, y: textY, width: layout.after.textWidth, height: layout.rowHeight, fontSize: layout.after.fontSize }),
    ];
    if (index < rows && !cells.every(fits)) tooLong.push(String(index + 1));
  }
  if (tooLong.length) error("rows", `Row ${tooLong.join(" and ")} doesn't fit the one-panel table, whose cells are smaller (three lines of 21 px). Shorten it, or use panels: two.`);
}
