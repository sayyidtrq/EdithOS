// EdithOS front end: Orchestrate, the Team mode where one AI plans and checks and the others do the work.
// The run lives on the server (orchestrate.js there); this page shows it and sends what you decide.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";

const ORCH_STAGES = [["Questions", ["asking", "questions"]], ["Brief", ["briefing", "brief"]], ["Plan", ["planning", "plan"]], ["Work", ["running", "needs_you", "wrapping"]], ["Review", ["checkpoint", "sorting", "feedback"]], ["Done", ["finishing", "done"]]];
const ORCH_BUSY = { asking: "Reading your goal", briefing: "Writing the brief", planning: "Planning the tasks", running: "Working", wrapping: "Summing up the round", sorting: "Sorting your feedback", finishing: "Writing the closing note" };
const ORCH_ASK = { auto: "Ask if unclear", always: "Always ask first", skip: "Don't ask" };
const TASK_STATUS = { waiting: "Waiting", working: "Working", checking: "Checking", done: "Done", needs_you: "Needs you", skipped: "Skipped" };

// ---------- setup ----------
let orchSet = store.get("orch", null);
function orchSetup() {
  if (orchSet) { for (const m of [orchSet.brain, ...orchSet.workers]) if (m.tools) { m.mcp = [...(m.mcp || []), ...m.tools]; delete m.tools; } return orchSet; } // saved before connectors
  const has = (id) => providers.find((p) => p.id === id && p.installed), first = providers.find((p) => p.installed) || {};
  const m = (p) => ({ provider: p.id, model: modelOf(p) || "", effort: effortOf(p) || "", good: p.goodFor || "", mcp: [], lean: false });
  return (orchSet = { ask: "auto", brain: m(has("claude") || first), workers: providers.filter((p) => p.installed).map(m) });
}
const orchStore = () => store.set("orch", orchSet);

const orchEl = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstChild; };
function orchBtn(label, run, cls = "btn", ic = "") {
  const b = orchEl(`<button type="button" class="${cls}">${ic ? icon(ic) : ""}${esc(label)}</button>`);
  b.onclick = run; return b;
}

// Provider, model and effort of one member. onChange runs after every change.
function memberPick(m, name, onChange) {
  const box = orchEl(`<span class="orch-pick"></span>`), p = byId[m.provider];
  const ai = orchEl(`<select class="select sm" aria-label="${esc(name)}: AI"></select>`);
  for (const x of providers) { const o = new Option(x.name, x.id, false, x.id === m.provider); o.disabled = !x.installed; ai.add(o); }
  ai.onchange = () => { Object.assign(m, { provider: ai.value, model: "", effort: "", mcp: [], lean: false, ...("good" in m ? { good: byId[ai.value].goodFor || "" } : {}) }); onChange(); };
  const mo = orchEl(`<select class="select sm" aria-label="${esc(name)}: model"></select>`);
  for (const x of p ? p.models : []) mo.add(new Option(x.label, x.id, false, x.id === m.model));
  if (m.model && p && !p.models.some((x) => x.id === m.model)) mo.add(new Option(m.model, m.model, false, true));
  mo.onchange = () => { m.model = mo.value; onChange(); };
  box.append(logo(p || { name: "?" }), ai, mo);
  if (p && (p.efforts || []).length) {
    const ef = orchEl(`<select class="select sm" aria-label="${esc(name)}: effort"></select>`);
    ef.add(new Option("Default effort", "", false, !m.effort));
    for (const e of p.efforts) ef.add(new Option(`${cap(e)} effort`, e, false, e === m.effort));
    ef.onchange = () => { m.effort = ef.value; onChange(); };
    box.append(ef);
  }
  return box;
}

// What one member may use: its skills, and the MCP servers you allow. "Files only" leaves both out to save tokens.
function orchToolsBtn(m, name, redo) {
  const n = (m.mcp || []).length, p = byId[m.provider] || {}, full = teamChat && teamChat.access === "full";
  const b = orchEl(`<button type="button" class="icon-btn orch-plug${n || (full && !m.lean) ? " on" : ""}" aria-label="${esc(name)}: tools">${icon(m.lean ? "file" : "plug")}${n && !full ? `<span>${n}</span>` : ""}</button>`);
  b.title = m.lean ? "Files only" : full ? "Skills and every connector (Full access)" : n ? `Skills and ${n} connector${n === 1 ? "" : "s"}` : "Skills. Click to allow connectors";
  b.onclick = () => orchToolsMenu(b, m, name, p, redo); return b;
}
async function orchToolsMenu(anchor, m, name, p, redo) {
  let st = mcpState[p.id];
  if (!st || (!st.servers && !st.error)) { toast(`Checking ${p.name}'s connectors…`); st = await loadTools(p.id); }
  if (!anchor.isConnected) return;
  // A choice redraws the setup, so open the menu again on the new button: several can be ticked in a row.
  const again = (change) => () => { change(); redo(); const b = $(`#orchSetup [aria-label="${name}: tools"]`); if (b) orchToolsMenu(b, m, name, p, redo); };
  const items = [], allowed = m.mcp || [], full = teamChat && teamChat.access === "full";
  if (p.canLean) items.push({ label: "Files only", icon: m.lean ? "check" : "file", sub: m.lean ? "On: no skills or connectors" : "Fewest tokens", onClick: again(() => { m.lean = !m.lean; if (m.lean) m.mcp = []; }) }, "-");
  items.push({ heading: "Connectors" });
  const usable = (st.servers || []).filter((x) => x.status === "on");
  if (st.error) items.push({ heading: st.error }); else if (!usable.length) items.push({ heading: "None connected" });
  if (full && !m.lean) items.push({ heading: "Full access allows all of them" });
  else for (const x of usable) {
    const on = allowed.includes(x.id);
    items.push({ label: shortName(x.name), icon: on ? "check" : "plug", sub: on ? "Allowed" : x.id === "blender" ? "Runs code on this PC" : "", onClick: again(() => { m.lean = false; m.mcp = on ? allowed.filter((y) => y !== x.id) : [...allowed, x.id]; }) });
  }
  if (!full && usable.length > 1) items.push("-", allowed.length < usable.length ? { label: "Allow all", icon: "check", onClick: again(() => { m.lean = false; m.mcp = usable.map((x) => x.id); }) } : { label: "Allow none", icon: "minus", onClick: again(() => { m.mcp = []; }) });
  items.push({ label: "Refresh", icon: "refresh", onClick: async () => { await loadTools(p.id, true); const b = $(`#orchSetup [aria-label="${name}: tools"]`); if (b) orchToolsMenu(b, m, name, p, redo); } });
  showMenu(anchor, items, { align: "right" });
}

function renderOrchSetup() {
  const wrap = $("#orchSetup"), s = orchSetup(), redo = () => { orchStore(); renderOrchSetup(); };
  wrap.innerHTML = `<div class="orch-start"><h2>Who does what</h2><div class="orch-grid"></div></div>`;
  const grid = $(".orch-grid", wrap);
  // The two things a run can't start without.
  const c = teamChat || {}; $("#teamFolder").classList.toggle("need", !c.cwd); $("#teamAccess").classList.toggle("need", !["edit", "full"].includes(c.access));
  const row = (role, m, name, middle, tools, end) => {
    const r = orchEl(`<div class="orch-row"><span class="orch-role">${role}</span></div>`), pick = memberPick(m, name, redo);
    if (!$(`[aria-label="${name}: effort"]`, pick)) pick.append(orchEl("<span></span>"));
    r.append(pick, middle, orchToolsBtn(m, name, redo), end || orchEl("<span></span>")); if (tools && tools.children.length) r.append(tools); grid.append(r);
  };
  const ask = orchEl(`<select class="select sm" aria-label="Questions before it starts" title="Whether the brain asks you questions first"></select>`);
  for (const [k, v] of Object.entries(ORCH_ASK)) ask.add(new Option(v, k, false, k === s.ask));
  ask.onchange = () => { s.ask = ask.value; orchStore(); };
  row("Brain", s.brain, "Brain", ask);
  s.workers.forEach((w, i) => {
    const p = byId[w.provider] || {}, name = `Worker ${i + 1}`;
    const good = orchEl(`<input class="input sm" aria-label="${name}: good at" placeholder="Good at" title="Helps the brain pick who does what">`);
    good.value = w.good || ""; good.onchange = () => { w.good = good.value.trim(); orchStore(); };
    const tools = orchEl(`<span class="orch-tools"></span>`);
    if (p.workerNote && c.access !== "full") tools.append(orchEl(`<span class="muted">${esc(p.workerNote)}</span>`));
    const x = s.workers.length > 1 ? orchEl(`<button type="button" class="icon-btn" title="Remove" aria-label="Remove ${name}">${icon("x")}</button>`) : null;
    if (x) x.onclick = () => { s.workers.splice(i, 1); redo(); };
    row(name, w, name, good, tools, x);
  });
  if (s.workers.length < 5) $(".orch-start", wrap).append(orchBtn("Add worker", () => { s.workers.push({ ...s.workers[s.workers.length - 1], mcp: [...(s.workers[s.workers.length - 1].mcp || [])] }); redo(); }, "btn ghost", "plus"));
}

let orchStarting = false;
async function startOrch(goal, files) {
  if (orchStarting) return;
  orchStarting = true;
  const c = teamChat, s = orchSetup();
  const r = await post("/api/orchestrate/start", { goal: withFiles({ content: goal, files }), ask: s.ask, brain: s.brain, workers: s.workers, cwd: c.cwd || "", access: c.access || "standard", space: c.space || "", memory: c.memory !== false });
  orchStarting = false;
  if (!r.ok) { toast(r.error || "Couldn't start"); const t = $("#cmpInput"); t.value = goal; autoGrow(t); if (files.length) teamAtt.files.push(...files); return; }
  logPrompt(goal, goal.slice(0, 60));
  await pullChat(r.chat);
  openTeam(chats.find((x) => x.id === r.chat));
}

// ---------- a run ----------
let orchNow = null; // { id, key, run, live } as last read
const orchOpen = new Set(); // tasks shown in full
const orchKey = (r) => JSON.stringify([r.run, r.elsewhere]);

// What you've typed but not sent, kept over reloads. It goes with one state of the run.
const draftKey = (run) => [run.phase, run.round, run.feedback ? run.feedback.text.length : 0, run.qa.length, run.brief.length, run.summary.length, run.tasks.length].join(":");
function orchDraft(id, run) {
  const name = "orchDraft:" + id, was = store.get(name, null), d = was && was.key === draftKey(run) ? was : { key: draftKey(run) };
  return { d, keep: () => store.set(name, d) };
}

async function orchPoll() {
  const c = teamChat;
  if (!c || !c.run || document.hidden || !$("#view-team").classList.contains("on")) return;
  const r = await api("/api/orchestrate?chat=" + encodeURIComponent(c.id));
  if (!r.ok || teamChat !== c) return;
  const key = orchKey(r);
  if (orchNow && orchNow.id === c.id && orchNow.key === key) { orchNow.live = r.live; drawOrchLive(); return; }
  orchNow = { id: c.id, key, run: r.run, live: r.live, elsewhere: r.elsewhere };
  if (await pullChat(c.id)) { if (teamChat.unread) { delete teamChat.unread; saveChats(); } renderChatList(); } // draws the run too
  else renderTeam();
}
setInterval(orchPoll, 1500);

async function orchAct(action, more = {}) {
  const id = teamChat.id, r = await post("/api/orchestrate/act", { chat: id, action, ...more });
  if (!r.ok) { toast(r.error || "That didn't work"); return; }
  if (action !== "stop") store.set("orchDraft:" + id, null);
  await orchPoll();
}

// Paths inside the project folder read better without the folder.
const orchShort = (text, dir) => String(text).split(dir + "\\").join("").split(dir.replace(/\\/g, "/") + "/").join("");

function drawOrchLive() {
  const box = $("#orchLive"), live = orchNow && orchNow.live;
  if (!box) return;
  if (!live) { box.innerHTML = ""; return; }
  const steps = live.steps.filter((s) => !NOISE_STEP.test(s.text)).slice(-3);
  box.innerHTML = `<ol class="steps">${steps.map((s, i) => `<li class="step k-${esc(s.kind)}"><span class="mark ${esc(s.state || (i === steps.length - 1 ? "active" : "done"))}"></span><span class="t"></span></li>`).join("")}</ol>`;
  $$(".t", box).forEach((e, i) => { e.textContent = clipText(orchShort(stepText(steps[i]), orchNow.run.dir).replace(/\s+/g, " "), 110) || "Thinking"; });
  const t = $("#orchTimer"); if (t) { t.dataset.start = live.start; tick(); }
}

const orchText = (label, value, rows, on) => {
  const l = orchEl(`<label class="orch-field"><span>${esc(label)}</span><textarea class="input area" rows="${rows}"></textarea></label>`), t = $("textarea", l);
  t.value = value; t.oninput = () => on(t.value); return l;
};
const orchRows = (text) => Math.min(20, Math.max(4, text.split("\n").reduce((n, l) => n + 1 + Math.floor(l.length / 95), 1)));
const toLines = (v) => v.split("\n").map((x) => x.trim()).filter(Boolean);

function orchQuestions(box, id, run) {
  const { d, keep } = orchDraft(id, run), a = (d.answers = d.answers || run.questions.map(() => ({ pick: "", text: "", own: false })));
  box.append(orchEl(`<h2>${run.questions.length === 1 ? "One question first" : `${run.questions.length} questions first`}</h2>`));
  run.questions.forEach((q, i) => {
    const f = orchEl(`<fieldset class="orch-q"><legend title="${esc(q.why)}">${esc(q.q)}</legend><div class="orch-opts"></div><input class="input" placeholder="Your answer" aria-label="Your own answer"></fieldset>`);
    const row = $(".orch-opts", f), own = $("input", f);
    const draw = () => { $$("button", row).forEach((b) => { const on = b.dataset.own ? a[i].own : !a[i].own && b.dataset.v === a[i].pick; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); }); own.hidden = !a[i].own; };
    const add = (label, v, mine) => {
      const b = orchEl(`<button type="button" class="chip">${esc(label)}</button>`); b.dataset.v = v; if (mine) b.dataset.own = "1";
      b.onclick = () => { a[i].own = !!mine; if (!mine) a[i].pick = v; keep(); draw(); if (mine) own.focus(); }; row.append(b);
    };
    add("You decide", "");
    for (const v of [q.recommended, ...q.options.filter((x) => x !== q.recommended)].filter(Boolean)) add(v, v);
    add("Something else", "", true);
    own.value = a[i].text; own.oninput = () => { a[i].text = own.value; keep(); };
    box.append(f); draw();
  });
  box.append(orchActions(orchBtn("Continue", () => orchAct("answer", { answers: a.map((x) => (x.own ? x.text.trim() : x.pick)) }), "btn primary")));
}
function orchActions(...els) { const r = orchEl(`<div class="orch-actions"></div>`); r.append(...els); return r; }

// "Ask for changes": a line to the brain, sent with `action`.
function orchChange(action, d, keep, more = () => ({})) {
  const r = orchEl(`<div class="orch-change"><input class="input" placeholder="Or say what to change" aria-label="What should change"></div>`), t = $("input", r);
  t.value = d.note || ""; t.oninput = () => { d.note = t.value; keep(); };
  const send = orchBtn("Send", () => orchAct(action, { note: t.value, ...more() })); r.append(send);
  t.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); send.click(); } };
  return r;
}

function orchBrief(box, id, run) {
  const { d, keep } = orchDraft(id, run);
  if (d.brief == null) d.brief = run.brief;
  if (d.file == null) d.file = run.briefFile;
  box.append(orchEl(`<h2>Is this what you want?</h2>`));
  const text = orchText("Brief", d.brief, orchRows(d.brief), (v) => { d.brief = v; keep(); }); $("span", text).className = "sr-only"; box.append(text);
  // Only asked when brief.md is taken; otherwise that's its name.
  if (run.briefFile !== "brief.md") {
    const f = orchEl(`<label class="orch-inline"><span>brief.md exists. Save as</span><input class="input sm mono"></label>`), i = $("input", f);
    i.value = d.file; i.oninput = () => { d.file = i.value; keep(); }; box.append(f);
  }
  box.append(orchActions(orchBtn("Approve", () => orchAct("brief", { brief: d.brief, file: d.file.trim() }), "btn primary"), orchChange("rebrief", d, keep, () => ({ brief: d.brief }))));
}

function orchWorkers(run, chosen, on) {
  const s = orchEl(`<select class="select sm" aria-label="Who does it"></select>`);
  run.workers.forEach((w, i) => s.add(new Option(`${i + 1}. ${w.label}`, w.id, false, w.id === chosen)));
  s.onchange = () => on(s.value); return s;
}

function orchPlan(box, id, run) {
  const { d, keep } = orchDraft(id, run), tasks = (d.tasks = d.tasks || run.tasks.map(({ id, title, worker, goal, inputs, outputs, guardrails, doneWhen, dependsOn }) => ({ id, title, worker, goal, inputs, outputs, guardrails, doneWhen, dependsOn })));
  box.append(orchEl(`<h2>${run.round > 1 ? `Plan for round ${run.round}` : "The plan"}</h2>`), orchEl(`<p class="orch-sum">${esc(run.summary)}</p>`));
  const rows = orchEl(`<div class="orch-list"></div>`); box.append(rows);
  tasks.forEach((t, i) => {
    const card = orchEl(`<div class="orch-task"><div class="orch-task-head"><span class="n">${i + 1}</span><input class="input" aria-label="Task ${i + 1}"></div><details><summary><span class="mono">${esc(t.outputs.join(", "))}</span></summary></details></div>`);
    const head = $(".orch-task-head", card), name = $("input", head), set = (k) => (v) => { t[k] = toLines(v); keep(); };
    name.value = t.title; name.oninput = () => { t.title = name.value; keep(); };
    const del = orchEl(`<button type="button" class="icon-btn" title="Delete this task" aria-label="Delete task ${i + 1}">${icon("x")}</button>`);
    del.onclick = () => { tasks.splice(i, 1); keep(); renderTeam(); };
    head.append(orchWorkers(run, t.worker, (v) => { t.worker = v; keep(); }), del);
    const det = $("details", card); det.open = orchOpen.has("plan" + t.id); det.ontoggle = () => (det.open ? orchOpen.add("plan" + t.id) : orchOpen.delete("plan" + t.id));
    det.append(orchText("Goal", t.goal, 5, (v) => { t.goal = v; keep(); }), orchText("Files to make", t.outputs.join("\n"), 2, set("outputs")),
      orchText("Limits", t.guardrails.join("\n"), 2, set("guardrails")), orchText("Done when", t.doneWhen.join("\n"), 3, set("doneWhen")));
    rows.append(card);
  });
  if (d.later == null) d.later = run.later.join("\n");
  if (run.later.length) box.append(orchText("Later rounds", d.later, Math.min(run.later.length + 1, 6), (v) => { d.later = v; keep(); }));
  const go = orchBtn("Start", () => orchAct("approve", { tasks, later: toLines(d.later) }), "btn primary"); go.disabled = !tasks.length;
  box.append(orchActions(go, orchChange("revise", d, keep)));
}

// Your say on the work: a box that sends feedback to the brain.
function orchSay(id, run, placeholder) {
  const { d, keep } = orchDraft(id, run), f = orchEl(`<div class="orch-say"><textarea class="input area" rows="2" aria-label="Feedback"></textarea></div>`), t = $("textarea", f);
  t.placeholder = placeholder; t.value = d.say || ""; t.oninput = () => { d.say = t.value; keep(); autoGrow(t); };
  f.append(orchBtn("Send", () => orchAct("feedback", { text: d.say || "" })));
  return f;
}
const orchUsed = (v) => `${secs(v.ms)} · ${num(v.tokens)} tokens`;

function orchCheckpoint(box, id, run) {
  const done = run.phase === "done", was = run.mark || { ms: 0, tokens: 0 };
  box.append(orchEl(`<div class="orch-title"><h2>${done ? "Done" : `Round ${run.round} is ready`}</h2><span class="mono muted">${orchUsed({ ms: run.spent.ms - was.ms, tokens: run.spent.tokens - was.tokens })}</span></div>`),
    orchEl(`<div class="md orch-note">${md(orchShort(run.closing || "", run.dir))}</div>`));
  if (!done) {
    if (run.later.length) box.append(orchEl(`<div class="orch-part"><h4>Next</h4><ol class="orch-later">${run.later.map((x) => `<li>${esc(x)}</li>`).join("")}</ol></div>`));
    box.append(orchActions(...(run.later.length ? [orchBtn(`Plan round ${run.round + 1}`, () => orchAct("continue"), "btn primary")] : []), orchBtn("Finish", () => orchAct("finish"))));
  }
  box.append(orchSay(id, run, "What should change?"));
}

const ORCH_KIND = { tweak: "Tweak", direction: "New direction", idea: "For later" };
function orchFeedback(box, id, run) {
  const { d, keep } = orchDraft(id, run), items = (d.items = d.items || run.feedback.items.map((i) => ({ ...i, redo: [...i.redo] })));
  const known = [...new Map([...run.rounds.flatMap((r) => r.tasks), ...run.tasks].map((t) => [t.id, t])).values()];
  box.append(orchEl(`<h2>Is this what you meant?</h2>`));
  const rows = orchEl(`<div class="orch-list"></div>`); box.append(rows);
  items.forEach((it, i) => {
    const card = orchEl(`<div class="orch-task"><div class="orch-task-head"></div></div>`), kind = orchEl(`<select class="select sm" aria-label="Kind of point ${i + 1}"></select>`);
    for (const [k, v] of Object.entries(ORCH_KIND)) kind.add(new Option(v, k, false, k === it.kind));
    kind.onchange = () => { it.kind = kind.value; keep(); renderTeam(); };
    const x = orchEl(`<button type="button" class="icon-btn" title="Leave this out" aria-label="Leave out point ${i + 1}">${icon("x")}</button>`); x.onclick = () => { items.splice(i, 1); keep(); renderTeam(); };
    const what = orchEl(`<textarea class="input area" rows="1" aria-label="What changes"></textarea>`); what.value = it.what; what.oninput = () => { it.what = what.value; keep(); autoGrow(what); };
    $(".orch-task-head", card).append(kind, what, x); requestAnimationFrame(() => autoGrow(what));
    if (it.kind !== "idea") {
      const row = orchEl(`<div class="orch-redo"><span class="muted">Redo</span><div></div></div>`);
      for (const t of known) {
        const l = orchEl(`<label class="orch-tool"><input type="checkbox">${esc(t.title)}</label>`), c = $("input", l); c.checked = it.redo.includes(t.id);
        c.onchange = () => { it.redo = [...it.redo.filter((y) => y !== t.id), ...(c.checked ? [t.id] : [])]; keep(); }; $("div", row).append(l);
      }
      card.append(row);
    }
    rows.append(card);
  });
  if (items.some((i) => i.kind === "direction")) {
    if (d.brief == null) d.brief = run.feedback.brief || run.brief;
    box.append(orchText("New brief", d.brief, orchRows(d.brief), (v) => { d.brief = v; keep(); }));
  }
  const go = orchBtn("Apply", () => orchAct("apply", { items, brief: d.brief || "" }), "btn primary"); go.disabled = !items.length;
  box.append(orchActions(go, orchBtn("Discard", () => orchAct("dismiss"), "btn ghost")));
}

function orchTasks(box, id, run, tasks = run.tasks) {
  const rows = orchEl(`<div class="orch-list"></div>`); box.append(rows);
  tasks.forEach((t, i) => {
    const w = run.workers.find((x) => x.id === t.worker) || {}, on = tasks === run.tasks && ORCH_BUSY[run.phase] && (t.status === "working" || t.status === "checking");
    const who = t.status === "checking" ? run.brain : w, state = `${TASK_STATUS[t.status] || t.status}${t.tries && t.status !== "done" ? ` · try ${t.tries + 1}` : ""}`;
    const det = orchEl(`<details class="orch-task s-${esc(t.status)}"><summary><span class="n">${i + 1}</span><span class="t"></span><span class="orch-status">${esc(state)}</span>${on ? `<span class="timer mono muted" id="orchTimer" data-start="${Date.now()}"></span>` : t.ms ? `<span class="mono muted" title="${num(t.tokens)} tokens">${secs(t.ms)}</span>` : ""}</summary></details>`);
    const mark = logo(byId[who.provider] || { name: "?" }); mark.title = who.label || ""; $(".n", det).after(mark);
    $(".t", det).textContent = t.title;
    det.open = orchOpen.has(t.id); det.ontoggle = () => (det.open ? orchOpen.add(t.id) : orchOpen.delete(t.id));
    const li = (a) => a.map((x) => `- ${x}`).join("\n");
    const part = (to, h, text) => { if (text) to.append(orchEl(`<div class="orch-part"><h4>${esc(h)}</h4><div class="md">${md(orchShort(text, run.dir))}</div></div>`)); };
    const fold = (h, fill) => { const d = orchEl(`<details class="orch-fold"><summary>${esc(h)}</summary></details>`); fill(d); if (d.children.length > 1) det.append(d); };
    if (t.review) part(det, "Review", t.review.reason);
    if (t.check && !t.check.ok) part(det, `${t.check.command} failed`, "```\n" + t.check.output.slice(-1500) + "\n```");
    if ((t.outside || []).length) part(det, "Changed without being asked", li(t.outside));
    const pics = ((t.changes || {}).files || []).filter((f) => f.status !== "D" && /\.(png|jpe?g|webp|gif)$/i.test(f.path)).slice(0, 12);
    if (pics.length) {
      const row = orchEl(`<div class="files"></div>`);
      for (const f of pics) { const src = `/api/orchestrate/file?chat=${encodeURIComponent(id)}&path=${encodeURIComponent(f.path)}&v=${encodeURIComponent(t.changes.after)}`; const b = orchEl(`<button type="button" class="file-thumb" title="${esc(f.path)}"><img alt="${esc(f.path)}" loading="lazy"></button>`); $("img", b).src = src; b.onclick = () => viewImage(src, f.path); row.append(b); }
      det.append(row);
    }
    if (t.changes) det.append(changesEl(t.changes));
    fold("Report", (d) => { if (t.report) d.append(orchEl(`<div class="md">${md(orchShort(t.report, run.dir))}</div>`)); });
    fold("Work order", (d) => { part(d, "Goal", t.goal); part(d, "You asked for", t.ask); part(d, "Done when", li(t.doneWhen)); part(d, "Limits", li(t.guardrails)); });
    rows.append(det);
    if (on) rows.append(orchEl(`<div id="orchLive"></div>`));
  });
}

function orchNeed(box, id, run) {
  const { d, keep } = orchDraft(id, run), t = run.tasks.find((x) => x.id === run.need.task) || {};
  let worker = t.worker;
  const card = orchEl(`<div class="orch-card need"><h2></h2><div class="md">${md(run.need.why)}</div></div>`);
  $("h2", card).textContent = run.need.question ? `Question about "${t.title}"` : `"${t.title}" is stuck`;
  const note = orchText("", d.note || "", 2, (v) => { d.note = v; keep(); }); $("span", note).remove(); $("textarea", note).placeholder = run.need.question ? "Your answer" : "What should it do differently?"; $("textarea", note).setAttribute("aria-label", "Your answer");
  card.append(note, orchActions(orchBtn(run.need.question ? "Answer" : "Try again", () => orchAct("retry", { note: d.note || "", worker }), "btn primary"), orchWorkers(run, t.worker, (v) => { worker = v; }), orchBtn("Skip", () => orchAct("skip"), "btn ghost")));
  box.append(card);
}

function renderOrch(box) {
  const c = teamChat, top = box.scrollTop, typing = document.activeElement && document.activeElement.closest(".orch-say textarea"), at0 = typing && typing.selectionStart;
  if (!orchNow || orchNow.id !== c.id) { box.innerHTML = ""; orchPoll(); return; }
  box.innerHTML = "";
  const { run, elsewhere } = orchNow, page = orchEl(`<div class="orch"></div>`), working = run.phase === "running";
  const goal = orchEl(`<button type="button" class="orch-goal${orchOpen.has("goal") ? " open" : ""}" title="Your goal"></button>`); goal.textContent = run.goal;
  goal.onclick = () => { if (!orchOpen.delete("goal")) orchOpen.add("goal"); goal.classList.toggle("open"); };
  const at = ORCH_STAGES.findIndex(([, p]) => p.includes(run.resume || run.phase));
  page.append(goal, orchEl(`<ol class="orch-stages" aria-label="Where this run is">${ORCH_STAGES.map(([n], i) => `<li class="${i < at || run.phase === "done" ? "past" : i === at ? "on" : ""}"${i === at ? ' aria-current="step"' : ""}>${n}</li>`).join("")}</ol>`));

  const card = orchEl(`<section class="orch-card"></section>`);
  if (ORCH_BUSY[run.phase]) {
    const ended = run.tasks.filter((t) => t.status === "done" || t.status === "skipped").length;
    const bar = orchEl(`<div class="orch-busy"><h2>${esc(working ? `Round ${run.round}` : ORCH_BUSY[run.phase])}</h2><span class="muted">${working ? `${ended} of ${run.tasks.length} done` : `<span class="timer mono" id="orchTimer" data-start="${Date.now()}"></span>`}</span><span class="grow"></span></div>`);
    if (elsewhere) bar.append(orchEl(`<span class="muted">Running in another EdithOS</span>`)); else bar.append(orchBtn("Stop", () => orchAct("stop"), "btn", "stop"));
    card.append(bar);
    if (!working) card.append(orchEl(`<div id="orchLive"></div>`));
  } else if (run.phase === "questions") orchQuestions(card, c.id, run);
  else if (run.phase === "brief") orchBrief(card, c.id, run);
  else if (run.phase === "plan") orchPlan(card, c.id, run);
  else if (run.phase === "done" || run.phase === "checkpoint") orchCheckpoint(card, c.id, run);
  else if (run.phase === "feedback") orchFeedback(card, c.id, run);
  else if (run.resume) {
    const brain = { ...run.brain }, was = JSON.stringify(brain);
    card.classList.add("need");
    card.append(orchEl(`<h2>${run.phase === "failed" ? "The brain got stuck" : run.phase === "interrupted" ? "EdithOS was closed" : "Stopped"}</h2>`));
    if (run.error) { const p = orchEl("<p></p>"); p.textContent = run.error; card.append(p); }
    const pick = orchEl(`<div class="orch-pick-wrap"></div>`), draw = () => pick.replaceChildren(memberPick(brain, "Brain", draw)); draw();
    card.append(orchActions(orchBtn(run.phase === "failed" ? "Try again" : "Resume", () => orchAct("resume", JSON.stringify(brain) !== was ? { brain } : {}), "btn primary"), pick));
  }
  if (run.phase === "needs_you") orchNeed(page, c.id, run); else page.append(card);

  if (run.tasks.length && !["plan", "planning"].includes(run.resume || run.phase)) orchTasks(page, c.id, run);
  if (working && !elsewhere) page.append(run.inbox.length ? orchEl(`<p class="muted orch-sent">Feedback sent. The brain reads it after this task</p>`) : "", orchSay(c.id, run, "Feedback while it works"));
  // What's behind the run, folded away.
  const more = orchEl(`<div class="orch-more"></div>`), fold = (key, name, meta, fill) => {
    const det = orchEl(`<details><summary><span class="t">${esc(name)}</span><span class="mono muted">${esc(meta)}</span></summary></details>`);
    det.open = orchOpen.has(key); det.ontoggle = (e) => { if (e.target === det) det.open ? orchOpen.add(key) : orchOpen.delete(key); };
    fill(det); more.append(det);
  };
  for (const r of [...run.rounds].reverse()) fold("round" + r.n, `Round ${r.n}`, orchUsed(r), (d) => orchTasks(d, c.id, run, r.tasks));
  if (run.brief && run.phase !== "brief") fold("brief", "Brief", run.briefFile || "", (d) => d.append(orchEl(`<div class="md">${md(run.brief)}</div>`)));
  const used = Object.entries(run.totals);
  if (used.length) fold("usage", "Usage", orchUsed(run.spent), (d) => d.append(orchEl(`<table class="orch-usage">${used.map(([k, v]) => `<tr><td>${esc(k === "brain" ? "Brain" : (run.workers.find((w) => w.id === k) || {}).label || k)}</td><td class="mono">${secs(v.ms)}</td><td class="mono">${num(v.tokens)} tokens</td></tr>`).join("")}</table>`)));
  if (more.children.length) page.append(more);
  box.append(page); box.scrollTop = top;
  drawOrchLive();
  const mid = typing && $(".orch-say textarea", box); if (mid) { mid.focus(); mid.setSelectionRange(at0, at0); } // redrawn while you typed
}
