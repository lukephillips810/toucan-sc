/**
 * Seeded pseudo-randomness. Every simulation in Toucan must be reproducible —
 * a signal you cannot re-run is a signal you cannot audit .
 *
 * Pure functions, no I/O — safe to import from tests and from the browser.
 */

export interface Rng {
  /** uniform [0,1) */
  next(): number
  /** uniform [min,max) */
  range(min: number, max: number): number
  /** standard normal via Box–Muller */
  normal(): number
  /** normal with mean/sd */
  gauss(mean: number, sd: number): number
  /** integer [0,n) */
  int(n: number): number
  /** Fisher–Yates shuffle, in place */
  shuffle<T>(arr: T[]): T[]
}

/** mulberry32 — small, fast, good enough for Monte Carlo, fully deterministic. */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0
  // Guard against the degenerate all-zero state.
  if (a === 0) a = 0x9e3779b9

  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  let spare: number | null = null
  const normal = (): number => {
    if (spare !== null) {
      const s = spare
      spare = null
      return s
    }
    // Box–Muller; u must be non-zero for the log.
    let u = next()
    while (u === 0) u = next()
    const v = next()
    const mag = Math.sqrt(-2 * Math.log(u))
    spare = mag * Math.sin(2 * Math.PI * v)
    return mag * Math.cos(2 * Math.PI * v)
  }

  return {
    next,
    normal,
    range: (min, max) => min + next() * (max - min),
    gauss: (mean, sd) => mean + normal() * sd,
    int: (n) => Math.floor(next() * n),
    shuffle<T>(arr: T[]): T[] {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1))
        ;[arr[i], arr[j]] = [arr[j], arr[i]]
      }
      return arr
    },
  }
}

/** Stable 32-bit hash — turns a question string into a reproducible base seed. */
export function hashSeed(text: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h >>> 0
}
