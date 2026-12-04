# Architecture and data flow

## Two layers of the project

The product's research framework asks whether different information sets produce meaningful population divergence. Source material becomes a graph, personas receive differentiated evidence and memory, and simulated interactions generate trajectories for comparison with market probabilities. MiroFish and OASIS supply the upstream inspiration and framework described on Luke's portfolio.

The inspected local implementation is intentionally inspectable: `local-paired@1` generates matched numeric agents and records each round. A legacy provider adapter is disabled by default and is not evidence of an active upstream MiroFish service.

```mermaid
flowchart TD
  S[Source material - broader framework] -.-> G[Knowledge graph and persona memory]
  G -.-> L[LLM social simulation]
  L -.-> D[Population divergence research]
  Q[Question, seed and controls - local demo] --> N[Numeric paired simulation]
  N --> T[Beliefs, edges and evidence identifiers]
  T --> V[Replay, distributions and agent inspection]
  X[Provider adapters] --> A[Server access policy]
  A --> O[Attributed public observations]
  O --> V
```

Dashed edges describe the broader research framework. Solid edges describe the inspected demo's separation of responsibilities; observations do not become numeric simulation inputs merely because they appear beside it.

## Components and interfaces

| Component | Input | Output | Responsibility |
|---|---|---|---|
| Experiment controls | Question, baseline, seed, rounds, traits, intervention | Sanitized run manifest | Bound experiments and make settings explicit |
| Paired numeric engine | Manifest | Agent trajectories and network edges | Keep matched arms comparable |
| Research workspace | Run record | Replay, distributions, agent detail | Explain why an output exists |
| Provider layer | Public source requests | Timestamped observations or unavailable state | Keep provider access behind policy |
| Paper accounting | Explicit hypothetical session and observations | Journal and marks | Keep accounting separate from forecasting |

The numeric engine uses addressed random draws keyed by seed, pair and round. Changing one control therefore does not shift an entire sequential random stream. Paired agents share priors and graph structure; the enhanced arm receives an intervention scaled by trust. Risk and execution thresholds do not enter the belief update itself.

## An experiment as a reproducible record

Consider an analyst studying a probability question under two information conditions. The experiment starts with a question, seed, initial belief distribution, network assumptions and intervention strength. The engine constructs matched pairs, then applies the evidence change to the enhanced arm while preserving the shared stochastic conditions. Each round records the state used by replay and agent inspection. The analyst can therefore trace a population-level difference back to individual trajectories and the configured intervention.

The same workspace can display a public market observation, but that observation remains a separately attributed record with its own timestamp and availability state. A hypothetical position belongs to another record again: its journal, entry, marks and accounting rules. This division makes the system useful for research without collapsing three different claims—simulated belief, observed market state and hypothetical performance—into a single number.

| Boundary | Contract | Failure response |
|---|---|---|
| Controls → engine | Bounded manifest and deterministic seed | Reject or sanitize invalid controls before a run |
| Engine → workspace | Recorded rounds and agent identities | Replay the record rather than resample behavior |
| Provider → workspace | Attributed observation and timestamp | Show unavailable or stale state |
| Journal → persistence | Valid restored records and exclusive writer | Stop new paper orders on storage failure |

## Storage and provider access

Saved experiments and paper journals are browser-local. The local paper journal validates records on restore and uses an exclusive writer; storage failure halts new paper orders. The public crypto reference basket is separate from prediction-contract accounting. Server policy controls whether venue data is available in a given environment. Private source connections remain outside this showcase.

Source landmarks reviewed: `src/lib/research/simulation.ts`, `src/lib/live-paper/portfolio.ts`, `src/server/engines/mirofish.ts` and the application README. These are navigation references, not bundled application files.

## Compact workflow reference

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
