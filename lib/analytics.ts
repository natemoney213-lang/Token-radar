// Token Radar v4 analytics: auditable universe, robust size curve, validation,
// recorded-token propensity, and deterministic predictive bootstrap ranks.
//
// One sealed cross-section can estimate what comparable recorded tokens are worth
// at a given TVL. It cannot identify the future probability or date of a launch:
// there are no launch outcomes after the snapshot. The propensity model below is
// therefore labelled for exactly what it measures -- how strongly a record
// resembles records that already carry a token -- and is never multiplied into
// the board's conditional implied value.

import type { Snapshot, SnapshotProtocol } from './model.ts';

const DAY_MS = 86_400_000;
const REFERENCE_TVL = 50_000_000;
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const EXCHANGE_PREFIX = /^(binance|coinbase|bybit|kraken|bitget|okx|bitfinex|gemini)\b/i;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCLUDED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX',
]);

export const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
export const categoryOf = (p: SnapshotProtocol): string => p.category ?? 'Uncategorised';
export const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

export function ageInDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.max(0, Math.floor((a - b) / DAY_MS)) : null;
}

export function recordsToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
}

/** Structural non-candidate reason, independent of whether a token is recorded. */
export function structuralReason(p: SnapshotProtocol): string | null {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) {
    return `${p.category}: custody, exchange, bridge or receipt-token TVL is not a clean launch candidate`;
  }
  if (VERSIONED.test(p.name)) return 'Versioned deployment: TVL may belong to a wider protocol';
  if (WRAPPED_WORD.test(p.name)) return 'Wrapped/staked product name: underlying asset already exists';
  if (EXCHANGE_PREFIX.test(p.name)) return 'Exchange-branded product';
  return null;
}

export function universeReason(p: SnapshotProtocol): string | null {
  if (recordsToken(p)) return 'Token already recorded in the snapshot';
  return structuralReason(p);
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function quantile(values: number[], q: number): number {
  const s = [...values].sort((a, b) => a - b);
  if (s.length === 0) return 0;
  const at = clamp(q, 0, 1) * (s.length - 1);
  const lo = Math.floor(at);
  const hi = Math.ceil(at);
  return s[lo]! + (s[hi]! - s[lo]!) * (at - lo);
}

const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const byTvl = (a: SnapshotProtocol, b: SnapshotProtocol): number =>
  a.tvl_usd - b.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);

/** Fixed, bounded record adjustments. They are not presented as fitted causal effects. */
export function recordAdjustment(p: SnapshotProtocol, asOf: string): {
  total: number; growth: number; age: number; growthPct: number; ageDays: number | null;
} {
  const growthPct = clamp(p.change_7d ?? 0, -50, 100);
  const ageDays = ageInDays(asOf, p.listed_at);
  const growth = 0.15 * (growthPct / 100);
  const age = 0.10 * (Math.log1p((ageDays ?? 365) / 365) - Math.log(2));
  return { total: growth + age, growth, age, growthPct, ageDays };
}

export interface ValueFit {
  intercept: number;
  slope: number;
  residualScale: number;
  trainN: number;
  categoryEffects: Record<string, number>;
  categoryCounts: Record<string, number>;
}

/**
 * Huber IRLS for log(market cap) on log(TVL / $50m), after the fixed record
 * adjustment. A small ridge on slope only stabilises resamples. Category
 * residuals are then partially pooled: n/(n+8), capped at +/-0.20 log points,
 * so one strange comparable cannot dominate a whole category.
 */
export function fitValue(rows: SnapshotProtocol[], asOf: string): ValueFit {
  const x = rows.map((p) => Math.log(p.tvl_usd / REFERENCE_TVL));
  const y = rows.map((p) => Math.log(p.mcap_usd!) - recordAdjustment(p, asOf).total);
  let w = rows.map(() => 1);
  let intercept = median(y);
  let slope = 0;
  let scale = 1;
  for (let iter = 0; iter < 60; iter++) {
    let sw = 0, sx = 0, sxx = 0.3, sy = 0, sxy = 0;
    for (let i = 0; i < rows.length; i++) {
      sw += w[i]!; sx += w[i]! * x[i]!; sxx += w[i]! * x[i]! * x[i]!;
      sy += w[i]! * y[i]!; sxy += w[i]! * x[i]! * y[i]!;
    }
    const det = sw * sxx - sx * sx;
    intercept = (sy * sxx - sx * sxy) / det;
    slope = (sw * sxy - sx * sy) / det;
    const residuals = y.map((v, i) => v - intercept - slope * x[i]!);
    const centre = median(residuals);
    scale = 1.4826 * median(residuals.map((r) => Math.abs(r - centre))) || 0.1;
    const cut = 1.345 * scale;
    w = residuals.map((r) => Math.min(1, cut / Math.max(Math.abs(r), 1e-12)));
  }
  const groups = new Map<string, { n: number; weighted: number; weights: number }>();
  rows.forEach((p, i) => {
    const key = categoryOf(p);
    const g = groups.get(key) ?? { n: 0, weighted: 0, weights: 0 };
    const residual = y[i]! - intercept - slope * x[i]!;
    g.n++; g.weighted += w[i]! * residual; g.weights += w[i]!;
    groups.set(key, g);
  });
  const categoryEffects: Record<string, number> = {};
  const categoryCounts: Record<string, number> = {};
  for (const [key, g] of [...groups.entries()].sort(([a], [b]) => a < b ? -1 : 1)) {
    categoryEffects[key] = clamp((g.weighted / g.weights) * (g.n / (g.n + 8)), -0.2, 0.2);
    categoryCounts[key] = g.n;
  }
  return { intercept, slope, residualScale: scale, trainN: rows.length, categoryEffects, categoryCounts };
}

export function predictLogValue(fit: ValueFit, p: SnapshotProtocol, asOf: string): number {
  return fit.intercept
    + fit.slope * Math.log(p.tvl_usd / REFERENCE_TVL)
    + recordAdjustment(p, asOf).total
    + (fit.categoryEffects[categoryOf(p)] ?? 0);
}

export interface ErrorMetrics {
  n: number; mae_log: number; median_abs_log: number; rmse_log: number;
  within_2x: number; within_3x: number;
}

function errorMetrics(errors: number[]): ErrorMetrics {
  return {
    n: errors.length,
    mae_log: round4(mean(errors.map(Math.abs))),
    median_abs_log: round4(median(errors.map(Math.abs))),
    rmse_log: round4(Math.sqrt(mean(errors.map((e) => e * e)))),
    within_2x: round4(mean(errors.map((e) => Math.abs(e) < Math.log(2) ? 1 : 0))),
    within_3x: round4(mean(errors.map((e) => Math.abs(e) < Math.log(3) ? 1 : 0))),
  };
}

export interface ValueEvidence {
  comparable_n: number;
  recorded_mcap_n: number;
  intercept: number;
  slope: number;
  value_at_reference_tvl: number;
  residual_scale_log: number;
  cross_validation: ErrorMetrics;
  global_ratio_baseline: ErrorMetrics;
  listed_date_splits: Array<ErrorMetrics & { train_share: number; first_test_listed_at: string }>;
  oof_residual_q10: number;
  oof_residual_q90: number;
}

export function valueUniverse(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter((p) => (p.mcap_usd ?? 0) > 0 && structuralReason(p) === null);
}

export function validateValue(snapshot: Snapshot, train: SnapshotProtocol[], fit: ValueFit): {
  evidence: ValueEvidence; oofResiduals: number[];
} {
  const rows = [...train].sort(byTvl);
  const errors: number[] = [];
  const baseline: number[] = [];
  const oofResiduals: number[] = [];
  // Five size-stratified folds: TVL-sorted round robin, refit from scratch each time.
  for (let k = 0; k < 5; k++) {
    const test = rows.filter((_, i) => i % 5 === k);
    const fitRows = rows.filter((_, i) => i % 5 !== k);
    const f = fitValue(fitRows, snapshot.as_of);
    const ratio = median(fitRows.map((p) => p.mcap_usd! / p.tvl_usd));
    for (const p of test) {
      const actual = Math.log(p.mcap_usd!);
      const predicted = predictLogValue(f, p, snapshot.as_of);
      errors.push(predicted - actual);
      oofResiduals.push(actual - predicted);
      baseline.push(Math.log(p.tvl_usd * ratio) - actual);
    }
  }
  const dated = train.filter((p) => p.listed_at !== null)
    .sort((a, b) => a.listed_at! < b.listed_at! ? -1 : a.listed_at! > b.listed_at! ? 1 : a.slug < b.slug ? -1 : 1);
  const splits = [0.6, 0.8].map((share) => {
    const cut = Math.floor(dated.length * share);
    const f = fitValue(dated.slice(0, cut), snapshot.as_of);
    const test = dated.slice(cut);
    return {
      ...errorMetrics(test.map((p) => predictLogValue(f, p, snapshot.as_of) - Math.log(p.mcap_usd!))),
      train_share: share,
      first_test_listed_at: test[0]?.listed_at ?? '',
    };
  });
  return {
    oofResiduals,
    evidence: {
      comparable_n: train.length,
      recorded_mcap_n: snapshot.protocols.filter((p) => (p.mcap_usd ?? 0) > 0).length,
      intercept: round4(fit.intercept),
      slope: round4(fit.slope),
      value_at_reference_tvl: Math.round(Math.exp(fit.intercept)),
      residual_scale_log: round4(fit.residualScale),
      cross_validation: errorMetrics(errors),
      global_ratio_baseline: errorMetrics(baseline),
      listed_date_splits: splits,
      oof_residual_q10: round4(quantile(oofResiduals, 0.1)),
      oof_residual_q90: round4(quantile(oofResiduals, 0.9)),
    },
  };
}

function solveLinear(aIn: number[][], bIn: number[]): number[] {
  const a = aIn.map((r) => [...r]);
  const b = [...bIn];
  for (let col = 0; col < b.length; col++) {
    let pivot = col;
    for (let r = col + 1; r < b.length; r++) if (Math.abs(a[r]![col]!) > Math.abs(a[pivot]![col]!)) pivot = r;
    [a[col], a[pivot]] = [a[pivot]!, a[col]!];
    [b[col], b[pivot]] = [b[pivot]!, b[col]!];
    const d = a[col]![col]!;
    for (let r = 0; r < b.length; r++) {
      if (r === col) continue;
      const factor = a[r]![col]! / d;
      for (let c = col; c < b.length; c++) a[r]![c]! -= factor * a[col]![c]!;
      b[r]! -= factor * b[col]!;
    }
  }
  return b.map((v, i) => v / a[i]![i]!);
}

interface LogisticFit {
  coefficients: number[];
  prior: number;
  category: Map<string, { n: number; positives: number }>;
  trainSlugs: Set<string>;
}

function logisticFeatures(fit: Omit<LogisticFit, 'coefficients'>, p: SnapshotProtocol, asOf: string): number[] {
  const age = ageInDays(asOf, p.listed_at);
  const c = fit.category.get(categoryOf(p)) ?? { n: 0, positives: 0 };
  let n = c.n;
  let positives = c.positives;
  // Leave-one-out target encoding for a row used in fitting.
  if (fit.trainSlugs.has(p.slug) && n > 0) { n--; positives -= recordsToken(p) ? 1 : 0; }
  const prevalence = (positives + 8 * fit.prior) / (n + 8);
  return [
    1,
    Math.log(p.tvl_usd / REFERENCE_TVL),
    clamp((p.change_7d ?? 0) / 100, -0.5, 1),
    Math.log1p((age ?? 365) / 365) - Math.log(2),
    age === null ? 1 : 0,
    Math.log1p(p.chains.length),
    Math.log(prevalence / (1 - prevalence)),
  ];
}

function fitLogistic(rows: SnapshotProtocol[], asOf: string): LogisticFit {
  const category = new Map<string, { n: number; positives: number }>();
  for (const p of rows) {
    const c = category.get(categoryOf(p)) ?? { n: 0, positives: 0 };
    c.n++; c.positives += recordsToken(p) ? 1 : 0;
    category.set(categoryOf(p), c);
  }
  const shell = {
    prior: mean(rows.map((p) => recordsToken(p) ? 1 : 0)),
    category,
    trainSlugs: new Set(rows.map((p) => p.slug)),
  };
  const x = rows.map((p) => logisticFeatures(shell, p, asOf));
  const y = rows.map((p) => recordsToken(p) ? 1 : 0);
  let beta = Array(7).fill(0);
  for (let iter = 0; iter < 80; iter++) {
    const gradient = Array(7).fill(0);
    const hessian = Array.from({ length: 7 }, () => Array(7).fill(0));
    x.forEach((row, i) => {
      const z = row.reduce((s, v, j) => s + v * beta[j]!, 0);
      const p = 1 / (1 + Math.exp(-z));
      const w = p * (1 - p) + 1e-6;
      row.forEach((v, j) => {
        gradient[j]! += v * (p - y[i]!);
        row.forEach((u, k) => { hessian[j]![k]! += w * v * u; });
      });
    });
    for (let j = 1; j < 7; j++) { gradient[j]! += 2 * beta[j]!; hessian[j]![j]! += 2; }
    const step = solveLinear(hessian, gradient);
    beta = beta.map((v, j) => v - step[j]!);
  }
  return { ...shell, coefficients: beta };
}

function predictLogistic(fit: LogisticFit, p: SnapshotProtocol, asOf: string): number {
  const z = logisticFeatures(fit, p, asOf).reduce((s, v, j) => s + v * fit.coefficients[j]!, 0);
  return 1 / (1 + Math.exp(-z));
}

export interface PropensityEvidence {
  universe_n: number; recorded_n: number; auc: number; brier: number; base_rate_brier: number;
  coefficients: number[];
}

export function recordedTokenPropensity(snapshot: Snapshot): {
  evidence: PropensityEvidence; bySlug: Map<string, number>;
} {
  const universe = snapshot.protocols.filter((p) => structuralReason(p) === null);
  const fold = new Map<string, number>();
  for (const label of [false, true]) {
    universe.filter((p) => recordsToken(p) === label).sort(byTvl)
      .forEach((p, i) => fold.set(p.slug, i % 5));
  }
  const oof = new Map<string, number>();
  for (let k = 0; k < 5; k++) {
    const f = fitLogistic(universe.filter((p) => fold.get(p.slug) !== k), snapshot.as_of);
    for (const p of universe.filter((q) => fold.get(q.slug) === k)) {
      oof.set(p.slug, predictLogistic(f, p, snapshot.as_of));
    }
  }
  const positives = universe.filter(recordsToken);
  const negatives = universe.filter((p) => !recordsToken(p));
  let wins = 0;
  for (const a of positives) for (const b of negatives) {
    wins += oof.get(a.slug)! > oof.get(b.slug)! ? 1 : oof.get(a.slug)! === oof.get(b.slug)! ? 0.5 : 0;
  }
  const base = positives.length / universe.length;
  const finalFit = fitLogistic(universe, snapshot.as_of);
  return {
    evidence: {
      universe_n: universe.length,
      recorded_n: positives.length,
      auc: round4(wins / (positives.length * negatives.length)),
      brier: round4(mean(universe.map((p) => (oof.get(p.slug)! - (recordsToken(p) ? 1 : 0)) ** 2))),
      base_rate_brier: round4(mean(universe.map((p) => (base - (recordsToken(p) ? 1 : 0)) ** 2))),
      coefficients: finalFit.coefficients.map(round4),
    },
    bySlug: new Map(universe.map((p) => [p.slug, predictLogistic(finalFit, p, snapshot.as_of)])),
  };
}

function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0; seed = seed + 0x6d2b79f5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export interface RankInterval { low: number; median: number; high: number; top10_share: number }

/**
 * Bootstrap the fitted conditional-median rank: resample comparables and refit
 * the whole curve each time. This measures estimation uncertainty in the rank;
 * the much wider out-of-fold prediction interval is shown separately for the
 * value a single realised token could take.
 */
export function bootstrapRanks(
  snapshot: Snapshot, train: SnapshotProtocol[], candidates: SnapshotProtocol[],
  _oofResiduals: number[], replicates = 1000,
): Map<string, RankInterval> {
  const random = mulberry32(20261212);
  const ranks = new Map(candidates.map((p) => [p.slug, [] as number[]]));
  for (let rep = 0; rep < replicates; rep++) {
    const sample = Array.from({ length: train.length }, () => train[Math.floor(random() * train.length)]!);
    const fit = fitValue(sample, snapshot.as_of);
    const scored = candidates.map((p) => ({
      slug: p.slug,
      value: predictLogValue(fit, p, snapshot.as_of),
    })).sort((a, b) => b.value - a.value || (a.slug < b.slug ? -1 : 1));
    scored.forEach((r, i) => ranks.get(r.slug)!.push(i + 1));
  }
  return new Map([...ranks.entries()].map(([slug, xs]) => [slug, {
    low: Math.round(quantile(xs, 0.05)),
    median: Math.round(quantile(xs, 0.5)),
    high: Math.round(quantile(xs, 0.95)),
    top10_share: round4(mean(xs.map((x) => x <= 10 ? 1 : 0))),
  }]));
}
