// EdithOS front end: Connectors (MCP servers).
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";

// ---------- connectors ----------
// The MCP servers each AI already has (Claude's claude.ai connectors and plugins, Codex's servers, agy's).
// Claude asks before using one, and a question is a refusal here, so a chat allows the ones it needs.
// Codex uses its servers freely, so a chat can turn one off instead.
const mcpState = {};
const mcpOf = (chat, p) => ({ mcpAllow: (chat.mcpAllow || {})[p.id] || [], mcpOff: (chat.mcpOff || {})[p.id] || [] });
const mcpMode = (pid) => (pid === "claude" ? "allow" : pid === "chatgpt" ? "off" : "none");
async function loadTools(pid, fresh = false) {
  const st = mcpState[pid] || (mcpState[pid] = {});
  if (st.loading) return st.loading;
  st.loading = api(`/api/tools?provider=${encodeURIComponent(pid)}${fresh ? "&fresh=1" : ""}`).then((r) => {
    Object.assign(st, { servers: r.ok ? r.servers : st.servers || null, error: r.ok ? "" : r.error, signIn: r.signIn || "", loading: null });
    if (pid === current) renderToolsBtn();
    return st;
  }).catch(() => { st.loading = null; return st; });
  return st.loading;
}
const serverName = (pid, id) => ((mcpState[pid]?.servers || []).find((x) => x.id === id) || {}).name || id.replace(/^claude_ai_/, "").replace(/_/g, " ");
const shortName = (name) => String(name).replace(/^claude\.ai\s+/i, "").replace(/^plugin:[^:]+:/, "");
function chatList(chat, key, pid) { const o = chat[key] || (chat[key] = {}); return o[pid] || (o[pid] = []); }
function setTool(chat, key, pid, id, on) {
  const list = chatList(chat, key, pid), i = list.indexOf(id);
  if (on && i < 0) list.push(id);
  if (!on && i >= 0) list.splice(i, 1);
  if (!list.length) delete chat[key][pid];
  if (chats.includes(chat)) saveChats();
  if (chat === activeChat) renderToolsBtn();
}
function renderToolsBtn() {
  const b = $("#toolsBtn"); if (!b) return;
  const p = byId[current], mode = mcpMode(current);
  b.hidden = !p || mode === "none" && !(mcpState[current]?.servers || []).length;
  if (b.hidden) return;
  const n = mode === "allow" ? ((activeChat.mcpAllow || {})[current] || []).length : ((activeChat.mcpOff || {})[current] || []).length;
  b.innerHTML = icon("plug") + `<span>Connectors</span>` + (n ? `<span class="count">${mode === "allow" ? n : "−" + n}</span>` : "");
  b.title = mode === "allow" ? (n ? `${p.name} may use ${n} connector${n === 1 ? "" : "s"} in this chat` : `${p.name}'s connectors. It asks before using one, which is a refusal here, so allow the ones this chat needs`) : n ? `${n} of ${p.name}'s connectors are off in this chat` : `${p.name}'s connectors. All on`;
}
async function toolsMenu(anchor) {
  const p = byId[current], pid = current, chat = activeChat, mode = mcpMode(pid);
  let st = mcpState[pid];
  if (!st || !st.servers && !st.error) { toast(`Checking ${p.name}'s connectors…`); st = await loadTools(pid); }
  const items = [{ heading: `${p.name}'s connectors` }];
  const rank = { on: 0, auth: 1, off: 2, error: 3 };
  const servers = [...(st.servers || [])].sort((x, y) => rank[x.status] - rank[y.status]);
  if (st.error) items.push({ heading: st.error });
  else if (!servers.length) items.push({ heading: "None set up yet" });
  const allowed = (chat.mcpAllow || {})[pid] || [], off = (chat.mcpOff || {})[pid] || [];
  for (const x of servers) {
    const name = shortName(x.name), count = x.tools ? ` · ${x.tools} tools` : "";
    if (x.status === "auth") { items.push({ label: name, icon: "alert", sub: "Needs sign-in", onClick: () => toast(st.signIn || "Sign in to it in the tool itself, then refresh") }); continue; }
    if (x.status === "off" || x.status === "error") { items.push({ label: name, icon: "minus", sub: x.status === "off" ? `Turned off in ${p.name}` : "Not working", onClick: () => toast(x.status === "off" ? `Turn it on in ${p.name} itself first` : `${p.name} couldn't start it. Check it in a terminal`) }); continue; }
    if (mode === "allow") {
      const on = allowed.includes(x.id);
      items.push({ label: name, icon: on ? "check" : "plug", sub: (on ? "Allowed in this chat" : "Not allowed") + count, onClick: () => { setTool(chat, "mcpAllow", pid, x.id, !on); toast(on ? `${name} not allowed anymore` : `${p.name} may use ${name} in this chat`); } });
    } else if (mode === "off") {
      const isOff = off.includes(x.id);
      items.push({ label: name, icon: isOff ? "minus" : "check", sub: isOff ? "Off in this chat" : "On", onClick: () => { setTool(chat, "mcpOff", pid, x.id, !isOff); toast(isOff ? `${name} on again` : `${name} off in this chat`); } });
    } else items.push({ label: name, icon: "check", sub: "On", onClick: () => toast(`${p.name} decides when to use ${name}`) });
  }
  const usable = servers.filter((x) => x.status === "on");
  if (mode === "allow" && usable.length > 1) items.push("-",
    allowed.length < usable.length
      ? { label: "Allow all connected", icon: "check", onClick: () => { for (const x of usable) setTool(chat, "mcpAllow", pid, x.id, true); toast(`${p.name} may use all ${usable.length} connectors in this chat`); } }
      : { label: "Allow none", icon: "minus", onClick: () => { for (const x of usable) setTool(chat, "mcpAllow", pid, x.id, false); toast("No connectors allowed"); } });
  items.push("-", { label: "Refresh this list", icon: "refresh", onClick: async () => { toast(`Checking ${p.name}'s connectors…`); await loadTools(pid, true); toolsMenu(anchor); } });
  if (st.signIn && (servers.some((x) => x.status === "auth") || !servers.length)) items.push({ label: "How to add or sign in", icon: "terminal", onClick: () => toast(st.signIn) });
  showMenu(anchor, items, { align: "right" });
}
$("#toolsBtn").onclick = (e) => toolsMenu(e.currentTarget);

// What the AI was refused, and a way to allow it and try again.
function deniedEls(m) {
  const p = byId[m.provider] || { name: m.provider }, out = [];
  const ids = [...new Set(m.denied.map((t) => (/^mcp__(.+?)__/.exec(t) || [])[1]).filter(Boolean))];
  const builtin = m.denied.filter((t) => !t.startsWith("mcp__"));
  const allowed = (activeChat.mcpAllow || {})[m.provider] || [];
  const last = activeChat.messages[activeChat.messages.length - 1] === m;
  for (const id of ids) {
    const name = shortName(serverName(m.provider, id));
    out.push(Object.assign(document.createElement("span"), { className: "denied", innerHTML: `${icon("alert")}${esc(p.name)} wasn't allowed to use ${esc(name)}` }));
    if (allowed.includes(id) || !last || activeChat.pending) continue;
    const b = document.createElement("button"); b.innerHTML = icon("check") + `Allow ${esc(name)} and retry`;
    b.title = `Lets ${p.name} use ${name} in this chat (change it under Connectors), then asks again`;
    b.onclick = () => {
      setTool(activeChat, "mcpAllow", m.provider, id, true);
      if (current !== m.provider) setCurrent(m.provider);
      sendChat(`You can use ${name} now. Please try again.`);
    };
    out.push(b);
  }
  if (builtin.length) out.push(Object.assign(document.createElement("span"), { className: "denied", innerHTML: `${icon("alert")}${esc(p.name)} wasn't allowed to use ${esc(builtin.slice(0, 3).join(", "))}. Change what it may do with the access menu above` }));
  return out;
}

// Gmail, Calendar or Drive: who can reach them? Returns true when it showed a hint.
const GOOGLE_SERVER = /gmail|calendar|drive|google/i;
function googleHint(v) {
  const sendWith = (pid, allow) => { if (allow) for (const id of allow) setTool(activeChat, "mcpAllow", pid, id, true); setCurrent(pid); input.value = ""; autoGrow(input); sendChat(v); };
  const claudeG = (mcpState.claude?.servers || []).filter((x) => GOOGLE_SERVER.test(x.name));
  const ready = claudeG.filter((x) => x.status === "on").map((x) => x.id);
  if (current === "claude" && claudeG.length) {
    const allowed = (activeChat.mcpAllow || {}).claude || [];
    const missing = ready.filter((id) => !allowed.includes(id));
    if (missing.length) { toastAction(`Claude needs your OK to use ${missing.map((id) => shortName(serverName("claude", id))).join(" and ")}. Press Enter again to ask without it`, "Allow and ask", () => sendWith("claude", missing), 8000); return true; }
    if (!ready.length) { toast("Claude's Google connectors need sign-in first: open claude in a terminal, type /mcp and sign in to Gmail, Calendar or Drive. Press Enter again to ask anyway", 9000); return true; }
    return false;
  }
  if (current === "gemini" && googleState.connected) return false;
  if (googleState.connected && byId.gemini) { toastAction(`Gemini has your Google tools. Press Enter again to ask ${byId[current].name} anyway`, "Ask Gemini", () => sendWith("gemini"), 8000); return true; }
  if (ready.length && byId.claude && current !== "claude") { toastAction(`Claude has your Google connectors. Press Enter again to ask ${byId[current].name} anyway`, "Ask Claude", () => sendWith("claude", ready), 8000); return true; }
  return false;
}
// Claude's list takes a few seconds, so get it once in the background.
if (!SIDE) setTimeout(() => { if (byId.claude) loadTools("claude"); }, 4000);

let googleHinted = "";
const GOOGLE_WORDS = /\b(e-?mails?|gmail|inbox|unread|calendar|meetings?|schedule|appointments?|google drive|drive|google docs?|sheets?|my tasks|to-?do)\b/i;
let lastPending = 0;
async function loadGoogle(full = false) {
  const r = await api("/api/google" + (full ? "?agy=1" : ""));
  if (!r.ok) return;
  googleState = r;
  const badge = $(".nav-row[data-view=google] .count");
  badge.textContent = r.pending || ""; badge.hidden = !r.pending;
  if (r.pending > lastPending && !$("#view-google").classList.contains("on")) toastAction(`Gemini wants to ${r.pending === 1 ? "do something" : "do " + r.pending + " things"} in Google`, "Review", () => showView("google"), 8000);
  lastPending = r.pending;
  if (!$("#view-google").classList.contains("on")) return;
  const step = (id, done, text) => { const el = $(id); el.classList.toggle("done", done); $(".state", el).textContent = text; };
  step("#gStep1", r.client, r.client ? "Added" : "Not added yet");
  step("#gStep2", r.connected, r.connected ? `Connected${r.email ? " as " + r.email : ""}` : "Not connected");
  if (full) step("#gStep3", !!r.added, r.agy === false ? "agy isn't installed" : r.added ? "Gemini has the tools" : "Not added yet");
  $("#gConnect").hidden = !r.client || r.connected;
  $("#gDisconnect").hidden = !r.connected;
  $("#gReconnect").hidden = !r.connected;
  $("#gAgy").hidden = full && !!r.added;
  $("#gCmd code").textContent = `agy mcp add google-workspace node "${r.mcp}"`;
  loadActions();
}
async function loadActions() {
  const r = await api("/api/google/actions");
  const ul = $("#gActions"); ul.innerHTML = "";
  if (!r.ok) { ul.innerHTML = `<li class="empty">${esc(r.error || "Couldn't load")}</li>`; return; }
  if (!r.actions.length) { ul.innerHTML = `<li class="empty">Nothing yet. When Gemini wants to send an email or create an event, it waits here</li>`; return; }
  for (const a of r.actions) {
    const li = document.createElement("li"); li.className = "g-action " + a.status;
    const who = byId[a.source];
    li.innerHTML = `<div class="g-top"></div><pre class="g-detail"></pre>`;
    const top = $(".g-top", li);
    if (who) top.append(logo(who));
    top.insertAdjacentHTML("beforeend", `<span class="g-title"></span><span class="muted">${esc(ago(a.created_at))}</span><span class="grow"></span>`);
    $(".g-title", top).textContent = a.title;
    $(".g-detail", li).textContent = a.detail;
    if (a.status === "pending") {
      const no = document.createElement("button"); no.className = "btn ghost"; no.textContent = "Reject";
      const yes = document.createElement("button"); yes.className = "btn primary"; yes.innerHTML = icon("check") + (a.tool === "gmail_send" ? "Send" : "Approve");
      no.onclick = async () => { await post("/api/google/actions/reject", { id: a.id }); loadGoogle(); };
      yes.onclick = async () => {
        yes.disabled = no.disabled = true;
        const res = await post("/api/google/actions/approve", { id: a.id });
        toast(res.ok ? "Done" : res.error || "Google refused it");
        loadGoogle();
      };
      top.append(no, yes);
    } else {
      top.insertAdjacentHTML("beforeend", `<span class="g-status">${esc({ done: "Done", rejected: "Rejected", failed: "Failed", running: "Working" }[a.status] || a.status)}</span>`);
      if (a.status === "failed" && a.result) li.insertAdjacentHTML("beforeend", `<div class="err-text">${esc(a.result)}</div>`);
    }
    ul.append(li);
  }
}
const clientPick = Object.assign(document.createElement("input"), { type: "file", accept: ".json,application/json", hidden: true });
document.body.append(clientPick);
clientPick.onchange = async () => {
  const f = clientPick.files[0]; clientPick.value = "";
  if (!f) return;
  const r = await post("/api/google/client", { json: await f.text() });
  toast(r.ok ? "OAuth client added" : r.error || "Couldn't add it");
  loadGoogle(true);
};
$("#gClient").onclick = () => clientPick.click();
let googleWait = null;
const startConnect = () => {
  window.open("/api/google/connect", "_blank", "noopener");
  clearInterval(googleWait);
  let n = 0;
  googleWait = setInterval(async () => { await loadGoogle(); if (googleState.connected || ++n > 60) { clearInterval(googleWait); if (googleState.connected) toast("Google is connected"); } }, 3000);
};
$("#gConnect").onclick = startConnect;
$("#gReconnect").onclick = startConnect;
$("#gDisconnect").onclick = async () => {
  if (!confirm("Disconnect Google? Gemini loses access to your Gmail, Calendar, Drive and Tasks until you connect again.")) return;
  await post("/api/google/disconnect", {}); toast("Google disconnected"); loadGoogle(true);
};
$("#gAgy").onclick = async () => {
  const b = $("#gAgy"); b.disabled = true;
  const r = await post("/api/google/agy", {});
  b.disabled = false;
  toast(r.ok ? "Gemini has the Google tools now" : r.error || "Couldn't add it");
  loadGoogle(true);
};
$("#gCmdCopy").onclick = () => copyText($("#gCmd code").textContent, "Command copied");
setInterval(() => { if (googleState.connected && !document.hidden) loadGoogle(); }, 20000);
