// Jev (TypeSafe's decision model) judges a prompt for Auto: what kind of work it is and how hard.
// It only judges; route.js decides. Off unless TYPESAFE_API_KEY is set. The prompt is sent to TypeSafe.
"use strict";

const URL_ = "https://api.typesafe.ai/v1/systemone";
const MODEL = "jev-1.16.0";

// All question wording is here, so it can be read and changed in one place.
const QUESTIONS = {
  task: {
    type: "choice",
    instructions: "What kind of work does `prompt` ask for?",
    criteria: {
      code: "Writing, fixing, testing or running code, scripts, terminals or servers, including finding out why code, tests or a build fail",
      google: "Reading or changing the user's own email, calendar or Google Drive files",
      thinking: "Explaining, planning, designing, reviewing or writing text",
      chat: "A greeting, small talk, or a short everyday question",
    },
  },
  hard: {
    type: "noul",
    instructions: "Does answering `prompt` well take careful multi-step work?",
    criteria: {
      true: "Several steps, design trade-offs, finding an unknown cause, or a long piece of work",
      false: "A quick fact, a small change, a greeting or a simple lookup",
    },
  },
};

// The raw answers, or null when there is no key, the call fails or it takes too long.
async function judge(prompt, { key = process.env.TYPESAFE_API_KEY, timeout = 4000, fetchFn = fetch } = {}) {
  const text = String(prompt || "").trim().slice(0, 4000);
  if (!key || !text) return null;
  try {
    const res = await fetchFn(URL_, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: MODEL, state: { prompt: text }, questions: QUESTIONS }),
      signal: AbortSignal.timeout(timeout),
    });
    if (!res.ok) { console.error("Jev: HTTP " + res.status); return null; }
    return await res.json();
  } catch (e) { console.error("Jev: " + e.message); return null; }
}

module.exports = { judge, QUESTIONS, MODEL };
