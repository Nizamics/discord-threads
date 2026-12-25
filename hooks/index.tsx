// The mod's one hooks module: it hooks each event and hands it to bridge.tsx.
//   settings.ts -> the values from the setup screen
//   discord.ts  -> the calls to Discord
//   format.ts   -> turns an answer into messages Discord takes
//   files.ts    -> files, both ways
//   bridge.tsx  -> the timer, the button, and what happens on each event
import type { Register } from 'claude-code'
import { configure, onAnswer, onReadCheck, onSendFiles, onStart, onStatus, row } from './bridge'

export const register: Register = (on, options) => {
  configure(options)

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await onStart($)
    return started
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    await onAnswer($, e).catch(() => {})
    return result
  })

  on('session.state', async ($, e, next) => {
    await onStatus($, e).catch(() => {})
    return next(e)
  })

  on('tool.run', { tool: 'mcp__discord-threads__send_file_to_discord' }, ($, e) => onSendFiles($, e))

  on('tool.check', { tool: 'Read' }, async ($, e, next) => onReadCheck(e, await next(e)))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => (await row($, e)) ?? next(e))
}
