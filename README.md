# Discord Threads for Claude Code

Talk to a Claude Code session from Discord. Press a button, choose how long, and the session gets its own Discord thread: Claude's answers appear there, and what you write there goes back to Claude. Files travel both ways.

Leave your desk, keep the conversation.

- **One thread per session.** Run as many sessions as you like, on as many computers as you like. A message always reaches the session whose thread it is written in.
- **On a timer.** It runs for the minutes you choose and stops by itself. Nothing is connected until you press the button.
- **Files both ways.** Send photos, documents and videos to Claude, or ask Claude to send you a file or a whole folder.
- **No server to run.** The mod talks straight to Discord with your own bot. Nothing passes through us.
- **Windows, macOS and Linux.**

> [!IMPORTANT]
> Everyone who can write in the thread can give Claude instructions on your computer. Whom you let into the channel is the access control. Read [Security](docs/security.md) before you start.

## What you need

| | |
| :- | :- |
| Claude Code | 2.1.358 or newer, signed in with your own account |
| A Discord server | One where you may add a bot. Making a new, private one is free |
| A Discord bot | Your own. You make it once, in about 10 minutes: [Setting up the bot](docs/setup.md) |
| `curl` | Only for files. Part of Windows 10 and 11 and macOS, and on most Linux systems |

## Install

1. [Set up your Discord bot](docs/setup.md): make the bot, then **add it to your server**. Making it is not enough: a bot sees a server only after it has been added there. You end up with two things: the **bot token** and the **channel link**.

2. In a Claude Code session, type:

   ```
   /plugin install discord-threads --marketplace Nizamics/discord-threads
   ```

   Answer `y` to add the marketplace, choose where to install it, and fill in the setup screen:

   | Option | What to enter |
   | :- | :- |
   | Discord bot token | The token from step 1. It is kept in Claude Code's credential store, not in a settings file |
   | Discord channel | The channel link from step 1 |
   | Who to notify | Optional. Discord user IDs to mention when a session connects. Empty: the bot's owner |
   | Name of this computer | Optional. Shown on this computer's threads, for example `Office PC` |

3. Turn on automatic updates, which are off for every marketplace you add yourself: type `/plugin`, open **Marketplaces**, choose **nizamics-discord**, and turn on auto-update.

In the Claude desktop app, where `/plugin` isn't available, run the same install line in a terminal as `claude plugin install discord-threads --marketplace Nizamics/discord-threads`, and set the options in a terminal session. The mod then works in the app's Code tab too.

To change an option later, type `/plugin`, open **Installed**, choose **discord-threads**, then **Configure options**.

## Use

1. Press **💬 Discord…** above the prompt and enter the minutes, for example `60`. If the bot isn't in your server yet, the mod shows the link that adds it.
2. Discord notifies you: *🟢 Connected for 60 min.* Open the thread and write.
3. A 👀 on your message means Claude has it. The answer follows in the same thread.
4. Press **■ Stop Discord** to end early, or let the time run out.

Things to try in the thread:

- `Run the tests and tell me what fails`
- A screenshot, with `Why does this page look like this?`
- `Send me the report you just made`

[How it works](docs/how-it-works.md) covers every case: long answers, several people, closed and deleted threads, and what happens when the time is up.

## Documentation

| Page | What is in it |
| :- | :- |
| [Setting up the bot](docs/setup.md) | Making the bot, step by step, and connecting more computers or people |
| [How it works](docs/how-it-works.md) | Everything the mod does, and its limits |
| [Security](docs/security.md) | Who can do what, what is stored where, and what to do if a token leaks |
| [Troubleshooting](docs/troubleshooting.md) | Every message the mod shows, and what to do about it |
| [Development](docs/development.md) | How the code is laid out, how to test it, and how to release |
| [Changelog](CHANGELOG.md) | What changed in each version |

## Uninstall

```
/plugin uninstall discord-threads
```

Then delete the bot in the [Discord Developer Portal](https://discord.com/developers/applications), or remove it from your server. Threads that exist stay in Discord until you delete them.

## About

Made by [Nizamics](https://github.com/Nizamics). This is an independent mod. It is not made or endorsed by Discord or Anthropic.

Free to use, change and share under the [MIT License](LICENSE).

Found a problem? [Open an issue](https://github.com/Nizamics/discord-threads/issues). Leave tokens and private conversation out of it.
