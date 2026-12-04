# Toucan | Population simulation for market research

Toucan is a research workspace for exploring how unequal access to information changes a population's beliefs. It combines paired simulation and evidence provenance to trace aggregate results back to individual agents and assumptions.

[Portfolio and product gallery](https://lukekphillips.com) · [Architecture](docs/architecture.md) · [Engineering decisions](docs/engineering.md)

![Toucan research terminal: public references alongside a labeled synthetic cohort laboratory](media/research-terminal.png)

*The research terminal brings public references, a synthetic cohort experiment and replay into one workspace.*

## System in brief

Toucan combines population modeling, evidence provenance and market research in one workspace. Its research framework uses MiroFish, GraphRAG, OASIS and long-term agent memory to study how information propagates through informed and uninformed societies. An original deterministic engine provides a reproducible local experiment: matched agents share initial conditions, one arm receives an evidence intervention, and the workspace exposes the resulting trajectories rather than only a headline score.

![Toucan architecture: components, workflow and execution boundaries](media/architecture.png)

[Explore the architecture and interface contracts →](docs/architecture.md)

## Engineering focus

- **Controlled comparisons:** match initial conditions and random draws across arms so a changed evidence assumption can be inspected.
- **Provenance:** separate public observations, synthetic inputs, numeric results and paper accounting.
- **Failure behavior:** display stale and unavailable data rather than manufacture replacement observations.
- **Integration boundaries:** isolate server-side provider access from browser-local experiments and journals.

**Stack:** TypeScript, Next.js, React, graph visualization and browser-local persistence; provider adapters and access policy live on the server.

## Code example

[Paired population simulation](examples/README.md) demonstrates seeded matched populations, reproducible trajectories and intervention isolation. The example includes synthetic tests and runs locally without credentials or external services. The full application remains private.

## Current scope

The local engine implements deterministic paired simulation, replay, provider boundaries and separate paper journals. The larger research framework extends this to LLM societies, private-source ingestion and market-divergence signals; those integrations sit outside the deterministic demo.

A separate earlier experiment recorded 335 positions at $1 each, 77% profitable, $0.61 average profit per winner and 24% net return. These historical results are separate from the paired numeric demo.

## Built on

The core combines a research interface and paired experiment engine. The broader simulation framework draws on [MiroFish](https://github.com/666ghj/MiroFish), [CAMEL-AI OASIS](https://github.com/camel-ai/oasis), GraphRAG and Zep. [Credits and references](docs/credits.md).
