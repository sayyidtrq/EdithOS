// AI Orchestrator front end. Plain JavaScript, no build step.
const $ = (s) => document.querySelector(s);
const store = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};

let providers = [];          // from providers.json via the server
const byId = {};
let current = store.get("provider", null);   // provider used in chat
let modelChoice = store.get("models", {});   // provider id -> model id
let chats = store.get("chats", []);          // [{id, title, at, messages: [...]}]
let activeChat = null;
let busy = false;

// ---------- helpers ----------

function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

function logo(p, big) {
  const el = document.createElement("span");
  el.className = "logo" + (big ? " big" : "");
  if (p && p.logo) {
    const img = document.createElement("img");
    img.src = p.logo; img.alt = "";
    img.onerror = () => { el.textContent = (p.name || "?")[0]; el.style.background = p.color; img.remove(); };
    el.appendChild(img);
  } else {
    el.textContent = ((p && p.name) || "?")[0];
    el.style.background = (p && p.color) || "#888";
  }
  return el;
}

function modelLabel(p, id) {
  if (!p) return id;
  const m = (p.models || []).find((x) => x.id === id);
  return m ? m.label : id || "Default";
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
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const out = [];
  let list = null;
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  let para = [];
  const flush = () => { if (para.length) { out.push(`<p>${inline(para.join("<br>"))}</p>`); para = []; } };
  for (const line of s.split("\n")) {
    let m;
    if (/^\u0000\d+\u0000$/.test(line.trim())) { flush(); closeList(); out.push(line.trim()); }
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

function copy(text, btn) {
  navigator.clipboard.writeText(text).then(() => { const o = btn.textContent; btn.textContent = "Copied"; setTimeout(() => (btn.textContent = o), 1200); });
}

async function askServer(provider, model, messages) {
  try {
    const r = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider, model, messages }) });
    return await r.json();
  } catch {
    return { ok: false, error: "Can't reach the app server. Is its window still open?" };
  }
}

function autoGrow(t) { t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 240) + "px"; }

// ---------- views ----------

document.querySelectorAll(".nav").forEach((b) => (b.onclick = () => showView(b.dataset.view)));
function showView(v) {
  document.querySelectorAll(".nav").forEach((b) => b.classList.toggle("on", b.dataset.view === v));
  document.querySelectorAll(".view").forEach((s) => s.classList.toggle("on", s.id === "view-" + v));
  store.set("view", v);
}

// ---------- chat: provider + model ----------

function renderPickers() {
  const box = $("#pickers"); box.innerHTML = "";
  for (const p of providers) {
    const b = document.createElement("button");
    b.className = "pick" + (p.id === current ? " on" : "") + (p.installed ? "" : " missing");
    b.style.setProperty("--pc", p.color);
    b.title = (p.installed ? p.goodFor || p.name : `Not installed. ${p.login}`);
    b.appendChild(logo(p));
    b.insertAdjacentHTML("beforeend", `<span>${esc(p.name)}</span>`);
    b.onclick = () => { current = p.id; store.set("provider", current); renderPickers(); renderModels(); };
    box.appendChild(b);
  }
  const p = byId[current];
  $("#chatInput").placeholder = p ? `Message ${p.name}...` : "Message...";
}

function fillModelSelect(sel, p) {
  sel.innerHTML = "";
  const chosen = modelChoice[p.id] ?? (p.models[0] ? p.models[0].id : "");
  const list = [...p.models];
  if (chosen && !list.some((m) => m.id === chosen)) list.push({ id: chosen, label: chosen });
  for (const m of list) sel.add(new Option(m.label, m.id, false, m.id === chosen));
  sel.add(new Option("Other model...", "__other__"));
  sel.onchange = () => {
    let v = sel.value;
    if (v === "__other__") {
      v = (window.prompt(`Type a model name for ${p.name}:`) || "").trim();
      if (!v) { fillModelSelect(sel, p); return; }
    }
    modelChoice[p.id] = v; store.set("models", modelChoice);
    renderModels(); renderCompare();
  };
}

function renderModels() {
  const p = byId[current]; if (!p) return;
  fillModelSelect($("#modelSel"), p);
  $("#refreshModels").style.display = p.canListModels ? "" : "none";
}

$("#refreshModels").onclick = async () => {
  const p = byId[current]; const btn = $("#refreshModels");
  btn.disabled = true; btn.textContent = "…";
  try {
    const r = await (await fetch("/api/models?provider=" + encodeURIComponent(p.id))).json();
    if (r.ok && r.models.length > 1) { p.models = r.models; store.set("modelList:" + p.id, r.models); renderModels(); renderCompare(); }
    else alert(r.error || "The tool did not return any models.");
  } finally { btn.disabled = false; btn.textContent = "↻"; }
};

// ---------- chat: conversations ----------

function saveChats() { store.set("chats", chats.slice(0, 200)); }

function newChat() {
  activeChat = null; renderChat(); renderChatList(); showView("chat"); $("#chatInput").focus();
}
$("#newChat").onclick = newChat;

function renderChatList() {
  const ul = $("#chatList"); ul.innerHTML = "";
  for (const c of chats) {
    const li = document.createElement("li");
    if (activeChat && c.id === activeChat.id) li.className = "on";
    const lastAi = [...c.messages].reverse().find((m) => m.role === "assistant");
    li.appendChild(logo(byId[lastAi ? lastAi.provider : c.provider]));
    li.insertAdjacentHTML("beforeend", `<span class="t">${esc(c.title)}</span>`);
    const del = document.createElement("button"); del.textContent = "✕"; del.title = "Delete chat";
    del.onclick = (e) => { e.stopPropagation(); chats = chats.filter((x) => x.id !== c.id); if (activeChat && activeChat.id === c.id) activeChat = null; saveChats(); renderChatList(); renderChat(); };
    li.appendChild(del);
    li.onclick = () => { activeChat = c; renderChatList(); renderChat(); showView("chat"); };
    ul.appendChild(li);
  }
}

function renderChat() {
  const box = $("#messages"); box.innerHTML = "";
  if (!activeChat || !activeChat.messages.length) {
    const p = byId[current];
    const e = document.createElement("div"); e.className = "empty";
    if (p) e.appendChild(logo(p, true));
    e.insertAdjacentHTML("beforeend", `<h2>${p ? esc(p.name) : "Pick an AI"}</h2><div>${p && p.goodFor ? esc(p.goodFor) : ""}</div>`);
    box.appendChild(e);
    return;
  }
  for (const m of activeChat.messages) box.appendChild(messageEl(m));
  if (busy && activeChat.pending) box.appendChild(typingEl(activeChat.pending));
  box.scrollTop = box.scrollHeight;
}

function messageEl(m) {
  const el = document.createElement("div");
  if (m.role === "user") {
    el.className = "msg user";
    el.innerHTML = `<div class="bubble">${esc(m.content)}</div>`;
    return el;
  }
  const p = byId[m.provider] || { name: m.provider, color: "#888" };
  el.className = "msg ai" + (m.error ? " err" : "");
  const who = document.createElement("div"); who.className = "who";
  who.appendChild(logo(p));
  who.insertAdjacentHTML("beforeend", `<span>${esc(p.name)}</span><span class="m">${esc(modelLabel(p, m.model))}</span>`);
  el.appendChild(who);
  const body = document.createElement("div"); body.className = "body md";
  if (m.error) body.textContent = m.content; else body.innerHTML = md(m.content);
  el.appendChild(body);
  const tools = document.createElement("div"); tools.className = "tools";
  tools.insertAdjacentHTML("beforeend", `<span>${m.ms ? (m.ms / 1000).toFixed(1) + "s" : ""}</span>`);
  const cp = document.createElement("button"); cp.textContent = "Copy"; cp.onclick = () => copy(m.content, cp);
  tools.appendChild(cp);
  el.appendChild(tools);
  return el;
}

function typingEl(pending) {
  const p = byId[pending.provider];
  const el = document.createElement("div"); el.className = "msg ai";
  const who = document.createElement("div"); who.className = "who";
  who.appendChild(logo(p));
  who.insertAdjacentHTML("beforeend", `<span>${esc(p.name)}</span><span class="m">${esc(modelLabel(p, pending.model))}</span>`);
  el.appendChild(who);
  el.insertAdjacentHTML("beforeend", `<div class="body typing"><span></span><span></span><span></span></div>`);
  return el;
}

async function sendChat(text) {
  const p = byId[current];
  if (!p || busy || !text.trim()) return;
  if (!activeChat) {
    activeChat = { id: Date.now().toString(36), title: text.trim().slice(0, 60), at: Date.now(), provider: p.id, messages: [] };
    chats.unshift(activeChat);
  }
  const chat = activeChat;
  const model = modelChoice[p.id] ?? (p.models[0] ? p.models[0].id : "");
  chat.messages.push({ role: "user", content: text });
  chat.pending = { provider: p.id, model };
  busy = true; $("#chatSend").disabled = true;
  saveChats(); renderChatList(); renderChat();

  const history = chat.messages.filter((m) => !m.error).map(({ role, content }) => ({ role, content }));
  const res = await askServer(p.id, model, history);
  chat.messages.push({ role: "assistant", provider: p.id, model, content: res.ok ? res.text || "(empty answer)" : res.error, error: !res.ok, ms: res.ms });
  delete chat.pending;
  busy = false; $("#chatSend").disabled = false;
  // move chat to top
  chats = [chat, ...chats.filter((c) => c.id !== chat.id)];
  saveChats(); renderChatList();
  if (activeChat === chat) renderChat();
}

const chatInput = $("#chatInput");
chatInput.addEventListener("input", () => autoGrow(chatInput));
chatInput.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("#chatForm").requestSubmit(); } });
$("#chatForm").onsubmit = (e) => {
  e.preventDefault();
  const t = chatInput.value; if (!t.trim() || busy) return;
  chatInput.value = ""; autoGrow(chatInput); sendChat(t);
};

// ---------- compare ----------

let cmpOn = store.get("compareOn", {});

function renderCompare() {
  const box = $("#cmpPick"); box.innerHTML = "";
  for (const p of providers) {
    const on = cmpOn[p.id] !== false;
    const card = document.createElement("label"); card.className = "cmp-card" + (on ? "" : " off");
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = on;
    cb.onchange = () => { cmpOn[p.id] = cb.checked; store.set("compareOn", cmpOn); renderCompare(); };
    card.append(cb, logo(p));
    card.insertAdjacentHTML("beforeend", `<span>${esc(p.name)}</span>`);
    const sel = document.createElement("select"); fillModelSelect(sel, p);
    card.appendChild(sel);
    if (!p.installed) card.title = `Not installed. ${p.login}`;
    box.appendChild(card);
  }
}

function colEl(p, model) {
  const col = document.createElement("div"); col.className = "col"; col.style.setProperty("--pc", p.color);
  const head = document.createElement("div"); head.className = "head";
  head.appendChild(logo(p));
  head.insertAdjacentHTML("beforeend", `<span>${esc(p.name)}</span><span class="m">${esc(modelLabel(p, model))}</span>`);
  const body = document.createElement("div"); body.className = "body";
  body.innerHTML = `<div class="typing"><span></span><span></span><span></span></div>`;
  const foot = document.createElement("div"); foot.className = "foot";
  const time = document.createElement("span"); time.className = "grow";
  foot.appendChild(time);
  col.append(head, body, foot);
  return { col, body, foot, time };
}

$("#cmpForm").onsubmit = async (e) => {
  e.preventDefault();
  const prompt = $("#cmpInput").value.trim();
  const picked = providers.filter((p) => cmpOn[p.id] !== false);
  if (!prompt || !picked.length) return;
  const btn = $("#cmpSend"); btn.disabled = true;
  const grid = $("#cmpGrid"); grid.innerHTML = "";
  const started = Date.now();
  const jobs = picked.map((p) => {
    const model = modelChoice[p.id] ?? (p.models[0] ? p.models[0].id : "");
    const ui = colEl(p, model); grid.appendChild(ui.col);
    const tick = setInterval(() => (ui.time.textContent = Math.round((Date.now() - started) / 1000) + "s..."), 1000);
    return askServer(p.id, model, [{ role: "user", content: prompt }]).then((res) => {
      clearInterval(tick);
      const text = res.ok ? res.text || "(empty answer)" : res.error;
      ui.body.className = "body" + (res.ok ? " md" : " err");
      if (res.ok) ui.body.innerHTML = md(text); else ui.body.textContent = text;
      ui.time.textContent = res.ms ? (res.ms / 1000).toFixed(1) + "s" : "";
      const cp = document.createElement("button"); cp.textContent = "Copy"; cp.onclick = () => copy(text, cp);
      ui.foot.appendChild(cp);
      if (res.ok) {
        const cont = document.createElement("button"); cont.textContent = "Continue in chat";
        cont.title = `Open a chat with ${p.name} that starts from this answer`;
        cont.onclick = () => {
          activeChat = { id: Date.now().toString(36), title: prompt.slice(0, 60), at: Date.now(), provider: p.id,
            messages: [{ role: "user", content: prompt }, { role: "assistant", provider: p.id, model, content: text, ms: res.ms }] };
          chats.unshift(activeChat); saveChats();
          current = p.id; store.set("provider", current);
          renderPickers(); renderModels(); renderChatList(); renderChat(); showView("chat");
        };
        ui.foot.appendChild(cont);
      }
    });
  });
  await Promise.all(jobs);
  btn.disabled = false;
};
$("#cmpInput").addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) $("#cmpForm").requestSubmit(); });

// ---------- start ----------

(async function init() {
  try {
    providers = await (await fetch("/api/providers")).json();
  } catch {
    $("#messages").innerHTML = `<div class="empty"><h2>Can't reach the app server</h2><div>Start it with start.bat or "node server.js".</div></div>`;
    return;
  }
  for (const p of providers) {
    const saved = store.get("modelList:" + p.id, null);
    if (saved && p.canListModels) p.models = saved;
    byId[p.id] = p;
  }
  if (!byId[current]) current = (providers.find((p) => p.installed) || providers[0] || {}).id;
  renderPickers(); renderModels(); renderChatList(); renderChat(); renderCompare();
  showView(store.get("view", "chat"));
  chatInput.focus();
})();
