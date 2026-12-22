// EdithOS front end: Auto routing. Picks the AI for a prompt from what is left on each plan and what the prompt is about.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope. No DOM use: tests load it in Node.
"use strict";

// Task first, plan second: an AI that fits the prompt wins while it has at least
// 20% left. "Fits" is Jev's judgment when there is one ("routeTasks" in providers.json), else its "routeHints"
// keywords; Jev also sizes the model ("routeModels": easy, mid, hard). Otherwise, and between equals, the most "% left" wins (the lowest limit row counts; 50 when its tool
// can't say). An AI with 5% or less left is only picked when nothing else is installed.
function pickRoute(list, limits, text, judged) {
  const task = judged && judged.task && judged.task.choice;
  const n = judged && judged.hard ? judged.hard.noul : null;
  const level = n == null ? "" : n > 0.7 ? "hard" : n < 0.3 ? "easy" : "mid";
  let best = null;
  for (const p of list.filter((x) => x.installed)) {
    const rows = (limits[p.id] && limits[p.id].rows) || [];
    const left = rows.length ? Math.max(0, Math.min(...rows.map((r) => r.percent))) : null;
    let hint = false;
    if (task) hint = (p.routeTasks || []).includes(task);
    else try { hint = !!p.routeHints && new RegExp(p.routeHints, "i").test(text); } catch {}
    const pct = left == null ? 50 : left;
    const score = pct + (hint && pct >= 20 ? 100 : 0) - (pct <= 5 ? 1000 : 0);
    if (!best || score > best.score) best = { p, score, left, hint };
  }
  if (!best) return null;
  const why = [best.left == null ? "plan left unknown" : `${best.left}% of plan left`, best.hint ? "fits the prompt" : "", task ? `${level ? level + " " : ""}${task} task (Jev)` : ""].filter(Boolean).join(", ");
  return { p: best.p, why, model: (best.p.routeModels || {})[level] || "" };
}

if (typeof module === "object") module.exports = { pickRoute };
