// Sends and receives real files with this computer's own curl, tar or zip, against a small
// stand-in for Discord on this computer: `node tests/real/run.mjs`. It needs Claude Code, but no
// login and no bot. The folder and file names are in Arabic on purpose: Windows is where they break.
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync, inflateRawSync } from 'node:zlib'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(realpathSync(mkdtempSync(join(tmpdir(), 'real-'))), 'مجلد الاختبار')
const at = (...parts) => join(root, ...parts)
const put = (path, data) => { mkdirSync(dirname(at(path)), { recursive: true }); writeFileSync(at(path), data) }
const sha = data => createHash('sha256').update(data).digest('hex')
const wait = ms => new Promise(done => setTimeout(done, ms))

const big = randomBytes(9_900_000)
put('files/صورة كبيرة.jpg', big)
put('files/.env', 'SECRET=1')
put('project/مشروع/اقرأني.md', 'مرحبا')
put('project/مشروع/src/main.ts', 'export {}\n'.repeat(1000))
put('project/مشروع/.env', 'SECRET=1')
put('project/مشروع/key', '-----BEGIN OPENSSH PRIVATE KEY-----\nabc')
put('project/مشروع/node_modules/x/index.js', 'x')
mkdirSync(at('tmp'))

// ---- The stand-in for Discord ----
const got = []
const server = createServer((req, res) => {
  const chunks = []
  req.on('data', c => chunks.push(c))
  req.on('end', () => {
    if (req.method === 'GET') {
      res.writeHead(req.url === '/get' ? 200 : 404).end(req.url === '/get' ? big : 'no')
      return
    }
    const body = Buffer.concat(chunks)
    const edge = `--${req.headers['content-type'].match(/boundary=(.+)$/)[1]}`
    const parts = []
    for (let from = body.indexOf(edge); ;) {
      const to = body.indexOf(edge, from + edge.length)
      if (to < 0) break
      const part = body.subarray(from + edge.length + 2, to - 2)
      const cut = part.indexOf('\r\n\r\n')
      parts.push({ head: part.subarray(0, cut).toString(), data: part.subarray(cut + 4) })
      from = to
    }
    got.push({
      url: req.url, token: req.headers.authorization, message: JSON.parse(parts[0].data.toString()),
      name: parts[1].head.match(/filename="((?:[^"\\]|\\.)*)"/)[1], data: parts[1].data,
    })
    res.writeHead(200).end('{"id":"1"}')
  })
})
await new Promise(done => server.listen(0, '127.0.0.1', done))
const api = `http://127.0.0.1:${server.address().port}`

// ---- A mod made of this mod's own files ----
mkdirSync(at('mod/.claude-plugin'), { recursive: true })
mkdirSync(at('mod/hooks'))
for (const file of ['files.ts', 'discord.ts']) cpSync(join(here, '../../hooks', file), at('mod/hooks', file))
put('mod/hooks/mod.ts', readFileSync(join(here, 'mod.ts'), 'utf8').replace('../../hooks/files', './files'))
put('mod/.claude-plugin/plugin.json', '{"name":"real-test","version":"1.0.0","description":"A test."}')
put('mod/hooks/hooks.json', '{"modules":["./mod.ts"]}')
put('mod/config.json', JSON.stringify({
  api, dir: at('from discord/1'), name: 'صورة.jpg', out: at('result.json'),
  paths: [at('files/صورة كبيرة.jpg'), at('files/.env'), at('project/مشروع')],
}))

const claude = spawn('claude', ['-p', 'ok', '--plugin-dir', 'mod', '--debug-file', 'debug.log'], {
  cwd: root, shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, TEMP: at('tmp'), TMP: at('tmp'), TMPDIR: at('tmp'), CLAUDE_CONFIG_DIR: at('config') },
})
let said = ''
for (const stream of [claude.stdout, claude.stderr]) stream.on('data', d => (said += d))
const ended = new Promise(done => claude.on('close', done))
for (let i = 0; i < 240 && !existsSync(at('result.json')); i++) await wait(500)
await Promise.race([ended, wait(10_000)])
claude.kill()
server.close()

// ---- What came of it ----
function unzip(data) {
  const files = {}
  let end = data.length - 22
  while (data.readUInt32LE(end) !== 0x06054b50) end--
  for (let at = data.readUInt32LE(end + 16), n = data.readUInt16LE(end + 10); n > 0; n--) {
    const [flags, method] = [data.readUInt16LE(at + 8), data.readUInt16LE(at + 10)]
    const [packed, name, extra, note] = [data.readUInt32LE(at + 20), data.readUInt16LE(at + 28), data.readUInt16LE(at + 30), data.readUInt16LE(at + 32)]
    const local = data.readUInt32LE(at + 42)
    const from = local + 30 + data.readUInt16LE(local + 26) + data.readUInt16LE(local + 28)
    const raw = data.subarray(from, from + packed)
    const path = data.subarray(at + 46, at + 46 + name).toString()
    if (!path.endsWith('/')) files[path] = { utf8: (flags & 0x800) !== 0, text: (method === 8 ? inflateRawSync(raw) : raw).toString() }
    at += 46 + name + extra + note
  }
  return files
}

let failed = 0
const check = (what, isOk, seen) => {
  console.log(`${isOk ? 'ok  ' : 'FAIL'} ${what}${isOk ? '' : `\n     ${JSON.stringify(seen)}`}`)
  if (!isOk) failed++
}
const result = existsSync(at('result.json')) ? JSON.parse(readFileSync(at('result.json'), 'utf8')) : null
if (!result) {
  console.log('The mod did not run.', said.slice(-600))
  if (existsSync(at('debug.log'))) console.log(readFileSync(at('debug.log'), 'utf8').split('\n').filter(l => /real-test|plugin|hooks/i.test(l)).slice(-30).join('\n'))
  process.exit(1)
}
const [photo, pack] = got
check('nothing went wrong', !result.error, result.error)
check('two of the three were sent', result.sent?.sent === 2 && got.length === 2, result.sent)
check('the secret file was refused', /NOT sent: .*\.env: it looks like a password/.test(result.sent?.report), result.sent?.report)
check('a 9.4 MB photo arrived whole', photo && sha(photo.data) === sha(big), photo?.data.length)
check('its Arabic name arrived', photo?.name === 'صورة كبيرة.jpg', photo?.name)
check('so did the message and the token', photo?.message.content.includes('صورة كبيرة.jpg') && photo.token === 'Bot real-test', photo?.message)
if (pack?.name.endsWith('.zip')) {
  const files = unzip(pack.data)
  check('the folder is a zip with exactly the right files', Object.keys(files).sort().join() === 'folder/src/main.ts,folder/اقرأني.md', Object.keys(files))
  check('their contents are right', files['folder/اقرأني.md']?.text === 'مرحبا' && files['folder/src/main.ts']?.text.length === 10_000, null)
  // Info-ZIP's zip, the second choice on Linux, never marks them.
  if (!process.env.PLAIN_ZIP) check('Arabic names are marked as UTF-8', files['folder/اقرأني.md']?.utf8, files['folder/اقرأني.md'])
} else {
  const text = pack ? gunzipSync(pack.data).toString() : ''
  check('the folder is a .tar.gz with the right files', pack?.name === 'مشروع.tar.gz' && text.includes('اقرأني.md') && text.includes('main.ts') && !text.includes('SECRET') && !text.includes('PRIVATE KEY'), pack?.name)
}
check('what it left out is said', /مشروع\/\.env/.test(result.sent?.report) && /مشروع\/key/.test(result.sent?.report), result.sent?.report)
check('a file from Discord was saved whole', result.path && sha(readFileSync(result.path)) === sha(big), result.path)
check('under its Arabic name, and Claude may read it', /صورة\.jpg$/.test(result.path) && result.mayRead === true, result)
check('a failed download is an error and leaves nothing', /404/.test(result.missing) && readdirSync(at('from discord/1')).length === 1, [result.missing, readdirSync(at('from discord/1'))])
check('no temporary files are left', readdirSync(at('tmp')).filter(n => n.startsWith('discord-threads')).length === 0, readdirSync(at('tmp')))
console.log(failed ? `${failed} failed` : `All right on ${process.platform}.`)
rmSync(dirname(root), { recursive: true, force: true, maxRetries: 5 })
process.exit(failed ? 1 : 0)
