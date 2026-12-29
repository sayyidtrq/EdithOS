# Changelog

## Unreleased

### Features
- Retry the last answer with any AI, or edit your last message; every answer to that turn stays as a version.
- See which files an answer changed, with diffs, from a snapshot of the chat's folder before and after.
- Markdown tables and dividers in answers render as real tables.
- Pick a chat's folder, or a new project, with the system folder picker instead of pasting a path.
- The ChatGPT and Gemini model menus come from the signed-in account and load when the app starts.
- Auto: each message goes to the AI that fits the prompt and still has plan left.
- Spaces: chat presets with instructions, memory tags, AI, model, folder, access and a starting message.
- Schedules: prompts that run by themselves at a set time, each answering into its own chat.
- Board: a kanban of things to do, filled by you, by any AI's `[task: ...]` lines and by the morning brief.
- Long answer times read as minutes, hours or days.
- /diff: review a GitHub pull request or a folder's changes; fixes land on the Board.
- Ctrl+K command palette.
- Spaces work in Team.
- Ask EdithOS from Claude Desktop and the CLIs through `mcp/edithos-server.js`; answers also land in an EdithOS chat. Long ones come back as running and are fetched later with `get_edithos_result`.
- Math renders with KaTeX: `$x# Changelog

## Unreleased

### Features
- Retry the last answer with any AI, or edit your last message; every answer to that turn stays as a version.
- See which files an answer changed, with diffs, from a snapshot of the chat's folder before and after.
- Markdown tables and dividers in answers render as real tables.
- Pick a chat's folder, or a new project, with the system folder picker instead of pasting a path.
- The ChatGPT and Gemini model menus come from the signed-in account and load when the app starts.
- Auto: each message goes to the AI that fits the prompt and still has plan left.
- Spaces: chat presets with instructions, memory tags, AI, model, folder, access and a starting message.
- Schedules: prompts that run by themselves at a set time, each answering into its own chat.
- Board: a kanban of things to do, filled by you, by any AI's `[task: ...]` lines and by the morning brief.
- Long answer times read as minutes, hours or days.
- /diff: review a GitHub pull request or a folder's changes; fixes land on the Board.
- Ctrl+K command palette.
- Spaces work in Team.
- Ask EdithOS from Claude Desktop and the CLIs through `mcp/edithos-server.js`; answers also land in an EdithOS chat. , `$...$`, `\(...\)`, `\[...\]`.
- Artifacts: Preview on an HTML or SVG code block runs it in a sandboxed frame under the block.
- Chat titles are summed up from the first prompt by the AI that got it.
- Each Space is a dropdown of its chats in the sidebar.
- Claude Opus 5.6 and Sonnet 5.6 in the model menu.
- Sidebar chats are grouped by folder, with the folder, model, time and message count on each row.
- Hand a project's context to EdithOS from Claude Code, Codex or Antigravity (`share_context`).
- Verify loop: a Space's check command runs after an AI changes files; failures go back to that AI.
- Auto can use Jev (TypeSafe) to judge the task and how hard it is, and picks the Claude model to match. Needs `TYPESAFE_API_KEY`.
- Pick the connectors (MCP servers) each AI in Orchestrate may use, or Files only to save tokens. ChatGPT and Gemini can use connectors in Chat too, once you allow them.
- Team is calmer: named modes, one aligned setup, flat task lists, and details folded away until you open them.
- A chat deleted on one page no longer comes back from another page that still had it.
- Orchestrate, a new Team mode: one AI asks what's missing, writes a brief and a plan you approve, and checks what the other AIs make in your folder. It keeps going with the page closed.
- Orchestrate works in rounds: look at each one, then go on, finish or give feedback. The brain sorts feedback into tweaks, changes of direction and ideas, and you approve that before anything is redone.

### Fixes
- A Space's model applies to its chat only, not to every chat with that AI.
- The page no longer saves an older copy of a chat over answers the server added to it.
- Long tasks that write files or stderr (like a video render) are no longer stopped as quiet after 5 minutes.

### Changes
- Renamed to EdithOS. The PowerShell command is now `edith`.
- The front end is split into plain scripts in `public/js/`, and `node --test` runs the first tests.

## 0.1.0 (2026-12-07)

First public release.

### Features
- Chat with Claude, ChatGPT and Gemini through their official CLIs, with models, effort levels and switching AI mid-chat.
- Real sessions per AI, continued in a terminal or picked up from the Sessions page.
- Per-chat folders and access levels (standard, can edit files, full access).
- Live activity panel with Stop, and live typing.
- Team: several AIs side by side, as a relay, or answered then merged.
- Chats in SQLite, a side chat, and several chats answering at once.
- Projects: browse, edit and preview local folders, synced with disk.
- Usage dashboard with plan limits and a low limit warning.
- Search, pin, export, undo delete, and "Ask another AI".
- Attachments: paste images, drop files, previews.
- Prompt templates with a default set, Markdown import and export.
- Shared memory for every AI, with an MCP server.
- Optional Google Workspace tools for Gemini, with approval before sending.
- Connectors: list each AI's MCP servers and allow or turn them off per chat, with "Allow and retry".
- Prompt history (Up arrow, Ctrl+R) and Markdown prompts with a preview.

### Fixes
- Team columns keep their live steps after switching pages; runs stop only after going quiet.
