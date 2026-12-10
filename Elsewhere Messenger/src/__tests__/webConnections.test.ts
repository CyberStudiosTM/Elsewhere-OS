import { describe, expect, it } from 'vitest'
import { allowed } from '../../supabase/functions/elsewhere-connect-proxy/allow.ts'
import { browserRoute } from '../services/connectFetch'
import { matchOAuthMessage } from '../services/webOAuth'
import { forgetWebCredentials } from '../services/webCredentials'
import { validSnowflake } from '../services/discordBotWeb'

const req = (method: string, url: string) => allowed(method, new URL(url))

describe('connection relay allowlist', () => {
  it('passes only the X and Discord calls Elsewhere makes', () => {
    expect(req('POST', 'https://api.x.com/2/oauth2/token')).toBe(true)
    expect(req('GET', 'https://api.x.com/2/users/me')).toBe(true)
    expect(req('GET', 'https://api.x.com/2/dm_events?max_results=50')).toBe(true)
    expect(req('POST', 'https://api.x.com/2/dm_conversations/with/12345/messages')).toBe(true)
    expect(req('GET', 'https://discord.com/api/v10/users/@me/guilds')).toBe(true)
    expect(req('GET', 'https://discord.com/api/v10/channels/123456789012345678/messages?limit=40')).toBe(true)
    expect(req('POST', 'https://discord.com/api/v10/channels/123456789012345678/messages')).toBe(true)
  })
  it('refuses everything else (no open proxy)', () => {
    expect(req('GET', 'https://example.com/')).toBe(false)
    expect(req('GET', 'http://api.x.com/2/users/me')).toBe(false)
    expect(req('DELETE', 'https://discord.com/api/v10/channels/123456789012345678/messages')).toBe(false)
    expect(req('GET', 'https://discord.com/api/v10/guilds/1/members')).toBe(false)
    expect(req('GET', 'https://api.x.com/2/users/me?evil=1')).toBe(false)
    expect(req('GET', 'https://user:pw@discord.com/api/v10/users/@me')).toBe(false)
    expect(req('GET', 'https://discord.com:8443/api/v10/users/@me')).toBe(false)
    expect(req('POST', 'https://discord.com/api/v10/channels/../../users/@me/messages')).toBe(false)
  })
})

describe('browser routes', () => {
  it('goes direct where the service allows browsers, relays X and Discord, blocks the rest', () => {
    expect(browserRoute('https://api.spotify.com/v1/me/player/currently-playing')).toBe('direct')
    expect(browserRoute('https://graph.facebook.com/v27.0/me')).toBe('direct')
    expect(browserRoute('https://api.x.com/2/users/me')).toBe('relay')
    expect(browserRoute('https://discord.com/api/v10/users/@me')).toBe('relay')
    expect(browserRoute('https://evil.example/steal')).toBe(null)
    expect(browserRoute('http://api.spotify.com/v1/me')).toBe(null)
    expect(browserRoute('not a url')).toBe(null)
  })
})

describe('web sign-in return', () => {
  const ok = { type: 'elsewhere-oauth', state: 'abc', code: 'xyz', error: '' }
  it('accepts only our own return page for the sign-in we started', () => {
    expect(matchOAuthMessage({ origin: 'https://elsewhereos.online', data: ok }, 'https://elsewhereos.online', 'abc'))
      .toEqual({ state: 'abc', code: 'xyz', error: '' })
    expect(matchOAuthMessage({ origin: 'https://evil.example', data: ok }, 'https://elsewhereos.online', 'abc')).toBe(null)
    expect(matchOAuthMessage({ origin: 'https://elsewhereos.online', data: ok }, 'https://elsewhereos.online', 'other')).toBe(null)
    expect(matchOAuthMessage({ origin: 'https://elsewhereos.online', data: { ...ok, type: 'x' } }, 'https://elsewhereos.online', 'abc')).toBe(null)
  })
})

describe('remembered web connections', () => {
  it('forgets only Elsewhere connection entries', () => {
    const map = new Map<string, string>([['elsewhere.web.connection.discord-bot.u1', '"t"'], ['other', 'keep']])
    const storage = {
      get length() { return map.size }, key: (i: number) => [...map.keys()][i] ?? null,
      getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k), clear: () => map.clear(),
    } as unknown as Storage
    Object.defineProperty(storage, 'elsewhere.web.connection.discord-bot.u1', { value: '"t"', enumerable: true, configurable: true })
    Object.defineProperty(storage, 'other', { value: 'keep', enumerable: true, configurable: true })
    forgetWebCredentials(storage)
    expect(map.has('elsewhere.web.connection.discord-bot.u1')).toBe(false)
    expect(map.get('other')).toBe('keep')
  })
  it('validates Discord ids like the desktop bot', () => {
    expect(validSnowflake('123456789012345678')).toBe(true)
    expect(validSnowflake('12')).toBe(false)
    expect(validSnowflake('1234567890123456/../')).toBe(false)
  })
})
