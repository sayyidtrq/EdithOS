# Features

Everything the app does, in detail. For what each AI can and can't do through it, see [FUNCTIONALITY.md](FUNCTIONALITY.md).

- **Chat:** pick an AI (Claude, ChatGPT, Gemini) and a model, then chat. You can switch AI in the
  middle of a chat, and the new one sees the earlier messages. For example, plan with Claude Opus, then
  switch to ChatGPT to write the code.
- **Auto:** pick Auto in front of the AIs and each message goes to the AI that fits the prompt and still has plan
  left. An AI whose `routeHints` (keywords in `providers.json`) match the prompt wins while it has 20% or more of
  its plan left; otherwise the one with the most left. A note in the chat says which AI was picked and why.
- **Spaces:** presets for chats, in the sidebar. A Space has instructions sent with every prompt, memory tags
  (memories with those tags come along), an AI and model, a folder, an access level and a starting message.
  Click a Space for a new chat with all of that; the chip in the chat bar opens it for editing. Kept in
  `data/spaces.json`.
- **Schedules:** a prompt, AI, model and Space that run by themselves every day, on weekdays or on weekends at a
  set time, while EdithOS is on. If the computer was off at that time, it runs once when the app is back that
  day. Each schedule answers into its own chat, marked unread. Run now, pause and edit on the Schedules page.
  Kept in `data/schedules.json`.
- **Board:** a kanban (To do, Doing, Done) in `data/app.db`. Add cards, drag them between columns, double-click
  to rename. An AI adds a card by ending its answer with `[task: ...]`. The Morning brief button makes a weekday
  07:00 Gemini schedule that reads Gmail, Calendar and Tasks (Google must be connected) and adds the day's tasks.
- **Review a diff:** `/diff https://github.com/owner/repo/pull/12` gets the pull request's diff with `gh`;
  `/diff main` gets what the chat's folder has that `main` doesn't; `/diff` alone gets the changes not committed
  yet. The diff is attached and a review prompt filled in: send it to any AI, Auto or a team. Each fix it asks for
  comes back as a `[task: ...]` card on the Board. Nothing is posted to GitHub.
- **Command palette (Ctrl+K):** one search box over pages, AIs, chats, team chats, Spaces, schedules and open cards.
- **Spaces in Team:** pick a Space in the team bar and its instructions and memory tags go to every AI on the team.
- **Ask EdithOS from Claude Desktop (or Claude Code, Codex, Gemini CLI):** `mcp/edithos-server.js` is an MCP
  server with `ask_edithos`, `list_spaces`, `list_tasks` and `add_task`. In Claude Desktop say "ask EdithOS's Gemini
  to check my calendar" or "/edithos …": Claude sends the prompt, the context from its conversation, and optionally a
  Space, to the running EdithOS. EdithOS answers with that AI, its Spaces and shared memory; the answer comes back
  to Claude and also lands in an EdithOS chat (marked unread, with a `#chat=` link) where you can go on. Pass the
  `chat_id` back to follow up in the same chat. A long task (a video render, a big review) comes back after about
  50 seconds as still running and goes on in EdithOS; `get_edithos_result` fetches it later. Auto weighs each plan's
  limits, like in the page. EdithOS must be running. Set it up in Claude Desktop with
  Settings > Developer > Edit Config, under `"mcpServers"`:
  ```json
  "edithos": { "command": "node", "args": ["C:\\path\\to\\EdithOS\\mcp\\edithos-server.js"] }
  ```
  Claude Code: `claude mcp add -s user edithos -- node "C:\path\to\EdithOS\mcp\edithos-server.js"`;
  Codex: `codex mcp add edithos -- node "C:\path\to\EdithOS\mcp\edithos-server.js"`;
  Antigravity: `agy mcp add edithos node "C:\path\to\EdithOS\mcp\edithos-server.js"`.
  To move a project over, say "share this project's context to EdithOS" (or run the `handoff` prompt): it lands as a
  chat in that project's folder, without asking any AI. Another port:
  set `EDITHOS_URL`. The ChatGPT and Gemini apps can't call a server on your computer; they need a public HTTPS one.
- **Chat tools:** search every chat from the sidebar; rename, pin, export to Markdown or delete a chat from its
  menu (a delete can be undone for a few seconds); prompt templates in the message box (`/templates`), starting with a default set from
  [public/templates.md](../public/templates.md). A template is a `## Name` line and a prompt, with `{{input}}` where your
  text goes. Import and export that Markdown, or pick **Ask Gemini to write templates**: it sends your agent the
  format, and an **Import these templates** button appears under its answer;
  and **Ask another AI** under each answer, to ask someone else the same thing or have an AI review it.
- **Retry and edit:** the last answer has **Retry**: answer again with the same AI or any other. Hover your last
  message and click the pencil to edit it and send again. Each answer to that turn stays as a version; flip between
  them with `‹ 1/3 ›` under the answer. Sessions that saw the old answer start fresh, so every AI sees the version
  you picked.
- **Files the AI changed:** after an answer that changed files in the chat's folder, a card shows
  "3 files changed +42 −7". Open a file for its diff, or jump to it in Projects. The app snapshots the folder before
  and after each answer into a private git repo in `data/snapshots` (it never touches the folder's own `.git`).
  Needs `git` on the PATH; `node_modules`, `.ai-attachments` and common build folders are skipped.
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
- **Titles:** a new chat is named after what it's about, from your first prompt, by the AI you asked (a small, cheap
  model, set as `title` in `providers.json`). Rename it any time.
- **Spaces in the sidebar:** click a Space to show its chats; **+** starts a new one in it, the pencil edits it.
- **Verify loop:** give a Space a **Check command** (`node --test`, `npm run lint`). After an answer changes files,
  EdithOS runs it in the chat's folder; if it fails, the output goes back to the same AI, up to 2 times. The answer
  shows whether the check passed. The command runs with your own permissions, so only put in ones you trust.
- **Chat list:** chats outside Spaces are grouped by folder. Each row shows its folder, the model that answered
  last, when, and how many messages.
- **Auto with Jev:** set `TYPESAFE_API_KEY` and restart EdithOS. Auto then asks TypeSafe's Jev what kind of work the
  prompt is (code, Google, thinking, chat) and whether it is hard, and code picks the AI (`routeTasks` in
  `providers.json`) and Claude's model (`routeModels`: easy, mid, hard). A Space's model wins. Each Auto prompt is sent
  to TypeSafe; without the key, or if the call fails, Auto uses the keywords as before.
- **Math:** `$x$`, `$$...$$`, `\(...\)` and `\[...\]` in answers render with KaTeX (bundled, works offline).
  Prices like "$5 and $10" stay text.
- **Artifacts:** an HTML or SVG code block in an answer has a **Preview** button that runs it in a sandboxed frame under
  the block. The frame can't reach EdithOS or post forms; it may load scripts, styles and fonts from https CDNs.
- **Markdown prompts:** a prompt written in Markdown (`#` headings, `-` lists, `**bold**`, code) shows formatted
  once sent. While you write, Preview (Alt+P) shows it formatted above the box.
- **Orchestrate (in Team, the brain icon):** one AI is the brain, 1 to 5 others are the workers (the same AI can be on it
  twice). Pick a project folder and **Can edit files**, then give a goal:
  1. **Questions:** the brain asks at most 5 things that would change the result (or always, or never: your choice).
  2. **Brief:** half a page you edit and approve. It's saved in the folder as `brief.md`; a file that's already there is
     never overwritten.
  3. **Plan:** at most 5 tasks, each with a worker, files to make, limits and checks. Nothing runs until you approve.
  4. **Work:** one task at a time. The brain checks the files, not the claims, and sends a task back at most 2 times. Then,
     or when a worker fails, it stops and asks you: try again, give it to another worker, or skip it.
  5. **Checkpoint:** bigger work goes in rounds; only the next one is planned in detail. After each you see what was made and
     what it cost, and go on, finish, or give feedback (also while it works, or after it's done).
  6. **Feedback:** the brain sorts it, and nothing runs until you approve the sorting. A **tweak** redoes only the tasks you
     tick, a **change of direction** rewrites `brief.md` and plans the next round again, an **idea** waits for a later round.
     Finished work you don't tick stays as it is.
  - The run lives in EdithOS, not in the page: close or reload the tab and it goes on. If EdithOS itself is closed, open
    the run and press Resume. A Space's check command runs after each task and the brain sees the result.
  - Every task costs at least one more call to the brain, so for small things a normal chat is cheaper.
  - **Tools (the plug button):** every AI keeps its own skills. Tick the MCP servers (connectors) each one may use; with
    Full access it may use them all. A connector you don't tick is refused. **Files only** (Claude) leaves out skills and
    connectors: in our test the same small job took about 16k tokens instead of 184k. Good for a brain that only plans
    and checks, or for a worker that only writes files.
  - **Gemini:** making images needs Full access. Blender works without it, but it can run any Python on your computer, so
    only allow it for work you trust.
- **Team:** put several AIs on one prompt in one page, with live steps in each column. Three more ways to work:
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

## Good to know

- **Usage limits:** each prompt uses your normal subscription limits. A team run uses each member's limits, and the merge or relay steps use the lead's again.
- **Terms of service:** this uses each company's own official tool, signed in as you, for prompts you type
  yourself. Run your own copy with your own subscriptions; don't host it for other people, and don't make it run
  jobs on its own. Google says automated or scheduled use of `agy` needs an API key. The app does not log in to the
  chat websites and never reads or reuses the tools' login tokens.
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
