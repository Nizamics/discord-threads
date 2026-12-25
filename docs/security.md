# Security

## Who can control Claude

**Everyone who can write in the thread can tell Claude what to do on your computer**, as if they were typing at your keyboard. The mod does not check who they are, and Claude is not told. The people who run the Discord server decide who gets into the channel, and so who can write.

The threads are public threads: whoever can see the channel can open them, and usually write in them.

- Use a private channel, and let in only people you would let use your computer.
- Look at the channel's permissions when people join or leave.
- Set the timer for as long as you need, not longer.

## What Claude may do

Claude Code's permission mode applies as always. In the default mode, Claude asks at the computer before it does something risky, and nobody in Discord can answer that for you. If the session runs in a mode that doesn't ask, nothing stands between the thread and your computer. **Don't combine bypassing permissions with a channel other people can write in.**

Someone in the thread can also pass on text or files made by others, and those can contain instructions meant to mislead Claude. Treat what is sent there with the same care as anything else you give Claude.

## What the mod never sends

The file tool refuses files that look like secrets, by name (`.env`, `credentials.json`, `id_ed25519`, `*.pem`), by place (`.ssh`, `.aws`, password stores) and by content (private keys). They are left out of folders too.

This is a safety net against accidents. It can't recognise every secret, and it doesn't cover what Claude writes in an answer.

## Where things are kept

| What | Where |
| :- | :- |
| Bot token | Claude Code's credential store: the Keychain on macOS, a file in your Claude Code folder on Windows and Linux |
| Channel, notification and name options | Claude Code's `settings.json` |
| Which thread belongs to which session | The mod's own storage in your Claude Code folder |
| Files sent from Discord | The session's temporary folder on your computer |
| Messages, answers and sent files | Discord, under its terms, until you delete them |

The mod contacts only Discord. It collects nothing, and nothing goes to Nizamics.

## If the token leaks

Whoever has the token can read and write everywhere the bot can, so they can also write in your threads. Then:

1. Press **■ Stop Discord** in every connected session.
2. In the [Developer Portal](https://discord.com/developers/applications), open your application, **Bot**, and press **Reset Token**. The old one stops working at once.
3. Enter the new one: `/plugin`, **Installed**, **discord-threads**, **Configure options**.

The mod ignores messages from bots, so a stolen token alone can't be used to give Claude instructions through it. It can still be used to read your threads.

## Reporting a vulnerability

Please don't open a public issue. Use [Report a vulnerability](https://github.com/Nizamics/discord-threads/security/advisories/new) in the repository's **Security** tab.
