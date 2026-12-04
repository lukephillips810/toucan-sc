# Engineering decisions and evaluation

## Why paired populations?

An unconstrained simulation can change several factors at once: initial beliefs, social graph, random events and evidence. Toucan's local numeric experiment holds the first three comparable across arms. That makes the effect of an evidence assumption easier to inspect, although it does not establish a causal effect in real people or a calibrated forecast.

## Why a numeric demo beside an LLM research framework?

Deterministic replay makes failures and parameter effects reproducible at low cost. LLM personas offer richer behavior but introduce model drift, cost and stochastic variation. The useful boundary is explicit: a numeric trajectory should never be presented as a language model's observed decision. Likewise, an upstream adapter's presence does not demonstrate a connected service.

## Why separate observations and accounting?

A spot price, a contract probability and a synthetic belief are different quantities. Mixing them can produce persuasive but invalid performance numbers. The workspace labels their provenance; the crypto basket and prediction-contract journal have separate accounting paths. A stale mark must remain stale rather than silently acquire a fresh timestamp.

## Verification strategy

The private application contains tests for replay, ledger accounting, access restrictions, discovery bounds and paper lifecycle rules. This publication reviewed source and documentation; it did not rerun that suite. A future forecasting evaluation should freeze source cutoffs, prevent outcome leakage, use held-out contracts, compare against market and non-agent baselines, and account for fees, latency and executable liquidity. These are evaluation requirements, not completed results.

## Limits

Synthetic belief divergence is uncalibrated. Paper marks do not prove executable returns. Private integrations and large-scale LLM societies require separate runtime evidence. The public screenshot demonstrates the interface and labeling, not a new market-data collection or live trade.
