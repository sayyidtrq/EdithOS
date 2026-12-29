// Orchestrate: one AI is the brain (asks, writes the brief, plans, checks), the others do the work.
// This file is the logic only: what comes next, what a valid plan is, what each AI is told. server.js passes in
// `io` (the AI calls, the folder, saving), so tests run it with fake AIs.
//
// Phases:  asking > questions > briefing > brief > planning > plan > running (needs_you) > wrapping > checkpoint
// A checkpoint goes on to planning the next round, or to finishing > done. Without a next round it is done at once.
// Feedback, at a checkpoint, when done or while running: sorting > feedback (the user approves the sorting) > the work.
// The phases in ACTIVE work by themselves; the others wait for the user.
// stopped and failed keep `resume`, the phase to go back to.
"use strict";

const ACTIVE = new Set(["asking", "briefing", "planning", "running", "wrapping", "sorting", "finishing"]);
const MAX_TASKS = 5, MAX_REDO = 2, MAX_QUESTIONS = 5;

const str = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
const list = (v, n = 12, len = 300) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => str(x, len)).filter(Boolean).slice(0, n);
const bad = (message) => Object.assign(new Error(message), { status: 400 });

// Ends the current work: kind is "stopped" or "failed".
class Halt extends Error { constructor(kind, message = "") { super(message); this.kind = kind; } }

// ---------- what the AIs return (untrusted) ----------

// The JSON object in an answer, with or without a code fence or text around it.
function parseJson(text) {
  const s = String(text || "");
  const fence = /```(?:json)?\s*\n([\s\S]*?)\n\s*```/.exec(s);
  for (const t of [fence && fence[1], s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1)]) {
    try { const j = JSON.parse(t); if (j && typeof j === "object" && !Array.isArray(j)) return j; } catch {}
  }
  return null;
}

function readQuestions(j) {
  return (Array.isArray(j.questions) ? j.questions : []).slice(0, MAX_QUESTIONS).map((q) => {
    const options = list(q && q.options, 4, 200), rec = str(q && q.recommended, 200);
    return { q: str(q && q.q, 400), why: str(q && q.why, 300), options, recommended: options.includes(rec) ? rec : options[0] || "" };
  }).filter((q) => q.q);
}

// A path inside the project folder, with / and no way out of it. "" when it isn't one.
function safePath(p) {
  const s = str(p, 200).replace(/\\/g, "/").replace(/^(\.\/)+/, "");
  if (!s || /^([a-z]:|\/|~)/i.test(s) || s.split("/").includes("..") || /[\0<>|?*"]/.test(s)) return "";
  return s;
}

// { errors, plan }: every problem at once, so the brain can fix them in one go.
function readPlan(j, workers) {
  const errors = [], raw = Array.isArray(j.tasks) ? j.tasks : [];
  if (!raw.length) errors.push("The plan has no tasks.");
  if (raw.length > MAX_TASKS) errors.push(`The plan has ${raw.length} tasks; the most is ${MAX_TASKS}.`);
  const tasks = raw.slice(0, MAX_TASKS).map((t, i) => {
    t = t || {};
    const id = str(t.id, 30) || `t${i + 1}`, at = `Task "${id}"`;
    if (!/^[\w-]+$/.test(id)) errors.push(`${at}: use only letters, digits, - and _ in ids.`);
    if (!workers.some((w) => w.id === t.worker)) errors.push(`${at}: unknown worker "${str(t.worker, 40)}". Use one of ${workers.map((w) => w.id).join(", ")}.`);
    const paths = (key) => list(t[key], 20, 200).map((p) => { const s = safePath(p); if (!s) errors.push(`${at}: "${p}" in ${key} is not a path inside the project folder.`); return s; }).filter(Boolean);
    const task = { id, title: str(t.title, 100) || id, worker: str(t.worker, 40), goal: str(t.goal, 4000), inputs: paths("inputs"), outputs: paths("outputs"),
      guardrails: list(t.guardrails), doneWhen: list(t.doneWhen), dependsOn: list(t.dependsOn, MAX_TASKS, 30) };
    if (!task.goal) errors.push(`${at}: the goal is missing.`);
    if (!task.outputs.length) errors.push(`${at}: outputs needs at least one file.`);
    if (!task.doneWhen.length) errors.push(`${at}: doneWhen needs at least one check.`);
    return task;
  });
  const ids = tasks.map((t) => t.id);
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) errors.push(`The id "${id}" is used twice.`);
  for (const t of tasks) for (const d of t.dependsOn) if (!ids.includes(d)) errors.push(`Task "${t.id}" depends on "${d}", which is not in the plan.`);
  // Take away tasks whose dependencies are gone until nothing moves; what is left is a circle.
  let left = tasks;
  for (;;) {
    const next = left.filter((t) => t.dependsOn.some((d) => left.some((x) => x.id === d)));
    if (next.length === left.length) break;
    left = next;
  }
  if (left.length) errors.push(`These tasks wait for each other in a circle: ${left.map((t) => t.id).join(", ")}.`);
  return { errors, plan: { summary: str(j.summary, 2000), tasks, later: list(j.later, 6, 300) } };
}

function readReview(j) {
  const verdict = ["pass", "redo", "ask_user"].includes(j.verdict) ? j.verdict : "";
  return { verdict, reason: str(j.reason, 1500), fix: str(j.fix, 4000) };
}

// The brain's sorting of feedback. A tweak redoes tasks, a direction changes the brief and the plan, an idea waits.
const KINDS = ["tweak", "direction", "idea"];
function readSorting(j, run) {
  const errors = [], known = allTasks(run);
  const items = (Array.isArray(j.items) ? j.items : []).slice(0, 10).map((x) => {
    const it = { kind: str(x && x.kind, 20), what: str(x && x.what, 1500), redo: list(x && x.redo, 20, 30) };
    if (!KINDS.includes(it.kind)) errors.push(`"${it.kind}" is not a kind; use ${KINDS.join(", ")}.`);
    if (!it.what) errors.push('An item has no "what".');
    for (const id of it.redo) if (!known.has(id)) errors.push(`There is no task "${id}".`);
    if (it.kind === "tweak" && !it.redo.length) errors.push(`Pick the task to redo for "${it.what.slice(0, 60)}".`);
    if (it.kind === "idea") it.redo = [];
    return it;
  });
  if (!items.length) errors.push("There are no items.");
  return { errors, items, brief: items.some((i) => i.kind === "direction") ? str(j.brief, 12000) : "" };
}

// ---------- state ----------

// Runs saved before rounds existed get the fields they miss.
const up = (run) => { run.round = run.round || 1; for (const k of ["rounds", "later", "inbox"]) run[k] = run[k] || []; return run; };
// Every task by id, the newest version of each.
const allTasks = (run) => new Map([...run.rounds.flatMap((r) => r.tasks), ...run.tasks].map((t) => [t.id, t]));
const spent = (run) => Object.values(run.totals).reduce((a, v) => ({ ms: a.ms + v.ms, tokens: a.tokens + v.tokens }), { ms: 0, tokens: 0 });

// Puts the round away and starts the next. Tasks that never ran are dropped: the next plan decides about them.
function nextRound(run) {
  const now = spent(run), was = run.mark || { ms: 0, tokens: 0 };
  run.rounds.push({ n: run.round, summary: run.summary, closing: run.closing || "", tasks: run.tasks.filter((t) => t.status === "done" || t.status === "skipped"), ms: now.ms - was.ms, tokens: now.tokens - was.tokens });
  run.round++; run.mark = now; run.tasks = []; run.summary = ""; run.session = ""; delete run.closing; // a new session: the old round isn't read again
}
// A finished task to do again because of what the user said. Its worker still has its session.
const again = (t, ask) => ({ ...t, status: "waiting", tries: 0, ms: 0, tokens: 0, ask, fix: `The user wants this changed: ${ask}`, before: undefined, changes: undefined, review: undefined, check: undefined });

const fresh = (t) => ({ ...t, status: "waiting", tries: 0, ms: 0, tokens: 0 });

function createRun({ goal, ask = "auto", brain, workers }) {
  if (!str(goal, 1)) throw bad("Say what you want made first.");
  if (!brain || !brain.provider) throw bad("Pick a brain.");
  if (!Array.isArray(workers) || !workers.length || workers.length > 5) throw bad("Pick 1 to 5 workers.");
  const mode = ["auto", "always", "skip"].includes(ask) ? ask : "auto";
  return { goal: str(goal, 20000), ask: mode, brain, workers: workers.map((w, i) => ({ ...w, id: `w${i + 1}` })), phase: mode === "skip" ? "briefing" : "asking",
    questions: [], sets: 0, qa: [], brief: "", summary: "", tasks: [], totals: {}, session: "", round: 1, rounds: [], later: [], inbox: [] };
}

// The task to work on now: one already being checked, else the first whose dependencies are finished.
function nextTask(tasks) {
  const over = (id) => { const d = tasks.find((x) => x.id === id); return !d || d.status === "done" || d.status === "skipped"; };
  return tasks.find((t) => t.status === "checking") || tasks.find((t) => t.status === "waiting" && t.dependsOn.every(over)) || null;
}

const covers = (output, file) => file === output || file.startsWith(output.replace(/\/?$/, "/"));
const outside = (t) => ((t.changes && t.changes.files) || []).map((f) => f.path).filter((f) => !t.outputs.some((o) => covers(o, f)));

function needYou(run, t, why, question = false) { t.status = "needs_you"; run.need = { task: t.id, why, question }; run.phase = "needs_you"; }

// What the user does. Throws an error to show when it doesn't fit the phase.
function act(run, action, p = {}, io = {}) {
  up(run);
  const at = (phase) => { if (run.phase !== phase) throw bad("This run has moved on. Look at it again first."); };
  const need = () => { at("needs_you"); return run.tasks.find((t) => t.id === run.need.task); };
  switch (action) {
    case "answer": {
      at("questions");
      const a = Array.isArray(p.answers) ? p.answers : [];
      run.qa.push(...run.questions.map((q, i) => ({ q: q.q, a: str(a[i], 1000) || `You decide (you suggested: ${q.recommended || "nothing"})` })));
      run.questions = []; run.phase = "briefing"; return;
    }
    case "brief": {
      at("brief");
      const text = str(p.brief, 12000); if (!text) throw bad("The brief is empty.");
      run.briefFile = io.writeBrief(str(p.file, 60) || "brief.md", text, run.briefFile);
      run.brief = text; run.phase = "planning"; return;
    }
    case "rebrief": at("brief"); run.note = str(p.note, 2000); if (!run.note) throw bad("Say what to change."); run.brief = str(p.brief, 12000) || run.brief; run.phase = "briefing"; return;
    case "revise": at("plan"); run.note = str(p.note, 2000); if (!run.note) throw bad("Say what to change."); run.phase = "planning"; return;
    case "approve": {
      at("plan");
      const mine = Array.isArray(p.tasks) ? p.tasks : run.tasks, ids = mine.map((t) => t && t.id);
      const { errors, plan } = readPlan({ summary: run.summary, tasks: mine.map((t) => ({ ...t, dependsOn: list(t && t.dependsOn).filter((d) => ids.includes(d)) })) }, run.workers);
      if (errors.length) throw bad(errors.join(" "));
      if (Array.isArray(p.later)) run.later = list(p.later, 6, 300);
      run.tasks = plan.tasks.map(fresh); delete run.steer; run.phase = "running"; return;
    }
    case "continue": at("checkpoint"); nextRound(run); run.phase = "planning"; return;
    case "finish": at("checkpoint"); run.phase = run.rounds.length ? "finishing" : "done"; return;
    // While it runs, feedback waits in the inbox until the current task is over.
    case "feedback": {
      const text = str(p.text, 8000); if (!text) throw bad("Say what you think first.");
      if (!["checkpoint", "done", "running"].includes(run.phase)) throw bad("Feedback goes in at a checkpoint or while the workers are working.");
      run.inbox.push(text);
      if (run.phase !== "running") { run.from = run.phase; run.phase = "sorting"; }
      return;
    }
    case "dismiss": at("feedback"); delete run.feedback; run.phase = run.from; return;
    case "apply": {
      at("feedback");
      const { errors, items } = readSorting({ items: Array.isArray(p.items) ? p.items : run.feedback.items }, run);
      if (errors.length) throw bad(errors.join(" "));
      const says = run.feedback.text, turn = items.some((i) => i.kind === "direction"), tweaks = items.filter((i) => i.kind === "tweak");
      if (turn) {
        const text = str(p.brief, 12000) || run.feedback.brief || run.brief;
        run.briefFile = io.writeBrief(run.briefFile || "brief.md", text, run.briefFile); run.brief = text;
      }
      run.later.push(...items.filter((i) => i.kind === "idea").map((i) => i.what));
      delete run.feedback;
      if (turn) {
        nextRound(run); run.phase = "planning";
        run.steer = { says, redo: [...new Set(items.flatMap((i) => i.redo))], items: items.filter((i) => i.kind !== "idea").map((i) => i.what) };
        return;
      }
      if (!tweaks.length) { run.phase = run.from === "running" ? "running" : "checkpoint"; return; }
      const asks = new Map(); // task id -> what to change
      for (const i of tweaks) for (const id of i.redo) asks.set(id, [...(asks.get(id) || []), i.what]);
      const known = allTasks(run), ids = [...known.keys()].filter((id) => asks.has(id));
      if (run.from !== "running") nextRound(run);
      const here = new Set(run.tasks.map((t) => t.id));
      run.tasks = run.tasks.map((t) => (!asks.has(t.id) ? t : t.status === "waiting" ? { ...t, ask: asks.get(t.id).join("\n") } : again(t, asks.get(t.id).join("\n"))));
      run.tasks.push(...ids.filter((id) => !here.has(id)).map((id) => { const t = again(known.get(id), asks.get(id).join("\n")); return { ...t, dependsOn: t.dependsOn.filter((d) => asks.has(d)) }; }));
      if (!run.summary) run.summary = tweaks.map((i) => i.what).join(" ");
      run.phase = "running"; return;
    }
    case "retry": {
      const t = need();
      if (p.worker && p.worker !== t.worker) { if (!run.workers.some((w) => w.id === p.worker)) throw bad("Unknown worker."); t.worker = p.worker; t.session = ""; }
      if (str(p.goal, 4000)) t.goal = str(p.goal, 4000);
      t.fix = [t.review && t.review.fix, p.note && `The user says: ${str(p.note, 2000)}`].filter(Boolean).join("\n\n");
      // The reviewer has to know your answer too, or it asks again.
      if (str(p.note, 2000)) t.ask = [t.ask, `${run.need.question ? `Asked: ${run.need.why}\nThe user answered: ` : ""}${str(p.note, 2000)}`].filter(Boolean).join("\n");
      t.status = "waiting"; t.tries = 0; delete run.need; run.phase = "running"; return;
    }
    case "skip": need().status = "skipped"; delete run.need; run.phase = "running"; return;
    case "stop": if (["done", "stopped", "failed"].includes(run.phase)) throw bad("This run is not going."); halt(run, new Halt("stopped")); return;
    case "resume": {
      if (!run.resume) throw bad("There is nothing to resume.");
      if (p.brain && p.brain.provider) { run.brain = p.brain; run.session = ""; }
      run.phase = run.resume; delete run.resume; delete run.error; return;
    }
    default: throw bad("Unknown action.");
  }
}

function halt(run, e) {
  run.resume = run.phase; run.phase = e.kind; run.error = e.message;
  for (const t of run.tasks) if (t.status === "working") t.status = "waiting"; // its work so far stays in the folder
}

// ---------- what the AIs are told ----------

const JSON_ONLY = "Reply with one JSON object and nothing else: no text around it.";
// What an AI may use, so the brain gives work to one that can do it.
const canUse = (run, w) => (w.lean ? "files only, no skills or MCP" : `its own skills${run.access === "full" ? " and all its MCP servers" : (w.mcp || []).length ? ` and these MCP servers: ${w.mcp.join(", ")}` : ", no MCP servers"}`);
const crew = (run) => run.workers.map((w) => `- ${w.id}: ${w.label}${w.good ? `. Good at: ${w.good}` : ""}. Can use: ${canUse(run, w)}`).join("\n");
const goalBlock = (run, io) => `THE USER'S GOAL\n${run.goal}\n\nFILES ALREADY IN THE PROJECT FOLDER\n${io.listing() || "(empty)"}\n\nWORKERS THAT WILL BUILD IT\n${crew(run)}`;

function questionsPrompt(run, io) {
  return `You are the lead of a small team of AIs. Before anyone builds, find out what the user really wants, so no work is wasted on the wrong thing.\n\n${goalBlock(run, io)}\n\n` +
    `List what is missing whose answer would change what gets made: purpose, audience, form, must-haves, things to avoid, material they already have, references. Skip anything the goal, the files or what you know about the user already answers, and anything you can settle well yourself.\n` +
    (run.ask === "always" ? `Ask at least one question, at most ${MAX_QUESTIONS}.` : `If the goal is already clear enough to build the right thing, return an empty list. Otherwise ask at most ${MAX_QUESTIONS}, the most important first.`) +
    `\nWrite in the user's language, short and plain, and don't mention the workers. Each question fits in 12 words. Give 2 to 4 concrete options of at most 6 words for each and recommend one.\n\n${JSON_ONLY}\n{"questions":[{"q":"...","why":"what the answer changes","options":["...","..."],"recommended":"one of the options, word for word"}]}`;
}

function briefPrompt(run, io) {
  const qa = run.qa.length ? `\n\nWHAT THE USER ANSWERED\n${run.qa.map((x) => `Q: ${x.q}\nA: ${x.a}`).join("\n")}` : "";
  const change = run.note ? `\n\nTHE BRIEF SO FAR\n${run.brief}\n\nTHE USER WANTS THIS CHANGED\n${run.note}` : "";
  const more = run.ask !== "skip" && run.sets === 1 && !run.note ? `\nOnly if the answers opened a gap that would make the result wrong, return {"questions":[...]} instead, in the same form as before (q, why, options, recommended). This is the last chance to ask.` : "";
  return `You are the lead of a small team of AIs. Write the brief the team will build from.\n\n${goalBlock(run, io)}${qa}${change}\n\n` +
    `Half a page of Markdown, in the user's language, with these parts: Purpose, Audience, Must have, Must not have, References, Done looks like, Assumptions. Be concrete, and don't say who does what. Put everything you decided yourself under Assumptions, so the user can correct it.${more}\n\n${JSON_ONLY}\n{"brief":"the Markdown"}`;
}

function planPrompt(run, io) {
  const done = [...allTasks(run).values()].filter((t) => run.rounds.some((r) => r.tasks.includes(t)));
  const past = (done.length ? `\n\nTHIS IS ROUND ${run.round}. FINISHED IN EARLIER ROUNDS (leave it as it is${run.steer && run.steer.redo.length ? `, except what has to change in: ${run.steer.redo.join(", ")}` : ""})\n${done.map((t) => `- ${t.id}: ${t.title} (${t.status}), files: ${t.outputs.join(", ")}`).join("\n")}` : "") +
    (run.later.length ? `\n\nROUNDS YOU OUTLINED FOR LATER\n${run.later.map((x) => `- ${x}`).join("\n")}` : "") +
    (run.steer ? `\n\nWHAT THE USER SAID ABOUT THE LAST ROUND (the brief is already updated)\n${run.steer.says}\n\nThis round has to deal with:\n${run.steer.items.map((x) => `- ${x}`).join("\n")}` : "");
  const change = run.note ? `\n\nYOUR PLAN SO FAR\n${JSON.stringify({ summary: run.summary, tasks: run.tasks.map(({ id, title, worker, goal, inputs, outputs, guardrails, doneWhen, dependsOn }) => ({ id, title, worker, goal, inputs, outputs, guardrails, doneWhen, dependsOn })) })}\n\nTHE USER WANTS THIS CHANGED\n${run.note}` : "";
  return `You are the lead of a small team of AIs. Plan the work; don't do it, and don't change any files.\n\n${goalBlock(run, io)}\n\nTHE APPROVED BRIEF (also in ${run.briefFile})\n${run.brief}${past}${change}\n\n` +
    `Plan only the next round in detail: the smallest useful piece the user can open, look at or try, so they can steer. In "later", give each round after it one line; leave it empty when this round finishes the work. A small job is a single round.\n` +
    `Split the round into as few tasks as make sense, at most ${MAX_TASKS}. They run one at a time in the same folder. A worker sees only its own task, the brief and short reports of the tasks it depends on, so each goal must stand on its own. Work passes between workers as files. You check every result yourself afterwards, so don't add tasks that only check, review or proofread.\n` +
    (run.access === "full" ? "" : "The workers can write files but may not be allowed to run commands, so don't ask for things that need a browser, a build or a script.\n") +
    `Give each task to the worker that suits it. outputs are the files or folders it must produce (relative paths); nothing else should change. guardrails say what not to do or touch. doneWhen are checks someone can observe in the files. ${run.access === "full" ? "For visual work, also ask for a PNG picture of the result." : ""}\n\n` +
    `${JSON_ONLY}\n{"summary":"one sentence for the user, at most 25 words","tasks":[{"id":"t1","title":"...","worker":"w1","goal":"...","inputs":["path"],"outputs":["path"],"guardrails":["..."],"doneWhen":["..."],"dependsOn":[]}],"later":["..."]}`;
}

const lines = (title, a) => (a.length ? `\n\n${title}\n${a.map((x) => `- ${x}`).join("\n")}` : "");
function workPrompt(run, t) {
  const me = run.workers.find((w) => w.id === t.worker) || {};
  const deps = t.dependsOn.map((d) => run.tasks.find((x) => x.id === d)).filter(Boolean);
  return `You are one worker in a team of AIs. Do only this task, in the current folder.\n\nTASK: ${t.title}\n${t.goal}` +
    lines("READ THESE FIRST", t.inputs) + lines("PRODUCE EXACTLY THESE (relative to the current folder)", t.outputs) +
    lines("DON'T", [...t.guardrails, "Don't change files that aren't listed above", ...(run.access === "full" ? [] : ["Don't run shell commands: here they can be refused, and that can end your work before the files exist. Use your file tools"])]) + lines("DONE WHEN", t.doneWhen) + (t.ask ? `\n\nTHE USER ASKED FOR THIS (it goes before the rest)\n${t.ask}` : "") +
    `\n\nBRIEF FOR THE WHOLE PROJECT\n${run.brief.slice(0, 5000)}` +
    lines("WHAT OTHERS DID BEFORE YOU", deps.map((d) => `${d.title} (${d.status}): ${str(d.report, 800)}`)) +
    `${t.fix ? `\n\nFIX THIS FROM THE LAST TRY\n${t.fix}` : ""}\n\nYou can use ${canUse(run, me)}. Use a skill or an MCP tool when it makes this task better.\n\nThe files are the result, so write them; don't paste their content into your answer. End with a report of at most 8 lines: what you made, what you checked, and anything unfinished or uncertain.`;
}

function reviewPrompt(run, t, diff) {
  const files = ((t.changes && t.changes.files) || []).map((f) => `${f.status} ${f.path}`), stray = outside(t);
  const pics = files.filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f)).map((f) => f.slice(2));
  return `Check a worker's result against its task. Judge the files, not the report. Don't change any files.\n\nTASK: ${t.title}\n${t.goal}` +
    lines("SHOULD HAVE PRODUCED", t.outputs) + lines("GUARDRAILS", t.guardrails) + lines("DONE WHEN", t.doneWhen) + (t.ask ? `\n\nTHE USER ASKED FOR THIS CHANGE (it goes before the rest)\n${t.ask}` : "") +
    `\n\nBRIEF\n${run.brief.slice(0, 5000)}\n\nTHE WORKER'S REPORT (a claim, not proof)\n${str(t.report, 2500)}` +
    lines("FILES CHANGED", files) + lines("CHANGED WITHOUT BEING ASKED", stray) + lines("LOOK AT THESE PICTURES YOURSELF", pics) +
    (t.check ? `\n\nTHE PROJECT'S CHECK \`${t.check.command}\` ${t.check.ok ? "PASSED" : `FAILED (later tasks may still have to fix that)\n${t.check.output}`}` : "") +
    (diff ? `\n\nDIFF (may be cut)\n${diff}` : "") +
    `\n\nOpen the files you need. pass: every "done when" holds and it fits the brief. redo: something concrete is wrong; say exactly what to fix. ask_user: only the user can decide; put the question in reason. Small matters of taste are not a reason to redo. Write reason for the user, in the language they wrote their goal in: "${run.goal.replace(/\s+/g, " ").slice(0, 120)}".\n\n${JSON_ONLY}\n{"verdict":"pass|redo|ask_user","reason":"one short sentence, two at most","fix":"what to do, for redo"}`;
}

function sortPrompt(run) {
  return `You lead a small team of AIs. The user gave feedback on the work so far. Sort it; don't do anything about it yet.\n\nTHE FEEDBACK\n${run.inbox.join("\n\n")}\n\nTHE BRIEF\n${run.brief}\n\nTASKS\n` +
    [...allTasks(run).values()].map((t) => `- ${t.id}: ${t.title} (${t.status}). Makes: ${t.outputs.join(", ")}`).join("\n") + lines("ROUNDS PLANNED FOR LATER", run.later) +
    `\n\nSplit it into separate points. For each, "what" is a clear instruction in the user's language, and kind is one of:\n- tweak: a fix inside work that exists. "redo" lists only the tasks whose files must change, as few as possible.\n- direction: it changes the brief or the plan. "redo" lists finished tasks whose files must change; leave out everything that can stay.\n- idea: something new that can wait for a later round. "redo" is empty.\n` +
    `If there is a direction, "brief" is the whole brief with that change worked in, in the same form; otherwise leave it out.\n\n${JSON_ONLY}\n{"items":[{"kind":"tweak|direction|idea","what":"...","redo":["task id"]}],"brief":"the Markdown, only with a direction"}`;
}

function closingPrompt(run, final) {
  const tasks = final ? [...allTasks(run).values()] : run.tasks;
  return `${final ? "The work is over. Write the closing note" : `Round ${run.round} is over. Write a short note`} for the user, in their language, in Markdown, as at most 5 short bullets without headings, under 80 words in all: what was made${final ? "" : " in this round"}, where the files are and how to open them, and what is unverified or was skipped. Be honest about gaps.${final ? "" : " Don't list next steps; they are shown beside it."}\n\nTHE BRIEF\n${run.brief.slice(0, 3000)}\n\nTASKS\n` +
    tasks.map((t) => `- ${t.title} (${t.status}). Files: ${t.outputs.join(", ")}. Review: ${(t.review && t.review.reason) || "none"}`).join("\n");
}

// ---------- the work ----------

function count(run, who, r, t) {
  const n = r.usage ? (r.usage.in || 0) + (r.usage.out || 0) : 0, was = run.totals[who] || { ms: 0, tokens: 0, calls: 0 };
  run.totals[who] = { ms: was.ms + (r.ms || 0), tokens: was.tokens + n, calls: was.calls + 1 };
  if (t) { t.ms += r.ms || 0; t.tokens += n; }
}

async function brainSays(run, io, prompt, opts) {
  const r = await io.brain(prompt, opts);
  count(run, "brain", r);
  if (r.stopped) throw new Halt("stopped");
  if (!r.ok) throw new Halt("failed", `The brain couldn't answer: ${r.error}`);
  return r.text;
}
// Asks for JSON and checks it; one more try with the problems when it isn't right.
async function brainJson(run, io, prompt, problems, opts) {
  const text = await brainSays(run, io, prompt, opts);
  let j = parseJson(text), errors = j ? problems(j) : ["It was not one JSON object."];
  if (!errors.length) return j;
  j = parseJson(await brainSays(run, io, `${prompt}\n\nYou answered:\n${text.slice(0, 6000)}\n\nThat can't be used: ${errors.join(" ")} Reply with the corrected JSON only.`, opts));
  errors = j ? problems(j) : ["It was not one JSON object."];
  if (errors.length) throw new Halt("failed", `The brain's answer can't be used: ${errors.join(" ")}`);
  return j;
}

const STEPS = {
  async asking(run, io) {
    const j = await brainJson(run, io, questionsPrompt(run, io), (x) => (!Array.isArray(x.questions) ? ['"questions" must be a list.'] : run.ask === "always" && !readQuestions(x).length ? ["Ask at least one question."] : []), { slim: true, memory: true });
    run.questions = readQuestions(j); run.sets = 1;
    run.phase = run.questions.length ? "questions" : "briefing";
  },
  async briefing(run, io) {
    const mayAsk = run.ask !== "skip" && run.sets === 1 && !run.note;
    const j = await brainJson(run, io, briefPrompt(run, io), (x) => (str(x.brief, 10) || (mayAsk && readQuestions(x).length) ? [] : ['"brief" is missing.']), { slim: true, memory: true });
    if (!str(j.brief, 10)) { run.questions = readQuestions(j); run.sets = 2; run.phase = "questions"; return; }
    run.brief = str(j.brief, 12000); delete run.note; run.phase = "brief";
  },
  async planning(run, io) {
    const j = await brainJson(run, io, planPrompt(run, io), (x) => readPlan(x, run.workers).errors, {});
    const { plan } = readPlan(j, run.workers);
    // Ids stay unique over rounds, so feedback can name any task.
    const name = (id) => (run.round > 1 && !id.startsWith(`r${run.round}-`) ? `r${run.round}-${id.slice(0, 20)}` : id);
    run.tasks = plan.tasks.map((t) => fresh({ ...t, id: name(t.id), dependsOn: t.dependsOn.map(name) }));
    run.summary = plan.summary; run.later = plan.later; delete run.note; run.phase = "plan";
  },
  async running(run, io) {
    if (run.inbox.length && !run.tasks.some((x) => x.status === "checking")) { run.from = "running"; run.phase = "sorting"; return; }
    const t = nextTask(run.tasks);
    if (!t) { run.phase = "wrapping"; return; }
    if (t.status !== "checking") {
      t.status = "working"; t.start = Date.now();
      if (!t.before) t.before = await io.snapshot();
      io.save();
      const w = run.workers.find((x) => x.id === t.worker);
      // A worker that still has its session only needs the fix.
      const r = await io.worker(w, t, t.session && t.fix ? `Your last result was checked and needs a fix. Same task, same rules.\n\n${t.fix}${t.ask && !t.fix.includes(t.ask) ? `\n\nThe user also wants: ${t.ask}` : ""}\n\nEnd with a short report.` : workPrompt(run, t));
      count(run, w.id, r, t);
      if (r.stopped) throw new Halt("stopped");
      if (!r.ok) return needYou(run, t, `${w.label} couldn't do it: ${str(r.error, 800)}`);
      t.report = str(r.text, 4000); t.session = r.session || ""; t.status = "checking";
      io.save();
    }
    t.changes = await io.changes(t.before);
    const missing = t.outputs.filter((o) => !io.exists(o));
    if (missing.length) t.review = { verdict: "redo", reason: `Missing: ${missing.join(", ")}`, fix: `These files are missing: ${missing.join(", ")}. Produce them. If a tool or command was refused, don't try it again: write the files without it.` }; // no need to ask the brain
    else {
      t.check = t.changes ? await io.check() : null;
      const prompt = reviewPrompt(run, t, t.changes ? await io.diff(t.changes) : "");
      t.review = readReview(await brainJson(run, io, prompt, (x) => (readReview(x).verdict ? [] : ['"verdict" must be pass, redo or ask_user.']), {}));
    }
    const v = t.review;
    if (v.verdict === "pass") { t.status = "done"; delete t.fix; }
    else if (v.verdict === "ask_user") needYou(run, t, v.reason, true);
    else if (t.tries >= MAX_REDO) needYou(run, t, `Still not right after ${MAX_REDO} redos. ${v.reason}`);
    else { t.tries++; t.fix = v.fix || v.reason; t.status = "waiting"; }
  },
  // These three need no files: everything is in the prompt.
  async wrapping(run, io) { run.closing = str(await brainSays(run, io, closingPrompt(run, false), { slim: "always" }), 6000); run.phase = run.later.length ? "checkpoint" : "done"; },
  async sorting(run, io) {
    const n = run.inbox.length, text = run.inbox.join("\n\n");
    const j = await brainJson(run, io, sortPrompt(run), (x) => { const r = readSorting(x, run); return [...r.errors, ...(r.items.some((i) => i.kind === "direction") && !r.brief ? ['"brief" is missing.'] : [])]; }, { slim: "always" });
    const { items, brief } = readSorting(j, run);
    run.inbox.splice(0, n); run.feedback = { text, items, brief }; run.phase = "feedback"; // more may have come in meanwhile
  },
  async finishing(run, io) { run.closing = str(await brainSays(run, io, closingPrompt(run, true), { slim: "always" }), 6000); run.phase = "done"; },
};

// Works until the run waits for the user, ends or is stopped. Saves after every change of state.
async function advance(run, io) {
  up(run);
  try {
    while (ACTIVE.has(run.phase)) { await STEPS[run.phase](run, io); io.save(); }
  } catch (e) {
    halt(run, e instanceof Halt ? e : new Halt("failed", e.message));
    io.save();
  }
}

// The server went away while it worked: the same as a stop, so it can be resumed.
const interrupt = (run) => halt(run, new Halt("stopped"));

module.exports = { ACTIVE, up, spent, createRun, interrupt, act, advance, nextTask, parseJson, readPlan, readQuestions, safePath, outside, workPrompt, reviewPrompt };
