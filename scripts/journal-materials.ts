// Makes the WKND Journal glow images in public/assets/journal/ from the
// journal demo's renders (journal-template-pitch/demo/img), with every bit of
// slide content taken out so the templates can put it back as editable text.
//
//   npx tsx scripts/journal-materials.ts <path to journal-template-pitch/demo/img>
//
// - cover-glow-blue.jpg, panel-*.jpg, tile-*.jpg: copied, they have no content.
// - chapter-glow-orange.jpg: the demo's chapter glow without its baked-in
//   "01". The glow is an ellipse centred on the bottom edge; its color ramp
//   is measured from the pixels around the number, and the number's pixels
//   are repainted from that ramp with matching grain. Everything else keeps
//   the demo's own pixels.
// - chapter-glow-blue/yellow/mix.jpg: the other chapter glows without their
//   "02", "03" and "04" (the mixed glow is a blue ellipse on the left and an
//   orange one on the right). The number is found against the ramp model the
//   same way and repainted from the model, plus the model's error filled in
//   smoothly from the pixels around the number, so where the model is off
//   (where the mixed glow's ellipses meet) no outline is left.
// - converge-5.jpg: the demo's "many to one" picture with its lines redrawn
//   from JOURNAL_CONVERGE, so they fit pills of any width.
// - focus-card-blue.jpg, focus-card-yellow.jpg: the demo's focus cards
//   without their square (yellow on the blue card, blue on the yellow one);
//   the template draws the square on the current item's cell.
// - stats-shot.jpg: the demo's phone with a neutral screen over a glow,
//   copied; the user swaps in a real screen.

import { copyFile, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import sharp from "sharp";
import { JOURNAL_COLORS, JOURNAL_CONVERGE, JOURNAL_FOCUS_CARD } from "../lib/layouts/journal-tokens";

const OUT_DIR = resolve("public/assets/journal");
const WIDTH = 3840;
const HEIGHT = 2160;

// Fitted on the demo render: centre and radii of the glow ellipse, and the box
// around the baked-in number (all in 3840×2160 pixels).
const GLOW = { cx: 1920, cy: 2160, rx: 1496, ry: 688 };
const NUMBER_BOX = { x0: 1200, x1: 2544, y0: 592, y1: 1680 };
// Pixels this far from the fitted glow (sum over R, G, B) belong to the number.
const NUMBER_THRESHOLD = 10;
const MASK_GROW = 8;
const RAMP_BINS = 4000;
const RAMP_MAX = 2;

const inNumberBox = (x: number, y: number) =>
  x >= NUMBER_BOX.x0 && x <= NUMBER_BOX.x1 && y >= NUMBER_BOX.y0 && y <= NUMBER_BOX.y1;
const glowRadius = (x: number, y: number) =>
  Math.hypot((x + 0.5 - GLOW.cx) / GLOW.rx, (y + 0.5 - GLOW.cy) / GLOW.ry);
const rampBin = (radius: number) => Math.min(RAMP_BINS - 1, Math.floor((radius / RAMP_MAX) * RAMP_BINS));

// A small seeded generator, so the output is the same on every run.
function createGaussian(seed: number) {
  let state = seed;
  const next = () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
  return () => Math.sqrt(-2 * Math.log(next() + 1e-12)) * Math.cos(2 * Math.PI * next());
}

async function removeChapterNumber(source: string, target: string) {
  const { data, info } = await sharp(source).raw().toBuffer({ resolveWithObject: true });
  if (info.width !== WIDTH || info.height !== HEIGHT || info.channels !== 3) {
    throw new Error(`Expected a ${WIDTH}×${HEIGHT} RGB image, got ${info.width}×${info.height}×${info.channels}.`);
  }

  // Mean color per radius, from every pixel outside the number's box.
  const sums = new Float64Array(RAMP_BINS * 3);
  const counts = new Float64Array(RAMP_BINS);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (inNumberBox(x, y)) continue;
      const bin = rampBin(glowRadius(x, y));
      const index = (y * WIDTH + x) * 3;
      counts[bin]++;
      for (let channel = 0; channel < 3; channel++) sums[bin * 3 + channel] += data[index + channel];
    }
  }
  const ramp = new Float64Array(RAMP_BINS * 3);
  for (let bin = 0; bin < RAMP_BINS; bin++) {
    for (let channel = 0; channel < 3; channel++) {
      let sum = 0;
      let count = 0;
      for (let near = Math.max(0, bin - 4); near <= Math.min(RAMP_BINS - 1, bin + 4); near++) {
        sum += sums[near * 3 + channel];
        count += counts[near];
      }
      ramp[bin * 3 + channel] = count ? sum / count : ramp[(bin - 1) * 3 + channel];
    }
  }
  const model = (x: number, y: number, channel: number) => ramp[rampBin(glowRadius(x, y)) * 3 + channel];

  // Grain: spread of the demo's pixels around the ramp inside the glow.
  let sum = 0;
  let squares = 0;
  let count = 0;
  for (let y = 1200; y < HEIGHT; y += 3) {
    for (let x = 0; x < WIDTH; x += 3) {
      if (inNumberBox(x, y) || glowRadius(x, y) > 0.9) continue;
      const difference = data[(y * WIDTH + x) * 3] - model(x, y, 0);
      sum += difference;
      squares += difference * difference;
      count++;
    }
  }
  const grain = Math.sqrt(squares / count - (sum / count) ** 2);

  // The number: pixels in its box that differ from the glow, grown a little
  // to cover its anti-aliased edges.
  const mask = new Uint8Array(WIDTH * HEIGHT);
  for (let y = NUMBER_BOX.y0; y <= NUMBER_BOX.y1; y++) {
    for (let x = NUMBER_BOX.x0; x <= NUMBER_BOX.x1; x++) {
      const index = (y * WIDTH + x) * 3;
      let difference = 0;
      for (let channel = 0; channel < 3; channel++) difference += Math.abs(data[index + channel] - model(x, y, channel));
      if (difference <= NUMBER_THRESHOLD) continue;
      for (let dy = -MASK_GROW; dy <= MASK_GROW; dy++) {
        for (let dx = -MASK_GROW; dx <= MASK_GROW; dx++) {
          const yy = y + dy;
          const xx = x + dx;
          if (yy >= 0 && yy < HEIGHT && xx >= 0 && xx < WIDTH) mask[yy * WIDTH + xx] = 1;
        }
      }
    }
  }

  const gaussian = createGaussian(7);
  const output = Buffer.from(data);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (!mask[y * WIDTH + x]) continue;
      const index = (y * WIDTH + x) * 3;
      const noise = gaussian() * (glowRadius(x, y) < 1.05 ? grain : 0.6);
      const red = model(x, y, 0);
      for (let channel = 0; channel < 3; channel++) {
        const value = model(x, y, channel);
        // Grain scales with the glow's color, like light grain on the demo.
        const scaled = red > 8 ? noise * (value / Math.max(red, 1)) : noise;
        output[index + channel] = Math.max(0, Math.min(255, Math.round(value + scaled)));
      }
    }
  }

  await sharp(output, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } })
    .jpeg({ quality: 88, mozjpeg: true, chromaSubsampling: "4:4:4" })
    .toFile(target);
}

interface GlowEllipse { cx: number; cy: number; rx: number; ry: number }
// The mixed glow's two ellipses, fitted on the demo render.
const MIX_GLOWS: readonly GlowEllipse[] = [
  { cx: 851, cy: 2160, rx: 1250, ry: 660 },
  { cx: 3000, cy: 2160, rx: 1150, ry: 620 },
];
// "02", "03" and "04" reach further right than "01".
const WIDE_NUMBER_BOX = { x0: 1200, x1: 2700, y0: 592, y1: 1680 };
// Pixels this far around the number's box stay as they are and give the
// smooth fill its edge values.
const FILL_MARGIN = 24;

// Fills the unknown pixels of a grid smoothly from the known ones (a
// harmonic fill), coarse to fine so large holes converge quickly.
function harmonicFill(values: Float32Array, known: Uint8Array, width: number, height: number) {
  if (width * height > 4096) {
    const coarseWidth = Math.ceil(width / 2);
    const coarseHeight = Math.ceil(height / 2);
    const coarse = new Float32Array(coarseWidth * coarseHeight);
    const coarseKnown = new Uint8Array(coarseWidth * coarseHeight);
    for (let y = 0; y < coarseHeight; y++) {
      for (let x = 0; x < coarseWidth; x++) {
        let sum = 0;
        let count = 0;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const fx = 2 * x + dx;
            const fy = 2 * y + dy;
            if (fx >= width || fy >= height || !known[fy * width + fx]) continue;
            sum += values[fy * width + fx];
            count++;
          }
        }
        if (count) {
          coarse[y * coarseWidth + x] = sum / count;
          coarseKnown[y * coarseWidth + x] = 1;
        }
      }
    }
    harmonicFill(coarse, coarseKnown, coarseWidth, coarseHeight);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!known[y * width + x]) values[y * width + x] = coarse[(y >> 1) * coarseWidth + (x >> 1)];
      }
    }
  } else {
    let sum = 0;
    let count = 0;
    for (let index = 0; index < values.length; index++) if (known[index]) { sum += values[index]; count++; }
    for (let index = 0; index < values.length; index++) if (!known[index]) values[index] = count ? sum / count : 0;
  }
  // Gauss-Seidel: each unknown pixel becomes the mean of its neighbours.
  const passes = width * height > 4096 ? 40 : 400;
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = y * width + x;
        if (known[index]) continue;
        let sum = 0;
        let count = 0;
        if (x > 0) { sum += values[index - 1]; count++; }
        if (x < width - 1) { sum += values[index + 1]; count++; }
        if (y > 0) { sum += values[index - width]; count++; }
        if (y < height - 1) { sum += values[index + width]; count++; }
        values[index] = sum / count;
      }
    }
  }
}

async function fillChapterNumber(source: string, target: string, glows: readonly GlowEllipse[]) {
  const { data, info } = await sharp(source).raw().toBuffer({ resolveWithObject: true });
  if (info.width !== WIDTH || info.height !== HEIGHT || info.channels !== 3) {
    throw new Error(`Expected a ${WIDTH}×${HEIGHT} RGB image, got ${info.width}×${info.height}×${info.channels}.`);
  }
  const box = WIDE_NUMBER_BOX;
  const inBox = (x: number, y: number) => x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1;
  const radius = (glow: GlowEllipse, x: number, y: number) =>
    Math.hypot((x + 0.5 - glow.cx) / glow.rx, (y + 0.5 - glow.cy) / glow.ry);
  const background = [0, 1, 2].map((channel) => data[(300 * WIDTH + 400) * 3 + channel]);

  // One ramp per ellipse, from pixels outside the number's box where the
  // other ellipses have faded out; the model adds the glows.
  const ramps = glows.map((glow, glowIndex) => {
    const others = glows.filter((_, index) => index !== glowIndex);
    const sums = new Float64Array(RAMP_BINS * 3);
    const counts = new Float64Array(RAMP_BINS);
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        if (inBox(x, y) || others.some((other) => radius(other, x, y) < 1.3)) continue;
        const bin = rampBin(radius(glow, x, y));
        counts[bin]++;
        for (let channel = 0; channel < 3; channel++) sums[bin * 3 + channel] += data[(y * WIDTH + x) * 3 + channel];
      }
    }
    const ramp = new Float64Array(RAMP_BINS * 3);
    for (let bin = 0; bin < RAMP_BINS; bin++) {
      for (let channel = 0; channel < 3; channel++) {
        let sum = 0;
        let count = 0;
        for (let near = Math.max(0, bin - 4); near <= Math.min(RAMP_BINS - 1, bin + 4); near++) {
          sum += sums[near * 3 + channel];
          count += counts[near];
        }
        ramp[bin * 3 + channel] = count ? sum / count : bin ? ramp[(bin - 1) * 3 + channel] : background[channel];
      }
    }
    return ramp;
  });
  const model = (x: number, y: number, channel: number) =>
    glows.reduce((sum, glow, index) => sum + ramps[index][rampBin(radius(glow, x, y)) * 3 + channel], 0) - (glows.length - 1) * background[channel];

  // The number, found the same way as on a single glow.
  const mask = new Uint8Array(WIDTH * HEIGHT);
  for (let y = box.y0; y <= box.y1; y++) {
    for (let x = box.x0; x <= box.x1; x++) {
      const index = (y * WIDTH + x) * 3;
      let difference = 0;
      for (let channel = 0; channel < 3; channel++) difference += Math.abs(data[index + channel] - model(x, y, channel));
      if (difference <= NUMBER_THRESHOLD) continue;
      for (let dy = -MASK_GROW; dy <= MASK_GROW; dy++) {
        for (let dx = -MASK_GROW; dx <= MASK_GROW; dx++) mask[(y + dy) * WIDTH + x + dx] = 1;
      }
    }
  }

  // Repaint the number from the model, plus its error around the number
  // filled in smoothly, channel by channel.
  const area = {
    x0: box.x0 - MASK_GROW - FILL_MARGIN,
    y0: box.y0 - MASK_GROW - FILL_MARGIN,
    x1: box.x1 + MASK_GROW + FILL_MARGIN,
    y1: Math.min(HEIGHT - 1, box.y1 + MASK_GROW + FILL_MARGIN),
  };
  const areaWidth = area.x1 - area.x0 + 1;
  const areaHeight = area.y1 - area.y0 + 1;
  const known = new Uint8Array(areaWidth * areaHeight);
  for (let y = 0; y < areaHeight; y++) {
    for (let x = 0; x < areaWidth; x++) known[y * areaWidth + x] = mask[(y + area.y0) * WIDTH + x + area.x0] ? 0 : 1;
  }
  const filled = [0, 1, 2].map((channel) => {
    const values = new Float32Array(areaWidth * areaHeight);
    for (let y = 0; y < areaHeight; y++) {
      for (let x = 0; x < areaWidth; x++) {
        values[y * areaWidth + x] = data[((y + area.y0) * WIDTH + x + area.x0) * 3 + channel] - model(x + area.x0, y + area.y0, channel);
      }
    }
    harmonicFill(values, known, areaWidth, areaHeight);
    for (let y = 0; y < areaHeight; y++) {
      for (let x = 0; x < areaWidth; x++) values[y * areaWidth + x] += model(x + area.x0, y + area.y0, channel);
    }
    return values;
  });

  // Grain: the spread of the pixels around their 5×5 mean, next to the mask.
  const grain = [0, 1, 2].map((channel) => {
    let squares = 0;
    let count = 0;
    for (let y = area.y0 + 2; y < area.y1 - 2; y += 2) {
      for (let x = area.x0 + 2; x < area.x1 - 2; x += 2) {
        if (mask[y * WIDTH + x]) continue;
        let mean = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) mean += data[((y + dy) * WIDTH + x + dx) * 3 + channel];
        const difference = data[(y * WIDTH + x) * 3 + channel] - mean / 25;
        squares += difference * difference;
        count++;
      }
    }
    return Math.sqrt(squares / count);
  });

  const gaussian = createGaussian(13);
  const output = Buffer.from(data);
  for (let y = area.y0; y <= area.y1; y++) {
    for (let x = area.x0; x <= area.x1; x++) {
      if (!mask[y * WIDTH + x]) continue;
      const noise = gaussian();
      for (let channel = 0; channel < 3; channel++) {
        const value = filled[channel][(y - area.y0) * areaWidth + x - area.x0] + noise * grain[channel];
        output[(y * WIDTH + x) * 3 + channel] = Math.max(0, Math.min(255, Math.round(value)));
      }
    }
  }
  await sharp(output, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } })
    .jpeg({ quality: 88, mozjpeg: true, chromaSubsampling: "4:4:4" })
    .toFile(target);
}

// The radial glow around the converge object, measured as the median color
// per distance from its centre; thin lines don't move a median.
function radialMedian(data: Buffer, centre: { x: number; y: number }, box: { x0: number; x1: number; y0: number; y1: number }) {
  const bins = 2400;
  const buckets = Array.from({ length: bins }, () => [[], [], []] as number[][]);
  const radius = (x: number, y: number) => Math.min(bins - 1, Math.floor(Math.hypot(x + 0.5 - centre.x, y + 0.5 - centre.y)));
  for (let y = box.y0; y < box.y1; y += 2) {
    for (let x = box.x0; x < box.x1; x += 2) {
      const index = (y * WIDTH + x) * 3;
      for (let channel = 0; channel < 3; channel++) buckets[radius(x, y)][channel].push(data[index + channel]);
    }
  }
  const median = new Float64Array(bins * 3);
  for (let bin = 0; bin < bins; bin++) {
    for (let channel = 0; channel < 3; channel++) {
      const values = buckets[bin][channel].sort((a, b) => a - b);
      median[bin * 3 + channel] = values.length ? values[values.length >> 1] : bin ? median[(bin - 1) * 3 + channel] : 5;
    }
  }
  const smooth = new Float64Array(bins * 3);
  for (let bin = 0; bin < bins; bin++) {
    for (let channel = 0; channel < 3; channel++) {
      let sum = 0;
      let count = 0;
      for (let near = Math.max(0, bin - 6); near <= Math.min(bins - 1, bin + 6); near++) {
        sum += median[near * 3 + channel];
        count++;
      }
      smooth[bin * 3 + channel] = sum / count;
    }
  }
  return (x: number, y: number, channel: number) => smooth[radius(x, y) * 3 + channel];
}

async function redrawConvergeLines(source: string, target: string) {
  const { data } = await sharp(source).raw().toBuffer({ resolveWithObject: true });
  const scale = WIDTH / 1920;
  const objectLeft = JOURNAL_CONVERGE.objectLeft * scale;
  // The object's centre, and the area left of it where the old lines run.
  const model = radialMedian(data, { x: 2260, y: 1032 }, { x0: 0, x1: Math.floor(objectLeft), y0: 300, y1: 1800 });
  const clean = { x0: 0, x1: Math.floor(objectLeft) - 2, y0: 560, y1: 1500 };
  const mask = new Uint8Array(WIDTH * HEIGHT);
  for (let y = clean.y0; y < clean.y1; y++) {
    for (let x = clean.x0; x < clean.x1; x++) {
      const index = (y * WIDTH + x) * 3;
      let difference = 0;
      for (let channel = 0; channel < 3; channel++) difference += Math.abs(data[index + channel] - model(x, y, channel));
      if (difference <= 9) continue;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (x + dx >= 0 && x + dx < clean.x1) mask[(y + dy) * WIDTH + x + dx] = 1;
    }
  }
  const gaussian = createGaussian(11);
  const output = Buffer.from(data);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (!mask[y * WIDTH + x]) continue;
      const noise = gaussian() * 0.7;
      for (let channel = 0; channel < 3; channel++) output[(y * WIDTH + x) * 3 + channel] = Math.max(0, Math.min(255, Math.round(model(x, y, channel) + noise)));
    }
  }

  // Each line: straight from behind its pill to bendX, then an S-curve into
  // the object, colored from "today" orange to "recommended" blue.
  const { bendX, count, entryY, firstPillY, lineStartX, pillHeight, pillStep } = JOURNAL_CONVERGE;
  const run = (objectLeft + 2 - bendX * scale);
  const paths = Array.from({ length: count }, (_, index) => {
    const y = (firstPillY + index * pillStep + pillHeight / 2) * scale;
    const end = entryY[index] * scale;
    const startX = bendX * scale;
    return `<path d="M ${lineStartX * scale} ${y} H ${startX} C ${startX + run / 2} ${y}, ${objectLeft + 2 - run / 2} ${end}, ${objectLeft + 2} ${end}" />`;
  }).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}"><defs><linearGradient id="line" gradientUnits="userSpaceOnUse" x1="600" y1="0" x2="${objectLeft + 2}" y2="0"><stop offset="0" stop-color="${JOURNAL_COLORS.orange}"/><stop offset="1" stop-color="${JOURNAL_COLORS.link}"/></linearGradient></defs><g fill="none" stroke="url(#line)" stroke-width="2.6" stroke-opacity="0.88">${paths}</g></svg>`;
  await sharp(output, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } })
    .composite([{ input: Buffer.from(svg) }])
    .jpeg({ quality: 88, mozjpeg: true, chromaSubsampling: "4:4:4" })
    .toFile(target);
}

// Repaints the demo card's square (on cell `column`, row 1) as a plain plus:
// the background is filled in from the cell's edges, and the plus is copied
// from the cell to its right.
async function removeFocusMarker(source: string, target: string, column: number, plusColor: readonly number[]) {
  const { data, info } = await sharp(source).raw().toBuffer({ resolveWithObject: true });
  const width = info.width;
  const { cellStep, firstCell, markerSize } = JOURNAL_FOCUS_CARD;
  const centre = { x: firstCell.x + column * cellStep, y: firstCell.y + cellStep };
  const half = markerSize / 2 + 8;
  const box = { x0: centre.x - half, x1: centre.x + half, y0: centre.y - half, y1: centre.y + half };
  const at = (x: number, y: number, channel: number) => data[(y * width + x) * 3 + channel];
  const edgeFill = (offset: number) => (x: number, y: number, channel: number) => {
    const tx = (x - box.x0) / (box.x1 - box.x0);
    const ty = (y - box.y0) / (box.y1 - box.y0);
    const across = (1 - tx) * at(box.x0 + offset, y, channel) + tx * at(box.x1 + offset, y, channel);
    const down = (1 - ty) * at(x + offset, box.y0, channel) + ty * at(x + offset, box.y1, channel);
    return (across + down) / 2;
  };
  const background = edgeFill(0);
  const neighbour = edgeFill(cellStep);
  const output = Buffer.from(data);
  let squares = 0;
  let count = 0;
  const coverage = new Float64Array((box.x1 - box.x0 + 1) * (box.y1 - box.y0 + 1));
  for (let y = box.y0 + 1; y < box.y1; y++) {
    for (let x = box.x0 + 1; x < box.x1; x++) {
      let cover = 0;
      for (let channel = 0; channel < 3; channel++) {
        const behind = neighbour(x, y, channel);
        cover += (at(x + cellStep, y, channel) - behind) / Math.max(1, plusColor[channel] - behind);
      }
      cover = Math.max(0, Math.min(1, cover / 3));
      if (cover < 0.04) {
        const difference = at(x + cellStep, y, 0) - neighbour(x, y, 0);
        squares += difference * difference;
        count++;
        cover = 0;
      }
      coverage[(y - box.y0) * (box.x1 - box.x0 + 1) + x - box.x0] = cover;
    }
  }
  const grain = Math.sqrt(squares / count) * 1.2;
  const gaussian = createGaussian(3);
  for (let y = box.y0 + 1; y < box.y1; y++) {
    for (let x = box.x0 + 1; x < box.x1; x++) {
      const cover = coverage[(y - box.y0) * (box.x1 - box.x0 + 1) + x - box.x0];
      const noise = cover > 0 ? 0 : gaussian() * grain * 0.6;
      for (let channel = 0; channel < 3; channel++) {
        const value = cover * plusColor[channel] + (1 - cover) * background(x, y, channel) + noise;
        output[(y * width + x) * 3 + channel] = Math.max(0, Math.min(255, Math.round(value)));
      }
    }
  }
  await sharp(output, { raw: { width, height: info.height, channels: 3 } })
    .jpeg({ quality: 90, mozjpeg: true, chromaSubsampling: "4:4:4" })
    .toFile(target);
}

const COPIES: Record<string, string> = {
  "mat-cover.jpg": "cover-glow-blue.jpg",
  "mat-colorange.jpg": "panel-orange.jpg",
  "mat-colblue.jpg": "panel-blue.jpg",
  "mat-tileorange.jpg": "tile-orange.jpg",
  "mat-tileblue.jpg": "tile-blue.jpg",
  "mat-shot.jpg": "stats-shot.jpg",
};

async function main() {
  const sourceDir = process.argv[2];
  if (!sourceDir) {
    console.error("Usage: npx tsx scripts/journal-materials.ts <journal-template-pitch 2/demo/img>");
    process.exit(2);
  }
  await mkdir(OUT_DIR, { recursive: true });
  for (const [from, to] of Object.entries(COPIES)) await copyFile(join(sourceDir, from), join(OUT_DIR, to));
  await removeChapterNumber(join(sourceDir, "mat-ch1.jpg"), join(OUT_DIR, "chapter-glow-orange.jpg"));
  await fillChapterNumber(join(sourceDir, "mat-ch2.jpg"), join(OUT_DIR, "chapter-glow-blue.jpg"), [GLOW]);
  await fillChapterNumber(join(sourceDir, "mat-ch3.jpg"), join(OUT_DIR, "chapter-glow-yellow.jpg"), [GLOW]);
  await fillChapterNumber(join(sourceDir, "mat-ch4.jpg"), join(OUT_DIR, "chapter-glow-mix.jpg"), MIX_GLOWS);
  await redrawConvergeLines(join(sourceDir, "mat-cause.jpg"), join(OUT_DIR, "converge-5.jpg"));
  await removeFocusMarker(join(sourceDir, "mat-know2.jpg"), join(OUT_DIR, "focus-card-blue.jpg"), 2, [226, 222, 236]);
  await removeFocusMarker(join(sourceDir, "mat-know1.jpg"), join(OUT_DIR, "focus-card-yellow.jpg"), 1, [249, 236, 225]);
  console.log(`Wrote the Journal images to ${OUT_DIR}.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
