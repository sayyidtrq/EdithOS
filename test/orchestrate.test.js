"use strict";
const test = require("node:test");
const assert = require("node:assert");
const O = require("../orchestrate.js");

const W = [{ provider: "gemini", label: "Gemini" }, { provider: "claude", label: "Claude" }];
const start = (ask = "auto") => O.createRun({ goal: "a page for a cafe", ask, brain: { provider: "claude" }, workers: W });
const task = (id, more = {}) => ({ id, title: id, worker: "w1", goal: "do " + id, outputs: [id + ".txt"], doneWhen: ["it exists"], dependsOn: [], ...more });
const Q = { questions: [{ q: "Web or PDF?", why: "form", options: ["Web", "PDF"], recommended: "Web" }] };
const ok = (o) => ({ ok: true, text: typeof o === "string" ? o : JSON.stringify(o), ms: 10, usage: { in: 5, out: 5 } });

// brain and worker answers come from lists, in order; everything asked is kept in `log`.
function fake({ brain = [], worker = [], missing = () => false } = {}) {
  const io = { log: [], saves: 0, files: {},
    brain: async (p, o) => { io.log.push(["brain", p, o]); const a = brain.shift(); return a.ok === false ? a : ok(a); },
    worker: async (w, t, p) => { io.log.push([w.id, p]); const a = worker.shift() || "made it"; return a.ok === false ? a : { ...ok(a), session: "s-" + t.id }; },
    listing: () => "", snapshot: async () => "tree", changes: async () => ({ files: [{ path: "a.txt", status: "A" }] }), exists: (f) => !missing(f), check: async () => null, diff: async () => "",
    writeBrief: (file, text) => { io.files[file] = text; return file; }, save: () => { io.saves++; } };
  return io;
}
// A run that is approved and about to work on these tasks.
async function approved(tasks, io) {
  const run = start("skip");
  await O.advance(run, fake({ brain: [{ brief: "The brief" }] }));
  O.act(run, "brief", { brief: "The brief" }, io);
  run.phase = "plan"; run.tasks = O.readPlan({ tasks }, run.workers).plan.tasks;
  O.act(run, "approve");
  return run;
}

test("a clear goal in Auto asks nothing, a vague one asks", async () => {
  const clear = start(); await O.advance(clear, fake({ brain: [{ questions: [] }, { brief: "B" }] }));
  assert.deepStrictEqual([clear.phase, clear.qa.length], ["brief", 0]);
  const vague = start(), io = fake({ brain: [Q, { brief: "B" }] }); await O.advance(vague, io);
  assert.deepStrictEqual([vague.phase, vague.questions[0].recommended], ["questions", "Web"]);
  O.act(vague, "answer", { answers: [""] }); await O.advance(vague, io);
  assert.strictEqual(vague.phase, "brief");
  assert.match(io.log[1][1], /Web or PDF\?\nA: You decide \(you suggested: Web\)/);
});

test("Skip goes straight to a brief with assumptions; Always must ask; one follow-up set at most", async () => {
  const skip = start("skip"), io = fake({ brain: [{ brief: "B" }] }); await O.advance(skip, io);
  assert.deepStrictEqual([skip.phase, io.log.length], ["brief", 1]);
  assert.match(io.log[0][1], /under Assumptions/); assert.doesNotMatch(io.log[0][1], /last chance to ask/);
  const always = start("always"); await O.advance(always, fake({ brain: [{ questions: [] }, Q] }));
  assert.strictEqual(always.phase, "questions");
  const more = fake({ brain: [Q, Q, Q, { brief: "B" }] }), run = start(); await O.advance(run, more);
  O.act(run, "answer", { answers: ["PDF"] }); await O.advance(run, more); assert.strictEqual(run.phase, "questions");
  O.act(run, "answer", { answers: ["Web"] }); await O.advance(run, more); assert.strictEqual(run.phase, "brief"); // a third set is refused
});

test("a bad plan names every problem", () => {
  const errs = (tasks) => O.readPlan({ tasks }, start().workers).errors.join(" ");
  assert.strictEqual(errs([task("a"), task("b", { dependsOn: ["a"] })]), "");
  assert.match(errs([]), /no tasks/);
  assert.match(errs(Array.from({ length: 6 }, (_, i) => task("t" + i))), /6 tasks/);
  assert.match(errs([task("a", { worker: "w9" })]), /unknown worker "w9"/);
  assert.match(errs([task("a"), task("a")]), /used twice/);
  assert.match(errs([task("a", { dependsOn: ["b"] }), task("b", { dependsOn: ["a"] })]), /circle: a, b/);
  for (const p of ["../x", "C:\\x", "/etc/x", "a/../../x", "~/x"]) assert.match(errs([task("a", { outputs: [p] })]), /not a path inside/);
  assert.strictEqual(O.safePath(".\\img\\a.png"), "img/a.png");
});

test("broken JSON gets one more try, then the run fails and can resume", async () => {
  const good = start(); await O.advance(good, fake({ brain: ["sure!", { questions: [] }, { brief: "B" }] })); assert.strictEqual(good.phase, "brief");
  const run = start(); await O.advance(run, fake({ brain: ["no", "still no"] }));
  assert.deepStrictEqual([run.phase, run.resume], ["failed", "asking"]);
  O.act(run, "resume", { brain: { provider: "gemini" } }); await O.advance(run, fake({ brain: [Q] }));
  assert.deepStrictEqual([run.phase, run.brain.provider], ["questions", "gemini"]);
});

test("redo then pass: the fix goes to the worker, then the next task runs", async () => {
  const io = fake({ brain: [{ verdict: "redo", reason: "too small", fix: "make it bigger" }, { verdict: "pass" }, { verdict: "pass" }, "All done"] });
  const run = await approved([task("a"), task("b", { dependsOn: ["a"], worker: "w2" })], io); await O.advance(run, io);
  assert.deepStrictEqual([run.phase, run.tasks.map((t) => t.status), run.tasks[0].tries, run.closing], ["done", ["done", "done"], 1, "All done"]);
  const workers = io.log.filter((x) => x[0] !== "brain");
  assert.deepStrictEqual(workers.map((x) => x[0]), ["w1", "w1", "w2"]);
  assert.match(workers[1][1], /make it bigger/); assert.match(workers[2][1], /a \(done\): made it/);
  assert.deepStrictEqual([run.totals.w1.calls, run.totals.w1.tokens, run.totals.brain.calls], [2, 20, 5]);
});

test("missing files are sent back without asking the brain; after two redos it needs you", async () => {
  const io = fake({ missing: () => true }), run = await approved([task("a")], io); await O.advance(run, io);
  assert.deepStrictEqual([run.phase, run.need.task, io.log.filter((x) => x[0] === "brain").length, io.log.length], ["needs_you", "a", 0, 3]);
  O.act(run, "retry", { worker: "w2", note: "try harder" });
  const io2 = fake({ brain: [{ verdict: "pass" }, "ok"] }); await O.advance(run, io2);
  assert.strictEqual(run.phase, "done"); assert.strictEqual(io2.log[0][0], "w2"); assert.match(io2.log[0][1], /TASK: a[\s\S]*The user says: try harder/);
});

test("a worker that fails needs you; skipping goes on", async () => {
  const io = fake({ worker: [{ ok: false, error: "limit reached", ms: 1 }, "fine"], brain: [{ verdict: "pass" }, "ok"] });
  const run = await approved([task("a"), task("b", { dependsOn: ["a"] })], io); await O.advance(run, io);
  assert.match(run.need.why, /limit reached/);
  O.act(run, "skip"); await O.advance(run, io);
  assert.deepStrictEqual([run.phase, run.tasks.map((t) => t.status)], ["done", ["skipped", "done"]]);
});

test("stop puts the task back; a restart while checking doesn't redo the work", async () => {
  const io = fake({ worker: [{ ok: false, stopped: true, ms: 1 }] }), run = await approved([task("a")], io); await O.advance(run, io);
  assert.deepStrictEqual([run.phase, run.resume, run.tasks[0].status], ["stopped", "running", "waiting"]);
  O.act(run, "resume"); run.tasks[0].status = "checking"; // as saved when the server went down mid-check
  const io2 = fake({ brain: [{ verdict: "pass" }, "ok"] }); await O.advance(run, io2);
  assert.deepStrictEqual([run.phase, io2.log.filter((x) => x[0] !== "brain").length], ["done", 0]);
});

test("nothing runs before the plan is approved, and edits are checked", async () => {
  const io = fake({ brain: [{ brief: "B" }, { summary: "S", tasks: [task("a"), task("b", { dependsOn: ["a"] })] }] }), run = start("skip");
  await O.advance(run, io); assert.throws(() => O.act(run, "approve"), /moved on/);
  O.act(run, "brief", { brief: "Mine", file: "brief.md" }, io); await O.advance(run, io);
  assert.deepStrictEqual([run.phase, io.files["brief.md"], io.log.filter((x) => x[0] !== "brain").length], ["plan", "Mine", 0]);
  assert.throws(() => O.act(run, "approve", { tasks: [task("a", { outputs: ["../../x"] })] }), /not a path inside/);
  O.act(run, "approve", { tasks: [task("b", { dependsOn: ["a"] })] }); // the user deleted a
  assert.deepStrictEqual(run.tasks.map((t) => [t.id, t.dependsOn]), [["b", []]]);
});

test("the brain knows what each worker may use, and the worker too", () => {
  const run = O.createRun({ goal: "g", brain: { provider: "claude" }, workers: [{ provider: "gemini", label: "Gemini", mcp: ["blender"] }, { provider: "claude", label: "Claude", lean: true }] });
  run.brief = "B"; const t = { ...task("a"), inputs: [], guardrails: [] };
  assert.match(O.workPrompt(run, t), /You can use its own skills and these MCP servers: blender\./);
  assert.match(O.workPrompt(run, { ...t, worker: "w2" }), /files only, no skills or MCP/);
  assert.match(O.workPrompt({ ...run, access: "full" }, t), /all its MCP servers/);
});

test("files changed outside the task's outputs are pointed out", () => {
  const t = { ...task("a", { outputs: ["img", "a.txt"] }), guardrails: [], changes: { files: [{ path: "img/x.png", status: "A" }, { path: "a.txt", status: "M" }, { path: "server.js", status: "M" }] } };
  assert.deepStrictEqual(O.outside(t), ["server.js"]);
  assert.match(O.reviewPrompt({ goal: "G", brief: "B" }, t, ""), /CHANGED WITHOUT BEING ASKED\n- server\.js\n\nLOOK AT THESE PICTURES YOURSELF\n- img\/x\.png/);
});

// ---------- rounds ----------
const pass = { verdict: "pass", reason: "fine" };
// One finished round of two tasks, with a round left for later or not.
async function finished(later = []) {
  const io = fake({ brain: [pass, pass, "Round note"] }), run = await approved([task("a"), task("b")], io);
  run.later = later; await O.advance(run, io); return run;
}
const say = async (run, sorted, more = [], opts = {}) => { const io = fake({ brain: [sorted, ...more], ...opts }); O.act(run, "feedback", { text: "hm" }); await O.advance(run, io); return io; };

test("a round with more to come stops at a checkpoint; the next plan gets unique ids and a new session", async () => {
  const run = await finished(["menu page"]); assert.deepStrictEqual([run.phase, run.closing], ["checkpoint", "Round note"]);
  const io = fake({ brain: [{ summary: "S2", tasks: [task("a"), task("c", { dependsOn: ["a"] })], later: [] }] });
  run.session = "old"; O.act(run, "continue"); assert.strictEqual(run.session, ""); await O.advance(run, io);
  assert.deepStrictEqual([run.phase, run.round, run.tasks.map((t) => [t.id, t.dependsOn])], ["plan", 2, [["r2-a", []], ["r2-c", ["r2-a"]]]]);
  assert.match(io.log[0][1], /ROUND 2\. FINISHED IN EARLIER ROUNDS \(leave it as it is\)\n- a: a \(done\)/); assert.match(io.log[0][1], /OUTLINED FOR LATER\n- menu page/);
  O.act(run, "approve"); await O.advance(run, fake({ brain: [pass, pass, "note 2"] })); assert.strictEqual(run.phase, "done");
  assert.strictEqual((await finished()).phase, "done"); // a small job is one round
});

test("a tweak redoes only the task it touches, in its old session, after you approve the sorting", async () => {
  const run = await finished(); await say(run, { items: [{ kind: "tweak", what: "bigger title", redo: ["b"] }] });
  assert.deepStrictEqual([run.phase, run.tasks.map((t) => t.status)], ["feedback", ["done", "done"]]);
  O.act(run, "apply"); const io = fake({ brain: [pass, "note"] }); await O.advance(run, io);
  assert.deepStrictEqual([run.phase, run.round, run.tasks.map((t) => t.id), io.log.filter((x) => x[0] !== "brain").length], ["done", 2, ["b"], 1]);
  assert.match(io.log[0][1], /The user wants this changed: bigger title/); assert.match(io.log[1][1], /THE USER ASKED FOR THIS CHANGE[^\n]*\nbigger title/);
  assert.deepStrictEqual(run.rounds[0].tasks.map((t) => t.status), ["done", "done"]);
});

test("a change of direction rewrites the brief, keeps finished tasks and plans again", async () => {
  const run = await finished(["old idea"]), dir = { items: [{ kind: "direction", what: "for investors", redo: ["a"] }, { kind: "idea", what: "a blog", redo: ["a"] }], brief: "New brief" };
  await say(run, dir); assert.strictEqual(run.brief, "The brief"); // not before the approval
  const io = fake({ brain: [{ summary: "S", tasks: [task("x")], later: ["a blog"] }] }); O.act(run, "apply", {}, io);
  assert.deepStrictEqual([io.files["brief.md"], run.brief, run.later], ["New brief", "New brief", ["old idea", "a blog"]]);
  await O.advance(run, io); assert.deepStrictEqual([run.phase, run.rounds[0].tasks.length], ["plan", 2]);
  assert.match(io.log[0][1], /except what has to change in: a\)/); assert.match(io.log[0][1], /This round has to deal with:\n- for investors/);
});

test("an idea waits for later; a sorting can be corrected or dropped", async () => {
  const run = await finished(); await say(run, { items: [{ kind: "idea", what: "dark mode" }] }); O.act(run, "apply");
  assert.deepStrictEqual([run.phase, run.later, run.round], ["checkpoint", ["dark mode"], 1]);
  await say(run, { items: [{ kind: "idea", what: "x" }] }); assert.throws(() => O.act(run, "apply", { items: [{ kind: "tweak", what: "x", redo: [] }] }), /Pick the task to redo/);
  O.act(run, "dismiss"); assert.deepStrictEqual([run.phase, run.later], ["checkpoint", ["dark mode"]]);
  await say(run, { items: [{ kind: "tweak", what: "x", redo: ["nope"] }] }, [{ items: [{ kind: "direction", what: "y", redo: [] }] }]);
  assert.deepStrictEqual([run.phase, run.resume], ["failed", "sorting"]); // unknown task, then a direction without a brief
});

test("feedback while running waits for the task to end; the rest goes on", async () => {
  const io = fake({ brain: [pass, { items: [{ kind: "tweak", what: "red", redo: ["a", "b"] }] }] }), run = await approved([task("a"), task("b")], io);
  const worker = io.worker; io.worker = async (...x) => { io.worker = worker; O.act(run, "feedback", { text: "make it red" }); return worker(...x); };
  await O.advance(run, io); assert.deepStrictEqual([run.phase, run.tasks.map((t) => t.status)], ["feedback", ["done", "waiting"]]);
  O.act(run, "apply"); const io2 = fake({ brain: [pass, pass, "note"] }); await O.advance(run, io2);
  assert.deepStrictEqual([run.phase, run.round, io2.log.filter((x) => x[0] !== "brain").length], ["done", 1, 2]);
  assert.match(io2.log.filter((x) => x[0] !== "brain")[1][1], /TASK: b[\s\S]*THE USER ASKED FOR THIS[^\n]*\nred/);
});

test("finishing after several rounds writes one note over all of them; old runs still open", async () => {
  const run = await finished(["more"]); O.act(run, "finish"); assert.strictEqual(run.phase, "done"); // one round: the note is there already
  const two = await finished(["more"]); await say(two, { items: [{ kind: "tweak", what: "t", redo: ["a"] }] }); O.act(two, "apply"); await O.advance(two, fake({ brain: [pass, "n"] }));
  assert.strictEqual(two.phase, "checkpoint"); O.act(two, "finish"); const io = fake({ brain: ["All of it"] }); await O.advance(two, io);
  assert.strictEqual(two.closing, "All of it"); assert.match(io.log[0][1], /- a \(done\)[\s\S]*- b \(done\)/);
  const old = await finished(); for (const k of ["round", "rounds", "later", "inbox"]) delete old[k];
  await say(old, { items: [{ kind: "idea", what: "z" }] }); assert.strictEqual(old.phase, "feedback");
});

test("a wish for a task that waits for a redo reaches its worker along with the fix", async () => {
  const io = fake({ brain: [pass, "note"] }), run = await approved([task("a")], io);
  Object.assign(run.tasks[0], { session: "s", fix: "write the file", tries: 1 }); run.inbox = ["blue"];
  await O.advance(run, fake({ brain: [{ items: [{ kind: "tweak", what: "blue", redo: ["a"] }] }] })); O.act(run, "apply"); await O.advance(run, io);
  assert.match(io.log[0][1], /write the file\n\nThe user also wants: blue/); assert.strictEqual(run.phase, "done");
});

test("the answer to a question reaches the reviewer, so it doesn't ask again", async () => {
  const io = fake({ brain: [{ verdict: "ask_user", reason: "Hero or nav?" }] }), run = await approved([task("a")], io); await O.advance(run, io);
  O.act(run, "retry", { note: "hero" }); const io2 = fake({ brain: [pass, "note"] }); await O.advance(run, io2);
  assert.match(io2.log[1][1], /THE USER ASKED FOR THIS CHANGE[^\n]*\nAsked: Hero or nav\?\nThe user answered: hero/); assert.strictEqual(run.phase, "done");
});
