// AI Orchestrator front end. Plain JavaScript, no build step, no packages.
"use strict";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
// The side chat is this same page in a frame (?side=1). It keeps its own screen settings.
const SIDE = new URLSearchParams(location.search).has("side");
const OWN_KEYS = new Set(["view", "provider", "lastFolder", "liveHidden", "project", "projectOpen", "activeChat"]);
const sk = (k) => (SIDE && OWN_KEYS.has(k) ? "side:" + k : k);
const store = {
  get: (k, d) => { try { const v = localStorage.getItem(sk(k)); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(sk(k), JSON.stringify(v)); } catch {} },
};
if (SIDE) document.documentElement.classList.add("in-side");

// Line icons (lucide shapes), 16px, 1.5 stroke, colored by the text around them.
const ICONS = {
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  plug: '<path d="M9 2v6M15 2v6"/><path d="M6 8h12v4a6 6 0 0 1-12 0z"/><path d="M12 18v4"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  compare: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18"/>',
  sessions: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  usage: '<path d="M3 3v18h18"/><path d="M18 17V9M13 17V5M8 17v-3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  copy: '<rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  send: '<path d="m5 12 7-7 7 7M12 19V5"/>',
  terminal: '<path d="m4 17 6-6-6-6M12 19h8"/>',
  continue: '<path d="m15 10 5 5-5 5"/><path d="M4 4v7a4 4 0 0 0 4 4h12"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  minus: '<path d="M5 12h14"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  filePlus: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M9 15h6M12 18v-6"/>',
  folderPlus: '<path d="M12 10v6M9 13h6"/><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  pencil: '<path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  code: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  panel: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M15 3v18"/>',
  pin: '<path d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  ask: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01"/>',
  clip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
  brain: '<path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/><path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"/><path d="M12 5v13"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  columns: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18"/>',
  relay: '<circle cx="5" cy="12" r="2"/><circle cx="19" cy="12" r="2"/><path d="M7 12h9M13 9l3 3-3 3"/>',
  merge: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',
  team: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
};
const icon = (n) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ""}</svg>`;
$$("[data-icon]").forEach((el) => el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon)));

// ---------- state ----------

let providers = [];
const byId = {};
let current = store.get("provider", null);   // AI used in chat
const modelChoice = store.get("models", {}); // provider id -> model id
const effortChoice = store.get("efforts", {}); // provider id -> effort ("" = the tool's own setting)
let chats = store.get("chats", []);          // [{id, title, at, cwd, sessions: {pid: {id, seen, name}}, messages}]
let activeChat = null;
let recentFolders = store.get("recentFolders", []);
const skills = { list: [], commands: [], loaded: false, loading: null, provider: null };

// ---------- helpers ----------

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const secs = (ms) => (ms / 1000).toFixed(1) + "s";
const num = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e4 ? Math.round(n / 1e3) + "k" : n >= 1e3 ? (n / 1e3).toFixed(1) + "k" : String(n));
const shortId = (id) => String(id || "").slice(0, 8);
const baseName = (p) => String(p).replace(/[\\/]+$/, "").split(/[\\/]/).pop() || p;
const folderName = (cwd) => (cwd ? baseName(cwd) : "Temp folder");

function ago(t) {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return Math.round(s / 60) + " min ago";
  if (s < 86400) return Math.round(s / 3600) + " h ago";
  if (s < 86400 * 30) return Math.round(s / 86400) + " d ago";
  return new Date(t).toLocaleDateString();
}

function until(iso) {
  const ms = Date.parse(iso) - Date.now();
  if (!(ms > 0)) return "";
  const h = Math.floor(ms / 36e5), m = Math.round((ms % 36e5) / 6e4);
  return h >= 24 ? `Resets in ${Math.floor(h / 24)} d ${h % 24} h` : h ? `Resets in ${h} h ${m} min` : `Resets in ${m} min`;
}

function logo(p, size) {
  const el = document.createElement("span");
  el.className = "logo" + (size ? " " + size : "");
  const letter = () => { el.textContent = ((p && p.name) || "?")[0]; el.style.background = (p && p.color) || "#888"; };
  if (p && p.logo) {
    const img = document.createElement("img");
    img.src = p.logo; img.alt = "";
    img.onerror = () => { img.remove(); letter(); };
    el.appendChild(img);
  } else letter();
  return el;
}

function modelLabel(p, id) {
  const m = p && (p.models || []).find((x) => x.id === id);
  return m ? m.label : id || "Default";
}
const modelOf = (p) => modelChoice[p.id] ?? (p.models[0] ? p.models[0].id : "");
const effortOf = (p) => ((p.efforts || []).includes(effortChoice[p.id]) ? effortChoice[p.id] : "");
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const modelText = (p, model, effort) => modelLabel(p, model) + (effort ? ` · ${cap(effort)}` : "");

let toastTimer;
function toast(msg, ms = 2400) {
  const t = $("#toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), Math.max(ms, Math.min(9000, msg.length * 60)));
}
function copyText(text, msg = "Copied") {
  navigator.clipboard.writeText(text).then(() => toast(msg), () => toast("Couldn't copy"));
}

async function api(path) {
  try { return await (await fetch(path)).json(); }
  catch { return { ok: false, error: "Can't reach the app server. Is its window still open?" }; }
}
async function post(path, body) {
  try { return await (await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json(); }
  catch { return { ok: false, error: "Can't reach the app server. Is its window still open?" }; }
}

// Small, safe Markdown renderer: HTML is escaped first.
function md(src) {
  const blocks = [];
  let s = String(src).replace(/```([\w+-]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
    blocks.push(`<pre><code>${esc(code.replace(/\n$/, ""))}</code></pre>`);
    return `\u0000${blocks.length - 1}\u0000`;
  });
  s = esc(s);
  const inline = (t) => t
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\[([^\]]+)\]\((file:\/\/\/[^\s)]+)\)/g, '<a href="#" data-file="$2" title="Open in Projects">$1</a>')
    .replace(/(^|[\s(])(file:\/\/\/[^\s)<]+)/g, '$1<a href="#" data-file="$2" title="Open in Projects">$2</a>');
  const out = [];
  let list = null, para = [];
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  const flush = () => { if (para.length) { out.push(`<p>${inline(para.join("<br>"))}</p>`); para = []; } };
  const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  const lines = s.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*:?-*:?\s*\|?\s*$/.test(lines[i + 1] || "")) {
      flush(); closeList();
      const align = cells(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? "center" : /-:$/.test(c) ? "right" : ""));
      const td = (tag, c, j) => `<${tag}${align[j] ? ` style="text-align:${align[j]}"` : ""}>${inline(c)}</${tag}>`;
      let html = `<div class="md-tbl"><table><thead><tr>${cells(line).map((c, j) => td("th", c, j)).join("")}</tr></thead><tbody>`;
      for (i += 2; i < lines.length && /^\s*\|/.test(lines[i]); i++) html += `<tr>${cells(lines[i]).map((c, j) => td("td", c, j)).join("")}</tr>`;
      i--; out.push(html + "</tbody></table></div>");
    }
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); closeList(); out.push("<hr>"); }
    else if (/^\u0000\d+\u0000$/.test(line.trim())) { flush(); closeList(); out.push(line.trim()); }
    else if ((m = /^(#{1,4})\s+(.*)/.exec(line))) { flush(); closeList(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); }
    else if ((m = /^\s*[-*]\s+(.*)/.exec(line))) { flush(); if (list !== "ul") { closeList(); out.push("<ul>"); list = "ul"; } out.push(`<li>${inline(m[1])}</li>`); }
    else if ((m = /^\s*\d+[.)]\s+(.*)/.exec(line))) { flush(); if (list !== "ol") { closeList(); out.push("<ol>"); list = "ol"; } out.push(`<li>${inline(m[1])}</li>`); }
    else if ((m = /^&gt;\s?(.*)/.exec(line))) { flush(); closeList(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); }
    else if (!line.trim()) { flush(); closeList(); }
    else { closeList(); para.push(line); }
  }
  flush(); closeList();
  return out.join("").replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[i]);
}

// Live timers (".timer[data-start]") tick only while something is running.
let ticking = null;
function tick() {
  if (ticking) return;
  ticking = setInterval(() => {
    const els = $$(".timer[data-start]");
    if (!els.length) { clearInterval(ticking); ticking = null; return; }
    const now = Date.now();
    for (const e of els) e.textContent = secs(now - Number(e.dataset.start));
  }, 100);
}
const liveLight = (p, start) => `<span class="light live" style="--pc:${esc(p.color)}"></span><span class="timer" data-start="${start}">0.0s</span>`;

function autoGrow(t) { t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 240) + "px"; }

// ---------- views ----------

$$(".nav-row").forEach((b) => (b.onclick = () => showView(b.dataset.view)));
function showView(v) {
  if (v === "compare") v = "team"; // the old name
  if (SIDE && v !== "chat") { window.parent.postMessage({ type: "view", v }, location.origin); return; }
  $$(".nav-row").forEach((b) => b.classList.toggle("on", b.dataset.view === v));
  $$(".view").forEach((s) => s.classList.toggle("on", s.id === "view-" + v));
  store.set("view", v);
  if (v === "usage") loadUsage();
  if (v === "sessions") loadSessions();
  if (v === "projects") projectView();
  if (v === "team") { renderTeam(); $("#cmpInput").focus(); }
  if (v === "memory") loadMemory();
  if (v === "google") loadGoogle(true);
  syncLoop(v === "projects");
  if (v === "chat") $("#chatInput").focus();
}

// ---------- chat: AI, model, folder ----------

function setCurrent(id) {
  if (!byId[id]) return;
  current = id; store.set("provider", id);
  renderPickers(); renderModels(); renderChat();
}

function renderPickers() {
  const box = $("#pickers"); box.innerHTML = "";
  for (const p of providers) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = (p.id === current ? "on" : "") + (p.installed ? "" : " missing");
    b.setAttribute("role", "radio"); b.setAttribute("aria-checked", p.id === current);
    b.title = p.installed ? p.goodFor || p.name : `Not installed. ${p.login}`;
    b.append(logo(p), Object.assign(document.createElement("span"), { textContent: p.name }));
    b.onclick = () => setCurrent(p.id);
    box.appendChild(b);
  }
  const p = byId[current];
  $("#chatInput").placeholder = p ? `Message ${p.name}` : "Message";
}

function fillModelSelect(sel, p) {
  sel.innerHTML = "";
  const chosen = modelOf(p);
  const list = [...p.models];
  if (chosen && !list.some((m) => m.id === chosen)) list.push({ id: chosen, label: chosen });
  for (const m of list) sel.add(new Option(m.label, m.id, false, m.id === chosen));
  sel.add(new Option("Other model", "__other__"));
  sel.onchange = () => {
    if (sel.value === "__other__") {
      fillModelSelect(sel, p);
      showView("chat"); setCurrent(p.id);
      const t = $("#chatInput"); t.value = "/model "; t.focus(); renderSlash();
      return;
    }
    setModel(p, sel.value);
  };
}

function setModel(p, id) {
  modelChoice[p.id] = id; store.set("models", modelChoice);
  renderModels(); renderCompare(); renderChat();
}

function fillEffortSelect(sel, p) {
  sel.innerHTML = "";
  sel.add(new Option("Default effort", "", false, !effortOf(p)));
  for (const e of p.efforts || []) sel.add(new Option(`${cap(e)} effort`, e, false, e === effortOf(p)));
  sel.hidden = !(p.efforts || []).length;
  sel.onchange = () => setEffort(p, sel.value);
}

function setEffort(p, e) {
  effortChoice[p.id] = e; store.set("efforts", effortChoice);
  renderModels(); renderCompare(); renderChat();
}

function renderModels() {
  const p = byId[current]; if (!p) return;
  fillModelSelect($("#modelSel"), p);
  fillEffortSelect($("#effortSel"), p);
  $("#refreshModels").hidden = !p.canListModels;
}

// Asks the tool which models the signed-in account can use, so the menu follows the subscription.
async function loadModels(p, quiet) {
  const r = await api("/api/models?provider=" + encodeURIComponent(p.id));
  if (r.ok && r.models.length > 1) {
    p.models = r.models; store.set("modelList:" + p.id, r.models);
    renderModels(); renderCompare();
    if (!quiet) toast(`${r.models.length - 1} models from ${p.name}`);
  } else if (!quiet) toast(r.error || "The tool did not return any models");
}
$("#refreshModels").onclick = async () => {
  const btn = $("#refreshModels");
  btn.disabled = true; await loadModels(byId[current]); btn.disabled = false;
};

// What the AI may do in this chat. "standard" keeps each tool's own rules (Claude asks, so in this app it refuses;
// Codex is read-only; Gemini's auto mode edits). "edit" lets it change files. "full" turns off permission checks.
const ACCESS = {
  standard: { label: "Standard access", help: "Each tool's own rules. Claude refuses anything that needs approval, ChatGPT is read-only" },
  edit: { label: "Can edit files", help: "The AI may create and change files in this chat's folder without asking" },
  full: { label: "Full access", help: "No permission checks: the AI may run any command and change any file your account can reach" },
};
function renderAccess() {
  const sel = $("#accessSel"), c = activeChat;
  const levels = new Set(providers.flatMap((p) => p.access || []));
  sel.hidden = !levels.size;
  sel.innerHTML = "";
  for (const k of Object.keys(ACCESS)) if (levels.has(k)) sel.add(new Option(ACCESS[k].label, k, false, k === (c.access || "standard")));
  sel.title = ACCESS[c.access || "standard"].help;
  sel.classList.toggle("warn", c.access === "full");
}
$("#accessSel").onchange = async (e) => {
  const v = e.target.value, c = activeChat;
  if (v === "full" && !confirm("Full access turns off every permission check for this chat.\n\nThe AI can then run any command and change or delete any file your Windows account can reach, not only this chat's folder. Use it only in chats where you trust what you ask for.\n\nTurn on full access for this chat?")) { renderAccess(); return; }
  c.access = v === "standard" ? undefined : v;
  if (c.messages.length) c.messages.push({ role: "note", content: `Access changed to: ${ACCESS[v].label.toLowerCase()}` });
  if (chats.includes(c)) saveChats();
  renderChat();
  toast(ACCESS[v].label);
};

function renderMemBtn(btn, c) {
  const on = c.memory !== false;
  btn.classList.toggle("on", on); btn.setAttribute("aria-pressed", String(on));
  btn.title = on ? "Shared memory is on: the AI gets your saved memories and can save new ones. Click to turn off for this chat" : "Shared memory is off for this chat. Click to turn on";
}
function toggleMemory(c) {
  c.memory = c.memory === false ? undefined : false;
  if (chats.includes(c)) saveChats();
  toast(c.memory === false ? "Shared memory off for this chat" : "Shared memory on");
}
$("#memBtn").onclick = () => { toggleMemory(activeChat); renderMemBtn($("#memBtn"), activeChat); };
$("#teamMemBtn").onclick = () => { toggleMemory(teamChat); renderMemBtn($("#teamMemBtn"), teamChat); };

function renderFolder() {
  renderAccess();
  renderMemBtn($("#memBtn"), activeChat);
  renderToolsBtn();
  const c = activeChat;
  const b = $("#folderBtn");
  b.innerHTML = icon("folder") + `<span>${esc(folderName(c.cwd))}</span>`;
  b.title = c.cwd ? `This chat works in ${c.cwd}` : "This chat works in an empty temp folder";
}

async function setFolder(chat, input) {
  const r = await api("/api/folder?path=" + encodeURIComponent(input || ""));
  if (!r.ok) return r.error;
  const cwd = r.isTemp ? "" : r.path;
  if (cwd !== (chat.cwd || "")) {
    chat.cwd = cwd;
    if (Object.keys(chat.sessions || {}).length) chat.sessions = {}; // sessions belong to their folder
    if (chat.messages.length) chat.messages.push({ role: "note", content: `Folder changed to ${folderName(cwd)}. Each AI starts a new session there` });
  }
  if (cwd) { recentFolders = [cwd, ...recentFolders.filter((f) => f !== cwd)].slice(0, 8); store.set("recentFolders", recentFolders); }
  store.set("lastFolder", cwd);
  saveChats(); renderChatList(); renderChat();
  if (chat === teamChat) renderTeam();
  toast(cwd ? `Folder: ${cwd}` : "Using the empty temp folder");
  return "";
}

const dlg = $("#folderDlg");
function openFolderDialog() {
  $("#folderInput").value = activeChat.cwd || "";
  $("#folderErr").textContent = "";
  const rec = $("#folderRecent"); rec.innerHTML = "";
  const projPaths = proj.list.filter((p) => !p.temp).map((p) => p.path);
  for (const f of [...projPaths, ...recentFolders.filter((r) => !projPaths.includes(r))].slice(0, 10)) {
    const b = document.createElement("button"); b.type = "button";
    b.innerHTML = icon("folder") + esc(f); b.title = f;
    b.onclick = () => { $("#folderInput").value = f; };
    rec.appendChild(b);
  }
  dlg.showModal(); $("#folderInput").select();
}
$("#folderBtn").onclick = openFolderDialog;
$("#folderBrowse").onclick = async () => {
  const btn = $("#folderBrowse"); btn.disabled = true;
  const r = await post("/api/pick-folder", { start: $("#folderInput").value.trim() || activeChat.cwd || "" });
  btn.disabled = false;
  if (!r.ok) { $("#folderErr").textContent = r.error; return; }
  if (!r.path) return; // cancelled
  const err = await setFolder(activeChat, r.path);
  if (err) $("#folderErr").textContent = err; else dlg.close();
};
$("#folderCancel").onclick = () => dlg.close();
$("#folderTemp").onclick = async () => { await setFolder(activeChat, ""); dlg.close(); };
$("#folderForm").onsubmit = async (e) => {
  e.preventDefault();
  const err = await setFolder(activeChat, $("#folderInput").value);
  if (err) $("#folderErr").textContent = err; else dlg.close();
};

// ---------- chat: list and messages ----------

// Chats are saved in data/app.db through the server. Only chats that changed are sent.
// Without SQLite (Node older than 22.5) they stay in this browser, as before.
let chatStore = "browser";
const savedJson = new Map(); // chat id -> JSON last saved
const bus = "BroadcastChannel" in window ? new BroadcastChannel("aio-chats") : null; // the main page and the side chat
const busyElsewhere = new Set(); // chats answering in the other pane

const chatJson = ({ pending, ...c }) => JSON.stringify(c);
let saveTimer = null;
function saveChats() {
  if (chatStore === "browser") { store.set("chats", chats.slice(0, 200).map(({ pending, ...c }) => c)); return; }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushChats, 150);
}
async function flushChats() {
  for (const c of chats) {
    const j = chatJson(c);
    if (savedJson.get(c.id) === j) continue;
    savedJson.set(c.id, j);
    const r = await post("/api/chats/save", { chat: JSON.parse(j) });
    if (r.ok) bus && bus.postMessage({ type: "saved", id: c.id });
    else { savedJson.delete(c.id); toast(r.error || "Couldn't save the chat"); }
  }
}
// Only an explicit delete removes a chat from the database. It waits a few seconds, so it can be undone.
const pendingDeletes = new Map(); // chat id -> {timer, commit}
function deleteChat(c) {
  const at = chats.indexOf(c);
  chats = chats.filter((x) => x !== c);
  if (activeChat === c) activeChat = draft();
  if (teamChat === c) { teamChat = teamDraft(); renderTeam(); }
  renderChatList(); renderChat();
  if (SIDE) renderSideChats();
  const commit = () => {
    pendingDeletes.delete(c.id);
    if (chatStore === "browser") saveChats();
    else { savedJson.delete(c.id); post("/api/chats/delete", { id: c.id }); bus && bus.postMessage({ type: "deleted", id: c.id }); }
  };
  pendingDeletes.set(c.id, { timer: setTimeout(commit, 6500), commit, c });
  toastAction(`Deleted "${clipText(c.title || "Untitled", 32)}"`, "Undo", () => {
    const d = pendingDeletes.get(c.id); if (!d) return;
    clearTimeout(d.timer); pendingDeletes.delete(c.id);
    chats.splice(Math.min(at, chats.length), 0, c);
    renderChatList(); if (SIDE) renderSideChats(); toast("Chat restored");
  });
}

async function loadChats() {
  const r = await api("/api/chats");
  if (!r.ok) { chatStore = "browser"; return; }
  chatStore = "server";
  // Move chats saved in this browser by earlier versions into the database, once.
  const local = store.get("chats", []);
  if (local.length && !store.get("chatsImported", false)) {
    const imp = await post("/api/chats/import", { chats: local });
    if (imp.ok) {
      store.set("chatsImported", true);
      localStorage.setItem("chatsBackup", localStorage.getItem("chats")); localStorage.removeItem("chats");
      if (imp.added) toast(`Moved ${imp.added} chats from this browser into data/app.db`);
      return loadChats();
    }
  }
  chats = r.chats;
  for (const c of chats) savedJson.set(c.id, chatJson(c));
  $(".side-foot").textContent = "Saved in data/app.db";
}

// Another pane saved or deleted a chat: take its copy, unless this pane is answering in it.
bus && (bus.onmessage = async ({ data: m }) => {
  if (m.type === "busy") { m.on ? busyElsewhere.add(m.id) : busyElsewhere.delete(m.id); renderChatList(); if (activeChat && activeChat.id === m.id) renderChat(); return; }
  const i = chats.findIndex((c) => c.id === m.id);
  if (i >= 0 && chats[i].pending) return;
  if (m.type === "deleted") {
    if (i >= 0) chats.splice(i, 1);
    savedJson.delete(m.id);
    if (activeChat && activeChat.id === m.id) { activeChat = draft(); renderChat(); }
    if (teamChat && teamChat.id === m.id) { teamChat = teamDraft(); renderTeam(); }
  } else if (m.type === "saved") {
    const r = await api(`/api/chats?id=${encodeURIComponent(m.id)}`);
    if (!r.ok || !r.chat) return;
    const fresh = { sessions: {}, cwd: "", ...r.chat };
    const j = chats.findIndex((c) => c.id === m.id); // look again: the list may have changed while waiting
    if (j >= 0 && chats[j].pending) return;
    savedJson.set(fresh.id, chatJson(fresh));
    if (j >= 0) chats[j] = fresh; else chats.unshift(fresh);
    chats.sort((a, b) => b.at - a.at);
    if (activeChat && activeChat.id === fresh.id) activeChat = fresh;
    if (teamChat && teamChat.id === fresh.id) { teamChat = fresh; renderTeam(); }
  }
  renderChatList();
  if (activeChat && activeChat.id === m.id) renderChat();
  if (SIDE) renderSideChats();
});
const announceBusy = (chat, on) => bus && bus.postMessage({ type: "busy", id: chat.id, on });

const draft = () => ({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: "", at: Date.now(), cwd: store.get("lastFolder", ""), sessions: {}, messages: [] });

function newChat() {
  activeChat = draft();
  renderChatList(); renderChat(); showView("chat");
  if (SIDE) { store.set("activeChat", ""); renderSideChats(); }
}
$("#newChat").onclick = newChat;

function openChat(c) {
  if (c.team) { if (!SIDE) openTeam(c); return; }
  activeChat = c;
  if (c.unread) { delete c.unread; saveChats(); }
  store.set("activeChat", c.id);
  renderChatList(); renderChat();
  if (SIDE) { renderSideChats(); window.parent.postMessage({ type: "side-active", id: c.id }, location.origin); }
}

function renderChatList() {
  const ul = $("#chatList"); ul.innerHTML = "";
  let list = [...chats.filter((c) => c.pinned), ...chats.filter((c) => !c.pinned)];
  const hits = new Map();
  if (chatQuery) list = list.filter((c) => { const h = chatMatch(c, chatQuery); if (h) hits.set(c, h); return !!h; });
  if (chatQuery && !list.length) ul.innerHTML = `<li class="empty">No chats match</li>`;
  for (const c of list) {
    const li = document.createElement("li");
    if (c === activeChat || c === teamChat) li.className = "on";
    const lastAi = [...c.messages].reverse().find((m) => m.role === "assistant");
    if (c.team) li.insertAdjacentHTML("beforeend", `<span class="logo team-logo" title="Team">${icon("team")}</span>`);
    else li.appendChild(logo(byId[(lastAi && lastAi.provider) || Object.keys(c.sessions || {})[0]] || byId[current]));
    const snip = hits.get(c) && hits.get(c).snippet;
    li.insertAdjacentHTML("beforeend", `<span class="t">${esc(c.title || "Untitled")}${snip ? `<span class="snip">${esc(snip)}</span>` : ""}</span>`);
    if (snip) li.classList.add("hit");
    if (c.pinned) li.insertAdjacentHTML("beforeend", `<span class="pin" title="Pinned">${icon("pin")}</span>`);
    // Answering now (here or in the other pane), or answered while you were in another chat.
    if (c.pending || busyElsewhere.has(c.id)) li.insertAdjacentHTML("beforeend", `<span class="light live" title="Answering" style="--pc:${esc((byId[(c.pending || {}).provider] || {}).color || "var(--accent)")}"></span>`);
    else if (c.unread) li.insertAdjacentHTML("beforeend", `<span class="unread" title="New answer"></span>`);
    const more = document.createElement("button");
    more.className = "del"; more.title = "Rename, pin, export or delete"; more.setAttribute("aria-label", "Chat actions"); more.innerHTML = icon("more");
    more.onclick = (e) => { e.stopPropagation(); chatMenu(more, c); };
    li.appendChild(more);
    li.onclick = () => (c.team ? openTeam(c) : (openChat(c), showView("chat")));
    ul.appendChild(li);
  }
}

function resumeCommand(p, id, cwd) {
  const cmd = (p.resumeHint || "").replace("{session}", id);
  return cwd ? `cd "${cwd}"; ${cmd}` : cmd;
}

function renderInfo() {
  const box = $("#chatInfo"); box.innerHTML = "";
  const ids = Object.keys(activeChat.sessions || {}).filter((id) => byId[id]);
  if (!ids.length) return;
  box.insertAdjacentHTML("beforeend", `<span class="label">Sessions</span>`);
  for (const id of ids) {
    const p = byId[id], s = activeChat.sessions[id];
    const b = document.createElement("button");
    b.className = "sess-chip";
    b.title = p.resumeHint ? `Copy the command to continue in a terminal:\n${resumeCommand(p, s.id, activeChat.cwd)}` : s.id;
    b.append(logo(p));
    b.insertAdjacentHTML("beforeend", `<span class="n">${esc(s.name || p.name)}</span><span class="mono">${esc(shortId(s.id))}</span>`);
    b.onclick = () => p.resumeHint ? copyText(resumeCommand(p, s.id, activeChat.cwd), "Terminal command copied") : copyText(s.id, "Session id copied");
    box.appendChild(b);
  }
}

function renderStart(box) {
  const wrap = document.createElement("div"); wrap.className = "start";
  wrap.innerHTML = `<h1>Ask one AI, or all of them</h1><p>Each one runs through its own app, signed in with your subscription. Pick who answers</p>`;
  const grid = document.createElement("div"); grid.className = "ai-cards";
  for (const p of providers) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "ai-card" + (p.id === current ? " on" : "") + (p.installed ? "" : " missing");
    const top = document.createElement("div"); top.className = "top";
    top.append(logo(p, "lg"));
    top.insertAdjacentHTML("beforeend", `<div><div class="nm">${esc(p.name)}</div><div class="co">${esc(p.company || "")}</div></div>`);
    card.append(top);
    card.insertAdjacentHTML("beforeend", `<div class="gf">${esc(p.goodFor || "")}</div>
      <div class="ft"><span class="light ${p.installed ? "done" : "idle"}" style="--pc:${esc(p.color)}"></span>${p.installed ? esc(modelText(p, modelOf(p), effortOf(p))) : "Not installed"}</div>`);
    card.onclick = () => { setCurrent(p.id); $("#chatInput").focus(); };
    if (!p.installed) card.title = p.login;
    grid.appendChild(card);
  }
  wrap.appendChild(grid);
  const tips = document.createElement("div"); tips.className = "tips";
  tips.innerHTML = `<span>Try</span>`;
  for (const c of ["/model", "/folder", "/team", "/skills", "/sessions", "/usage"]) {
    const b = document.createElement("button"); b.type = "button"; b.textContent = c;
    b.onclick = () => { const t = $("#chatInput"); t.value = c + " "; t.focus(); renderSlash(); };
    tips.appendChild(b);
  }
  wrap.appendChild(tips);
  box.appendChild(wrap);
}

function renderChat() {
  if (!activeChat) activeChat = draft();
  renderFolder(); renderInfo(); renderEditBar();
  const box = $("#messages"); box.innerHTML = "";
  $("#chatSend").disabled = !!activeChat.pending || busyElsewhere.has(activeChat.id);
  if (!activeChat.messages.length) { renderStart(box); renderLive(); return; }
  const t = activeChat.pending ? null : lastTurn(activeChat);
  for (const m of activeChat.messages) box.appendChild(messageEl(m, t && (m === t.a || m === activeChat.messages[t.u])));
  if (activeChat.pending) box.appendChild(runningEl(activeChat.pending));
  box.scrollTop = box.scrollHeight;
  renderLive();
}

function whoEl(p, model, effort) {
  const who = document.createElement("div"); who.className = "who";
  who.append(logo(p));
  who.insertAdjacentHTML("beforeend", `<span>${esc(p.name)}</span><span class="m">${esc(modelText(p, model, effort))}</span>`);
  return who;
}

function messageEl(m, last = false) {
  const el = document.createElement("div");
  if (m.role === "note") { el.className = "msg note"; el.textContent = m.content; return el; }
  if (m.role === "user") {
    el.className = "msg user";
    const b = document.createElement("div"); b.className = "bubble"; fillBubble(b, m.content); el.append(b);
    if (m.files && m.files.length) el.append(filesRow(m.files));
    if (last) {
      const ed = document.createElement("button"); ed.className = "edit-msg"; ed.title = "Edit and send again"; ed.setAttribute("aria-label", "Edit your last message"); ed.innerHTML = icon("pencil");
      ed.onclick = () => startEdit(activeChat);
      el.prepend(ed);
    }
    return el;
  }
  const p = byId[m.provider] || { name: m.provider, color: "#888" };
  el.className = "msg ai" + (m.error ? " err" : "");
  el.append(whoEl(p, m.model, m.effort));
  if (m.fromSession) el.querySelector(".m").textContent = "Earlier, in the session";
  const body = document.createElement("div"); body.className = "body md";
  if (m.error) body.textContent = m.content; else body.innerHTML = md(m.content);
  el.append(body);
  if (m.changes) el.append(changesEl(m.changes));
  if (m.denied && !m.fromSession) { const row = document.createElement("div"); row.className = "denied-row"; row.append(...deniedEls(m)); el.append(row); }
  const tools = document.createElement("div"); tools.className = "tools";
  const meta = [m.ms ? secs(m.ms) : "", m.tokens ? `${num(m.tokens.in + m.tokens.out)} tokens` : ""].filter(Boolean).join(" · ");
  tools.insertAdjacentHTML("beforeend", `<span class="mono">${esc(meta)}</span>`);
  if (m.remembered) tools.insertAdjacentHTML("beforeend", `<span class="remembered" title="${esc(m.remembered.join("\n"))}">${icon("brain")}Saved to memory: ${esc(clipText(m.remembered.join("; "), 60))}</span>`);
  const cp = document.createElement("button"); cp.innerHTML = icon("copy") + "Copy";
  cp.onclick = () => copyText(m.content);
  tools.append(cp);
  if (!m.error && looksLikeTemplates(m.content)) {
    const imp = document.createElement("button"); imp.innerHTML = icon("bookmark") + "Import these templates";
    imp.onclick = () => importTemplates(m.content);
    tools.append(imp);
  }
  if (last && !m.fromSession) {
    const re = document.createElement("button"); re.innerHTML = icon("refresh") + "Retry";
    re.title = "Answer again, with this AI or another. This answer stays as a version";
    re.onclick = () => retryMenu(re, m);
    tools.append(re);
  }
  if (!m.fromSession) {
    const other = document.createElement("button"); other.innerHTML = icon("ask") + "Ask another AI";
    other.title = last ? "Have an AI review this answer" : "Ask someone else the same thing, or have an AI review this answer";
    other.onclick = () => askOtherMenu(other, m, last);
    tools.append(other);
  }
  if (last && m.versions && m.versions.length > 1) {
    const nav = document.createElement("span"); nav.className = "versions";
    const step = (d, label, ic) => { const b = document.createElement("button"); b.type = "button"; b.setAttribute("aria-label", label); b.innerHTML = icon(ic); b.disabled = !m.versions[m.v + d]; b.onclick = () => pickVersion(activeChat, m, m.v + d); return b; };
    const prev = step(-1, "Previous version", "chevron"); prev.classList.add("flip");
    nav.append(prev, Object.assign(document.createElement("span"), { className: "mono", textContent: `${m.v + 1}/${m.versions.length}` }), step(1, "Next version", "chevron"));
    tools.append(nav);
  }
  el.append(tools);
  return el;
}

function runningEl(pending) {
  const p = byId[pending.provider];
  const el = document.createElement("div"); el.className = "msg ai";
  el.append(whoEl(p, pending.model, pending.effort));
  const row = document.createElement("div"); row.className = "running";
  row.innerHTML = `${liveLight(p, pending.start)}<span class="last-step"></span>`;
  const show = document.createElement("button"); show.className = "link"; show.innerHTML = icon("activity") + "Show activity";
  show.onclick = () => { pending.hidden = false; store.set("liveHidden", false); renderLive(); };
  row.append(show);
  el.append(row);
  el.insertAdjacentHTML("beforeend", `<div class="body md live-answer"></div>`);
  tick();
  return el;
}

// ---------- live activity ----------
// While an AI works, the server streams its steps (NDJSON). They show in a panel over the chat,
// which closes when the answer is in.

async function streamAsk(body, onStep, signal) {
  let res;
  try {
    res = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, stream: true }), signal });
  } catch (e) {
    return e.name === "AbortError" ? { ok: false, stopped: true, error: "Stopped." } : { ok: false, error: "Can't reach the app server. Is its window still open?" };
  }
  if (!res.body || !(res.headers.get("content-type") || "").includes("ndjson")) {
    try { return await res.json(); } catch { return { ok: false, error: `The app server answered ${res.status}.` }; }
  }
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = "", done = null;
  try {
    for (;;) {
      const { value, done: end } = await reader.read();
      if (end) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line) continue;
        let o; try { o = JSON.parse(line); } catch { continue; }
        if (o.type === "step") onStep(o); else if (o.type === "done") done = o;
      }
    }
  } catch (e) {
    if (e.name === "AbortError") return { ok: false, stopped: true, error: "Stopped." };
  }
  return done || { ok: false, error: "The answer was cut off. Try again." };
}

// Steps with the same key update one row (a tool starting, then finishing; text arriving in pieces).
function addStep(live, s) {
  if (s.session) live.session = s.session;
  const old = s.key && live.byKey.get(s.key);
  if (old) {
    if (s.text) old.text = s.text;
    if (s.delta) old.text += s.delta;
    if (s.state) old.state = s.state;
    if (s.detail) old.detail = s.detail;
  } else {
    const st = { kind: s.kind, text: s.text || s.delta || "", state: s.state || "", detail: s.detail || "" };
    live.steps.push(st);
    if (s.key) live.byKey.set(s.key, st);
  }
}

// Tool steps arrive as "tool_name {json args}"; show the name and the one argument that says what it does.
const NOISE_STEP = /^\s*system message\s*$/i;
const ARG_KEYS = ["CommandLine", "command", "cmd", "Prompt", "prompt", "query", "Query", "path", "Path", "AbsolutePath", "file_path", "url", "Url", "pattern", "Action"];
function toolText(text) {
  const m = /^([\w.:-]+)\s+(\{[\s\S]*\})\s*$/.exec(text || "");
  if (!m) return text;
  let a; try { a = JSON.parse(m[2]); } catch { return text; }
  const name = m[1].replace(/^mcp__/, "").replace(/__/g, " ").replace(/_/g, " ");
  const key = ARG_KEYS.find((k) => typeof a[k] === "string" && a[k]) || Object.keys(a).find((k) => typeof a[k] === "string" && a[k]);
  return key ? `${name}: ${clipText(String(a[key]).replace(/\s+/g, " "), 140)}` : name;
}
const stepText = (st) => st.kind === "text" ? (st.text.length > 400 ? "…" + st.text.slice(-400) : st.text) : st.kind === "tool" ? toolText(st.text) : st.text;

let liveFrame = 0;
function renderLive() {
  if (liveFrame) return;
  liveFrame = requestAnimationFrame(() => { liveFrame = 0; drawLive(); });
}

function drawLive() {
  const panel = $("#live");
  const pend = activeChat && activeChat.pending;
  const last = pend && pend.steps.length ? pend.steps[pend.steps.length - 1] : null;
  const lastEl = $("#messages .last-step");
  if (lastEl) lastEl.textContent = last ? (last.kind === "text" ? "Writing" : clipText(stepText(last).replace(/\s+/g, " "), 80)) : "Starting";
  const liveAnswer = $("#messages .live-answer");
  if (liveAnswer) { const t = pend && liveText(pend); liveAnswer.innerHTML = t ? md(t) : ""; if (t) { const box = $("#messages"); if (box.scrollTop + box.clientHeight >= box.scrollHeight - 80) box.scrollTop = box.scrollHeight; } }
  if (!pend) { panel.hidden = true; panel.dataset.for = ""; $("#liveTimer").innerHTML = ""; return; }
  if (pend.hidden) { panel.hidden = true; return; }
  const p = byId[pend.provider];
  if (panel.dataset.for !== String(pend.start)) {
    panel.dataset.for = String(pend.start);
    $("#liveWho").innerHTML = "";
    $("#liveWho").append(whoEl(p, pend.model, pend.effort));
    $("#liveTimer").innerHTML = liveLight(p, pend.start);
    tick();
  }
  $("#liveSession").textContent = pend.session ? `Session ${pend.session}` : "Starting the session";
  const list = $("#liveSteps");
  const stick = list.scrollTop + list.clientHeight >= list.scrollHeight - 8;
  list.innerHTML = pend.steps.length ? "" : `<li class="step"><span class="mark active"></span><span class="t">Starting ${esc(p.command || p.name)}</span></li>`;
  pend.steps.forEach((st, i) => {
    const state = st.state || (i === pend.steps.length - 1 ? "active" : "done");
    const li = document.createElement("li"); li.className = `step k-${st.kind}`;
    li.innerHTML = `<span class="mark ${state}"></span><span class="t"></span>`;
    $(".t", li).textContent = stepText(st) || (st.kind === "think" ? "Thinking" : st.kind);
    if (st.detail) li.insertAdjacentHTML("beforeend", `<span class="d mono">${esc(st.detail)}</span>`);
    list.append(li);
  });
  panel.hidden = false;
  if (stick) list.scrollTop = list.scrollHeight;
}
// The answer so far: the latest text the AI wrote (after its last tool call).
const liveText = (live) => { const st = live.steps[live.steps.length - 1]; return st && st.kind === "text" ? st.text : ""; };
const clipText = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

$("#liveHide").onclick = () => { if (activeChat.pending) activeChat.pending.hidden = true; store.set("liveHidden", true); renderLive(); };
$("#liveStop").onclick = () => { if (activeChat.pending) activeChat.pending.ctl.abort(); };
$("#liveCopy").onclick = () => { const s = activeChat.pending && activeChat.pending.session; if (s) copyText(s, "Session id copied"); };

// Messages an AI should get: for a resumed session only what it hasn't seen, otherwise the whole chat.
function wire(p, list) {
  return list.filter((m) => (m.role === "user" || m.role === "assistant") && !m.error).map((m) => ({
    role: m.role, content: withFiles(m),
    name: m.role === "assistant" && m.provider !== p.id ? (byId[m.provider] || {}).name || m.provider : "",
  }));
}

const withFiles = (m) => (m.files && m.files.length ? `${m.content}\n\nAttached files (read them from disk):\n${m.files.map((f) => "- " + f.path).join("\n")}` : m.content);

async function askInChat(chat, p, model, effort) {
  const pend = chat.pending;
  const onStep = (s) => { addStep(pend, s); if (chat === activeChat) renderLive(); };
  const sess = p.canResume && chat.sessions[p.id];
  if (sess) {
    pend.session = sess.id;
    const res = await streamAsk({ provider: p.id, model, effort, messages: wire(p, chat.messages.slice(sess.seen)), session: sess.id, cwd: chat.cwd, access: chat.access || "standard", memory: chat.memory !== false, ...mcpOf(chat, p), kind: "chat" }, onStep, pend.ctl.signal);
    if (!res.sessionLost) return { res, name: sess.name };
    delete chat.sessions[p.id]; // the tool lost it: start a new one with the whole chat
    addStep(pend, { kind: "warn", text: "The session is gone. Starting a new one with the whole chat" });
    pend.session = "";
  }
  const name = p.canName ? chat.title : "";
  const res = await streamAsk({ provider: p.id, model, effort, messages: wire(p, chat.messages), cwd: chat.cwd, access: chat.access || "standard", memory: chat.memory !== false, ...mcpOf(chat, p), name, kind: "chat" }, onStep, pend.ctl.signal);
  return { res, name };
}

async function sendChat(text) {
  const p = byId[current];
  const chat = activeChat;
  if (!p || chat.pending || !text.trim()) return;
  if (busyElsewhere.has(chat.id)) { toast(SIDE ? "This chat is answering in the main window" : "This chat is answering in the side chat"); return; }
  if (!chats.includes(chat)) {
    chat.title = chat.title || text.trim().replace(/\s+/g, " ").slice(0, 60); chats.unshift(chat);
    if (SIDE) { store.set("activeChat", chat.id); renderSideChats(); window.parent.postMessage({ type: "side-active", id: chat.id }, location.origin); }
  }
  logPrompt(text, chat.title);
  const files = chatAtt.take();
  chat.messages.push(files.length ? { role: "user", content: text, files } : { role: "user", content: text });
  await runTurn(chat, p);
}

// p answers the chat's last message. Returns the answer it added, or null if you stopped it.
async function runTurn(chat, p) {
  const model = modelOf(p), effort = effortOf(p);
  const start = Date.now();
  chat.pending = { provider: p.id, model, effort, start, steps: [], byKey: new Map(), session: "", hidden: !!store.get("liveHidden", false), ctl: new AbortController() };
  saveChats(); renderChatList(); renderChat();
  announceBusy(chat, true);

  const { res, name } = await askInChat(chat, p, model, effort);
  delete chat.pending;
  announceBusy(chat, false);
  if (chat === activeChat) renderLive();
  let ans = null;
  if (res.stopped) chat.messages.push({ role: "note", content: `You stopped ${p.name} after ${secs(Date.now() - start)}. Send again to retry` });
  else chat.messages.push(ans = { role: "assistant", provider: p.id, model, effort, content: res.ok ? res.text || "(empty answer)" : res.error, error: !res.ok, ms: res.ms, tokens: res.usage || null, ...(res.remembered ? { remembered: res.remembered } : {}), ...(res.denied ? { denied: res.denied } : {}), ...(res.changes ? { changes: res.changes } : {}) });
  if (res.remembered) toast(`${p.name} saved ${res.remembered.length === 1 ? "a memory" : res.remembered.length + " memories"}`);
  if (res.ok && res.session && p.canResume) chat.sessions[p.id] = { id: res.session, seen: chat.messages.length, name: name || chat.sessions[p.id]?.name || "" };
  chat.at = Date.now();
  chats = [chat, ...chats.filter((c) => c !== chat)];
  // Answered while you were looking at another chat: mark it, and say so.
  if (activeChat !== chat && !res.stopped) { chat.unread = true; toast(`${p.name} answered in "${clipText(chat.title || "Untitled", 40)}"`); }
  saveChats(); renderChatList();
  if (activeChat === chat) renderChat();
  if (res.ok) checkLimit(p);
  return ans;
}

// ---------- versions of the last answer ----------
// Retry (with any AI) or edit the last prompt: the new answer replaces the last one, and every answer to that
// turn stays as a version you can flip back to. Only the last turn, so later messages never depend on a version.
// Sessions that saw the old answer are dropped (the AI starts a new one with the chat); each version keeps its own.

function lastTurn(chat) {
  const u = chat.messages.findLastIndex((m) => m.role === "user");
  return u < 0 ? null : { u, a: chat.messages.slice(u + 1).find((m) => m.role === "assistant") || null };
}
const answerOnly = ({ versions, v, ...m }) => m;
function versionOf(chat, a, u) {
  const s = chat.sessions[a.provider];
  return { ...answerOnly(a), prompt: chat.messages[u].content, sess: s && s.seen > u ? { ...s } : null };
}
function dropSessionsAfter(chat, u) { for (const [k, s] of Object.entries(chat.sessions)) if (s.seen > u) delete chat.sessions[k]; }

async function rerun(chat, p, prompt = null) {
  if (chat.pending || busyElsewhere.has(chat.id)) { toast("Wait for the answer in progress"); return; }
  const t = lastTurn(chat); if (!t) return;
  const user = chat.messages[t.u];
  const keep = { messages: chat.messages.slice(), content: user.content, sessions: { ...chat.sessions } };
  const versions = !t.a ? [] : t.a.versions ? t.a.versions.map((x, i) => (i === t.a.v ? versionOf(chat, t.a, t.u) : x)) : [versionOf(chat, t.a, t.u)];
  if (prompt !== null) { user.content = prompt; logPrompt(prompt, chat.title); }
  chat.messages.length = t.u + 1;
  dropSessionsAfter(chat, t.u);
  setCurrent(p.id);
  const ans = await runTurn(chat, p);
  if (!ans) { // stopped: put the earlier answer back
    chat.messages.splice(0, Infinity, ...keep.messages); user.content = keep.content; chat.sessions = keep.sessions;
    toast("Stopped. The earlier answer is back");
  } else if (versions.length) {
    ans.versions = [...versions, versionOf(chat, ans, t.u)]; ans.v = ans.versions.length - 1;
  }
  saveChats();
  if (activeChat === chat) renderChat();
}

function pickVersion(chat, a, i) {
  const t = lastTurn(chat);
  if (chat.pending || !t || t.a !== a || !a.versions[i] || i === a.v) return;
  a.versions[a.v] = versionOf(chat, a, t.u);
  const { prompt, sess, ...ans } = a.versions[i];
  for (const k of Object.keys(a)) if (k !== "versions") delete a[k];
  Object.assign(a, ans, { v: i });
  chat.messages[t.u].content = prompt;
  dropSessionsAfter(chat, t.u);
  if (sess) chat.sessions[ans.provider] = { ...sess };
  saveChats(); renderChat();
}

function retryMenu(anchor, a) {
  const list = providers.filter((p) => p.installed).sort((x, y) => (y.id === a.provider) - (x.id === a.provider));
  showMenu(anchor, [{ heading: "Answer again with" }, ...list.map((p) => ({ label: p.name, logo: p, sub: modelText(p, modelOf(p), effortOf(p)), onClick: () => rerun(activeChat, p) }))]);
}

// Edit the last prompt: it goes back in the box, and sending it makes a new version of that turn.
let editing = null; // the chat whose last prompt is in the box
function startEdit(chat) {
  const t = lastTurn(chat); if (!t || chat.pending) return;
  editing = chat;
  input.value = chat.messages[t.u].content; autoGrow(input); input.focus();
  renderEditBar();
}
function stopEdit() { editing = null; renderEditBar(); }
function renderEditBar() {
  const bar = $("#editBar"), on = !!editing && editing === activeChat;
  bar.hidden = !on;
  if (on) bar.innerHTML = `${icon("pencil")}<span>Editing your last message. Sending it keeps the earlier answer as a version</span><span class="grow"></span>`;
  if (on) { const x = document.createElement("button"); x.type = "button"; x.className = "link"; x.textContent = "Cancel"; x.onclick = () => { stopEdit(); input.value = ""; autoGrow(input); }; bar.append(x); }
}

// ---------- files an answer changed ----------
// The server snapshots the chat's folder before and after each answer; this shows the difference.

function changesEl(ch) {
  const add = ch.files.reduce((n, f) => n + (f.add || 0), 0), del = ch.files.reduce((n, f) => n + (f.del || 0), 0);
  const count = ch.files.length + ch.more;
  const box = document.createElement("details"); box.className = "changes";
  box.innerHTML = `<summary>${icon("file")}<span>${count} file${count === 1 ? "" : "s"} changed</span><span class="add">+${add}</span><span class="del">\u2212${del}</span></summary>`;
  const STATUS = { A: "Added", M: "Changed", D: "Deleted" };
  for (const f of ch.files) {
    const row = document.createElement("details"); row.className = "change";
    row.innerHTML = `<summary><span class="st st-${esc(f.status)}" title="${STATUS[f.status] || f.status}">${esc(f.status)}</span><span class="mono path"></span><span class="grow"></span>${f.add === null ? `<span class="muted">binary</span>` : `<span class="add">+${f.add}</span><span class="del">\u2212${f.del}</span>`}</summary>`;
    $(".path", row).textContent = f.path;
    if (f.status !== "D") {
      const open = document.createElement("button"); open.type = "button"; open.className = "icon-btn"; open.title = "Open the file"; open.setAttribute("aria-label", "Open " + f.path); open.innerHTML = icon("external");
      open.onclick = (e) => { e.preventDefault(); openLocalFile(ch.dir.replace(/[\\/]+$/, "") + "/" + f.path); };
      $("summary", row).append(open);
    }
    row.addEventListener("toggle", async () => {
      if (!row.open || row.dataset.loaded) return;
      row.dataset.loaded = "1";
      const pre = document.createElement("pre"); pre.className = "diff mono"; pre.textContent = "Loading"; row.append(pre);
      const r = await api(`/api/changes/diff?${qs({ dir: ch.dir, before: ch.before, after: ch.after, path: f.path })}`);
      if (!r.ok) { pre.textContent = r.error || "Can't show this diff."; return; }
      const lines = r.diff.replace(/\n$/, "").split("\n").filter((l) => !/^(diff --git|index |--- |\+\+\+ |new file mode|deleted file mode)/.test(l));
      pre.innerHTML = lines.map((l) => `<span class="${l.startsWith("@@") ? "hunk" : l[0] === "+" ? "add" : l[0] === "-" ? "del" : ""}">${esc(l) || " "}</span>`).join("") || "No text changes";
    });
    box.append(row);
  }
  if (ch.more) box.insertAdjacentHTML("beforeend", `<div class="muted change-more">and ${ch.more} more</div>`);
  return box;
}

// ---------- slash commands ----------

const COMMANDS = [
  { c: "/ai", a: "name", d: "Switch AI", arg: true },
  { c: "/model", a: "name", d: "Pick a model for this AI", arg: true },
  { c: "/effort", a: "level", d: "How hard this AI thinks", arg: true },
  { c: "/folder", a: "path", d: "Set the folder this chat works in", arg: true },
  { c: "/new", d: "Start a new chat" },
  { c: "/side", d: "Open or close the side chat (Ctrl+\\)" },
  { c: "/team", a: "prompt", d: "Ask several AIs at once, in one page", arg: true },
  { c: "/sessions", d: "Open a session you already have" },
  { c: "/usage", d: "Usage and plan limits" },
  { c: "/skills", a: "filter", d: "Skills and commands you can run", arg: true },
  { c: "/remember", a: "fact", d: "Save something every AI should know", arg: true },
  { c: "/memory", d: "What every AI knows about you" },
  { c: "/google", d: "Gmail, Calendar and Drive for Gemini" },
  { c: "/templates", d: "Saved prompts" },
  { c: "/help", d: "Show all commands" },
];

const input = $("#chatInput");
const slashBox = $("#slash");
let slashItems = [], slashIndex = 0;

function skillsProvider() { return providers.find((p) => p.canListSkills && p.installed); }

function loadSkills() {
  const p = skillsProvider();
  if (!p || skills.loaded) return Promise.resolve();
  if (!skills.loading) {
    skills.loading = api(`/api/skills?provider=${p.id}`).then((r) => {
      skills.loading = null;
      if (r.ok) Object.assign(skills, { list: r.skills || [], commands: r.commands || [], loaded: true, provider: p.id });
      else toast(r.error || "Couldn't load skills");
      renderSlash();
    });
  }
  return skills.loading;
}

function skillOptions(filter, limit) {
  const p = byId[skills.provider];
  const f = filter.toLowerCase();
  const names = [...new Set([...skills.list, ...skills.commands])].filter((s) => s.toLowerCase().includes(f));
  return names.slice(0, limit).map((s) => ({
    group: `${p.name} skills and commands`, c: "/" + s, d: skills.list.includes(s) ? "Skill" : "Command",
    pick: () => { if (current !== p.id) { setCurrent(p.id); toast(`Switched to ${p.name}`); } input.value = `/${s} `; afterInput(); },
  }));
}

function buildSlash(v) {
  if (!v.startsWith("/") || v.includes("\n")) return [];
  const sp = v.indexOf(" ");
  const cmd = (sp < 0 ? v : v.slice(0, sp)).toLowerCase();
  const arg = sp < 0 ? "" : v.slice(sp + 1);
  const p = byId[current];
  if (sp < 0) {
    const local = COMMANDS.filter((c) => c.c.startsWith(cmd)).map((c) => ({
      group: "Commands", c: c.c, a: c.a, d: c.d,
      pick: () => { if (c.arg) { input.value = c.c + " "; afterInput(); if (c.c === "/skills") loadSkills(); } else { input.value = ""; afterInput(); runCommand(c.c, ""); } },
    }));
    if (cmd.length > 1 && skills.loaded) local.push(...skillOptions(cmd.slice(1), 8));
    return local;
  }
  if (cmd === "/ai") {
    return providers.filter((x) => (x.id + " " + x.name).toLowerCase().includes(arg.toLowerCase())).map((x) => ({
      group: "Switch AI", c: x.name, d: x.goodFor || "", pick: () => { input.value = ""; afterInput(); setCurrent(x.id); toast(`Switched to ${x.name}`); },
    }));
  }
  if (cmd === "/model" && p) {
    const f = arg.trim().toLowerCase();
    const items = p.models.filter((m) => (m.id + " " + m.label).toLowerCase().includes(f)).map((m) => ({
      group: `${p.name} models`, c: m.label, a: m.id, d: m.id === modelOf(p) ? "In use" : "",
      pick: () => { input.value = ""; afterInput(); setModel(p, m.id); toast(`${p.name}: ${m.label}`); },
    }));
    if (f && /^[\w.:\-\/]+$/.test(arg.trim()) && !p.models.some((m) => m.id === arg.trim())) {
      items.push({ group: `${p.name} models`, c: `Use "${arg.trim()}"`, d: "Any model name the tool accepts", pick: () => { input.value = ""; afterInput(); setModel(p, arg.trim()); toast(`${p.name}: ${arg.trim()}`); } });
    }
    return items;
  }
  if (cmd === "/effort" && p) {
    if (!(p.efforts || []).length) return [{ group: "Effort", c: `${p.name} has no effort setting here`, d: "", pick: () => {} }];
    return ["", ...p.efforts].filter((e) => (e || "default").includes(arg.trim().toLowerCase())).map((e) => ({
      group: `${p.name} effort`, c: e ? cap(e) : "Default", d: e === effortOf(p) ? "In use" : e ? "" : "The tool's own setting",
      pick: () => { input.value = ""; afterInput(); setEffort(p, e); toast(`${p.name}: ${e ? cap(e) : "default"} effort`); },
    }));
  }
  if (cmd === "/folder") {
    const f = arg.trim();
    const items = [{ group: "Folder", c: "Empty temp folder", d: activeChat.cwd ? "" : "In use", pick: () => { input.value = ""; afterInput(); setFolder(activeChat, ""); } }];
    for (const r of recentFolders.filter((x) => x.toLowerCase().includes(f.toLowerCase()))) {
      items.push({ group: "Recent folders", c: baseName(r), a: r, d: r === activeChat.cwd ? "In use" : "", pick: () => { input.value = ""; afterInput(); setFolder(activeChat, r); } });
    }
    if (f) items.unshift({ group: "Folder", c: `Use "${f}"`, d: "Press Enter", pick: async () => { const err = await setFolder(activeChat, f); if (err) toast(err); else { input.value = ""; afterInput(); } } });
    return items;
  }
  if (cmd === "/skills") {
    if (!skillsProvider()) return [{ group: "Skills", c: "No AI here can list skills", d: "", pick: () => {} }];
    if (!skills.loaded) { loadSkills(); return [{ group: "Skills", c: "Loading skills", d: "First time takes a few seconds", pick: () => {} }]; }
    const opts = skillOptions(arg.trim(), 60);
    return opts.length ? opts : [{ group: "Skills", c: "No match", d: "", pick: () => {} }];
  }
  return [];
}

function renderSlash() {
  slashItems = buildSlash(input.value);
  if (!slashItems.length) { slashBox.hidden = true; return; }
  slashIndex = Math.min(slashIndex, slashItems.length - 1);
  slashBox.innerHTML = "";
  let group = null;
  slashItems.forEach((it, i) => {
    if (it.group !== group) { group = it.group; slashBox.insertAdjacentHTML("beforeend", `<div class="grp">${esc(group)}</div>`); }
    const o = document.createElement("div");
    o.className = "opt" + (i === slashIndex ? " on" : "");
    o.setAttribute("role", "option");
    o.innerHTML = `<span class="c">${esc(it.c)}</span>${it.a ? `<span class="a">${esc(it.a)}</span>` : ""}<span class="d">${esc(it.d || "")}</span>`;
    o.onmousedown = (e) => { e.preventDefault(); it.pick(); };
    o.onmousemove = () => { if (slashIndex !== i) { slashIndex = i; $$(".opt", slashBox).forEach((x, j) => x.classList.toggle("on", j === i)); } };
    slashBox.appendChild(o);
  });
  slashBox.hidden = false;
  const on = $(".opt.on", slashBox); if (on) on.scrollIntoView({ block: "nearest" });
}

function afterInput() { autoGrow(input); slashIndex = 0; renderSlash(); input.focus(); }

// Runs a local command. Returns false for anything else, which then goes to the AI as a normal message
// (so a tool's own commands and skills, like /review in Claude, still work).
function runCommand(cmd, arg) {
  switch (cmd) {
    case "/ai": {
      const p = providers.find((x) => x.id === arg.toLowerCase() || x.name.toLowerCase() === arg.toLowerCase());
      if (p) { setCurrent(p.id); toast(`Switched to ${p.name}`); } else { input.value = "/ai "; afterInput(); }
      return true;
    }
    case "/model": {
      const p = byId[current];
      if (arg && p && /^[\w.:\-\/]+$/.test(arg)) { setModel(p, arg); toast(`${p.name}: ${modelLabel(p, arg)}`); }
      else { input.value = "/model "; afterInput(); }
      return true;
    }
    case "/effort": {
      const p = byId[current];
      const e = arg.toLowerCase() === "default" ? "" : arg.toLowerCase();
      if (p && (e === "" ? arg : (p.efforts || []).includes(e))) { setEffort(p, e); toast(`${p.name}: ${e ? cap(e) : "default"} effort`); }
      else { input.value = "/effort "; afterInput(); }
      return true;
    }
    case "/folder": if (arg) setFolder(activeChat, arg).then((e) => e && toast(e)); else openFolderDialog(); return true;
    case "/new": newChat(); return true;
    case "/side": if (SIDE) window.parent.postMessage({ type: "close-side" }, location.origin); else toggleSide(); return true;
    case "/team": case "/compare": showView("team"); $("#cmpInput").value = arg; if (arg) $("#cmpForm").requestSubmit(); else $("#cmpInput").focus(); return true;
    case "/sessions": $("#sessFolder").value = activeChat.cwd || ""; showView("sessions"); return true;
    case "/usage": showView("usage"); return true;
    case "/skills": input.value = "/skills " + arg; afterInput(); loadSkills(); return true;
    case "/help": input.value = "/"; afterInput(); return true;
    case "/templates": templateMenu($("#tplBtn")); return true;
    case "/memory": showView("memory"); return true;
    case "/google": showView("google"); return true;
    case "/remember":
      if (!arg) { input.value = "/remember "; afterInput(); return true; }
      post("/api/memory/save", { content: arg, category: "other" }).then((r) => toast(r.ok ? "Saved to memory" : r.error || "Couldn't save"));
      return true;
  }
  return false;
}

input.addEventListener("input", () => { autoGrow(input); slashIndex = 0; renderSlash(); });
input.addEventListener("blur", () => setTimeout(() => (slashBox.hidden = true), 120));
input.addEventListener("focus", renderSlash);
input.addEventListener("keydown", (e) => {
  const open = !slashBox.hidden && slashItems.length;
  if (open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
    e.preventDefault();
    slashIndex = (slashIndex + (e.key === "ArrowDown" ? 1 : -1) + slashItems.length) % slashItems.length;
    renderSlash(); return;
  }
  if (open && e.key === "Escape") { e.preventDefault(); slashBox.hidden = true; return; }
  if (open && e.key === "Tab") { e.preventDefault(); slashItems[slashIndex].pick(); return; }
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    const v = input.value.trim();
    const [cmd, ...rest] = v.split(/\s+/);
    const known = COMMANDS.some((c) => c.c === cmd.toLowerCase());
    // A typed command with its argument runs directly; otherwise Enter picks the highlighted option.
    if (open && !(known && rest.length && !["/model", "/effort", "/folder", "/ai", "/skills"].includes(cmd.toLowerCase()))) { slashItems[slashIndex].pick(); return; }
    $("#chatForm").requestSubmit();
  }
});

$("#chatForm").onsubmit = (e) => {
  e.preventDefault();
  let v = input.value;
  if (activeChat.pending) return;
  if (chatAtt.uploading) { toast("Wait for the files to finish uploading"); return; }
  if (!v.trim() && chatAtt.files.length) v = "Look at the attached files.";
  if (!v.trim()) return;
  const m = /^(\/\w+)(?:\s+([\s\S]*))?$/.exec(v.trim());
  if (m && COMMANDS.some((c) => c.c === m[1].toLowerCase())) {
    input.value = ""; autoGrow(input); slashBox.hidden = true;
    runCommand(m[1].toLowerCase(), (m[2] || "").trim());
    return;
  }
  // Gmail, Calendar or Drive asked of an AI that can't reach them: offer the one that can. Enter again sends anyway.
  if (GOOGLE_WORDS.test(v) && googleHinted !== v && googleHint(v)) { googleHinted = v; return; }
  googleHinted = "";
  input.value = ""; autoGrow(input); slashBox.hidden = true; drawChatPreview();
  if (editing === activeChat) { stopEdit(); rerun(activeChat, byId[current], v); return; }
  sendChat(v);
};

// ---------- team ----------
// Several AIs on one prompt, in one page. Three ways to work together:
//   parallel: each answers on its own, side by side.
//   relay:    the first answers, each next one improves the answer so far, the lead goes last.
//   review:   each answers, then the lead reads all the answers and writes one merged answer.
// A team run is saved as a chat (chat.team), so earlier runs stay in the chat list and follow-ups go
// to the whole team with what was said before.

const cmpOn = store.get("compareOn", {});
const TEAM_MODES = {
  parallel: { label: "Side by side", help: "Each AI answers on its own" },
  relay: { label: "Relay", lead: "Finished by", help: "The first answers, each next one improves it, the lead writes the final answer" },
  review: { label: "Answer, then merge", lead: "Merged by", help: "Each AI answers, then the lead compares the answers and writes one" },
};
let teamMode = store.get("teamMode", "parallel");
let teamLead = store.get("teamLead", "claude");
let teamChat = null;
const teamDraft = () => ({ ...draft(), cwd: "", team: true });
const members = () => providers.filter((p) => cmpOn[p.id] !== false && p.installed);
const leadOf = (list) => list.find((p) => p.id === teamLead) || list[0];

function renderCompare() { // the member cards: who is on the team, with which model and effort
  const box = $("#cmpPick"); box.innerHTML = "";
  for (const p of providers) {
    const on = cmpOn[p.id] !== false && p.installed;
    const card = document.createElement("label"); card.className = "cmp-card" + (on ? "" : " off");
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = on; cb.disabled = !p.installed;
    cb.setAttribute("aria-label", p.name);
    cb.onchange = () => { cmpOn[p.id] = cb.checked; store.set("compareOn", cmpOn); renderCompare(); renderTeamSetup(); };
    card.append(cb, logo(p));
    const sel = document.createElement("select"); sel.className = "select sm"; sel.setAttribute("aria-label", `${p.name} model`);
    fillModelSelect(sel, p);
    card.append(sel);
    if ((p.efforts || []).length) {
      const es = document.createElement("select"); es.className = "select sm"; es.setAttribute("aria-label", `${p.name} effort`);
      fillEffortSelect(es, p);
      card.append(es);
    }
    card.title = p.installed ? [p.name, p.goodFor].filter(Boolean).join(" · ") : `${p.name}: not installed. ${p.login}`;
    box.appendChild(card);
  }
}

function renderTeamSetup() {
  segPick($("#teamMode"), "mode", teamMode, (v) => { teamMode = v; store.set("teamMode", v); renderTeamSetup(); });
  const list = members(), mode = TEAM_MODES[teamMode];
  const pick = $("#teamLead"); pick.innerHTML = "";
  for (const p of list) {
    const b = document.createElement("button"); b.type = "button"; b.dataset.lead = p.id;
    b.setAttribute("role", "radio"); b.title = p.name; b.setAttribute("aria-label", p.name);
    b.append(logo(p)); pick.appendChild(b);
  }
  segPick(pick, "lead", leadOf(list)?.id, (v) => { teamLead = v; store.set("teamLead", v); renderTeamSetup(); });
  $("#teamLeadWrap").hidden = !mode.lead || list.length < 2;
  $("#teamLeadLabel").textContent = mode.lead || "";
  const order = teamMode === "relay" && list.length > 1 ? ` · Order: ${relayOrder(list).map((p) => p.name).join(" → ")}` : "";
  $("#teamHelp").textContent = `${mode.label}: ${mode.help}${order}`;
}
const relayOrder = (list) => { const lead = leadOf(list); return [...list.filter((p) => p !== lead), lead]; };

function renderTeamBar() {
  const c = teamChat;
  $("#teamTitle").textContent = c.title || "Team";
  const b = $("#teamFolder");
  b.innerHTML = icon("folder") + `<span>${esc(folderName(c.cwd))}</span>`;
  b.title = c.cwd ? `The team works in ${c.cwd}` : "The team works in an empty temp folder";
  const sel = $("#teamAccess"); sel.innerHTML = "";
  const levels = new Set(providers.flatMap((p) => p.access || []));
  sel.hidden = !levels.size;
  for (const k of Object.keys(ACCESS)) if (levels.has(k)) sel.add(new Option(ACCESS[k].label, k, false, k === (c.access || "standard")));
  sel.title = ACCESS[c.access || "standard"].help;
  sel.classList.toggle("warn", c.access === "full");
  renderMemBtn($("#teamMemBtn"), c);
  const busy = !!c.pending;
  $("#cmpSend").hidden = busy; $("#teamStop").hidden = !busy;
}
$("#teamAccess").onchange = (e) => {
  const v = e.target.value, c = teamChat;
  if (v === "full" && !confirm("Full access turns off every permission check for every AI on this team.\n\nThey can then run any command and change or delete any file your Windows account can reach. Turn it on for this team?")) { renderTeamBar(); return; }
  c.access = v === "standard" ? undefined : v;
  if (chats.includes(c)) saveChats();
  renderTeamBar(); toast(ACCESS[v].label);
};
$("#teamFolder").onclick = async () => {
  const v = await askText({ title: "Folder for this team", help: "Every AI on the team works in this folder. Leave it empty for an empty temp folder", value: teamChat.cwd || "", placeholder: "C:\\Users\\you\\project", ok: "Use folder" });
  if (v === null) return;
  const err = await setFolder(teamChat, v);
  if (err) toast(err);
};
$("#teamNew").onclick = () => { teamChat = teamDraft(); renderChatList(); renderTeam(); $("#cmpInput").focus(); };
$("#teamStop").onclick = () => { if (teamChat.pending) teamChat.pending.ctl.abort(); };

function openTeam(c) {
  teamChat = c;
  if (c.unread) { delete c.unread; saveChats(); }
  renderChatList(); renderTeam(); showView("team");
}

// One answer card. ui.body shows steps while it works, then the answer.
function teamCol(p, model, effort, label) {
  const col = document.createElement("div"); col.className = "col";
  const head = document.createElement("div"); head.className = "head";
  head.append(logo(p, "md"));
  head.insertAdjacentHTML("beforeend", `<span>${esc(p.name)}</span><span class="m">${esc(modelText(p, model, effort))}</span><span class="grow"></span>${label ? `<span class="step-no">${esc(label)}</span>` : ""}`);
  const body = document.createElement("div"); body.className = "body";
  const foot = document.createElement("div"); foot.className = "foot";
  col.append(head, body, foot);
  return { col, body, foot };
}

function fillCol(ui, m, prompt) {
  const p = byId[m.provider] || { name: m.provider, color: "#888" };
  ui.body.className = "body" + (m.error ? " err" : " md");
  if (m.error) ui.body.textContent = m.content; else ui.body.innerHTML = md(m.content);
  ui.foot.innerHTML = `<span class="light ${m.error ? "fail" : "done"}" style="--pc:${esc(p.color)}"></span><span class="timer">${m.ms ? secs(m.ms) : ""}</span>${m.tokens ? `<span class="mono">${num(m.tokens.in + m.tokens.out)} tokens</span>` : ""}<span class="grow"></span>`;
  if (m.remembered) ui.foot.insertAdjacentHTML("beforeend", `<span class="remembered" title="${esc(m.remembered.join("\n"))}">${icon("brain")}Saved to memory</span>`);
  const cp = document.createElement("button"); cp.innerHTML = icon("copy") + "Copy"; cp.onclick = () => copyText(m.content);
  ui.foot.append(cp);
  if (!m.error && byId[m.provider]) {
    const cont = document.createElement("button"); cont.innerHTML = icon("continue") + "Continue in chat";
    cont.title = `Open a chat with ${p.name} that starts from this answer`;
    cont.onclick = () => {
      const chat = { ...draft(), cwd: teamChat.cwd || "", access: teamChat.access, title: prompt.replace(/\s+/g, " ").slice(0, 60) };
      chat.messages = [{ role: "user", content: prompt }, { role: "assistant", provider: m.provider, model: m.model, effort: m.effort, content: m.content, ms: m.ms, tokens: m.tokens || null }];
      chats.unshift(chat); saveChats();
      setCurrent(m.provider); openChat(chat); showView("chat");
    };
    ui.foot.append(cont);
  }
}

function drawSlot(slot) {
  const ui = slot.ui;
  if (!ui || !ui.col.isConnected) return;
  const p = byId[slot.provider];
  if (!slot.start) { ui.body.innerHTML = `<span class="wait">${esc(slot.waitText)}</span>`; ui.foot.innerHTML = ""; return; }
  if (!ui.foot.querySelector(".timer[data-start]")) { ui.foot.innerHTML = liveLight(p, slot.start); tick(); }
  const steps = slot.live.steps.filter((st) => !NOISE_STEP.test(st.text));
  const text = liveText(slot.live);
  if (text) { ui.body.className = "body md"; ui.body.innerHTML = md(text); return; }
  ui.body.className = "body";
  const ol = document.createElement("ol"); ol.className = "steps";
  if (!steps.length) ol.innerHTML = `<li class="step"><span class="mark active"></span><span class="t">Starting ${esc(p.command || p.name)}</span></li>`;
  steps.slice(-8).forEach((st, i, arr) => {
    const li = document.createElement("li"); li.className = `step k-${st.kind}`;
    li.innerHTML = `<span class="mark ${st.state || (i === arr.length - 1 ? "active" : "done")}"></span><span class="t"></span>`;
    $(".t", li).textContent = stepText(st) || "Thinking";
    ol.append(li);
  });
  ui.body.replaceChildren(ol);
  ui.body.scrollTop = ui.body.scrollHeight;
}

const STAGE_LABEL = (m, round) => m.stage === "merge" ? "Merged answer" : m.stage === "relay" ? `Step ${m.step + 1}${m.step + 1 === round.steps ? " · final" : ""}` : "";

function renderTeam() {
  if (!teamChat) teamChat = teamDraft();
  renderTeamBar(); renderTeamSetup();
  const box = $("#teamThread");
  const stick = box.scrollTop + box.clientHeight >= box.scrollHeight - 24;
  box.innerHTML = "";
  const c = teamChat;
  if (!c.messages.length && !c.pending) {
    box.innerHTML = `<div class="team-empty"><h2>Put a team on one prompt</h2><p>Pick the AIs above and how they work together. Side by side shows each answer, Relay passes one answer down the line to improve it, and Answer, then merge has the lead combine the best parts</p></div>`;
    return;
  }
  const rounds = new Map(); // round -> {user, answers[], merge, steps}
  for (const m of c.messages) {
    if (m.role === "user") rounds.set(m.round, { user: m, answers: [], merge: null, steps: m.steps || 0, notes: [] });
    else if (m.role === "note") (rounds.get(m.round) || { notes: [] }).notes.push(m);
    else if (rounds.has(m.round)) (m.stage === "merge" ? (rounds.get(m.round).merge = m) : rounds.get(m.round).answers.push(m));
  }
  const slots = c.pending ? c.pending.slots : [];
  for (const [n, r] of rounds) {
    const sec = document.createElement("section"); sec.className = "team-round";
    const mode = TEAM_MODES[r.user.mode] || TEAM_MODES.parallel;
    sec.innerHTML = `<div class="msg user"><div class="bubble"></div></div><div class="round-meta muted">${esc(mode.label)}${r.user.lead && mode.lead ? ` · ${esc(mode.lead.toLowerCase())} ${esc((byId[r.user.lead] || {}).name || r.user.lead)}` : ""}</div>`;
    fillBubble($(".bubble", sec), r.user.content);
    if (r.user.files && r.user.files.length) $(".msg.user", sec).append(filesRow(r.user.files));
    const grid = document.createElement("div"); grid.className = "cmp-grid";
    for (const m of r.answers) {
      const p = byId[m.provider] || { name: m.provider, color: "#888" };
      const ui = teamCol(p, m.model, m.effort, STAGE_LABEL(m, r));
      fillCol(ui, m, r.user.content); grid.append(ui.col);
    }
    for (const s of slots) if (s.round === n && s.stage !== "merge") {
      const p = byId[s.provider];
      s.ui = teamCol(p, s.model, s.effort, STAGE_LABEL(s, r)); grid.append(s.ui.col);
    }
    sec.append(grid);
    const mergeSlot = slots.find((s) => s.round === n && s.stage === "merge");
    if (r.merge || mergeSlot) {
      const m = r.merge || mergeSlot, p = byId[m.provider] || { name: m.provider, color: "#888" };
      const ui = teamCol(p, m.model, m.effort, "Merged answer"); ui.col.classList.add("final");
      if (r.merge) fillCol(ui, r.merge, r.user.content); else mergeSlot.ui = ui;
      sec.append(ui.col);
    }
    for (const note of r.notes) sec.insertAdjacentHTML("beforeend", `<div class="msg note">${esc(note.content)}</div>`);
    box.append(sec);
  }
  // Running columns are drawn now that they're on the page (drawSlot skips columns that aren't).
  for (const s of slots) drawSlot(s);
  if (stick || c.pending) box.scrollTop = box.scrollHeight;
}

// What each AI is told about earlier rounds: the prompts and the answers that count
// (every answer side by side, the last relay step, or the merged answer).
function teamHistory(c) {
  const out = [];
  const users = new Map(c.messages.filter((m) => m.role === "user").map((m) => [m.round, m]));
  for (const m of c.messages) {
    if (m.role === "user") { out.push({ role: "user", content: withFiles(m) }); continue; }
    if (m.role !== "assistant" || m.error) continue;
    const u = users.get(m.round) || {};
    const counts = u.mode === "review" ? m.stage === "merge" : u.mode === "relay" ? m.step + 1 === u.steps : true;
    if (counts) out.push({ role: "assistant", content: m.content, name: (byId[m.provider] || {}).name || m.provider });
  }
  return out;
}
const asWire = (p, m) => ({ role: "assistant", content: m.content, name: (byId[m.provider] || {}).name || m.provider });

async function runSlot(c, slot, messages) {
  const p = byId[slot.provider];
  slot.start = Date.now();
  drawSlot(slot);
  let frame = 0;
  const res = await streamAsk({ provider: p.id, model: slot.model, effort: slot.effort, messages, cwd: c.cwd, access: c.access || "standard", memory: c.memory !== false, kind: "team" },
    (s) => { addStep(slot.live, s); if (!frame) frame = requestAnimationFrame(() => { frame = 0; drawSlot(slot); }); }, c.pending.ctl.signal);
  cancelAnimationFrame(frame);
  if (res.stopped) return null;
  const m = { role: "assistant", provider: p.id, model: slot.model, effort: slot.effort, content: res.ok ? res.text || "(empty answer)" : res.error, error: !res.ok, ms: res.ms, tokens: res.usage || null, round: slot.round, stage: slot.stage, ...(res.remembered ? { remembered: res.remembered } : {}) };
  if (slot.stage === "relay") m.step = slot.step;
  c.messages.push(m);
  c.pending.slots = c.pending.slots.filter((s) => s !== slot);
  saveChats();
  if (c === teamChat) renderTeam();
  return m;
}

async function sendTeam(prompt) {
  const c = teamChat;
  const list = members();
  if (!prompt.trim() || c.pending) return;
  if (!list.length) { toast("Pick at least one AI for the team"); return; }
  const mode = list.length < 2 ? "parallel" : teamMode;
  const lead = leadOf(list);
  const order = mode === "relay" ? relayOrder(list) : list;
  const round = c.messages.filter((m) => m.role === "user").length + 1;
  const hist = teamHistory(c);
  if (!chats.includes(c)) { c.title = c.title || prompt.trim().replace(/\s+/g, " ").slice(0, 60); chats.unshift(c); }
  logPrompt(prompt, c.title);
  const files = teamAtt.take();
  c.messages.push({ role: "user", content: prompt, ...(files.length ? { files } : {}), round, mode, lead: mode === "parallel" ? undefined : lead.id, steps: mode === "relay" ? order.length : undefined });
  const slot = (p, stage, step, waitText) => ({ round, stage, step, provider: p.id, model: modelOf(p), effort: effortOf(p), start: 0, waitText, live: { steps: [], byKey: new Map(), session: "" } });
  const slots = order.map((p, i) => slot(p, mode === "relay" ? "relay" : "answer", i, i ? `Waits for ${order[i - 1].name}` : "Starting"));
  if (mode === "review") slots.push(slot(lead, "merge", 0, "Waits for the answers"));
  c.pending = { start: Date.now(), ctl: new AbortController(), slots };
  saveChats(); renderChatList(); renderTeam(); announceBusy(c, true); tick();
  const ask = [...hist, { role: "user", content: withFiles(c.messages.find((m) => m.role === "user" && m.round === round)) }];

  if (mode === "relay") {
    let prev = null;
    for (const [i, s] of slots.entries()) {
      if (c.pending.ctl.signal.aborted) break;
      const p = byId[s.provider];
      const msgs = !prev ? ask : [...ask, asWire(p, prev), { role: "user", content:
        `You are step ${i + 1} of ${slots.length} in a relay between AIs. Above is the answer so far, from ${byId[prev.provider].name}. ` +
        `Check it, fix mistakes, fill gaps and keep what is good. Reply with the complete improved answer only, not a list of changes.` +
        (i === slots.length - 1 ? " You are the last step, so write the final answer." : "") }];
      const m = await runSlot(c, s, msgs);
      if (m && !m.error) prev = m;
    }
  } else {
    const answers = (await Promise.all(slots.filter((s) => s.stage === "answer").map((s) => runSlot(c, s, ask)))).filter((m) => m && !m.error);
    const merge = slots.find((s) => s.stage === "merge");
    if (merge && !c.pending.ctl.signal.aborted) {
      if (answers.length < 2) {
        c.pending.slots = c.pending.slots.filter((s) => s !== merge);
        c.messages.push({ role: "note", round, content: answers.length ? "Only one answer came in, so there is nothing to merge" : "No answers came in to merge" });
      } else {
        await runSlot(c, merge, [...ask, ...answers.map((m) => asWire(byId[merge.provider], m)), { role: "user", content:
          `Above are answers from ${answers.map((m) => byId[m.provider].name).join(", ")} to the same prompt. ` +
          `Start with one or two sentences on where they disagree or what one of them got wrong, if anything. ` +
          `Then write the single best answer, using the strongest parts of each.` }]);
      }
    }
  }
  const stopped = c.pending.ctl.signal.aborted;
  delete c.pending;
  if (stopped) c.messages.push({ role: "note", round, content: "You stopped the team. Send again to retry" });
  announceBusy(c, false);
  c.at = Date.now();
  chats = [c, ...chats.filter((x) => x !== c)];
  if ((teamChat !== c || !$("#view-team").classList.contains("on")) && !stopped) { c.unread = true; toast(`The team answered in "${clipText(c.title || "Untitled", 40)}"`); }
  saveChats(); renderChatList();
  if (c === teamChat) renderTeam();
  for (const p of list) checkLimit(p);
}

$("#cmpForm").onsubmit = (e) => {
  e.preventDefault();
  const t = $("#cmpInput");
  let v = t.value;
  if (teamChat.pending) return;
  if (teamAtt.uploading) { toast("Wait for the files to finish uploading"); return; }
  if (!v.trim() && teamAtt.files.length) v = "Look at the attached files.";
  if (!v.trim()) return;
  t.value = ""; autoGrow(t); drawTeamPreview();
  sendTeam(v);
};
$("#cmpInput").addEventListener("input", (e) => autoGrow(e.target));
$("#cmpInput").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("#cmpForm").requestSubmit(); } });

// ---------- sessions ----------

let sessProvider = store.get("sessProvider", null);

function renderSessTabs() {
  const box = $("#sessTabs"); box.innerHTML = "";
  const list = providers.filter((p) => p.canListSessions);
  if (!byId[sessProvider] || !byId[sessProvider].canListSessions) sessProvider = (list[0] || {}).id;
  for (const p of list) {
    const b = document.createElement("button"); b.type = "button";
    b.className = p.id === sessProvider ? "on" : ""; b.setAttribute("role", "tab");
    b.append(logo(p), Object.assign(document.createElement("span"), { textContent: p.name }));
    b.onclick = () => { sessProvider = p.id; store.set("sessProvider", p.id); loadSessions(); };
    box.appendChild(b);
  }
}

let sessReq = 0;
async function loadSessions() {
  renderSessTabs();
  const p = byId[sessProvider];
  const list = $("#sessList"), note = $("#sessNote");
  list.innerHTML = "";
  if (!p) { note.textContent = "None of your AIs can list sessions"; return; }
  note.textContent = `Looking for ${p.name} sessions`;
  const folder = $("#sessFolder").value.trim();
  const req = ++sessReq;
  const r = await api(`/api/sessions?provider=${p.id}&cwd=${encodeURIComponent(folder)}`);
  if (req !== sessReq) return;
  if (!r.ok) { note.textContent = r.error; return; }
  const where = r.scope === "folder" ? `in ${r.folder}` : "on this computer, from every folder";
  note.textContent = r.sessions.length ? `${r.sessions.length} ${p.name} sessions ${where}` : `No ${p.name} sessions ${where}`;
  const isTemp = /ai-orchestrator-workdir$/.test(r.folder || "");
  for (const s of r.sessions) {
    const li = document.createElement("li");
    li.innerHTML = `<div class="tt"><div>${esc(s.title)}</div><div class="mono">${esc(s.updated ? ago(s.updated) : "")} · ${esc(shortId(s.id))}</div></div>`;
    const acts = document.createElement("div"); acts.className = "acts";
    if (p.resumeHint) {
      const t = document.createElement("button"); t.className = "icon-btn"; t.innerHTML = icon("terminal");
      t.title = "Copy the command to continue in a terminal"; t.setAttribute("aria-label", t.title);
      t.onclick = () => copyText(resumeCommand(p, s.id, r.scope === "folder" && !isTemp ? r.folder : ""), "Terminal command copied");
      acts.append(t);
    }
    if (p.canResume) {
      const b = document.createElement("button"); b.className = "btn"; b.textContent = "Continue here";
      b.onclick = async () => {
        const cwd = isTemp ? "" : r.folder;
        const title = s.title.slice(0, 60);
        const chat = { ...draft(), title, cwd };
        const where = `${p.name} command line tool (${p.command})`;
        let msgs = [];
        if (p.canLoadHistory) {
          b.disabled = true; b.textContent = "Loading";
          const h = await api(`/api/history?provider=${p.id}&session=${encodeURIComponent(s.id)}&cwd=${encodeURIComponent(cwd)}`);
          if (h.ok) msgs = h.messages.map((m) => ({ ...m, provider: p.id, fromSession: true }));
        }
        chat.messages = msgs.length
          ? [{ role: "note", content: `Last ${msgs.length} messages of the ${where} session "${title}"` }, ...msgs, { role: "note", content: "New messages continue the same session" }]
          : [{ role: "note", content: `Continuing the ${where} session "${title}". Its earlier messages are kept by that tool, not shown here` }];
        chat.sessions[p.id] = { id: s.id, seen: chat.messages.length, name: title };
        chats.unshift(chat); activeChat = chat; saveChats();
        setCurrent(p.id); renderChatList(); showView("chat");
      };
      acts.append(b);
    }
    li.append(acts);
    list.appendChild(li);
  }
}
$("#sessFolderForm").onsubmit = (e) => { e.preventDefault(); loadSessions(); };

// ---------- usage ----------
// One stacked column per day (one segment per AI), a ranked list by AI, a table by model (also the chart's
// table view), the latest answers, and what's left on each plan. Compared with the period before.

const limitCache = {};
let usageDays = store.get("usageDays", 14);
let usageMetric = store.get("usageMetric", "answers");
let usageRows = [];

const METRICS = {
  answers: { title: "Answers per day", value: (r) => (r.ok ? 1 : 0), fmt: (v) => String(Math.round(v)) },
  tokens: { title: "Tokens per day", value: (r) => (r.in || 0) + (r.out || 0), fmt: (v) => num(Math.round(v)) },
  time: { title: "Time the AIs worked per day", value: (r) => (r.ok ? (r.ms || 0) / 60000 : 0), fmt: (v) => (v >= 10 ? Math.round(v) : v.toFixed(1)) + " min" },
};

function segPick(box, attr, value, onPick) {
  for (const b of $$("button", box)) {
    const on = b.dataset[attr] === String(value);
    b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on));
    b.onclick = () => onPick(b.dataset[attr]);
  }
}

const dayStart = (offset = 0) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - offset); return d; };
function dayKey(t) { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; }

async function loadUsage() {
  segPick($("#usageDays"), "days", usageDays, (v) => { usageDays = Number(v); store.set("usageDays", usageDays); loadUsage(); });
  segPick($("#usageMetric"), "metric", usageMetric, (v) => { usageMetric = v; store.set("usageMetric", v); renderUsage(); });
  const r = await api("/api/usage?days=" + usageDays * 2); // twice the period, for "vs the period before"
  usageRows = r.ok ? r.rows : [];
  renderUsage();
  renderLimits(false);
}

function renderUsage() {
  const cut = dayStart(usageDays - 1).getTime(), before = dayStart(usageDays * 2 - 1).getTime();
  const now = usageRows.filter((r) => r.t >= cut), prev = usageRows.filter((r) => r.t >= before && r.t < cut);
  segPick($("#usageMetric"), "metric", usageMetric, (v) => { usageMetric = v; store.set("usageMetric", v); renderUsage(); });
  renderStats(now, prev); renderChart(now); renderByAi(now); renderModelTable(now); renderRecent(now);
}

function summary(rows) {
  const ok = rows.filter((r) => r.ok);
  return {
    n: ok.length, all: rows.length,
    avg: ok.length ? ok.reduce((a, r) => a + (r.ms || 0), 0) / ok.length : 0,
    tin: rows.reduce((a, r) => a + (r.in || 0), 0), tout: rows.reduce((a, r) => a + (r.out || 0), 0),
    cmp: ok.filter((r) => r.kind === "compare").length,
  };
}

// "+12 vs the 14 days before". Neutral ink: more answers isn't good or bad by itself.
function delta(cur, old, { fmt = (v) => String(v), lowerIsBetter = false, pct = false } = {}) {
  if (!old) return cur ? `New in this period` : "";
  const d = cur - old;
  if (Math.abs(d) < 1e-9) return `Same as the ${usageDays} days before`;
  const text = pct ? `${d > 0 ? "+" : ""}${Math.round((d / old) * 100)}%` : `${d > 0 ? "+" : "−"}${fmt(Math.abs(d))}`;
  const good = lowerIsBetter ? d < 0 : null;
  return `<span class="${good === true ? "up-good" : good === false ? "up-bad" : ""}">${text}</span> vs the ${usageDays} days before`;
}

function renderStats(now, prev) {
  const a = summary(now), b = summary(prev);
  const rate = (s) => (s.all ? (s.n / s.all) * 100 : 0);
  const stat = (l, v, s) => `<div class="stat"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s || "&nbsp;"}</div></div>`;
  $("#usageStats").innerHTML =
    stat("Answers", a.n.toLocaleString("en-US"), delta(a.n, b.n, { pct: true }) || (a.cmp ? `${a.cmp} in Compare` : "")) +
    stat("Average answer time", a.n ? secs(a.avg) : "–", a.n && b.n ? delta(a.avg / 1000, b.avg / 1000, { fmt: (v) => v.toFixed(1) + "s", lowerIsBetter: true }) : "From send to full answer") +
    stat("Tokens", num(a.tin + a.tout), `${num(a.tin)} in · ${num(a.tout)} out`) +
    stat("Answered without error", a.all ? `${Math.round(rate(a))}%` : "–", a.all ? `${(a.all - a.n).toLocaleString("en-US")} failed of ${a.all.toLocaleString("en-US")}` : "");
}

function niceStep(max) {
  const raw = max / 4, pow = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) || pow * 10;
}

function renderChart(rows) {
  const M = METRICS[usageMetric], box = $("#usageChart"), days = usageDays;
  $("#chartTitle").textContent = M.title;
  const order = providers.map((p) => p.id).filter((id) => rows.some((r) => r.provider === id)); // fixed order, never by rank
  $("#chartLegend").innerHTML = order.length > 1 ? order.map((id) => `<span><i style="--pc:${esc(byId[id].color)}"></i>${esc(byId[id].name)}</span>`).join("") : "";
  if (!rows.length) { box.innerHTML = `<div class="empty-state">No answers in the last ${days} days. Ask something in Chat or Compare and it shows up here</div>`; return; }
  const dates = Array.from({ length: days }, (_, i) => dayStart(days - 1 - i));
  const keys = dates.map((d) => dayKey(d));
  const vals = dates.map(() => ({}));
  for (const r of rows) { const i = keys.indexOf(dayKey(r.t)); if (i >= 0) vals[i][r.provider] = (vals[i][r.provider] || 0) + M.value(r); }
  const totals = vals.map((v) => Object.values(v).reduce((a, b) => a + b, 0));
  const step = niceStep(Math.max(...totals, 1)), top = Math.ceil(Math.max(...totals, 1) / step) * step;
  const W = 760, H = 260, L = 48, B = 24, T = 8, R = 4;
  const cw = (W - L - R) / days, bw = Math.max(2, Math.min(24, cw * 0.62));
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const tick = (v) => (usageMetric === "tokens" ? num(v) : usageMetric === "time" ? (v ? v + "m" : "0") : String(v));
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(M.title)}. The table By model has the numbers">`;
  for (let v = 0; v <= top + 1e-9; v += step) svg += `<line class="grid${v ? "" : " base"}" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${tick(+v.toFixed(2))}</text>`;
  const every = Math.ceil(days / 10);
  vals.forEach((v, i) => {
    const x = L + cw * i + (cw - bw) / 2;
    const segs = order.filter((id) => v[id] > 0);
    let acc = 0;
    svg += `<g class="col" data-i="${i}">`;
    segs.forEach((id, k) => {
      const y0 = y(acc), y1 = y(acc + v[id]); acc += v[id];
      const topSeg = k === segs.length - 1;
      const h = Math.max(1, y0 - y1 - (k ? 2 : 0)); // 2px surface gap between segments
      const yy = y0 - (k ? 2 : 0) - h, r = topSeg ? Math.min(4, h, bw / 2) : 0;
      // rounded data end on top, square at the baseline
      svg += `<path fill="${esc(byId[id].color)}" d="M${x},${yy + h} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + bw - r} Q${x + bw},${yy} ${x + bw},${yy + r} V${yy + h} Z"/>`;
    });
    svg += `<rect class="hit" x="${L + cw * i}" y="${T}" width="${cw}" height="${H - T - B}"/></g>`;
    const last = i === days - 1;
    if (last || (days - 1 - i) % every === 0) {
      const d = dates[i];
      const label = last ? "Today" : d.getDate() === 1 || i === 0 || days > 30 ? d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : String(d.getDate());
      svg += `<text class="axis${last ? " today" : ""}" x="${L + cw * i + cw / 2}" y="${H - 6}" text-anchor="middle">${label}</text>`;
    }
  });
  box.innerHTML = svg + `</svg><div class="tip" hidden></div>`;
  // Hover a day: dim the others and show each AI's value.
  const tip = $(".tip", box), svgEl = $("svg", box);
  svgEl.onpointermove = (e) => {
    const g = e.target.closest(".col"); if (!g) return;
    const i = Number(g.dataset.i);
    $$(".col", svgEl).forEach((c) => c.classList.toggle("dim", c !== g));
    const d = dates[i].toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
    tip.innerHTML = `<div class="th">${d}</div>` + (order.map((id) => `<div class="tr"><i style="--pc:${esc(byId[id].color)}"></i><span>${esc(byId[id].name)}</span><b>${M.fmt(vals[i][id] || 0)}</b></div>`).join("")) +
      (order.length > 1 ? `<div class="tr total"><span>Total</span><b>${M.fmt(totals[i])}</b></div>` : "");
    tip.hidden = false;
    const rb = box.getBoundingClientRect(), gb = g.getBoundingClientRect();
    const left = gb.left - rb.left + gb.width / 2, w = tip.offsetWidth;
    tip.style.left = Math.min(Math.max(left - w / 2, 0), rb.width - w) + "px";
  };
  svgEl.onpointerleave = () => { tip.hidden = true; $$(".col", svgEl).forEach((c) => c.classList.remove("dim")); };
}

function renderByAi(rows) {
  const ul = $("#usageByAi"); ul.innerHTML = "";
  const stats = providers.map((p) => {
    const mine = rows.filter((r) => r.provider === p.id), ok = mine.filter((r) => r.ok);
    return { p, n: ok.length, fail: mine.length - ok.length, avg: ok.length ? ok.reduce((a, r) => a + r.ms, 0) / ok.length : 0, tok: mine.reduce((a, r) => a + (r.in || 0) + (r.out || 0), 0) };
  }).sort((a, b) => b.n - a.n);
  const total = stats.reduce((a, s) => a + s.n, 0) || 1;
  for (const s of stats) {
    const li = document.createElement("li");
    const r1 = document.createElement("div"); r1.className = "r1";
    r1.append(logo(s.p));
    r1.insertAdjacentHTML("beforeend", `<span class="n">${esc(s.p.name)}</span><span class="mono">${s.n}</span><span class="share">${Math.round((s.n / total) * 100)}%</span>`);
    li.append(r1);
    li.insertAdjacentHTML("beforeend", `<div class="barwrap"><i style="width:${(s.n / total) * 100}%;--pc:${esc(s.p.color)}"></i></div>
      <div class="r3">${s.n ? `${secs(s.avg)} average · ${num(s.tok)} tokens` : "No answers in this period"}${s.fail ? ` · ${s.fail} failed` : ""}</div>`);
    ul.appendChild(li);
  }
}

function renderModelTable(rows) {
  const groups = new Map();
  for (const r of rows) {
    const k = r.provider + "|" + (r.model || "");
    const g = groups.get(k) || { p: byId[r.provider], model: r.model || "", n: 0, fail: 0, ms: 0, tok: 0 };
    if (r.ok) { g.n++; g.ms += r.ms || 0; } else g.fail++;
    g.tok += (r.in || 0) + (r.out || 0);
    groups.set(k, g);
  }
  const list = [...groups.values()].filter((g) => g.p).sort((a, b) => b.n - a.n || b.fail - a.fail);
  const t = $("#usageModels");
  if (!list.length) { t.innerHTML = `<tbody><tr><td class="muted">Nothing in this period</td></tr></tbody>`; return; }
  t.innerHTML = `<thead><tr><th>Model</th><th class="num">Answers</th><th class="num">Average</th><th class="num">Tokens</th><th class="num">Failed</th></tr></thead><tbody>` +
    list.map((g) => `<tr><td><span class="mdl"><i style="--pc:${esc(g.p.color)}"></i>${esc(g.p.name)} <span class="muted">${esc(modelLabel(g.p, g.model))}</span></span></td>
      <td class="num">${g.n}</td><td class="num">${g.n ? secs(g.ms / g.n) : "–"}</td><td class="num">${num(g.tok)}</td><td class="num${g.fail ? " bad" : ""}">${g.fail || "–"}</td></tr>`).join("") + "</tbody>";
}

function renderRecent(rows) {
  const ul = $("#usageRecent"); ul.innerHTML = "";
  const last = rows.slice(-8).reverse();
  if (!last.length) { ul.innerHTML = `<li class="muted">Nothing in this period</li>`; return; }
  for (const r of last) {
    const p = byId[r.provider]; if (!p) continue;
    const li = document.createElement("li");
    li.append(logo(p));
    li.insertAdjacentHTML("beforeend", `<span class="n">${esc(modelLabel(p, r.model))}${r.kind === "compare" ? ` <span class="tag">Compare</span>` : ""}${r.ok ? "" : ` <span class="tag bad">Failed</span>`}</span>
      <span class="mono muted">${r.ms ? secs(r.ms) : ""}</span><span class="mono muted">${r.in != null ? num((r.in || 0) + (r.out || 0)) : ""}</span><span class="when">${ago(r.t)}</span>`);
    ul.appendChild(li);
  }
}

async function renderLimits(fresh) {
  const box = $("#limits"); box.innerHTML = "";
  for (const p of providers) {
    const card = document.createElement("div"); card.className = "card limit";
    const head = document.createElement("div"); head.className = "card-head";
    head.append(logo(p, "md"), Object.assign(document.createElement("span"), { textContent: p.name }));
    const body = document.createElement("div");
    card.append(head, body);
    box.appendChild(card);
    if (!p.canShowLimits) { body.innerHTML = `<div class="none">${esc(p.name)}'s tool can't show its limits. Check your plan on the ${esc(p.company || p.name)} website</div>`; continue; }
    const rf = document.createElement("button"); rf.className = "icon-btn"; rf.innerHTML = icon("refresh");
    rf.title = "Check again"; rf.setAttribute("aria-label", "Check again");
    rf.onclick = () => showLimit(p, body, true);
    head.append(rf);
    showLimit(p, body, fresh);
  }
}

async function showLimit(p, body, fresh) {
  const c = limitCache[p.id];
  let r = c && !fresh && Date.now() - c.at < 5 * 60 * 1000 ? c : null;
  if (!r) {
    body.innerHTML = `<div class="running" style="padding:0">${liveLight(p, Date.now())}<span class="muted">Asking ${esc(p.name)}</span></div>`;
    tick();
    r = await api("/api/limits?provider=" + p.id);
    if (r.ok) { limitCache[p.id] = { ...r, at: Date.now() }; renderLimitWarn(); }
  }
  if (!r.ok) { body.innerHTML = `<div class="err-text">${esc(r.error || "Couldn't check")}</div>`; return; }
  if (r.rows && r.rows.length) {
    // The fill is what's left; it turns red under 20%.
    body.innerHTML = r.rows.map((m) => {
      const left = Math.max(0, Math.min(100, m.percent));
      const reset = until(m.resets) || (m.resets ? `Resets ${m.resets.replace(/\s*\([^)]*\)\s*$/, "")}` : "No reset time given");
      return `<div class="meter${left < 20 ? " low" : ""}" role="meter" aria-valuenow="${left}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(m.label)}: ${left}% left">
        <div class="r1"><span>${esc(m.label)}</span><span class="mono">${left}% left</span></div>
        <div class="track"><i style="width:${left}%"></i></div>
        <div class="r3">${esc(reset)}</div></div>`;
    }).join("") + (r.notes ? `<details class="notes"><summary>What uses this limit</summary><pre>${esc(r.notes)}</pre></details>` : "");
  } else {
    body.innerHTML = `<pre>${esc(r.text || "No usage information")}</pre>`;
  }
}

// ---------- projects: local folders ----------
// Files are read from and saved to the folder on disk, so the AI tools, your editor and this page
// all see the same files. The tree refreshes every few seconds while this page is open.

const proj = {
  list: [], canCode: false,
  id: store.get("project", "temp"),
  open: new Set(store.get("projectOpen", [])), // expanded folders, "id:rel"
  dirs: new Map(),                               // "id:rel" -> entries
  sel: null,                                     // { path, dir }
  file: null,                                    // { path, text, saved, mtime, media, binary, tooBig, size }
  timer: null,
};
const projKey = (rel) => `${proj.id}:${rel}`;
const current_ = () => proj.list.find((p) => p.id === proj.id) || proj.list[0];
const joinRel = (a, b) => (a ? `${a}/${b}` : b);
const parentRel = (rel) => rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "";
const size = (n) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;
const qs = (o) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");

// A small text prompt (name, path). Resolves to the text, or null on cancel.
// check(value) may return an error message to keep the dialog open.
function askText({ title, help = "", value = "", placeholder = "", ok = "OK", check }) {
  const d = $("#textDlg");
  $("#textTitle").textContent = title; $("#textHelp").textContent = help; $("#textHelp").hidden = !help;
  $("#textInput").value = value; $("#textInput").placeholder = placeholder; $("#textErr").textContent = ""; $("#textOk").textContent = ok;
  return new Promise((resolve) => {
    const done = (v) => { d.close(); $("#textForm").onsubmit = null; $("#textCancel").onclick = null; d.oncancel = null; resolve(v); };
    $("#textForm").onsubmit = async (e) => {
      e.preventDefault();
      const v = $("#textInput").value.trim();
      if (!v) return;
      const err = check ? await check(v) : "";
      if (err) { $("#textErr").textContent = err; return; }
      done(v);
    };
    $("#textCancel").onclick = () => done(null);
    d.oncancel = () => done(null);
    d.showModal();
    const i = $("#textInput"); i.focus();
    const dot = value.lastIndexOf("."); i.setSelectionRange(0, dot > 0 ? dot : value.length);
  });
}

async function loadProjects() {
  const r = await api("/api/projects");
  if (!r.ok) return;
  proj.list = r.projects; proj.canCode = r.canCode;
  if (!proj.list.some((p) => p.id === proj.id)) proj.id = (proj.list[1] || proj.list[0]).id;
  renderProjSel();
}

function renderProjSel() {
  const sel = $("#projSel"); sel.innerHTML = "";
  for (const p of proj.list) sel.add(new Option(p.temp ? "Temp folder (AI scratch space)" : p.name + (p.exists ? "" : " (missing)"), p.id, false, p.id === proj.id));
  const p = current_();
  sel.title = p ? p.path : "";
  $("#projRemove").hidden = !p || p.temp;
  $("#fsCode").hidden = !proj.canCode;
}

async function openProject(id) {
  if (!(await leaveFile())) { renderProjSel(); return; }
  proj.id = id; store.set("project", id);
  proj.sel = null; proj.file = null; proj.dirs.clear();
  renderProjSel(); renderFile();
  await loadDir("");
  for (const k of [...proj.open]) if (k.startsWith(id + ":")) await loadDir(k.slice(id.length + 1));
  renderTree();
}

async function loadDir(rel) {
  const r = await api(`/api/fs/list?${qs({ root: proj.id, path: rel })}`);
  if (!r.ok) {
    if (rel) { proj.open.delete(projKey(rel)); proj.dirs.delete(projKey(rel)); }
    else { proj.dirs.set(projKey(""), []); $("#tree").innerHTML = `<li class="tree-err">${esc(r.error)}</li>`; }
    return false;
  }
  proj.dirs.set(projKey(rel), r.entries);
  return true;
}

function renderTree() {
  const ul = $("#tree");
  if (!proj.dirs.has(projKey(""))) return;
  ul.innerHTML = "";
  const walk = (rel, depth) => {
    for (const e of proj.dirs.get(projKey(rel)) || []) {
      const p = joinRel(rel, e.name);
      const isOpen = e.dir && proj.open.has(projKey(p));
      const li = document.createElement("li");
      li.className = "node" + (proj.sel && proj.sel.path === p ? " on" : "") + (e.name.startsWith(".") ? " dim" : "");
      li.setAttribute("role", "treeitem"); li.tabIndex = -1;
      if (e.dir) li.setAttribute("aria-expanded", String(isOpen));
      li.style.paddingLeft = 8 + depth * 16 + "px";
      li.innerHTML = `<span class="chev${isOpen ? " open" : ""}">${e.dir ? icon("chevron") : ""}</span>${icon(e.dir ? "folder" : "file")}<span class="n"></span>`;
      $(".n", li).textContent = e.name;
      li.title = e.dir ? p : `${p} · ${size(e.size)}`;
      li.onclick = () => (e.dir ? toggleDir(p) : openFile(p));
      ul.append(li);
      if (isOpen) walk(p, depth + 1);
    }
  };
  walk("", 0);
  if (!ul.children.length) ul.innerHTML = `<li class="tree-err">This folder is empty</li>`;
}

async function toggleDir(rel) {
  proj.sel = { path: rel, dir: true };
  const k = projKey(rel);
  if (proj.open.has(k)) proj.open.delete(k);
  else { proj.open.add(k); if (!proj.dirs.has(k)) await loadDir(rel); }
  store.set("projectOpen", [...proj.open].slice(-200));
  renderTree();
}

// Unsaved changes: ask before throwing them away.
async function leaveFile() {
  const f = proj.file;
  if (!f || f.text == null || f.text === f.saved) return true;
  return confirm(`${f.path} has changes that are not saved. Leave without saving?`);
}

async function openFile(rel, { quiet = false } = {}) {
  if (!quiet && !(await leaveFile())) return;
  proj.sel = { path: rel, dir: false };
  const r = await api(`/api/fs/read?${qs({ root: proj.id, path: rel })}`);
  if (!r.ok) { toast(r.error); return; }
  proj.file = { path: r.path, abs: r.abs, size: r.size, mtime: r.mtime, media: r.media, binary: !!r.binary, tooBig: !!r.tooBig, text: r.text ?? null, saved: r.text ?? null };
  renderTree(); renderFile();
}

function renderFile() {
  const f = proj.file, body = $("#fileBody");
  $("#fileNotice").hidden = true;
  const p = current_();
  $("#filePath").textContent = f ? f.path : p ? p.path : "";
  $("#fileMeta").textContent = f ? size(f.size) : "";
  $("#fileOpen").hidden = $("#fileReveal").hidden = $("#fileAttach").hidden = !f;
  $("#fileSave").hidden = !f || f.text == null;
  if (!f) {
    body.innerHTML = `<div class="file-empty"><p>Pick a file to read or edit it. Changes are saved to the file on disk.</p><p class="muted">AIs in a chat that works in this folder see the same files.</p></div>`;
    $("#fileDirty").hidden = true;
    return;
  }
  const raw = `/api/fs/raw?${qs({ root: proj.id, path: f.path })}&v=${Math.round(f.mtime)}`;
  if (f.text != null) {
    const ta = document.createElement("textarea"); ta.className = "editor"; ta.spellcheck = false; ta.value = f.text;
    ta.setAttribute("aria-label", f.path);
    ta.oninput = () => { f.text = ta.value; $("#fileDirty").hidden = f.text === f.saved; };
    ta.onkeydown = (e) => {
      if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); ta.setRangeText("\t", ta.selectionStart, ta.selectionEnd, "end"); ta.oninput(); }
    };
    body.replaceChildren(ta);
  } else if (f.media.startsWith("image/")) body.innerHTML = `<div class="media"><img src="${esc(raw)}" alt="${esc(f.path)}"></div>`;
  else if (f.media.startsWith("video/")) body.innerHTML = `<div class="media"><video src="${esc(raw)}" controls></video></div>`;
  else if (f.media.startsWith("audio/")) body.innerHTML = `<div class="media"><audio src="${esc(raw)}" controls></audio></div>`;
  else if (f.media === "application/pdf") body.innerHTML = `<iframe class="pdf" src="${esc(raw)}" title="${esc(f.path)}"></iframe>`;
  else body.innerHTML = `<div class="file-empty"><p>${f.tooBig ? "This file is too big to edit here (over 2 MB)." : "This file isn't text, so it can't be shown here."}</p><p class="muted">Use Open to view it in its own app.</p></div>`;
  $("#fileDirty").hidden = f.text == null || f.text === f.saved;
}

async function saveFile(force = false) {
  const f = proj.file;
  if (!f || f.text == null) return;
  const text = f.text;
  const r = await post("/api/fs/write", { root: proj.id, path: f.path, content: text, mtime: force ? 0 : f.mtime });
  if (!r.ok) {
    if (/changed on disk/.test(r.error) && confirm(r.error.replace("save again to overwrite", "press OK to overwrite it with your version"))) return saveFile(true);
    toast(r.error); return;
  }
  f.saved = text; f.mtime = r.mtime; f.size = new Blob([text]).size;
  $("#fileDirty").hidden = f.text === f.saved; $("#fileMeta").textContent = size(f.size);
  toast("Saved");
  refreshTree();
}

// The folder this action targets: the selected folder, or the folder of the selected file.
const targetDir = () => (!proj.sel ? "" : proj.sel.dir ? proj.sel.path : parentRel(proj.sel.path));

async function newEntry(dir) {
  const base = targetDir();
  const name = await askText({
    title: dir ? "New folder" : "New file", help: `In ${base ? base + "/" : (current_() || {}).name || "the project"}`,
    placeholder: dir ? "folder name" : "notes.md", ok: "Create",
    check: async (v) => { const r = await post("/api/fs/new", { root: proj.id, path: joinRel(base, v), dir }); return r.ok ? "" : r.error; },
  });
  if (!name) return;
  if (base) proj.open.add(projKey(base));
  await refreshTree();
  if (dir) toggleDir(joinRel(base, name)); else openFile(joinRel(base, name));
}

async function renameSel() {
  if (!proj.sel) { toast("Pick a file or folder first"); return; }
  const from = proj.sel.path, old = from.split("/").pop();
  if (proj.file && proj.file.path === from && !(await leaveFile())) return;
  const name = await askText({
    title: `Rename ${old}`, value: old, ok: "Rename",
    check: async (v) => { if (v === old) return ""; const r = await post("/api/fs/rename", { root: proj.id, from, to: v }); return r.ok ? "" : r.error; },
  });
  if (!name || name === old) return;
  const to = joinRel(parentRel(from), name);
  // Keep expanded folders expanded under their new name.
  for (const k of [...proj.open]) if (k === projKey(from) || k.startsWith(projKey(from) + "/")) { proj.open.delete(k); proj.open.add(projKey(to) + k.slice(projKey(from).length)); }
  proj.sel = { path: to, dir: proj.sel.dir };
  if (proj.file && proj.file.path === from) proj.file = null;
  await refreshTree();
  if (!proj.sel.dir) openFile(to, { quiet: true }); else renderFile();
}

// Reload the folders on screen. A file open here that changed on disk reloads too, unless it has unsaved edits.
let refreshing = false;
async function refreshTree() {
  if (refreshing || !proj.list.length) return;
  refreshing = true;
  try {
    const before = JSON.stringify([...proj.dirs]);
    await loadDir("");
    for (const k of [...proj.open]) if (k.startsWith(proj.id + ":")) await loadDir(k.slice(proj.id.length + 1));
    if (JSON.stringify([...proj.dirs]) !== before) renderTree();
    const f = proj.file;
    if (f) {
      const e = (proj.dirs.get(projKey(parentRel(f.path))) || []).find((x) => x.name === f.path.split("/").pop());
      if (!e) { $("#fileNotice").hidden = false; $("#fileNotice").textContent = "This file was moved or deleted on disk."; }
      else if (Math.abs(e.mtime - f.mtime) > 1) {
        if (f.text == null || f.text === f.saved) { const keep = proj.sel; await openFile(f.path, { quiet: true }); proj.sel = keep; toast(`${f.path.split("/").pop()} changed on disk. Reloaded`); }
        else { $("#fileNotice").hidden = false; $("#fileNotice").textContent = "This file changed on disk. Saving will ask before overwriting it."; }
      }
    }
  } finally { refreshing = false; }
}

function syncLoop(on) {
  clearInterval(proj.timer); proj.timer = null;
  if (on) proj.timer = setInterval(() => { if (!document.hidden) refreshTree(); }, 4000);
}

async function addProject(path = "") {
  let added = null;
  await askText({
    title: "Add a folder as a project", help: "The full path of a folder on this computer. Nothing is copied: the app works on the folder itself",
    value: path, placeholder: "C:\\Users\\you\\project", ok: "Add",
    check: async (v) => { const r = await post("/api/projects", { path: v }); if (!r.ok) return r.error; added = r.project; return ""; },
  });
  if (!added) return null;
  await loadProjects();
  await openProject(added.id);
  return added;
}

async function projectView() {
  if (!proj.list.length) await loadProjects();
  if (!proj.dirs.has(projKey(""))) await openProject(proj.id); else refreshTree();
}

$("#projSel").onchange = (e) => openProject(e.target.value);
$("#projAdd").onclick = async () => { // the system picker first; typing the path only if there is none
  const r = await post("/api/pick-folder", { start: proj.list.find((p) => p.id === proj.id && !p.temp)?.path || "" });
  if (!r.ok) return addProject();
  if (!r.path) return;
  const a = await post("/api/projects", { path: r.path });
  if (!a.ok) return toast(a.error);
  await loadProjects(); await openProject(a.project.id);
};
$("#fsNewFile").onclick = () => newEntry(false);
$("#fsNewDir").onclick = () => newEntry(true);
$("#fsRename").onclick = renameSel;
$("#fsRefresh").onclick = () => refreshTree();
$("#fsReveal").onclick = async () => { const r = await post("/api/fs/open", { root: proj.id, path: proj.sel && proj.sel.dir ? proj.sel.path : "", how: "open" }); if (!r.ok) toast(r.error); };
$("#fsCode").onclick = async () => { const r = await post("/api/fs/open", { root: proj.id, path: "", how: "code" }); toast(r.ok ? "Opening VS Code" : r.error); };
$("#fileOpen").onclick = async () => { const r = await post("/api/fs/open", { root: proj.id, path: proj.file.path, how: "open" }); if (!r.ok) toast(r.error); };
$("#fileReveal").onclick = async () => { const r = await post("/api/fs/open", { root: proj.id, path: proj.file.path, how: "reveal" }); if (!r.ok) toast(r.error); };
$("#fileSave").onclick = () => saveFile();
$("#projRemove").onclick = async () => {
  const p = current_();
  if (!p || p.temp || !confirm(`Take ${p.name} off the project list? The folder and its files stay where they are.`)) return;
  await post("/api/projects/remove", { id: p.id });
  await loadProjects(); openProject(proj.list[0].id);
};
$("#projChat").onclick = async () => {
  const p = current_();
  if (!p) return;
  activeChat = { ...draft(), cwd: p.temp ? "" : p.path };
  if (!p.temp) { recentFolders = [p.path, ...recentFolders.filter((f) => f !== p.path)].slice(0, 8); store.set("recentFolders", recentFolders); }
  renderChatList(); renderChat(); showView("chat");
};
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && $("#view-projects").classList.contains("on")) { e.preventDefault(); saveFile(); }
});
window.addEventListener("beforeunload", (e) => { const f = proj.file; if (f && f.text != null && f.text !== f.saved) e.preventDefault(); });

// Links to local files in answers (file:///...) open in Projects when the file is in one.
document.addEventListener("click", async (e) => {
  const a = e.target.closest("a[data-file]");
  if (!a) return;
  e.preventDefault();
  if (SIDE) { window.parent.postMessage({ type: "open-file", path: a.dataset.file }, location.origin); return; }
  openLocalFile(a.dataset.file);
});
async function openLocalFile(file) {
  const r = await api(`/api/fs/locate?${qs({ path: file })}`);
  if (!r.ok) { toast(r.error || "File not found"); return; }
  if (!proj.list.length) await loadProjects();
  showView("projects");
  if (proj.id !== r.root || !proj.dirs.has(projKey(""))) await openProject(r.root);
  const parts = r.path.split("/");
  for (let i = 1; i < parts.length; i++) { const d = parts.slice(0, i).join("/"); proj.open.add(projKey(d)); await loadDir(d); }
  if (r.dir) { proj.open.add(projKey(r.path)); await loadDir(r.path); proj.sel = { path: r.path, dir: true }; renderTree(); }
  else { renderTree(); openFile(r.path); }
}

// ---------- side chat ----------
// A second chat next to the main one: this same page in a frame with ?side=1. Both panes save to the same
// database and tell each other about changes, so any chat can run in either pane, and several can run at once.

function renderSideChats() {
  const sel = $("#sideChats"); if (!sel) return;
  sel.innerHTML = "";
  sel.add(new Option("New side chat", ""));
  for (const c of chats.filter((x) => !x.team).slice(0, 50)) sel.add(new Option(c.title || "Untitled", c.id, false, c === activeChat));
  if (!chats.includes(activeChat)) sel.value = "";
}
if (SIDE) {
  $("#sideChats").onchange = (e) => {
    const c = chats.find((x) => x.id === e.target.value);
    if (c) openChat(c);
    else { activeChat = draft(); store.set("activeChat", ""); renderChatList(); renderChat(); }
  };
}

const sidePane = $("#sidePane");
function toggleSide(open = sidePane.hidden) {
  if (SIDE) return;
  const frame = $("#sideFrame");
  if (open && !frame.src) frame.src = "/?side=1";
  sidePane.hidden = !open;
  $("#sideResize").hidden = !open;
  $("#sideBtn").classList.toggle("on", open);
  store.set("sideOpen", open);
}
let sideChatId = "";
if (!SIDE) {
  sidePane.style.width = store.get("sideWidth", 440) + "px";
  $("#sideBtn").onclick = () => toggleSide();
  $("#sideClose").onclick = () => toggleSide(false);
  $("#sideToMain").onclick = () => {
    const c = chats.find((x) => x.id === sideChatId);
    if (!c) { toast("Send a message in the side chat first"); return; }
    openChat(c); showView("chat");
  };
  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.source !== $("#sideFrame").contentWindow) return;
    const m = e.data || {};
    if (m.type === "view" && typeof m.v === "string") showView(m.v);
    if (m.type === "open-file" && typeof m.path === "string") openLocalFile(m.path);
    if (m.type === "side-active") sideChatId = String(m.id || "");
    if (m.type === "close-side") toggleSide(false);
  });
  // Drag the left edge to resize. The frame ignores the mouse while dragging, so the drag isn't lost over it.
  $("#sideResize").onpointerdown = (e) => {
    e.preventDefault();
    const frame = $("#sideFrame"); frame.style.pointerEvents = "none";
    const move = (ev) => { sidePane.style.width = Math.min(Math.max(window.innerWidth - ev.clientX, 320), window.innerWidth * 0.6) + "px"; };
    const up = () => {
      frame.style.pointerEvents = ""; store.set("sideWidth", parseInt(sidePane.style.width));
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  document.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "\\") { e.preventDefault(); toggleSide(); } });
}
// A pane closing mid-answer: tell the other pane the chat is free again.
window.addEventListener("pagehide", () => {
  for (const c of chats) if (c.pending) announceBusy(c, false);
  for (const [id, d] of pendingDeletes) {
    clearTimeout(d.timer);
    if (chatStore === "server") fetch("/api/chats/delete", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
  }
});

// ---------- menus, chat tools, templates ----------

// A small popover menu under a button. items: {label, icon?, logo?, onClick, danger?, sub?} or "-" for a divider.
let openMenu = null;
function closeMenu() { if (openMenu) { openMenu.remove(); openMenu = null; } }
function showMenu(anchor, items, { align = "left" } = {}) {
  const wasOpen = openMenu && openMenu.anchor === anchor;
  closeMenu();
  if (wasOpen) return;
  const m = document.createElement("div"); m.className = "menu"; m.setAttribute("role", "menu"); m.anchor = anchor;
  for (const it of items) {
    if (it === "-") { m.insertAdjacentHTML("beforeend", `<div class="menu-sep"></div>`); continue; }
    if (it.heading) { m.insertAdjacentHTML("beforeend", `<div class="menu-head">${esc(it.heading)}</div>`); continue; }
    const row = document.createElement("div"); row.className = "menu-row";
    const b = document.createElement("button"); b.type = "button"; b.setAttribute("role", "menuitem");
    b.className = "menu-item" + (it.danger ? " danger" : "");
    if (it.logo) b.append(logo(it.logo)); else if (it.icon) b.insertAdjacentHTML("beforeend", icon(it.icon));
    b.append(Object.assign(document.createElement("span"), { textContent: it.label }));
    if (it.sub) b.insertAdjacentHTML("beforeend", `<span class="menu-sub">${esc(it.sub)}</span>`);
    b.onclick = () => { closeMenu(); it.onClick(); };
    row.append(b);
    if (it.remove) {
      const x = document.createElement("button"); x.type = "button"; x.className = "menu-x"; x.title = it.removeTitle || "Remove"; x.innerHTML = icon("x");
      x.onclick = (e) => { e.stopPropagation(); closeMenu(); it.remove(); };
      row.append(x);
    }
    m.append(row);
  }
  document.body.append(m);
  const r = anchor.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
  const left = align === "right" ? r.right - w : r.left;
  m.style.left = Math.max(8, Math.min(left, innerWidth - w - 8)) + "px";
  m.style.top = (r.bottom + 4 + h > innerHeight - 8 ? Math.max(8, r.top - h - 4) : r.bottom + 4) + "px";
  openMenu = m;
  const first = $(".menu-item", m); if (first) first.focus();
}
document.addEventListener("pointerdown", (e) => { if (openMenu && !openMenu.contains(e.target) && !openMenu.anchor.contains(e.target)) closeMenu(); });
document.addEventListener("keydown", (e) => {
  if (!openMenu) return;
  if (e.key === "Escape") { const a = openMenu.anchor; closeMenu(); a.focus(); return; }
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const items = $(".menu-item", openMenu), i = items.indexOf(document.activeElement);
    items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
  }
});

// Rename, pin, export and delete, for a chat or a team run.
function chatMenu(anchor, c) {
  showMenu(anchor, [
    { label: "Rename", icon: "pencil", onClick: async () => {
      const v = await askText({ title: "Rename chat", value: c.title || "", ok: "Rename", check: (t) => (t.trim() ? "" : "Type a name") });
      if (v === null) return;
      c.title = v.trim().slice(0, 80);
      if (chats.includes(c)) saveChats();
      renderChatList(); if (c === teamChat) renderTeamBar();
    } },
    { label: c.pinned ? "Unpin" : "Pin to the top", icon: "pin", onClick: () => { c.pinned = !c.pinned || undefined; if (chats.includes(c)) saveChats(); renderChatList(); } },
    { label: "Export as Markdown", icon: "download", onClick: () => exportChat(c) },
    "-",
    { label: "Delete", icon: "x", danger: true, onClick: () => deleteChat(c) },
  ], { align: "right" });
}

function chatMarkdown(c) {
  const lines = [`# ${c.title || "Untitled"}`, "", `${new Date(c.at).toLocaleString()} · ${c.cwd ? `Folder: ${c.cwd}` : "Temp folder"}`, ""];
  for (const m of c.messages) {
    if (m.role === "user") lines.push("## You", "", m.content, "");
    else if (m.role === "note") lines.push(`> ${m.content}`, "");
    else if (m.role === "assistant") {
      const p = byId[m.provider] || { name: m.provider };
      const stage = m.stage === "merge" ? " · merged answer" : m.stage === "relay" ? ` · relay step ${m.step + 1}` : "";
      lines.push(`## ${p.name}${m.model ? ` (${modelLabel(p, m.model)})` : ""}${stage}`, "", m.error ? `Error: ${m.content}` : m.content, "");
    }
  }
  return lines.join("\n");
}
function exportChat(c) {
  if (!c.messages.length) { toast("Nothing to export yet"); return; }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([chatMarkdown(c)], { type: "text/markdown;charset=utf-8" }));
  a.download = (c.title || "chat").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 60) + ".md";
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$("#chatMenuBtn").onclick = (e) => {
  if (!chats.includes(activeChat)) { toast("Send a message first"); return; }
  chatMenu(e.currentTarget, activeChat);
};
$("#teamMenuBtn").onclick = (e) => {
  if (!chats.includes(teamChat)) { toast("Ask the team something first"); return; }
  chatMenu(e.currentTarget, teamChat);
};

// Search the chat list: titles and everything said in the chats.
let chatQuery = "";
$("#chatSearch").addEventListener("input", (e) => { chatQuery = e.target.value.trim().toLowerCase(); renderChatList(); });
$("#chatSearch").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.target.value = ""; chatQuery = ""; renderChatList(); } });
function chatMatch(c, q) {
  if ((c.title || "").toLowerCase().includes(q)) return { snippet: "" };
  for (const m of c.messages) {
    if (m.role !== "user" && m.role !== "assistant") continue;
    const t = String(m.content), i = t.toLowerCase().indexOf(q);
    if (i >= 0) return { snippet: (i > 24 ? "…" : "") + t.slice(Math.max(0, i - 24), i + q.length + 48).replace(/\s+/g, " ") };
  }
  return null;
}

// Saved prompts you reuse, kept in this browser (shared by both panes). The format is Markdown:
// "## Name" then the prompt; "{{input}}" is where your own text goes. public/templates.md has the defaults,
// and is also the example an AI gets when you ask it to write more.
let templates = store.get("templates", []);
function parseTemplates(text) {
  const out = [];
  const parts = String(text).replace(/\r\n/g, "\n").split(/^##[ \t]+/m).slice(1);
  for (const p of parts) {
    const nl = p.indexOf("\n");
    const name = (nl < 0 ? p : p.slice(0, nl)).trim().slice(0, 60);
    const body = (nl < 0 ? "" : p.slice(nl + 1)).replace(/^```\w*\n?|```\s*$/gm, "").trim();
    if (name && body) out.push({ name, text: body });
  }
  return out;
}
const templatesMd = (list) => "# Templates\n\n" + list.map((t) => `## ${t.name}\n${t.text}\n`).join("\n");
function addTemplates(list, { replace = false } = {}) {
  const names = new Set(list.map((t) => t.name.toLowerCase()));
  templates = replace ? list : [...list, ...templates.filter((t) => !names.has(t.name.toLowerCase()))];
  store.set("templates", templates);
}
// First run: start with the default set.
async function seedTemplates(force = false) {
  if (!force && store.get("templatesSeeded", false)) return;
  try {
    const list = parseTemplates(await (await fetch("templates.md")).text());
    if (list.length) { addTemplates(force ? list : [...templates, ...list.filter((d) => !templates.some((t) => t.name === d.name))], { replace: true }); store.set("templatesSeeded", true); }
    if (force) toast(`${list.length} default templates restored`);
  } catch {}
}
function useTemplate(t, box = input) {
  const i = t.text.indexOf("{{input}}");
  box.value = t.text.replace("{{input}}", "");
  if (box === input) afterInput(); else autoGrow(box);
  const at = i >= 0 ? i : box.value.length;
  box.focus(); box.setSelectionRange(at, at);
}
// A multi-line text box in a dialog. Resolves to the text, or null on cancel.
function askArea({ title, help = "", value = "", placeholder = "", ok = "OK" }) {
  return new Promise((resolve) => {
    const d = $("#areaDlg");
    $("#areaTitle").textContent = title; $("#areaHelp").textContent = help;
    const t = $("#areaInput"); t.value = value; t.placeholder = placeholder;
    $("#areaOk").textContent = ok;
    const done = (v) => { d.close(); resolve(v); };
    $("#areaCancel").onclick = () => done(null);
    $("#areaForm").onsubmit = (e) => { e.preventDefault(); done(t.value); };
    d.onclose = () => resolve(null);
    d.showModal(); t.focus();
  });
}
async function importTemplates(text) {
  if (text == null) text = await askArea({ title: "Import templates", help: "Paste templates in the Markdown format: each one is a \"## Name\" line, then the prompt. {{input}} marks where your text goes", placeholder: "## Code review\nReview this code for bugs...\n\n{{input}}", ok: "Import" });
  if (text == null) return;
  const list = parseTemplates(text);
  if (!list.length) { toast("No templates found. Each one needs a \"## Name\" line and a prompt under it"); return; }
  addTemplates(list);
  toast(`Imported ${list.length} template${list.length === 1 ? "" : "s"}`);
}
function exportTemplates() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([templatesMd(templates)], { type: "text/markdown;charset=utf-8" }));
  a.download = "templates.md"; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// The request your personal agent gets: the format, your current templates as the example, and room for your wishes.
function askAgentForTemplates() {
  const p = byId.gemini || byId[current];
  if (p) setCurrent(p.id);
  input.value = `Write new prompt templates for me, for things I do often: {{input}}

Answer only with the templates, in exactly this Markdown format, starting with the line "# Templates". Each template is a "## Name" line followed by the prompt. Put {{input}} where my own text should go. Keep names short and in sentence case.

Here are my current templates as an example of the format:

${templatesMd(templates.slice(0, 4))}`;
  afterInput();
  const i = input.value.indexOf("{{input}}");
  input.value = input.value.replace("{{input}}", "");
  input.setSelectionRange(i, i); autoGrow(input);
  showView("chat");
  toast("Say what the templates are for, then send. Import the answer with the button under it");
}
const looksLikeTemplates = (text) => /^#\s*Templates\b/im.test(text) && parseTemplates(text).length > 0;

function templateMenu(anchor, box = input) {
  const items = templates.map((t, i) => ({
    label: t.name, sub: clipText(t.text.replace(/\{\{input\}\}/g, "…").replace(/\s+/g, " "), 40), icon: "bookmark",
    onClick: () => useTemplate(t, box),
    remove: () => { templates.splice(i, 1); store.set("templates", templates); toast(`Removed "${t.name}"`); }, removeTitle: "Remove this template",
  }));
  if (!items.length) items.push({ heading: "No templates yet" });
  items.push("-",
    { label: "Save this message as a template", icon: "plus", onClick: async () => {
      const text = box.value.trim();
      if (!text) { toast("Type the prompt first, then save it. Put {{input}} where your text goes"); box.focus(); return; }
      const name = await askText({ title: "Save as a template", help: clipText(text.replace(/\s+/g, " "), 120), placeholder: "Review this code", ok: "Save", check: (v) => (v.trim() ? "" : "Give it a name") });
      if (name === null) return;
      addTemplates([{ name: name.trim().slice(0, 60), text }]); toast(`Saved "${name.trim()}"`);
    } },
    { label: "Ask Gemini to write templates", icon: "ask", onClick: askAgentForTemplates },
    { label: "Import templates", icon: "download", onClick: () => importTemplates() },
    { label: "Export templates", icon: "external", onClick: exportTemplates },
    { label: "Restore the default templates", icon: "refresh", onClick: () => { if (confirm("Replace your templates with the default set?")) seedTemplates(true); } });
  showMenu(anchor, items);
}
$("#tplBtn").onclick = (e) => templateMenu(e.currentTarget);
$("#teamTplBtn").onclick = (e) => templateMenu(e.currentTarget, $("#cmpInput"));
window.addEventListener("storage", (e) => { if (e.key === "templates") templates = store.get("templates", []); });

// "Ask another AI" on an answer: the same prompt to someone else, or a review of this answer.
function askOtherMenu(anchor, m, last = false) {
  const i = activeChat.messages.indexOf(m);
  const prompt = [...activeChat.messages.slice(0, i)].reverse().find((x) => x.role === "user");
  const from = (byId[m.provider] || { name: m.provider }).name;
  const others = providers.filter((p) => p.installed);
  const items = [];
  if (prompt && !last) {
    items.push({ heading: "Ask the same thing" });
    for (const p of others.filter((p) => p.id !== m.provider)) items.push({ label: `Ask ${p.name} instead`, logo: p, onClick: () => quickAsk(p, prompt.content) });
  }
  items.push({ heading: `Review ${from}'s answer` });
  for (const p of others) items.push({ label: p.id === m.provider ? `${p.name} checks its own answer` : `${p.name} reviews it`, logo: p, onClick: () => quickAsk(p, `Review the answer above from ${from}. Point out mistakes, weak spots and anything missing, then give a corrected answer if it needs one.`) });
  showMenu(anchor, items);
}
function quickAsk(p, text) {
  if (activeChat.pending || busyElsewhere.has(activeChat.id)) { toast("Wait for the answer in progress"); return; }
  setCurrent(p.id);
  sendChat(text);
}

// Toast with an action, like Undo. Returns nothing; the action runs if clicked before it hides.
function toastAction(msg, label, action, ms = 6000) {
  const t = $("#toast");
  t.innerHTML = ""; t.append(Object.assign(document.createElement("span"), { textContent: msg }));
  const b = document.createElement("button"); b.className = "toast-btn"; b.textContent = label;
  b.onclick = () => { t.hidden = true; clearTimeout(toastTimer); action(); };
  t.append(b); t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), ms);
}


// ---------- attachments ----------
// Files go into the chat's folder (under .ai-attachments) and the message tells the AI where they are.
// Paste (Ctrl+V a screenshot or files), drop anywhere on the page, the Attach button, or "Attach to chat" in
// Projects (that one uses the file where it is, without a copy). Images show a preview.
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;
const isImage = (name) => IMAGE_EXT.test(name || "");
const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };
const thumbUrl = (f) => f.preview || (/[\\/]\.ai-attachments[\\/]/.test(f.path) ? "/api/attach/raw?path=" + encodeURIComponent(f.path) : "");

function viewImage(src, name) {
  const d = $("#imgDlg");
  $("#imgView") && $("#imgView").remove();
  const img = Object.assign(document.createElement("img"), { id: "imgView", src, alt: name || "" });
  d.prepend(img); $("#imgName").textContent = name || "";
  d.showModal();
}
$("#imgDlg").addEventListener("click", (e) => { if (e.target.id !== "imgName") $("#imgDlg").close(); });

// The chips under a sent message.
function filesRow(files) {
  const row = document.createElement("div"); row.className = "files";
  for (const f of files) {
    const src = isImage(f.name) && thumbUrl(f);
    const b = document.createElement("button"); b.type = "button"; b.title = f.path;
    if (src) { b.className = "file-thumb"; b.innerHTML = `<img alt="" loading="lazy">`; $("img", b).src = src; b.onclick = () => viewImage(src, f.name); }
    else { b.className = "file-chip"; b.innerHTML = icon("file") + `<span>${esc(f.name)}</span>`; b.onclick = () => openLocalFile(f.path); }
    row.append(b);
  }
  return row;
}

function makeAttacher({ form, list, btn, textarea, view, cwd }) {
  const st = { files: [], uploading: 0 };
  const render = () => {
    list.innerHTML = "";
    list.hidden = !st.files.length && !st.uploading;
    st.files.forEach((f, i) => {
      const chip = document.createElement("span"); chip.title = f.path;
      const src = isImage(f.name) && thumbUrl(f);
      if (src) { chip.className = "file-thumb"; chip.innerHTML = `<img alt="">`; $("img", chip).src = src; $("img", chip).onclick = () => viewImage(src, f.name); }
      else { chip.className = "file-chip"; chip.innerHTML = icon("file") + `<span>${esc(f.name)}</span>${f.size != null ? `<span class="mono muted">${size(f.size)}</span>` : ""}`; }
      const x = document.createElement("button"); x.type = "button"; x.className = "x"; x.innerHTML = icon("x");
      x.title = f.ref ? "Remove from this message" : "Remove from this message (the file stays in the folder)";
      x.onclick = () => { if (f.preview) URL.revokeObjectURL(f.preview); st.files.splice(i, 1); render(); };
      chip.append(x); list.append(chip);
    });
    if (st.uploading) list.insertAdjacentHTML("beforeend", `<span class="file-chip muted">Uploading ${st.uploading}</span>`);
  };
  st.render = render;
  st.add = async (files) => {
    for (let f of files) {
      if (f.size > 20 * 1024 * 1024) { toast(`${f.name} is over 20 MB`); continue; }
      // Screenshots from the clipboard arrive as "image.png": give them a name you can find again.
      const name = !f.name || /^image\.\w+$/i.test(f.name) ? `screenshot-${stamp()}.${(f.type.split("/")[1] || "png").replace("jpeg", "jpg")}` : f.name;
      st.uploading++; render();
      let r;
      try { r = await (await fetch(`/api/attach?${qs({ cwd: cwd() || "", name })}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: f })).json(); }
      catch { r = { ok: false, error: "Can't reach the app server" }; }
      st.uploading--;
      if (r.ok) st.files.push({ name: r.rel.split("/").pop(), path: r.path, size: r.size, ...(isImage(name) ? { preview: URL.createObjectURL(f) } : {}) });
      else toast(r.error || "Couldn't attach the file");
      render();
    }
    textarea.focus();
  };
  st.addRef = (f) => { if (!st.files.some((x) => x.path === f.path)) st.files.push({ ...f, ref: true }); render(); };
  st.take = () => { const out = st.files.map(({ preview, ref, ...f }) => f); st.files = []; render(); return out; };

  const pick = Object.assign(document.createElement("input"), { type: "file", multiple: true, hidden: true });
  document.body.append(pick);
  pick.onchange = () => { st.add([...pick.files]); pick.value = ""; };
  btn.onclick = () => pick.click();
  textarea.addEventListener("paste", (e) => {
    const cd = e.clipboardData || {};
    const files = [...(cd.files || [])];
    if (files.length) { e.preventDefault(); st.add(files); return; }
    // A very long paste can go in as a text file instead, so the message stays readable.
    const text = cd.getData ? cd.getData("text/plain") : "";
    if (text.length > 4000) {
      setTimeout(() => toastAction(`Pasted ${text.length.toLocaleString()} characters`, "Attach as a file instead", () => {
        const i = textarea.value.indexOf(text);
        if (i >= 0) { textarea.value = textarea.value.slice(0, i) + textarea.value.slice(i + text.length); autoGrow(textarea); }
        st.add([new File([text], `pasted-${stamp()}.txt`, { type: "text/plain" })]);
      }, 8000), 0);
    }
  });
  const box = $(".box", form);
  view.addEventListener("dragover", (e) => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); box.classList.add("drop"); } });
  view.addEventListener("dragleave", (e) => { if (!view.contains(e.relatedTarget)) box.classList.remove("drop"); });
  view.addEventListener("drop", (e) => { box.classList.remove("drop"); if (e.dataTransfer.files.length) { e.preventDefault(); st.add([...e.dataTransfer.files]); } });
  return st;
}
const chatAtt = makeAttacher({ form: $("#chatForm"), list: $("#attachList"), btn: $("#attachBtn"), textarea: input, view: $("#view-chat"), cwd: () => activeChat.cwd });
const teamAtt = makeAttacher({ form: $("#cmpForm"), list: $("#teamAttachList"), btn: $("#teamAttachBtn"), textarea: $("#cmpInput"), view: $("#view-team"), cwd: () => teamChat.cwd });

// Projects: send the open file to the chat, as it is on disk.
$("#fileAttach").onclick = () => {
  const root = current_(), f = proj.file;
  if (!root || !f) return;
  const sep = root.path.includes("\\") ? "\\" : "/";
  const abs = f.abs || root.path.replace(/[\\/]+$/, "") + sep + f.path.split("/").join(sep);
  chatAtt.addRef({ name: f.path.split("/").pop(), path: abs, size: f.size });
  showView("chat");
  toast(`${f.path.split("/").pop()} is attached to the next message`);
};

// ---------- plan limit warning ----------
// After an answer, each tool is asked how much of its plan is left (at most every 10 minutes).
// Under 20% on any limit, a warning shows in the chat bar.
const limitChecked = {};
async function checkLimit(p) {
  if (!p || !p.canShowLimits || Date.now() - (limitChecked[p.id] || 0) < 10 * 60 * 1000) return;
  limitChecked[p.id] = Date.now();
  const r = await api("/api/limits?provider=" + p.id);
  if (r.ok) { limitCache[p.id] = { ...r, at: Date.now() }; renderLimitWarn(); }
}
function renderLimitWarn() {
  const low = providers.flatMap((p) => ((limitCache[p.id] || {}).rows || []).filter((m) => m.percent < 20).map((m) => ({ p, m })));
  const b = $("#limitWarn");
  b.hidden = !low.length;
  if (!low.length) return;
  low.sort((a, x) => a.m.percent - x.m.percent);
  const { p, m } = low[0];
  b.innerHTML = icon("alert") + `<span>${esc(p.name)}: ${Math.max(0, m.percent)}% left</span>`;
  b.title = low.map(({ p, m }) => `${p.name} · ${m.label}: ${Math.max(0, m.percent)}% left${m.resets ? ` (resets ${m.resets})` : ""}`).join("\n") + "\n\nOpen Usage for details";
}
$("#limitWarn").onclick = () => showView("usage");


// ---------- memory ----------
// What every AI knows about you, in data/app.db. Chats with memory on send the memories that matter for the
// prompt, and an AI saves new ones by ending its answer with "[remember: ...]".
const CAT_LABEL = { personal: "Personal", preference: "Preference", project: "Project", coding: "Coding", decision: "Decision", other: "Other" };
let memReq = 0;
async function loadMemory() {
  const n = ++memReq;
  const q = $("#memSearch").value.trim();
  const r = await api("/api/memory" + (q ? "?q=" + encodeURIComponent(q) : ""));
  if (n !== memReq) return;
  const ul = $("#memList"); ul.innerHTML = "";
  if (!r.ok) { ul.innerHTML = `<li class="empty">${esc(r.error || "Couldn't load memory")}</li>`; return; }
  const sel = $("#memCat");
  if (!sel.options.length) for (const c of r.categories) sel.add(new Option(CAT_LABEL[c] || c, c, false, c === "personal"));
  $("#memCount").textContent = q ? `${r.memories.length} found` : `${r.memories.length} saved`;
  if (!r.memories.length) ul.innerHTML = `<li class="empty">${q ? "Nothing matches" : "Nothing saved yet. Add something above, type /remember in a chat, or tell an AI something about you"}</li>`;
  for (const m of r.memories) {
    const li = document.createElement("li");
    const who = byId[m.source];
    li.append(who ? logo(who) : Object.assign(document.createElement("span"), { className: "logo team-logo", innerHTML: icon(m.source === "user" ? "pencil" : "brain") }));
    li.insertAdjacentHTML("beforeend", `<div class="tt"><div></div><div>${esc(CAT_LABEL[m.category] || m.category)} · ${esc(who ? "saved by " + who.name : m.source === "user" ? "saved by you" : "saved by " + m.source)} · ${esc(ago(m.at))}</div></div>`);
    $(".tt div", li).textContent = m.content;
    const del = document.createElement("button"); del.className = "icon-btn"; del.title = "Delete this memory"; del.setAttribute("aria-label", "Delete this memory"); del.innerHTML = icon("x");
    del.onclick = async () => {
      const r2 = await post("/api/memory/delete", { id: m.id });
      if (!r2.ok) { toast("Couldn't delete"); return; }
      loadMemory();
      toastAction("Memory deleted", "Undo", async () => { await post("/api/memory/save", { content: m.content, category: m.category, tags: m.tags }); loadMemory(); });
    };
    li.append(del);
    ul.append(li);
  }
  if (r.mcp && !$("#memMcp").dataset.done) renderMcpHelp(r.mcp);
}
function renderMcpHelp(file) {
  const box = $("#memMcpCmds"); $("#memMcp").dataset.done = "1";
  const q = `"${file}"`;
  const rows = [
    ["claude", `claude mcp add -s user -e MEMORY_SOURCE=claude shared-memory -- node ${q}`],
    ["chatgpt", `codex mcp add shared-memory --env MEMORY_SOURCE=chatgpt -- node ${q}`],
    ["gemini", `agy mcp add -e MEMORY_SOURCE=gemini shared-memory node ${q}`],
  ];
  for (const [id, cmd] of rows) {
    const p = byId[id]; if (!p) continue;
    const row = document.createElement("div"); row.className = "cmd-row";
    row.append(logo(p));
    row.insertAdjacentHTML("beforeend", `<code class="mono"></code>`);
    $("code", row).textContent = cmd;
    const b = document.createElement("button"); b.className = "icon-btn"; b.title = "Copy"; b.setAttribute("aria-label", `Copy the ${p.name} command`); b.innerHTML = icon("copy");
    b.onclick = () => copyText(cmd, "Command copied");
    row.append(b); box.append(row);
  }
}
let memTimer;
$("#memSearch").addEventListener("input", () => { clearTimeout(memTimer); memTimer = setTimeout(loadMemory, 150); });
$("#memForm").onsubmit = async (e) => {
  e.preventDefault();
  const t = $("#memInput"), v = t.value.trim();
  if (!v) return;
  const r = await post("/api/memory/save", { content: v, category: $("#memCat").value });
  if (!r.ok) { toast(r.error || "Couldn't save"); return; }
  t.value = ""; toast("Saved to memory"); loadMemory();
};


// ---------- google ----------
// Gmail, Calendar, Drive and Tasks for Gemini (the personal agent), with your own Google Cloud OAuth client.
// Sending email and creating events wait here for your approval.
let googleState = { connected: false, pending: 0 };
// ---------- prompt history ----------
// Every prompt you sent, from every chat and team (and ones you deleted), newest first.
// Up/Down in an empty box steps through them; Ctrl+R opens a searchable list.
let promptLog = store.get("promptLog", []); // [{ text, at, title }]
function logPrompt(text, title) {
  const t = String(text || "").trim();
  if (!t || t.startsWith("/")) return;
  promptLog = [{ text: t, at: Date.now(), title: title || "" }, ...promptLog.filter((x) => x.text !== t)].slice(0, 300);
  store.set("promptLog", promptLog);
}
function promptHistory() {
  const seen = new Set(), out = [];
  const add = (text, at, title, team) => { const t = String(text || "").trim(); if (!t || t.startsWith("/") || seen.has(t)) return; seen.add(t); out.push({ text: t, at, title, team }); };
  const fromChats = [];
  for (const c of chats) {
    const users = c.messages.filter((m) => m.role === "user");
    users.forEach((m, i) => fromChats.push({ text: m.content, at: (c.at || 0) - (users.length - 1 - i), title: c.title || "Untitled", team: !!c.team }));
  }
  for (const x of [...promptLog.map((p) => ({ ...p, title: p.title || "Earlier chat" })), ...fromChats].sort((a, b) => b.at - a.at)) add(x.text, x.at, x.title, x.team);
  return out;
}

// Up and Down in a composer, like a terminal. Only when the box is empty or showing a history entry.
function historyKeys(box) {
  let list = null, i = -1, draft = "";
  box.addEventListener("input", () => { if (list && box.value !== (list[i] || {}).text) { list = null; i = -1; } });
  box.addEventListener("keydown", (e) => {
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "r") { e.preventDefault(); openHistory(box); return; }
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown" || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
    if (box === input && !slashBox.hidden && slashItems.length) return; // the command list has the arrows
    const browsing = list && i >= 0;
    if (!browsing && (box.value || e.key === "ArrowDown")) return;
    // Inside a multi-line entry the arrows move the cursor until it reaches the first or last line.
    if (browsing && e.key === "ArrowUp" && box.value.slice(0, box.selectionStart).includes("\n")) return;
    if (browsing && e.key === "ArrowDown" && box.value.slice(box.selectionEnd).includes("\n")) return;
    if (!list) { list = promptHistory(); i = -1; draft = box.value; }
    if (!list.length) return;
    e.preventDefault();
    i = Math.max(-1, Math.min(list.length - 1, i + (e.key === "ArrowUp" ? 1 : -1)));
    box.value = i < 0 ? draft : list[i].text;
    if (i < 0) list = null;
    autoGrow(box); box.dispatchEvent(new Event("preview"));
    const at = e.key === "ArrowUp" ? 0 : box.value.length;
    box.setSelectionRange(at, at);
  });
}

function openHistory(box) {
  const d = $("#histDlg"), q = $("#histSearch"), ul = $("#histList");
  const all = promptHistory();
  let shown = [], sel = 0;
  const draw = () => {
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    shown = all.filter((x) => words.every((w) => x.text.toLowerCase().includes(w) || x.title.toLowerCase().includes(w))).slice(0, 100);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    ul.innerHTML = "";
    if (!shown.length) { ul.innerHTML = `<li class="hist-empty">${all.length ? "No prompt matches" : "Prompts you send show up here"}</li>`; return; }
    shown.forEach((x, n) => {
      const li = document.createElement("li"); li.className = "hist-item" + (n === sel ? " on" : ""); li.setAttribute("role", "option");
      li.innerHTML = `<div class="hist-text"></div><div class="hist-meta">${icon(x.team ? "team" : "chat")}<span></span><span class="mono">${esc(ago(x.at))}</span></div>`;
      $(".hist-text", li).textContent = x.text;
      $(".hist-meta span", li).textContent = x.title;
      li.onmouseenter = () => { sel = n; mark(); };
      li.onclick = () => pick(x);
      ul.append(li);
    });
  };
  const mark = () => { [...ul.children].forEach((li, n) => li.classList.toggle("on", n === sel)); const li = ul.children[sel]; if (li) li.scrollIntoView({ block: "nearest" }); };
  const pick = (x) => {
    d.close();
    box.value = x.text; autoGrow(box); box.dispatchEvent(new Event("preview"));
    if (box === input) afterInput();
    box.focus(); box.setSelectionRange(box.value.length, box.value.length);
  };
  q.value = ""; q.oninput = () => { sel = 0; draw(); };
  q.onkeydown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (shown.length) { sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length; mark(); } }
    else if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if (shown[sel]) pick(shown[sel]); }
  };
  d.onclose = () => { if (document.activeElement === document.body) box.focus(); };
  draw(); d.showModal(); q.focus();
}
function ago(t) {
  if (!t) return "";
  const s = (Date.now() - t) / 1000;
  return s < 60 ? "now" : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : s < 86400 * 30 ? `${Math.round(s / 86400)}d ago` : new Date(t).toLocaleDateString();
}
$("#histClose").onclick = () => $("#histDlg").close();

// ---------- markdown preview ----------
// Prompts written in Markdown show formatted once sent, and the draft can be previewed while you write.
const looksMd = (t) => /^\s{0,3}(#{1,4}\s|[-*]\s|\d+[.)]\s|>\s|```)|\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:/m.test(t || "");
function fillBubble(el, text) {
  const on = looksMd(text);
  el.classList.toggle("md", on);
  if (on) el.innerHTML = md(text); else el.textContent = text;
}
function mdPreview(box, btn, pane) {
  let on = store.get("mdPreview", false);
  const draw = () => {
    const has = looksMd(box.value);
    btn.hidden = !has;
    btn.classList.toggle("on", on); btn.setAttribute("aria-pressed", String(on));
    pane.hidden = !(on && has);
    if (!pane.hidden) pane.innerHTML = md(box.value);
  };
  btn.onclick = () => { on = !on; store.set("mdPreview", on); draw(); box.focus(); };
  box.addEventListener("input", draw); box.addEventListener("preview", draw);
  box.addEventListener("keydown", (e) => { if (e.altKey && e.key.toLowerCase() === "p") { e.preventDefault(); if (looksMd(box.value)) btn.click(); } });
  window.addEventListener("storage", (e) => { if (e.key === "mdPreview") { on = store.get("mdPreview", false); draw(); } });
  draw();
  return draw;
}

const drawChatPreview = mdPreview(input, $("#mdBtn"), $("#mdPane"));
const drawTeamPreview = mdPreview($("#cmpInput"), $("#teamMdBtn"), $("#teamMdPane"));
historyKeys(input); historyKeys($("#cmpInput"));
$("#histBtn").onclick = () => openHistory(input);
$("#teamHistBtn").onclick = () => openHistory($("#cmpInput"));

// ---------- connectors ----------
// The MCP servers each AI already has (Claude's claude.ai connectors and plugins, Codex's servers, agy's).
// Claude asks before using one, and a question is a refusal here, so a chat allows the ones it needs.
// Codex uses its servers freely, so a chat can turn one off instead.
const mcpState = {};
const mcpOf = (chat, p) => ({ mcpAllow: (chat.mcpAllow || {})[p.id] || [], mcpOff: (chat.mcpOff || {})[p.id] || [] });
const mcpMode = (pid) => (pid === "claude" ? "allow" : pid === "chatgpt" ? "off" : "none");
async function loadTools(pid, fresh = false) {
  const st = mcpState[pid] || (mcpState[pid] = {});
  if (st.loading) return st.loading;
  st.loading = api(`/api/tools?provider=${encodeURIComponent(pid)}${fresh ? "&fresh=1" : ""}`).then((r) => {
    Object.assign(st, { servers: r.ok ? r.servers : st.servers || null, error: r.ok ? "" : r.error, signIn: r.signIn || "", loading: null });
    if (pid === current) renderToolsBtn();
    return st;
  }).catch(() => { st.loading = null; return st; });
  return st.loading;
}
const serverName = (pid, id) => ((mcpState[pid]?.servers || []).find((x) => x.id === id) || {}).name || id.replace(/^claude_ai_/, "").replace(/_/g, " ");
const shortName = (name) => String(name).replace(/^claude\.ai\s+/i, "").replace(/^plugin:[^:]+:/, "");
function chatList(chat, key, pid) { const o = chat[key] || (chat[key] = {}); return o[pid] || (o[pid] = []); }
function setTool(chat, key, pid, id, on) {
  const list = chatList(chat, key, pid), i = list.indexOf(id);
  if (on && i < 0) list.push(id);
  if (!on && i >= 0) list.splice(i, 1);
  if (!list.length) delete chat[key][pid];
  if (chats.includes(chat)) saveChats();
  if (chat === activeChat) renderToolsBtn();
}
function renderToolsBtn() {
  const b = $("#toolsBtn"); if (!b) return;
  const p = byId[current], mode = mcpMode(current);
  b.hidden = !p || mode === "none" && !(mcpState[current]?.servers || []).length;
  if (b.hidden) return;
  const n = mode === "allow" ? ((activeChat.mcpAllow || {})[current] || []).length : ((activeChat.mcpOff || {})[current] || []).length;
  b.innerHTML = icon("plug") + `<span>Connectors</span>` + (n ? `<span class="count">${mode === "allow" ? n : "−" + n}</span>` : "");
  b.title = mode === "allow" ? (n ? `${p.name} may use ${n} connector${n === 1 ? "" : "s"} in this chat` : `${p.name}'s connectors. It asks before using one, which is a refusal here, so allow the ones this chat needs`) : n ? `${n} of ${p.name}'s connectors are off in this chat` : `${p.name}'s connectors. All on`;
}
async function toolsMenu(anchor) {
  const p = byId[current], pid = current, chat = activeChat, mode = mcpMode(pid);
  let st = mcpState[pid];
  if (!st || !st.servers && !st.error) { toast(`Checking ${p.name}'s connectors…`); st = await loadTools(pid); }
  const items = [{ heading: `${p.name}'s connectors` }];
  const rank = { on: 0, auth: 1, off: 2, error: 3 };
  const servers = [...(st.servers || [])].sort((x, y) => rank[x.status] - rank[y.status]);
  if (st.error) items.push({ heading: st.error });
  else if (!servers.length) items.push({ heading: "None set up yet" });
  const allowed = (chat.mcpAllow || {})[pid] || [], off = (chat.mcpOff || {})[pid] || [];
  for (const x of servers) {
    const name = shortName(x.name), count = x.tools ? ` · ${x.tools} tools` : "";
    if (x.status === "auth") { items.push({ label: name, icon: "alert", sub: "Needs sign-in", onClick: () => toast(st.signIn || "Sign in to it in the tool itself, then refresh") }); continue; }
    if (x.status === "off" || x.status === "error") { items.push({ label: name, icon: "minus", sub: x.status === "off" ? `Turned off in ${p.name}` : "Not working", onClick: () => toast(x.status === "off" ? `Turn it on in ${p.name} itself first` : `${p.name} couldn't start it. Check it in a terminal`) }); continue; }
    if (mode === "allow") {
      const on = allowed.includes(x.id);
      items.push({ label: name, icon: on ? "check" : "plug", sub: (on ? "Allowed in this chat" : "Not allowed") + count, onClick: () => { setTool(chat, "mcpAllow", pid, x.id, !on); toast(on ? `${name} not allowed anymore` : `${p.name} may use ${name} in this chat`); } });
    } else if (mode === "off") {
      const isOff = off.includes(x.id);
      items.push({ label: name, icon: isOff ? "minus" : "check", sub: isOff ? "Off in this chat" : "On", onClick: () => { setTool(chat, "mcpOff", pid, x.id, !isOff); toast(isOff ? `${name} on again` : `${name} off in this chat`); } });
    } else items.push({ label: name, icon: "check", sub: "On", onClick: () => toast(`${p.name} decides when to use ${name}`) });
  }
  const usable = servers.filter((x) => x.status === "on");
  if (mode === "allow" && usable.length > 1) items.push("-",
    allowed.length < usable.length
      ? { label: "Allow all connected", icon: "check", onClick: () => { for (const x of usable) setTool(chat, "mcpAllow", pid, x.id, true); toast(`${p.name} may use all ${usable.length} connectors in this chat`); } }
      : { label: "Allow none", icon: "minus", onClick: () => { for (const x of usable) setTool(chat, "mcpAllow", pid, x.id, false); toast("No connectors allowed"); } });
  items.push("-", { label: "Refresh this list", icon: "refresh", onClick: async () => { toast(`Checking ${p.name}'s connectors…`); await loadTools(pid, true); toolsMenu(anchor); } });
  if (st.signIn && (servers.some((x) => x.status === "auth") || !servers.length)) items.push({ label: "How to add or sign in", icon: "terminal", onClick: () => toast(st.signIn) });
  showMenu(anchor, items, { align: "right" });
}
$("#toolsBtn").onclick = (e) => toolsMenu(e.currentTarget);

// What the AI was refused, and a way to allow it and try again.
function deniedEls(m) {
  const p = byId[m.provider] || { name: m.provider }, out = [];
  const ids = [...new Set(m.denied.map((t) => (/^mcp__(.+?)__/.exec(t) || [])[1]).filter(Boolean))];
  const builtin = m.denied.filter((t) => !t.startsWith("mcp__"));
  const allowed = (activeChat.mcpAllow || {})[m.provider] || [];
  const last = activeChat.messages[activeChat.messages.length - 1] === m;
  for (const id of ids) {
    const name = shortName(serverName(m.provider, id));
    out.push(Object.assign(document.createElement("span"), { className: "denied", innerHTML: `${icon("alert")}${esc(p.name)} wasn't allowed to use ${esc(name)}` }));
    if (allowed.includes(id) || !last || activeChat.pending) continue;
    const b = document.createElement("button"); b.innerHTML = icon("check") + `Allow ${esc(name)} and retry`;
    b.title = `Lets ${p.name} use ${name} in this chat (change it under Connectors), then asks again`;
    b.onclick = () => {
      setTool(activeChat, "mcpAllow", m.provider, id, true);
      if (current !== m.provider) setCurrent(m.provider);
      sendChat(`You can use ${name} now. Please try again.`);
    };
    out.push(b);
  }
  if (builtin.length) out.push(Object.assign(document.createElement("span"), { className: "denied", innerHTML: `${icon("alert")}${esc(p.name)} wasn't allowed to use ${esc(builtin.slice(0, 3).join(", "))}. Change what it may do with the access menu above` }));
  return out;
}

// Gmail, Calendar or Drive: who can reach them? Returns true when it showed a hint.
const GOOGLE_SERVER = /gmail|calendar|drive|google/i;
function googleHint(v) {
  const sendWith = (pid, allow) => { if (allow) for (const id of allow) setTool(activeChat, "mcpAllow", pid, id, true); setCurrent(pid); input.value = ""; autoGrow(input); sendChat(v); };
  const claudeG = (mcpState.claude?.servers || []).filter((x) => GOOGLE_SERVER.test(x.name));
  const ready = claudeG.filter((x) => x.status === "on").map((x) => x.id);
  if (current === "claude" && claudeG.length) {
    const allowed = (activeChat.mcpAllow || {}).claude || [];
    const missing = ready.filter((id) => !allowed.includes(id));
    if (missing.length) { toastAction(`Claude needs your OK to use ${missing.map((id) => shortName(serverName("claude", id))).join(" and ")}. Press Enter again to ask without it`, "Allow and ask", () => sendWith("claude", missing), 8000); return true; }
    if (!ready.length) { toast("Claude's Google connectors need sign-in first: open claude in a terminal, type /mcp and sign in to Gmail, Calendar or Drive. Press Enter again to ask anyway", 9000); return true; }
    return false;
  }
  if (current === "gemini" && googleState.connected) return false;
  if (googleState.connected && byId.gemini) { toastAction(`Gemini has your Google tools. Press Enter again to ask ${byId[current].name} anyway`, "Ask Gemini", () => sendWith("gemini"), 8000); return true; }
  if (ready.length && byId.claude && current !== "claude") { toastAction(`Claude has your Google connectors. Press Enter again to ask ${byId[current].name} anyway`, "Ask Claude", () => sendWith("claude", ready), 8000); return true; }
  return false;
}
// Claude's list takes a few seconds, so get it once in the background.
if (!SIDE) setTimeout(() => { if (byId.claude) loadTools("claude"); }, 4000);

let googleHinted = "";
const GOOGLE_WORDS = /\b(e-?mails?|gmail|inbox|unread|calendar|meetings?|schedule|appointments?|google drive|drive|google docs?|sheets?|my tasks|to-?do)\b/i;
let lastPending = 0;
async function loadGoogle(full = false) {
  const r = await api("/api/google" + (full ? "?agy=1" : ""));
  if (!r.ok) return;
  googleState = r;
  const badge = $(".nav-row[data-view=google] .count");
  badge.textContent = r.pending || ""; badge.hidden = !r.pending;
  if (r.pending > lastPending && !$("#view-google").classList.contains("on")) toastAction(`Gemini wants to ${r.pending === 1 ? "do something" : "do " + r.pending + " things"} in Google`, "Review", () => showView("google"), 8000);
  lastPending = r.pending;
  if (!$("#view-google").classList.contains("on")) return;
  const step = (id, done, text) => { const el = $(id); el.classList.toggle("done", done); $(".state", el).textContent = text; };
  step("#gStep1", r.client, r.client ? "Added" : "Not added yet");
  step("#gStep2", r.connected, r.connected ? `Connected${r.email ? " as " + r.email : ""}` : "Not connected");
  if (full) step("#gStep3", !!r.added, r.agy === false ? "agy isn't installed" : r.added ? "Gemini has the tools" : "Not added yet");
  $("#gConnect").hidden = !r.client || r.connected;
  $("#gDisconnect").hidden = !r.connected;
  $("#gReconnect").hidden = !r.connected;
  $("#gAgy").hidden = full && !!r.added;
  $("#gCmd code").textContent = `agy mcp add google-workspace node "${r.mcp}"`;
  loadActions();
}
async function loadActions() {
  const r = await api("/api/google/actions");
  const ul = $("#gActions"); ul.innerHTML = "";
  if (!r.ok) { ul.innerHTML = `<li class="empty">${esc(r.error || "Couldn't load")}</li>`; return; }
  if (!r.actions.length) { ul.innerHTML = `<li class="empty">Nothing yet. When Gemini wants to send an email or create an event, it waits here</li>`; return; }
  for (const a of r.actions) {
    const li = document.createElement("li"); li.className = "g-action " + a.status;
    const who = byId[a.source];
    li.innerHTML = `<div class="g-top"></div><pre class="g-detail"></pre>`;
    const top = $(".g-top", li);
    if (who) top.append(logo(who));
    top.insertAdjacentHTML("beforeend", `<span class="g-title"></span><span class="muted">${esc(ago(a.created_at))}</span><span class="grow"></span>`);
    $(".g-title", top).textContent = a.title;
    $(".g-detail", li).textContent = a.detail;
    if (a.status === "pending") {
      const no = document.createElement("button"); no.className = "btn ghost"; no.textContent = "Reject";
      const yes = document.createElement("button"); yes.className = "btn primary"; yes.innerHTML = icon("check") + (a.tool === "gmail_send" ? "Send" : "Approve");
      no.onclick = async () => { await post("/api/google/actions/reject", { id: a.id }); loadGoogle(); };
      yes.onclick = async () => {
        yes.disabled = no.disabled = true;
        const res = await post("/api/google/actions/approve", { id: a.id });
        toast(res.ok ? "Done" : res.error || "Google refused it");
        loadGoogle();
      };
      top.append(no, yes);
    } else {
      top.insertAdjacentHTML("beforeend", `<span class="g-status">${esc({ done: "Done", rejected: "Rejected", failed: "Failed", running: "Working" }[a.status] || a.status)}</span>`);
      if (a.status === "failed" && a.result) li.insertAdjacentHTML("beforeend", `<div class="err-text">${esc(a.result)}</div>`);
    }
    ul.append(li);
  }
}
const clientPick = Object.assign(document.createElement("input"), { type: "file", accept: ".json,application/json", hidden: true });
document.body.append(clientPick);
clientPick.onchange = async () => {
  const f = clientPick.files[0]; clientPick.value = "";
  if (!f) return;
  const r = await post("/api/google/client", { json: await f.text() });
  toast(r.ok ? "OAuth client added" : r.error || "Couldn't add it");
  loadGoogle(true);
};
$("#gClient").onclick = () => clientPick.click();
let googleWait = null;
const startConnect = () => {
  window.open("/api/google/connect", "_blank", "noopener");
  clearInterval(googleWait);
  let n = 0;
  googleWait = setInterval(async () => { await loadGoogle(); if (googleState.connected || ++n > 60) { clearInterval(googleWait); if (googleState.connected) toast("Google is connected"); } }, 3000);
};
$("#gConnect").onclick = startConnect;
$("#gReconnect").onclick = startConnect;
$("#gDisconnect").onclick = async () => {
  if (!confirm("Disconnect Google? Gemini loses access to your Gmail, Calendar, Drive and Tasks until you connect again.")) return;
  await post("/api/google/disconnect", {}); toast("Google disconnected"); loadGoogle(true);
};
$("#gAgy").onclick = async () => {
  const b = $("#gAgy"); b.disabled = true;
  const r = await post("/api/google/agy", {});
  b.disabled = false;
  toast(r.ok ? "Gemini has the Google tools now" : r.error || "Couldn't add it");
  loadGoogle(true);
};
$("#gCmdCopy").onclick = () => copyText($("#gCmd code").textContent, "Command copied");
setInterval(() => { if (googleState.connected && !document.hidden) loadGoogle(); }, 20000);

// ---------- start ----------

(async function init() {
  const list = await api("/api/providers");
  if (!Array.isArray(list)) {
    $("#messages").innerHTML = `<div class="start"><h1>Can't reach the app server</h1><p>Start it with start.ps1, start.bat or "node server.js"</p></div>`;
    $("#view-chat").classList.add("on");
    return;
  }
  providers = list;
  for (const p of providers) {
    const saved = store.get("modelList:" + p.id, null);
    if (saved && p.canListModels) p.models = saved;
    byId[p.id] = p;
  }
  // Old saved short names now have versioned entries in the menu.
  const renamed = { opus: "claude-opus-5-5", sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5" };
  if (byId.claude && renamed[modelChoice.claude]) { modelChoice.claude = renamed[modelChoice.claude]; store.set("models", modelChoice); }
  await loadChats();
  chats = chats.filter((c) => c && Array.isArray(c.messages)).map((c) => ({ sessions: {}, cwd: "", ...c }));
  if (!byId[current]) current = (providers.find((p) => p.installed) || providers[0] || {}).id;
  activeChat = (SIDE && chats.find((c) => c.id === store.get("activeChat", ""))) || draft();
  renderPickers(); renderModels(); renderChatList(); renderChat(); renderCompare();
  if (!SIDE) for (const p of providers) if (p.installed && p.canListModels) loadModels(p, true);
  loadProjects();
  if (!SIDE) loadGoogle();
  seedTemplates();
  if (SIDE) { renderSideChats(); return showView("chat"); }
  if (store.get("sideOpen", false)) toggleSide(true);
  showView(store.get("view", "chat"));
})();
