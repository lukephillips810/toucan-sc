/**
 * Types for the divergence engine .
 *
 * The chain of custody: a Population is composed from traits → simulated as
 * interacting Markov chains → run M times as a Monte Carlo ensemble → mapped to
 * a 24–48h price forecast with confidence intervals → gated into a position.
 */

/** One agent: a Markov chain whose transition kernel depends on its neighbours. */
export interface AgentSpec {
  id: string
  /** current stance, 0 = certain NO, 1 = certain YES */
  stance: number
  /** 0..1 — how much mass the chain keeps on its own current state each round */
  stubbornness: number
  /** 0..1 — this agent's weight when others average their neighbours */
  influence: number
  /** 0..1 — how hard the agent pulls toward its information diet */
  reactivity: number
  /** per-round diffusion width of the transition kernel */
  noise: number
  /** how far apart a neighbour's stance may be before it is ignored */
  confidenceBound: number
  /** label carried through for display and for deep-sim persona prompts */
  archetype: string
}

export type Topology = 'small-world' | 'scale-free' | 'random'

export interface PopulationSpec {
  size: number
  topology: Topology
  /** mean neighbours per agent */
  degree: number
  /**
   * What this population believes the answer is, from its information diet
   * alone (0..1). The crowd's diet is public news; the informed population's
   * diet is public news + the operator's private alpha.
   */
  infoSignal: number
  /** 0..1 — how much evidence backs infoSignal; scales the info pull */
  infoStrength: number
  /** First round when this population receives its information packet. */
  injectionRound?: number
  agents: AgentSpec[]
}

export interface PopulationRun {
  /** stances[r][i] — agent i's stance after round r; r=0 is the initial state */
  rounds: number[][]
  /** mean stance after the final round */
  mean: number
  /** 1 - normalised dispersion: how tightly the population converged */
  conviction: number
}

export interface EnsembleResult {
  /** informed mean − crowd mean, per Monte Carlo run */
  deltas: number[]
  crowdMeans: number[]
  informedMeans: number[]
  /** forecast market probability at the horizon, per run */
  forecast48: number[]
  forecast24: number[]
  runs: number
}

export interface Interval {
  lo: number
  hi: number
}

/** The forecast a single question produces — the unit the trade gate consumes. */
export interface DivergenceForecast {
  question: string
  marketProbability: number
  crowdProbability: number
  informedProbability: number
  /** informed − crowd, the divergence Δ */
  delta: number
  deltaCi80: Interval
  deltaCi95: Interval
  /** estimated days for the informed view to diffuse into the crowd */
  lagDays: number
  /** median forecast market probability 24h / 48h out */
  forecast24: number
  forecast48: number
  forecast48Ci80: Interval
  forecast48Ci95: Interval
  /** forecast48 − marketProbability (signed, in probability units) */
  edge: number
  edgeCi95: Interval
  /** Fraction of ensemble members clearing EDGE_THRESHOLD in the median direction; not calibrated market probability */
  probEdgeRealised: number
  /** 0..1 — narrower CI and tighter population convergence ⇒ higher */
  confidence: number
  runs: number
  seed: number
  /** every knob that produced this run, for reproduction */
  reproduce: { seed: number; runs: number; rounds: number; size: number }
}
