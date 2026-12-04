export type Arm = 'baseline' | 'enhanced'
export type ResearchMode = 'synthetic-preview' | 'live-paper'
export interface ResearchControls {
  seed: number; agents: number; populations: number; rounds: number
  socialInfluence: number; sourceTrust: number; risk: number
  influenceBirds: number; trustBirds: number; riskBirds: number
  intervention: number; threshold: number
}
export interface ResearchAgent {
  id: string; pairId: string; arm: Arm; population: number
  x: number; y: number; influence: number; trust: number; risk: number
  beliefs: number[]; evidenceIds: string[]
}
export interface ResearchEdge { source: string; target: string }
export interface ResearchRun {
  id: string; createdAt: string; mode: ResearchMode; engine: string
  question: string; marketSlug: string | null; baseline: number
  controls: ResearchControls; agents: ResearchAgent[]; edges: ResearchEdge[]
  baselineMeans: number[]; enhancedMeans: number[]; pairedShift: number[]
  evidence: { id: string; title: string; description: string; enhancedOnly: boolean }[]
}
export interface BookLevel { price: number; size: number }
export interface ResearchBook {
  id: string; marketSlug: string; venue: 'kalshi' | 'polymarket' | 'synthetic'
  mode: ResearchMode; fetchedAt: string; sourceUrl: string
  yes: { bids: BookLevel[]; asks: BookLevel[] }
  no: { bids: BookLevel[]; asks: BookLevel[] }
  tickSize: number; minSize: number; status: 'open' | 'closed' | 'unavailable'
  feeRate: number; feeLabel: string; staleAfterMs: number
  /** Venue book last-update time, separate from retrieval time; absent where not supplied. */
  sourceTimestamp?: string | null; sourceTimestampLabel?: string
}
