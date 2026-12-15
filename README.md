# EdithOS

One local app for the AI subscriptions you already pay for. Chat with Claude, ChatGPT and Gemini from one page,
switch between them mid-chat, or put several on one prompt as a team. It runs each company's **official command
line tool**, signed in with your own account, so it needs **no API keys**.

It runs only on your computer (127.0.0.1). There is no server to deploy and nothing is loaded from the internet.

> **Not affiliated with Anthropic, OpenAI or Google.** Claude, ChatGPT, Codex, Gemini and Antigravity are
> trademarks of their owners. This app only starts their official CLIs; it never scrapes the chat websites and
> never reads or reuses the CLIs' login tokens.

## What it does

- **Chat** with any AI and any model, and switch AI mid-chat: the new one sees the earlier messages.
- **Auto:** each message goes to the AI that fits the prompt and still has plan left.
- **Spaces:** presets like Skripsi or IELTS: instructions on every prompt, memory tags, AI, model and folder.
- **Schedules:** prompts that run by themselves at a set time, like a morning brief, each into its own chat.
- **Board:** a kanban of things to do; the morning brief and any AI add cards with `[task: ...]`.
- **Review a diff:** `/diff <PR link | branch>` attaches the diff with a review prompt; fixes land on the Board.
- **Ctrl+K:** jump to any page, chat, Space, schedule or card.
- **Ask EdithOS from Claude Desktop:** an MCP server hands a prompt and its context to any AI in EdithOS.
- **Team:** several AIs on one prompt, side by side, as a relay, or answered and then merged by a lead.
- **Real sessions:** each chat keeps a session in every tool, and you can continue it in a terminal.
- **Shared memory:** facts every AI can use, in SQLite, also as an MCP server for the CLIs themselves.
- **Connectors:** see each AI's MCP servers and allow or turn them off per chat.
- **Projects:** browse and edit your folders, and start a chat that works in one.
- **Attachments, templates, prompt history** (Up arrow, Ctrl+R), Markdown prompts and a side chat.
- **Usage:** answers, tokens and time per AI, and what's left on each plan.
- **Google (optional):** Gmail, Calendar, Drive and Tasks for Gemini with your own OAuth client. Sending mail
  and creating events wait for your approval.

All features in detail: [docs/FEATURES.md](docs/FEATURES.md). What each AI can and can't do through the app:
[docs/FUNCTIONALITY.md](docs/FUNCTIONALITY.md).

## Requirements

- **Node.js 22.5 or newer** (18 works, but chats and memory then stay in the browser instead of SQLite).
  No packages to install, no build step.
- At least one of these CLIs, installed and signed in:

| AI      | Tool | Sign in with | Install |
|---------|------|--------------|---------|
| Claude  | `claude` (Claude Code) | Claude Pro or Max | `npm install -g @anthropic-ai/claude-code`, then run `claude` |
| ChatGPT | `codex` (Codex CLI) | ChatGPT Plus or Pro | `npm install -g @openai/codex`, then `codex login` |
| Gemini  | `agy` (Antigravity CLI) | Google AI Pro or Ultra | https://antigravity.google/docs/cli/install, then run `agy` |

Check that each one answers: `claude -p "hi"`, `codex exec --skip-git-repo-check "hi"`, `agy -p "hi"`.
An AI that isn't installed shows faded; the others still work.

Developed and tested on **Windows**. Mac and Linux should work (`node server.js`) but are less tested;
reports are welcome.

## Quick start

```sh
git clone https://github.com/sayyidtrq/EdithOS.git
cd EdithOS
node server.js        # then open http://127.0.0.1:4321
```

On Windows you can also run `.\start.ps1` in PowerShell (opens the browser; `-Port 5000`, `-NoBrowser`,
`-Install` adds an `edith` command) or double-click `start.bat`. Press Ctrl+C to stop.

| Setting | Default | What it does |
|---------|---------|--------------|
| `PORT` | `4321` | Port on 127.0.0.1 |
| `TIMEOUT_MS` | 5 minutes | Stop an AI after this long with no output |
| `MAX_RUN_MS` | 30 minutes | Longest one answer may take |
| `OPEN_BROWSER` | off | `1` opens the app in your browser when it starts |

Your chats, memory, usage log and Google sign-in are kept in `data/`, which is never committed.

## Add another AI

Every AI is an entry in [providers.json](providers.json): the command to run, its arguments, and where the answer
is in its output. Add one without touching the code: see [docs/PROVIDERS.md](docs/PROVIDERS.md).

## Safety

The app can let an AI run commands on your computer (the **Full access** level, off by default and asked for per
chat). So it only listens on 127.0.0.1, refuses requests from other websites and other host names, and keeps file
access inside the folders you add. **Don't expose it to a network.** See [SECURITY.md](SECURITY.md).

## Terms of use

Each person runs their own copy with their own subscriptions, for prompts they type themselves, which is what these
CLIs are for. Don't host it for other people or make it run jobs on its own. Google says automated or scheduled use
of `agy` needs an API key.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first: no dependencies, no build
step, and plain words in the UI.

## License

[MIT](LICENSE)
