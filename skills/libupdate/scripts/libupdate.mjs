// libupdate.mjs — library scanner.
// Modes: scan (default) | check | prune <id>...|--missing | discover [--deep] | remember <path>... | setup [--page <file>] [--root <dir>] [--config-dir <dir>]
// Reads only names, descriptions and paths. Never prints secrets. Writes only its own config and the
// "known locations" block of this skill's SKILL.md.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import vm from "node:vm"; import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CFG_FILE = path.join(SKILL_DIR, "libupdate.config.json");
const SKILL_MD = path.join(SKILL_DIR, "SKILL.md");
const fwd = p => p.replace(/\\/g, "/");
const rd = f => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const ls = d => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

const saved = rd(CFG_FILE) || {};
// <config>/skills/libupdate  ->  two levels up is the Claude config dir
const CFG = path.resolve(saved.configDir || process.env.CLAUDE_CONFIG_DIR || path.join(SKILL_DIR, "..", ".."));
const ROOT = path.resolve(saved.root || path.dirname(CFG));
const PAGE = path.resolve(saved.page || path.join(ROOT, "skills.html"));
const HOME = os.homedir();
const mode = process.argv[2] || "scan";
const args = process.argv.slice(3);

const saveCfg = patch => { Object.assign(saved, patch); fs.writeFileSync(CFG_FILE, JSON.stringify(saved, null, 2) + "\n"); };
const flag = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };

// ───────── setup: remember where the page and config live
if (mode === "setup") {
  const patch = {};
  if (flag("--page")) patch.page = path.resolve(flag("--page"));
  if (flag("--root")) patch.root = path.resolve(flag("--root"));
  if (flag("--config-dir")) patch.configDir = path.resolve(flag("--config-dir"));
  saveCfg(patch); console.log(JSON.stringify({ saved: CFG_FILE, config: saved }, null, 1)); process.exit(0);
}

// ───────── known locations: defaults + remembered
const norm = p => fwd(path.resolve(p)).toLowerCase();
const uniq = list => { const m = new Map(); for (const p of list) if (p && !m.has(norm(p))) m.set(norm(p), path.resolve(p)); return [...m.values()]; };
const DEFAULT_SKILL_DIRS = [path.join(CFG, "skills"), path.join(ROOT, ".agents/skills"), path.join(ROOT, ".claude/skills"), path.join(HOME, ".claude/skills")];
const skillDirList = () => uniq([...DEFAULT_SKILL_DIRS, ...(saved.extraSkillDirs || [])]);
const pluginDirList = () => uniq(saved.extraPluginDirs || []);

// ───────── discover: find skill containers and plugins anywhere on the PC
const SKIP = new Set(["node_modules", ".git", "windows", "program files", "program files (x86)", "programdata", "$recycle.bin",
  "system volume information", "appdata", "library", "proc", "sys", "dev", ".cache", ".npm", ".cargo", ".rustup", "venv", ".venv", "__pycache__"]);
function discover(deep) {
  const t0 = Date.now(), budget = deep ? 180000 : 25000, maxDepth = deep ? 9 : 5;
  const containers = new Map(), plugins = new Map(); let visited = 0, timedOut = false; const seen = new Set();
  const pluginsRoot = norm(path.join(CFG, "plugins"));
  const walk = (dir, depth) => {
    if (depth > maxDepth) return;
    if (Date.now() - t0 > budget) { timedOut = true; return; }
    const nk = norm(dir); if (seen.has(nk)) return; seen.add(nk);
    visited++;
    const ents = ls(dir);
    if (ents.some(e => e.isFile() && e.name === "SKILL.md")) {
      const parent = path.dirname(dir), key = norm(parent);
      if (!norm(dir).startsWith(pluginsRoot)) containers.set(key, { dir: parent, skills: (containers.get(key)?.skills || 0) + 1 });
      return;
    }
    if (ents.some(e => e.name === ".claude-plugin") && fs.existsSync(path.join(dir, ".claude-plugin", "plugin.json"))) {
      if (!norm(dir).startsWith(pluginsRoot)) plugins.set(norm(dir), dir);
      return;
    }
    for (const e of ents) if (e.isDirectory() && !e.isSymbolicLink() && !SKIP.has(e.name.toLowerCase()) && !(e.name.startsWith(".") && e.name !== ".claude" && e.name !== ".agents" && e.name !== ".claude-config")) walk(path.join(dir, e.name), depth + 1);
  };
  // 1) cheap, likely places: home, project folders Claude already knows, the parent of the config dir
  const projects = Object.keys((rd(path.join(CFG, ".claude.json")) || rd(path.join(HOME, ".claude.json")) || {}).projects || {});
  const quick = uniq([HOME, ROOT, CFG, ...projects.filter(isDir)]);
  // 2) deep: every drive (Windows) or the whole filesystem root
  const drives = process.platform === "win32" ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map(l => l + ":\\").filter(isDir) : ["/"];
  for (const r of (deep ? uniq([...quick, ...drives]) : quick)) walk(r, 0);
  // drop caches, marketplace copies, benchmarks and clones: they are not the user's own install locations
  const noisy = p => /[\\/](plugins[\\/](marketplaces|cache|synced|data)|tools[\\/]cache|bench|synced|node_modules|\.git|\$recycle\.bin)([\\/]|$)/i.test(p);
  const all = { c: [...containers.values()], p: [...plugins.values()] };
  const kept = { c: all.c.filter(x => !noisy(x.dir)), p: all.p.filter(x => !noisy(x)) };
  return { containers: kept.c, plugins: kept.p, ignored_as_cache: all.c.length - kept.c.length + all.p.length - kept.p.length, visited, seconds: Math.round((Date.now() - t0) / 1000), timed_out: timedOut, deep };
}

// ───────── remember: config + the block inside this skill's SKILL.md
function remember(skillDirs, pluginDirs, source) {
  const extraSkillDirs = uniq([...(saved.extraSkillDirs || []), ...skillDirs]).filter(p => !DEFAULT_SKILL_DIRS.some(d => norm(d) === norm(p)));
  const extraPluginDirs = uniq([...(saved.extraPluginDirs || []), ...pluginDirs]);
  saveCfg({ extraSkillDirs: extraSkillDirs.map(fwd), extraPluginDirs: extraPluginDirs.map(fwd), lastDiscovery: new Date().toISOString().slice(0, 10) });
  const B = "<!-- LIBUPDATE:LOCATIONS-BEGIN -->", E = "<!-- LIBUPDATE:LOCATIONS-END -->";
  const block = [B, "<!-- Maintained automatically by `libupdate.mjs discover|remember`. Do not edit by hand. -->",
    `Updated: ${saved.lastDiscovery} (${source})`, "",
    "Skill folders:", ...skillDirList().map(p => `- \`${fwd(p)}\`${isDir(p) ? "" : " (missing)"}`), "",
    "Plugin folders found outside the default plugin cache:", ...(pluginDirList().length ? pluginDirList().map(p => `- \`${fwd(p)}\``) : ["- none"]), E].join("\n");
  let md = fs.readFileSync(SKILL_MD, "utf8");
  const a = md.indexOf(B), b = md.indexOf(E);
  md = a >= 0 && b > a ? md.slice(0, a) + block + md.slice(b + E.length) : md.trimEnd() + "\n\n## Known locations\n\n" + block + "\n";
  fs.writeFileSync(SKILL_MD, md);
  return { skill_dirs: skillDirList().map(fwd), plugin_dirs: pluginDirList().map(fwd) };
}

if (mode === "discover") {
  const r = discover(args.includes("--deep"));
  const saveIt = args.includes("--save");   // default: report only; the agent asks the user what to remember
  const out = { ...r, containers: r.containers.map(c => ({ dir: fwd(c.dir), skills: c.skills })), plugins: r.plugins.map(fwd) };
  if (!saveIt) out.note = "Report only. Show these to the user, then run: libupdate.mjs remember <folder>... for the ones they approve (or discover --save for all).";
  if (saveIt) out.remembered = remember(r.containers.map(c => c.dir), r.plugins, r.deep ? "deep search" : "quick search");
  console.log(JSON.stringify(out, null, 1)); process.exit(0);
}
if (mode === "remember") {
  const paths = args.map(p => path.resolve(p)).filter(isDir);
  if (!paths.length) { console.error("remember: give at least one existing folder"); process.exit(2); }
  const sk = [], pl = [];
  for (const p of paths) (fs.existsSync(path.join(p, ".claude-plugin", "plugin.json")) ? pl : sk).push(p);
  console.log(JSON.stringify(remember(sk, pl, "manual"), null, 1)); process.exit(0);
}

// ───────── read the page
if (!fs.existsSync(PAGE)) { console.error(`Page not found: ${PAGE}\nRun: node libupdate.mjs setup --page <path to skills.html>`); process.exit(2); }
const html = fs.readFileSync(PAGE, "utf8");
const a = html.indexOf("const S = ["), b = html.indexOf("\n];", a);
if (a < 0 || b < 0) { console.error("Array S not found in the page"); process.exit(2); }
const S = new Function(html.slice(a, b + 3).replace("const S", "var S") + ";return S")();
const CATS = [...html.slice(html.indexOf("const CATS"), html.indexOf("const CICON")).matchAll(/^\s{2}(\w+):\s+\{name:/gm)].map(m => m[1]).filter(k => k !== "all");

if (mode === "check") {
  // run the page's own script against a stub DOM, so the merged state (EXTRA commands, EN texts) is what gets checked
  const el = () => new Proxy(function () {}, { get: (t, k) => k === "classList" ? { add() {}, remove() {}, toggle() {}, contains() { return false; } } : k === "dataset" ? {} : el(), set: () => true, apply: () => el() });
  let js = (html.match(/<script>([\s\S]*)<\/script>/) || [])[1] || "";
  js = js.replace(/\$\("#lang"\)\.onclick[\s\S]*$/, "globalThis.__S=S;");
  const ctx = { document: { querySelector: el, querySelectorAll: () => [], documentElement: {} }, localStorage: { getItem: () => "en", setItem() {} }, navigator: { language: "en" }, location: { protocol: "http:" }, fetch: () => Promise.reject(), window: {} };
  const err = [], ids = new Set(); let M = S;
  try { vm.createContext(ctx); vm.runInContext(js, ctx); M = ctx.__S || S; } catch (e) { err.push("page script failed: " + e.message); }
  const cyr = /[А-Яа-яЁё]/;
  for (const s of M) {
    if (ids.has(s.id)) err.push("duplicate id: " + s.id); ids.add(s.id);
    if (!["skill", "plugin", "tool", "agent"].includes(s.t)) err.push(s.id + ": bad type " + s.t);
    if (!CATS.includes(s.c)) err.push(s.id + ": unknown category " + s.c);
    if (!s.d || !s.best) err.push(s.id + ": empty d/best");
    if (!Array.isArray(s.cmd) || s.cmd.length < 1) err.push(s.id + ": no commands");
    for (const p of s.pairs || []) if (!M.some(x => x.id === p)) err.push(s.id + ": pairs -> unknown " + p);
    if (!s.en) { err.push(s.id + ": no English text (add an en:{d,best,cmd} field or an EN entry)"); continue; }
    if (!s.en.d || !s.en.best) err.push(s.id + ": en.d / en.best empty");
    if (!Array.isArray(s.en.cmd) || s.en.cmd.length !== s.cmd.length) err.push(s.id + `: en.cmd has ${s.en.cmd?.length} items, cmd has ${s.cmd.length}`);
    if (s.warn && !s.en.warn) err.push(s.id + ": warn has no en.warn");
    if (cyr.test([s.en.d, s.en.best, s.en.warn || "", ...(s.en.cmd || []).flat()].join(" "))) err.push(s.id + ": Cyrillic left in English text");
  }
  console.log(JSON.stringify({ entries: M.length, commands: M.reduce((n, s) => n + s.cmd.length, 0), errors: err }, null, 1));
  process.exit(err.length ? 1 : 0);
}

// ───────── scan
const known = new Set(S.map(s => s.id.toLowerCase()));
function front(file) {
  let t = ""; try { t = fs.readFileSync(file, "utf8"); } catch { return {}; }
  const m = t.match(/^---\r?\n([\s\S]*?)\r?\n---/); if (!m) return {};
  const o = {}; for (const l of m[1].split(/\r?\n/)) { const k = l.match(/^(\w[\w-]*):\s*(.*)$/); if (k) o[k[1]] = k[2].replace(/^["']|["']$/g, "").slice(0, 300); }
  return o;
}
const guess = text => {
  const t = text.toLowerCase();
  const rules = [["youtube", /youtube|yt-/], ["three", /three\.?js|webgl|glsl|gltf/], ["vercel", /vercel|next\.?js|react/], ["motion", /animat|motion|remotion|lower.third/],
    ["video", /video|ffmpeg|reel|montage|shorts|caption/], ["design", /design|ui\b|ux|frontend|landing|css/], ["memory", /memory|context|token/],
    ["browser", /browser|chrome|mcp|scrap|playwright/], ["text", /writing|prose|text|humaniz|copy/], ["agents", /agent|subagent/], ["eng", /./]];
  return rules.find(([, re]) => re.test(t))[0];
};
const found = [];
const add = (t, id, desc, where, extra = {}) => { if (id && !known.has(id.toLowerCase())) { known.add(id.toLowerCase()); found.push({ type: t, id, desc: desc || "", where: fwd(where), category_guess: guess(id + " " + desc), ...extra }); } };

const scanSkills = () => {
  const dirs = new Set(); let hit = 0;
  for (const base of skillDirList()) for (const d of ls(base)) if (d.isDirectory() || d.isSymbolicLink()) {
    const f = path.join(base, d.name, "SKILL.md"); if (!fs.existsSync(f)) continue;
    hit++; dirs.add(d.name.toLowerCase()); add("skill", front(f).name || d.name, front(f).description, f);
  }
  return { dirs, hit };
};
let { dirs: skillDirs, hit } = scanSkills();

// nothing in the default places -> look around the PC and remember what we find
let discovered = null;
if (hit === 0) {
  const r = discover(false);
  remember(r.containers.map(c => c.dir), r.plugins, "auto: default folders were empty");
  discovered = { containers: r.containers.map(c => fwd(c.dir)), plugins: r.plugins.map(fwd), seconds: r.seconds };
  ({ dirs: skillDirs } = scanSkills());
}

for (const d of ls(path.join(CFG, "agents"))) if (d.isFile() && d.name.endsWith(".md")) {
  const f = path.join(CFG, "agents", d.name); add("agent", front(f).name || d.name.replace(/\.md$/, ""), front(f).description, f);
}
const inst = rd(path.join(CFG, "plugins/installed_plugins.json"))?.plugins || {};
const sett = rd(path.join(CFG, "settings.json")) || {};
const mk = sett.extraKnownMarketplaces || {};
const names = new Set([...Object.keys(inst), ...Object.keys(sett.enabledPlugins || {})]);
for (const full of names) {
  const [name, market] = full.split("@"); const entry = (inst[full] || [])[0] || {};
  const man = entry.installPath && rd(path.join(entry.installPath, ".claude-plugin/plugin.json"));
  add("plugin", name, man?.description, entry.installPath || "(only in enabledPlugins)", { marketplace: market, version: entry.version, gh_hint: mk[market]?.source?.repo });
}
for (const p of pluginDirList()) { const man = rd(path.join(p, ".claude-plugin/plugin.json")); add("plugin", man?.name || path.basename(p), man?.description, p, { gh_hint: typeof man?.repository === "string" ? man.repository : man?.repository?.url }); }
const cj = rd(path.join(CFG, ".claude.json")) || {};
const mcp = new Set(Object.keys(cj.mcpServers || {}));
for (const p of Object.values(cj.projects || {})) for (const k of Object.keys(p.mcpServers || {})) mcp.add(k);
for (const n of mcp) add("tool", n, "MCP server", ".claude.json");
for (const d of ls(path.join(ROOT, "tools"))) if (d.isDirectory() && !["cache", "plugins", "node_modules"].includes(d.name) && !d.name.startsWith(".") && !/(^|-)(venv|data|models|downloads|tmp|temp|logs?)$/i.test(d.name))
  add("tool", d.name, "", path.join(ROOT, "tools", d.name));

// ───────── what is in the library but no longer on the PC
// Only skills and plugins are judged automatically; tools and agents cannot be proven missing, so they are just listed.
const pluginIds = new Set([...names].map(n => n.split("@")[0].toLowerCase()));
for (const p of pluginDirList()) pluginIds.add((rd(path.join(p, ".claude-plugin/plugin.json"))?.name || path.basename(p)).toLowerCase());
const agentFiles = new Set(ls(path.join(CFG, "agents")).filter(d => d.isFile() && d.name.endsWith(".md")).map(d => d.name.replace(/\.md$/, "").toLowerCase()));
const missing = [], unverified = [];
for (const s of S) {
  const id = s.id.toLowerCase();
  if (s.t === "skill" && skillDirs.size && !skillDirs.has(id)) missing.push({ id: s.id, type: s.t, why: "no folder with SKILL.md in any known skills folder" });
  else if (s.t === "plugin" && pluginIds.size && !pluginIds.has(id)) missing.push({ id: s.id, type: s.t, why: "not in installed_plugins.json, enabledPlugins or known plugin folders" });
  else if (s.t === "agent" && !agentFiles.has(id)) unverified.push(s.id);
  else if (s.t === "tool" && !mcp.has(s.id) && !isDir(path.join(ROOT, "tools", s.id))) unverified.push(s.id);
}

// ───────── prune <id>... | prune --missing : delete cards from the page
if (mode === "prune") {
  const ids = args.includes("--missing") ? missing.map(m => m.id) : args.filter(a => !a.startsWith("--"));
  const bad = ids.filter(i => !S.some(s => s.id === i));
  if (bad.length || !ids.length) { console.error(JSON.stringify({ error: ids.length ? "no such card" : "nothing to prune", ids: bad })); process.exit(2); }
  const str = (s, i) => { const q = s[i]; for (i++; i < s.length; i++) { if (s[i] === "\\") i++; else if (s[i] === q) return i + 1; } return i; };
  const val = (s, i) => {                       // end of the JS value starting at i (string, [..], {..}, or a bare token)
    if (/["'`]/.test(s[i])) return str(s, i);
    if (/[\[{(]/.test(s[i])) { let d = 0; for (; i < s.length; i++) { const c = s[i]; if (/["'`]/.test(c)) { i = str(s, i) - 1; continue; } if (/[\[{(]/.test(c)) d++; else if (/[\]})]/.test(c) && --d === 0) return i + 1; } }
    while (i < s.length && !/[,\n}\]]/.test(s[i])) i++; return i;
  };
  const tail = (s, i) => { const m = /^[ \t]*,?[ \t]*\r?\n?/.exec(s.slice(i)); return i + m[0].length; };
  const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let h = html;
  fs.copyFileSync(PAGE, PAGE + ".bak");
  for (const id of ids) {
    // 1) the card itself in S
    const a0 = h.indexOf("const S"), a1 = h.indexOf("@@LIBUPDATE:S-END");
    const m = new RegExp("^[ \\t]*\\{\\s*id:\\s*[\"']" + esc(id) + "[\"']", "m").exec(h.slice(a0, a1));
    if (m) { const st = a0 + m.index; h = h.slice(0, st) + h.slice(tail(h, val(h, st + m[0].search(/\{/)))); }
    // 2) keyed entries in maps (EXTRA, GH, EN, EXTRA_EN, WARN_EN, KW)
    const key = new RegExp("(^|[\\s,{])([\"']?)" + esc(id) + "\\2\\s*:\\s*", "gm");
    for (let k; (k = key.exec(h));) {
      const st = k.index + k[1].length, vs = k.index + k[0].length;
      if (h.slice(st).startsWith("id:")) continue;
      h = h.slice(0, st) + h.slice(tail(h, val(h, vs))); key.lastIndex = Math.max(0, st - 1);
    }
    // 3) mentions in other cards' pairs
    h = h.replace(/pairs:\s*\[([^\]]*)\]/g, (all, inner) => "pairs:[" + inner.split(",").map(x => x.trim()).filter(x => x && x.replace(/["']/g, "") !== id).join(",") + "]");
    // 4) one-line overrides such as  const x = S.find(s=>s.id==="ID"); ...
    h = h.split("\n").filter(l => !new RegExp("s\\.id\\s*===?\\s*[\"']" + esc(id) + "[\"']").test(l)).join("\n");
  }
  fs.writeFileSync(PAGE, h);
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "check"], { encoding: "utf8" });
  if (r.status !== 0) { fs.copyFileSync(PAGE + ".bak", PAGE); console.error("check failed after prune - page restored from backup\n" + r.stdout); process.exit(1); }
  console.log(JSON.stringify({ removed: ids, check: JSON.parse(r.stdout), backup: fwd(PAGE + ".bak") }, null, 1));
  process.exit(0);
}

console.log(JSON.stringify({ page: fwd(PAGE), library_entries: S.length, categories: CATS, skill_folders: skillDirList().map(fwd), discovered, new_items: found, missing_from_pc: missing, cannot_verify: unverified }, null, 1));
