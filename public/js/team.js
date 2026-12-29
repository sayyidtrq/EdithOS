// EdithOS front end: Team: several AIs on one prompt.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";

// ---------- team ----------
// Several AIs on one prompt, in one page. Three ways to work together:
//   parallel: each answers on its own, side by side.
//   relay:    the first answers, each next one improves the answer so far, the lead goes last.
//   review:   each answers, then the lead reads all the answers and writes one merged answer.
//   orchestrate: one plans and checks, the others do the work in a folder (orchestrate.js).
// A team run is saved as a chat (chat.team), so earlier runs stay in the chat list and follow-ups go
// to the whole team with what was said before.

const cmpOn = store.get("compareOn", {});
const TEAM_MODES = {
  parallel: { label: "Side by side", help: "Each AI answers on its own" },
  relay: { label: "Relay", lead: "Finished by", help: "The first answers, each next one improves it, the lead writes the final answer" },
  review: { label: "Answer, then merge", lead: "Merged by", help: "Each AI answers, then the lead compares the answers and writes one" },
  orchestrate: { label: "Orchestrate", help: "One AI plans and checks, the others do the work" },
};
let teamMode = store.get("teamMode", "parallel");
let teamLead = store.get("teamLead", "claude");
let teamChat = null;
const teamDraft = () => ({ ...draft(), cwd: "", team: true });
const members = () => providers.filter((p) => cmpOn[p.id] !== false && p.installed);
const leadOf = (list) => list.find((p) => p.id === teamLead) || list[0];

function renderCompare() { // the member cards: who is on the team, with which model and effort
  const box = $("#cmpPick"); box.innerHTML = "";
  for (const p of providers) {
    const on = cmpOn[p.id] !== false && p.installed;
    const card = document.createElement("label"); card.className = "cmp-card" + (on ? "" : " off");
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = on; cb.disabled = !p.installed;
    cb.setAttribute("aria-label", p.name);
    cb.onchange = () => { cmpOn[p.id] = cb.checked; store.set("compareOn", cmpOn); renderCompare(); renderTeamSetup(); };
    card.append(cb, logo(p));
    const sel = document.createElement("select"); sel.className = "select sm"; sel.setAttribute("aria-label", `${p.name} model`);
    fillModelSelect(sel, p);
    card.append(sel);
    if ((p.efforts || []).length) {
      const es = document.createElement("select"); es.className = "select sm"; es.setAttribute("aria-label", `${p.name} effort`);
      fillEffortSelect(es, p);
      card.append(es);
    }
    card.title = p.installed ? [p.name, p.goodFor].filter(Boolean).join(" · ") : `${p.name}: not installed. ${p.login}`;
    box.appendChild(card);
  }
}

function renderTeamSetup() {
  segPick($("#teamMode"), "mode", teamMode, (v) => { teamMode = v; store.set("teamMode", v); renderTeam(); });
  const list = members(), mode = TEAM_MODES[teamMode];
  const pick = $("#teamLead"); pick.innerHTML = "";
  for (const p of list) {
    const b = document.createElement("button"); b.type = "button"; b.dataset.lead = p.id;
    b.setAttribute("role", "radio"); b.title = p.name; b.setAttribute("aria-label", p.name);
    b.append(logo(p)); pick.appendChild(b);
  }
  segPick(pick, "lead", leadOf(list)?.id, (v) => { teamLead = v; store.set("teamLead", v); renderTeamSetup(); });
  $("#teamLeadWrap").hidden = !mode.lead || list.length < 2;
  $("#teamLeadLabel").textContent = mode.lead || "";
  const order = teamMode === "relay" && list.length > 1 ? ` · Order: ${relayOrder(list).map((p) => p.name).join(" → ")}` : "";
  $("#teamHelp").textContent = `${mode.label}: ${mode.help}${order}`;
  // A run shows itself in the thread; setup is for starting one.
  const run = !!(teamChat && teamChat.run), orch = teamMode === "orchestrate";
  $("#view-team .team-setup").hidden = run; $("#cmpForm").hidden = run;
  $("#cmpPick").hidden = run || orch; $("#orchSetup").hidden = run || !orch;
  $("#cmpInput").placeholder = orch ? "What do you want made?" : "Ask the team";
  if (orch && !run) renderOrchSetup();
}
const relayOrder = (list) => { const lead = leadOf(list); return [...list.filter((p) => p !== lead), lead]; };

function renderTeamBar() {
  const c = teamChat;
  $("#teamTitle").textContent = c.title || "Team";
  const b = $("#teamFolder");
  b.innerHTML = icon("folder") + `<span>${esc(folderName(c.cwd))}</span>`;
  b.title = c.cwd ? `The team works in ${c.cwd}` : "The team works in an empty temp folder";
  const sp = $("#teamSpace"); sp.innerHTML = "";
  sp.hidden = !spaces.length;
  sp.add(new Option("No Space", ""));
  for (const s of spaces) sp.add(new Option(s.name, s.id, false, s.id === c.space));
  const sel = $("#teamAccess"); sel.innerHTML = "";
  const levels = new Set(providers.flatMap((p) => p.access || []));
  sel.hidden = !levels.size;
  for (const k of Object.keys(ACCESS)) if (levels.has(k)) sel.add(new Option(ACCESS[k].label, k, false, k === (c.access || "standard")));
  sel.title = ACCESS[c.access || "standard"].help;
  sel.classList.toggle("warn", c.access === "full");
  renderMemBtn($("#teamMemBtn"), c);
  for (const el of [sp, sel, b, $("#teamMemBtn")]) el.disabled = !!c.run; // a run keeps what it started with
  const busy = !!c.pending;
  $("#cmpSend").hidden = busy; $("#teamStop").hidden = !busy;
}
// A Space on a team: its instructions and memory tags go to every AI; a new team also takes its folder and access.
$("#teamSpace").onchange = (e) => {
  const c = teamChat, s = spaces.find((x) => x.id === e.target.value);
  c.space = s ? s.id : undefined;
  if (s && !c.messages.length) { if (s.cwd) c.cwd = s.cwd; if (s.access) c.access = s.access; }
  if (chats.includes(c)) { saveChats(); renderChatList(); }
  renderTeamBar(); toast(s ? `Team in ${s.name}` : "No Space");
};
$("#teamAccess").onchange = (e) => {
  const v = e.target.value, c = teamChat;
  if (v === "full" && !confirm("Full access turns off every permission check for every AI on this team.\n\nThey can then run any command and change or delete any file your Windows account can reach. Turn it on for this team?")) { renderTeamBar(); return; }
  c.access = v === "standard" ? undefined : v;
  if (chats.includes(c)) saveChats();
  renderTeamBar(); renderTeamSetup(); toast(ACCESS[v].label);
};
$("#teamFolder").onclick = async () => {
  const v = await askText({ title: "Folder for this team", help: "Every AI on the team works in this folder. Leave it empty for an empty temp folder", value: teamChat.cwd || "", placeholder: "C:\\Users\\you\\project", ok: "Use folder" });
  if (v === null) return;
  const err = await setFolder(teamChat, v);
  if (err) toast(err);
};
$("#teamNew").onclick = () => { teamChat = teamDraft(); renderChatList(); renderTeam(); $("#cmpInput").focus(); };
$("#teamStop").onclick = () => { if (teamChat.pending) teamChat.pending.ctl.abort(); };

function openTeam(c) {
  teamChat = c;
  if (c.unread) { delete c.unread; saveChats(); }
  renderChatList(); renderTeam(); showView("team");
}

// One answer card. ui.body shows steps while it works, then the answer.
function teamCol(p, model, effort, label) {
  const col = document.createElement("div"); col.className = "col";
  const head = document.createElement("div"); head.className = "head";
  head.append(logo(p, "md"));
  head.insertAdjacentHTML("beforeend", `<span>${esc(p.name)}</span><span class="m">${esc(modelText(p, model, effort))}</span><span class="grow"></span>${label ? `<span class="step-no">${esc(label)}</span>` : ""}`);
  const body = document.createElement("div"); body.className = "body";
  const foot = document.createElement("div"); foot.className = "foot";
  col.append(head, body, foot);
  return { col, body, foot };
}

function fillCol(ui, m, prompt) {
  const p = byId[m.provider] || { name: m.provider, color: "#888" };
  ui.body.className = "body" + (m.error ? " err" : " md");
  if (m.error) ui.body.textContent = m.content; else ui.body.innerHTML = md(m.content);
  ui.foot.innerHTML = `<span class="light ${m.error ? "fail" : "done"}" style="--pc:${esc(p.color)}"></span><span class="timer">${m.ms ? secs(m.ms) : ""}</span>${m.tokens ? `<span class="mono">${num(m.tokens.in + m.tokens.out)} tokens</span>` : ""}<span class="grow"></span>`;
  if (m.remembered) ui.foot.insertAdjacentHTML("beforeend", `<span class="remembered" title="${esc(m.remembered.join("\n"))}">${icon("brain")}Saved to memory</span>`);
  const cp = document.createElement("button"); cp.innerHTML = icon("copy") + "Copy"; cp.onclick = () => copyText(m.content);
  ui.foot.append(cp);
  if (!m.error && byId[m.provider]) {
    const cont = document.createElement("button"); cont.innerHTML = icon("continue") + "Continue in chat";
    cont.title = `Open a chat with ${p.name} that starts from this answer`;
    cont.onclick = () => {
      const chat = { ...draft(), cwd: teamChat.cwd || "", access: teamChat.access, title: prompt.replace(/\s+/g, " ").slice(0, 60) };
      chat.messages = [{ role: "user", content: prompt }, { role: "assistant", provider: m.provider, model: m.model, effort: m.effort, content: m.content, ms: m.ms, tokens: m.tokens || null }];
      chats.unshift(chat); saveChats();
      setCurrent(m.provider); openChat(chat); showView("chat");
    };
    ui.foot.append(cont);
  }
}

function drawSlot(slot) {
  const ui = slot.ui;
  if (!ui || !ui.col.isConnected) return;
  const p = byId[slot.provider];
  if (!slot.start) { ui.body.innerHTML = `<span class="wait">${esc(slot.waitText)}</span>`; ui.foot.innerHTML = ""; return; }
  if (!ui.foot.querySelector(".timer[data-start]")) { ui.foot.innerHTML = liveLight(p, slot.start); tick(); }
  const steps = slot.live.steps.filter((st) => !NOISE_STEP.test(st.text));
  const text = liveText(slot.live);
  if (text) { ui.body.className = "body md"; ui.body.innerHTML = md(text); return; }
  ui.body.className = "body";
  const ol = document.createElement("ol"); ol.className = "steps";
  if (!steps.length) ol.innerHTML = `<li class="step"><span class="mark active"></span><span class="t">Starting ${esc(p.command || p.name)}</span></li>`;
  steps.slice(-8).forEach((st, i, arr) => {
    const li = document.createElement("li"); li.className = `step k-${st.kind}`;
    li.innerHTML = `<span class="mark ${st.state || (i === arr.length - 1 ? "active" : "done")}"></span><span class="t"></span>`;
    $(".t", li).textContent = stepText(st) || "Thinking";
    ol.append(li);
  });
  ui.body.replaceChildren(ol);
  ui.body.scrollTop = ui.body.scrollHeight;
}

const STAGE_LABEL = (m, round) => m.stage === "merge" ? "Merged answer" : m.stage === "relay" ? `Step ${m.step + 1}${m.step + 1 === round.steps ? " · final" : ""}` : "";

function renderTeam() {
  if (!teamChat) teamChat = teamDraft();
  renderTeamBar(); renderTeamSetup();
  const box = $("#teamThread");
  const stick = box.scrollTop + box.clientHeight >= box.scrollHeight - 24;
  box.innerHTML = "";
  const c = teamChat;
  if (c.run) return renderOrch(box);
  if (!c.messages.length && !c.pending) {
    box.innerHTML = teamMode === "orchestrate" ? `<div class="team-empty"><h2>Give the team a goal</h2><p>The brain asks what's missing, writes a brief and a plan for you to approve, then the workers build it in your folder and the brain checks every result. Pick a project folder and let the AIs edit files first</p></div>` : `<div class="team-empty"><h2>Put a team on one prompt</h2><p>Pick the AIs above and how they work together. Side by side shows each answer, Relay passes one answer down the line to improve it, and Answer, then merge has the lead combine the best parts</p></div>`;
    return;
  }
  const rounds = new Map(); // round -> {user, answers[], merge, steps}
  for (const m of c.messages) {
    if (m.role === "user") rounds.set(m.round, { user: m, answers: [], merge: null, steps: m.steps || 0, notes: [] });
    else if (m.role === "note") (rounds.get(m.round) || { notes: [] }).notes.push(m);
    else if (rounds.has(m.round)) (m.stage === "merge" ? (rounds.get(m.round).merge = m) : rounds.get(m.round).answers.push(m));
  }
  const slots = c.pending ? c.pending.slots : [];
  for (const [n, r] of rounds) {
    const sec = document.createElement("section"); sec.className = "team-round";
    const mode = TEAM_MODES[r.user.mode] || TEAM_MODES.parallel;
    sec.innerHTML = `<div class="msg user"><div class="bubble"></div></div><div class="round-meta muted">${esc(mode.label)}${r.user.lead && mode.lead ? ` · ${esc(mode.lead.toLowerCase())} ${esc((byId[r.user.lead] || {}).name || r.user.lead)}` : ""}</div>`;
    fillBubble($(".bubble", sec), r.user.content);
    if (r.user.files && r.user.files.length) $(".msg.user", sec).append(filesRow(r.user.files));
    const grid = document.createElement("div"); grid.className = "cmp-grid";
    for (const m of r.answers) {
      const p = byId[m.provider] || { name: m.provider, color: "#888" };
      const ui = teamCol(p, m.model, m.effort, STAGE_LABEL(m, r));
      fillCol(ui, m, r.user.content); grid.append(ui.col);
    }
    for (const s of slots) if (s.round === n && s.stage !== "merge") {
      const p = byId[s.provider];
      s.ui = teamCol(p, s.model, s.effort, STAGE_LABEL(s, r)); grid.append(s.ui.col);
    }
    sec.append(grid);
    const mergeSlot = slots.find((s) => s.round === n && s.stage === "merge");
    if (r.merge || mergeSlot) {
      const m = r.merge || mergeSlot, p = byId[m.provider] || { name: m.provider, color: "#888" };
      const ui = teamCol(p, m.model, m.effort, "Merged answer"); ui.col.classList.add("final");
      if (r.merge) fillCol(ui, r.merge, r.user.content); else mergeSlot.ui = ui;
      sec.append(ui.col);
    }
    for (const note of r.notes) sec.insertAdjacentHTML("beforeend", `<div class="msg note">${esc(note.content)}</div>`);
    box.append(sec);
  }
  // Running columns are drawn now that they're on the page (drawSlot skips columns that aren't).
  for (const s of slots) drawSlot(s);
  if (stick || c.pending) box.scrollTop = box.scrollHeight;
}

// What each AI is told about earlier rounds: the prompts and the answers that count
// (every answer side by side, the last relay step, or the merged answer).
function teamHistory(c) {
  const out = [];
  const users = new Map(c.messages.filter((m) => m.role === "user").map((m) => [m.round, m]));
  for (const m of c.messages) {
    if (m.role === "user") { out.push({ role: "user", content: withFiles(m) }); continue; }
    if (m.role !== "assistant" || m.error) continue;
    const u = users.get(m.round) || {};
    const counts = u.mode === "review" ? m.stage === "merge" : u.mode === "relay" ? m.step + 1 === u.steps : true;
    if (counts) out.push({ role: "assistant", content: m.content, name: (byId[m.provider] || {}).name || m.provider });
  }
  return out;
}
const asWire = (p, m) => ({ role: "assistant", content: m.content, name: (byId[m.provider] || {}).name || m.provider });

async function runSlot(c, slot, messages) {
  const p = byId[slot.provider];
  slot.start = Date.now();
  drawSlot(slot);
  let frame = 0;
  const res = await streamAsk({ provider: p.id, model: slot.model, effort: slot.effort, messages, cwd: c.cwd, access: c.access || "standard", memory: c.memory !== false, space: c.space || "", kind: "team" },
    (s) => { addStep(slot.live, s); if (!frame) frame = requestAnimationFrame(() => { frame = 0; drawSlot(slot); }); }, c.pending.ctl.signal);
  cancelAnimationFrame(frame);
  if (res.stopped) return null;
  const m = { role: "assistant", provider: p.id, model: slot.model, effort: slot.effort, content: res.ok ? res.text || "(empty answer)" : res.error, error: !res.ok, ms: res.ms, tokens: res.usage || null, round: slot.round, stage: slot.stage, ...(res.remembered ? { remembered: res.remembered } : {}) };
  if (slot.stage === "relay") m.step = slot.step;
  c.messages.push(m);
  c.pending.slots = c.pending.slots.filter((s) => s !== slot);
  saveChats();
  if (c === teamChat) renderTeam();
  return m;
}

async function sendTeam(prompt) {
  const c = teamChat;
  const list = members();
  if (!prompt.trim() || c.pending) return;
  if (teamMode === "orchestrate") return startOrch(prompt, teamAtt.take());
  if (!list.length) { toast("Pick at least one AI for the team"); return; }
  const mode = list.length < 2 ? "parallel" : teamMode;
  const lead = leadOf(list);
  const order = mode === "relay" ? relayOrder(list) : list;
  const round = c.messages.filter((m) => m.role === "user").length + 1;
  const hist = teamHistory(c);
  if (!chats.includes(c)) {
    const untitled = !c.title;
    c.title = c.title || prompt.trim().replace(/\s+/g, " ").slice(0, 60); chats.unshift(c);
    if (untitled) autoTitle(c, lead, prompt);
  }
  logPrompt(prompt, c.title);
  const files = teamAtt.take();
  c.messages.push({ role: "user", content: prompt, ...(files.length ? { files } : {}), round, mode, lead: mode === "parallel" ? undefined : lead.id, steps: mode === "relay" ? order.length : undefined });
  const slot = (p, stage, step, waitText) => ({ round, stage, step, provider: p.id, model: modelOf(p), effort: effortOf(p), start: 0, waitText, live: { steps: [], byKey: new Map(), session: "" } });
  const slots = order.map((p, i) => slot(p, mode === "relay" ? "relay" : "answer", i, i ? `Waits for ${order[i - 1].name}` : "Starting"));
  if (mode === "review") slots.push(slot(lead, "merge", 0, "Waits for the answers"));
  c.pending = { start: Date.now(), ctl: new AbortController(), slots };
  saveChats(); renderChatList(); renderTeam(); announceBusy(c, true); tick();
  const ask = [...hist, { role: "user", content: withFiles(c.messages.find((m) => m.role === "user" && m.round === round)) }];

  if (mode === "relay") {
    let prev = null;
    for (const [i, s] of slots.entries()) {
      if (c.pending.ctl.signal.aborted) break;
      const p = byId[s.provider];
      const msgs = !prev ? ask : [...ask, asWire(p, prev), { role: "user", content:
        `You are step ${i + 1} of ${slots.length} in a relay between AIs. Above is the answer so far, from ${byId[prev.provider].name}. ` +
        `Check it, fix mistakes, fill gaps and keep what is good. Reply with the complete improved answer only, not a list of changes.` +
        (i === slots.length - 1 ? " You are the last step, so write the final answer." : "") }];
      const m = await runSlot(c, s, msgs);
      if (m && !m.error) prev = m;
    }
  } else {
    const answers = (await Promise.all(slots.filter((s) => s.stage === "answer").map((s) => runSlot(c, s, ask)))).filter((m) => m && !m.error);
    const merge = slots.find((s) => s.stage === "merge");
    if (merge && !c.pending.ctl.signal.aborted) {
      if (answers.length < 2) {
        c.pending.slots = c.pending.slots.filter((s) => s !== merge);
        c.messages.push({ role: "note", round, content: answers.length ? "Only one answer came in, so there is nothing to merge" : "No answers came in to merge" });
      } else {
        await runSlot(c, merge, [...ask, ...answers.map((m) => asWire(byId[merge.provider], m)), { role: "user", content:
          `Above are answers from ${answers.map((m) => byId[m.provider].name).join(", ")} to the same prompt. ` +
          `Start with one or two sentences on where they disagree or what one of them got wrong, if anything. ` +
          `Then write the single best answer, using the strongest parts of each.` }]);
      }
    }
  }
  const stopped = c.pending.ctl.signal.aborted;
  delete c.pending;
  if (stopped) c.messages.push({ role: "note", round, content: "You stopped the team. Send again to retry" });
  announceBusy(c, false);
  c.at = Date.now();
  chats = [c, ...chats.filter((x) => x !== c)];
  if ((teamChat !== c || !$("#view-team").classList.contains("on")) && !stopped) { c.unread = true; toast(`The team answered in "${clipText(c.title || "Untitled", 40)}"`); }
  saveChats(); renderChatList();
  if (c === teamChat) renderTeam();
  for (const p of list) checkLimit(p);
}

$("#cmpForm").onsubmit = (e) => {
  e.preventDefault();
  const t = $("#cmpInput");
  let v = t.value;
  if (teamChat.pending) return;
  if (teamAtt.uploading) { toast("Wait for the files to finish uploading"); return; }
  if (!v.trim() && teamAtt.files.length) v = "Look at the attached files.";
  if (!v.trim()) return;
  t.value = ""; autoGrow(t); drawTeamPreview();
  sendTeam(v);
};
$("#cmpInput").addEventListener("input", (e) => autoGrow(e.target));
$("#cmpInput").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("#cmpForm").requestSubmit(); } });
