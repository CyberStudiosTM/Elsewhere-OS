import { describe, expect, it } from 'vitest'
import sql from '../../supabase/24_name_and_handle_changes.sql?raw'
import { cleanHandle, validHandle } from '../services/profiles'

describe('changing your name and @handle', () => {
  it('cleans what people type the same way the server does', () => {
    expect(cleanHandle('  @Kitten.Chan ')).toBe('kitten.chan')
    expect(validHandle('kitten.chan')).toBe(true)
    expect(validHandle('ab')).toBe(false)
    expect(validHandle('no spaces')).toBe(false)
    expect(validHandle('a'.repeat(31))).toBe(false)
  })
  it('the server function keeps the safety rules', () => {
    expect(sql).toMatch(/interval '14 days'/)                        // one change every 14 days
    expect(sql).toMatch(/interval '30 days'/)                        // old handle held + forwarded for 30 days
    expect(sql).toMatch(/\^\[a-z0-9_\.\]\{3,30\}\$/)                 // same format as sign-up
    expect(sql).toMatch(/revoke update on public\.elsewhere_profiles from authenticated/)
    expect(sql).toMatch(/before insert on public\.elsewhere_profiles/) // new sign-ups can't grab a held handle
  })
})
