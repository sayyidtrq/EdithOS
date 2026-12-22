"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { judge, QUESTIONS } = require("../jev.js");

test("no key or no prompt means no call", async () => {
  const fetchFn = () => assert.fail("called");
  assert.strictEqual(await judge("hi", { key: "", fetchFn }), null);
  assert.strictEqual(await judge("  ", { key: "k", fetchFn }), null);
});

test("sends the prompt as state, and failures give null", async () => {
  let sent;
  const answers = { task: { choice: "chat" } };
  const r = await judge("hi", { key: "k", fetchFn: async (u, o) => { sent = JSON.parse(o.body); return { ok: true, json: async () => ({ answers }) }; } });
  assert.deepStrictEqual([r.answers, sent.state, Object.keys(sent.questions)], [answers, { prompt: "hi" }, Object.keys(QUESTIONS)]);
  assert.strictEqual(await judge("hi", { key: "k", fetchFn: async () => ({ ok: false, status: 401 }) }), null);
  assert.strictEqual(await judge("hi", { key: "k", fetchFn: async () => { throw new Error("offline"); } }), null);
});
