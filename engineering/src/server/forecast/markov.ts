/**
 * Interacting Markov chains over a discretised stance space.
 *
 * Each agent is its own Markov chain on K bins spanning [0,1]. Its transition
 * kernel each round is conditioned on three things:
 *   1. its own current state      (stubbornness — mass retained where it is)
 *   2. its neighbours' states     (influence-weighted, bounded-confidence)
 *   3. its information diet       (the population's infoSignal × reactivity)
 *
 * That second term is the whole point: the chains are *coupled*, so the
 * population's aggregate belief depends on the network and trait assumptions.
 * Populations can differ in composition, information diet and random streams;
 * their divergence is exploratory, not an identified causal effect.
 *
 * Pure and deterministic given a seed. No I/O, no LLM calls — this is the cheap
 * screening engine that runs over the whole watchlist.
 */

import type { AgentSpec, PopulationRun, PopulationSpec, Topology } from './types'
import { makeRng, type Rng } from './rng'

/** Bins spanning [0,1]; 21 gives 5-percentage-point stance resolution. */
export const BINS = 21

const binCentre = (k: number): number => k / (BINS - 1)
const toBin = (stance: number): number =>
  Math.max(0, Math.min(BINS - 1, Math.round(stance * (BINS - 1))))

/**
 * The transition row for one agent: P(next bin | current state, neighbours, diet).
 *
 * Mass is a Gaussian centred on the agent's drifted target, blended with a
 * point mass at its current bin weighted by stubbornness. Always normalised —
 * `transitionRow` returning a proper distribution is an invariant under test.
 */
export function transitionRow(
  stance: number,
  target: number,
  stubbornness: number,
  noise: number,
): number[] {
  const sd = Math.max(0.02, noise * (1 - stubbornness * 0.5))
  const row = new Array<number>(BINS)
  let sum = 0
  for (let k = 0; k < BINS; k++) {
    const d = (binCentre(k) - target) / sd
    const w = Math.exp(-0.5 * d * d)
    row[k] = w
    sum += w
  }
  // Normalise the diffusion part, then mix in the "stay put" mass.
  const here = toBin(stance)
  for (let k = 0; k < BINS; k++) {
    row[k] = (1 - stubbornness) * (row[k] / sum) + (k === here ? stubbornness : 0)
  }
  return row
}

/** Sample a bin index from a normalised distribution. */
function sampleRow(row: number[], rng: Rng): number {
  const u = rng.next()
  let acc = 0
  for (let k = 0; k < BINS; k++) {
    acc += row[k]
    if (u <= acc) return k
  }
  return BINS - 1
}

// ── Network construction ──────────────────────────────────────────────────────

/**
 * Who listens to whom. Topology matters: a scale-free network has hubs, so a
 * single influential agent can drag the population; a small-world network
 * diffuses steadily. This is the structural knob exposed in /agents.
 */
export function buildNetwork(size: number, topology: Topology, degree: number, rng: Rng): number[][] {
  const adj: number[][] = Array.from({ length: size }, () => [])
  const link = (i: number, j: number) => {
    if (i === j) return
    if (!adj[i].includes(j)) adj[i].push(j)
    if (!adj[j].includes(i)) adj[j].push(i)
  }
  const k = Math.max(2, Math.min(degree, size - 1))

  if (topology === 'random') {
    for (let i = 0; i < size; i++) {
      for (let e = 0; e < k; e++) link(i, rng.int(size))
    }
    return adj
  }

  if (topology === 'scale-free') {
    // Barabási–Albert preferential attachment: hubs emerge naturally.
    const targets: number[] = []
    const m = Math.max(1, Math.floor(k / 2))
    for (let i = 0; i < Math.min(m + 1, size); i++) {
      for (let j = 0; j < i; j++) link(i, j)
      targets.push(i)
    }
    for (let i = m + 1; i < size; i++) {
      const chosen = new Set<number>()
      let guard = 0
      while (chosen.size < m && guard++ < size * 4) {
        // Draw proportional to current degree — that IS the target list.
        chosen.add(targets[rng.int(targets.length)])
      }
      for (const j of chosen) {
        link(i, j)
        targets.push(j)
      }
      targets.push(i)
    }
    return adj
  }

  // Watts–Strogatz small-world: a ring lattice with rewired shortcuts.
  const half = Math.max(1, Math.floor(k / 2))
  for (let i = 0; i < size; i++) {
    for (let d = 1; d <= half; d++) link(i, (i + d) % size)
  }
  const rewire = 0.1
  for (let i = 0; i < size; i++) {
    if (rng.next() < rewire && adj[i].length) {
      const drop = adj[i][rng.int(adj[i].length)]
      adj[i] = adj[i].filter((j) => j !== drop)
      adj[drop] = adj[drop].filter((j) => j !== i)
      link(i, rng.int(size))
    }
  }
  return adj
}

// ── The simulation ────────────────────────────────────────────────────────────

/**
 * Advance one population for `rounds` rounds.
 *
 * Returns the full per-round stance history — the Lab theatre plays this back,
 * and the trajectory strip draws one faint line per agent from it.
 */
export function runPopulation(pop: PopulationSpec, rounds: number, seed: number): PopulationRun {
  const rng = makeRng(seed)
  const agents = pop.agents
  const n = agents.length
  if (n === 0) return { rounds: [[]], mean: pop.infoSignal, conviction: 0 }

  const adj = buildNetwork(n, pop.topology, pop.degree, rng)
  let stances = agents.map((a) => clamp01(a.stance))
  const history: number[][] = [stances.map(round4)]

  for (let r = 0; r < rounds; r++) {
    const next = new Array<number>(n)
    for (let i = 0; i < n; i++) {
      const a = agents[i]
      const s = stances[i]

      // 1. Social term — influence-weighted mean of neighbours we still listen
      //    to. Bounded confidence: an agent tunes out views too far from its own.
      let wSum = 0
      let acc = 0
      for (const j of adj[i]) {
        if (Math.abs(stances[j] - s) > a.confidenceBound) continue
        const w = agents[j].influence
        acc += stances[j] * w
        wSum += w
      }
      const social = wSum > 0 ? acc / wSum : s

      // 2. Information term — pull toward what this population's diet implies.
      const info = pop.infoSignal
      const infoPull = r >= (pop.injectionRound ?? 0) ? a.reactivity * pop.infoStrength : 0

      // 3. Blend into a target, then let the chain diffuse toward it.
      const socialPull = 1 - infoPull
      const target = clamp01(socialPull * social + infoPull * info)

      const row = transitionRow(s, target, a.stubbornness, a.noise)
      next[i] = binCentre(sampleRow(row, rng))
    }
    stances = next
    history.push(stances.map(round4))
  }

  const mean = stances.reduce((x, y) => x + y, 0) / n
  const variance = stances.reduce((acc, s) => acc + (s - mean) ** 2, 0) / n
  // sd of a distribution on [0,1] maxes out at 0.5; map to a 0..1 conviction.
  const conviction = clamp01(1 - Math.sqrt(variance) / 0.5)

  return { rounds: history, mean, conviction }
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)
const round4 = (x: number): number => Math.round(x * 10000) / 10000

/** Aggregate stance per round — the centroid line in the trajectory strip. */
export function centroids(run: PopulationRun): number[] {
  return run.rounds.map((r) => (r.length ? r.reduce((a, b) => a + b, 0) / r.length : 0))
}

// ── Agent construction ────────────────────────────────────────────────────────

export interface AgentDraw {
  stubbornness: number
  influence: number
  reactivity: number
  noise: number
  confidenceBound: number
  /** centre of the initial stance distribution */
  stanceCentre: number
  /** spread of the initial stance distribution */
  stanceSpread: number
  archetype: string
}

/** Materialise N agents from a trait-derived parameter draw. */
export function buildAgents(size: number, draw: AgentDraw, rng: Rng): AgentSpec[] {
  return Array.from({ length: size }, (_, i) => ({
    id: `a${i + 1}`,
    stance: clamp01(rng.gauss(draw.stanceCentre, draw.stanceSpread)),
    stubbornness: clamp01(rng.gauss(draw.stubbornness, 0.12)),
    influence: clamp01(rng.gauss(draw.influence, 0.18)),
    reactivity: clamp01(rng.gauss(draw.reactivity, 0.12)),
    noise: Math.max(0.01, rng.gauss(draw.noise, 0.015)),
    confidenceBound: Math.max(0.1, rng.gauss(draw.confidenceBound, 0.06)),
    archetype: draw.archetype,
  }))
}
