"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { verify, runCheck } = require("../verify.js");

const first = { ok: true, text: "done", ms: 10, session: "s1", usage: { in: 1, out: 1 } };
const checks = (...oks) => async () => ({ ok: oks.shift(), output: "boom" });

test("a passing check asks nothing more", async () => {
  const r = await verify({ first, command: "c", check: checks(true), fix: () => assert.fail("no fix") });
  assert.deepStrictEqual(r.check, { command: "c", ok: true, fixes: 0 });
  assert.strictEqual(r.text, "done");
});

test("a failing check sends the output back and checks again", async () => {
  let asked = "";
  const r = await verify({ first, command: "c", check: checks(false, true), fix: async (p) => { asked = p; return { ok: true, text: "fixed", ms: 5, usage: { in: 2, out: 3 } }; } });
  assert.match(asked, /boom/);
  assert.deepStrictEqual(r.check, { command: "c", ok: true, fixes: 1 });
  assert.match(r.text, /^done[\s\S]*fixed$/);
  assert.deepStrictEqual([r.ms, r.usage, r.session], [15, { in: 3, out: 4 }, "s1"]);
});

test("gives up after two fixes, and when the AI fails", async () => {
  let n = 0;
  const r = await verify({ first, command: "c", check: checks(false, false, false), fix: async () => { n++; return { ok: true, text: "again", ms: 1 }; } });
  assert.deepStrictEqual([n, r.check.ok, r.check.fixes, r.check.output], [2, false, 2, "boom"]);
  const s = await verify({ first, command: "c", check: checks(false), fix: async () => ({ ok: false, ms: 1, error: "limit" }) });
  assert.deepStrictEqual([s.text, s.check.ok, s.ok], ["done", false, true]);
});

test("runCheck reports exit code and output", async () => {
  assert.strictEqual((await runCheck("node -e \"process.exit(0)\"", __dirname)).ok, true);
  const bad = await runCheck("node -e \"console.log('nope');process.exit(1)\"", __dirname);
  assert.deepStrictEqual([bad.ok, bad.output], [false, "nope"]);
});
