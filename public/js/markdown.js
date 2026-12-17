// EdithOS front end: Markdown renderer. No DOM use, so tests can load it in Node.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Math: KaTeX when the page has loaded it, else the TeX as code (tests run without it).
const tex = (t, display) => typeof katex === "object"
  ? katex.renderToString(t, { displayMode: display, throwOnError: false, strict: "ignore" })
  : `<code class="math">${esc(t)}</code>`;

// HTML and SVG code blocks get a Preview button (artifact.js runs it in a sandboxed frame).
const PREVIEW = /^(html|svg)$/i;

// Small, safe Markdown renderer: HTML is escaped first.
function md(src) {
  const blocks = [];
  const keep = (html, mark = "\u0000") => { blocks.push(html); return `${mark}${blocks.length - 1}${mark}`; };
  let s = String(src).replace(/```([\w+-]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
    const pre = `<pre><code>${esc(code.replace(/\n$/, ""))}</code></pre>`;
    return keep(PREVIEW.test(lang) ? `<div class="art" data-lang="${lang.toLowerCase()}"><div class="art-bar"><span>${lang.toLowerCase()}</span><button type="button" data-preview>Preview</button></div>${pre}</div>` : pre);
  });
  // Inline code and math are set aside before escaping, so neither gets Markdown-formatted. \u0001 marks inline ones.
  s = s.replace(/`([^`\n]+)`/g, (_, c) => keep(`<code>${esc(c)}</code>`, "\u0001"))
    .replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (_, a, b) => keep(tex((a || b).trim(), true), "\u0001"))
    .replace(/\\\((.+?)\\\)/g, (_, a) => keep(tex(a, false), "\u0001"))
    // $x$ but not prices like "$5 and $10": no space just inside the $s, no digit or letter right after the closing one.
    .replace(/(^|[^\\$\w])\$([^\s$](?:[^$\n]*?[^\s$\\])?)\$(?![\w$])/g, (_, pre, a) => pre + keep(tex(a, false), "\u0001"));
  s = esc(s);
  const inline = (t) => t
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\[([^\]]+)\]\((file:\/\/\/[^\s)]+)\)/g, '<a href="#" data-file="$2" title="Open in Projects">$1</a>')
    .replace(/(^|[\s(])(file:\/\/\/[^\s)<]+)/g, '$1<a href="#" data-file="$2" title="Open in Projects">$2</a>');
  const out = [];
  let list = null, para = [];
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  const flush = () => { if (para.length) { out.push(`<p>${inline(para.join("<br>"))}</p>`); para = []; } };
  const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  const lines = s.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?(\s*:?-+:?\s*\|)+\s*:?-*:?\s*\|?\s*$/.test(lines[i + 1] || "")) {
      flush(); closeList();
      const align = cells(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? "center" : /-:$/.test(c) ? "right" : ""));
      const td = (tag, c, j) => `<${tag}${align[j] ? ` style="text-align:${align[j]}"` : ""}>${inline(c)}</${tag}>`;
      let html = `<div class="md-tbl"><table><thead><tr>${cells(line).map((c, j) => td("th", c, j)).join("")}</tr></thead><tbody>`;
      for (i += 2; i < lines.length && /^\s*\|/.test(lines[i]); i++) html += `<tr>${cells(lines[i]).map((c, j) => td("td", c, j)).join("")}</tr>`;
      i--; out.push(html + "</tbody></table></div>");
    }
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); closeList(); out.push("<hr>"); }
    else if (/^\u0000\d+\u0000$/.test(line.trim())) { flush(); closeList(); out.push(line.trim()); }
    else if ((m = /^(#{1,4})\s+(.*)/.exec(line))) { flush(); closeList(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); }
    else if ((m = /^\s*[-*]\s+(.*)/.exec(line))) { flush(); if (list !== "ul") { closeList(); out.push("<ul>"); list = "ul"; } out.push(`<li>${inline(m[1])}</li>`); }
    else if ((m = /^\s*\d+[.)]\s+(.*)/.exec(line))) { flush(); if (list !== "ol") { closeList(); out.push("<ol>"); list = "ol"; } out.push(`<li>${inline(m[1])}</li>`); }
    else if ((m = /^&gt;\s?(.*)/.exec(line))) { flush(); closeList(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); }
    else if (!line.trim()) { flush(); closeList(); }
    else { closeList(); para.push(line); }
  }
  flush(); closeList();
  return out.join("").replace(/\u0001(\d+)\u0001/g, (_, i) => blocks[i]).replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[i]);
}

if (typeof module === "object") module.exports = { esc, md };
