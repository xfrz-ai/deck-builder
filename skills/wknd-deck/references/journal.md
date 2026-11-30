# WKND Journal

Read this before you plan a WKND Journal deck. For Journal decks it replaces `storytelling`; `copywriting` still applies (voice, language, placeholders, titles as claims).

## 1. What a Journal deck is

A proposal that reads like a journal. The client has a few questions; each journal answers one, and every slide makes one claim. The look is quiet (Inter, a dark "night" or light "paper" ground, a thin frame on every slide), so the color means something when it appears. Weekend colors show only as light, never as a flat colored slide, always with the same meaning:

- **orange**: today, the problem, the symptoms;
- **blue**: recommended, the answer, our option;
- **yellow**: the one thing to look at, such as RECOMMENDED, THE GIST or a key number.

**Each journal has an accent**, set once with `accent` on its opener: `orange`, `blue`, `yellow`, or `mix` (blue and orange glows, a blue accent). It colors the opener's glow and big number, and on every slide of that journal the square before the kicker and the answer line. Choose it by what the journal is about: orange for where the client stands today, blue for our recommendation, yellow for things to know, `mix` for how it all runs, usually the last journal. Give neighbouring journals different accents.

**When to use it:** when the user asks for WKND Journal (or "journal"). Otherwise build WKND 3D. If the brief is a proposal that diagnoses a problem and recommends a direction, and the user hasn't chosen, add one line to your brief questions: "WKND 3D or WKND Journal?", with WKND 3D as the default.

## 2. The spec

- Set `"style": "wknd-journal"` on the deck spec. Every slide uses a Journal template; `wknd-deck layouts --style wknd-journal` lists them. A deck never mixes the two sets.
- No `theme`, on the deck or a slide. Each template's colors are fixed.
- `footer.left` is the running title at the top left of every slide, such as `"Kopi Nusantara — Website Proposal 2026"`. Left out, the deck title shows there. `footer.note` is not used.
- **Don't write** page numbers, "( Journal 01 / 05 )" or the journal labels. The builder fills them from the order of the slides, and again whenever slides are added, moved or deleted.

## 3. The arc

| Part | Slides | Template |
|---|---|---|
| Cover | 1 | `wknd-journal-cover` |
| What we heard (optional) | 1 | `wknd-journal-tiles-intro`: what they told us, their goals as tiles and the journals of this deck; or `wknd-journal-content` for the brief in a few sentences. Leave it out when the brief has nothing the client said; never invent their words |
| Journals, 3 to 5 | an opener, then 2–6 slides each | `wknd-journal-opener`, then the templates in section 4 |
| Closing | 1 | `wknd-journal-next-steps` |

Plan the journals before the slides. Each journal is:

1. a **question in the client's voice**, such as "What's actually wrong with our site?" or "Isn't Shopify for selling goods?";
2. a short **title** that answers where we are, such as "Where you stand", "Moving safely";
3. its **topics**, 2–5, shown on the opener. A topic is one slide or a short run (a focus run is one topic), so a journal holds 2–6 slides after its opener;
4. its **answer** in one line, the `closing` of its last slide;
5. its **accent** (section 1).

A common order: the first journal is the diagnosis (one slide per finding, the findings together, our recommendation). The next ones answer the client's doubts, the risks and how we handle each, and how we move or build. End with the next steps.

**Many findings:** a template goes at most three times in a row (section 6), and a journal holds at most six slides. With four or more findings, split the diagnosis over two journals, such as "What your patients see" and "Behind the scenes", and close the second with the converge slide; the recommendation then opens the next journal.

Show the storyline grouped by journal:

```
1  wknd-journal-cover        Kopi Nusantara, online.
2  wknd-journal-content      What we heard: three goals in their words
Journal 01: Where you stand · "What's actually wrong with our site?" · orange
3  wknd-journal-opener
4  wknd-journal-content      Finding 01: the first visit is heavy
…
```

## 4. Choose templates by content

| Content | Template |
|---|---|
| The start of each journal: its title, question, 2–5 topics and accent | `wknd-journal-opener`. A one-line title is set huge; a title of two lines ("Our\nrecommendation") is set smaller, on its own |
| One finding, point or fact; what we heard; anything the others don't fit | `wknd-journal-content`. Its kicker square takes the journal's accent; set `accent` only for a slide that differs, such as an orange risk in a blue journal |
| Exactly five findings that share one root cause | `wknd-journal-converge` |
| The recommendation against today, goal by goal (2–3 goals); or "A vs B" where B is what we recommend | `wknd-journal-recommendation`: `panels: "two"` (today on orange, the option on blue) or `"one"` (only the recommended column on a panel, calmer, smaller cells); `titleSize: 120` for a short statement that carries the slide |
| Three to five things to know, each with how we handle it | a **focus run**: one `wknd-journal-focus` slide per point (below). In a yellow journal its card turns yellow |
| A finding told with two or three numbers that were measured or that the client gave, next to the screen they come from | `wknd-journal-stats-shot`; `highlight` marks the number to look at in yellow. The phone shows a neutral screen until the user swaps in a real one |
| Three places, parts or moments that share one pattern, as big words with short notes; optionally a slot for a screenshot the user adds | `wknd-journal-stacked-rows` |
| Everything we'll do on one page: 2–5 rows of what and how | `wknd-journal-glance` |
| Two more points side by side, such as extras or bonuses | `wknd-journal-two-cards` |
| What two options are made of, layer by layer; the recommended one built on a base | `wknd-journal-two-stacks`: layers from the bottom up, a layer starting with "+" is drawn faded, `base` names the stack with the blue base |
| Two lists compared, such as the monthly work under each option, with a two-color legend | `wknd-journal-two-checklists`: put each list's first-color rows first and set `leftFirst` / `rightFirst` to how many there are |
| Four next steps and the thank-you | `wknd-journal-next-steps` |

**Focus run:** consecutive slides with the same `kicker` and `items`, and `current` going 1, 2, 3… Each slide explains its own point: `gist` (one visual line on the card), `what` (two or three sentences) and `how` (one or two). Focus slides have no title: the point in focus is their claim, so write each item as a short claim ("Stricter Google rules.", with or without a full stop, the same for all). The opener's topics may name the points more briefly.

**Converge needs exactly five findings.** With three or seven, write content slides for the findings and say the shared cause on a content slide of its own.

**Not in WKND Journal yet:** team, timeline and mockup slides, and free compositions like WKND 3D's custom slides. A number without a screen goes in a content title or body ("42 / 100 on phones"). Name in the hand-off the slides that would read better as a visual the user adds by hand. Never switch to a WKND 3D template.

## 5. Writing rules

These come on top of `copywriting`.

- **One claim per slide.** The title is the claim, often in two lines: the fact, then what it means. `"The same plan shows\ndifferent prices."`
- **Kickers** are short capitals, with a counter where it helps the reader keep their place: `FINDING 01 · SPEED`, `BONUS · AI SEARCH`, `FIVE THINGS TO KNOW`; in Indonesian, `TEMUAN 01 · KECEPATAN`.
- **Opener titles stay short**: the slides after the opener carry the title in their label. The question ends with "?".
- **Parentheses and arrows are added for you.** Write `source`, the cover's `label` and `closing` plainly ("Source: your SEO tool, [date]", "Website proposal", "Nothing gets lost in the move."). Text that already has them is kept as it is; the examples in `layouts show` show the finished text.
- **Sources:** every content, converge or focus slide with a number gets `source`. The recommendation has no source line, so put its numbers on the finding slides before it, with their sources, and compare in words on the recommendation.
- **The answer line** (`closing`) is the journal's answer in one line, on its **last slide only**: a content, converge, focus or recommendation slide. It takes the source line's place at the bottom left, so that slide has no `source`; if its facts need one, end the journal with a slide without numbers. Put it on a dark slide: on the light focus slides a yellow answer is hard to read.
- **Recommendation:** `title` is the recommendation as a statement ("Move to Shopify."); `optionLabel` names the option in capitals.
- **Labels are English by default**: the cover's "Website proposal", TODAY, YOUR GOAL, RECOMMENDED, THE GIST, WHAT TO KNOW, HOW WE HANDLE IT, NEXT STEPS, Thank you. In a deck in another language, set the cover's `label`, `kicker`, `todayLabel`, `goalLabel`, `tag`, `gistLabel`, `whatLabel`, `howLabel` and `endTitle`. The automatic "( Journal 01 / 04 )" labels keep the word Journal: it is the name of the format.
- **Placeholders:** write one placeholder the same way everywhere (`[Tanggal]`, not also `[tanggal]`), so the hand-off lists it once.

## 6. Rules that differ from WKND 3D

- **Repeats are part of the design:** an opener for every journal, and focus runs of three to five slides that look alike. Apart from those, use a template at most three times in a row; `check` warns when a deck has a longer run.
- **Rhythm:** dark and light slides alternate where you can; avoid three slides on the same ground in a row, apart from a focus run. Slides next to each other don't share a visual format (again apart from a focus run), and after a heavy slide, such as a recommendation table, comes a light one: a statement, one number or a short list.
- **Unconfirmed facts stay visible:** write `[to check]` (or `[cek]`) in the source line, and label example content, such as a sketch, as an example.
- Open with the Journal cover and close with the next steps. **No agenda slide**: the openers do that job.
- **Length:** 12–24 slides for a full proposal, in 3–5 journals of 2–6 slides each.

## 7. Example

A short Journal deck in Indonesian, with the labels set:

```json
{
  "version": 1,
  "style": "wknd-journal",
  "title": "Kopi Nusantara — Proposal Website",
  "footer": { "left": "Kopi Nusantara — Proposal Website 2026" },
  "slides": [
    { "layout": "wknd-journal-cover", "content": { "title": "Kopi Nusantara,\nonline.", "subtitle": "Situs yang cepat dan bisa Anda kelola sendiri.", "label": "Proposal website", "facts": [{ "label": "UNTUK", "value": "Kopi Nusantara" }, { "label": "DARI", "value": "Weekend" }, { "label": "TANGGAL", "value": "[Tanggal]" }] } },
    { "layout": "wknd-journal-opener", "content": { "title": "Posisi Anda", "question": "Apa yang sebenarnya salah dengan situs kami?", "topics": [{ "label": "Kecepatan" }, { "label": "Harga" }, { "label": "Rekomendasi" }], "accent": "orange" } },
    { "layout": "wknd-journal-content", "content": { "kicker": "TEMUAN 01 · KECEPATAN", "title": "Kunjungan pertama\nterasa berat.", "body": "Sebagian besar pelanggan datang dari Google sebagai pengunjung baru, dan mereka mendapat versi paling lambat.", "source": "Sumber: alat SEO Anda, [Tanggal]" } },
    { "layout": "wknd-journal-content", "content": { "kicker": "TEMUAN 02 · HARGA", "title": "Paket yang sama,\nharga berbeda.", "body": "Beranda dan halaman paket menampilkan harga yang tidak sama. Setiap harga diubah manual di tiap halaman." } },
    { "layout": "wknd-journal-recommendation", "content": { "kicker": "REKOMENDASI KAMI", "title": "Pindah ke Shopify.", "text": "Satu tempat untuk semua layanan dan harga, cepat sejak awal.", "tag": "DISARANKAN", "goalLabel": "TUJUAN ANDA", "todayLabel": "SAAT INI", "optionLabel": "DI SHOPIFY", "rows": [{ "goal": "Mudah ditemukan", "today": "Halaman lambat", "after": "Halaman cepat" }, { "goal": "Ubah harga sendiri", "today": "Diubah manual", "after": "Satu tempat" }], "closing": "Situs yang cepat, dan harga yang Anda kelola sendiri." } },
    { "layout": "wknd-journal-next-steps", "content": { "kicker": "LANGKAH BERIKUTNYA", "title": "Setelah Anda\nsetuju.", "steps": [{ "title": "Bagikan data", "body": "Akses Search Console dan daftar harga." }, { "title": "Kick-off", "body": "Sesi pertama bersama tim Anda." }, { "title": "Rencana dan sketsa", "body": "Rencana rinci dan sketsa beranda." }, { "title": "Bangun dan luncurkan", "body": "Desain, bangun, lalu luncurkan." }], "endKicker": "KOPI NUSANTARA × WEEKEND", "endTitle": "Terima kasih." } }
  ]
}
```
