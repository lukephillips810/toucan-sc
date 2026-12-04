import { describe, expect, it } from 'vitest'
import type { ResearchBook } from '@/lib/research/types'
import { ledgerMetrics } from '@/lib/research/ledger'
import { applyBook, newPaperState, PAPER_KEY, restorePaperState, RULE, savePaperState, validBook } from './portfolio'

const start = '2026-10-08T12:00:00.000Z'
const request = '2026-10-08T12:00:01.000Z'
const now = '2026-10-08T12:00:03.000Z'
const book = (changes: Partial<ResearchBook> = {}): ResearchBook => ({ id: 'depth-a', marketSlug: 'pm-test', venue: 'polymarket', mode: 'live-paper', fetchedAt: '2026-10-08T12:00:02.000Z', sourceTimestamp: '2026-10-08T12:00:01.000Z', sourceUrl: 'https://clob.polymarket.com/book?token_id=1', yes: { bids: [{ price: .60, size: 2000 }], asks: [{ price: .62, size: 2000 }] }, no: { bids: [{ price: .38, size: 2000 }], asks: [{ price: .40, size: 2000 }] }, tickSize: .01, minSize: 5, status: 'open', feeRate: .02, feeLabel: 'Conservative notional estimate, 2%', staleAfterMs: 30000, ...changes })
const initial = () => newPaperState('paper-test', start)
describe('durable live pricing benchmark', () => {
  it('fills a fee-inclusive $500 and marks at the actual bid', () => {
    const result = applyBook(initial(), book(), request, now)
    expect(result.ledger.cash).toBeCloseTo(99500)
    expect(result.ledger.positionCap).toBe(.01)
    expect(result.ledger.positions[0].mark).toBe(.60)
    expect(result.ledger.orders[0]).toMatchObject({ side: 'YES', action: 'buy', status: 'filled', decisionAt: book().fetchedAt, arrivalAt: book().fetchedAt, now, bookId: 'depth-a' })
    expect(result.ledger.fees).toBeCloseTo(500 - 500 / 1.02)
    const m = ledgerMetrics(result.ledger)
    expect(m.pnl).toBeCloseTo(m.realizedPnl + m.unrealizedPnl)
    expect(result.ledger.consumedDepth[JSON.stringify(['live-paper', 'pm-test', 'depth-a', 'YES', 'buy', .62])]).toBeCloseTo(500 / (.62 * 1.02))
  })
  it('separates zero-latency snapshot simulation time from real request and processing times', () => {
    const processedAt = '2026-10-08T12:00:12.000Z'
    const result = applyBook(initial(), book(), request, processedAt)
    const record = result.session.records[0]
    expect(record.requestedAt).toBe(request)
    expect(record.processedAt).toBe(processedAt)
    expect(record.order?.decisionAt).toBe(record.book.fetchedAt)
    expect(record.order?.arrivalAt).toBe(record.book.fetchedAt)
    expect(record.order?.now).toBe(processedAt)
    expect(record.order?.decisionAt).not.toBe(request)
    expect(restorePaperState(JSON.stringify(result.session))).toEqual(result)
    // Historical metadata is never silently rewritten to hide the former assumption.
    const legacy = JSON.parse(JSON.stringify(result.session))
    legacy.records[0].order.decisionAt = request; legacy.records[0].order.arrivalAt = request
    expect(() => restorePaperState(JSON.stringify(legacy))).toThrow(/reconciliation/)
  })
  it('rejects stale, future, closed and noncausal cached observations without an order', () => {
    for (const b of [book({ sourceTimestamp: '2026-10-08T11:59:00Z' }), book({ sourceTimestamp: '2026-10-08T12:00:10Z' }), book({ fetchedAt: start }), book({ status: 'closed' })]) expect(applyBook(initial(), b, request, now).ledger.orders).toHaveLength(0)
    expect(validBook(book({ sourceTimestamp: null }))).toBe(false)
    expect(validBook(book({ venue: 'kalshi' }))).toBe(false)
  })
  it('treats duplicate ticks/retrievals idempotently and never adds to existing holdings', () => {
    const first = applyBook(initial(), book(), request, now)
    expect(applyBook(first, book(), request, now)).toBe(first)
    expect(applyBook(first, book({ fetchedAt: '2026-10-08T12:00:03Z' }), request, now)).toBe(first)
    const fresh = book({ id: 'depth-b', yes: { bids: [{ price: .61, size: 2000 }], asks: [{ price: .63, size: 2000 }] }, sourceTimestamp: '2026-10-08T12:00:02Z' })
    const next = applyBook(first, fresh, request, now)
    expect(next.ledger.orders).toHaveLength(1)
    expect(next.ledger.positions[0].mark).toBe(.61)
    expect(next.ledger.positions[0].quantity).toBe(first.ledger.positions[0].quantity)
  })
  it('does not label an old held-side bid fresh when a new book has no bid', () => {
    const first = applyBook(initial(), book(), request, now)
    const missing = book({ id: 'missing-bid', sourceTimestamp: '2026-10-08T12:00:02Z', yes: { bids: [], asks: [{ price: .62, size: 2000 }] } })
    expect(applyBook(first, missing, request, now)).toBe(first)
    expect(first.session.records.at(-1)?.book.sourceTimestamp).toBe('2026-10-08T12:00:01.000Z')
  })
  it('honors actual top-level depth and cancels IOC remainder without topping up', () => {
    const shallow = book({ yes: { bids: [{ price: .60, size: 1000 }], asks: [{ price: .62, size: 200 }, { price: .63, size: 5000 }] } })
    const first = applyBook(initial(), shallow, request, now)
    expect(first.ledger.orders[0]).toMatchObject({ status: 'partial', filledQuantity: 200 })
    expect(first.ledger.positions[0].costBasis).toBeCloseTo(126.48)
    const next = applyBook(first, book({ id: 'deep', sourceTimestamp: '2026-10-08T12:00:02Z' }), request, now)
    expect(next.ledger.orders).toHaveLength(1)
  })
  it('replays full accounting, marks, consumed depth and idempotency across restart', () => {
    const first = applyBook(initial(), book(), request, now)
    const restored = restorePaperState(JSON.stringify(first.session))
    expect(restored).toEqual(first)
    expect(applyBook(restored, book(), request, now)).toBe(restored)
    expect(restored.ledger.cash + restored.ledger.positions.reduce((sum, p) => sum + p.costBasis, 0)).toBeCloseTo(100000)
  })
  it('fails closed for forged fills, malformed evidence and nonchronological logs', () => {
    const first = applyBook(initial(), book(), request, now)
    const altered = JSON.parse(JSON.stringify(first.session))
    altered.records[0].order.fills[0].quantity = 90000
    expect(() => restorePaperState(JSON.stringify(altered))).toThrow(/reconciliation/)
    const corrupt = JSON.parse(JSON.stringify(first.session)); corrupt.records[0].book.yes = null
    expect(() => restorePaperState(JSON.stringify(corrupt))).toThrow(/evidence/)
    expect(() => restorePaperState('{bad')).toThrow()
    const second = applyBook(first, book({ marketSlug: 'pm-second', sourceTimestamp: '2026-10-08T12:00:02Z' }), request, '2026-10-08T12:00:04Z')
    second.session.records.reverse()
    expect(() => restorePaperState(JSON.stringify(second.session))).toThrow(/Nonchronological/)
  })
  it('rejects empty saved journals and future session, scan, and observation clocks', () => {
    expect(() => restorePaperState('')).toThrow()
    const state = initial(); state.session.createdAt = '2100-01-01T00:00:00Z'
    expect(() => restorePaperState(JSON.stringify(state.session))).toThrow(/Future/)
    state.session.createdAt = start; state.session.lastScanAt = '2100-01-01T00:00:00Z'
    expect(() => restorePaperState(JSON.stringify(state.session))).toThrow(/Future/)
    const executed = applyBook(initial(), book(), request, now)
    expect(() => restorePaperState(JSON.stringify(executed.session), Date.parse(start) - 10_000)).toThrow(/Future/)
  })
  it('never forces a trade for count, liquidity, price or spread shortfalls', () => {
    for (const b of [book({ yes: { bids: [{ price: .50, size: 2000 }], asks: [{ price: .62, size: 2000 }] } }), book({ yes: { bids: [{ price: .85, size: 2000 }], asks: [{ price: .87, size: 2000 }] } }), book({ yes: { bids: [{ price: .6, size: 2000 }], asks: [{ price: .62, size: 10 }] } })]) expect(applyBook(initial(), b, request, now).ledger.orders).toHaveLength(0)
  })
  it('caps distinct holdings at 30 and keeps allocations/cash/exposure bounded', () => {
    let state = initial()
    for (let i = 0; i < 48; i++) state = applyBook(state, book({ marketSlug: `pm-market-${i}` }), request, now)
    expect(state.ledger.positions).toHaveLength(30)
    expect(state.ledger.cash).toBeCloseTo(85000)
    expect(state.ledger.positions.every(p => p.costBasis <= 1000.00001)).toBe(true)
    expect(state.ledger.positions.reduce((sum, p) => sum + p.costBasis, 0)).toBeLessThanOrEqual(20000)
    expect(state.ledger.cash).toBeGreaterThanOrEqual(100000 * RULE.cashFloor)
  })
  it('enforces cash floor and aggregate cap before sending to shared IOC ledger', () => {
    const floor = initial(); floor.ledger.cash = 80000
    expect(applyBook(floor, book(), request, now).ledger.orders).toHaveLength(0)
    const cap = initial(); cap.ledger.positions = [{ marketSlug: 'pm-existing', side: 'YES', quantity: 30000, costBasis: 20000, mark: .6 }]
    expect(applyBook(cap, book(), request, now).ledger.orders).toHaveLength(0)
  })
  it('persists before publication, rejects competing versions and throws on storage failure', () => {
    let value: string | null = null
    const storage = { getItem: (key: string) => key === PAPER_KEY ? value : null, setItem: (_key: string, next: string) => { value = next } }
    const first = initial(); const raw = savePaperState(storage, first, null)
    expect(restorePaperState(raw)).toEqual(first)
    expect(() => savePaperState(storage, first, null)).toThrow(/ownership/)
    expect(() => savePaperState({ getItem: () => raw, setItem: () => { throw new Error('Quota exceeded') } }, first, raw)).toThrow(/storage/)
    expect(() => savePaperState({ getItem: () => { throw new Error('Access is denied') }, setItem: () => {} }, first, raw)).toThrow(/journal storage/)
  })
})
