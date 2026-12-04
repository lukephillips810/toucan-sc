/**
 * Monte Carlo ensemble + price forecast (v3.md §4.5).
 *
 * One simulation is an anecdote. We run M of them with jittered parameters,
 * initial stances and network draws, which turns the divergence Δ from a point
 * estimate into a *distribution* — and it is the distribution, not the point,
 * that the trade gate consumes. A wide interval means "we don't know", and the
 * system is required to say so rather than trade it.
 *
 * Price mapping: information diffuses from the informed population into the
 * crowd at a finite rate, so the market is modelled as relaxing exponentially
 * toward the informed view with a time constant equal to the diffusion lag.
 *   p(h) = p_mkt + (1 − e^(−h / λ)) · (p_informed − p_mkt)
 * λ is a Bass-style approximation for now; §4.9 refits it against realised
 * outcomes in signal_history once enough resolutions accumulate.
 */

import type { DivergenceForecast, EnsembleResult, Interval, PopulationSpec } from './types'
import { buildAgents, runPopulation } from './markov'
import { hashSeed, makeRng } from './rng'
import {
  type Composition,
  jitterDraw,
  resolveComposition,
} from '@/server/populations/traits'

/** Trade-gate threshold in probability units, carried from the MiroFish doc. ⛔ */
export const EDGE_THRESHOLD = 0.04

export interface ForecastInput {
  question: string
  /** current market-implied probability, 0..1 */
  marketProbability: number
  /** what the public information diet alone implies, 0..1 */
  crowdSignal: number
  /** what public + private material implies, 0..1 */
  informedSignal: number
  /** 0..1 — how much evidence backs each signal */
  crowdStrength: number
  informedStrength: number
  crowdComposition: Composition
  informedComposition: Composition
  rounds?: number
  runs?: number
  seed?: number
  informedInjectionRound?: number
}

export function percentile(sorted: number[], q: number): number {
  if (!sorted.length) return 0
  const idx = (sorted.length - 1) * q
  const lo = Math.floor(idx)
  const hi = Math.ceil(idx)
  if (lo === hi) return sorted[lo]
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo)
}

function interval(values: number[], width: 0.8 | 0.95): Interval {
  const sorted = [...values].sort((a, b) => a - b)
  const tail = (1 - width) / 2
  return { lo: percentile(sorted, tail), hi: percentile(sorted, 1 - tail) }
}

const median = (values: number[]): number => percentile([...values].sort((a, b) => a - b), 0.5)

/**
 * Diffusion lag in days: how long before the crowd has absorbed the informed view.
 *
 * Larger gaps propagate faster (more surprising information travels), stubborn
 * crowds propagate slower. Floors at half a day so the exponential never blows up.
 */
export function estimateLagDays(delta: number, crowdConviction: number): number {
  const mag = Math.abs(delta)
  if (mag < 0.01) return 0
  const base = 7 * (1 - Math.min(0.75, mag * 1.8))
  // A tightly converged crowd is harder to move — it has already made up its mind.
  const stickiness = 1 + crowdConviction * 0.6
  return Math.max(0.5, Math.round(base * stickiness * 10) / 10)
}

/** Fraction of the gap the market should have closed after `hours`. */
export function diffusionFraction(hours: number, lagDays: number): number {
  if (lagDays <= 0) return 1
  return 1 - Math.exp(-hours / (lagDays * 24))
}

// ── The ensemble ──────────────────────────────────────────────────────────────

export function runEnsemble(input: ForecastInput): EnsembleResult & { lagDays: number } {
  const rounds = input.rounds ?? 20
  const runs = Math.max(1, input.runs ?? 200)
  const baseSeed = input.seed ?? hashSeed(input.question)

  const crowd = resolveComposition(input.crowdComposition, input.marketProbability)
  const informed = resolveComposition(input.informedComposition, input.marketProbability)

  const deltas: number[] = []
  const crowdMeans: number[] = []
  const informedMeans: number[] = []
  const convictions: number[] = []

  for (let m = 0; m < runs; m++) {
    // Each member gets its own stream, derived from the base seed — so the whole
    // ensemble reproduces exactly from (question, seed, runs).
    const rng = makeRng(baseSeed + m * 7919)

    const crowdPop: PopulationSpec = {
      size: crowd.size,
      topology: crowd.topology,
      degree: crowd.degree,
      infoSignal: input.crowdSignal,
      infoStrength: crowd.infoStrength * input.crowdStrength,
      agents: buildAgents(crowd.size, jitterDraw(crowd.draw, rng), rng),
    }
    const informedPop: PopulationSpec = {
      size: informed.size,
      topology: informed.topology,
      degree: informed.degree,
      infoSignal: input.informedSignal,
      infoStrength: informed.infoStrength * input.informedStrength,
      injectionRound: input.informedInjectionRound ?? 0,
      agents: buildAgents(informed.size, jitterDraw(informed.draw, rng), rng),
    }

    const c = runPopulation(crowdPop, rounds, baseSeed + m * 7919 + 1)
    const i = runPopulation(informedPop, rounds, baseSeed + m * 7919 + 2)

    crowdMeans.push(c.mean)
    informedMeans.push(i.mean)
    deltas.push(i.mean - c.mean)
    convictions.push(c.conviction)
  }

  const lagDays = estimateLagDays(
    median(deltas),
    convictions.reduce((a, b) => a + b, 0) / convictions.length,
  )

  const k24 = diffusionFraction(24, lagDays)
  const k48 = diffusionFraction(48, lagDays)
  const p = input.marketProbability
  const forecast24 = informedMeans.map((im) => clamp01(p + k24 * (im - p)))
  const forecast48 = informedMeans.map((im) => clamp01(p + k48 * (im - p)))

  return { deltas, crowdMeans, informedMeans, forecast24, forecast48, runs, lagDays }
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)

/** Full forecast for one question — the unit the trade gate and the UI consume. */
export function forecastQuestion(input: ForecastInput): DivergenceForecast {
  const seed = input.seed ?? hashSeed(input.question)
  const e = runEnsemble({ ...input, seed })

  const delta = median(e.deltas)
  const f48 = median(e.forecast48)
  const edges = e.forecast48.map((f) => f - input.marketProbability)
  const edge = f48 - input.marketProbability
  const edgeCi95 = interval(edges, 0.95)
  const f48Ci95 = interval(e.forecast48, 0.95)

  // How often does this ensemble clear the tradeable bar in the median direction?
  const dir = Math.sign(edge) || 1
  const probEdgeRealised =
    edges.filter((x) => Math.sign(x) === dir && Math.abs(x) >= EDGE_THRESHOLD).length / edges.length

  // Confidence: a tight interval that stays on one side of zero is worth more
  // than a big median with a wide one. Width is measured against a 0.5-wide
  // reference — anything at or beyond that carries no information.
  const width = Math.max(1e-6, f48Ci95.hi - f48Ci95.lo)
  const tightness = clamp01(1 - width / 0.5)
  const oneSided = Math.sign(edgeCi95.lo) === Math.sign(edgeCi95.hi) ? 1 : 0.45
  const evidence = (input.crowdStrength + input.informedStrength) / 2
  const confidence = clamp01(tightness * oneSided * (0.4 + 0.6 * evidence))

  return {
    question: input.question,
    marketProbability: input.marketProbability,
    crowdProbability: median(e.crowdMeans),
    informedProbability: median(e.informedMeans),
    delta,
    deltaCi80: interval(e.deltas, 0.8),
    deltaCi95: interval(e.deltas, 0.95),
    lagDays: e.lagDays,
    forecast24: median(e.forecast24),
    forecast48: f48,
    forecast48Ci80: interval(e.forecast48, 0.8),
    forecast48Ci95: f48Ci95,
    edge,
    edgeCi95,
    probEdgeRealised,
    confidence,
    runs: e.runs,
    seed,
    reproduce: {
      seed,
      runs: e.runs,
      rounds: input.rounds ?? 20,
      size: input.crowdComposition.size,
    },
  }
}
