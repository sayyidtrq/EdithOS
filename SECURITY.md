# Security

AI Orchestrator starts AI command line tools that can read files and, with the **Can edit files** or
**Full access** levels, change files and run commands as your user. Treat it like a terminal.

## How it is meant to run

- On your own computer only. The server listens on `127.0.0.1` and that is not configurable.
- It refuses requests whose `Origin` is another website, and requests whose `Host` is not `127.0.0.1` or
  `localhost` (DNS rebinding).
- File access is limited to the project folders you add, the chat folders you pick and the app's temp folder.
  Previews of attachments are served only from `.ai-attachments` folders.
- Full access is off by default, asked for per chat, and never turned on by the app itself.
- Your chats, memory, usage log and Google sign-in stay in `data/` on your computer.

## Please don't

- Put it behind a reverse proxy, tunnel (ngrok, Cloudflare Tunnel and the like) or port forward.
- Change `HOST` in `server.js` to `0.0.0.0` or a network address. Anyone who can reach it could run commands on
  your computer.
- Share your `data/` folder: it holds your chats, memories and, if you set up Google, your OAuth tokens.

## Reporting a vulnerability

Please report it privately with GitHub's **Report a vulnerability** button on the
[Security tab](https://github.com/sayyidtrq/ai-orchestrator/security), not in a public issue. Say what an attacker
can do and how to reproduce it. You'll get an answer within a week.

Only the latest release is supported.
