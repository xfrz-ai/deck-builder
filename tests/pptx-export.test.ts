import assert from "node:assert/strict";
import { test } from "node:test";

import JSZip from "jszip";

import { buildPresentationPptx } from "@/lib/export/pptx-export";
import type { Presentation, Slide, TextElement } from "@/types/presentation";

function textSlide(id: string, text: string): Slide {
  const title: TextElement = {
    id: `${id}-title`,
    type: "text",
    x: 120,
    y: 120,
    width: 1200,
    height: 160,
    rotation: 0,
    opacity: 1,
    text,
    fontFamily: "Plus Jakarta Sans",
    fontSize: 96,
    fontWeight: 700,
    italic: false,
    color: "#111111",
    align: "left",
    verticalAlign: "top",
    lineHeight: 1.1,
    letterSpacing: 0,
  };

  return { id, background: "#FFFFFF", elements: [title] };
}

const deck: Presentation = {
  schemaVersion: 1,
  id: "deck",
  title: "Client Pitch",
  aspectRatio: "16:9",
  width: 1920,
  height: 1080,
  slides: [
    textSlide("one", "Opening"),
    textSlide("two", "Our approach"),
    textSlide("three", "Next steps"),
  ],
};

async function slideTexts(pptx: Awaited<ReturnType<typeof buildPresentationPptx>>["pptx"]) {
  const data = (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
  const zip = await JSZip.loadAsync(data);
  const slidePaths = Object.keys(zip.files)
    .filter((path) => /^ppt\/slides\/slide\d+\.xml$/.test(path))
    .sort();

  return Promise.all(
    slidePaths.map(async (path) => {
      const xml = await zip.file(path)!.async("string");
      return [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((match) => match[1]).join(" ");
    }),
  );
}

test("exports the whole deck by default", async () => {
  const result = await buildPresentationPptx(deck);

  assert.equal(result.fileName, "Client Pitch.pptx");
  assert.deepEqual(await slideTexts(result.pptx), ["Opening", "Our approach", "Next steps"]);
});

test("exports one slide, named after its place in the deck", async () => {
  const result = await buildPresentationPptx(deck, { slideIds: ["two"] });

  assert.equal(result.fileName, "Client Pitch - Slide 2.pptx");
  assert.deepEqual(await slideTexts(result.pptx), ["Our approach"]);
});

test("keeps deck order for several slides", async () => {
  const result = await buildPresentationPptx(deck, { slideIds: ["three", "one"] });

  assert.equal(result.fileName, "Client Pitch - 2 slides.pptx");
  assert.deepEqual(await slideTexts(result.pptx), ["Opening", "Next steps"]);
});

test("refuses a slide that is no longer in the deck", async () => {
  await assert.rejects(
    buildPresentationPptx(deck, { slideIds: ["gone"] }),
    /no slides to export/,
  );
});
