// EdithOS front end: Start-up. Loaded last: every other file has run.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";

// ---------- start ----------

(async function init() {
  const list = await api("/api/providers");
  if (!Array.isArray(list)) {
    $("#messages").innerHTML = `<div class="start"><h1>Can't reach the app server</h1><p>Start it with start.ps1, start.bat or "node server.js"</p></div>`;
    $("#view-chat").classList.add("on");
    return;
  }
  providers = list;
  for (const p of providers) {
    const saved = store.get("modelList:" + p.id, null);
    if (saved && p.canListModels) p.models = saved;
    byId[p.id] = p;
  }
  // Old saved short names now have versioned entries in the menu.
  const renamed = { opus: "claude-opus-5-5", sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5" };
  if (byId.claude && renamed[modelChoice.claude]) { modelChoice.claude = renamed[modelChoice.claude]; store.set("models", modelChoice); }
  await loadChats();
  chats = chats.filter((c) => c && Array.isArray(c.messages)).map((c) => ({ sessions: {}, cwd: "", ...c }));
  if (!byId[current]) current = (providers.find((p) => p.installed) || providers[0] || {}).id;
  activeChat = (SIDE && chats.find((c) => c.id === store.get("activeChat", ""))) || draft();
  renderPickers(); renderModels(); renderChatList(); renderChat(); renderCompare();
  if (autoRoute && !SIDE) for (const p of providers) if (p.installed) checkLimit(p);
  if (!SIDE) for (const p of providers) if (p.installed && p.canListModels) loadModels(p, true);
  loadSpaces();
  if (!SIDE) { loadSchedules(); setInterval(() => { loadSchedules(); syncChats(); }, 20000); }
  loadProjects();
  if (!SIDE) loadGoogle();
  seedTemplates();
  if (SIDE) { renderSideChats(); return showView("chat"); }
  if (store.get("sideOpen", false)) toggleSide(true);
  showView(store.get("view", "chat"));
  openChatFromHash();
})();
// A link like http://localhost:4321/#chat=<id> (what Claude gets back from EdithOS) opens that chat.
async function openChatFromHash() {
  const m = /^#chat=([\w-]{1,40})$/.exec(location.hash);
  if (!m) return;
  history.replaceState(null, "", location.pathname);
  await pullChat(m[1]); // the newest copy: Claude may have just added to it
  const c = chats.find((x) => x.id === m[1]);
  if (c) { renderChatList(); showView("chat"); openChat(c); } else toast("That chat isn't here");
}
window.addEventListener("hashchange", openChatFromHash);
