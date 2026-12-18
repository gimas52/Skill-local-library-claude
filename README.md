# Skill local library for Claude Code

A single-file, offline catalog of your Claude Code skills, plugins, agents and MCP tools, plus a `/libupdate` skill that keeps it current.

- **`skills.html`**: a searchable page (no server, no build step). Each card shows what the skill does, its commands, when to use it, what it pairs with and its GitHub repo. Click a command to copy it. Switch between **RU / EN** with the toggle between the title and the search box (the choice is remembered).
- **`libupdate` skill**: finds skills, plugins, agents and MCP servers that are not in the catalog yet and writes bilingual cards for them. If your skills are not in the default folders it searches the PC and remembers where it found them.

## Install

Requires [Node.js](https://nodejs.org) 18+ and Git.

**Windows (PowerShell)**

```powershell
git clone https://github.com/gimas52/Skill-local-library-claude.git
cd Skill-local-library-claude
$cfg = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { "$HOME\.claude" }
New-Item -ItemType Directory -Force "$cfg\skills" | Out-Null
Copy-Item skills\libupdate "$cfg\skills\libupdate" -Recurse
Copy-Item skills.html "$HOME\skills.html"
node "$cfg\skills\libupdate\scripts\libupdate.mjs" setup --page "$HOME\skills.html"
```

**macOS / Linux**

```bash
git clone https://github.com/gimas52/Skill-local-library-claude.git
cd Skill-local-library-claude
CFG="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
mkdir -p "$CFG/skills"
cp -r skills/libupdate "$CFG/skills/libupdate"
cp skills.html "$HOME/skills.html"
node "$CFG/skills/libupdate/scripts/libupdate.mjs" setup --page "$HOME/skills.html"
```

Then open `skills.html` in a browser. The page only contains the author's own cards; run `/libupdate` in Claude Code to add yours.

## Use

| Command | What it does |
| --- | --- |
| `/libupdate` | Scan for new skills, plugins, agents and MCP tools and add RU + EN cards to `skills.html`. |
| `node libupdate.mjs check` | Validate the page: unique ids, categories, `pairs`, and that every card has complete English text. |
| `node libupdate.mjs discover [--deep]` | Search the PC for skill and plugin folders outside the defaults. Report only; `--deep` covers every drive. |
| `node libupdate.mjs remember <folder>...` | Remember folders, so later scans include them. Also records them in the skill's own `SKILL.md`. |
| `node libupdate.mjs setup --page <file>` | Tell the scanner where `skills.html` lives. |

(`libupdate.mjs` is in `<config dir>/skills/libupdate/scripts/`.)

### Where it looks

By default: `<config dir>/skills`, `<root>/.agents/skills`, `<root>/.claude/skills`, `~/.claude/skills`, the installed plugins list and the MCP servers in the Claude config. If none of those holds a skill, the scanner runs a quick search of your home folder and the project folders Claude already knows about, and remembers the result in `libupdate.config.json` (local, git-ignored) and in the "Known locations" block of `SKILL.md`.

## Notes

- The catalog shipped here is the author's own library: some cards mention local paths or tools you may not have. Delete or replace them freely; `/libupdate` only adds, it never removes your cards.
- Card text is stored in the page itself (`S` for Russian, `EN` / `EXTRA_EN` or an inline `en:{…}` field for English), so the page works from a plain `file://` URL.
