import { attr, childElements, numAttr, q, qa } from "@/lib/import/pptx-package";

// Shapes the slide model has no element for, as SVG path data in the shape's
// own box (0,0 to width,height, in slide pixels). The importer draws them
// into an image so they look the same; rectangles, rounded rectangles,
// ellipses and straight lines become real shape elements instead.

export interface ShapePath {
  d: string;
  fill: boolean;
  stroke: boolean;
}

const round = (value: number) => Math.round(value * 100) / 100;

function polygon(points: [number, number][]) {
  return `M ${points.map(([x, y]) => `${round(x)} ${round(y)}`).join(" L ")} Z`;
}

// Adjust values of a preset (a:avLst), by name: adj, adj1, adj2…
export function readAdjustments(prstGeom: Element | undefined): Record<string, number> {
  const result: Record<string, number> = {};
  for (const guide of qa(q(prstGeom, "a:avLst"), "a:gd")) {
    const name = attr(guide, "name");
    const value = /^val\s+(-?\d+(?:\.\d+)?)$/.exec(attr(guide, "fmla") ?? "")?.[1];
    if (name && value !== undefined) result[name] = Number(value);
  }
  return result;
}

function star(width: number, height: number, points: number, inner: number) {
  const result: [number, number][] = [];
  for (let index = 0; index < points * 2; index++) {
    const angle = -Math.PI / 2 + (index * Math.PI) / points;
    const radius = index % 2 === 0 ? 1 : inner;
    result.push([width / 2 + (width / 2) * radius * Math.cos(angle), height / 2 + (height / 2) * radius * Math.sin(angle)]);
  }
  return polygon(result);
}

// Presets other than the ones the slide model has. Null when unknown.
export function presetPaths(preset: string, width: number, height: number, adjustments: Record<string, number>): ShapePath[] | null {
  const w = width;
  const h = height;
  const ss = Math.min(w, h);
  const adj = (name: string, fallback: number) => (adjustments[name] ?? fallback) / 100000;
  const filled = (d: string): ShapePath[] => [{ d, fill: true, stroke: true }];
  const line = (d: string): ShapePath[] => [{ d, fill: false, stroke: true }];

  switch (preset) {
    case "triangle":
    case "flowChartExtract":
      return filled(polygon([[w * adj("adj", 50000), 0], [w, h], [0, h]]));
    case "flowChartMerge":
      return filled(polygon([[0, 0], [w, 0], [w / 2, h]]));
    case "rtTriangle":
      return filled(polygon([[0, 0], [w, h], [0, h]]));
    case "diamond":
    case "flowChartDecision":
      return filled(polygon([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]));
    case "parallelogram":
    case "flowChartInputOutput": {
      const x = ss * adj("adj", 25000);
      return filled(polygon([[x, 0], [w, 0], [w - x, h], [0, h]]));
    }
    case "trapezoid": {
      const x = ss * adj("adj", 25000);
      return filled(polygon([[0, h], [x, 0], [w - x, 0], [w, h]]));
    }
    case "pentagon":
      return filled(polygon([[w / 2, 0], [w, h * 0.382], [w * 0.809, h], [w * 0.191, h], [0, h * 0.382]]));
    case "homePlate": {
      const x = w - ss * adj("adj", 50000);
      return filled(polygon([[0, 0], [x, 0], [w, h / 2], [x, h], [0, h]]));
    }
    case "chevron": {
      const x = ss * adj("adj", 50000);
      return filled(polygon([[0, 0], [w - x, 0], [w, h / 2], [w - x, h], [0, h], [x, h / 2]]));
    }
    case "hexagon": {
      const x = ss * adj("adj", 25000);
      return filled(polygon([[x, 0], [w - x, 0], [w, h / 2], [w - x, h], [x, h], [0, h / 2]]));
    }
    case "octagon": {
      const x = ss * adj("adj", 29289);
      return filled(polygon([[x, 0], [w - x, 0], [w, x], [w, h - x], [w - x, h], [x, h], [0, h - x], [0, x]]));
    }
    case "plus":
    case "mathPlus": {
      const x = ss * adj("adj", 25000);
      return filled(polygon([[x, 0], [w - x, 0], [w - x, x], [w, x], [w, h - x], [w - x, h - x], [w - x, h], [x, h], [x, h - x], [0, h - x], [0, x], [x, x]]));
    }
    case "rightArrow":
    case "leftArrow": {
      const shaft = h * adj("adj1", 50000);
      const head = ss * adj("adj2", 50000);
      const top = (h - shaft) / 2;
      const points: [number, number][] = [[0, top], [w - head, top], [w - head, 0], [w, h / 2], [w - head, h], [w - head, top + shaft], [0, top + shaft]];
      return filled(polygon(preset === "leftArrow" ? points.map(([x, y]) => [w - x, y]) : points));
    }
    case "downArrow":
    case "upArrow": {
      const shaft = w * adj("adj1", 50000);
      const head = ss * adj("adj2", 50000);
      const left = (w - shaft) / 2;
      const points: [number, number][] = [[left, 0], [left + shaft, 0], [left + shaft, h - head], [w, h - head], [w / 2, h], [0, h - head], [left, h - head]];
      return filled(polygon(preset === "upArrow" ? points.map(([x, y]) => [x, h - y]) : points));
    }
    case "leftRightArrow": {
      const shaft = h * adj("adj1", 50000);
      const head = ss * adj("adj2", 50000);
      const top = (h - shaft) / 2;
      return filled(polygon([[0, h / 2], [head, 0], [head, top], [w - head, top], [w - head, 0], [w, h / 2], [w - head, h], [w - head, top + shaft], [head, top + shaft], [head, h]]));
    }
    case "star4":
      return filled(star(w, h, 4, 0.25));
    case "star5":
      return filled(star(w, h, 5, 0.382));
    case "star6":
      return filled(star(w, h, 6, 0.5));
    case "star8":
      return filled(star(w, h, 8, 0.7));
    case "round1Rect":
    case "round2SameRect": {
      const r = ss * adj("adj1", 16667);
      const d = preset === "round1Rect"
        ? `M 0 0 L ${round(w - r)} 0 A ${round(r)} ${round(r)} 0 0 1 ${round(w)} ${round(r)} L ${round(w)} ${round(h)} L 0 ${round(h)} Z`
        : `M ${round(r)} 0 L ${round(w - r)} 0 A ${round(r)} ${round(r)} 0 0 1 ${round(w)} ${round(r)} L ${round(w)} ${round(h)} L 0 ${round(h)} L 0 ${round(r)} A ${round(r)} ${round(r)} 0 0 1 ${round(r)} 0 Z`;
      return filled(d);
    }
    case "snip1Rect": {
      const x = ss * adj("adj", 16667);
      return filled(polygon([[0, 0], [w - x, 0], [w, x], [w, h], [0, h]]));
    }
    case "snip2SameRect": {
      const x = ss * adj("adj1", 16667);
      return filled(polygon([[x, 0], [w - x, 0], [w, x], [w, h], [0, h], [0, x]]));
    }
    case "donut": {
      const t = ss * adj("adj", 25000);
      const rx = w / 2;
      const ry = h / 2;
      const ix = Math.max(0, rx - t);
      const iy = Math.max(0, ry - t);
      return [{
        d: `M 0 ${round(ry)} A ${round(rx)} ${round(ry)} 0 1 1 ${round(w)} ${round(ry)} A ${round(rx)} ${round(ry)} 0 1 1 0 ${round(ry)} Z `
          + `M ${round(rx - ix)} ${round(ry)} A ${round(ix)} ${round(iy)} 0 1 0 ${round(rx + ix)} ${round(ry)} A ${round(ix)} ${round(iy)} 0 1 0 ${round(rx - ix)} ${round(ry)} Z`,
        fill: true,
        stroke: true,
      }];
    }
    case "bentConnector2":
      return line(`M 0 0 L ${round(w)} 0 L ${round(w)} ${round(h)}`);
    case "bentConnector3": {
      const x = w * adj("adj1", 50000);
      return line(`M 0 0 L ${round(x)} 0 L ${round(x)} ${round(h)} L ${round(w)} ${round(h)}`);
    }
    case "curvedConnector2":
      return line(`M 0 0 Q ${round(w)} 0 ${round(w)} ${round(h)}`);
    case "curvedConnector3":
      return line(`M 0 0 C ${round(w / 2)} 0 ${round(w / 2)} ${round(h)} ${round(w)} ${round(h)}`);
    case "arc": {
      const start = ((adjustments.adj1 ?? 16200000) / 60000) * (Math.PI / 180);
      const end = ((adjustments.adj2 ?? 0) / 60000) * (Math.PI / 180);
      let sweep = end - start;
      while (sweep <= 0) sweep += Math.PI * 2;
      const point = (angle: number) => [w / 2 + (w / 2) * Math.cos(angle), h / 2 + (h / 2) * Math.sin(angle)];
      const [x1, y1] = point(start);
      const [x2, y2] = point(start + sweep);
      return line(`M ${round(x1)} ${round(y1)} A ${round(w / 2)} ${round(h / 2)} 0 ${sweep > Math.PI ? 1 : 0} 1 ${round(x2)} ${round(y2)}`);
    }
    default:
      return null;
  }
}

// --- Custom geometry (a:custGeom) ------------------------------------------

const FORMULA_OPERATORS: Record<string, (args: number[]) => number> = {
  val: ([a]) => a,
  "*/": ([a, b, c]) => (c ? (a * b) / c : 0),
  "+-": ([a, b, c]) => a + b - c,
  "+/": ([a, b, c]) => (c ? (a + b) / c : 0),
  "?:": ([a, b, c]) => (a > 0 ? b : c),
  abs: ([a]) => Math.abs(a),
  max: ([a, b]) => Math.max(a, b),
  min: ([a, b]) => Math.min(a, b),
  sqrt: ([a]) => Math.sqrt(Math.max(0, a)),
  pin: ([a, b, c]) => (b < a ? a : b > c ? c : b),
  mod: ([a, b, c]) => Math.sqrt(a * a + b * b + c * c),
  sin: ([a, b]) => a * Math.sin(((b / 60000) * Math.PI) / 180),
  cos: ([a, b]) => a * Math.cos(((b / 60000) * Math.PI) / 180),
  tan: ([a, b]) => a * Math.tan(((b / 60000) * Math.PI) / 180),
  at2: ([a, b]) => ((Math.atan2(b, a) * 180) / Math.PI) * 60000,
  "cat2": ([a, b, c]) => a * Math.cos(Math.atan2(c, b)),
  "sat2": ([a, b, c]) => a * Math.sin(Math.atan2(c, b)),
};

function guideValues(custGeom: Element, width: number, height: number) {
  const values: Record<string, number> = {
    w: width,
    h: height,
    l: 0,
    t: 0,
    r: width,
    b: height,
    hc: width / 2,
    vc: height / 2,
    ss: Math.min(width, height),
    ls: Math.max(width, height),
    wd2: width / 2,
    hd2: height / 2,
    wd4: width / 4,
    hd4: height / 4,
    cd2: 10800000,
    cd4: 5400000,
    "3cd4": 16200000,
  };
  const resolve = (token: string) => (token in values ? values[token] : Number(token) || 0);
  for (const list of [q(custGeom, "a:avLst"), q(custGeom, "a:gdLst")]) {
    for (const guide of qa(list, "a:gd")) {
      const name = attr(guide, "name");
      const [operator, ...args] = (attr(guide, "fmla") ?? "").trim().split(/\s+/);
      const evaluate = FORMULA_OPERATORS[operator];
      if (name && evaluate) values[name] = evaluate(args.map(resolve));
    }
  }
  return resolve;
}

// Paths of a custom shape, scaled to its box. extWidth/extHeight are the
// shape's size in EMU, the coordinate space when a path doesn't set its own.
export function customPaths(custGeom: Element, width: number, height: number, extWidth: number, extHeight: number): ShapePath[] {
  const resolve = guideValues(custGeom, extWidth, extHeight);
  const result: ShapePath[] = [];

  for (const path of qa(q(custGeom, "a:pathLst"), "a:path")) {
    const pathWidth = numAttr(path, "w") ?? extWidth;
    const pathHeight = numAttr(path, "h") ?? extHeight;
    const scaleX = pathWidth ? width / pathWidth : 0;
    const scaleY = pathHeight ? height / pathHeight : 0;
    const point = (element: Element | undefined): [number, number] => [resolve(attr(element, "x") ?? "0"), resolve(attr(element, "y") ?? "0")];
    const out = ([x, y]: [number, number]) => `${round(x * scaleX)} ${round(y * scaleY)}`;
    let current: [number, number] = [0, 0];
    let d = "";

    for (const command of childElements(path)) {
      const points = childElements(command).filter((child) => child.localName === "pt").map(point);
      switch (command.localName) {
        case "moveTo":
          if (points[0]) {
            current = points[0];
            d += `M ${out(current)} `;
          }
          break;
        case "lnTo":
          if (points[0]) {
            current = points[0];
            d += `L ${out(current)} `;
          }
          break;
        case "quadBezTo":
          if (points.length >= 2) {
            current = points[1];
            d += `Q ${out(points[0])} ${out(points[1])} `;
          }
          break;
        case "cubicBezTo":
          if (points.length >= 3) {
            current = points[2];
            d += `C ${out(points[0])} ${out(points[1])} ${out(points[2])} `;
          }
          break;
        case "arcTo": {
          const radiusX = resolve(attr(command, "wR") ?? "0");
          const radiusY = resolve(attr(command, "hR") ?? "0");
          const start = ((resolve(attr(command, "stAng") ?? "0") / 60000) * Math.PI) / 180;
          const sweep = ((resolve(attr(command, "swAng") ?? "0") / 60000) * Math.PI) / 180;
          const centerX = current[0] - radiusX * Math.cos(start);
          const centerY = current[1] - radiusY * Math.sin(start);
          // An SVG arc can't draw a full turn, so split long sweeps.
          const steps = Math.max(1, Math.ceil(Math.abs(sweep) / Math.PI));
          for (let step = 1; step <= steps; step++) {
            const angle = start + (sweep * step) / steps;
            const end: [number, number] = [centerX + radiusX * Math.cos(angle), centerY + radiusY * Math.sin(angle)];
            d += `A ${round(radiusX * scaleX)} ${round(radiusY * scaleY)} 0 0 ${sweep > 0 ? 1 : 0} ${out(end)} `;
            current = end;
          }
          break;
        }
        case "close":
          d += "Z ";
          break;
      }
    }
    if (d.trim()) {
      result.push({
        d: d.trim(),
        fill: attr(path, "fill") !== "none",
        stroke: attr(path, "stroke") !== "0" && attr(path, "stroke") !== "false",
      });
    }
  }
  return result;
}

// A filled arrowhead at `tip`, pointing away from `from`.
export function arrowHeadPath(tip: [number, number], from: [number, number], length: number, width: number) {
  const angle = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
  const back: [number, number] = [tip[0] - length * Math.cos(angle), tip[1] - length * Math.sin(angle)];
  const normal: [number, number] = [-Math.sin(angle) * (width / 2), Math.cos(angle) * (width / 2)];
  return polygon([tip, [back[0] + normal[0], back[1] + normal[1]], [back[0] - normal[0], back[1] - normal[1]]]);
}
