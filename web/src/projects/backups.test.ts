import { describe, expect, it } from 'vitest'
import { commitBackupKeep, restoredFileName, totalBytes } from './backups'

describe('commitBackupKeep', () => {
  it('keeps a whole number inside the bounds', () => {
    expect(commitBackupKeep('5')).toBe(5)
    expect(commitBackupKeep('7.4')).toBe(7)
  })

  it('clamps to one copy at least and a hundred at most', () => {
    expect(commitBackupKeep('0')).toBe(1)
    expect(commitBackupKeep('-3')).toBe(1)
    expect(commitBackupKeep('5000')).toBe(100)
  })

  it('takes the number v-model hands back from a number box, not only a string', () => {
    expect(commitBackupKeep(3)).toBe(3)
    expect(commitBackupKeep(0)).toBe(1)
  })

  it('reads an emptied or unreadable box as the default ten', () => {
    expect(commitBackupKeep('')).toBe(10)
    expect(commitBackupKeep('lots')).toBe(10)
  })
})

describe('restoredFileName', () => {
  it("is the original file's name with the backup's day, without the extension", () => {
    const name = restoredFileName('C:\\Users\\x\\Projects\\EL84 amp.tbench', 'Push-pull', '2026-12-18T10:15:00Z')
    expect(name).toBe('EL84 amp (restored 2026-12-18)')
  })

  it("takes the legacy extension off as well", () => {
    expect(restoredFileName('/home/x/Test.qa403', 'Test', '2026-12-18T10:15:00Z')).toBe('Test (restored 2026-12-18)')
  })

  it("falls back on the project's name when the set does not say which file it was", () => {
    expect(restoredFileName('', 'GM70: big one', '2026-12-18T10:15:00Z')).toBe('GM70 big one (restored 2026-12-18)')
  })
})

describe('totalBytes', () => {
  it('adds up a set', () => {
    expect(totalBytes([{ bytes: 1000 }, { bytes: 2500 }])).toBe(3500)
    expect(totalBytes([])).toBe(0)
  })
})
