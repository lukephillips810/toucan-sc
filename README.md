# Toucan | Population simulation for market research

**How does unequal access to information change a population's beliefs?** Toucan explores that question through matched synthetic populations and a research interface that keeps assumptions, observations and simulated outcomes visible.

Built by **Luke Phillips**. [Portfolio and product gallery](https://lukekphillips.com) · [Architecture](docs/architecture.md) · [Engineering decisions](docs/engineering.md)

![Toucan research terminal: public references alongside a labeled synthetic cohort laboratory](media/research-terminal.png)

*Existing portfolio screenshot. The cohort laboratory is synthetic, the replay does not execute an LLM, and source availability is explicitly labeled. Displayed prices are historical screenshot content.*

## System in brief

Toucan's research direction combines source-grounded population models, informed and uninformed cohorts, and comparison against market-implied probabilities. The broader framework draws on MiroFish, GraphRAG, OASIS and long-term agent memory. The inspected local demo implements a narrower, original deterministic numeric engine with paired agents, controlled interventions and recorded replay.

```mermaid
flowchart LR
  C[Question and experiment controls] --> M[Seeded matched populations]
  M --> B[Baseline arm]
  M --> E[Enhanced evidence arm]
  B --> R[Recorded belief trajectories]
  E --> R
  R --> U[Research workspace]
  P[Public crypto references] --> U
  P --> J[Separate hypothetical basket]
  J --> U
```

## Engineering focus

- **Controlled comparisons:** match initial conditions and random draws across arms so a changed evidence assumption can be inspected.
- **Provenance:** separate public observations, synthetic inputs, numeric results and paper accounting.
- **Failure behavior:** display stale and unavailable data rather than manufacture replacement observations.
- **Integration boundaries:** isolate server-side provider access from browser-local experiments and journals.

**Stack:** TypeScript, Next.js, React, graph visualization and browser-local persistence; provider adapters and access policy live on the server.

## Scope and status

This is a documentation and media showcase, with fresh history and no application source, environment files, private sources or trading records. Source inspection supports the local implementation description; no application tests or trading experiment were rerun for this publication. Thousands-agent LLM societies, private-source ingestion and market-divergence signals describe the broader research architecture, not what this screenshot proves.

Luke's portfolio reports a separate live-results experiment: 335 positions at $1 each, 77% profitable, $0.61 average profit per winner and 24% net return. These are owner-reported historical results, not independently audited here or reproduced by the numeric demo. No transaction records are published.

## Ownership and attribution

Luke owns Toucan's product framing and research interface. The inspected demo's paired numeric engine is distinct from upstream simulation software. Credit for [MiroFish](https://github.com/666ghj/MiroFish) and [CAMEL-AI OASIS](https://github.com/camel-ai/oasis) remains with their authors; GraphRAG and Zep are components of the described research framework. No upstream engine source is redistributed here. See [publication notes](docs/publication.md).
