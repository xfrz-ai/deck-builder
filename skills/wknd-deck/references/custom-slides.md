# Custom slides

Read this before you add or change a custom slide. Custom slides are for WKND 3D decks only.

Use a custom slide only when no template, look option or item count gives what the user needs, for example:

- a big number or KPI on its own,
- a logo wall,
- a comparison of two to four items where no template has the count,
- a layout the user asks for.

If a template fits, use the template: it is tested and needs no design decisions. Timelines, tables, agendas and teams always use their templates, and so do quotes (`wknd-testimonial`), before–after comparisons (`wknd-before-after`) and a proposal's fee (`wknd-investment`).

## Slide spec

```json
{
  "layout": "custom",
  "theme": "cream",
  "content": {
    "elements": [
      { "id": "claim", "type": "text", "style": "title", "text": "Pembeli berhenti\ndi langkah bayar", "slot": { "col": 2, "row": 2, "cols": 12, "rows": 3 } }
    ]
  }
}
```

- `theme`: the slide's colors, from `wknd-deck brand`. Without one the slide takes the deck's theme, and `cream` when the deck has none. Changing the theme later recolors the whole slide, because elements use color roles (below), not fixed colors.
- `elements`: 1–12 elements, drawn in order, so later elements sit on top.
- `id`: optional, letters, digits and dashes, unique on the slide. Elements without one are named by their position: the third element is `e3`. `element list` shows every id. Give ids to elements you will change later.
- The logo, footer and page frame are added automatically and can't be changed.

The same spec works in `check`, `deck create`, `slide add` and `slide update --spec`. A deck can mix template slides and custom slides.

## Slots

Every element sits in a slot on the 24 × 12 grid:

```json
"slot": { "col": 2, "row": 3, "cols": 10, "rows": 4 }
```

- `col` is 1–24 and `row` is 1–12. `cols` and `rows` are how many columns and rows the slot covers, gutters included.
- The slot stays on the grid: `col + cols − 1 ≤ 24` and `row + rows − 1 ≤ 12`.
- Column 1 starts at the left margin and row 1 under the logo. One column is 52 px wide plus a 24 px gutter; one row is 48 px tall plus a 24 px gutter.
- Common splits: halves (12 + 12), thirds (8 + 8 + 8), quarters (6 × 4) and two thirds with one third (16 + 8).
- **Exception, 3D objects only:** an `object3d` slot may run off the slide, as the templates' objects do: `col` from −6, `row` from −4, and past column 24 or row 12. At least a quarter of the object must stay on the slide.

## Element types

| Type | Fields (**bold** = required) |
|---|---|
| `text` | **`style`**, **`text`**, `align` (`left`, `center`, `right`), `color` (a color role) |
| `shape` | **`shape`** (`rectangle`, `rounded`, `circle`, `line`), `color` (a color role, default `surface`). A `line` is a 1 px rule along the top of its slot |
| `image` | `rounded` (`true` or `false`). Always a placeholder photo, cropped to fill its slot; the user swaps it in the editor |
| `object3d` | **`object`** (`w`, `k`, `n`, `d`, `arrow`, `stars`), `tilt` (−30 to 30 degrees). Drawn square and centered in its slot; its color follows the theme |
| `cards` | **`items`**: 2–4 `{ "title", "body" }`, side by side in equal cards across the slot, `numbered` (`true` or `false`), `color` (a color role, default `surface`) |

## Color roles

Colors are roles, and the theme decides the actual color:

| Role | Use it for |
|---|---|
| `text` | titles and body text, the default for text |
| `muted` | captions, notes and secondary text |
| `accent` | one highlight, such as a key number or an accent shape |
| `surface` | cards and panels |
| `onSurface` | text on a `surface` shape or card |
| `onAccent` | text on an `accent` shape |

`wknd-deck brand` shows what each role is in each theme. The CLI rejects any other color.

## Text styles

| Style | Size | Use it for |
|---|---|---|
| `display` | 200 px, bold | one huge word or figure, at most one per slide |
| `title` | 80 px, bold | the slide's claim, one per slide |
| `heading` | 36 px, bold | titles of columns, cards or blocks |
| `lead` | 28 px | an intro or subtitle under the title |
| `body` | 22 px | paragraphs |
| `caption` | 16 px | sources, notes and labels under images |
| `eyebrow` | 24 px | a small outlined pill above the title, 1–3 words |

Sizes, weights, line heights and letter spacing come from the templates, so custom slides match them. Text starts at the top left of its slot (or as `align` says) and never shrinks to fit: `check` reports text that doesn't fit its slot.

## Composition rules

- **One focal point.** The single `display` or `title` is the biggest thing on the slide.
- **Shared edges.** Blocks that belong together start in the same column.
- **Room to breathe.** Fill at most about two thirds of the grid, and leave a slot larger than its text rather than packing slots edge to edge.
- **One accent** at most: the `accent` role on one element or group.
- **No overlapping text.** Text may sit on a shape or photo, never on other text.
- **Same copy rules** as template slides: a title is a claim, and every unknown fact is a placeholder.

## What `check` reports

Errors, which block saving:

- a slot off the grid, or an `object3d` with less than a quarter on the slide;
- text that doesn't fit its slot;
- text overlapping other text;
- an unknown type, style, color role or object, or more than 12 elements.

Warnings, which you should fix unless the user wants it that way:

- weak contrast between text and what lies under it (the slide, a shape or a photo);
- more than one `display` or `title`;
- elements covering more than about two thirds of the grid;
- text over a photo without a shape behind it.

## Examples

**A big number:**

```json
{ "layout": "custom", "theme": "yellow", "content": { "elements": [
  { "type": "text", "style": "eyebrow", "text": "Hasil pilot", "slot": { "col": 1, "row": 1, "cols": 6, "rows": 1 } },
  { "id": "figure", "type": "text", "style": "display", "text": "[X]%", "slot": { "col": 1, "row": 3, "cols": 11, "rows": 4 } },
  { "type": "text", "style": "title", "text": "lebih sedikit\npembeli berhenti\ndi checkout", "slot": { "col": 13, "row": 3, "cols": 12, "rows": 4 } },
  { "type": "text", "style": "caption", "color": "muted", "text": "Sumber: [Data pilot, Bulan 2026]", "slot": { "col": 1, "row": 12, "cols": 10, "rows": 1 } }
] } }
```

**A logo wall:**

```json
{ "layout": "custom", "theme": "cream", "content": { "elements": [
  { "type": "text", "style": "eyebrow", "text": "Klien", "slot": { "col": 1, "row": 1, "cols": 4, "rows": 1 } },
  { "type": "text", "style": "title", "text": "Dipercaya [X] brand\ndi Indonesia", "slot": { "col": 1, "row": 2, "cols": 16, "rows": 3 } },
  { "type": "image", "slot": { "col": 1, "row": 6, "cols": 6, "rows": 2 } },
  { "type": "image", "slot": { "col": 7, "row": 6, "cols": 6, "rows": 2 } },
  { "type": "image", "slot": { "col": 13, "row": 6, "cols": 6, "rows": 2 } },
  { "type": "image", "slot": { "col": 19, "row": 6, "cols": 6, "rows": 2 } },
  { "type": "image", "slot": { "col": 1, "row": 9, "cols": 6, "rows": 2 } },
  { "type": "image", "slot": { "col": 7, "row": 9, "cols": 6, "rows": 2 } },
  { "type": "image", "slot": { "col": 13, "row": 9, "cols": 6, "rows": 2 } },
  { "type": "image", "slot": { "col": 19, "row": 9, "cols": 6, "rows": 2 } }
] } }
```

The user puts the logos in the editor; say so in the hand-off.

**Three options, side by side in cards:**

```json
{ "layout": "custom", "theme": "black", "content": { "elements": [
  { "type": "object3d", "object": "arrow", "tilt": -10, "slot": { "col": 20, "row": -1, "cols": 6, "rows": 5 } },
  { "type": "text", "style": "title", "text": "Tiga jalan\nyang bisa diambil", "slot": { "col": 1, "row": 1, "cols": 14, "rows": 3 } },
  { "type": "cards", "numbered": true, "items": [
    { "title": "Perbaiki", "body": "Rapikan checkout yang ada dalam enam minggu, tanpa ganti platform." },
    { "title": "Bangun ulang", "body": "Platform baru dalam empat bulan, siap untuk aplikasi mobile." },
    { "title": "Bertahap", "body": "Perbaiki dulu, lalu pindah platform setelah musim ramai." }
  ], "slot": { "col": 1, "row": 7, "cols": 24, "rows": 5 } }
] } }
```

## Changing a custom slide

- `wknd-deck element list <deck> <slide>`: each element's id, type, slot and the start of its text.
- `wknd-deck element update <deck> <slide> <element> --patch '<json>'`: change any of its fields, such as `text`, `slot`, `style` or `color`.
- `wknd-deck element add <deck> <slide> '<element>' [--after <element> | --first]`: add an element, on top by default, or right above another one.
- `wknd-deck element move <deck> <slide> <element> (--after <element> | --first)`: change what sits on top of what.
- `wknd-deck element delete <deck> <slide> <element>`: remove an element. Remove only what the user's request implies.

Element commands work on custom slides only; change a template slide with `slide update`. Each command checks the slide the way `check` does and saves nothing when it fails. A custom slide the user edited by hand is manual, like any other slide: ask before you change it, then add `--replace-manual`.

## Build on a template

When a template almost fits, and the user wants its title bigger, a card moved, the 3D object gone or one more element, don't rebuild the slide from scratch. Detach it:

```sh
wknd-deck slide detach <deck> <slide>
wknd-deck element list <deck> <slide>
```

The slide becomes a custom slide built on its template, and looks exactly the same: `{ "layout": "custom", "content": { "base": { "layout": "<template>", "content": { … } }, "elements": [ … ] } }`. The template's look options and item counts still work in `base.content`, and the slide's theme still applies. You can also write such a spec yourself; `base` takes the fixed WKND 3D templates, not agenda, team, timeline or table.

`element list` names the template's **parts**: each text or photo field that is filled (`title`, `eyebrow`, `photo`), each list item (`cards-2`, `stats-1`) and the 3D `object`. An element entry with a part's id and no `type` changes that part:

| Field | Parts | What it does |
|---|---|---|
| `slot` | all | Moves it onto the grid. Text and photos take the slot. A list item moves as one and stretches to the slot's width, keeping its height. A pill keeps its size. The object is drawn square in the slot and may run off the slide |
| `style` | text | A named text style instead of the template's own size |
| `align` | text | `left`, `center` or `right` |
| `color` | text, pill | A color role of the slide's theme |
| `hidden` | all | `true` hides it |

A part's text stays in the template's content, where the template's limits still check it. `element update` writes it there: `--patch '{"text": "…"}'` for a text part, or the item's own fields, such as `{"title": "…"}`, for a list item. `element delete` on a part hides it. Parts keep the template's order; elements you add sit above them and follow every rule of this guide.

`check` reports a moved or restyled text that no longer fits, and moved or added text that sits on other text. Render the slide after you change it.

```json
{ "layout": "custom", "content": {
  "base": { "layout": "wknd-stats", "content": {
    "eyebrow": "Hasil pilot",
    "title": "Angka yang penting",
    "subtitle": "[Ringkasan hasil pilot dalam satu kalimat]",
    "stats": [
      { "value": "[X]%", "label": "Kunjungan ulang" },
      { "value": "[Y]×", "label": "Checkout lebih cepat" },
      { "value": "[Z]", "label": "Pelanggan baru" }
    ] } },
  "elements": [
    { "id": "object", "hidden": true },
    { "id": "title", "slot": { "col": 1, "row": 2, "cols": 14, "rows": 3 }, "style": "title" },
    { "id": "subtitle", "slot": { "col": 16, "row": 2, "cols": 9, "rows": 2 } },
    { "id": "source", "type": "text", "style": "caption", "color": "muted", "text": "Sumber: [Data pilot, Bulan 2026]", "slot": { "col": 1, "row": 12, "cols": 10, "rows": 1 } }
  ] } }
```

## Look at it

`check` can't see a composition. After you add or change a custom slide, run `wknd-deck slide render <deck> <slide>` and open the picture: is there one clear focal point, do related blocks line up, is there room to breathe, and does nothing look cramped or lost in a corner? Fix it with `element update`, then render it again.
