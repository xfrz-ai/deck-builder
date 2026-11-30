import JSZip from "jszip";

// Reading a PowerPoint package: its XML parts, the relationships between
// them, and DrawingML colors and themes. Works on any DOM implementation
// (the browser's DOMParser, or xmldom in tests), so it walks child nodes
// instead of using `children`.

export const NS = {
  a: "http://schemas.openxmlformats.org/drawingml/2006/main",
  p: "http://schemas.openxmlformats.org/presentationml/2006/main",
  r: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
  rel: "http://schemas.openxmlformats.org/package/2006/relationships",
  mc: "http://schemas.openxmlformats.org/markup-compatibility/2006",
  dc: "http://purl.org/dc/elements/1.1/",
} as const;

type Prefix = keyof typeof NS;

export function childElements(element: Element | null | undefined): Element[] {
  const result: Element[] = [];
  for (let node = element?.firstChild ?? null; node; node = node.nextSibling) {
    if (node.nodeType === 1) result.push(node as Element);
  }
  return result;
}

function matches(element: Element, step: string) {
  const [prefix, name] = step.split(":") as [Prefix, string];
  return element.namespaceURI === NS[prefix] && element.localName === name;
}

// q(shape, "p:spPr", "a:xfrm"): the first child at each step.
export function q(element: Element | null | undefined, ...steps: string[]): Element | undefined {
  let current = element ?? undefined;
  for (const step of steps) {
    current = childElements(current).find((child) => matches(child, step));
    if (!current) return undefined;
  }
  return current;
}

// Every child that matches one step.
export function qa(element: Element | null | undefined, step: string): Element[] {
  return childElements(element).filter((child) => matches(child, step));
}

export function is(element: Element | undefined, step: string) {
  return element ? matches(element, step) : false;
}

export function attr(element: Element | null | undefined, name: string): string | undefined {
  if (!element || !element.hasAttribute(name)) return undefined;
  return element.getAttribute(name) ?? undefined;
}

export function numAttr(element: Element | null | undefined, name: string): number | undefined {
  const value = attr(element, name);
  if (value === undefined) return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

export function boolAttr(element: Element | null | undefined, name: string): boolean | undefined {
  const value = attr(element, name);
  if (value === undefined) return undefined;
  return value === "1" || value === "true" || value === "on";
}

// r:embed, r:id, r:link
export function relAttr(element: Element | null | undefined, name: string): string | undefined {
  if (!element) return undefined;
  const value = element.getAttributeNS(NS.r, name);
  return value ? value : undefined;
}

// The shape tree with mc:AlternateContent resolved to its fallback, which
// every reader understands (the choice usually needs a newer one).
export function shapeTreeChildren(tree: Element): Element[] {
  const result: Element[] = [];
  for (const child of childElements(tree)) {
    if (is(child, "mc:AlternateContent")) {
      const branch = q(child, "mc:Fallback") ?? q(child, "mc:Choice");
      if (branch) result.push(...shapeTreeChildren(branch));
    } else {
      result.push(child);
    }
  }
  return result;
}

// "../media/image1.png" relative to "ppt/slides/slide1.xml" → "ppt/media/image1.png".
export function resolvePartPath(base: string, target: string) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = base.split("/").slice(0, -1);
  for (const part of target.split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
}

export interface Relationship {
  type: string;
  target: string;
  external: boolean;
}

export class PptxPackage {
  private readonly documents = new Map<string, Promise<Document | null>>();
  private readonly relationships = new Map<string, Promise<Map<string, Relationship>>>();

  private constructor(private readonly zip: JSZip, private readonly parseXml: (source: string) => Document) {}

  static async open(data: ArrayBuffer | Uint8Array, parseXml: (source: string) => Document) {
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(data);
    } catch {
      throw new Error("This file isn't a PowerPoint file (.pptx), or it is damaged.");
    }
    if (!zip.file("ppt/presentation.xml")) {
      throw new Error("This file isn't a PowerPoint presentation. Save it as .pptx and try again.");
    }
    return new PptxPackage(zip, parseXml);
  }

  xml(path: string): Promise<Document | null> {
    let pending = this.documents.get(path);
    if (!pending) {
      pending = (async () => {
        const file = this.zip.file(path);
        if (!file) return null;
        try {
          return this.parseXml(await file.async("text"));
        } catch {
          return null;
        }
      })();
      this.documents.set(path, pending);
    }
    return pending;
  }

  async bytes(path: string): Promise<Uint8Array | null> {
    const file = this.zip.file(path);
    return file ? file.async("uint8array") : null;
  }

  rels(partPath: string): Promise<Map<string, Relationship>> {
    let pending = this.relationships.get(partPath);
    if (!pending) {
      pending = (async () => {
        const slash = partPath.lastIndexOf("/");
        const relsPath = `${partPath.slice(0, slash + 1)}_rels/${partPath.slice(slash + 1)}.rels`;
        const document = await this.xml(relsPath);
        const result = new Map<string, Relationship>();
        for (const relationship of qa(document?.documentElement, "rel:Relationship")) {
          const id = attr(relationship, "Id");
          const target = attr(relationship, "Target");
          if (!id || !target) continue;
          const external = attr(relationship, "TargetMode") === "External";
          result.set(id, {
            type: attr(relationship, "Type") ?? "",
            target: external ? target : resolvePartPath(partPath, target),
            external,
          });
        }
        return result;
      })();
      this.relationships.set(partPath, pending);
    }
    return pending;
  }

  // The first relationship whose type ends with "/slideLayout", "/theme"…
  async relOfType(partPath: string, typeSuffix: string): Promise<Relationship | undefined> {
    for (const relationship of (await this.rels(partPath)).values()) {
      if (relationship.type.endsWith(typeSuffix) && !relationship.external) return relationship;
    }
    return undefined;
  }
}

// --- Colors ---------------------------------------------------------------

export interface Color {
  hex: string;
  alpha: number;
}

export interface ColorContext {
  // dk1, lt1, accent1… → "#RRGGBB"
  scheme: Record<string, string>;
  // bg1 → lt1, tx1 → dk1… (the master's color map)
  map: Record<string, string>;
  // phClr: the color a style reference passes in.
  placeholder?: Color;
}

type Rgb = [number, number, number];

const PRESET_COLORS: Record<string, string> = {
  black: "#000000",
  white: "#FFFFFF",
  red: "#FF0000",
  green: "#008000",
  blue: "#0000FF",
  yellow: "#FFFF00",
  gray: "#808080",
  grey: "#808080",
  darkGray: "#A9A9A9",
  lightGray: "#D3D3D3",
  orange: "#FFA500",
  purple: "#800080",
  navy: "#000080",
  teal: "#008080",
};

const SYSTEM_COLORS: Record<string, string> = { windowText: "#000000", window: "#FFFFFF", btnFace: "#F0F0F0", btnText: "#000000" };

function hexToRgb(hex: string | undefined): Rgb | undefined {
  const value = hex?.replace(/^#/, "");
  if (!value || !/^[0-9a-f]{6}$/i.test(value)) return undefined;
  return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
}

function clampByte(value: number) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function rgbToHex([r, g, b]: Rgb) {
  return `#${[r, g, b].map((channel) => clampByte(channel).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

function rgbToHsl([r, g, b]: Rgb): Rgb {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  if (max === min) return [0, 0, lightness];
  const delta = max - min;
  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  const hue = max === red ? (green - blue) / delta + (green < blue ? 6 : 0) : max === green ? (blue - red) / delta + 2 : (red - green) / delta + 4;
  return [hue * 60, saturation, lightness];
}

function hslToRgb([hue, saturation, lightness]: Rgb): Rgb {
  if (saturation === 0) return [lightness * 255, lightness * 255, lightness * 255];
  const q2 = lightness < 0.5 ? lightness * (1 + saturation) : lightness + saturation - lightness * saturation;
  const p2 = 2 * lightness - q2;
  const channel = (t: number) => {
    let value = t;
    if (value < 0) value += 1;
    if (value > 1) value -= 1;
    if (value < 1 / 6) return p2 + (q2 - p2) * 6 * value;
    if (value < 1 / 2) return q2;
    if (value < 2 / 3) return p2 + (q2 - p2) * (2 / 3 - value) * 6;
    return p2;
  };
  const h = (((hue % 360) + 360) % 360) / 360;
  return [channel(h + 1 / 3) * 255, channel(h) * 255, channel(h - 1 / 3) * 255];
}

function linearToSrgb(value: number) {
  const clamped = Math.max(0, Math.min(1, value));
  return (clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055) * 255;
}

const COLOR_TAGS = new Set(["srgbClr", "schemeClr", "sysClr", "prstClr", "scrgbClr", "hslClr"]);

// The color element inside a fill (a:solidFill, a:fgClr, a:buClr…).
export function readColor(parent: Element | null | undefined, context: ColorContext): Color | undefined {
  const element = childElements(parent).find((child) => child.namespaceURI === NS.a && COLOR_TAGS.has(child.localName));
  if (!element) return undefined;

  let rgb: Rgb | undefined;
  let alpha = 1;
  switch (element.localName) {
    case "srgbClr":
      rgb = hexToRgb(attr(element, "val"));
      break;
    case "sysClr":
      rgb = hexToRgb(attr(element, "lastClr")) ?? hexToRgb(SYSTEM_COLORS[attr(element, "val") ?? ""]);
      break;
    case "prstClr":
      rgb = hexToRgb(PRESET_COLORS[attr(element, "val") ?? ""]);
      break;
    case "scrgbClr":
      rgb = [
        linearToSrgb((numAttr(element, "r") ?? 0) / 100000),
        linearToSrgb((numAttr(element, "g") ?? 0) / 100000),
        linearToSrgb((numAttr(element, "b") ?? 0) / 100000),
      ];
      break;
    case "hslClr":
      rgb = hslToRgb([(numAttr(element, "hue") ?? 0) / 60000, (numAttr(element, "sat") ?? 0) / 100000, (numAttr(element, "lum") ?? 0) / 100000]);
      break;
    case "schemeClr": {
      const value = attr(element, "val") ?? "";
      if (value === "phClr") {
        if (!context.placeholder) return undefined;
        rgb = hexToRgb(context.placeholder.hex);
        alpha = context.placeholder.alpha;
      } else {
        rgb = hexToRgb(context.scheme[context.map[value] ?? value]);
      }
      break;
    }
  }
  if (!rgb) return undefined;

  for (const modifier of childElements(element)) {
    const value = (numAttr(modifier, "val") ?? 0) / 100000;
    switch (modifier.localName) {
      case "alpha":
        alpha = value;
        break;
      case "alphaMod":
        alpha *= value;
        break;
      case "alphaOff":
        alpha += value;
        break;
      case "tint":
        rgb = rgb.map((channel) => channel + (255 - channel) * (1 - value)) as Rgb;
        break;
      case "shade":
        rgb = rgb.map((channel) => channel * value) as Rgb;
        break;
      case "lumMod":
      case "lumOff":
      case "satMod":
      case "satOff":
      case "hueOff": {
        const hsl = rgbToHsl(rgb);
        if (modifier.localName === "lumMod") hsl[2] *= value;
        if (modifier.localName === "lumOff") hsl[2] += value;
        if (modifier.localName === "satMod") hsl[1] *= value;
        if (modifier.localName === "satOff") hsl[1] += value;
        if (modifier.localName === "hueOff") hsl[0] += (numAttr(modifier, "val") ?? 0) / 60000;
        hsl[1] = Math.max(0, Math.min(1, hsl[1]));
        hsl[2] = Math.max(0, Math.min(1, hsl[2]));
        rgb = hslToRgb(hsl);
        break;
      }
      case "inv":
        rgb = rgb.map((channel) => 255 - channel) as Rgb;
        break;
      case "gray": {
        const gray: number = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114;
        rgb = [gray, gray, gray];
        break;
      }
    }
  }
  return { hex: rgbToHex(rgb), alpha: Math.max(0, Math.min(1, alpha)) };
}

// A gradient as one color: the average of its stops.
export function averageGradient(gradFill: Element, context: ColorContext): Color | undefined {
  const stops = qa(q(gradFill, "a:gsLst"), "a:gs").map((stop) => readColor(stop, context)).filter((color): color is Color => Boolean(color));
  if (stops.length === 0) return undefined;
  const sum = stops.reduce<[number, number, number, number]>((total, color) => {
    const rgb = hexToRgb(color.hex) ?? [0, 0, 0];
    return [total[0] + rgb[0], total[1] + rgb[1], total[2] + rgb[2], total[3] + color.alpha];
  }, [0, 0, 0, 0]);
  return { hex: rgbToHex([sum[0] / stops.length, sum[1] / stops.length, sum[2] / stops.length]), alpha: sum[3] / stops.length };
}

export function cssColor(color: Color) {
  const rgb = hexToRgb(color.hex) ?? [0, 0, 0];
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Number(color.alpha.toFixed(3))})`;
}

// --- Theme ----------------------------------------------------------------

export interface Theme {
  scheme: Record<string, string>;
  majorFont?: string;
  minorFont?: string;
  fillStyles: Element[];
  lineStyles: Element[];
  backgroundFillStyles: Element[];
}

export function readTheme(document: Document | null): Theme {
  const elements = q(document?.documentElement, "a:themeElements");
  const scheme: Record<string, string> = {};
  for (const entry of childElements(q(elements, "a:clrScheme"))) {
    const color = readColor(entry, { scheme: {}, map: {} });
    if (color) scheme[entry.localName] = color.hex;
  }
  const fonts = q(elements, "a:fontScheme");
  const formats = q(elements, "a:fmtScheme");
  return {
    scheme,
    majorFont: attr(q(fonts, "a:majorFont", "a:latin"), "typeface") || undefined,
    minorFont: attr(q(fonts, "a:minorFont", "a:latin"), "typeface") || undefined,
    fillStyles: childElements(q(formats, "a:fillStyleLst")),
    lineStyles: childElements(q(formats, "a:lnStyleLst")),
    backgroundFillStyles: childElements(q(formats, "a:bgFillStyleLst")),
  };
}

const DEFAULT_COLOR_MAP: Record<string, string> = {
  bg1: "lt1",
  tx1: "dk1",
  bg2: "lt2",
  tx2: "dk2",
};

// The master's p:clrMap, or a layout's or slide's override of it.
export function readColorMap(element: Element | undefined, fallback: Record<string, string> = DEFAULT_COLOR_MAP) {
  if (!element) return fallback;
  const map: Record<string, string> = { ...fallback };
  for (const key of ["bg1", "tx1", "bg2", "tx2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"]) {
    const value = attr(element, key);
    if (value) map[key] = value;
  }
  return map;
}
