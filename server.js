#!/usr/bin/env node
// AI Orchestrator: chat with any of your AI subscriptions, or compare them side by side.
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
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS) || 5 * 60 * 1000;
const IS_WIN = process.platform === "win32";
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, "public");
const CONFIG = path.join(ROOT, "providers.json");

// Empty scratch folder, so the tools never run inside one of your projects.
const WORKDIR = path.join(os.tmpdir(), "ai-orchestrator-workdir");
fs.mkdirSync(WORKDIR, { recursive: true });

// ---------- providers ----------

// Read fresh on every request, so edits to providers.json show up after a page refresh.
function loadProviders() {
  const list = JSON.parse(fs.readFileSync(CONFIG, "utf8")).providers || [];
  const map = {};
  for (const p of list) {
    if (!p.id || !p.command) continue;
    map[p.id] = {
      args: [], modelArgs: [], promptVia: "stdin", output: "text", models: [{ id: "", label: "Default" }],
      name: p.id, color: "#888", login: `Install "${p.command}" and sign in.`, ...p,
    };
  }
  return map;
}

function publicInfo(p) {
  const { id, name, company, goodFor, color, logo, models, login, command, listModels } = p;
  return { id, name, company, goodFor, color, logo, models, login, command, canListModels: !!listModels, installed: !!findBin(command) };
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

function run(command, args, stdin) {
  return new Promise((resolve) => {
    const started = Date.now();
    let child;
    try {
      const c = resolveCommand(command);
      child = c.shell
        ? spawn([c.cmd, ...args].map(winQuote).join(" "), { cwd: WORKDIR, shell: true, windowsHide: true })
        : spawn(c.cmd, [...c.pre, ...args], { cwd: WORKDIR, windowsHide: true });
    } catch (e) {
      return resolve({ code: -1, out: "", err: e.message, ms: 0 });
    }
    let out = "", err = "", timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, TIMEOUT_MS);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => { clearTimeout(timer); resolve({ code: -1, out, err: e.message, missing: e.code === "ENOENT", ms: Date.now() - started }); });
    child.on("close", (code) => { clearTimeout(timer); resolve({ code, out, err, timedOut, ms: Date.now() - started }); });
    child.stdin.on("error", () => {});
    child.stdin.end(stdin ?? "");
  });
}

// ---------- asking ----------

// The tools answer one prompt at a time, so for a chat we send the earlier messages along.
// maxChars: tools that take the prompt as an argument hit the command line limit
// (about 32,000 characters on Windows), so the oldest messages are left out when needed.
function buildPrompt(messages, maxChars = Infinity) {
  const last = messages[messages.length - 1].content;
  if (messages.length === 1) return last;
  let earlier = messages.slice(0, -1).map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`);
  const make = (cut) => `This is an ongoing conversation. Earlier messages${cut ? " (the oldest ones are left out)" : ""}:\n\n` +
    `${earlier.join("\n\n")}\n\nReply to the user's latest message:\n\n${last}`;
  let cut = false;
  while (earlier.length && make(cut).length > maxChars) { earlier.shift(); cut = true; }
  return earlier.length ? make(cut) : last;
}

const MAX_ARG_PROMPT = 30000;

function parseOutput(p, out) {
  const text = out.trim();
  const m = /^json:(.+)$/.exec(p.output || "");
  if (!m) return text;
  let j;
  try { j = JSON.parse(text.slice(text.indexOf("{"))); } catch { return text; }
  if (j.error) throw new Error(typeof j.error === "string" ? j.error : JSON.stringify(j.error));
  const v = m[1].split(".").reduce((o, k) => (o == null ? o : o[k]), j);
  return typeof v === "string" ? v.trim() : text;
}

// Turns a failed run into a short message: the tool's own error lines, plus sign-in help when it looks signed out.
function explainFailure(p, r) {
  let reason = "";
  try { // tools with JSON output (like agy) put the error in the JSON
    const out = r.out.trim();
    const j = JSON.parse(out.slice(out.indexOf("{")));
    if (j.error) reason = typeof j.error === "string" ? j.error : JSON.stringify(j.error);
  } catch {}
  const lines = (r.err || r.out).split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    .filter((l) => !/https?:\/\/\S{120,}/.test(l)); // drop long sign-in links
  const errLines = [...new Set(lines.filter((l) => /^(error|fatal)\b|not supported|not signed|sign in|log ?in|auth/i.test(l)))];
  const detail = reason || (errLines.length ? errLines.slice(-4) : lines.slice(-8)).join("\n");
  const signedOut = /auth|sign ?in|log ?in|credential|unauthori[sz]ed|401/i.test(reason + "\n" + lines.join("\n"));
  return `${p.name} stopped with an error (code ${r.code}).\n${detail}` + (signedOut ? `\n\nYou may need to sign in. ${p.login}` : "");
}

async function ask(p, model, messages) {
  const viaArg = p.promptVia !== "stdin";
  const prompt = buildPrompt(messages, viaArg ? MAX_ARG_PROMPT : Infinity);
  if (viaArg && prompt.length > MAX_ARG_PROMPT) {
    return { ok: false, ms: 0, error: `This message is too long for ${p.name} (${prompt.length.toLocaleString("en-US")} characters, the limit is ${MAX_ARG_PROMPT.toLocaleString("en-US")}). Make it shorter or pick another AI.` };
  }
  const fill = (a) => a.replace("{model}", () => model).replace("{prompt}", () => prompt);
  const args = [...p.args.map(fill), ...(model ? p.modelArgs.map(fill) : [])];
  const r = await run(p.command, args, viaArg ? "" : prompt);
  if (r.missing) return { ok: false, ms: r.ms, error: `"${p.command}" is not installed or not on your PATH.\n${p.login}` };
  if (r.timedOut) return { ok: false, ms: r.ms, error: `No answer after ${Math.round(TIMEOUT_MS / 1000)} seconds.` };
  if (r.code !== 0) return { ok: false, ms: r.ms, error: explainFailure(p, r) };
  try { return { ok: true, ms: r.ms, text: parseOutput(p, r.out) }; }
  catch (e) { return { ok: false, ms: r.ms, error: e.message }; }
}

// Asks the tool for its model list, for tools that have such a command (set "listModels").
async function listModels(p) {
  const r = await run(p.command, p.listModels, "");
  if (r.code !== 0) return { ok: false, error: (r.err || r.out || "Could not list models").trim().slice(0, 500) };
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

// ---------- web server ----------

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon" };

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

const server = http.createServer(async (req, res) => {
  // Refuse requests from other websites open in your browser.
  const origin = req.headers.origin;
  if (origin && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin)) return send(res, 403, { error: "Forbidden" });
  const url = new URL(req.url, "http://x");

  try {
    if (req.method === "GET" && url.pathname === "/api/providers") {
      return send(res, 200, Object.values(loadProviders()).map(publicInfo));
    }
    if (req.method === "GET" && url.pathname === "/api/models") {
      const p = loadProviders()[url.searchParams.get("provider")];
      if (!p || !p.listModels) return send(res, 400, { ok: false, error: "This AI has no model list command." });
      return send(res, 200, await listModels(p));
    }
    if (req.method === "POST" && url.pathname === "/api/ask") {
      const { provider, model = "", messages } = JSON.parse(await readBody(req));
      const p = loadProviders()[provider];
      if (!p) return send(res, 400, { ok: false, error: "Unknown AI: " + provider });
      if (!Array.isArray(messages) || !messages.length || !String(messages[messages.length - 1].content || "").trim()) {
        return send(res, 400, { ok: false, error: "Empty message" });
      }
      const clean = messages.map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content) }));
      const safeModel = /^[\w.:\-\/]*$/.test(model) ? model : "";
      return send(res, 200, await ask(p, safeModel, clean));
    }
    if (req.method === "GET") {
      const rel = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname).replace(/^\/+/, "");
      const file = path.resolve(PUBLIC, rel);
      if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: "Not found" });
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream" });
      return res.end(fs.readFileSync(file));
    }
    send(res, 404, { error: "Not found" });
  } catch (e) {
    send(res, 500, { ok: false, error: e.message });
  }
});

server.on("error", (e) => {
  if (e.code === "EADDRINUSE") console.error(`Port ${PORT} is busy. Is the app already running? Or start it with another port: PORT=5000`);
  else console.error(e);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`AI Orchestrator is running at http://${HOST}:${PORT}`);
  for (const p of Object.values(loadProviders())) {
    const where = findBin(p.command);
    console.log(`  ${p.name.padEnd(10)} ${where ? "ready  (" + where + ")" : "not found. " + p.login}`);
  }
  console.log("Keep this window open while you use the app. Press Ctrl+C to stop.");
});
