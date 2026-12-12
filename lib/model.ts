// Token Radar v4 — every protocol accounted for, no invented launch odds.
//
// The sealed snapshot contains 758 records. A structural rule separates 198
// clean no-token candidates from 416 records that already carry a token and
// 144 exchange, bridge, receipt-token, versioned or wrapped/staked records.
// The dashboard carries the complete ledger, so every exclusion can be checked.
//
// Conditional value is a robust size curve learned from comparable recorded
// tokens: Huber log(market cap) on log(TVL), bounded seven-day and age record
// adjustments, and partially pooled category residuals. Five-fold and
// listed-date validation are computed at run time. A separate logistic model
// measures recorded-token propensity; because one cross-section has no future
// launch outcomes, it is not called launch probability and does not change
// the conditional-value rank. Predictive bootstrap rank bands include both
// refitting uncertainty and out-of-fold residual uncertainty.

import {
  ageInDays, bootstrapRanks, categoryOf, fitValue, predictLogValue, quantile,
  recordAdjustment, recordedTokenPropensity, recordsToken, round4, structuralReason,
  universeReason, validateValue, valueUniverse,
  type PropensityEvidence, type RankInterval, type ValueEvidence, type ValueFit,
} from './analytics.ts';

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export const MODEL_VERSION = 'radar-4';
export const LIVE_ROWS = 32;
export const BOOTSTRAP_REPLICATES = 1000;

export interface FarmStep { text: string; cost: string; time: string }

export interface FarmEconomics {
  capital_usd: number;
  sunk_low_usd: number;
  sunk_high_usd: number;
  opportunity_cost_usd: number;
  active_minutes: number;
  hold_days: number;
  breakeven_reward_usd: number;
  net_at_100_usd: number;
  net_hourly_at_100_usd: number;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'records-no-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: {
    size_curve_value_usd: number;
    category_effect_log: number;
    category_comps: number;
    growth_adjustment_log: number;
    age_adjustment_log: number;
    prediction_low_usd: number;
    prediction_high_usd: number;
    recorded_token_propensity: number;
    propensity_weighted_screen_usd: number;
    rank_interval_90: RankInterval;
  };
  farm_economics: FarmEconomics;
  farm_steps: string[];
}

export interface RadarRow extends Omit<BoardRow, 'model' | 'token_status' | 'gecko_id' | 'symbol' | 'mcap_usd'> {
  size_curve_value_usd: number;
  category_effect_log: number;
  category_comps: number;
  growth_adjustment_log: number;
  age_adjustment_log: number;
  prediction_low_usd: number;
  prediction_high_usd: number;
  recorded_token_propensity: number;
  propensity_weighted_screen_usd: number;
  rank_interval_90: RankInterval;
}

export interface LiveRow {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; mcap_usd: number | null; change_7d: number | null;
}

export interface AuditRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  status: 'ranked' | 'recorded-token' | 'structural-exclusion';
  reason: string;
  rank: number | null;
}

export interface CategoryEffect {
  category: string; comparables: number; effect_log: number; board_rows: number;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  universe: {
    total: number; ranked: number; recorded_token: number; structural_exclusion: number;
    watchlist: number; reason_counts: Record<string, number>;
  };
  value_evidence: ValueEvidence;
  propensity_evidence: PropensityEvidence;
  category_effects: CategoryEffect[];
  bootstrap_replicates: number;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  watchlist_slugs: string[];
  rows: RadarRow[];
  audit: AuditRow[];
  live: LiveRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

export const ageDays = ageInDays;
export function isPreToken(p: SnapshotProtocol): boolean { return !recordsToken(p); }
export function isRankable(p: SnapshotProtocol): boolean { return universeReason(p) === null; }

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/**
 * A fixed, documented gas ranking: low-fee chains first, Ethereum last. Chains the list
 * does not name sit between the named low-fee chains and Ethereum. Gas is an estimate:
 * it varies by chain and by day, and the dashboard says so.
 */
const CHEAP_CHAINS = [
  'Base', 'Arbitrum', 'Optimism', 'Polygon', 'BSC', 'BNB Chain', 'Solana', 'Avalanche',
  'Linea', 'Scroll', 'zkSync Era', 'Blast', 'Gnosis', 'Fantom', 'Celo', 'Moonbeam', 'Kava', 'Ethereum',
];

/** A chain's place in the gas ranking; an unlisted chain ranks after the listed low-fee ones. */
function gasRank(chain: string): number {
  const at = CHEAP_CHAINS.indexOf(chain);
  return at >= 0 ? at : CHEAP_CHAINS.length - 1;
}

/** A protocol's chains from cheapest gas to dearest. */
function chainsByGas(p: SnapshotProtocol): string[] {
  return [...p.chains].sort((a, b) => gasRank(a) - gasRank(b) || (a < b ? -1 : a > b ? 1 : 0));
}

/** The cheapest chain a protocol runs on for gas, or a neutral phrase. */
function cheapestChain(p: SnapshotProtocol): string {
  const ordered = chainsByGas(p);
  return ordered.length > 0 ? ordered[0]! : 'its main chain';
}

/** The second-cheapest chain a protocol runs on, or null when it runs on one chain only. */
function secondChain(p: SnapshotProtocol): string | null {
  const ordered = chainsByGas(p).filter((c) => c !== 'Ethereum');
  return ordered.length > 1 ? ordered[1]! : null;
}

/** A rough gas range for one transaction on a chain, as an estimate. */
function gasRange(chain: string): string {
  if (chain === 'Ethereum') return '$15–$25';
  if (gasRank(chain) < 12) return '$1–$4';
  return '$3–$8';
}

/** A dollar figure in the short form the steps use: $2.75B, $150M, $850K. */
function shortUsd(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(0)}K`;
  return `$${Math.round(n)}`;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's main action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral') || c.includes('borrow'))
    return `Supply $${capital} of USDC to ${name} on ${chain} and borrow a small amount against it to show both sides of the market.`;
  if (c.includes('dex') || c.includes('leveraged farm'))
    return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('perpetual') || c.includes('perp') || c.includes('derivative') || c.includes('options'))
    return `Deposit $${capital} of USDC as margin on ${name} on ${chain} and open one small hedged trade.`;
  if (c.includes('prediction'))
    return `Fund $${capital} on ${name} on ${chain} and place one position in an active market.`;
  if (c.includes('stable'))
    return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
  if (c.includes('rwa'))
    return `Mint $${capital} of the protocol's yield-bearing asset on ${chain} through ${name} and hold it.`;
  if (c.includes('yield aggregator') || c.includes('yield'))
    return `Deposit $${capital} of USDC into ${name}'s highest-TVL vault on ${chain} and keep the shares.`;
  if (c.includes('risk curator') || c.includes('curator') || c.includes('allocator') || c.includes('onchain capital'))
    return `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares.`;
  if (c.includes('liquid staking') || c.includes('restak') || c.includes('staking'))
    return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt token.`;
  if (c.includes('bridge'))
    return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('insurance'))
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  if (c.includes('launchpad') || c.includes('farm'))
    return `Deposit $${capital} of USDC into ${name}'s live farm on ${chain} and keep the position open.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The category's second, different action for a second week or a second chain. */
function secondActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral') || c.includes('borrow'))
    return `Repay half the borrow on ${name} on ${chain}, then borrow again in a different asset to widen the activity.`;
  if (c.includes('dex') || c.includes('leveraged farm'))
    return `Swap $${Math.max(10, Math.round(capital / 5))} through ${name}'s router on ${chain} and add the output to the pool.`;
  if (c.includes('perpetual') || c.includes('perp') || c.includes('derivative') || c.includes('options'))
    return `Close the first trade on ${name} on ${chain} and open a second one in the opposite direction with the same margin.`;
  if (c.includes('prediction'))
    return `Place a second position on ${name} on ${chain} in a market that closes at least a week out.`;
  if (c.includes('stable'))
    return `Move $${Math.max(10, Math.round(capital / 2))} of the stable asset into ${name}'s savings vault on ${chain}.`;
  if (c.includes('rwa'))
    return `Top up the position by $${Math.max(10, Math.round(capital / 2))} through ${name} on ${chain} and keep the new receipt.`;
  if (c.includes('yield aggregator') || c.includes('yield') || c.includes('risk curator') || c.includes('curator') || c.includes('allocator') || c.includes('onchain capital'))
    return `Move $${Math.max(10, Math.round(capital / 2))} into a second ${name} vault on ${chain} with a different strategy.`;
  if (c.includes('liquid staking') || c.includes('restak') || c.includes('staking'))
    return `Use the receipt token from ${name} on ${chain} as collateral in one lending market and keep the loan small.`;
  if (c.includes('bridge'))
    return `Bridge $${Math.max(10, Math.round(capital / 2))} back through ${name} to the chain you started from.`;
  if (c.includes('insurance'))
    return `Renew or extend the ${name} cover on ${chain} before it lapses.`;
  return `Make a second deposit of $${Math.max(10, Math.round(capital / 2))} into ${name} on ${chain}.`;
}

/**
 * A protocol's farm plan: eight steps, each an action with a cost and a time. The plan is
 * derived from the protocol's own record (category, chains, TVL, age), never from a
 * hand-written list of names. The first position goes on the protocol's cheapest chain
 * for gas, and its size is set from the protocol's TVL tier, so the position reads as
 * an ordinary user rather than a whale. Sizes are illustrative, never advice.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = cheapestChain(p);
  const chain2 = secondChain(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const e = farmEconomics(p, age);
  const steps: FarmStep[] = [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm with, fund it with a little gas money on ${chain}, and keep its seed phrase offline on paper.`,
      cost: `about ${gasRange(chain)} of gas to fund it`,
      time: '5 minutes',
    },
    {
      text: `${actionFor(p, capital, chain)} A $${capital} position is small next to this protocol's ${shortUsd(p.tvl_usd)} TVL, so it reads as an ordinary user rather than a whale.`,
      cost: `$${capital} of capital and about ${gasRange(chain)} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: chain2 !== null
        ? `Repeat the same position on ${chain2} with $${Math.max(10, Math.round(capital / 2))} so the activity spans two chains and the gas stays low there too.`
        : secondActionFor(p, capital, chain),
      cost: chain2 !== null ? `$${Math.max(10, Math.round(capital / 2))} of capital and about ${gasRange(chain2)} of gas` : `about $${Math.max(10, Math.round(capital / 2))} of capital and ${gasRange(chain)} of gas`,
      time: '15 minutes',
    },
    {
      text: `Do one genuine product action every week on ${p.name}, such as a deposit, a borrow, a swap or a vote where that function exists; the snapshot does not prove a points programme or future reward.`,
      cost: `about ${gasRange(chain)} of gas a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days if the contract, market and withdrawal risks still look acceptable; exit earlier if they do not.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, check ${p.name}'s official announcements; if it later publishes eligibility or a claim, use only that link and never pay a third party to claim.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction hash in a farm log so you can repeat the position or unwind it later.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
    {
      text: `Economics check: $${e.capital_usd} capital at risk, estimated sunk gas plus 4% annual opportunity cost $${e.sunk_low_usd}–$${e.sunk_high_usd}, midpoint break-even reward $${e.breakeven_reward_usd}. A hypothetical $100 reward would net $${e.net_at_100_usd}, or $${e.net_hourly_at_100_usd} per active hour; no reward is promised.`,
      cost: `$${e.sunk_low_usd}–$${e.sunk_high_usd} sunk, capital separate`,
      time: `${e.active_minutes} active minutes over ${e.hold_days} days`,
    },
  ];
  return steps;
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js. */

function gasUsd(chain: string): [number, number] {
  if (chain === 'Ethereum') return [15, 25];
  return gasRank(chain) < 12 ? [1, 4] : [3, 8];
}

const money2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Illustrative farm economics, not a promised return. Capital is at risk but
 * normally recoverable; sunk cost is estimated gas plus a transparent 4%
 * annual opportunity-cost assumption. Labour is shown separately, so the
 * $100 scenario can be read as net cash and net cash per active hour.
 */
export function farmEconomics(p: SnapshotProtocol, age: number | null): FarmEconomics {
  const chain = cheapestChain(p);
  const chain2 = secondChain(p) ?? chain;
  const base = capitalFor(p);
  const capital = base + Math.max(10, Math.round(base / 2));
  const hold = holdDaysFor(age);
  const weekly = Math.ceil(hold / 7);
  const [lo, hi] = gasUsd(chain);
  const [lo2, hi2] = gasUsd(chain2);
  const gasLow = lo * (3 + weekly) + lo2;
  const gasHigh = hi * (3 + weekly) + hi2;
  const opportunity = capital * 0.04 * hold / 365;
  const sunkLow = gasLow + opportunity;
  const sunkHigh = gasHigh + opportunity;
  const midpoint = (sunkLow + sunkHigh) / 2;
  const activeMinutes = 60 + weekly * 10;
  return {
    capital_usd: capital,
    sunk_low_usd: money2(sunkLow),
    sunk_high_usd: money2(sunkHigh),
    opportunity_cost_usd: money2(opportunity),
    active_minutes: activeMinutes,
    hold_days: hold,
    breakeven_reward_usd: money2(midpoint),
    net_at_100_usd: money2(100 - midpoint),
    net_hourly_at_100_usd: money2((100 - midpoint) / (activeMinutes / 60)),
  };
}

interface Analysis {
  candidates: SnapshotProtocol[];
  train: SnapshotProtocol[];
  fit: ValueFit;
  valueEvidence: ValueEvidence;
  propensityEvidence: PropensityEvidence;
  propensity: Map<string, number>;
  rankIntervals: Map<string, RankInterval>;
  oofResiduals: number[];
}

function analyse(snapshot: Snapshot): Analysis {
  const candidates = snapshot.protocols.filter(isRankable);
  const missing = snapshot.watchlist.filter((s) => !candidates.some((p) => p.slug === s));
  if (missing.length) throw new SnapshotError(`structural rule excludes watchlist: ${missing.join(', ')}`);
  const train = valueUniverse(snapshot);
  const fit = fitValue(train, snapshot.as_of);
  const validated = validateValue(snapshot, train, fit);
  const propensity = recordedTokenPropensity(snapshot);
  return {
    candidates, train, fit,
    valueEvidence: validated.evidence,
    propensityEvidence: propensity.evidence,
    propensity: propensity.bySlug,
    rankIntervals: bootstrapRanks(snapshot, train, candidates, validated.oofResiduals, BOOTSTRAP_REPLICATES),
    oofResiduals: validated.oofResiduals,
  };
}

export function buildBoard(snapshot: Snapshot, analysis = analyse(snapshot)): BoardRow[] {
  const watch = new Set(snapshot.watchlist);
  const q10 = quantile(analysis.oofResiduals, 0.1);
  const q90 = quantile(analysis.oofResiduals, 0.9);
  const scored = analysis.candidates.map((p) => {
    const adjustment = recordAdjustment(p, snapshot.as_of);
    const logValue = predictLogValue(analysis.fit, p, snapshot.as_of);
    const sizeCurve = Math.exp(analysis.fit.intercept + analysis.fit.slope * Math.log(p.tvl_usd / 50_000_000));
    const propensity = analysis.propensity.get(p.slug) ?? 0;
    return { p, adjustment, logValue, sizeCurve, propensity, value: Math.round(Math.exp(logValue)) };
  }).sort((a, b) => b.value - a.value || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : 1));

  return scored.map(({ p, adjustment, logValue, sizeCurve, propensity, value }, i) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const economics = farmEconomics(p, age);
    return {
      rank: i + 1,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd,
      listed_at: p.listed_at,
      gecko_id: p.gecko_id,
      symbol: p.symbol,
      token_status: 'records-no-token',
      watchlist: watch.has(p.slug),
      age_days: age,
      implied_value_usd: value,
      model: {
        size_curve_value_usd: Math.round(sizeCurve),
        category_effect_log: round4(analysis.fit.categoryEffects[categoryOf(p)] ?? 0),
        category_comps: analysis.fit.categoryCounts[categoryOf(p)] ?? 0,
        growth_adjustment_log: round4(adjustment.growth),
        age_adjustment_log: round4(adjustment.age),
        prediction_low_usd: Math.round(Math.exp(logValue + q10)),
        prediction_high_usd: Math.round(Math.exp(logValue + q90)),
        recorded_token_propensity: round4(propensity),
        propensity_weighted_screen_usd: Math.round(value * propensity),
        rank_interval_90: analysis.rankIntervals.get(p.slug)!,
      },
      farm_economics: economics,
      farm_steps: farmSteps(p, age).map(stepText),
    };
  });
}

export function radarRow(row: BoardRow): RadarRow {
  const { model, token_status: _status, gecko_id: _gecko, symbol: _symbol, mcap_usd: _mcap, ...rest } = row;
  return { ...rest, ...model };
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const analysis = analyse(snapshot);
  const board = buildBoard(snapshot, analysis);
  const rankBySlug = new Map(board.map((r) => [r.slug, r.rank]));
  const reasonCounts: Record<string, number> = {};
  const audit: AuditRow[] = snapshot.protocols.map((p) => {
    const reason = universeReason(p);
    const label = reason === null ? 'Ranked clean no-token candidate' : reason;
    reasonCounts[label] = (reasonCounts[label] ?? 0) + 1;
    return {
      slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd,
      status: reason === null ? 'ranked' : recordsToken(p) ? 'recorded-token' : 'structural-exclusion',
      reason: label,
      rank: rankBySlug.get(p.slug) ?? null,
    };
  }).sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  const boardCounts = new Map<string, number>();
  board.forEach((r) => boardCounts.set(r.category ?? 'Uncategorised', (boardCounts.get(r.category ?? 'Uncategorised') ?? 0) + 1));
  const categories = new Set([...Object.keys(analysis.fit.categoryEffects), ...boardCounts.keys()]);
  const categoryEffects = [...categories].sort().map((category) => ({
    category,
    comparables: analysis.fit.categoryCounts[category] ?? 0,
    effect_log: round4(analysis.fit.categoryEffects[category] ?? 0),
    board_rows: boardCounts.get(category) ?? 0,
  }));
  const live = liveRows(snapshot);
  const sortedReasons = Object.fromEntries(Object.entries(reasonCounts).sort(([a], [b]) => a < b ? -1 : 1));
  return {
    board,
    radar: {
      as_of: snapshot.as_of,
      source: snapshot.source,
      floor_usd: snapshot.floor_usd,
      model_version: MODEL_VERSION,
      universe: {
        total: snapshot.protocols.length,
        ranked: board.length,
        recorded_token: audit.filter((r) => r.status === 'recorded-token').length,
        structural_exclusion: audit.filter((r) => r.status === 'structural-exclusion').length,
        watchlist: snapshot.watchlist.length,
        reason_counts: sortedReasons,
      },
      value_evidence: analysis.valueEvidence,
      propensity_evidence: analysis.propensityEvidence,
      category_effects: categoryEffects,
      bootstrap_replicates: BOOTSTRAP_REPLICATES,
      watchlist_size: snapshot.watchlist.length,
      board_size: board.length,
      early_size: board.filter((r) => !r.watchlist).length,
      live_size: live.length,
      watchlist_slugs: snapshot.watchlist.slice(),
      rows: board.map(radarRow),
      audit,
      live,
    },
  };
}

// Keep the structural boundary import visible to readers of this module.
export { structuralReason };
/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared value, farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows, outside 100..4000`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
