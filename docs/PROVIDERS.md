# Add a new AI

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
| `slimArgs` | Optional. Arguments for calls that need no tools or files (the brain's questions), to save tokens |
| `leanArgs` | Optional. Arguments for Files only in Orchestrate: no skills, plugins or MCP, just reading and writing files |
| `mcp.allowArgs`, `mcp.allowEach`, `mcp.allowRule` | How this tool allows an MCP server for one run: one argument for all (`{tools}`), arguments per server (`{name}`), or an agy permission rule. `mcp.allowOnly` limits a server to some tools |
| `workerNote` | Optional. A short note next to this AI as a worker, shown without Full access |
| `events` | How to read the tool's live events for the activity panel: `claude-stream`, `codex-json` or `agy-stream` (needs `output: "jsonl"`) |

The logos in `public/logos/` are simple stand-ins, not the companies' official logos.
