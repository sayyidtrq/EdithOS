#!/usr/bin/env node
// Shared memory as an MCP server (stdio), so Claude Code, Codex and Antigravity can read and save memories
// themselves. Same data as the app: data/app.db. No packages: MCP over stdio is one JSON-RPC message per line.
//
// Register it once in each tool (see README, "Shared memory"):
//   claude mcp add shared-memory -- node "C:\path\to\ai-orchestrator\mcp\memory-server.js"
"use strict";
const path = require("path");
const readline = require("readline");
const mem = require("../memory");

const DB_FILE = process.env.MEMORY_DB_PATH || path.join(__dirname, "..", "data", "app.db");
const SOURCE = process.env.MEMORY_SOURCE || ""; // optional default for source_agent
let db;
const getDb = () => db || (db = mem.open(DB_FILE));

const TOOLS = [
  {
    name: "save_memory",
    description: "Save a lasting fact about the user, a preference, a project decision or personal context, so every AI (Claude, ChatGPT, Gemini) can use it later. Keep it to one short sentence. Saving the same text again updates it.",
    inputSchema: { type: "object", properties: {
      content: { type: "string", description: "The fact, in one short sentence" },
      category: { type: "string", enum: mem.CATEGORIES },
      tags: { type: "array", items: { type: "string" } },
      source_agent: { type: "string", enum: mem.SOURCES, description: "Who is saving it" },
    }, required: ["content"] },
  },
  {
    name: "search_memory",
    description: "Search the shared memory by keywords. Use it at the start of a task to find decisions and preferences saved with other AIs.",
    inputSchema: { type: "object", properties: {
      query: { type: "string" }, limit: { type: "number", default: 5 }, category: { type: "string", enum: mem.CATEGORIES },
    }, required: ["query"] },
  },
  {
    name: "get_user_context",
    description: "A short summary of what is known about the user: personal facts and preferences first, then recent memories.",
    inputSchema: { type: "object", properties: { limit: { type: "number", default: 12 } } },
  },
  {
    name: "delete_memory",
    description: "Delete a memory that is wrong or out of date, by its id.",
    inputSchema: { type: "object", properties: { memory_id: { type: "string" } }, required: ["memory_id"] },
  },
];

const fmt = (list) => (list.length ? list.map((m) => `- [${m.id}] (${m.category}, from ${m.source}) ${m.content}`).join("\n") : "No memories found.");

function call(name, a = {}) {
  switch (name) {
    case "save_memory": { const m = mem.save(getDb(), { content: a.content, category: a.category, tags: a.tags, source: a.source_agent || SOURCE || "other" }); return `Saved [${m.id}] ${m.content}`; }
    case "search_memory": return fmt(mem.search(getDb(), a.query, { limit: Number(a.limit) || 5, category: a.category || null }));
    case "get_user_context": return fmt(mem.userContext(getDb(), { limit: Number(a.limit) || 12 }));
    case "delete_memory": return mem.remove(getDb(), a.memory_id) ? "Deleted." : "No memory with that id.";
    default: throw Object.assign(new Error("Unknown tool: " + name), { code: -32602 });
  }
}

const reply = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
const fail = (id, code, message) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } }) + "\n");

readline.createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  let msg; try { msg = JSON.parse(line); } catch { return fail(null, -32700, "Parse error"); }
  const { id, method, params = {} } = msg;
  if (id === undefined) return; // notifications, like notifications/initialized
  try {
    if (method === "initialize") return reply(id, { protocolVersion: params.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "shared-memory", version: "1.0.0" } });
    if (method === "ping") return reply(id, {});
    if (method === "tools/list") return reply(id, { tools: TOOLS });
    if (method === "tools/call") {
      try { return reply(id, { content: [{ type: "text", text: call(params.name, params.arguments) }] }); }
      catch (e) { if (e.code) return fail(id, e.code, e.message); return reply(id, { content: [{ type: "text", text: e.message }], isError: true }); }
    }
    fail(id, -32601, "Method not found: " + method);
  } catch (e) { fail(id, -32603, e.message); }
});
