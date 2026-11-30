import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readdir, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { AddressInfo } from "node:net";
import { FileRepository, atomicWrite } from "../lib/deck-service/file-repository";
import { DeckService } from "../lib/deck-service/deck-service";
import { DeckError } from "../lib/deck-service/deck-document";
import { createDeckHttpServer } from "../lib/deck-service/http-server";
import { withTimeout } from "../lib/deck-service/render-contract";
import { runCli } from "../lib/deck-cli/cli";
import { COMMANDS } from "../lib/deck-cli/commands";
import { GUIDE_TOPICS } from "../lib/deck-cli/guide";
import { getDeckSpecCatalog } from "../lib/deck-spec/layout-catalog";
import { gridWidth, gridX, gridY } from "../lib/layouts/layout-grid";

const deck = { version: 1 as const, title: "CLI test", slides: [
  { layout: "wknd-cover-brand", content: { title: "Kopi" } },
  { layout: "wknd-full-text-statement", content: { title: "Loyal,\ntapi lelah.", columns: [{ body: "Satu." }, { body: "Dua." }, { body: "Tiga [X]." }] } },
  { layout: "wknd-thank-you", content: { subtitle: "Terima kasih." } },
] };
const isCode = (code: string) => (error: unknown) => error instanceof DeckError && error.code === code;

async function repository(t: { after: (fn: () => unknown) => void }) {
  const directory = await mkdtemp(join(tmpdir(), "deck-cli-test-"));
  const repo = new FileRepository(directory);
  await repo.initialize();
  t.after(() => rm(directory, { recursive: true, force: true }));
  return { directory, repo };
}

// A deck service on a free loopback port, plus a CLI runner that captures output.
async function serve(t: { after: (fn: () => unknown) => void }, directory: string, service: DeckService, options: Parameters<typeof createDeckHttpServer>[2] = {}) {
  const connection = { url: "http://127.0.0.1:0", appUrl: "http://localhost:3000", token: "cli-test-secret-token" };
  const server = createDeckHttpServer(service, connection, options);
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
  connection.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  t.after(() => new Promise<void>(done => { server.close(() => done()); server.closeAllConnections(); }));
  await atomicWrite(join(directory, "connection.json"), connection);
  return async (args: string[], stdin = "") => {
    const out: string[] = [];
    const err: string[] = [];
    const code = await runCli(args, {
      dataDir: directory,
      guide: { skillDir: resolve("skills/wknd-deck"), playbook: resolve("docs/agent-guide/playbook.md") },
      stdout: text => { out.push(text); },
      stderr: text => { err.push(text); },
      readStdin: async () => stdin,
      openUrl: async () => undefined,
    });
    return { code, out: out.join("\n"), err: err.join("\n") };
  };
}

test("service: move, duplicate, delete and deck settings keep sources revisable", async t => {
  const { repo } = await repository(t);
  const service = new DeckService(repo);
  const created = await service.create({ requestId: "create", spec: deck });
  const deckId = created.presentation.id;
  const [cover, statement, closing] = created.presentation.slides.map(slide => slide.id);

  const moved = await service.moveSlide({ deckId, expectedRevision: 1, requestId: "move", slideId: closing });
  assert.deepEqual(moved.presentation.slides.map(slide => slide.id), [closing, cover, statement]);
  const back = await service.moveSlide({ deckId, expectedRevision: 2, requestId: "back", slideId: closing, afterSlideId: statement });
  assert.deepEqual(back.presentation.slides.map(slide => slide.id), [cover, statement, closing]);
  await assert.rejects(service.moveSlide({ deckId, expectedRevision: 3, requestId: "self", slideId: cover, afterSlideId: cover }), isCode("INVALID_MOVE"));

  const duplicated = await service.duplicateSlide({ deckId, expectedRevision: 3, requestId: "duplicate", slideId: statement });
  const copy = duplicated.presentation.slides[2];
  assert.notEqual(copy.id, statement);
  assert.deepEqual(duplicated.sources[copy.id].spec, duplicated.sources[statement].spec);
  assert.equal(duplicated.sources[copy.id].stale, false);
  const revised = await service.update({ deckId, expectedRevision: 4, requestId: "revise-copy", slideId: copy.id, contentPatch: { title: "Setia,\ntapi lelah." } });
  assert.equal(revised.sources[statement].spec.content?.title, "Loyal,\ntapi lelah.");

  const removed = await service.removeSlide({ deckId, expectedRevision: 5, requestId: "remove", slideId: copy.id });
  assert.equal(removed.presentation.slides.length, 3);
  assert.equal(Object.hasOwn(removed.sources, copy.id), false);

  const themed = await service.updateSettings({ deckId, expectedRevision: 6, requestId: "theme", title: "Baru", theme: "yellow", footer: { note: "Rahasia" } });
  assert.equal(themed.presentation.title, "Baru");
  assert.deepEqual(themed.defaults, { theme: "yellow", footer: { note: "Rahasia" } });
  assert.ok(themed.presentation.slides.every(slide => slide.themeId === "yellow"));
  assert.ok(Object.values(themed.sources).every(source => !source.stale), "Rebuilt template slides stay revisable.");
  const plain = await service.updateSettings({ deckId, expectedRevision: 7, requestId: "plain", theme: "none" });
  assert.deepEqual(plain.defaults, { footer: { note: "Rahasia" } });

  const single = await service.create({ requestId: "single", spec: { slides: [deck.slides[0]] } });
  await assert.rejects(service.removeSlide({ deckId: single.presentation.id, expectedRevision: 1, requestId: "last", slideId: single.presentation.slides[0].id }), isCode("LAST_SLIDE"));
});

test("service: check reports every problem without saving, layout usage counts recent decks", async t => {
  const { repo } = await repository(t);
  const service = new DeckService(repo);
  assert.deepEqual(service.check(deck), { valid: true, kind: "deck", slideCount: 3, errors: [], warnings: [] });
  const broken = service.check({ ...deck, slides: [{ layout: "nope", content: {} }, { layout: "wknd-cover-brand", content: { title: "W".repeat(40) } }] });
  assert.equal(broken.valid, false);
  assert.deepEqual(broken.errors.map(error => error.path), ["slides[0].layout", "slides[1].content.title"]);
  const slide = service.check({ layout: "wknd-cover-brand", content: { title: "W".repeat(40) } });
  assert.equal(slide.kind, "slide");
  assert.equal(slide.errors[0].path, "content.title");
  assert.equal(service.check({ slides: [], extra: true }).valid, false);
  assert.deepEqual(await repo.ids(), [], "check never saves.");

  await service.create({ requestId: "a", spec: deck });
  await service.create({ requestId: "b", spec: { slides: [deck.slides[0], deck.slides[2]] } });
  const usage = await service.layoutUsage();
  assert.equal(usage.decks, 2);
  assert.deepEqual(usage.layouts[0], { layout: "wknd-cover-brand", decks: 2, slides: 2 });
  assert.ok(usage.unused.includes("wknd-cover-star"));
  assert.equal((await service.layoutUsage({ decks: 1 })).decks, 1);
});

test("cli: live build checks first, then saves slide by slide and never prints secrets", async t => {
  const { directory, repo } = await repository(t);
  const cli = await serve(t, directory, new DeckService(repo));

  const broken = await cli(["deck", "create", "-", "--live"], JSON.stringify({ ...deck, slides: [deck.slides[0], { layout: "wknd-nope", content: {} }] }));
  assert.equal(broken.code, 1);
  assert.match(broken.err, /CHECK_FAILED/);
  assert.match(broken.err, /slide 2 \(wknd-nope\) · layout: Unknown layout "wknd-nope"\. Run `wknd-deck layouts`/);
  assert.deepEqual(await repo.ids(), [], "A failed check saves nothing.");

  const built = await cli(["deck", "create", "-", "--live"], JSON.stringify(deck));
  assert.equal(built.code, 0, built.err);
  assert.match(built.out, /3\/3  wknd-thank-you/);
  const [deckId] = await repo.ids();
  const document = await repo.read(deckId);
  assert.equal(document.agentWork?.status, "completed");
  assert.equal(document.presentation.slides.length, 3);
  assert.deepEqual(await readdir(join(directory, "agent-runs")), [], "Finished runs drop their token.");

  const shown = await cli(["deck", "show", deckId]);
  assert.match(shown.out, /  2  slide-[0-9a-f]{8}  wknd-full-text-statement   Loyal, \/ tapi lelah\./);
  assert.match(shown.out, /Placeholders:\n  slide 2: \[X\]/);
  for (const args of [["deck", "show", deckId, "--json"], ["slide", "show", deckId, "1", "--json"], ["decks", "--json"]]) {
    const { out } = await cli(args);
    assert.doesNotMatch(out, /token|editorUrl|libraryUrl|previewUrl|cli-test-secret/i, args.join(" "));
    assert.equal(JSON.parse(out).ok, true);
  }
});

test("layouts: recent use counts each layout once per deck, over the decks changed last, and skips deleted ones", async t => {
  const { directory, repo } = await repository(t);
  const service = new DeckService(repo);
  const cli = await serve(t, directory, service);
  const [cover, statement, thanks] = deck.slides;
  const older = await service.create({ requestId: "older", spec: { slides: [cover] } });
  await service.create({ requestId: "newer", spec: { slides: [cover, thanks, thanks] } });
  const removed = await service.create({ requestId: "removed", spec: { slides: [statement] } });
  await service.remove({ deckId: removed.presentation.id, expectedRevision: removed.revision });

  assert.deepEqual(await service.recentLayoutUse(), { decks: 2, uses: { "wknd-cover-brand": 2, "wknd-thank-you": 1 } });
  // The limit keeps the decks whose files changed last.
  const past = new Date(Date.now() - 60_000);
  await utimes(join(directory, "decks", `${older.presentation.id}.json`), past, past);
  assert.deepEqual(await service.recentLayoutUse(1), { decks: 1, uses: { "wknd-cover-brand": 1, "wknd-thank-you": 1 } });

  const listed = await cli(["layouts", "--category", "cover"]);
  assert.equal(listed.code, 0, listed.err);
  assert.match(listed.out, /wknd-cover-brand .* · used in 2 of the last 2 decks\n/);
  assert.doesNotMatch(listed.out, /wknd-cover-star .*used in/);
  assert.match(listed.out, /Recent use counts the last 2 decks changed/);
  const json = JSON.parse((await cli(["layouts", "--category", "cover", "--json"])).out);
  assert.equal(json.recentDecks, 2);
  assert.equal(json.layouts.find((layout: { id: string }) => layout.id === "wknd-cover-star").usedInRecentDecks, 0);
});

test("cli: slides by number or short id, guarded deletes, and revisions handled for the agent", async t => {
  const { directory, repo } = await repository(t);
  const service = new DeckService(repo);
  const cli = await serve(t, directory, service);
  const created = await service.create({ requestId: "create", spec: deck });
  const deckId = created.presentation.id;
  const ids = created.presentation.slides.map(slide => slide.id);

  // Inline JSON works where agent permission rules block heredocs and pipes.
  const inline = await cli(["check", JSON.stringify(deck.slides[0], null, 2)]);
  assert.equal(inline.code, 0, inline.err);
  assert.match(inline.out, /OK: valid slide spec\./);
  const several = await cli(["layouts", "show", "wknd-cover-brand", "wknd-thank-you"]);
  assert.match(several.out, /^wknd-cover-brand — [\s\S]*\n\nwknd-thank-you — /);
  const unknown = await cli(["layouts", "show", "wknd-cover-brand", "wknd-nope"]);
  assert.match(unknown.err, /Unknown template: wknd-nope/);

  // Templates by look: "two columns, text and a photo".
  const byShape = await cli(["layouts", "--shape", "two-column"]);
  assert.equal(byShape.code, 0, byShape.err);
  assert.match(byShape.out, /wknd-image-text-photo .*\[text-image, two-column\]/);
  assert.match(byShape.out, /wknd-image-two-studies/);
  assert.doesNotMatch(byShape.out, /wknd-cover-brand/);
  const all = await cli(["layouts"]);
  assert.match(all.out, /Shapes \(filter with --shape <shape>\):\n {2}text-image/);
  const badShape = await cli(["layouts", "--shape", "hexagon"]);
  assert.equal(badShape.code, 2);
  assert.match(badShape.err, /Unknown shape "hexagon"\. Shapes: text-image, /);
  const none = await cli(["layouts", "--category", "cover", "--shape", "numbers"]);
  assert.equal(none.code, 0, none.err);
  assert.match(none.out, /No cover template has the shape "numbers"/);
  const counts = await cli(["layouts", "show", "wknd-full-text-statement"]);
  assert.match(counts.out, /columns +0, 2 or 3 items/);

  const patched = await cli(["slide", "update", deckId, "2", "--patch", JSON.stringify({ title: "Setia,\ntapi lelah." })]);
  assert.equal(patched.code, 0, patched.err);
  assert.equal((await repo.read(deckId)).sources[ids[1]].spec.content?.title, "Setia,\ntapi lelah.");

  // A browser save in between does not make the agent's next command fail.
  const current = await service.get(deckId);
  await service.save({ deckId, expectedRevision: current.revision, requestId: "browser", presentation: current.presentation });
  const moved = await cli(["slide", "move", deckId, ids[2].slice(0, 14), "--first"]);
  assert.equal(moved.code, 0, moved.err);
  assert.deepEqual((await repo.read(deckId)).presentation.slides.map(slide => slide.id), [ids[2], ids[0], ids[1]]);

  const refused = await cli(["slide", "delete", deckId, "1"]);
  assert.equal(refused.code, 2);
  assert.match(refused.err, /CONFIRMATION_REQUIRED/);
  const deleted = await cli(["slide", "delete", deckId, "1", "--yes"]);
  assert.equal(deleted.code, 0, deleted.err);
  assert.equal((await repo.read(deckId)).presentation.slides.length, 2);

  const added = await cli(["slide", "add", deckId, "-", "--after", "1", "--json"], JSON.stringify(deck.slides[2]));
  assert.equal(JSON.parse(added.out).slide.number, 2);
  const missing = await cli(["slide", "update", deckId, "9", "--patch", "{}"]);
  assert.match(missing.err, /no slide 9/);
  const invalid = await cli(["check", "-"], "{oops");
  assert.equal(invalid.code, 2);
  assert.match(invalid.err, /INVALID_JSON/);
});

test("cli: open live runs belong to their agent, and interrupted runs are taken over safely", async t => {
  const { directory, repo } = await repository(t);
  const cli = await serve(t, directory, new DeckService(repo));
  const opened = await cli(["deck", "create", "-", "--live", "--planned", "3"], JSON.stringify({ ...deck, slides: [deck.slides[0]] }));
  assert.equal(opened.code, 0, opened.err);
  assert.match(opened.out, /stays open: 2 more slides planned/);
  const [deckId] = await repo.ids();
  const [runFile] = await readdir(join(directory, "agent-runs"));

  // Without the stored token this CLI is just another agent.
  await rm(join(directory, "agent-runs", runFile));
  const busy = await cli(["slide", "add", deckId, "-"], JSON.stringify(deck.slides[2]));
  assert.match(busy.err, /DECK_BUSY/);

  // A restarted service interrupts the run; the next command starts a fresh one.
  const restarted = await serve(t, directory, new DeckService(new FileRepository(directory)));
  const takenOver = await restarted(["slide", "add", deckId, "-"], JSON.stringify(deck.slides[2]));
  assert.equal(takenOver.code, 0, takenOver.err);
  const document = await repo.read(deckId);
  assert.equal(document.presentation.slides.length, 2);
  assert.equal(document.agentWork?.status, "completed", "A run started only for one change is closed again.");
});

test("cli: help lists every command, and the skill's command table matches the registry", async () => {
  const out: string[] = [];
  const io = { dataDir: tmpdir(), guide: { skillDir: resolve("skills/wknd-deck"), playbook: resolve("docs/agent-guide/playbook.md") }, stdout: (text: string) => { out.push(text); }, stderr: () => undefined, readStdin: async () => "", openUrl: async () => undefined };
  assert.equal(await runCli(["--help"], io), 0);
  for (const command of COMMANDS) assert.ok(out[0].includes(command.usage), command.name);
  assert.equal(await runCli(["guide", "storytelling"], io), 0);
  assert.match(out[1], /^## 2\. Storytelling/);
  assert.doesNotMatch(out[1], /## 3\. Copywriting/);
  const { skillCommandTable } = await import("../scripts/sync-skill-commands");
  const skill = await import("node:fs/promises").then(fs => fs.readFile("skills/wknd-deck/SKILL.md", "utf8"));
  assert.ok(skill.includes(skillCommandTable()), "Run `npm run skill:sync` to update the command table in SKILL.md.");
});

test("cli: a slide edited by hand is shown as manual and only replaced with --replace-manual; open opens the editor", async t => {
  const { directory, repo } = await repository(t);
  const service = new DeckService(repo);
  const cli = await serve(t, directory, service);
  const created = await service.create({ requestId: "create", spec: deck });
  const deckId = created.presentation.id;

  // The user changes a column of slide 2 in the editor.
  const presentation = structuredClone(created.presentation);
  const column = presentation.slides[1].elements.find(element => element.type === "text" && element.text === "Satu.");
  assert.ok(column?.type === "text");
  column.text = "Diedit tangan.";
  await service.save({ deckId, expectedRevision: created.revision, requestId: "browser-edit", presentation });

  const shown = await cli(["deck", "show", deckId]);
  assert.match(shown.out, /\n {2}2 .*\(manual\)/);
  const slide = await cli(["slide", "show", deckId, "2"]);
  assert.match(slide.out, /manual: edited by hand[\s\S]*Diedit tangan\./);
  const refused = await cli(["slide", "update", deckId, "2", "--patch", JSON.stringify({ title: "Baru." })]);
  assert.notEqual(refused.code, 0);
  assert.match(refused.err, /Slide 2 was edited by hand[\s\S]*wknd-deck slide update deck-\S+ 2 --spec '<complete slide spec>' --replace-manual/);
  assert.doesNotMatch(refused.err, /slideSpec|replaceManual/);
  const patchOnly = await cli(["slide", "update", deckId, "2", "--patch", JSON.stringify({ title: "Baru." }), "--replace-manual"]);
  assert.match(patchOnly.err, /--replace-manual needs a complete --spec/);
  const replaced = await cli(["slide", "update", deckId, "2", "--spec", JSON.stringify(deck.slides[1]), "--replace-manual"]);
  assert.equal(replaced.code, 0, replaced.err);
  assert.doesNotMatch((await cli(["deck", "show", deckId])).out, /\(manual\)/);

  const opened = await cli(["open", deckId]);
  assert.equal(opened.code, 0, opened.err);
  assert.match(opened.out, /Opened deck-/);

  // Finishing a live build with slides missing points to --partial.
  const live = await cli(["deck", "create", JSON.stringify({ ...deck, slides: [deck.slides[0]] }), "--live", "--planned", "3"]);
  assert.equal(live.code, 0, live.err);
  const liveId = /deck-[0-9a-f]+/.exec(live.out)![0];
  assert.match(live.out, /wknd-deck slide add deck-\S+ '<slide spec>'/);
  const early = await cli(["deck", "finish", liveId]);
  assert.match(early.err, /The plan is 3 slides, but 1 are saved\. .*wknd-deck deck finish deck-\S+ --partial/);
  assert.equal((await cli(["deck", "finish", liveId, "--partial"])).code, 0);

  // A title with more lines than its box says so, instead of a character count.
  const lines = await cli(["check", JSON.stringify({ layout: "wknd-stats", content: { title: "Dua\nbaris", stats: [{ value: "1", label: "A" }, { value: "2", label: "B" }] } })]);
  assert.match(lines.out + lines.err, /Too many lines for this layout: only 1 line fits, and the text has 2/);
});

// The skill is the agent's contract: every command, option, guide topic,
// shape and template it names has to exist, or the agent plans with
// something the CLI refuses.
test("skill: SKILL.md and the playbook only name commands, options, topics, shapes and templates that exist", async () => {
  const { readFile } = await import("node:fs/promises");
  const skill = (await readFile("skills/wknd-deck/SKILL.md", "utf8"))
    .replace(/<!-- commands:start[\s\S]*<!-- commands:end -->/, "");
  const playbook = await readFile("docs/agent-guide/playbook.md", "utf8");
  const catalog = getDeckSpecCatalog();
  const layoutIds = new Set(catalog.layouts.map(layout => layout.id));
  const names = new Set(COMMANDS.map(command => command.name));
  const firstWords = new Set(COMMANDS.map(command => command.name.split(" ")[0]));

  // Inline code spans, and the lines of sh code blocks.
  const snippets = [
    ...[...skill.matchAll(/```sh\n([\s\S]*?)```/g)].flatMap(match => match[1].split("\n")),
    ...[...skill.replace(/```[\s\S]*?```/g, "").matchAll(/`([^`\n]+)`/g)].map(match => match[1]),
  ].map(text => text.trim()).filter(Boolean);

  let checked = 0;
  for (const snippet of snippets) {
    const prefixed = snippet.startsWith("wknd-deck");
    const words = snippet.replace(/^wknd-deck\s*/, "").split(/\s+/).filter(Boolean);
    if (!words.length || words[0].startsWith("<")) continue;
    // Two lowercase words read as a command, such as `element list`.
    if (!prefixed && !firstWords.has(words[0]) && !/^[a-z]+ [a-z]+/.test(snippet)) continue;
    const name = names.has(`${words[0]} ${words[1]}`) ? `${words[0]} ${words[1]}` : words[0];
    const command = COMMANDS.find(item => item.name === name);
    assert.ok(command, `SKILL.md names "wknd-deck ${words.join(" ")}", which is not a command.`);
    checked++;
    const rest = words.slice(name.split(" ").length);
    for (const [index, word] of rest.entries()) {
      if (!word.startsWith("--")) continue;
      const option = word.slice(2);
      assert.ok(option === "json" || option === "help" || Object.hasOwn(command.options ?? {}, option), `SKILL.md uses ${word} on "${name}", which has no such option.`);
      if (option === "shape" && rest[index + 1] && !rest[index + 1].startsWith("<")) assert.ok(rest[index + 1] in catalog.shapes, `Unknown shape ${rest[index + 1]}.`);
    }
    if (name === "guide") for (const topic of rest.filter(word => /^[a-z-]+$/.test(word))) assert.ok((GUIDE_TOPICS as readonly string[]).includes(topic), `SKILL.md names guide topic "${topic}", which does not exist.`);
  }
  assert.ok(checked > 20, `Only ${checked} commands were found in SKILL.md; the parser is probably broken.`);

  // Every guide topic in the references table exists, and every topic is listed.
  const tableTopics = [...skill.slice(skill.indexOf("## 7. References")).matchAll(/^\| `([a-z-]+)` \|/gm)].map(match => match[1]);
  assert.deepEqual(tableTopics.sort(), [...GUIDE_TOPICS].sort());

  // Template set ids ("wknd-journal") are names too, not templates.
  const styleIds = new Set<string>(catalog.styles.map(style => style.id));
  const references = await Promise.all(GUIDE_TOPICS.filter(topic => topic === "journal" || topic === "custom-slides").map(async topic => [`references/${topic}.md`, await readFile(`skills/wknd-deck/references/${topic}.md`, "utf8")] as const));
  for (const [file, text] of [["SKILL.md", skill], ["playbook.md", playbook], ...references]) {
    for (const [, id] of text.matchAll(/"layout":\s*"([^"<]+)"/g)) assert.ok(layoutIds.has(id), `${file} uses layout "${id}" in an example, which is not in the catalog.`);
    for (const [id] of text.matchAll(/\bwknd-[a-z0-9-]+/g)) {
      if (id === "wknd-deck" || styleIds.has(id)) continue;
      assert.ok(layoutIds.has(id), `${file} names template ${id}, which is not in the catalog.`);
    }
  }
});

test("skill: the Journal guide's example deck builds without errors or warnings", async t => {
  const { readFile } = await import("node:fs/promises");
  const guide = await readFile("skills/wknd-deck/references/journal.md", "utf8");
  const example = /```json\n([\s\S]*?)```/.exec(guide);
  assert.ok(example, "references/journal.md has no JSON example.");
  const { repo } = await repository(t);
  const result = new DeckService(repo).check(JSON.parse(example[1]));
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.slideCount, 6);
});

test("skill: the custom-slides guide's examples build without errors or warnings", async t => {
  const { readFile } = await import("node:fs/promises");
  const guide = await readFile("skills/wknd-deck/references/custom-slides.md", "utf8");
  const examples = [...guide.matchAll(/```json\n(\{ "layout": "custom"[\s\S]*?)```/g)].map(match => JSON.parse(match[1]));
  assert.equal(examples.length, 4);
  const { repo } = await repository(t);
  for (const example of examples) {
    const result = new DeckService(repo).check(example);
    assert.deepEqual(result.errors, [], example.theme);
    assert.deepEqual(result.warnings, [], example.theme);
  }
});

test("custom slides: brand tokens only, every problem at once, themes resolve the color roles", async () => {
  const { buildDeckFromSpec } = await import("../lib/deck-spec/build-deck");
  const { CUSTOM_SLIDE_EXAMPLE } = await import("../lib/deck-spec/custom-slide");
  const { getDeckTheme } = await import("../lib/themes/deck-themes");
  const build = (slide: Record<string, unknown>, extra: Record<string, unknown> = {}) => buildDeckFromSpec({ version: 1, title: "Custom", ...extra, slides: [{ layout: "custom", ...slide }] });

  // Without a theme a custom slide is cream; the deck's or its own theme recolors it.
  const plain = build({ content: CUSTOM_SLIDE_EXAMPLE });
  assert.deepEqual(plain.errors, []);
  assert.equal(plain.presentation.slides[0].background, getDeckTheme("cream").colors.background);
  for (const theme of ["blue", "black"] as const) {
    const themed = build({ content: CUSTOM_SLIDE_EXAMPLE }, { theme });
    const slide = themed.presentation.slides[0];
    assert.equal(slide.background, getDeckTheme(theme).colors.background);
    const figure = slide.elements.find(element => element.type === "text" && element.text === "[X]%");
    assert.ok(figure?.type === "text" && figure.color === getDeckTheme(theme).colors.text && figure.fontSize === 200);
    // The logo turns white on dark themes.
    assert.ok(slide.elements.some(element => element.type === "image" && element.src === "/assets/logo-wknd-white.png"));
  }
  assert.equal(build({ theme: "orange", content: CUSTOM_SLIDE_EXAMPLE }, { theme: "blue" }).presentation.slides[0].background, getDeckTheme("orange").colors.background);
  assert.match(build({ content: CUSTOM_SLIDE_EXAMPLE }, { style: "wknd-journal" }).errors[0].message, /Custom slides are for WKND 3D decks/);

  const bad = build({ content: { extra: 1, elements: [
    { type: "text", style: "title", text: "A title far too long for a single narrow row", slot: { col: 1, row: 1, cols: 6, rows: 1 } },
    { type: "text", style: "body", text: "Overlap", slot: { col: 3, row: 1, cols: 6, rows: 2 } },
    { type: "text", style: "huge", text: "x", color: "pink", slot: { col: 1, row: 4, cols: 2, rows: 1 } },
    { type: "shape", shape: "rounded", color: "accent", slot: { col: 1, row: 6, cols: 10, rows: 4 } },
    { type: "text", style: "body", text: "On the accent", slot: { col: 2, row: 7, cols: 8, rows: 1 } },
    { type: "object3d", object: "w", slot: { col: -6, row: -4, cols: 4, rows: 4 } },
    { type: "object3d", object: "stars", tilt: 12, slot: { col: 19, row: -2, cols: 8, rows: 7 } },
    { type: "text", style: "caption", text: "Off grid", slot: { col: 22, row: 12, cols: 4, rows: 1 } },
    { type: "image", slot: { col: 13, row: 4, cols: 12, rows: 8 } },
    { type: "text", style: "heading", text: "On the photo", slot: { col: 14, row: 5, cols: 10, rows: 1 } },
  ] } });
  const paths = (issues: { path: string }[]) => issues.map(issue => issue.path.replace("slides[0].content.", "")).sort();
  assert.deepEqual(paths(bad.errors), ["elements[0].text", "elements[1].slot", "elements[2].style", "elements[5].slot", "elements[7].slot"]);
  assert.match(bad.errors.find(issue => issue.path.endsWith("elements[0].text"))!.message, /Too long for its slot: it needs \d+ lines at title size.*Give it \d+ rows/);
  assert.match(bad.errors.find(issue => issue.path.endsWith("elements[1].slot"))!.message, /Overlaps the text of element "e1"/);
  assert.match(bad.errors.find(issue => issue.path.endsWith("elements[5].slot"))!.message, /Only 0% of the object is on the slide/);
  // The unknown "extra" field is reported on the content itself.
  assert.deepEqual(paths(bad.warnings), ["elements[4].color", "elements[9]", "slides[0].content"]);
  assert.match(bad.warnings.find(issue => issue.path.endsWith("elements[4].color"))!.message, /Weak contrast .* an accent shape\. Use onAccent\./);

  // Two titles and a crowded grid are warnings, not errors.
  const crowded = build({ content: { elements: [
    { type: "text", style: "title", text: "One", slot: { col: 1, row: 1, cols: 24, rows: 2 } },
    { type: "text", style: "title", text: "Two", slot: { col: 1, row: 3, cols: 24, rows: 2 } },
    { type: "image", slot: { col: 1, row: 5, cols: 24, rows: 8 } },
  ] } });
  assert.deepEqual(crowded.errors, []);
  assert.deepEqual(crowded.warnings.map(issue => issue.message.split(";")[0].split(" cover")[0]), ["2 title texts", "Text, cards and photos"]);
});

test("cli: element commands change one element of a custom slide and save nothing that fails", async t => {
  const { directory, repo } = await repository(t);
  const service = new DeckService(repo);
  const cli = await serve(t, directory, service);
  const { CUSTOM_SLIDE_EXAMPLE } = await import("../lib/deck-spec/custom-slide");
  const created = await service.create({ requestId: "create", spec: { ...deck, slides: [deck.slides[0], { layout: "custom", content: CUSTOM_SLIDE_EXAMPLE }] } });
  const deckId = created.presentation.id;
  const elementsOf = async () => ((await service.get(deckId)).sources[(await service.get(deckId)).presentation.slides[1].id].spec.content?.elements as { id?: string; text?: string }[]);

  const listed = await cli(["element", "list", deckId, "2"]);
  assert.equal(listed.code, 0, listed.err);
  assert.match(listed.out, /^ {2}e1 +text\/eyebrow +col 1 row 1 · 6×1 +Hasil pilot$/m);
  assert.match(listed.out, /^ {2}figure +text\/display/m);
  assert.match((await cli(["deck", "show", deckId])).out, /lebih sedikit/);
  assert.match((await cli(["element", "list", deckId, "1"])).err, /Slide 1 uses the template wknd-cover-brand\. Element commands work on custom slides only/);

  const updated = await cli(["element", "update", deckId, "2", "figure", "--patch", JSON.stringify({ text: "[Y]%", slot: { cols: 10 } })]);
  assert.equal(updated.code, 0, updated.err);
  const afterUpdate = await elementsOf();
  assert.deepEqual(afterUpdate.map(element => element.id), ["e1", "figure", "e3", "e4"], "Element ids are saved, so they stay put.");
  assert.deepEqual(afterUpdate[1], { id: "figure", type: "text", style: "display", text: "[Y]%", slot: { col: 1, row: 3, cols: 10, rows: 4 } });

  const revision = (await service.get(deckId)).revision;
  const failed = await cli(["element", "update", deckId, "2", "figure", "--patch", JSON.stringify({ slot: { rows: 1 } })]);
  assert.notEqual(failed.code, 0);
  assert.match(failed.err, /Nothing was saved[\s\S]*element figure · text: Too long for its slot/);
  assert.equal((await service.get(deckId)).revision, revision);

  const added = await cli(["element", "add", deckId, "2", JSON.stringify({ id: "star", type: "object3d", object: "stars", tilt: 12, slot: { col: 19, row: -2, cols: 8, rows: 7 } }), "--first"]);
  assert.equal(added.code, 0, added.err);
  assert.deepEqual((await elementsOf()).map(element => element.id), ["star", "e1", "figure", "e3", "e4"]);
  const moved = await cli(["element", "move", deckId, "2", "star", "--after", "figure"]);
  assert.match(moved.out, /from bottom to top: e1, figure, star, e3, e4/);
  const panel = await cli(["element", "add", deckId, "2", JSON.stringify({ type: "shape", shape: "rounded", color: "accent", slot: { col: 1, row: 11, cols: 12, rows: 2 } }), "--after", "e3"]);
  assert.match(panel.out, /Added element e6[\s\S]*Warnings[\s\S]*element e4 · color: Weak contrast/);
  assert.equal((await cli(["element", "delete", deckId, "2", "e6"])).code, 0);
  assert.equal((await cli(["element", "delete", deckId, "2", "star"])).code, 0);
  assert.match((await cli(["element", "delete", deckId, "2", "nope"])).err, /no element "nope"\. Its elements: e1, figure, e3, e4/);

  // A custom slide edited by hand is manual: element commands need --replace-manual.
  const current = await service.get(deckId);
  const presentation = structuredClone(current.presentation);
  const figure = presentation.slides[1].elements.find(element => element.type === "text" && element.text === "[Y]%");
  assert.ok(figure?.type === "text");
  figure.text = "42%";
  await service.save({ deckId, expectedRevision: current.revision, requestId: "browser-edit", presentation });
  const refused = await cli(["element", "update", deckId, "2", "figure", "--patch", JSON.stringify({ text: "[Z]%" })]);
  assert.match(refused.err, /Slide 2 was edited by hand[\s\S]*--replace-manual/);
  const replaced = await cli(["element", "update", deckId, "2", "figure", "--patch", JSON.stringify({ text: "[Z]%" }), "--replace-manual"]);
  assert.equal(replaced.code, 0, replaced.err);
  assert.doesNotMatch((await cli(["deck", "show", deckId])).out, /\(manual\)/);

  const brand = await cli(["brand"]);
  assert.match(brand.out, /Color roles of custom slides[\s\S]*blue +#032ABF +#FFFFFF/);
  assert.match(brand.out, /display +200 px, bold/);
  const guide = await cli(["guide", "custom-slides"]);
  assert.match(guide.out, /^# Custom slides/);
});

test("custom slides on a template: identical until changed, parts move and restyle, look options still apply", async () => {
  const { buildDeckFromSpec } = await import("../lib/deck-spec/build-deck");
  const { getDeckTheme } = await import("../lib/themes/deck-themes");
  const catalog = getDeckSpecCatalog();
  const build = (slide: Record<string, unknown>) => buildDeckFromSpec({ version: 1, title: "Base", slides: [slide] });
  const withoutIds = (result: ReturnType<typeof build>) => result.presentation.slides[0].elements.map(element => ({ ...element, id: "" }));

  // Every fixed WKND 3D template looks exactly the same as a custom slide built on it, with or without a theme.
  let fixed = 0;
  for (const layout of catalog.layouts.filter(item => item.style === "wknd-3d" && item.id !== "custom")) {
    const based = build({ layout: "custom", content: { base: { layout: layout.id, content: layout.example } } });
    if (based.errors.length) {
      assert.match(based.errors[0].message, /builds on a fixed WKND 3D template/, layout.id);
      continue;
    }
    fixed++;
    assert.deepEqual(withoutIds(based), withoutIds(build({ layout: layout.id, content: layout.example })), layout.id);
    assert.deepEqual(withoutIds(build({ layout: "custom", theme: "black", content: { base: { layout: layout.id, content: layout.example } } })), withoutIds(build({ layout: layout.id, theme: "black", content: layout.example })), `${layout.id} on black`);
  }
  assert.equal(fixed, 23);

  const example = catalog.layouts.find(item => item.id === "wknd-bento-grid")!.example as Record<string, unknown>;
  const changed = build({ layout: "custom", content: { base: { layout: "wknd-bento-grid", content: { ...example, side: "left" } }, elements: [
    { id: "object", hidden: true },
    { id: "eyebrow", color: "accent" },
    { id: "title", style: "title", slot: { col: 17, row: 2, cols: 8, rows: 4 } },
    { id: "cards-4", hidden: true },
    { id: "cards-3", slot: { col: 1, row: 7, cols: 12, rows: 6 } },
    { id: "note", type: "text", style: "caption", color: "muted", text: "Catatan [X]", slot: { col: 17, row: 12, cols: 8, rows: 1 } },
  ] } });
  assert.deepEqual(changed.errors, []);
  const elements = changed.presentation.slides[0].elements;
  const plain = build({ layout: "wknd-bento-grid", content: { ...example, side: "left" } }).presentation.slides[0].elements;
  const title = elements.find(element => element.type === "text" && element.text === example.title)!;
  assert.ok(title.type === "text");
  assert.deepEqual([title.x, title.y, title.width, title.fontSize], [gridX(17), gridY(2), gridWidth(8), 80]);
  // The black slide's accent is yellow, and the hidden object and fourth card are gone.
  const eyebrow = elements.find(element => element.type === "text" && element.text === example.eyebrow)!;
  assert.ok(eyebrow.type === "text" && eyebrow.color === getDeckTheme("black").colors.accent);
  assert.equal(elements.filter(element => element.type === "image").length, plain.filter(element => element.type === "image").length - 1);
  const cards = (list: typeof elements) => list.filter(element => element.type === "shape" && element.height === 400);
  assert.equal(cards(elements).length, 3);
  // The third card moved under the others and grew to twelve columns; side: left still mirrored the rest.
  assert.ok(cards(elements).some(card => card.x === gridX(1) && card.y === gridY(7) && card.width === gridWidth(12)));
  assert.ok(cards(plain).every(card => card.x < 960), "side: left puts the cards on the left");
  assert.ok(elements.some(element => element.type === "text" && element.text === "Catatan [X]"));

  const bad = build({ layout: "custom", content: { base: { layout: "wknd-bento-grid", content: example }, elements: [
    { id: "nope", hidden: true },
    { id: "cards-1", style: "title", slot: { col: 1, row: 1, cols: 10, rows: 2 } },
    { id: "body", slot: { col: 1, row: 3, cols: 8, rows: 2 } },
    { id: "title", type: "text", style: "body", text: "x", slot: { col: 20, row: 1, cols: 2, rows: 1 } },
    { id: "button", style: "display" },
  ] } });
  const messages = bad.errors.map(issue => `${issue.path.replace("slides[0].content.", "")}: ${issue.message}`);
  assert.ok(messages.some(text => /^elements\[0\]\.id: The template has no part "nope"\. Its parts: eyebrow, title, body, button, cards-1/.test(text)), messages.join("\n"));
  assert.ok(messages.some(text => /^elements\[1\]\.style: Only text parts take style; "cards-1" is a list item/.test(text)));
  assert.ok(messages.some(text => /^elements\[1\]\.slot: "cards-1" is 400 px tall, so it needs 6 rows; the slot has 2/.test(text)));
  assert.ok(messages.some(text => /^elements\[2\]: "body" overlaps the text of "title"/.test(text)));
  assert.ok(messages.some(text => /^elements\[3\]\.id: "title" is a part of the template/.test(text)));
  assert.ok(messages.some(text => /^elements\[4\]: A word of "button" is wider than its box \(208 px\)\. Give it a wider slot or a smaller style\./.test(text)));
  assert.match(build({ layout: "custom", content: { base: { layout: "wknd-agenda", content: {} } } }).errors[0].message, /Agenda, team, timeline and table templates can't be a base/);
});

test("cli: slide detach keeps the look; element commands change template parts and their text", async t => {
  const { directory, repo } = await repository(t);
  const service = new DeckService(repo);
  const cli = await serve(t, directory, service);
  const created = await service.create({ requestId: "create", spec: deck });
  const deckId = created.presentation.id;
  const before = created.presentation.slides[1].elements.map(element => ({ ...element, id: "" }));

  const detached = await cli(["slide", "detach", deckId, "2"]);
  assert.equal(detached.code, 0, detached.err);
  assert.match(detached.out, /Slide 2 is now a custom slide on wknd-full-text-statement; it looks the same\. Its parts: title, columns-1, columns-2, columns-3, object\./);
  const document = await service.get(deckId);
  assert.deepEqual(document.presentation.slides[1].elements.map(element => ({ ...element, id: "" })), before);
  assert.match((await cli(["deck", "show", deckId])).out, /\n {2}2 .*custom +Loyal, \/ tapi lelah\./);
  assert.match((await cli(["slide", "detach", deckId, "2"])).err, /is a custom slide already/);

  const listed = await cli(["element", "list", deckId, "2"]);
  assert.match(listed.out, /custom on wknd-full-text-statement/);
  assert.match(listed.out, /^ {2}title +part\/text +template place +Loyal, \/ tapi lelah\.$/m);
  assert.match(listed.out, /^ {2}columns-3 +part\/group +template place +Tiga \[X\]\.$/m);

  // Moving the title onto the columns at the top is refused; below them it fits.
  const onColumns = await cli(["element", "update", deckId, "2", "title", "--patch", JSON.stringify({ style: "title", slot: { col: 1, row: 1, cols: 12, rows: 3 } })]);
  assert.match(onColumns.err, /Nothing was saved[\s\S]*element title: "title" overlaps the text of "columns-1"/);
  const moved = await cli(["element", "update", deckId, "2", "title", "--patch", JSON.stringify({ style: "title", slot: { col: 1, row: 9, cols: 12, rows: 3 }, text: "Setia,\ntapi lelah." })]);
  assert.equal(moved.code, 0, moved.err);
  const column = await cli(["element", "update", deckId, "2", "columns-2", "--patch", JSON.stringify({ body: "Dua, diperbarui." })]);
  assert.equal(column.code, 0, column.err);
  const spec = (await service.get(deckId)).sources[document.presentation.slides[1].id].spec;
  const base = spec.content?.base as { content: { title: string; columns: { body: string }[] } };
  assert.equal(base.content.title, "Setia,\ntapi lelah.");
  assert.equal(base.content.columns[1].body, "Dua, diperbarui.");
  assert.deepEqual(spec.content?.elements, [{ id: "title", style: "title", slot: { col: 1, row: 9, cols: 12, rows: 3 } }]);

  const revision = (await service.get(deckId)).revision;
  const wrong = await cli(["element", "update", deckId, "2", "columns-1", "--patch", JSON.stringify({ title: "x" })]);
  assert.match(wrong.err, /Part columns-1 takes slot, style, color, align, hidden and its fields body; not title/);
  const hidden = await cli(["element", "delete", deckId, "2", "object"]);
  assert.match(hidden.out, /Hid part object of the template on slide 2/);
  assert.match((await cli(["element", "list", deckId, "2"])).out, /^ {2}object +part\/object +hidden/m);
  assert.match((await cli(["element", "move", deckId, "2", "title", "--first"])).err, /Only added elements can be restacked/);
  const shown = await cli(["element", "update", deckId, "2", "object", "--patch", JSON.stringify({ hidden: null })]);
  assert.equal(shown.code, 0, shown.err);
  assert.deepEqual(((await service.get(deckId)).sources[document.presentation.slides[1].id].spec.content?.elements as unknown[]).length, 1);
  assert.equal((await service.get(deckId)).revision, revision + 2);
});

test("render: a capture that hangs times out and tears the browser down, a quick one is untouched", async () => {
  let tornDown = 0;
  await assert.rejects(withTimeout(new Promise(() => undefined), 20, () => { tornDown++; }), /did not finish drawing/);
  assert.equal(tornDown, 1);
  assert.equal(await withTimeout(Promise.resolve("picture"), 1_000, () => { tornDown++; }), "picture");
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(tornDown, 1, "A capture that finished in time never tears down.");
});

test("cli: slide render saves one PNG per slide from the renderer, and says when rendering is unavailable", async t => {
  const { readFile } = await import("node:fs/promises");
  const { RenderUnavailableError } = await import("../lib/deck-service/render-contract");
  const { directory, repo } = await repository(t);
  const service = new DeckService(repo);
  const urls: string[] = [];
  let failure: Error | undefined;
  const cli = await serve(t, directory, service, {
    renderer: {
      async capture(url) {
        if (failure) throw failure;
        urls.push(url);
        return new TextEncoder().encode(`png ${urls.length}`);
      },
    },
  });
  const created = await service.create({ requestId: "create", spec: deck });
  const deckId = created.presentation.id;
  const out = join(directory, "pictures");

  const two = await cli(["slide", "render", deckId, "2", "--out", out]);
  assert.equal(two.code, 0, two.err);
  const file = join(out, deckId, "slide-02.png");
  assert.equal(await readFile(file, "utf8"), "png 1");
  assert.match(two.out, new RegExp(`Rendered 1 slide of ${deckId} at revision 1:\\n +2 +${file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  const url = new URL(urls[0]);
  assert.equal(`${url.origin}${url.pathname}`, "http://localhost:3000/render");
  assert.equal(url.searchParams.get("deckId"), deckId);
  assert.equal(url.searchParams.get("slide"), created.presentation.slides[1].id);
  assert.equal(new URLSearchParams(url.hash.slice(1)).get("token"), "cli-test-secret-token");
  assert.doesNotMatch(two.out, /cli-test-secret-token/);

  const all = await cli(["slide", "render", deckId, "--out", out, "--json"]);
  assert.deepEqual(JSON.parse(all.out).renders.map((item: { number: number }) => item.number), [1, 2, 3]);

  failure = new Error("The slide did not finish drawing within 30 seconds.");
  assert.match((await cli(["slide", "render", deckId, "3", "--out", out])).err, /RENDER_FAILED\): Slide 3 could not be rendered: The slide did not finish drawing/);
  failure = new RenderUnavailableError("Rendering needs the web app at http://localhost:3000.");
  assert.match((await cli(["slide", "render", deckId, "3", "--out", out])).err, /RENDER_UNAVAILABLE\): Rendering needs the web app/);

  // A service without a renderer says how to get one.
  const plain = await repository(t);
  const plainService = new DeckService(plain.repo);
  const plainCli = await serve(t, plain.directory, plainService);
  const plainDeck = await plainService.create({ requestId: "create", spec: deck });
  assert.match((await plainCli(["slide", "render", plainDeck.presentation.id, "1", "--out", out])).err, /RENDER_UNAVAILABLE\): This deck service can't render slides\. Open the WKND Deck app/);
});

test("styles: a deck uses one template set, themes are WKND 3D only, and the CLI filters by style", async t => {
  const { directory, repo } = await repository(t);
  const service = new DeckService(repo);
  const cli = await serve(t, directory, service);

  // Journal templates are the "journal" category; decks without a style are WKND 3D.
  const catalog = getDeckSpecCatalog();
  assert.ok(catalog.layouts.every(layout => layout.style === (layout.category === "journal" ? "wknd-journal" : "wknd-3d")));
  assert.deepEqual(catalog.styles.map(style => style.id), ["wknd-3d", "wknd-journal"]);
  const created = await service.create({ requestId: "create", spec: deck });
  assert.equal(created.presentation.style, "wknd-3d");

  // A template from the other set, or a theme on a Journal deck, is reported per slide.
  const journal = service.check({ ...deck, style: "wknd-journal", theme: "blue" });
  assert.equal(journal.valid, false);
  assert.ok(journal.errors.some(issue => issue.path === "theme" && /Themes only apply to WKND 3D decks/.test(issue.message)));
  assert.ok(journal.errors.some(issue => issue.path === "slides[0].layout" && /"wknd-cover-brand" is a WKND 3D template; this deck uses WKND Journal templates only\./.test(issue.message)));
  const unknownStyle = service.check({ ...deck, style: "wknd-4d" });
  assert.equal(unknownStyle.valid, false);
  assert.equal(unknownStyle.errors[0].path, "style");
  assert.throws(() => service.layouts(undefined, undefined, undefined, "wknd-4d"), isCode("UNKNOWN_STYLE"));
  assert.deepEqual(service.layouts(undefined, undefined, undefined, "wknd-journal").layouts.map(layout => layout.id), ["wknd-journal-cover", "wknd-journal-tiles-intro", "wknd-journal-opener", "wknd-journal-content", "wknd-journal-stacked-rows", "wknd-journal-stats-shot", "wknd-journal-converge", "wknd-journal-focus", "wknd-journal-recommendation", "wknd-journal-glance", "wknd-journal-two-cards", "wknd-journal-two-stacks", "wknd-journal-two-checklists", "wknd-journal-next-steps"]);
  assert.equal(service.brand("wknd-journal").fontFamily, "Inter");

  const listed = await cli(["layouts", "--style", "wknd-journal"]);
  assert.equal(listed.code, 0, listed.err);
  assert.match(listed.out, /^journal\n {2}wknd-journal-cover /);
  assert.doesNotMatch(listed.out, /wknd-cover-brand/);
  const grouped = await cli(["layouts"]);
  assert.match(grouped.out, /WKND Journal \(wknd-journal\) · journal\n {2}wknd-journal-cover /);
  const badStyle = await cli(["layouts", "--style", "wknd-4d"]);
  assert.equal(badStyle.code, 2);
  assert.match(badStyle.err, /Unknown style "wknd-4d"\. Styles: wknd-3d, wknd-journal\./);
  const brand = await cli(["brand", "--style", "wknd-journal"]);
  assert.equal(brand.code, 0, brand.err);
  assert.match(brand.out, /^WKND Journal · font: Inter/);
  assert.match(brand.out, /Other template sets: WKND 3D \(`wknd-deck brand --style wknd-3d`\)/);
  const defaultBrand = await cli(["brand"]);
  assert.match(defaultBrand.out, /^Font: Plus Jakarta Sans/);
  const shown = await cli(["deck", "show", created.presentation.id]);
  assert.match(shown.out, /style wknd-3d {2}theme none/);
  const layout = await cli(["layouts", "show", "wknd-cover-brand"]);
  assert.match(layout.out, /\nStyle: wknd-3d\n/);
});

test("journal: the frame fills itself, follows moves and adds, and keeps slides revisable", async t => {
  const { directory, repo } = await repository(t);
  const service = new DeckService(repo);
  const cli = await serve(t, directory, service);
  const journalDeck = { version: 1 as const, style: "wknd-journal" as const, title: "Kopi — Website Proposal", slides: [
    { layout: "wknd-journal-cover", content: { title: "Kopi,\nonline.", subtitle: "A faster site.", facts: [{ label: "PREPARED FOR", value: "Kopi" }] } },
    { layout: "wknd-journal-opener", content: { title: "Where you stand", question: "What's wrong?", topics: [{ label: "Speed" }, { label: "Prices" }, { label: "Search" }] } },
    { layout: "wknd-journal-opener", content: { title: "Moving safely", question: "What could break?", topics: [{ label: "Links" }, { label: "Content" }] } },
  ] };
  const texts = (slide: { elements: { type: string; journalSlot?: string; text?: string }[] }) =>
    Object.fromEntries(slide.elements.filter(element => element.type === "text" && element.journalSlot).map(element => [element.journalSlot, element.text]));

  const built = await cli(["deck", "create", JSON.stringify(journalDeck)]);
  assert.equal(built.code, 0, built.err);
  const deckId = (await service.list()).decks[0].id;
  let document = await service.get(deckId);
  assert.equal(document.presentation.style, "wknd-journal");
  const [cover, first, second] = document.presentation.slides.map(texts);
  assert.deepEqual(cover, { "running-title": "Kopi — Website Proposal" });
  assert.deepEqual(first, { "running-title": "Kopi — Website Proposal", "chapter-number": "01", section: "( Journal 01 / 02 )", "page-number": "02", "chapter-title": "Where you stand" });
  assert.equal(second.section, "( Journal 02 / 02 )");
  assert.equal(second["page-number"], "03");
  // Fewer topics spread over the full width; unused ones are removed.
  assert.ok(!document.presentation.slides[2].elements.some(element => element.type === "text" && element.text === "04"));

  // Moving the second opener to the front renumbers every slide and keeps sources fresh.
  const moved = await cli(["slide", "move", deckId, "3", "--first"]);
  assert.equal(moved.code, 0, moved.err);
  document = await service.get(deckId);
  assert.deepEqual(document.presentation.slides.map(slide => texts(slide)["page-number"] ?? null), ["01", null, "03"]);
  assert.equal(texts(document.presentation.slides[0])["chapter-number"], "01");
  assert.equal(texts(document.presentation.slides[2]).section, "( Journal 02 / 02 )");
  assert.ok(Object.values(document.sources).every(source => !source.stale));
  const shown = await cli(["deck", "show", deckId]);
  assert.doesNotMatch(shown.out, /\(manual\)/);
  assert.match(shown.out, /style wknd-journal/);

  // A WKND 3D template can't join a Journal deck, and themes don't apply.
  const mixed = await cli(["slide", "add", deckId, JSON.stringify({ layout: "wknd-cover-brand", content: { title: "Kopi" } })]);
  assert.notEqual(mixed.code, 0);
  assert.match(mixed.err + mixed.out, /"wknd-cover-brand" is a WKND 3D template; this deck uses WKND Journal templates only\./);
  const themed = await cli(["deck", "set", deckId, "--theme", "blue"]);
  assert.notEqual(themed.code, 0);
  assert.match(themed.err, /Themes only apply to WKND 3D decks/);

  // Renaming the deck renames the running title of every slide still built from its spec.
  const renamed = await cli(["deck", "set", deckId, "--title", "Kopi — Proposal 2027"]);
  assert.equal(renamed.code, 0, renamed.err);
  document = await service.get(deckId);
  assert.ok(document.presentation.slides.every(slide => texts(slide)["running-title"] === "Kopi — Proposal 2027"));
  assert.ok(Object.values(document.sources).every(source => !source.stale));
});

test("journal: check warns about long runs of one template, but not about focus runs", async t => {
  const { repo } = await repository(t);
  const service = new DeckService(repo);
  const finding = (n: number) => ({ layout: "wknd-journal-content", content: { title: `Finding ${n}.` } });
  const focus = (current: number) => ({ layout: "wknd-journal-focus", content: { items: [{ text: "A." }, { text: "B." }, { text: "C." }, { text: "D." }], current, what: "What." } });
  const long = service.check({ style: "wknd-journal", slides: [finding(1), finding(2), finding(3), finding(4)] });
  assert.equal(long.valid, true);
  assert.deepEqual(long.warnings.map(issue => issue.path), ["slides[3].layout"]);
  assert.match(long.warnings[0].message, /^4 wknd-journal-content slides in a row/);
  const run = service.check({ style: "wknd-journal", slides: [focus(1), focus(2), focus(3), focus(4)] });
  assert.deepEqual(run.warnings, []);
});
