// The values from the setup screen (`userConfig` in plugin.json).
export type Settings = {
  token: string
  channelId: string
  serverId: string | null // known when the channel was given as its link
  notify: string[] // who to mention before anyone has written; not who may write
  label: string | null
  problem: string | null // why the mod can't start, for the person at the computer
}

export const WHERE = 'type /plugin, open Installed, choose discord-threads, then Configure options'
const TOKEN = /^[\w-]+\.[\w-]+\.[\w-]+$/
// A channel's ID, or its link; a link to a message in the channel does too.
const CHANNEL = /^(?:https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/channels\/(\d+)\/)?(\d{15,22})(?:\/\d*)?$/

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

export function readSettings(options: Readonly<Record<string, unknown>>): Settings {
  const token = text(options.bot_token).replace(/^Bot\s+/i, '')
  const channel = text(options.channel)
  const [, serverId = null, channelId = ''] = channel.match(CHANNEL) ?? []
  const notify = text(options.notify)
  const ids = notify.match(/\d{15,22}/g) ?? []
  const problem =
    token === '' || channel === '' ? `not set up yet: ${WHERE}`
    : !TOKEN.test(token) ? `the bot token doesn't look right: ${WHERE}`
    : channelId === '' ? `the channel should be its link or its ID: ${WHERE}`
    : notify !== '' && ids.length === 0 ? `"Who to notify" should be Discord user IDs (long numbers): ${WHERE}`
    : null
  return { token, channelId, serverId, notify: ids, label: text(options.label).slice(0, 40) || null, problem }
}
