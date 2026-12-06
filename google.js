// Google Workspace for the personal agent: Gmail, Calendar, Drive and Tasks through Google's own APIs, with your own
// OAuth client (a "Desktop app" client from your Google Cloud project). No packages.
// Used by the app server (sign-in, approvals) and by mcp/google-server.js (tools for Gemini / agy).
//
// Files in data/ (never committed): google-client.json (your OAuth client), google-token.json (your sign-in).
// Sending email and creating calendar events never happen straight from an AI: they wait in google_actions
// until you approve them in the app.
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const SCOPES = [
  "openid", "email",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/tasks",
];
const NEEDS_APPROVAL = new Set(["gmail_send", "calendar_create_event"]);

function create(dataDir) {
  const CLIENT = path.join(dataDir, "google-client.json");
  const TOKEN = path.join(dataDir, "google-token.json");
  const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
  const writeJson = (f, o) => { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(f, JSON.stringify(o, null, 2), { mode: 0o600 }); };

  // ---------- your OAuth client ----------
  function client() {
    const j = readJson(CLIENT);
    const c = j && (j.installed || j.web);
    return c && c.client_id && c.client_secret ? { id: c.client_id, secret: c.client_secret } : null;
  }
  function setClient(text) {
    let j; try { j = JSON.parse(text); } catch { throw new Error("That isn't a JSON file. Download the client's JSON from Google Cloud and pick that file."); }
    const c = j.installed || j.web;
    if (!c || !c.client_id || !c.client_secret) throw new Error("This JSON has no client_id and client_secret. Create an OAuth client of type Desktop app and download its JSON.");
    if (!j.installed) throw new Error("This is a Web application client. Create one of type Desktop app instead, so the sign-in can return to this app.");
    writeJson(CLIENT, { installed: { client_id: c.client_id, client_secret: c.client_secret } });
    return { ok: true };
  }

  // ---------- sign-in (authorization code with PKCE, back to this app on 127.0.0.1) ----------
  const flows = new Map(); // state -> {verifier, redirect, at}
  function authUrl(redirect) {
    const c = client(); if (!c) throw new Error("Add your OAuth client first.");
    const state = crypto.randomBytes(16).toString("hex");
    const verifier = crypto.randomBytes(32).toString("base64url");
    const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
    for (const [k, v] of flows) if (Date.now() - v.at > 15 * 60 * 1000) flows.delete(k);
    flows.set(state, { verifier, redirect, at: Date.now() });
    const q = new URLSearchParams({ client_id: c.id, redirect_uri: redirect, response_type: "code", scope: SCOPES.join(" "), access_type: "offline", prompt: "consent", include_granted_scopes: "true", state, code_challenge: challenge, code_challenge_method: "S256" });
    return "https://accounts.google.com/o/oauth2/v2/auth?" + q;
  }
  async function tokenRequest(params) {
    const c = client(); if (!c) throw new Error("Add your OAuth client first.");
    const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, ...params }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error_description || j.error || `Google answered ${r.status}`);
    return j;
  }
  async function finishSignIn(state, code) {
    const f = flows.get(state);
    if (!f) throw new Error("This sign-in link expired or didn't come from this app. Start again from the Google page.");
    flows.delete(state);
    const t = await tokenRequest({ code, grant_type: "authorization_code", redirect_uri: f.redirect, code_verifier: f.verifier });
    if (!t.refresh_token) throw new Error("Google didn't return a refresh token. Remove the app's access at myaccount.google.com/permissions and connect again.");
    const tok = { refresh_token: t.refresh_token, access_token: t.access_token, expires_at: Date.now() + (t.expires_in - 60) * 1000, scope: t.scope || "" };
    writeJson(TOKEN, tok);
    try { const me = await call("GET", "https://gmail.googleapis.com/gmail/v1/users/me/profile"); tok.email = me.emailAddress; writeJson(TOKEN, tok); } catch {}
    return tok.email || "";
  }
  async function accessToken() {
    const tok = readJson(TOKEN);
    if (!tok || !tok.refresh_token) throw new Error("Google isn't connected. Connect it on the Google page in AI Orchestrator.");
    if (tok.access_token && tok.expires_at > Date.now()) return tok.access_token;
    let t;
    try { t = await tokenRequest({ refresh_token: tok.refresh_token, grant_type: "refresh_token" }); }
    catch (e) { throw new Error(`Google sign-in expired (${e.message}). Connect again on the Google page. Apps in Testing get a new sign-in every 7 days.`); }
    Object.assign(tok, { access_token: t.access_token, expires_at: Date.now() + (t.expires_in - 60) * 1000 });
    writeJson(TOKEN, tok);
    return tok.access_token;
  }
  async function disconnect() {
    const tok = readJson(TOKEN);
    if (tok && tok.refresh_token) await fetch("https://oauth2.googleapis.com/revoke?token=" + encodeURIComponent(tok.refresh_token), { method: "POST" }).catch(() => {});
    try { fs.unlinkSync(TOKEN); } catch {}
  }
  function status() {
    const tok = readJson(TOKEN);
    return { client: !!client(), connected: !!(tok && tok.refresh_token), email: (tok && tok.email) || "" };
  }

  // ---------- Google API calls ----------
  async function call(method, url, body, { raw = false } = {}) {
    const r = await fetch(url, { method, headers: { Authorization: "Bearer " + (await accessToken()), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      const msg = (j.error && (j.error.message || j.error)) || `Google answered ${r.status}`;
      throw new Error(/has not been used|is disabled/i.test(msg) ? `${msg.split(".")[0]}. Turn on that API in your Google Cloud project.` : msg);
    }
    return raw ? r.text() : r.json();
  }
  const G = "https://gmail.googleapis.com/gmail/v1/users/me";
  const header = (m, name) => ((m.payload && m.payload.headers) || []).find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || "";
  const b64 = (s) => Buffer.from(String(s || ""), "base64url").toString("utf8");
  function bodyText(part) {
    if (!part) return "";
    if (part.mimeType === "text/plain" && part.body && part.body.data) return b64(part.body.data);
    for (const p of part.parts || []) { const t = bodyText(p); if (t) return t; }
    if (part.mimeType === "text/html" && part.body && part.body.data) return b64(part.body.data).replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    return "";
  }
  const encWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`);
  const oneLine = (s) => String(s || "").replace(/[\r\n]+/g, " ").trim();
  function rawMail({ to, cc, subject, body }) {
    if (!oneLine(to)) throw new Error("Who is it to? Give at least one address in 'to'.");
    const lines = [`To: ${oneLine(to)}`, ...(cc ? [`Cc: ${oneLine(cc)}`] : []), `Subject: ${encWord(oneLine(subject))}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", Buffer.from(String(body || "")).toString("base64")];
    return Buffer.from(lines.join("\r\n")).toString("base64url");
  }
  const when = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? { date: v } : { dateTime: new Date(v).toISOString() });

  const TOOLS = {
    async gmail_search({ query = "", max = 10 }) {
      const list = await call("GET", `${G}/messages?${new URLSearchParams({ q: query, maxResults: String(Math.min(Math.max(+max || 10, 1), 25)) })}`);
      const out = [];
      for (const { id } of list.messages || []) {
        const m = await call("GET", `${G}/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`);
        out.push(`- id ${id} · ${header(m, "Date")}\n  From: ${header(m, "From")}\n  Subject: ${header(m, "Subject")}\n  ${oneLine(m.snippet)}`);
      }
      return out.length ? out.join("\n") : "No emails match.";
    },
    async gmail_read({ id }) {
      const m = await call("GET", `${G}/messages/${encodeURIComponent(id)}?format=full`);
      const text = bodyText(m.payload) || m.snippet || "";
      return `From: ${header(m, "From")}\nTo: ${header(m, "To")}\nDate: ${header(m, "Date")}\nSubject: ${header(m, "Subject")}\n\n${text.slice(0, 20000)}`;
    },
    async gmail_create_draft(a) {
      const d = await call("POST", `${G}/drafts`, { message: { raw: rawMail(a) } });
      return `Draft saved in Gmail (id ${d.id}). The user can review and send it from Gmail.`;
    },
    async gmail_send(a) { const m = await call("POST", `${G}/messages/send`, { raw: rawMail(a) }); return `Sent (message id ${m.id}).`; },
    async calendar_list_events({ days = 7, from = "", query = "" }) {
      const start = from ? new Date(from) : new Date();
      const end = new Date(start.getTime() + Math.min(Math.max(+days || 7, 1), 90) * 864e5);
      const q = new URLSearchParams({ timeMin: start.toISOString(), timeMax: end.toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: "50", ...(query ? { q: query } : {}) });
      const r = await call("GET", `https://www.googleapis.com/calendar/v3/calendars/primary/events?${q}`);
      const items = (r.items || []).map((e) => `- ${(e.start && (e.start.dateTime || e.start.date)) || ""} → ${(e.end && (e.end.dateTime || e.end.date)) || ""}: ${e.summary || "(no title)"}${e.location ? ` @ ${e.location}` : ""}${(e.attendees || []).length ? ` (${e.attendees.length} people)` : ""}`);
      return items.length ? `Time zone: ${r.timeZone || "?"}\n${items.join("\n")}` : "No events in that time.";
    },
    async calendar_create_event({ summary, start, end, description = "", location = "", attendees = [] }) {
      const ev = { summary, description, location, start: when(start), end: when(end || start), attendees: (attendees || []).map((email) => ({ email })) };
      const r = await call("POST", `https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=${ev.attendees.length ? "all" : "none"}`, ev);
      return `Event created: ${r.htmlLink || r.id}`;
    },
    async drive_search({ query = "", max = 10 }) {
      const safe = String(query).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
      const q = new URLSearchParams({ q: `${safe ? `fullText contains '${safe}' and ` : ""}trashed = false`, pageSize: String(Math.min(Math.max(+max || 10, 1), 25)), fields: "files(id,name,mimeType,modifiedTime,webViewLink)", orderBy: safe ? "" : "modifiedTime desc" });
      if (safe) q.delete("orderBy");
      const r = await call("GET", `https://www.googleapis.com/drive/v3/files?${q}`);
      return (r.files || []).map((f) => `- id ${f.id} · ${f.name} (${f.mimeType.replace("application/vnd.google-apps.", "google ")}, changed ${f.modifiedTime})\n  ${f.webViewLink || ""}`).join("\n") || "No files match.";
    },
    async drive_read({ id }) {
      const fid = encodeURIComponent(id);
      const f = await call("GET", `https://www.googleapis.com/drive/v3/files/${fid}?fields=id,name,mimeType,size`);
      const exportAs = { "application/vnd.google-apps.document": "text/plain", "application/vnd.google-apps.spreadsheet": "text/csv", "application/vnd.google-apps.presentation": "text/plain" }[f.mimeType];
      let text;
      if (exportAs) text = await call("GET", `https://www.googleapis.com/drive/v3/files/${fid}/export?mimeType=${encodeURIComponent(exportAs)}`, null, { raw: true });
      else if (/^text\/|json|xml|csv|markdown/.test(f.mimeType) && +(f.size || 0) < 2e6) text = await call("GET", `https://www.googleapis.com/drive/v3/files/${fid}?alt=media`, null, { raw: true });
      else return `${f.name} is a ${f.mimeType} file. Only Google Docs, Sheets, Slides and text files can be read here.`;
      return `${f.name}\n\n${String(text).slice(0, 50000)}`;
    },
    async tasks_list() {
      const r = await call("GET", "https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?showCompleted=false&maxResults=100");
      return (r.items || []).map((t) => `- ${t.title}${t.due ? ` (due ${t.due.slice(0, 10)})` : ""}${t.notes ? `: ${oneLine(t.notes)}` : ""}`).join("\n") || "No open tasks.";
    },
    async tasks_add({ title, notes = "", due = "" }) {
      if (!oneLine(title)) throw new Error("A task needs a title.");
      const t = await call("POST", "https://tasks.googleapis.com/tasks/v1/lists/@default/tasks", { title: oneLine(title), notes, ...(due ? { due: new Date(due).toISOString() } : {}) });
      return `Task added: ${t.title}`;
    },
  };

  // What an approval card says, in plain words.
  function describe(tool, a) {
    if (tool === "gmail_send") return { title: `Send email to ${oneLine(a.to)}`, detail: `Subject: ${oneLine(a.subject)}${a.cc ? `\nCc: ${oneLine(a.cc)}` : ""}\n\n${String(a.body || "").slice(0, 4000)}` };
    if (tool === "calendar_create_event") return { title: `Create event: ${oneLine(a.summary)}`, detail: `${a.start} → ${a.end || a.start}${a.location ? `\nWhere: ${a.location}` : ""}${(a.attendees || []).length ? `\nInvites: ${a.attendees.join(", ")}` : ""}${a.description ? `\n\n${a.description}` : ""}` };
    return { title: tool, detail: JSON.stringify(a) };
  }

  return { SCOPES, NEEDS_APPROVAL, status, setClient, authUrl, finishSignIn, disconnect, run: (tool, args) => TOOLS[tool](args || {}), describe, tools: Object.keys(TOOLS) };
}

// ---------- approvals (google_actions in data/app.db) ----------
function actions(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS google_actions (id TEXT PRIMARY KEY, tool TEXT NOT NULL, args TEXT NOT NULL, title TEXT NOT NULL,
    detail TEXT NOT NULL, source TEXT NOT NULL, status TEXT NOT NULL, result TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, done_at INTEGER)`);
  const row = (r) => r && ({ ...r, args: JSON.parse(r.args) });
  return {
    add(tool, args, { title, detail }, source = "gemini") {
      const id = crypto.randomUUID();
      db.prepare("INSERT INTO google_actions (id, tool, args, title, detail, source, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)").run(id, tool, JSON.stringify(args || {}), title, detail, source, Date.now());
      return id;
    },
    list: (limit = 50) => db.prepare("SELECT * FROM google_actions ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, created_at DESC LIMIT ?").all(limit).map(row),
    get: (id) => row(db.prepare("SELECT * FROM google_actions WHERE id = ?").get(String(id))),
    // Approve claims the action first, so a double click can't send twice.
    claim: (id) => db.prepare("UPDATE google_actions SET status = 'running' WHERE id = ? AND status = 'pending'").run(String(id)).changes > 0,
    finish: (id, status, result) => db.prepare("UPDATE google_actions SET status = ?, result = ?, done_at = ? WHERE id = ? AND status IN ('pending', 'running')").run(status, String(result || "").slice(0, 2000), Date.now(), String(id)).changes > 0,
    pending: () => db.prepare("SELECT COUNT(*) n FROM google_actions WHERE status = 'pending'").get().n,
  };
}

module.exports = { create, actions, SCOPES, NEEDS_APPROVAL };
