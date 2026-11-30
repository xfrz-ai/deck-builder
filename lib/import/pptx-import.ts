import { mapFont, type ImportFontFamily } from "@/lib/import/pptx-fonts";
import { arrowHeadPath, customPaths, presetPaths, readAdjustments, type ShapePath } from "@/lib/import/pptx-geometry";
import {
  NS,
  PptxPackage,
  attr,
  averageGradient,
  boolAttr,
  childElements,
  cssColor,
  is,
  numAttr,
  q,
  qa,
  readColor,
  readColorMap,
  readTheme,
  relAttr,
  shapeTreeChildren,
  type Color,
  type ColorContext,
  type Theme,
} from "@/lib/import/pptx-package";
import { createUniqueId } from "@/lib/id";
import type { TemplateStyleId } from "@/lib/layouts/template-styles";
import { isPresentation } from "@/lib/presentation/validation";
import { fontLineHeight } from "@/lib/text/font-metrics";
import {
  PRESENTATION_ASPECT_RATIO,
  PRESENTATION_HEIGHT,
  PRESENTATION_WIDTH,
  type ImageElement,
  type Presentation,
  type ShapeElement,
  type Slide,
  type SlideElement,
  type TextElement,
} from "@/types/presentation";

// Imports a PowerPoint file as it is. Every slide becomes free elements
// (text, shapes, pictures) at the same place, size and color, editable in the
// builder like any other element. Nothing is rewritten: what the slide model
// can't hold is simplified or left out, and listed in the report.
//
// Master and layout shapes (a logo on every slide) are copied onto each
// slide; placeholders take their position and text style from the layout and
// master, as in PowerPoint. Shapes without an element of their own (arrows,
// stars, freeforms) are drawn into a picture.

export interface PptxImageRequest {
  bytes: Uint8Array;
  mime: string;
  // Fractions of the picture cut off each side (a:srcRect); negative adds space.
  crop: { left: number; top: number; right: number; bottom: number };
  flipH: boolean;
  flipV: boolean;
  // The size it shows at, in slide pixels.
  width: number;
  height: number;
  // Cut to an ellipse (a picture in an oval that isn't a circle).
  ellipse: boolean;
  // PowerPoint's "Set Transparent Color": pixels of this color (#RRGGBB)
  // become transparent.
  transparentColor?: string;
  grayscale?: boolean;
}

export interface PptxDrawing {
  width: number;
  height: number;
  // Where the shape's box starts inside the drawing: room for strokes and
  // arrowheads.
  inset: number;
  flipH: boolean;
  flipV: boolean;
  paths: { d: string; fill: string | null; stroke: string | null; strokeWidth: number; dashed: boolean }[];
}

export interface PptxImportEnv {
  parseXml(source: string): Document;
  // Width of one line of text in slide pixels.
  measureText(text: string, fontFamily: ImportFontFamily, fontSize: number, fontWeight: number, italic: boolean): number;
  // A picture as a data URL, or null when it can't be read.
  prepareImage(request: PptxImageRequest): Promise<string | null>;
  // Paths drawn into a PNG data URL, or null.
  drawShape(drawing: PptxDrawing): Promise<string | null>;
  onProgress?(slide: number, total: number): void;
}

export interface PptxImportIssue {
  message: string;
  // 1-based slide numbers.
  slides: number[];
}

export interface PptxImportResult {
  presentation: Presentation;
  issues: PptxImportIssue[];
  elementCount: number;
}

export interface PptxImportOptions {
  // The template set of the deck the slides go into. The imported slides
  // are free elements, so they fit any set.
  style?: TemplateStyleId;
}

// --- Report ----------------------------------------------------------------

class Report {
  private readonly issues = new Map<string, Set<number>>();
  private readonly fonts = new Map<string, { to: string; slides: Set<number> }>();

  add(message: string, slide: number) {
    const slides = this.issues.get(message) ?? new Set<number>();
    slides.add(slide);
    this.issues.set(message, slides);
  }

  font(from: string, to: string, slide: number) {
    const entry = this.fonts.get(from) ?? { to, slides: new Set<number>() };
    entry.slides.add(slide);
    this.fonts.set(from, entry);
  }

  list(): PptxImportIssue[] {
    const sorted = (slides: Iterable<number>) => [...slides].sort((a, b) => a - b);
    const result: PptxImportIssue[] = [];
    if (this.fonts.size > 0) {
      const slides = new Set<number>();
      for (const entry of this.fonts.values()) entry.slides.forEach((slide) => slides.add(slide));
      result.push({
        message: `Fonts the builder doesn't have were replaced: ${[...this.fonts].map(([from, entry]) => `${from} → ${entry.to}`).join(", ")}. Lines may break in other places.`,
        slides: sorted(slides),
      });
    }
    for (const [message, slides] of this.issues) result.push({ message, slides: sorted(slides) });
    return result;
  }
}

const ISSUES = {
  chart: "Charts can't be imported yet and were left out.",
  smartArt: "SmartArt can't be imported yet and was left out.",
  object: "Embedded objects without a picture were left out.",
  ink: "Ink drawings were left out.",
  gradient: "Gradients are shown as one color.",
  unknownShape: "Some shapes have no match in the builder and are shown as rectangles.",
  vectorPicture: "Pictures in EMF, WMF or TIFF format can't be shown in the builder and were left out.",
  brokenPicture: "Some pictures couldn't be read and were left out.",
  linkedPicture: "Linked pictures (not saved in the file) were left out.",
  video: "Videos and audio are shown as their poster picture, without playback.",
  mixedText: "Text with several styles in one paragraph (such as one bold word) uses one style per paragraph.",
  notes: "Speaker notes aren't imported.",
  hidden: "Hidden slides were imported too.",
} as const;

// --- Geometry ----------------------------------------------------------------

const round = (value: number, digits = 2) => {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

// Maps a shape's coordinates (EMU, in its group) to slide pixels.
interface Transform {
  point(x: number, y: number): [number, number];
  scaleX: number;
  scaleY: number;
  rotation: number;
  flipH: boolean;
  flipV: boolean;
}

function rootTransform(scale: number, offsetX: number, offsetY: number): Transform {
  return { point: (x, y) => [x * scale + offsetX, y * scale + offsetY], scaleX: scale, scaleY: scale, rotation: 0, flipH: false, flipV: false };
}

function groupTransform(parent: Transform, xfrm: Element): Transform {
  const x = numAttr(q(xfrm, "a:off"), "x") ?? 0;
  const y = numAttr(q(xfrm, "a:off"), "y") ?? 0;
  const width = numAttr(q(xfrm, "a:ext"), "cx") ?? 0;
  const height = numAttr(q(xfrm, "a:ext"), "cy") ?? 0;
  const childX = numAttr(q(xfrm, "a:chOff"), "x") ?? x;
  const childY = numAttr(q(xfrm, "a:chOff"), "y") ?? y;
  const childWidth = numAttr(q(xfrm, "a:chExt"), "cx") ?? width;
  const childHeight = numAttr(q(xfrm, "a:chExt"), "cy") ?? height;
  const scaleX = childWidth ? width / childWidth : 1;
  const scaleY = childHeight ? height / childHeight : 1;
  const rotation = (numAttr(xfrm, "rot") ?? 0) / 60000;
  const flipH = boolAttr(xfrm, "flipH") ?? false;
  const flipV = boolAttr(xfrm, "flipV") ?? false;
  const centerX = x + width / 2;
  const centerY = y + height / 2;
  const radians = (rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return {
    point: (px, py) => {
      let groupX = x + (px - childX) * scaleX;
      let groupY = y + (py - childY) * scaleY;
      if (flipH) groupX = 2 * centerX - groupX;
      if (flipV) groupY = 2 * centerY - groupY;
      const dx = groupX - centerX;
      const dy = groupY - centerY;
      return parent.point(centerX + dx * cos - dy * sin, centerY + dx * sin + dy * cos);
    },
    scaleX: parent.scaleX * scaleX,
    scaleY: parent.scaleY * scaleY,
    rotation: parent.rotation + (parent.flipH !== parent.flipV ? -rotation : rotation),
    flipH: parent.flipH !== flipH,
    flipV: parent.flipV !== flipV,
  };
}

// A shape on the slide: its center, unrotated size (px) and rotation about
// the center (degrees clockwise), as PowerPoint places it.
interface Placed {
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  rotation: number;
  flipH: boolean;
  flipV: boolean;
  // Its size in its own coordinates (EMU), for custom geometry.
  extWidth: number;
  extHeight: number;
}

function place(xfrm: Element | undefined, transform: Transform): Placed | undefined {
  const off = q(xfrm, "a:off");
  const ext = q(xfrm, "a:ext");
  if (!off || !ext) return undefined;
  const x = numAttr(off, "x") ?? 0;
  const y = numAttr(off, "y") ?? 0;
  const width = numAttr(ext, "cx") ?? 0;
  const height = numAttr(ext, "cy") ?? 0;
  const [centerX, centerY] = transform.point(x + width / 2, y + height / 2);
  const rotation = (numAttr(xfrm, "rot") ?? 0) / 60000;
  return {
    centerX,
    centerY,
    width: width * transform.scaleX,
    height: height * transform.scaleY,
    rotation: transform.rotation + (transform.flipH !== transform.flipV ? -rotation : rotation),
    flipH: (boolAttr(xfrm, "flipH") ?? false) !== transform.flipH,
    flipV: (boolAttr(xfrm, "flipV") ?? false) !== transform.flipV,
    extWidth: width,
    extHeight: height,
  };
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

// An element for a box in the shape's unrotated frame (0,0 = its top-left),
// turned with the shape. Elements rotate about their top-left corner.
function elementBox(placed: Placed, box: Box) {
  const radians = (placed.rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const localX = -placed.width / 2 + box.x + box.width / 2;
  const localY = -placed.height / 2 + box.y + box.height / 2;
  const centerX = placed.centerX + localX * cos - localY * sin;
  const centerY = placed.centerY + localX * sin + localY * cos;
  const rotation = ((placed.rotation % 360) + 360) % 360;
  return {
    x: round(centerX - ((box.width / 2) * cos - (box.height / 2) * sin)),
    y: round(centerY - ((box.width / 2) * sin + (box.height / 2) * cos)),
    width: round(Math.max(0, box.width)),
    height: round(Math.max(0, box.height)),
    rotation: round(rotation > 359.99 ? 0 : rotation),
  };
}

// --- Fills and lines -------------------------------------------------------

type Fill =
  | { kind: "none" }
  | { kind: "solid"; color: Color; gradient: boolean }
  | { kind: "picture"; blipFill: Element; part: string }
  | { kind: "group" };

function fillFromElement(element: Element, colors: ColorContext, part: string): Fill | undefined {
  if (is(element, "a:noFill")) return { kind: "none" };
  if (is(element, "a:solidFill")) {
    const color = readColor(element, colors);
    return color ? { kind: "solid", color, gradient: false } : undefined;
  }
  if (is(element, "a:gradFill")) {
    const color = averageGradient(element, colors);
    return color ? { kind: "solid", color, gradient: true } : undefined;
  }
  if (is(element, "a:pattFill")) {
    const color = readColor(q(element, "a:fgClr"), colors);
    return color ? { kind: "solid", color, gradient: false } : undefined;
  }
  if (is(element, "a:blipFill")) return { kind: "picture", blipFill: element, part };
  if (is(element, "a:grpFill")) return { kind: "group" };
  return undefined;
}

// The fill set on spPr, bgPr or grpSpPr, if any.
function readFill(container: Element | undefined, colors: ColorContext, part: string): Fill | undefined {
  for (const child of childElements(container)) {
    const fill = fillFromElement(child, colors, part);
    if (fill) return fill;
  }
  return undefined;
}

// A shape style's fill reference (a:fillRef): the theme's fill style number
// idx, colored with the reference's color.
function styleFill(style: Element | undefined, theme: Theme, colors: ColorContext, themePart: string): Fill | undefined {
  const reference = q(style, "a:fillRef");
  if (!reference) return undefined;
  const color = readColor(reference, colors);
  const index = numAttr(reference, "idx") ?? 0;
  if (index === 0) return { kind: "none" };
  const themeFill = theme.fillStyles[index - 1];
  if (themeFill) {
    const fill = fillFromElement(themeFill, { ...colors, placeholder: color }, themePart);
    if (fill) return fill;
  }
  return color ? { kind: "solid", color, gradient: false } : undefined;
}

interface Line {
  color: Color;
  width: number;
  dashed: boolean;
  head: string | null;
  tail: string | null;
  headSize: number;
  tailSize: number;
}

const ARROW_SIZES: Record<string, number> = { sm: 2, med: 3, lg: 5 };

function readLine(ln: Element | undefined, style: Element | undefined, theme: Theme, colors: ColorContext, scale: number): Line | null {
  const reference = q(style, "a:lnRef");
  const index = numAttr(reference, "idx") ?? 0;
  const themeLine = index > 0 ? theme.lineStyles[index - 1] : undefined;
  if (q(ln, "a:noFill")) return null;

  let color: Color | undefined;
  for (const source of [ln, themeLine]) {
    if (!source || color) continue;
    const sourceColors = source === themeLine ? { ...colors, placeholder: readColor(reference, colors) } : colors;
    if (q(source, "a:noFill")) return null;
    const fill = q(source, "a:solidFill") ?? q(source, "a:gradFill") ?? q(source, "a:pattFill");
    if (fill) {
      const read = fillFromElement(fill, sourceColors, "");
      if (read?.kind === "solid") color = read.color;
    }
  }
  if (!color && index > 0) color = readColor(reference, colors);
  if (!color) return null;

  const widthEmu = numAttr(ln, "w") ?? numAttr(themeLine, "w") ?? 9525;
  const dash = attr(q(ln, "a:prstDash"), "val") ?? attr(q(themeLine, "a:prstDash"), "val");
  const end = (name: string) => {
    const element = q(ln, name);
    const type = attr(element, "type");
    return {
      type: type && type !== "none" ? type : null,
      size: Math.max(ARROW_SIZES[attr(element, "w") ?? "med"] ?? 3, ARROW_SIZES[attr(element, "len") ?? "med"] ?? 3),
    };
  };
  const head = end("a:headEnd");
  const tail = end("a:tailEnd");
  return {
    color,
    width: Math.max(0.5, widthEmu * scale),
    dashed: Boolean(dash && dash !== "solid"),
    head: head.type,
    tail: tail.type,
    headSize: head.size,
    tailSize: tail.size,
  };
}

// --- Text ------------------------------------------------------------------

interface RunProps {
  size?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  font?: string;
  color?: Color;
  spacing?: number;
  caps?: boolean;
}

type Spacing = { percent: number } | { points: number };

type Bullet = { kind: "none" } | { kind: "char"; char: string; font?: string } | { kind: "number"; scheme: string; start: number };

interface ParaProps {
  align?: string;
  marginLeft?: number;
  indent?: number;
  lineSpacing?: Spacing;
  spaceBefore?: Spacing;
  spaceAfter?: Spacing;
  bullet?: Bullet;
  run: RunProps;
}

function defined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as Partial<T>;
}

function readRunProps(rPr: Element | undefined, colors: ColorContext): RunProps {
  if (!rPr) return {};
  const underline = attr(rPr, "u");
  const cap = attr(rPr, "cap");
  let color: Color | undefined;
  const fill = q(rPr, "a:solidFill") ?? q(rPr, "a:gradFill") ?? q(rPr, "a:noFill");
  if (fill) {
    const read = fillFromElement(fill, colors, "");
    if (read?.kind === "solid") color = read.color;
    if (read?.kind === "none") color = { hex: "#000000", alpha: 0 };
  }
  return defined({
    size: numAttr(rPr, "sz"),
    bold: boolAttr(rPr, "b"),
    italic: boolAttr(rPr, "i"),
    underline: underline === undefined ? undefined : underline !== "none",
    font: attr(q(rPr, "a:latin"), "typeface") || undefined,
    color,
    spacing: numAttr(rPr, "spc"),
    caps: cap === undefined ? undefined : cap === "all",
  });
}

function readSpacing(element: Element | undefined): Spacing | undefined {
  const percent = numAttr(q(element, "a:spcPct"), "val");
  if (percent !== undefined) return { percent: percent / 100000 };
  const points = numAttr(q(element, "a:spcPts"), "val");
  if (points !== undefined) return { points: points / 100 };
  return undefined;
}

function readBullet(pPr: Element): Bullet | undefined {
  if (q(pPr, "a:buNone")) return { kind: "none" };
  const char = q(pPr, "a:buChar");
  if (char) return { kind: "char", char: attr(char, "char") ?? "•", font: attr(q(pPr, "a:buFont"), "typeface") };
  const number = q(pPr, "a:buAutoNum");
  if (number) return { kind: "number", scheme: attr(number, "type") ?? "arabicPeriod", start: numAttr(number, "startAt") ?? 1 };
  if (q(pPr, "a:buBlip")) return { kind: "char", char: "•" };
  return undefined;
}

function readParaProps(pPr: Element | undefined, colors: ColorContext): ParaProps {
  if (!pPr) return { run: {} };
  return {
    ...defined({
      align: attr(pPr, "algn"),
      marginLeft: numAttr(pPr, "marL"),
      indent: numAttr(pPr, "indent"),
      lineSpacing: readSpacing(q(pPr, "a:lnSpc")),
      spaceBefore: readSpacing(q(pPr, "a:spcBef")),
      spaceAfter: readSpacing(q(pPr, "a:spcAft")),
      bullet: readBullet(pPr),
    }),
    run: readRunProps(q(pPr, "a:defRPr"), colors),
  };
}

function mergePara(base: ParaProps, next: ParaProps): ParaProps {
  const { run, ...rest } = next;
  return { ...base, ...defined(rest), run: { ...base.run, ...defined(run) } };
}

// One source of paragraph defaults, from general to specific: a list style
// element (lvl1pPr…), or fixed props such as a shape's font reference.
type StyleSource = Element | ParaProps;

function isParaProps(source: StyleSource): source is ParaProps {
  return "run" in source;
}

function levelProps(sources: StyleSource[], level: number, colors: ColorContext): ParaProps {
  let props: ParaProps = { run: {} };
  for (const source of sources) {
    if (isParaProps(source)) {
      props = mergePara(props, source);
      continue;
    }
    props = mergePara(props, readParaProps(q(source, "a:defPPr"), colors));
    props = mergePara(props, readParaProps(q(source, `a:lvl${level + 1}pPr`), colors));
  }
  return props;
}

interface TextRun {
  family: ImportFontFamily;
  weight: number;
  italic: boolean;
  underline: boolean;
  size: number;
  color: Color;
  letterSpacing: number;
}

interface Paragraph {
  text: string;
  run: TextRun;
  align: TextElement["align"];
  lineHeight: number;
  spaceBefore: number;
  spaceAfter: number;
  indent: number;
  empty: boolean;
}

const ALIGNMENTS: Record<string, TextElement["align"]> = { l: "left", ctr: "center", r: "right", just: "justify", dist: "justify", justLow: "justify", thaiDist: "justify" };

const SYMBOL_BULLETS: Record<string, string> = { "§": "▪", Ø: "➢", ü: "✓", q: "❑", v: "❖", n: "■", l: "●", Ÿ: "•", à: "➔", "·": "•", o: "○" };

function romanNumeral(value: number) {
  const numerals: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
  let rest = value;
  let result = "";
  for (const [amount, numeral] of numerals) {
    while (rest >= amount) {
      result += numeral;
      rest -= amount;
    }
  }
  return result;
}

function alphaNumeral(value: number) {
  let rest = value;
  let result = "";
  while (rest > 0) {
    rest -= 1;
    result = String.fromCharCode(97 + (rest % 26)) + result;
    rest = Math.floor(rest / 26);
  }
  return result;
}

function bulletNumber(scheme: string, value: number) {
  const lower = scheme.startsWith("alphaLc") ? alphaNumeral(value) : scheme.startsWith("alphaUc") ? alphaNumeral(value).toUpperCase() : scheme.startsWith("romanLc") ? romanNumeral(value) : scheme.startsWith("romanUc") ? romanNumeral(value).toUpperCase() : String(value);
  if (scheme.endsWith("ParenBoth")) return `(${lower})`;
  if (scheme.endsWith("ParenR")) return `${lower})`;
  if (scheme.endsWith("Plain")) return lower;
  return `${lower}.`;
}

interface TextSettings {
  sources: StyleSource[];
  fontScale: number;
  spacingReduction: number;
}

// --- Slide context ---------------------------------------------------------

interface Part {
  path: string;
  level: "slide" | "layout" | "master";
}

interface SlideContext {
  pkg: PptxPackage;
  env: PptxImportEnv;
  report: Report;
  slideNumber: number;
  theme: Theme;
  themePart: string;
  colors: ColorContext;
  // Slide pixels per point and per EMU. Text sizes, insets and line widths
  // don't scale with groups, so they use these.
  pointSize: number;
  pixelsPerEmu: number;
  txStyles?: Element;
  defaultTextStyle?: Element;
  layoutPlaceholders: Element[];
  masterPlaceholders: Element[];
  tableStyles: Element[];
  elements: SlideElement[];
  images: Map<string, Promise<string | null>>;
}

function nonVisual(node: Element) {
  const properties = childElements(node).find((child) => child.namespaceURI === NS.p && child.localName.startsWith("nv"));
  return { cNvPr: q(properties, "p:cNvPr"), nvPr: q(properties, "p:nvPr") };
}

interface PlaceholderRef {
  type: string;
  index?: string;
}

function placeholderOf(nvPr: Element | undefined): PlaceholderRef | undefined {
  const ph = q(nvPr, "p:ph");
  return ph ? { type: attr(ph, "type") ?? "", index: attr(ph, "idx") } : undefined;
}

function masterType(type: string) {
  if (type === "title" || type === "ctrTitle") return "title";
  if (type === "dt" || type === "ftr" || type === "sldNum" || type === "hdr") return type;
  return "body";
}

function placeholdersOf(document: Document | null): Element[] {
  const tree = q(document?.documentElement, "p:cSld", "p:spTree");
  return tree ? shapeTreeChildren(tree).filter((node) => placeholderOf(nonVisual(node).nvPr)) : [];
}

// The layout and master placeholders a slide placeholder inherits from.
function inheritedPlaceholders(context: SlideContext, ref: PlaceholderRef): { type: string; nodes: Element[] } {
  const typeOf = (node: Element) => placeholderOf(nonVisual(node).nvPr);
  const layout =
    (ref.index !== undefined ? context.layoutPlaceholders.find((node) => typeOf(node)?.index === ref.index) : undefined)
    ?? (ref.type ? context.layoutPlaceholders.find((node) => masterType(typeOf(node)?.type || "body") === masterType(ref.type) && typeOf(node)?.type === ref.type) : undefined)
    ?? (ref.type ? context.layoutPlaceholders.find((node) => masterType(typeOf(node)?.type || "body") === masterType(ref.type)) : undefined);
  const type = ref.type || (layout ? typeOf(layout)?.type : undefined) || "body";
  const master = context.masterPlaceholders.find((node) => masterType(typeOf(node)?.type || "body") === masterType(type));
  return { type, nodes: [layout, master].filter((node): node is Element => Boolean(node)) };
}

function first<T>(values: (T | undefined)[]): T | undefined {
  return values.find((value) => value !== undefined);
}

// --- Text layout -----------------------------------------------------------

function textWidth(context: SlideContext, text: string, run: TextRun) {
  return context.env.measureText(text, run.family, run.size, run.weight, run.italic) + run.letterSpacing * Array.from(text).length;
}

// Lines the text wraps into at this width, the way the canvas wraps words.
function lineCount(context: SlideContext, text: string, run: TextRun, width: number) {
  let lines = 0;
  for (const paragraph of text.split("\n")) {
    lines += 1;
    let line = "";
    for (const word of paragraph.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && textWidth(context, next, run) > width) {
        lines += 1;
        line = word;
      } else {
        line = next;
      }
      // A word longer than the line breaks between characters.
      while (line.length > 1 && textWidth(context, line, run) > width) {
        let cut = line.length - 1;
        while (cut > 1 && textWidth(context, line.slice(0, cut), run) > width) cut -= 1;
        lines += 1;
        line = line.slice(cut);
      }
    }
  }
  return lines;
}

// `visible`: the run shows text, so a replaced font is worth reporting.
function resolveRun(props: RunProps, context: SlideContext, settings: TextSettings, visible: boolean): TextRun {
  // "+mj-lt" and "+mn-lt" are the theme's heading and body fonts.
  let fontName = props.font;
  if (!fontName || fontName.startsWith("+mn")) fontName = context.theme.minorFont;
  else if (fontName.startsWith("+mj")) fontName = context.theme.majorFont;
  const font = mapFont(fontName);
  if (visible && fontName && !font.exact) context.report.font(fontName, font.family, context.slideNumber);
  const size = ((props.size ?? 1800) / 100) * settings.fontScale * context.pointSize;
  return {
    family: font.family,
    weight: props.bold ? 700 : font.weight,
    italic: props.italic ?? false,
    underline: props.underline ?? false,
    size: round(Math.max(1, size)),
    color: props.color ?? { hex: "#000000", alpha: 1 },
    letterSpacing: round(((props.spacing ?? 0) / 100) * context.pointSize),
  };
}

function runKey(run: TextRun) {
  return [run.family, run.weight, run.italic, run.underline, run.size, run.color.hex, run.color.alpha, run.letterSpacing].join("|");
}

function spacingPixels(spacing: Spacing | undefined, run: TextRun, context: SlideContext) {
  if (!spacing) return 0;
  return "points" in spacing ? spacing.points * context.pointSize : spacing.percent * run.size * fontLineHeight(run.family);
}

function readParagraphs(txBody: Element, context: SlideContext, settings: TextSettings): Paragraph[] {
  const result: Paragraph[] = [];
  const counters: (number | undefined)[] = [];
  const listStyle = q(txBody, "a:lstStyle");
  const sources = listStyle ? [...settings.sources, listStyle] : settings.sources;

  for (const paragraph of qa(txBody, "a:p")) {
    const pPr = q(paragraph, "a:pPr");
    const level = Math.max(0, Math.min(8, numAttr(pPr, "lvl") ?? 0));
    const props = mergePara(levelProps(sources, level, context.colors), readParaProps(pPr, context.colors));

    // Runs, with each run's own style.
    const runs: { text: string; run: TextRun }[] = [];
    for (const child of childElements(paragraph)) {
      if (is(child, "a:r") || is(child, "a:fld")) {
        const runProps = { ...props.run, ...defined(readRunProps(q(child, "a:rPr"), context.colors)) };
        let text = (q(child, "a:t")?.textContent ?? "").replace(/\t/g, " ").replace(/\v/g, "\n");
        if (runProps.caps) text = text.toUpperCase();
        runs.push({ text, run: resolveRun(runProps, context, settings, text.trim() !== "") });
      } else if (is(child, "a:br")) {
        runs.push({ text: "\n", run: resolveRun({ ...props.run, ...defined(readRunProps(q(child, "a:rPr"), context.colors)) }, context, settings, false) });
      }
    }
    const endRun = resolveRun({ ...props.run, ...defined(readRunProps(q(paragraph, "a:endParaRPr"), context.colors)) }, context, settings, false);
    let text = runs.map((entry) => entry.text).join("");
    const empty = text.trim() === "";

    // The paragraph takes the style of most of its text.
    const weights = new Map<string, { run: TextRun; count: number }>();
    for (const entry of runs) {
      const count = entry.text.replace(/\s/g, "").length;
      if (count === 0) continue;
      const key = runKey(entry.run);
      const current = weights.get(key) ?? { run: entry.run, count: 0 };
      current.count += count;
      weights.set(key, current);
    }
    const dominant = [...weights.values()].sort((a, b) => b.count - a.count)[0]?.run ?? runs[0]?.run ?? endRun;
    if (weights.size > 1) context.report.add(ISSUES.mixedText, context.slideNumber);

    // Bullets and numbers.
    const bullet = props.bullet ?? { kind: "none" as const };
    counters.length = level + 1;
    if (bullet.kind === "number" && !empty) {
      const number = (counters[level] ?? bullet.start - 1) + 1;
      counters[level] = number;
      text = `${bulletNumber(bullet.scheme, number)} ${text}`;
    } else if (!empty) {
      counters[level] = undefined;
      if (bullet.kind === "char") {
        // Symbol fonts draw other characters than their codes say.
        const symbolFont = /wingdings|symbol|webdings/i.test(bullet.font ?? "");
        text = `${symbolFont ? SYMBOL_BULLETS[bullet.char] ?? "•" : bullet.char} ${text}`;
      }
    }

    const run = empty ? endRun : dominant;
    const natural = fontLineHeight(run.family);
    const lineSpacing = props.lineSpacing ?? { percent: 1 };
    const lineHeight = "points" in lineSpacing
      ? (lineSpacing.points * context.pointSize) / run.size
      : Math.max(0.1, lineSpacing.percent - settings.spacingReduction) * natural;
    const bulleted = bullet.kind !== "none" && !empty;
    const indent = Math.max(0, ((props.marginLeft ?? 0) + (bulleted ? props.indent ?? 0 : 0)) * context.pixelsPerEmu);

    result.push({
      text: empty ? "" : text,
      run,
      align: ALIGNMENTS[props.align ?? "l"] ?? "left",
      lineHeight: round(Math.min(5, Math.max(0.5, lineHeight)), 3),
      spaceBefore: spacingPixels(props.spaceBefore, run, context),
      spaceAfter: spacingPixels(props.spaceAfter, run, context),
      indent,
      empty,
    });
  }
  return result;
}

interface TextBlock {
  paragraphs: Paragraph[];
  spaceBefore: number;
  height: number;
  width: number;
}

function sameBlock(a: Paragraph, b: Paragraph) {
  if (b.empty) return a.run.size === b.run.size && a.run.family === b.run.family && Math.abs(a.lineHeight - b.lineHeight) < 0.01;
  return runKey(a.run) === runKey(b.run) && a.align === b.align && Math.abs(a.lineHeight - b.lineHeight) < 0.01 && Math.abs(a.indent - b.indent) < 0.5;
}

// Paragraphs that look the same and have no space between them share one
// text element; the others get their own, stacked as in PowerPoint.
function layoutBlocks(context: SlideContext, paragraphs: Paragraph[], width: number, wrap: boolean): { blocks: TextBlock[]; height: number } {
  const blocks: TextBlock[] = [];
  let pending = 0;
  let previous: Paragraph | undefined;
  for (const paragraph of paragraphs) {
    const current = blocks.at(-1);
    const gap = previous ? previous.spaceAfter + paragraph.spaceBefore : 0;
    if (paragraph.empty) {
      const last = current?.paragraphs.at(-1);
      if (current && last && pending === 0 && gap < 0.5 && sameBlock(last, paragraph)) {
        current.paragraphs.push(paragraph);
      } else {
        pending += (previous ? gap : 0) + paragraph.run.size * paragraph.lineHeight;
      }
    } else {
      const last = current?.paragraphs.at(-1);
      if (current && last && !last.empty && pending === 0 && gap < 0.5 && sameBlock(last, paragraph)) {
        current.paragraphs.push(paragraph);
      } else if (current && last?.empty && pending === 0 && gap < 0.5 && sameBlock(current.paragraphs[0], paragraph)) {
        current.paragraphs.push(paragraph);
      } else {
        blocks.push({ paragraphs: [paragraph], spaceBefore: (blocks.length > 0 || pending > 0 ? gap : 0) + pending, height: 0, width });
        pending = 0;
      }
    }
    previous = paragraph;
  }

  let height = 0;
  for (const block of blocks) {
    const lead = block.paragraphs.find((paragraph) => !paragraph.empty) ?? block.paragraphs[0];
    const text = block.paragraphs.map((paragraph) => paragraph.text).join("\n");
    const available = Math.max(1, width - lead.indent);
    if (wrap) {
      block.width = available;
    } else {
      block.width = Math.max(1, ...text.split("\n").map((line) => textWidth(context, line, lead.run))) + 2;
    }
    const lines = wrap ? lineCount(context, text, lead.run, available) : text.split("\n").length;
    block.height = lines * lead.run.size * lead.lineHeight;
    height += block.spaceBefore + block.height;
  }
  return { blocks, height: height + pending };
}

interface TextFrame {
  box: Box;
  anchor: TextElement["verticalAlign"];
  wrap: boolean;
}

function textElement(placed: Placed, box: Box, lead: Paragraph, text: string, verticalAlign: TextElement["verticalAlign"]): TextElement {
  return {
    id: createUniqueId("element"),
    type: "text",
    ...elementBox(placed, box),
    opacity: round(lead.run.color.alpha, 3),
    text,
    fontFamily: lead.run.family,
    fontSize: lead.run.size,
    fontWeight: lead.run.weight,
    italic: lead.run.italic,
    color: lead.run.color.hex,
    align: lead.align,
    verticalAlign,
    lineHeight: lead.lineHeight,
    letterSpacing: lead.run.letterSpacing,
    ...(lead.run.underline ? { textDecoration: "underline" as const } : {}),
    padding: 0,
  };
}

function emitText(context: SlideContext, placed: Placed, frame: TextFrame, layout: { blocks: TextBlock[]; height: number }) {
  const { box } = frame;
  if (layout.blocks.length === 0) return;
  const alignedX = (block: TextBlock, lead: Paragraph) => {
    if (frame.wrap) return box.x + lead.indent;
    if (lead.align === "center") return box.x + (box.width - block.width) / 2;
    if (lead.align === "right") return box.x + box.width - block.width;
    return box.x + lead.indent;
  };

  // One element: its box is the text box, aligned like PowerPoint aligns it.
  if (layout.blocks.length === 1 && layout.blocks[0].spaceBefore === 0) {
    const block = layout.blocks[0];
    const lead = block.paragraphs.find((paragraph) => !paragraph.empty) ?? block.paragraphs[0];
    // The canvas drops lines that don't fit, while PowerPoint lets text run
    // out of its box, so a box too small for its text grows.
    const height = block.height > box.height ? block.height + 1 : box.height;
    const grow = height - box.height;
    const y = frame.anchor === "middle" ? box.y - grow / 2 : frame.anchor === "bottom" ? box.y - grow : box.y;
    const text = block.paragraphs.map((paragraph) => paragraph.text).join("\n");
    context.elements.push(textElement(placed, { x: alignedX(block, lead), y, width: block.width, height }, lead, text, frame.anchor));
    return;
  }

  let y = frame.anchor === "middle" ? box.y + (box.height - layout.height) / 2 : frame.anchor === "bottom" ? box.y + box.height - layout.height : box.y;
  for (const block of layout.blocks) {
    y += block.spaceBefore;
    const lead = block.paragraphs.find((paragraph) => !paragraph.empty) ?? block.paragraphs[0];
    const text = block.paragraphs.map((paragraph) => paragraph.text).join("\n");
    context.elements.push(textElement(placed, { x: alignedX(block, lead), y, width: block.width, height: block.height + 1 }, lead, text, "top"));
    y += block.height;
  }
}

const ANCHORS: Record<string, TextElement["verticalAlign"]> = { t: "top", ctr: "middle", b: "bottom", just: "middle", dist: "middle" };

// bodyPr settings, the shape's over its layout's over its master's.
function bodySettings(bodies: (Element | undefined)[]) {
  const value = (name: string) => first(bodies.map((body) => attr(body, name)));
  const autofit = first(bodies.map((body) => q(body, "a:normAutofit") ?? q(body, "a:spAutoFit") ?? q(body, "a:noAutofit")));
  return {
    insets: {
      left: Number(value("lIns") ?? 91440),
      top: Number(value("tIns") ?? 45720),
      right: Number(value("rIns") ?? 91440),
      bottom: Number(value("bIns") ?? 45720),
    },
    anchor: ANCHORS[value("anchor") ?? "t"] ?? "top",
    wrap: value("wrap") !== "none",
    vertical: value("vert"),
    fontScale: is(autofit, "a:normAutofit") ? (numAttr(autofit, "fontScale") ?? 100000) / 100000 : 1,
    spacingReduction: is(autofit, "a:normAutofit") ? (numAttr(autofit, "lnSpcReduction") ?? 0) / 100000 : 0,
  };
}

function addTextBody(context: SlideContext, txBody: Element, shape: Placed, bodies: (Element | undefined)[], sources: StyleSource[]) {
  const scale = context.pixelsPerEmu;
  const settings = bodySettings([q(txBody, "a:bodyPr"), ...bodies]);
  let placed = shape;
  // Vertical text: the text frame turned a quarter.
  if (settings.vertical === "vert" || settings.vertical === "eaVert" || settings.vertical === "vert270" || settings.vertical === "mongolianVert") {
    placed = { ...shape, width: shape.height, height: shape.width, rotation: shape.rotation + (settings.vertical === "vert270" ? 270 : 90) };
  }
  const paragraphs = readParagraphs(txBody, context, { sources, fontScale: settings.fontScale, spacingReduction: settings.spacingReduction });
  if (paragraphs.every((paragraph) => paragraph.empty)) return;
  const box = {
    x: settings.insets.left * scale,
    y: settings.insets.top * scale,
    width: Math.max(1, placed.width - (settings.insets.left + settings.insets.right) * scale),
    height: Math.max(1, placed.height - (settings.insets.top + settings.insets.bottom) * scale),
  };
  emitText(context, placed, { box, anchor: settings.anchor, wrap: settings.wrap }, layoutBlocks(context, paragraphs, box.width, settings.wrap));
}

// --- Pictures --------------------------------------------------------------

const IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  jpe: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  avif: "image/avif",
};
const VECTOR_TYPES = new Set(["emf", "wmf", "tif", "tiff", "wdp", "jxr", "emz", "wmz"]);

async function pictureSource(context: SlideContext, blipFill: Element, part: string, placed: Placed, ellipse: boolean): Promise<string | null> {
  const blip = q(blipFill, "a:blip");
  const embed = relAttr(blip, "embed");
  if (!embed) {
    if (relAttr(blip, "link")) context.report.add(ISSUES.linkedPicture, context.slideNumber);
    return null;
  }
  const relationship = (await context.pkg.rels(part)).get(embed);
  if (!relationship || relationship.external) {
    context.report.add(ISSUES.linkedPicture, context.slideNumber);
    return null;
  }
  const extension = relationship.target.split(".").pop()?.toLowerCase() ?? "";
  if (VECTOR_TYPES.has(extension)) {
    context.report.add(ISSUES.vectorPicture, context.slideNumber);
    return null;
  }
  const mime = IMAGE_TYPES[extension];
  const sourceRect = q(blipFill, "a:srcRect");
  const crop = {
    left: (numAttr(sourceRect, "l") ?? 0) / 100000,
    top: (numAttr(sourceRect, "t") ?? 0) / 100000,
    right: (numAttr(sourceRect, "r") ?? 0) / 100000,
    bottom: (numAttr(sourceRect, "b") ?? 0) / 100000,
  };
  const colorChange = q(blip, "a:clrChange");
  const transparentColor = colorChange && (readColor(q(colorChange, "a:clrTo"), context.colors)?.alpha ?? 1) === 0
    ? readColor(q(colorChange, "a:clrFrom"), context.colors)?.hex
    : undefined;
  const grayscale = Boolean(q(blip, "a:grayscl"));
  const key = [relationship.target, crop.left, crop.top, crop.right, crop.bottom, placed.flipH, placed.flipV, Math.round(placed.width), Math.round(placed.height), ellipse, transparentColor, grayscale].join("|");
  let pending = context.images.get(key);
  if (!pending) {
    pending = (async () => {
      const bytes = await context.pkg.bytes(relationship.target);
      if (!bytes || !mime) return null;
      return context.env.prepareImage({ bytes, mime, crop, flipH: placed.flipH, flipV: placed.flipV, width: placed.width, height: placed.height, ellipse, transparentColor, grayscale });
    })();
    context.images.set(key, pending);
  }
  const source = await pending;
  if (!source) context.report.add(ISSUES.brokenPicture, context.slideNumber);
  return source;
}

async function addPictureFill(context: SlideContext, blipFill: Element, part: string, placed: Placed, geometry: Element | undefined, opacity: number) {
  const preset = attr(geometry, "prst");
  const square = Math.abs(placed.width - placed.height) < 1;
  const ellipse = preset === "ellipse" && !square;
  const source = await pictureSource(context, blipFill, part, placed, ellipse);
  if (!source) return;
  const adjustments = readAdjustments(geometry);
  const cornerRadius = preset === "roundRect"
    ? Math.min(placed.width, placed.height) * ((adjustments.adj ?? 16667) / 100000)
    : preset === "ellipse" && square ? placed.width / 2 : 0;
  const amount = numAttr(q(q(blipFill, "a:blip"), "a:alphaModFix"), "amt");
  const image: ImageElement = {
    id: createUniqueId("element"),
    type: "image",
    ...elementBox(placed, { x: 0, y: 0, width: placed.width, height: placed.height }),
    opacity: round(opacity * (amount === undefined ? 1 : amount / 100000), 3),
    src: source,
    cornerRadius: round(cornerRadius),
  };
  context.elements.push(image);
}

// --- Shapes ----------------------------------------------------------------

function nativeShape(preset: string | undefined): { type: ShapeElement["shapeType"]; radius?: (placed: Placed, adjustments: Record<string, number>) => number } | null {
  switch (preset ?? "rect") {
    case "rect":
    case "flowChartProcess":
      return { type: "rectangle" };
    case "roundRect":
    case "flowChartAlternateProcess":
      return { type: "roundedRectangle", radius: (placed, adjustments) => Math.min(placed.width, placed.height) * ((adjustments.adj ?? 16667) / 100000) };
    case "flowChartTerminator":
      return { type: "roundedRectangle", radius: (placed) => Math.min(placed.width, placed.height) / 2 };
    case "ellipse":
    case "flowChartConnector":
      return { type: "circle" };
    default:
      return null;
  }
}

const LINE_PRESETS = new Set(["line", "straightConnector1"]);

function shapeElement(placed: Placed, type: ShapeElement["shapeType"], fill: Fill, line: Line | null, cornerRadius?: number): ShapeElement {
  const solid = fill.kind === "solid" ? fill : null;
  return {
    id: createUniqueId("element"),
    type: "shape",
    ...elementBox(placed, { x: 0, y: 0, width: placed.width, height: placed.height }),
    opacity: round(solid ? solid.color.alpha : line ? line.color.alpha : 1, 3),
    shapeType: type,
    fill: solid ? solid.color.hex : "transparent",
    stroke: line ? line.color.hex : "transparent",
    strokeWidth: line ? round(line.width) : 0,
    ...(cornerRadius ? { cornerRadius: round(cornerRadius) } : {}),
    ...(line?.dashed ? { dashed: true } : {}),
  };
}

// Paths drawn into a picture that turns with the shape.
async function addDrawing(context: SlideContext, placed: Placed, paths: ShapePath[], fill: Fill, line: Line | null, extra: number) {
  const inset = Math.ceil((line ? line.width : 0) / 2 + extra + 1);
  const fillColor = fill.kind === "solid" ? cssColor(fill.color) : null;
  const strokeColor = line ? cssColor(line.color) : null;
  const source = await context.env.drawShape({
    width: placed.width + inset * 2,
    height: placed.height + inset * 2,
    inset,
    flipH: placed.flipH,
    flipV: placed.flipV,
    paths: paths.map((path) => ({
      d: path.d,
      fill: path.fill ? fillColor : null,
      stroke: path.stroke ? strokeColor : null,
      strokeWidth: line?.width ?? 0,
      dashed: line?.dashed ?? false,
    })),
  });
  if (!source) return;
  context.elements.push({
    id: createUniqueId("element"),
    type: "image",
    ...elementBox(placed, { x: -inset, y: -inset, width: placed.width + inset * 2, height: placed.height + inset * 2 }),
    opacity: 1,
    src: source,
    cornerRadius: 0,
  });
}

function arrowPaths(line: Line, start: [number, number], startFrom: [number, number], end: [number, number], endFrom: [number, number]): ShapePath[] {
  const result: ShapePath[] = [];
  if (line.head) result.push({ d: arrowHeadPath(start, startFrom, line.width * line.headSize, line.width * line.headSize), fill: true, stroke: false });
  if (line.tail) result.push({ d: arrowHeadPath(end, endFrom, line.width * line.tailSize, line.width * line.tailSize), fill: true, stroke: false });
  return result;
}

// A point given relative to a frame's unrotated top-left, on the slide.
function framePoint(frame: Placed, x: number, y: number): [number, number] {
  const radians = (frame.rotation * Math.PI) / 180;
  const localX = x - frame.width / 2;
  const localY = y - frame.height / 2;
  return [frame.centerX + localX * Math.cos(radians) - localY * Math.sin(radians), frame.centerY + localX * Math.sin(radians) + localY * Math.cos(radians)];
}

// A part of a frame (a table cell) as a frame of its own.
function childFrame(frame: Placed, box: Box): Placed {
  const [centerX, centerY] = framePoint(frame, box.x + box.width / 2, box.y + box.height / 2);
  return { ...frame, centerX, centerY, width: box.width, height: box.height };
}

// A straight line between two slide points: a rectangle with no height,
// turned from its start toward its end.
function addRule(context: SlideContext, from: [number, number], to: [number, number], line: Line) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = Math.hypot(dx, dy);
  if (length < 0.5) return;
  const angle = (((Math.atan2(dy, dx) * 180) / Math.PI) + 360) % 360;
  context.elements.push({
    id: createUniqueId("element"),
    type: "shape",
    x: round(from[0]),
    y: round(from[1]),
    width: round(length),
    height: 0,
    rotation: round(angle > 359.99 ? 0 : angle),
    opacity: round(line.color.alpha, 3),
    shapeType: "rectangle",
    fill: "transparent",
    stroke: line.color.hex,
    strokeWidth: round(line.width),
    ...(line.dashed ? { dashed: true } : {}),
  });
}

async function addLine(context: SlideContext, placed: Placed, line: Line | null, preset: string, adjustments: Record<string, number>) {
  if (!line) return;
  const { width: w, height: h } = placed;
  const arrows = Boolean(line.head || line.tail);

  if (LINE_PRESETS.has(preset) && !arrows) {
    // A flipped line runs between the other two corners.
    const startX = placed.flipH ? w : 0;
    const startY = placed.flipV ? h : 0;
    addRule(context, framePoint(placed, startX, startY), framePoint(placed, w - startX, h - startY), line);
    return;
  }

  // Lines with arrowheads and bent or curved connectors are drawn.
  let paths: ShapePath[];
  if (LINE_PRESETS.has(preset)) {
    paths = [{ d: `M 0 0 L ${round(w)} ${round(h)}`, fill: false, stroke: true }, ...arrowPaths(line, [0, 0], [w, h], [w, h], [0, 0])];
  } else {
    paths = presetPaths(preset, w, h, adjustments) ?? [{ d: `M 0 0 L ${round(w)} ${round(h)}`, fill: false, stroke: true }];
    const middle = w * ((adjustments.adj1 ?? 50000) / 100000);
    if (preset === "bentConnector2") paths.push(...arrowPaths(line, [0, 0], [w, 0], [w, h], [w, 0]));
    else if (preset === "bentConnector3") paths.push(...arrowPaths(line, [0, 0], [middle, 0], [w, h], [middle, h]));
    else if (preset.startsWith("curvedConnector")) paths.push(...arrowPaths(line, [0, 0], [w / 2, 0], [w, h], [w / 2, h]));
  }
  await addDrawing(context, placed, paths, { kind: "none" }, line, arrows ? line.width * Math.max(line.headSize, line.tailSize) : 0);
}

interface WalkState {
  part: Part;
  transform: Transform;
  groupFill?: Fill;
}

async function addShape(context: SlideContext, node: Element, state: WalkState) {
  const { cNvPr, nvPr } = nonVisual(node);
  if (boolAttr(cNvPr, "hidden")) return;
  const placeholder = placeholderOf(nvPr);
  // Placeholders on layouts and masters are prompts, not content.
  if (placeholder && state.part.level !== "slide") return;
  const inherited = placeholder ? inheritedPlaceholders(context, placeholder) : { type: "", nodes: [] };
  const shapeProps = [q(node, "p:spPr"), ...inherited.nodes.map((item) => q(item, "p:spPr"))];
  const placed = place(first(shapeProps.map((props) => q(props, "a:xfrm"))), state.transform);
  if (!placed) return;

  const style = q(node, "p:style") ?? first(inherited.nodes.map((item) => q(item, "p:style")));
  const geometry = first(shapeProps.map((props) => q(props, "a:prstGeom") ?? q(props, "a:custGeom")));
  let fill = first(shapeProps.map((props) => readFill(props, context.colors, state.part.path))) ?? styleFill(style, context.theme, context.colors, context.themePart) ?? { kind: "none" as const };
  if (fill.kind === "group") fill = state.groupFill ?? { kind: "none" };
  if (fill.kind === "solid" && fill.gradient) context.report.add(ISSUES.gradient, context.slideNumber);
  const line = readLine(first(shapeProps.map((props) => q(props, "a:ln"))), style, context.theme, context.colors, context.pixelsPerEmu);
  const preset = is(geometry, "a:prstGeom") ? attr(geometry, "prst") : undefined;
  const adjustments = readAdjustments(geometry);
  const visibleFill = fill.kind === "picture" || (fill.kind === "solid" && fill.color.alpha > 0);

  if (preset && (LINE_PRESETS.has(preset) || preset.includes("Connector"))) {
    await addLine(context, placed, line, preset, adjustments);
  } else if (visibleFill || line) {
    const native = is(geometry, "a:custGeom") ? null : nativeShape(preset);
    if (fill.kind === "picture") {
      await addPictureFill(context, fill.blipFill, fill.part, placed, geometry, 1);
      if (line) context.elements.push(shapeElement(placed, native?.type ?? "rectangle", { kind: "none" }, line, native?.radius?.(placed, adjustments)));
    } else if (native) {
      context.elements.push(shapeElement(placed, native.type, fill, line, native.radius?.(placed, adjustments)));
    } else {
      const paths = is(geometry, "a:custGeom")
        ? customPaths(geometry as Element, placed.width, placed.height, placed.extWidth, placed.extHeight)
        : presetPaths(preset ?? "rect", placed.width, placed.height, adjustments);
      if (paths && paths.length > 0) {
        await addDrawing(context, placed, paths, fill, line, 0);
      } else {
        context.report.add(ISSUES.unknownShape, context.slideNumber);
        context.elements.push(shapeElement(placed, "rectangle", fill, line));
      }
    }
  }

  const txBody = q(node, "p:txBody");
  if (txBody) {
    const kind = placeholder ? masterType(inherited.type) : "other";
    const masterStyle = kind === "title" ? q(context.txStyles, "p:titleStyle") : kind === "body" ? q(context.txStyles, "p:bodyStyle") : q(context.txStyles, "p:otherStyle");
    const fontReference = q(style, "a:fontRef");
    const referenceProps: ParaProps | undefined = fontReference
      ? { run: defined({ font: attr(fontReference, "idx") === "major" ? "+mj-lt" : attr(fontReference, "idx") === "minor" ? "+mn-lt" : undefined, color: readColor(fontReference, context.colors) }) }
      : undefined;
    const sources: StyleSource[] = [
      ...(context.defaultTextStyle ? [context.defaultTextStyle] : []),
      ...(masterStyle ? [masterStyle] : []),
      ...(referenceProps ? [referenceProps] : []),
      ...inherited.nodes.map((item) => q(item, "p:txBody", "a:lstStyle")).filter((item): item is Element => Boolean(item)).reverse(),
    ];
    addTextBody(context, txBody, placed, inherited.nodes.map((item) => q(item, "p:txBody", "a:bodyPr")), sources);
  }
}

async function addPicture(context: SlideContext, node: Element, state: WalkState) {
  const { cNvPr, nvPr } = nonVisual(node);
  if (boolAttr(cNvPr, "hidden")) return;
  const placeholder = placeholderOf(nvPr);
  if (placeholder && state.part.level !== "slide") return;
  const inherited = placeholder ? inheritedPlaceholders(context, placeholder) : { type: "", nodes: [] };
  const shapeProps = q(node, "p:spPr");
  const placed = place(q(shapeProps, "a:xfrm") ?? first(inherited.nodes.map((item) => q(item, "p:spPr", "a:xfrm"))), state.transform);
  if (!placed) return;
  if (q(nvPr, "a:videoFile") || q(nvPr, "a:audioFile") || q(nvPr, "a:quickTimeFile")) context.report.add(ISSUES.video, context.slideNumber);

  const geometry = q(shapeProps, "a:prstGeom") ?? q(shapeProps, "a:custGeom");
  const blipFill = q(node, "p:blipFill");
  if (blipFill) await addPictureFill(context, blipFill, state.part.path, placed, geometry, 1);
  const line = readLine(q(shapeProps, "a:ln"), q(node, "p:style"), context.theme, context.colors, context.pixelsPerEmu);
  if (line) {
    const native = nativeShape(attr(geometry, "prst"));
    context.elements.push(shapeElement(placed, native?.type ?? "rectangle", { kind: "none" }, line, native?.radius?.(placed, readAdjustments(geometry))));
  }
}

// --- Tables ----------------------------------------------------------------

interface CellStyle {
  fill?: Fill;
  borders: Partial<Record<"left" | "right" | "top" | "bottom" | "insideH" | "insideV", Element>>;
  bold?: boolean;
  italic?: boolean;
  color?: Color;
}

function tableStyleParts(style: Element | undefined, row: number, column: number, rows: number, columns: number, flags: Record<string, boolean>) {
  if (!style) return [];
  const names = ["wholeTbl"];
  const bodyRow = row - (flags.firstRow ? 1 : 0);
  const bodyColumn = column - (flags.firstCol ? 1 : 0);
  if (flags.bandRow && bodyRow >= 0) names.push(bodyRow % 2 === 0 ? "band1H" : "band2H");
  if (flags.bandCol && bodyColumn >= 0) names.push(bodyColumn % 2 === 0 ? "band1V" : "band2V");
  if (flags.lastCol && column === columns - 1) names.push("lastCol");
  if (flags.firstCol && column === 0) names.push("firstCol");
  if (flags.lastRow && row === rows - 1) names.push("lastRow");
  if (flags.firstRow && row === 0) names.push("firstRow");
  return names.map((name) => q(style, `a:${name}`)).filter((part): part is Element => Boolean(part));
}

function cellStyle(context: SlideContext, parts: Element[]): CellStyle {
  const result: CellStyle = { borders: {} };
  for (const part of parts) {
    const cell = q(part, "a:tcStyle");
    const fillContainer = q(cell, "a:fill");
    const fill = readFill(fillContainer, context.colors, "") ?? (q(cell, "a:fillRef") ? styleFill(cell, context.theme, context.colors, context.themePart) : undefined);
    if (fill) result.fill = fill;
    for (const side of ["left", "right", "top", "bottom", "insideH", "insideV"] as const) {
      const border = q(cell, "a:tcBdr", `a:${side}`);
      if (border) result.borders[side] = border;
    }
    const text = q(part, "a:tcTxStyle");
    if (text) {
      if (attr(text, "b")) result.bold = attr(text, "b") === "on";
      if (attr(text, "i")) result.italic = attr(text, "i") === "on";
      const color = readColor(text, context.colors) ?? readColor(q(text, "a:fontRef"), context.colors);
      if (color) result.color = color;
    }
  }
  return result;
}

function borderLine(context: SlideContext, element: Element | undefined, scale: number): Line | null {
  if (!element) return null;
  if (is(element, "a:ln") || element.localName.startsWith("ln")) return readLine(element, undefined, context.theme, context.colors, scale);
  const ln = q(element, "a:ln");
  if (ln) return readLine(ln, undefined, context.theme, context.colors, scale);
  const reference = q(element, "a:lnRef");
  return reference ? readLine(undefined, element, context.theme, context.colors, scale) : null;
}

async function addTable(context: SlideContext, table: Element, placed: Placed, scale: number) {
  const properties = q(table, "a:tblPr");
  const flags = Object.fromEntries(["firstRow", "lastRow", "firstCol", "lastCol", "bandRow", "bandCol"].map((name) => [name, boolAttr(properties, name) ?? false]));
  const styleId = q(properties, "a:tableStyleId")?.textContent?.trim();
  const style = styleId ? context.tableStyles.find((item) => attr(item, "styleId") === styleId) : undefined;
  const columns = qa(q(table, "a:tblGrid"), "a:gridCol").map((column) => (numAttr(column, "w") ?? 0) * scale);
  const rows = qa(table, "a:tr");
  const heights = rows.map((row) => (numAttr(row, "h") ?? 0) * scale);
  const columnX = columns.map((_, index) => columns.slice(0, index).reduce((sum, width) => sum + width, 0));

  interface Cell { row: number; column: number; columnSpan: number; rowSpan: number; node: Element; style: CellStyle; margins: Box; anchor: TextElement["verticalAlign"]; paragraphs: Paragraph[] }
  const cells: Cell[] = [];
  rows.forEach((row, rowIndex) => {
    qa(row, "a:tc").forEach((node, columnIndex) => {
      if (boolAttr(node, "hMerge") || boolAttr(node, "vMerge")) return;
      const cellProps = q(node, "a:tcPr");
      const styleOfCell = cellStyle(context, tableStyleParts(style, rowIndex, columnIndex, rows.length, columns.length, flags));
      const textProps: ParaProps = { run: defined({ bold: styleOfCell.bold, italic: styleOfCell.italic, color: styleOfCell.color }) };
      const sources: StyleSource[] = [
        ...(context.defaultTextStyle ? [context.defaultTextStyle] : []),
        ...(q(context.txStyles, "p:otherStyle") ? [q(context.txStyles, "p:otherStyle") as Element] : []),
        textProps,
      ];
      const txBody = q(node, "a:txBody");
      cells.push({
        row: rowIndex,
        column: columnIndex,
        columnSpan: Math.max(1, numAttr(node, "gridSpan") ?? 1),
        rowSpan: Math.max(1, numAttr(node, "rowSpan") ?? 1),
        node,
        style: styleOfCell,
        margins: {
          x: (numAttr(cellProps, "marL") ?? 91440) * scale,
          y: (numAttr(cellProps, "marT") ?? 45720) * scale,
          width: (numAttr(cellProps, "marR") ?? 91440) * scale,
          height: (numAttr(cellProps, "marB") ?? 45720) * scale,
        },
        anchor: ANCHORS[attr(cellProps, "anchor") ?? "t"] ?? "top",
        paragraphs: txBody ? readParagraphs(txBody, context, { sources, fontScale: 1, spacingReduction: 0 }) : [],
      });
    });
  });

  const widthOf = (cell: Cell) => columns.slice(cell.column, cell.column + cell.columnSpan).reduce((sum, width) => sum + width, 0);
  // Rows grow to fit their text, as in PowerPoint.
  for (const cell of cells) {
    if (cell.rowSpan !== 1 || cell.paragraphs.every((paragraph) => paragraph.empty)) continue;
    const layout = layoutBlocks(context, cell.paragraphs, Math.max(1, widthOf(cell) - cell.margins.x - cell.margins.width), true);
    heights[cell.row] = Math.max(heights[cell.row], layout.height + cell.margins.y + cell.margins.height);
  }
  const rowY = heights.map((_, index) => heights.slice(0, index).reduce((sum, height) => sum + height, 0));
  // The table keeps its top-left corner; its size comes from its columns
  // and (grown) rows.
  const width = columns.reduce((sum, column) => sum + column, 0);
  const height = heights.reduce((sum, row) => sum + row, 0);
  const tableFrame = childFrame(placed, { x: 0, y: 0, width, height });

  const borders: { from: [number, number]; to: [number, number]; line: Line }[] = [];
  for (const cell of cells) {
    const box = { x: columnX[cell.column] ?? 0, y: rowY[cell.row] ?? 0, width: widthOf(cell), height: heights.slice(cell.row, cell.row + cell.rowSpan).reduce((sum, row) => sum + row, 0) };
    const cellProps = q(cell.node, "a:tcPr");
    const fill = readFill(cellProps, context.colors, "") ?? cell.style.fill;
    if (fill?.kind === "solid" && fill.gradient) context.report.add(ISSUES.gradient, context.slideNumber);
    if (fill?.kind === "solid" && fill.color.alpha > 0) context.elements.push(shapeElement(childFrame(tableFrame, box), "rectangle", fill, null));

    const lastColumn = cell.column + cell.columnSpan >= columns.length;
    const lastRow = cell.row + cell.rowSpan >= rows.length;
    const side = (own: string, outer: "left" | "right" | "top" | "bottom", inner: "insideH" | "insideV", isOuter: boolean) =>
      borderLine(context, q(cellProps, `a:${own}`) ?? (isOuter ? cell.style.borders[outer] : cell.style.borders[inner]), scale);
    const edges: [Line | null, [number, number], [number, number]][] = [
      [side("lnT", "top", "insideH", cell.row === 0), [box.x, box.y], [box.x + box.width, box.y]],
      [side("lnL", "left", "insideV", cell.column === 0), [box.x, box.y], [box.x, box.y + box.height]],
    ];
    if (lastColumn) edges.push([side("lnR", "right", "insideV", true), [box.x + box.width, box.y], [box.x + box.width, box.y + box.height]]);
    if (lastRow) edges.push([side("lnB", "bottom", "insideH", true), [box.x, box.y + box.height], [box.x + box.width, box.y + box.height]]);
    for (const [line, from, to] of edges) if (line) borders.push({ from, to, line });

    if (cell.paragraphs.some((paragraph) => !paragraph.empty)) {
      const textBox = { x: box.x + cell.margins.x, y: box.y + cell.margins.y, width: Math.max(1, box.width - cell.margins.x - cell.margins.width), height: Math.max(1, box.height - cell.margins.y - cell.margins.height) };
      emitText(context, tableFrame, { box: textBox, anchor: cell.anchor, wrap: true }, layoutBlocks(context, cell.paragraphs, textBox.width, true));
    }
  }

  // Borders on top of the cells.
  for (const border of borders) {
    addRule(context, framePoint(tableFrame, ...border.from), framePoint(tableFrame, ...border.to), border.line);
  }
}

async function addGraphicFrame(context: SlideContext, node: Element, state: WalkState) {
  const { cNvPr } = nonVisual(node);
  if (boolAttr(cNvPr, "hidden")) return;
  const data = q(node, "a:graphic", "a:graphicData");
  const uri = attr(data, "uri") ?? "";
  if (uri.endsWith("/table")) {
    const placed = place(q(node, "p:xfrm"), state.transform);
    const table = q(data, "a:tbl");
    if (placed && table) await addTable(context, table, placed, (state.transform.scaleX + state.transform.scaleY) / 2);
  } else if (uri.includes("/chart")) {
    context.report.add(ISSUES.chart, context.slideNumber);
  } else if (uri.includes("/diagram")) {
    context.report.add(ISSUES.smartArt, context.slideNumber);
  } else {
    // An embedded object (Excel, Word…) shows its picture.
    const picture = data?.getElementsByTagNameNS(NS.p, "pic")[0];
    if (picture) await addPicture(context, picture, state);
    else context.report.add(ISSUES.object, context.slideNumber);
  }
}

async function walk(context: SlideContext, tree: Element, state: WalkState) {
  for (const node of shapeTreeChildren(tree)) {
    if (node.namespaceURI !== NS.p) continue;
    switch (node.localName) {
      case "sp":
      case "cxnSp":
        await addShape(context, node, state);
        break;
      case "pic":
        await addPicture(context, node, state);
        break;
      case "grpSp": {
        if (boolAttr(nonVisual(node).cNvPr, "hidden")) break;
        const groupProps = q(node, "p:grpSpPr");
        const xfrm = q(groupProps, "a:xfrm");
        const groupFill = readFill(groupProps, context.colors, state.part.path);
        await walk(context, node, {
          ...state,
          transform: xfrm ? groupTransform(state.transform, xfrm) : state.transform,
          groupFill: groupFill && groupFill.kind !== "group" ? groupFill : state.groupFill,
        });
        break;
      }
      case "graphicFrame":
        await addGraphicFrame(context, node, state);
        break;
      case "contentPart":
        context.report.add(ISSUES.ink, context.slideNumber);
        break;
    }
  }
}

// --- Slides ----------------------------------------------------------------

async function readBackground(context: SlideContext, parts: { document: Document | null; part: Part }[], area: Placed): Promise<string> {
  for (const { document, part } of parts) {
    const background = q(document?.documentElement, "p:cSld", "p:bg");
    if (!background) continue;
    let fill: Fill | undefined;
    const properties = q(background, "p:bgPr");
    if (properties) {
      fill = readFill(properties, context.colors, part.path);
    } else {
      const reference = q(background, "p:bgRef");
      const index = numAttr(reference, "idx") ?? 0;
      const color = readColor(reference, context.colors);
      const themeFill = index >= 1001 ? context.theme.backgroundFillStyles[index - 1001] : index > 0 ? context.theme.fillStyles[index - 1] : undefined;
      fill = (themeFill ? fillFromElement(themeFill, { ...context.colors, placeholder: color }, context.themePart) : undefined)
        ?? (color ? { kind: "solid", color, gradient: false } : undefined);
    }
    if (!fill) continue;
    if (fill.kind === "solid") {
      if (fill.gradient) context.report.add(ISSUES.gradient, context.slideNumber);
      return fill.color.hex;
    }
    if (fill.kind === "picture") {
      const start = context.elements.length;
      await addPictureFill(context, fill.blipFill, fill.part, area, undefined, 1);
      const image = context.elements[start];
      if (image) image.role = "background";
      return "#FFFFFF";
    }
    return "#FFFFFF";
  }
  return "#FFFFFF";
}

async function hasNotes(pkg: PptxPackage, slidePath: string) {
  const notes = await pkg.relOfType(slidePath, "/notesSlide");
  if (!notes) return false;
  const document = await pkg.xml(notes.target);
  const tree = q(document?.documentElement, "p:cSld", "p:spTree");
  return shapeTreeChildren(tree as Element).some((node) => placeholderOf(nonVisual(node).nvPr)?.type === "body" && (q(node, "p:txBody")?.textContent ?? "").trim() !== "");
}

export async function importPptx(data: ArrayBuffer | Uint8Array, fileName: string, env: PptxImportEnv, options: PptxImportOptions = {}): Promise<PptxImportResult> {
  const pkg = await PptxPackage.open(data, env.parseXml);
  const presentationPath = "ppt/presentation.xml";
  const presentationXml = (await pkg.xml(presentationPath))?.documentElement;
  if (!presentationXml) throw new Error("This PowerPoint file is damaged.");

  const size = q(presentationXml, "p:sldSz");
  const slideWidth = numAttr(size, "cx") ?? 12192000;
  const slideHeight = numAttr(size, "cy") ?? 6858000;
  const scale = Math.min(PRESENTATION_WIDTH / slideWidth, PRESENTATION_HEIGHT / slideHeight);
  const offsetX = (PRESENTATION_WIDTH - slideWidth * scale) / 2;
  const offsetY = (PRESENTATION_HEIGHT - slideHeight * scale) / 2;
  const root = rootTransform(scale, offsetX, offsetY);
  const area: Placed = { centerX: PRESENTATION_WIDTH / 2, centerY: PRESENTATION_HEIGHT / 2, width: slideWidth * scale, height: slideHeight * scale, rotation: 0, flipH: false, flipV: false, extWidth: slideWidth, extHeight: slideHeight };

  const relationships = await pkg.rels(presentationPath);
  const slidePaths = qa(q(presentationXml, "p:sldIdLst"), "p:sldId")
    .map((slide) => relationships.get(relAttr(slide, "id") ?? ""))
    .filter((relationship): relationship is NonNullable<typeof relationship> => Boolean(relationship) && !relationship?.external)
    .map((relationship) => relationship.target);
  if (slidePaths.length === 0) throw new Error("This PowerPoint file has no slides.");

  const tableStylesXml = (await pkg.xml("ppt/tableStyles.xml"))?.documentElement;
  const tableStyles = qa(tableStylesXml, "a:tblStyle");
  const defaultTextStyle = q(presentationXml, "p:defaultTextStyle");
  const report = new Report();
  const images = new Map<string, Promise<string | null>>();
  const slides: Slide[] = [];
  let elementCount = 0;

  for (const [index, slidePath] of slidePaths.entries()) {
    const slideNumber = index + 1;
    const slideXml = await pkg.xml(slidePath);
    const layoutPath = (await pkg.relOfType(slidePath, "/slideLayout"))?.target;
    const layoutXml = layoutPath ? await pkg.xml(layoutPath) : null;
    const masterPath = layoutPath ? (await pkg.relOfType(layoutPath, "/slideMaster"))?.target : undefined;
    const masterXml = masterPath ? await pkg.xml(masterPath) : null;
    const themePath = masterPath ? (await pkg.relOfType(masterPath, "/theme"))?.target : undefined;
    const theme = readTheme(themePath ? await pkg.xml(themePath) : null);

    let colorMap = readColorMap(q(masterXml?.documentElement, "p:clrMap"));
    for (const document of [layoutXml, slideXml]) {
      const override = q(document?.documentElement, "p:clrMapOvr", "a:overrideClrMapping");
      if (override) colorMap = readColorMap(override, colorMap);
    }

    const context: SlideContext = {
      pkg,
      env,
      report,
      slideNumber,
      theme,
      themePart: themePath ?? "",
      colors: { scheme: theme.scheme, map: colorMap },
      pointSize: 12700 * scale,
      pixelsPerEmu: scale,
      txStyles: q(masterXml?.documentElement, "p:txStyles"),
      defaultTextStyle,
      layoutPlaceholders: placeholdersOf(layoutXml),
      masterPlaceholders: placeholdersOf(masterXml),
      tableStyles,
      elements: [],
      images,
    };

    const slideRoot = slideXml?.documentElement;
    if (attr(slideRoot, "show") === "0") report.add(ISSUES.hidden, slideNumber);
    const parts = [
      { document: slideXml, part: { path: slidePath, level: "slide" as const } },
      { document: layoutXml, part: { path: layoutPath ?? "", level: "layout" as const } },
      { document: masterXml, part: { path: masterPath ?? "", level: "master" as const } },
    ];
    const background = await readBackground(context, parts, area);

    // Master shapes, then layout shapes, then the slide's own.
    const showLayout = attr(slideRoot, "showMasterSp") !== "0";
    const showMaster = showLayout && attr(layoutXml?.documentElement, "showMasterSp") !== "0";
    for (const { document, part } of [...parts].reverse()) {
      if ((part.level === "master" && !showMaster) || (part.level === "layout" && !showLayout)) continue;
      const tree = q(document?.documentElement, "p:cSld", "p:spTree");
      if (tree) await walk(context, tree, { part, transform: root });
    }

    if (await hasNotes(pkg, slidePath)) report.add(ISSUES.notes, slideNumber);
    elementCount += context.elements.length;
    slides.push({ id: createUniqueId("slide"), background, elements: context.elements });
    env.onProgress?.(slideNumber, slidePaths.length);
  }

  const core = (await pkg.xml("docProps/core.xml"))?.documentElement;
  const title = (core ? Array.from(core.getElementsByTagNameNS(NS.dc, "title"))[0]?.textContent?.trim() : "") || fileName.replace(/\.pptx$/i, "").trim() || "Imported presentation";

  const presentation: Presentation = {
    schemaVersion: 1,
    id: createUniqueId("presentation"),
    title,
    aspectRatio: PRESENTATION_ASPECT_RATIO,
    width: PRESENTATION_WIDTH,
    height: PRESENTATION_HEIGHT,
    ...(options.style && options.style !== "wknd-3d" ? { style: options.style } : {}),
    slides,
  };
  if (!isPresentation(presentation)) throw new Error("The PowerPoint file could not be converted.");
  return { presentation, issues: report.list(), elementCount };
}
