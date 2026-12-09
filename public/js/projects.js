// EdithOS front end: Projects: local folders, file tree, editor.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";

// ---------- projects: local folders ----------
// Files are read from and saved to the folder on disk, so the AI tools, your editor and this page
// all see the same files. The tree refreshes every few seconds while this page is open.

const proj = {
  list: [], canCode: false,
  id: store.get("project", "temp"),
  open: new Set(store.get("projectOpen", [])), // expanded folders, "id:rel"
  dirs: new Map(),                               // "id:rel" -> entries
  sel: null,                                     // { path, dir }
  file: null,                                    // { path, text, saved, mtime, media, binary, tooBig, size }
  timer: null,
};
const projKey = (rel) => `${proj.id}:${rel}`;
const current_ = () => proj.list.find((p) => p.id === proj.id) || proj.list[0];
const joinRel = (a, b) => (a ? `${a}/${b}` : b);
const parentRel = (rel) => rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "";
const size = (n) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;
const qs = (o) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");

// A small text prompt (name, path). Resolves to the text, or null on cancel.
// check(value) may return an error message to keep the dialog open.
function askText({ title, help = "", value = "", placeholder = "", ok = "OK", check }) {
  const d = $("#textDlg");
  $("#textTitle").textContent = title; $("#textHelp").textContent = help; $("#textHelp").hidden = !help;
  $("#textInput").value = value; $("#textInput").placeholder = placeholder; $("#textErr").textContent = ""; $("#textOk").textContent = ok;
  return new Promise((resolve) => {
    const done = (v) => { d.close(); $("#textForm").onsubmit = null; $("#textCancel").onclick = null; d.oncancel = null; resolve(v); };
    $("#textForm").onsubmit = async (e) => {
      e.preventDefault();
      const v = $("#textInput").value.trim();
      if (!v) return;
      const err = check ? await check(v) : "";
      if (err) { $("#textErr").textContent = err; return; }
      done(v);
    };
    $("#textCancel").onclick = () => done(null);
    d.oncancel = () => done(null);
    d.showModal();
    const i = $("#textInput"); i.focus();
    const dot = value.lastIndexOf("."); i.setSelectionRange(0, dot > 0 ? dot : value.length);
  });
}

async function loadProjects() {
  const r = await api("/api/projects");
  if (!r.ok) return;
  proj.list = r.projects; proj.canCode = r.canCode;
  if (!proj.list.some((p) => p.id === proj.id)) proj.id = (proj.list[1] || proj.list[0]).id;
  renderProjSel();
}

function renderProjSel() {
  const sel = $("#projSel"); sel.innerHTML = "";
  for (const p of proj.list) sel.add(new Option(p.temp ? "Temp folder (AI scratch space)" : p.name + (p.exists ? "" : " (missing)"), p.id, false, p.id === proj.id));
  const p = current_();
  sel.title = p ? p.path : "";
  $("#projRemove").hidden = !p || p.temp;
  $("#fsCode").hidden = !proj.canCode;
}

async function openProject(id) {
  if (!(await leaveFile())) { renderProjSel(); return; }
  proj.id = id; store.set("project", id);
  proj.sel = null; proj.file = null; proj.dirs.clear();
  renderProjSel(); renderFile();
  await loadDir("");
  for (const k of [...proj.open]) if (k.startsWith(id + ":")) await loadDir(k.slice(id.length + 1));
  renderTree();
}

async function loadDir(rel) {
  const r = await api(`/api/fs/list?${qs({ root: proj.id, path: rel })}`);
  if (!r.ok) {
    if (rel) { proj.open.delete(projKey(rel)); proj.dirs.delete(projKey(rel)); }
    else { proj.dirs.set(projKey(""), []); $("#tree").innerHTML = `<li class="tree-err">${esc(r.error)}</li>`; }
    return false;
  }
  proj.dirs.set(projKey(rel), r.entries);
  return true;
}

function renderTree() {
  const ul = $("#tree");
  if (!proj.dirs.has(projKey(""))) return;
  ul.innerHTML = "";
  const walk = (rel, depth) => {
    for (const e of proj.dirs.get(projKey(rel)) || []) {
      const p = joinRel(rel, e.name);
      const isOpen = e.dir && proj.open.has(projKey(p));
      const li = document.createElement("li");
      li.className = "node" + (proj.sel && proj.sel.path === p ? " on" : "") + (e.name.startsWith(".") ? " dim" : "");
      li.setAttribute("role", "treeitem"); li.tabIndex = -1;
      if (e.dir) li.setAttribute("aria-expanded", String(isOpen));
      li.style.paddingLeft = 8 + depth * 16 + "px";
      li.innerHTML = `<span class="chev${isOpen ? " open" : ""}">${e.dir ? icon("chevron") : ""}</span>${icon(e.dir ? "folder" : "file")}<span class="n"></span>`;
      $(".n", li).textContent = e.name;
      li.title = e.dir ? p : `${p} · ${size(e.size)}`;
      li.onclick = () => (e.dir ? toggleDir(p) : openFile(p));
      ul.append(li);
      if (isOpen) walk(p, depth + 1);
    }
  };
  walk("", 0);
  if (!ul.children.length) ul.innerHTML = `<li class="tree-err">This folder is empty</li>`;
}

async function toggleDir(rel) {
  proj.sel = { path: rel, dir: true };
  const k = projKey(rel);
  if (proj.open.has(k)) proj.open.delete(k);
  else { proj.open.add(k); if (!proj.dirs.has(k)) await loadDir(rel); }
  store.set("projectOpen", [...proj.open].slice(-200));
  renderTree();
}

// Unsaved changes: ask before throwing them away.
async function leaveFile() {
  const f = proj.file;
  if (!f || f.text == null || f.text === f.saved) return true;
  return confirm(`${f.path} has changes that are not saved. Leave without saving?`);
}

async function openFile(rel, { quiet = false } = {}) {
  if (!quiet && !(await leaveFile())) return;
  proj.sel = { path: rel, dir: false };
  const r = await api(`/api/fs/read?${qs({ root: proj.id, path: rel })}`);
  if (!r.ok) { toast(r.error); return; }
  proj.file = { path: r.path, abs: r.abs, size: r.size, mtime: r.mtime, media: r.media, binary: !!r.binary, tooBig: !!r.tooBig, text: r.text ?? null, saved: r.text ?? null };
  renderTree(); renderFile();
}

function renderFile() {
  const f = proj.file, body = $("#fileBody");
  $("#fileNotice").hidden = true;
  const p = current_();
  $("#filePath").textContent = f ? f.path : p ? p.path : "";
  $("#fileMeta").textContent = f ? size(f.size) : "";
  $("#fileOpen").hidden = $("#fileReveal").hidden = $("#fileAttach").hidden = !f;
  $("#fileSave").hidden = !f || f.text == null;
  if (!f) {
    body.innerHTML = `<div class="file-empty"><p>Pick a file to read or edit it. Changes are saved to the file on disk.</p><p class="muted">AIs in a chat that works in this folder see the same files.</p></div>`;
    $("#fileDirty").hidden = true;
    return;
  }
  const raw = `/api/fs/raw?${qs({ root: proj.id, path: f.path })}&v=${Math.round(f.mtime)}`;
  if (f.text != null) {
    const ta = document.createElement("textarea"); ta.className = "editor"; ta.spellcheck = false; ta.value = f.text;
    ta.setAttribute("aria-label", f.path);
    ta.oninput = () => { f.text = ta.value; $("#fileDirty").hidden = f.text === f.saved; };
    ta.onkeydown = (e) => {
      if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); ta.setRangeText("\t", ta.selectionStart, ta.selectionEnd, "end"); ta.oninput(); }
    };
    body.replaceChildren(ta);
  } else if (f.media.startsWith("image/")) body.innerHTML = `<div class="media"><img src="${esc(raw)}" alt="${esc(f.path)}"></div>`;
  else if (f.media.startsWith("video/")) body.innerHTML = `<div class="media"><video src="${esc(raw)}" controls></video></div>`;
  else if (f.media.startsWith("audio/")) body.innerHTML = `<div class="media"><audio src="${esc(raw)}" controls></audio></div>`;
  else if (f.media === "application/pdf") body.innerHTML = `<iframe class="pdf" src="${esc(raw)}" title="${esc(f.path)}"></iframe>`;
  else body.innerHTML = `<div class="file-empty"><p>${f.tooBig ? "This file is too big to edit here (over 2 MB)." : "This file isn't text, so it can't be shown here."}</p><p class="muted">Use Open to view it in its own app.</p></div>`;
  $("#fileDirty").hidden = f.text == null || f.text === f.saved;
}

async function saveFile(force = false) {
  const f = proj.file;
  if (!f || f.text == null) return;
  const text = f.text;
  const r = await post("/api/fs/write", { root: proj.id, path: f.path, content: text, mtime: force ? 0 : f.mtime });
  if (!r.ok) {
    if (/changed on disk/.test(r.error) && confirm(r.error.replace("save again to overwrite", "press OK to overwrite it with your version"))) return saveFile(true);
    toast(r.error); return;
  }
  f.saved = text; f.mtime = r.mtime; f.size = new Blob([text]).size;
  $("#fileDirty").hidden = f.text === f.saved; $("#fileMeta").textContent = size(f.size);
  toast("Saved");
  refreshTree();
}

// The folder this action targets: the selected folder, or the folder of the selected file.
const targetDir = () => (!proj.sel ? "" : proj.sel.dir ? proj.sel.path : parentRel(proj.sel.path));

async function newEntry(dir) {
  const base = targetDir();
  const name = await askText({
    title: dir ? "New folder" : "New file", help: `In ${base ? base + "/" : (current_() || {}).name || "the project"}`,
    placeholder: dir ? "folder name" : "notes.md", ok: "Create",
    check: async (v) => { const r = await post("/api/fs/new", { root: proj.id, path: joinRel(base, v), dir }); return r.ok ? "" : r.error; },
  });
  if (!name) return;
  if (base) proj.open.add(projKey(base));
  await refreshTree();
  if (dir) toggleDir(joinRel(base, name)); else openFile(joinRel(base, name));
}

async function renameSel() {
  if (!proj.sel) { toast("Pick a file or folder first"); return; }
  const from = proj.sel.path, old = from.split("/").pop();
  if (proj.file && proj.file.path === from && !(await leaveFile())) return;
  const name = await askText({
    title: `Rename ${old}`, value: old, ok: "Rename",
    check: async (v) => { if (v === old) return ""; const r = await post("/api/fs/rename", { root: proj.id, from, to: v }); return r.ok ? "" : r.error; },
  });
  if (!name || name === old) return;
  const to = joinRel(parentRel(from), name);
  // Keep expanded folders expanded under their new name.
  for (const k of [...proj.open]) if (k === projKey(from) || k.startsWith(projKey(from) + "/")) { proj.open.delete(k); proj.open.add(projKey(to) + k.slice(projKey(from).length)); }
  proj.sel = { path: to, dir: proj.sel.dir };
  if (proj.file && proj.file.path === from) proj.file = null;
  await refreshTree();
  if (!proj.sel.dir) openFile(to, { quiet: true }); else renderFile();
}

// Reload the folders on screen. A file open here that changed on disk reloads too, unless it has unsaved edits.
let refreshing = false;
async function refreshTree() {
  if (refreshing || !proj.list.length) return;
  refreshing = true;
  try {
    const before = JSON.stringify([...proj.dirs]);
    await loadDir("");
    for (const k of [...proj.open]) if (k.startsWith(proj.id + ":")) await loadDir(k.slice(proj.id.length + 1));
    if (JSON.stringify([...proj.dirs]) !== before) renderTree();
    const f = proj.file;
    if (f) {
      const e = (proj.dirs.get(projKey(parentRel(f.path))) || []).find((x) => x.name === f.path.split("/").pop());
      if (!e) { $("#fileNotice").hidden = false; $("#fileNotice").textContent = "This file was moved or deleted on disk."; }
      else if (Math.abs(e.mtime - f.mtime) > 1) {
        if (f.text == null || f.text === f.saved) { const keep = proj.sel; await openFile(f.path, { quiet: true }); proj.sel = keep; toast(`${f.path.split("/").pop()} changed on disk. Reloaded`); }
        else { $("#fileNotice").hidden = false; $("#fileNotice").textContent = "This file changed on disk. Saving will ask before overwriting it."; }
      }
    }
  } finally { refreshing = false; }
}

function syncLoop(on) {
  clearInterval(proj.timer); proj.timer = null;
  if (on) proj.timer = setInterval(() => { if (!document.hidden) refreshTree(); }, 4000);
}

async function addProject(path = "") {
  let added = null;
  await askText({
    title: "Add a folder as a project", help: "The full path of a folder on this computer. Nothing is copied: the app works on the folder itself",
    value: path, placeholder: "C:\\Users\\you\\project", ok: "Add",
    check: async (v) => { const r = await post("/api/projects", { path: v }); if (!r.ok) return r.error; added = r.project; return ""; },
  });
  if (!added) return null;
  await loadProjects();
  await openProject(added.id);
  return added;
}

async function projectView() {
  if (!proj.list.length) await loadProjects();
  if (!proj.dirs.has(projKey(""))) await openProject(proj.id); else refreshTree();
}

$("#projSel").onchange = (e) => openProject(e.target.value);
$("#projAdd").onclick = async () => { // the system picker first; typing the path only if there is none
  const r = await post("/api/pick-folder", { start: proj.list.find((p) => p.id === proj.id && !p.temp)?.path || "" });
  if (!r.ok) return addProject();
  if (!r.path) return;
  const a = await post("/api/projects", { path: r.path });
  if (!a.ok) return toast(a.error);
  await loadProjects(); await openProject(a.project.id);
};
$("#fsNewFile").onclick = () => newEntry(false);
$("#fsNewDir").onclick = () => newEntry(true);
$("#fsRename").onclick = renameSel;
$("#fsRefresh").onclick = () => refreshTree();
$("#fsReveal").onclick = async () => { const r = await post("/api/fs/open", { root: proj.id, path: proj.sel && proj.sel.dir ? proj.sel.path : "", how: "open" }); if (!r.ok) toast(r.error); };
$("#fsCode").onclick = async () => { const r = await post("/api/fs/open", { root: proj.id, path: "", how: "code" }); toast(r.ok ? "Opening VS Code" : r.error); };
$("#fileOpen").onclick = async () => { const r = await post("/api/fs/open", { root: proj.id, path: proj.file.path, how: "open" }); if (!r.ok) toast(r.error); };
$("#fileReveal").onclick = async () => { const r = await post("/api/fs/open", { root: proj.id, path: proj.file.path, how: "reveal" }); if (!r.ok) toast(r.error); };
$("#fileSave").onclick = () => saveFile();
$("#projRemove").onclick = async () => {
  const p = current_();
  if (!p || p.temp || !confirm(`Take ${p.name} off the project list? The folder and its files stay where they are.`)) return;
  await post("/api/projects/remove", { id: p.id });
  await loadProjects(); openProject(proj.list[0].id);
};
$("#projChat").onclick = async () => {
  const p = current_();
  if (!p) return;
  activeChat = { ...draft(), cwd: p.temp ? "" : p.path };
  if (!p.temp) { recentFolders = [p.path, ...recentFolders.filter((f) => f !== p.path)].slice(0, 8); store.set("recentFolders", recentFolders); }
  renderChatList(); renderChat(); showView("chat");
};
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && $("#view-projects").classList.contains("on")) { e.preventDefault(); saveFile(); }
});
window.addEventListener("beforeunload", (e) => { const f = proj.file; if (f && f.text != null && f.text !== f.saved) e.preventDefault(); });

// Links to local files in answers (file:///...) open in Projects when the file is in one.
document.addEventListener("click", async (e) => {
  const a = e.target.closest("a[data-file]");
  if (!a) return;
  e.preventDefault();
  if (SIDE) { window.parent.postMessage({ type: "open-file", path: a.dataset.file }, location.origin); return; }
  openLocalFile(a.dataset.file);
});
async function openLocalFile(file) {
  const r = await api(`/api/fs/locate?${qs({ path: file })}`);
  if (!r.ok) { toast(r.error || "File not found"); return; }
  if (!proj.list.length) await loadProjects();
  showView("projects");
  if (proj.id !== r.root || !proj.dirs.has(projKey(""))) await openProject(r.root);
  const parts = r.path.split("/");
  for (let i = 1; i < parts.length; i++) { const d = parts.slice(0, i).join("/"); proj.open.add(projKey(d)); await loadDir(d); }
  if (r.dir) { proj.open.add(projKey(r.path)); await loadDir(r.path); proj.sel = { path: r.path, dir: true }; renderTree(); }
  else { renderTree(); openFile(r.path); }
}
