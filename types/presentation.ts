import type { AgendaData } from "@/types/agenda";
import type { TeamData } from "@/types/team";
import type { TimelineData } from "@/types/timeline";
import type { TableCellRef, TableData } from "@/types/table";
import type { TextBlockData, TextBlockPart } from "@/types/text-block";
import type { ThemeId } from "@/lib/themes/deck-themes";
import type { TemplateStyleId } from "@/lib/layouts/template-styles";

export const PRESENTATION_WIDTH = 1920;
export const PRESENTATION_HEIGHT = 1080;
export const PRESENTATION_ASPECT_RATIO = "16:9" as const;

export type SlideElementType = "shape" | "text" | "image";

export type CardPart =
  "background" | "image" | "icon" | "title" | "description";

// Marks an element as one part of an inserted card, so the card's parts can
// be toggled like component properties. `groupId` links the cards that were
// inserted together as one row.
export type ComponentPart = {
  kind: "card";
  instanceId: string;
  groupId: string;
  part: CardPart;
};

// Parts of the WKND Journal frame. The page number, the section label at the
// top right and an opener's big number are filled from the slide's place in
// the deck; an opener's title names its journal in the labels after it; the
// running title (top left) is the deck's, copied onto slides added later.
// Parts of the WKND Journal frame filled from the slide's place in the deck.
// "accent-mark" (a shape, such as a kicker square) and "accent-text" and
// "answer-line" (texts) take the color of the journal the slide is in;
// "focus-card" (an image) and "focus-marker" (its square) follow it too.
export type JournalSlot = "running-title" | "page-number" | "section" | "chapter-number" | "chapter-title" | "accent-mark" | "accent-text" | "answer-line" | "focus-card" | "focus-marker";

// The colors an element had before a theme recolored it. Themes are always
// derived from these, so switching themes is reversible.
export type ThemeBase = {
  color?: string;
  fill?: string;
  stroke?: string;
  src?: string;
};

export type BaseElement<
  ElementType extends SlideElementType = SlideElementType,
> = {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  locked?: boolean;
  visible?: boolean;
  role?: "background";
  component?: ComponentPart;
  // Agenda graphic elements are edited together through their form.
  agendaId?: string;
  teamId?: string;
  timelineId?: string;
  tableId?: string;
  tableCell?: TableCellRef;
  textBlockId?: string;
  textBlockPart?: TextBlockPart;
  themeBase?: ThemeBase;
  journalSlot?: JournalSlot;
};

export type ShapeElement = BaseElement<"shape"> & {
  shapeType: "rectangle" | "roundedRectangle" | "circle";
  fill: string;
  stroke: string;
  strokeWidth: number;
  cornerRadius?: number;
  dashed?: boolean;
};

export type TextElement = BaseElement<"text"> & {
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  italic: boolean;
  color: string;
  align: "left" | "center" | "right" | "justify";
  verticalAlign: "top" | "middle" | "bottom";
  lineHeight: number;
  letterSpacing: number;
  textDecoration?: "none" | "underline";
  padding?: number;
};

// Marks an image as a rendered device mockup so it can be edited again.
export type ImageMockup = {
  deviceId: string;
};

export type ImageElement = BaseElement<"image"> & {
  src: string;
  originalWidth?: number;
  originalHeight?: number;
  cornerRadius: number;
  fit?: "cover" | "contain";
  mockup?: ImageMockup;
};

export type SlideElement = ShapeElement | TextElement | ImageElement;

export interface Slide {
  id: string;
  background: string;
  // Legacy: set by the retired background picker.
  backgroundThemeId?: string;
  themeId?: ThemeId;
  darkMode?: boolean;
  agenda?: AgendaData;
  team?: TeamData;
  timelines?: TimelineData[];
  table?: TableData;
  textBlocks?: TextBlockData[];
  elements: SlideElement[];
}

export interface Presentation {
  schemaVersion: 1;
  id: string;
  title: string;
  aspectRatio: typeof PRESENTATION_ASPECT_RATIO;
  width: typeof PRESENTATION_WIDTH;
  height: typeof PRESENTATION_HEIGHT;
  // The template set the deck uses. Missing means WKND 3D.
  style?: TemplateStyleId;
  slides: Slide[];
}
