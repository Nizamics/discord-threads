declare module 'claude-code' {
  interface PluginState {
    'discord-threads': {
      until: number | null
      isAsking: boolean
      error: string | null
      now: number
      sent: number
      received: number
      thread: string | null
      cursor: string | null
      readError: string | null
      writers: readonly string[]
    }
  }
}
