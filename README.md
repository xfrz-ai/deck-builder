<p align="center">
  <img src="./electron/icon.png" width="80" height="80" alt="WKND Deck icon" />
</p>

<h1 align="center">WKND Deck</h1>

<p align="center">Weekend presentations, built by your own AI agent.</p>

<p align="center">
  <a href="https://github.com/xfrz-ai/deck-builder/releases/latest"><strong>Download</strong></a> ·
  <a href="./docs/install-mac.md">Mac guide</a> ·
  <a href="./docs/install-windows.md">Windows guide</a> ·
  <a href="#documentation">Docs</a>
</p>

<!-- Hero screenshot: save it as .github/readme/hero.png and uncomment this block.
<p align="center">
  <img src="./.github/readme/hero.png" width="100%" alt="WKND Deck with a deck being built by the agent" />
</p>
-->

WKND Deck turns a brief into a Weekend presentation. Your AI agent asks a few questions and proposes a storyline. Once you approve it, the agent builds the deck slide by slide from the WKND templates while you watch. Then you polish it in the editor, present it full-screen, or export it to PowerPoint.

It works with Claude Code and Codex. If one of them is installed and signed in on your computer, WKND Deck can use it.

## What you get

- **Your own agent.** No API key and no cost per deck. WKND Deck drives the Claude Code or Codex you are already signed in to.
- **WKND templates.** 63 templates in two sets, WKND 3D and WKND Journal. The agent writes the copy; the templates take care of layout, fonts, colors and 3D objects.
- **One approval.** The agent proposes the storyline, one line per slide. After you approve it, it builds without asking again.
- **Checked as it builds.** Every slide is checked before it is saved, so text that doesn't fit is caught right away.
- **A real editor.** Forms for agenda, team, timeline and table slides, free editing on the brand grid, five color themes, and presentation mode.
- **PowerPoint in and out.** Export any deck to `.pptx`. Import a `.pptx` and every text, shape and picture stays editable.
- **Stays on your computer.** No account and no cloud.
- **Updates itself.** New templates and fixes arrive in the background, without a new download.

## Install

### Desktop app

Download it from the [latest release](https://github.com/xfrz-ai/deck-builder/releases/latest):

| Platform | File |
|---|---|
| macOS 12 or later, Apple Silicon (M1 to M4) | `WKND.Deck-<version>-arm64.dmg` |
| macOS 12 or later, Intel | `WKND.Deck-<version>-x64.dmg` |
| Windows 10 or 11, 64-bit (trial) | `WKND-Deck-Setup-<version>-x64.exe` |

The app isn't signed yet, so macOS and Windows ask once before they open it. The [Mac guide](docs/install-mac.md) and [Windows guide](docs/install-windows.md) (Indonesian) show what to click. Linux isn't supported yet.

### Sign in to an agent

WKND Deck needs one AI agent, installed and signed in with your own account:

- **Claude Code** (recommended): install [Claude Code](https://claude.com/product/claude-code), then run `claude` once and log in.
- **Codex:** install [Codex CLI](https://developers.openai.com/codex/cli), then run `codex login`.

The install guides have the exact commands for each system.

## Make your first deck

1. Open **WKND Deck** and click **Create with AI** in the Library. Check that your agent shows a green dot.
2. Write a brief, for example:

   > Buatkan deck pitching 10 slide untuk [klien]: [masalah mereka], [solusi kita], [timeline], [investasi]. Bahasa Indonesia.

3. Answer the agent's questions and approve the storyline. The deck appears in the Library and fills up slide by slide.
4. Open the deck. Swap the placeholder photos and fill in placeholders such as `[Nama Klien]`.
5. Click **Present**, or **Export** to download a `.pptx`.

For changes, ask in the chat or use **Ask AI** in the editor. For a WKND Journal deck, say so in the brief: "Buatkan deck WKND Journal untuk …".

## Or use it in Chrome

The [web version](https://deck-builder.xfrz-ai.workers.dev) also has **Create with AI** and **Ask AI**, in Google Chrome on a Mac or Windows computer. The first time, it shows a command to paste into Terminal or PowerShell. The command installs a small WKND Deck service that runs your own Claude Code or Codex for the browser and starts again whenever you log in. Decks made with AI are saved on your computer. Other decks stay in the browser.

Safari doesn't let websites connect to programs on your computer, so the web version asks Safari users to switch to Chrome. To check, stop or remove the service, see [docs/web-connector.md](docs/web-connector.md) (Indonesian).

## Why does the AI run on my computer?

The AI in WKND Deck is your own Claude Code or Codex, with your login. Running it on our servers instead would need API keys paid per use and accounts to keep everyone's decks apart. On your computer it needs neither: there is no cost per deck and no account, and your decks stay with you.

## Documentation

- [Install on Mac](docs/install-mac.md) and [on Windows](docs/install-windows.md) (Indonesian)
- [Using the editor](docs/using-the-editor.md): templates, themes, Ask AI, import and export, keyboard shortcuts
- [Development](docs/development.md): build from source, how it works, commands, project structure, releases
- [Desktop app internals](docs/desktop-app.md): bundles, updates and signing (Indonesian)
- [AI in the web version](docs/web-connector.md): the connector, pairing, updates and removal (Indonesian)

## Development

You need Node.js 20 or later and Git.

```bash
git clone https://github.com/xfrz-ai/deck-builder.git
cd deck-builder
npm install
npm run desktop
```

[docs/development.md](docs/development.md) has the rest.
