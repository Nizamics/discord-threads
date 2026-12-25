// The conversation between a session and its Discord thread, for as long as the timer runs.
//   💬 Discord…     -> asks for minutes, opens the session's thread and starts the timer
//   ■ Stop Discord  -> shown while it runs, with the time left
//
//   out: each answer goes to the thread as a card (session, model, folder) and then as normal
//        messages, which Discord's Copy Text works on (it does not on cards)
//   in:  what anyone writes in the thread becomes a prompt; 👀 means this session has it
//
// Only the timer ends the conversation: a thread deleted while it runs is made again.
import { atom, read, update } from 'claude-code'
import { connect, openThread, post, react, readNew, say, ThreadGone, type Bot, type Incoming } from './discord'
import { FILE_TOOL, isReceived, saveFiles, sendFiles, sizeText } from './files'
import { split, tablesToCode } from './format'
import { readSettings, type Settings } from './settings'

const until = atom({ plugin: 'discord-threads', key: 'until' } as const, null)
const isAsking = atom({ plugin: 'discord-threads', key: 'isAsking' } as const, false)
const errorMsg = atom({ plugin: 'discord-threads', key: 'error' } as const, null)
const nowAtom = atom({ plugin: 'discord-threads', key: 'now' } as const, 0)
const sent = atom({ plugin: 'discord-threads', key: 'sent' } as const, 0)
const received = atom({ plugin: 'discord-threads', key: 'received' } as const, 0)
const thread = atom({ plugin: 'discord-threads', key: 'thread' } as const, null)
const cursorAtom = atom({ plugin: 'discord-threads', key: 'cursor' } as const, null)
const readError = atom({ plugin: 'discord-threads', key: 'readError' } as const, null)
const writers = atom({ plugin: 'discord-threads', key: 'writers' } as const, []) // the latest is last

const MINUTE = 60_000
const MAX_PARTS = 5 // a longer answer goes on in the file alone, not to flood the thread
const NO_LINK_PREVIEWS = 1 << 2 // message flag: SUPPRESS_EMBEDS
const COLOR = 0xd97757
const POLL_MS = 4000 // how often the thread is read while the timer runs
const WAITING_MS = 15_000 // how long a prompt waits at the computer before Discord hears of it
const PAUSE_MS = 400 // between the messages of one answer
const COMMAND = /^\/[\w:-]+(\s|$)/ // /compact, but not /Users/me/file.pdf

let settings: Settings = readSettings({})
let bot: Bot | null = null
let isStarting = false
let isTicking = false
let isOwed = false // the running turn came from Discord: its answer goes back even if time ran out
let waitingFor: string | null = null
let waits = 0
let sending: Promise<void> = Promise.resolve() // answers go out one after another
let reopening: Promise<unknown> = Promise.resolve()

const reason = (err: unknown) => (err instanceof Error ? err.message : String(err))

export function configure(options: Readonly<Record<string, unknown>>) {
  settings = readSettings(options)
}

async function isOn($: any): Promise<boolean> {
  const end = await read($, until)
  return end !== null && (await $.clock.now()) < end
}

async function getBot($: any): Promise<Bot> {
  if (settings.problem) throw new Error(settings.problem)
  return (bot ??= await connect($, settings.token, settings.channelId, settings.serverId))
}

// ---- The session, as Discord shows it ----

// The name given with /rename, else Claude's own title for the session.
async function sessionName($: any): Promise<string | null> {
  try {
    const { transcriptPath } = await $.session.info()
    if (!transcriptPath) return null
    const { size } = await $.fs.stat(transcriptPath)
    const offset = Math.max(0, size - 2 * 1024 * 1024)
    const tail = String(await $.fs.read(transcriptPath, { offset, length: size - offset }))
    const last = (re: RegExp) => {
      const found = [...tail.matchAll(re)].pop()?.[1]
      return found ? String(JSON.parse(`"${found}"`)) : null
    }
    return last(/"customTitle":"((?:[^"\\]|\\.)*)"/g) ?? last(/"aiTitle":"((?:[^"\\]|\\.)*)"/g)
  } catch {
    return null
  }
}

// The name from the setup screen, else the Claude Code profile: ~/.claude-work -> claude-work.
async function computerLabel($: any): Promise<string> {
  if (settings.label) return settings.label
  const dir = await $.env.get('CLAUDE_CONFIG_DIR')
  return String(dir ?? '').split(/[\\/]/).filter(Boolean).pop()?.replace(/^\.+/, '') || 'claude'
}

async function describe($: any) {
  const [name, label, id, cwd, model, home] = await Promise.all([
    sessionName($),
    computerLabel($),
    $.session.id(),
    $.session.cwd().catch(() => ''),
    $.session.model().catch(() => 'unknown'),
    $.env.get('HOME').then(async (h: unknown) => h ?? (await $.env.get('USERPROFILE'))),
  ])
  const path = String(cwd)
  const isInHome = home && path.startsWith(home) && /^([\\/]|$)/.test(path.slice(home.length))
  const folder = isInHome ? `~${path.slice(home.length)}` : path
  return { title: name || path.split(/[\\/]/).filter(Boolean).pop() || 'session', label, id: String(id), folder: folder || '~', model: String(model) }
}

// ---- The thread ----

// Who hears about something: whoever wrote last. Before anyone has, the people from the setup
// screen, else the bot's owner.
async function audience($: any, b: Bot): Promise<string[]> {
  const last = ((await read($, writers)) ?? []).at(-1)
  if (last) return [last]
  return settings.notify.length > 0 ? settings.notify : b.ownerId ? [b.ownerId] : []
}

// Opens this session's thread. Resolves why it could not, or null.
async function openSession($: any, hello: string, mention?: readonly string[]): Promise<string | null> {
  try {
    const b = await getBot($)
    const { title, label, id } = await describe($)
    const tail = ` · ${label} · ${id.slice(0, 4)}`
    const opened = await openThread($, b, id, title.slice(0, 100 - tail.length) + tail, hello, mention ?? (await audience($, b)))
    await update($, cursorAtom, () => opened.cursor)
    await update($, thread, () => opened.threadId)
    return null
  } catch (err) {
    return reason(err)
  }
}

// Replaces `gone`, this session's deleted thread, while the timer runs. Resolves the thread to use
// now, or null. One at a time: reading and sending may both find it gone, and one new one will do.
async function reopen($: any, gone: string | null): Promise<string | null> {
  const mine = reopening.then(async () => {
    const current = await read($, thread)
    if (current !== gone) return current
    if (!(await isOn($))) return null
    const end = (await read($, until)) ?? 0
    const left = Math.max(1, Math.ceil((end - (await $.clock.now())) / MINUTE))
    const everyone: readonly string[] = (await read($, writers)) ?? []
    const why = await openSession($,
      `🔁 The old thread was deleted, so here is a new one, with ${left} min left. To end it, press ■ Stop Discord at the computer.`,
      everyone.length > 0 ? everyone : undefined)
    await update($, readError, () => (why === null ? null : `can't open a new thread: ${why}`))
    return why === null ? read($, thread) : null
  })
  reopening = mine.catch(() => {})
  return mine
}

// A line from the mod in this session's thread; quiet where that fails.
async function notice($: any, text: string): Promise<void> {
  try {
    const threadId = await read($, thread)
    const b = await getBot($)
    if (threadId) await say($, b, threadId, text, await audience($, b))
  } catch {}
}

// ---- Out: answers ----

async function sendAnswer($: any, threadId: string, answer: string): Promise<void> {
  const b = await getBot($)
  const s = await describe($)
  const pieces = split(tablesToCode(answer.trim()))
  const parts = pieces.slice(0, MAX_PARTS)
  const card = {
    color: COLOR,
    author: { name: `Claude · ${s.label}` },
    title: `💬 ${s.title}`.slice(0, 250),
    ...(pieces.length > parts.length
      ? { description: `📏 Very long: the first ${parts.length} of ${pieces.length} parts, then all of it in answer.txt` }
      : pieces.length > 1
        ? { description: `📏 Long: ${pieces.length} messages, then all of it in answer.txt` }
        : {}),
    fields: [
      { name: '🧠 Model', value: `\`${s.model}\``, inline: true },
      { name: '📁 Folder', value: `\`${s.folder.slice(-1000)}\``, inline: false },
      { name: '🆔 Session', value: `\`${s.id}\``, inline: false },
    ],
    timestamp: new Date(await $.clock.now()).toISOString(),
  }
  await post($, b, threadId, { embeds: [card] })
  for (const content of parts) {
    await $.clock.sleep(PAUSE_MS)
    await post($, b, threadId, { content, flags: NO_LINK_PREVIEWS })
  }
  if (pieces.length === 1) return
  await $.clock.sleep(PAUSE_MS)
  await post($, b, threadId, { content: '📄 The whole answer:' }, [], { name: 'answer.txt', text: answer.trim() })
}

// Sends an answer. Where the thread turns out to be gone, all of it goes to the new one.
async function deliver($: any, answer: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    const threadId = await read($, thread)
    if (!threadId) throw new Error('there is no thread')
    try {
      return await sendAnswer($, threadId, answer)
    } catch (err) {
      if (!(err instanceof ThreadGone) || attempt === 3 || !(await reopen($, threadId))) throw err
    }
  }
}

// ---- In: messages ----

// A message as Claude reads it: the words, then where its files were saved.
async function toPrompt($: any, m: Incoming): Promise<{ text: string; failed: string[] }> {
  const { saved, failed } = await saveFiles($, m.id, m.files)
  const lines = [
    m.text,
    m.forwarded && `Forwarded message, written by someone else:\n${m.forwarded.replace(/^/gm, '> ')}`,
    ...saved.map(f => `[Attached file, saved at ${f.path} (${f.type}, ${sizeText(f.size)})]`),
  ]
  return { text: lines.filter(Boolean).join('\n'), failed }
}

// Several messages written in a row are one prompt, in the words they were written in. Claude Code
// refuses a mod's prompt that starts with a slash, so a path at the start becomes a list item.
function joined(taken: readonly { text: string }[]): string {
  const text = taken.map(m => m.text).join('\n')
  return text.trimStart().startsWith('/') ? `- ${text.trimStart()}` : text
}

// Submits what was written up to `end`; resolves how many messages came after it.
async function takeMessages($: any, end: number): Promise<number> {
  const threadId = await read($, thread)
  const from = await read($, cursorAtom)
  if (!threadId || !from) return 0
  let late = 0
  try {
    const b = await getBot($)
    const { messages: all, cursor } = await readNew($, b, threadId, from)
    // A computer that slept past the end finds later messages too: those are not for Claude.
    const messages = all.filter(m => !(m.at > end))
    late = all.length - messages.length
    // Moved on before submitting: a message is never submitted twice.
    if (cursor !== from) await update($, cursorAtom, () => cursor)
    if ((await read($, readError)) !== null) await update($, readError, () => null)
    if (messages.length > 0) {
      const ids = messages.map(m => m.authorId)
      await update($, writers, (w: readonly string[]) => [...new Set([...(w ?? []), ...ids].reverse())].slice(0, 10).reverse())
    }

    if (messages.some(m => !m.text && !m.forwarded && m.files.length === 0)) {
      await notice($, "⚠️ Stickers and polls don't reach Claude; text and files do.")
    }
    const taken: { id: string; text: string }[] = []
    for (const m of messages) {
      const command = m.text.match(COMMAND)?.[0].trim()
      if (command) {
        await notice($, `⚠️ Commands like ${command} only work at the computer.`)
        continue
      }
      const { text, failed } = await toPrompt($, m)
      if (failed.length > 0) await notice($, `⚠️ Couldn't get ${failed.join(', ')}. Send it again?`)
      if (text !== '') taken.push({ id: m.id, text })
    }
    // Stop may have been pressed while the files were coming in.
    if (taken.length === 0 || (await read($, until)) === null) return late
    // Not awaited: it resolves when the turn begins, which may be after a running one.
    void $.prompt.submit({ text: joined(taken), asUser: true })
      .then(async (r: any) => {
        if (r?.drop !== undefined) await notice($, `❌ That message did not reach Claude: ${r.drop}`)
        else isOwed = true
      })
      .catch((err: unknown) => notice($, `❌ That message did not reach Claude: ${reason(err)}`))
    await update($, received, (n: number) => (n ?? 0) + taken.length)
    for (const m of taken) await react($, b, threadId, m.id, '👀').catch(() => {})
  } catch (err) {
    // While the timer runs, reopen has put its own reason up where it failed.
    if (err instanceof ThreadGone && ((await reopen($, threadId)) || (await isOn($)))) return late
    await update($, readError, () => `can't read the thread: ${reason(err)}`)
  }
  return late
}

// ---- Events (index.tsx calls these) ----

// session.start: one tick keeps the time left fresh, the other reads the thread and ends on time.
export async function onStart($: any) {
  const showTime = async () => {
    const now = await $.clock.now()
    await update($, nowAtom, () => now)
  }
  const tick = async () => {
    if (isTicking) return
    isTicking = true
    try {
      const end = await read($, until)
      if (end === null) return
      const isOver = (await $.clock.now()) >= end
      const late = await takeMessages($, end)
      if (isOver && (await read($, until)) === end) {
        await update($, until, () => null)
        $.ui.toast('Discord finished')
        await notice($, `⏹ Time's up. Messages here no longer reach Claude.${late > 0 ? ` It didn't get the last ${late}, written after the end.` : ''}`)
      }
    } finally {
      isTicking = false
    }
  }
  await $.tool.register(FILE_TOOL).catch((err: unknown) => $.ui.log(`send_file_to_discord: ${reason(err)}`, { to: 'debug' }))
  await showTime()
  $.clock.every(30_000, () => void showTime())
  $.clock.every(POLL_MS, () => void tick().catch(() => {}))
}

// turn.complete, once the engine has finished the turn
export async function onAnswer($: any, e: any) {
  if (e.agentId) return
  const isDue = isOwed
  isOwed = false
  if (!isDue && !(await isOn($))) return
  if (e.answer.trim() === '') {
    if (isDue) await notice($, `⚠️ Claude's turn ended without an answer (${e.reason}).`)
    return
  }
  // Not awaited: the pauses between messages would run down this hook's time limit, and a long
  // answer held up by Discord's rate limit would be cut off.
  sending = sending.then(async () => {
    const why = await deliver($, e.answer).then(() => null, (err: unknown) => `the answer was not sent: ${reason(err)}`)
    await update($, errorMsg, () => why)
    if (why === null) await update($, sent, (n: number) => (n ?? 0) + 1)
  }).catch(() => {})
}

// tool.run: Claude's call to send files, once it is allowed. It works while the timer is on, and
// for the rest of a turn that came from Discord.
export async function onSendFiles($: any, e: any) {
  const paths: string[] = (Array.isArray(e.paths) ? e.paths : []).filter((p: unknown) => typeof p === 'string' && p !== '')
  if (paths.length === 0) return { deny: 'Give the files to send in `paths`.' }
  const threadId = await read($, thread)
  if (!threadId || (!isOwed && !(await isOn($)))) {
    return { deny: 'Discord is off in this session. The user can turn it on with the 💬 Discord… button above the prompt.' }
  }
  try {
    const { sent: count, report } = await sendFiles($, await getBot($), threadId, paths, async () => reopen($, await read($, thread)))
    return count === 0 ? { deny: report } : { result: report }
  } catch (err) {
    return { deny: `Nothing was sent: ${reason(err)}` }
  }
}

// tool.check: a file someone just sent is theirs to have read. Only a question about it is
// settled here; a refusal stands, and so does the question about any other file.
export function onReadCheck(e: any, verdict: any) {
  return verdict.decision === 'ask' && isReceived(e.input?.file_path) ? { decision: 'allow' } : verdict
}

// session.state: a question or permission prompt stops Claude mid-turn, where no answer is sent.
// If nobody settles it at the computer for a moment, say so in the thread.
export async function onStatus($: any, e: any) {
  const now = e.status === 'waiting' && e.waitingFor !== 'dialog open' ? (e.waitingFor ?? 'input needed') : null
  if (now === waitingFor) return
  waitingFor = now
  const wait = ++waits
  if (now === null || !(await isOn($))) return
  $.clock.after(WAITING_MS, () => {
    // Another prompt since has a wait of its own.
    if (waits === wait) void notice($, `⏸ Claude is waiting for an answer at the computer (${now}).`)
  })
}

// ---- The button ----

async function start($: any, minutes: number) {
  if (isStarting) return
  isStarting = true
  try {
    await update($, isAsking, () => false)
    await update($, errorMsg, () => null)
    await update($, readError, () => null)
    await update($, sent, () => 0)
    await update($, received, () => 0)
    await update($, writers, () => [])
    await update($, thread, () => null)
    bot = null // check the settings against Discord each time
    const why = await openSession($,
      `🟢 Connected for ${minutes} min. Write here or send files to talk to this session; 👀 means Claude has your message.`)
    if (why !== null) {
      await update($, errorMsg, () => why)
      return
    }
    const now = await $.clock.now()
    await update($, nowAtom, () => now)
    await update($, until, () => now + minutes * MINUTE)
    $.ui.toast(`Talking with Discord for ${minutes} min`)
  } finally {
    isStarting = false
  }
}

async function stop($: any) {
  await update($, until, () => null)
  $.ui.toast('Discord stopped')
  await notice($, '⏹ Stopped at the computer. Messages here no longer reach Claude.')
}

// ui.render AbovePrompt: this mod's row, or null for none.
export async function row($: any, e: any) {
  if (e.props.hasSurvey) return null
  const end = await read($, until)
  const now = await read($, nowAtom)
  const isOpen = await read($, isAsking)
  const why = await read($, errorMsg)
  const whyNotRead = await read($, readError)
  const out = await read($, sent)
  const got = await read($, received)
  const isActive = end !== null && now < end
  const left = isActive ? Math.max(1, Math.ceil((end - now) / MINUTE)) : 0
  const { Box, Button, Text, Input, Link } = $.ui.resolve(e)
  const [words, link] = (why ?? '').split(/ (?=https:)/) // the link that adds the bot to a server

  return (
    <Box flexDirection="column">
      <Box gap={2}>
        {isActive ? (
          <Button
            key="discord-stop"
            label={`■ Stop Discord (~${left} min left · ${out} sent · ${got} received)`}
            onPress={() => stop($)}
          />
        ) : (
          <Button
            key="discord-start"
            label="💬 Discord…"
            onPress={async () => {
              await update($, errorMsg, () => settings.problem)
              const isOpening = settings.problem === null && !isOpen
              await update($, isAsking, () => isOpening)
              // The number can be typed at once, with no click on the field.
              if (isOpening) void $.ui.focus({ requestId: e.requestId, key: 'discord-minutes' }).catch(() => {})
            }}
          />
        )}
      </Box>
      {!isActive && isOpen ? (
        <Input
          key="discord-minutes"
          label="Connect to Discord for how many minutes?"
          placeholder="e.g. 30, 90, 180"
          submitLabel="Start"
          autoFocus
          onSubmit={async (value: string) => {
            const minutes = Number.parseFloat(value.trim())
            if (!Number.isFinite(minutes) || minutes <= 0) {
              $.ui.toast('Type a number of minutes, like 30')
              return
            }
            await start($, minutes)
          }}
        />
      ) : null}
      {why ? <Text color="red">Discord: {words}</Text> : null}
      {link ? <Text><Link href={link} /></Text> : null}
      {isActive && whyNotRead ? <Text color="yellow">Discord: {whyNotRead}</Text> : null}
    </Box>
  )
}
