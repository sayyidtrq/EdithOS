// EdithOS front end: the Board, a kanban of things to do. You add cards; an AI adds them with "[task: ...]" lines
// (the morning brief does). Drag a card to another column to move it. Kept in data/app.db by the server.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";

let cards = [];
const COL_NAMES = { todo: "To do", doing: "Doing", done: "Done" };

async function loadBoard() {
  const r = await api("/api/board");
  if (!r.ok) { toast(r.error || "Couldn't load the board"); return; }
  cards = r.cards; renderBoard();
}
async function saveCard(c) {
  const r = await post("/api/board/save", c);
  if (!r.ok) toast(r.error || "Couldn't save the card");
  else if (!r.card) toast("That card is already on the board");
  loadBoard();
}

function renderBoard() {
  const wrap = $("#boardCols"); wrap.innerHTML = "";
  for (const col of Object.keys(COL_NAMES)) {
    const list = cards.filter((c) => c.col === col);
    const sec = document.createElement("section");
    sec.className = "board-col"; sec.dataset.col = col;
    sec.innerHTML = `<h2>${COL_NAMES[col]} <span class="muted">${list.length}</span></h2><ul></ul>`;
    const ul = $("ul", sec);
    for (const c of list) {
      const li = document.createElement("li");
      li.className = "board-card"; li.draggable = true; li.dataset.id = c.id;
      const who = byId[c.source];
      li.innerHTML = `<div class="t"></div><div class="meta">${who ? `${esc(who.name)} · ` : ""}${esc(ago(c.at))}</div>`;
      $(".t", li).textContent = c.title;
      li.title = "Drag to move. Double-click to rename";
      li.ondragstart = (e) => { e.dataTransfer.setData("text/plain", c.id); li.classList.add("drag"); };
      li.ondragend = () => li.classList.remove("drag");
      li.ondblclick = async () => { const t = await askText({ title: "Rename card", value: c.title, ok: "Save" }); if (t) saveCard({ ...c, title: t }); };
      const del = document.createElement("button");
      del.className = "icon-btn del"; del.innerHTML = icon("x"); del.title = "Delete this card"; del.setAttribute("aria-label", "Delete this card");
      del.onclick = async () => {
        await post("/api/board/delete", { id: c.id }); loadBoard();
        toastAction("Card deleted", "Undo", () => saveCard({ title: c.title, col: c.col }));
      };
      li.append(del);
      ul.append(li);
    }
    sec.ondragover = (e) => { e.preventDefault(); sec.classList.add("over"); };
    sec.ondragleave = () => sec.classList.remove("over");
    sec.ondrop = (e) => {
      e.preventDefault(); sec.classList.remove("over");
      const c = cards.find((x) => x.id === e.dataTransfer.getData("text/plain"));
      if (c && c.col !== col) { c.col = col; renderBoard(); saveCard({ id: c.id, title: c.title, col }); }
    };
    if (col === "todo") {
      const f = document.createElement("form"); f.className = "board-add";
      f.innerHTML = `<input class="input" placeholder="Add a card" aria-label="New card" maxlength="300">`;
      f.onsubmit = (e) => { e.preventDefault(); const i = $("input", f); if (i.value.trim()) saveCard({ title: i.value }); i.value = ""; };
      sec.append(f);
    }
    wrap.append(sec);
  }
}

// One click for the morning brief: a weekday schedule with Gemini (it has Gmail, Calendar and Tasks).
const BRIEF_PROMPT = `Give me my morning brief for today. Use my Gmail (unread or important mail from the last 24 hours), my Google Calendar (today and tomorrow morning) and Google Tasks.
Keep it short: first my day in time order, then mail that needs an answer, then anything due soon.
Then, for each concrete thing I have to do, add one line at the very end: [task: what to do, in a few words]`;
$("#briefSetup").onclick = async () => {
  const had = schedules.find((s) => s.name === "Morning brief");
  if (had) { showView("schedules"); openScheduleDialog(had); return; }
  if (!byId.gemini || !byId.gemini.installed) { toast("The morning brief needs Gemini with the Google connector"); return; }
  schedules = [...schedules, { name: "Morning brief", prompt: BRIEF_PROMPT, provider: "gemini", model: "", space: "", time: "07:00", days: "weekdays", on: true }];
  if (!(await saveSchedules())) return;
  const g = await api("/api/google?agy=1");
  if (g.ok && (!g.connected || g.added === false)) toastAction("Morning brief set, but Gemini can't read Google yet", "Connect Google", () => showView("google"));
  else { toast("Morning brief set for weekdays at 07:00. Its tasks land here"); showView("schedules"); }
};
