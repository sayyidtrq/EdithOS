"use strict";
const test = require("node:test");
const assert = require("node:assert");
const os = require("os"), path = require("path"), fs = require("fs");
const mem = require("../memory.js");

test("a Space's memory tags bring their memories into the prompt", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "edithos-mem-"));
  const db = mem.open(path.join(dir, "t.db"));
  mem.save(db, { content: "Applying to Imperial MSc AI", category: "project", tags: ["MSc"] });
  mem.save(db, { content: "Runs 10K at 7:00/km", category: "other", tags: ["running"] });
  assert.deepStrictEqual(mem.tagged(db, ["msc"]).map((m) => m.content), ["Applying to Imperial MSc AI"]);
  assert.deepStrictEqual(mem.tagged(db, []), []);
  const withTag = mem.forPrompt(db, "hello there", { tags: ["running"] }).map((m) => m.content);
  assert.ok(withTag.includes("Runs 10K at 7:00/km"));
  assert.ok(!mem.forPrompt(db, "hello there").map((m) => m.content).includes("Runs 10K at 7:00/km"));
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
