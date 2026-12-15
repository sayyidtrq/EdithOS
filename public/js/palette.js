// EdithOS front end: the command palette (Ctrl+K). One box to jump to a page, chat, Space, schedule or card, or
// to switch AI. Type to filter; every word must match.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";

const VIEWS = { chat: "Chat", team: "Team", memory: "Memory", google: "Google", board: "Board", schedules: "Schedules", projects: "Projects", sessions: "Sessions", usage: "Usage" };

function paletteItems() {
  const out = [{ ic: "plus", t: "New chat", s: "Action", go: () => newChat() }];
  for (const [v, t] of Object.entries(VIEWS)) out.push({ ic: "external", t, s: "Page", go: () => showView(v) });
  for (const p of providers.filter((x) => x.installed)) out.push({ ic: "chat", t: `Use ${p.name}`, s: "AI", go: () => { showView("chat"); setCurrent(p.id); } });
  for (const s of spaces) out.push({ ic: "plus", t: s.name, s: "Space: new chat", go: () => startSpace(s) });
  for (const c of chats.filter((x) => !x.team)) out.push({ ic: "chat", t: c.title || "Untitled", s: "Chat · " + ago(c.at), go: () => { showView("chat"); openChat(c); } });
  for (const c of chats.filter((x) => x.team)) out.push({ ic: "team", t: c.title || "Untitled", s: "Team · " + ago(c.at), go: () => openChat(c) });
  for (const s of schedules) out.push({ ic: "clock", t: s.name, s: `Schedule · ${s.time}`, go: () => { showView("schedules"); openScheduleDialog(s); } });
  for (const c of cards.filter((x) => x.col !== "done")) out.push({ ic: "columns", t: c.title, s: `Card · ${COL_NAMES[c.col]}`, go: () => showView("board") });
  return out;
}

function openPalette() {
  const d = $("#palDlg"), q = $("#palSearch"), ul = $("#palList");
  let all = paletteItems(), shown = [], sel = 0;
  const draw = () => {
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    shown = all.filter((x) => words.every((w) => (x.t + " " + x.s).toLowerCase().includes(w))).slice(0, 60);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    ul.innerHTML = shown.length ? "" : `<li class="hist-empty">Nothing matches</li>`;
    shown.forEach((x, n) => {
      const li = document.createElement("li"); li.className = "hist-item pal-item" + (n === sel ? " on" : ""); li.setAttribute("role", "option");
      li.innerHTML = `${icon(x.ic)}<span class="pal-t"></span><span class="pal-s muted"></span>`;
      $(".pal-t", li).textContent = x.t; $(".pal-s", li).textContent = x.s;
      li.onmouseenter = () => { sel = n; mark(); };
      li.onclick = () => pick(x);
      ul.append(li);
    });
  };
  const mark = () => { [...ul.children].forEach((li, n) => li.classList.toggle("on", n === sel)); const li = ul.children[sel]; if (li) li.scrollIntoView({ block: "nearest" }); };
  const pick = (x) => { d.close(); x.go(); };
  q.value = ""; q.oninput = () => { sel = 0; draw(); };
  q.onkeydown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (shown.length) { sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length; mark(); } }
    else if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if (shown[sel]) pick(shown[sel]); }
  };
  draw(); d.showModal(); q.focus();
  // The board's cards may not be loaded yet: bring them in and redraw.
  if (!cards.length) api("/api/board").then((r) => { if (r.ok && d.open) { cards = r.cards; all = paletteItems(); draw(); } });
}
$("#palClose").onclick = () => $("#palDlg").close();
if (!SIDE) document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); if (!$("#palDlg").open) openPalette(); }
});
