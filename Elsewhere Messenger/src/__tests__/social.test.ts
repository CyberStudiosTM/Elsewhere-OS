import { describe, expect, it, vi } from 'vitest'

vi.mock('../services/connectedClient', () => ({ cloud: null }))
const { pieces, timeAgo, noticeText, noticeHref } = await import('../social/socialApi')

describe('social post text', () => {
  it('finds #tags, @mentions and links without touching the rest', () => {
    expect(pieces('the machine issue is out #BBB #y2k hi @dollface and @cyber.threed. see https://elsewhereos.online/x!')).toEqual([
      { kind: 'text', text: 'the machine issue is out ', value: 'the machine issue is out ' },
      { kind: 'tag', text: '#BBB', value: 'bbb' },
      { kind: 'text', text: ' ', value: ' ' },
      { kind: 'tag', text: '#y2k', value: 'y2k' },
      { kind: 'text', text: ' hi ', value: ' hi ' },
      { kind: 'mention', text: '@dollface', value: 'dollface' },
      { kind: 'text', text: ' and ', value: ' and ' },
      { kind: 'mention', text: '@cyber.threed', value: 'cyber.threed' },
      { kind: 'text', text: '. see ', value: '. see ' },
      { kind: 'link', text: 'https://elsewhereos.online/x', value: 'https://elsewhereos.online/x' },
      { kind: 'text', text: '!', value: '!' },
    ])
  })
  it('ignores emails, mid-word hashes and too-short handles', () => {
    expect(pieces('mail me@elsewhere.com, c#sharp, @ab, #a').every(p => p.kind === 'text')).toBe(true)
  })
  it('never invents markup from html', () => {
    expect(pieces('<img src=x onerror=alert(1)>').map(p => p.kind)).toEqual(['text'])
  })
})

describe('time and alerts', () => {
  const now = Date.parse('2026-12-10T12:00:00Z')
  it('says how long ago', () => {
    expect(timeAgo('2026-12-10T11:59:30Z', now)).toBe('now')
    expect(timeAgo('2026-12-10T11:15:00Z', now)).toBe('45m')
    expect(timeAgo('2026-12-10T02:00:00Z', now)).toBe('10h')
    expect(timeAgo('2026-12-07T12:00:00Z', now)).toBe('3d')
  })
  it('words each alert', () => {
    expect(noticeText({ kind: 'reaction', detail: 'love' })).toBe('sent ♡ to your post')
    expect(noticeText({ kind: 'repost', detail: 'so true' })).toBe('quoted your post')
    expect(noticeText({ kind: 'wall', detail: 'hi' })).toBe('signed your guestbook')
  })
  it('links each alert to the right place', () => {
    const id = '00000000-0000-4000-8000-000000000001'
    expect(noticeHref({ kind: 'comment', post: id, post_kind: 'feed', handle: 'doll' }, 'cyber')).toContain('feed=' + id)
    expect(noticeHref({ kind: 'forum_reply', post: id, post_kind: 'topic', handle: 'doll' }, 'cyber')).toContain('post=' + id)
    expect(noticeHref({ kind: 'wall', post: null, post_kind: null, handle: 'doll' }, 'cyber')).toContain('people=cyber')
    expect(noticeHref({ kind: 'friend_request', post: null, post_kind: null, handle: 'doll' }, 'cyber')).toContain('people=doll')
  })
})
