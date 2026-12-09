// EdithOS front end: Sessions page and Usage page.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";

// ---------- sessions ----------

let sessProvider = store.get("sessProvider", null);

function renderSessTabs() {
  const box = $("#sessTabs"); box.innerHTML = "";
  const list = providers.filter((p) => p.canListSessions);
  if (!byId[sessProvider] || !byId[sessProvider].canListSessions) sessProvider = (list[0] || {}).id;
  for (const p of list) {
    const b = document.createElement("button"); b.type = "button";
    b.className = p.id === sessProvider ? "on" : ""; b.setAttribute("role", "tab");
    b.append(logo(p), Object.assign(document.createElement("span"), { textContent: p.name }));
    b.onclick = () => { sessProvider = p.id; store.set("sessProvider", p.id); loadSessions(); };
    box.appendChild(b);
  }
}

let sessReq = 0;
async function loadSessions() {
  renderSessTabs();
  const p = byId[sessProvider];
  const list = $("#sessList"), note = $("#sessNote");
  list.innerHTML = "";
  if (!p) { note.textContent = "None of your AIs can list sessions"; return; }
  note.textContent = `Looking for ${p.name} sessions`;
  const folder = $("#sessFolder").value.trim();
  const req = ++sessReq;
  const r = await api(`/api/sessions?provider=${p.id}&cwd=${encodeURIComponent(folder)}`);
  if (req !== sessReq) return;
  if (!r.ok) { note.textContent = r.error; return; }
  const where = r.scope === "folder" ? `in ${r.folder}` : "on this computer, from every folder";
  note.textContent = r.sessions.length ? `${r.sessions.length} ${p.name} sessions ${where}` : `No ${p.name} sessions ${where}`;
  const isTemp = /ai-orchestrator-workdir$/.test(r.folder || "");
  for (const s of r.sessions) {
    const li = document.createElement("li");
    li.innerHTML = `<div class="tt"><div>${esc(s.title)}</div><div class="mono">${esc(s.updated ? ago(s.updated) : "")} · ${esc(shortId(s.id))}</div></div>`;
    const acts = document.createElement("div"); acts.className = "acts";
    if (p.resumeHint) {
      const t = document.createElement("button"); t.className = "icon-btn"; t.innerHTML = icon("terminal");
      t.title = "Copy the command to continue in a terminal"; t.setAttribute("aria-label", t.title);
      t.onclick = () => copyText(resumeCommand(p, s.id, r.scope === "folder" && !isTemp ? r.folder : ""), "Terminal command copied");
      acts.append(t);
    }
    if (p.canResume) {
      const b = document.createElement("button"); b.className = "btn"; b.textContent = "Continue here";
      b.onclick = async () => {
        const cwd = isTemp ? "" : r.folder;
        const title = s.title.slice(0, 60);
        const chat = { ...draft(), title, cwd };
        const where = `${p.name} command line tool (${p.command})`;
        let msgs = [];
        if (p.canLoadHistory) {
          b.disabled = true; b.textContent = "Loading";
          const h = await api(`/api/history?provider=${p.id}&session=${encodeURIComponent(s.id)}&cwd=${encodeURIComponent(cwd)}`);
          if (h.ok) msgs = h.messages.map((m) => ({ ...m, provider: p.id, fromSession: true }));
        }
        chat.messages = msgs.length
          ? [{ role: "note", content: `Last ${msgs.length} messages of the ${where} session "${title}"` }, ...msgs, { role: "note", content: "New messages continue the same session" }]
          : [{ role: "note", content: `Continuing the ${where} session "${title}". Its earlier messages are kept by that tool, not shown here` }];
        chat.sessions[p.id] = { id: s.id, seen: chat.messages.length, name: title };
        chats.unshift(chat); activeChat = chat; saveChats();
        setCurrent(p.id); renderChatList(); showView("chat");
      };
      acts.append(b);
    }
    li.append(acts);
    list.appendChild(li);
  }
}
$("#sessFolderForm").onsubmit = (e) => { e.preventDefault(); loadSessions(); };

// ---------- usage ----------
// One stacked column per day (one segment per AI), a ranked list by AI, a table by model (also the chart's
// table view), the latest answers, and what's left on each plan. Compared with the period before.

const limitCache = {};
let usageDays = store.get("usageDays", 14);
let usageMetric = store.get("usageMetric", "answers");
let usageRows = [];

const METRICS = {
  answers: { title: "Answers per day", value: (r) => (r.ok ? 1 : 0), fmt: (v) => String(Math.round(v)) },
  tokens: { title: "Tokens per day", value: (r) => (r.in || 0) + (r.out || 0), fmt: (v) => num(Math.round(v)) },
  time: { title: "Time the AIs worked per day", value: (r) => (r.ok ? (r.ms || 0) / 60000 : 0), fmt: (v) => (v >= 10 ? Math.round(v) : v.toFixed(1)) + " min" },
};

function segPick(box, attr, value, onPick) {
  for (const b of $$("button", box)) {
    const on = b.dataset[attr] === String(value);
    b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on));
    b.onclick = () => onPick(b.dataset[attr]);
  }
}

const dayStart = (offset = 0) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - offset); return d; };
function dayKey(t) { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; }

async function loadUsage() {
  segPick($("#usageDays"), "days", usageDays, (v) => { usageDays = Number(v); store.set("usageDays", usageDays); loadUsage(); });
  segPick($("#usageMetric"), "metric", usageMetric, (v) => { usageMetric = v; store.set("usageMetric", v); renderUsage(); });
  const r = await api("/api/usage?days=" + usageDays * 2); // twice the period, for "vs the period before"
  usageRows = r.ok ? r.rows : [];
  renderUsage();
  renderLimits(false);
}

function renderUsage() {
  const cut = dayStart(usageDays - 1).getTime(), before = dayStart(usageDays * 2 - 1).getTime();
  const now = usageRows.filter((r) => r.t >= cut), prev = usageRows.filter((r) => r.t >= before && r.t < cut);
  segPick($("#usageMetric"), "metric", usageMetric, (v) => { usageMetric = v; store.set("usageMetric", v); renderUsage(); });
  renderStats(now, prev); renderChart(now); renderByAi(now); renderModelTable(now); renderRecent(now);
}

function summary(rows) {
  const ok = rows.filter((r) => r.ok);
  return {
    n: ok.length, all: rows.length,
    avg: ok.length ? ok.reduce((a, r) => a + (r.ms || 0), 0) / ok.length : 0,
    tin: rows.reduce((a, r) => a + (r.in || 0), 0), tout: rows.reduce((a, r) => a + (r.out || 0), 0),
    cmp: ok.filter((r) => r.kind === "compare").length,
  };
}

// "+12 vs the 14 days before". Neutral ink: more answers isn't good or bad by itself.
function delta(cur, old, { fmt = (v) => String(v), lowerIsBetter = false, pct = false } = {}) {
  if (!old) return cur ? `New in this period` : "";
  const d = cur - old;
  if (Math.abs(d) < 1e-9) return `Same as the ${usageDays} days before`;
  const text = pct ? `${d > 0 ? "+" : ""}${Math.round((d / old) * 100)}%` : `${d > 0 ? "+" : "−"}${fmt(Math.abs(d))}`;
  const good = lowerIsBetter ? d < 0 : null;
  return `<span class="${good === true ? "up-good" : good === false ? "up-bad" : ""}">${text}</span> vs the ${usageDays} days before`;
}

function renderStats(now, prev) {
  const a = summary(now), b = summary(prev);
  const rate = (s) => (s.all ? (s.n / s.all) * 100 : 0);
  const stat = (l, v, s) => `<div class="stat"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s || "&nbsp;"}</div></div>`;
  $("#usageStats").innerHTML =
    stat("Answers", a.n.toLocaleString("en-US"), delta(a.n, b.n, { pct: true }) || (a.cmp ? `${a.cmp} in Compare` : "")) +
    stat("Average answer time", a.n ? secs(a.avg) : "–", a.n && b.n ? delta(a.avg / 1000, b.avg / 1000, { fmt: (v) => v.toFixed(1) + "s", lowerIsBetter: true }) : "From send to full answer") +
    stat("Tokens", num(a.tin + a.tout), `${num(a.tin)} in · ${num(a.tout)} out`) +
    stat("Answered without error", a.all ? `${Math.round(rate(a))}%` : "–", a.all ? `${(a.all - a.n).toLocaleString("en-US")} failed of ${a.all.toLocaleString("en-US")}` : "");
}

function niceStep(max) {
  const raw = max / 4, pow = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) || pow * 10;
}

function renderChart(rows) {
  const M = METRICS[usageMetric], box = $("#usageChart"), days = usageDays;
  $("#chartTitle").textContent = M.title;
  const order = providers.map((p) => p.id).filter((id) => rows.some((r) => r.provider === id)); // fixed order, never by rank
  $("#chartLegend").innerHTML = order.length > 1 ? order.map((id) => `<span><i style="--pc:${esc(byId[id].color)}"></i>${esc(byId[id].name)}</span>`).join("") : "";
  if (!rows.length) { box.innerHTML = `<div class="empty-state">No answers in the last ${days} days. Ask something in Chat or Compare and it shows up here</div>`; return; }
  const dates = Array.from({ length: days }, (_, i) => dayStart(days - 1 - i));
  const keys = dates.map((d) => dayKey(d));
  const vals = dates.map(() => ({}));
  for (const r of rows) { const i = keys.indexOf(dayKey(r.t)); if (i >= 0) vals[i][r.provider] = (vals[i][r.provider] || 0) + M.value(r); }
  const totals = vals.map((v) => Object.values(v).reduce((a, b) => a + b, 0));
  const step = niceStep(Math.max(...totals, 1)), top = Math.ceil(Math.max(...totals, 1) / step) * step;
  const W = 760, H = 260, L = 48, B = 24, T = 8, R = 4;
  const cw = (W - L - R) / days, bw = Math.max(2, Math.min(24, cw * 0.62));
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const tick = (v) => (usageMetric === "tokens" ? num(v) : usageMetric === "time" ? (v ? v + "m" : "0") : String(v));
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(M.title)}. The table By model has the numbers">`;
  for (let v = 0; v <= top + 1e-9; v += step) svg += `<line class="grid${v ? "" : " base"}" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${tick(+v.toFixed(2))}</text>`;
  const every = Math.ceil(days / 10);
  vals.forEach((v, i) => {
    const x = L + cw * i + (cw - bw) / 2;
    const segs = order.filter((id) => v[id] > 0);
    let acc = 0;
    svg += `<g class="col" data-i="${i}">`;
    segs.forEach((id, k) => {
      const y0 = y(acc), y1 = y(acc + v[id]); acc += v[id];
      const topSeg = k === segs.length - 1;
      const h = Math.max(1, y0 - y1 - (k ? 2 : 0)); // 2px surface gap between segments
      const yy = y0 - (k ? 2 : 0) - h, r = topSeg ? Math.min(4, h, bw / 2) : 0;
      // rounded data end on top, square at the baseline
      svg += `<path fill="${esc(byId[id].color)}" d="M${x},${yy + h} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + bw - r} Q${x + bw},${yy} ${x + bw},${yy + r} V${yy + h} Z"/>`;
    });
    svg += `<rect class="hit" x="${L + cw * i}" y="${T}" width="${cw}" height="${H - T - B}"/></g>`;
    const last = i === days - 1;
    if (last || (days - 1 - i) % every === 0) {
      const d = dates[i];
      const label = last ? "Today" : d.getDate() === 1 || i === 0 || days > 30 ? d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : String(d.getDate());
      svg += `<text class="axis${last ? " today" : ""}" x="${L + cw * i + cw / 2}" y="${H - 6}" text-anchor="middle">${label}</text>`;
    }
  });
  box.innerHTML = svg + `</svg><div class="tip" hidden></div>`;
  // Hover a day: dim the others and show each AI's value.
  const tip = $(".tip", box), svgEl = $("svg", box);
  svgEl.onpointermove = (e) => {
    const g = e.target.closest(".col"); if (!g) return;
    const i = Number(g.dataset.i);
    $$(".col", svgEl).forEach((c) => c.classList.toggle("dim", c !== g));
    const d = dates[i].toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
    tip.innerHTML = `<div class="th">${d}</div>` + (order.map((id) => `<div class="tr"><i style="--pc:${esc(byId[id].color)}"></i><span>${esc(byId[id].name)}</span><b>${M.fmt(vals[i][id] || 0)}</b></div>`).join("")) +
      (order.length > 1 ? `<div class="tr total"><span>Total</span><b>${M.fmt(totals[i])}</b></div>` : "");
    tip.hidden = false;
    const rb = box.getBoundingClientRect(), gb = g.getBoundingClientRect();
    const left = gb.left - rb.left + gb.width / 2, w = tip.offsetWidth;
    tip.style.left = Math.min(Math.max(left - w / 2, 0), rb.width - w) + "px";
  };
  svgEl.onpointerleave = () => { tip.hidden = true; $$(".col", svgEl).forEach((c) => c.classList.remove("dim")); };
}

function renderByAi(rows) {
  const ul = $("#usageByAi"); ul.innerHTML = "";
  const stats = providers.map((p) => {
    const mine = rows.filter((r) => r.provider === p.id), ok = mine.filter((r) => r.ok);
    return { p, n: ok.length, fail: mine.length - ok.length, avg: ok.length ? ok.reduce((a, r) => a + r.ms, 0) / ok.length : 0, tok: mine.reduce((a, r) => a + (r.in || 0) + (r.out || 0), 0) };
  }).sort((a, b) => b.n - a.n);
  const total = stats.reduce((a, s) => a + s.n, 0) || 1;
  for (const s of stats) {
    const li = document.createElement("li");
    const r1 = document.createElement("div"); r1.className = "r1";
    r1.append(logo(s.p));
    r1.insertAdjacentHTML("beforeend", `<span class="n">${esc(s.p.name)}</span><span class="mono">${s.n}</span><span class="share">${Math.round((s.n / total) * 100)}%</span>`);
    li.append(r1);
    li.insertAdjacentHTML("beforeend", `<div class="barwrap"><i style="width:${(s.n / total) * 100}%;--pc:${esc(s.p.color)}"></i></div>
      <div class="r3">${s.n ? `${secs(s.avg)} average · ${num(s.tok)} tokens` : "No answers in this period"}${s.fail ? ` · ${s.fail} failed` : ""}</div>`);
    ul.appendChild(li);
  }
}

function renderModelTable(rows) {
  const groups = new Map();
  for (const r of rows) {
    const k = r.provider + "|" + (r.model || "");
    const g = groups.get(k) || { p: byId[r.provider], model: r.model || "", n: 0, fail: 0, ms: 0, tok: 0 };
    if (r.ok) { g.n++; g.ms += r.ms || 0; } else g.fail++;
    g.tok += (r.in || 0) + (r.out || 0);
    groups.set(k, g);
  }
  const list = [...groups.values()].filter((g) => g.p).sort((a, b) => b.n - a.n || b.fail - a.fail);
  const t = $("#usageModels");
  if (!list.length) { t.innerHTML = `<tbody><tr><td class="muted">Nothing in this period</td></tr></tbody>`; return; }
  t.innerHTML = `<thead><tr><th>Model</th><th class="num">Answers</th><th class="num">Average</th><th class="num">Tokens</th><th class="num">Failed</th></tr></thead><tbody>` +
    list.map((g) => `<tr><td><span class="mdl"><i style="--pc:${esc(g.p.color)}"></i>${esc(g.p.name)} <span class="muted">${esc(modelLabel(g.p, g.model))}</span></span></td>
      <td class="num">${g.n}</td><td class="num">${g.n ? secs(g.ms / g.n) : "–"}</td><td class="num">${num(g.tok)}</td><td class="num${g.fail ? " bad" : ""}">${g.fail || "–"}</td></tr>`).join("") + "</tbody>";
}

function renderRecent(rows) {
  const ul = $("#usageRecent"); ul.innerHTML = "";
  const last = rows.slice(-8).reverse();
  if (!last.length) { ul.innerHTML = `<li class="muted">Nothing in this period</li>`; return; }
  for (const r of last) {
    const p = byId[r.provider]; if (!p) continue;
    const li = document.createElement("li");
    li.append(logo(p));
    li.insertAdjacentHTML("beforeend", `<span class="n">${esc(modelLabel(p, r.model))}${r.kind === "compare" ? ` <span class="tag">Compare</span>` : ""}${r.ok ? "" : ` <span class="tag bad">Failed</span>`}</span>
      <span class="mono muted">${r.ms ? secs(r.ms) : ""}</span><span class="mono muted">${r.in != null ? num((r.in || 0) + (r.out || 0)) : ""}</span><span class="when">${ago(r.t)}</span>`);
    ul.appendChild(li);
  }
}

async function renderLimits(fresh) {
  const box = $("#limits"); box.innerHTML = "";
  for (const p of providers) {
    const card = document.createElement("div"); card.className = "card limit";
    const head = document.createElement("div"); head.className = "card-head";
    head.append(logo(p, "md"), Object.assign(document.createElement("span"), { textContent: p.name }));
    const body = document.createElement("div");
    card.append(head, body);
    box.appendChild(card);
    if (!p.canShowLimits) { body.innerHTML = `<div class="none">${esc(p.name)}'s tool can't show its limits. Check your plan on the ${esc(p.company || p.name)} website</div>`; continue; }
    const rf = document.createElement("button"); rf.className = "icon-btn"; rf.innerHTML = icon("refresh");
    rf.title = "Check again"; rf.setAttribute("aria-label", "Check again");
    rf.onclick = () => showLimit(p, body, true);
    head.append(rf);
    showLimit(p, body, fresh);
  }
}

async function showLimit(p, body, fresh) {
  const c = limitCache[p.id];
  let r = c && !fresh && Date.now() - c.at < 5 * 60 * 1000 ? c : null;
  if (!r) {
    body.innerHTML = `<div class="running" style="padding:0">${liveLight(p, Date.now())}<span class="muted">Asking ${esc(p.name)}</span></div>`;
    tick();
    r = await api("/api/limits?provider=" + p.id);
    if (r.ok) { limitCache[p.id] = { ...r, at: Date.now() }; renderLimitWarn(); }
  }
  if (!r.ok) { body.innerHTML = `<div class="err-text">${esc(r.error || "Couldn't check")}</div>`; return; }
  if (r.rows && r.rows.length) {
    // The fill is what's left; it turns red under 20%.
    body.innerHTML = r.rows.map((m) => {
      const left = Math.max(0, Math.min(100, m.percent));
      const reset = until(m.resets) || (m.resets ? `Resets ${m.resets.replace(/\s*\([^)]*\)\s*$/, "")}` : "No reset time given");
      return `<div class="meter${left < 20 ? " low" : ""}" role="meter" aria-valuenow="${left}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(m.label)}: ${left}% left">
        <div class="r1"><span>${esc(m.label)}</span><span class="mono">${left}% left</span></div>
        <div class="track"><i style="width:${left}%"></i></div>
        <div class="r3">${esc(reset)}</div></div>`;
    }).join("") + (r.notes ? `<details class="notes"><summary>What uses this limit</summary><pre>${esc(r.notes)}</pre></details>` : "");
  } else {
    body.innerHTML = `<pre>${esc(r.text || "No usage information")}</pre>`;
  }
}
