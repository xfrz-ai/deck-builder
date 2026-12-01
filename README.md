# Deck Builder

Deck Builder makes Weekend (WKND) presentations. You describe the deck to an AI agent, approve a storyline, and the agent builds it slide by slide from the WKND templates. You then edit it on a 1920×1080 canvas, present it full-screen and export it to PowerPoint.

It has no account and no cloud. Decks stay on your own computer, and the AI runs through your own Claude Code or Codex login, so you don't need an API key.

- [Choose how to use it](#choose-how-to-use-it)
- [How it works](#how-it-works)
- [Using the editor](#using-the-editor)
- [For developers](#for-developers)
- [Releases and deploy](#releases-and-deploy)
- [Docs](#docs)

## Choose how to use it

| | Best for | You need | AI |
|---|---|---|---|
| **[Desktop app](#desktop-app-recommended)** (recommended) | Everyone making decks | A Mac with Apple Silicon, or Windows 10/11 (trial), plus Claude Code or Codex | Built in: **Create with AI** and **Ask AI** |
| **[Web app + any AI chat](#web-app--any-ai-chat)** | A quick deck without installing anything | A browser and any AI chat: Claude, ChatGPT, Gemini… | The chat writes the deck as JSON, and you import it |
| **[From source](#for-developers)** | Developing the builder | Node.js 20+ and Git | Every feature, through `npm` scripts |

### Desktop app (recommended)

One app with the Library, the editor and the AI chat. Updates arrive by themselves, so you install it only once.

1. **Install it.** Download it from the [latest release](https://github.com/xfrz-ai/deck-builder/releases/latest). Step-by-step guides (Indonesian): [Mac](docs/install-mac.md), [Windows](docs/install-windows.md).
2. **Install an AI agent once:** Claude Code (recommended) or Codex, logged in with your own account. The guides show how.
3. **Open Create with AI** in the Library and write a brief, for example:

   > Buatkan deck pitching 10 slide untuk [klien]: [masalah mereka], [solusi kita], [timeline], [investasi]. Bahasa Indonesia.

4. **Approve the storyline.** The agent asks a few questions, then proposes one line per slide. Once you approve it, the deck appears in the Library and fills up slide by slide while you watch.
5. **Finish in the editor.** Swap the placeholder photos, fill in placeholders such as `[Nama Klien]`, then click **Present** or **Export**.

For changes, ask in the chat, or open the deck and use **Ask AI** at the bottom left of the canvas, for example "Make the title of this slide sharper". To get a [WKND Journal](#template-sets) deck, say so in the brief: "Buatkan deck WKND Journal untuk …".

**Which agent?** The **AI agent** card under the Create with AI title shows each agent's status and lets you switch one on. Only one is active at a time.

| Agent | How it works |
|---|---|
| **Claude Code · CLI (beta)** (default) | Claude Code drives the builder through the `wknd-deck` command and its skill, and can look at rendered slides to check them |
| **Claude Code** | Claude Code with the `deck_builder` MCP tools |
| **Codex** | Codex CLI with the `deck_builder` MCP tools, in a read-only sandbox |

Decks are saved on your computer, in `~/Library/Application Support/WKND Deck` (Mac) or `%APPDATA%\WKND Deck` (Windows).

### Web app + any AI chat

**Open the app:** <https://deck-builder.xfrz-ai.workers.dev>

The web app has the Library, the editor, import and export, but no built-in AI. Any AI chat that can read a link or a file can still write the deck for you:

1. **Give your agent the guide.** Paste this into a new chat and fill in the brackets:

   ```text
   Baca dan ikuti panduan ini: https://deck-builder.xfrz-ai.workers.dev/deck-guide.md
   Bantu saya bikin deck tentang [topik] untuk [audiens].
   ```

   If your agent can't open links, download [DECK-GUIDE.md](DECK-GUIDE.md) and attach it instead.

2. **Talk it through.** The agent asks about the brief and proposes a storyline, one line per slide. Once you approve it, the agent writes the whole deck as a JSON [deck spec](#key-terms).
3. **Import the JSON.** In the app, click **Import** and paste the JSON (or **Upload .pptx or .json**). Check the preview, then click **Create presentation**.
4. **Finish in the editor**, as in the desktop app.

Good to know:

- **Fixing issues:** the import lists issues per slide. Red errors mean text that doesn't fit or a wrong number of items. Paste the list back to your agent and it sends a corrected JSON.
- **Revisions:** ask your agent for changes. To apply them, open the presentation, click **Import** in the top bar, paste the new JSON and choose **Replace deck**. Replacing discards changes you made by hand, so make small text edits in the editor instead.
- **Templates:** the guide covers the WKND 3D templates only. For a WKND Journal deck, use the desktop app.
- **Storage:** decks are saved in this browser only. Use a laptop or desktop, because the editor needs a screen at least 1280px wide.

## How it works

```
                 brief + storyline approval
   You  ───────────────────────────────────▶  AI agent
                                              (Claude Code or Codex, your own login)
                                                   │
                                                   │  wknd-deck CLI  or  deck_builder MCP tools
                                                   ▼
                                              Deck service
                                              checks every slide, saves the deck on your computer
                                                   │
                                                   │  live updates
                                                   ▼
   You  ◀──── edit, Present, Export .pptx ────  Library and editor
```

With the web app and an outside AI chat, the middle part is replaced by the JSON you paste into **Import**.

### Key terms

| Term | Meaning |
|---|---|
| **Template** | A ready-made WKND slide layout. The agent picks one and writes the text for its fields; the template decides every position, font, color, photo and 3D object. |
| **Template set** | **WKND 3D** or **WKND Journal**. A deck uses one set, chosen when it is created. See [Template sets](#template-sets). |
| **Deck spec** | JSON that picks a template for each slide and fills its fields. It is what agents write, and what **Import** reads. |
| **Custom slide** | A slide for content no template fits: elements the agent places on the 24×12 brand grid. WKND 3D only. |
| **Deck service** | A small local server that stores Library decks, checks every change and sends live updates to the open editor. |
| **AI bridge** | A small local server that runs Claude Code or Codex for **Create with AI** and **Ask AI**. |
| **Manual slide** | A slide you edited by hand. Agents don't overwrite it unless you ask. |

## Using the editor

### Template sets

Start a deck from **Templates** in the Library. Every deck uses one of two sets:

- **WKND 3D** (49 templates): the WKND brand look, with Plus Jakarta Sans and 3D brand objects. Covers, agenda, team, timeline, scope of work, tables, icon lists, image, bento, full text, stats, testimonial, before/after, device mockups, and thank you / questions.
- **WKND Journal** (14 templates): a proposal that reads like a journal, with Inter, a thin frame and short chapters that each answer one client question.

### Features

- **Structured components:** Agenda, Team, Timeline and Table slides are edited through a form. The layout reflows when the content changes, and the form warns when text doesn't fit.
- **Free editing:** text, shapes, images, cards, image grids, device mockups, snapping, zoom and an optional 24×12 layout grid.
- **Themes** (WKND 3D only): Blue, Cream, Black, Yellow and Orange, per slide or for the whole deck. Themes recolor elements reversibly.
- **Ask AI:** a chat about the open deck, at the bottom left of the canvas. It appears in the desktop app and in `npm run dev`. See [Ask AI](#ask-ai) for what it can change.
- **Present:** the **Present** button in the right panel starts presentation mode.
- **Export:** **Export** in the top bar downloads the whole deck as a `.pptx`.
- **Import:** **Import** brings in a PowerPoint file (`.pptx`) as it is: every slide keeps its layout, and each text, shape and picture becomes an element you can edit. Fonts the builder doesn't have are replaced by the closest one; charts, SmartArt and gradients are left out or simplified, and the import lists what changed per slide. Import also takes a deck spec or a downloaded draft (JSON). No AI is involved.
- **Saving:** decks you start in the editor save automatically. On a deck an agent made, your edits show **Unsaved changes** with a **Save** button; Ask AI saves them for you before it starts. Both have undo and redo.

### Keyboard shortcuts

| Action | Keys |
|---|---|
| Undo / Redo | `Cmd/Ctrl+Z` / `Cmd/Ctrl+Shift+Z` (or `Ctrl+Y`) |
| Select all | `Cmd/Ctrl+A` |
| Insert text box | `T` |
| Bold / Italic | `Cmd/Ctrl+B` / `Cmd/Ctrl+I` |
| Move selection | Arrow keys (`Shift` = 10px) |
| Duplicate element | `Cmd/Ctrl+D` |
| Duplicate slide | `Cmd/Ctrl+Shift+D` |
| Delete | `Delete` / `Backspace` |
| Previous / next slide | `↑` / `↓` or `PageUp` / `PageDown` (nothing selected) |
| Deselect | `Esc` |

In presentation mode, use `→`, `Space`, `Enter` or `N` to go forward, `←`, `Backspace` or `P` to go back, and `Esc` to exit.

## For developers

### Setup

You need [Node.js](https://nodejs.org) 20 or later and Git.

```bash
git clone https://github.com/xfrz-ai/deck-builder.git
cd deck-builder
npm install
npm run dev
```

Open <http://localhost:3000> to see the Library. This runs the editor only. For the AI features, start the local services below, or run `npm run desktop`, which starts everything in one window.

### Running the AI features locally

They use [Claude Code](https://claude.com/claude-code) or Codex, installed and logged in.

| To use | Run, each in its own terminal |
|---|---|
| **Create with AI** and **Ask AI** in the browser | `npm run deck-service`, `npm run dev`, `npm run ai-bridge` |
| **Live build from your terminal** | `npm run deck-service`, `npm run dev`, then `npm run deck-agent:claude` (or `npm run deck-agent` for Codex). In Claude Code, type `/deck` followed by your brief. |
| **Claude Desktop** | Once: `npm run deck-agent:desktop-config -- --write`. Then keep `npm run deck-service` and `npm run dev` running. |
| **Everything in the desktop app** | `npm run desktop` (close `deck-service` and `ai-bridge` first, because it uses the same ports) |

Setup details, live updates, data storage and the MCP tools are in [docs/local-deck-agent.md](docs/local-deck-agent.md) (Indonesian).

#### Ask AI

The editor's **Ask AI** chat uses the agent chosen in the **AI agent** card (the same setting as Create with AI).

- **With Claude Code · CLI, on a Library deck:** the chat can change any slide (copy, templates, new slides, order or theme). Each message runs one turn of the Create with AI agent and tells it which slide is on screen. Unsaved edits are saved first, and every change shows up on the canvas live. Undo it by asking, since `Ctrl+Z` history resets on a live update.
- **With another agent, or on a deck saved only in the browser:** the chat edits the selected slide's Team, Agenda or Timeline content, for example "Add a Data squad with 3 people". The browser sends the slide's text and structure (never photos) to the bridge, which runs `claude -p` in an empty temp folder with tools disabled. The editor checks the answer with the same rules as the forms, sends errors back for up to two retries, and applies the result as one undo step.

Notes:

- Ask AI and Create with AI only appear in `npm run dev`, in the desktop app, or when `NEXT_PUBLIC_AI_BRIDGE_URL` is set.
- Choose the model with `AI_BRIDGE_MODEL=sonnet npm run ai-bridge` and the port with `AI_BRIDGE_PORT`.
- **Restart the bridge after editing [scripts/ai-bridge.mjs](scripts/ai-bridge.mjs).** An old bridge answers `Not found.`

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server on port 3000 |
| `npm run build` | Build the static export into `./out` |
| `npm run lint` | Run ESLint |
| `npm run deck-service` | Start the local deck service (port 8790) |
| `npm run ai-bridge` | Start the local AI bridge (port 8787) for Create with AI and Ask AI |
| `npm run deck-agent` | Open the Library and start Codex with the deck tools |
| `npm run deck-agent:claude` | Same, with Claude Code |
| `npm run deck-agent:desktop-config -- --write` | Add the deck tools to Claude Desktop (backs up its config first) |
| `npm run wknd-deck -- <command>` | Run the agent CLI against the running deck service, for example `npm run wknd-deck -- layouts` |
| `npm run skill:sync` | Regenerate the command table in [skills/wknd-deck/SKILL.md](skills/wknd-deck/SKILL.md) from the CLI |
| `npm run compare:agents` | Compare the MCP and CLI agent paths on the same briefs |
| `npm run desktop` | Build and open the desktop app |
| `npm run desktop:quick` | Open the desktop app with the last web build |
| `npm run desktop:package` | Package the desktop app for this OS (`.dmg` or Windows installer) |
| `npm run desktop:release-bundle` | Zip the update bundle and write `latest.json` |
| `npm run preview` | Build, then serve `./out` locally with `wrangler dev` |
| `npm run deploy` | Build and deploy the web app to Cloudflare Workers |

### Tests

| Command | What it tests |
|---|---|
| `npm run test:deck-agent` | Deck service, MCP server, live updates, agent jobs and the `wknd-deck` CLI |
| `npm run test:deck-agent:e2e -- --library` | Library discovery and live building in an isolated Chrome |
| `npm run test:import` | PowerPoint import |
| `npm run test:desktop` | Desktop bundle verification and update install |

### Project structure

Built with Next.js 16 (static export), React 19, Konva, Zustand and Tailwind CSS 4. The desktop app wraps it in Electron.

```
app/                    Routes: Library, /templates, /editor, /preview, /render,
                        /deck-spec/catalog.json, /deck-guide.md
components/
  home/                 Library, Templates page and the Create with AI panel
  editor/               Editor UI: canvas, sidebars, toolbars, dialogs, Ask AI
  ai/                   Agent chat shared by Create with AI and Ask AI
  render/               Slide view used to render slides to images
  ui/                   Shared primitives (button, tooltip, menus, switch)
store/editor-store.tsx  Zustand store: deck state, actions, undo/redo, persistence
types/                  Presentation, slide and component data types
lib/
  layouts/              Templates, registry, template sets and 24×12 grid helpers
  agenda/ team/ timeline/ table/ scope-of-work/
                        Data models, validation and element generation
  themes/ backgrounds/  Deck themes, frames and backgrounds
  text/                 Text measurement and text blocks
  elements/ image/ mockup/
                        Element factories, image fit, device mockups
  export/               PowerPoint export (pptxgenjs)
  import/               PowerPoint import
  presentation/         Browser persistence, validation, default deck
  ai/                   Ask AI adapters and bridge client
  deck-spec/            Deck spec builder, custom slides and template catalog
  deck-cli/             The wknd-deck CLI: commands, guide and service client
  deck-service/         Local deck service, file repository and slide rendering
  local-deck/           Browser client for the deck service and live sessions
electron/               Desktop app: shell, engine, updater, signed bundles
scripts/                AI bridge, deck service, MCP server, CLI, agent launchers,
                        desktop build and release
skills/wknd-deck/       Skill for the CLI agent (SKILL.md + references)
.claude/skills/deck/    The /deck skill for Claude Code with the MCP tools
docs/                   Guides (see Docs below)
tests/                  Tests (see Tests above)
public/assets/          Brand images, 3D illustrations, placeholder photos
```

### How slides are modelled

A deck is a `Presentation` with `slides`, and each slide is a list of positioned `elements` (`text`, `shape`, `image`). See [types/presentation.ts](types/presentation.ts).

Component slides (Agenda, Team, Timeline, Table) also store their **data** on the slide, for example `slide.team`. Their graphic elements are regenerated from that data, so edit the data through the store action rather than the elements. For example, `saveTeam` handles the form and `applyTeamData` handles the AI.

### Deck specs

The format is in [DECK-GUIDE.md](DECK-GUIDE.md#4-deck-spec-format).

| File | Contents |
|---|---|
| [lib/deck-spec/deck-spec.ts](lib/deck-spec/deck-spec.ts) | Spec and result types |
| [lib/deck-spec/static-layouts.ts](lib/deck-spec/static-layouts.ts) | Fields of the fixed templates, mapped to template element ids |
| [lib/deck-spec/component-layouts.ts](lib/deck-spec/component-layouts.ts) | Agenda, Team, Timeline and Table content, built with the same models and checks as the forms |
| [lib/deck-spec/custom-slide.ts](lib/deck-spec/custom-slide.ts) | Custom slides on the brand grid |
| [lib/deck-spec/build-deck.ts](lib/deck-spec/build-deck.ts) | `buildDeckFromSpec(spec, measure?)` |
| [lib/deck-spec/layout-catalog.ts](lib/deck-spec/layout-catalog.ts) | `getDeckSpecCatalog()`, served at `/deck-spec/catalog.json` |
| [lib/deck-spec/layout-shapes.ts](lib/deck-spec/layout-shapes.ts) | Each spec template's shapes, what it looks like |

51 of the 63 templates can be used in a spec. The other 12 can be added in the editor only: the two SOW templates, Icon Features, Icon List, Split Photo and the seven device mockups. To support another fixed template, add an entry to `STATIC_LAYOUT_CONTENT` whose `element` values match the template's element ids (without the `<layoutId>-` prefix), and list its shapes in `layout-shapes.ts`; a test fails when one is missing.

### Custom slides

When no template fits, the CLI agent can build a custom slide: elements in slots of the 24×12 brand grid, using brand tokens only (theme color roles, named text styles and the WKND 3D objects). The logo and footer are fixed. The rules agents follow are in [skills/wknd-deck/references/custom-slides.md](skills/wknd-deck/references/custom-slides.md).

### Adding a template

1. Create `lib/layouts/wknd-<name>-layout.ts` exporting a `SlideLayoutDefinition`.
2. Position content on the **24×12 layout grid** using the helpers in [lib/layouts/layout-grid.ts](lib/layouts/layout-grid.ts). The grid has 60px side margins, so avoid hard-coded pixel offsets.
3. Register it in `SLIDE_LAYOUTS` in [lib/layouts/layout-registry.ts](lib/layouts/layout-registry.ts).
4. To let agents use it, add it to the deck spec (see [Deck specs](#deck-specs)) and **update [DECK-GUIDE.md](DECK-GUIDE.md) sections 5 and 6.** The catalog updates itself, but the guide doesn't.

### Things to know

- **Next.js 16 differs from older versions.** Read the bundled docs in `node_modules/next/dist/docs/` before using Next APIs (see [AGENTS.md](AGENTS.md)).
- **The app is a static export** (`output: "export"`). There is no server, so route handlers that read the request (such as `POST` handlers) don't work, even in `next dev`. `GET` handlers marked `force-static` are prerendered into files.
- **Two places store decks.** Decks made in the browser live in IndexedDB (`deck-library`), per browser, with images stored inline; the legacy `presentation-editor-storage` localStorage key is kept for migration. Decks made by an agent live in the deck service's data folder (`.deck-builder/decks` in a source checkout) and appear in the Library while it is connected to the service.
- **Two texts must stay in sync.** The storytelling and copywriting sections of [docs/agent-guide/playbook.md](docs/agent-guide/playbook.md) and [DECK-GUIDE.md](DECK-GUIDE.md) are the same text. When you change one, change the other.
- **The skill's command table is generated.** Run `npm run skill:sync` after changing a CLI command; the CLI test fails while it is out of date.

## Releases and deploy

**Desktop app.** The installed app is a small shell that loads a signed bundle with the web app, deck service, AI bridge, MCP server and CLI. New templates and fixes reach users as bundle updates, without a new download. How to build, sign and release a bundle, and how to look after the signing key, is in [docs/desktop-app.md](docs/desktop-app.md) (Indonesian).

**Web app.** The static export is served by a Cloudflare Worker using [Static Assets](https://developers.cloudflare.com/workers/static-assets/), configured in [wrangler.jsonc](wrangler.jsonc).

```bash
npx wrangler login   # first time only
npm run preview      # build, then run locally with wrangler dev
npm run deploy       # build, then deploy to Cloudflare
```

To deploy on every push instead, go to **Workers & Pages → Create → Import a repository** in the Cloudflare dashboard, select this repo and set:

- **Build command:** `npm run build`
- **Deploy command:** `npx wrangler deploy`

## Docs

| File | For |
|---|---|
| [docs/install-mac.md](docs/install-mac.md), [docs/install-windows.md](docs/install-windows.md) | Installing and using the desktop app (Indonesian) |
| [DECK-GUIDE.md](DECK-GUIDE.md) | Any AI chat writing a deck spec. Also served by the app at `/deck-guide.md`. |
| [skills/wknd-deck/SKILL.md](skills/wknd-deck/SKILL.md) | The CLI agent: how the app works, its boundaries and every `wknd-deck` command |
| [docs/agent-guide/playbook.md](docs/agent-guide/playbook.md) | Workflow and copy voice for MCP agents, read by the `get_deck_playbook` tool on every call |
| [docs/local-deck-agent.md](docs/local-deck-agent.md) | Running the deck service and MCP agents from source (Indonesian) |
| [docs/desktop-app.md](docs/desktop-app.md) | How the desktop app is built, updated and released (Indonesian) |
| [docs/deck-spec/example-proposal.json](docs/deck-spec/example-proposal.json) | A full example spec, used by the end-to-end test |
| [docs/icebox.md](docs/icebox.md) | Feature ideas that are deliberately on hold (Indonesian) |
