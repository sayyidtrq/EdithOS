// EdithOS front end: Plan limit warning, shared memory, Google.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";

// ---------- plan limit warning ----------
// After an answer, each tool is asked how much of its plan is left (at most every 10 minutes).
// Under 20% on any limit, a warning shows in the chat bar.
const limitChecked = {};
async function checkLimit(p) {
  if (!p || !p.canShowLimits || Date.now() - (limitChecked[p.id] || 0) < 10 * 60 * 1000) return;
  limitChecked[p.id] = Date.now();
  const r = await api("/api/limits?provider=" + p.id);
  if (r.ok) { limitCache[p.id] = { ...r, at: Date.now() }; renderLimitWarn(); }
}
function renderLimitWarn() {
  const low = providers.flatMap((p) => ((limitCache[p.id] || {}).rows || []).filter((m) => m.percent < 20).map((m) => ({ p, m })));
  const b = $("#limitWarn");
  b.hidden = !low.length;
  if (!low.length) return;
  low.sort((a, x) => a.m.percent - x.m.percent);
  const { p, m } = low[0];
  b.innerHTML = icon("alert") + `<span>${esc(p.name)}: ${Math.max(0, m.percent)}% left</span>`;
  b.title = low.map(({ p, m }) => `${p.name} · ${m.label}: ${Math.max(0, m.percent)}% left${m.resets ? ` (resets ${m.resets})` : ""}`).join("\n") + "\n\nOpen Usage for details";
}
$("#limitWarn").onclick = () => showView("usage");


// ---------- memory ----------
// What every AI knows about you, in data/app.db. Chats with memory on send the memories that matter for the
// prompt, and an AI saves new ones by ending its answer with "[remember: ...]".
const CAT_LABEL = { personal: "Personal", preference: "Preference", project: "Project", coding: "Coding", decision: "Decision", other: "Other" };
let memReq = 0;
async function loadMemory() {
  const n = ++memReq;
  const q = $("#memSearch").value.trim();
  const r = await api("/api/memory" + (q ? "?q=" + encodeURIComponent(q) : ""));
  if (n !== memReq) return;
  const ul = $("#memList"); ul.innerHTML = "";
  if (!r.ok) { ul.innerHTML = `<li class="empty">${esc(r.error || "Couldn't load memory")}</li>`; return; }
  const sel = $("#memCat");
  if (!sel.options.length) for (const c of r.categories) sel.add(new Option(CAT_LABEL[c] || c, c, false, c === "personal"));
  $("#memCount").textContent = q ? `${r.memories.length} found` : `${r.memories.length} saved`;
  if (!r.memories.length) ul.innerHTML = `<li class="empty">${q ? "Nothing matches" : "Nothing saved yet. Add something above, type /remember in a chat, or tell an AI something about you"}</li>`;
  for (const m of r.memories) {
    const li = document.createElement("li");
    const who = byId[m.source];
    li.append(who ? logo(who) : Object.assign(document.createElement("span"), { className: "logo team-logo", innerHTML: icon(m.source === "user" ? "pencil" : "brain") }));
    li.insertAdjacentHTML("beforeend", `<div class="tt"><div></div><div>${esc(CAT_LABEL[m.category] || m.category)} · ${esc(who ? "saved by " + who.name : m.source === "user" ? "saved by you" : "saved by " + m.source)} · ${esc(ago(m.at))}</div></div>`);
    $(".tt div", li).textContent = m.content;
    const del = document.createElement("button"); del.className = "icon-btn"; del.title = "Delete this memory"; del.setAttribute("aria-label", "Delete this memory"); del.innerHTML = icon("x");
    del.onclick = async () => {
      const r2 = await post("/api/memory/delete", { id: m.id });
      if (!r2.ok) { toast("Couldn't delete"); return; }
      loadMemory();
      toastAction("Memory deleted", "Undo", async () => { await post("/api/memory/save", { content: m.content, category: m.category, tags: m.tags }); loadMemory(); });
    };
    li.append(del);
    ul.append(li);
  }
  if (r.mcp && !$("#memMcp").dataset.done) renderMcpHelp(r.mcp);
}
function renderMcpHelp(file) {
  const box = $("#memMcpCmds"); $("#memMcp").dataset.done = "1";
  const q = `"${file}"`;
  const rows = [
    ["claude", `claude mcp add -s user -e MEMORY_SOURCE=claude shared-memory -- node ${q}`],
    ["chatgpt", `codex mcp add shared-memory --env MEMORY_SOURCE=chatgpt -- node ${q}`],
    ["gemini", `agy mcp add -e MEMORY_SOURCE=gemini shared-memory node ${q}`],
  ];
  for (const [id, cmd] of rows) {
    const p = byId[id]; if (!p) continue;
    const row = document.createElement("div"); row.className = "cmd-row";
    row.append(logo(p));
    row.insertAdjacentHTML("beforeend", `<code class="mono"></code>`);
    $("code", row).textContent = cmd;
    const b = document.createElement("button"); b.className = "icon-btn"; b.title = "Copy"; b.setAttribute("aria-label", `Copy the ${p.name} command`); b.innerHTML = icon("copy");
    b.onclick = () => copyText(cmd, "Command copied");
    row.append(b); box.append(row);
  }
}
let memTimer;
$("#memSearch").addEventListener("input", () => { clearTimeout(memTimer); memTimer = setTimeout(loadMemory, 150); });
$("#memForm").onsubmit = async (e) => {
  e.preventDefault();
  const t = $("#memInput"), v = t.value.trim();
  if (!v) return;
  const r = await post("/api/memory/save", { content: v, category: $("#memCat").value });
  if (!r.ok) { toast(r.error || "Couldn't save"); return; }
  t.value = ""; toast("Saved to memory"); loadMemory();
};


// ---------- google ----------
// Gmail, Calendar, Drive and Tasks for Gemini (the personal agent), with your own Google Cloud OAuth client.
// Sending email and creating events wait here for your approval.
let googleState = { connected: false, pending: 0 };
