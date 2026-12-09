// Shared memory: facts, preferences and decisions every AI can use, kept in data/app.db (SQLite with full-text search).
// Used by the app server (memory goes into prompts) and by mcp/memory-server.js (tools for the CLIs themselves).
"use strict";
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const CATEGORIES = ["personal", "preference", "project", "coding", "decision", "other"];
const SOURCES = ["user", "claude", "chatgpt", "gemini", "other"];
const ALWAYS = ["personal", "preference"]; // shown to every AI, whatever the prompt is

function open(dbFile) {
  const { DatabaseSync } = require("node:sqlite");
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  const db = new DatabaseSync(dbFile);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY, content TEXT NOT NULL, category TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '[]',
      source_agent TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(content, category, tags, content='memories', content_rowid='rowid');
    CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
      INSERT INTO memories_fts (rowid, content, category, tags) VALUES (new.rowid, new.content, new.category, new.tags); END;
    CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
      INSERT INTO memories_fts (memories_fts, rowid, content, category, tags) VALUES ('delete', old.rowid, old.content, old.category, old.tags); END;
    CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE ON memories BEGIN
      INSERT INTO memories_fts (memories_fts, rowid, content, category, tags) VALUES ('delete', old.rowid, old.content, old.category, old.tags);
      INSERT INTO memories_fts (rowid, content, category, tags) VALUES (new.rowid, new.content, new.category, new.tags); END;`);
  return db;
}

const row = (r) => ({ id: r.id, content: r.content, category: r.category, tags: JSON.parse(r.tags || "[]"), source: r.source_agent, at: r.updated_at });

function save(db, { content, category = "other", tags = [], source = "user" }) {
  const text = String(content || "").replace(/\s+/g, " ").trim().slice(0, 1000);
  if (!text) throw new Error("Memory is empty.");
  const cat = CATEGORIES.includes(category) ? category : "other";
  const src = SOURCES.includes(source) ? source : "other";
  const tagList = (Array.isArray(tags) ? tags : []).map((t) => String(t).trim().slice(0, 30)).filter(Boolean).slice(0, 8);
  const same = db.prepare("SELECT id FROM memories WHERE lower(content) = lower(?)").get(text);
  const now = Date.now();
  if (same) { db.prepare("UPDATE memories SET category = ?, tags = ?, updated_at = ? WHERE id = ?").run(cat, JSON.stringify(tagList), now, same.id); return get(db, same.id); }
  const id = crypto.randomUUID();
  db.prepare("INSERT INTO memories (id, content, category, tags, source_agent, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, text, cat, JSON.stringify(tagList), src, now, now);
  return get(db, id);
}

const get = (db, id) => { const r = db.prepare("SELECT * FROM memories WHERE id = ?").get(String(id)); return r ? row(r) : null; };
const remove = (db, id) => db.prepare("DELETE FROM memories WHERE id = ?").run(String(id)).changes > 0;
const list = (db, limit = 500) => db.prepare("SELECT * FROM memories ORDER BY updated_at DESC LIMIT ?").all(limit).map(row);

// Keyword search, best matches first. Words are quoted, so any text is a safe query.
function search(db, query, { limit = 5, category = null } = {}) {
  const words = String(query || "").toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [];
  if (!words.length) return [];
  const match = [...new Set(words)].slice(0, 24).map((w) => `"${w}"`).join(" OR ");
  const sql = `SELECT m.* FROM memories_fts f JOIN memories m ON m.rowid = f.rowid WHERE memories_fts MATCH ?${category ? " AND m.category = ?" : ""} ORDER BY bm25(memories_fts) LIMIT ?`;
  return db.prepare(sql).all(...[match, ...(category ? [category] : []), Math.min(Math.max(limit, 1), 50)]).map(row);
}

// The short profile every AI starts with: personal facts and preferences, then other recent memories.
function userContext(db, { limit = 12 } = {}) {
  const always = db.prepare(`SELECT * FROM memories WHERE category IN (${ALWAYS.map(() => "?").join(",")}) ORDER BY updated_at DESC LIMIT ?`).all(...ALWAYS, limit).map(row);
  const recent = db.prepare("SELECT * FROM memories ORDER BY updated_at DESC LIMIT ?").all(limit).map(row).filter((m) => !always.some((a) => a.id === m.id));
  return [...always, ...recent].slice(0, limit);
}

// Memories with any of these tags, newest first (a Space's memory tags).
function tagged(db, tags, limit = 8) {
  const list = (Array.isArray(tags) ? tags : []).map((t) => String(t).trim()).filter(Boolean).slice(0, 8);
  if (!list.length) return [];
  return db.prepare(`SELECT * FROM memories WHERE EXISTS (SELECT 1 FROM json_each(memories.tags) WHERE lower(value) IN (${list.map(() => "lower(?)").join(",")})) ORDER BY updated_at DESC LIMIT ?`).all(...list, limit).map(row);
}

// Memories for one prompt: the profile, the Space's tagged ones, then what matches the prompt, without repeats.
function forPrompt(db, prompt, { limit = 10, tags = [] } = {}) {
  const found = search(db, prompt, { limit: 6 });
  const base = db.prepare(`SELECT * FROM memories WHERE category IN (${ALWAYS.map(() => "?").join(",")}) ORDER BY updated_at DESC LIMIT 6`).all(...ALWAYS).map(row);
  const out = [];
  for (const m of [...base, ...tagged(db, tags), ...found]) if (!out.some((x) => x.id === m.id)) out.push(m);
  return out.slice(0, tags.length ? limit + 6 : limit);
}

module.exports = { open, save, get, remove, list, search, tagged, userContext, forPrompt, CATEGORIES, SOURCES };
