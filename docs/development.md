# Development

How to build WKND Deck from source, how its parts fit together, and how to release it. For using the app, see the [README](../README.md).

- [How it works](#how-it-works)
- [Setup](#setup)
- [Running the AI features locally](#running-the-ai-features-locally)
- [Commands](#commands) and [tests](#tests)
- [Project structure](#project-structure)
- [Slides, deck specs and templates](#how-slides-are-modelled)
- [Things to know](#things-to-know)
- [Releases and deploy](#releases-and-deploy)
- [Other docs](#other-docs)

## How it works

```
                 brief + storyline approval
   You  ───────────────────────────────────▶  AI agent
                                              (Claude Code or Codex, the user's own login)
                                                   │
                                                   │  wknd-deck CLI  or  deck_builder MCP tools
                                                   ▼
                                              Deck service
                                              checks every slide, saves the deck on disk
                                                   │
                                                   │  live updates
                                                   ▼
   You  ◀──── edit, Present, Export .pptx ────  Library and editor (Next.js)
```

The desktop app runs all of this on the user's computer: the web app, the deck service, and an AI bridge that starts the agent. There is no server of ours in between.

The online editor does the same through the **web connector**: a background service the user installs with one command from the editor, which runs its own deck service and AI bridge for that browser. See [web-connector.md](web-connector.md) (Indonesian).

### Key terms

| Term | Meaning |
|---|---|
| **Template** | A ready-made WKND slide layout. The agent picks one and writes the text for its fields; the template decides every position, font, color, photo and 3D object. |
| **Template set** | **WKND 3D** or **WKND Journal**. A deck uses one set, chosen when it is created. |
| **Deck spec** | JSON that picks a template for each slide and fills its fields. Agents write it, and **Import** reads it. |
| **Custom slide** | A slide for content no template fits: elements the agent places on the 24×12 brand grid. WKND 3D only. |
| **Deck service** | A local server (port 8790) that stores Library decks, checks every change and sends live updates to the open editor. |
| **AI bridge** | A local server (port 8787) that runs Claude Code or Codex for **Create with AI** and **Ask AI**. |
| **Web connector** | The deck service and AI bridge for the online editor (ports 8795–8797), installed from the editor and paired with the browser. |
| **Manual slide** | A slide the user edited by hand. Agents don't overwrite it unless the user asks. |

### The three agents

The **AI agent** card under the Create with AI title switches between them. Only one is active at a time.

| Agent | How it works |
|---|---|
| **Claude Code · CLI (beta)** (default) | Claude Code drives the builder through the `wknd-deck` command and its skill ([skills/wknd-deck/SKILL.md](../skills/wknd-deck/SKILL.md)), and can look at rendered slides to check them |
| **Claude Code** | Claude Code with the `deck_builder` MCP tools and the [playbook](agent-guide/playbook.md) |
| **Codex** | Codex CLI with the `deck_builder` MCP tools, in a read-only sandbox |

## Setup

You need [Node.js](https://nodejs.org) 20 or later and Git.

```bash
git clone https://github.com/xfrz-ai/deck-builder.git
cd deck-builder
npm install
npm run desktop   # the whole app in one window
```

Or run `npm run dev` and open <http://localhost:3000> for the editor alone. The AI features need the local services below.

## Running the AI features locally

They use [Claude Code](https://claude.com/claude-code) or Codex, installed and logged in.

| To use | Run, each in its own terminal |
|---|---|
| **Everything, as users get it** | `npm run desktop` (close `deck-service` and `ai-bridge` first, because it uses the same ports) |
| **Create with AI** and **Ask AI** in the browser | `npm run deck-service`, `npm run dev`, `npm run ai-bridge` |
| **Live build from your terminal** | `npm run deck-service`, `npm run dev`, then `npm run deck-agent:claude` (or `npm run deck-agent` for Codex). In Claude Code, type `/deck` followed by your brief. |
| **Claude Desktop** | Once: `npm run deck-agent:desktop-config -- --write`. Then keep `npm run deck-service` and `npm run dev` running. |

Setup details, live updates, data storage and the MCP tools are in [local-deck-agent.md](local-deck-agent.md) (Indonesian).

### Ask AI

The editor's **Ask AI** chat uses the agent chosen in the **AI agent** card.

- **With Claude Code · CLI, on a Library deck:** the chat can change any slide (copy, templates, new slides, order or theme). Each message runs one turn of the Create with AI agent and tells it which slide is on screen. Unsaved edits are saved first, and every change shows up on the canvas live. Undo it by asking, since `Ctrl+Z` history resets on a live update.
- **With another agent, or on a deck saved only in the browser:** the chat edits the selected slide's Team, Agenda or Timeline content, for example "Add a Data squad with 3 people". The browser sends the slide's text and structure (never photos) to the bridge, which runs `claude -p` in an empty temp folder with tools disabled. The editor checks the answer with the same rules as the forms, sends errors back for up to two retries, and applies the result as one undo step.

Notes:

- Ask AI and Create with AI use the local bridge in `npm run dev`, in the desktop app, and when `NEXT_PUBLIC_AI_BRIDGE_URL` is set. A production build without it (the online editor) uses the web connector instead; `NEXT_PUBLIC_AI_CONNECTOR=1` does the same in `npm run dev`.
- Choose the model in the **AI agent** card (the **Model** dropdown under the active agent). `AI_BRIDGE_MODEL=sonnet npm run ai-bridge` sets a Claude Code model for when the dropdown says **Default**. Set the port with `AI_BRIDGE_PORT`.
- **Restart the bridge after editing [scripts/ai-bridge.mjs](../scripts/ai-bridge.mjs).** An old bridge answers `Not found.`

## Commands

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
| `npm run skill:sync` | Regenerate the command table in [SKILL.md](../skills/wknd-deck/SKILL.md) from the CLI |
| `npm run compare:agents` | Compare the MCP and CLI agent paths on the same briefs |
| `npm run desktop` | Build and open the desktop app |
| `npm run desktop:quick` | Open the desktop app with the last web build |
| `npm run desktop:package` | Package the desktop app for this OS (`.dmg` or Windows installer) |
| `npm run desktop:release-bundle` | Zip the update bundle and write `latest.json` |
| `npm run connector:build` | Build and sign the web connector bundle into `./out/connector` (after `npm run build`) |
| `npm run preview` | Build the web app and connector, then serve `./out` locally with `wrangler dev` |
| `npm run deploy` | Build the web app and connector, then deploy to Cloudflare Workers |

## Tests

| Command | What it tests |
|---|---|
| `npm run test:deck-agent` | Deck service, MCP server, live updates, agent jobs and the `wknd-deck` CLI |
| `npm run test:deck-agent:e2e -- --library` | Library discovery and live building in an isolated Chrome |
| `npm run test:import` | PowerPoint import |
| `npm run test:desktop` | Desktop bundle verification and update install |
| `npm run test:connector` | Web connector: pairing, the bridge in connector mode, render site and picture cache |

## Project structure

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
connector/              Web connector: launcher and the service it runs
scripts/                AI bridge, deck service, MCP server, CLI, agent launchers,
                        desktop build and release
skills/wknd-deck/       Skill for the CLI agent (SKILL.md + references)
.claude/skills/deck/    The /deck skill for Claude Code with the MCP tools
docs/                   Guides
tests/                  Tests
public/assets/          Brand images, 3D illustrations, placeholder photos
```

## How slides are modelled

A deck is a `Presentation` with `slides`, and each slide is a list of positioned `elements` (`text`, `shape`, `image`). See [types/presentation.ts](../types/presentation.ts).

Component slides (Agenda, Team, Timeline, Table) also store their **data** on the slide, for example `slide.team`. Their graphic elements are regenerated from that data, so edit the data through the store action rather than the elements. For example, `saveTeam` handles the form and `applyTeamData` handles the AI.

### Deck specs

The format is in [DECK-GUIDE.md](../DECK-GUIDE.md#4-deck-spec-format).

| File | Contents |
|---|---|
| [lib/deck-spec/deck-spec.ts](../lib/deck-spec/deck-spec.ts) | Spec and result types |
| [lib/deck-spec/static-layouts.ts](../lib/deck-spec/static-layouts.ts) | Fields of the fixed templates, mapped to template element ids |
| [lib/deck-spec/component-layouts.ts](../lib/deck-spec/component-layouts.ts) | Agenda, Team, Timeline and Table content, built with the same models and checks as the forms |
| [lib/deck-spec/custom-slide.ts](../lib/deck-spec/custom-slide.ts) | Custom slides on the brand grid |
| [lib/deck-spec/build-deck.ts](../lib/deck-spec/build-deck.ts) | `buildDeckFromSpec(spec, measure?)` |
| [lib/deck-spec/layout-catalog.ts](../lib/deck-spec/layout-catalog.ts) | `getDeckSpecCatalog()`, served at `/deck-spec/catalog.json` |
| [lib/deck-spec/layout-shapes.ts](../lib/deck-spec/layout-shapes.ts) | Each spec template's shapes, what it looks like |

51 of the 63 templates can be used in a spec. The other 12 can be added in the editor only: the two SOW templates, Icon Features, Icon List, Split Photo and the seven device mockups. To support another fixed template, add an entry to `STATIC_LAYOUT_CONTENT` whose `element` values match the template's element ids (without the `<layoutId>-` prefix), and list its shapes in `layout-shapes.ts`; a test fails when one is missing.

### Custom slides

When no template fits, the CLI agent can build a custom slide: elements in slots of the 24×12 brand grid, using brand tokens only (theme color roles, named text styles and the WKND 3D objects). The logo and footer are fixed. The rules agents follow are in [skills/wknd-deck/references/custom-slides.md](../skills/wknd-deck/references/custom-slides.md).

### Adding a template

1. Create `lib/layouts/wknd-<name>-layout.ts` exporting a `SlideLayoutDefinition`.
2. Position content on the **24×12 layout grid** using the helpers in [lib/layouts/layout-grid.ts](../lib/layouts/layout-grid.ts). The grid has 60px side margins, so avoid hard-coded pixel offsets.
3. Register it in `SLIDE_LAYOUTS` in [lib/layouts/layout-registry.ts](../lib/layouts/layout-registry.ts).
4. To let agents use it, add it to the deck spec (see [Deck specs](#deck-specs)) and **update [DECK-GUIDE.md](../DECK-GUIDE.md) sections 5 and 6.** The catalog updates itself, but the guide doesn't.

## Things to know

- **Next.js 16 differs from older versions.** Read the bundled docs in `node_modules/next/dist/docs/` before using Next APIs (see [AGENTS.md](../AGENTS.md)).
- **The app is a static export** (`output: "export"`). There is no server, so route handlers that read the request (such as `POST` handlers) don't work, even in `next dev`. `GET` handlers marked `force-static` are prerendered into files.
- **Two places store decks.** Decks made in the browser live in IndexedDB (`deck-library`), per browser, with images stored inline; the legacy `presentation-editor-storage` localStorage key is kept for migration. Decks made by an agent live in the deck service's data folder (`.deck-builder/decks` in a source checkout) and appear in the Library while it is connected to the service.
- **Two texts must stay in sync.** The storytelling and copywriting sections of [docs/agent-guide/playbook.md](agent-guide/playbook.md) and [DECK-GUIDE.md](../DECK-GUIDE.md) are the same text. When you change one, change the other.
- **The skill's command table is generated.** Run `npm run skill:sync` after changing a CLI command; the CLI test fails while it is out of date.

## Releases and deploy

**Desktop app.** The installed app is a small shell that loads a signed bundle with the web app, deck service, AI bridge, MCP server and CLI. New templates and fixes reach users as bundle updates, without a new download. How to build, sign and release a bundle, and how to look after the signing key, is in [desktop-app.md](desktop-app.md) (Indonesian).

**Web app.** The static export is served by a Cloudflare Worker using [Static Assets](https://developers.cloudflare.com/workers/static-assets/), configured in [wrangler.jsonc](../wrangler.jsonc). The deploy also publishes a new web connector bundle under `/connector/`, signed with the desktop bundle key, so it needs that key on the machine ([web-connector.md](web-connector.md)).

```bash
npx wrangler login   # first time only
npx wrangler whoami  # check the account before deploying
npm run preview      # build, then run locally with wrangler dev
npm run deploy       # build, then deploy to Cloudflare
```

To deploy on every push instead, go to **Workers & Pages → Create → Import a repository** in the Cloudflare dashboard, select this repo and set:

- **Build command:** `npm run build && npm run connector:build` (the build needs the signing key, see above)
- **Deploy command:** `npx wrangler deploy`

## Other docs

| File | For |
|---|---|
| [skills/wknd-deck/SKILL.md](../skills/wknd-deck/SKILL.md) | The CLI agent: how the app works, its boundaries and every `wknd-deck` command |
| [agent-guide/playbook.md](agent-guide/playbook.md) | Workflow and copy voice for MCP agents, read by the `get_deck_playbook` tool on every call |
| [DECK-GUIDE.md](../DECK-GUIDE.md) | An outside AI chat writing a deck spec to paste into **Import**. Served by the web app at `/deck-guide.md`. |
| [local-deck-agent.md](local-deck-agent.md) | Running the deck service and MCP agents from source (Indonesian) |
| [desktop-app.md](desktop-app.md) | How the desktop app is built, updated and released (Indonesian) |
| [web-connector.md](web-connector.md) | AI in the online editor: the connector, pairing, updates and removal (Indonesian) |
| [deck-spec/example-proposal.json](deck-spec/example-proposal.json) | A full example spec, used by the end-to-end test |
| [icebox.md](icebox.md) | Feature ideas that are deliberately on hold (Indonesian) |
