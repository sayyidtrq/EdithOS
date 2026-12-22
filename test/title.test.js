"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { cleanTitle } = require("../title.js");

test("cleanTitle strips quotes, marks and extra lines", () => {
  assert.strictEqual(cleanTitle('"Deploy Node ke VPS."\n\nSemoga membantu'), "Deploy Node ke VPS");
  assert.strictEqual(cleanTitle("## **Revamp UI Dashboard**"), "Revamp UI Dashboard");
  assert.strictEqual(cleanTitle("Title: Apa itu SDLC"), "Apa itu SDLC");
  assert.strictEqual(cleanTitle("\n  \n"), "");
  assert.strictEqual(cleanTitle("x".repeat(90)).length, 60);
});
