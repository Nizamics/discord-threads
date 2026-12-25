# Troubleshooting

## The bot looks offline

That is normal. It works with single web requests and never signs in to the member list.

## Messages above the prompt

| Message | What to do |
| :- | :- |
| `not set up yet` | Type `/plugin`, open **Installed**, choose **discord-threads**, then **Configure options**, and fill in the token and the channel |
| `the bot token doesn't look right` | Copy the token again. It has two dots in it. The Application ID and the Client Secret are something else |
| `the bot token is wrong or was reset` | On the **Bot** page of the Developer Portal, press **Reset Token** and enter the new one |
| `turn on "Message Content Intent"` | Turn it on under **Bot**, **Privileged Gateway Intents**, and press **Save Changes** |
| `the channel should be its link or its ID` | Right-click the channel, **Copy Link**, and paste it whole |
| `the bot isn't in your server yet` | Open the link shown below the message, check that your server is chosen, and press **Authorize**. Then press **💬 Discord…** again. This is [step 3](setup.md#3-add-the-bot-to-your-server) of the setup |
| `the bot can't see the channel` | The channel is private. Open its settings, **Permissions**, **Add members or roles**, and choose the bot |
| `the channel doesn't exist any more` | It was deleted, or the link is wrong. Copy the link of another channel into the options |
| `the bot is missing a permission in the channel` | Compare the bot's permissions with [the list](setup.md#3-add-the-bot-to-your-server). A channel's own settings can take away what the server gives |
| `that is not a normal text channel` | Choose a text channel, not a forum, announcement or voice channel |
| `can't read the thread: …` | It tries again every 4 seconds and loses nothing. If it stays, the rest of the line says why |
| `can't open a new thread: …` | The thread was deleted and a new one could not be made. It keeps trying. The rest of the line says why |
| `the answer was not sent: …` | That one answer did not reach Discord. It is still in the session. Ask for it again if you need it there |

## There is no 💬 button

- Type `/reload-plugins`, or start a new session. A session that was open before you installed the mod doesn't have it yet.
- Type `/plugin`, open **Installed**, and see whether **discord-threads** is on, and whether it shows an error.
- Update Claude Code: the mod needs 2.1.358 or newer.
- In a terminal, the row above the prompt can be folded away: press **Ctrl+X**, then **Ctrl+A**.

## No 👀 on my message

- Is the timer still running? The thread says *⏹* when it ended.
- Is your computer awake and online, with the session open?
- Is it the right thread? Each session listens only to its own.

## 👀, but no answer

Claude is working, or is waiting for you. After 15 seconds of waiting for an answer at the computer, the thread says so.

## Files

| Message | What to do |
| :- | :- |
| `this computer has no curl` | Install it. On Debian or Ubuntu: `sudo apt install curl` |
| `Discord takes 10 MB at most` | Ask Claude to make the file smaller or to split it |
| `it looks like a password or key file` | The mod doesn't send those. Get it another way |
| `the bot is missing the Attach Files permission` | Give the bot that permission in the server or the channel |
| `Couldn't get …` in the thread | The download failed. Send the file again |

Behind a company proxy, `curl` has to be able to reach `discord.com` and `cdn.discordapp.com`.

## Updates don't arrive

Automatic updates are off until you turn them on: `/plugin`, **Marketplaces**, **nizamics-discord**. To update by hand, run this in your shell, then type `/reload-plugins` in open sessions:

```
claude plugin update discord-threads@nizamics-discord
```

## Still stuck?

[Open an issue](https://github.com/Nizamics/discord-threads/issues) with your system, the output of `claude --version`, the version of the mod, and the exact message. Leave out your token and private conversation.
