# Deck styles: WKND 3D and WKND Journal (v1)

> **Agreed 2026-11-26, being built.** This is the contract for adding a second template set. It was
> agreed before any code changes, the same way SKILL.md was for the CLI. Source material is only
> `journal-template-pitch/` (the 6-slide demo deck, its images and screenshots). The client PPTX
> is not used.

## 1. The idea

The templates are split into two separate sets. A deck uses one set, chosen first when the deck is
created; only then are its templates picked. In code and in the CLI the set is called the deck's
**style**:

| Style id | Name | What it is |
|---|---|---|
| `wknd-3d` | WKND 3D | Every template that exists today: Plus Jakarta Sans, 3D brand objects, the five color themes |
| `wknd-journal` | WKND Journal | A proposal that reads like a journal: short chapters that each answer one client question. Inter, a thin frame on every slide, a night (`#05060B`) or paper (`#F1F0EC`) background, Weekend colors only as glows |

The two words are kept apart on purpose:

- **style** = which template set the deck uses. Set once per deck.
- **theme** = recoloring (blue, cream, black, yellow, orange). Only for `wknd-3d`.

## 2. Rules

1. **Every template belongs to exactly one style.** All current templates become `wknd-3d`.
2. **A deck has exactly one style.** `deck create` and `check` reject a slide whose template belongs
   to the other style. There is no mixing, not even for one slide.
3. **Existing decks are `wknd-3d`.** A deck without a `style` is read as `wknd-3d`, so nothing
   changes for decks that already exist.
4. **The style can't be changed after creation (v1).** The two sets have different templates and
   fields, so there is no automatic conversion. To switch, make a new deck.
5. **`theme` is for `wknd-3d` only.** On a Journal deck, `theme` (deck or slide) is an error.
   Journal colors are fixed by each template, as in the demo; only the kicker accent of the
   Content template can be orange or blue.
6. **The Journal frame fills itself.** The builder writes the page number and the journal labels
   (§5). The agent never writes them.

## 3. Where it lives

| Place | Change |
|---|---|
| `SlideLayoutDefinition` ([layout-definition.ts](../../lib/layouts/layout-definition.ts)) | New category `journal` for every Journal template. A template's style follows from it (`getLayoutStyle` in [template-styles.ts](../../lib/layouts/template-styles.ts)): `journal` is WKND Journal, every other category WKND 3D |
| `Presentation` ([presentation.ts](../../types/presentation.ts)) | New optional field `style`, missing = `"wknd-3d"` |
| Deck spec ([deck-spec.ts](../../lib/deck-spec/deck-spec.ts), [schemas.ts](../../lib/deck-service/schemas.ts)) | Optional `style`, default `"wknd-3d"` |
| Catalog ([layout-catalog.ts](../../lib/deck-spec/layout-catalog.ts)) | Every layout lists its `style`. `brand` returns the font, palette and frame per style |
| Build ([build-deck.ts](../../lib/deck-spec/build-deck.ts)) | Checks style against layout, rejects `theme` on Journal, fills the Journal frame |

The MCP path reads the same catalog, so it gets `style` without its own changes.

## 4. CLI and spec

```sh
wknd-deck layouts --style wknd-journal     # only Journal templates
wknd-deck layouts                          # all, grouped by style
wknd-deck brand --style wknd-journal       # Inter, palette, frame, accent meanings
wknd-deck guide journal                    # how to write a journal deck
```

```json
{
  "version": 1,
  "style": "wknd-journal",
  "title": "Client — Website Proposal",
  "footer": { "left": "Client — Website Proposal 2026" },
  "slides": [
    { "layout": "wknd-journal-cover", "content": { "title": "Client Name,\nonline." } }
  ]
}
```

| Command | Change |
|---|---|
| `layouts` | New `--style <wknd-3d\|wknd-journal>` filter. Without it the list is grouped by style |
| `layouts show` | Shows the template's style |
| `brand` | New `--style`. Without it, shows `wknd-3d` (as today) and one line pointing to `--style wknd-journal` |
| `deck create`, `check` | Accept `style`. A template from the other style is reported on that slide's `layout`, with a hint to set `style` when the spec left it out. A single slide spec is checked in its own template's style |
| `deck show` | Prints the deck's style in the header |
| `deck set` | `--theme` on a Journal deck is an error. There is no `--style` (rule 4) |
| `slide add`, `slide update --spec` | Same style check as `check` |
| `guide` | New topic `journal`: the journal arc, headline rules, what each accent means |

**Footer on Journal:** `footer.left` becomes the running title at the top left of every slide
("Client — Website Proposal 2026"). `footer.note` is not used, and the build gives a warning.

## 5. The Journal frame

Every Journal slide has the same frame. It is drawn by a helper (like `createFrameElements` for 3D)
and locked:

| Part | Content | Position (1920×1080) |
|---|---|---|
| Running title | `footer.left`, or the deck title | top left, x 64, y 52, 15px |
| Section label | Filled automatically (below) | top right, right-aligned to x 1856, y 52 |
| Hairlines | 1px | y 96 and y 984, x 64 → 1856 |
| Crosshairs | 17px plus signs | the four hairline ends |
| Page number | Two digits, filled automatically. Not on the cover | bottom right, x 1756, y 1004 |
| Source line | The slide's `source` field, in `( … )` | bottom left, y 1004 |

Night colors: text `#7D8294`, hairlines `#252A3A`, crosshairs `#4A5068`.
Paper colors: text `#8E8E8E`, hairlines `#D3D1CA`, crosshairs `#B5B2A9`.

**Section label, filled by the builder:**

- Cover: `( <cover label> )`, from the cover's `label` field (default "Proposal")
- Opener: `( Journal 01 / 05 )`. The number counts the openers so far, and 05 is the total in the deck
- Every slide after an opener: `( Journal 01 · <that opener's title> )`
- Next steps: `( Closing )`

**When it is refilled:** on `deck create`, after every agent change through the service (`slide
add`, `update`, `move`, `duplicate`, `delete`, `deck set`), and in the editor after every change to
the slides. The automatic parts are marked on the element (`journalSlot`), locked like the 3D frame,
and always recomputed, so hand edits to them don't stick. Slides still built from their spec stay
revisable after a renumber (their source hash follows). Slides added in the editor take the deck's
running title.

## 6. Templates in v1

Seven templates. Six come straight from the demo deck (positions, sizes and colors are copied
from `demo-deck.json`). The seventh, `content`, reuses the header block those six share.

| Id | Name | Category | Shapes | Ground | Fields (`*` required) |
|---|---|---|---|---|---|
| `wknd-journal-cover` | Journal Cover | journal | statement | night, blue glow | `title*` (2 lines), `subtitle`, `facts` list 0–3 × {`label`, `value`}, `label` (top right) |
| `wknd-journal-opener` | Journal Opener | journal | statement, list | night, orange glow | `title*` (1–2 lines; a second line grows upward), `question`, `topics` list 2–4 (spread). The big chapter number is filled automatically |
| `wknd-journal-content` | Journal Content | journal | text-only, statement | night | `kicker`, `title*` (2 lines, 92px), `body` (bottom left), `source`, `accent` orange\|blue (default orange). Not in the demo: composed from its header and frame |
| `wknd-journal-converge` | Many to One | journal | diagram, list | night | `kicker`, `title*`, `symptoms` exactly 5 (one line each; pills fit their label), `answer*`, `note`, `source` |
| `wknd-journal-focus` | Focus List | journal | list, cards | paper | `kicker`, `items` 3–5, `current` 1–5 (at most the item count), `gistLabel`, `gist`, `whatLabel`, `what*`, `howLabel`, `how`, `source` |
| `wknd-journal-recommendation` | Recommendation | journal | table, two-column | night | `kicker`, `title*`, `text`, `tag`, `goalLabel`, `todayLabel`, `optionLabel*`, `rows` 2–3 × {`goal`, `today`, `after`} (panels shorten with 2), `closing` (gets "→") |
| `wknd-journal-next-steps` | Next Steps | journal | cards, grid | paper, no rules | `kicker`, `title*`, `steps` exactly 4 × {`title`, `body`}, `endKicker`, `endTitle` (default "Thank you.") |

How some templates are meant to be used:

- **Focus list** is meant as a run of slides, one per item: the same `items`, with `current` going
  1 → 5. Each slide explains one point.
- **Converge** has exactly 5 symptoms because its lines are an image drawn for 5 pills. Each line
  starts behind its pill and runs straight before it bends, so it leaves any pill at its right edge.
  More counts come later.
- **Recommendation**: orange is always "today", blue is always the recommended option.

Text limits come from the text boxes, the same way they do for 3D templates (`layouts show` prints
`maxChars` and `maxLines`). Two builder additions serve these templates: a `choice` field (a value
from a fixed list, such as `current` or `accent`) and an `arrange` step per template for what plain
fields can't do (pill widths, the item in focus, fewer table rows, the source's parentheses).

## 7. Images

Stored in `public/assets/journal/` and referenced by path, so decks stay small (the demo embedded
them as base64, ~800 KB for 6 slides).

| Image | Source |
|---|---|
| Cover glow, blue | Demo `mat-cover.jpg` |
| Chapter glow, orange | Generated **without** the number. The demo's `mat-ch1.jpg` has "01" baked in. The number becomes a text element |
| Recommendation panels: orange, blue | Demo `mat-colorange.jpg`, `mat-colblue.jpg` |
| Next-steps tiles: orange, blue | Demo `mat-tileorange.jpg`, `mat-tileblue.jpg` |
| Focus card | Generated plus-grid **without** the yellow square. The square becomes a shape that moves with `current` |
| Converge, 5 pills | Generated from the same coordinates the template uses, so the curves meet the pills. Reference: `mat-cause.jpg` |

Images are generated by `scripts/journal-materials.ts` (`sharp`, radial gradients and grain), and the
outputs are committed. Target: under 1.5 MB for the whole set. Each generated image is compared
side by side with the demo screenshot before it is accepted.

## 8. Editor

- **New presentation:** "Create presentation" on Home opens the **Templates** page (`/templates`,
  also in the sidebar under Home), laid out like Home's list: a card per template set with its
  cover. Clicking a card opens a dialog (after Pitch's template preview): a large preview with
  previous/next, every template (and a blank slide) beside it, and "Create presentation", which
  starts the deck with the slide in view, by default the set's cover. Agreed 2026-11-26.
- **Layout picker:** shows only the deck's set, with the set's name on top. WKND 3D keeps its
  category filters; WKND Journal has one category, so no filters. "Blank slide" uses the set's
  frame.
- **Theme picker:** hidden on Journal decks.
- **Never mixed:** the store refuses a template from the other set, and Import refuses to add a
  deck of the other set to this one (it says so; replacing the deck is allowed).
- **Journal frame** follows every change to the slides (§5).

## 9. Known limits in v1

- **Font weight:** the editor renders only normal and bold ([text-utils.ts](../../lib/text/text-utils.ts)),
  so the demo's weight 300 for big titles shows as 400. v1 uses 400, which is what the demo already
  looks like in the app. Real 300 needs a renderer change, later.
- **Grid:** Journal keeps its own 64px frame and does not use the 3D 24×12 grid (60px margins).
- **Colors:** each template keeps the demo's ground and glow color (table in §6). No night/paper
  switch and no other glow colors.
- **PPTX export:** Inter has to be installed on the viewer's computer, as with any font.
- **Not in v1:** big-number, two-card and two-column templates (v1.1); one-off slides such as
  mockups (done by hand, or as custom slides later); switching a deck's style; DECK-GUIDE.md and
  the MCP `deck` skill (they keep describing 3D only).

## 10. Work order and done criteria

| Step | Work | Done when |
|---|---|---|
| 1 | This contract | Reviewed and agreed |
| 2 | Foundation: `style` on templates, deck, spec, catalog, service, CLI; the editor picker and theme picker follow the deck's style | **Done 2026-11-26.** All existing tests pass, plus a style test; existing decks and templates are unchanged; `check` rejects mixed styles and themes on Journal |
| 3 | Batch 1: frame, Cover, Opener, their images; the set choice on New deck | **Done 2026-11-26.** `wknd-deck deck create` builds Journal decks that match demo slides 1–2 side by side in the app's preview; 39 tests pass |
| 4 | Batch 2: Content, Converge, Focus list, Recommendation, Next steps | **Done 2026-11-26.** A 9-slide Journal deck builds through the CLI; each template matches its demo slide side by side in the app's preview; 40 tests pass |
| 5 | SKILL.md and `guide journal` | **Done 2026-11-26.** A fresh agent with only the CLI and its guide built an 18-slide Indonesian Journal deck from a brief, with no CLI errors; its feedback was folded into the guide (journal length with many findings, focus runs, parentheses, labels) and the CLI (`check` warns about runs of one template; `deck show` names focus slides). 42 tests pass |

## 11. Decisions (2026-11-26)

1. **Names:** the sets are "WKND 3D" and "WKND Journal" (style ids `wknd-3d`, `wknd-journal`);
   templates are `wknd-journal-*`.
2. **Frame:** page numbers and labels are filled automatically by the builder (§5).
3. **Categories:** the two sets are separate. The user picks the set first, then a template. All
   Journal templates share one category, `journal`.
4. **Colors:** only the demo's colors. Cover blue, opener orange; no `tint` field.
