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

## Persistence and trust boundaries

Saved experiments and paper journals are browser-local. The local paper journal validates records on restore and uses an exclusive writer; storage failure halts new paper orders. The public crypto reference basket is separate from prediction-contract accounting. Server policy controls whether venue data is available in a given environment. Private source connections remain outside this showcase.

Source landmarks reviewed: `src/lib/research/simulation.ts`, `src/lib/live-paper/portfolio.ts`, `src/server/engines/mirofish.ts` and the application README. These are navigation references, not bundled application files.
