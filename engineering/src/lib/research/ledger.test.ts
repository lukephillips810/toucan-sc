import { describe, expect, it } from 'vitest'
import { createLedger, submitPaperOrder, ledgerMetrics, settlePaperMarket, replayLedger, observePaper, type PaperOrderRequest } from './ledger'
import type { ResearchBook, ResearchRun } from './types'
const time = '2026-10-07T12:00:00Z'
const book = (slug = 'btc', id = 'b1'): ResearchBook => ({ id, marketSlug: slug, mode: 'live-paper', venue: 'kalshi', fetchedAt: time, sourceUrl: 'https://example.com', yes: { bids: [{price:.4,size:10000}], asks: [{price:.5,size:10},{price:.6,size:20}] }, no: { bids: [{price:.3,size:10000}], asks: [{price:.4,size:10000}] }, tickSize:.01,minSize:1,status:'open',feeRate:.01,feeLabel:'estimated notional fee',staleAfterMs:1000 })
const order = (overrides: Partial<PaperOrderRequest> = {}): PaperOrderRequest => ({ idempotencyKey:'one',marketSlug:'btc',side:'YES',action:'buy',quantity:100,limitPrice:.6,decisionAt:time,arrivalAt:time,now:time,...overrides })
describe('PAPER ledger', () => {
  it('retries unchanged depth when a previously stale source becomes valid', () => {
    const initial = createLedger('live-paper')
    const run = { id:'retry-run', mode:'live-paper', marketSlug:'btc', createdAt:time, enhancedMeans:[.8] } as ResearchRun
    const stale = {...book(), sourceTimestamp:'2026-10-07T11:59:58Z'}
    expect(observePaper(initial,run,stale,{enabled:true,now:time,threshold:.1,risk:.5})).toBe(initial)
    const fresh = {...stale,sourceTimestamp:time}
    const next = observePaper(initial,run,fresh,{enabled:true,now:time,threshold:.1,risk:.5})
    expect(next.orders).toHaveLength(1)
    expect(observePaper(next,run,fresh,{enabled:true,now:time,threshold:.1,risk:.5})).toBe(next)
  })
  it('rejects stale, invalid and future source age independently of fresh retrieval', () => {
    for (const sourceTimestamp of ['2026-10-07T11:59:58Z', 'invalid', '2026-10-07T12:00:01Z']) {
      const l = submitPaperOrder(createLedger('live-paper'), order(), { ...book(), sourceTimestamp })
      expect(l.orders[0].status).toBe('rejected')
    }
    expect(submitPaperOrder(createLedger('live-paper'),order(),{...book(),sourceTimestamp:null}).orders[0].status).toBe('partial')
  })
  it('marks existing holdings on a no-edge observation and sizes by enhanced cohort risk', () => {
    const initial = submitPaperOrder(createLedger('live-paper'),order({side:'NO',quantity:10,limitPrice:.4}),book())
    const run = { id:'mark-run', mode:'live-paper', marketSlug:'btc', createdAt:time, enhancedMeans:[.5], agents:[{arm:'enhanced',risk:.1}] } as ResearchRun
    const fresh = {...book('btc','fresh'),no:{...book().no,bids:[{price:.35,size:10000}]}}
    const marked = observePaper(initial,run,fresh,{enabled:true,now:time,threshold:.9,risk:1})
    expect(marked.positions[0].mark).toBe(.35)
    expect(marked.orders).toHaveLength(1)
    expect(replayLedger(marked.mode, marked.events)).toEqual(marked)
    const deep = {...book(),yes:{...book().yes,asks:[{price:.5,size:10000}]}}
    const sized = observePaper(createLedger('live-paper'), {...run,id:'risk-run',enhancedMeans:[.8]},deep,{enabled:true,now:time,threshold:.1,risk:1})
    expect(sized.positions[0].costBasis).toBeCloseTo(200)
  })

  it('observes a run and book once with causal entry and net fee threshold', () => {
    const run = { id:'run', mode:'live-paper', marketSlug:'btc', createdAt:time, enhancedMeans:[.8] } as ResearchRun
    const initial = createLedger('live-paper')
    expect(observePaper(initial,run,book(),{enabled:false,threshold:.1,risk:.5})).toBe(initial)
    const next = observePaper(initial,run,book(),{enabled:true,now:time,threshold:.1,risk:.5})
    expect(next.orders).toHaveLength(1)
    expect(next.orders[0].side).toBe('YES')
    expect(observePaper(next,run,book(),{enabled:true,now:time,threshold:.1,risk:.5})).toBe(next)
    expect(replayLedger(next.mode,next.events)).toEqual(next)
    expect(observePaper(initial,run,book(),{enabled:true,now:time,threshold:.4,risk:.5}).orders).toHaveLength(0)
  })

  it('walks depth with fees and consumes shared snapshot once', () => {
    let l = submitPaperOrder(createLedger('live-paper'),order(),book())
    expect(l.orders[0].status).toBe('partial'); expect(l.orders[0].filledQuantity).toBe(30)
    expect(l.cash).toBeCloseTo(100000 - 17 * 1.01)
    l = submitPaperOrder(l,order({idempotencyKey:'two'}),book())
    expect(l.orders[1].status).toBe('empty')
    expect(submitPaperOrder(l,order(),book())).toBe(l)
    expect(replayLedger(l.mode,JSON.parse(JSON.stringify(l.events)))).toEqual(l)
  })
  it('rejects stale, mode, causal, tick and crossed books', () => {
    const l = createLedger('live-paper')
    for (const [r,b] of [[order({now:'2026-10-07T12:00:02Z'}),book()], [order(),{...book(),mode:'synthetic-preview'}], [order({arrivalAt:'2026-10-07T12:00:01Z'}),book()], [order({limitPrice:.605}),book()], [order(),{...book(),yes:{bids:[{price:.7,size:1}],asks:[{price:.5,size:1}]}}]] as [PaperOrderRequest,ResearchBook][]) {
      const next = submitPaperOrder(l,r,b); expect(next.orders[0].status).toBe('rejected'); expect(next.cash).toBe(100000)
    }
  })
  it('caps aggregate market positions at 2% and allows many independent markets without double cash allocation', () => {
    let l = createLedger('live-paper')
    for (let i=0;i<60;i++) l = submitPaperOrder(l,order({idempotencyKey:String(i),marketSlug:String(i),side:'NO',quantity:10000,limitPrice:.4}),book(String(i),String(i)))
    expect(l.cash).toBeGreaterThanOrEqual(-1e-7)
    expect(l.positions.length).toBeGreaterThan(1)
    expect(l.positions.every(p=>p.costBasis <= 2000 + 1e-7)).toBe(true)
    expect(ledgerMetrics(l).equity).toBeCloseTo(l.cash + l.positions.reduce((sum,p)=>sum+p.quantity*p.mark,0))
    expect(l.reservedCash).toBe(0)
  })
  it('sells only held inventory and settles NO using complement with finalized evidence', () => {
    let l = submitPaperOrder(createLedger('live-paper'),order({side:'NO',quantity:10,limitPrice:.4}),book())
    l = submitPaperOrder(l,order({idempotencyKey:'bad',side:'NO',action:'sell',quantity:11,limitPrice:.3}),book())
    expect(l.orders[1].status).toBe('rejected')
    l = submitPaperOrder(l,order({idempotencyKey:'sell',side:'NO',action:'sell',quantity:5,limitPrice:.3}),book())
    expect(l.positions[0].quantity).toBe(5)
    expect(()=>settlePaperMarket(l,'btc',0,{authoritative:false,finalized:false,sourceUrl:'',resolvedAt:time})).toThrow()
    l = settlePaperMarket(l,'btc',0,{authoritative:true,finalized:true,sourceUrl:'https://example.com/resolution',resolvedAt:time})
    expect(l.positions).toHaveLength(0); expect(l.cash).toBeCloseTo(100000 - 4.04 + 1.485 + 5)
    expect(l.realizedPnl).toBeCloseTo(l.cash-100000)
    expect(replayLedger(l.mode,l.events)).toEqual(l)
  })
})
