import assert from "node:assert/strict";
import { test } from "node:test";

import { DOMParser } from "@xmldom/xmldom";
import JSZip from "jszip";
import PptxGenJS from "pptxgenjs";

import { mapFont } from "@/lib/import/pptx-fonts";
import { importPptx, type PptxDrawing, type PptxImageRequest, type PptxImportEnv } from "@/lib/import/pptx-import";
import { estimateComponentText } from "@/lib/text/component-text";
import type { ImageElement, ShapeElement, SlideElement, TextElement } from "@/types/presentation";

// A 1×1 PNG.
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function environment(images: PptxImageRequest[] = [], drawings: PptxDrawing[] = []): PptxImportEnv {
  return {
    parseXml: (source) => new DOMParser().parseFromString(source, "application/xml") as unknown as Document,
    measureText: (text, _family, size, weight) => estimateComponentText(text, size, weight),
    prepareImage: async (request) => {
      images.push(request);
      return "data:image/png;base64,AAAA";
    },
    drawShape: async (drawing) => {
      drawings.push(drawing);
      return "data:image/png;base64,BBBB";
    },
  };
}

// A wide (13.333 × 7.5 in) deck: 1 inch is 144 slide pixels, 1 point 2.
async function deck(build: (pptx: PptxGenJS) => void) {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  build(pptx);
  return (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
}

async function rewrite(data: Buffer, path: string, change: (xml: string) => string) {
  const zip = await JSZip.loadAsync(data);
  zip.file(path, change(await zip.file(path)!.async("text")));
  return zip.generateAsync({ type: "nodebuffer" });
}

const texts = (elements: SlideElement[]) => elements.filter((element): element is TextElement => element.type === "text");
const shapes = (elements: SlideElement[]) => elements.filter((element): element is ShapeElement => element.type === "shape");
const pictures = (elements: SlideElement[]) => elements.filter((element): element is ImageElement => element.type === "image");

test("PowerPoint import keeps text, shapes, lines and pictures where they are", async () => {
  const images: PptxImageRequest[] = [];
  const data = await deck((pptx) => {
    const slide = pptx.addSlide();
    slide.background = { color: "05060B" };
    slide.addText("Hello world", { x: 1, y: 0.5, w: 5, h: 1, fontFace: "Inter", fontSize: 40, color: "FFFFFF", bold: true, align: "center", valign: "middle", margin: 0, lineSpacingMultiple: 1, charSpacing: 2 });
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 2, w: 2, h: 1, fill: { color: "E04E2B" } });
    slide.addShape(pptx.ShapeType.roundRect, { x: 3, y: 2, w: 2, h: 1, fill: { color: "032ABF" }, rectRadius: 0.25 });
    slide.addShape(pptx.ShapeType.ellipse, { x: 6, y: 2, w: 1, h: 1, fill: { color: "FBB03A" }, line: { color: "000000", width: 2 } });
    slide.addShape(pptx.ShapeType.line, { x: 1, y: 4, w: 3, h: 0, line: { color: "3D63FF", width: 1 } });
    slide.addImage({ data: PNG, x: 8, y: 1, w: 2, h: 2 });
  });

  const { presentation, issues } = await importPptx(data, "Test.pptx", environment(images));
  assert.equal(presentation.slides.length, 1);
  assert.equal(presentation.style, undefined);
  const [slide] = presentation.slides;
  assert.equal(slide.background, "#05060B");

  const [title] = texts(slide.elements);
  assert.deepEqual(
    { x: title.x, y: title.y, width: title.width, height: title.height, text: title.text, fontFamily: title.fontFamily, fontSize: title.fontSize, fontWeight: title.fontWeight, color: title.color, align: title.align, verticalAlign: title.verticalAlign, letterSpacing: title.letterSpacing, lineHeight: title.lineHeight },
    { x: 144, y: 72, width: 720, height: 144, text: "Hello world", fontFamily: "Inter", fontSize: 80, fontWeight: 700, color: "#FFFFFF", align: "center", verticalAlign: "middle", letterSpacing: 4, lineHeight: 1.21 },
  );

  const [rectangle, rounded, circle, rule] = shapes(slide.elements);
  assert.deepEqual([rectangle.shapeType, rectangle.x, rectangle.y, rectangle.width, rectangle.height, rectangle.fill, rectangle.stroke], ["rectangle", 0, 288, 288, 144, "#E04E2B", "transparent"]);
  assert.deepEqual([rounded.shapeType, rounded.cornerRadius, rounded.fill], ["roundedRectangle", 36, "#032ABF"]);
  assert.deepEqual([circle.shapeType, circle.fill, circle.stroke, circle.strokeWidth], ["circle", "#FBB03A", "#000000", 4]);
  assert.deepEqual([rule.x, rule.y, rule.width, rule.height, rule.rotation, rule.stroke, rule.strokeWidth, rule.fill], [144, 576, 432, 0, 0, "#3D63FF", 2, "transparent"]);

  const [picture] = pictures(slide.elements);
  assert.deepEqual([picture.x, picture.y, picture.width, picture.height, picture.src], [1152, 144, 288, 288, "data:image/png;base64,AAAA"]);
  assert.equal(images.length, 1);
  assert.equal(images[0].mime, "image/png");
  assert.deepEqual(images[0].crop, { left: 0, top: 0, right: 0, bottom: 0 });
  assert.deepEqual(issues, []);
});

test("PowerPoint import turns rotated shapes about their center and grows text that runs out of its box", async () => {
  const data = await deck((pptx) => {
    const slide = pptx.addSlide();
    slide.addShape(pptx.ShapeType.rect, { x: 2, y: 2, w: 2, h: 1, fill: { color: "112233" }, rotate: 90 });
    slide.addText("A long line of text that needs several lines in this narrow box", { x: 6, y: 1, w: 2, h: 0.3, fontFace: "Arial", fontSize: 20, margin: 0, valign: "top" });
  });
  const { presentation } = await importPptx(data, "Test.pptx", environment());
  const [shape] = shapes(presentation.slides[0].elements);
  // Elements turn about their top-left corner; the center stays where
  // PowerPoint has it (3 in, 2.5 in).
  const radians = (shape.rotation * Math.PI) / 180;
  const centerX = shape.x + (shape.width / 2) * Math.cos(radians) - (shape.height / 2) * Math.sin(radians);
  const centerY = shape.y + (shape.width / 2) * Math.sin(radians) + (shape.height / 2) * Math.cos(radians);
  assert.equal(shape.rotation, 90);
  assert.ok(Math.abs(centerX - 432) < 0.01 && Math.abs(centerY - 360) < 0.01, `${centerX}, ${centerY}`);

  const [text] = texts(presentation.slides[0].elements);
  assert.equal(text.y, 144);
  assert.ok(text.height > 43.2 * 2, `the box grew to ${text.height}`);
});

test("PowerPoint import takes placeholder position and style from the layout, and copies layout shapes", async () => {
  const generated = await deck((pptx) => {
    pptx.defineSlideMaster({
      title: "Brand",
      objects: [
        { rect: { x: 0, y: 7, w: 13.333, h: 0.5, fill: { color: "112233" } } },
        { placeholder: { options: { name: "body", type: "body", x: 1, y: 1, w: 4, h: 2, fontSize: 30, color: "FF0000", margin: 0 }, text: "" } },
      ],
    });
    pptx.addSlide({ masterName: "Brand" }).addText("From the layout", { placeholder: "body" });
  });
  // Leave position, size and color to the layout, as PowerPoint files do
  // (the slide keeps its own zero insets).
  const data = await rewrite(generated, "ppt/slides/slide1.xml", (xml) => xml
    .replace(/(<p:sp><p:nvSpPr><p:cNvPr id="2"[\s\S]*?<p:spPr>)<a:xfrm>[\s\S]*?<\/a:xfrm>/, "$1")
    .replace(/<a:rPr lang="en-US" sz="3000" dirty="0"><a:solidFill><a:srgbClr val="FF0000"\/><\/a:solidFill><\/a:rPr>/, "<a:rPr lang=\"en-US\" dirty=\"0\"/>"));

  const { presentation } = await importPptx(data, "Test.pptx", environment());
  const elements = presentation.slides[0].elements;
  const [bar] = shapes(elements);
  assert.deepEqual([bar.y, bar.height, bar.fill], [1008, 72, "#112233"]);
  const [text] = texts(elements);
  assert.equal(text.text, "From the layout");
  assert.deepEqual([text.x, text.y, text.width, text.height, text.fontSize, text.color], [144, 144, 576, 288, 60, "#FF0000"]);
});

test("PowerPoint import places grouped shapes, draws other geometry and arrows, and reports what it leaves out", async () => {
  const drawings: PptxDrawing[] = [];
  const generated = await deck((pptx) => {
    const slide = pptx.addSlide();
    slide.addText("Notes and a font", { x: 1, y: 1, w: 4, h: 1, fontFace: "Courier Prime", fontSize: 18 });
    slide.addNotes("Say hello first.");
  });
  const group = `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="20" name="Group"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
    <p:grpSpPr><a:xfrm><a:off x="914400" y="914400"/><a:ext cx="1828800" cy="1828800"/><a:chOff x="0" y="0"/><a:chExt cx="914400" cy="914400"/></a:xfrm></p:grpSpPr>
    <p:sp><p:nvSpPr><p:cNvPr id="21" name="Inner"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="457200" y="0"/><a:ext cx="457200" cy="457200"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="ABCDEF"/></a:solidFill></p:spPr></p:sp>
    <p:sp><p:nvSpPr><p:cNvPr id="22" name="Star"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="457200"/><a:ext cx="457200" cy="457200"/></a:xfrm><a:prstGeom prst="star5"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></p:spPr></p:sp>
  </p:grpSp>
  <p:cxnSp><p:nvCxnSpPr><p:cNvPr id="23" name="Arrow"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm><a:off x="6096000" y="914400"/><a:ext cx="914400" cy="0"/></a:xfrm><a:prstGeom prst="straightConnector1"><a:avLst/></a:prstGeom><a:ln w="12700"><a:solidFill><a:srgbClr val="000000"/></a:solidFill><a:tailEnd type="triangle"/></a:ln></p:spPr></p:cxnSp>
  <p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="24" name="Chart"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="0" y="0"/><a:ext cx="914400" cy="914400"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"/></a:graphic></p:graphicFrame>`;
  const data = await rewrite(generated, "ppt/slides/slide1.xml", (xml) => xml.replace("</p:spTree>", `${group}</p:spTree>`));

  const { presentation, issues } = await importPptx(data, "Test.pptx", environment([], drawings));
  const elements = presentation.slides[0].elements;
  // The group doubles its children and starts at 1 in.
  const inner = shapes(elements).find((shape) => shape.fill === "#ABCDEF");
  assert.deepEqual([inner?.x, inner?.y, inner?.width, inner?.height], [288, 144, 144, 144]);
  // The star and the arrow are drawn.
  assert.equal(drawings.length, 2);
  assert.ok(drawings[0].paths[0].d.startsWith("M "));
  assert.equal(drawings[0].paths[0].fill, "rgba(255, 0, 0, 1)");
  assert.equal(drawings[1].paths.length, 2, "a line and its arrowhead");
  assert.equal(pictures(elements).length, 2);

  const messages = issues.map((issue) => issue.message).join("\n");
  assert.match(messages, /Courier Prime → Arial/);
  assert.match(messages, /Speaker notes aren't imported/);
  assert.match(messages, /Charts can't be imported yet/);
  assert.deepEqual(issues.find((issue) => issue.message.startsWith("Charts"))?.slides, [1]);
});

test("PowerPoint import turns tables into cells, borders and text", async () => {
  const data = await deck((pptx) => {
    pptx.addSlide().addTable(
      [[{ text: "Goal", options: { fill: { color: "FF0000" }, bold: true } }, { text: "Today" }], [{ text: "Fast" }, { text: "Slow" }]],
      { x: 1, y: 1, w: 4, colW: [2, 2], rowH: [0.5, 0.5], border: { type: "solid", pt: 1, color: "000000" }, fontSize: 12, fontFace: "Arial", margin: 0 },
    );
  });
  const { presentation } = await importPptx(data, "Test.pptx", environment());
  const elements = presentation.slides[0].elements;
  assert.deepEqual(texts(elements).map((text) => text.text), ["Goal", "Today", "Fast", "Slow"]);
  assert.equal(texts(elements)[0].fontWeight, 700);
  const fill = shapes(elements).find((shape) => shape.fill === "#FF0000");
  assert.deepEqual([fill?.x, fill?.y, fill?.width, fill?.height], [144, 144, 288, 72]);
  const borders = shapes(elements).filter((shape) => shape.height === 0 && shape.stroke === "#000000");
  assert.ok(borders.length >= 6, `${borders.length} borders`);
});

test("PowerPoint import joins the open deck's template set and refuses other files", async () => {
  const data = await deck((pptx) => {
    pptx.addSlide().addText("Hi", { x: 1, y: 1, w: 2, h: 1 });
  });
  const { presentation } = await importPptx(data, "Plan.pptx", environment(), { style: "wknd-journal" });
  assert.equal(presentation.style, "wknd-journal");
  await assert.rejects(importPptx(Buffer.from("not a zip"), "Plan.pptx", environment()), /isn't a PowerPoint file/);
});

test("PowerPoint fonts map to the builder's fonts", () => {
  assert.deepEqual(mapFont("Inter"), { family: "Inter", weight: 400, exact: true });
  assert.deepEqual(mapFont("Montserrat SemiBold"), { family: "Plus Jakarta Sans", weight: 600, exact: false });
  assert.deepEqual(mapFont("Arial Black"), { family: "Arial", weight: 700, exact: true });
  assert.deepEqual(mapFont("Helvetica Neue"), { family: "Arial", weight: 400, exact: false });
  assert.deepEqual(mapFont("Abhaya Libre"), { family: "Georgia", weight: 400, exact: false });
  assert.deepEqual(mapFont("Times New Roman"), { family: "Times New Roman", weight: 400, exact: true });
  assert.deepEqual(mapFont("Calibri Light"), { family: "Arial", weight: 400, exact: false });
});
