// The board: a kanban of things to do (To do, Doing, Done) in data/app.db. You add cards, and an AI adds one by
// ending its answer with "[task: ...]" (the morning brief does). server.js serves it at /api/board.
"use strict";

const COLS = ["todo", "doing", "done"];
const TASK = /^[ \t]*\[task:\s*(.+?)\]\s*$/gim;

function init(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS cards (id TEXT PRIMARY KEY, title TEXT NOT NULL, col TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'user',
    pos REAL NOT NULL, at INTEGER NOT NULL)`);
  return db;
}
const list = (db) => db.prepare("SELECT * FROM cards ORDER BY pos").all().map((r) => ({ ...r }));

// Add or change a card. A new card with the same title as one not done yet is left out (briefs repeat themselves).
function save(db, { id, title, col = "todo", source = "user", pos }) {
  const text = String(title || "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (!text) throw new Error("The card is empty.");
  const c = COLS.includes(col) ? col : "todo";
  const old = id ? db.prepare("SELECT * FROM cards WHERE id = ?").get(String(id)) : null;
  if (!old && db.prepare("SELECT 1 FROM cards WHERE lower(title) = lower(?) AND col != 'done'").get(text)) return null;
  const p = Number.isFinite(pos) ? pos : (db.prepare("SELECT max(pos) m FROM cards").get().m || 0) + 1;
  const card = { id: old ? old.id : Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: text, col: c,
    source: old ? old.source : String(source).slice(0, 20), pos: p, at: old ? old.at : Date.now() };
  db.prepare(`INSERT INTO cards (id, title, col, source, pos, at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET title = excluded.title, col = excluded.col, pos = excluded.pos`).run(card.id, card.title, card.col, card.source, card.pos, card.at);
  return card;
}
const remove = (db, id) => db.prepare("DELETE FROM cards WHERE id = ?").run(String(id));

// Takes "[task: ...]" lines out of an answer and puts them on the board. Returns the text without them and the
// titles added.
function takeTasks(db, text, source) {
  const added = [];
  const rest = String(text).replace(TASK, (_, t) => { try { const c = save(db, { title: t, source }); if (c) added.push(c.title); } catch {} return ""; }).trim();
  return { text: rest, added };
}

module.exports = { COLS, init, list, save, remove, takeTasks };
