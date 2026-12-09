# Token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/natemoney213-lang/Token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/natemoney213-lang/Token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for make.fun's `token-radar-01` bounty: 200 protocols that record no token yet, ranked by an implied value derived only from the sealed snapshot's own figures — TVL, seven-day TVL change, how long each protocol has run with no token, and the multiple its category earns from the live tokens in the same snapshot.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path to snapshot.json>
```

Node 22.18 or later, standard library only, no network. `main.ts` writes `board.json`, `data.js`, `dashboard/` and `screenshots/` into the output directory, then `dossier.json` with the vendored make.fun library.

---

<sub>Entered on [make.fun](https://make.fun/?ref=gd74744z&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>

## How a value is scored (model radar-3)

```
implied = TVL x category_multiple x growth x maturity x readiness
category_multiple = median(mcap / TVL) of the live-token protocols in the same
                    category (fewer than 2 live comps: the global median;
                    clamped to 0.05–1.50)
growth    = 1 + clamp(7-day TVL change, -50%, +100%) x 0.6
maturity  = 0.70 + min(age in days, 1460) / 1460 x 0.30   (age unknown: 365 days)
readiness = 1.10 when a protocol has run 730+ days with no token, else 1.00
```

The multiple is learned from the snapshot itself: the 128 live-token protocols with a market cap and a TVL give one observation each of market cap per dollar of TVL (global median 0.2138). No protocol name is special-cased. Protocols whose token already trades are kept apart in the dashboard's Live section at the market's own value, never ranked as candidates.

## The board

- All 40 protocols on the snapshot's watchlist, plus the 160 highest-TVL pre-token protocols below the $50,000,000 floor that are not an exchange, a bridge or a versioned pool.
- Every row carries a seven-step farm plan built from the protocol's own category, chains, TVL and age, with what each step costs and how long it takes. The first position goes on the protocol's cheapest chain for gas, and its size is set from the protocol's TVL tier.

## The dashboard

`dashboard/` is a static page with no network use: a sortable, filterable board, a detail view per protocol with its farm plan, and the Live section. Open `out/dashboard/index.html` after a run (it reads `out/data.js`).

## Limits

Implied value is this radar's own claim from the snapshot's figures. It is not a prediction of whether or when a token is issued, and not financial advice. Data: DefiLlama public API, fetched once and sealed as the snapshot.
