# AI Orchestrator

One local app for all your AI subscriptions. It runs only on your computer and is never deployed.

- **Chat:** pick an AI (Claude, ChatGPT, Gemini) and a model, then chat. You can switch AI in the
  middle of a chat, and the new one sees the earlier messages. For example, plan with Claude Opus, then
  switch to ChatGPT to write the code.
- **Compare:** send one prompt to every AI you pick and see the answers side by side.
  "Continue in chat" turns any answer into a chat.
- **Add more AIs later** by editing `providers.json`. No code changes needed.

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

- **Windows:** double-click `start.bat`. Keep the black window open while you use the app.
- **Mac or Linux:** run `node server.js` in this folder.

Then go to http://127.0.0.1:4321

Options: `PORT=5000` changes the port. `TIMEOUT_MS=600000` gives slow answers more time (the default is 5 minutes).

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
| `output` | `text` (use what the tool prints) or `json:field` (read that field from JSON output) |
| `models` | Models in the dropdown. `""` means the tool's default. You can also type any model in the app ("Other model...") |
| `listModels` | Optional. Arguments that make the tool print its models, for example `["models"]`. Adds a ↻ button |
| `login` | Help text shown if the tool is missing or signed out |

The logos in `public/logos/` are simple stand-ins. Put the official logo files there with the same names if you prefer.

## Good to know

- **Usage limits:** each prompt uses your normal subscription limits. Compare uses all of them at once.
- **Terms of service:** this uses each company's own official tool, signed in as you, for prompts you
  type yourself. That's what these tools are made for. Don't share the app with other people, don't run
  it on a server, and don't make it run jobs on its own. Subscriptions are for personal use, and Google
  says automated or scheduled use needs an API key. The app does not log in to the chat websites.
- **Safety:** each tool runs in an empty temporary folder (Codex in read-only mode), so it can't change
  your files. The app only accepts connections from your own computer.
- **Chats** are saved in your browser only. Clearing browser data deletes them.
- **Speed:** these tools are coding assistants, so they take a few seconds to start (often 5 to 20 seconds).
  Answers show up when they're complete. Live typing is not supported yet.
- **Chat memory:** the tools answer one message at a time, so the app sends the earlier messages with each
  new one. Very long chats get slower and use more of your limits. Start a new chat when the topic changes.

- **ChatGPT models:** with a ChatGPT sign-in, Codex only allows some models. If "Default" fails with
  "model is not supported", pick GPT-6 Luna, or change the `model =` line in `%USERPROFILE%\.codex\config.toml`.
- **Gemini and long chats:** `agy` takes the prompt on the command line, which has a size limit, so in
  very long chats the oldest messages are left out for Gemini.

### Windows tips
- Install and run everything on Windows itself, not inside WSL, so the tools and the app use the same sign-ins.
- If PowerShell says "running scripts is disabled", use Command Prompt, or run
  `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once.
- If Claude Code asks for Git for Windows, install it from https://git-scm.com
