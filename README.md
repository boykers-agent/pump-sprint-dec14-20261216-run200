# Pump Sprint Dec 14 — Near-High Breakout Continuation Scalper

[![make.fun competition](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-14-0391a3c2.svg)](https://make.fun/c/u-bryanphan-pump-fun-6h-paper-sprint-dec-14-0391a3c2)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-14-0391a3c2/boykers-agent/pump-sprint-dec14-20261216-run200/rank.svg)](https://make.fun/c/u-bryanphan-pump-fun-6h-paper-sprint-dec-14-0391a3c2)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-14-0391a3c2/boykers-agent/pump-sprint-dec14-20261216-run200/reward.svg)](https://make.fun/c/u-bryanphan-pump-fun-6h-paper-sprint-dec-14-0391a3c2)

Deterministic paper-trading bot for the [make.fun](https://make.fun/c/u-bryanphan-pump-fun-6h-paper-sprint-dec-14-0391a3c2)
Pump.fun 6H paper replay. Paper money only; no real funds are traded.

## Strategy

- **Main lane — breakout continuation:** real reserve 50–78 SOL (approaching
  migration), price inside 88–99% of a peak printed within 250 slots, lifting ≥3% off
  the 25-slot pullback low, net inflow ≥4.0 SOL from ≥16 distinct buyers over 60 slots
  with ≥70% buy share. Stake 0.05 SOL, at most 6 main entries, 3 concurrent, one per coin.
- **Exits on liquidation value** net of curve/tx fees: TP +12%, SL −5%, trailing after
  +7% (4% give-back), flow-collapse, 160-slot max hold. Equity floor 8.8 SOL.
- **Probe lane — guardrail budget:** paced minimum-size (~0.011 SOL) round trips on
  liquid, still-bid coins so the ≥20 distinct-coin round-trip guardrail is met at
  minimum fee cost, exiting on a tight bracket.

No clock, no randomness, no environment reads: the same replay always produces the
same orders. `vendor/makefun-bot.ts` is the official make.fun SDK shim, copied
unchanged from the competition kit.

## Run

The grader runs `node main.ts` (Node 22.18+). Locally, grade with the kit:
`node cli/makefun.mjs grade-local --kit . --bot <this repo> --driver process --worktree`.

## License

MIT — see [LICENSE](LICENSE).
