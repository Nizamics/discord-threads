// Files both ways between this computer and the session's Discord thread, on Windows, Linux and
// macOS alike.
//   out -> Claude calls the tool, one message per file; a folder goes as a zip
//   in  -> what people attach is saved in the session's scratchpad, which Claude reads
//          without asking, and the prompt says where. Not every session has one, so Claude
//          may also open exactly these files where it would otherwise have to ask
//
// Claude Code's own $.fs does all it can. Two things are left to programs the system has:
//   curl moves the bytes, as $.http.fetch takes 4 MiB at most and Discord 10. It reads all of its
//        orders from stdin and works inside the folder on files with plain names, because Windows
//        garbles other alphabets on a command line, and because the token must not be seen there
//   PowerShell on Windows, tar on macOS, and Python, zip or tar on Linux pack a folder
import { isGone, ThreadGone, type Bot } from './discord'

const MAX_BYTES = 10 * 1024 * 1024 // Discord's limit per file on a server without boosts
const MAX_FILES = 10
const MAX_FOLDER_BYTES = 200 * 1024 * 1024
const MAX_FOLDER_FILES = 5000
const READ_BYTES = 4 * 1024 * 1024 // the most $.fs.read answers
const CDN = ['cdn.discordapp.com', 'media.discordapp.net']
const SKIPPED = ['.git', 'node_modules', '.DS_Store', 'Thumbs.db']

export type Attachment = { url: string; name: string; type: string; size: number }

export const FILE_TOOL = {
  name: 'send_file_to_discord',
  title: 'Send file to Discord',
  isDeferred: false, // always in Claude's sight: left to be searched for, it was missed
  description:
    'Sends files or folders from this computer to the user, in the Discord thread where they read your replies, ' +
    'often on a phone. This is the way to do it when they ask you to send, give or share a file, picture or folder: ' +
    'opening or describing a file here does not send it, so never say one was sent unless this tool answered "Sent". ' +
    'Not for files they only ask about. Find the file first, and ask which one when several match. Works while the ' +
    'Discord timer is on. Up to 10 MB each. Give a folder as it is: the tool zips it and leaves out files that hold ' +
    'passwords or keys by itself. Such a file alone is refused: do not work around that by renaming or copying it.',
  inputSchema: {
    type: 'object',
    properties: {
      paths: {
        type: 'array', items: { type: 'string' }, minItems: 1, maxItems: MAX_FILES,
        description: 'Paths of the files or folders to send, absolute or starting with ~/',
      },
    },
    required: ['paths'],
    additionalProperties: false,
  },
}

// ---- The system ----

type System = { os: 'windows' | 'macos' | 'linux'; home: string; temp: string; curl: string; tar: string; powershell: string }

let system: System | null = null
async function getSystem($: any): Promise<System> {
  if (system) return system
  const { platform } = await $.session.info()
  const os = platform === 'windows' || platform === 'macos' ? platform : 'linux'
  if (os === 'windows') {
    // By full path: Windows looks for a bare name in the working folder first, where a file sent
    // from Discord could be waiting under that name.
    const dir = `${(await $.env.get('SystemRoot')) ?? 'C:\\Windows'}\\System32`
    const home = (await $.env.get('USERPROFILE')) ?? ''
    const temp = (await $.env.get('TEMP')) ?? `${home}\\AppData\\Local\\Temp`
    system = {
      os, home, temp, curl: `${dir}\\curl.exe`, tar: `${dir}\\tar.exe`,
      powershell: `${dir}\\WindowsPowerShell\\v1.0\\powershell.exe`,
    }
  } else {
    const temp = ((await $.env.get('TMPDIR')) ?? '/tmp').replace(/\/$/, '')
    system = { os, home: (await $.env.get('HOME')) ?? '', temp, curl: 'curl', tar: os === 'macos' ? '/usr/bin/tar' : 'tar', powershell: '' }
  }
  return system
}

const join = (s: System, ...parts: string[]) => parts.join(s.os === 'windows' ? '\\' : '/')
const nameOf = (s: System, path: string) => path.split(s.os === 'windows' ? /[\\/]/ : '/').filter(Boolean).pop() ?? ''
const reason = (err: unknown) => (err instanceof Error ? err.message : String(err))
const quote = (text: string) => `"${text.replace(/[\\"]/g, '\\$&')}"` // as curl's config and -F read it

export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

// Runs curl in `cwd` with `lines` as its config file.
async function runCurl($: any, cwd: string, lines: string[], timeoutMs: number): Promise<string> {
  const s = await getSystem($)
  const run = await $.process.run([s.curl, '-q', '-sS', '--config', '-'], { cwd, stdin: `${lines.join('\n')}\n`, timeoutMs })
    .catch((err: unknown) => {
      if (/ENOENT|not found|no such file/i.test(reason(err))) throw new Error('this computer has no curl, which moves the files')
      throw err
    })
  if (run.exitCode !== 0) throw new Error(String(run.stderr).trim().slice(0, 160) || `curl ended with ${run.exitCode}`)
  return String(run.stdout)
}

// ---- What is never sent ----

// Secrets by name or place. Matched on the real path, so a link to one counts.
const SECRETS = [
  /\/\.(ssh|aws|gnupg|kube|docker|azure|password-store)\//,
  /\/\.config\/(gcloud|gh|op|age|sops)\//,
  /\/library\/keychains\//,
  /\/\.local\/share\/keyrings\//,
  /\/appdata\/(roaming|local)\/(gcloud|github cli|gnupg|microsoft\/(credentials|protect|crypto|vault))\//,
  /\/\.env(\.(?!example$|sample$|template$)[^/]*)?$/,
  /\/[._](netrc|pgpass|npmrc|pypirc|git-credentials|htpasswd|claude\.json)$/,
  /\/([^/]*[-_.])?tokens?(\.(txt|env))?$/, // not tokens.json: design tokens
  /\/\.?(credentials|secrets?|passwords?)(\.(json|ya?ml|toml|ini|txt|csv|db|xml|env|xlsx?|numbers|docx?|pdf))?$/,
  /\/(client_secret|service[-_]?account)[^/]*\.json$/,
  /\/id_(rsa|dsa|ecdsa|ed25519)[^/.]*$/,
  /\.(pem|p8|p12|pfx|jks|keystore|kdbx|keychain|keychain-db|ppk)$/, // not .key: Keynote uses it
  /\/(cookies|login data|key4\.db|logins\.json)$/,
]
export const isSecret = (path: string) => SECRETS.some(re => re.test(path.replaceAll('\\', '/').toLowerCase()))

const KEY = /-----BEGIN [A-Z ]*PRIVATE KEY( BLOCK)?-----|AGE-SECRET-KEY-1[0-9A-Z]{20}/

// Whether a text file holds a private key, whatever it is called.
async function holdsKey($: any, path: string, size: number): Promise<boolean> {
  for (let offset = 0; offset < size; offset += READ_BYTES - 100) { // overlapping: a key may sit on the cut
    const text = String(await $.fs.read(path, { offset, length: READ_BYTES }))
    if (text.includes('\0')) return false // not a text
    if (KEY.test(text)) return true
  }
  return false
}

// ---- Out ----

async function upload($: any, bot: Bot, threadId: string, path: string, name: string, size: number, tmp: string) {
  const s = await getSystem($)
  await $.fs.copy(path, join(s, tmp, 'upload.bin'))
  const payload = JSON.stringify({
    allowed_mentions: { parse: [] },
    content: `📎 \`${name.replaceAll('`', "'")}\` · ${sizeText(size)}`,
  })
  for (let attempt = 0; attempt < 3; attempt++) {
    const out = await runCurl($, tmp, [
      `url = ${quote(`${bot.api}/channels/${threadId}/messages`)}`,
      `header = ${quote(`Authorization: Bot ${bot.token}`)}`,
      `form-string = ${quote(`payload_json=${payload}`)}`,
      `form = ${quote(`files[0]=@upload.bin;filename=${quote(name)}`)}`,
      'write-out = "\\n%{http_code}"',
      'max-time = 300',
    ], 310_000).catch((err: unknown) => { throw new Error(`the upload failed (${reason(err)})`) })
    const cut = out.lastIndexOf('\n')
    const status = Number(out.slice(cut + 1))
    let json: any = null
    try { json = JSON.parse(out.slice(0, cut)) } catch {}
    if (status >= 200 && status < 300) return
    if (isGone(json)) throw new ThreadGone('the Discord thread was deleted')
    if (status === 413 || json?.code === 40005) throw new Error('Discord says the file is too big')
    if (json?.code === 50013) throw new Error('the bot is missing the Attach Files permission')
    if (status !== 429) throw new Error(`Discord said ${status}${json?.message ? `: ${json.message}` : ''}`)
    await $.clock.sleep(Math.min(Math.ceil((json?.retry_after ?? 1) * 1000), 10_000))
  }
  throw new Error('Discord kept rate-limiting')
}

type Found = { path: string; parts: string[]; size: number }

// Every file under `dir`, links left out. `parts` are its folders and name below `dir`.
async function filesUnder($: any, dir: string): Promise<Found[]> {
  const s = await getSystem($)
  const files: Found[] = []
  const folders: { path: string; parts: string[] }[] = [{ path: dir, parts: [] }]
  let total = 0
  for (let folder = folders.pop(); folder; folder = folders.pop()) {
    for (const entry of await $.fs.list(folder.path)) {
      if (SKIPPED.includes(entry.name)) continue
      const item = { path: join(s, folder.path, entry.name), parts: [...folder.parts, entry.name] }
      if (entry.kind === 'dir') folders.push(item)
      if (entry.kind !== 'file') continue
      files.push({ ...item, size: entry.size })
      total += entry.size
      if (total > MAX_FOLDER_BYTES) throw new Error('the folder is too big to send')
      if (files.length > MAX_FOLDER_FILES) throw new Error('the folder has too many files to send')
    }
  }
  return files
}

async function removeFolder($: any, dir: string): Promise<void> {
  const s = await getSystem($)
  for (const entry of await $.fs.list(dir)) {
    const path = join(s, dir, entry.name)
    if (entry.kind === 'dir') await removeFolder($, path)
    else await $.fs.remove(path)
  }
  await $.fs.remove(dir)
}

// The ways to pack a folder, best first. `folder` is a plain name: see pack.
//   Windows: PowerShell, told to write a/b and not a\b. Its tar crashes on names in some alphabets
//   macOS: its tar writes zips
//   Linux: Python on most (-I: it takes no code from the folder it works in), whose zips open with
//          the right names everywhere; zip leaves other alphabets unmarked; all have a plain tar
function packers(s: System, folder: string): { ending: string; argv: string[] }[] {
  const tar = [s.tar, '--format', 'zip', '--options', 'zip:hdrcharset=UTF-8', '-cf', 'pack.zip', folder]
  if (s.os === 'macos') return [{ ending: 'zip', argv: tar }]
  if (s.os === 'windows') {
    const script = [
      "$ErrorActionPreference = 'Stop'",
      '$here = (Get-Location).ProviderPath',
      "[AppContext]::SetSwitch('Switch.System.IO.Compression.ZipFile.UseBackslash', $false)",
      'Add-Type -AssemblyName System.IO.Compression.FileSystem',
      `[IO.Compression.ZipFile]::CreateFromDirectory("$here\\${folder}", "$here\\pack.zip", 'Optimal', $true)`,
    ].join('; ')
    return [
      { ending: 'zip', argv: [s.powershell, '-NoProfile', '-NonInteractive', '-Command', script] },
      { ending: 'zip', argv: tar },
    ]
  }
  return [
    { ending: 'zip', argv: ['python3', '-I', '-m', 'zipfile', '-c', 'pack.zip', folder] },
    { ending: 'zip', argv: ['zip', '-q', '-r', '-X', 'pack.zip', folder] },
    { ending: 'tar.gz', argv: [s.tar, '-czf', 'pack.tar.gz', folder] },
  ]
}

// Packs copies of a folder's files, without its secrets. Says what it left out.
async function pack($: any, dir: string, name: string, tmp: string): Promise<{ path: string; ending: string; leftOut: string[] }> {
  const s = await getSystem($)
  const folder = /^[A-Za-z0-9_][\w .()-]*$/.test(name) ? name : 'folder' // it goes on a command line
  const leftOut: string[] = []
  let count = 0
  for (const file of await filesUnder($, dir)) {
    if (isSecret(file.path) || (await holdsKey($, file.path, file.size))) {
      leftOut.push(`${[name, ...file.parts].join('/')} (looks like a password or key file)`)
      continue
    }
    try {
      await $.fs.copy(file.path, join(s, tmp, folder, ...file.parts))
      count++
    } catch {
      leftOut.push(`${[name, ...file.parts].join('/')} (could not be read)`)
    }
  }
  if (count === 0) throw new Error('there is nothing in the folder that can be sent')
  let why = ''
  for (const { ending, argv } of packers(s, folder)) {
    // COPYFILE_DISABLE: no ._ files from macOS. LC_ALL: names in any alphabet.
    const env = s.os === 'windows' ? {} : { COPYFILE_DISABLE: '1', LC_ALL: s.os === 'macos' ? 'en_US.UTF-8' : 'C.UTF-8' }
    const run = await $.process.run(argv, { cwd: tmp, env, timeoutMs: 180_000 }).catch((err: unknown) => ({ exitCode: 1, stderr: reason(err) }))
    if (run.exitCode === 0) return { path: join(s, tmp, `pack.${ending}`), ending, leftOut }
    why ||= String(run.stderr).trim().slice(0, 160) || `it ended with ${run.exitCode}`
    await $.fs.remove(join(s, tmp, `pack.${ending}`)).catch(() => {}) // a broken half would be added to
  }
  throw new Error(`packing the folder failed (${why})`)
}

async function sendOne($: any, bot: Bot, threadId: string, given: string): Promise<string> {
  const s = await getSystem($)
  const asked = given.replace(/^~(?=[\\/]|$)/, () => s.home)
  const stat = await $.fs.stat(asked, { resolve: true }).catch(() => null)
  if (!stat || stat.kind === 'other') throw new Error('there is no such file')
  const path: string = stat.realPath ?? asked
  const name = (nameOf(s, asked) || nameOf(s, path)).normalize('NFC')
  if (/[\x00-\x1f]/.test(path + name)) throw new Error('its name has characters that cannot be sent')
  if (isSecret(path) || isSecret(`/${name}`) || (stat.kind === 'dir' && isSecret(`${path}/x`))) {
    throw new Error('it looks like a password or key file, which this tool never sends')
  }
  if (stat.kind === 'file') {
    if (stat.size === 0) throw new Error('the file is empty')
    if (stat.size > MAX_BYTES) throw new Error(`it is ${sizeText(stat.size)}, and Discord takes 10 MB at most`)
    if (await holdsKey($, path, stat.size)) throw new Error('it holds a private key, which this tool never sends')
  }

  const tmp = join(s, s.temp, `discord-threads-${crypto.randomUUID()}`)
  try {
    if (stat.kind === 'file') {
      await upload($, bot, threadId, path, name, stat.size, tmp)
      return `Sent: ${name} (${sizeText(stat.size)})`
    }
    const { path: packed, ending, leftOut } = await pack($, path, name, tmp)
    const { size } = await $.fs.stat(packed)
    if (size > MAX_BYTES) throw new Error(`packed it is ${sizeText(size)}, and Discord takes 10 MB at most`)
    await upload($, bot, threadId, packed, `${name}.${ending}`, size, tmp)
    return `Sent: ${name}.${ending} (${sizeText(size)})${leftOut.length ? `. Left out: ${leftOut.join(', ')}` : ''}`
  } finally {
    await removeFolder($, tmp).catch(() => {})
  }
}

// Sends each path; the answer, for Claude, says what became of every one. `renew` makes a new
// thread in place of one that is gone, and resolves its id, or null when there is to be none.
export async function sendFiles(
  $: any, bot: Bot, threadId: string, paths: string[], renew: () => Promise<string | null>,
): Promise<{ sent: number; report: string }> {
  const lines: string[] = []
  let sent = 0
  for (const path of paths.slice(0, MAX_FILES)) {
    try {
      const line = await sendOne($, bot, threadId, path).catch(async (err: unknown) => {
        const next = err instanceof ThreadGone ? await renew() : null
        if (!next) throw err
        threadId = next
        return sendOne($, bot, threadId, path)
      })
      lines.push(line)
      sent++
    } catch (err) {
      lines.push(`NOT sent: ${path}: ${reason(err)}`)
    }
  }
  for (const path of paths.slice(MAX_FILES)) lines.push(`NOT sent: ${path}: only ${MAX_FILES} at a time`)
  return { sent, report: lines.join('\n') }
}

// ---- In ----

// Discord strips spaces and other alphabets from `filename` and keeps the real name in `title`.
export function attachmentsOf(message: any): Attachment[] {
  return (message?.attachments ?? []).map((a: any) => {
    const filename = String(a.filename ?? 'file')
    const ending = filename.match(/\.[A-Za-z0-9]{1,10}$/)?.[0] ?? ''
    const title = a.title ? String(a.title) : ''
    return {
      url: String(a.url ?? ''),
      name: title ? (title.toLowerCase().endsWith(ending.toLowerCase()) ? title : title + ending) : filename,
      type: String(a.content_type ?? 'unknown type').split(';')[0]!,
      size: Number(a.size ?? 0),
    }
  })
}

// A name every system takes: Windows refuses the most characters, a dot at the end, and CON or NUL.
export function safeName(name: string): string {
  const safe = name.normalize('NFC')
    .replace(/[/\\:*?"<>|\x00-\x1f\x7f]/g, '_')
    .slice(-120)
    .replace(/^[.\s-]+/, '_')
    .replace(/[.\s]+$/, '')
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(safe) ? `_${safe}` : safe || 'file'
}

// The files that came from Discord, as Claude may spell their paths.
const received = new Set<string>()
const spelled = (path: string) => (system?.os === 'windows' ? path.replaceAll('/', '\\').toLowerCase() : path)
export const isReceived = (path: unknown) => typeof path === 'string' && received.has(spelled(path))

export async function download($: any, url: string, dir: string, name: string): Promise<string> {
  const s = await getSystem($)
  const part = `${crypto.randomUUID()}.part`
  const path = join(s, dir, name)
  await $.fs.write(join(s, dir, part), '') // makes the folder too
  try {
    await runCurl($, dir, [`url = ${quote(url)}`, `output = ${quote(part)}`, 'fail', 'max-time = 580'], 590_000)
    await $.fs.rename(join(s, dir, part), path)
  } catch (err) {
    await $.fs.remove(join(s, dir, part)).catch(() => {})
    throw err
  }
  received.add(spelled(path))
  return path
}

// Saves a message's files; each comes back with its path, or as why it could not be saved.
export async function saveFiles(
  $: any, messageId: string, files: Attachment[],
): Promise<{ saved: (Attachment & { path: string })[]; failed: string[] }> {
  const saved: (Attachment & { path: string })[] = []
  const failed: string[] = []
  if (files.length === 0) return { saved, failed }
  const s = await getSystem($)
  const { scratchpadDir } = await $.session.info()
  const dir = join(s, scratchpadDir ?? join(s, s.temp, 'discord-threads'), 'from-discord', messageId)
  const names: string[] = []
  for (const [i, file] of files.entries()) {
    try {
      const url = new URL(file.url)
      if (url.protocol !== 'https:' || !CDN.includes(url.hostname)) throw new Error('not a Discord file')
      let name = safeName(file.name)
      // Compared without case, as many disks do.
      if (names.includes(name.toLowerCase())) name = `${i + 1}-${name}`
      names.push(name.toLowerCase())
      saved.push({ ...file, path: await download($, file.url, dir, name) })
    } catch (err) {
      failed.push(`${file.name} (${reason(err)})`)
    }
  }
  return { saved, failed }
}
