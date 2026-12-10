// Elsewhere Web's Discord server bot: the browser twin of src-tauri/src/discord_bot.rs.
// REST calls go through Elsewhere's relay (Discord blocks browser calls); the live gateway is a normal
// WebSocket, which Discord does allow from a browser. The bot token stays in this tab's memory, and in
// this browser's storage only when "remember" is on.
import { connectFetch } from './connectFetch'
import { forgetWebCredential, readWebCredential, saveWebCredential } from './webCredentials'

const API = 'https://discord.com/api/v10'
const GATEWAY = 'wss://gateway.discord.gg/?v=10&encoding=json'
// Guilds, guild messages and message content, the same intents as the desktop bot.
const INTENTS = (1 << 0) | (1 << 9) | (1 << 15)

let token: string | null = null
let socket: WebSocket | null = null
let heartbeat = 0
let generation = 0

/** Same event names as the desktop app, delivered as window events in the browser. */
export function emitDiscordEvent(name: string, payload: unknown) {
  window.dispatchEvent(new CustomEvent(name, { detail: payload }))
}

export function validSnowflake(id: string) { return /^\d{15,25}$/.test(id) }

async function api<T>(path: string, method: 'GET' | 'POST' = 'GET', body?: unknown): Promise<T> {
  if (!token) throw new Error('Connect the Elsewhere bot first')
  const response = await connectFetch(API + path, {
    method,
    headers: { Authorization: 'Bot ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const payload = await response.json().catch(() => null) as (T & { message?: string; code?: number }) | null
  if (!response.ok) {
    if (response.status === 429) throw new Error(`Discord rate limited. Retry after ${response.headers.get('retry-after') || 'a few'} seconds.`)
    if (method === 'POST' && response.status === 403 && (payload?.code === 50013 || payload?.code === 50001)) {
      throw new Error('Discord denied the send (403). In this channel, check the bot’s View Channel and Send Messages permissions and channel or category overrides. Replies also need Read Message History.')
    }
    throw new Error(`Discord HTTP ${response.status}: ${payload?.message || 'Request denied'}`)
  }
  return payload as T
}

function stopGateway() {
  generation++
  window.clearInterval(heartbeat)
  heartbeat = 0
  const old = socket
  socket = null
  if (old && old.readyState <= WebSocket.OPEN) old.close(1000)
}

function startGateway(botToken: string) {
  stopGateway()
  const mine = ++generation
  let seq: number | null = null
  let reconnects = 0
  const open = () => {
    if (mine !== generation) return
    emitDiscordEvent('elsewhere:discord:gateway-status', 'connecting')
    const ws = new WebSocket(GATEWAY)
    socket = ws
    ws.onmessage = event => {
      let data: { op?: number; d?: unknown; s?: number | null; t?: string }
      try { data = JSON.parse(String(event.data)) } catch { return }
      if (typeof data.s === 'number') seq = data.s
      if (data.op === 10) {
        const every = Number((data.d as { heartbeat_interval?: number })?.heartbeat_interval) || 41250
        window.clearInterval(heartbeat)
        heartbeat = window.setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ op: 1, d: seq })) }, every)
        ws.send(JSON.stringify({ op: 2, d: { token: botToken, intents: INTENTS, properties: { os: 'browser', browser: 'elsewhere', device: 'elsewhere' } } }))
      } else if (data.op === 1) {
        ws.send(JSON.stringify({ op: 1, d: seq }))
      } else if (data.op === 0) {
        if (data.t === 'READY') { reconnects = 0; emitDiscordEvent('elsewhere:discord:gateway-status', 'connected') }
        if (data.t === 'MESSAGE_CREATE' || data.t === 'MESSAGE_UPDATE' || data.t === 'MESSAGE_DELETE') {
          emitDiscordEvent('elsewhere:discord:gateway-message', { kind: data.t, message: data.d })
        }
      } else if (data.op === 7 || data.op === 9) {
        ws.close(4000)
      }
    }
    ws.onclose = event => {
      window.clearInterval(heartbeat)
      if (mine !== generation) return
      if (event.code === 4014) { emitDiscordEvent('elsewhere:discord:gateway-status', 'Message Content intent not authorized in Discord Developer Portal'); return }
      if (event.code === 4004 || reconnects >= 8) { emitDiscordEvent('elsewhere:discord:gateway-status', 'Gateway unavailable; reconnect bot manually'); return }
      reconnects++
      emitDiscordEvent('elsewhere:discord:gateway-status', 'reconnecting')
      window.setTimeout(open, Math.min(30_000, 1000 * 2 ** reconnects))
    }
  }
  open()
}

async function connect(botToken: string, remember: boolean | null) {
  if (botToken.length < 25 || botToken.length > 512 || /\s/.test(botToken)) throw new Error('Enter a valid bot token privately in Elsewhere.')
  const previous = token
  token = botToken
  let identity: { id: string; username: string }
  try { identity = await api<{ id: string; username: string }>('/users/@me') }
  catch (cause) { token = previous; throw cause }
  if (remember === true) await saveWebCredential('discord-bot', botToken)
  else if (remember === false) await forgetWebCredential('discord-bot')
  startGateway(botToken)
  emitDiscordEvent('elsewhere:discord:bot-connected', true)
  return { id: identity.id, username: identity.username }
}

export const webBot = {
  connect: (botToken: string, remember: boolean) => connect(botToken.trim(), remember),
  async restore() {
    const saved = await readWebCredential<string>('discord-bot')
    return saved ? connect(saved, null) : null
  },
  async disconnect() {
    stopGateway()
    token = null
    await forgetWebCredential('discord-bot')
    emitDiscordEvent('elsewhere:discord:gateway-status', 'disconnected')
  },
  guilds: () => api<unknown[]>('/users/@me/guilds'),
  channels(guildId: string) {
    if (!validSnowflake(guildId)) throw new Error('Invalid Discord snowflake ID')
    return api<unknown[]>(`/guilds/${guildId}/channels`)
  },
  messages(channelId: string) {
    if (!validSnowflake(channelId)) throw new Error('Invalid Discord snowflake ID')
    return api<unknown[]>(`/channels/${channelId}/messages?limit=40`)
  },
  send(channelId: string, content: string, replyId?: string) {
    if (!validSnowflake(channelId)) throw new Error('Invalid Discord snowflake ID')
    if (!content.trim() || [...content].length > 2000) throw new Error('Message must be 1–2000 characters')
    const body: Record<string, unknown> = { content, allowed_mentions: { parse: [] } }
    if (replyId) {
      if (!validSnowflake(replyId)) throw new Error('Invalid Discord snowflake ID')
      body.message_reference = { message_id: replyId, channel_id: channelId, fail_if_not_exists: true }
    }
    return api<unknown>(`/channels/${channelId}/messages`, 'POST', body)
  },
}
