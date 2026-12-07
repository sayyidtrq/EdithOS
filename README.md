# AI Orchestrator

One local app for all your AI subscriptions. It runs only on your computer and is never deployed.

- **Chat:** pick an AI (Claude, ChatGPT, Gemini) and a model, then chat. You can switch AI in the
  middle of a chat, and the new one sees the earlier messages. For example, plan with Claude Opus, then
  switch to ChatGPT to write the code.
- **Chat tools:** search every chat from the sidebar; rename, pin, export to Markdown or delete a chat from its
  menu (a delete can be undone for a few seconds); prompt templates in the message box (`/templates`), starting with a default set from
  [public/templates.md](public/templates.md). A template is a `## Name` line and a prompt, with `{{input}}` where your
  text goes. Import and export that Markdown, or pick **Ask Gemini to write templates**: it sends your agent the
  format, and an **Import these templates** button appears under its answer;
  and **Ask another AI** under each answer, to ask someone else the same thing or have an AI review it.
- **Attachments:** Ctrl+V a screenshot or files, drop files anywhere on the page, or use Attach, in Chat and Team.
  Files are saved in the chat's folder under `.ai-attachments` (up to 20 MB each) and the message tells the AI
  where they are. Images show a preview you can click to enlarge. A very long paste can go in as a `.txt` file.
  In Projects, **Attach to chat** sends the open file as it is on disk, without a copy.
- **Live typing:** answers appear as they are written (Claude and Gemini stream text; ChatGPT shows each finished part).
- **Low limit warning:** after an answer the app checks that AI's plan, at most every 10 minutes. Under 20% left on
  any limit, a warning shows in the chat bar.
- **Shared memory:** facts and preferences every AI can use, in `data/app.db` (SQLite with full-text search).
  With memory on (the brain button, on by default), each prompt carries your profile and the memories that match
  it, and an AI saves new ones by ending its answer with `[remember: ...]`. Manage them on the Memory page or with
  `/remember fact`. `mcp/memory-server.js` is an MCP server with `save_memory`, `search_memory`,
  `get_user_context` and `delete_memory`, so Claude Code, Codex and Antigravity can use the same memory on their
  own. The Memory page shows the one-line command to add it to each tool.
- **Google (personal agent):** Gmail, Calendar, Drive and Tasks for Gemini, through Google's own APIs with your own
  OAuth client (no packages). Set it up on the Google page: add your Desktop app client JSON, sign in, then
  Add to Gemini (runs `agy mcp add google-workspace ...`). Gemini can search and read mail, events, files and
  tasks, save drafts and add tasks. **Sending email and creating events wait on the Google page until you approve
  them.** Your client and sign-in stay in `data/`. Asking another AI about mail or your calendar offers Gemini,
  or Claude when its own Gmail, Calendar or Drive connector is signed in.
- **Connectors:** the Connectors button in the chat bar lists the MCP servers the current AI already has (Claude's
  claude.ai connectors and plugins, Codex's servers, agy's), with their state. Claude asks before using a
  connector, which is a refusal here, so a chat allows the ones it needs (`--allowedTools mcp__<server>`) without
  turning on Full access. Codex uses its servers freely, so a chat can turn one off instead. When Claude is refused
  a connector, the answer says so with an **Allow and retry** button. Connectors that say "Needs sign-in" need
  one interactive sign-in: run `claude`, type `/mcp`, pick it and sign in.
- **Prompt history:** every prompt you sent, from every chat and team. Press Up in an empty message box to step
  back through them (Down goes forward), or Ctrl+R (or History) for a searchable list. Picking one puts it in the
  box, so you can reuse it in any chat.
- **Markdown prompts:** a prompt written in Markdown (`#` headings, `-` lists, `**bold**`, code) shows formatted
  once sent. While you write, Preview (Alt+P) shows it formatted above the box.
- **Team:** put several AIs on one prompt in one page, with live steps in each column. Three ways to work:
  - **Side by side:** each answers on its own.
  - **Relay:** the first answers, each next one improves the answer so far, and the lead writes the final one.
  - **Answer, then merge:** each answers, then the lead compares the answers and writes one.

  Team runs are saved in the chat list. Follow-ups go to the whole team with what was said before, and any
  answer can continue as a normal chat. The team has its own folder and access level.
  "Continue in chat" turns any answer into a chat.
- **Sessions:** each chat keeps a real session in every AI's own tool. The bar above the chat shows them;
  click one to copy the terminal command that continues it. The Sessions page lists the sessions you
  already have (Claude per folder, Gemini and ChatGPT for all folders) so you can continue them here.
- **Folders:** each chat can work in a folder you pick (the folder button, top right), or in an empty temp folder.
- **Projects:** add any folder on your computer as a project. Browse its files, open and edit text files
  (Ctrl+S saves to the file on disk), preview images, video, audio and PDFs, make new files and folders,
  rename them, open the folder in File Explorer or VS Code, and start a chat that works in it.
  Nothing is copied: the app works on the folder itself, so files an AI changes show up within a few seconds,
  and links to local files in answers open here. The temp folder the AIs use by default is there too.
  The app never deletes files; do that in File Explorer.
- **Usage:** pick 7, 14, 30 or 90 days. Totals compared with the period before, a chart per day (answers, tokens
  or time; hover a day for each AI), a ranking by AI, a table by model, the latest answers, and what's left on each
  plan with its reset time (Claude and Gemini; Claude also shows what uses the limit).
- **Side chat:** the panel button at the top right of the chat (or Ctrl+\, or `/side`) opens a second chat next
  to the one you're in. Ask a quick question, or keep two AIs working at once. Drag its edge to resize it.
  "Open in main" moves the side chat to the main pane.
- **Several chats at once:** start an answer, switch to another chat and send there too. Chats that are answering
  show a live light in the list, and an answer that comes in while you're elsewhere gets a dot and a notice.
- **Slash commands:** type `/` in the chat box.

  | Command | What it does |
  |---------|--------------|
  | `/ai name` | Switch AI |
  | `/model name` | Pick a model (any name the tool accepts) |
  | `/effort level` | How hard the AI thinks: low, medium, high, xhigh, max (or default) |
  | `/folder path` | Set the folder this chat works in |
  | `/new` | New chat |
  | `/side` | Open or close the side chat |
  | `/team prompt` | Ask several AIs at once, in one page |
  | `/sessions` | Open a session you already have |
  | `/usage` | Usage and plan limits |
  | `/skills` | Claude's skills and commands. Pick one to run it |
  | `/help` | All commands |

  Anything else that starts with `/` goes to the AI as it is, so a tool's own commands and skills still work.
- **Add more AIs later** by editing `providers.json`. No code changes needed.

See [docs/FUNCTIONALITY.md](docs/FUNCTIONALITY.md) for what each AI can and can't do through the app.

It uses your **subscriptions, not API keys**. It does this by running each company's official
command line tool, signed in with your account.

| AI      | Tool it runs | Sign in with |
|---------|--------------|--------------|
| Claude  | `claude` (Claude Code) | Claude Pro or Max |
| ChatGPT | `codex` (Codex CLI) | ChatGPT Plus or Pro |
| Gemini  | `agy` (Antigravity CLI, which replaced Gemini CLI in June 2026) | Google AI Pro or Ultra |

## Setup (one time)

1. Install Node.js 18 or newer from https://nodejs.org
2. Install the tools and sign in to each one once. On Windows, use **Command Prompt**.
   - Claude: `npm install -g @anthropic-ai/claude-code`, then run `claude` and sign in.
   - ChatGPT: `npm install -g @openai/codex`, then run `codex login` and choose **Sign in with ChatGPT**.
   - Gemini: install Antigravity CLI from https://antigravity.google/docs/cli/install, then run `agy` once and sign in.
3. Check that each one answers:
   `claude -p "hi"`   `codex exec --skip-git-repo-check "hi"`   `agy -p "hi"`

You don't need all three. An AI that is not installed shows faded, and the others still work.

## Start the app

- **PowerShell:** in this folder, run `.\start.ps1`. It opens the app in your browser.
  - `.\start.ps1 -Port 5000` uses another port, `.\start.ps1 -NoBrowser` doesn't open the browser.
  - Run `.\start.ps1 -Install` once to add an `aio` command to your PowerShell profile.
    After that, type `aio` in any new PowerShell window.
- **Windows, no terminal:** double-click `start.bat`. Keep the black window open while you use the app.
- **Mac or Linux:** run `OPEN_BROWSER=1 node server.js` in this folder.

The app is at http://127.0.0.1:4321. Press Ctrl+C in its window to stop it.

Options: `PORT=5000` changes the port. `TIMEOUT_MS=600000` lets an AI stay quiet longer before it's stopped (the
default is 5 minutes with no output; an AI that keeps working keeps going). `MAX_RUN_MS` caps one answer (30 minutes).
`OPEN_BROWSER=1` opens the app in your browser when it starts.

It is light: one small Node process with no packages (about 40 MB of memory), plain HTML, CSS and JavaScript,
no build step, no web fonts and nothing loaded from the internet. The AI tools only run while they answer.

## Add a new AI

Open `providers.json`, copy one entry, change it, then restart the app. The fields:

| Field | What it means |
|-------|---------------|
| `id`, `name`, `company` | Short id, and the names shown in the app |
| `goodFor` | Your note on what it's best at (shown when you hover) |
| `color` | Its color in the app |
| `logo` | Image path inside `public/` (for example `logos/mistral.svg`). If missing, a colored letter is shown |
| `command` | The tool to run, for example `claude` |
| `args` | Arguments for the tool. Use `{prompt}` where the prompt goes if `promptVia` is `arg` |
| `modelArgs` | Arguments added when you pick a model. `{model}` is replaced with the model name |
| `promptVia` | `stdin` (sent on standard input, best) or `arg` (put into `{prompt}`) |
| `output` | `text` (use what the tool prints), `json` (one JSON object) or `jsonl` (one JSON event per line; the events are merged, later ones win) |
| `textField` | For `json`/`jsonl`: where the answer is, for example `response` or `item.text` |
| `errorField`, `errorFlag` | Optional. Where the tool puts its error (default `error`), and a yes/no field that marks a failed answer (for example `is_error`) |
| `models` | Models in the dropdown. `""` means the tool's default. You can also type any model in the app ("Other model...") |
| `listModels` | Optional. Arguments that make the tool print its models, for example `["models"]`. Adds a refresh button |
| `login` | Help text shown if the tool is missing or signed out |
| `enabled` | Optional. `false` hides this AI without deleting its entry |

Optional fields for extra features. Leave them out and the AI still works for chat and compare:

| Field | What it means |
|-------|---------------|
| `sessionField` | Where the session id is in the output. With `resumeArgs`, a chat keeps one real session per AI |
| `resumeArgs` | Arguments used instead of `args` to continue a session. `{session}` is replaced with its id |
| `newSessionArgs` | Arguments added when a new session starts. `{name}` is replaced with the chat title |
| `resumeHint` | The command to continue the session in a terminal, shown in the app, for example `claude --resume {session}` |
| `usageField` | Where the token counts are in the output (`input_tokens`, `output_tokens`). Used by the Usage page |
| `usageCommand`, `usageOutput` | Arguments that make the tool print your plan limits, and `text` or `json:field` for its output |
| `skillsCommand`, `skillsField`, `commandsField` | Arguments that make the tool print its start-up info, and where the skill and command lists are in it |
| `sessionList` | How to list existing sessions: `claude-projects`, `agy-conversations` or `codex-index`. With `claude-projects` the app also shows a session's earlier messages |
| `efforts`, `effortArgs` | Effort levels for the effort menu, and the arguments that pass one (`{effort}`) |
| `access` | Arguments for each access level: `standard`, `edit` and `full`. `standard` is also used when a chat sets nothing |
| `events` | How to read the tool's live events for the activity panel: `claude-stream`, `codex-json` or `agy-stream` (needs `output: "jsonl"`) |

The logos in `public/logos/` are simple stand-ins. Put the official logo files there with the same names if you prefer.

## Good to know

- **Usage limits:** each prompt uses your normal subscription limits. A team run uses each member's limits, and the merge or relay steps use the lead's again.
- **Terms of service:** this uses each company's own official tool, signed in as you, for prompts you
  type yourself. That's what these tools are made for. Don't share the app with other people, don't run
  it on a server, and don't make it run jobs on its own. Subscriptions are for personal use, and Google
  says automated or scheduled use needs an API key. The app does not log in to the chat websites.
- **Safety:** by default each tool runs in an empty temporary folder (Codex in read-only mode), so it can't
  change your files. The app only accepts connections from your own computer.
- **Chats** are saved in `data/app.db` on this computer (SQLite, built into Node 22.5 and newer; nothing to install).
  The first time the app starts with it, chats saved in your browser by older versions are moved there
  (a copy stays in the browser as `chatsBackup`). With an older Node, chats stay in the browser.
  `data/` is never committed. You can open the file with any SQLite tool; table `chats`, one row per chat.
- **Speed:** these tools are coding assistants, so they take a few seconds to start (often 5 to 20 seconds).
- **Live activity:** while an AI works, a panel over the chat shows its session id and each step (thinking,
  files it reads, commands it runs, text as it arrives). It closes when the answer is in, and the answer goes
  into the chat. **Stop** ends the tool right away; **Hide** keeps it working out of sight ("Show activity"
  brings the panel back). The Team page shows the same steps in each column.
- **Chat memory:** each chat keeps a real session with every AI you use in it, so only new messages are sent.
  When you switch AI, the new one gets the earlier messages once, and later only what it missed.
  If a session is gone (for example, deleted in the tool), the app starts a new one and sends the chat again.
- **Where sessions live:** sessions are made by the command line tools (`claude`, `codex`, `agy`), not by the
  Claude, ChatGPT or Gemini desktop and web apps, so they don't show up in those apps. Continue one in a terminal
  with the command the app copies for you (for example `claude --resume <id>`, run in the same folder).
- **Folders:** a chat runs in an empty temp folder unless you pick a folder for it. In your own folder the AI can
  read your files.
- **Access:** the menu next to the folder button sets what the AI may do in this chat.
  - **Standard access** (the default): each tool's own rules. Claude follows your Claude Code permission settings,
    and because the app can't show you its approval prompts, anything that needs approval is refused. Codex is
    read-only. Gemini's default "auto" mode can edit files.
  - **Can edit files:** the AI may create and change files without asking (Claude `--permission-mode acceptEdits`,
    Codex `workspace-write` sandbox, Gemini `--mode accept-edits`).
  - **Full access:** no permission checks at all (Claude `bypassPermissions`, Codex
    `--dangerously-bypass-approvals-and-sandbox`, Gemini `--dangerously-skip-permissions`). The AI can run any
    command and change or delete any file your account can reach. The app asks before turning it on, and it only
    applies to that chat. A team has its own access menu.
- **Projects and safety:** the app only reads and writes files inside the project folders you added (listed in
  `data/projects.json`) and the temp folder. Paths that leave a project, also through links, are refused.
  It won't open programs or scripts with their default app (only "Show in folder"). If a file changed on disk
  since you opened it, saving asks before overwriting it. Requests that don't come from this page, or that
  reach the app under another host name, are refused.
- **Usage log:** every answer adds one line (time, AI, model, seconds, tokens) to `data/usage.jsonl` on this
  computer. Your prompts and answers are not stored there. Delete the file to clear it.

- **ChatGPT models:** with a ChatGPT sign-in, Codex only allows some models. If "Default" fails with
  "model is not supported", pick GPT-6 Luna, or change the `model =` line in `%USERPROFILE%\.codex\config.toml`.
- **Gemini and long chats:** `agy` takes the prompt on the command line, which has a size limit, so in
  very long chats the oldest messages are left out for Gemini.

### Windows tips
- Install and run everything on Windows itself, not inside WSL, so the tools and the app use the same sign-ins.
- If PowerShell says "running scripts is disabled", use Command Prompt, or run
  `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once.
- If Claude Code asks for Git for Windows, install it from https://git-scm.com
