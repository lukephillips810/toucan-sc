# Toucan engineering core

A runnable selection of the population-modeling and paper-accounting implementation. All test inputs are synthetic; no market connection, account or credential is required.

## Code map and significance

| Section | Classification | What it demonstrates |
| --- | --- | --- |
| [Markov populations](src/server/forecast/markov.ts) | Modeling algorithm | Coupled agent transitions, bounded-confidence social influence, network topology and per-round trajectories. |
| [Monte Carlo ensemble](src/server/forecast/montecarlo.ts) | Experiment orchestration | Seed-derived independent streams, parameter jitter, empirical intervals and population divergence. |
| [Trait composition](src/server/populations/traits.ts) | Domain model | Weighted declarative traits translated into bounded numerical parameters. |
| [Random generator](src/server/forecast/rng.ts) | Reproducibility infrastructure | Deterministic uniform/normal draws, shuffling and stable question seeds. |
| [Paper ledger](src/lib/research/ledger.ts) | Stateful domain logic | IOC depth consumption, fees, idempotency, position limits, settlement and event replay. |
| [Portfolio journal](src/lib/live-paper/portfolio.ts) | Validation and recovery | Rebuild balances from validated observations, reject forged fills, enforce causal clocks and detect competing writers. |
| [Coverage](src/lib/live-paper/coverage.ts) and [cadence](src/lib/live-paper/scheduler.ts) | Scheduling | Prioritize held markets, rotate bounded discovery batches and avoid catch-up bursts. |
| Colocated `*.test.ts` files | Behavioral verification | Reproducibility, probability bounds, stale data, partial fills, replay corruption and allocation limits. |

## Run locally

Node 22.12 or newer:

```sh
cd engineering
npm install
npm test
npm run typecheck
```

The tests exercise public functions directly. Runtime modules use no third-party service or network calls. Vitest and TypeScript are development dependencies.

## Read the flow

`Composition → resolveComposition → buildAgents → runPopulation → runEnsemble → forecastQuestion`

The model samples an agent population over a network. A transition combines its current stance, influential neighbors within a confidence bound, and a scalar information signal. Multiple seeded runs vary traits and initial conditions; ensemble percentiles describe the resulting spread.

The accounting path is separate: `ResearchBook → submitPaperOrder → PaperLedger → events → replayLedger`. The journal layer instead reconstructs observations through `applyBook`, comparing computed orders with saved records. This distinguishes replay of trusted execution events from validation of imported journal data.

## Design boundaries

The ensemble's two populations may differ in composition and random streams. It is an exploratory divergence model, not the matched counterfactual design in [the paired simulation example](../examples/README.md). Trait coefficients, diffusion lag and score formulas are heuristics. Empirical simulation intervals are not calibrated market confidence intervals; `probEdgeRealised` is an ensemble fraction, not a measured probability of profitable trading.

The paper engine simulates fills against supplied snapshots. Its conservative notional fee estimate and zero-latency snapshot benchmark do not reproduce venue execution. Settlement authority is supplied by the caller, not independently authenticated by this module. No real orders are submitted.

## Source and adaptations

These modules and their colocated tests come from Toucan's implementation, retaining their directory layout and application interfaces. Packaging, local alias resolution and this guide make the selection independently runnable. Internal document references and overstrong model comments have been clarified; algorithm behavior is unchanged. The original MIT notice is retained in [LICENSE](LICENSE). The full application and external-service adapters remain separate.
