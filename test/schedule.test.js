"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { isDue } = require("../schedule.js");

const mon = (h, m = 0) => new Date(2026, 11, 14, h, m); // Monday 14 Dec 2026
const s = (o) => ({ on: true, time: "07:00", days: "daily", lastRun: mon(0).getTime(), ...o });

test("due once the time has passed, not before", () => {
  assert.strictEqual(isDue(s(), mon(6, 59)), false);
  assert.strictEqual(isDue(s(), mon(7, 0)), true);
  assert.strictEqual(isDue(s(), mon(13)), true); // the computer was asleep at 07:00
});
test("not again after it ran today", () => {
  assert.strictEqual(isDue(s({ lastRun: mon(7, 1).getTime() }), mon(9)), false);
});
test("off, or not one of its days", () => {
  assert.strictEqual(isDue(s({ on: false }), mon(9)), false);
  assert.strictEqual(isDue(s({ days: "weekends" }), mon(9)), false);
  assert.strictEqual(isDue(s({ days: "weekdays" }), mon(9)), true);
});
