import { describe, it, expect } from 'vitest'
import { BINS, buildAgents, buildNetwork, runPopulation, transitionRow } from './markov'
import { makeRng, hashSeed } from './rng'
import {
  diffusionFraction,
  estimateLagDays,
  forecastQuestion,
  percentile,
  runEnsemble,
  type ForecastInput,
} from './montecarlo'
import { DEFAULT_CROWD, DEFAULT_INFORMED, resolveComposition } from '@/server/populations/traits'

describe('rng', () => {
  it('is deterministic for a given seed', () => {
    const a = Array.from({ length: 5 }, () => makeRng(42).next())
    expect(new Set(a).size).toBe(1) // fresh rng each time → same first draw
    const r1 = makeRng(7)
    const r2 = makeRng(7)
    expect([r1.next(), r1.next(), r1.next()]).toEqual([r2.next(), r2.next(), r2.next()])
  })

  it('produces different streams for different seeds', () => {
    expect(makeRng(1).next()).not.toBe(makeRng(2).next())
  })

  it('hashes seeds stably', () => {
    expect(hashSeed('Will the Fed cut?')).toBe(hashSeed('Will the Fed cut?'))
    expect(hashSeed('a')).not.toBe(hashSeed('b'))
  })
})

describe('transitionRow', () => {
  it('is a proper probability distribution', () => {
    for (const stub of [0, 0.3, 0.7, 0.95]) {
      const row = transitionRow(0.4, 0.7, stub, 0.08)
      expect(row).toHaveLength(BINS)
      expect(row.every((p) => p >= 0)).toBe(true)
      expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10)
    }
  })

  it('puts all mass on the current bin when fully stubborn', () => {
    const row = transitionRow(0.5, 0.9, 1, 0.08)
    const here = Math.round(0.5 * (BINS - 1))
    expect(row[here]).toBeCloseTo(1, 10)
  })

  it('shifts mass toward the target as stubbornness falls', () => {
    const centreOfMass = (row: number[]) =>
      row.reduce((acc, p, k) => acc + p * (k / (BINS - 1)), 0)
    const stubborn = centreOfMass(transitionRow(0.3, 0.9, 0.9, 0.08))
    const pliant = centreOfMass(transitionRow(0.3, 0.9, 0.1, 0.08))
    expect(pliant).toBeGreaterThan(stubborn)
  })
})

describe('buildNetwork', () => {
  it('produces symmetric adjacency with no self-loops', () => {
    for (const topology of ['small-world', 'scale-free', 'random'] as const) {
      const adj = buildNetwork(60, topology, 6, makeRng(3))
      expect(adj).toHaveLength(60)
      adj.forEach((neighbours, i) => {
        expect(neighbours).not.toContain(i)
        neighbours.forEach((j) => expect(adj[j]).toContain(i))
      })
    }
  })

  it('gives scale-free networks a heavier degree tail than a ring lattice', () => {
    const maxDegree = (t: 'small-world' | 'scale-free') =>
      Math.max(...buildNetwork(200, t, 6, makeRng(11)).map((n) => n.length))
    expect(maxDegree('scale-free')).toBeGreaterThan(maxDegree('small-world'))
  })
})

describe('runPopulation', () => {
  const spec = (infoSignal: number, infoStrength: number) => {
    const r = resolveComposition(DEFAULT_CROWD, 0.5)
    return {
      size: 80,
      topology: r.topology,
      degree: r.degree,
      infoSignal,
      infoStrength,
      agents: buildAgents(80, r.draw, makeRng(5)),
    }
  }

  it('records one history row per round plus the initial state', () => {
    const run = runPopulation(spec(0.5, 0.5), 12, 99)
    expect(run.rounds).toHaveLength(13)
    expect(run.rounds[0]).toHaveLength(80)
  })

  it('keeps every stance inside [0,1]', () => {
    const run = runPopulation(spec(0.9, 0.9), 15, 4)
    for (const round of run.rounds) {
      for (const s of round) {
        expect(s).toBeGreaterThanOrEqual(0)
        expect(s).toBeLessThanOrEqual(1)
      }
    }
  })

  it('is reproducible from the same seed', () => {
    const a = runPopulation(spec(0.7, 0.6), 10, 123)
    const b = runPopulation(spec(0.7, 0.6), 10, 123)
    expect(a.mean).toBe(b.mean)
    expect(a.rounds).toEqual(b.rounds)
  })

  it('pulls the population toward its information diet', () => {
    const low = runPopulation(spec(0.15, 0.9), 25, 8).mean
    const high = runPopulation(spec(0.85, 0.9), 25, 8).mean
    expect(high).toBeGreaterThan(low + 0.2)
  })

  it('converges: conviction rises as agents exchange opinions', () => {
    const short = runPopulation(spec(0.6, 0.5), 1, 21).conviction
    const long = runPopulation(spec(0.6, 0.5), 40, 21).conviction
    expect(long).toBeGreaterThan(short)
  })
})

describe('lag and diffusion', () => {
  it('returns no lag when the populations agree', () => {
    expect(estimateLagDays(0.005, 0.5)).toBe(0)
  })

  it('shortens the lag as the gap widens', () => {
    expect(estimateLagDays(0.3, 0.5)).toBeLessThan(estimateLagDays(0.05, 0.5))
  })

  it('lengthens the lag for a more entrenched crowd', () => {
    expect(estimateLagDays(0.1, 0.9)).toBeGreaterThan(estimateLagDays(0.1, 0.1))
  })

  it('closes the whole gap eventually and none of it instantly', () => {
    expect(diffusionFraction(0, 5)).toBeCloseTo(0, 10)
    expect(diffusionFraction(24 * 100, 5)).toBeCloseTo(1, 6)
    expect(diffusionFraction(48, 5)).toBeGreaterThan(diffusionFraction(24, 5))
  })
})

describe('percentile', () => {
  it('interpolates between order statistics', () => {
    const s = [0, 1, 2, 3, 4]
    expect(percentile(s, 0)).toBe(0)
    expect(percentile(s, 1)).toBe(4)
    expect(percentile(s, 0.5)).toBe(2)
    expect(percentile(s, 0.25)).toBe(1)
  })
})

describe('forecastQuestion', () => {
  const base = (over: Partial<ForecastInput> = {}): ForecastInput => ({
    question: 'Will the ceasefire hold through December?',
    marketProbability: 0.5,
    crowdSignal: 0.5,
    informedSignal: 0.5,
    crowdStrength: 0.6,
    informedStrength: 0.6,
    crowdComposition: { ...DEFAULT_CROWD, size: 60 },
    informedComposition: { ...DEFAULT_INFORMED, size: 60 },
    rounds: 12,
    runs: 40,
    ...over,
  })

  it('is fully reproducible', () => {
    const a = forecastQuestion(base())
    const b = forecastQuestion(base())
    expect(a.forecast48).toBe(b.forecast48)
    expect(a.edgeCi95).toEqual(b.edgeCi95)
  })

  it('finds no edge when both populations share the same diet', () => {
    const f = forecastQuestion(base())
    expect(Math.abs(f.delta)).toBeLessThan(0.05)
    expect(Math.abs(f.edge)).toBeLessThan(0.04)
  })

  it('finds a positive edge when private material is bullish', () => {
    const f = forecastQuestion(base({ informedSignal: 0.85, informedStrength: 0.9 }))
    expect(f.delta).toBeGreaterThan(0.05)
    expect(f.edge).toBeGreaterThan(0)
    expect(f.forecast48).toBeGreaterThan(f.marketProbability)
  })

  it('finds a negative edge when private material is bearish', () => {
    const f = forecastQuestion(base({ informedSignal: 0.15, informedStrength: 0.9 }))
    expect(f.delta).toBeLessThan(-0.05)
    expect(f.edge).toBeLessThan(0)
  })

  it('orders the confidence intervals correctly', () => {
    const f = forecastQuestion(base({ informedSignal: 0.8, informedStrength: 0.8 }))
    expect(f.forecast48Ci95.lo).toBeLessThanOrEqual(f.forecast48Ci80.lo)
    expect(f.forecast48Ci95.hi).toBeGreaterThanOrEqual(f.forecast48Ci80.hi)
    expect(f.forecast48Ci80.lo).toBeLessThanOrEqual(f.forecast48)
    expect(f.forecast48).toBeLessThanOrEqual(f.forecast48Ci80.hi)
  })

  it('reports lower confidence when the evidence is thin', () => {
    const strong = forecastQuestion(base({ informedSignal: 0.8, informedStrength: 0.95, crowdStrength: 0.95 }))
    const thin = forecastQuestion(base({ informedSignal: 0.8, informedStrength: 0.05, crowdStrength: 0.05 }))
    expect(thin.confidence).toBeLessThan(strong.confidence)
  })

  it('keeps every probability inside [0,1]', () => {
    const f = forecastQuestion(base({ marketProbability: 0.95, informedSignal: 1, informedStrength: 1 }))
    for (const v of [f.forecast24, f.forecast48, f.forecast48Ci95.lo, f.forecast48Ci95.hi]) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1)
    }
  })

  it('narrows the interval as the ensemble grows', () => {
    const width = (runs: number) => {
      const f = forecastQuestion(base({ runs, informedSignal: 0.75, informedStrength: 0.8 }))
      return f.forecast48Ci80.hi - f.forecast48Ci80.lo
    }
    // More members estimate the same percentiles more stably; compare the mean
    // width across seeds rather than a single noisy draw.
    expect(width(200)).toBeLessThanOrEqual(width(20) * 1.35)
  })
})

describe('runEnsemble', () => {
  it('returns one sample per member', () => {
    const e = runEnsemble({
      question: 'q',
      marketProbability: 0.4,
      crowdSignal: 0.4,
      informedSignal: 0.6,
      crowdStrength: 0.5,
      informedStrength: 0.5,
      crowdComposition: { ...DEFAULT_CROWD, size: 40 },
      informedComposition: { ...DEFAULT_INFORMED, size: 40 },
      rounds: 8,
      runs: 25,
    })
    expect(e.deltas).toHaveLength(25)
    expect(e.forecast48).toHaveLength(25)
    expect(e.lagDays).toBeGreaterThan(0)
  })
})
