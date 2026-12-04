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

## Explore the implementation

[Engineering core and code map](engineering/README.md) · [Small paired-simulation example](examples/README.md)

| Area | Read first | Engineering significance |
| --- | --- | --- |
| Population modeling | [Markov transitions](engineering/src/server/forecast/markov.ts) | Agent interactions, network effects and bounded-confidence updates. |
| Experiment orchestration | [Monte Carlo ensemble](engineering/src/server/forecast/montecarlo.ts) | Reproducible streams, parameter uncertainty and aggregate distributions. |
| Paper accounting | [Ledger](engineering/src/lib/research/ledger.ts) | Idempotent orders, partial depth, fees, inventory and replay. |
| Durable observations | [Portfolio journal](engineering/src/lib/live-paper/portfolio.ts) | Stale-data rejection, clock ordering, tamper detection and writer conflict handling. |
| Verification | [Forecast tests](engineering/src/server/forecast/forecast.test.ts) and [journal tests](engineering/src/lib/live-paper/portfolio.test.ts) | Tests of domain invariants and failure behavior using synthetic inputs. |

```sh
cd engineering
npm install
npm test
npm run typecheck
```

The published core runs locally without accounts or API keys. See its guide for interfaces, assumptions and the distinction between exploratory ensembles and paired experiments.

## How the research workflow fits together

A research question defines the market and the information being compared. Population composition turns behavioral assumptions into explicit parameters; the simulation records trajectories rather than only a final score. Ensemble runs then expose how much the result changes across seeds and parameter draws. A separate accounting layer asks what a hypothetical position would cost at a supplied order-book snapshot.

Keeping those stages separate matters: a belief shift is not a trade, a paper fill is not an executed order, and a narrow simulation distribution is not proof of predictive accuracy. Each stage has its own inputs and evidence. That separation makes experiments easier to reproduce and weak assumptions easier to locate.

![Baseline and enhanced population networks](media/toucan-02.png)

*Population views expose the intervention and the resulting trajectories.*

![Hypothetical basket and reference values](media/toucan-03.png)

*Accounting remains visibly separate from the population experiment.*

## Current scope

The local engine implements deterministic paired simulation, replay, provider boundaries and separate paper journals. The larger research framework extends this to LLM societies, private-source ingestion and market-divergence signals; those integrations sit outside the deterministic demo.

**Personal, self-reported trading results:** 77% profitable across 335 positions of $1 each, $0.61 average profit per winning position and 24% net return. These are personal results, separate from platform or simulation performance; they are not audited or algorithm-generated results.

## Built on

The core combines a research interface and paired experiment engine. The broader simulation framework draws on [MiroFish](https://github.com/666ghj/MiroFish), [CAMEL-AI OASIS](https://github.com/camel-ai/oasis), GraphRAG and Zep. [Credits and references](docs/credits.md).
