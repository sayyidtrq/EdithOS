// EdithOS front end: State, small helpers, icons, API calls.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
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
  orchestrate: '<path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/><path d="M9 13a4.5 4.5 0 0 0 3-4"/><path d="M12 13h4"/><path d="M12 18h6a2 2 0 0 1 2 2v1"/><path d="M12 8h8"/><path d="M16 8V5a2 2 0 0 1 2-2"/><circle cx="16" cy="13" r=".5"/><circle cx="18" cy="3" r=".5"/><circle cx="20" cy="21" r=".5"/><circle cx="20" cy="8" r=".5"/>',
  relay: '<circle cx="5" cy="12" r="2"/><circle cx="19" cy="12" r="2"/><path d="M7 12h9M13 9l3 3-3 3"/>',
  merge: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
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

// Elapsed time: "12.3s" under a minute, then "6m 38s", "1h 5m", "2d 3h".
function secs(ms) {
  const s = ms / 1000;
  if (s < 60) return s.toFixed(1) + "s";
  const [d, h, m] = [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60];
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m ${Math.floor(s % 60)}s`;
}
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
// A chat can keep its own model per AI (chat.models, set by a Space); otherwise the AI's chosen model.
const modelOf = (p, chat) => (chat && chat.models && chat.models[p.id]) || (modelChoice[p.id] ?? (p.models[0] ? p.models[0].id : ""));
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
