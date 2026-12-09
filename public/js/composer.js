// EdithOS front end: Prompt history and Markdown preview.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";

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
