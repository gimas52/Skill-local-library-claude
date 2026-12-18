# LIBRARY-GUIDE: how to edit the skills library by hand

Read this first when the user asks to change `skills.html` (edit or delete a card, add a category, fix a translation, rename, change the look). It saves the user from re-explaining the page. For automatic updates use `/libupdate` (see `SKILL.md`).

## What the page is

`skills.html` is one static file: HTML + CSS + one `<script>`. No build step, no server. It lists skills, plugins, tools and agents as cards, grouped in categories, with search and an RU/EN switch (between the title and the search bar). The page file sits in the project root (see `page` in the scan output; the location is stored in `libupdate.config.json`).

## Where things live in the script

| What | Where in `skills.html` | Notes |
|---|---|---|
| Categories | `const CATS = {...}` | key → `{name (RU), en (EN), col (colour), ic (SVG paths), kw (search words)}`. The key is what a card's `c` refers to. |
| Cards | `const S = [...]` | one object per card. New cards go **above** the line `// @@LIBUPDATE:S-END`. |
| Extra commands | `const EXTRA = {...}` | `"id": ["cmd\|description", ...]`, merged into the card's `cmd` at load (duplicates are dropped). |
| GitHub links | `const GH = {...}` | `id: "owner/repo"`; shows the repo button. |
| English text | `const EN = {...}` | `id → {d, best, warn, c}`; `c` is the list of command descriptions (a string, or `[cmd, desc]` when a trigger phrase is translated) aligned with the card's `cmd`. A card can instead carry its own inline `en:{d,best,cmd}`. |
| English extras | `const EXTRA_EN = {...}`, `const WARN_EN = {...}` | translations of `EXTRA` lines and of warnings. |
| Search keywords | `const KW = {...}` | `id → "russian and english words"`. Ends at `// @@LIBUPDATE:KW-END`. |
| Interface texts | `const UI = {ru:{...}, en:{...}}` | titles, placeholder, counters. Any new UI string needs both languages. |
| Overrides | lines like `const cm = S.find(s=>s.id==="context-mode"); ...` | one-off changes applied after load (e.g. a warning). |

The language is stored in `localStorage` (`lang`); the default follows the browser language.

## Card fields

`id` (unique, = folder or plugin name), `t` (`skill` \| `plugin` \| `tool` \| `agent`), `c` (a key of `CATS`), `d` (RU description), `cmd` (`[[command, RU description], ...]`), `best` (RU "when to use"), `pairs` (ids of related cards, must exist), `k` (keywords), `gh` (`owner/repo`), `warn` (RU warning, e.g. needs a key), and the English text `en:{d, best, warn?, cmd}`.

Rules `check` enforces: unique ids, valid `t` and `c`, non-empty `d`/`best`, at least one command, `pairs` pointing to real cards, an English version of every card with `en.cmd` the same length as `cmd`, `en.warn` wherever `warn` exists, no Cyrillic in English text.

## Common edits

- **Change a card's text**: edit its `d`/`best`/`cmd` and its English twin (`en` inside the card, or the `EN` entry). Keep both languages in step.
- **Add a card**: insert above `// @@LIBUPDATE:S-END`, bilingual. `/libupdate` does this for newly found items.
- **Delete a card**: `node scripts/libupdate.mjs prune <id> [<id>...]` from the skill folder. It removes the card and every trace of it (EN, KW, EXTRA, GH, warnings, `pairs` in other cards), runs `check`, and restores the page from `skills.html.bak` on failure. Do not delete by hand; there are about ten places.
- **Move a card to another category**: change its `c`.
- **Rename an id**: change `id` and the same key in `EN`, `KW`, `EXTRA`, `EXTRA_EN`, `WARN_EN`, `GH`, plus every `pairs` that mentions it.
- **New category**: add an entry to `CATS` (RU name, EN name, colour, SVG icon paths on a 24x24 grid, search words `kw`); then it is usable as `c`. The scanner reads categories from `CATS`, so nothing else changes.
- **New UI language or string**: add the key to both `UI.ru` and `UI.en`.

## After any edit

1. `node scripts/libupdate.mjs check` → `errors` must be `[]`.
2. Open the page in a browser, click RU/EN, open a changed card.
3. Do not leave the page half-edited: if `check` cannot be fixed, restore from `skills.html.bak` (made by `prune`) or from git.

## Scanner commands (run from the skill folder: `node scripts/libupdate.mjs <mode>`)

| Mode | What it does |
|---|---|
| *(none)* / `scan` | read-only: `new_items`, `missing_from_pc`, `cannot_verify`, the folders searched |
| `check` | validates the page as it looks after loading (both languages) |
| `prune <id>... \| --missing` | deletes cards (after the user confirms) |
| `discover [--deep] [--save]` | searches the PC for skills and plugins outside the default folders |
| `remember <folder>...` | stores locations in `libupdate.config.json` and the "Known locations" block of `SKILL.md` |
| `setup --page <file> [--root <dir>] [--config-dir <dir>]` | tells the scanner where the page and the Claude config are |

## Do not

- Do not put `libupdate.config.json` in git: it holds personal paths (it is in `.gitignore`).
- Do not delete cards on the scanner's word alone: `missing_from_pc` can include plugins built into Claude or enabled in another profile. Ask first.
- Do not change the `@@LIBUPDATE:` markers; the scanner and the skill insert text relative to them.
- Do not download anything to drive C: (project rule of this workspace).
