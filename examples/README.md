# Paired population simulation

Builds seeded matched populations and directed social graphs; separates baseline and intervention trajectories.

## Run

From this directory, use Node.js 24+ and run `node --test test.mjs`. No packages or network needed.

## Adaptation

simulation.ts plus the required types.ts declarations. Only the type import gained a .ts extension; unused order-book types were omitted.

All test inputs are synthetic.

## Scope

Numeric sensitivity experiments only; no calibrated forecasting, LLM execution, provider access or profit validation.

The example retains its [MIT license](LICENSE).
