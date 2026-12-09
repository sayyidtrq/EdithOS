// EdithOS front end: Side chat, menus, chat tools, templates.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";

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
