# Development

The mod is a [Claude Code plugin](https://code.claude.com/docs/en/plugins) made of one hooks module. It has no dependencies and no build step.

## Layout

| File | What it does |
| :- | :- |
| `.claude-plugin/plugin.json` | The manifest: version, setup screen, the one host it contacts |
| `.claude-plugin/marketplace.json` | Makes this repository installable |
| `hooks/index.tsx` | Hooks each event and hands it on |
| `hooks/bridge.tsx` | The timer, the button, and the conversation |
| `hooks/discord.ts` | The calls to Discord |
| `hooks/format.ts` | Turns an answer into messages Discord takes |
| `hooks/files.ts` | Files both ways, and the guard against sending secrets |
| `hooks/settings.ts` | Reads the setup screen's values |
| `types/index.d.ts` | The values the mod keeps during a session |

## Try a change

```
git clone https://github.com/Nizamics/discord-threads
claude --plugin-dir ./discord-threads
```

Disable the installed copy first, so the button isn't there twice: `/plugin`, **Installed**. After a change, type `/reload-plugins`.

## Test

```
claude plugin validate .
claude plugin test .
node tests/real/run.mjs
```

- `claude plugin test` runs the mod against a made-up Discord and a made-up disk, as Windows, Linux and macOS each.
- `tests/real/run.mjs` sends and receives real files with your system's own `curl` and `tar`, against a small stand-in for Discord on your computer. The names are in Arabic, because that is where Windows breaks.

Neither needs a login, a bot or the internet. GitHub runs all three commands on Windows, Linux and macOS for every push and pull request.

Rules worth keeping:

- Whatever `$.fs` can do, it does. Another program needs a good reason and has to exist on all three systems.
- Nothing secret, and no name from outside, goes on a command line.
- A test for a fix should fail without it.

## Release

1. Raise `version` in `.claude-plugin/plugin.json`. **Without a new version, nobody gets the update.**
2. Say what changed in `CHANGELOG.md`, in words a user understands.
3. Push to `main` once the tests are green. Try risky changes on a branch first, because `main` is what people install.

People with automatic updates on get it within about 10 minutes of their first message in a new session. It is used from the next session on, or after `/reload-plugins`.
