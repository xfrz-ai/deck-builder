# Using the editor

What you can do with a deck once it is in the Library: templates, editing, themes, Ask AI, presenting, PowerPoint import and export, and keyboard shortcuts. To install the app, see the [README](../README.md).

## Template sets

Start a deck from **Templates** in the Library, or let the agent pick for you in **Create with AI**. Every deck uses one of two sets, chosen when it is created:

- **WKND 3D** (49 templates): the WKND brand look, with Plus Jakarta Sans and 3D brand objects. Covers, agenda, team, timeline, scope of work, tables, icon lists, image, bento, full text, stats, testimonial, before/after, device mockups, and thank you / questions.
- **WKND Journal** (14 templates): a proposal that reads like a journal, with Inter, a thin frame and short chapters that each answer one client question. To get one from the agent, say so in the brief: "Buatkan deck WKND Journal untuk …".

## Features

- **Structured components:** Agenda, Team, Timeline and Table slides are edited through a form. The layout reflows when the content changes, and the form warns when text doesn't fit.
- **Free editing:** text, shapes, images, cards, image grids, device mockups, snapping, zoom and an optional 24×12 layout grid.
- **Themes** (WKND 3D only): Blue, Cream, Black, Yellow and Orange, per slide or for the whole deck. Themes recolor elements reversibly.
- **Ask AI:** a chat about the open deck, at the bottom left of the canvas, for example "Make the title of this slide sharper". With the default agent, **Claude Code · CLI**, it can change any slide of a Library deck. With another agent, it edits the selected slide's Team, Agenda or Timeline content. In the [web version](https://deck-builder.xfrz-ai.workers.dev), Ask AI and Create with AI need Google Chrome and a one-time setup command, which the editor shows the first time ([web-connector.md](web-connector.md), Indonesian).
- **Placeholders:** agents never invent names, numbers or photos. Swap the placeholder photos and fill in text such as `[Nama Klien]` or `Rp [TBD]` before you present.
- **Present:** the **Present** button in the right panel starts presentation mode.
- **Export:** **Export** in the right panel downloads the whole deck or only the current slide as a `.pptx`. To export another slide, right-click it in the slide list and choose **Export slide**. To use slides in Google Slides, choose **File → Import slides** there and pick the file; text, shapes and pictures stay editable.
- **Import:** **Import** brings in a PowerPoint file (`.pptx`) as it is: every slide keeps its layout, and each text, shape and picture becomes an element you can edit. Fonts the builder doesn't have are replaced by the closest one; charts, SmartArt and gradients are left out or simplified, and the import lists what changed per slide. Import also takes a deck spec or a downloaded draft (JSON). No AI is involved.
- **Saving:** decks you start in the editor save automatically. On a deck an agent made, your edits show **Unsaved changes** with a **Save** button; Ask AI saves them for you before it starts. Both have undo and redo.
- **Manual slides:** a slide you edited by hand is marked manual, and the agent doesn't overwrite it unless you ask.

The editor needs a screen at least 1280px wide.

## Keyboard shortcuts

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
