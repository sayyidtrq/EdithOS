# Handoff prompt: AI Orchestrator

Paste this into Claude Code from inside this folder, or tell it "read PROMPT.md and continue".

---

You're picking up a personal project called **AI Orchestrator**. Read this file and `README.md` first,
then look at the code before you change anything.

## Goal

One local app where I use all my AI subscriptions (Claude, ChatGPT, Gemini) from one place.
It stays on my computer. It is **never deployed**. I use it to speed up my own workflow.

How I use each AI:
- **Gemini:** personal agent and assistant, connected to my Google apps.
- **Claude** (especially Opus): mentor, architect, planner. Better than the others at using skills.
- **ChatGPT:** implementing and coding, plugins, Playwright, automation, testing.

## My requirements

Features:
- One app for all AI providers. It must be easy to **add another AI** when I subscribe to a new one.
- **Default mode (Chat):** I choose the provider and the model, then prompt.
- **Compare mode:** one prompt is sent to every provider so I can compare the answers.

Style and design:
- A main page for the main features.
- Logos for each provider, so it's easy to see which AI is which.
- Plain, simple English in the UI ("English std100": short, common words). Ask me if you think I meant something else.

I'll add more requirements later.

## Hard rules

- **Subscriptions only. I have no API keys.** Don't add anything that needs one unless I ask.
- Use only each company's **official CLI**, signed in with my own account. Never scrape or automate the
  chat websites, and never pull out or reuse the CLIs' login tokens in other tools. Those are against the terms.
- Personal use only: no server deployment, no sharing with others, no scheduled or unattended jobs.
  Google says automated or scheduled use of `agy` needs an API key.
- Keep it local: the server only listens on 127.0.0.1 and refuses requests from other websites.
- **Windows first.** I'm most likely on a Windows laptop (WSL is available). It must also work on Mac and Linux.
- Keep it simple: Node 18+, no extra packages, no build step, unless there's a strong reason.
- Ask me before pushing to GitHub or opening a pull request.

## How it works now (version 2, finished)

- `server.js`: a small Node HTTP server with no packages. It reads `providers.json` on every request and
  runs the CLIs with `spawn`. Each one runs in an empty temporary folder, with Codex in read-only mode.
  - `GET /api/providers` returns the providers and whether each CLI is installed.
  - `POST /api/ask {provider, model, messages}` runs one CLI and returns `{ok, text | error, ms}`.
  - `GET /api/models?provider=` runs the provider's `listModels` command (only Gemini, `agy models`).
  - Chat memory: the CLIs are one-shot, so earlier messages are put into the prompt as a transcript.
  - Windows: npm installs CLIs as `.cmd` wrappers. The server reads the wrapper, finds the real `.js`
    and runs it with Node directly, so prompts with quotes or line breaks don't break in cmd.exe.
    `.exe` files run directly. It only falls back to cmd.exe if neither works.
- `providers.json`: one entry per AI (command, args, how the prompt is passed, output format,
  models, logo, color, "good for" note). Field reference is in README.md.
  - Claude: `claude -p --output-format text`, prompt on stdin, models `opus`, `sonnet`, `haiku`.
  - ChatGPT: `codex exec - --skip-git-repo-check --ephemeral --sandbox read-only`, prompt on stdin,
    models `gpt-6.2-astra`, `gpt-6.2-sol`, `gpt-6.1-terra`, `gpt-6-luna` (from OpenAI's Codex models page, Dec 2026).
  - Gemini: `agy -p {prompt} --output-format json`, reads `.response`. Antigravity CLI replaced Gemini CLI in June 2026.
- `public/`: `index.html`, `style.css`, `app.js` (plain JS). There's a sidebar with Chat and Compare and
  a saved chat list (in browser localStorage). Chat has provider buttons with logos, a model menu with
  "Other model...", Markdown answers and a Copy button, and you can switch AI mid-chat. Compare has
  checkboxes and a model per provider, side-by-side columns, and "Continue in chat".
- `public/logos/`: simple stand-in SVG marks I drew. They're not the official logos.
- `start.bat`: Windows launcher. It checks for Node, starts the server and opens the browser.

## What has been tested, and what hasn't

- Tested on Linux with **stand-in scripts** instead of the real CLIs: the API endpoints, error messages
  for missing or signed-out tools, path safety, and a headless Chrome run of Chat (including switching AI)
  and Compare. The Windows `.cmd` wrapper parsing was tested against real npm wrapper text.
- **Not tested yet:** the real CLIs with my real accounts, and running on real Windows.
  **Do this first.** Install and sign in to each CLI, run `start.bat`, try each AI in Chat and Compare,
  and fix whatever breaks. These things are most likely to need fixing:
  - The exact output of `agy` (JSON shape, and the format of `agy models`).
  - Whether `codex exec` prints anything other than the final answer on stdout.
  - Whether the Claude Code CLI needs extra flags in a non-git temporary folder.
  - The model names, which change often. Check the current docs.

## Ideas for next steps (ask me before starting big ones)

1. Live typing (stream answers): `claude --output-format stream-json`, `agy --output-format stream-json`, `codex exec --json`.
2. Real chat sessions instead of re-sending the transcript: `claude --resume`, `codex exec resume`, agy `conversation_id`.
3. Send a prompt "to the right AI" by task type (plan → Claude, code → ChatGPT, Google stuff → Gemini).
4. A Stop button that cancels a running answer.
5. Export a chat or comparison to Markdown.
6. Optional: a `git init` and a private GitHub repo (ask me first).
