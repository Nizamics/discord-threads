# How it works

```
 Discord thread  <──────>  Discord  <──────>  the mod in your Claude Code session
 (you, anywhere)          (your bot)          (your computer, which stays on)
```

While the timer runs, the mod posts Claude's answers to the session's thread and looks for new messages there every 4 seconds. It uses ordinary web requests to Discord, so no port is opened on your computer and there is no server in between.

Your computer has to stay on and awake, with the session open.

## The timer

- **💬 Discord…** asks for minutes, opens the session's thread and starts the timer.
- **■ Stop Discord** shows the time left and how many messages went each way. Pressing it ends the connection.
- When the time is up, the thread says so. Messages written after that are never acted on, even if your computer was asleep at the time and wakes later.
- If Claude is still working on something you asked from Discord when it ends, that one answer is still posted.
- The timer belongs to one session. Your other sessions are not connected until you press the button there.

## Threads

- Each session has a thread of its own, named after the session, the computer and the start of the session ID. Connecting the same session again uses the same thread.
- What was written in the thread while the timer was off is not acted on.
- **A closed (archived) thread** opens again with the next message from either side.
- **A deleted thread** is made again within a few seconds, as often as it is deleted, for as long as the timer runs. Everyone who wrote in the old one is mentioned in the new one, and an answer or file that was on its way is sent again there. The old messages are gone. Only the timer ends the conversation.

## What you write

- **Everyone who can write in the thread is heard.** Bots and webhooks are ignored.
- 👀 means this session has your message. If Claude is busy, it is taken up after the current turn.
- Claude receives your words as you wrote them, as if you had typed them at the computer. It is not told who wrote them, so when several people write in one thread, Claude takes them for one person. Say who you are if it matters.
- Several messages written in a row are handed over together.
- A message that starts with a file path gets a dash in front (`- /path/to/file`), because Claude Code doesn't let a mod hand over text that starts with `/`.
- A message you forward is marked as somebody else's words.
- Commands such as `/compact` work only at the computer. The thread says so.
- Stickers and polls don't reach Claude.

## What Claude answers

- First a card with the session, model, folder and session ID, then the answer as normal messages, which you can copy on a phone.
- Discord takes 2,000 characters in a message. A longer answer is split at line breaks, with code blocks kept intact, and also comes whole as `answer.txt`. After five messages, the rest is only in the file.
- Tables are shown as text in columns, because Discord has no tables.
- Only the final answer of each turn is posted, not the steps in between. While the timer runs, this includes answers to what is typed at the computer.

## When Claude needs you

If Claude asks a question or for permission and nobody responds at the computer for 15 seconds, the thread says *⏸ Claude is waiting for an answer at the computer*. **It can only be answered there.** Before you leave, choose a permission mode that suits the work, and read [Security](security.md) first.

## Files

**From Discord to Claude.** Attach anything: photos, PDFs, videos, archives. The file is saved on your computer in the session's temporary folder, and Claude is told where. Claude can look at pictures and read documents, but it can't watch a video by itself.

**From Claude to Discord.** Ask for it: *"send me the report"*. Claude uses the mod's tool, `send_file_to_discord`, and Claude Code may ask you to allow it the first time.

- Up to 10 MB for each file, which is Discord's limit, and up to 10 files at a time.
- A folder is sent as a zip, without `.git` and `node_modules`. On a Linux system with neither Python nor `zip`, it is a `.tar.gz`.
- Files that look like passwords or keys are refused, and left out of folders. Claude says which.

## Notifications

A notice mentions whoever wrote last in the thread. Before anyone has written, it mentions the people in **Who to notify**, or the bot's owner if that is empty. This decides only who gets a notification, not who may write.

Claude's answers mention nobody. A thread you have been mentioned in, or have written in, notifies you by your own Discord settings.

## Systems

| | Chat | Files | Folders |
| :- | :- | :- | :- |
| Windows 10 and 11 | yes | yes | zip |
| macOS | yes | yes | zip |
| Linux, WSL | yes | needs `curl` | zip with Python 3 or `zip`, else `.tar.gz` |

The automatic tests run on all three for every change.
