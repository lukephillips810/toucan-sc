/**
 * The trait library.
 *
 * A trait is a named bundle of modifiers on the Markov agents' parameters.
 * Users drag traits onto a population in /agents; the same composition object
 * is consumed by the screening engine and by the deep MiroFish persona prompts,
 * so one schema drives both. Traits are declarative data, never code.
 */

import type { Topology } from '@/server/forecast/types'
import type { AgentDraw } from '@/server/forecast/markov'
import { type Rng } from '@/server/forecast/rng'

export type TraitKind = 'belief' | 'temperament' | 'social' | 'diet'

export interface TraitParams {
  /** shifts where the population starts, in probability points */
  stanceBias?: number
  /** multiplies the spread of initial stances */
  stanceSpreadMul?: number
  /** additive on 0..1 params */
  stubbornness?: number
  influence?: number
  reactivity?: number
  noise?: number
  confidenceBound?: number
  /** population-level: how hard the information diet binds the agents */
  infoStrength?: number
}

export interface Trait {
  id: string
  name: string
  kind: TraitKind
  description: string
  params: TraitParams
}

/**
 * Starter set. Each one is a real, distinguishable hypothesis about how a slice
 * of the market behaves — not flavour text. `params` are deltas on the base draw.
 */
export const TRAIT_LIBRARY: Trait[] = [
  {
    id: 'contrarian',
    name: 'Contrarian',
    kind: 'belief',
    description: 'Starts against the market price and resists the consensus pull.',
    params: { stanceBias: -0.12, stubbornness: 0.15, confidenceBound: -0.08 },
  },
  {
    id: 'momentum',
    name: 'Momentum',
    kind: 'belief',
    description: 'Leans with the recent move and converges fast onto whatever neighbours believe.',
    params: { stanceBias: 0.08, stubbornness: -0.15, confidenceBound: 0.1 },
  },
  {
    id: 'stubborn',
    name: 'Stubborn',
    kind: 'temperament',
    description: 'Holds its prior hard. Slows diffusion and widens the lag window.',
    params: { stubbornness: 0.25, noise: -0.02 },
  },
  {
    id: 'volatile',
    name: 'Volatile',
    kind: 'temperament',
    description: 'Noisy round to round. Widens the confidence interval on the forecast.',
    params: { noise: 0.05, stubbornness: -0.1 },
  },
  {
    id: 'calibrated',
    name: 'Calibrated',
    kind: 'temperament',
    description: 'Evidence-led and low-variance — the superforecaster archetype.',
    params: { noise: -0.03, reactivity: 0.2, stanceSpreadMul: 0.6 },
  },
  {
    id: 'influencer',
    name: 'Influencer',
    kind: 'social',
    description: 'Carries outsized weight when neighbours average their peers.',
    params: { influence: 0.3 },
  },
  {
    id: 'insular',
    name: 'Insular',
    kind: 'social',
    description: 'Only listens to agents who already broadly agree. Creates pockets.',
    params: { confidenceBound: -0.18 },
  },
  {
    id: 'open-minded',
    name: 'Open-minded',
    kind: 'social',
    description: 'Listens across the spectrum. Speeds up convergence.',
    params: { confidenceBound: 0.22, stubbornness: -0.08 },
  },
  {
    id: 'news-led',
    name: 'News-led',
    kind: 'diet',
    description: 'Moves hard on whatever the information diet says. The crowd default.',
    params: { reactivity: 0.28, infoStrength: 0.15 },
  },
  {
    id: 'insider',
    name: 'Insider',
    kind: 'diet',
    description: 'Weights private material heavily — the informed population default.',
    params: { reactivity: 0.32, infoStrength: 0.25, stubbornness: 0.08 },
  },
  {
    id: 'skeptic',
    name: 'Skeptic',
    kind: 'diet',
    description: 'Discounts the information diet until neighbours corroborate it.',
    params: { reactivity: -0.25, infoStrength: -0.15 },
  },
  {
    id: 'quant',
    name: 'Quant',
    kind: 'belief',
    description: 'Anchors tightly to the market price and ignores narrative swings.',
    params: { stanceSpreadMul: 0.5, noise: -0.025, confidenceBound: 0.05 },
  },
]

export const TRAIT_BY_ID = new Map(TRAIT_LIBRARY.map((t) => [t.id, t]))

// ── Composition ───────────────────────────────────────────────────────────────

export interface TraitWeight {
  traitId: string
  /** relative weight, > 0 */
  weight: number
}

export interface Composition {
  traits: TraitWeight[]
  size: number
  topology: Topology
  degree: number
}

/** What a population looks like before any trait is applied. */
export const BASE_DRAW: Omit<AgentDraw, 'stanceCentre' | 'archetype'> & { infoStrength: number } = {
  stanceSpread: 0.18,
  stubbornness: 0.35,
  influence: 0.5,
  reactivity: 0.5,
  noise: 0.07,
  confidenceBound: 0.4,
  infoStrength: 0.5,
}

export const DEFAULT_CROWD: Composition = {
  traits: [
    { traitId: 'news-led', weight: 2 },
    { traitId: 'momentum', weight: 1 },
    { traitId: 'volatile', weight: 1 },
  ],
  size: 200,
  topology: 'scale-free',
  degree: 6,
}

export const DEFAULT_INFORMED: Composition = {
  traits: [
    { traitId: 'insider', weight: 2 },
    { traitId: 'calibrated', weight: 2 },
    { traitId: 'quant', weight: 1 },
  ],
  size: 200,
  topology: 'small-world',
  degree: 6,
}

const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x)

export interface ResolvedComposition {
  draw: AgentDraw
  infoStrength: number
  size: number
  topology: Topology
  degree: number
  /** trait names, for the report and for deep-sim persona prompts */
  labels: string[]
}

/**
 * Fold a composition into the concrete parameter draw the simulator needs.
 *
 * Traits combine as a *weighted mean* of their deltas, not a sum — otherwise
 * stacking five traits would drive every parameter to its clamp and every
 * population would behave identically.
 */
export function resolveComposition(comp: Composition, stanceCentre: number): ResolvedComposition {
  const active = comp.traits
    .map((t) => ({ trait: TRAIT_BY_ID.get(t.traitId), weight: Math.max(0, t.weight) }))
    .filter((t): t is { trait: Trait; weight: number } => Boolean(t.trait) && t.weight > 0)

  const total = active.reduce((a, t) => a + t.weight, 0)
  const mean = (pick: (p: TraitParams) => number | undefined): number => {
    if (!total) return 0
    return active.reduce((acc, t) => acc + (pick(t.trait.params) ?? 0) * t.weight, 0) / total
  }

  const spreadMul = total
    ? active.reduce((acc, t) => acc + (t.trait.params.stanceSpreadMul ?? 1) * t.weight, 0) / total
    : 1

  return {
    draw: {
      stanceCentre: clamp(stanceCentre + mean((p) => p.stanceBias), 0.02, 0.98),
      stanceSpread: clamp(BASE_DRAW.stanceSpread * spreadMul, 0.03, 0.4),
      stubbornness: clamp(BASE_DRAW.stubbornness + mean((p) => p.stubbornness), 0.05, 0.85),
      influence: clamp(BASE_DRAW.influence + mean((p) => p.influence), 0.1, 1),
      reactivity: clamp(BASE_DRAW.reactivity + mean((p) => p.reactivity), 0.05, 0.95),
      noise: clamp(BASE_DRAW.noise + mean((p) => p.noise), 0.02, 0.2),
      confidenceBound: clamp(BASE_DRAW.confidenceBound + mean((p) => p.confidenceBound), 0.12, 0.9),
      archetype: active.map((t) => t.trait.name).join(' · ') || 'Baseline',
    },
    infoStrength: clamp(BASE_DRAW.infoStrength + mean((p) => p.infoStrength), 0.05, 0.95),
    size: clamp(Math.round(comp.size), 20, 1000),
    topology: comp.topology,
    degree: clamp(Math.round(comp.degree), 2, 20),
    labels: active.map((t) => t.trait.name),
  }
}

/** Jitter a resolved draw for one Monte Carlo member — parameter uncertainty. */
export function jitterDraw(base: AgentDraw, rng: Rng, scale = 1): AgentDraw {
  const j = (v: number, amt: number, lo: number, hi: number) =>
    clamp(v + rng.gauss(0, amt * scale), lo, hi)
  return {
    ...base,
    stanceCentre: j(base.stanceCentre, 0.03, 0.02, 0.98),
    stanceSpread: j(base.stanceSpread, 0.02, 0.03, 0.4),
    stubbornness: j(base.stubbornness, 0.04, 0.05, 0.85),
    influence: j(base.influence, 0.05, 0.1, 1),
    reactivity: j(base.reactivity, 0.04, 0.05, 0.95),
    noise: j(base.noise, 0.01, 0.02, 0.2),
    confidenceBound: j(base.confidenceBound, 0.04, 0.12, 0.9),
  }
}
