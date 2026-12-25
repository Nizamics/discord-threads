// Runs the mod's own file functions with the programs of this computer. See run.mjs.
import type { Register } from 'claude-code'
import { download, isReceived, sendFiles } from '../../hooks/files'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    const { api, paths, dir, name, out } = JSON.parse(String(await $.fs.read(`${$.plugin.root}/config.json`)))
    const result: Record<string, unknown> = {}
    try {
      const bot = { api, token: 'real-test', channelId: '1', ownerId: null }
      result.sent = await sendFiles($, bot, '1', paths, async () => null)
      result.path = await download($, `${api}/get`, dir, name)
      result.mayRead = isReceived(result.path)
      result.missing = await download($, `${api}/nothing`, dir, 'x').catch((err: unknown) => String(err))
    } catch (err) {
      result.error = String(err)
    }
    await $.fs.write(out, JSON.stringify(result))
    return started
  })
}
