import type { ResearchBook, ResearchMode, ResearchRun } from './types'

export type PaperSide = 'YES' | 'NO'
export interface PaperOrderRequest {
  idempotencyKey: string; marketSlug: string; side: PaperSide; action: 'buy' | 'sell'
  quantity: number; limitPrice: number; decisionAt: string; arrivalAt: string; now?: string
}
export interface PaperPosition { marketSlug: string; side: PaperSide; quantity: number; costBasis: number; mark: number }
export interface PaperFill { price: number; quantity: number; fee: number }
export interface PaperOrder extends PaperOrderRequest {
  bookId: string; status: 'rejected' | 'filled' | 'partial' | 'empty'; reason: string
  filledQuantity: number; fee: number; fills: PaperFill[]
}
export interface SettlementEvidence { authoritative: boolean; finalized: boolean; sourceUrl: string; resolvedAt: string }
export type PaperEvent = { type: 'order'; order: PaperOrder } | { type: 'mark'; book: ResearchBook; markedAt?: string } | { type: 'settlement'; marketSlug: string; payout: number; evidence: SettlementEvidence } | { type: 'observation'; key: string }
export interface PaperLedger {
  version: 1; id: string; mode: ResearchMode; startingCash: number; cash: number
  /** IOC orders reserve cash locally and commit atomically; no resting cash obligations. */
  reservedCash: number; capBasis: 'starting-equity'; positionCap: number
  positions: PaperPosition[]; orders: PaperOrder[]; events: PaperEvent[]
  consumedDepth: Record<string, number>; observations: string[]; settledMarkets: string[]
  realizedPnl: number; fees: number
}
export function createLedger(mode: ResearchMode, id = `paper-${mode}`): PaperLedger {
  return { version: 1, id, mode, startingCash: 100000, cash: 100000, reservedCash: 0, capBasis: 'starting-equity', positionCap: .02, positions: [], orders: [], events: [], consumedDepth: {}, observations: [], settledMarkets: [], realizedPnl: 0, fees: 0 }
}
const clone = (l: PaperLedger): PaperLedger => JSON.parse(JSON.stringify(l))
const timestamp = (s: string) => Date.parse(s)
const executionClock = (mode: ResearchMode, book: ResearchBook, now?: string) => now ?? (mode === 'live-paper' ? new Date().toISOString() : book.fetchedAt)
const depthKey = (book: ResearchBook, side: PaperSide, action: string, price: number) => JSON.stringify([book.mode, book.marketSlug, book.id, side, action, price])
function bookError(l: PaperLedger, b: ResearchBook, now: string): string | null {
  if (b.mode !== l.mode) return 'mode mismatch'
  if (b.status !== 'open') return 'book is not open'
  const age = timestamp(now) - timestamp(b.fetchedAt)
  if (!Number.isFinite(age) || age < 0 || age > b.staleAfterMs) return 'stale or future book'
  if (b.sourceTimestamp != null) {
    const sourceAge = timestamp(now) - timestamp(b.sourceTimestamp)
    if (!Number.isFinite(sourceAge) || sourceAge < 0 || sourceAge > b.staleAfterMs) return 'stale or future source book'
  }
  if (!(b.tickSize > 0 && b.minSize > 0 && b.feeRate >= 0 && b.feeRate <= 1)) return 'invalid book constraints'
  for (const side of [b.yes, b.no]) {
    if ([...side.bids, ...side.asks].some(x => !Number.isFinite(x.price) || !Number.isFinite(x.size) || x.price <= 0 || x.price >= 1 || x.size < 0)) return 'invalid depth'
    if (side.bids.length && side.asks.length && Math.max(...side.bids.map(x => x.price)) >= Math.min(...side.asks.map(x => x.price))) return 'crossed book'
  }
  return null
}
export function submitPaperOrder(ledger: PaperLedger, request: PaperOrderRequest, book: ResearchBook): PaperLedger {
  if (ledger.orders.some(o => o.idempotencyKey === request.idempotencyKey)) return ledger
  const l = clone(ledger)
  let reason = bookError(l, book, executionClock(l.mode, book, request.now))
  if (request.marketSlug !== book.marketSlug) reason = 'market mismatch'
  if (l.settledMarkets.includes(request.marketSlug)) reason = 'market already settled'
  if (!['YES', 'NO'].includes(request.side) || !['buy', 'sell'].includes(request.action) || !request.idempotencyKey) reason = 'invalid order'
  if (!(Number.isFinite(request.quantity) && request.quantity >= book.minSize && Number.isFinite(request.limitPrice) && request.limitPrice > 0 && request.limitPrice < 1)) reason = 'invalid quantity or price'
  if (Math.abs(request.limitPrice / book.tickSize - Math.round(request.limitPrice / book.tickSize)) > 1e-7) reason = 'off tick limit'
  const decision = timestamp(request.decisionAt), arrival = timestamp(request.arrivalAt), fetched = timestamp(book.fetchedAt)
  if (![decision, arrival, fetched].every(Number.isFinite) || decision > arrival || decision > fetched || arrival > fetched) reason = 'noncausal arrival'
  const position = l.positions.find(p => p.marketSlug === request.marketSlug && p.side === request.side)
  if (request.action === 'sell' && (!position || request.quantity > position.quantity + 1e-8)) reason = 'insufficient inventory'
  const fills: PaperFill[] = []
  if (!reason) {
    const sideBook = request.side === 'YES' ? book.yes : book.no
    const aggregated = new Map<number, number>()
    for (const level of request.action === 'buy' ? sideBook.asks : sideBook.bids) aggregated.set(level.price, (aggregated.get(level.price) ?? 0) + level.size)
    const levels = [...aggregated].map(([price, size]) => ({ price, size })).sort((a, b) => request.action === 'buy' ? a.price - b.price : b.price - a.price)
    let remaining = request.quantity
    let capacity = Math.max(0, l.startingCash * l.positionCap - l.positions.filter(p => p.marketSlug === request.marketSlug).reduce((s, p) => s + p.costBasis, 0))
    for (const level of levels) {
      if (request.action === 'buy' ? level.price > request.limitPrice : level.price < request.limitPrice) continue
      const key = depthKey(book, request.side, request.action, level.price)
      let quantity = Math.min(remaining, Math.max(0, level.size - (l.consumedDepth[key] ?? 0)))
      // Explicit conservative estimate: feeRate multiplied by traded notional, on buys and sells.
      const unitCost = level.price * (1 + book.feeRate)
      if (request.action === 'buy') quantity = Math.min(quantity, l.cash / unitCost, capacity / unitCost)
      if (quantity <= 1e-8) continue
      const fee = quantity * level.price * book.feeRate
      fills.push({ price: level.price, quantity, fee })
      l.consumedDepth[key] = (l.consumedDepth[key] ?? 0) + quantity
      l.fees += fee
      let p = l.positions.find(x => x.marketSlug === request.marketSlug && x.side === request.side)
      if (request.action === 'buy') {
        const cost = quantity * level.price + fee
        l.cash -= cost; capacity -= cost
        if (!p) { p = { marketSlug: request.marketSlug, side: request.side, quantity: 0, costBasis: 0, mark: level.price }; l.positions.push(p) }
        p.quantity += quantity; p.costBasis += cost
      } else if (p) {
        const basis = p.costBasis * quantity / p.quantity, proceeds = quantity * level.price - fee
        l.cash += proceeds; l.realizedPnl += proceeds - basis
        p.quantity -= quantity; p.costBasis -= basis
      }
      remaining -= quantity
      if (remaining <= 1e-8) break
    }
  }
  l.positions = l.positions.filter(p => p.quantity > 1e-8)
  const filledQuantity = fills.reduce((s, f) => s + f.quantity, 0)
  const order: PaperOrder = { ...request, bookId: book.id, status: reason ? 'rejected' : filledQuantity === 0 ? 'empty' : filledQuantity + 1e-8 < request.quantity ? 'partial' : 'filled', reason: reason ?? (filledQuantity === 0 ? 'no executable depth or cash/cap capacity' : 'IOC execution; remainder canceled'), filledQuantity, fee: fills.reduce((s, f) => s + f.fee, 0), fills }
  l.orders.push(order); l.events.push({ type: 'order', order })
  return l
}
export function markLedger(ledger: PaperLedger, book: ResearchBook, now?: string): PaperLedger {
  const markedAt = executionClock(ledger.mode, book, now)
  if (bookError(ledger, book, markedAt)) return ledger
  const l = clone(ledger)
  for (const p of l.positions.filter(x => x.marketSlug === book.marketSlug)) {
    const bids = (p.side === 'YES' ? book.yes : book.no).bids
    if (bids.length) p.mark = Math.max(...bids.map(x => x.price))
  }
  l.events.push({ type: 'mark', book, markedAt }); return l
}
export function ledgerMetrics(ledger: PaperLedger, books: ResearchBook[] = []) {
  let marked = ledger
  for (const book of books) marked = markLedger(marked, book)
  const exposure = marked.positions.reduce((s, p) => s + p.quantity * p.mark, 0)
  const equity = marked.cash + exposure
  return { cash: marked.cash, reservedCash: marked.reservedCash, equity, exposure, pnl: equity - marked.startingCash, realizedPnl: marked.realizedPnl, unrealizedPnl: exposure - marked.positions.reduce((s, p) => s + p.costBasis, 0), fees: marked.fees, positions: marked.positions.length, orders: marked.orders.length }
}
export function settlePaperMarket(ledger: PaperLedger, marketSlug: string, payout: number, evidence: SettlementEvidence): PaperLedger {
  if (!evidence.authoritative || !evidence.finalized || !/^https:\/\//.test(evidence.sourceUrl) || !Number.isFinite(timestamp(evidence.resolvedAt)) || ![0, 1].includes(payout)) throw new Error('Settlement requires authoritative finalized evidence and binary YES payout')
  if (ledger.settledMarkets.includes(marketSlug)) return ledger
  const l = clone(ledger)
  for (const p of l.positions.filter(x => x.marketSlug === marketSlug)) {
    const proceeds = p.quantity * (p.side === 'YES' ? payout : 1 - payout)
    l.cash += proceeds; l.realizedPnl += proceeds - p.costBasis
  }
  l.positions = l.positions.filter(x => x.marketSlug !== marketSlug); l.settledMarkets.push(marketSlug)
  l.events.push({ type: 'settlement', marketSlug, payout, evidence }); return l
}
export function observePaper(ledger: PaperLedger, run: ResearchRun, book: ResearchBook, options: { threshold: number; risk: number; enabled: boolean; now?: string }): PaperLedger {
  const key = JSON.stringify([run.id, book.id])
  if (!options.enabled || run.mode !== ledger.mode || run.marketSlug !== book.marketSlug || ledger.observations.includes(key)) return ledger
  const now = executionClock(ledger.mode, book, options.now)
  if (bookError(ledger, book, now)) return ledger
  let l = clone(ledger); l.observations.push(key); l.events.push({ type: 'observation', key })
  l = markLedger(l, book, now)
  const belief = run.enhancedMeans.at(-1)
  if (belief === undefined || !Number.isFinite(belief) || belief < 0 || belief > 1) return l
  const candidates = (['YES', 'NO'] as const).map(side => {
    const asks = side === 'YES' ? book.yes.asks : book.no.asks
    const price = asks.length ? Math.min(...asks.map(x => x.price)) : Infinity
    return { side, price, edge: (side === 'YES' ? belief : 1 - belief) - price * (1 + book.feeRate) }
  }).sort((a, b) => b.edge - a.edge)
  const best = candidates[0]
  if (best.edge <= Math.max(0, options.threshold) || !Number.isFinite(best.price)) return l
  const cohortRisks = (run.agents ?? []).filter(agent => agent.arm === 'enhanced' && Number.isFinite(agent.risk)).map(agent => agent.risk)
  const meanRisk = cohortRisks.length ? cohortRisks.reduce((sum, risk) => sum + risk, 0) / cohortRisks.length : options.risk
  const risk = Math.max(0, Math.min(1, meanRisk))
  const quantity = l.startingCash * l.positionCap * risk / (best.price * (1 + book.feeRate))
  if (quantity < book.minSize) return l
  l = submitPaperOrder(l, { idempotencyKey: `observe:${key}`, marketSlug: book.marketSlug, side: best.side, action: 'buy', quantity, limitPrice: best.price, decisionAt: run.createdAt, arrivalAt: book.fetchedAt, now }, book)
  return markLedger(l, book, now)
}
/** JSON event log is replayable without provider/backend calls. */
export function replayLedger(mode: ResearchMode, events: PaperEvent[], id?: string): PaperLedger {
  let l = createLedger(mode, id)
  for (const event of events) {
    if (event.type === 'mark') l = markLedger(l, event.book, event.markedAt ?? event.book.fetchedAt)
    else if (event.type === 'settlement') l = settlePaperMarket(l, event.marketSlug, event.payout, event.evidence)
    else if (event.type === 'observation') { l.observations.push(event.key); l.events.push(event) }
    else {
      // Actual recorded fills are the immutable execution evidence; replay accounting only.
      const o = event.order
      if (l.orders.some(x => x.idempotencyKey === o.idempotencyKey)) continue
      for (const f of o.fills) {
        let p = l.positions.find(x => x.marketSlug === o.marketSlug && x.side === o.side)
        const key = JSON.stringify([mode, o.marketSlug, o.bookId, o.side, o.action, f.price])
        l.consumedDepth[key] = (l.consumedDepth[key] ?? 0) + f.quantity; l.fees += f.fee
        if (o.action === 'buy') {
          const cost = f.quantity * f.price + f.fee; l.cash -= cost
          if (!p) { p = { marketSlug: o.marketSlug, side: o.side, quantity: 0, costBasis: 0, mark: f.price }; l.positions.push(p) }
          p.quantity += f.quantity; p.costBasis += cost
        } else if (p) {
          const basis = p.costBasis * f.quantity / p.quantity, proceeds = f.quantity * f.price - f.fee
          l.cash += proceeds; l.realizedPnl += proceeds - basis; p.quantity -= f.quantity; p.costBasis -= basis
        }
      }
      l.positions = l.positions.filter(p => p.quantity > 1e-8); l.orders.push(o); l.events.push(event)
    }
  }
  return l
}
