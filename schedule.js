// EdithOS schedules: prompts that run by themselves at a set time (a morning brief, a weekly review).
// This file only says when one is due; server.js runs it. Kept in data/schedules.json.
"use strict";

const DAYS = { daily: [0, 1, 2, 3, 4, 5, 6], weekdays: [1, 2, 3, 4, 5], weekends: [0, 6] };

// Today's run time in ms, or 0 when today isn't one of its days.
function slotOf(s, now) {
  if (!(DAYS[s.days] || DAYS.daily).includes(now.getDay())) return 0;
  const [h, m] = String(s.time).split(":").map(Number);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m).getTime();
}

// Due when today's time has passed and it hasn't run since. A computer that was off or asleep at that time
// runs it once when the app is back, the same day.
function isDue(s, now = new Date()) {
  const slot = slotOf(s, now);
  return !!(s.on && slot && now.getTime() >= slot && (Number(s.lastRun) || 0) < slot);
}

module.exports = { DAYS, isDue };
