// EdithOS front end: Spaces. A Space is a preset for new chats: instructions sent with every prompt, memory tags,
// AI and model, folder, access and a starting template. Kept in data/spaces.json by the server.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";

let spaces = [];
const spaceOf = (c) => (c && c.space ? spaces.find((s) => s.id === c.space) : null);

async function loadSpaces() {
  const r = await api("/api/spaces");
  if (r.ok) spaces = r.spaces;
  renderSpaces(); renderSpaceChip();
}
async function saveSpaces() {
  const r = await post("/api/spaces", { spaces });
  if (!r.ok) { toast(r.error || "Couldn't save the Spaces"); return false; }
  spaces = r.spaces; renderSpaces(); renderSpaceChip();
  return true;
}

// Each Space is a dropdown of its chats. Which ones are open is remembered.
const openSpaces = new Set(store.get("openSpaces", []));
function toggleSpace(id, open = !openSpaces.has(id)) {
  if (open) openSpaces.add(id); else openSpaces.delete(id);
  store.set("openSpaces", [...openSpaces]);
  renderSpaces();
}

function renderSpaces() {
  const ul = $("#spaceList"); if (!ul) return;
  ul.innerHTML = "";
  for (const s of spaces) {
    const mine = chats.filter((c) => c.space === s.id), open = openSpaces.has(s.id);
    const li = document.createElement("li");
    li.className = "space-row" + (open ? " open" : "");
    li.innerHTML = `<span class="space-dot">${esc(s.name[0] || "?")}</span><span class="t">${esc(s.name)}</span>`;
    // A closed Space still says that one of its chats is answering or has a new answer.
    if (!open && mine.some((c) => c.pending || busyElsewhere.has(c.id) || c.unread)) li.insertAdjacentHTML("beforeend", `<span class="unread" title="New in this Space"></span>`);
    li.insertAdjacentHTML("beforeend", `<span class="chev">${icon("chevron")}</span>`);
    li.title = `${open ? "Hide" : "Show"} the chats in ${s.name}`;
    li.tabIndex = 0; li.setAttribute("aria-expanded", String(open));
    li.onclick = () => toggleSpace(s.id);
    li.onkeydown = (e) => { if (e.target === li && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggleSpace(s.id); } };
    const btn = (name, label, run) => {
      const b = document.createElement("button"); b.className = "del"; b.innerHTML = icon(name);
      b.title = label; b.setAttribute("aria-label", label);
      b.onclick = (e) => { e.stopPropagation(); run(); };
      li.appendChild(b);
    };
    btn("plus", `New chat in ${s.name}`, () => { toggleSpace(s.id, true); startSpace(s); });
    btn("pencil", `Edit ${s.name}`, () => openSpaceDialog(s));
    ul.appendChild(li);
    if (!open) continue;
    const sub = document.createElement("ul"); sub.className = "space-chats";
    for (const c of [...mine.filter((c) => c.pinned), ...mine.filter((c) => !c.pinned)]) sub.appendChild(chatItem(c));
    if (!mine.length) sub.innerHTML = `<li class="empty">No chats yet</li>`;
    const wrap = document.createElement("li"); wrap.className = "space-group"; wrap.appendChild(sub);
    ul.appendChild(wrap);
  }
}

function renderSpaceChip() {
  const b = $("#spaceChip"), s = spaceOf(activeChat);
  b.hidden = !s; if (!s) return;
  b.innerHTML = `<span class="space-dot">${esc(s.name[0] || "?")}</span><span>${esc(s.name)}</span>`;
  b.title = `This chat is in the Space "${s.name}". Click to edit it`;
}
$("#spaceChip").onclick = () => { const s = spaceOf(activeChat); if (s) openSpaceDialog(s); };

// A new chat with the Space's settings, and its template in the message box.
function startSpace(s) {
  if (s.provider === "auto") setAuto(true);
  else if (byId[s.provider]) setCurrent(s.provider);
  activeChat = { ...draft(), space: s.id, cwd: s.cwd || "", ...(s.access ? { access: s.access } : {}), ...(s.model && byId[s.provider] ? { models: { [s.provider]: s.model } } : {}) };
  renderChatList(); renderChat(); showView("chat");
  if (SIDE) { store.set("activeChat", ""); renderSideChats(); }
  const t = $("#chatInput");
  if (s.template) { t.value = s.template; autoGrow(t); }
  t.focus();
}

// ---------- the Space dialog ----------
const sdlg = $("#spaceDlg");
let editing_space = null;
function fillSpaceModels(pid, chosen, sel = $("#spaceModel")) {
  sel.innerHTML = "";
  const p = byId[pid];
  sel.disabled = !p;
  sel.add(new Option(p ? "Its default model" : "Model: as the AI is set", ""));
  for (const m of (p ? p.models : []).filter((m) => m.id)) sel.add(new Option(m.label, m.id, false, m.id === chosen));
  if (chosen && p && !p.models.some((m) => m.id === chosen)) sel.add(new Option(chosen, chosen, false, true));
}
function openSpaceDialog(s = null) {
  editing_space = s;
  $("#spaceDlgTitle").textContent = s ? "Edit Space" : "New Space";
  $("#spaceName").value = s ? s.name : "";
  $("#spaceInstr").value = s ? s.instructions : "";
  $("#spaceTemplate").value = s ? s.template : "";
  $("#spaceTags").value = s ? s.memoryTags.join(", ") : "";
  $("#spaceFolder").value = s ? s.cwd : "";
  $("#spaceCheck").value = s ? s.check || "" : "";
  const ai = $("#spaceAi"); ai.innerHTML = "";
  ai.add(new Option("AI: whichever is picked", ""));
  ai.add(new Option("Auto", "auto"));
  for (const p of providers) ai.add(new Option(p.name, p.id));
  ai.value = s ? s.provider : "";
  fillSpaceModels(ai.value, s ? s.model : "");
  $("#spaceAccess").value = s ? s.access : "";
  $("#spaceErr").textContent = "";
  $("#spaceDelete").hidden = !s;
  sdlg.showModal(); $("#spaceName").focus();
}
$("#spaceAi").onchange = (e) => fillSpaceModels(e.target.value, "");
$("#spaceBrowse").onclick = async () => {
  const r = await post("/api/pick-folder", { start: $("#spaceFolder").value.trim() });
  if (!r.ok) $("#spaceErr").textContent = r.error; else if (r.path) $("#spaceFolder").value = r.path;
};
$("#spaceCancel").onclick = () => sdlg.close();
$("#spaceDelete").onclick = async () => {
  const s = editing_space;
  if (!s || !confirm(`Delete the Space "${s.name}"? Its chats stay, without the Space's instructions.`)) return;
  spaces = spaces.filter((x) => x !== s);
  if (await saveSpaces()) { sdlg.close(); toast(`Deleted ${s.name}`); }
};
$("#spaceForm").onsubmit = async (e) => {
  e.preventDefault();
  const name = $("#spaceName").value.trim();
  if (!name) { $("#spaceErr").textContent = "Give the Space a name"; return; }
  const folder = $("#spaceFolder").value.trim();
  if (folder) { const f = await api("/api/folder?path=" + encodeURIComponent(folder)); if (!f.ok) { $("#spaceErr").textContent = f.error; return; } }
  const s = {
    check: $("#spaceCheck").value.trim(),
    id: editing_space ? editing_space.id : "", name, instructions: $("#spaceInstr").value.trim(), template: $("#spaceTemplate").value,
    provider: $("#spaceAi").value, model: $("#spaceModel").value, cwd: folder, access: $("#spaceAccess").value,
    memoryTags: $("#spaceTags").value.split(",").map((t) => t.trim()).filter(Boolean),
  };
  spaces = editing_space ? spaces.map((x) => (x === editing_space ? s : x)) : [...spaces, s];
  if (await saveSpaces()) { sdlg.close(); toast(editing_space ? `Saved ${name}` : `Made the Space ${name}`); }
};
$("#spaceNew").onclick = () => openSpaceDialog();
