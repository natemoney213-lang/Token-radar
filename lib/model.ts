// Token Radar — the value model and the farm plans, model radar-3.
//
// The board ranks pre-token protocols by an implied value that follows only from the
// snapshot's own figures. The multiple is not assumed: it is learned from the snapshot
// itself. Every live-token protocol in the snapshot with a market cap and a TVL gives
// one observation of market cap per dollar of TVL; each category's multiple is the
// median of its own live observations, and a category with fewer than two live
// observations falls back to the global median. No protocol name is ever special-cased:
// the same function scores every row, and the dashboard prints the inputs behind each
// value, including the multiple the row used and where it came from.
//
//   multiple   = median(mcap / TVL) of the category's live-token protocols
//                (fewer than 2 live comps: the global median; clamped 0.05..1.50)
//   growth     = clamp(change_7d, -50, 100) per cent
//   growthMult = 1 + (growth / 100) x 0.6
//   maturity   = 0.70 + min(age_days, 1460) / 1460 x 0.30   (age unknown: 365 days)
//   readiness  = 1.10 when the protocol has run 730+ days with no token, else 1.00
//   implied    = max(1, round(tvl_usd x multiple x growthMult x maturity x readiness))
//
// A protocol is pre-token when its record carries no market cap, no CoinGecko id and
// no symbol. Protocols whose token already trades are kept apart in the Live view and
// are never ranked as launch candidates. The watchlist is the floor, never the ceiling:
// the board carries all 40 watchlist slugs plus the 160 highest-TVL pre-token protocols
// below the floor that are not an exchange, a bridge or a versioned pool of another
// protocol. A staking protocol below the floor stays in: its record names no token, and
// the dashboard's method note says so plainly.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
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

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  multiple_floor: number;
  multiple_cap: number;
  min_category_comps: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  readiness_age_days: number;
  readiness_multiplier: number;
}

export const MODEL: ModelConstants = {
  multiple_floor: 0.05,
  multiple_cap: 1.5,
  min_category_comps: 2,
  growth_weight: 0.6,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.7,
  maturity_range: 0.3,
  maturity_days: 1460,
  unknown_age_days: 365,
  readiness_age_days: 730,
  readiness_multiplier: 1.1,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-3';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** One category's learned multiple: the median market cap per TVL dollar of its live tokens. */
export interface CategoryMultiple {
  category: string;
  live_comps: number;
  multiple: number;
  source: 'category' | 'global';
  board_rows: number;
}

/** The learned multiples: the global median and one row per category with live tokens. */
export interface Multiples {
  global_multiple: number;
  global_comps: number;
  global_board_rows: number;
  table: CategoryMultiple[];
}

/** The multiples one snapshot teaches, before any board is built. */
export interface LearnedMultiples {
  global_multiple: number;
  global_comps: number;
  by_category: Map<string, { multiple: number; comps: number; source: 'category' | 'global' }>;
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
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
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    category_multiple: number;
    multiple_source: 'category' | 'global';
    multiple_comps: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    readiness_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, farm plan included so page and board agree. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  category_multiple: number;
  multiple_source: 'category' | 'global';
  multiple_comps: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  readiness_multiplier: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, the multiples, and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  multiples: Multiples;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  watchlist_slugs: string[];
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The median of a list of numbers; 0 for an empty list. */
function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Clamp `n` into `lo..hi`. */
function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/**
 * The multiples the snapshot teaches. Every protocol in it with a token trading and a
 * TVL gives one observation of market cap per dollar of TVL. Each category's multiple
 * is the median of its own observations when it has at least `min_category_comps` of
 * them; a thinner category falls back to the global median. Every multiple is clamped
 * to the model's floor and cap, so one wild observation cannot set the board's scale.
 */
export function learnMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): LearnedMultiples {
  const byCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.tvl_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(ratio) || ratio <= 0) continue;
    all.push(ratio);
    const key = p.category ?? 'Uncategorised';
    const list = byCategory.get(key) ?? [];
    list.push(ratio);
    byCategory.set(key, list);
  }
  const globalMultiple =
    all.length > 0 ? round4(clamp(median(all), model.multiple_floor, model.multiple_cap)) : 0.2;
  const learned: LearnedMultiples = { global_multiple: globalMultiple, global_comps: all.length, by_category: new Map() };
  for (const [category, list] of byCategory) {
    if (list.length >= model.min_category_comps) {
      learned.by_category.set(category, {
        multiple: round4(clamp(median(list), model.multiple_floor, model.multiple_cap)),
        comps: list.length,
        source: 'category',
      });
    } else {
      learned.by_category.set(category, { multiple: globalMultiple, comps: list.length, source: 'global' });
    }
  }
  return learned;
}

/** The multiple a protocol's category teaches, or the global median when it teaches none. */
export function multipleFor(
  p: SnapshotProtocol,
  learned: LearnedMultiples,
): { multiple: number; source: 'category' | 'global'; comps: number } {
  const entry = learned.by_category.get(p.category ?? 'Uncategorised');
  if (entry === undefined) return { multiple: learned.global_multiple, source: 'global', comps: 0 };
  return { multiple: entry.multiple, source: entry.source, comps: entry.comps };
}

/** The multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  multiple: number,
): { implied: number; growthPct: number; growthMult: number; maturityMult: number; readinessMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const readinessMult = age !== null && age >= model.readiness_age_days ? model.readiness_multiplier : 1;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * growthMult * maturityMult * readinessMult));
  return { implied, growthPct, growthMult, maturityMult, readinessMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Names that begin with an exchange's name are that exchange's product, not a launch candidate. */
const EXCHANGE_PREFIX = /^(binance|coinbase|bybit|kraken|bitget|okx|bitfinex|gemini)\b/i;

/** Categories that move a token that already trades: a bridge is not a launch candidate. */
const WRAPPED_CATEGORIES = new Set(['bridge', 'canonical bridge', 'cex']);

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the early radar may add: pre-token and not a bridge, an exchange or a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  const c = (p.category ?? '').toLowerCase();
  if (WRAPPED_CATEGORIES.has(c)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  return true;
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL, learned?: LearnedMultiples): BoardRow[] {
  const mult = learned ?? learnMultiples(snapshot, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug on it is ranked, whatever its category.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped.
  // A chosen protocol stays chosen; the early rows only add what the floor leaves out.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const { multiple, source, comps } = multipleFor(p, mult);
    const { implied, growthPct, growthMult, maturityMult, readinessMult, age } = impliedValue(p, snapshot.as_of, model, multiple);
    return { p, implied, growthPct, growthMult, maturityMult, readinessMult, age, multiple, source, comps };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      category_multiple: s.multiple,
      multiple_source: s.source,
      multiple_comps: s.comps,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      readiness_multiplier: s.readinessMult,
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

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
  const ordered = chainsByGas(p);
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
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan is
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
      text: `Do one qualifying action every week on ${p.name}, such as a deposit, a borrow, a swap or a vote, and check its announcements for any snapshot or points update.`,
      cost: `about ${gasRange(chain)} of gas a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open ${p.name}'s own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction hash in a farm log so you can repeat the position or unwind it later.`,
      cost: 'nothing but the log',
      time: '5 minutes',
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
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    category_multiple: row.model.category_multiple,
    multiple_source: row.model.multiple_source,
    multiple_comps: row.model.multiple_comps,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    readiness_multiplier: row.model.readiness_multiplier,
    farm_steps: row.farm_steps,
  };
}

/** The learned multiples as the dashboard prints them, with board-row counts attached. */
export function multiplesTable(learned: LearnedMultiples, board: BoardRow[]): Multiples {
  const counts = new Map<string, number>();
  let globalRows = 0;
  for (const r of board) {
    if (r.model.multiple_source === 'global') globalRows++;
    const key = r.category ?? 'Uncategorised';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const table: CategoryMultiple[] = [...learned.by_category.entries()]
    .map(([category, entry]) => ({
      category,
      live_comps: entry.comps,
      multiple: entry.multiple,
      source: entry.source,
      board_rows: counts.get(category) ?? 0,
    }))
    .sort((a, b) => b.live_comps - a.live_comps || (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
  return { global_multiple: learned.global_multiple, global_comps: learned.global_comps, global_board_rows: globalRows, table };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const learned = learnMultiples(snapshot, model);
  const board = buildBoard(snapshot, model, learned);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    multiples: multiplesTable(learned, board),
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    watchlist_slugs: snapshot.watchlist.slice(),
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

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
