import { describe, expect, it } from 'vitest'
import { paperScanDueAt } from './scheduler'

describe('absolute paper scan cadence', () => {
  it('scans promptly after delayed catalogue arrival instead of every other mount tick', () => {
    let lastScanAt: string | null = null
    const scans: number[] = []
    // Mount is t=0; catalogue first arrives t=3s. The cheap scheduler wakes each second.
    for (let now = 0; now <= 95_000; now += 1000) {
      if (now < 3000 || now < paperScanDueAt(lastScanAt)) continue
      scans.push(now); lastScanAt = new Date(now).toISOString()
    }
    expect(scans).toEqual([3000, 33000, 63000, 93000])
  })
  it('tolerates an early boundary wake without losing another full period', () => {
    const lastScanAt = new Date(370).toISOString()
    const wakes = [30_369, 30_371, 31_371]
    expect(wakes.find(now => now >= paperScanDueAt(lastScanAt))).toBe(30_371)
  })
  it('uses another writer’s durable deadline and schedules from a resumed scan without catch-up bursts', () => {
    let lastScanAt = new Date(4500).toISOString()
    expect(34_499 >= paperScanDueAt(lastScanAt)).toBe(false)
    expect(34_500 >= paperScanDueAt(lastScanAt)).toBe(true)
    // A page hidden until t=100s does one scan now, not scans for missed intervals.
    expect(100_000 >= paperScanDueAt(lastScanAt)).toBe(true)
    lastScanAt = new Date(100_000).toISOString()
    expect(100_001 >= paperScanDueAt(lastScanAt)).toBe(false)
    expect(paperScanDueAt(lastScanAt)).toBe(130_000)
  })
})
