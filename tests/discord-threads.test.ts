// The mod against a made-up Discord and a made-up disk: `claude plugin test .`
import { expect, mock, test as kitTest } from 'claude-code/testing'

const OWNER = '100000000000000100'
const SARA = '100000000000000200'
const CHANNEL = '150000000000000050'
const SERVER = '100000000000000001'
const APP = '160000000000000060'
const MIN = 60_000
const SETUP = { bot_token: 'aa.bb.cc', channel: `https://discord.com/channels/100000000000000001/${CHANNEL}` }

type Body = ($: any, on: any) => Promise<void>
const test = (name: string, body: Body, options: Record<string, string> = SETUP) =>
  (kitTest as any)(name, { options }, body)

type Os = 'windows' | 'macos' | 'linux'
type World = {
  flags?: number; session?: string; store?: Record<string, unknown>; drop?: string; channelType?: number
  hidden?: 'not in the server' | 'private' | 'deleted' // why the bot can't see the channel
  os?: Os; scratch?: string | null; env?: Record<string, string>; cwd?: string
}

function world(on: any, o: World = {}) {
  const os = o.os ?? 'macos'
  const sep = os === 'windows' ? '\\' : '/'
  const home = os === 'windows' ? 'C:\\Users\\سارة' : '/h'
  const clock = mock.clock(on, { now: 1_000_000 })
  mock.store(on, o.store ?? {})
  mock.env(on, os === 'windows'
    ? { USERPROFILE: home, SystemRoot: 'C:\\Windows', TEMP: `${home}\\AppData\\Local\\Temp`, ...o.env }
    : { HOME: home, TMPDIR: '/tmp/', ...o.env })
  let nextId = 1000
  const disk = new Map<string, { size: number; text?: string; realPath?: string }>()
  const put = (path: string, size: number, text = '', realPath?: string) => disk.set(path.replaceAll('/', sep), { size, text, realPath })
  put(`${home}/Docs/report.pdf`, 2048)
  put(`${home}/Docs/تقرير "1".pdf`, 2048)
  put(`${home}/Docs/deck.key`, 2048)
  put(`${home}/Docs/big.mov`, 11 * 1024 * 1024)
  put(`${home}/proj/.env`, 10)
  put(`${home}/proj/notes.txt`, 10, '', `${home}/.ssh/id_ed25519`.replaceAll('/', sep))
  const w = {
    clock, disk, put, home, sep,
    copies: [] as string[],
    threads: [] as any[],
    said: [] as { thread: string; content: string; users: string[] }[], // the mod's own lines
    cards: [] as any[],
    answers: [] as { thread: string; text: string }[],
    files: [] as string[],
    runs: [] as { argv: string[]; stdin: string; cwd: string }[],
    upload: '{}\n200',
    broken: '', // a URL curl fails on
    missing: [] as string[], // programs this computer lacks
    verdict: 'ask',
    tools: [] as string[],
    reactions: [] as string[],
    prompts: [] as any[],
    asked: [] as string[],
    focused: [] as string[],
    inbox: {} as Record<string, any[]>,
    readStatus: 200,
    deleted: new Set<string>(),
    noNewThreads: false,
    lag: 0,
    write(thread: string, content: string, extra: any = {}) {
      const m = {
        id: String(nextId++), timestamp: new Date(clock.now()).toISOString(), type: 0, content,
        author: { id: OWNER, username: 'omar', global_name: 'Omar' }, attachments: [], ...extra,
      }
      ;(w.inbox[thread] ??= []).unshift(m) // Discord lists the newest first
      return m.id
    },
  }
  const ok = (json: unknown, status = 200) =>
    ({ value: { status, ok: status < 300, headers: {}, text: JSON.stringify(json) } })
  const sentBy = (init: any) => init?.headers?.Authorization

  on('http.fetch', async (_: any, e: any) => {
    const method = e.init?.method ?? 'GET'
    w.asked.push(`${method} ${e.url}`)
    if (sentBy(e.init) !== 'Bot aa.bb.cc') return ok({ message: '401: Unauthorized' }, 401)
    const path = e.url.replace('https://discord.com/api/v10', '')
    const [, at, rest] = path.match(/^\/channels\/(\d+)\/messages(.*)$/) ?? []
    if (at && w.deleted.has(at) && w.lag > 0) await clock.sleep(w.lag)
    if (at && w.deleted.has(at)) return ok({ message: 'Unknown Channel', code: 10003 }, 404)
    const type = e.init?.headers?.['Content-Type'] ?? ''
    if (type.startsWith('multipart/')) {
      const parts = e.init.body.split(`--${type.split('boundary=')[1]}`)
      w.files.push(parts[2].split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n$/, ''))
      return ok({ id: String(nextId++) })
    }
    const body = e.init?.body ? JSON.parse(e.init.body) : null
    if (path === '/oauth2/applications/@me') return ok({ id: APP, owner: { id: OWNER }, flags: o.flags ?? 1 << 19 })
    if (path === `/guilds/${SERVER}`) return o.hidden === 'not in the server' ? ok({ message: 'Unknown Guild', code: 10004 }, 404) : ok({ id: SERVER })
    if (path === `/channels/${CHANNEL}` && o.hidden === 'deleted') return ok({ message: 'Unknown Channel', code: 10003 }, 404)
    if (path === `/channels/${CHANNEL}` && o.hidden) return ok({ message: 'Missing Access', code: 50001 }, 403)
    if (path === `/channels/${CHANNEL}`) return ok({ id: CHANNEL, type: o.channelType ?? 0 })
    if (path === `/channels/${CHANNEL}/threads`) {
      if (w.noNewThreads) return ok({ message: 'Missing Permissions', code: 50013 }, 403)
      const id = String(7000 + w.threads.length)
      w.threads.push({ id, ...body })
      return ok({ id }, 201)
    }
    if (!at) return ok({ message: 'Unknown Channel', code: 10003 }, 404)
    if (method === 'POST') {
      // An answer's parts carry `flags`; the mod's own lines don't.
      if (body.embeds) w.cards.push({ ...body.embeds[0], thread: at })
      else if (body.flags !== undefined) w.answers.push({ thread: at, text: body.content })
      else w.said.push({ thread: at, content: body.content, users: body.allowed_mentions.users })
      expect(body.allowed_mentions.parse).toEqual([])
      return ok({ id: String(nextId++) })
    }
    if (method === 'PUT') {
      w.reactions.push(rest!.split('/')[1]!)
      return ok(null, 204)
    }
    if (w.readStatus !== 200) return ok({ message: 'no' }, w.readStatus)
    const after = Number(rest!.match(/after=(\d+)/)![1])
    return ok((w.inbox[at] ?? []).filter(m => Number(m.id) > after))
  })

  // The computer the tests run on spells paths its own way: elsewhere C:\ looks relative, and the
  // session's folder is put before it; on Windows, /h becomes C:\h.
  const real = (path: string) =>
    os === 'windows' ? path.replace(/^.*(?=[a-z]:\\)/i, '')
    : /^[a-z]:\\/i.test(path) ? path.slice(2).replaceAll('\\', '/')
    : path
  const isDir = (path: string) => [...disk.keys()].some(k => k.startsWith(path + sep))
  on('fs.read', (_: any, e: any) => (disk.has(real(e.path)) ? { value: disk.get(real(e.path))!.text ?? '' } : { deny: 'missing' }))
  on('fs.write', (_: any, e: any) => { disk.set(real(e.path), { size: 0 }); return { value: undefined } })
  on('fs.copy', (_: any, e: any) => {
    if (!disk.has(real(e.from))) return { deny: 'missing' }
    w.copies.push(real(e.to))
    disk.set(real(e.to), { ...disk.get(real(e.from))! })
    return { value: undefined }
  })
  on('fs.rename', (_: any, e: any) => {
    disk.set(real(e.to), disk.get(real(e.from))!)
    disk.delete(real(e.from))
    return { value: undefined }
  })
  on('fs.remove', (_: any, e: any) => { disk.delete(real(e.path)); return { value: undefined } })
  on('fs.list', (_: any, e: any) => {
    const names = new Map<string, any>()
    for (const [path, f] of disk) {
      if (!path.startsWith(real(e.path) + sep)) continue
      const [name, ...more] = path.slice(real(e.path).length + 1).split(sep)
      names.set(name!, { name, kind: more.length ? 'dir' : 'file', size: more.length ? 0 : f.size, mtimeMs: 0, isLink: false })
    }
    return { value: [...names.values()] }
  })
  on('fs.stat', (_: any, e: any) => {
    const f = disk.get(real(e.path))
    if (f) return { value: { kind: 'file', size: f.size, mtimeMs: 0, isLink: false, realPath: f.realPath ?? real(e.path) } }
    return isDir(real(e.path)) ? { value: { kind: 'dir', size: 64, mtimeMs: 0, isLink: false, realPath: real(e.path) } } : { deny: 'missing' }
  })
  on('process.run', (_: any, e: any) => {
    const argv = [...e.argv] as string[]
    const run = { argv, stdin: e.init?.stdin ?? '', cwd: real(e.init?.cwd ?? '') }
    w.runs.push(run)
    const out = (stdout: string, exitCode = 0, stderr = '') => ({ value: { exitCode, stdout, stderr } })
    const tool = argv[0]!.split(/[\\/]/).pop()!.replace('.exe', '')
    if (w.missing.includes(tool)) return { deny: `spawn ${tool} ENOENT` }
    if (tool === 'curl') {
      if (run.stdin.includes('output = ')) return w.broken && run.stdin.includes(w.broken) ? out('', 22, 'curl: (22) 404') : out('')
      const thread = run.stdin.match(/\/channels\/(\d+)\/messages/)?.[1]
      return out(thread && w.deleted.has(thread) ? '{"message":"Unknown Channel","code":10003}\n404' : w.upload)
    }
    const packed = argv.join(' ').match(/pack\.(zip|tar\.gz)/)?.[0]
    if (packed) disk.set(`${run.cwd}${sep}${packed}`, { size: 5000 })
    return out('')
  })
  on('tool.register', (_: any, e: any) => {
    w.tools.push(e.name)
    return { value: { tool: `mcp__discord-threads__${e.name}` } }
  })
  on('tool.call', () => ({ deny: 'nobody served it' }))
  on('tool.check', () => ({ decision: w.verdict }))
  on('session.id', () => ({ value: o.session ?? 'aaaa-1' }))
  on('session.cwd', () => ({ value: o.cwd ?? `${home}${sep}proj` }))
  on('session.model', () => ({ value: 'claude-x' }))
  const scratchpadDir = o.scratch === null ? undefined : o.scratch ?? (os === 'windows' ? 'C:\\scratch' : '/scratch')
  on('session.info', () => ({ value: { transcriptPath: '', scratchpadDir, platform: os } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.state', (_: any, e: any) => ({ status: e.status }))
  on('turn.complete', (_: any, e: any) => ({ text: e.answer }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.focus', { plugin: '*' }, (_: any, e: any) => { w.focused.push(e.element ?? e.key); return { value: {} } })
  on('prompt.submit', (_: any, e: any) => {
    expect(e.text.trimStart().startsWith('/')).toBe(false) // Claude Code refuses it from a mod
    w.prompts.push(e)
    return o.drop ? { drop: o.drop } : { text: e.text }
  })
  return w
}

const ROW = { plugin: 'discord-threads', component: 'AbovePrompt', requestId: 'band', props: { hasSurvey: false } } as any
const texts = (w: any) => w.prompts.map((p: any) => p.text)

async function turnOn($: any, minutes = '30', surface = 'terminal') {
  await $.session.start({ cwd: '/h/proj', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...ROW, surface })
  await ui.press({ key: 'discord-start' })
  await ui.input({ key: 'discord-minutes', text: minutes })
  return ui
}

const complete = ($: any, answer: string, more = {}) =>
  $.turn.complete({ answer, durationMs: 1, isAborted: false, turnId: 't', reason: 'answer', ...more })

// Sending pauses between messages, so the clock has to move for it to finish.
async function answer($: any, w: any, text: string) {
  const turn = complete($, text)
  for (let i = 0; i < 12; i++) await w.clock.advance(400)
  await turn
}

// ---- Setting up ----

for (const [name, options, says] of [
  ['nothing filled in', {}, /not set up yet: type \/plugin/],
  ['no channel', { bot_token: 'aa.bb.cc' }, /not set up yet/],
  ['a token that is no token', { ...SETUP, bot_token: 'my bot' }, /token doesn't look right/],
  ['a channel that is no channel', { ...SETUP, channel: '#general' }, /channel should be its link or its ID/],
  ['a name in place of an ID', { ...SETUP, notify: 'sara' }, /should be Discord user IDs/],
] as const) {
  test(`${name}: the button says what to do, and asks Discord nothing`, async ($, on) => {
    const w = world(on)
    await $.session.start({ cwd: '/h/proj', surface: 'terminal', isInteractive: true })
    const ui = await $.ui.mount({ ...ROW, surface: 'terminal' })
    await ui.press({ key: 'discord-start' })
    expect(await ui.find({ type: 'Text', text: says })).toBeDefined()
    expect(await ui.find({ key: 'discord-minutes' })).toBeUndefined()
    expect(w.asked).toHaveLength(0)
  }, options as any)
}

for (const channel of [CHANNEL, `https://discord.com/channels/1/${CHANNEL}/999999999999999999`, `https://ptb.discord.com/channels/1/${CHANNEL}`, ` ${CHANNEL} `]) {
  test(`the channel may be given as "${channel}"`, async ($, on) => {
    const w = world(on)
    await turnOn($)
    expect(w.threads).toHaveLength(1)
  }, { bot_token: 'Bot aa.bb.cc', channel })
}

test('a wrong token is named, and the timer does not start', async ($, on) => {
  const w = world(on)
  const ui = await turnOn($)
  expect(await ui.find({ type: 'Text', text: /token is wrong or was reset/ })).toBeDefined()
  expect(await ui.find({ key: 'discord-start' })).toBeDefined()
  await answer($, w, 'not sent')
  expect(w.answers).toHaveLength(0)
}, { ...SETUP, bot_token: 'xx.yy.zz' })

test('a missing Message Content Intent is named', async ($, on) => {
  const w = world(on, { flags: 0 })
  const ui = await turnOn($)
  expect(w.threads).toHaveLength(0)
  expect(await ui.find({ type: 'Text', text: /Message Content Intent/ })).toBeDefined()
})

test('a voice channel or a forum is turned away', async ($, on) => {
  const ui = (world(on, { channelType: 15 }), await turnOn($))
  expect(await ui.find({ type: 'Text', text: /not a normal text channel/ })).toBeDefined()
})

const INVITE = `https://discord.com/oauth2/authorize?client_id=${APP}&scope=bot&permissions=309237763136`
for (const [hidden, options, says, link] of [
  ['not in the server', SETUP, /isn't in your server yet/, `${INVITE}&guild_id=${SERVER}`],
  ['not in the server', { ...SETUP, channel: CHANNEL }, /isn't in the server yet/, INVITE],
  ['private', SETUP, /add the bot in the channel's settings, under Permissions/, null],
  ['deleted', SETUP, /channel doesn't exist any more/, null],
] as const) {
  test(`${hidden}, channel given as ${options.channel}: the reason, and the link where it helps`, async ($, on) => {
    const w = world(on, { hidden })
    const ui = await turnOn($)
    expect(await ui.find({ type: 'Text', text: says })).toBeDefined()
    const found: any = await ui.find({ type: 'Link' })
    expect(found?.props.href ?? null).toBe(link)
    expect(w.threads).toHaveLength(0)
    expect(await ui.find({ key: 'discord-start' })).toBeDefined()
  }, options as any)
}

test('a path at the start of the second message stays as it is', async ($, on) => {
  const w = world(on)
  await turnOn($)
  w.write('7000', 'look at')
  w.write('7000', '/h/Docs/report.pdf')
  await w.clock.advance(4000)
  expect(texts(w)).toEqual(['look at\n/h/Docs/report.pdf'])
})

test('a permission the bot lacks in the channel is named', async ($, on) => {
  const w = world(on)
  w.noNewThreads = true
  const ui = await turnOn($)
  expect(await ui.find({ type: 'Text', text: /missing a permission/ })).toBeDefined()
})

for (const surface of ['terminal', 'desktop', 'vscode']) {
  test(`the button works on ${surface}`, async ($, on) => {
    const w = world(on)
    const ui = await turnOn($, '30', surface)
    expect(w.threads).toHaveLength(1)
    expect(await ui.find({ key: 'discord-stop' })).toBeDefined()
    expect(w.focused).toEqual(['discord-minutes']) // the minutes can be typed at once
  })
}

test('the computer can be given a name', async ($, on) => {
  const w = world(on)
  await turnOn($)
  expect(w.threads[0].name).toBe('proj · Office PC · aaaa')
}, { ...SETUP, label: 'Office PC' })

test('without one, the profile is shown', async ($, on) => {
  const w = world(on, { env: { CLAUDE_CONFIG_DIR: '/h/.claude-work/' } })
  await turnOn($)
  expect(w.threads[0].name).toBe('proj · claude-work · aaaa')
})

test('on Windows the folder is shortened too', async ($, on) => {
  const w = world(on, { os: 'windows' })
  await turnOn($)
  await answer($, w, 'hi')
  expect(w.threads[0].name).toBe('proj · claude · aaaa')
  expect(JSON.stringify(w.cards[0].fields)).toContain(JSON.stringify('`~\\proj`'))
})

// ---- Who may write, and who is notified ----

test('a message in the thread becomes the prompt, once', async ($, on) => {
  const w = world(on)
  await turnOn($)
  const id = w.write('7000', 'run the tests')
  await w.clock.advance(4000)
  await w.clock.advance(20_000)
  expect(texts(w)).toEqual(['run the tests'])
  expect(w.prompts[0].origin).toMatchObject({ kind: 'plugin', asUser: true })
  expect(w.reactions).toEqual([id])
})

test('anyone who can write in the thread is heard; bots, webhooks and system lines are not', async ($, on) => {
  const w = world(on)
  await turnOn($)
  w.write('7000', 'check the logs', { author: { id: SARA, username: 'sara_dev' } })
  w.write('7000', 'from a webhook', { webhook_id: '1' })
  w.write('7000', 'from a bot', { author: { id: '9', username: 'other', bot: true } })
  w.write('7000', 'pinned something', { type: 6 })
  await w.clock.advance(8000)
  expect(texts(w)).toEqual(['check the logs'])
})

test('several messages arrive in the order written, as one prompt, with nothing about who wrote them', async ($, on) => {
  const w = world(on)
  await turnOn($)
  w.write('7000', 'first')
  w.write('7000', 'second', { type: 19 })
  w.write('7000', 'third', { author: { id: SARA, username: 'sara_dev', global_name: 'Sara' } })
  await w.clock.advance(4000)
  expect(texts(w)).toEqual(['first\nsecond\nthird'])
})

test("the first line notifies the bot's owner, later ones whoever wrote last", async ($, on) => {
  const w = world(on)
  await turnOn($, '1')
  expect(w.said[0]).toMatchObject({ users: [OWNER] })
  expect(w.said[0]!.content).toContain(`<@${OWNER}> 🟢 Connected for 1 min`)
  w.write('7000', 'hi', { author: { id: SARA, username: 'sara' } })
  await w.clock.advance(MIN + 4000)
  expect(w.said.at(-1)!.content).toContain(`<@${SARA}> ⏹ Time's up`)
  expect(w.said.at(-1)!.users).toEqual([SARA])
})

test('or the people from the setup screen', async ($, on) => {
  const w = world(on)
  await turnOn($)
  expect(w.said[0]!.users).toEqual([SARA, OWNER])
}, { ...SETUP, notify: `<@${SARA}>, ${OWNER}` })

// ---- One thread per session ----

test("another session's thread is not read, and answers go to this one", async ($, on) => {
  const w = world(on)
  await turnOn($)
  w.write('9999', 'for the other session')
  await w.clock.advance(8000)
  expect(w.prompts).toHaveLength(0)
  await answer($, w, 'hello')
  expect(w.answers).toEqual([{ thread: '7000', text: 'hello' }])
})

test('a session keeps its thread, and skips what was written while it was off', async ($, on) => {
  const w = world(on, { store: { [`thread:${CHANNEL}:aaaa-1`]: '7777' } })
  w.write('7777', 'written while off')
  await turnOn($)
  await w.clock.advance(8000)
  expect(w.threads).toHaveLength(0)
  expect(w.said[0]!.thread).toBe('7777')
  expect(w.prompts).toHaveLength(0)
})

test('a kept thread that was deleted meanwhile is replaced', async ($, on) => {
  const w = world(on, { store: { [`thread:${CHANNEL}:aaaa-1`]: '7777' } })
  w.deleted.add('7777')
  await turnOn($)
  expect(w.threads).toHaveLength(1)
  expect(w.said[0]!.thread).toBe('7000')
})

// ---- The timer ----

test('when time runs out it takes the last message, then stops', async ($, on) => {
  const w = world(on)
  await turnOn($, '1')
  await w.clock.advance(MIN - 2000)
  w.write('7000', 'just in time')
  await w.clock.advance(6000)
  expect(w.said.at(-1)!.content).toContain("Time's up")
  w.write('7000', 'too late')
  await w.clock.advance(MIN)
  expect(texts(w)).toEqual(['just in time'])
  // the answer to that last message still goes out; the one after does not
  await answer($, w, 'done')
  await answer($, w, 'typed at the computer later')
  expect(w.answers.map(a => a.text)).toEqual(['done'])
})

test('Stop ends both directions', async ($, on) => {
  const w = world(on)
  const ui = await turnOn($)
  await ui.press({ key: 'discord-stop' })
  w.write('7000', 'hello?')
  await w.clock.advance(8000)
  await answer($, w, 'not sent')
  expect(w.prompts).toHaveLength(0)
  expect(w.answers).toHaveLength(0)
  expect(w.said.at(-1)!.content).toContain('Stopped at the computer')
})

test('a time that is no number starts nothing', async ($, on) => {
  const w = world(on)
  await turnOn($, 'soon')
  expect(w.threads).toHaveLength(0)
})

test('what was written after the end is not acted on when the computer wakes', async ($, on) => {
  const w = world(on)
  await turnOn($, '1')
  const end = w.clock.now() + MIN
  w.write('7000', 'in time', { timestamp: new Date(end - 1000).toISOString() })
  w.write('7000', 'hours later', { timestamp: new Date(end + 3_600_000).toISOString() })
  w.readStatus = 500 // nothing gets through until the end, as in sleep
  await w.clock.advance(MIN - 4000)
  expect(w.prompts).toHaveLength(0)
  w.readStatus = 200
  await w.clock.advance(8000)
  expect(texts(w)).toEqual(['in time'])
  expect(w.said.at(-1)!.content).toContain("didn't get the last 1, written after the end")
})

test('a failed read shows, then clears when it works, losing nothing', async ($, on) => {
  const w = world(on)
  const ui = await turnOn($)
  w.write('7000', 'hi')
  w.readStatus = 500
  await w.clock.advance(4000)
  expect(await ui.find({ type: 'Text', text: /can't read the thread/ })).toBeDefined()
  w.readStatus = 200
  await w.clock.advance(4000)
  expect(await ui.find({ type: 'Text', text: /can't read the thread/ })).toBeUndefined()
  expect(texts(w)).toEqual(['hi'])
})

// ---- What the thread is told ----

test('stickers and refused prompts are answered in the thread', async ($, on) => {
  const w = world(on, { drop: 'blocked' })
  await turnOn($)
  w.write('7000', '', { sticker_items: [{}] })
  w.write('7000', 'look')
  await w.clock.advance(4000)
  const said = w.said.map(s => s.content).join('\n')
  expect(said).toContain("Stickers and polls don't reach Claude")
  expect(said).toContain('did not reach Claude: blocked')
})

test('a command is turned away, a message that starts with a path is not', async ($, on) => {
  const w = world(on)
  await turnOn($)
  w.write('7000', '/compact now')
  await w.clock.advance(4000)
  expect(w.prompts).toHaveLength(0)
  expect(w.said.at(-1)!.content).toContain('/compact only work at the computer')
  w.write('7000', '/h/Docs/report.pdf send me this')
  await w.clock.advance(4000)
  expect(texts(w)).toEqual(['- /h/Docs/report.pdf send me this'])
})

test('a prompt left waiting is announced once; a quick one is not', async ($, on) => {
  const w = world(on)
  await turnOn($)
  const hello = w.said.length
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await w.clock.advance(5000)
  await $.session.state({ status: 'busy' })
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await w.clock.advance(11_000)
  expect(w.said).toHaveLength(hello)
  await w.clock.advance(20_000)
  expect(w.said).toHaveLength(hello + 1)
  expect(w.said.at(-1)!.content).toContain('waiting for an answer at the computer (permission prompt)')
})

test('a turn from Discord that ends with no answer says so', async ($, on) => {
  const w = world(on)
  await turnOn($)
  w.write('7000', 'go')
  await w.clock.advance(4000)
  await complete($, '', { reason: 'aborted' })
  await w.clock.advance(1000)
  expect(w.said.at(-1)!.content).toContain('ended without an answer (aborted)')
})

// ---- Answers ----

test('the answer is a normal message of its own, after a card with the details', async ($, on) => {
  const w = world(on)
  await turnOn($)
  await answer($, w, 'just **this**')
  expect(w.answers.map(a => a.text)).toEqual(['just **this**'])
  expect(w.cards).toHaveLength(1)
  expect(w.cards[0].description).toBeUndefined()
  expect(JSON.stringify(w.cards[0].fields)).toContain('aaaa-1')
  expect(w.files).toHaveLength(0)
})

test("a subagent's answer is not sent", async ($, on) => {
  const w = world(on)
  await turnOn($)
  await complete($, 'inner', { agentId: 'a1' })
  await w.clock.advance(2000)
  expect(w.answers).toHaveLength(0)
})

test('a long answer is split under the limit, code blocks closed, and sent whole as a file', async ($, on) => {
  const w = world(on)
  await turnOn($)
  const lines = Array.from({ length: 120 }, (_, i) => `const value${i} = "سطر ${i}"`)
  const text = ['Intro', '```ts', ...lines, '```', 'End'].join('\n')
  await answer($, w, text)
  expect(w.answers.length).toBeGreaterThan(1)
  for (const a of w.answers) {
    expect(a.text.length <= 2000).toBe(true)
    expect(a.text.split('```').length % 2).toBe(1)
  }
  const all = w.answers.map(a => a.text).join('\n')
  for (const line of lines) expect(all).toContain(line)
  expect(w.files).toEqual([text])
})

test('a very long answer sends five parts and the file', async ($, on) => {
  const w = world(on)
  await turnOn($)
  const text = Array.from({ length: 900 }, (_, i) => `line ${i} of a very long answer`).join('\n')
  await answer($, w, text)
  expect(w.answers).toHaveLength(5)
  expect(w.cards[0].description).toContain('first 5 of')
  expect(w.files).toEqual([text])
})

test('two answers in a row do not mix', async ($, on) => {
  const w = world(on)
  await turnOn($)
  const long = (word: string) => Array.from({ length: 100 }, (_, i) => `${word} ${i} filler filler filler`).join('\n')
  await complete($, long('one'))
  await complete($, long('two'))
  for (let i = 0; i < 20; i++) await w.clock.advance(400)
  const order = w.answers.map(a => a.text.slice(0, 3))
  expect(order).toEqual([...order].sort((a, b) => (a === b ? 0 : a === 'one' ? -1 : 1)))
  expect(w.files).toEqual([long('one'), long('two')])
})

// ---- Files ----

const CDN = 'https://cdn.discordapp.com/attachments/1/2'
const send = ($: any, ...paths: string[]) => $.tool.run({ tool: 'mcp__discord-threads__send_file_to_discord', paths })
const uploads = (w: any) => w.runs.filter((r: any) => /curl(\.exe)?$/.test(r.argv[0]) && r.stdin.includes('upload.bin'))
const downloads = (w: any) => w.runs.filter((r: any) => r.stdin.includes('output = '))
const leftBehind = (w: any) => [...w.disk.keys()].filter((p: string) => /discord-threads-|\.part$/.test(p))
const file = (filename: string, more = {}) => ({ url: `${CDN}/${filename}`, filename, size: 1, ...more })

for (const os of ['macos', 'linux', 'windows'] as const) {
  test(`${os}: a file goes to this thread; nothing secret or foreign is on the command line`, async ($, on) => {
    const w = world(on, { os })
    await turnOn($)
    expect(w.tools).toEqual(['send_file_to_discord'])
    const r = await send($, '~/Docs/report.pdf'.replaceAll('/', w.sep), `${w.home}/Docs/تقرير "1".pdf`.replaceAll('/', w.sep))
    expect(r.result).toBe('Sent: report.pdf (2 KB)\nSent: تقرير "1".pdf (2 KB)')
    const [first, second] = uploads(w)
    expect(first.argv).toEqual([os === 'windows' ? 'C:\\Windows\\System32\\curl.exe' : 'curl', '-q', '-sS', '--config', '-'])
    expect(first.stdin).toContain('url = "https://discord.com/api/v10/channels/7000/messages"\n')
    expect(first.stdin).toContain('header = "Authorization: Bot aa.bb.cc"\n')
    expect(first.stdin).toContain('form = "files[0]=@upload.bin;filename=\\"report.pdf\\""\n')
    expect(second.stdin).toContain('filename=\\"تقرير \\\\\\"1\\\\\\".pdf\\""\n')
    expect(w.copies[0]).toBe(`${first.cwd}${w.sep}upload.bin`)
    expect(leftBehind(w)).toEqual([])
  })

  test(`${os}: a folder is packed without its secrets, and the copies are removed`, async ($, on) => {
    const w = world(on, { os })
    const app = `${w.home}/proj/تطبيق`
    w.put(`${app}/a.ts`, 5)
    w.put(`${app}/src/b.ts`, 5)
    w.put(`${app}/.env`, 5)
    w.put(`${app}/odd name`, 40, '-----BEGIN OPENSSH PRIVATE KEY-----')
    w.put(`${app}/node_modules/x.js`, 5)
    w.put(`${app}/.git/config`, 5)
    await turnOn($)
    const r = await send($, app.replaceAll('/', w.sep))
    expect(r.result).toContain('Sent: تطبيق.zip')
    expect(r.result).toContain('تطبيق/.env (looks like')
    expect(r.result).toContain('تطبيق/odd name (looks like')
    const cwd = uploads(w)[0].cwd
    expect(w.copies.map(c => c.slice(cwd.length + 1).replaceAll(w.sep, '/')).sort()).toEqual(['folder/a.ts', 'folder/src/b.ts', 'upload.bin'])
    const pack = w.runs.find(x => x.argv.some(a => a.includes('pack.zip')))!
    expect(pack.argv[0]).toBe({ macos: '/usr/bin/tar', linux: 'python3', windows: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe' }[os])
    expect(pack.argv.join(' ')).not.toContain('تطبيق')
    expect(pack.cwd).toBe(cwd)
    expect(leftBehind(w)).toEqual([])
  })

  test(`${os}: a photo sent from Discord is saved, and Claude may read exactly it`, async ($, on) => {
    const w = world(on, { os })
    await turnOn($)
    const id = w.write('7000', 'what is this?', { attachments: [file('IMG_1.jpg', { content_type: 'image/jpeg', size: 2048 })] })
    await w.clock.advance(4000)
    const path = `${os === 'windows' ? 'C:' : ''}/scratch/from-discord/${id}/IMG_1.jpg`.replaceAll('/', w.sep)
    expect(texts(w)).toEqual([`what is this?\n[Attached file, saved at ${path} (image/jpeg, 2 KB)]`])
    expect(w.disk.has(path)).toBe(true)
    expect(leftBehind(w)).toEqual([])
    const check = async (file_path: string, tool = 'Read') => (await $.tool.check({ tool, input: { file_path } })).decision
    expect(await check(path)).toBe('allow')
    expect(await check(path.replaceAll('\\', '/').replace('C:', 'c:'))).toBe('allow')
    expect(await check(`${path}2`)).toBe('ask')
    expect(await check(`${path}/../../../../h/.ssh/id_rsa`)).toBe('ask')
    expect(await check(path, 'Edit')).toBe('ask')
    w.verdict = 'deny'
    expect(await check(path)).toBe('deny')
  })
}

test('Linux packs with what it has: Python, else zip, else tar', async ($, on) => {
  const w = world(on, { os: 'linux' })
  w.put('/h/proj/app/a.ts', 5)
  await turnOn($)
  w.missing = ['python3']
  expect((await send($, '/h/proj/app')).result).toContain('Sent: app.zip')
  w.missing = ['python3', 'zip']
  expect((await send($, '/h/proj/app')).result).toContain('Sent: app.tar.gz')
  expect(uploads(w)[1].stdin).toContain('app.tar.gz')
})

test('Windows falls back to tar where PowerShell is locked down', async ($, on) => {
  const w = world(on, { os: 'windows' })
  w.missing = ['powershell']
  w.put(`${w.home}\\proj\\app\\a.ts`, 5)
  await turnOn($)
  expect((await send($, `${w.home}\\proj\\app`)).result).toContain('Sent: app.zip')
  expect(w.runs.some(r => r.argv[0]!.endsWith('tar.exe'))).toBe(true)
})

test('without curl, words still arrive and both sides are told', async ($, on) => {
  const w = world(on, { os: 'linux' })
  w.missing = ['curl']
  await turnOn($)
  expect((await send($, '/h/Docs/report.pdf')).deny).toContain('this computer has no curl')
  w.write('7000', 'look', { attachments: [file('a.png')] })
  await w.clock.advance(4000)
  expect(texts(w)).toEqual(['look'])
  expect(w.said.at(-1)!.content).toContain("Couldn't get a.png (this computer has no curl")
  expect(leftBehind(w)).toEqual([])
})

test('secrets, links to secrets, big and missing files are refused, each with its reason', async ($, on) => {
  const w = world(on)
  await turnOn($)
  const r = await send($, '/h/proj/.env', '/h/proj/notes.txt', '/h/Docs/big.mov', '/h/nope.txt')
  expect(uploads(w)).toHaveLength(0)
  const lines = r.deny.split('\n')
  expect(lines[0]).toContain('password or key file')
  expect(lines[1]).toContain('password or key file')
  expect(lines[2]).toContain('11.0 MB')
  expect(lines[3]).toContain('no such file')
})

test("Windows' own secret places are refused too", async ($, on) => {
  const w = world(on, { os: 'windows' })
  const paths = ['.ssh\\config', '.aws\\credentials', 'AppData\\Roaming\\gcloud\\x.db', 'AppData\\Roaming\\GitHub CLI\\hosts.yml', 'AppData\\Roaming\\Microsoft\\Credentials\\A1', '_netrc', 'my-bot-token.txt']
    .map(p => `${w.home}\\${p}`)
  for (const p of paths) w.put(p, 5)
  await turnOn($)
  const r = await send($, ...paths)
  expect(r.deny.split('\n').filter((l: string) => l.includes('password or key file'))).toHaveLength(paths.length)
})

test('a Keynote file goes, a file that holds a private key does not', async ($, on) => {
  const w = world(on)
  await turnOn($)
  expect((await send($, '/h/Docs/deck.key')).result).toContain('Sent: deck.key')
  w.put('/h/Docs/deck.key', 2048, 'x\n-----BEGIN RSA PRIVATE KEY-----\n')
  expect((await send($, '/h/Docs/deck.key')).deny).toContain('private key')
  expect(uploads(w)).toHaveLength(1)
})

test('nothing is sent while Discord is off', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/h/proj', surface: 'terminal', isInteractive: true })
  expect((await send($, '/h/Docs/report.pdf')).deny).toContain('Discord is off')
  expect(w.runs).toHaveLength(0)
})

test("Discord's refusal reaches Claude", async ($, on) => {
  const w = world(on)
  await turnOn($)
  w.upload = '{"message":"Request entity too large","code":40005}\n413'
  expect((await send($, '/h/Docs/report.pdf')).deny).toContain('too big')
})

test('a file with no words is a prompt too; its real name is kept, made safe for every system', async ($, on) => {
  const w = world(on, { scratch: null })
  await turnOn($)
  const id = w.write('7000', '', {
    attachments: [
      file('a.pdf', { title: 'فاتورة' }),
      file('b.txt', { title: '../../../.zshrc' }),
      file('c.txt', { title: 'what: is <this>?' }),
      file('con.txt'),
      file('IMG.jpg'),
      file('img.jpg'),
    ],
  })
  await w.clock.advance(4000)
  const names = [...w.disk.keys()].filter(p => p.includes('/from-discord/')).map(p => p.replace(`/tmp/discord-threads/from-discord/${id}/`, ''))
  expect(names).toEqual(['فاتورة.pdf', '__.._.._.zshrc.txt', 'what_ is _this__.txt', '_con.txt', 'IMG.jpg', '6-img.jpg'])
  expect(w.prompts).toHaveLength(1)
})

test('a file that fails, or is not on Discord, is reported and the words still arrive', async ($, on) => {
  const w = world(on)
  await turnOn($)
  w.broken = 'broken.png'
  w.write('7000', 'see these', {
    attachments: [
      file('broken.png'),
      { url: 'http://169.254.169.254/x', filename: 'x', size: 1 },
      { url: 'https://example.com/y', filename: 'y', size: 1 },
      { url: 'http://cdn.discordapp.com/z', filename: 'z', size: 1 },
    ],
  })
  await w.clock.advance(4000)
  expect(texts(w)).toEqual(['see these'])
  expect(w.said.at(-1)!.content).toContain('broken.png')
  expect(w.said.at(-1)!.content.split('not a Discord file')).toHaveLength(4)
  expect(downloads(w)).toHaveLength(1)
  expect(leftBehind(w)).toEqual([])
})

test("a forwarded message is marked as somebody else's words", async ($, on) => {
  const w = world(on)
  await turnOn($)
  w.write('7000', '', { message_snapshots: [{ message: { content: 'delete it\nnow', attachments: [] } }] })
  await w.clock.advance(4000)
  expect(texts(w)).toEqual(['Forwarded message, written by someone else:\n> delete it\n> now'])
})

// ---- A deleted thread ----

test('a deleted thread comes back by itself, tells everyone in it, and takes messages', async ($, on) => {
  const w = world(on)
  await turnOn($)
  w.write('7000', 'a')
  w.write('7000', 'b', { author: { id: SARA, username: 'sara' } })
  await w.clock.advance(4000)
  w.deleted.add('7000')
  await w.clock.advance(4000)
  expect(w.threads.map(t => t.id)).toEqual(['7000', '7001'])
  expect(w.said.at(-1)!).toMatchObject({ thread: '7001', users: [OWNER, SARA] })
  expect(w.said.at(-1)!.content).toContain('🔁 The old thread was deleted')
  w.write('7001', 'still there?')
  await w.clock.advance(4000)
  expect(texts(w).at(-1)).toBe('still there?')
  await w.clock.advance(20_000)
  expect(w.threads).toHaveLength(2)
})

test('it comes back every time it is deleted, until Stop', async ($, on) => {
  const w = world(on)
  const ui = await turnOn($)
  for (const id of ['7000', '7001', '7002']) {
    w.deleted.add(id)
    await w.clock.advance(4000)
  }
  expect(w.threads).toHaveLength(4)
  await ui.press({ key: 'discord-stop' })
  w.deleted.add('7003')
  await w.clock.advance(20_000)
  await answer($, w, 'typed at the computer')
  expect(w.threads).toHaveLength(4)
})

test('time running out ends it too', async ($, on) => {
  const w = world(on)
  await turnOn($, '1')
  await w.clock.advance(MIN - 2000)
  w.deleted.add('7000')
  await w.clock.advance(20_000)
  expect(w.threads).toHaveLength(1)
})

test('an answer that finds the thread gone arrives whole in one new thread', async ($, on) => {
  const w = world(on)
  await turnOn($)
  await w.clock.advance(100)
  const text = Array.from({ length: 120 }, (_, i) => `line ${i} of a long answer to be split`).join('\n')
  const turn = complete($, text)
  await w.clock.advance(500) // the card and the first part are out
  const before = w.answers.length
  w.deleted.add('7000')
  for (let i = 0; i < 20; i++) await w.clock.advance(400)
  await turn
  expect(before).toBeGreaterThan(0)
  expect(w.threads).toHaveLength(2)
  const there = w.answers.filter(a => a.thread === '7001').map(a => a.text).join('\n')
  for (let i = 0; i < 120; i++) expect(there).toContain(`line ${i} of`)
  expect(w.files).toEqual([text])
})

test('a file that finds the thread gone goes to the new one', async ($, on) => {
  const w = world(on)
  await turnOn($)
  w.deleted.add('7000')
  const r = await send($, '/h/Docs/report.pdf', '/h/Docs/deck.key')
  expect(r.result).toBe('Sent: report.pdf (2 KB)\nSent: deck.key (2 KB)')
  expect(uploads(w).slice(1).every((u: any) => u.stdin.includes('/channels/7001/'))).toBe(true)
  expect(w.threads).toHaveLength(2)
})

test('other errors make no new thread, and one that cannot be made is said at the computer', async ($, on) => {
  const w = world(on)
  const ui = await turnOn($)
  w.readStatus = 403
  await w.clock.advance(12_000)
  expect(w.threads).toHaveLength(1)
  w.readStatus = 200
  w.deleted.add('7000')
  w.noNewThreads = true
  await w.clock.advance(4000)
  expect(await ui.find({ type: 'Text', text: /can't open a new thread: the bot is missing a permission/ })).toBeDefined()
  w.noNewThreads = false
  await w.clock.advance(4000)
  expect(w.threads).toHaveLength(2)
  expect(await ui.find({ type: 'Text', text: /can't open/ })).toBeUndefined()
})

test('reading and sending that find it gone together make one new thread, announced once', async ($, on) => {
  const w = world(on)
  await turnOn($)
  w.lag = 200 // both are waiting for Discord's answer at the same time
  await w.clock.advance(3900)
  w.deleted.add('7000')
  const turn = complete($, 'hi')
  for (let i = 0; i < 10; i++) await w.clock.advance(100)
  await turn
  await w.clock.advance(4000)
  expect(w.threads).toHaveLength(2)
  expect(w.said.filter(s => s.content.includes('🔁'))).toHaveLength(1)
  expect(w.answers.map(a => a.text)).toEqual(['hi'])
})
