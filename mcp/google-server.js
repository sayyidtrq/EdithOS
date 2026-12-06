#!/usr/bin/env node
// Google Workspace tools as an MCP server (stdio), for the personal agent (Gemini / agy). No packages.
// Sign in first on the Google page in AI Orchestrator. Sending email and creating calendar events are queued
// there for your approval; nothing is sent by the AI on its own.
//
//   agy mcp add google-workspace node "C:\path\to\ai-orchestrator\mcp\google-server.js"
"use strict";
const path = require("path");
const readline = require("readline");
const google = require("../google");

const DATA = process.env.AIO_DATA_DIR || path.join(__dirname, "..", "data");
const g = google.create(DATA);
let queue = null;
const getQueue = () => {
  if (!queue) { const { DatabaseSync } = require("node:sqlite"); const db = new DatabaseSync(path.join(DATA, "app.db")); db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;"); queue = google.actions(db); }
  return queue;
};

const str = (description) => ({ type: "string", description });
const TOOLS = [
  { name: "gmail_search", description: "Search the user's Gmail. Uses Gmail search syntax, like 'from:boss newer_than:7d' or 'is:unread'. Returns ids, senders, subjects and snippets.", inputSchema: { type: "object", properties: { query: str("Gmail search"), max: { type: "number", default: 10 } } } },
  { name: "gmail_read", description: "Read one email in full, by the id from gmail_search.", inputSchema: { type: "object", properties: { id: str("Message id") }, required: ["id"] } },
  { name: "gmail_create_draft", description: "Save an email as a draft in Gmail for the user to review and send. Prefer this to gmail_send.", inputSchema: { type: "object", properties: { to: str("Addresses, comma separated"), cc: str("Optional"), subject: str(""), body: str("Plain text") }, required: ["to", "subject", "body"] } },
  { name: "gmail_send", description: "Ask to send an email. It is NOT sent right away: it waits for the user's approval in AI Orchestrator. Tell the user it is waiting for approval.", inputSchema: { type: "object", properties: { to: str("Addresses, comma separated"), cc: str("Optional"), subject: str(""), body: str("Plain text") }, required: ["to", "subject", "body"] } },
  { name: "calendar_list_events", description: "List events on the user's main Google Calendar.", inputSchema: { type: "object", properties: { days: { type: "number", default: 7, description: "How many days ahead" }, from: str("Start, ISO date or time. Default now"), query: str("Optional text to match") } } },
  { name: "calendar_create_event", description: "Ask to create a calendar event (and invite people). It waits for the user's approval in AI Orchestrator first. Tell the user it is waiting for approval.", inputSchema: { type: "object", properties: { summary: str("Title"), start: str("ISO time with offset, like 2026-12-08T14:00:00+07:00, or a date like 2026-12-08 for all day"), end: str("Same format as start"), description: str(""), location: str(""), attendees: { type: "array", items: { type: "string" }, description: "Emails to invite" } }, required: ["summary", "start", "end"] } },
  { name: "drive_search", description: "Search the user's Google Drive by text in file names and contents. Empty query lists recent files.", inputSchema: { type: "object", properties: { query: str(""), max: { type: "number", default: 10 } } } },
  { name: "drive_read", description: "Read a Google Doc, Sheet (as CSV), Slides or text file from Drive, by id from drive_search.", inputSchema: { type: "object", properties: { id: str("File id") }, required: ["id"] } },
  { name: "tasks_list", description: "List the user's open Google Tasks.", inputSchema: { type: "object", properties: {} } },
  { name: "tasks_add", description: "Add a task to the user's Google Tasks.", inputSchema: { type: "object", properties: { title: str(""), notes: str(""), due: str("Optional date, like 2026-12-08") }, required: ["title"] } },
];

async function call(name, args) {
  if (!g.tools.includes(name)) throw Object.assign(new Error("Unknown tool: " + name), { code: -32602 });
  if (google.NEEDS_APPROVAL.has(name)) {
    const desc = g.describe(name, args || {});
    getQueue().add(name, args || {}, desc, process.env.AIO_SOURCE || "gemini");
    return `Waiting for the user's approval: "${desc.title}". It has not happened yet. The user approves it on the Google page in AI Orchestrator.`;
  }
  return g.run(name, args);
}

const write = (o) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...o }) + "\n");
readline.createInterface({ input: process.stdin }).on("line", async (line) => {
  if (!line.trim()) return;
  let msg; try { msg = JSON.parse(line); } catch { return write({ id: null, error: { code: -32700, message: "Parse error" } }); }
  const { id, method, params = {} } = msg;
  if (id === undefined) return;
  try {
    if (method === "initialize") return write({ id, result: { protocolVersion: params.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "google-workspace", version: "1.0.0" } } });
    if (method === "ping") return write({ id, result: {} });
    if (method === "tools/list") return write({ id, result: { tools: TOOLS } });
    if (method === "tools/call") {
      try { return write({ id, result: { content: [{ type: "text", text: await call(params.name, params.arguments) }] } }); }
      catch (e) { if (e.code) return write({ id, error: { code: e.code, message: e.message } }); return write({ id, result: { content: [{ type: "text", text: e.message }], isError: true } }); }
    }
    write({ id, error: { code: -32601, message: "Method not found: " + method } });
  } catch (e) { write({ id, error: { code: -32603, message: e.message } }); }
});
