// Verify loop: after an answer changed files, run the Space's check command; if it fails, hand the output
// back to the same AI and check again. server.js passes in how to run the check and how to ask for a fix.
"use strict";
const { exec } = require("child_process");

const MAX_FIXES = 2;

// Runs the command in the folder. Its output (the end of it) is what the AI gets to see.
function runCheck(command, cwd, { timeout = 600000, signal } = {}) {
  return new Promise((resolve) => {
    exec(command, { cwd, timeout, signal, windowsHide: true, maxBuffer: 10e6, encoding: "utf8" }, (e, out, err) => {
      const output = `${out}${err}`.trim().slice(-6000);
      resolve({ ok: !e, output: output || (e ? e.message : "") });
    });
  });
}

const fixPrompt = (command, output) => `The check \`${command}\` failed after your changes. Fix the cause in the project's files (don't weaken or delete the check), then say briefly what you fixed.\n\nOutput:\n${output}`;

const sum = (a, b) => (a || b ? { in: ((a && a.in) || 0) + ((b && b.in) || 0), out: ((a && a.out) || 0) + ((b && b.out) || 0) } : a);

// first: the answer so far. check() runs the command; fix(prompt, soFar) asks the AI again.
// Returns the answer with any fix rounds added, and check: { command, ok, fixes, output? }.
async function verify({ first, command, check, fix, onStep = () => {}, max = MAX_FIXES }) {
  let out = first;
  for (let fixes = 0; ; fixes++) {
    onStep({ kind: "info", text: `Running the check: ${command}` });
    const r = await check();
    if (r.ok) return { ...out, check: { command, ok: true, fixes } };
    const failed = { ...out, check: { command, ok: false, fixes, output: r.output.slice(-2000) } };
    if (fixes >= max) return failed;
    onStep({ kind: "warn", text: `The check failed. Sending the output back (try ${fixes + 1} of ${max})` });
    const next = await fix(fixPrompt(command, r.output), out);
    if (next.stopped || !next.ok) return { ...failed, ms: out.ms + (next.ms || 0) };
    out = { ...out, text: `${out.text}\n\n---\n**The check failed, so it fixed this:**\n\n${next.text}`, ms: out.ms + next.ms, usage: sum(out.usage, next.usage), session: next.session || out.session };
  }
}

module.exports = { verify, runCheck, fixPrompt, MAX_FIXES };
