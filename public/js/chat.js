// EdithOS front end: Views, chat (AI, model, folder), chat list and messages, live activity, versions, files changed.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";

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
  if (v === "schedules") loadSchedules();
  if (v === "board") loadBoard();
  if (v === "google") loadGoogle(true);
  syncLoop(v === "projects");
  if (v === "chat") $("#chatInput").focus();
}

// ---------- chat: AI, model, folder ----------

// Auto: each message goes to the AI with the most plan left that fits the prompt (see route.js).
let autoRoute = store.get("autoRoute", false);
function setAuto(on) {
  autoRoute = on; store.set("autoRoute", on);
  if (on) for (const p of providers) if (p.installed) checkLimit(p); // fresh "% left" for the next pick
  renderPickers(); renderModels();
}

function setCurrent(id) {
  if (!byId[id]) return;
  current = id; store.set("provider", id);
  if (autoRoute) { autoRoute = false; store.set("autoRoute", false); }
  renderPickers(); renderModels(); renderChat();
}

function renderPickers() {
  const box = $("#pickers"); box.innerHTML = "";
  const a = document.createElement("button");
  a.type = "button"; a.className = autoRoute ? "on" : "";
  a.setAttribute("role", "radio"); a.setAttribute("aria-checked", autoRoute);
  a.title = "Auto: each message goes to the AI with the most plan left that fits the prompt";
  a.innerHTML = icon("route") + "<span>Auto</span>";
  a.onclick = () => setAuto(true);
  box.appendChild(a);
  for (const p of providers) {
    const b = document.createElement("button");
    b.type = "button";
    const on = !autoRoute && p.id === current;
    b.className = (on ? "on" : "") + (p.installed ? "" : " missing");
    b.setAttribute("role", "radio"); b.setAttribute("aria-checked", on);
    b.title = p.installed ? p.goodFor || p.name : `Not installed. ${p.login}`;
    b.append(logo(p), Object.assign(document.createElement("span"), { textContent: p.name }));
    b.onclick = () => setCurrent(p.id);
    box.appendChild(b);
  }
  const p = byId[current];
  $("#chatInput").placeholder = autoRoute ? "Message (Auto picks the AI)" : p ? `Message ${p.name}` : "Message";
}

function fillModelSelect(sel, p, chat) {
  sel.innerHTML = "";
  const chosen = modelOf(p, chat);
  const list = [...p.models];
  if (chosen && !list.some((m) => m.id === chosen)) list.push({ id: chosen, label: chosen });
  for (const m of list) sel.add(new Option(m.label, m.id, false, m.id === chosen));
  sel.add(new Option("Other model", "__other__"));
  sel.onchange = () => {
    if (sel.value === "__other__") {
      fillModelSelect(sel, p, chat);
      showView("chat"); setCurrent(p.id);
      const t = $("#chatInput"); t.value = "/model "; t.focus(); renderSlash();
      return;
    }
    setModel(p, sel.value, chat);
  };
}

function setModel(p, id, chat) {
  if (chat && chat.models && chat.models[p.id]) { chat.models[p.id] = id; saveChats(); }
  else { modelChoice[p.id] = id; store.set("models", modelChoice); }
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
  fillModelSelect($("#modelSel"), p, activeChat);
  fillEffortSelect($("#effortSel"), p);
  $("#refreshModels").hidden = !p.canListModels || autoRoute;
  $("#modelSel").hidden = autoRoute; // Auto uses each AI's own model and effort choice
  if (autoRoute) $("#effortSel").hidden = true;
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
  renderSpaceChip(); renderSpaces(); renderModels();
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
    if (r.gone) { chats = chats.filter((x) => x.id !== c.id); savedJson.delete(c.id); renderChatList(); } // deleted elsewhere
    else if (r.stale) { if (await pullChat(c.id)) { renderChatList(); if (activeChat.id === c.id) renderChat(); } }
    else if (r.ok) bus && bus.postMessage({ type: "saved", id: c.id });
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

// Take the server's copy of a chat (saved by another pane, or by a schedule), unless this pane is answering in it.
async function pullChat(id) {
  const r = await api(`/api/chats?id=${encodeURIComponent(id)}`);
  if (!r.ok || !r.chat) return false;
  const fresh = { sessions: {}, cwd: "", ...r.chat };
  const j = chats.findIndex((c) => c.id === id); // look again: the list may have changed while waiting
  if (j >= 0 && chats[j].pending) return false;
  savedJson.set(fresh.id, chatJson(fresh));
  if (j >= 0) chats[j] = fresh; else chats.unshift(fresh);
  chats.sort((a, b) => b.at - a.at);
  if (activeChat && activeChat.id === fresh.id) activeChat = fresh;
  if (teamChat && teamChat.id === fresh.id) { teamChat = fresh; renderTeam(); }
  return true;
}

// Chats the server wrote by itself (schedules, prompts from other apps like Claude Desktop): pull in what's new.
let syncedAt = Date.now();
async function syncChats() {
  const r = await api("/api/chats/recent?since=" + syncedAt);
  if (!r.ok || !r.chats.length) return;
  syncedAt = Math.max(syncedAt, ...r.chats.map((c) => c.at));
  for (const c of r.chats) {
    const mine = chats.find((x) => x.id === c.id);
    if (mine && (mine.at >= c.at || mine.pending)) continue; // saved by this page
    const got = await pullChat(c.id), now = chats.find((x) => x.id === c.id);
    if (got && now.run && now.unread) toast(`"${clipText(now.title, 40)}" ${now.run.phase === "done" ? "is done" : now.run.phase === "checkpoint" ? "has a round ready" : "is waiting for you"}`);
    if (got && c.id.startsWith("relay-")) toast(`New answer in "${clipText(chats.find((x) => x.id === c.id).title, 40)}"`);
  }
  renderChatList(); if (chats.some((c) => c.id === activeChat.id)) renderChat();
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
    if (!(await pullChat(m.id))) return;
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

// Under a chat's title: who answered last, when, and how many messages.
function chatMeta(c, lastAi) {
  const p = lastAi && byId[lastAi.provider], n = c.messages.filter((m) => m.role === "user" || m.role === "assistant").length;
  return [c.team ? "Team" : p && (lastAi.model ? modelLabel(p, lastAi.model) : p.name), c.at && ago(c.at), n && `${n} msg${n === 1 ? "" : "s"}`].filter(Boolean).join(" · ");
}

// One row of a sidebar chat list: title with its folder at the top right, details under it.
function chatItem(c, snip) {
  const li = document.createElement("li");
  if (c === activeChat || c === teamChat) li.className = "on";
  const lastAi = [...c.messages].reverse().find((m) => m.role === "assistant");
  if (c.team) li.insertAdjacentHTML("beforeend", `<span class="logo team-logo" title="Team">${icon("team")}</span>`);
  else li.appendChild(logo(byId[(lastAi && lastAi.provider) || Object.keys(c.sessions || {})[0]] || byId[current]));
  li.classList.add("chat-item");
  li.insertAdjacentHTML("beforeend", `<span class="body"><span class="top"><span class="t">${esc(c.title || "Untitled")}</span>${c.cwd ? `<span class="dir" title="${esc(c.cwd)}">${esc(baseName(c.cwd))}</span>` : ""}</span><span class="meta">${esc(chatMeta(c, lastAi))}</span>${snip ? `<span class="snip">${esc(snip)}</span>` : ""}</span>`);
  if (c.pinned) li.insertAdjacentHTML("beforeend", `<span class="pin" title="Pinned">${icon("pin")}</span>`);
  // Answering now (here or in the other pane), or answered while you were in another chat.
  if (c.pending || busyElsewhere.has(c.id)) li.insertAdjacentHTML("beforeend", `<span class="light live" title="Answering" style="--pc:${esc((byId[(c.pending || {}).provider] || {}).color || "var(--accent)")}"></span>`);
  else if (c.unread) li.insertAdjacentHTML("beforeend", `<span class="unread" title="New answer"></span>`);
  const more = document.createElement("button");
  more.className = "del"; more.title = "Rename, pin, export or delete"; more.setAttribute("aria-label", "Chat actions"); more.innerHTML = icon("more");
  more.onclick = (e) => { e.stopPropagation(); chatMenu(more, c); };
  li.appendChild(more);
  li.onclick = () => (c.team ? openTeam(c) : (openChat(c), showView("chat")));
  return li;
}

// Chats outside Spaces are grouped by the folder they work in. Which groups are closed is remembered.
const closedGroups = new Set(store.get("closedGroups", []));
function chatGroup(dir, list) {
  const open = !closedGroups.has(dir), head = document.createElement("li");
  head.className = "chat-group" + (open ? " open" : "");
  head.innerHTML = `<span class="t">${esc(dir ? baseName(dir) : "No folder")}</span><span class="n">${list.length}</span><span class="chev">${icon("chevron")}</span>`;
  if (dir) head.title = dir;
  head.tabIndex = 0; head.setAttribute("aria-expanded", String(open));
  const flip = () => { if (open) closedGroups.add(dir); else closedGroups.delete(dir); store.set("closedGroups", [...closedGroups]); renderChatList(); };
  head.onclick = flip;
  head.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } };
  return open ? [head, ...list.map((c) => chatItem(c))] : [head];
}

// Chats of a Space show under it (spaces.js); the rest, and every search hit, show under Chats.
function renderChatList() {
  const ul = $("#chatList"); ul.innerHTML = "";
  const list = [...chats.filter((c) => c.pinned), ...chats.filter((c) => !c.pinned)];
  if (chatQuery) {
    for (const c of list) { const h = chatMatch(c, chatQuery); if (h) ul.appendChild(chatItem(c, h.snippet)); }
    if (!ul.children.length) ul.innerHTML = `<li class="empty">No chats match</li>`;
    return renderSpaces();
  }
  const groups = new Map(); // folder -> chats, newest folder first
  for (const c of list.filter((x) => !spaceOf(x))) {
    if (c.pinned) { ul.appendChild(chatItem(c)); continue; }
    if (!groups.has(c.cwd || "")) groups.set(c.cwd || "", []);
    groups.get(c.cwd || "").push(c);
  }
  if (groups.size === 1 && groups.has("")) for (const c of groups.get("")) ul.appendChild(chatItem(c));
  else for (const [dir, mine] of groups) ul.append(...chatGroup(dir, mine));
  renderSpaces();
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
  if (m.check) tools.insertAdjacentHTML("beforeend", `<span class="check ${m.check.ok ? "ok" : "bad"}" title="${esc(m.check.ok ? m.check.command : m.check.output || m.check.command)}">${m.check.ok ? "Check passed" : "Check still fails"}${m.check.fixes ? ` after ${m.check.fixes} fix${m.check.fixes > 1 ? "es" : ""}` : ""}</span>`);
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
    const res = await streamAsk({ provider: p.id, model, effort, messages: wire(p, chat.messages.slice(sess.seen)), session: sess.id, cwd: chat.cwd, access: chat.access || "standard", memory: chat.memory !== false, ...mcpOf(chat, p), space: chat.space || "", kind: "chat" }, onStep, pend.ctl.signal);
    if (!res.sessionLost) return { res, name: sess.name };
    delete chat.sessions[p.id]; // the tool lost it: start a new one with the whole chat
    addStep(pend, { kind: "warn", text: "The session is gone. Starting a new one with the whole chat" });
    pend.session = "";
  }
  const name = p.canName ? chat.title : "";
  const res = await streamAsk({ provider: p.id, model, effort, messages: wire(p, chat.messages), cwd: chat.cwd, access: chat.access || "standard", memory: chat.memory !== false, ...mcpOf(chat, p), space: chat.space || "", name, kind: "chat" }, onStep, pend.ctl.signal);
  return { res, name };
}

// Like Claude: the start of the prompt first, then a summed-up title when it arrives (unless you renamed it meanwhile).
async function autoTitle(chat, p, text) {
  const first = chat.title;
  const r = await post("/api/title", { provider: p.id, prompt: text });
  if (!r.title || chat.title !== first || !chats.includes(chat)) return;
  chat.title = r.title;
  saveChats(); renderChatList();
  if (SIDE) renderSideChats();
}

let judging = false; // waiting for Jev to judge an Auto message
async function sendChat(text) {
  const chat = activeChat;
  let route = null;
  if (autoRoute && !chat.pending && text.trim()) {
    if (judging) { $("#chatInput").value = text; toast("Still picking an AI for your last message"); return; }
    judging = true;
    const judged = await post("/api/judge", { prompt: text }).catch(() => ({}));
    judging = false;
    route = pickRoute(providers, limitCache, text, judged.answers);
  }
  const p = route ? route.p : byId[current];
  if (!p || chat.pending || !text.trim()) return;
  if (busyElsewhere.has(chat.id)) { toast(SIDE ? "This chat is answering in the main window" : "This chat is answering in the side chat"); return; }
  if (!chats.includes(chat)) {
    const untitled = !chat.title;
    chat.title = chat.title || text.trim().replace(/\s+/g, " ").slice(0, 60); chats.unshift(chat);
    if (untitled) autoTitle(chat, p, text);
    if (SIDE) { store.set("activeChat", chat.id); renderSideChats(); window.parent.postMessage({ type: "side-active", id: chat.id }, location.origin); }
  }
  logPrompt(text, chat.title);
  const files = chatAtt.take();
  chat.messages.push(files.length ? { role: "user", content: text, files } : { role: "user", content: text });
  if (route) chat.messages.push({ role: "note", content: `Auto picked ${p.name}: ${route.why}` });
  // Auto's model for this message, unless the chat already has its own for that AI (a Space's).
  await runTurn(chat, p, route && !(chat.models || {})[p.id] ? route.model : "");
}

// p answers the chat's last message. Returns the answer it added, or null if you stopped it.
async function runTurn(chat, p, routed) {
  const model = routed || modelOf(p, chat), effort = effortOf(p);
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
  else chat.messages.push(ans = { role: "assistant", provider: p.id, model, effort, content: res.ok ? res.text || "(empty answer)" : res.error, error: !res.ok, ms: res.ms, tokens: res.usage || null, ...(res.remembered ? { remembered: res.remembered } : {}), ...(res.tasks ? { tasks: res.tasks } : {}), ...(res.check ? { check: res.check } : {}), ...(res.denied ? { denied: res.denied } : {}), ...(res.changes ? { changes: res.changes } : {}) });
  if (res.tasks) toast(`${p.name} added ${res.tasks.length === 1 ? "a card" : res.tasks.length + " cards"} to the board`);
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
  showMenu(anchor, [{ heading: "Answer again with" }, ...list.map((p) => ({ label: p.name, logo: p, sub: modelText(p, modelOf(p, activeChat), effortOf(p)), onClick: () => rerun(activeChat, p) }))]);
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
