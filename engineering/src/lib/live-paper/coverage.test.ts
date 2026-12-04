import { describe, expect, it } from 'vitest'
import { selectPaperScan } from './coverage'
import { newPaperState, restorePaperState } from './portfolio'

const universe = Array.from({ length: 256 }, (_, i) => `pm-market-${String(i).padStart(3, '0')}`)
describe('bounded rotating paper discovery', () => {
  it('covers the whole universe while retaining every held market on every scan', () => {
    const held = new Set(universe.slice(0, 30)), visited = new Set<string>()
    let after: string | null = null
    for (let scan = 0; scan < 13; scan++) {
      const next = selectPaperScan([...universe, universe[0]], held, after)
      expect(next.slugs).toHaveLength(48)
      expect(new Set(next.slugs).size).toBe(48)
      expect(next.slugs.slice(0, 30)).toEqual([...held])
      // No valid response or fill is required to advance past a failed/stale candidate.
      next.slugs.forEach(slug => visited.add(slug)); after = next.after
    }
    expect(visited.size).toBe(256)
  })
  it('survives cursor-market removal, new holdings, wraparound and a small catalogue', () => {
    const first = selectPaperScan(universe, new Set(), null)
    const held = new Set(first.slugs.slice(0, 10))
    const second = selectPaperScan(universe.filter(s => s !== first.after), held, first.after)
    expect(second.slugs[10]).toBe(universe[48])
    const end = selectPaperScan(universe, held, universe.at(-1)!)
    expect(end.slugs[10]).toBe(universe[10])
    expect(selectPaperScan(['pm-a', 'pm-a', 'pm-b'], new Set(['pm-missing', 'pm-b']), null).slugs).toEqual(['pm-b', 'pm-a'])
  })
  it('persists coverage across writers/reloads without changing ledger replay; old journals start at the beginning', () => {
    const state = newPaperState('coverage-test', new Date().toISOString())
    state.session.scanAfter = 'pm-market-047'
    const restored = restorePaperState(JSON.stringify(state.session))
    expect(restored.session.scanAfter).toBe('pm-market-047')
    expect(restored.ledger).toEqual(state.ledger)
    const { scanAfter: _, ...legacy } = state.session
    expect(restorePaperState(JSON.stringify(legacy)).session.scanAfter).toBeNull()
    expect(() => restorePaperState(JSON.stringify({ ...legacy, scanAfter: 48 }))).toThrow('coverage cursor')
  })
})
