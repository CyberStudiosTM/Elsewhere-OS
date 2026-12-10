// The only X and Discord requests the Elsewhere relay will pass on.
const ID = '\\d{1,25}'
// [method, host, path pattern, query allowed]
const ALLOWED: Array<[string, string, RegExp, boolean]> = [
  ['POST', 'api.x.com', /^\/2\/oauth2\/token$/, false],
  ['GET', 'api.x.com', /^\/2\/users\/me$/, false],
  ['GET', 'api.x.com', /^\/2\/users\/by\/username\/[A-Za-z0-9_]{1,15}$/, false],
  ['GET', 'api.x.com', /^\/2\/dm_events$/, true],
  ['POST', 'api.x.com', /^\/2\/dm_conversations\/[\d-]{1,51}\/messages$/, false],
  ['POST', 'api.x.com', new RegExp(`^/2/dm_conversations/with/${ID}/messages$`), false],
  ['POST', 'discord.com', /^\/api\/v10\/oauth2\/token$/, false],
  ['GET', 'discord.com', /^\/api\/v10\/users\/@me$/, false],
  ['GET', 'discord.com', /^\/api\/v10\/users\/@me\/guilds$/, false],
  ['GET', 'discord.com', new RegExp(`^/api/v10/guilds/${ID}/channels$`), false],
  ['GET', 'discord.com', new RegExp(`^/api/v10/channels/${ID}/messages$`), true],
  ['POST', 'discord.com', new RegExp(`^/api/v10/channels/${ID}/messages$`), false],
]

/** True when this exact request is one Elsewhere makes. */
export function allowed(method: string, target: URL): boolean {
  if (target.protocol !== 'https:' || target.username || target.password || target.port) return false
  return ALLOWED.some(([m, host, path, query]) => m === method && host === target.hostname && path.test(target.pathname) && (query || !target.search))
}

