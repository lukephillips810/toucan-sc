import { createLedger, markLedger, submitPaperOrder, type PaperLedger, type PaperOrder, type PaperSide } from '@/lib/research/ledger'
import type { ResearchBook } from '@/lib/research/types'

export const PAPER_KEY = 'toucan.live-paper.journal.v1'
export const PAPER_LOCK = 'toucan.live-paper.writer.v1'
export const RULE = { targetMarkets: 30, allocation: 500, marketCap: .01, aggregateCap: .20, cashFloor: .80, maxSpread: .03, minPrice: .55, maxPrice: .85, minTopNotional: 100, maxAgeMs: 30_000, maxRecords: 6000 } as const
export interface PaperRecord { book: ResearchBook; requestedAt: string; processedAt: string; order: PaperOrder | null; reason: string }
export interface PaperSession { version: 1; id: string; createdAt: string; paused: boolean; lastScanAt: string | null; scanAfter: string | null; records: PaperRecord[] }
export interface PaperState { session: PaperSession; ledger: PaperLedger }
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const date = (v: unknown): v is string => typeof v === 'string' && Number.isFinite(Date.parse(v))
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
export function validBook(value: unknown): value is ResearchBook {
  if (!object(value)) return false
  const b = value
  if (typeof b.id !== 'string' || !b.id || b.id.length > 150 || typeof b.marketSlug !== 'string' || !/^pm-[\w-]{1,237}$/.test(b.marketSlug) || b.venue !== 'polymarket' || b.mode !== 'live-paper') return false
  if (!date(b.fetchedAt) || !date(b.sourceTimestamp) || typeof b.sourceUrl !== 'string' || !b.sourceUrl.startsWith('https://clob.polymarket.com/') || typeof b.feeLabel !== 'string') return false
  if (!finite(b.tickSize) || b.tickSize <= 0 || b.tickSize >= 1 || !finite(b.minSize) || b.minSize <= 0 || !finite(b.feeRate) || b.feeRate < 0 || b.feeRate > 1 || !finite(b.staleAfterMs) || b.staleAfterMs <= 0 || b.staleAfterMs > RULE.maxAgeMs || !['open', 'closed', 'unavailable'].includes(String(b.status))) return false
  for (const side of [b.yes, b.no]) {
    if (!object(side)) return false
    for (const levels of [side.bids, side.asks]) {
      if (!Array.isArray(levels) || levels.length > 3000 || !levels.every(l => object(l) && finite(l.price) && l.price > 0 && l.price < 1 && finite(l.size) && l.size > 0)) return false
    }
    const bids = side.bids as { price: number }[], asks = side.asks as { price: number }[]
    if (bids.length && asks.length && Math.max(...bids.map(l => l.price)) >= Math.min(...asks.map(l => l.price))) return false
  }
  return true
}
export function freshBook(book: ResearchBook, now: string) {
  return [book.fetchedAt, book.sourceTimestamp].every(time => !!time && Date.parse(now) - Date.parse(time) >= 0 && Date.parse(now) - Date.parse(time) <= Math.min(book.staleAfterMs, RULE.maxAgeMs)) && book.status === 'open'
}
export function newPaperState(id: string, now: string): PaperState {
  const ledger = createLedger('live-paper', id); ledger.positionCap = RULE.marketCap
  return { session: { version: 1, id, createdAt: now, paused: false, lastScanAt: null, scanAfter: null, records: [] }, ledger }
}
function best(book: ResearchBook, side: PaperSide) {
  const levels = side === 'YES' ? book.yes : book.no
  const bid = Math.max(0, ...levels.bids.map(l => l.price)), ask = Math.min(1, ...levels.asks.map(l => l.price))
  return { side, bid, ask, mid: (bid + ask) / 2, depth: levels.asks.filter(l => l.price === ask).reduce((s, l) => s + l.size, 0) }
}
export function applyBook(state: PaperState, book: ResearchBook, requestedAt: string, processedAt: string): PaperState {
  if (!validBook(book) || !date(requestedAt) || !date(processedAt)) throw new Error('Invalid public book or observation clock; orders halted.')
  if (!freshBook(book, processedAt)) return state
  // A fresh timestamp without a held-side bid cannot refresh that position's mark provenance.
  if (state.ledger.positions.some(p => p.marketSlug === book.marketSlug && !(p.side === 'YES' ? book.yes : book.no).bids.length)) return state
  // Only a snapshot retrieved after this request can support this observation.
  if (Date.parse(requestedAt) > Date.parse(book.fetchedAt) || Date.parse(requestedAt) > Date.parse(processedAt)) return state
  const previous = state.session.records.findLast(r => r.book.marketSlug === book.marketSlug)
  if (previous && (Date.parse(book.sourceTimestamp!) < Date.parse(previous.book.sourceTimestamp!) || (book.id === previous.book.id && book.sourceTimestamp === previous.book.sourceTimestamp))) return state
  if (state.session.records.length >= RULE.maxRecords) throw new Error('Session journal is full. Orders halted; export this session.')
  let ledger = state.ledger
  const candidate = [best(book, 'YES'), best(book, 'NO')].sort((a, b) => b.mid - a.mid || a.side.localeCompare(b.side))[0]
  let reason = 'Eligible pricing benchmark entry'
  if (ledger.orders.some(o => o.marketSlug === book.marketSlug && o.filledQuantity > 0)) reason = 'Holding; one entry per market per session'
  else if (new Set(ledger.positions.map(p => p.marketSlug)).size >= RULE.targetMarkets) reason = '30-market target reached'
  else if (candidate.ask < RULE.minPrice || candidate.ask > RULE.maxPrice) reason = 'More-likely ask outside 55–85¢'
  else if (!candidate.bid || candidate.ask - candidate.bid > RULE.maxSpread + 1e-9) reason = 'Missing bid or spread above 3¢'
  else if (candidate.depth * candidate.ask < RULE.minTopNotional) reason = 'Less than $100 at best ask'
  else if (Math.abs(candidate.ask / book.tickSize - Math.round(candidate.ask / book.tickSize)) > 1e-7) reason = 'Best ask is off tick'
  const basis = ledger.positions.reduce((s, p) => s + p.costBasis, 0)
  const budget = Math.max(0, Math.min(RULE.allocation, ledger.startingCash * RULE.aggregateCap - basis, ledger.cash - ledger.startingCash * RULE.cashFloor, ledger.startingCash * RULE.marketCap))
  const quantity = budget / (candidate.ask * (1 + book.feeRate))
  let order: PaperOrder | null = null
  if (reason === 'Eligible pricing benchmark entry') {
    if (quantity < book.minSize) reason = 'Cash floor, exposure cap, or minimum size prevents entry'
    else {
      // Snapshot benchmark: selection and execution are simulated at retrieval, with
      // zero latency. These are simulation timestamps, not a pre-response decision.
      ledger = submitPaperOrder(ledger, { idempotencyKey: `${state.session.id}:${book.marketSlug}:${book.id}:entry`, marketSlug: book.marketSlug, side: candidate.side, action: 'buy', quantity, limitPrice: candidate.ask, decisionAt: book.fetchedAt, arrivalAt: book.fetchedAt, now: processedAt }, book)
      order = ledger.orders.at(-1) ?? null
      reason = order?.reason ?? 'No order'
    }
  }
  ledger = markLedger(ledger, book, processedAt)
  const record = { book, requestedAt, processedAt, order, reason }
  return { session: { ...state.session, records: [...state.session.records, record] }, ledger }
}
/** Replay original public books through validated IOC execution; never trust saved balances/fills. */
export function restorePaperState(raw: string, now = Date.now()): PaperState {
  if (raw.length > 4_500_000) throw new Error('Paper journal exceeds safe local storage limit.')
  const saved: unknown = JSON.parse(raw)
  if (!object(saved) || saved.version !== 1 || typeof saved.id !== 'string' || !/^[\w-]{1,100}$/.test(saved.id) || !date(saved.createdAt) || typeof saved.paused !== 'boolean' || (saved.lastScanAt !== null && saved.lastScanAt !== undefined && !date(saved.lastScanAt)) || !Array.isArray(saved.records) || saved.records.length > RULE.maxRecords) throw new Error('Invalid paper session; preserved for recovery. Orders halted.')
  // Five seconds accommodates a small local clock correction, never a future execution history.
  if (Date.parse(saved.createdAt) > now + 5000 || (typeof saved.lastScanAt === 'string' && Date.parse(saved.lastScanAt) > now + 5000)) throw new Error('Future paper journal clock; orders halted.')
  if (saved.scanAfter !== undefined && saved.scanAfter !== null && (typeof saved.scanAfter !== 'string' || !/^pm-[\w-]{1,240}$/.test(saved.scanAfter))) throw new Error('Invalid paper coverage cursor; orders halted.')
  let result = newPaperState(saved.id, saved.createdAt)
  for (const record of saved.records) {
    if (!object(record) || !validBook(record.book) || !date(record.requestedAt) || !date(record.processedAt) || Date.parse(record.requestedAt) < Date.parse(saved.createdAt)) throw new Error('Invalid journal evidence; orders halted.')
    if (Date.parse(record.processedAt) > now + 5000) throw new Error('Future paper journal evidence; orders halted.')
    if (object(record.order) && record.requestedAt !== record.book.fetchedAt && record.order.decisionAt === record.requestedAt && record.order.arrivalAt === record.requestedAt) throw new Error('Paper journal reconciliation failed: early timing records need review. Orders halted; export the preserved journal for recovery.')
    const prior = result.session.records.at(-1)
    if (prior && Date.parse(record.processedAt) < Date.parse(prior.processedAt)) throw new Error('Nonchronological paper journal; orders halted.')
    const next = applyBook(result, record.book, record.requestedAt, record.processedAt)
    const actual = next.session.records.at(-1)
    if (next === result || JSON.stringify(actual?.order) !== JSON.stringify(record.order) || actual?.reason !== record.reason) throw new Error('Paper journal reconciliation failed; orders halted.')
    result = next
  }
  result.session.paused = saved.paused
  result.session.lastScanAt = typeof saved.lastScanAt === 'string' ? saved.lastScanAt : null
  result.session.scanAfter = typeof saved.scanAfter === 'string' ? saved.scanAfter : null
  return result
}
export interface PaperStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }
export function savePaperState(storage: PaperStorage, state: PaperState, expected: string | null): string {
  try {
    if (storage.getItem(PAPER_KEY) !== expected) throw new Error('Paper ownership changed; orders halted to avoid a duplicate writer.')
    const raw = JSON.stringify(state.session)
    if (raw.length > 4_500_000) throw new Error('Paper storage is full. Orders halted; export the session.')
    storage.setItem(PAPER_KEY, raw)
    if (storage.getItem(PAPER_KEY) !== raw) throw new Error('Paper journal write verification failed; orders halted.')
    return raw
  } catch (cause) {
    throw new Error(`Paper journal storage failed; orders halted. ${cause instanceof Error ? cause.message : 'Read or write unavailable.'}`)
  }
}
