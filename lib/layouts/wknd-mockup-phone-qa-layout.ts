import { createFrameElements } from "@/lib/backgrounds/background-themes";
import type { StaticArrangeContext } from "@/lib/deck-spec/static-layouts";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import {
  createLayoutPhone,
  createLayoutPill,
  createLayoutShape,
  createRotatedLayoutObject,
  PHONE_MOCKUP_SOURCE,
  WKND_COLORS,
} from "@/lib/layouts/layout-elements";
import { gridX, LAYOUT_GRID } from "@/lib/layouts/layout-grid";
import { createLayoutText } from "@/lib/layouts/layout-text";
import { estimateComponentText, measureForLayout, type MeasureComponentText } from "@/lib/text/component-text";
import type { SlideElement } from "@/types/presentation";

const ID = "wknd-mockup-phone-qa";
const PHONE_WIDTH = 370;
const PHONE_SCALE = PHONE_WIDTH / PHONE_MOCKUP_SOURCE.width;
const PHONE_X = 605;
const PHONE_Y = 176;
// Issue cards on the right, each level with its marker on the phone.
const CONTENT_RIGHT = gridX(LAYOUT_GRID.columns) + LAYOUT_GRID.columnWidth;
const CARD_X = 1225;
const CARD_HEIGHT = 110;
const MARKER_SIZE = 42;
const TITLE_SIZE = 23;
const BADGE_HEIGHT = 34;
const BADGE_DOT = 7;
const BADGE_PADDING = 16;

export const QA_SEVERITIES = ["critical", "major", "minor"] as const;
type Severity = (typeof QA_SEVERITIES)[number];
export type QaSeverityLabels = Record<Severity, string>;

const SEVERITY_STYLES: Record<Severity, { fill: string; ink: string }> = {
  critical: { fill: WKND_COLORS.orange, ink: WKND_COLORS.white },
  major: { fill: WKND_COLORS.yellow, ink: WKND_COLORS.black },
  minor: { fill: "#ECE8DE", ink: WKND_COLORS.black },
};
export const QA_DEFAULT_LABELS: QaSeverityLabels = { critical: "Critical", major: "Major", minor: "Minor" };

export interface QaIssue {
  title: string;
  description?: string;
  severity: Severity;
}

// Issue n points at slot n's marker, a point on the 360×740 phone source
// (the header, the hero, a card and the button).
const MARKERS = [
  { x: 309, y: 72 },
  { x: 266, y: 272 },
  { x: 246, y: 508 },
  { x: 309, y: 658 },
] as const;
export const QA_MAX_ISSUES = MARKERS.length;

export const QA_DEFAULT_ISSUES: readonly QaIssue[] = [
  { title: "Lorem ipsum dolor sit", description: "Lorem ipsum dolor sit amet, consectetur adipiscing.", severity: "major" },
  { title: "Consectetur adipiscing", description: "Sed do eiusmod tempor incididunt ut labore et dolore.", severity: "major" },
  { title: "Sed do eiusmod", description: "Ut enim ad minim veniam, quis nostrud exercitation.", severity: "minor" },
  { title: "Tempor incididunt ut labore", description: "Duis aute irure dolor in reprehenderit in voluptate.", severity: "critical" },
];

const TITLE_SPACING = -TITLE_SIZE * 0.02;
const TEXT_X = CARD_X + 79;
const TEXT_RIGHT = CONTENT_RIGHT - 24;
const DESCRIPTION_SIZE = 17;

const titleWidth = (title: string, measure: MeasureComponentText) => Math.ceil(measureForLayout(measure, title, TITLE_SIZE, 600, TITLE_SPACING));
const badgeLabelWidth = (label: string, measure: MeasureComponentText) => Math.ceil(measureForLayout(measure, label, 16, 600));

const phone = createLayoutPhone({
  id: `${ID}-phone`,
  x: PHONE_X,
  y: PHONE_Y,
  width: PHONE_WIDTH,
});

// Orange numbered circle with a white ring.
function createMarker(
  id: string,
  number: number,
  centerX: number,
  centerY: number,
): SlideElement[] {
  const x = Math.round(centerX - MARKER_SIZE / 2);
  const y = Math.round(centerY - MARKER_SIZE / 2);

  return [
    createLayoutShape({
      id: `${id}-circle`,
      shapeType: "circle",
      x,
      y,
      width: MARKER_SIZE,
      height: MARKER_SIZE,
      fill: WKND_COLORS.orange,
      stroke: WKND_COLORS.white,
      strokeWidth: 3,
    }),
    createLayoutText({
      id: `${id}-number`,
      text: String(number),
      x,
      y,
      width: MARKER_SIZE,
      height: MARKER_SIZE,
      fontSize: 18,
      fontWeight: 600,
      lineHeight: 1,
      align: "center",
      verticalAlign: "middle",
      color: WKND_COLORS.white,
    }),
  ];
}

function createSeverityBadge(
  id: string,
  severity: Severity,
  label: string,
  x: number,
  centerY: number,
  measure: MeasureComponentText,
): SlideElement[] {
  const style = SEVERITY_STYLES[severity];
  const labelWidth = badgeLabelWidth(label, measure);
  const width = BADGE_PADDING * 2 + BADGE_DOT + 7 + labelWidth;
  const y = Math.round(centerY - BADGE_HEIGHT / 2);

  return [
    createLayoutShape({
      id: `${id}-background`,
      shapeType: "roundedRectangle",
      x,
      y,
      width,
      height: BADGE_HEIGHT,
      cornerRadius: BADGE_HEIGHT / 2,
      fill: style.fill,
    }),
    createLayoutShape({
      id: `${id}-dot`,
      shapeType: "circle",
      x: x + BADGE_PADDING,
      y: Math.round(centerY - BADGE_DOT / 2),
      width: BADGE_DOT,
      height: BADGE_DOT,
      fill: style.ink,
    }),
    createLayoutText({
      id: `${id}-label`,
      text: label,
      x: x + BADGE_PADDING + BADGE_DOT + 7,
      y,
      width: labelWidth + 4,
      height: BADGE_HEIGHT,
      fontSize: 16,
      fontWeight: 600,
      verticalAlign: "middle",
      color: style.ink,
    }),
  ];
}

function createIssue(
  issue: QaIssue,
  index: number,
  labels: QaSeverityLabels,
  measure: MeasureComponentText,
): SlideElement[] {
  const id = `${ID}-issue-${index + 1}`;
  const marker = MARKERS[index];
  const markerX = PHONE_X + marker.x * PHONE_SCALE;
  const centerY = Math.round(PHONE_Y + marker.y * PHONE_SCALE);
  const cardY = centerY - CARD_HEIGHT / 2;
  const textX = TEXT_X;
  const titleCenterY = centerY - 12;
  const width = titleWidth(issue.title, measure);

  return [
    // Dashed leader from the phone marker towards the card.
    createLayoutShape({
      id: `${id}-leader`,
      shapeType: "rectangle",
      x: Math.round(markerX + MARKER_SIZE / 2),
      y: centerY,
      width: Math.round(CARD_X - 50 - (markerX + MARKER_SIZE / 2)),
      height: 0,
      fill: "transparent",
      stroke: WKND_COLORS.orange,
      strokeWidth: 2,
      dashed: true,
    }),
    createLayoutShape({
      id: `${id}-card`,
      shapeType: "roundedRectangle",
      x: CARD_X,
      y: cardY,
      width: CONTENT_RIGHT - CARD_X,
      height: CARD_HEIGHT,
      cornerRadius: 20,
      fill: WKND_COLORS.white,
      stroke: "#EDE8DA",
      strokeWidth: 1,
    }),
    ...createMarker(`${id}-badge`, index + 1, CARD_X + 40, centerY - 11),
    {
      ...createLayoutText({
        id: `${id}-title`,
        text: issue.title,
        x: textX,
        y: Math.round(titleCenterY - 14),
        width: width + 8,
        height: 28,
        fontSize: TITLE_SIZE,
        fontWeight: 600,
      }),
      letterSpacing: TITLE_SPACING,
    },
    ...createSeverityBadge(
      `${id}-severity`,
      issue.severity,
      labels[issue.severity],
      textX + width + 13,
      titleCenterY,
      measure,
    ),
    ...(issue.description ? [createLayoutText({
      id: `${id}-description`,
      text: issue.description,
      x: textX,
      y: centerY + 13,
      width: TEXT_RIGHT - textX,
      height: 26,
      fontSize: DESCRIPTION_SIZE,
      lineHeight: 1.5,
      color: WKND_COLORS.muted,
    })] : []),
    ...createMarker(`${id}-marker`, index + 1, markerX, centerY),
  ];
}

export const WKND_MOCKUP_PHONE_QA_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "QA Review",
  category: "iphone",
  slide: {
    id: `layout-${ID}`,
    background: WKND_COLORS.cream,
    elements: [
      createRotatedLayoutObject({
        id: `${ID}-object`,
        file: "3d-stars.png",
        size: 185,
        center: { x: 416, y: 815 },
        rotation: 15,
      }),
      phone,
      ...createFrameElements(ID),
      ...createLayoutPill({
        id: `${ID}-pill`,
        text: "Lorem ipsum",
        x: gridX(1),
        y: 293,
        width: Math.ceil(estimateComponentText("Lorem ipsum", 22)) + 48,
        height: 46,
        fontSize: 22,
      }),
      {
        ...createLayoutText({
          id: `${ID}-title`,
          text: "Lorem ipsum\ndolor sit.",
          x: gridX(1),
          y: 388,
          width: 480,
          height: 130,
          fontSize: 64,
          fontWeight: 600,
          lineHeight: 1,
        }),
        letterSpacing: -64 * 0.04,
      },
      createLayoutText({
        id: `${ID}-subtitle`,
        text: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt.",
        x: gridX(1),
        y: 540,
        width: 420,
        height: Math.ceil(3 * 22 * 1.5) + 2,
        fontSize: 22,
        lineHeight: 1.5,
        color: WKND_COLORS.muted,
      }),
      ...QA_DEFAULT_ISSUES.flatMap((issue, index) => createIssue(issue, index, QA_DEFAULT_LABELS, estimateComponentText)),
    ],
  },
};

const nonEmpty = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;

// Deck spec: draws `issues`, one to four, each pointing at its slot on the
// phone, with severity badges labelled from `severityLabels`.
export function arrangePhoneQa({ content, elements, error, id, measure }: StaticArrangeContext) {
  const { issues, severityLabels } = content;
  const labels = { ...QA_DEFAULT_LABELS };
  if (severityLabels !== undefined) {
    if (typeof severityLabels !== "object" || severityLabels === null || Array.isArray(severityLabels)) error("severityLabels", "Use an object with critical, major and minor labels.");
    else for (const severity of QA_SEVERITIES) {
      const value = (severityLabels as Record<string, unknown>)[severity];
      if (nonEmpty(value)) labels[severity] = value.trim();
    }
  }
  if (issues === undefined || issues === null) return;
  if (!Array.isArray(issues) || issues.length < 1 || issues.length > QA_MAX_ISSUES) {
    error("issues", `Use an array of 1–${QA_MAX_ISSUES} issues${Array.isArray(issues) ? `; got ${issues.length}` : ""}.`);
    return;
  }
  const read: QaIssue[] = [];
  issues.forEach((item, index) => {
    const path = `issues[${index}]`;
    const { description, severity, title } = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    if (!nonEmpty(title)) error(`${path}.title`, "This field is required.");
    if (description !== undefined && typeof description !== "string") error(`${path}.description`, "Use a text string.");
    if (!QA_SEVERITIES.includes(severity as Severity)) error(`${path}.severity`, `Use one of: ${QA_SEVERITIES.join(", ")}.`);
    if (!nonEmpty(title) || !QA_SEVERITIES.includes(severity as Severity)) return;
    const issue: QaIssue = { title: title.trim(), severity: severity as Severity, ...(nonEmpty(description) ? { description: description.trim() } : {}) };
    // The title and its badge share one line; the description has one too.
    const badge = BADGE_PADDING * 2 + BADGE_DOT + 7 + badgeLabelWidth(labels[issue.severity], measure);
    if (TEXT_X + titleWidth(issue.title, measure) + 13 + badge > TEXT_RIGHT) error(`${path}.title`, "Too long to share the card's line with its severity badge: about 22 characters fit. Shorten it.");
    if (issue.description && measureForLayout(measure, issue.description, DESCRIPTION_SIZE) > TEXT_RIGHT - TEXT_X) error(`${path}.description`, "Too long for the card's one line: about 50 characters fit. Shorten it.");
    read.push(issue);
  });
  if (read.length !== issues.length) return;
  for (const key of [...elements.keys()]) if (key.startsWith(id("issue-"))) elements.delete(key);
  read.forEach((issue, index) => {
    for (const element of createIssue(issue, index, labels, measure)) elements.set(element.id, element);
  });
}
