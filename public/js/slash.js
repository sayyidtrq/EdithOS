// EdithOS front end: Slash commands.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";

// ---------- slash commands ----------

const COMMANDS = [
  { c: "/ai", a: "name", d: "Switch AI", arg: true },
  { c: "/model", a: "name", d: "Pick a model for this AI", arg: true },
  { c: "/effort", a: "level", d: "How hard this AI thinks", arg: true },
  { c: "/folder", a: "path", d: "Set the folder this chat works in", arg: true },
  { c: "/diff", a: "PR link or branch", d: "Review a pull request, or this folder's changes against a branch (empty: not committed yet)", arg: true },
  { c: "/new", d: "Start a new chat" },
  { c: "/side", d: "Open or close the side chat (Ctrl+\\)" },
  { c: "/team", a: "prompt", d: "Ask several AIs at once, in one page", arg: true },
  { c: "/sessions", d: "Open a session you already have" },
  { c: "/usage", d: "Usage and plan limits" },
  { c: "/skills", a: "filter", d: "Skills and commands you can run", arg: true },
  { c: "/remember", a: "fact", d: "Save something every AI should know", arg: true },
  { c: "/memory", d: "What every AI knows about you" },
  { c: "/google", d: "Gmail, Calendar and Drive for Gemini" },
  { c: "/templates", d: "Saved prompts" },
  { c: "/help", d: "Show all commands" },
];

const input = $("#chatInput");
const slashBox = $("#slash");
let slashItems = [], slashIndex = 0;

function skillsProvider() { return providers.find((p) => p.canListSkills && p.installed); }

function loadSkills() {
  const p = skillsProvider();
  if (!p || skills.loaded) return Promise.resolve();
  if (!skills.loading) {
    skills.loading = api(`/api/skills?provider=${p.id}`).then((r) => {
      skills.loading = null;
      if (r.ok) Object.assign(skills, { list: r.skills || [], commands: r.commands || [], loaded: true, provider: p.id });
      else toast(r.error || "Couldn't load skills");
      renderSlash();
    });
  }
  return skills.loading;
}

function skillOptions(filter, limit) {
  const p = byId[skills.provider];
  const f = filter.toLowerCase();
  const names = [...new Set([...skills.list, ...skills.commands])].filter((s) => s.toLowerCase().includes(f));
  return names.slice(0, limit).map((s) => ({
    group: `${p.name} skills and commands`, c: "/" + s, d: skills.list.includes(s) ? "Skill" : "Command",
    pick: () => { if (current !== p.id) { setCurrent(p.id); toast(`Switched to ${p.name}`); } input.value = `/${s} `; afterInput(); },
  }));
}

function buildSlash(v) {
  if (!v.startsWith("/") || v.includes("\n")) return [];
  const sp = v.indexOf(" ");
  const cmd = (sp < 0 ? v : v.slice(0, sp)).toLowerCase();
  const arg = sp < 0 ? "" : v.slice(sp + 1);
  const p = byId[current];
  if (sp < 0) {
    const local = COMMANDS.filter((c) => c.c.startsWith(cmd)).map((c) => ({
      group: "Commands", c: c.c, a: c.a, d: c.d,
      pick: () => { if (c.arg) { input.value = c.c + " "; afterInput(); if (c.c === "/skills") loadSkills(); } else { input.value = ""; afterInput(); runCommand(c.c, ""); } },
    }));
    if (cmd.length > 1 && skills.loaded) local.push(...skillOptions(cmd.slice(1), 8));
    return local;
  }
  if (cmd === "/ai") {
    return providers.filter((x) => (x.id + " " + x.name).toLowerCase().includes(arg.toLowerCase())).map((x) => ({
      group: "Switch AI", c: x.name, d: x.goodFor || "", pick: () => { input.value = ""; afterInput(); setCurrent(x.id); toast(`Switched to ${x.name}`); },
    }));
  }
  if (cmd === "/model" && p) {
    const f = arg.trim().toLowerCase();
    const items = p.models.filter((m) => (m.id + " " + m.label).toLowerCase().includes(f)).map((m) => ({
      group: `${p.name} models`, c: m.label, a: m.id, d: m.id === modelOf(p, activeChat) ? "In use" : "",
      pick: () => { input.value = ""; afterInput(); setModel(p, m.id, activeChat); toast(`${p.name}: ${m.label}`); },
    }));
    if (f && /^[\w.:\-\/]+$/.test(arg.trim()) && !p.models.some((m) => m.id === arg.trim())) {
      items.push({ group: `${p.name} models`, c: `Use "${arg.trim()}"`, d: "Any model name the tool accepts", pick: () => { input.value = ""; afterInput(); setModel(p, arg.trim(), activeChat); toast(`${p.name}: ${arg.trim()}`); } });
    }
    return items;
  }
  if (cmd === "/effort" && p) {
    if (!(p.efforts || []).length) return [{ group: "Effort", c: `${p.name} has no effort setting here`, d: "", pick: () => {} }];
    return ["", ...p.efforts].filter((e) => (e || "default").includes(arg.trim().toLowerCase())).map((e) => ({
      group: `${p.name} effort`, c: e ? cap(e) : "Default", d: e === effortOf(p) ? "In use" : e ? "" : "The tool's own setting",
      pick: () => { input.value = ""; afterInput(); setEffort(p, e); toast(`${p.name}: ${e ? cap(e) : "default"} effort`); },
    }));
  }
  if (cmd === "/folder") {
    const f = arg.trim();
    const items = [{ group: "Folder", c: "Empty temp folder", d: activeChat.cwd ? "" : "In use", pick: () => { input.value = ""; afterInput(); setFolder(activeChat, ""); } }];
    for (const r of recentFolders.filter((x) => x.toLowerCase().includes(f.toLowerCase()))) {
      items.push({ group: "Recent folders", c: baseName(r), a: r, d: r === activeChat.cwd ? "In use" : "", pick: () => { input.value = ""; afterInput(); setFolder(activeChat, r); } });
    }
    if (f) items.unshift({ group: "Folder", c: `Use "${f}"`, d: "Press Enter", pick: async () => { const err = await setFolder(activeChat, f); if (err) toast(err); else { input.value = ""; afterInput(); } } });
    return items;
  }
  if (cmd === "/skills") {
    if (!skillsProvider()) return [{ group: "Skills", c: "No AI here can list skills", d: "", pick: () => {} }];
    if (!skills.loaded) { loadSkills(); return [{ group: "Skills", c: "Loading skills", d: "First time takes a few seconds", pick: () => {} }]; }
    const opts = skillOptions(arg.trim(), 60);
    return opts.length ? opts : [{ group: "Skills", c: "No match", d: "", pick: () => {} }];
  }
  return [];
}

function renderSlash() {
  slashItems = buildSlash(input.value);
  if (!slashItems.length) { slashBox.hidden = true; return; }
  slashIndex = Math.min(slashIndex, slashItems.length - 1);
  slashBox.innerHTML = "";
  let group = null;
  slashItems.forEach((it, i) => {
    if (it.group !== group) { group = it.group; slashBox.insertAdjacentHTML("beforeend", `<div class="grp">${esc(group)}</div>`); }
    const o = document.createElement("div");
    o.className = "opt" + (i === slashIndex ? " on" : "");
    o.setAttribute("role", "option");
    o.innerHTML = `<span class="c">${esc(it.c)}</span>${it.a ? `<span class="a">${esc(it.a)}</span>` : ""}<span class="d">${esc(it.d || "")}</span>`;
    o.onmousedown = (e) => { e.preventDefault(); it.pick(); };
    o.onmousemove = () => { if (slashIndex !== i) { slashIndex = i; $$(".opt", slashBox).forEach((x, j) => x.classList.toggle("on", j === i)); } };
    slashBox.appendChild(o);
  });
  slashBox.hidden = false;
  const on = $(".opt.on", slashBox); if (on) on.scrollIntoView({ block: "nearest" });
}

function afterInput() { autoGrow(input); slashIndex = 0; renderSlash(); input.focus(); }

// Runs a local command. Returns false for anything else, which then goes to the AI as a normal message
// (so a tool's own commands and skills, like /review in Claude, still work).
function runCommand(cmd, arg) {
  switch (cmd) {
    case "/ai": {
      const p = providers.find((x) => x.id === arg.toLowerCase() || x.name.toLowerCase() === arg.toLowerCase());
      if (p) { setCurrent(p.id); toast(`Switched to ${p.name}`); } else { input.value = "/ai "; afterInput(); }
      return true;
    }
    case "/model": {
      const p = byId[current];
      if (arg && p && /^[\w.:\-\/]+$/.test(arg)) { setModel(p, arg, activeChat); toast(`${p.name}: ${modelLabel(p, arg)}`); }
      else { input.value = "/model "; afterInput(); }
      return true;
    }
    case "/effort": {
      const p = byId[current];
      const e = arg.toLowerCase() === "default" ? "" : arg.toLowerCase();
      if (p && (e === "" ? arg : (p.efforts || []).includes(e))) { setEffort(p, e); toast(`${p.name}: ${e ? cap(e) : "default"} effort`); }
      else { input.value = "/effort "; afterInput(); }
      return true;
    }
    case "/folder": if (arg) setFolder(activeChat, arg).then((e) => e && toast(e)); else openFolderDialog(); return true;
    case "/diff": reviewDiff(arg.trim()); return true;
    case "/new": newChat(); return true;
    case "/side": if (SIDE) window.parent.postMessage({ type: "close-side" }, location.origin); else toggleSide(); return true;
    case "/team": case "/compare": showView("team"); $("#cmpInput").value = arg; if (arg) $("#cmpForm").requestSubmit(); else $("#cmpInput").focus(); return true;
    case "/sessions": $("#sessFolder").value = activeChat.cwd || ""; showView("sessions"); return true;
    case "/usage": showView("usage"); return true;
    case "/skills": input.value = "/skills " + arg; afterInput(); loadSkills(); return true;
    case "/help": input.value = "/"; afterInput(); return true;
    case "/templates": templateMenu($("#tplBtn")); return true;
    case "/memory": showView("memory"); return true;
    case "/google": showView("google"); return true;
    case "/remember":
      if (!arg) { input.value = "/remember "; afterInput(); return true; }
      post("/api/memory/save", { content: arg, category: "other" }).then((r) => toast(r.ok ? "Saved to memory" : r.error || "Couldn't save"));
      return true;
  }
  return false;
}

input.addEventListener("input", () => { autoGrow(input); slashIndex = 0; renderSlash(); });
input.addEventListener("blur", () => setTimeout(() => (slashBox.hidden = true), 120));
input.addEventListener("focus", renderSlash);
input.addEventListener("keydown", (e) => {
  const open = !slashBox.hidden && slashItems.length;
  if (open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
    e.preventDefault();
    slashIndex = (slashIndex + (e.key === "ArrowDown" ? 1 : -1) + slashItems.length) % slashItems.length;
    renderSlash(); return;
  }
  if (open && e.key === "Escape") { e.preventDefault(); slashBox.hidden = true; return; }
  if (open && e.key === "Tab") { e.preventDefault(); slashItems[slashIndex].pick(); return; }
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    const v = input.value.trim();
    const [cmd, ...rest] = v.split(/\s+/);
    const known = COMMANDS.some((c) => c.c === cmd.toLowerCase());
    // A typed command with its argument runs directly; otherwise Enter picks the highlighted option.
    if (open && !(known && rest.length && !["/model", "/effort", "/folder", "/ai", "/skills"].includes(cmd.toLowerCase()))) { slashItems[slashIndex].pick(); return; }
    $("#chatForm").requestSubmit();
  }
});

$("#chatForm").onsubmit = (e) => {
  e.preventDefault();
  let v = input.value;
  if (activeChat.pending) return;
  if (chatAtt.uploading) { toast("Wait for the files to finish uploading"); return; }
  if (!v.trim() && chatAtt.files.length) v = "Look at the attached files.";
  if (!v.trim()) return;
  const m = /^(\/\w+)(?:\s+([\s\S]*))?$/.exec(v.trim());
  if (m && COMMANDS.some((c) => c.c === m[1].toLowerCase())) {
    input.value = ""; autoGrow(input); slashBox.hidden = true;
    runCommand(m[1].toLowerCase(), (m[2] || "").trim());
    return;
  }
  // Gmail, Calendar or Drive asked of an AI that can't reach them: offer the one that can. Enter again sends anyway.
  if (GOOGLE_WORDS.test(v) && googleHinted !== v && googleHint(v)) { googleHinted = v; return; }
  googleHinted = "";
  input.value = ""; autoGrow(input); slashBox.hidden = true; drawChatPreview();
  if (editing === activeChat) { stopEdit(); rerun(activeChat, byId[current], v); return; }
  sendChat(v);
};

// /diff: attach a pull request's diff (or this folder's) with a review prompt, ready to send to any AI or to Auto.
async function reviewDiff(target) {
  toast("Getting the diff…");
  const r = await api("/api/diff?" + qs({ target, cwd: activeChat.cwd || "" }));
  if (!r.ok) { toast(r.error || "Couldn't get the diff"); return; }
  await chatAtt.add([new File([r.diff], r.name, { type: "text/plain" })]);
  input.value = `Review ${r.title}. The diff is attached.
Find bugs, security problems and missing tests, the most serious first, each with its file and line. Skip style nits.
For each fix I should make, add one last line: [task: what to fix]`;
  autoGrow(input); input.focus();
}
