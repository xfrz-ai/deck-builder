// Colors and frame measurements of the WKND Journal templates, taken from the
// journal demo deck. Night is the dark ground, paper the light one.

export const JOURNAL_COLORS = {
  night: "#05060B",
  nightText: "#FFFFFF",
  nightMuted: "#B9BDC8",
  nightFrame: "#7D8294",
  nightHairline: "#252A3A",
  nightCrosshair: "#4A5068",
  // Short rules above list items, such as the cover facts and opener topics.
  nightRule: "#5A6280",
  paper: "#F1F0EC",
  paperText: "#0A0A0A",
  paperMuted: "#55575E",
  paperFrame: "#8E8E8E",
  paperHairline: "#D3D1CA",
  paperCrosshair: "#B5B2A9",
  orange: "#E04E2B",
  blue: "#032ABF",
  link: "#3D63FF",
  yellow: "#FBB03A",
} as const;

// Each journal's accent, set by the glow of its opener: the opener's glow and
// big number, and the kicker square and answer line on the journal's slides.
// The number colors are the demo's, measured at the opener's 22% opacity.
export const JOURNAL_GLOWS = {
  orange: { src: "/assets/journal/chapter-glow-orange.jpg", number: "#8E3225", accent: JOURNAL_COLORS.orange },
  blue: { src: "/assets/journal/chapter-glow-blue.jpg", number: "#2840A5", accent: JOURNAL_COLORS.link },
  yellow: { src: "/assets/journal/chapter-glow-yellow.jpg", number: "#9F6E2E", accent: JOURNAL_COLORS.yellow },
  // Blue and orange glows; the journal's accent is blue.
  mix: { src: "/assets/journal/chapter-glow-mix.jpg", number: "#9F6E2E", accent: JOURNAL_COLORS.link },
} as const;
export type JournalGlow = keyof typeof JOURNAL_GLOWS;

// The focus card in a journal: yellow in a yellow journal, blue otherwise,
// with its square in the other color.
export const JOURNAL_FOCUS_CARDS = {
  blue: { src: "/assets/journal/focus-card-blue.jpg", marker: JOURNAL_COLORS.yellow },
  yellow: { src: "/assets/journal/focus-card-yellow.jpg", marker: JOURNAL_COLORS.blue },
} as const;

// What each Weekend color means when it appears as a glow or accent.
export const JOURNAL_ACCENTS = {
  orange: "Today: the current state, the problem, symptoms",
  blue: "Recommended: the answer, our option",
  yellow: "The key number or a highlight label",
} as const;

// The frame on every Journal slide, in slide pixels (1920×1080).
export const JOURNAL_FRAME = {
  marginX: 64,
  right: 1856,
  textY: 52,
  topRule: 96,
  bottomRule: 984,
  footerY: 1004,
  crosshair: 17,
} as const;

// "Many to one": five pills on the left whose lines meet in an object. The
// lines are drawn into converge-5.jpg from these numbers, so the template and
// scripts/journal-materials.ts must share them. Each line starts behind its
// pill and runs straight to `bendX`, so it leaves the pill at its right edge
// however long the label is.
export const JOURNAL_CONVERGE = {
  pillX: 64,
  firstPillY: 330,
  pillStep: 80,
  pillHeight: 52,
  count: 5,
  lineStartX: 124,
  bendX: 480,
  objectLeft: 1005,
  entryY: [486.75, 501.5, 515.75, 530.5, 544.5],
} as const;

// The focus-list card: a 6 × 4 grid of plus signs in focus-card-blue.jpg
// (1640 × 960), with a yellow square on the current item's cell.
export const JOURNAL_FOCUS_CARD = {
  sourceWidth: 1640,
  sourceHeight: 960,
  firstCell: { x: 940, y: 160 },
  cellStep: 104,
  markerSize: 36,
} as const;
