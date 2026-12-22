"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { pickRoute } = require("../public/js/route.js");

const P = [
  { id: "claude", installed: true, routeHints: "plan|architect" },
  { id: "chatgpt", installed: true, routeHints: "test|script" },
  { id: "gemini", installed: true, routeHints: "gmail|calendar" },
];
const lim = (c, g) => ({ claude: { rows: [{ percent: c }] }, gemini: { rows: [{ percent: g }] } });

test("most plan left wins", () => {
  assert.strictEqual(pickRoute(P, lim(80, 40), "hello").p.id, "claude");
});
test("a matching hint wins while that plan has 20% or more left", () => {
  assert.strictEqual(pickRoute(P, lim(43, 88), "plan the architecture").p.id, "claude");
  assert.strictEqual(pickRoute(P, lim(90, 20), "check my gmail").p.id, "gemini");
});
test("a matching hint is ignored under 20% left", () => {
  assert.strictEqual(pickRoute(P, lim(15, 88), "plan the architecture").p.id, "gemini");
});
test("unknown plan counts as 50", () => {
  const r = pickRoute(P, lim(40, 30), "write a test");
  assert.strictEqual(r.p.id, "chatgpt");
  assert.match(r.why, /unknown, fits the prompt/);
});
test("an almost empty plan is skipped even when the hint matches", () => {
  assert.strictEqual(pickRoute(P, lim(3, 20), "plan the architecture").p.id, "chatgpt");
});
test("only installed AIs, and the lowest limit row counts", () => {
  const list = [{ ...P[0] }, { ...P[1], installed: false }];
  assert.strictEqual(pickRoute(list, { claude: { rows: [{ percent: 90 }, { percent: 10 }] } }, "x").why, "10% of plan left");
  assert.strictEqual(pickRoute([], {}, "x"), null);
});

test("Jev's judgment replaces the keywords and sizes the model", () => {
  const list = [
    { id: "claude", installed: true, routeHints: "bug", routeTasks: ["thinking"], routeModels: { easy: "haiku", hard: "opus" } },
    { id: "chatgpt", installed: true, routeTasks: ["code"] },
  ];
  const judged = (choice, noul) => ({ task: { choice }, hard: { noul } });
  assert.strictEqual(pickRoute(list, {}, "fix this bug", judged("code", 0.9)).p.id, "chatgpt");
  const r = pickRoute(list, {}, "x", judged("thinking", 0.9));
  assert.deepStrictEqual([r.p.id, r.model], ["claude", "opus"]);
  assert.match(r.why, /hard thinking task \(Jev\)/);
  assert.strictEqual(pickRoute(list, {}, "x", judged("thinking", 0.1)).model, "haiku");
  assert.strictEqual(pickRoute(list, {}, "x", judged("thinking", 0.5)).model, "");
  assert.strictEqual(pickRoute(list, {}, "fix this bug").p.id, "claude");
});
