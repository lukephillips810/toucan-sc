import type { ResearchAgent, ResearchControls, ResearchMode, ResearchRun } from './types.ts'

export const DEFAULT_CONTROLS: ResearchControls = {
  seed: 42, agents: 36, populations: 2, rounds: 6,
  socialInfluence: 0.7, sourceTrust: 0.75, risk: 0.6,
  influenceBirds: 12, trustBirds: 18, riskBirds: 12,
  intervention: 0.2, threshold: 0.05,
}
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
const finite = (n: number, fallback: number) => Number.isFinite(n) ? n : fallback
export function sanitizeControls(input: ResearchControls): ResearchControls {
  const c = { ...DEFAULT_CONTROLS, ...input }
  const agents = Math.round(clamp(finite(c.agents, 36), 12, 120))
  return {
    seed: Math.round(finite(c.seed, 42)) >>> 0, agents,
    populations: Math.round(clamp(finite(c.populations, 2), 2, 6) / 2) * 2,
    rounds: Math.round(clamp(finite(c.rounds, 6), 3, 12)),
    socialInfluence: clamp(finite(c.socialInfluence, .7), 0, 1),
    sourceTrust: clamp(finite(c.sourceTrust, .75), 0, 1),
    risk: clamp(finite(c.risk, .6), 0, 1),
    influenceBirds: Math.round(clamp(finite(c.influenceBirds, 12), 0, agents)),
    trustBirds: Math.round(clamp(finite(c.trustBirds, 18), 0, agents)),
    riskBirds: Math.round(clamp(finite(c.riskBirds, 12), 0, agents)),
    intervention: clamp(finite(c.intervention, .2), -1, 1),
    threshold: clamp(finite(c.threshold, .05), 0, 1),
  }
}
function hash(value: string): number {
  let h = 2166136261
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619)
  return h >>> 0
}
// Addressed random draws avoid stream drift when a control or an arm changes.
const draw = (seed: number, key: string) => hash(`${seed}:${key}`) / 4294967296

export function buildResearchRun(input: {
  question: string; marketSlug?: string | null; baseline: number
  mode?: ResearchMode; controls: ResearchControls
}): ResearchRun {
  const controls = sanitizeControls(input.controls)
  const baseline = clamp(finite(input.baseline, .5), .001, .999)
  const mode = input.mode ?? 'synthetic-preview'
  const marketSlug = input.marketSlug ?? null
  const engine = 'local-paired@1'
  const manifest = { engine, question: input.question, marketSlug, baseline, mode, controls }
  const agents: ResearchAgent[] = []
  const edges: ResearchRun['edges'] = []
  const groups: { baseline: ResearchAgent[]; enhanced: ResearchAgent[]; neighbors: number[][] }[] = []
  for (let cohort = 0; cohort < controls.populations / 2; cohort++) {
    const selected = (trait: string, count: number) => new Set(
      Array.from({ length: controls.agents }, (_, i) => i)
        .sort((a, b) => draw(controls.seed, `${cohort}:${trait}:rank:${a}`) - draw(controls.seed, `${cohort}:${trait}:rank:${b}`) || a - b)
        .slice(0, count),
    )
    const influence = selected('influence', controls.influenceBirds)
    const trust = selected('trust', controls.trustBirds)
    const risk = selected('risk', controls.riskBirds)
    const group = { baseline: [] as ResearchAgent[], enhanced: [] as ResearchAgent[], neighbors: [] as number[][] }
    for (let i = 0; i < controls.agents; i++) {
      const pairId = `pair-${cohort}-${i}`
      const trait = (name: string, chosen: Set<number>, value: number) => chosen.has(i) ? value : .1 + .25 * draw(controls.seed, `${pairId}:${name}`)
      const angle = 2 * Math.PI * i / controls.agents
      const radius = .3 + .13 * draw(controls.seed, `${pairId}:radius`)
      const profile = {
        pairId, x: .5 + Math.cos(angle) * radius, y: .5 + Math.sin(angle) * radius,
        influence: trait('influence', influence, controls.socialInfluence),
        trust: trait('trust', trust, controls.sourceTrust), risk: trait('risk', risk, controls.risk),
      }
      const prior = clamp(baseline + (draw(controls.seed, `${pairId}:prior`) - .5) * .08, .001, .999)
      for (const arm of ['baseline', 'enhanced'] as const) {
        const agent: ResearchAgent = { ...profile, id: `${arm}-${pairId}`, arm,
          population: cohort * 2 + (arm === 'enhanced' ? 1 : 0), beliefs: [prior],
          evidenceIds: arm === 'baseline' ? ['baseline-packet'] : ['baseline-packet', 'enhancement-assumption'],
        }
        group[arm].push(agent)
        agents.push(agent)
      }
      // A ring guarantees connectivity; two addressed draws add long-range influence.
      group.neighbors.push([...new Set([(i + 1) % controls.agents, (i + controls.agents - 1) % controls.agents,
        Math.floor(draw(controls.seed, `${pairId}:edge:0`) * controls.agents),
        Math.floor(draw(controls.seed, `${pairId}:edge:1`) * controls.agents)])].filter(j => j !== i))
    }
    for (const arm of ['baseline', 'enhanced'] as const) {
      for (let target = 0; target < controls.agents; target++) {
        for (const source of group.neighbors[target]) edges.push({ source: group[arm][source].id, target: group[arm][target].id })
      }
    }
    groups.push(group)
  }
  for (let round = 1; round <= controls.rounds; round++) {
    for (const group of groups) {
      for (const arm of ['baseline', 'enhanced'] as const) {
        group[arm].forEach((agent, i) => {
          const previous = agent.beliefs[round - 1]
          const peers = group.neighbors[i].map(j => group[arm][j])
          const weight = peers.reduce((sum, peer) => sum + .1 + peer.influence, 0)
          const social = peers.reduce((sum, peer) => sum + peer.beliefs[round - 1] * (.1 + peer.influence), 0) / weight
          const noise = (draw(controls.seed, `${agent.pairId}:round:${round}`) - .5) * .008
          const signal = arm === 'enhanced' ? controls.intervention * agent.trust * .18 : 0
          // Risk and execution threshold deliberately never enter forecast math.
          agent.beliefs.push(clamp(previous + .16 * agent.influence * (social - previous)
            + .08 * agent.trust * (baseline - previous) + noise + signal, .001, .999))
        })
      }
    }
  }
  const means = (arm: 'baseline' | 'enhanced') => Array.from({ length: controls.rounds + 1 }, (_, round) => {
    const members = agents.filter(agent => agent.arm === arm)
    return members.reduce((sum, agent) => sum + agent.beliefs[round], 0) / members.length
  })
  const baselineMeans = means('baseline'), enhancedMeans = means('enhanced')
  return {
    ...manifest, id: `research-${hash(JSON.stringify(manifest)).toString(16).padStart(8, '0')}`,
    createdAt: new Date().toISOString(), agents, edges, baselineMeans, enhancedMeans,
    pairedShift: baselineMeans.map((mean, i) => enhancedMeans[i] - mean),
    evidence: [
      { id: 'baseline-packet', title: 'Shared baseline packet', enhancedOnly: false,
        description: `Both arms start from the same ${ (baseline * 100).toFixed(1) }% anchor, paired priors, graph, and random draws.` },
      { id: 'enhancement-assumption', title: 'Synthetic numeric assumption', enhancedOnly: true,
        description: `Local sensitivity experiment: a signed ${controls.intervention.toFixed(3)} assumption is injected each round at 0.18 × source trust. This is synthetic evidence, not an LLM or MiroFish forecast.` },
    ],
  }
}
