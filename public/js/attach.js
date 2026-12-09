// EdithOS front end: Attachments.
// Plain scripts (not modules) loaded in order by index.html; they share one global scope.
"use strict";

// ---------- attachments ----------
// Files go into the chat's folder (under .ai-attachments) and the message tells the AI where they are.
// Paste (Ctrl+V a screenshot or files), drop anywhere on the page, the Attach button, or "Attach to chat" in
// Projects (that one uses the file where it is, without a copy). Images show a preview.
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;
const isImage = (name) => IMAGE_EXT.test(name || "");
const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };
const thumbUrl = (f) => f.preview || (/[\\/]\.ai-attachments[\\/]/.test(f.path) ? "/api/attach/raw?path=" + encodeURIComponent(f.path) : "");

function viewImage(src, name) {
  const d = $("#imgDlg");
  $("#imgView") && $("#imgView").remove();
  const img = Object.assign(document.createElement("img"), { id: "imgView", src, alt: name || "" });
  d.prepend(img); $("#imgName").textContent = name || "";
  d.showModal();
}
$("#imgDlg").addEventListener("click", (e) => { if (e.target.id !== "imgName") $("#imgDlg").close(); });

// The chips under a sent message.
function filesRow(files) {
  const row = document.createElement("div"); row.className = "files";
  for (const f of files) {
    const src = isImage(f.name) && thumbUrl(f);
    const b = document.createElement("button"); b.type = "button"; b.title = f.path;
    if (src) { b.className = "file-thumb"; b.innerHTML = `<img alt="" loading="lazy">`; $("img", b).src = src; b.onclick = () => viewImage(src, f.name); }
    else { b.className = "file-chip"; b.innerHTML = icon("file") + `<span>${esc(f.name)}</span>`; b.onclick = () => openLocalFile(f.path); }
    row.append(b);
  }
  return row;
}

function makeAttacher({ form, list, btn, textarea, view, cwd }) {
  const st = { files: [], uploading: 0 };
  const render = () => {
    list.innerHTML = "";
    list.hidden = !st.files.length && !st.uploading;
    st.files.forEach((f, i) => {
      const chip = document.createElement("span"); chip.title = f.path;
      const src = isImage(f.name) && thumbUrl(f);
      if (src) { chip.className = "file-thumb"; chip.innerHTML = `<img alt="">`; $("img", chip).src = src; $("img", chip).onclick = () => viewImage(src, f.name); }
      else { chip.className = "file-chip"; chip.innerHTML = icon("file") + `<span>${esc(f.name)}</span>${f.size != null ? `<span class="mono muted">${size(f.size)}</span>` : ""}`; }
      const x = document.createElement("button"); x.type = "button"; x.className = "x"; x.innerHTML = icon("x");
      x.title = f.ref ? "Remove from this message" : "Remove from this message (the file stays in the folder)";
      x.onclick = () => { if (f.preview) URL.revokeObjectURL(f.preview); st.files.splice(i, 1); render(); };
      chip.append(x); list.append(chip);
    });
    if (st.uploading) list.insertAdjacentHTML("beforeend", `<span class="file-chip muted">Uploading ${st.uploading}</span>`);
  };
  st.render = render;
  st.add = async (files) => {
    for (let f of files) {
      if (f.size > 20 * 1024 * 1024) { toast(`${f.name} is over 20 MB`); continue; }
      // Screenshots from the clipboard arrive as "image.png": give them a name you can find again.
      const name = !f.name || /^image\.\w+$/i.test(f.name) ? `screenshot-${stamp()}.${(f.type.split("/")[1] || "png").replace("jpeg", "jpg")}` : f.name;
      st.uploading++; render();
      let r;
      try { r = await (await fetch(`/api/attach?${qs({ cwd: cwd() || "", name })}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: f })).json(); }
      catch { r = { ok: false, error: "Can't reach the app server" }; }
      st.uploading--;
      if (r.ok) st.files.push({ name: r.rel.split("/").pop(), path: r.path, size: r.size, ...(isImage(name) ? { preview: URL.createObjectURL(f) } : {}) });
      else toast(r.error || "Couldn't attach the file");
      render();
    }
    textarea.focus();
  };
  st.addRef = (f) => { if (!st.files.some((x) => x.path === f.path)) st.files.push({ ...f, ref: true }); render(); };
  st.take = () => { const out = st.files.map(({ preview, ref, ...f }) => f); st.files = []; render(); return out; };

  const pick = Object.assign(document.createElement("input"), { type: "file", multiple: true, hidden: true });
  document.body.append(pick);
  pick.onchange = () => { st.add([...pick.files]); pick.value = ""; };
  btn.onclick = () => pick.click();
  textarea.addEventListener("paste", (e) => {
    const cd = e.clipboardData || {};
    const files = [...(cd.files || [])];
    if (files.length) { e.preventDefault(); st.add(files); return; }
    // A very long paste can go in as a text file instead, so the message stays readable.
    const text = cd.getData ? cd.getData("text/plain") : "";
    if (text.length > 4000) {
      setTimeout(() => toastAction(`Pasted ${text.length.toLocaleString()} characters`, "Attach as a file instead", () => {
        const i = textarea.value.indexOf(text);
        if (i >= 0) { textarea.value = textarea.value.slice(0, i) + textarea.value.slice(i + text.length); autoGrow(textarea); }
        st.add([new File([text], `pasted-${stamp()}.txt`, { type: "text/plain" })]);
      }, 8000), 0);
    }
  });
  const box = $(".box", form);
  view.addEventListener("dragover", (e) => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); box.classList.add("drop"); } });
  view.addEventListener("dragleave", (e) => { if (!view.contains(e.relatedTarget)) box.classList.remove("drop"); });
  view.addEventListener("drop", (e) => { box.classList.remove("drop"); if (e.dataTransfer.files.length) { e.preventDefault(); st.add([...e.dataTransfer.files]); } });
  return st;
}
const chatAtt = makeAttacher({ form: $("#chatForm"), list: $("#attachList"), btn: $("#attachBtn"), textarea: input, view: $("#view-chat"), cwd: () => activeChat.cwd });
const teamAtt = makeAttacher({ form: $("#cmpForm"), list: $("#teamAttachList"), btn: $("#teamAttachBtn"), textarea: $("#cmpInput"), view: $("#view-team"), cwd: () => teamChat.cwd });

// Projects: send the open file to the chat, as it is on disk.
$("#fileAttach").onclick = () => {
  const root = current_(), f = proj.file;
  if (!root || !f) return;
  const sep = root.path.includes("\\") ? "\\" : "/";
  const abs = f.abs || root.path.replace(/[\\/]+$/, "") + sep + f.path.split("/").join(sep);
  chatAtt.addRef({ name: f.path.split("/").pop(), path: abs, size: f.size });
  showView("chat");
  toast(`${f.path.split("/").pop()} is attached to the next message`);
};
