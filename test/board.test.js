"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { DatabaseSync } = require("node:sqlite");
const board = require("../board.js");

test("cards: add, move, no repeats while open, tasks from an answer", () => {
  const db = board.init(new DatabaseSync(":memory:"));
  const a = board.save(db, { title: "Reply to Prof. Budi" });
  assert.strictEqual(a.col, "todo");
  assert.strictEqual(board.save(db, { title: "reply to prof. budi" }), null); // same title, still open
  board.save(db, { id: a.id, title: a.title, col: "done", pos: a.pos });
  assert.ok(board.save(db, { title: "Reply to Prof. Budi" })); // done ones can come back
  const r = board.takeTasks(db, "Your day:\n- 10:00 standup\n[task: Submit IELTS essay]\n[task: Pay UKT]", "gemini");
  assert.strictEqual(r.text, "Your day:\n- 10:00 standup");
  assert.deepStrictEqual(r.added, ["Submit IELTS essay", "Pay UKT"]);
  assert.strictEqual(board.list(db).length, 4);
  assert.strictEqual(board.list(db).find((c) => c.title === "Pay UKT").source, "gemini");
});
