// EdithOS front end: Orchestrate, the Team mode where one AI plans and checks and the others do the work.
// The run lives on the server (orchestrate.js there); this page shows it and sends what you decide.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";

const ORCH_STAGES = [["Questions", ["asking", "questions"]], ["Brief", ["briefing", "brief"]], ["Plan", ["planning", "plan"]], ["Work", ["running", "needs_you", "wrapping"]], ["Checkpoint", ["checkpoint", "sorting", "feedback"]], ["Done", ["finishing", "done"]]];
const ORCH_BUSY = { asking: "Reading your goal", briefing: "Writing the brief", planning: "Planning the tasks", running: "Working", wrapping: "Summing up the round", sorting: "Sorting your feedback", finishing: "Writing the closing note" };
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
  if (d.later == null) d.later = run.later.join("\n");
  if (run.later.length) box.append(orchText("Later rounds, one per line. They're planned after you've seen this one", d.later, Math.min(run.later.length + 1, 6), (v) => { d.later = v; keep(); }));
  const go = orchBtn("Approve and start", () => orchAct("approve", { tasks, later: toLines(d.later) }), "btn primary"); go.disabled = !tasks.length;
  box.append(orchActions(go), orchChange("revise", d, keep));
}

// Your say on the work: a box that sends feedback to the brain.
function orchSay(id, run, help) {
  const { d, keep } = orchDraft(id, run), f = orchText(help, d.say || "", 3, (v) => { d.say = v; keep(); });
  $("textarea", f).placeholder = "The title is too small. Also, this is for investors, not customers";
  return [f, orchActions(orchBtn("Send feedback", () => orchAct("feedback", { text: d.say || "" })))];
}
const orchUsed = (v) => `${secs(v.ms)}, ${num(v.tokens)} tokens`;

function orchCheckpoint(box, id, run) {
  const done = run.phase === "done", was = run.mark || { ms: 0, tokens: 0 };
  box.append(orchEl(`<h2>${done ? "Done" : `Round ${run.round} is ready to look at`}</h2>`), orchEl(`<div class="md">${md(run.closing || "")}</div>`),
    orchEl(`<p class="muted">Everything is in <span class="mono">${esc(run.dir)}</span>. This round took ${orchUsed({ ms: run.spent.ms - was.ms, tokens: run.spent.tokens - was.tokens })}</p>`));
  if (!done && run.later.length) box.append(orchEl(`<div class="orch-part"><h4>Next</h4><ol class="orch-later">${run.later.map((x) => `<li>${esc(x)}</li>`).join("")}</ol></div>`));
  if (!done) box.append(orchActions(...(run.later.length ? [orchBtn(`Plan round ${run.round + 1}`, () => orchAct("continue"), "btn primary")] : []), orchBtn("Finish here", () => orchAct("finish"))));
  box.append(...orchSay(id, run, done ? "Something to change or add?" : "Or say what should be different first"));
}

const ORCH_KIND = { tweak: "Tweak: redo only this", direction: "Change of direction: new brief and plan", idea: "Idea for a later round" };
function orchFeedback(box, id, run) {
  const { d, keep } = orchDraft(id, run), items = (d.items = d.items || run.feedback.items.map((i) => ({ ...i, redo: [...i.redo] })));
  const known = [...new Map([...run.rounds.flatMap((r) => r.tasks), ...run.tasks].map((t) => [t.id, t])).values()];
  box.append(orchEl(`<h2>Is this what you meant?</h2>`), orchEl(`<p class="muted">Nothing has changed yet. Finished tasks you don't tick stay as they are</p>`));
  items.forEach((it, i) => {
    const card = orchEl(`<div class="orch-task"><div class="orch-task-head"></div></div>`), kind = orchEl(`<select class="select sm" aria-label="Kind of point ${i + 1}"></select>`);
    for (const [k, v] of Object.entries(ORCH_KIND)) kind.add(new Option(v, k, false, k === it.kind));
    kind.onchange = () => { it.kind = kind.value; keep(); renderTeam(); };
    const x = orchEl(`<button type="button" class="icon-btn" title="Leave this out" aria-label="Leave out point ${i + 1}">${icon("x")}</button>`); x.onclick = () => { items.splice(i, 1); keep(); renderTeam(); };
    $(".orch-task-head", card).append(kind, orchEl(`<span class="grow"></span>`), x);
    card.append(orchText("What changes", it.what, 2, (v) => { it.what = v; keep(); }));
    if (it.kind !== "idea") {
      const row = orchEl(`<div class="orch-redo"><span class="muted">Redo</span></div>`);
      for (const t of known) {
        const l = orchEl(`<label class="orch-tool"><input type="checkbox">${esc(t.title)}</label>`), c = $("input", l); c.checked = it.redo.includes(t.id);
        c.onchange = () => { it.redo = [...it.redo.filter((y) => y !== t.id), ...(c.checked ? [t.id] : [])]; keep(); }; row.append(l);
      }
      card.append(row);
    }
    box.append(card);
  });
  if (items.some((i) => i.kind === "direction")) {
    if (d.brief == null) d.brief = run.feedback.brief || run.brief;
    box.append(orchText("The brief with this change", d.brief, 14, (v) => { d.brief = v; keep(); }));
  }
  const go = orchBtn("Looks right, go", () => orchAct("apply", { items, brief: d.brief || "" }), "btn primary"); go.disabled = !items.length;
  box.append(orchActions(go, orchBtn("Forget this feedback", () => orchAct("dismiss"))));
}

function orchTasks(box, id, run, tasks = run.tasks) {
  tasks.forEach((t, i) => {
    const w = run.workers.find((x) => x.id === t.worker) || {}, on = t.status === "working" || t.status === "checking";
    const det = orchEl(`<details class="orch-task s-${esc(t.status)}"><summary><span class="n">${i + 1}</span>${on ? `<span class="light live" style="--pc:${esc((byId[w.provider] || {}).color || "var(--accent)")}"></span>` : ""}<span class="t"></span><span class="orch-status">${esc(TASK_STATUS[t.status] || t.status)}${t.tries ? ` · redo ${t.tries} of 2` : ""}</span><span class="muted">${esc(w.label || "")}</span><span class="grow"></span><span class="mono muted">${t.ms ? secs(t.ms) : ""}${t.tokens ? ` · ${num(t.tokens)} tokens` : ""}</span></summary></details>`);
    $(".t", det).textContent = t.title;
    det.open = orchOpen.has(t.id) || t.status === "needs_you"; det.ontoggle = () => (det.open ? orchOpen.add(t.id) : orchOpen.delete(t.id));
    const part = (h, text) => { if (text) det.append(orchEl(`<div class="orch-part"><h4>${esc(h)}</h4><div class="md">${md(text)}</div></div>`)); };
    const li = (a) => a.map((x) => `- ${x}`).join("\n");
    if (t.review) part(t.review.verdict === "pass" ? "Checked: it passes" : "Checked: not right yet", t.review.reason);
    if (t.check) part(t.check.ok ? `${t.check.command} passed` : `${t.check.command} failed`, t.check.ok ? "" : "```\n" + t.check.output.slice(-1500) + "\n```");
    if (t.ask) part("You asked for", t.ask);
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
  const c = teamChat, top = box.scrollTop, typing = document.activeElement && document.activeElement.closest(".orch-mid textarea"), at0 = typing && typing.selectionStart;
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
    // Said while it runs: it waits for the current task, so nothing is cut off.
    if (run.phase === "running" && !elsewhere) {
      const det = orchEl(`<details class="orch-mid"><summary>${run.inbox.length ? "Feedback sent. The brain reads it after this task" : "Give feedback while it works"}</summary></details>`);
      det.open = orchOpen.has("mid"); det.ontoggle = () => (det.open ? orchOpen.add("mid") : orchOpen.delete("mid"));
      det.append(...orchSay(c.id, run, "It waits until the current task is over")); card.append(det);
    }
  } else if (run.phase === "questions") orchQuestions(card, c.id, run);
  else if (run.phase === "brief") orchBrief(card, c.id, run);
  else if (run.phase === "plan") orchPlan(card, c.id, run);
  else if (run.phase === "done" || run.phase === "checkpoint") orchCheckpoint(card, c.id, run);
  else if (run.phase === "feedback") orchFeedback(card, c.id, run);
  else if (run.resume) {
    const brain = { ...run.brain }, was = JSON.stringify(brain);
    card.classList.add("need");
    card.append(orchEl(`<h2>${run.phase === "failed" ? "The brain got stuck" : run.phase === "interrupted" ? "EdithOS was closed while this was running" : "You stopped this run"}</h2>`), orchEl(`<p></p>`));
    $("p", card).textContent = run.error || "The files made so far are still in the folder";
    const pick = orchEl(`<div class="orch-pick-wrap"></div>`), draw = () => pick.replaceChildren(memberPick(brain, "Brain", draw)); draw();
    card.append(orchActions(orchBtn(run.phase === "failed" ? "Try again" : "Resume", () => orchAct("resume", JSON.stringify(brain) !== was ? { brain } : {}), "btn primary"), pick));
  }
  if (run.phase === "needs_you") orchNeed(page, c.id, run); else page.append(card);

  if (run.tasks.length && run.phase !== "plan" && run.resume !== "plan" && run.phase !== "planning") { if (run.rounds.length) page.append(orchEl(`<h3 class="orch-round">Round ${run.round}</h3>`)); orchTasks(page, c.id, run); }
  for (const r of [...run.rounds].reverse()) {
    const det = orchEl(`<details class="orch-task"><summary><span class="t">Round ${r.n}</span><span class="muted">${r.tasks.length} task${r.tasks.length === 1 ? "" : "s"}</span><span class="grow"></span><span class="mono muted">${orchUsed(r)}</span></summary><div class="orch-past"></div></details>`), key = "round" + r.n;
    det.open = orchOpen.has(key); det.ontoggle = (e) => { if (e.target === det) det.open ? orchOpen.add(key) : orchOpen.delete(key); };
    orchTasks($(".orch-past", det), c.id, run, r.tasks); page.append(det);
  }
  if (run.brief && run.phase !== "brief") page.append(orchEl(`<details class="orch-task"><summary><span class="t">Brief</span><span class="grow"></span><span class="mono muted">${esc(run.briefFile || "")}</span></summary><div class="md orch-part">${md(run.brief)}</div></details>`));
  const used = Object.entries(run.totals);
  if (used.length) page.append(orchEl(`<p class="orch-totals mono muted">${used.map(([k, v]) => `${esc(k === "brain" ? "Brain" : (run.workers.find((w) => w.id === k) || {}).label || k)}: ${secs(v.ms)}, ${num(v.tokens)} tokens`).join(" · ")}</p>`));
  box.append(page); box.scrollTop = top;
  drawOrchLive();
  const mid = typing && $(".orch-mid textarea", box); if (mid) { mid.focus(); mid.setSelectionRange(at0, at0); } // redrawn while you typed
}
