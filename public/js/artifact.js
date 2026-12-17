// EdithOS front end: artifacts. Preview on an html/svg code block runs it in a sandboxed frame under the block.
"use strict";

// The frame gets its own opaque origin (no allow-same-origin) and may not reach EdithOS's API or post forms;
// scripts, styles, images and fonts may still come from https CDNs.
const ART_CSP = "default-src 'none'; script-src 'unsafe-inline' https:; style-src 'unsafe-inline' https:; img-src data: blob: https:; font-src data: https:; media-src data: blob: https:; form-action 'none'";

function artifactDoc(lang, code) {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${ART_CSP}">`;
  if (lang === "svg") return `<!DOCTYPE html><html><head>${meta}<style>html,body{margin:0;height:100%;display:grid;place-items:center;background:#fff}svg{max-width:100%;max-height:100%}</style></head><body>${code}</body></html>`;
  // The CSP has to come first: put it right after the doctype if there is one.
  return /^\s*<!doctype[^>]*>/i.test(code) ? code.replace(/^\s*<!doctype[^>]*>/i, (d) => d + meta) : meta + code;
}

document.addEventListener("click", (e) => {
  const btn = e.target.closest(".art [data-preview]");
  if (!btn) return;
  const art = btn.closest(".art");
  const open = art.querySelector("iframe");
  if (open) { open.remove(); btn.textContent = "Preview"; return; }
  const frame = document.createElement("iframe");
  frame.sandbox = "allow-scripts allow-modals";
  frame.title = "Artifact preview";
  frame.srcdoc = artifactDoc(art.dataset.lang, art.querySelector("pre").textContent);
  art.append(frame);
  btn.textContent = "Hide preview";
});
