#!/usr/bin/env node
// EdithOS: chat with any of your AI subscriptions, or compare them side by side.
// It drives each company's official command line tool, signed in with your subscription.
// No API keys, no extra packages. Needs Node 18 or newer. Runs only on your computer.
// AIs are listed in providers.json. Add a new one there, no code changes needed.

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");

const PORT = Number(process.env.PORT) || 4321;
const HOST = "127.0.0.1"; // only reachable from your own computer
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS) || 5 * 60 * 1000; // stop after this long with no output
const MAX_RUN_MS = Number(process.env.MAX_RUN_MS) || 30 * 60 * 1000; // and after this long in all
const IS_WIN = process.platform === "win32";
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, "public");
const CONFIG = path.join(ROOT, "providers.json");
const DATA = path.join(ROOT, "data"); // local usage log, never committed
const USAGE_LOG = path.join(DATA, "usage.jsonl");

// Empty scratch folder, used when a chat has no folder of its own,
// so the tools never run inside one of your projects by accident.
const WORKDIR = path.join(os.tmpdir(), "ai-orchestrator-workdir"); // old name kept: sessions made there stay findable
fs.mkdirSync(WORKDIR, { recursive: true });
const WORKDIR_REAL = realDir(WORKDIR);

// ---------- providers ----------

// Read fresh on every request, so edits to providers.json show up after a page refresh.
function loadProviders() {
  const list = JSON.parse(fs.readFileSync(CONFIG, "utf8")).providers || [];
  const map = {};
  for (const raw of list) {
    if (!raw.id || !raw.command || raw.enabled === false) continue;
    const p = {
      args: [], modelArgs: [], promptVia: "stdin", output: "text", models: [{ id: "", label: "Default" }],
      name: raw.id, color: "#888", login: `Install "${raw.command}" and sign in.`, ...raw,
    };
    const legacy = /^json:(.+)$/.exec(p.output); // old style: "json:field"
    if (legacy) { p.output = "json"; p.textField = p.textField || legacy[1]; }
    map[p.id] = p;
  }
  return map;
}

function publicInfo(p) {
  const { id, name, company, goodFor, color, logo, models, login, command, resumeHint, routeHints, routeTasks, routeModels, workerNote } = p;
  return {
    id, name, company, goodFor, color, logo, models, login, command, resumeHint, routeHints, routeTasks, routeModels, workerNote,
    canLean: !!p.leanArgs,
    efforts: p.effortArgs ? p.efforts || [] : [],
    access: Object.keys(p.access || {}),
    canLoadHistory: !!SESSION_HISTORY[p.sessionList],
    installed: !!findBin(command),
    canListModels: !!p.listModels,
    canResume: !!p.resumeArgs,
    canName: !!p.newSessionArgs,
    canShowLimits: !!p.usageCommand,
    canListSkills: !!p.skillsCommand,
    canListSessions: !!p.sessionList,
  };
}

// ---------- starting tools (works on Windows, macOS, Linux) ----------

const binCache = new Map();
function findBin(bin) {
  if (binCache.has(bin)) return binCache.get(bin);
  const r = spawnSync(IS_WIN ? "where" : "which", [bin], { encoding: "utf8" });
  let found = null;
  if (r.status === 0) {
    const hits = r.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    // On Windows, npm also drops an extensionless shell script next to the .cmd. Skip it.
    found = IS_WIN
      ? hits.find((h) => /\.exe$/i.test(h)) || hits.find((h) => /\.(cmd|bat)$/i.test(h)) || null
      : hits[0] || null;
  }
  if (found) binCache.set(bin, found); // don't cache misses, so installing a tool works without restart
  return found;
}

// On Windows, npm installs tools as .cmd wrappers, and starting those needs cmd.exe,
// which mangles quotes and line breaks in prompts. So read the wrapper, find the real
// script inside, and run it with Node directly.
function resolveCommand(bin) {
  if (!IS_WIN) return { cmd: bin, pre: [], shell: false };
  const full = findBin(bin);
  if (!full) return { cmd: bin, pre: [], shell: false }; // spawn will report "not installed"
  if (/\.exe$/i.test(full)) return { cmd: full, pre: [], shell: false };
  const target = shimTarget(full);
  if (target && /\.exe$/i.test(target)) return { cmd: target, pre: [], shell: false };
  if (target && /\.[cm]?js$/i.test(target)) return { cmd: process.execPath, pre: [target], shell: false };
  return { cmd: full, pre: [], shell: true }; // last resort
}

function shimTarget(cmdFile) {
  try {
    const m = fs.readFileSync(cmdFile, "utf8").match(/"%(?:~)?dp0%?\\?([^"]+?)"\s+%\*/);
    if (!m) return null;
    const target = path.join(path.dirname(cmdFile), m[1]);
    return fs.existsSync(target) ? target : null;
  } catch {
    return null;
  }
}

function winQuote(a) { // only for the last-resort cmd.exe path
  return `"${String(a).replace(/\r?\n/g, " ").replace(/(["^%!&|<>()])/g, "^$1")}"`;
}

// Stops a tool and everything it started (on Windows a plain kill leaves its child processes running).
function stopTree(child) {
  if (!child || child.exitCode !== null) return;
  if (IS_WIN && child.pid) spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true, stdio: "ignore" }).on("error", () => child.kill());
  else child.kill();
}

// onLine: called with each full line of stdout as it arrives (for live progress).
// signal: an AbortSignal; aborting stops the tool (used by the Stop button).
const secsText = (ms) => (ms >= 60000 ? `${Math.round(ms / 60000)} minutes` : `${Math.round(ms / 1000)} seconds`);
function run(command, args, { stdin = "", cwd = WORKDIR, timeout = TIMEOUT_MS, onLine, signal } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    let child;
    try {
      const c = resolveCommand(command);
      child = c.shell
        ? spawn([c.cmd, ...args].map(winQuote).join(" "), { cwd, shell: true, windowsHide: true })
        : spawn(c.cmd, [...c.pre, ...args], { cwd, windowsHide: true });
    } catch (e) {
      return resolve({ code: -1, out: "", err: e.message, ms: 0 });
    }
    let out = "", err = "", pending = "", timedOut = "", stopped = false, timer;
    // Streaming runs show they're alive with each line, so only quiet time counts; the rest get a plain limit.
    // Writing files in the folder or to stderr counts too: a long render or build prints nothing to stdout.
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => { timedOut = "quiet"; stopTree(child); }, timeout); };
    arm();
    let watcher = null;
    if (onLine) try { watcher = fs.watch(cwd, { recursive: true }, arm); watcher.on("error", () => {}); } catch {}
    const cap = onLine ? setTimeout(() => { timedOut = "max"; stopTree(child); }, Math.max(timeout, MAX_RUN_MS)) : null;
    const onAbort = () => { stopped = true; stopTree(child); };
    if (signal) { if (signal.aborted) onAbort(); else signal.addEventListener("abort", onAbort, { once: true }); }
    child.stdout.on("data", (d) => {
      out += d;
      if (!onLine) return;
      arm();
      pending += d;
      const lines = pending.split(/\r?\n/);
      pending = lines.pop();
      for (const l of lines) if (l.trim()) { try { onLine(l); } catch {} }
    });
    child.stderr.on("data", (d) => { err += d; if (onLine) arm(); });
    const done = (r) => { clearTimeout(timer); clearTimeout(cap); if (watcher) watcher.close(); if (signal) signal.removeEventListener("abort", onAbort); resolve({ ...r, timedOut, stopped, ms: Date.now() - started }); };
    child.on("error", (e) => done({ code: -1, out, err: e.message, missing: e.code === "ENOENT" }));
    child.on("close", (code) => { if (onLine && pending.trim()) { try { onLine(pending); } catch {} } done({ code, out, err }); });
    child.stdin.on("error", () => {});
    child.stdin.end(stdin);
  });
}

// ---------- live progress: turn each tool's JSON events into short steps ----------

const clip = (s, n = 160) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
function brief(input) {
  if (input == null) return "";
  if (typeof input !== "object") return clip(input);
  for (const k of ["command", "file_path", "path", "Path", "AbsolutePath", "TargetFile", "pattern", "url", "Url", "query", "Query", "description", "prompt"]) {
    if (input[k]) return clip(input[k]);
  }
  return clip(JSON.stringify(input));
}

// Each returns a step {key?, kind, text, state?} or null. kind: start, think, tool, result, text, warn.
// st is a per-run object a reader may keep notes in. Text steps carry the whole text so far (live typing):
// a step with "delta" adds to the step with the same key, a step with "text" replaces it.
const EVENT_READERS = {
  "claude-stream": (j, st) => {
    // With --include-partial-messages Claude also sends the answer as it is written.
    if (j.type === "stream_event" && j.event) {
      const e = j.event;
      if (e.type === "message_start" && e.message) st.msg = e.message.id;
      if (e.type === "content_block_delta" && e.delta && e.delta.type === "text_delta" && e.delta.text) return { key: `t:${st.msg}:${e.index}`, kind: "text", delta: e.delta.text };
      return null;
    }
    if (j.type === "system" && j.subtype === "init") return { kind: "start", text: `Session started${j.model ? ` (${j.model})` : ""}`, session: j.session_id || "" };
    if (j.type === "assistant" && j.message && Array.isArray(j.message.content)) {
      const steps = [];
      for (const [i, c] of j.message.content.entries()) {
        if (c.type === "tool_use") steps.push({ key: c.id, kind: "tool", text: `${c.name} ${brief(c.input)}`.trim(), state: "active" });
        else if (c.type === "thinking") steps.push({ kind: "think", text: c.thinking ? clip(c.thinking, 200) : "Thinking" });
        else if (c.type === "text" && c.text.trim()) steps.push({ key: `t:${j.message.id}:${i}`, kind: "text", text: c.text });
      }
      return steps;
    }
    if (j.type === "user" && j.message && Array.isArray(j.message.content)) {
      return j.message.content.filter((c) => c.type === "tool_result").map((c) => ({ key: c.tool_use_id, kind: "tool", state: c.is_error ? "fail" : "done" }));
    }
    return null;
  },
  "codex-json": (j) => {
    if (j.type === "thread.started") return { kind: "start", text: "Session started", session: j.thread_id || "" };
    if (j.type === "turn.started") return { kind: "think", text: "Thinking" };
    const it = j.item;
    if (!it) return null;
    const live = j.type === "item.started" ? "active" : it.status === "failed" || (it.exit_code != null && it.exit_code !== 0) ? "fail" : "done";
    switch (it.type) {
      case "command_execution": return { key: it.id, kind: "tool", text: `Run ${clip(it.command, 140)}`, state: live };
      case "file_change": return { key: it.id, kind: "tool", text: `Change files ${(it.changes || []).map((c) => c.path).join(", ")}`, state: live };
      case "mcp_tool_call": return { key: it.id, kind: "tool", text: `${it.server || "tool"}.${it.tool || ""} ${brief(it.arguments)}`, state: live };
      case "web_search": return { key: it.id, kind: "tool", text: `Search ${clip(it.query)}`, state: live };
      case "reasoning": return it.text ? { kind: "think", text: clip(it.text, 200) } : null;
      case "agent_message": return it.text ? { key: it.id, kind: "text", text: it.text } : null;
      case "error": return { kind: "warn", text: clip(it.message, 200) };
      default: return null;
    }
  },
  "agy-stream": (j) => {
    if (j.event === "init") return { kind: "start", text: "Session started", session: j.conversation_id || "" };
    const s = j.step_update;
    if (!s || s.step_type === "user_input") return null;
    const state = s.state === "DONE" ? "done" : s.state === "ERROR" || s.state === "FAILED" ? "fail" : "active";
    if (s.step_type === "tool" || s.tool_name) {
      const info = s.tool_info || {};
      return { key: "s" + s.step_index, kind: "tool", text: `${s.tool_name || info.name || "tool"} ${brief(info.parameters)}`.trim(), state, detail: info.output ? clip(info.output, 120) : "" };
    }
    if (s.step_type === "agent_response") return s.text_delta ? { key: "s" + s.step_index, kind: "text", delta: s.text_delta } : null;
    return { key: "s" + s.step_index, kind: "think", text: clip(String(s.step_type).replace(/_/g, " ")), state };
  },
};

// ---------- reading tool output ----------

const getPath = (o, key) => (key ? key.split(".").reduce((v, k) => (v == null ? v : v[k]), o) : undefined);

// "json": one JSON object. "jsonl": one JSON event per line, merged in order (later lines win),
// so fields from the first event (like a skill list) and the last one (the answer) are both kept.
function parseJson(p, out) {
  const t = out.trim();
  if (p.output === "jsonl") {
    const merged = {};
    for (const line of t.split(/\r?\n/)) {
      const s = line.trim();
      if (!s.startsWith("{")) continue;
      try { Object.assign(merged, JSON.parse(s)); } catch {}
    }
    return Object.keys(merged).length ? merged : null;
  }
  try { return JSON.parse(t.slice(t.indexOf("{"))); } catch { return null; }
}

function tokens(u) {
  if (!u || typeof u !== "object") return null;
  const n = (k) => Number(u[k]) || 0;
  return { in: n("input_tokens") + n("cache_creation_input_tokens") + n("cache_read_input_tokens"), out: n("output_tokens") };
}

function toolError(p, j) {
  if (!j) return "";
  const asText = (e) => (Array.isArray(e) ? e.join("\n") : typeof e === "string" ? e : e ? JSON.stringify(e) : "");
  const e = asText(getPath(j, p.errorField || "error"));
  if (p.errorFlag && getPath(j, p.errorFlag)) return e || asText(getPath(j, p.textField)) || "The tool reported an error.";
  return p.errorFlag ? "" : e; // with an error flag, the error field only counts when the flag is set
}

function parseOutput(p, out) {
  if (p.output === "text") return { text: out.trim() };
  const j = parseJson(p, out);
  if (!j) return { text: out.trim() };
  const err = toolError(p, j);
  if (err) throw new Error(err);
  const text = getPath(j, p.textField);
  return {
    text: typeof text === "string" ? text.trim() : "",
    session: (p.sessionField && String(getPath(j, p.sessionField) || "")) || "",
    usage: tokens(getPath(j, p.usageField)),
    skills: p.skillsField ? getPath(j, p.skillsField) : undefined,
    commands: p.commandsField ? getPath(j, p.commandsField) : undefined,
    servers: p.mcp && p.mcp.statusField ? mcpFromInit(p, j) : undefined,
    denied: p.mcp && p.mcp.deniedField ? [...new Set((getPath(j, p.mcp.deniedField) || []).map((d) => String(d.tool_name || "")).filter(Boolean))].slice(0, 20) : undefined,
  };
}

// Turns a failed run into a short message: the tool's own error lines, plus sign-in help when it looks signed out.
function explainFailure(p, r) {
  const reason = p.output === "text" ? "" : toolError(p, parseJson(p, r.out));
  const lines = (r.err || r.out).split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    .filter((l) => !/https?:\/\/\S{120,}/.test(l)) // drop long sign-in links
    .filter((l) => !l.startsWith("{")); // and raw JSON events
  const errLines = [...new Set(lines.filter((l) => /^(error|fatal)\b|not supported|not signed|sign in|log ?in|auth|not found/i.test(l)))];
  const detail = reason || (errLines.length ? errLines.slice(-4) : lines.slice(-8)).join("\n");
  const signedOut = /auth|sign ?in|log ?in|credential|unauthori[sz]ed|401/i.test(reason + "\n" + lines.join("\n"));
  return `${p.name} stopped with an error (code ${r.code}).\n${detail}` + (signedOut ? `\n\nYou may need to sign in. ${p.login}` : "");
}

// ---------- folders ----------

function realDir(dir) {
  try { return fs.realpathSync.native(dir); } catch { return path.resolve(dir); }
}

// "" means the empty scratch folder. Anything else must be a full path to a folder that exists.
function resolveFolder(input) {
  const s = String(input || "").trim().replace(/^"(.*)"$/, "$1");
  if (!s) return WORKDIR_REAL;
  const expanded = s.replace(/^~(?=$|[\\/])/, os.homedir());
  if (!path.isAbsolute(expanded)) throw new Error(`Use a full path, like ${IS_WIN ? "C:\\Users\\you\\project" : "/home/you/project"}`);
  if (!fs.existsSync(expanded) || !fs.statSync(expanded).isDirectory()) throw new Error("Folder not found: " + expanded);
  return realDir(expanded);
}

// Opens the system's own folder picker on this computer. Resolves to the chosen path, or "" when cancelled.
// The start folder goes in through an environment variable, never into the script text.
const PICK_PS = `[Console]::OutputEncoding = [Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms
$d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = 'Pick a folder'
try { $d.UseDescriptionForTitle = $true } catch {}
if ($env:PICK_START -and (Test-Path -LiteralPath $env:PICK_START)) { $d.SelectedPath = $env:PICK_START }
# An invisible owner at the mouse, so the picker opens on the screen where Browse was clicked, in front.
$o = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; FormBorderStyle = 'None'; Opacity = 0;
  StartPosition = 'Manual'; Size = New-Object System.Drawing.Size 1, 1; Location = [System.Windows.Forms.Cursor]::Position }
$o.Show(); $o.Activate()
if ($d.ShowDialog($o) -eq 'OK') { [Console]::Out.Write($d.SelectedPath) }`;
function pickFolder(start) {
  const [cmd, args] = IS_WIN ? [findBin("pwsh") ? "pwsh" : "powershell", ["-NoProfile", "-STA", "-Command", PICK_PS]]
    : process.platform === "darwin" ? ["osascript", ["-e", "POSIX path of (choose folder)"]]
    : ["zenity", ["--file-selection", "--directory"]];
  return new Promise((resolve, reject) => require("child_process").execFile(cmd, args,
    { env: { ...process.env, PICK_START: start || "" }, timeout: 600000, windowsHide: true, encoding: "utf8" },
    (e, out) => (e && e.code === "ENOENT" ? reject(new Error("No folder picker on this computer. Type the path instead.")) : resolve(String(out || "").trim()))));
}

// ---------- file changes ----------
// Before and after a chat answer the folder is snapshotted into a private git repo in data/snapshots (never the
// folder's own .git, never its index or files), so the chat can show which files the AI changed, with diffs.
// ponytail: two chats answering in the same folder at once see each other's changes; per-run copies if that matters.

const SNAP_DIR = path.join(DATA, "snapshots");
const SNAP_SKIP = ["node_modules/", ".ai-attachments/", ".venv/", "venv/", "__pycache__/", ".next/", "dist/", "build/", "target/", ".cache/"];
const TREE_ID = /^[0-9a-f]{40,64}$/;
const snapGitDir = (dir) => path.join(SNAP_DIR, require("crypto").createHash("sha1").update(dir).digest("hex").slice(0, 16));
const snapLocks = new Map();

function git(dir, args, { timeout = 20000, maxBuffer = 4e6 } = {}) {
  const pre = ["--git-dir=" + snapGitDir(dir), "--work-tree=" + dir, "--literal-pathspecs", "-c", "core.autocrlf=false", "-c", "core.quotepath=false", "-c", "core.safecrlf=false"];
  return new Promise((resolve, reject) => require("child_process").execFile("git", [...pre, ...args], { cwd: dir, timeout, maxBuffer, windowsHide: true, encoding: "utf8" }, (e, out) => (e ? reject(e) : resolve(out))));
}

// The folder as a git tree id, or null if git is missing or the folder is too big to hash in time.
function snapshot(dir) {
  const key = snapGitDir(dir);
  const job = (snapLocks.get(key) || Promise.resolve()).then(async () => {
    try {
      if (!fs.existsSync(key)) {
        fs.mkdirSync(key, { recursive: true });
        await git(dir, ["init", "-q"]);
        fs.writeFileSync(path.join(key, "info", "exclude"), SNAP_SKIP.join("\n") + "\n");
      }
      await git(dir, ["add", "-A", "--ignore-errors", "."]).catch(() => {}); // unreadable files are skipped
      return (await git(dir, ["write-tree"])).trim();
    } catch { return null; }
  });
  snapLocks.set(key, job);
  return job;
}

// Which files changed since the snapshot `before`: [{ path, status: A|M|D, add, del }] (add/del null for binary).
async function changesSince(dir, before) {
  if (!before) return null;
  const after = await snapshot(dir);
  if (!after || after === before) return null;
  try {
    const range = ["--no-renames", "-z", before, after];
    const [num, names] = await Promise.all([git(dir, ["diff", "--numstat", ...range]), git(dir, ["diff", "--name-status", ...range])]);
    const status = {};
    const n = names.split("\0");
    for (let i = 0; i + 1 < n.length; i += 2) status[n[i + 1]] = n[i];
    const files = num.split("\0").filter(Boolean).map((line) => {
      const [a, d, ...rest] = line.split("\t"), file = rest.join("\t");
      return { path: file, status: status[file] || "M", add: a === "-" ? null : Number(a), del: d === "-" ? null : Number(d) };
    });
    return files.length ? { dir, before, after, files: files.slice(0, 200), more: Math.max(0, files.length - 200) } : null;
  } catch { return null; }
}

async function changeDiff(dir, before, after, file) {
  if (!TREE_ID.test(before) || !TREE_ID.test(after) || !file) throw httpErr(400, "Bad request");
  if (!fs.existsSync(snapGitDir(dir))) throw httpErr(404, "No snapshots for this folder");
  try { return { ok: true, diff: await git(dir, ["diff", "--no-color", "--no-ext-diff", before, after, "--", file], { maxBuffer: 2e6 }) }; }
  catch (e) { return { ok: false, error: /maxBuffer/i.test(e.message) ? "This diff is too large to show." : "Can't show this diff." }; }
}

const folderInfo = (dir) => ({ ok: true, path: dir, isTemp: dir === WORKDIR_REAL, name: dir === WORKDIR_REAL ? "Empty temp folder" : path.basename(dir) || dir });

// ---------- asking ----------

const MAX_ARG_PROMPT = 30000; // the Windows command line limit is about 32,000 characters
const label = (m) => `${m.role === "user" ? "User" : m.name ? `Assistant (${m.name})` : "Assistant"}: ${m.content}`;

// The tools answer one prompt at a time. For a new session the earlier messages are sent along.
// For a resumed session only what it hasn't seen yet is sent (for example, answers from other AIs).
// maxChars: tools that take the prompt as an argument hit the command line limit,
// so the oldest messages are left out when needed.
function buildPrompt(messages, { maxChars = Infinity, resumed = false } = {}) {
  const last = messages[messages.length - 1].content;
  if (messages.length === 1) return last;
  let earlier = messages.slice(0, -1).map(label);
  const make = (cut) => (resumed
    ? "Other messages in this chat since your last reply"
    : "This is an ongoing conversation. Earlier messages") +
    `${cut ? " (the oldest ones are left out)" : ""}:\n\n${earlier.join("\n\n")}\n\nReply to the user's latest message:\n\n${last}`;
  let cut = false;
  while (earlier.length && make(cut).length > maxChars) { earlier.shift(); cut = true; }
  return earlier.length ? make(cut) : last;
}

async function ask(p, model, messages, { session = "", cwd = WORKDIR_REAL, name = "", effort = "", access = "standard", mcpAllow = [], mcpOff = [], extraArgs = [], onStep, signal } = {}) {
  const resumed = !!(session && p.resumeArgs);
  const viaArg = p.promptVia !== "stdin";
  const prompt = buildPrompt(messages, { maxChars: viaArg ? MAX_ARG_PROMPT : Infinity, resumed });
  if (viaArg && prompt.length > MAX_ARG_PROMPT) {
    return { ok: false, ms: 0, error: `This message is too long for ${p.name} (${prompt.length.toLocaleString("en-US")} characters, the limit is ${MAX_ARG_PROMPT.toLocaleString("en-US")}). Make it shorter or pick another AI.` };
  }
  const fill = (a) => a.replace("{model}", () => model).replace("{prompt}", () => prompt)
    .replace("{session}", () => session).replace("{name}", () => name).replace("{effort}", () => effort);
  const base = resumed ? p.resumeArgs : [...p.args, ...(name && p.newSessionArgs ? p.newSessionArgs : [])];
  const useEffort = effort && p.effortArgs && (p.efforts || []).includes(effort);
  // Access: "standard" (the tool's own permission rules), "edit" (may change files) or "full" (no permission checks).
  const accessArgs = (p.access && (p.access[access] || p.access.standard)) || [];
  const args = [...base.map(fill), ...(model ? p.modelArgs.map(fill) : []), ...(useEffort ? p.effortArgs.map(fill) : []), ...accessArgs, ...extraArgs];
  // Connectors this chat allows (they'd ask first, which is a refusal here) or turns off.
  const allow = mcpIds(mcpAllow), off = mcpIds(mcpOff);
  if (p.mcp && p.mcp.allowArgs && allow.length) args.push(...p.mcp.allowArgs.map((a) => a.replace("{tools}", () => allow.map((id) => `mcp__${id}`).join(","))));
  if (p.mcp && p.mcp.allowEach) for (const n of allow) args.push(...p.mcp.allowEach.map((a) => a.replace("{name}", () => n)));
  // agy takes permission rules for one session. allowOnly leaves out tools that can cost money (Blender's generators).
  if (p.mcp && p.mcp.allowRule && allow.length) args.push("--settings", JSON.stringify({ permissions: { allow: allow.flatMap((n) => ((p.mcp.allowOnly || {})[n] || ["*"]).map((t) => p.mcp.allowRule.replace("{name}", () => n).replace("{tool}", () => t))) } }));
  if (p.mcp && p.mcp.offArgs) for (const n of off) args.push(...p.mcp.offArgs.map((a) => a.replace("{name}", () => n)));
  const reader = onStep && EVENT_READERS[p.events];
  const st = {};
  const onLine = reader ? (line) => {
    if (!line.startsWith("{")) return;
    let j; try { j = JSON.parse(line); } catch { return; }
    const step = reader(j, st);
    for (const s of [].concat(step || [])) onStep(s);
  } : undefined;
  const r = await run(p.command, args, { stdin: viaArg ? "" : prompt, cwd, onLine, signal });
  if (r.stopped) return { ok: false, stopped: true, ms: r.ms, error: "Stopped.", session: resumed ? session : "" };
  if (r.missing) return { ok: false, ms: r.ms, error: `"${p.command}" is not installed or not on your PATH.\n${p.login}` };
  if (r.timedOut) return { ok: false, ms: r.ms, error: r.timedOut === "max"
    ? `Stopped after ${Math.round(MAX_RUN_MS / 60000)} minutes, the longest one answer may take. Ask for a smaller piece, or raise MAX_RUN_MS.`
    : `${p.name} went quiet for ${secsText(TIMEOUT_MS)} (no output and no file changes in its folder), so it was stopped. Try again, or raise TIMEOUT_MS for slow tasks.` };
  if (r.code !== 0) {
    const error = explainFailure(p, r);
    return { ok: false, ms: r.ms, error, sessionLost: resumed && /session|conversation|thread|not found|no such|unknown id/i.test(error) };
  }
  try {
    const res = parseOutput(p, r.out);
    if (res.skills) skillCache.set(p.id, { at: Date.now(), skills: res.skills, commands: res.commands || [] });
    return { ok: true, ms: r.ms, text: res.text, session: res.session || (resumed ? session : ""), usage: res.usage, ...(res.denied && res.denied.length ? { denied: res.denied } : {}) };
  } catch (e) {
    return { ok: false, ms: r.ms, error: e.message };
  }
}

// ---------- extras: models, plan limits, skills, sessions ----------

// Asks the tool for its model list, for tools that have such a command (set "listModels").
async function listModels(p) {
  const r = await run(p.command, p.listModels, { timeout: 60000 });
  if (r.code !== 0) return { ok: false, error: (r.err || r.out || "Could not list models").trim().slice(0, 500) };
  // codex debug models prints the account's catalog as JSON: keep the models its own picker lists, in its order.
  try {
    const cat = JSON.parse(r.out).models;
    if (Array.isArray(cat)) return { ok: true, models: [{ id: "", label: "Default" }, ...cat
      .filter((m) => m.slug && m.visibility === "list").sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999))
      .map((m) => ({ id: m.slug, label: m.display_name || m.slug }))] };
  } catch {}
  // Lines look like "model-id" or "model-id<tab or 2+ spaces>Label" (agy prints the second form).
  const seen = new Set();
  const models = [];
  for (const line of r.out.split(/\r?\n/)) {
    const [id, ...rest] = line.trim().split(/\t+|\s{2,}/);
    if (!id || /\s/.test(id) || !/^[\w.:\-\/]+$/.test(id) || /^(model|name|id|slug)s?:?$/i.test(id) || seen.has(id)) continue;
    seen.add(id);
    models.push({ id, label: rest.join(" ").trim() || id });
  }
  return { ok: true, models: [{ id: "", label: "Default" }, ...models] };
}

// Runs the tool's own usage command ("usageCommand"). Lines with a percentage become meter rows.
async function planLimits(p) {
  const r = await run(p.command, p.usageCommand, { timeout: 60000 });
  if (r.code !== 0) return { ok: false, error: explainFailure(p, r) };
  let text = r.out.trim();
  const m = /^json:(.+)$/.exec(p.usageOutput || "");
  if (m) { try { text = String(getPath(JSON.parse(text.slice(text.indexOf("{"))), m[1]) || ""); } catch {} }
  // Every row says how much is LEFT (percent) and when it resets.
  // agy prints a table: "Gemini Models<TAB>Weekly Limit Remaining<TAB>94%<TAB>2026-12-13T08:45:36Z".
  // Claude prints sentences: "Current week (all models): 65% used · resets Dec 8, 1am (Asia/Jakarta)".
  const rows = [], notes = [];
  for (const line of text.split(/\r?\n/)) {
    const cells = line.split(/\t+/).map((c) => c.trim()).filter(Boolean);
    const i = cells.findIndex((c) => /^\d+(\.\d+)?%$/.test(c));
    if (i >= 1) {
      const resets = cells[i + 1] && !/^1970-/.test(cells[i + 1]) ? cells[i + 1] : "";
      const label = cells.slice(0, i).join(" · ").replace(/\s*Remaining$/i, "");
      rows.push({ label, percent: parseFloat(cells[i]), resets });
      continue;
    }
    const u = /^(.+?):\s*(\d+(?:\.\d+)?)%\s*used(?:\s*·\s*resets\s+(.+))?$/i.exec(line.trim());
    if (u) { rows.push({ label: u[1], percent: Math.max(0, 100 - parseFloat(u[2])), resets: u[3] || "" }); continue; }
    notes.push(line);
  }
  // What's left after the limit lines, like Claude's "What's contributing to your usage?" tips.
  const rest = notes.join("\n").replace(/^You are currently using your subscription[^\n]*\n?/i, "").trim();
  return { ok: true, text: rows.length ? "" : text, notes: rows.length ? rest : "", rows, at: Date.now() };
}

// Skills come from the tool's start-up info ("skillsCommand"). Cached for 10 minutes,
// and refreshed for free whenever a chat answer carries the same info.
const skillCache = new Map();
// ---------- connectors (MCP servers each tool already has) ----------
// Listed from the tool itself; a chat can allow a server (Claude: --allowedTools mcp__<id>) or turn one off
// (Codex: -c mcp_servers.<name>.enabled=false). Statuses: on, auth (needs sign-in), off.
const mcpCache = new Map();
const mcpId = (name) => String(name).replace(/[^A-Za-z0-9_-]/g, "_");
function mcpFromInit(p, j) {
  const servers = getPath(j, p.mcp.statusField);
  if (!Array.isArray(servers)) return undefined;
  const tools = getPath(j, p.mcp.toolsField || "tools") || [];
  const list = servers.map((x) => {
    const id = mcpId(x.name);
    return { name: x.name, id, status: /^(connected|pending)$/.test(x.status) ? "on" : /auth/.test(x.status) ? "auth" : x.status === "disabled" ? "off" : "error", tools: tools.filter((t) => String(t).startsWith(`mcp__${id}__`)).length };
  });
  // A run without MCP (a title, Files only) reports none; that says nothing about what is set up.
  if (list.length) mcpCache.set(p.id, { at: Date.now(), servers: list });
  return list;
}
async function listMcp(p, fresh) {
  if (!p.mcp) return { ok: false, error: `${p.name} can't list its connectors here.` };
  const c = mcpCache.get(p.id);
  if (c && !fresh && Date.now() - c.at < 10 * 60 * 1000) return { ok: true, servers: c.servers, at: c.at };
  let servers = [];
  if (p.mcp.list === "init") {
    const r = await run(p.command, p.skillsCommand, { timeout: 90000 });
    if (r.code !== 0) return { ok: false, error: explainFailure(p, r) };
    servers = mcpFromInit(p, parseJson({ output: "jsonl" }, r.out) || {}) || [];
  } else {
    const r = await run(p.command, p.mcp.list, { timeout: 60000 });
    if (r.code !== 0) return { ok: false, error: explainFailure(p, r) };
    if (p.mcp.format === "json") {
      let arr = []; try { arr = JSON.parse(r.out.slice(r.out.indexOf("["))); } catch {}
      servers = arr.map((x) => ({ name: x.name, id: x.name, status: x.enabled === false ? "off" : /not.?logged|unauth/i.test(x.auth_status || "") ? "auth" : "on", tools: null }));
    } else {
      servers = r.out.split(/\r?\n/).filter((l) => /^\S/.test(l) && !/^no mcp|^name\b|^-+$/i.test(l.trim())).map((l) => { const name = l.trim().split(/[\s:]+/)[0]; return { name, id: name, status: /disabled/i.test(l) ? "off" : "on", tools: null }; });
    }
    mcpCache.set(p.id, { at: Date.now(), servers });
  }
  return { ok: true, servers, at: Date.now() };
}
const mcpIds = (list) => (Array.isArray(list) ? list : []).map(String).filter((x) => /^[\w.-]{1,80}$/.test(x)).slice(0, 40);

async function listSkills(p, fresh) {
  const c = skillCache.get(p.id);
  if (c && !fresh && Date.now() - c.at < 10 * 60 * 1000) return { ok: true, skills: c.skills, commands: c.commands };
  const r = await run(p.command, p.skillsCommand, { timeout: 90000 });
  if (r.code !== 0) return { ok: false, error: explainFailure(p, r) };
  const j = parseJson({ output: "jsonl" }, r.out) || {};
  const skills = getPath(j, p.skillsField || "skills") || [];
  const commands = getPath(j, p.commandsField || "slash_commands") || [];
  skillCache.set(p.id, { at: Date.now(), skills, commands });
  return { ok: true, skills, commands };
}

function readSlice(file, fromEnd, bytes) {
  const fd = fs.openSync(file, "r");
  try {
    const size = fs.fstatSync(fd).size;
    const len = Math.min(bytes, size);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, fromEnd ? size - len : 0);
    return buf.toString("utf8");
  } finally { fs.closeSync(fd); }
}

const SESSION_READERS = {
  // Claude Code keeps one .jsonl file per session in ~/.claude/projects/<folder path with symbols as "-">.
  // Only the start and end of each file are read: the name ("customTitle") or else the first message.
  "claude-projects": async (p, dir) => {
    const store = path.join(os.homedir(), ".claude", "projects", dir.replace(/[^A-Za-z0-9]/g, "-"));
    let files = [];
    try { files = fs.readdirSync(store).filter((f) => f.endsWith(".jsonl")); } catch { return { scope: "folder", sessions: [] }; }
    const list = files.map((f) => ({ f, t: fs.statSync(path.join(store, f)).mtimeMs })).sort((a, b) => b.t - a.t).slice(0, 40);
    const sessions = list.map(({ f, t }) => {
      const file = path.join(store, f);
      let title = "";
      const titles = [...readSlice(file, true, 256 * 1024).matchAll(/"customTitle":"((?:[^"\\]|\\.)*)"/g)];
      if (titles.length) { try { title = JSON.parse(`"${titles[titles.length - 1][1]}"`); } catch {} }
      if (!title) {
        for (const line of readSlice(file, false, 128 * 1024).split("\n")) {
          if (!line.includes('"type":"user"')) continue;
          try {
            const c = JSON.parse(line).message.content;
            const t2 = (typeof c === "string" ? c : (c.find((x) => x.type === "text") || {}).text || "").trim();
            if (t2 && !t2.startsWith("<")) { title = t2.slice(0, 80); break; }
          } catch {}
        }
      }
      return { id: f.slice(0, -6), title: title || "(untitled)", updated: t };
    });
    return { scope: "folder", sessions };
  },
  // agy lists its saved conversations with "agy conversations list" (all folders).
  "agy-conversations": async (p) => {
    const r = await run(p.command, ["conversations", "list"], { timeout: 60000 });
    if (r.code !== 0) throw new Error(explainFailure(p, r));
    const sessions = [];
    for (const line of r.out.split(/\r?\n/)) {
      const cells = line.trim().split(/\s{2,}/);
      if (!/^[0-9a-f-]{36}$/i.test(cells[0] || "")) continue;
      const updated = Date.parse((cells[2] || "").replace(" ", "T"));
      sessions.push({ id: cells[0], title: cells[4] || "(untitled)", updated: isNaN(updated) ? 0 : updated });
    }
    return { scope: "all", sessions };
  },
  // Codex keeps an index of named sessions in ~/.codex/session_index.jsonl (all folders).
  "codex-index": async () => {
    let lines = [];
    try { lines = fs.readFileSync(path.join(os.homedir(), ".codex", "session_index.jsonl"), "utf8").split("\n"); } catch {}
    const byId = new Map();
    for (const l of lines) { try { const j = JSON.parse(l); if (j.id) byId.set(j.id, { id: j.id, title: j.thread_name || "(untitled)", updated: Date.parse(j.updated_at) || 0 }); } catch {} }
    return { scope: "all", sessions: [...byId.values()].sort((a, b) => b.updated - a.updated).slice(0, 40) };
  },
};

// Earlier messages of an existing session, so "Continue here" can show them.
const claudeSessionFile = (dir, id) => path.join(os.homedir(), ".claude", "projects", dir.replace(/[^A-Za-z0-9]/g, "-"), id + ".jsonl");
const SESSION_HISTORY = {
  "claude-projects": (p, dir, id) => {
    const file = claudeSessionFile(dir, id);
    if (!fs.existsSync(file)) throw new Error("This session's file was not found in that folder.");
    const size = fs.statSync(file).size;
    const text = readSlice(file, true, Math.min(size, 16 * 1024 * 1024)); // the last 16 MB is plenty
    const out = [];
    for (const line of text.split("\n")) {
      if (!line.startsWith('{"') || !/"type":"(user|assistant)"/.test(line)) continue;
      let j; try { j = JSON.parse(line); } catch { continue; }
      if (j.isSidechain || j.isMeta || !j.message) continue;
      const c = j.message.content;
      const t = (typeof c === "string" ? c : (Array.isArray(c) ? c.filter((x) => x.type === "text").map((x) => x.text).join("\n") : "")).trim();
      if (!t || t.startsWith("<")) continue; // tool results and command wrappers
      const role = j.type === "assistant" ? "assistant" : "user";
      const prev = out[out.length - 1];
      if (prev && prev.role === role && role === "assistant") prev.content += "\n\n" + t; // one turn, several text blocks
      else out.push({ role, content: t });
    }
    return out.slice(-60);
  },
};

// ---------- usage log (local file, only on this computer) ----------

function logUsage(entry) {
  fs.mkdir(DATA, { recursive: true }, () => fs.appendFile(USAGE_LOG, JSON.stringify(entry) + "\n", () => {}));
}

function readUsage(days) {
  let text = "";
  try { text = fs.readFileSync(USAGE_LOG, "utf8"); } catch {}
  const since = Date.now() - days * 864e5;
  const rows = [];
  for (const l of text.split("\n")) { try { const r = JSON.parse(l); if (r.t >= since) rows.push(r); } catch {} }
  return rows.slice(-5000);
}

// ---------- saved chats ----------
// Chats live in data/app.db (SQLite, built into Node 22.5 and newer), one row per chat with its messages as JSON.
// Older Node versions keep chats in the browser, as before.

let db = null;
function chatDb() {
  if (db !== null) return db;
  try {
    const { DatabaseSync } = require("node:sqlite");
    fs.mkdirSync(DATA, { recursive: true });
    db = new DatabaseSync(path.join(DATA, "app.db"));
    db.exec(`PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS deleted_chats (id TEXT PRIMARY KEY, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, cwd TEXT NOT NULL DEFAULT '', data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS chats_at ON chats (at DESC);`);
  } catch (e) {
    console.log("  Saved chats stay in the browser: this Node version has no built-in SQLite (needs 22.5 or newer).");
    db = false;
  }
  return db;
}

// ---------- shared memory ----------
// Facts and preferences every AI can use (memory.js). With memory on, a chat's prompt carries the memories that
// matter for it, and an AI can save one by ending its answer with "[remember: ...]".
const mem = require("./memory");
let memDb = null;
function memoryDb() {
  if (memDb !== null) return memDb;
  try { memDb = mem.open(path.join(DATA, "app.db")); } catch { memDb = false; }
  return memDb;
}
const REMEMBER = /^[ \t]*\[remember:\s*(.+?)\]\s*$/gim;
function withMemory(messages, tags = []) {
  const db = memoryDb(); if (!db) return messages;
  const last = messages[messages.length - 1];
  const found = mem.forPrompt(db, last.content, { tags });
  const block = [
    "[Shared memory: notes saved by the user and by other AIs (Claude, ChatGPT, Gemini). Use them when they help, and don't mention them otherwise.]",
    ...(found.length ? found.map((m) => `- (${m.category}) ${m.content}`) : ["- Nothing saved yet."]),
    "If the user tells you something lasting that is worth remembering (a fact about them, a preference, a decision), end your answer with one line per fact: [remember: the fact in one short sentence]",
  ].join("\n");
  return [...messages.slice(0, -1), { ...last, content: `${block}\n\n---\n\n${last.content}` }];
}
// ---------- spaces ----------
// A Space is a preset for chats: instructions sent with every prompt, memory tags, AI, model, folder, access and a
// starting template. Kept in data/spaces.json; the page sends a chat's space id and the server adds the rest.
const SPACES = path.join(DATA, "spaces.json");
const cut = (v, n) => String(v == null ? "" : v).slice(0, n);
function cleanSpace(s) {
  return {
    id: /^[\w-]{1,40}$/.test(s.id || "") ? s.id : Math.random().toString(36).slice(2, 10),
    name: cut(s.name, 60).trim() || "Untitled", instructions: cut(s.instructions, 8000), template: cut(s.template, 8000),
    provider: cut(s.provider, 40), model: cut(s.model, 100), cwd: cut(s.cwd, 1000), access: ["edit", "full"].includes(s.access) ? s.access : "",
    check: cut(s.check, 500).trim(),
    memoryTags: (Array.isArray(s.memoryTags) ? s.memoryTags : []).map((t) => cut(t, 30).trim()).filter(Boolean).slice(0, 8),
  };
}
function loadSpaces() {
  try { return JSON.parse(fs.readFileSync(SPACES, "utf8")).filter((s) => s && s.id).map(cleanSpace); } catch { return []; }
}
function saveSpaces(list) {
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(SPACES, JSON.stringify(list.map(cleanSpace), null, 2));
}
function withInstructions(messages, space) {
  const last = messages[messages.length - 1];
  const block = `[Instructions for this chat (Space "${space.name}"). Follow them in every answer:]\n${space.instructions}`;
  return [...messages.slice(0, -1), { ...last, content: `${block}\n\n---\n\n${last.content}` }];
}

// ---------- diffs to review ----------
// A GitHub pull request (its link, via gh) or the chat folder's git changes: "" for what isn't committed yet,
// a branch name for what HEAD has that the branch doesn't. Returns the diff and a short title.
const PR_URL = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+\/?$/;
const MAX_DIFF = 2 * 1024 * 1024;
async function getDiff(target, cwd) {
  const t = String(target || "").trim();
  if (PR_URL.test(t)) {
    const [d, v] = await Promise.all([run("gh", ["pr", "diff", t], { timeout: 60000 }), run("gh", ["pr", "view", t, "--json", "title,baseRefName,headRefName"], { timeout: 60000 })]);
    if (d.missing) throw httpErr(400, "gh (GitHub CLI) is not installed. Get it from cli.github.com, then run: gh auth login");
    if (d.code !== 0) throw httpErr(400, (d.err || d.out).trim().slice(0, 300) || "gh couldn't get that pull request.");
    let info = {}; try { info = JSON.parse(v.out); } catch {}
    const num = t.match(/\/pull\/(\d+)/)[1];
    return { diff: d.out, name: `pr-${num}.diff`, title: info.title ? `PR #${num}: ${info.title} (${info.headRefName} into ${info.baseRefName})` : `PR #${num}` };
  }
  if (t && (!/^[\w./~^-]{1,100}$/.test(t) || t.startsWith("-"))) throw httpErr(400, "Give a GitHub pull request link, a branch name, or nothing for the changes not committed yet.");
  const dir = resolveFolder(cwd);
  const d = await run("git", t ? ["diff", `${t}...HEAD`] : ["diff", "HEAD"], { cwd: dir, timeout: 60000 });
  if (d.missing) throw httpErr(400, "git is not installed.");
  if (d.code !== 0) throw httpErr(400, (d.err || "git diff failed").trim().slice(0, 300));
  return { diff: d.out, name: t ? `${t.replace(/[\/.]/g, "-")}-diff.diff` : "changes.diff", title: t ? `What ${path.basename(dir)} has that ${t} doesn't` : `Changes not committed yet in ${path.basename(dir)}` };
}

// ---------- schedules ----------
// Prompts that run by themselves (schedule.js says when). Each schedule answers into its own chat, which is
// marked unread; the page checks /api/schedules and pulls that chat in.
const sched = require("./schedule");
const SCHEDULES = path.join(DATA, "schedules.json");
function cleanSchedule(s) {
  return {
    id: /^[\w-]{1,40}$/.test(s.id || "") ? s.id : Math.random().toString(36).slice(2, 10),
    name: cut(s.name, 60).trim() || "Untitled", prompt: cut(s.prompt, 8000), provider: cut(s.provider, 40), model: cut(s.model, 100),
    space: cut(s.space, 40), time: /^([01]\d|2[0-3]):[0-5]\d$/.test(s.time) ? s.time : "07:00", days: sched.DAYS[s.days] ? s.days : "daily",
    on: s.on !== false, lastRun: Number(s.lastRun) || Date.now(), lastError: cut(s.lastError, 300),
  };
}
function loadSchedules() {
  try { return JSON.parse(fs.readFileSync(SCHEDULES, "utf8")).filter((s) => s && s.id).map(cleanSchedule); } catch { return []; }
}
function saveSchedules(list) {
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(SCHEDULES, JSON.stringify(list.map(cleanSchedule), null, 2));
}
const schedRunning = new Set();
async function runSchedule(s) {
  if (schedRunning.has(s.id) || !s.prompt.trim()) return;
  schedRunning.add(s.id);
  try { return await runScheduleNow(s); } finally { schedRunning.delete(s.id); }
}
// A short title for a chat, from the AI that got its first prompt, with that AI's cheap "title" model.
// "" when it can't (no model set, limit used up): the chat keeps the start of the prompt.
async function makeTitle(providerId, prompt) {
  const p = loadProviders()[providerId], text = cut(prompt, 2000).trim();
  if (!p || !p.title || !text) return "";
  const out = await ask(p, p.title.model, [{ role: "user", content: TITLE_ASK + text, name: "" }], { extraArgs: p.title.args || [] });
  return out.ok ? cleanTitle(out.text) : "";
}

// One prompt answered into a chat the server keeps (made if new), marked unread for the page to pull in.
// history: send the chat's earlier messages too (a follow-up); a schedule sends only its prompt.
async function answerInChat({ chatId, title, provider, model = "", spaceId = "", prompt, note, history = false, titling, cwd = "" }) {
  const p = loadProviders()[provider];
  const space = loadSpaces().find((x) => x.id === spaceId);
  const chat = getChat(chatId) || { id: chatId, title, at: 0, cwd: cwd || (space ? space.cwd : ""), sessions: {}, messages: [], ...(space ? { space: space.id } : {}) };
  let out;
  try {
    if (!p) throw new Error("Unknown AI: " + provider);
    const earlier = history ? chat.messages.filter((m) => (m.role === "user" || m.role === "assistant") && !m.error)
      .map((m) => ({ role: m.role, content: String(m.content), name: m.role === "assistant" ? (loadProviders()[m.provider] || {}).name || "" : "" })) : [];
    let msgs = withMemory([...earlier, { role: "user", content: prompt, name: "" }], space ? space.memoryTags : []);
    if (space && space.instructions) msgs = withInstructions(msgs, space);
    const dir = resolveFolder(chat.cwd), opts = { cwd: dir, access: (space && space.access) || chat.access || "standard" };
    const before = space && space.check ? await snapshot(dir) : null;
    out = keepTasks(p, keepMemories(p, await checked(p, model, msgs, await ask(p, model, msgs, opts), opts, spaceId, dir, before)));
  } catch (e) { out = { ok: false, ms: 0, error: e.message }; }
  logUsage({ t: Date.now(), provider, model, effort: "", kind: "chat", ok: out.ok, ms: out.ms, in: out.usage ? out.usage.in : null, out: out.usage ? out.usage.out : null });
  chat.messages.push(...(note ? [{ role: "note", content: note }] : []), { role: "user", content: prompt },
    { role: "assistant", provider, model, effort: "", content: out.ok ? out.text || "(empty answer)" : out.error, error: !out.ok, ms: out.ms, tokens: out.usage || null, ...(out.remembered ? { remembered: out.remembered } : {}), ...(out.tasks ? { tasks: out.tasks } : {}), ...(out.check ? { check: out.check } : {}) });
  if (titling) chat.title = (await titling.catch(() => "")) || chat.title;
  chat.at = Date.now(); chat.unread = true;
  saveChat(chat);
  return { out, chat };
}
// ---------- relay: prompts from other apps ----------
// Claude Desktop (or any MCP client) asks EdithOS through mcp/edithos-server.js. The answer comes back to that app
// and also lands in an EdithOS chat, so the follow-up can go on in either place.
const { pickRoute } = require("./public/js/route.js");
// Plan limits for Auto, kept 10 minutes (each check runs the tool's usage command).
const limitMemo = {};
async function limitsFor(p) {
  const m = limitMemo[p.id];
  if (m && Date.now() - m.at < 600000) return m.r;
  const r = await planLimits(p);
  limitMemo[p.id] = { at: Date.now(), r };
  return r;
}

// Relay chats still being answered: chat id -> { ai, start }. A caller that stops waiting asks /api/relay/status.
const relayRunning = new Map();
const relayUrl = (id) => `http://localhost:${PORT}/#chat=${id}`;
function relayStatus(id) {
  const run = relayRunning.get(id);
  if (run) return { ok: true, running: true, ai: run.ai, chat: id, url: relayUrl(id), secs: Math.round((Date.now() - run.start) / 1000) };
  const chat = CHAT_ID.test(String(id || "")) && getChat(id);
  const last = chat && chat.messages.filter((m) => m.role === "assistant").pop();
  if (!last) throw httpErr(404, "No EdithOS chat with that id.");
  const p = loadProviders()[last.provider];
  return { ok: !last.error, running: false, ai: p ? p.name : last.provider, chat: id, url: relayUrl(id), text: last.error ? "" : last.content, error: last.error ? last.content : "", tasks: last.tasks || [] };
}

// The project folder another app works in, if it is one: not a system folder or the home folder itself.
function projectDir(dir) {
  const d = cut(dir, 1000).trim();
  if (!d || !path.isAbsolute(d)) return "";
  const full = path.resolve(d);
  if (full === os.homedir() || full === path.parse(full).root || /[\\/]windows([\\/]|$)|program files/i.test(full)) return "";
  try { return fs.statSync(full).isDirectory() ? full : ""; } catch { return ""; }
}

// Context another app hands over to keep, without asking any AI: it lands as a chat you can go on with.
function handOver(b) {
  const context = cut(b.context, 50000).trim();
  if (!context) throw httpErr(400, "Empty context.");
  const from = cut(b.from, 40).replace(/[^\w .-]/g, "") || "another app";
  const space = loadSpaces().find((x) => x.id === b.space || x.name.toLowerCase() === String(b.space || "").toLowerCase());
  const old = CHAT_ID.test(String(b.chat || "")) && getChat(b.chat);
  const id = old ? old.id : "relay-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const cwd = projectDir(b.cwd) || (space ? space.cwd : "");
  const chat = old || { id, title: cut(b.title, 60).trim() || `Context from ${from}`, at: 0, cwd, sessions: {}, messages: [], ...(space ? { space: space.id } : {}) };
  chat.messages.push({ role: "note", content: `Context from ${from}` }, { role: "user", content: context });
  chat.at = Date.now(); chat.unread = true;
  saveChat(chat);
  return { ok: true, chat: id, url: relayUrl(id), folder: chat.cwd };
}

async function relay(b) {
  const prompt = cut(b.prompt, 50000).trim();
  if (!prompt) throw httpErr(400, "Empty prompt.");
  const from = cut(b.from, 40).replace(/[^\w .-]/g, "") || "another app";
  const space = loadSpaces().find((x) => x.id === b.space || x.name.toLowerCase() === String(b.space || "").toLowerCase());
  const all = Object.values(loadProviders()).map(publicInfo);
  let ai = String(b.ai || "auto").toLowerCase();
  if (ai === "auto" && space && space.provider && space.provider !== "auto") ai = space.provider;
  let p, routed = "";
  if (ai === "auto") {
    const limits = {};
    await Promise.all(all.filter((x) => x.installed && x.canShowLimits).map(async (x) => { const r = await limitsFor(loadProviders()[x.id]); if (r.ok) limits[x.id] = r; }));
    const judged = await jev.judge(prompt);
    const route = pickRoute(all, limits, prompt, judged && judged.answers) || {};
    p = route.p; routed = route.model || "";
  } else p = all.find((x) => x.id === ai || x.name.toLowerCase() === ai);
  if (!p || !p.installed) throw httpErr(400, `No installed AI called "${b.ai}". Use claude, chatgpt, gemini or auto.`);
  // A chat still on its first answer isn't saved yet, so look at the running ones too.
  if (relayRunning.has(String(b.chat || ""))) throw httpErr(409, "EdithOS is still answering in that chat. Check it with get_edithos_result first.");
  const old = CHAT_ID.test(String(b.chat || "")) && getChat(b.chat);
  const chatId = old ? old.id : "relay-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  if (relayRunning.has(chatId)) throw httpErr(409, "EdithOS is still answering in that chat. Check it with get_edithos_result first.");
  const context = cut(b.context, 50000).trim();
  relayRunning.set(chatId, { ai: p.name, start: Date.now() });
  const job = answerInChat({
    chatId, title: `${prompt.replace(/\s+/g, " ").slice(0, 60)}`, provider: p.id, model: space && space.provider === p.id && space.model ? space.model : routed,
    spaceId: space ? space.id : "", prompt: context ? `${prompt}\n\n[Context from ${from}]\n${context}` : prompt,
    note: `From ${from}${space ? ` in ${space.name}` : ""}`, history: !!old, titling: old ? null : makeTitle(p.id, prompt), cwd: projectDir(b.cwd),
  }).catch((e) => console.error("Relay: " + e.message)).finally(() => relayRunning.delete(chatId));
  // Wait this long for the answer (default 50 s, at most 10 min); past that, hand back "running" and keep going.
  const wait = Math.min(Math.max(Number.isFinite(Number(b.wait)) ? Number(b.wait) : 50, 0), 600) * 1000;
  let timer;
  await Promise.race([job, new Promise((r) => { timer = setTimeout(r, wait); })]);
  clearTimeout(timer);
  return relayStatus(chatId);
}

async function runScheduleNow(s) {
  const { out } = await answerInChat({ chatId: "sch-" + s.id, title: s.name, provider: s.provider, model: s.model, spaceId: s.space, prompt: s.prompt, note: `Scheduled: ${s.name}` });
  // ponytail: whole-file rewrite of a small JSON list; move to SQLite if schedules ever run in parallel often.
  saveSchedules(loadSchedules().map((x) => (x.id === s.id ? { ...x, lastRun: Date.now(), lastError: out.ok ? "" : out.error } : x)));
  return { ok: out.ok, chat: "sch-" + s.id, error: out.ok ? "" : out.error };
}
setInterval(() => { for (const s of loadSchedules()) if (sched.isDue(s)) runSchedule(s).catch((e) => console.error("Schedule " + s.name + ": " + e.message)); }, 30000).unref();

// The board (board.js), in the same app.db as the chats. An answer's "[task: ...]" lines become cards.
const board = require("./board");
const { TITLE_ASK, cleanTitle } = require("./title.js");
const { verify, runCheck } = require("./verify.js");
const jev = require("./jev.js");
const orch = require("./orchestrate.js");

// ---------- orchestrate: runs ----------
// A run lives here, not in the page, and is saved in its chat (chat.run) after every change. orchestrate.js decides
// what happens; this part does it. chat id -> { ctl, dir, live } for the runs this server is working on.
const orchJobs = new Map();
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
// Two servers can share data/ (a second port), so a run says which one works on it.
const orchElsewhere = (id, run) => orch.ACTIVE.has(run.phase) && !orchJobs.has(id) && run.pid !== process.pid && alive(run.pid);
const orchLost = (id, run) => orch.ACTIVE.has(run.phase) && !orchJobs.has(id) && !orchElsewhere(id, run);

function orchSave(id, run) {
  const chat = getChat(id);
  if (!chat) { const j = orchJobs.get(id); if (j) j.ctl.abort(); return; } // deleted meanwhile: don't bring it back
  chat.run = run; chat.at = Math.max(Date.now(), chat.at + 1);
  if (!orch.ACTIVE.has(run.phase)) chat.unread = true;
  // The closing note is also the chat's answer, so search and export find it.
  if (["checkpoint", "done"].includes(run.phase)) chat.messages = [...chat.messages.filter((m) => m.role !== "assistant"), { role: "assistant", provider: run.brain.provider, model: run.brain.model, content: run.closing, round: 1 }];
  saveChat(chat);
}

// A provider, model and effort from the page, checked.
function orchMember(m, isWorker) {
  const p = loadProviders()[m && m.provider];
  if (!p || !findBin(p.command)) throw httpErr(400, `${p ? p.name : "That AI"} is not installed.`);
  const model = SAFE_ID.test(String(m.model || "")) ? String(m.model || "") : "", known = (p.models || []).find((x) => x.id === model && x.id);
  const effort = (p.efforts || []).includes(m.effort) ? m.effort : "";
  return { provider: p.id, model, effort, label: known && known.label.startsWith(p.name) ? known.label : p.name + (model ? ` ${known ? known.label : model}` : ""),
    lean: !!(m.lean && p.leanArgs), mcp: m.lean && p.leanArgs ? [] : mcpIds(m.mcp), ...(isWorker ? { good: cut(m.good, 300).trim() } : {}) };
}

function orchIo(id, run, job) {
  const space = loadSpaces().find((s) => s.id === run.space), { dir } = job;
  // The last steps of whoever is working, for the page.
  const onStep = (s) => {
    const old = s.key && job.live.steps.find((x) => x.key === s.key);
    if (old) { if (s.text) old.text = s.text; if (s.delta) old.text += s.delta; if (s.state) old.state = s.state; return; }
    if (s.text || s.delta) job.live.steps = [...job.live.steps, { key: s.key, kind: s.kind, text: s.text || s.delta, state: s.state || "" }].slice(-30);
  };
  const call = async (m, who, prompt, { session = "", access = "standard", small = null, memory = false } = {}) => {
    const p = loadProviders()[m.provider];
    if (!p) return { ok: false, ms: 0, error: m.label + " is no longer set up." };
    job.live = { who, start: Date.now(), steps: [] };
    let msgs = [{ role: "user", content: prompt, name: "" }];
    if (memory && run.memory) msgs = withMemory(msgs, space ? space.memoryTags : []);
    if (space && space.instructions) msgs = withInstructions(msgs, space);
    const go = (s) => ask(p, m.model, msgs, { session: s, cwd: dir, effort: m.effort, access, mcpAllow: small ? [] : m.mcp, extraArgs: small || (m.lean && p.leanArgs) || [], onStep, signal: job.ctl.signal });
    let out = await go(session);
    if (out.sessionLost) out = await go("");
    logUsage({ t: Date.now(), provider: m.provider, model: m.model, effort: m.effort, kind: "team", ok: out.ok, ms: out.ms, in: out.usage ? out.usage.in : null, out: out.usage ? out.usage.out : null });
    return memory ? keepMemories(p, out) : out;
  };
  return {
    save: () => orchSave(id, run),
    listing: () => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => !/^(\.git|\.ai-attachments|node_modules)$/.test(e.name)).slice(0, 60).map((e) => e.name + (e.isDirectory() ? "/" : "")).join("\n"); } catch { return ""; } },
    // slim: a call that needs no files or tools runs without them (about 1k tokens instead of 50k on Claude).
    // true: only when the folder is empty; "always": everything it needs is in the prompt.
    brain: async (prompt, { slim, memory } = {}) => {
      const p = loadProviders()[run.brain.provider] || {}, small = slim && p.slimArgs && (slim === "always" || !fs.readdirSync(dir).length);
      const out = await call(run.brain, "brain", prompt, { memory, session: small ? "" : run.session, small: small ? p.slimArgs : null });
      if (!small && out.session) run.session = out.session;
      return out;
    },
    worker: (w, t, prompt) => call(w, t.id, prompt, { session: t.fix ? t.session : "", access: run.access }),
    snapshot: () => snapshot(dir),
    changes: (before) => changesSince(dir, before),
    exists: (f) => fs.existsSync(path.join(dir, f)),
    check: async () => (space && space.check ? { command: space.check, ...(await runCheck(space.check, dir, { signal: job.ctl.signal })) } : null),
    diff: async (c) => {
      const all = await Promise.all(c.files.filter((f) => f.add != null).slice(0, 12).map((f) => changeDiff(dir, c.before, c.after, f.path)));
      return all.map((d) => d.diff || "").join("\n").slice(0, 8000);
    },
  };
}

// brief.md, or the next free name: a file this run didn't write is never overwritten.
function briefName(dir, mine) {
  if (mine) return mine;
  for (let n = 1; ; n++) { const f = n === 1 ? "brief.md" : `brief-${n}.md`; if (!fs.existsSync(path.join(dir, f))) return f; }
}
function writeBrief(dir, file, text, mine) {
  if (!/^[\w-]+\.md$/i.test(file)) throw httpErr(400, "Name the brief like brief.md.");
  try { fs.writeFileSync(path.join(dir, file), text + "\n", { flag: file === mine ? "w" : "wx" }); }
  catch (e) { throw e.code === "EEXIST" ? httpErr(409, `${file} is already in the folder. Pick another name.`) : e; }
  return file;
}

function orchFree(run) {
  const dir = resolveFolder(run.dir);
  if ([...orchJobs.values()].some((j) => j.dir === dir)) throw httpErr(409, "Another run is working in this folder. Wait for it or stop it first.");
  return dir;
}
function orchGo(id, run) {
  if (!orch.ACTIVE.has(run.phase)) return orchSave(id, run);
  const dir = orchFree(run);
  const job = { dir, run, ctl: new AbortController(), live: { who: "", start: Date.now(), steps: [] } };
  orchJobs.set(id, job); run.pid = process.pid;
  orchSave(id, run);
  orch.advance(run, orchIo(id, run, job)).catch((e) => console.error("Orchestrate: " + e.message)).finally(() => orchJobs.delete(id));
}

function orchStart(b) {
  const dir = resolveFolder(b.cwd);
  if (dir === WORKDIR_REAL) throw httpErr(400, "Pick a project folder first: the work is kept there.");
  if (!["edit", "full"].includes(b.access)) throw httpErr(400, "The workers must be able to write files. Set access to Can edit files or Full access.");
  const run = orch.createRun({ goal: b.goal, ask: b.ask, brain: orchMember(b.brain), workers: (Array.isArray(b.workers) ? b.workers : []).map((w) => orchMember(w, true)) });
  Object.assign(run, { dir, access: b.access, space: cut(b.space, 40), memory: b.memory !== false });
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), first = run.goal.replace(/\s+/g, " ").slice(0, 60);
  saveChat({ id, title: first, at: Date.now(), cwd: dir, team: true, access: run.access, ...(run.space ? { space: run.space } : {}), ...(run.memory ? {} : { memory: false }), sessions: {},
    messages: [{ role: "user", content: run.goal, round: 1, mode: "orchestrate" }], run });
  try { orchGo(id, run); } catch (e) { chatDb().prepare("DELETE FROM chats WHERE id = ?").run(id); throw e; }
  makeTitle(run.brain.provider, run.goal).then((t) => { const c = t && getChat(id); if (c && c.title === first) { c.title = t; c.at++; saveChat(c); } }).catch(() => {});
  return { ok: true, chat: id };
}

function orchAct(b) {
  const id = String(b.chat || ""), chat = CHAT_ID.test(id) && getChat(id);
  if (!chat || !chat.run) throw httpErr(404, "No such run.");
  const { run } = chat, job = orchJobs.get(id);
  if (orchElsewhere(id, run)) throw httpErr(409, "Another EdithOS server is working on this run.");
  if (job && b.action === "feedback") { orch.act(job.run, "feedback", b); orchSave(id, job.run); return { ok: true }; } // it waits for the current task
  if (job) { if (b.action !== "stop") throw httpErr(409, "It's still working. Stop it first."); job.ctl.abort(); return { ok: true }; }
  if (orchLost(id, run)) orch.interrupt(run);
  if (b.action !== "stop") orchFree(run);
  if (b.brain) b.brain = orchMember(b.brain);
  orch.act(run, String(b.action), b, { writeBrief: (file, text, mine) => writeBrief(resolveFolder(run.dir), file, text, mine) });
  orchGo(id, run);
  return { ok: true };
}

const orchTask = ({ session, before, ...t }) => ({ ...t, outside: orch.outside(t) });
function orchView(id) {
  const chat = CHAT_ID.test(id) && getChat(id);
  if (!chat || !chat.run) throw httpErr(404, "No such run.");
  const run = orch.up(chat.run), job = orchJobs.get(id), lost = orchLost(id, run);
  if (lost) { orch.interrupt(run); run.phase = "interrupted"; }
  const { session, pid, ...rest } = run;
  return { ok: true, title: chat.title, at: chat.at, live: job ? job.live : null, elsewhere: orchElsewhere(id, run),
    run: { ...rest, ...(run.phase === "brief" ? { briefFile: briefName(run.dir, run.briefFile) } : {}), spent: orch.spent(run), tasks: run.tasks.map(orchTask), rounds: run.rounds.map((r) => ({ ...r, tasks: r.tasks.map(orchTask) })) } };
}

// If this answer changed files and its Space has a check command, check them and let the AI fix failures.
async function checked(p, model, messages, first, opts, spaceId, dir, before) {
  const command = (loadSpaces().find((x) => x.id === spaceId) || {}).check;
  if (!command || !first.ok || !(await changesSince(dir, before))) return first;
  const fix = (prompt, soFar) => {
    // A resumed session already has the chat, so it only needs the new message.
    const resume = soFar.session && p.resumeArgs;
    const ask_ = { role: "user", content: prompt, name: "" };
    return ask(p, model, resume ? [ask_] : [...messages, { role: "assistant", content: soFar.text, name: p.name }, ask_], { ...opts, name: "", session: resume ? soFar.session : "" });
  };
  return verify({ first, command, check: () => runCheck(command, dir, { signal: opts.signal }), fix, onStep: opts.onStep });
}
let boardReady = false;
const boardDb = () => { const d = chatDb(); if (!d) throw httpErr(500, "The board needs Node 22.5 or newer (built-in SQLite)."); if (!boardReady) { board.init(d); boardReady = true; } return d; };
function keepTasks(p, out) {
  if (!out.ok || !out.text || !/\[task:/i.test(out.text)) return out;
  try { const r = board.takeTasks(boardDb(), out.text, p.id); return r.added.length ? { ...out, text: r.text, tasks: r.added } : { ...out, text: r.text }; } catch { return out; }
}

function keepMemories(p, out) {
  const db = memoryDb();
  if (!db || !out.ok || !out.text) return out;
  const saved = [];
  const text = out.text.replace(REMEMBER, (_, fact) => {
    try { saved.push(mem.save(db, { content: fact, category: "other", source: mem.SOURCES.includes(p.id) ? p.id : "other" }).content); } catch {}
    return "";
  }).trim();
  return saved.length ? { ...out, text, remembered: saved } : out;
}

// ---------- Google Workspace (the personal agent) ----------
// Your own OAuth client and sign-in, kept in data/. Gemini gets the tools through mcp/google-server.js.
// Sending email and creating events wait in google_actions until you approve them here.
const google = require("./google");
const gws = google.create(DATA);
let gQueue = null;
const googleQueue = () => { if (!gQueue) { const d = chatDb(); if (!d) throw httpErr(500, "Approvals need Node 22.5 or newer (built-in SQLite)."); gQueue = google.actions(d); } return gQueue; };
const GOOGLE_MCP = path.join(ROOT, "mcp", "google-server.js");
const page = (res, title, text) => {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'", "Cache-Control": "no-store" });
  res.end(`<!DOCTYPE html><meta charset="utf-8"><title>${title}</title><body style="font:15px/22px system-ui,sans-serif;max-width:520px;margin:15vh auto;padding:0 24px;color:#171717"><h1 style="font-size:22px;font-weight:500">${title}</h1><p style="color:#525252">${text}</p></body>`);
};
const htmlEsc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
async function agyHasGoogle() {
  const r = await run("agy", ["mcp", "list"], { timeout: 30000 });
  if (r.missing) return { agy: false, added: false };
  return { agy: true, added: /google-workspace/.test(r.out + r.err) };
}

const CHAT_ID = /^[\w-]{1,40}$/;
function cleanChat(c) {
  if (!c || !CHAT_ID.test(String(c.id)) || !Array.isArray(c.messages)) throw httpErr(400, "Bad chat.");
  const { pending, ...rest } = c; // a running answer isn't saved
  return { ...rest, title: String(c.title || "").slice(0, 200), at: Number(c.at) || Date.now(), cwd: String(c.cwd || "") };
}
function listChats(limit = 300) {
  return chatDb().prepare("SELECT data FROM chats ORDER BY at DESC LIMIT ?").all(limit).map((r) => JSON.parse(r.data));
}
function getChat(id) {
  const r = chatDb().prepare("SELECT data FROM chats WHERE id = ?").get(String(id));
  return r ? JSON.parse(r.data) : null;
}
function saveChat(c) {
  const chat = cleanChat(c);
  chatDb().prepare(`INSERT INTO chats (id, title, at, cwd, data) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET title = excluded.title, at = excluded.at, cwd = excluded.cwd, data = excluded.data`)
    .run(chat.id, chat.title, chat.at, chat.cwd, JSON.stringify(chat));
}
function importChats(list) {
  const d = chatDb();
  const has = d.prepare("SELECT 1 FROM chats WHERE id = ?");
  let n = 0;
  d.exec("BEGIN");
  try { for (const c of list) { if (!has.get(String(c && c.id))) { saveChat(c); d.prepare("DELETE FROM deleted_chats WHERE id = ?").run(String(c.id)); n++; } } d.exec("COMMIT"); }
  catch (e) { d.exec("ROLLBACK"); throw e; }
  return n;
}

// ---------- projects and files ----------
// A project is a folder on this computer that you added in the app. The app can list, read and write
// files inside project folders (and the temp folder) and nowhere else. It never deletes anything.

const PROJECTS = path.join(DATA, "projects.json");
const MAX_TEXT = 2 * 1024 * 1024;
const RAW_TYPES = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".pdf": "application/pdf",
};
// Opening these with their default app would run them, so the app only shows them in the file manager.
const RUNNABLE = /\.(exe|com|bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|hta|msi|msp|scr|lnk|url|reg|cpl|jar|appref-ms|sh|app|command)$/i;

const httpErr = (status, message) => Object.assign(new Error(message), { status });
const samePath = (a, b) => (IS_WIN ? a.toLowerCase() === b.toLowerCase() : a === b);

function loadProjects() {
  try { return JSON.parse(fs.readFileSync(PROJECTS, "utf8")).filter((p) => p && p.id && p.path); } catch { return []; }
}
function saveProjects(list) {
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(PROJECTS, JSON.stringify(list, null, 2));
}
const roots = () => [{ id: "temp", name: "Temp folder", path: WORKDIR_REAL, temp: true }, ...loadProjects()];
function rootOf(id) {
  const r = roots().find((x) => x.id === id);
  if (!r) throw httpErr(404, "Unknown project.");
  if (!fs.existsSync(r.path)) throw httpErr(404, `The folder ${r.path} is gone. Remove the project or put the folder back.`);
  return { ...r, base: realDir(r.path) };
}

// Resolve a path inside a project. Refuses anything that leaves the folder, also through links.
function inside(root, rel, { mustExist = true } = {}) {
  const base = root.base;
  const within = (p) => samePath(p, base) || (IS_WIN ? p.toLowerCase() : p).startsWith((IS_WIN ? base.toLowerCase() : base).replace(/[\\/]?$/, path.sep));
  const target = path.resolve(base, String(rel || "").replace(/^[\\/]+/, ""));
  if (!within(target)) throw httpErr(400, "That path is outside the project.");
  if (fs.existsSync(target)) {
    const real = fs.realpathSync.native(target);
    if (!within(real)) throw httpErr(400, "That path links outside the project.");
    return real;
  }
  if (mustExist) throw httpErr(404, "Not found: " + rel);
  const parent = path.dirname(target);
  if (!fs.existsSync(parent)) throw httpErr(400, "The folder for it doesn't exist.");
  const realParent = fs.realpathSync.native(parent);
  if (!within(realParent)) throw httpErr(400, "That path links outside the project.");
  return path.join(realParent, path.basename(target));
}
const relOf = (root, abs) => path.relative(root.base, abs).split(path.sep).join("/");
const checkName = (name) => {
  const n = String(name || "").trim();
  if (!n || /[<>:"|?*\x00-\x1f]/.test(n) || /(^|[\\/])\.\.?([\\/]|$)/.test(n)) throw httpErr(400, "Pick a different name. Avoid < > : \" | ? * and . or .. as names");
  return n;
};

function listDir(root, rel) {
  const dir = inside(root, rel);
  if (!fs.statSync(dir).isDirectory()) throw httpErr(400, "Not a folder.");
  const out = [];
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (d.name === ".git") continue;
    let st = null;
    try { st = fs.statSync(path.join(dir, d.name)); } catch { continue; } // broken link
    out.push({ name: d.name, dir: st.isDirectory(), size: st.isDirectory() ? 0 : st.size, mtime: st.mtimeMs });
    if (out.length >= 3000) break;
  }
  out.sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
  return { ok: true, path: relOf(root, dir), abs: dir, entries: out };
}

function readText(root, rel) {
  const file = inside(root, rel);
  const st = fs.statSync(file);
  if (st.isDirectory()) throw httpErr(400, "That is a folder.");
  const ext = path.extname(file).toLowerCase();
  const info = { ok: true, path: relOf(root, file), abs: file, size: st.size, mtime: st.mtimeMs, media: RAW_TYPES[ext] || "" };
  if (st.size > MAX_TEXT) return { ...info, tooBig: true };
  const buf = fs.readFileSync(file);
  if (buf.subarray(0, 8000).includes(0) || (info.media && ext !== ".svg")) return { ...info, binary: true };
  return { ...info, text: buf.toString("utf8") };
}

function writeText(root, { path: rel, content, mtime }) {
  if (typeof content !== "string") throw httpErr(400, "Nothing to save.");
  const file = inside(root, rel, { mustExist: false });
  if (fs.existsSync(file)) {
    const st = fs.statSync(file);
    if (st.isDirectory()) throw httpErr(400, "That is a folder.");
    // Saved over by something else (an AI, your editor) since you opened it: don't overwrite blindly.
    if (mtime && Math.abs(st.mtimeMs - Number(mtime)) > 1) throw httpErr(409, "The file changed on disk since you opened it. Reload it, or save again to overwrite.");
  }
  fs.writeFileSync(file, content);
  return { ok: true, path: relOf(root, file), mtime: fs.statSync(file).mtimeMs };
}

function createEntry(root, { path: rel, dir }) {
  checkName(path.basename(String(rel || "")));
  const target = inside(root, rel, { mustExist: false });
  if (fs.existsSync(target)) throw httpErr(409, "Something with that name is already there.");
  if (dir) fs.mkdirSync(target); else fs.writeFileSync(target, "", { flag: "wx" });
  return { ok: true, path: relOf(root, target) };
}

function renameEntry(root, { from, to }) {
  const src = inside(root, from);
  if (samePath(src, root.base)) throw httpErr(400, "Rename the project folder outside the app.");
  const name = checkName(to);
  if (/[\\/]/.test(name)) throw httpErr(400, "Give only the new name, without folders.");
  const dst = inside(root, path.join(relOf(root, path.dirname(src)), name), { mustExist: false });
  if (fs.existsSync(dst) && !samePath(src, dst)) throw httpErr(409, "Something with that name is already there.");
  fs.renameSync(src, dst);
  return { ok: true, path: relOf(root, dst) };
}

function codeExe() {
  const bin = findBin("code");
  if (!bin) return null;
  if (IS_WIN) { const exe = path.join(path.dirname(path.dirname(bin)), "Code.exe"); return fs.existsSync(exe) ? exe : null; }
  return bin;
}

// how: "reveal" (show it in the file manager), "open" (default app; folders open in the file manager), "code" (VS Code).
function openEntry(root, { path: rel, how }) {
  const target = inside(root, rel);
  const isDir = fs.statSync(target).isDirectory();
  let cmd, args, verbatim = false;
  if (how === "code") {
    cmd = codeExe();
    if (!cmd) throw httpErr(400, "VS Code isn't installed, or its \"code\" command isn't on the PATH.");
    args = [target];
  } else if (how === "open" && !isDir && RUNNABLE.test(target)) {
    throw httpErr(400, "The app doesn't run programs or scripts. Use \"Show in folder\" instead.");
  } else if (IS_WIN) {
    cmd = "explorer.exe"; verbatim = true;
    args = [how === "reveal" && !isDir ? `/select,"${target}"` : `"${target}"`];
  } else if (process.platform === "darwin") {
    cmd = "open"; args = how === "reveal" && !isDir ? ["-R", target] : [target];
  } else {
    cmd = "xdg-open"; args = [how === "reveal" && !isDir ? path.dirname(target) : target];
  }
  spawn(cmd, args, { stdio: "ignore", detached: true, windowsHide: false, windowsVerbatimArguments: verbatim }).on("error", () => {}).unref();
  return { ok: true };
}

// Which project holds this absolute path (or file:/// link)? Used to open links in answers.
function locate(input) {
  let s = String(input || "").trim();
  if (/^file:/i.test(s)) { try { s = decodeURIComponent(new URL(s).pathname); } catch { return { ok: false }; } if (IS_WIN) s = s.replace(/^\/([a-z]:)/i, "$1"); }
  if (!path.isAbsolute(s) || !fs.existsSync(s)) return { ok: false, error: "File not found." };
  const real = fs.realpathSync.native(s);
  const hits = roots().map((r) => ({ ...r, base: realDir(r.path) })).filter((r) => fs.existsSync(r.path))
    .filter((r) => { const rel = path.relative(r.base, real); return !rel.startsWith("..") && !path.isAbsolute(rel); })
    .sort((a, b) => b.base.length - a.base.length);
  if (!hits.length) return { ok: false, error: "That file is outside your projects. Add its folder as a project to open it here." };
  return { ok: true, root: hits[0].id, path: relOf(hits[0], real), dir: fs.statSync(real).isDirectory() };
}

// Images, video, audio and PDFs for the preview. Sandboxed so an SVG can't run scripts on this page's origin.
function sendRaw(req, res, root, rel) {
  const file = inside(root, rel);
  const type = RAW_TYPES[path.extname(file).toLowerCase()];
  if (!type || fs.statSync(file).isDirectory()) return send(res, 415, { ok: false, error: "No preview for this kind of file." });
  const size = fs.statSync(file).size;
  const head = { "Content-Type": type, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'", "Cache-Control": "no-cache", "Accept-Ranges": "bytes" };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : size - Number(m[2]);
    let end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    start = Math.max(0, start);
    if (start > end || start >= size) { res.writeHead(416, { "Content-Range": `bytes */${size}` }); return res.end(); }
    res.writeHead(206, { ...head, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { ...head, "Content-Length": size });
  fs.createReadStream(file).pipe(res);
}

// ---------- web server ----------

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2", ".md": "text/markdown; charset=utf-8" };

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => { data += c; if (data.length > 5e6) reject(new Error("Message too large")); });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

const SAFE_ID = /^[\w.:\-\/]*$/;

// ---------- attachments ----------
// Files you attach go into the chat's folder, under .ai-attachments, so every AI can read them there.
const MAX_ATTACH = 20 * 1024 * 1024;
function readRaw(req, max) {
  return new Promise((resolve, reject) => {
    const parts = []; let n = 0;
    req.on("data", (c) => { n += c.length; if (n > max) { reject(httpErr(413, "That file is over 20 MB.")); req.destroy(); } else parts.push(c); });
    req.on("end", () => resolve(Buffer.concat(parts)));
    req.on("error", reject);
  });
}
async function saveAttachment(req, cwd, name) {
  const dir = path.join(resolveFolder(cwd), ".ai-attachments");
  const clean = String(name || "file").replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").replace(/^[.\s]+/, "").trim().slice(0, 100) || "file";
  const data = await readRaw(req, MAX_ATTACH);
  if (!data.length) throw httpErr(400, "The file is empty.");
  fs.mkdirSync(dir, { recursive: true });
  const ext = path.extname(clean), stem = clean.slice(0, clean.length - ext.length);
  let file = path.join(dir, clean);
  for (let i = 2; fs.existsSync(file); i++) file = path.join(dir, `${stem} (${i})${ext}`);
  fs.writeFileSync(file, data, { flag: "wx" });
  return { ok: true, path: file, rel: ".ai-attachments/" + path.basename(file), size: data.length };
}

const server = http.createServer(async (req, res) => {
  // Refuse requests from other websites open in your browser.
  const origin = req.headers.origin;
  if (origin && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin)) return send(res, 403, { error: "Forbidden" });
  // And requests to another name that points at this computer (DNS rebinding).
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || "")) return send(res, 403, { error: "Forbidden" });
  const url = new URL(req.url, "http://x");
  const q = (k) => url.searchParams.get(k) || "";
  const provider = () => {
    const p = loadProviders()[q("provider")];
    if (!p) throw Object.assign(new Error("Unknown AI: " + q("provider")), { status: 400 });
    return p;
  };

  try {
    if (req.method === "GET" && url.pathname === "/api/providers") {
      return send(res, 200, Object.values(loadProviders()).map(publicInfo));
    }
    if (req.method === "GET" && url.pathname === "/api/models") {
      const p = provider();
      if (!p.listModels) return send(res, 400, { ok: false, error: "This AI has no model list command." });
      return send(res, 200, await listModels(p));
    }
    if (req.method === "GET" && url.pathname === "/api/limits") {
      const p = provider();
      if (!p.usageCommand) return send(res, 200, { ok: false, error: `${p.name} has no usage command.` });
      const r = await planLimits(p); limitMemo[p.id] = { at: Date.now(), r };
      return send(res, 200, r);
    }
    if (req.method === "GET" && url.pathname === "/api/skills") {
      const p = provider();
      if (!p.skillsCommand) return send(res, 200, { ok: false, error: `${p.name} can't list its skills here.` });
      return send(res, 200, await listSkills(p, q("fresh") === "1"));
    }
    if (req.method === "GET" && url.pathname === "/api/tools") {
      const p = provider();
      return send(res, 200, { ...(await listMcp(p, q("fresh") === "1")), signIn: (p.mcp && p.mcp.signIn) || "" });
    }
    if (url.pathname.startsWith("/api/orchestrate")) {
      if (!chatDb()) throw httpErr(400, "Orchestrate needs the database (Node 22.5 or newer).");
      if (req.method === "GET" && url.pathname === "/api/orchestrate") return send(res, 200, orchView(q("chat")));
      if (req.method === "GET" && url.pathname === "/api/orchestrate/file") {
        const chat = CHAT_ID.test(q("chat")) && getChat(q("chat"));
        if (!chat || !chat.run) throw httpErr(404, "No such run.");
        return sendRaw(req, res, { id: "run", path: chat.run.dir, base: realDir(chat.run.dir) }, q("path"));
      }
      if (req.method !== "POST") return send(res, 404, { error: "Not found" });
      if (!/^application\/json/.test(req.headers["content-type"] || "")) return send(res, 415, { ok: false, error: "Send JSON." });
      const b = JSON.parse(await readBody(req) || "{}");
      if (url.pathname === "/api/orchestrate/start") return send(res, 200, orchStart(b));
      if (url.pathname === "/api/orchestrate/act") return send(res, 200, orchAct(b));
      return send(res, 404, { error: "Not found" });
    }
    if (req.method === "POST" && url.pathname === "/api/judge") {
      if (!/^application\/json/.test(req.headers["content-type"] || "")) return send(res, 415, { ok: false, error: "Send JSON." });
      const r = await jev.judge(JSON.parse(await readBody(req) || "{}").prompt);
      return send(res, 200, r ? { ok: true, answers: r.answers } : { ok: false });
    }
    if (req.method === "POST" && url.pathname === "/api/title") {
      if (!/^application\/json/.test(req.headers["content-type"] || "")) return send(res, 415, { ok: false, error: "Send JSON." });
      const b = JSON.parse(await readBody(req) || "{}");
      return send(res, 200, { ok: true, title: await makeTitle(String(b.provider || ""), b.prompt) });
    }
    if (req.method === "GET" && url.pathname === "/api/relay/status") return send(res, 200, relayStatus(url.searchParams.get("chat")));
    if (req.method === "POST" && url.pathname === "/api/relay") {
      if (!/^application\/json/.test(req.headers["content-type"] || "")) return send(res, 415, { ok: false, error: "Send JSON." });
      const b = JSON.parse(await readBody(req) || "{}");
      return send(res, 200, b.save ? handOver(b) : await relay(b));
    }
    if (req.method === "GET" && url.pathname === "/api/chats/recent") {
      const since = Number(url.searchParams.get("since")) || 0;
      return send(res, 200, { ok: true, chats: chatDb().prepare("SELECT id, at FROM chats WHERE at > ? ORDER BY at DESC LIMIT 50").all(since).map((r) => ({ ...r })) });
    }
    if (req.method === "GET" && url.pathname === "/api/diff") {
      const r = await getDiff(url.searchParams.get("target"), url.searchParams.get("cwd") || "");
      if (!r.diff.trim()) return send(res, 200, { ok: false, error: "There are no changes to review." });
      if (r.diff.length > MAX_DIFF) return send(res, 200, { ok: false, error: "This diff is over 2 MB. Review a smaller piece." });
      return send(res, 200, { ok: true, ...r });
    }
    if (req.method === "GET" && url.pathname === "/api/board") return send(res, 200, { ok: true, cards: board.list(boardDb()) });
    if (req.method === "POST" && (url.pathname === "/api/board/save" || url.pathname === "/api/board/delete")) {
      if (!/^application\/json/.test(req.headers["content-type"] || "")) return send(res, 415, { ok: false, error: "Send JSON." });
      const b = JSON.parse(await readBody(req) || "{}");
      if (url.pathname === "/api/board/delete") { board.remove(boardDb(), b.id); return send(res, 200, { ok: true }); }
      try { return send(res, 200, { ok: true, card: board.save(boardDb(), { ...b, source: "user" }) }); } catch (e) { return send(res, 400, { ok: false, error: e.message }); }
    }
    if (req.method === "GET" && url.pathname === "/api/schedules") return send(res, 200, { ok: true, schedules: loadSchedules(), running: [...schedRunning] });
    if (req.method === "POST" && url.pathname.startsWith("/api/schedules")) {
      if (!/^application\/json/.test(req.headers["content-type"] || "")) return send(res, 415, { ok: false, error: "Send JSON." });
      const b = JSON.parse(await readBody(req) || "{}");
      if (url.pathname === "/api/schedules/run") {
        const s = loadSchedules().find((x) => x.id === b.id);
        if (!s) return send(res, 404, { ok: false, error: "No such schedule." });
        return send(res, 200, (await runSchedule(s)) || { ok: false, error: "It is already running." });
      }
      if (!Array.isArray(b.schedules) || b.schedules.length > 100) return send(res, 400, { ok: false, error: "Bad list." });
      const old = new Map(loadSchedules().map((s) => [s.id, s]));
      // The server owns when each one last ran; a new one counts from now, so it doesn't fire for a time already past.
      saveSchedules(b.schedules.map((s) => { const o = old.get(s.id); return { ...s, lastRun: o ? o.lastRun : Date.now(), lastError: o ? o.lastError : "" }; }));
      return send(res, 200, { ok: true, schedules: loadSchedules() });
    }
    if (req.method === "GET" && url.pathname === "/api/spaces") return send(res, 200, { ok: true, spaces: loadSpaces() });
    if (req.method === "POST" && url.pathname === "/api/spaces") {
      if (!/^application\/json/.test(req.headers["content-type"] || "")) return send(res, 415, { ok: false, error: "Send JSON." });
      const b = JSON.parse(await readBody(req) || "{}");
      if (!Array.isArray(b.spaces) || b.spaces.length > 100) return send(res, 400, { ok: false, error: "Bad list." });
      saveSpaces(b.spaces);
      return send(res, 200, { ok: true, spaces: loadSpaces() });
    }
    if (req.method === "POST" && url.pathname === "/api/pick-folder") {
      try { return send(res, 200, { ok: true, path: await pickFolder(JSON.parse(await readBody(req) || "{}").start) }); }
      catch (e) { return send(res, 200, { ok: false, error: e.message }); }
    }
    if (req.method === "GET" && url.pathname === "/api/folder") {
      try { return send(res, 200, folderInfo(resolveFolder(q("path")))); }
      catch (e) { return send(res, 200, { ok: false, error: e.message }); }
    }
    if (req.method === "GET" && url.pathname === "/api/sessions") {
      const p = provider();
      const reader = SESSION_READERS[p.sessionList];
      if (!reader) return send(res, 200, { ok: false, error: `${p.name} can't list its sessions here.` });
      try {
        const dir = resolveFolder(q("cwd"));
        return send(res, 200, { ok: true, folder: dir, ...(await reader(p, dir)) });
      } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
    }
    if (req.method === "GET" && url.pathname === "/api/history") {
      const p = provider();
      const reader = SESSION_HISTORY[p.sessionList];
      if (!reader) return send(res, 200, { ok: false, error: `${p.name}'s earlier messages can't be read here.` });
      if (!/^[\w-]{1,100}$/.test(q("session"))) return send(res, 400, { ok: false, error: "Bad session id" });
      try { return send(res, 200, { ok: true, messages: reader(p, resolveFolder(q("cwd")), q("session")) }); }
      catch (e) { return send(res, 200, { ok: false, error: e.message }); }
    }
    if (req.method === "GET" && url.pathname === "/api/usage") {
      const days = Math.min(Math.max(Number(q("days")) || 14, 1), 365);
      return send(res, 200, { ok: true, days, rows: readUsage(days) });
    }
    if (req.method === "GET" && url.pathname === "/api/attach/raw") {
      // Previews of attached files, only from .ai-attachments folders.
      let real;
      try { real = fs.realpathSync.native(q("path")); } catch { return send(res, 404, { ok: false, error: "File not found." }); }
      if (path.basename(path.dirname(real)) !== ".ai-attachments") return send(res, 403, { ok: false, error: "Only attached files can be previewed here." });
      return sendRaw(req, res, { base: path.dirname(real) }, path.basename(real));
    }
    if (req.method === "POST" && url.pathname === "/api/attach") {
      if (!/^application\/octet-stream/.test(req.headers["content-type"] || "")) return send(res, 415, { ok: false, error: "Send the file as application/octet-stream." });
      try { return send(res, 200, await saveAttachment(req, q("cwd"), q("name"))); }
      catch (e) { return send(res, e.status || 200, { ok: false, error: e.message }); }
    }
    if (url.pathname.startsWith("/api/google")) {
      if (req.method === "GET" && url.pathname === "/api/google") {
        let pending = 0; try { pending = googleQueue().pending(); } catch {}
        return send(res, 200, { ok: true, ...gws.status(), pending, mcp: GOOGLE_MCP, ...(q("agy") === "1" ? await agyHasGoogle() : {}) });
      }
      if (req.method === "GET" && url.pathname === "/api/google/connect") {
        try { res.writeHead(302, { Location: gws.authUrl(`http://${req.headers.host}/api/google/callback`), "Cache-Control": "no-store" }); return res.end(); }
        catch (e) { return page(res, "Can't connect yet", htmlEsc(e.message)); }
      }
      if (req.method === "GET" && url.pathname === "/api/google/callback") {
        if (q("error")) return page(res, "Google wasn't connected", `Google said: ${htmlEsc(q("error"))}. You can close this tab and try again.`);
        try { const email = await gws.finishSignIn(q("state"), q("code")); return page(res, "Google is connected", `Signed in${email ? " as " + htmlEsc(email) : ""}. You can close this tab and go back to EdithOS.`); }
        catch (e) { return page(res, "Google wasn't connected", htmlEsc(e.message)); }
      }
      if (req.method === "GET" && url.pathname === "/api/google/actions") return send(res, 200, { ok: true, actions: googleQueue().list() });
      if (req.method !== "POST" || !/^application\/json/.test(req.headers["content-type"] || "")) return send(res, 415, { ok: false, error: "Send JSON." });
      const body = JSON.parse(await readBody(req) || "{}");
      try {
        switch (url.pathname) {
          case "/api/google/client": return send(res, 200, gws.setClient(String(body.json || "")));
          case "/api/google/disconnect": await gws.disconnect(); return send(res, 200, { ok: true });
          case "/api/google/agy": {
            const r = await run("agy", ["mcp", "add", "google-workspace", process.execPath, GOOGLE_MCP], { timeout: 30000 });
            if (r.missing) return send(res, 200, { ok: false, error: "agy is not installed or not on your PATH." });
            return send(res, 200, r.code === 0 ? { ok: true } : { ok: false, error: (r.err || r.out || "agy couldn't add the server").trim().slice(0, 400) });
          }
          case "/api/google/actions/approve": {
            const Q = googleQueue(), a = Q.get(body.id);
            if (!a || !Q.claim(a.id)) return send(res, 200, { ok: false, error: "This was already approved or rejected." });
            try { const result = await gws.run(a.tool, a.args); Q.finish(a.id, "done", result); return send(res, 200, { ok: true, result }); }
            catch (e) { Q.finish(a.id, "failed", e.message); return send(res, 200, { ok: false, error: e.message }); }
          }
          case "/api/google/actions/reject": return send(res, 200, { ok: googleQueue().finish(body.id, "rejected", "Rejected by you") });
        }
      } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
      return send(res, 404, { error: "Not found" });
    }
    if (url.pathname.startsWith("/api/memory")) {
      const db = memoryDb();
      if (!db) return send(res, 200, { ok: false, error: "Shared memory needs Node 22.5 or newer (built-in SQLite)." });
      if (req.method === "GET") return send(res, 200, { ok: true, memories: q("q") ? mem.search(db, q("q"), { limit: 50 }) : mem.list(db), categories: mem.CATEGORIES, mcp: path.join(ROOT, "mcp", "memory-server.js") });
      if (req.method !== "POST" || !/^application\/json/.test(req.headers["content-type"] || "")) return send(res, 415, { ok: false, error: "Send JSON." });
      const body = JSON.parse(await readBody(req) || "{}");
      try {
        if (url.pathname === "/api/memory/save") return send(res, 200, { ok: true, memory: mem.save(db, { content: body.content, category: body.category, tags: body.tags, source: "user" }) });
        if (url.pathname === "/api/memory/delete") return send(res, 200, { ok: mem.remove(db, body.id) });
      } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
      return send(res, 404, { error: "Not found" });
    }
    if (url.pathname.startsWith("/api/chats")) {
      if (!chatDb()) return send(res, 200, { ok: false, stored: "browser" });
      if (req.method === "GET") {
        if (q("id")) return send(res, 200, { ok: true, chat: getChat(q("id")) });
        return send(res, 200, { ok: true, chats: listChats() });
      }
      if (req.method !== "POST" || !/^application\/json/.test(req.headers["content-type"] || "")) return send(res, 415, { ok: false, error: "Send JSON." });
      const body = JSON.parse(await readBody(req) || "{}");
      if (url.pathname === "/api/chats/save") {
        // The server may have written this chat since the page last pulled it (a schedule, a prompt from Claude):
        // an older copy from the page doesn't overwrite it; the page pulls the new one instead.
        // Deleted from another page or port: this page still had it, and must not bring it back.
        if (body.chat && chatDb().prepare("SELECT 1 FROM deleted_chats WHERE id = ?").get(String(body.chat.id))) return send(res, 200, { ok: true, gone: true });
        const had = body.chat && chatDb().prepare("SELECT at FROM chats WHERE id = ?").get(String(body.chat.id));
        if (had && had.at > Number(body.chat.at)) return send(res, 200, { ok: true, stale: true });
        // A run belongs to the server: the page may only change what is around it.
        const kept = had && getChat(body.chat.id);
        if (kept && kept.run) { const { title, pinned, unread } = body.chat; saveChat({ ...kept, title, pinned, unread }); return send(res, 200, { ok: true }); }
        saveChat(body.chat); return send(res, 200, { ok: true });
      }
      if (url.pathname === "/api/chats/delete") {
        const job = orchJobs.get(String(body.id)); if (job) job.ctl.abort();
        chatDb().prepare("DELETE FROM chats WHERE id = ?").run(String(body.id));
        chatDb().prepare("INSERT OR REPLACE INTO deleted_chats (id, at) VALUES (?, ?)").run(String(body.id), Date.now());
        return send(res, 200, { ok: true });
      }
      if (url.pathname === "/api/chats/import") return send(res, 200, { ok: true, added: importChats(Array.isArray(body.chats) ? body.chats : []) });
      return send(res, 404, { error: "Not found" });
    }
    if (req.method === "GET" && url.pathname === "/api/projects") {
      return send(res, 200, { ok: true, projects: roots().map((r) => ({ id: r.id, name: r.name, path: r.path, temp: !!r.temp, exists: fs.existsSync(r.path) })), canCode: !!codeExe() });
    }
    if (req.method === "GET" && url.pathname === "/api/fs/list") return send(res, 200, listDir(rootOf(q("root")), q("path")));
    if (req.method === "GET" && url.pathname === "/api/fs/read") return send(res, 200, readText(rootOf(q("root")), q("path")));
    if (req.method === "GET" && url.pathname === "/api/fs/raw") return sendRaw(req, res, rootOf(q("root")), q("path"));
    if (req.method === "GET" && url.pathname === "/api/fs/locate") return send(res, 200, locate(q("path")));
    if (url.pathname.startsWith("/api/projects") || url.pathname.startsWith("/api/fs/")) {
      if (req.method !== "POST") return send(res, 404, { error: "Not found" });
      if (!/^application\/json/.test(req.headers["content-type"] || "")) return send(res, 415, { ok: false, error: "Send JSON." });
      const body = JSON.parse(await readBody(req) || "{}");
      switch (url.pathname) {
        case "/api/projects": {
          let dir;
          try { dir = resolveFolder(body.path); } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
          if (samePath(dir, WORKDIR_REAL)) return send(res, 200, { ok: false, error: "Give the full path of a folder." });
          const list = loadProjects();
          const found = list.find((p) => samePath(realDir(p.path), dir));
          if (found) return send(res, 200, { ok: true, project: found, existed: true });
          const project = { id: Math.random().toString(36).slice(2, 10), name: String(body.name || "").trim().slice(0, 60) || path.basename(dir) || dir, path: dir };
          saveProjects([...list, project]);
          return send(res, 200, { ok: true, project });
        }
        case "/api/projects/remove":
          saveProjects(loadProjects().filter((p) => p.id !== body.id));
          return send(res, 200, { ok: true });
        case "/api/fs/write": return send(res, 200, writeText(rootOf(body.root), body));
        case "/api/fs/new": return send(res, 200, createEntry(rootOf(body.root), body));
        case "/api/fs/rename": return send(res, 200, renameEntry(rootOf(body.root), body));
        case "/api/fs/open": return send(res, 200, openEntry(rootOf(body.root), body));
      }
      return send(res, 404, { error: "Not found" });
    }
    if (req.method === "GET" && url.pathname === "/api/changes/diff") {
      return send(res, 200, await changeDiff(resolveFolder(q("dir")), q("before"), q("after"), q("path")));
    }
    if (req.method === "POST" && url.pathname === "/api/ask") {
      const body = JSON.parse(await readBody(req));
      const { model = "", messages, session = "", cwd = "", name = "", kind = "chat", effort = "", access = "standard" } = body;
      const p = loadProviders()[body.provider];
      if (!p) return send(res, 400, { ok: false, error: "Unknown AI: " + body.provider });
      if (!Array.isArray(messages) || !messages.length || !String(messages[messages.length - 1].content || "").trim()) {
        return send(res, 400, { ok: false, error: "Empty message" });
      }
      let dir;
      try { dir = resolveFolder(cwd); } catch (e) { return send(res, 200, { ok: false, ms: 0, error: e.message }); }
      let clean = messages.map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user", content: String(m.content),
        name: m.role === "assistant" && m.name ? String(m.name).slice(0, 40) : "",
      }));
      const useMemory = body.memory === true;
      const space = loadSpaces().find((s) => s.id === body.space);
      if (useMemory) clean = withMemory(clean, space ? space.memoryTags : []);
      if (space && space.instructions) clean = withInstructions(clean, space);
      const opts = {
        session: SAFE_ID.test(session) && session.length <= 100 ? session : "",
        cwd: dir,
        name: String(name).replace(/[\r\n]+/g, " ").trim().slice(0, 80),
        effort: String(effort),
        access: ["standard", "edit", "full"].includes(access) ? access : "standard",
        mcpAllow: mcpIds(body.mcpAllow), mcpOff: mcpIds(body.mcpOff),
      };
      const safeModel = SAFE_ID.test(model) ? model : "";
      const log = (out) => logUsage({ t: Date.now(), provider: p.id, model: safeModel, effort: opts.effort, kind: ["compare", "team"].includes(kind) ? kind : "chat", ok: out.ok, ms: out.ms, in: out.usage ? out.usage.in : null, out: out.usage ? out.usage.out : null });
      const before = kind === "chat" ? await snapshot(dir) : null; // to show the files this answer changed
      if (!body.stream) {
        let out = await ask(p, safeModel, clean, opts);
        out.changes = await changesSince(dir, before);
        if (useMemory) out = keepMemories(p, out);
        out = keepTasks(p, out);
        log(out);
        return send(res, 200, { ...out, cwd: dir });
      }
      // Live mode: one JSON object per line. {"type":"step",...} while the tool works, then {"type":"done",...}.
      // If the browser closes the request (the Stop button), the tool is stopped.
      res.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      const ctl = new AbortController();
      res.on("close", () => { if (!res.writableFinished) ctl.abort(); });
      const write = (o) => { if (!res.writableEnded) res.write(JSON.stringify(o) + "\n"); };
      const live = { ...opts, signal: ctl.signal, onStep: (s) => write({ type: "step", ...s }) };
      let out = await ask(p, safeModel, clean, live);
      if (kind === "chat") out = await checked(p, safeModel, clean, out, live, String(body.space || ""), dir, before);
      out.changes = await changesSince(dir, before);
      if (useMemory) out = keepMemories(p, out);
      out = keepTasks(p, out);
      log(out);
      write({ type: "done", ...out, cwd: dir });
      return res.end();
    }
    if (req.method === "GET") {
      const rel = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname).replace(/^\/+/, "");
      const file = path.resolve(PUBLIC, rel);
      if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: "Not found" });
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-cache" });
      return fs.createReadStream(file).pipe(res);
    }
    send(res, 404, { error: "Not found" });
  } catch (e) {
    send(res, e.status || 500, { ok: false, error: e.message });
  }
});

server.on("error", (e) => {
  if (e.code === "EADDRINUSE") console.error(`Port ${PORT} is busy. Is the app already running? Or start it with another port: PORT=5000`);
  else console.error(e);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`EdithOS is running at http://${HOST}:${PORT}`);
  for (const p of Object.values(loadProviders())) {
    const where = findBin(p.command);
    console.log(`  ${p.name.padEnd(10)} ${where ? "ready  (" + where + ")" : "not found. " + p.login}`);
  }
  console.log("Keep this window open while you use the app. Press Ctrl+C to stop.");
  if (process.env.OPEN_BROWSER === "1") openBrowser(`http://${HOST}:${PORT}`);
});

function openBrowser(url) {
  const [cmd, args] = IS_WIN ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  try { spawn(cmd, args, { stdio: "ignore", detached: true, windowsHide: true }).on("error", () => {}).unref(); } catch {}
}
