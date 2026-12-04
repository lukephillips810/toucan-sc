# Toucan | Population simulation for market research

Toucan is an AI research platform that uses agentic population simulation to explore how groups interpret information and how those differences relate to prediction-market pricing. Built around MiroFish, its research framework models interactions among AI agents with varied perspectives, examines population sentiment and expectations, and compares those signals with market-implied probabilities.

[Product gallery](docs/gallery.md) · [Architecture](docs/architecture.md) · [Engineering decisions](docs/engineering.md)

![Toucan research terminal: public references alongside a labeled synthetic cohort laboratory](media/research-terminal.png)

*The research terminal brings public references, a synthetic cohort experiment and replay into one workspace.*

[View all screenshots and demos →](docs/gallery.md)

## System in brief

The platform brings curated sources, LLM-driven analysis and Polymarket/Kalshi market data into a workflow for investigating, testing and evaluating potential signals against observed outcomes. Its central question is whether differences between informed and uninformed populations reveal useful gaps between simulated beliefs and market prices. Uncertainty, source quality and model limitations are part of that evaluation.

Personal-source customization expands behind login: Discord, Telegram, newsletters and market-signal providers connect through APIs, MCP and Jev Ultrafast Browser in the broader integration architecture. Expert sentiment becomes an intervention whose effect on agent behavior can be compared with market probabilities. The media here shows the unconnected research interface.

The included numeric engine provides a separate reproducible experiment: matched populations share initial conditions and random draws, and one arm receives a bounded synthetic evidence intervention. It does not execute the full LLM or personal-source workflow.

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

**Personal, self-reported trading results:** 77% profitable across 335 positions of $1 each, $0.61 average profit per winning position and 24% net return. These are personal results, separate from platform or simulation performance; they are not audited or algorithm-generated results.

## Built on

The core combines a research interface and paired experiment engine. The broader simulation framework draws on [MiroFish](https://github.com/666ghj/MiroFish), [CAMEL-AI OASIS](https://github.com/camel-ai/oasis), GraphRAG and Zep. [Credits and references](docs/credits.md).
