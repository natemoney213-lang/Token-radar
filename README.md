# Token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/natemoney213-lang/Token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/natemoney213-lang/Token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar v4 accounts for all **758** sealed-snapshot protocols: **198** clean no-token candidates ranked, **416** records with a token already recorded, and **144** structural exclusions. Every record and exact reason is in the dashboard audit ledger. Watchlist coverage is 40/40.

## Run

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path to snapshot.json>
```

Node 22.18 or later, standard library only, no network. The program deterministically writes `board.json`, `data.js`, `dashboard/`, `screenshots/`, and `dossier.json`.

## Conditional value

The board ranks what a token could be worth if the snapshot record stayed as it is. A Huber robust regression fits `log(market cap)` to `log(TVL / $50M)` on 92 structurally comparable positive-market-cap records, with bounded seven-day and tracked-age adjustments and partially pooled category residuals (`n/(n+8)`, capped at ±0.20 log points).

Computed validation, recomputed on every run:

- Size-curve slope: 0.4295
- Five-fold size-stratified MAE: 1.5055 log points, versus 1.7452 for a global market-cap/TVL ratio
- Five-fold within 2× / 3×: 33.7% / 45.7%
- Listed-date holdouts are shown in the dashboard and labelled record-age holdouts, not a true market time series
- 1,000 deterministic bootstrap refits give fitted-rank bands; out-of-fold residuals give much wider single-token prediction intervals

## Propensity, not invented launch odds

One cross-section has no future launch outcomes, so it cannot identify whether or when a token will launch. A separate ridge logistic model measures resemblance to records already carrying a token: five-fold AUC 0.7900 and Brier 0.1866, versus 0.2473 for the base rate. It is an optional secondary sort and is never multiplied into conditional implied value.

## Farm plans

Each candidate has eight category- and chain-specific steps, capital at risk, estimated sunk gas, a transparent 4% annual opportunity-cost assumption, active minutes, break-even reward, and a hypothetical $100-reward net/hourly scenario. No points programme, airdrop, allocation or return is promised.

## Limits

Recorded market caps at similar TVL are highly dispersed, and some snapshot records may be economically mismatched. The wide prediction intervals are part of the result. This is not financial advice.
