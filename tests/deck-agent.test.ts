import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, rm, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { AddressInfo } from "node:net";
import { request as httpRequest } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { FileRepository, atomicWrite } from "../lib/deck-service/file-repository";
import { DeckService } from "../lib/deck-service/deck-service";
import { DeckError } from "../lib/deck-service/deck-document";
import { createDeckHttpServer } from "../lib/deck-service/http-server";
import { getDeckSpecCatalog } from "../lib/deck-spec/layout-catalog";
import { isLayoutShape, SHAPES_BY_LAYOUT } from "../lib/deck-spec/layout-shapes";
import { buildDeckFromSpec } from "../lib/deck-spec/build-deck";
import { STATIC_LAYOUT_CONTENT } from "../lib/deck-spec/static-layouts";
import { SLIDE_LAYOUTS } from "../lib/layouts/layout-registry";
import { syncJournalFrame } from "../lib/layouts/journal-frame";
import { parse3dObjectSrc } from "../lib/themes/deck-themes";
import { createEditorStore } from "../store/editor-store";
import { createDefaultPresentation } from "../lib/presentation/default-presentation";

const spec = { version: 1 as const, title: "Agent test", slides: [
  { layout: "wknd-cover-brand", content: { title: "Local Deck" } },
  { layout: "wknd-thank-you", content: { subtitle: "Thank you." } },
] };
const isCode = (code: string) => (error: unknown) => error instanceof DeckError && error.code === code;
async function fixture(t: { after: (fn: () => unknown) => void }) {
  const directory = await mkdtemp(join(tmpdir(), "deck-agent-test-"));
  const repository = new FileRepository(directory);
  await repository.initialize();
  t.after(() => rm(directory, { recursive: true, force: true }));
  return { directory, repository, service: new DeckService(repository) };
}

test("63 templates and the custom slide build and survive repository restart", async t => {
  const { service, directory } = await fixture(t);
  const catalog = getDeckSpecCatalog();
  assert.equal(catalog.layouts.length, 64);
  for (const layout of catalog.layouts) {
    const deck = await service.create({ requestId: layout.id, spec: { style: layout.style, slides: [{ layout: layout.id, content: layout.example }] } });
    assert.equal(deck.validation, "estimated");
    assert.equal(deck.presentation.slides.length, 1);
    assert.equal(deck.sources[deck.presentation.slides[0].id].stale, false);
    const restarted = new DeckService(new FileRepository(directory));
    assert.deepEqual(await restarted.get(deck.presentation.id), deck);
    const editor = createEditorStore(deck.presentation, { persist: false });
    const saved = await service.save({ deckId: deck.presentation.id, expectedRevision: 1, requestId: "normalized-save", presentation: editor.getState().presentation });
    assert.ok(Object.values(saved.sources).every(source => !source.stale), `Loading ${layout.id} must not invalidate its source.`);
  }
});

test("layout variants: shapes for every layout, lists that spread out, and allowed item counts", () => {
  const catalog = getDeckSpecCatalog();
  const ids = new Set(catalog.layouts.map(layout => layout.id));
  for (const layout of catalog.layouts) {
    // A custom slide has any shape the agent gives it.
    if (layout.id !== "custom") assert.ok(layout.shapes.length > 0, `${layout.id} needs at least one shape.`);
    for (const shape of layout.shapes) assert.ok(isLayoutShape(shape), `${layout.id} has unknown shape ${shape}.`);
  }
  for (const id of Object.keys(SHAPES_BY_LAYOUT)) assert.ok(ids.has(id), `Shapes are listed for ${id}, which is not in the catalog.`);
  assert.deepEqual(catalog.layouts.filter(layout => layout.shapes.includes("text-image") && layout.shapes.includes("two-column")).map(layout => layout.id).sort(),
    ["wknd-image-field-notes", "wknd-image-moods", "wknd-image-photo-text", "wknd-image-text-photo", "wknd-image-two-studies"]);

  const build = (slide: unknown) => buildDeckFromSpec({ version: 1, title: "Variants", slides: [slide] });
  const texts = (result: ReturnType<typeof build>) => result.presentation!.slides[0].elements.filter(element => element.type === "text");
  const three = texts(build({ layout: "wknd-full-text", content: { title: "Three", columns: [{ body: "One" }, { body: "Two" }, { body: "Three" }] } }));
  const two = build({ layout: "wknd-full-text", content: { title: "Two", columns: [{ body: "Left" }, { body: "Right" }] } });
  assert.deepEqual(two.errors, []);
  const [left, right] = ["Left", "Right"].map(text => texts(two).find(element => element.text === text)!);
  const lastOfThree = three.find(element => element.text === "Three" && element.y > 400)!;
  // Two columns fill the width of three, with the same gutter.
  assert.equal(left.x, three.find(element => element.text === "One")!.x);
  assert.equal(left.width, right.width);
  assert.ok(left.width > lastOfThree.width * 1.4);
  assert.equal(right.x + right.width, lastOfThree.x + lastOfThree.width);
  assert.equal(right.x - (left.x + left.width), 24);

  assert.deepEqual(build({ layout: "wknd-full-text-statement", content: { title: "Bold." } }).errors, []);
  assert.match(build({ layout: "wknd-full-text-statement", content: { title: "Bold.", columns: [{ body: "One" }] } }).errors[0].message, /0, 2 or 3 items; got 1/);
  const stats = build({ layout: "wknd-stats", content: { title: "Results", stats: [{ value: "38%", label: "Repeat visits" }, { value: "2.4×", label: "Faster checkout" }] } });
  assert.deepEqual(stats.errors, []);
  assert.equal(texts(stats).filter(element => element.fontSize === 120).length, 2);
  assert.match(build({ layout: "wknd-stats", content: { title: "Results", stats: [{ value: "1", label: "One" }] } }).errors[0].message, /2–4 items/);
  const split = build({ layout: "wknd-image-photo-text", content: { title: "Photo left", paragraphs: [{ text: "One paragraph." }], photo: "https://example.com/photo.jpg" } });
  assert.deepEqual(split.errors, []);
  assert.deepEqual(split.warnings, []);
});

test("look options: side mirrors blocks, object swaps the 3D object, and both default to the template's look", () => {
  const catalog = getDeckSpecCatalog();
  const build = (layout: string, content: Record<string, unknown>, theme?: string) => {
    const result = buildDeckFromSpec({ version: 1, title: "Looks", slides: [{ layout, content, ...(theme ? { theme } : {}) }] });
    assert.deepEqual(result.errors, [], `${layout} ${JSON.stringify({ side: content.side, object: content.object })}`);
    return result.presentation!.slides[0].elements;
  };
  for (const layout of STATIC_LAYOUT_CONTENT) {
    const entry = catalog.layouts.find(item => item.id === layout.layoutId)!;
    const example = entry.example as Record<string, unknown>;
    assert.equal(Boolean(layout.mirror), layout.fields.side?.type === "choice", `${layout.layoutId}: mirror and the side field go together.`);
    assert.equal(Boolean(layout.objectElement), layout.fields.object?.type === "choice", `${layout.layoutId}: objectElement and the object field go together.`);

    if (layout.objectElement) {
      const template = SLIDE_LAYOUTS.find(item => item.id === layout.layoutId)!.slide;
      const element = template.elements.find(item => item.id === `${layout.layoutId}-${layout.objectElement}`);
      const own = element?.type === "image" ? parse3dObjectSrc(element.src) : null;
      assert.ok(own, `${layout.layoutId}-${layout.objectElement} is a 3D object.`);
      assert.equal((layout.fields.object as { default: unknown }).default, own.object, `${layout.layoutId}: the object default is the template's own.`);
      assert.equal(entry.fields.object.look, true);
      const plain = build(layout.layoutId, example);
      const swapped = build(layout.layoutId, { ...example, object: own.object === "k" ? "w" : "k" });
      const index = template.elements.findIndex(item => item.id === element!.id);
      const before = plain[index], after = swapped[index];
      assert.ok(before.type === "image" && after.type === "image");
      assert.equal(parse3dObjectSrc(after.src)!.color, own.color, `${layout.layoutId}: a swapped object keeps its color.`);
      assert.notEqual(parse3dObjectSrc(after.src)!.object, own.object);
      assert.deepEqual({ ...after, src: "", id: "" }, { ...before, src: "", id: "" }, `${layout.layoutId}: a swapped object keeps its place.`);
      assert.equal(build(layout.layoutId, { ...example, object: "none" }).length, plain.length - 1);
    }

    if (layout.mirror) {
      const plain = build(layout.layoutId, example);
      const mirrored = build(layout.layoutId, { ...example, side: "left" });
      const withoutIds = (elements: typeof plain) => elements.map(element => ({ ...element, id: "" }));
      assert.deepEqual(withoutIds(build(layout.layoutId, { ...example, side: "right" })), withoutIds(plain), `${layout.layoutId}: side "right" is the template's own look.`);
      assert.equal(mirrored.length, plain.length);
      plain.forEach((element, index) => {
        const other = mirrored[index];
        assert.deepEqual([other.y, other.width, other.height], [element.y, element.width, element.height], `${layout.layoutId}: mirroring only moves elements sideways.`);
        if (element.role === "background" || element.x < 130 && element.y < 80) assert.equal(other.x, element.x, `${layout.layoutId}: the header and footer stay put.`);
        if (element.type === "text" && element.role !== "background") assert.ok(other.x >= 0 && other.x + other.width <= 1920, `${layout.layoutId}: text stays on the slide.`);
      });
      // Text that lines up on the left still lines up when mirrored, unless it turns right-aligned.
      const texts = plain.flatMap((element, index) => element.type === "text" && element.role !== "background" ? [{ element, other: mirrored[index] }] : []);
      for (const a of texts) for (const b of texts) {
        if (a.element.x !== b.element.x) continue;
        const rightAligned = [a.other, b.other].some(other => other.type === "text" && other.align === "right");
        if (rightAligned) assert.equal(a.other.x + a.other.width, 1920 - a.element.x, `${layout.layoutId}: right-aligned text mirrors on its own.`);
        else assert.equal(a.other.x, b.other.x, `${layout.layoutId}: left-aligned text keeps its alignment.`);
      }
      build(layout.layoutId, { ...example, side: "left", object: "none" }, "cream");
    }
  }
  const error = buildDeckFromSpec({ version: 1, title: "Bad", slides: [{ layout: "wknd-bento-grid", content: { ...(catalog.layouts.find(item => item.id === "wknd-bento-grid")!.example as object), side: "top", object: "logo" } }] }).errors;
  assert.deepEqual(error.map(item => item.path), ["slides[0].content.side", "slides[0].content.object"]);
});

test("lists that take fewer items: cards and their text grow, icons keep their size", () => {
  const build = (layout: string, content: Record<string, unknown>) => {
    const result = buildDeckFromSpec({ version: 1, title: "Counts", slides: [{ layout, content }] });
    assert.deepEqual(result.errors, [], layout);
    return result.presentation!.slides[0].elements;
  };
  const point = (text: string) => ({ text });
  const three = build("wknd-image-approach", { title: "Approach", points: ["One", "Two", "Three"].map(point) });
  const two = build("wknd-image-approach", { title: "Approach", points: ["One", "Two"].map(point) });
  const text = (elements: typeof two, value: string) => elements.find(element => element.type === "text" && element.text === value)!;
  assert.ok(text(two, "One").width > text(three, "One").width * 1.4, "Text in a wider card gets wider.");
  const cards = (elements: typeof two) => elements.filter(element => element.type === "shape" && element.height === 400);
  const icons = (elements: typeof two) => elements.filter(element => element.type === "shape" && element.width === 120);
  assert.equal(cards(two).length, 2);
  assert.equal(icons(two).length, 2, "Icons keep their size.");
  // Text keeps its inset inside the card on both sides.
  const [card] = cards(two);
  const inner = text(two, "One");
  assert.equal(inner.x - card.x, card.x + card.width - (inner.x + inner.width));
  assert.equal(cards(two)[1].x + cards(two)[1].width, cards(three)[2].x + cards(three)[2].width);

  const steps = [{ title: "Feedback", body: "Send us your notes." }, { title: "Kick-off", body: "We start next week." }];
  assert.equal(build("wknd-questions", { steps }).filter(element => element.type === "shape" && element.height === 240).length, 2);
  const moods = build("wknd-image-moods", { title: "Moods", items: [1, 2].map(n => ({ title: `0${n}`, body: "One line." })) });
  assert.deepEqual(moods.filter(element => element.type === "image" && element.height === 390).map(element => element.width), [888, 888]);
  const pillar = { title: "Pillar", bullets: ["One", "Two", "Three"] };
  assert.equal(build("wknd-bento-columns", { title: "Pillars", cards: [pillar, pillar] }).filter(element => element.type === "shape" && element.height === 596).length, 2);
  for (const [layout, key] of [["wknd-image-approach", "points"], ["wknd-questions", "steps"], ["wknd-image-moods", "items"], ["wknd-bento-columns", "cards"]]) {
    const result = buildDeckFromSpec({ version: 1, title: "One", slides: [{ layout, content: { title: "One", [key]: [{}] } }] });
    assert.match(result.errors.find(item => item.path.endsWith(key))!.message, /2–\d items; got 1/, layout);
  }
});

test("testimonial, before-after and investment: optional parts close their gaps", () => {
  const build = (layout: string, content: Record<string, unknown>) => {
    const result = buildDeckFromSpec({ version: 1, title: "New", slides: [{ layout, content }] });
    assert.deepEqual(result.errors, [], layout);
    return result.presentation!.slides[0].elements;
  };
  const text = (elements: ReturnType<typeof build>, value: string) => elements.find(element => element.type === "text" && element.text === value)!;

  // Before-after: a panel without a value moves its title up into the
  // value's place, and a one-line title pulls its body up by one line.
  const panel = (label: string, value?: string) => ({ label, ...(value ? { value } : {}), title: `${label} title`, body: `${label} body.` });
  const withValues = build("wknd-before-after", { title: "Change", panels: [panel("Before", "12 days"), panel("After", "3 days")] });
  const without = build("wknd-before-after", { title: "Change", panels: [panel("Before"), panel("After")] });
  assert.ok(text(withValues, "12 days"));
  assert.equal(without.some(element => element.type === "text" && element.text === "12 days"), false);
  assert.equal(text(withValues, "Before title").y - text(without, "Before title").y, 122);
  const longTitle = "A title long enough to need a second line inside its panel, which is narrow";
  const twoLines = build("wknd-before-after", { title: "Change", panels: [{ ...panel("Before", "12 days"), title: longTitle }, panel("After", "3 days")] });
  const gap = (elements: ReturnType<typeof build>, title: string, body: string) => text(elements, body).y - text(elements, title).y;
  assert.equal(gap(twoLines, longTitle, "Before body.") - gap(withValues, "Before title", "Before body."), 39);
  assert.match(buildDeckFromSpec({ version: 1, slides: [{ layout: "wknd-before-after", content: { title: "One", panels: [panel("Before")] } }] }).errors[0].message, /exactly 2 items/);

  // Investment: the payment terms follow the last line item.
  const item = (name: string) => ({ name, amount: "Rp [TBD]" });
  const terms = "50% on signing, 50% at launch.";
  const six = build("wknd-investment", { title: "Investment", totalLabel: "Total", total: "Rp [TBD]", items: [1, 2, 3, 4, 5, 6].map(n => item(`Item ${n}`)), terms });
  const three = build("wknd-investment", { title: "Investment", totalLabel: "Total", total: "Rp [TBD]", items: [1, 2, 3].map(n => item(`Item ${n}`)), terms });
  assert.equal(text(six, terms).y - text(three, terms).y, 3 * 108);
  assert.equal(three.filter(element => element.type === "text" && /^Item /.test(element.text)).length, 3);

  // Testimonial: the role is optional, the quote is not.
  const quote = build("wknd-testimonial", { quote: "It just works.", name: "[Nama]" });
  assert.ok(text(quote, "[Nama]"));
  assert.match(buildDeckFromSpec({ version: 1, slides: [{ layout: "wknd-testimonial", content: { name: "[Nama]" } }] }).errors[0].path, /quote$/);
});

test("SOW and icon templates: cards follow their modules, rows close up, and two-tone titles stay on one line", () => {
  const build = (layout: string, content: Record<string, unknown>) => buildDeckFromSpec({ version: 1, title: "SOW", slides: [{ layout, content }] });
  const elements = (result: ReturnType<typeof build>) => {
    assert.deepEqual(result.errors, []);
    return result.presentation!.slides[0].elements;
  };
  const texts = (items: ReturnType<typeof elements>) => items.flatMap(element => element.type === "text" ? [element.text] : []);
  const cards = (items: ReturnType<typeof elements>) => items.filter(element => element.type === "shape" && element.cornerRadius === 28);
  const group = (title: string, count: number, product?: string) => ({ title, ...(product ? { product } : {}), items: Array.from({ length: count }, (_, index) => `${title} ${index + 1}`) });

  // SOW Modules: two groups split the width, three use 8 + 9 + 7 columns,
  // and each card counts its own modules in the deck's language.
  const two = elements(build("wknd-sow-modules", { title: "Ruang Lingkup", unit: "modul", modules: [group("Mobile", 5), group("Admin", 3)] }));
  assert.deepEqual(cards(two).map(card => card.width), [888, 888]);
  assert.ok(texts(two).includes("05") && texts(two).includes("03"));
  assert.equal(texts(two).filter(text => text === "modul").length, 2);
  assert.equal(texts(two).filter(text => /^(Mobile|Admin) \d$/.test(text)).length, 8);
  assert.deepEqual(cards(elements(build("wknd-sow-modules", { title: "Scope", modules: [group("A", 2), group("B", 2), group("C", 2)] }))).map(card => card.width), [584, 660, 508]);
  // With four, the last column stacks two cards; the lower one grows with its pills.
  const stacked = (count: number) => cards(elements(build("wknd-sow-modules", { title: "Scope", modules: [group("A", 2), group("B", 2), group("C", 2), group("D", count)] })))[3];
  assert.equal(stacked(3).height, 232);
  assert.ok(stacked(10).height > 232);
  const crowded = build("wknd-sow-modules", { title: "Scope", modules: [{ title: "A", items: Array.from({ length: 24 }, (_, index) => `A long module name ${index}`) }, group("B", 2)] });
  assert.deepEqual(crowded.errors.map(error => error.path), ["slides[0].content.modules[0].items"]);
  assert.deepEqual(build("wknd-sow-modules", { title: "Scope" }).errors.map(error => error.path), ["slides[0].content.modules"]);
  assert.match(build("wknd-sow-modules", { title: "Scope", modules: [group("A", 2)] }).errors[0].message, /2–4 groups; got 1/);
  assert.match(build("wknd-sow-modules", { title: "Scope", modules: [{ title: "A", items: [] }, group("B", 1)] }).errors[0].path, /modules\[0\]\.items$/);

  // SOW Overview: the total, bar and legend follow the groups; the total's
  // label is automatic unless given.
  const overview = elements(build("wknd-sow-overview", { title: "Scope of Work", modules: [group("Web", 7, "Site"), group("CMS", 4, "Strapi"), group("Admin", 1, "Strapi")] }));
  assert.ok(texts(overview).includes("12"));
  assert.ok(texts(overview).includes("modules across 2 products"));
  assert.ok(texts(overview).includes("Web 07"));
  assert.equal(overview.filter(element => element.type === "shape" && element.height === 24).length, 3);
  assert.deepEqual(cards(overview).map(card => [card.x, card.height]), [[668, 400], [1276, 824], [668, 400]]);
  const labelled = elements(build("wknd-sow-overview", { title: "Lingkup", totalLabel: "modul", modules: [group("Web", 2), group("CMS", 2)] }));
  assert.ok(texts(labelled).includes("modul"));
  assert.ok(texts(labelled).includes("4"));

  // Icon List: fewer rows drop the rules below the last one.
  const row = (title: string) => ({ title, body: `${title} body.` });
  const rules = (count: number) => elements(build("wknd-icon-list", { title: "List", rows: Array.from({ length: count }, (_, index) => row(`Row ${index + 1}`)) })).filter(element => element.type === "shape" && element.height === 1).length;
  assert.deepEqual([rules(2), rules(3), rules(4)], [3, 4, 5]);

  // Two-tone titles: the parts meet for the new text, a title without a
  // highlight is centred on its own, and a line too long is reported.
  const item = (title: string) => ({ title, body: "One sentence." });
  const items = [1, 2, 3, 4].map(n => item(`Feature ${n}`));
  const titleParts = (content: Record<string, unknown>) => elements(build("wknd-icon-features", { items, ...content })).filter(element => element.type === "text" && element.fontSize === 104);
  const [short] = titleParts({ title: "Hi" }).filter(element => element.type === "text" && element.text === "Hi");
  const [long] = titleParts({ title: "Features" }).filter(element => element.type === "text" && element.text === "Features");
  assert.ok(short.x > long.x, "A shorter title starts further right, so it stays centred.");
  const [highlight, rest] = titleParts({ highlight: "Built", title: "for teams" });
  assert.ok(highlight.type === "text" && rest.type === "text");
  assert.equal(highlight.align, "right");
  assert.ok(rest.x - (highlight.x + highlight.width) > 0 && rest.x - (highlight.x + highlight.width) < 20);
  assert.match(build("wknd-icon-features", { highlight: "Everything", title: "your team needs today", items }).errors.at(-1)!.message, /one line/);
});

test("mockup and split-photo templates: drawn content follows the data, and what does not fit is reported", () => {
  const build = (layout: string, content: Record<string, unknown>) => buildDeckFromSpec({ version: 1, title: "Mockups", slides: [{ layout, content }] });
  const elements = (result: ReturnType<typeof build>) => {
    assert.deepEqual(result.errors, []);
    return result.presentation!.slides[0].elements;
  };
  const texts = (items: ReturnType<typeof elements>) => items.flatMap(element => element.type === "text" ? [element] : []);
  const paths = (result: ReturnType<typeof build>) => result.errors.map(error => error.path.replace("slides[0].content.", ""));

  // Laptop callouts: two or four; with two, the pair moves to the middle row.
  const callout = (tag: string) => ({ tag, title: `${tag} title`, body: "One line body." });
  const cardRows = (count: number) => elements(build("wknd-mockup-laptop-callouts", { title: "Fitur", callouts: Array.from({ length: count }, (_, index) => callout(`Tag ${index + 1}`)) }))
    .filter(element => element.type === "shape" && element.width === 450).map(element => element.y);
  assert.deepEqual(cardRows(4).sort(), [334, 334, 720, 720]);
  assert.deepEqual(cardRows(2), [527, 527]);
  assert.match(build("wknd-mockup-laptop-callouts", { title: "Fitur", callouts: [1, 2, 3].map(n => callout(`T${n}`)) }).errors[0].message, /2 or 4 items; got 3/);

  // Device matrix: one column per device, right-aligned, and every result row matches.
  const matrix = elements(build("wknd-mockup-phone", { title: "Matrix", devices: ["iPhone", "Pixel", "Galaxy"], tests: [{ name: "Login", results: ["pass", "fail", "minor"] }] }));
  assert.deepEqual(texts(matrix).filter(element => ["iPhone", "Pixel", "Galaxy"].includes(element.text)).map(element => element.x), [1370, 1522, 1674]);
  assert.deepEqual(texts(matrix).filter(element => ["✓", "✕", "!"].includes(element.text) && element.width === 32).map(element => element.text), ["✓", "✕", "!"]);
  assert.deepEqual(paths(build("wknd-mockup-phone", { title: "M", devices: ["A", "B"], tests: [{ name: "Login", results: ["pass"] }, { name: "X", results: ["pass", "great"] }] })), ["tests[0].results", "tests[1].results"]);
  assert.deepEqual(paths(build("wknd-mockup-phone", { title: "M", devices: ["A"], tests: [{ name: "Login", results: ["pass"] }] })), ["devices"]);
  assert.deepEqual(paths(build("wknd-mockup-phone", { title: "M" })), ["devices", "tests"]);

  // QA: severity labels are the deck's words and their badges fit them.
  const qa = elements(build("wknd-mockup-phone-qa", { title: "QA", issues: [{ title: "Login", severity: "critical" }, { title: "Logo", description: "Blur.", severity: "minor" }], severityLabels: { critical: "Kritis", major: "Sedang", minor: "Ringan" } }));
  const badges = texts(qa).filter(element => ["Kritis", "Ringan"].includes(element.text));
  assert.equal(badges.length, 2);
  assert.ok(badges[1].width > badges[0].width, "A longer label gets a wider badge.");
  assert.ok(!texts(qa).some(element => element.text === "3"), "Only the given issues are drawn.");
  assert.deepEqual(paths(build("wknd-mockup-phone-qa", { title: "QA", issues: [{ title: "A", severity: "huge" }, { title: "A title far too long to share its line with a badge", severity: "minor" }] })), ["issues[0].severity", "issues[1].title"]);
  assert.match(build("wknd-mockup-phone-qa", { title: "QA", issues: Array.from({ length: 5 }, () => ({ title: "A", severity: "minor" })) }).errors[0].message, /1–4 issues; got 5/);

  // Regression: fixes stack under each other, closer when a fix takes one line.
  const fixTops = (fixes: string[]) => texts(elements(build("wknd-mockup-phone-regression", { title: "Fix", fixes: fixes.map(text => ({ text })) }))).filter(element => fixes.includes(element.text)).map(element => element.y);
  assert.deepEqual(fixTops(["Short one", "Second"]), [490, 540]);
  assert.deepEqual(fixTops(["A much longer fix description that will surely wrap onto a second line here", "Second"]), [490, 570]);
  const versions = texts(elements(build("wknd-mockup-phone-regression", { title: "Fix", beforeLabel: "Sebelum · v1.0.0", fixes: [{ text: "One" }] })));
  assert.ok(versions.find(element => element.text === "Sebelum · v1.0.0")!.width > 173, "The version label grows with its text.");

  // Shipped: a metric without a before value has no strike or arrow; a
  // label too long beside its values is reported.
  const shipped = elements(build("wknd-mockup-phone-shipped", { title: "Shipped", metrics: [{ label: "Crash", after: "0" }, { label: "Harga", before: "Rp 1.200.000", after: "Rp 900.000" }] }));
  assert.equal(texts(shipped).filter(element => element.text === "→").length, 1);
  const before = texts(shipped).find(element => element.text === "Rp 1.200.000")!;
  const strike = shipped.find(element => element.type === "shape" && element.height < 3 && element.y > before.y && element.y < before.y + before.height)!;
  assert.ok(strike.x >= before.x && strike.x + strike.width <= before.x + before.width, "The strike sits on the before value.");
  assert.ok(paths(build("wknd-mockup-phone-shipped", { title: "S", metrics: [{ label: "A very long metric label that keeps going and going", before: "Rp 1.200.000", after: "Rp 900.000" }] })).includes("metrics[0]"));

  // Split photo: the highlight is its own dark run inside the muted lead.
  const split = texts(elements(build("wknd-image-split", { title: "Kami", lead: "Kami membangun aplikasi yang cepat dan mudah dipakai.", leadHighlight: "cepat" })));
  const highlight = split.find(element => element.text === "cepat")!;
  const lead = split.find(element => element.text.startsWith("Kami membangun"))!;
  assert.notEqual(highlight.color, lead.color);
  assert.equal(highlight.y, lead.y);
  assert.ok(highlight.x > lead.x);
  assert.deepEqual(paths(build("wknd-image-split", { title: "Kami", lead: "Kami membangun aplikasi.", leadHighlight: "lambat" })), ["leadHighlight"]);
  assert.match(build("wknd-image-split", { title: "Kami", lead: "Kata ".repeat(60) }).errors[0].message, /lines and 5 fit/);
  assert.deepEqual(paths(build("wknd-image-split", { title: "Kami", leadHighlight: "x" })), ["leadHighlight"]);
});

test("stable identity, one-slide updates, insert position, and persistent idempotent retries", async t => {
  const { service, directory } = await fixture(t);
  const created = await service.create({ requestId: "create", spec });
  const deckId = created.presentation.id;
  const slideId = created.presentation.slides[0].id;
  assert.deepEqual(await service.create({ requestId: "create", spec }), created);
  const args = { deckId, slideId, expectedRevision: 1, requestId: "update", contentPatch: { title: "Revised" } };
  const updated = await service.update(args);
  assert.equal(updated.presentation.id, deckId);
  assert.equal(updated.presentation.slides[0].id, slideId);
  assert.deepEqual(updated.presentation.slides[1], created.presentation.slides[1]);
  const restarted = new DeckService(new FileRepository(directory));
  assert.deepEqual(await restarted.update(args), updated);
  await assert.rejects(service.update({ ...args, contentPatch: { title: "Different" } }), isCode("REQUEST_ID_REUSED"));
  const added = await service.add({ deckId, expectedRevision: 2, requestId: "insert", afterSlideId: slideId, slideSpec: spec.slides[1] });
  assert.equal(added.presentation.slides.length, 3);
  assert.deepEqual(added.presentation.slides[2], created.presentation.slides[1]);
  // A lost old Save acknowledgement must not advance a browser to a newer revision
  // while falsely marking its old draft as current.
  await assert.rejects(restarted.update(args), isCode("REQUEST_ALREADY_APPLIED"));
  // Windows has no Unix file modes.
  if (process.platform !== "win32") assert.equal((await stat(join(directory, "decks", `${deckId}.json`))).mode & 0o777, 0o600);
  assert.equal((await readdir(join(directory, "decks"))).filter(name => name.endsWith(".tmp")).length, 0);
});

test("concurrent updates and stale browser saves cannot overwrite the committed revision", async t => {
  const { service, repository } = await fixture(t);
  const deck = await service.create({ requestId: "create", spec });
  const deckId = deck.presentation.id;
  const results = await Promise.allSettled(["One", "Two"].map(title => service.update({ deckId, slideId: deck.presentation.slides[0].id, expectedRevision: 1, requestId: title, contentPatch: { title } })));
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  const rejected = results.find(result => result.status === "rejected") as PromiseRejectedResult;
  assert.ok(isCode("REVISION_CONFLICT")(rejected.reason));
  const current = await repository.read(deckId);
  await assert.rejects(service.save({ deckId, expectedRevision: 1, requestId: "stale-save", presentation: deck.presentation }), isCode("REVISION_CONFLICT"));
  assert.deepEqual(await repository.read(deckId), current);
});

test("invalid builder input and unsupported layouts never commit partial output", async t => {
  const { service, directory } = await fixture(t);
  await assert.rejects(service.create({ requestId: "partial", spec: { slides: [...spec.slides, { layout: "wknd-no-such-layout" }] } }), isCode("UNSUPPORTED_LAYOUT"));
  await assert.rejects(service.create({ requestId: "overflow", spec: { slides: [{ layout: "wknd-cover-brand", content: { title: "W".repeat(200) } }] } }), isCode("BUILD_FAILED"));
  await assert.rejects(service.create({ requestId: "shape", spec: { slides: [{ layout: "wknd-questions", content: { steps: [] } }] } }), isCode("BUILD_FAILED"));
  await assert.rejects(service.create({ requestId: "remote", spec: { slides: [{ layout: "wknd-image-chapter", content: { title: "Test", background: "https://example.com/test.png" } }] } }), isCode("EXTERNAL_ASSET"));
  assert.deepEqual(await readdir(join(directory, "decks")), []);
  const full = await service.create({ requestId: "full", spec: { slides: Array.from({ length: 60 }, () => spec.slides[0]) } });
  await assert.rejects(service.add({ deckId: full.presentation.id, expectedRevision: 1, requestId: "over", slideSpec: spec.slides[0] }), isCode("SLIDE_LIMIT"));
  assert.equal((await service.get(full.presentation.id)).revision, 1);
  const tooMany = structuredClone(full.presentation);
  tooMany.slides.push({ id: "manual-extra", background: "#FFFFFF", elements: [] });
  await assert.rejects(service.save({ deckId: full.presentation.id, expectedRevision: 1, requestId: "oversize-save", presentation: tooMany }), isCode("SLIDE_LIMIT"));
});

test("manual saves mark only changed sources stale, explicit rebuild preserves deck identity", async t => {
  const { service } = await fixture(t);
  const created = await service.create({ requestId: "create", spec });
  const presentation = structuredClone(created.presentation);
  const target = presentation.slides[0];
  const title = target.elements.find(element => element.type === "text" && element.text === "Local Deck");
  assert.ok(title?.type === "text"); title.text = "Manual";
  const saved = await service.save({ deckId: presentation.id, expectedRevision: 1, requestId: "manual", presentation });
  assert.equal(saved.sources[target.id].stale, true);
  assert.equal(saved.sources[presentation.slides[1].id].stale, false);
  await assert.rejects(service.update({ deckId: presentation.id, slideId: target.id, expectedRevision: 2, requestId: "patch", contentPatch: { title: "Agent" } }), isCode("SLIDE_SOURCE_STALE"));
  const rebuilt = await service.update({ deckId: presentation.id, slideId: target.id, expectedRevision: 2, requestId: "rebuild", slideSpec: spec.slides[0], replaceManual: true });
  assert.equal(rebuilt.sources[target.id].stale, false);
  assert.equal(rebuilt.revision, 3);
});

test("failed writes leave the previous document intact; writer lock excludes a second service", async t => {
  const { service, repository, directory } = await fixture(t);
  const deck = await service.create({ requestId: "create", spec });
  const before = await readFile(join(directory, "decks", `${deck.presentation.id}.json`), "utf8");
  const write = repository.write.bind(repository);
  repository.write = async () => { throw new Error("simulated disk error"); };
  await assert.rejects(service.update({ deckId: deck.presentation.id, slideId: deck.presentation.slides[0].id, expectedRevision: 1, requestId: "fail", contentPatch: { title: "Changed" } }));
  assert.equal(await readFile(join(directory, "decks", `${deck.presentation.id}.json`), "utf8"), before);
  repository.write = write;
  const release = await repository.acquireWriter();
  await assert.rejects(new FileRepository(directory).acquireWriter(), isCode("SERVICE_ALREADY_RUNNING"));
  await release();
});

test("nonpersisted editor store never reads or writes legacy localStorage", async t => {
  const { service } = await fixture(t);
  const deck = await service.create({ requestId: "create", spec });
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: { get localStorage() { throw new Error("Legacy storage accessed"); } } });
  try {
    const store = createEditorStore(deck.presentation, { persist: false });
    store.getState().updatePresentationTitle("Local editor");
    assert.equal(store.getState().presentation.title, "Local editor");
    store.getState().undo();
    assert.equal(store.getState().presentation.title, deck.presentation.title);
    await store.persist.rehydrate();
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("authenticated loopback API, exact backup, ten real MCP stdio tools and the plan_deck prompt", async t => {
  const { service, directory } = await fixture(t);
  const connection = { url: "http://127.0.0.1:0", appUrl: "http://localhost:3000", token: "test-local-secret" };
  const server = createDeckHttpServer(service, connection);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  connection.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  t.after(() => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }));
  await atomicWrite(join(directory, "connection.json"), connection);
  assert.equal((await fetch(`${connection.url}/health`)).status, 401);
  assert.equal((await fetch(`${connection.url}/health`, { headers: { Authorization: `Bearer ${connection.token}`, Origin: "http://evil.example" } })).status, 403);
  const deniedHost = await new Promise<number | undefined>((resolve, reject) => {
    const request = httpRequest(`${connection.url}/health`, { headers: { Authorization: `Bearer ${connection.token}`, Host: "evil.example" } }, response => {
      response.resume(); response.on("end", () => resolve(response.statusCode));
    });
    request.on("error", reject); request.end();
  });
  assert.equal(deniedHost, 403);
  const raw = ' {"state":{"presentation":"original inline images"},"version":4} ';
  const backup = await fetch(`${connection.url}/backups`, { method: "POST", headers: { Authorization: `Bearer ${connection.token}`, "Content-Type": "application/json", Origin: connection.appUrl }, body: JSON.stringify({ raw }) });
  assert.equal(backup.headers.get("access-control-allow-origin"), connection.appUrl);
  const { backupId } = await backup.json();
  assert.equal(JSON.parse(await readFile(join(directory, "backups", `${backupId}.json`), "utf8")).raw, raw);
  const transport = new StdioClientTransport({ command: process.execPath, args: ["--import", "tsx", "scripts/deck-mcp.ts"], cwd: resolve("."), env: { ...process.env as Record<string, string>, DECK_DATA_DIR: directory }, stderr: "pipe" });
  const client = new Client({ name: "deck-agent-test", version: "1" });
  t.after(() => client.close());
  await client.connect(transport);
  const listed = await client.listTools();
  assert.deepEqual(listed.tools.map(tool => tool.name).sort(), ["list_layouts", "get_brand_styles", "create_deck", "get_deck", "add_slide", "update_slide", "preview_deck", "start_deck_run", "finish_deck", "get_deck_playbook"].sort());
  const playbook = await client.callTool({ name: "get_deck_playbook", arguments: {} });
  assert.notEqual(playbook.isError, true);
  assert.match(String((playbook.structuredContent as { playbook: string }).playbook), /Storyline \(approval point\)/);
  const prompts = await client.listPrompts();
  assert.deepEqual(prompts.prompts.map(prompt => prompt.name), ["plan_deck"]);
  const planned = await client.getPrompt({ name: "plan_deck", arguments: { brief: "Pitch untuk [Nama Klien]" } });
  const promptText = (planned.messages[0].content as { text: string }).text;
  assert.match(promptText, /WKND deck playbook/);
  assert.match(promptText, /Pitch untuk \[Nama Klien\]/);
  async function call(name: string, args: Record<string, unknown>) {
    const result = await client.callTool({ name, arguments: args });
    assert.equal(result.isError, false, JSON.stringify(result.content));
    return result.structuredContent as Record<string, unknown>;
  }
  const catalog = await call("list_layouts", {});
  assert.equal((catalog.layouts as unknown[]).length, 64);
  const styles = await call("get_brand_styles", {});
  assert.equal(styles.fontFamily, "Plus Jakarta Sans");
  const created = await call("create_deck", { requestId: "stdio-create", spec });
  const slides = created.slides as { id: string }[];
  const updated = await call("update_slide", { deckId: created.deckId, slideId: slides[0].id, expectedRevision: 1, requestId: "stdio-update", contentPatch: { title: "Via MCP" } });
  assert.equal(updated.revision, 2);
  const fetched = await call("get_deck", { deckId: created.deckId });
  assert.equal(fetched.revision, 2);
  const preview = await call("preview_deck", { deckId: created.deckId, revision: 2 });
  assert.equal(new URL(String(preview.previewUrl)).pathname, "/preview");
  assert.equal(preview.screenshot, null);
  const added = await call("add_slide", { deckId: created.deckId, expectedRevision: 2, requestId: "stdio-add", slideSpec: spec.slides[1] });
  assert.equal(added.revision, 3);
  const invalid = await client.callTool({ name: "add_slide", arguments: { deckId: created.deckId, expectedRevision: 3, requestId: "unsupported", slideSpec: { layout: "wknd-no-such-layout" } } });
  assert.equal(invalid.isError, true);
  assert.equal((invalid.structuredContent as { error: { code: string } }).error.code, "UNSUPPORTED_LAYOUT");
});

test("journal editor: page numbers and labels follow reorders, and added slides take the deck's running title", () => {
  const built = buildDeckFromSpec({ style: "wknd-journal", title: "Kopi — Proposal", slides: [
    { layout: "wknd-journal-cover", content: { title: "Kopi,\nonline." } },
    { layout: "wknd-journal-opener", content: { title: "Where you stand", topics: [{ label: "Speed" }, { label: "Prices" }] } },
    { layout: "wknd-journal-opener", content: { title: "Moving safely", topics: [{ label: "Links" }, { label: "Content" }] } },
  ] });
  assert.deepEqual(built.errors, []);
  const slot = (slide: { elements: { type: string; journalSlot?: string; text?: string }[] }, name: string) =>
    slide.elements.find(element => element.journalSlot === name)?.text;
  const store = createEditorStore(built.presentation, { persist: false });
  // Loading changes nothing.
  assert.equal(store.getState().presentation.slides, built.presentation.slides);

  store.getState().reorderSlides(2, 1);
  let slides = store.getState().presentation.slides;
  assert.equal(slot(slides[1], "chapter-title"), "Moving safely");
  assert.equal(slot(slides[1], "chapter-number"), "01");
  assert.equal(slot(slides[1], "page-number"), "02");
  assert.equal(slot(slides[2], "section"), "( Journal 02 / 02 )");

  store.getState().selectSlide(slides[2].id);
  store.getState().addSlide();
  slides = store.getState().presentation.slides;
  assert.equal(slides.length, 4);
  assert.equal(slides[3].background, "#05060B");
  assert.equal(slot(slides[3], "running-title"), "Kopi — Proposal");
  assert.equal(slot(slides[3], "page-number"), "04");
  assert.equal(slot(slides[3], "section"), "( Journal 02 · Where you stand )");
});

test("journal templates: focus, pills, rows and source lines are arranged from the content", () => {
  const find = (slide: { elements: { id: string }[] }, predicate: (element: Record<string, unknown>) => boolean) =>
    slide.elements.find(element => predicate(element as unknown as Record<string, unknown>)) as unknown as Record<string, unknown>;
  const built = buildDeckFromSpec({ style: "wknd-journal", title: "Kopi", slides: [
    { layout: "wknd-journal-focus", content: { items: [{ text: "One." }, { text: "Two." }, { text: "Three." }], current: 3, what: "What to know.", source: "Your SEO tool" } },
    { layout: "wknd-journal-converge", content: { title: "Two lines,\nhere.", answer: "The cause.", symptoms: [{ label: "Slow" }, { label: "Too many plugins" }, { label: "Prices differ per page" }, { label: "Hard to find" }, { label: "Every change needs a developer" }] } },
    { layout: "wknd-journal-recommendation", content: { title: "Move to Shopify.", optionLabel: "ON SHOPIFY", closing: "Nothing gets lost.", rows: [{ goal: "Be found", today: "Slow", after: "Fast" }, { goal: "Prices", today: "By hand", after: "One place" }] } },
  ] });
  assert.deepEqual(built.errors, []);
  const [focus, converge, recommendation] = built.presentation.slides;

  // The third item is in focus: dark text, the card says 03, the dot and the yellow square move.
  const texts = focus.elements.filter(element => element.type === "text").map(element => (element as { text: string }).text);
  assert.ok(texts.includes("03"));
  assert.ok(!texts.includes("Fourth point.") && !texts.includes("Fifth point."));
  assert.equal(find(focus, element => element.text === "Three.").color, "#0A0A0A");
  assert.equal(find(focus, element => element.text === "One.").color, "#A3A3A3");
  assert.ok(texts.includes("( Your SEO tool )"));
  const marker = find(focus, element => element.fill === "#FBB03A");
  assert.equal(marker.y, 263);
  assert.ok((marker.x as number) > 1640);

  // Pills fit their labels; the longest stays clear of where the lines bend.
  const pills = converge.elements.filter(element => element.type === "shape" && (element as { stroke: string }).stroke === "#E04E2B").map(element => element.width);
  assert.equal(pills.length, 5);
  assert.ok(pills[0] < pills[2] && pills[2] < pills[4]);
  assert.ok(64 + Math.max(...pills) <= 480);

  // Two rows: the panels end under the second row; the closing line gets its arrow.
  const panels = recommendation.elements.filter(element => element.type === "image").map(element => element.height);
  assert.deepEqual(panels, [430, 430]);
  assert.ok(recommendation.elements.some(element => element.type === "text" && (element as { text: string }).text === "→  Nothing gets lost."));

  // Current can't point past the last item.
  const tooFar = buildDeckFromSpec({ style: "wknd-journal", slides: [{ layout: "wknd-journal-focus", content: { items: [{ text: "One." }, { text: "Two." }, { text: "Three." }], current: 4, what: "What." } }] });
  assert.deepEqual(tooFar.errors, [{ path: "slides[0].content.current", message: "There are 3 items, so current is 1–3." }]);
});

test("journal accents: the opener's glow colors its journal, answer lines replace sources, two-line titles and one-panel tables", () => {
  type Element = Record<string, unknown>;
  const find = (slide: { elements: unknown[] }, predicate: (element: Element) => boolean) => slide.elements.find(element => predicate(element as Element)) as Element | undefined;
  const mark = (slide: { elements: unknown[] }) => find(slide, element => element.journalSlot === "accent-mark")?.fill ?? find(slide, element => element.width === 10 && element.height === 10)?.fill;
  const answer = (slide: { elements: unknown[] }) => find(slide, element => element.journalSlot === "answer-line");
  const content = (kicker: string, extra: Record<string, unknown> = {}) => ({ layout: "wknd-journal-content", content: { kicker, title: "A claim.", body: "Why it matters.", ...extra } });
  const built = buildDeckFromSpec({ style: "wknd-journal", title: "Kopi", slides: [
    content("BEFORE ANY JOURNAL"),
    { layout: "wknd-journal-opener", content: { title: "Where you stand", topics: [{ label: "One" }, { label: "Two" }, { label: "Three" }, { label: "Four" }, { label: "Five" }] } },
    content("FINDING", { closing: "The answer." }),
    { layout: "wknd-journal-opener", content: { title: "Our\nrecommendation", topics: [{ label: "One" }, { label: "Two" }], accent: "blue" } },
    content("IN BLUE"),
    content("A RISK", { accent: "orange", source: "Our estimate" }),
    { layout: "wknd-journal-opener", content: { title: "Things to know", topics: [{ label: "One" }, { label: "Two" }], accent: "yellow" } },
    { layout: "wknd-journal-recommendation", content: { title: "Two ways.", optionLabel: "OPTION B", rows: [{ goal: "Cost", today: "Higher", after: "Lower" }, { goal: "Who", today: "A developer", after: "Your team" }], panels: "one", titleSize: 120, closing: "Option B." } },
  ] });
  assert.deepEqual(built.errors, []);
  const slides = built.presentation!.slides;

  // Before the first opener a slide keeps its own color; then each journal's
  // slides take its opener's accent, unless a slide sets its own.
  assert.equal(mark(slides[0]), "#E04E2B");
  assert.equal(mark(slides[2]), "#E04E2B");
  assert.equal(answer(slides[2])?.color, "#E04E2B");
  assert.equal(answer(slides[2])?.text, "→  The answer.");
  assert.equal(mark(slides[4]), "#3D63FF");
  assert.equal(mark(slides[5]), "#E04E2B");
  assert.equal(find(slides[5], element => element.width === 10 && element.height === 10)?.journalSlot, undefined);
  assert.equal(mark(slides[7]), "#FBB03A");
  assert.equal(answer(slides[7])?.color, "#FBB03A");
  // A slide without an answer has no answer line.
  assert.equal(answer(slides[4]), undefined);

  // Openers: the glow and big number in the accent, five topics, and a
  // two-line title set at 140 px.
  const glow = (slide: { elements: unknown[] }) => find(slide, element => element.type === "image")?.src;
  assert.equal(glow(slides[1]), "/assets/journal/chapter-glow-orange.jpg");
  assert.equal(glow(slides[3]), "/assets/journal/chapter-glow-blue.jpg");
  assert.equal(find(slides[3], element => element.journalSlot === "chapter-number")?.color, "#2840A5");
  assert.equal(slides[1].elements.filter(element => element.type === "shape" && element.y === 846).length, 5);
  assert.equal(find(slides[1], element => element.journalSlot === "chapter-title")?.fontSize, 176);
  const twoLine = find(slides[3], element => element.journalSlot === "chapter-title")!;
  assert.deepEqual([twoLine.fontSize, twoLine.y], [140, 210]);
  // Two topics spread over the row.
  assert.deepEqual(slides[3].elements.filter(element => element.type === "shape" && element.y === 846).map(element => element.width), [872, 872]);

  // One panel: no today panel, the option panel at the demo's place, ended
  // under the second row; the big title.
  const panels = slides[7].elements.filter(element => element.type === "image");
  assert.deepEqual(panels.map(element => [element.x, element.y, element.width, element.height]), [[1270, 400, 586, 440]]);
  assert.equal(find(slides[7], element => element.text === "Two ways.")?.fontSize, 120);
  assert.equal(find(slides[7], element => element.text === "Higher")?.color, "#B9BDC8");

  // Moving the opener re-colors the journal: the sync follows the order.
  const moved = syncJournalFrame([slides[0], slides[3], slides[2]]);
  assert.equal(mark(moved[2]), "#3D63FF");
  assert.equal(answer(moved[2])?.color, "#3D63FF");

  // In the editor, a square recolored by hand keeps its color through later
  // changes, such as a reorder.
  const store = createEditorStore(built.presentation!, { persist: false });
  const square = slides[4].elements.find(element => element.journalSlot === "accent-mark")!;
  store.getState().updateElement(slides[4].id, square.id, { fill: "#FBB03A" });
  store.getState().reorderSlides(4, 5);
  const after = store.getState().presentation.slides.find(slide => slide.id === slides[4].id)!;
  assert.equal(after.elements.find(element => element.id === square.id)?.type === "shape" && (after.elements.find(element => element.id === square.id) as { fill: string }).fill, "#FBB03A");

  // A slide ends with a source line or an answer line, not both; a long
  // title doesn't fit at 120 px; long cells don't fit one panel.
  const errors = (slide: unknown) => buildDeckFromSpec({ style: "wknd-journal", slides: [slide as never] }).errors.map(item => `${item.path}: ${item.message}`).join("\n");
  assert.match(errors(content("BOTH", { source: "A source", closing: "An answer." })), /closing: A slide ends with a source line or with the journal's answer line, not both/);
  assert.match(errors({ layout: "wknd-journal-recommendation", content: { title: "A recommendation that runs far too long for the big title", optionLabel: "B", rows: [{ goal: "Cost", today: "Higher", after: "Lower" }, { goal: "Who", today: "Dev", after: "Team" }], titleSize: 120 } }), /title: Too long for the 120 px title/);
  const long = "A longer description of how it works today, which fits the four lines of the two-panel table but runs past the three lines of the one-panel table's cells";
  assert.match(errors({ layout: "wknd-journal-recommendation", content: { title: "Two ways.", optionLabel: "B", rows: [{ goal: "Cost", today: long, after: "Lower" }, { goal: "Who", today: "Dev", after: "Team" }], panels: "one" } }), /rows: Row 1 doesn't fit the one-panel table/);
});

test("journal catalogue templates: capsules, stacks, checklists, rules and the yellow focus card follow their content", () => {
  type Element = Record<string, unknown>;
  const build = (layout: string, content: Record<string, unknown>) => {
    const result = buildDeckFromSpec({ style: "wknd-journal", slides: [{ layout, content }] });
    assert.deepEqual(result.errors, [], layout);
    return result.presentation!.slides[0].elements as unknown as Element[];
  };
  const errors = (layout: string, content: Record<string, unknown>) =>
    buildDeckFromSpec({ style: "wknd-journal", slides: [{ layout, content }] }).errors.map(item => `${item.path}: ${item.message}`).join("\n");
  const text = (elements: Element[], value: string) => elements.find(element => element.text === value)!;
  const shapeAt = (elements: Element[], box: { x: number; y: number }) => elements.find(element => element.type === "shape" && element.x === box.x && element.y === box.y)!;

  // Stats: each capsule fits its number and label, side by side; the
  // highlighted one is yellow; too wide for the left side is an error.
  const stats = build("wknd-journal-stats-shot", { title: "Two\nlines.", stats: [{ value: "42", label: "SCORE / 100" }, { value: "7", label: "A LONGER LABEL HERE" }], highlight: 2 });
  const [first, second] = [text(stats, "42"), text(stats, "7")];
  assert.equal(first.x, 64);
  assert.equal(second.x, (first.x as number) + (first.width as number) + 24);
  assert.ok((second.width as number) > (first.width as number), "A long label widens its capsule.");
  assert.equal(second.color, "#FBB03A");
  assert.equal(first.color, "#FFFFFF");
  assert.match(errors("wknd-journal-stats-shot", { title: "T.", stats: [{ value: "12,345", label: "A" }, { value: "67,890", label: "B" }, { value: "13,579", label: "C" }] }), /stats: The capsules need \d+ px and the left side has 1032/);

  // Stacks stand on one line; the base is filled and twice as tall, "+"
  // layers are faded; too many layers is an error.
  const stacks = build("wknd-journal-two-stacks", { title: "A.\nB.", left: [{ label: "Hosting" }, { label: "+ more" }], right: [{ label: "Base" }, { label: "Theme" }], base: "right" });
  const pill = (label: string) => { const item = text(stacks, label); return shapeAt(stacks, { x: item.x as number, y: item.y as number }); };
  assert.equal((pill("Hosting").y as number) + (pill("Hosting").height as number), 940);
  assert.equal((pill("Base").y as number) + (pill("Base").height as number), 940);
  assert.equal(pill("Base").height, 156);
  assert.equal(pill("Base").fill, "#032ABF");
  assert.equal(text(stacks, "+ more").color, "#7D8294");
  assert.equal(pill("Theme").y, 940 - 156 - 12 - 72);
  const six = Array.from({ length: 6 }, (_, index) => ({ label: `Layer ${index + 1}` }));
  assert.equal(errors("wknd-journal-two-stacks", { title: "T.", left: six, right: [{ label: "Base" }] }), "");
  assert.match(errors("wknd-journal-two-stacks", { title: "T.", left: [{ label: "A" }], right: six }), /right: Too many layers to stack: with the base, five fit/);

  // Checklists: the first rows take the first legend color, the note goes
  // under the shorter list, the legend ends at the frame's right edge.
  const lists = build("wknd-journal-two-checklists", { title: "T.", firstLabel: "UPKEEP", secondLabel: "CONTENT", left: [{ text: "One" }, { text: "Two" }, { text: "Three" }], leftFirst: 2, right: [{ text: "Four" }, { text: "Five" }, { text: "Six" }, { text: "Seven" }], rightFirst: 0, note: "A note." });
  const square = (label: string) => { const item = text(lists, label); return shapeAt(lists, { x: (item.x as number) - 32, y: (item.y as number) + 12 }).fill; };
  assert.deepEqual(["One", "Two", "Three", "Four"].map(square), ["#E04E2B", "#E04E2B", "#3D63FF", "#3D63FF"]);
  assert.deepEqual([text(lists, "A note.").x, text(lists, "A note.").y], [64, 430 + 3 * 82 + 26]);
  const legend = text(lists, "CONTENT");
  assert.equal((legend.x as number) + (legend.width as number), 1856);

  // At a glance: the closing rule sits under the last row.
  const glance = build("wknd-journal-glance", { title: "T.", rows: [{ what: "A", how: "B" }, { what: "C", how: "D" }] });
  assert.ok(glance.some(element => element.type === "shape" && element.y === 390 + 2 * 112 && element.width === 1792));
  assert.ok(!glance.some(element => element.type === "shape" && element.y === 390 + 5 * 112));

  // Stacked rows without a slot have no dashed box.
  assert.ok(!build("wknd-journal-stacked-rows", { title: "T.", rows: [1, 2, 3].map(n => ({ word: `W${n}`, note: "N" })) }).some(element => element.dashed));

  // In a yellow journal the focus card turns yellow, with a blue square.
  const deck = buildDeckFromSpec({ style: "wknd-journal", slides: [
    { layout: "wknd-journal-opener", content: { title: "Things to know", topics: [{ label: "A" }, { label: "B" }], accent: "yellow" } },
    { layout: "wknd-journal-focus", content: { items: [{ text: "One." }, { text: "Two." }, { text: "Three." }], what: "What." } },
  ] });
  assert.deepEqual(deck.errors, []);
  const focus = deck.presentation!.slides[1].elements as unknown as Element[];
  assert.equal(focus.find(element => element.journalSlot === "focus-card")?.src, "/assets/journal/focus-card-yellow.jpg");
  assert.equal(focus.find(element => element.journalSlot === "focus-marker")?.fill, "#032ABF");
});

test("new presentations start in one template set, and the editor never mixes sets", () => {
  const journal = createDefaultPresentation("wknd-journal", { layoutId: "wknd-journal-opener" });
  assert.equal(journal.style, "wknd-journal");
  assert.equal(journal.slides.length, 1);
  assert.ok(journal.slides[0].elements.some(element => element.journalSlot === "chapter-number" && (element as { text: string }).text === "01"));
  const blankJournal = createDefaultPresentation("wknd-journal", "blank");
  assert.equal(blankJournal.slides[0].background, "#05060B");
  // A template from the other set is not a valid start; the set's blank slide is used instead.
  const mismatched = createDefaultPresentation("wknd-journal", { layoutId: "wknd-cover-brand" });
  assert.equal(mismatched.slides[0].background, "#05060B");
  const threeD = createDefaultPresentation("wknd-3d", { layoutId: "wknd-cover-brand" });
  assert.equal(threeD.style, undefined);

  const store = createEditorStore(journal, { persist: false });
  store.getState().addLayoutSlide("wknd-cover-brand");
  assert.equal(store.getState().presentation.slides.length, 1);
  store.getState().importDeck(threeD, "append");
  assert.equal(store.getState().presentation.slides.length, 1);
  store.getState().addLayoutSlide("wknd-journal-content");
  assert.equal(store.getState().presentation.slides.length, 2);
});
