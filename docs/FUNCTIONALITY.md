# What AI Orchestrator can and can't do

Tested on Windows 11 on 6 December 2026, with Claude Code (Sonnet 5.5 and Haiku 5.5), Codex (GPT-6 Luna on a
ChatGPT plan) and Antigravity CLI (Gemini, default model). Each check went through the app's own `/api/ask` in a
throwaway folder. File results were checked on disk, not taken from the AI's answer.

## What each AI can do through the app

| Task | Claude | ChatGPT (Codex) | Gemini (agy) |
|------|--------|-----------------|--------------|
| Answer, keep a session, continue it later | Yes | Yes | Yes |
| Read files in the chat's folder | Yes | Yes | Yes |
| Read an image file in the folder | Yes ("Red", read directly) | Yes, slowly (worked out "Blue" with shell commands, 37 s) | Yes ("Red") |
| Create a file | **No**: write permission refused | **No**: read-only sandbox | Yes (file created) |
| Edit a file | **No**: Edit and shell append refused | **No**: read-only sandbox | Yes (line appended) |
| Run a shell command (`node --version`) | Yes | Yes | Yes |
| Search the web | Yes (WebFetch of nodejs.org) | Yes | Yes |
| Make images or video | No | No | Yes: in your earlier chat it made `ai_video.mp4` (261 s) |
| Show live steps in the activity panel | Yes: tools and thinking. Text comes in whole blocks | Yes: commands, searches, messages | Yes: tools, and text word by word |
| Stop mid-answer | Yes (the tool's processes are killed) | Yes | Yes |
| Time for a small task | 10 to 17 s | 10 to 25 s | 18 to 50 s |

Why Claude can't write: in `-p` mode Claude Code can't ask you for permission, so anything your Claude Code
settings would ask about is refused. To let it edit in a project, allow `Edit` and `Write` (and the Bash commands
you want) for that folder in Claude Code's own settings, for example `.claude/settings.json` in the project.
The app doesn't change those settings for you.

Why ChatGPT can't write: the app runs Codex with `--sandbox read-only` on purpose. It can still run read-only
commands.

## What the app itself can do

- **Chat** with any of the three, switch AI mid-chat (the new one gets the earlier messages), pick a model and an effort level.
- **Compare** one prompt across all three, with live steps in each column and the fastest marked.
- **Live activity panel** while an AI works: session id, steps, timer, Hide and Stop. It closes when the answer is in.
- **Sessions:** each chat keeps a real CLI session per AI. You can continue a session in a terminal with the copied
  command, and open existing sessions from the Sessions page (Claude also shows its earlier messages).
- **Projects:** add local folders, browse, edit and save text files, preview images, video, audio and PDF, create and
  rename files and folders, open them in File Explorer or VS Code, start a chat in a folder. Changes made on disk
  (by an AI or another program) show up within about 4 seconds, and `file:///` links in answers open the file.
- **Slash commands:** `/model`, `/effort`, `/folder`, `/skills` (Claude's 134 skills and 185 commands), `/usage`
  and more. Other `/text` goes to the AI as it is.
- **Usage page:** answers per day and per AI, time and tokens, plus plan limits for Claude and Gemini.

## What it can't do (yet, or by design)

- **No attachments from the browser.** You can't paste or upload an image or file into the chat box. Put the file in
  the chat's folder (or a project) and ask about it by name.
- **No permission prompts.** The tools run non-interactively, so a Claude action that needs your approval is refused
  instead of asking. See above for how to allow it.
- **Sessions don't appear in the Claude, ChatGPT or Gemini desktop and web apps.** They belong to the command line
  tools. Continue them in a terminal (`claude --resume <id>` in the same folder).
- **ChatGPT's default model fails** with a ChatGPT sign-in when your Codex config names a model the plan doesn't allow
  (`gpt-6.2-astra` here). Pick GPT-6 Luna in the app.
- **Fable 5.2 needs usage credits** on your Claude plan.
- **Gemini and very long chats:** agy takes the prompt on the command line, so the oldest messages are dropped
  past about 30,000 characters.
- **No deleting files** from Projects, on purpose. Delete in File Explorer.
- **Chats live in this browser only.** Clearing browser data removes them. The usage log and project list are in `data/`.
- **No scheduled or unattended runs, no access from other devices.** By design: personal use on this computer only.
- **Not tested here:** MCP servers inside the tools, and Codex image generation.
