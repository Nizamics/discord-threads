# Setting up the bot

You do this once. It takes about 10 minutes and costs nothing. At the end you have a **bot token** and a **channel link**, the two things the mod asks for.

The bot is a mailbox. The mod on your computer posts to it and reads from it. The bot is not a program that runs somewhere, so **it always looks offline in Discord. That is normal.**

## 1. Choose a server and a channel

Use a server where you may add bots, or make a new one: in Discord, press **+** in the server list, then **Create My Own**.

Everyone who can write in the channel's threads can talk to Claude on your computer. For your own use, make a **private channel**: press **+** next to *Text Channels*, choose **Text**, and turn on **Private Channel**.

It has to be a normal text channel, not a forum, announcement or voice channel.

## 2. Make the bot

1. Open the [Discord Developer Portal](https://discord.com/developers/applications) and sign in.
2. Press **New Application**, give it a name such as `Claude`, and create it. The name is what people see in Discord.
3. Open **Bot** in the menu on the left.
4. Scroll to **Privileged Gateway Intents** and turn on **Message Content Intent**. Press **Save Changes**. Without it, Discord hides the text of messages from the bot.
5. On the same page, press **Reset Token**, confirm, and **Copy** the token. Discord shows it only once. If you lose it, reset it again.

> [!WARNING]
> The token is the bot's password. Don't post it, send it, or put it in a repository. Paste it only into the mod's setup screen.

## 3. Add the bot to your server

1. In the Developer Portal, open **General Information** and copy the **Application ID**.
2. Put it in place of `APPLICATION_ID` in this address, and open the address in your browser:

   ```
   https://discord.com/oauth2/authorize?client_id=APPLICATION_ID&scope=bot&permissions=309237763136
   ```

3. Choose your server and press **Authorize**.

If you skip this step, the mod tells you when you press **💬 Discord…**, and shows this link with your Application ID already in it.

The number asks for exactly these permissions:

| Permission | What for |
| :- | :- |
| View Channels | To see the channel |
| Send Messages | To post |
| Create Public Threads | To open a thread for each session |
| Send Messages in Threads | To post Claude's answers |
| Read Message History | To read what you write |
| Embed Links | For the card above each answer |
| Attach Files | To send files |
| Add Reactions | For the 👀 |

**If your channel is private,** also let the bot in: open the channel's settings, **Permissions**, **Add members or roles**, and choose the bot.

## 4. Copy the channel link

- **Computer:** right-click the channel and choose **Copy Link**.
- **Phone:** hold the channel, then choose **Copy Link**.

It looks like `https://discord.com/channels/123…/456…`.

## 5. Install the mod

In a Claude Code session, type:

```
/plugin install discord-threads --marketplace Nizamics/discord-threads
```

Paste the token and the channel link into the setup screen. Then press **💬 Discord…** above the prompt, enter `10`, and watch the channel: a thread appears within a few seconds and mentions you. If a red line appears instead, look it up in [Troubleshooting](troubleshooting.md).

## Recommended: keep the bot to yourself

By default, anyone who knows your Application ID can add your bot to their own server. That gives them no access to your threads or your computer, but you can rule it out:

1. In the Developer Portal, open **Installation** and set **Install Link** to **None**. Save.
2. Open **Bot** and turn off **Public Bot**. Save.

## More computers, more people

**Your other computer.** Install the mod there and enter the **same token and channel**. Give each computer a name in **Name of this computer**, so you can tell the threads apart. You don't need a second bot.

**A team that trusts each other.** One bot in the team's server can serve everyone: each person enters the same token and channel, and their own user ID in **Who to notify**. Know what that means: everyone in the channel can write to everyone's sessions, and everyone who has the token can read every channel the bot can see.

**People who should stay separate.** Each makes a bot of their own, with a private channel. Then nobody can reach anyone else's sessions, and a leaked token affects only its owner.

### Finding a user ID

In Discord, open **Settings**, **Advanced**, and turn on **Developer Mode**. Then right-click a person (or open their profile on a phone and press **⋯**) and choose **Copy User ID**.
