// EdithOS front end: Schedules. Prompts the server runs by itself at a set time; each answers into its own chat.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";

let schedules = [];
const lastSeenRun = new Map(); // schedule id -> lastRun this page already has
const DAY_LABEL = { daily: "Every day", weekdays: "Weekdays", weekends: "Weekends" };

async function loadSchedules() {
  const r = await api("/api/schedules");
  if (!r.ok) return;
  schedules = r.schedules;
  for (const s of schedules) {
    // Ran since this page last looked: bring its chat in.
    if (lastSeenRun.has(s.id) && s.lastRun > lastSeenRun.get(s.id) && (await pullChat("sch-" + s.id))) {
      renderChatList(); if (activeChat.id === "sch-" + s.id) renderChat();
      toast(s.lastError ? `${s.name} failed: ${clipText(s.lastError, 60)}` : `${s.name} answered`);
    }
    lastSeenRun.set(s.id, s.lastRun);
  }
  renderSchedules(r.running || []);
}

function renderSchedules(running = []) {
  const ul = $("#schedList"); ul.innerHTML = "";
  if (!schedules.length) ul.innerHTML = `<li class="empty">No schedules yet. Make one for a morning brief or a weekly review</li>`;
  for (const s of schedules) {
    const p = byId[s.provider], sp = spaces.find((x) => x.id === s.space);
    const li = document.createElement("li");
    li.append(p ? logo(p) : Object.assign(document.createElement("span"), { className: "logo team-logo", innerHTML: icon("clock") }));
    const state = running.includes(s.id) ? "Running now" : s.lastError ? "Last run failed" : chats.some((c) => c.id === "sch-" + s.id) ? `Last ran ${ago(s.lastRun)}` : "Not run yet";
    li.insertAdjacentHTML("beforeend", `<div class="tt"><div></div><div>${esc(DAY_LABEL[s.days])} at ${esc(s.time)}${sp ? ` · ${esc(sp.name)}` : ""} · ${s.on ? esc(state) : "Paused"}</div></div><div class="acts"></div>`);
    $(".tt div", li).textContent = s.name;
    const acts = $(".acts", li);
    const btn = (ic, title, fn) => { const b = document.createElement("button"); b.className = "icon-btn"; b.innerHTML = icon(ic); b.title = title; b.setAttribute("aria-label", title); b.onclick = fn; acts.append(b); };
    btn("send", "Run now", () => runScheduleNow(s));
    btn("chat", "Open its chat", async () => { if (await pullChat("sch-" + s.id)) { openChat(chats.find((c) => c.id === "sch-" + s.id)); showView("chat"); } else toast("It hasn't run yet"); });
    btn(s.on ? "stop" : "continue", s.on ? "Pause" : "Turn on", () => { s.on = !s.on; saveSchedules(); });
    btn("pencil", "Edit", () => openScheduleDialog(s));
    ul.append(li);
  }
}

async function saveSchedules() {
  const r = await post("/api/schedules", { schedules });
  if (!r.ok) { toast(r.error || "Couldn't save the schedules"); return false; }
  schedules = r.schedules;
  for (const s of schedules) if (!lastSeenRun.has(s.id)) lastSeenRun.set(s.id, s.lastRun);
  renderSchedules();
  return true;
}

async function runScheduleNow(s) {
  toast(`Running ${s.name}…`);
  renderSchedules([s.id]);
  await post("/api/schedules/run", { id: s.id }); // the answer comes in through loadSchedules
  loadSchedules();
}

// ---------- the schedule dialog ----------
const schDlg = $("#schedDlg");
let editingSched = null;
function openScheduleDialog(s = null) {
  editingSched = s;
  $("#schedDlgTitle").textContent = s ? "Edit schedule" : "New schedule";
  $("#schedName").value = s ? s.name : "";
  $("#schedPrompt").value = s ? s.prompt : "";
  $("#schedTime").value = s ? s.time : "07:00";
  $("#schedDays").value = s ? s.days : "daily";
  const ai = $("#schedAi"); ai.innerHTML = "";
  for (const p of providers.filter((x) => x.installed)) ai.add(new Option(p.name, p.id));
  ai.value = s ? s.provider : current;
  fillSpaceModels(ai.value, s ? s.model : "", $("#schedModel"));
  const sp = $("#schedSpace"); sp.innerHTML = "";
  sp.add(new Option("No Space", ""));
  for (const x of spaces) sp.add(new Option(x.name, x.id));
  sp.value = s ? s.space : "";
  $("#schedErr").textContent = "";
  $("#schedDelete").hidden = !s;
  schDlg.showModal(); $("#schedName").focus();
}
$("#schedAi").onchange = (e) => fillSpaceModels(e.target.value, "", $("#schedModel"));
$("#schedCancel").onclick = () => schDlg.close();
$("#schedDelete").onclick = async () => {
  const s = editingSched;
  if (!s || !confirm(`Delete the schedule "${s.name}"? Its chat stays.`)) return;
  schedules = schedules.filter((x) => x !== s);
  if (await saveSchedules()) schDlg.close();
};
$("#schedForm").onsubmit = async (e) => {
  e.preventDefault();
  const name = $("#schedName").value.trim(), prompt = $("#schedPrompt").value.trim();
  if (!name || !prompt) { $("#schedErr").textContent = "Give it a name and a prompt"; return; }
  const s = { ...(editingSched || {}), name, prompt, provider: $("#schedAi").value, model: $("#schedModel").value, space: $("#schedSpace").value, time: $("#schedTime").value || "07:00", days: $("#schedDays").value, on: editingSched ? editingSched.on : true };
  schedules = editingSched ? schedules.map((x) => (x === editingSched ? s : x)) : [...schedules, s];
  if (await saveSchedules()) { schDlg.close(); toast(editingSched ? `Saved ${name}` : `Made the schedule ${name}`); }
};
$("#schedNew").onclick = () => openScheduleDialog();
