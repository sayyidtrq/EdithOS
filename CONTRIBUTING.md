# Contributing

Thanks for helping. This is a small, local-first app, and a few rules keep it that way.

## Ground rules

- **Official CLIs only.** The app talks to each AI through its company's own command line tool, signed in by the
  user. Never scrape chat websites, and never read, copy or reuse a CLI's login tokens.
- **No dependencies.** Plain Node (22.5+, `node:sqlite` built in), plain HTML, CSS and JavaScript. No npm packages,
  no bundler, no build step, nothing loaded from the internet.
- **Local only.** The server stays on `127.0.0.1`. Changes that weaken the checks in [SECURITY.md](SECURITY.md)
  won't be merged.
- **Plain words in the UI.** Short, common English, sentence case, no exclamation marks.

## Run it

```sh
node server.js          # http://127.0.0.1:4321
```

Edit `public/` and reload the page; restart the server after changing `server.js`, `providers.json` or the other
`.js` files. Check syntax with `node --check server.js`, and run the tests with `node --test`.

## Where things are

| Path | What |
|------|------|
| `server.js` | HTTP server, running the CLIs, parsing their output and live events |
| `providers.json` | One entry per AI. New AIs go here ([docs/PROVIDERS.md](docs/PROVIDERS.md)) |
| `memory.js`, `mcp/memory-server.js` | Shared memory (SQLite) and its MCP server |
| `google.js`, `mcp/google-server.js` | Optional Google Workspace tools and their MCP server |
| `public/` | The web app: `index.html`, `style.css`, and `js/` |
| `public/js/` | Plain scripts (no build step) loaded in order by `index.html`, one per area: `markdown.js`, `core.js`, `chat.js`, `team.js`, `projects.js` and so on. They share one global scope, so a file may only use what earlier files define at load time |
| `test/` | `node --test` checks, such as the Markdown renderer |

## Pull requests

- One change per pull request, on its own branch.
- [Conventional commit](https://www.conventionalcommits.org) titles: `feat(team): ...`, `fix(chat): ...`, `docs: ...`.
- Say how you tested it: which AIs, which OS. If you couldn't test with a real CLI, say so.
- Update `README.md` or `docs/` when you change what the app does.
