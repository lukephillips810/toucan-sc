export const PAPER_SCAN_MARKET_LIMIT = 48

/** Held markets always lead. A persisted slug cursor rotates even failed/stale candidates. */
export function selectPaperScan(catalogue: string[], held: Set<string>, after: string | null) {
  const universe = [...new Set(catalogue)].sort((a, b) => a.localeCompare(b))
  const holdings = universe.filter(slug => held.has(slug)).slice(0, PAPER_SCAN_MARKET_LIMIT)
  const candidates = universe.filter(slug => !held.has(slug))
  const next = after === null ? 0 : candidates.findIndex(slug => slug.localeCompare(after) > 0)
  const start = next < 0 ? 0 : next
  const rotated = [...candidates.slice(start), ...candidates.slice(0, start)]
    .slice(0, PAPER_SCAN_MARKET_LIMIT - holdings.length)
  return { slugs: [...holdings, ...rotated], after: rotated.at(-1) ?? after, universe: universe.length }
}
