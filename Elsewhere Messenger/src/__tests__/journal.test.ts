import { describe, expect, it, vi } from 'vitest'
import { journalImageUrl, journalWebUrl } from '../services/journal'

vi.mock('../services/connectedClient', () => ({ cloud: null }))

describe('Elsewhere Journal links', () => {
  it('keeps the editor and public permalinks distinct', () => {
    expect(journalWebUrl()).toBe('https://elsewhereos.online/app/?journal=')
    expect(journalWebUrl('cyber.three_d', 'ee4fc11b-62f6-4ef8-a264-1f307fc07f14'))
      .toBe('https://elsewhereos.online/app/?journal=cyber.three_d&entry=ee4fc11b-62f6-4ef8-a264-1f307fc07f14')
  })

  it('accepts HTTPS images without embedded credentials', () => {
    expect(journalImageUrl('https://example.com/picture.webp')).toBe('https://example.com/picture.webp')
    for (const invalid of ['javascript:alert(1)', 'data:image/svg+xml,abc', '//example.com/x.png',
      'http://example.com/x.png', 'https://name:password@example.com/x.png']) expect(journalImageUrl(invalid)).toBeNull()
  })
})
