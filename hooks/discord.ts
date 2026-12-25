// The calls to Discord. Everything goes through the bot, over plain web requests: there is no
// program running anywhere else, and the bot always looks offline in the member list.
// Each session has its own thread, so a message reaches the session whose thread it is in.
import { attachmentsOf, type Attachment } from './files'

const API = 'https://discord.com/api/v10'
const MESSAGE_CONTENT = (1 << 18) | (1 << 19) // application flags: Message Content Intent
const PERMISSIONS = '309237763136' // the ones listed in docs/setup.md
const UNKNOWN_CHANNEL = 10003
const TEXT_CHANNEL = 0
const PUBLIC_THREAD = 11
const MESSAGE = 0
const REPLY = 19 // a message sent with Discord's Reply

// Discord's codes for a thread that takes no more messages: deleted, closed for good, locked.
const GONE = [10003, 50083, 160005]
export const isGone = (json: any) => GONE.includes(json?.code)
export class ThreadGone extends Error {}

export type Bot = { api: string; token: string; channelId: string; ownerId: string | null }
type Answer = { status: number; ok: boolean; json: any }
export type Incoming = {
  id: string
  at: number
  authorId: string
  text: string
  forwarded: string // somebody's message, passed on with Discord's Forward
  files: Attachment[]
}

// The form Discord takes a message with a text file in.
function withFile(message: object, file: { name: string; text: string }): { type: string; body: string } {
  const edge = `----discord-threads-${crypto.randomUUID()}`
  const body = [
    `--${edge}`,
    'Content-Disposition: form-data; name="payload_json"',
    'Content-Type: application/json',
    '',
    JSON.stringify(message),
    `--${edge}`,
    `Content-Disposition: form-data; name="files[0]"; filename="${file.name}"`,
    'Content-Type: text/plain; charset=utf-8',
    '',
    file.text,
    `--${edge}--`,
    '',
  ].join('\r\n')
  return { type: `multipart/form-data; boundary=${edge}`, body }
}

async function call(
  $: any, bot: Pick<Bot, 'api' | 'token'>, method: string, path: string, message?: object, file?: { name: string; text: string },
): Promise<Answer> {
  const sent = message === undefined ? null
    : file ? withFile(message, file)
    : { type: 'application/json', body: JSON.stringify(message) }
  for (let attempt = 0; ; attempt++) {
    const r = await $.http.fetch(`${bot.api}${path}`, {
      method,
      headers: {
        Authorization: `Bot ${bot.token}`,
        'User-Agent': 'DiscordBot (https://discord.com, 1.0)',
        ...(sent ? { 'Content-Type': sent.type } : {}),
      },
      ...(sent ? { body: sent.body } : {}),
      timeoutMs: 15_000,
    })
    let json: any = null
    try { json = JSON.parse(r.text) } catch {}
    if (r.status === 429 && attempt < 3) {
      await $.clock.sleep(Math.min(Math.ceil((json?.retry_after ?? 1) * 1000), 10_000))
      continue
    }
    return { status: r.status, ok: r.ok, json }
  }
}

function explain(r: Answer): string {
  if (r.status === 401) return 'the bot token is wrong or was reset'
  if (r.status === 429) return 'Discord asks the bot to slow down; it will be tried again'
  if (r.json?.code === 50013) return 'the bot is missing a permission in the channel (see the setup guide)'
  if (r.status === 403 || r.status === 404) return "the bot can't see the channel: add it to your server and give it access"
  return `Discord said ${r.status}${r.json?.message ? `: ${r.json.message}` : ''}`
}

// The bot can't see the channel. A bot that was made but never added to the server is the usual
// reason, so that one comes with the link that adds it, the server already chosen.
async function whyHidden(
  $: any, access: Pick<Bot, 'api' | 'token'>, appId: string, serverId: string | null, isUnknown: boolean,
): Promise<string> {
  const invite = `https://discord.com/oauth2/authorize?client_id=${appId}&scope=bot&permissions=${PERMISSIONS}`
  if (serverId === null) {
    return `the bot can't see the channel. If it is private, add the bot in its Permissions. If the bot isn't in the server yet, open this link to add it, then try again: ${invite}`
  }
  const server = await call($, access, 'GET', `/guilds/${serverId}`)
  if (server.status === 403 || server.status === 404) {
    return `the bot isn't in your server yet. Open this link, press Authorize, then try again: ${invite}&guild_id=${serverId}`
  }
  if (!server.ok) return explain(server)
  return isUnknown
    ? "the channel doesn't exist any more: choose another one in the options"
    : "the bot can't see the channel: add the bot in the channel's settings, under Permissions"
}

// Checks the settings against Discord. Throws a reason the person can act on.
export async function connect($: any, token: string, channelId: string, serverId: string | null): Promise<Bot> {
  const access = { api: API, token }
  const app = await call($, access, 'GET', '/oauth2/applications/@me')
  if (!app.ok) throw new Error(explain(app))
  if (((app.json?.flags ?? 0) & MESSAGE_CONTENT) === 0) {
    throw new Error('turn on "Message Content Intent" on the bot\'s page in the Discord Developer Portal')
  }
  const channel = await call($, access, 'GET', `/channels/${channelId}`)
  if (channel.status === 403 || channel.status === 404) {
    throw new Error(await whyHidden($, access, app.json.id, serverId, channel.json?.code === UNKNOWN_CHANNEL))
  }
  if (!channel.ok) throw new Error(explain(channel))
  if (channel.json?.type !== TEXT_CHANNEL) throw new Error('that is not a normal text channel; choose one in the options')
  return { ...access, channelId, ownerId: app.json.team?.owner_user_id ?? app.json.owner?.id ?? null }
}

// Posts to a thread and resolves the new message's ID. Only the people in `mention` are notified:
// a name or @everyone inside an answer of Claude's notifies nobody.
export async function post(
  $: any, bot: Bot, threadId: string, message: object, mention: readonly string[] = [], file?: { name: string; text: string },
): Promise<string> {
  const r = await call($, bot, 'POST', `/channels/${threadId}/messages`,
    { ...message, allowed_mentions: { parse: [], users: mention } }, file)
  if (isGone(r.json)) throw new ThreadGone('the thread was deleted')
  if (!r.ok) throw new Error(explain(r))
  return r.json.id
}

// A line from the mod itself, mentioning people.
export async function say($: any, bot: Bot, threadId: string, text: string, mention: readonly string[]): Promise<string> {
  return post($, bot, threadId, { content: [...mention.map(id => `<@${id}>`), text].join(' ') }, mention)
}

// This session's thread, made on first use and reused after, with `hello` posted in it.
// Only messages after `hello` count, so nothing written while the timer was off is acted on.
export async function openThread(
  $: any, bot: Bot, sessionId: string, name: string, hello: string, mention: readonly string[],
): Promise<{ threadId: string; cursor: string }> {
  const key = `thread:${bot.channelId}:${sessionId}`
  const known = await $.store.get(key)
  if (typeof known === 'string') {
    try {
      return { threadId: known, cursor: await say($, bot, known, hello, mention) }
    } catch (err) {
      if (!(err instanceof ThreadGone)) throw err
    }
  }
  const made = await call($, bot, 'POST', `/channels/${bot.channelId}/threads`, {
    name: name.slice(0, 100), type: PUBLIC_THREAD, auto_archive_duration: 1440,
  })
  if (!made.ok) throw new Error(explain(made))
  const threadId: string = made.json.id
  const cursor = await say($, bot, threadId, hello, mention)
  await $.store.set(key, threadId)
  return { threadId, cursor }
}

// Discord's IDs are too big for a number: a longer one is newer, then it goes by digits.
const byId = (a: string, b: string) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)

// What people wrote after `cursor`, oldest first, and the cursor to use next. Anyone who can write
// in the thread counts: who that is, is up to the server. Bots don't, this one's own posts included.
// Throws ThreadGone when the thread was deleted.
export async function readNew(
  $: any, bot: Bot, threadId: string, cursor: string,
): Promise<{ messages: Incoming[]; cursor: string }> {
  const r = await call($, bot, 'GET', `/channels/${threadId}/messages?after=${cursor}&limit=100`)
  if (isGone(r.json)) throw new ThreadGone('the thread was deleted')
  if (!r.ok) throw new Error(explain(r))
  const all = (r.json as any[]).slice().sort((a, b) => byId(a.id, b.id))
  const messages = all
    .filter(m => m.author && !m.author.bot && !m.webhook_id && (m.type === MESSAGE || m.type === REPLY))
    .map(m => {
      const passedOn = (m.message_snapshots ?? []).map((s: any) => s.message)
      return {
        id: m.id,
        at: Date.parse(m.timestamp),
        authorId: String(m.author.id),
        text: String(m.content ?? '').trim(),
        forwarded: passedOn.map((f: any) => String(f?.content ?? '').trim()).filter(Boolean).join('\n'),
        files: [m, ...passedOn].flatMap(attachmentsOf),
      }
    })
  return { messages, cursor: all.length ? all[all.length - 1].id : cursor }
}

export async function react($: any, bot: Bot, threadId: string, messageId: string, emoji: string): Promise<void> {
  await call($, bot, 'PUT', `/channels/${threadId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}/@me`)
}
