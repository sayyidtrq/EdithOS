// Run: node --test
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { md } = require("../public/js/markdown.js");

test("escapes HTML before formatting", () => {
  assert.strictEqual(md("<script>x</script> **b**"), "<p>&lt;script&gt;x&lt;/script&gt; <strong>b</strong></p>");
});

test("pipe table with alignment", () => {
  const h = md("| a | b |\n|:-:|--:|\n| 1 | **2** |");
  assert.match(h, /<table><thead><tr><th style="text-align:center">a<\/th><th style="text-align:right">b<\/th><\/tr><\/thead>/);
  assert.match(h, /<tbody><tr><td style="text-align:center">1<\/td><td style="text-align:right"><strong>2<\/strong><\/td><\/tr><\/tbody>/);
});

test("--- is a divider, not a table", () => {
  assert.strictEqual(md("x\n\n---\n\ny"), "<p>x</p><hr><p>y</p>");
});

test("code blocks are not formatted", () => {
  assert.strictEqual(md("```\n**no** | a |\n```"), "<pre><code>**no** | a |</code></pre>");
});

test("lists and headings", () => {
  assert.strictEqual(md("# T\n- a\n- b\n1. c"), "<h1>T</h1><ul><li>a</li><li>b</li></ul><ol><li>c</li></ol>");
});

test("math is set aside; prices are not math", () => {
  assert.strictEqual(md("so $a*b*c$ and **x**"), '<p>so <code class="math">a*b*c</code> and <strong>x</strong></p>');
  assert.strictEqual(md("costs $5 and $10"), "<p>costs $5 and $10</p>");
  assert.strictEqual(md("$$x<y$$ \\(z\\)"), '<p><code class="math">x&lt;y</code> <code class="math">z</code></p>');
  assert.strictEqual(md("`$no$`"), "<p><code>$no$</code></p>");
});

test("html and svg blocks get a Preview button, escaped", () => {
  const h = md("```html\n<script>alert(1)</script>\n```");
  assert.match(h, /^<div class="art" data-lang="html">.*data-preview>Preview<\/button><\/div><pre><code>&lt;script&gt;alert\(1\)&lt;\/script&gt;<\/code><\/pre><\/div>$/);
  assert.doesNotMatch(md("```js\nx\n```"), /data-preview/);
});
