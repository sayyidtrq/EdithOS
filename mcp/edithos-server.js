#!/usr/bin/env node
// EdithOS as an MCP server (stdio), so Claude Desktop, Claude Code, Codex or Gemini CLI can hand a prompt to
// EdithOS: it runs it with the AI you name (or Auto), with your Spaces and shared memory, and the answer comes
// back here and also lands in an EdithOS chat you can go on with. EdithOS itself must be running.
// No packages: MCP over stdio is one JSON-RPC message per line.
//
// Claude Desktop: Settings > Developer > Edit Config, then add to "mcpServers":
//   "edithos": { "command": "node", "args": ["C:\\path\\to\\EdithOS\\mcp\\edithos-server.js"] }
// Claude Code: claude mcp add -s user edithos -- node "C:\path\to\EdithOS\mcp\edithos-server.js"
// Codex:       codex mcp add edithos -- node "C:\path\to\EdithOS\mcp\edithos-server.js"
// Antigravity: agy mcp add edithos node "C:\path\to\EdithOS\mcp\edithos-server.js"
"use strict";
const http = require("http");
const readline = require("readline");

const BASE = new URL(process.env.EDITHOS_URL || "http://127.0.0.1:4321");
// Who is asking, by the app's own name for itself (set on initialize). EDITHOS_FROM overrides it.
let from = process.env.EDITHOS_FROM || "another app";
const appName = (n) => (/claude.?code/i.test(n) ? "Claude Code" : /claude/i.test(n) ? "Claude" : /codex/i.test(n) ? "Codex" : /antigravity|agy|gemini/i.test(n) ? "Antigravity" : n);

// No time limit here on purpose: an answer can take minutes. EdithOS stops runs that go quiet or run too long.
function call(method, path, body) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : "";
    const req = http.request({ host: BASE.hostname, port: BASE.port, path, method, headers: data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {} }, (res) => {
      let text = ""; res.setEncoding("utf8");
      res.on("data", (d) => (text += d));
      res.on("end", () => { try { resolve(JSON.parse(text)); } catch { resolve({ ok: false, error: `EdithOS answered ${res.statusCode}.` }); } });
    });
    req.on("error", () => resolve({ ok: false, error: `EdithOS isn't running at ${BASE.origin}. Start it (the "edith" command, or node server.js) and try again.` }));
    req.end(data);
  });
}

const TOOLS = [
  {
    name: "ask_edithos",
    description: "Hand a prompt to EdithOS, the user's own AI hub on this computer. It runs it with the AI they name (claude, chatgpt or gemini; auto picks one by the prompt), with their Spaces and shared memory, and saves it as an EdithOS chat. Use it when the user says EdithOS, /edithos, or asks for another AI (\"ask Gemini\", \"let ChatGPT do it\"). Gemini in EdithOS can use their Gmail, Calendar and Drive. Put what this conversation knows that the other AI needs into context. To follow up in the same EdithOS chat, pass the chat_id you got back. It waits up to about 50 seconds; a longer task (a video render, a big review) comes back as still running with a chat_id, and keeps going in EdithOS: tell the user, and fetch it with get_edithos_result when they ask (or right away for a short wait).",
    inputSchema: { type: "object", properties: {
      prompt: { type: "string", description: "What the other AI should do, in the user's words" },
      ai: { type: "string", enum: ["auto", "claude", "chatgpt", "gemini"], default: "auto" },
      context: { type: "string", description: "Background from this conversation the other AI needs (it can't see this chat)" },
      space: { type: "string", description: "Name of an EdithOS Space to run it in (see list_spaces)" },
      chat_id: { type: "string", description: "An EdithOS chat to continue, from an earlier answer" },
      wait: { type: "number", description: "Seconds to wait for the answer before handing back a chat_id (default 50, 0 = don't wait, max 600)" },
      folder: { type: "string", description: "Absolute path of the project folder this conversation is about; the EdithOS chat works there" },
    }, required: ["prompt"] },
  },
  {
    name: "share_context",
    description: "Save what this conversation knows about the user's project into EdithOS, without asking any AI, so they can go on there with any AI. Use it when they ask to hand over, send or share context to EdithOS. Write a self-contained brief: what the project is, what was decided and done, open problems, next steps, and the key files.",
    inputSchema: { type: "object", properties: {
      context: { type: "string", description: "The brief, in Markdown" },
      title: { type: "string", description: "3 to 6 words naming the work" },
      folder: { type: "string", description: "Absolute path of the project folder" },
      space: { type: "string", description: "Name of an EdithOS Space to put it in" },
      chat_id: { type: "string", description: "Add to this EdithOS chat instead of a new one" },
    }, required: ["context"] },
  },
  {
    name: "get_edithos_result",
    description: "The answer of an EdithOS chat that was still running (from ask_edithos), or its latest answer. Waits up to the given seconds for it to finish.",
    inputSchema: { type: "object", properties: {
      chat_id: { type: "string" }, wait: { type: "number", description: "Seconds to wait if it's still running (default 30, max 300)" },
    }, required: ["chat_id"] },
  },
  { name: "list_spaces", description: "The user's EdithOS Spaces: presets (like Skripsi or IELTS) with their own instructions, memory and AI.", inputSchema: { type: "object", properties: {} } },
  { name: "list_tasks", description: "Open cards on the user's EdithOS Board (their to-do kanban).", inputSchema: { type: "object", properties: {} } },
  {
    name: "add_task", description: "Put a card on the user's EdithOS Board (To do).",
    inputSchema: { type: "object", properties: { title: { type: "string", description: "What to do, in a few words" } }, required: ["title"] },
  },
];

async function run(name, a = {}) {
  switch (name) {
    case "ask_edithos": {
      const r = await call("POST", "/api/relay", { prompt: a.prompt, ai: a.ai || "auto", context: a.context || "", space: a.space || "", chat: a.chat_id || "", from, cwd: a.folder || process.cwd(), ...(a.wait != null ? { wait: a.wait } : {}) });
      if (r.ok === false && !r.chat) throw new Error(r.error || "EdithOS couldn't run it.");
      return result(r);
    }
    case "share_context": {
      const r = await call("POST", "/api/relay", { save: true, context: a.context, title: a.title || "", space: a.space || "", chat: a.chat_id || "", from, cwd: a.folder || process.cwd() });
      if (!r.ok) throw new Error(r.error);
      return `Saved in EdithOS${r.folder ? ` (folder ${r.folder})` : ""}. chat_id: ${r.chat}, open: ${r.url}`;
    }
    case "get_edithos_result": {
      const until = Date.now() + Math.min(Math.max(Number(a.wait ?? 30), 0), 300) * 1000;
      let r;
      for (;;) {
        r = await call("GET", "/api/relay/status?chat=" + encodeURIComponent(a.chat_id || ""));
        if (r.ok === false && !r.chat) throw new Error(r.error || "No such chat.");
        if (!r.running || Date.now() >= until) break;
        await new Promise((ok) => setTimeout(ok, 3000));
      }
      return result(r);
    }
    case "list_spaces": {
      const r = await call("GET", "/api/spaces");
      if (!r.ok) throw new Error(r.error);
      return r.spaces.length ? r.spaces.map((s) => `- ${s.name}${s.provider ? ` (${s.provider})` : ""}${s.instructions ? `: ${s.instructions.slice(0, 120)}` : ""}`).join("\n") : "No Spaces yet.";
    }
    case "list_tasks": {
      const r = await call("GET", "/api/board");
      if (!r.ok) throw new Error(r.error);
      const open = r.cards.filter((c) => c.col !== "done");
      return open.length ? open.map((c) => `- [${c.col === "doing" ? "Doing" : "To do"}] ${c.title}`).join("\n") : "The Board has nothing open.";
    }
    case "add_task": {
      const r = await call("POST", "/api/board/save", { title: a.title });
      if (!r.ok) throw new Error(r.error);
      return r.card ? `Added "${r.card.title}" to the Board.` : "That card is already on the Board.";
    }
    default: throw Object.assign(new Error("Unknown tool: " + name), { code: -32602 });
  }
}

function result(r) {
  const head = `${r.ai} in EdithOS (chat_id: ${r.chat}, open: ${r.url})`;
  if (r.running) return `${head} is still working (${r.secs}s so far). It keeps going in EdithOS; get it later with get_edithos_result.`;
  return r.ok ? `${head}\n\n${r.text}${r.tasks && r.tasks.length ? `\n\nAdded to the Board: ${r.tasks.join("; ")}` : ""}` : `${head} failed: ${r.error}`;
}

// A prompt the user can pick in the app (Claude Desktop's + menu, /mcp__edithos__ask in Claude Code).
const PROMPTS = [{ name: "ask", description: "Hand this to EdithOS (pick the AI)", arguments: [
  { name: "prompt", description: "What to ask", required: true }, { name: "ai", description: "auto, claude, chatgpt or gemini" }] },
  { name: "handoff", description: "Hand this project's context over to EdithOS" }];

const send = (o) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...o }) + "\n");
const reply = (id, result) => send({ id, result });
const fail = (id, code, message) => send({ id, error: { code, message } });

readline.createInterface({ input: process.stdin }).on("line", async (line) => {
  if (!line.trim()) return;
  let msg; try { msg = JSON.parse(line); } catch { return fail(null, -32700, "Parse error"); }
  const { id, method, params = {} } = msg;
  if (id === undefined) return; // notifications
  try {
    if (method === "initialize" && !process.env.EDITHOS_FROM && params.clientInfo) from = appName(String(params.clientInfo.name || from));
    if (method === "initialize") return reply(id, { protocolVersion: params.protocolVersion || "2025-06-18", capabilities: { tools: {}, prompts: {} }, serverInfo: { name: "edithos", version: "1.0.0" } });
    if (method === "ping") return reply(id, {});
    if (method === "tools/list") return reply(id, { tools: TOOLS });
    if (method === "prompts/list") return reply(id, { prompts: PROMPTS });
    if (method === "prompts/get") {
      const a = params.arguments || {};
      if (params.name === "handoff") return reply(id, { messages: [{ role: "user", content: { type: "text", text: "Use the share_context tool to hand this project over to EdithOS: a self-contained brief from our conversation and the project's files (what it is, decisions, what's done, open problems, next steps, key files), with the project folder." } }] });
      return reply(id, { messages: [{ role: "user", content: { type: "text", text: `Use the ask_edithos tool with ai "${a.ai || "auto"}" for this, and pass along what you know from our conversation as context: ${a.prompt || ""}` } }] });
    }
    if (method === "tools/call") {
      // Long answers: tell the app every 15 s that it's still working, when it asked for progress.
      const token = params._meta && params._meta.progressToken;
      let n = 0;
      const beat = token !== undefined ? setInterval(() => send({ method: "notifications/progress", params: { progressToken: token, progress: ++n, message: "EdithOS is still working" } }), 15000) : null;
      try { return reply(id, { content: [{ type: "text", text: await run(params.name, params.arguments) }] }); }
      catch (e) { if (e.code) return fail(id, e.code, e.message); return reply(id, { content: [{ type: "text", text: e.message }], isError: true }); }
      finally { if (beat) clearInterval(beat); }
    }
    fail(id, -32601, "Method not found: " + method);
  } catch (e) { fail(id, -32603, e.message); }
});
