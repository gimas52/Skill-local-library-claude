---
name: libupdate
description: Update the skills library page (skills.html) - find new skills, plugins, agents and MCP tools and create bilingual (RU/EN) cards for them in the right category. If skills or plugins are not in the default folders, search the PC and remember where they are. Run with /libupdate. Use when the user says "/libupdate", "update the skills library", "find my skills", "обнови библиотеку", "добавь новые скиллы в skills.html", "проверь новые плагины", "найди скиллы на компьютере".
---

# /libupdate: keep the skills library current

`skills.html` is a catalog of skills, plugins, tools and agents with a RU/EN switch. The job: find what is not in the catalog yet and add cards for it, in both languages.

Rules: only `skills.html` (plus its `.bak` backup), this skill's `libupdate.config.json` and the "Known locations" block below are ever changed. Do not download anything to drive C: unless the user says so. Never rewrite existing cards, and delete a card only after the user confirms (see step 5).

To hand-edit the library (change a card, add a category, rename, translate) read `LIBRARY-GUIDE.md` next to this file first; it describes the whole page structure.

Scanner: `node <this skill>/scripts/libupdate.mjs <mode>` (the path to the script is relative to this SKILL.md).

## Steps

1. **Scan** (read-only; no secrets are printed): `node scripts/libupdate.mjs`
   JSON: `new_items` (type, id, desc, where, category_guess, gh_hint), `missing_from_pc`, `cannot_verify`, `categories`, `skill_folders` (every folder that was searched), `discovered` (set only if the default folders were empty and a search ran).
   If it says the page is not found: `node scripts/libupdate.mjs setup --page <path to skills.html>` once, then scan again.
2. **Nothing found in the default folders?** The scanner searches the PC by itself (home, the project folders Claude knows, the config parent) and remembers the result. For a wider search or when the user says their skills live somewhere else, see "Finding skills elsewhere" below.
3. If `new_items` and `missing_from_pc` are both empty: say "Library is current, N cards" and stop.
4. **For every new item** read its `SKILL.md` (or `README`; for a plugin `.claude-plugin/plugin.json` and the `skills/`, `commands/` folders) and write the card. Never invent: description and commands come from what you read.
5. **Remove dead cards.** `missing_from_pc` lists cards whose skill or plugin is no longer found (`id`, `type`, `why`). Show the list to the user and ask which to delete; a plugin may be built into Claude or enabled elsewhere, so it is a candidate, not a verdict. After a yes: `node scripts/libupdate.mjs prune <id> [<id>...]` (or `prune --missing` for the whole list). It deletes the card with its English text, keywords, command extras, GitHub link, warning and mentions in other cards' `pairs`, runs `check`, and restores the page from `skills.html.bak` if anything fails. `cannot_verify` (tools and agents) is only informational: those cannot be proven missing, so delete one only if the user asks.
6. **Insert** each record strictly above the line `// @@LIBUPDATE:S-END` in the `S` array (Edit tool, one record per item).
7. **Verify**: `node scripts/libupdate.mjs check`. Fix every error and rerun, then scan again: `new_items` must be empty.
8. **Report** to the user: what was added (id, type, category), what was deleted, what was skipped and why, and any new locations remembered.

## Card format (every card is bilingual)

```js
{id:"name",t:"skill",c:"design",d:"One or two sentences in Russian: what it does.",
 cmd:[["/name","что делает команда"],["\"фраза-триггер\"","когда срабатывает"]],
 best:"Когда применять.",pairs:["impeccable","hallmark"],
 k:"keywords in Russian and English: synonyms, tasks, formats",
 gh:"owner/repo",
 en:{d:"One or two sentences in English.",
     cmd:[["/name","what the command does"],["\"trigger phrase\"","when it fires"]],
     best:"When to use it."}},
```

- `t`: `skill` | `plugin` | `tool` | `agent`. `c`: one of `categories` from the scan (closest fit; new categories only if the user asks).
- `cmd`: 5-12 pairs; real commands first (`/name`, subcommands from SKILL.md), then trigger phrases from `description`. For an MCP tool: its tool names.
- `en` is required: `en.cmd` must have exactly as many pairs as `cmd`, in the same order; trigger phrases are translated, code and commands stay as they are. If the card has `warn`, add `en.warn`. No Cyrillic may remain in `en`. `check` enforces all of this.
- `k`: 8-15 words (RU + EN synonyms). `pairs`: 2-4 existing ids only. `gh`: only when the repository is known for certain (`gh_hint`, a repository field in a manifest, `.git/config`).
- Needs keys or an unconnected service: add `warn:"…"`. Escape `"` as `\"` and `\` as `\\` inside strings.

## Finding skills elsewhere

When skills or plugins are not in the default folders (the scan finds nothing, or the user says they installed them somewhere else):

1. `node scripts/libupdate.mjs discover` - quick search (home, known project folders). Add `--deep` to search every drive (up to 3 minutes; skips caches, `node_modules`, `.git`, Windows and Program Files).
2. It only reports. Show the user the folders it found (`containers` = folders that hold skill folders, `plugins` = plugin roots) and which ones look like their own installs. Copies bundled inside other projects are usually not wanted.
3. Remember the approved ones: `node scripts/libupdate.mjs remember <folder> [<folder>...]` (or `discover --save` for everything it found). This writes `libupdate.config.json` and updates the "Known locations" block of this file, so later scans look there automatically.
4. Scan again and add cards for the new items as usual.

## If something goes wrong

- `check` fails on someone else's card: do not fix it silently; name the card to the user.
- A plugin brings many skills: one card per plugin (`t:"plugin"`), the skills listed in `cmd`.
- Unclear category: show the options and ask.

## Known locations

<!-- LIBUPDATE:LOCATIONS-BEGIN -->
<!-- Maintained automatically by `libupdate.mjs discover|remember`. Do not edit by hand. -->
Updated: never (defaults only)

Skill folders:
- defaults: `<config dir>/skills`, `<root>/.agents/skills`, `<root>/.claude/skills`, `~/.claude/skills`

Plugin folders found outside the default plugin cache:
- none
<!-- LIBUPDATE:LOCATIONS-END -->
