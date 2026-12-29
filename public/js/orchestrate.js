// EdithOS front end: Orchestrate, the Team mode where one AI plans and checks and the others do the work.
// The run lives on the server (orchestrate.js there); this page shows it and sends what you decide.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";

const ORCH_STAGES = [["Questions", ["asking", "questions"]], ["Brief", ["briefing", "brief"]], ["Plan", ["planning", "plan"]], ["Work", ["running", "needs_you"]], ["Done", ["finishing", "done"]]];
const ORCH_BUSY = { asking: "Reading your goal", briefing: "Writing the brief", planning: "Planning the tasks", running: "Working", finishing: "Writing the closing note" };
const ORCH_ASK = { auto: "Ask me if something is missing", always: "Always ask me first", skip: "Don't ask, just start" };
const TASK_STATUS = { waiting: "Waiting", working: "Working", checking: "Checking", done: "Done", needs_you: "Needs you", skipped: "Skipped" };

// ---------- setup ----------
let orchSet = store.get("orch", null);
function orchSetup() {
  if (orchSet) return orchSet;
  const has = (id) => providers.find((p) => p.id === id && p.installed), first = providers.find((p) => p.installed) || {};
  const m = (p) => ({ provider: p.id, model: modelOf(p) || "", effort: effortOf(p) || "", good: p.goodFor || "", tools: [] });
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
  ai.onchange = () => { Object.assign(m, { provider: ai.value, model: "", effort: "", tools: [], ...("good" in m ? { good: byId[ai.value].goodFor || "" } : {}) }); onChange(); };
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

function renderOrchSetup() {
  const box = $("#orchSetup"), s = orchSetup(), redo = () => { orchStore(); renderOrchSetup(); };
  box.innerHTML = "";
  const brain = orchEl(`<div class="orch-row brain"><span class="orch-role">${icon("orchestrate")}Brain</span></div>`);
  const ask = orchEl(`<select class="select sm" aria-label="Questions before it starts"></select>`);
  for (const [k, v] of Object.entries(ORCH_ASK)) ask.add(new Option(v, k, false, k === s.ask));
  ask.onchange = () => { s.ask = ask.value; orchStore(); };
  brain.append(memberPick(s.brain, "Brain", redo), ask);
  box.append(brain);
  s.workers.forEach((w, i) => {
    const p = byId[w.provider] || {}, row = orchEl(`<div class="orch-row"><span class="orch-role">Worker ${i + 1}</span></div>`);
    const good = orchEl(`<input class="input" aria-label="Worker ${i + 1}: good at" placeholder="Good at" title="The brain uses this to pick who does what">`);
    good.value = w.good || ""; good.onchange = () => { w.good = good.value.trim(); orchStore(); };
    row.append(memberPick(w, `Worker ${i + 1}`, redo), good);
    for (const t of p.workerTools || []) {
      const l = orchEl(`<label class="orch-tool" title="${esc(t.help)}"><input type="checkbox">${esc(t.label)}</label>`), c = $("input", l);
      c.checked = (w.tools || []).includes(t.id);
      c.onchange = () => {
        if (c.checked && !confirm(`${t.help}.\n\nTurn on ${t.label} for this worker?`)) { c.checked = false; return; }
        w.tools = [...(w.tools || []).filter((x) => x !== t.id), ...(c.checked ? [t.id] : [])]; orchStore();
      };
      row.append(l);
    }
    if (p.workerNote && teamChat && teamChat.access !== "full") row.append(orchEl(`<span class="muted orch-note">${esc(p.workerNote)}</span>`));
    if (s.workers.length > 1) {
      const x = orchEl(`<button type="button" class="icon-btn" title="Remove this worker" aria-label="Remove worker ${i + 1}">${icon("x")}</button>`);
      x.onclick = () => { s.workers.splice(i, 1); redo(); }; row.append(x);
    }
    box.append(row);
  });
  if (s.workers.length < 5) box.append(orchBtn("Add worker", () => { s.workers.push({ ...s.workers[s.workers.length - 1], tools: [] }); redo(); }, "btn ghost", "plus"));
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
const draftKey = (run) => [run.phase, run.qa.length, run.brief.length, run.summary.length, run.tasks.length].join(":");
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

function drawOrchLive() {
  const box = $("#orchLive"), live = orchNow && orchNow.live;
  if (!box) return;
  if (!live) { box.innerHTML = ""; return; }
  const steps = live.steps.filter((s) => !NOISE_STEP.test(s.text)).slice(-5);
  box.innerHTML = `<ol class="steps">${steps.map((s, i) => `<li class="step k-${esc(s.kind)}"><span class="mark ${esc(s.state || (i === steps.length - 1 ? "active" : "done"))}"></span><span class="t"></span></li>`).join("")}</ol>`;
  $$(".t", box).forEach((e, i) => { e.textContent = clipText(stepText(steps[i]).replace(/\s+/g, " "), 160) || "Thinking"; });
  const t = $("#orchTimer"); if (t) { t.dataset.start = live.start; tick(); }
}

const orchText = (label, value, rows, on) => {
  const l = orchEl(`<label class="orch-field"><span>${esc(label)}</span><textarea class="input area" rows="${rows}"></textarea></label>`), t = $("textarea", l);
  t.value = value; t.oninput = () => on(t.value); return l;
};
const toLines = (v) => v.split("\n").map((x) => x.trim()).filter(Boolean);

function orchQuestions(box, id, run) {
  const { d, keep } = orchDraft(id, run), a = (d.answers = d.answers || run.questions.map(() => ({ pick: "", text: "" })));
  box.append(orchEl(`<h2>A few questions first</h2>`), orchEl(`<p class="muted">Leave one open and the brain decides it for you</p>`));
  run.questions.forEach((q, i) => {
    const f = orchEl(`<fieldset class="orch-q"><legend>${esc(q.q)}</legend>${q.why ? `<p class="muted">${esc(q.why)}</p>` : ""}<div class="orch-opts"></div></fieldset>`);
    const row = $(".orch-opts", f);
    const draw = () => $$("button", row).forEach((b) => { const on = b.dataset.v === a[i].pick; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    for (const v of [...q.options, ""]) {
      const b = orchEl(`<button type="button" class="chip">${esc(v || "You decide")}${v && v === q.recommended ? ` <span class="muted">recommended</span>` : ""}</button>`);
      b.dataset.v = v; b.onclick = () => { a[i].pick = v; keep(); draw(); }; row.append(b);
    }
    const t = orchEl(`<input class="input" placeholder="Or say it in your own words" aria-label="Your own answer">`);
    t.value = a[i].text; t.oninput = () => { a[i].text = t.value; keep(); };
    f.append(t); box.append(f); draw();
  });
  box.append(orchActions(orchBtn("Send answers", () => orchAct("answer", { answers: a.map((x) => [x.pick, x.text.trim()].filter(Boolean).join(". ")) }), "btn primary")));
}
function orchActions(...els) { const r = orchEl(`<div class="orch-actions"></div>`); r.append(...els); return r; }

// "Ask for changes": a line to the brain, sent with `action`.
function orchChange(action, d, keep, more = () => ({})) {
  const r = orchEl(`<div class="orch-change"><input class="input" placeholder="What should the brain change?" aria-label="What should change"></div>`), t = $("input", r);
  t.value = d.note || ""; t.oninput = () => { d.note = t.value; keep(); };
  r.append(orchBtn("Ask for changes", () => orchAct(action, { note: t.value, ...more() })));
  return r;
}

function orchBrief(box, id, run) {
  const { d, keep } = orchDraft(id, run);
  if (d.brief == null) d.brief = run.brief;
  if (d.file == null) d.file = run.briefFile;
  box.append(orchEl(`<h2>Is this what you want?</h2>`), orchEl(`<p class="muted">Everything is built and checked against this. Fix anything that's off, above all the assumptions</p>`));
  box.append(orchText("Brief", d.brief, 18, (v) => { d.brief = v; keep(); }));
  const f = orchEl(`<label class="orch-field"><span>Saved in the project folder as${run.briefFile !== "brief.md" ? " (brief.md is already there and is left alone)" : ""}</span><input class="input"></label>`), i = $("input", f);
  i.value = d.file; i.oninput = () => { d.file = i.value; keep(); };
  box.append(f, orchActions(orchBtn("Approve the brief", () => orchAct("brief", { brief: d.brief, file: d.file.trim() }), "btn primary")), orchChange("rebrief", d, keep, () => ({ brief: d.brief })));
}

function orchWorkers(run, chosen, on) {
  const s = orchEl(`<select class="select sm" aria-label="Who does it"></select>`);
  run.workers.forEach((w, i) => s.add(new Option(`${i + 1}. ${w.label}`, w.id, false, w.id === chosen)));
  s.onchange = () => on(s.value); return s;
}

function orchPlan(box, id, run) {
  const { d, keep } = orchDraft(id, run), tasks = (d.tasks = d.tasks || run.tasks.map(({ id, title, worker, goal, inputs, outputs, guardrails, doneWhen, dependsOn }) => ({ id, title, worker, goal, inputs, outputs, guardrails, doneWhen, dependsOn })));
  box.append(orchEl(`<h2>The plan</h2>`), orchEl(`<p>${esc(run.summary)}</p>`), orchEl(`<p class="muted">Nothing runs until you approve. Workers get: ${esc(run.access === "full" ? "Full access" : "Can edit files")} in ${esc(baseName(run.dir))}</p>`));
  tasks.forEach((t, i) => {
    const card = orchEl(`<div class="orch-task"><div class="orch-task-head"><span class="n">${i + 1}</span><input class="input" aria-label="Task ${i + 1}"></div><details><summary>Goal and rules</summary></details></div>`);
    const head = $(".orch-task-head", card), name = $("input", head), set = (k) => (v) => { t[k] = toLines(v); keep(); };
    name.value = t.title; name.oninput = () => { t.title = name.value; keep(); };
    const del = orchEl(`<button type="button" class="icon-btn" title="Delete this task" aria-label="Delete task ${i + 1}">${icon("x")}</button>`);
    del.onclick = () => { tasks.splice(i, 1); keep(); renderTeam(); };
    head.append(orchWorkers(run, t.worker, (v) => { t.worker = v; keep(); }), del);
    card.insertBefore(orchEl(`<p class="orch-out"><span class="muted">Makes</span> <span class="mono">${esc(t.outputs.join(", "))}</span></p>`), $("details", card));
    const det = $("details", card); det.open = orchOpen.has("plan" + t.id); det.ontoggle = () => (det.open ? orchOpen.add("plan" + t.id) : orchOpen.delete("plan" + t.id));
    det.append(orchText("Goal", t.goal, 5, (v) => { t.goal = v; keep(); }), orchText("Files it must make, one per line", t.outputs.join("\n"), 2, set("outputs")),
      orchText("What not to do", t.guardrails.join("\n"), 2, set("guardrails")), orchText("Done when", t.doneWhen.join("\n"), 3, set("doneWhen")));
    box.append(card);
  });
  const go = orchBtn("Approve and start", () => orchAct("approve", { tasks }), "btn primary"); go.disabled = !tasks.length;
  box.append(orchActions(go), orchChange("revise", d, keep));
}

function orchTasks(box, id, run) {
  run.tasks.forEach((t, i) => {
    const w = run.workers.find((x) => x.id === t.worker) || {}, on = t.status === "working" || t.status === "checking";
    const det = orchEl(`<details class="orch-task s-${esc(t.status)}"><summary><span class="n">${i + 1}</span>${on ? `<span class="light live" style="--pc:${esc((byId[w.provider] || {}).color || "var(--accent)")}"></span>` : ""}<span class="t"></span><span class="orch-status">${esc(TASK_STATUS[t.status] || t.status)}${t.tries ? ` · redo ${t.tries} of 2` : ""}</span><span class="muted">${esc(w.label || "")}</span><span class="grow"></span><span class="mono muted">${t.ms ? secs(t.ms) : ""}${t.tokens ? ` · ${num(t.tokens)} tokens` : ""}</span></summary></details>`);
    $(".t", det).textContent = t.title;
    det.open = orchOpen.has(t.id) || t.status === "needs_you"; det.ontoggle = () => (det.open ? orchOpen.add(t.id) : orchOpen.delete(t.id));
    const part = (h, text) => { if (text) det.append(orchEl(`<div class="orch-part"><h4>${esc(h)}</h4><div class="md">${md(text)}</div></div>`)); };
    const li = (a) => a.map((x) => `- ${x}`).join("\n");
    if (t.review) part(t.review.verdict === "pass" ? "Checked: it passes" : "Checked: not right yet", t.review.reason);
    if (t.check) part(t.check.ok ? `${t.check.command} passed` : `${t.check.command} failed`, t.check.ok ? "" : "```\n" + t.check.output.slice(-1500) + "\n```");
    part("Report", t.report);
    if ((t.outside || []).length) part("Changed without being asked", li(t.outside));
    const pics = ((t.changes || {}).files || []).filter((f) => f.status !== "D" && /\.(png|jpe?g|webp|gif)$/i.test(f.path)).slice(0, 12);
    if (pics.length) {
      const row = orchEl(`<div class="files"></div>`);
      for (const f of pics) { const src = `/api/orchestrate/file?chat=${encodeURIComponent(id)}&path=${encodeURIComponent(f.path)}&v=${encodeURIComponent(t.changes.after)}`; const b = orchEl(`<button type="button" class="file-thumb" title="${esc(f.path)}"><img alt="${esc(f.path)}" loading="lazy"></button>`); $("img", b).src = src; b.onclick = () => viewImage(src, f.path); row.append(b); }
      det.append(row);
    }
    if (t.changes) det.append(changesEl(t.changes));
    part("Task", t.goal); part("Done when", li(t.doneWhen)); part("Not allowed", li(t.guardrails));
    box.append(det);
  });
}

function orchNeed(box, id, run) {
  const { d, keep } = orchDraft(id, run), t = run.tasks.find((x) => x.id === run.need.task) || {};
  let worker = t.worker;
  const card = orchEl(`<div class="orch-card need"><h2>${run.need.question ? "The brain has a question" : "This task needs you"}</h2><p class="muted"></p><div class="md">${md(run.need.why)}</div></div>`);
  $("p", card).textContent = t.title;
  card.append(orchText(run.need.question ? "Your answer" : "What should it do differently? (optional)", d.note || "", 3, (v) => { d.note = v; keep(); }),
    orchActions(orchBtn("Try again", () => orchAct("retry", { note: d.note || "", worker }), "btn primary"), orchWorkers(run, t.worker, (v) => { worker = v; }), orchBtn("Skip this task", () => orchAct("skip"))));
  box.append(card);
}

function renderOrch(box) {
  const c = teamChat, top = box.scrollTop;
  box.innerHTML = "";
  if (!orchNow || orchNow.id !== c.id) { box.innerHTML = `<div class="orch"><p class="muted">Loading the run</p></div>`; orchPoll(); return; }
  const { run, elsewhere } = orchNow, page = orchEl(`<div class="orch"></div>`);
  const goal = orchEl(`<div class="msg user"><div class="bubble"></div></div>`); fillBubble($(".bubble", goal), run.goal);
  const at = ORCH_STAGES.findIndex(([, p]) => p.includes(run.resume || run.phase));
  page.append(goal, orchEl(`<ol class="orch-stages" aria-label="Where this run is">${ORCH_STAGES.map(([n], i) => `<li class="${i < at || run.phase === "done" ? "past" : i === at ? "on" : ""}"${i === at ? ' aria-current="step"' : ""}>${n}</li>`).join("")}</ol>`));

  const card = orchEl(`<div class="orch-card"></div>`);
  if (ORCH_BUSY[run.phase]) {
    const t = run.tasks.find((x) => x.status === "working" || x.status === "checking");
    const who = run.phase !== "running" || !t || t.status === "checking" ? run.brain.label : (run.workers.find((w) => w.id === t.worker) || {}).label;
    card.append(orchEl(`<div class="orch-busy"><span class="light live"></span><span class="what"></span><span class="muted">${esc(who)}</span><span class="timer mono muted" id="orchTimer" data-start="${Date.now()}"></span><span class="grow"></span></div>`), orchEl(`<div id="orchLive"></div>`));
    $(".what", card).textContent = run.phase === "running" && t ? `${t.status === "checking" ? "Checking" : "Working on"}: ${t.title}` : ORCH_BUSY[run.phase];
    if (elsewhere) card.append(orchEl(`<p class="muted">Another EdithOS server is working on this run</p>`)); else $(".orch-busy", card).append(orchBtn("Stop", () => orchAct("stop"), "btn", "stop"));
  } else if (run.phase === "questions") orchQuestions(card, c.id, run);
  else if (run.phase === "brief") orchBrief(card, c.id, run);
  else if (run.phase === "plan") orchPlan(card, c.id, run);
  else if (run.phase === "done") card.append(orchEl(`<h2>Done</h2>`), orchEl(`<div class="md">${md(run.closing || "")}</div>`), orchEl(`<p class="muted">Everything is in <span class="mono">${esc(run.dir)}</span></p>`));
  else if (run.resume) {
    const brain = { ...run.brain }, was = JSON.stringify(brain);
    card.classList.add("need");
    card.append(orchEl(`<h2>${run.phase === "failed" ? "The brain got stuck" : run.phase === "interrupted" ? "EdithOS was closed while this was running" : "You stopped this run"}</h2>`), orchEl(`<p></p>`));
    $("p", card).textContent = run.error || "The files made so far are still in the folder";
    const pick = orchEl(`<div class="orch-pick-wrap"></div>`), draw = () => pick.replaceChildren(memberPick(brain, "Brain", draw)); draw();
    card.append(orchActions(orchBtn(run.phase === "failed" ? "Try again" : "Resume", () => orchAct("resume", JSON.stringify(brain) !== was ? { brain } : {}), "btn primary"), pick));
  }
  if (run.phase === "needs_you") orchNeed(page, c.id, run); else page.append(card);

  if (run.tasks.length && run.phase !== "plan" && run.resume !== "plan" && run.phase !== "planning") orchTasks(page, c.id, run);
  if (run.brief && run.phase !== "brief") page.append(orchEl(`<details class="orch-task"><summary><span class="t">Brief</span><span class="grow"></span><span class="mono muted">${esc(run.briefFile || "")}</span></summary><div class="md orch-part">${md(run.brief)}</div></details>`));
  const used = Object.entries(run.totals);
  if (used.length) page.append(orchEl(`<p class="orch-totals mono muted">${used.map(([k, v]) => `${esc(k === "brain" ? "Brain" : (run.workers.find((w) => w.id === k) || {}).label || k)}: ${secs(v.ms)}, ${num(v.tokens)} tokens`).join(" · ")}</p>`));
  box.append(page); box.scrollTop = top;
  drawOrchLive();
}
