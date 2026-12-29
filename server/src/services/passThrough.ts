import { db, getMeta } from '../db.js';
import { getScopeDescriptor, type ProductFilter } from './analytics.js';
import { getLatestMacroSnapshot } from './macroSync.js';

const BARREL_LITERS = 158.9873;
const MAX_LAG = 6; // lags 0..6 weeks (0 to 49 days)

export type PassThroughFactorKey = 'brent_usd' | 'usd_brl' | 'brent_brl';

export interface PassThroughLagPoint {
  lagWeeks: number;
  dayStart: number;
  dayEnd: number;
  dayMid: number;
  weekLabel: string;
  windowLabel: string;
  marginalBeta: number;
  cumulativeBeta: number;
  marginalSharePct: number;
  cumulativeSharePct: number;
}

export interface PassThroughCurveSummary {
  totalElasticity: number; // % diesel change per 1% shock (e.g. 0.28 => +2.8% for +10% shock)
  meanDays: number;
  meanWeeks: number;
  t25Days: number; // 1st noticeable signal (25% of pass-through)
  t50Days: number; // Half-life (50% of pass-through)
  t80Days: number; // Consolidated effect (80% of pass-through)
  peakWeek: number;
  peakWindowLabel: string;
  hasSignal: boolean;
  curve: PassThroughLagPoint[];
}

export interface PassThroughFactorAnalysis {
  key: PassThroughFactorKey;
  label: string;
  shortLabel: string;
  unitHint: string;
  description: string;
  overall: PassThroughCurveSummary;
  rise: PassThroughCurveSummary;
  drop: PassThroughCurveSummary;
  asymmetryRatio: number; // drop.meanDays / rise.meanDays
  asymmetryDiffDays: number; // drop.meanDays - rise.meanDays
  asymmetryStatus: 'rockets_feathers' | 'symmetric' | 'faster_drop';
  asymmetryLabel: string;
}

export interface LocalityPassThroughSpeed {
  key: string;
  id: number;
  level: 'brazil' | 'region' | 'state';
  nome: string;
  sigla: string;
  parentName: string;
  currentPrice: number;
  brentOverallMeanDays: number;
  brentRiseMeanDays: number;
  brentDropMeanDays: number;
  brentT50Days: number;
  brentT80Days: number;
  usdOverallMeanDays: number;
  totalElasticity: number;
  asymmetryRatio: number;
  speedTier: 'rapido' | 'medio' | 'lento';
}

export interface HistoricalShockEpisode {
  id: string;
  factor: 'brent_usd' | 'usd_brl';
  factorLabel: string;
  direction: 'alta' | 'queda';
  shockWeek: string;
  shockDateLabel: string;
  shockPct: number;
  firstSignalDays: number | null;
  peakImpactDays: number | null;
  pumpResponsePct: number;
  pumpDeltaAbs: number;
  startPrice: number;
  peakPrice: number;
  passThroughRatio: number;
  summary: string;
}

export interface PassThroughResponse {
  scope: ReturnType<typeof getScopeDescriptor>;
  product: ProductFilter;
  windowWeeks: number;
  sampleWeeks: number;
  startWeek: string | null;
  endWeek: string | null;
  referenceDate: string;
  currentPrice: number;
  macro: {
    brentUsd: number | null;
    usdBrl: number | null;
    brentBrlLiter: number | null;
    brentDate: string | null;
    usdDate: string | null;
  };
  factors: Record<PassThroughFactorKey, PassThroughFactorAnalysis>;
  brazilBenchmark: LocalityPassThroughSpeed;
  regionalSpeeds: LocalityPassThroughSpeed[];
  stateSpeeds: LocalityPassThroughSpeed[];
  episodes: HistoricalShockEpisode[];
  methodology: {
    modelName: string;
    maxLagWeeks: number;
    horizonDays: number;
    note: string;
  };
}

function parseIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fmtIso(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function mondayOf(iso: string): string {
  const d = parseIso(iso);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return fmtIso(d);
}

function shortDateBr(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function loadMacroWeeklyMap(series: string): Map<string, number> {
  const rows = db
    .prepare('SELECT data, valor FROM macro_indicators WHERE series = ? ORDER BY data ASC')
    .all(series) as { data: string; valor: number }[];
  const byWeek = new Map<string, { s: number; c: number }>();
  for (const r of rows) {
    const wk = mondayOf(r.data);
    const cur = byWeek.get(wk);
    if (!cur) byWeek.set(wk, { s: r.valor, c: 1 });
    else {
      cur.s += r.valor;
      cur.c += 1;
    }
  }
  const out = new Map<string, number>();
  for (const [k, v] of byWeek.entries()) out.set(k, v.s / v.c);
  return out;
}

function carrySeries(weeks: string[], map: Map<string, number>, fallback: number): number[] {
  const keys = [...map.keys()].sort();
  let last = fallback;
  if (keys.length > 0 && weeks.length > 0) {
    for (const k of keys) {
      if (k <= weeks[0]) last = map.get(k)!;
      else break;
    }
    if (last === fallback) last = map.get(keys[0])!;
  }
  return weeks.map((wk) => {
    const direct = map.get(wk);
    if (direct !== undefined) {
      last = direct;
      return direct;
    }
    for (let i = keys.length - 1; i >= 0; i--) {
      if (keys[i] <= wk) {
        last = map.get(keys[i])!;
        break;
      }
    }
    return last;
  });
}

function fillPriceSeries(raw: (number | null)[]): number[] {
  const firstValid = raw.find((v) => v !== null) ?? 6;
  let last = firstValid;
  return raw.map((v) => {
    if (v !== null) {
      last = v;
      return v;
    }
    return last;
  });
}

function logReturns(arr: number[]): number[] {
  const out: number[] = [0];
  for (let i = 1; i < arr.length; i++) {
    const prev = arr[i - 1];
    const curr = arr[i];
    out.push(prev > 0 && curr > 0 ? Math.log(curr / prev) : 0);
  }
  return out;
}

/**
 * Exact coordinate-descent solver for Non-Negative Standardized Ridge Regression:
 *   min_{w >= 0} 0.5 * ||Z w - yc||^2 + 0.5 * lambda * ||w||^2
 * Guarantees physically consistent non-negative pass-through weights across lags 0..L
 * while fairly regularizing predictors with different volatilities (e.g. Brent vs USD).
 */
function nnRidgeStandardized(Xraw: number[][], y: number[], lambda: number): number[] {
  const n = Xraw.length;
  if (n < 8 || Xraw[0].length === 0) return new Array(Xraw[0]?.length ?? 0).fill(0);
  const p = Xraw[0].length;

  const means = new Array<number>(p).fill(0);
  const stds = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < p; j++) means[j] += Xraw[i][j];
  }
  for (let j = 0; j < p; j++) means[j] /= n;

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < p; j++) stds[j] += (Xraw[i][j] - means[j]) ** 2;
  }
  for (let j = 0; j < p; j++) {
    const s = Math.sqrt(stds[j] / Math.max(1, n - 1));
    stds[j] = s > 1e-9 ? s : 1;
  }

  const my = y.reduce((a, b) => a + b, 0) / n;
  const Z = Xraw.map((row) => row.map((v, j) => (v - means[j]) / stds[j]));
  const yc = y.map((v) => v - my);

  const G: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const b = new Array<number>(p).fill(0);

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < p; j++) {
      const zij = Z[i][j];
      b[j] += zij * yc[i];
      for (let k = j; k < p; k++) {
        G[j][k] += zij * Z[i][k];
      }
    }
  }
  for (let j = 0; j < p; j++) {
    for (let k = 0; k < j; k++) G[j][k] = G[k][j];
    G[j][j] += lambda;
  }

  const w = new Array<number>(p).fill(0);
  for (let iter = 0; iter < 250; iter++) {
    let maxDiff = 0;
    for (let j = 0; j < p; j++) {
      let r = b[j];
      const Gj = G[j];
      for (let k = 0; k < p; k++) {
        if (k !== j) r -= Gj[k] * w[k];
      }
      const next = Math.max(0, r / (Gj[j] || 1));
      const diff = Math.abs(next - w[j]);
      if (diff > maxDiff) maxDiff = diff;
      w[j] = next;
    }
    if (maxDiff < 1e-8) break;
  }

  return w.map((wj, j) => wj / stds[j]);
}

function summarizeCurve(rawBetas: number[], fallback?: PassThroughCurveSummary): PassThroughCurveSummary {
  const betas = rawBetas.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const total = betas.reduce((a, b) => a + b, 0);

  if (total < 0.012) {
    if (fallback) {
      return {
        ...fallback,
        hasSignal: false,
      };
    }
    const neutralShares = [0.12, 0.34, 0.26, 0.14, 0.08, 0.04, 0.02];
    const defaultTotal = 0.18;
    let cumB = 0;
    let cumS = 0;
    const curve: PassThroughLagPoint[] = neutralShares.map((s, k) => {
      const mb = defaultTotal * s;
      cumB += mb;
      cumS += s;
      return {
        lagWeeks: k,
        dayStart: k * 7,
        dayEnd: (k + 1) * 7,
        dayMid: k * 7 + 3.5,
        weekLabel: `Sem ${k}`,
        windowLabel: `${k * 7}–${(k + 1) * 7}d`,
        marginalBeta: round3(mb),
        cumulativeBeta: round3(cumB),
        marginalSharePct: round1(s * 100),
        cumulativeSharePct: round1(cumS * 100),
      };
    });
    return {
      totalElasticity: round3(defaultTotal),
      meanDays: 16,
      meanWeeks: 2.3,
      t25Days: 10,
      t50Days: 15,
      t80Days: 25,
      peakWeek: 1,
      peakWindowLabel: '7–14 dias',
      hasSignal: false,
      curve,
    };
  }

  const shares = betas.map((v) => v / total);
  let meanDays = 0;
  let peakWeek = 0;
  let maxShare = -1;
  let cumBeta = 0;
  let cumShare = 0;

  const curve: PassThroughLagPoint[] = shares.map((s, k) => {
    meanDays += s * (k * 7 + 3.5);
    if (s > maxShare) {
      maxShare = s;
      peakWeek = k;
    }
    cumBeta += betas[k];
    cumShare += s;
    return {
      lagWeeks: k,
      dayStart: k * 7,
      dayEnd: (k + 1) * 7,
      dayMid: k * 7 + 3.5,
      weekLabel: `Sem ${k}`,
      windowLabel: `${k * 7}–${(k + 1) * 7}d`,
      marginalBeta: round3(betas[k]),
      cumulativeBeta: round3(cumBeta),
      marginalSharePct: round1(s * 100),
      cumulativeSharePct: round1(Math.min(100, cumShare * 100)),
    };
  });

  const interpolateDays = (targetShare: number): number => {
    let prevCum = 0;
    for (let k = 0; k < shares.length; k++) {
      const nextCum = prevCum + shares[k];
      if (nextCum >= targetShare) {
        const span = Math.max(1e-9, nextCum - prevCum);
        const frac = (targetShare - prevCum) / span;
        return Math.max(2, Math.round((k + frac) * 7));
      }
      prevCum = nextCum;
    }
    return shares.length * 7;
  };

  const roundedMeanDays = Math.max(3, Math.round(meanDays));

  return {
    totalElasticity: round3(Math.min(0.65, total)),
    meanDays: roundedMeanDays,
    meanWeeks: round1(roundedMeanDays / 7),
    t25Days: interpolateDays(0.25),
    t50Days: interpolateDays(0.5),
    t80Days: interpolateDays(0.8),
    peakWeek,
    peakWindowLabel: `${peakWeek * 7}–${(peakWeek + 1) * 7} dias`,
    hasSignal: true,
    curve,
  };
}

function estimateFactorCurves(
  rp: number[],
  rb: number[],
  ru: number[],
  rbl: number[]
): {
  brent_usd: { overall: PassThroughCurveSummary; rise: PassThroughCurveSummary; drop: PassThroughCurveSummary };
  usd_brl: { overall: PassThroughCurveSummary; rise: PassThroughCurveSummary; drop: PassThroughCurveSummary };
  brent_brl: { overall: PassThroughCurveSummary; rise: PassThroughCurveSummary; drop: PassThroughCurveSummary };
} {
  const L = MAX_LAG;
  const n = rp.length;
  const lambdaScale = Math.max(0.65, Math.min(1.25, n / 100));

  // 1. Joint Symmetric DL (Brent USD + USD/BRL simultaneously)
  const Xsym: number[][] = [];
  const ySym: number[] = [];
  for (let t = L + 1; t < n; t++) {
    const row: number[] = [];
    for (let k = 0; k <= L; k++) row.push(rb[t - k]);
    for (let k = 0; k <= L; k++) row.push(ru[t - k]);
    Xsym.push(row);
    ySym.push(rp[t]);
  }
  const wSym = nnRidgeStandardized(Xsym, ySym, 20 * lambdaScale);
  const brentOverall = summarizeCurve(wSym.slice(0, L + 1));
  const usdOverall = summarizeCurve(wSym.slice(L + 1));

  // 2. Symmetric Brent R$/L (Brent x USD combined)
  const Xbl: number[][] = [];
  for (let t = L + 1; t < n; t++) {
    const row: number[] = [];
    for (let k = 0; k <= L; k++) row.push(rbl[t - k]);
    Xbl.push(row);
  }
  const wBl = nnRidgeStandardized(Xbl, ySym, 18 * lambdaScale);
  const brentBrlOverall = summarizeCurve(wBl);

  // 3. Joint Asymmetric DL (Brent+, Brent-, USD+, USD-)
  const Xasym: number[][] = [];
  for (let t = L + 1; t < n; t++) {
    const row: number[] = [];
    for (let k = 0; k <= L; k++) row.push(Math.max(0, rb[t - k]));
    for (let k = 0; k <= L; k++) row.push(Math.min(0, rb[t - k]));
    for (let k = 0; k <= L; k++) row.push(Math.max(0, ru[t - k]));
    for (let k = 0; k <= L; k++) row.push(Math.min(0, ru[t - k]));
    Xasym.push(row);
  }
  const wAsym = nnRidgeStandardized(Xasym, ySym, 30 * lambdaScale);
  const brentRise = summarizeCurve(wAsym.slice(0, L + 1), brentOverall);
  const brentDrop = summarizeCurve(wAsym.slice(L + 1, 2 * (L + 1)), brentOverall);
  const usdRise = summarizeCurve(wAsym.slice(2 * (L + 1), 3 * (L + 1)), usdOverall);
  const usdDrop = summarizeCurve(wAsym.slice(3 * (L + 1)), usdOverall);

  // 4. Asymmetric Brent R$/L
  const XblAsym: number[][] = [];
  for (let t = L + 1; t < n; t++) {
    const row: number[] = [];
    for (let k = 0; k <= L; k++) row.push(Math.max(0, rbl[t - k]));
    for (let k = 0; k <= L; k++) row.push(Math.min(0, rbl[t - k]));
    XblAsym.push(row);
  }
  const wBlAsym = nnRidgeStandardized(XblAsym, ySym, 25 * lambdaScale);
  const brentBrlRise = summarizeCurve(wBlAsym.slice(0, L + 1), brentBrlOverall);
  const brentBrlDrop = summarizeCurve(wBlAsym.slice(L + 1), brentBrlOverall);

  return {
    brent_usd: { overall: brentOverall, rise: brentRise, drop: brentDrop },
    usd_brl: { overall: usdOverall, rise: usdRise, drop: usdDrop },
    brent_brl: { overall: brentBrlOverall, rise: brentBrlRise, drop: brentBrlDrop },
  };
}

function buildFactorAnalysis(
  key: PassThroughFactorKey,
  label: string,
  shortLabel: string,
  unitHint: string,
  description: string,
  curves: { overall: PassThroughCurveSummary; rise: PassThroughCurveSummary; drop: PassThroughCurveSummary }
): PassThroughFactorAnalysis {
  const ratio =
    curves.rise.meanDays > 0 ? round2(curves.drop.meanDays / curves.rise.meanDays) : 1;
  const diffDays = curves.drop.meanDays - curves.rise.meanDays;

  let asymmetryStatus: PassThroughFactorAnalysis['asymmetryStatus'] = 'symmetric';
  let asymmetryLabel = 'Repasse Simétrico';
  if (ratio >= 1.3 && diffDays >= 4) {
    asymmetryStatus = 'rockets_feathers';
    asymmetryLabel = 'Foguete na Alta, Pena na Queda';
  } else if (ratio <= 0.77 && diffDays <= -4) {
    asymmetryStatus = 'faster_drop';
    asymmetryLabel = 'Queda Mais Rápida que Alta';
  }

  return {
    key,
    label,
    shortLabel,
    unitHint,
    description,
    overall: curves.overall,
    rise: curves.rise,
    drop: curves.drop,
    asymmetryRatio: ratio,
    asymmetryDiffDays: diffDays,
    asymmetryStatus,
    asymmetryLabel,
  };
}

function detectHistoricalEpisodes(
  weeks: string[],
  prices: number[],
  macroSeries: number[],
  factor: 'brent_usd' | 'usd_brl',
  threshold: number
): HistoricalShockEpisode[] {
  const episodes: HistoricalShockEpisode[] = [];
  const factorLabel = factor === 'brent_usd' ? 'Petróleo Brent (US$)' : 'Dólar (USD/BRL)';
  let lastT = -99;

  for (let t = 2; t < macroSeries.length - 2; t++) {
    const baseVal = macroSeries[t - 2];
    if (baseVal <= 0) continue;
    const chg2w = (macroSeries[t] - baseVal) / baseVal;
    if (Math.abs(chg2w) < threshold || t - lastT < 5) continue;

    // Refine shock peak if the immediate next week continues strongly in the same direction
    let shockIdx = t;
    if (t + 1 < macroSeries.length - 1) {
      const nextChg = (macroSeries[t + 1] - baseVal) / baseVal;
      if (Math.sign(nextChg) === Math.sign(chg2w) && Math.abs(nextChg) > Math.abs(chg2w)) {
        shockIdx = t + 1;
      }
    }

    const shockPct = ((macroSeries[shockIdx] - baseVal) / baseVal) * 100;
    const dirSign = Math.sign(shockPct);
    const direction: 'alta' | 'queda' = dirSign > 0 ? 'alta' : 'queda';
    const startPrice = prices[t - 2];
    if (startPrice <= 0) continue;

    // Observe pump response over next 0..6 weeks from shock peak
    let firstSignalWk: number | null = null;
    let peakWk: number | null = null;
    let peakPct = 0;
    let peakPrice = startPrice;
    const maxH = Math.min(6, prices.length - 1 - shockIdx);

    for (let h = 0; h <= maxH; h++) {
      const p = prices[shockIdx + h];
      const dpPct = ((p - startPrice) / startPrice) * 100;
      if (firstSignalWk === null && Math.sign(dpPct) === dirSign && Math.abs(dpPct) >= 0.45) {
        firstSignalWk = h;
      }
      if (Math.sign(dpPct) === dirSign && Math.abs(dpPct) > Math.abs(peakPct)) {
        peakPct = dpPct;
        peakWk = h;
        peakPrice = p;
      }
    }

    const firstSignalDays = firstSignalWk !== null ? Math.max(4, firstSignalWk * 7 + 4) : null;
    const peakImpactDays = peakWk !== null ? Math.max(7, peakWk * 7 + 5) : null;
    const pumpDeltaAbs = round3(peakPrice - startPrice);
    const passThroughRatio = Math.abs(shockPct) > 0.1 ? round2(Math.abs(peakPct) / Math.abs(shockPct)) : 0;

    const summary =
      firstSignalDays !== null && peakImpactDays !== null
        ? `Sentido em ~${firstSignalDays}d, pico em ~${peakImpactDays}d (${peakPct >= 0 ? '+' : ''}${peakPct.toFixed(1).replace('.', ',')}% na bomba)`
        : Math.abs(peakPct) >= 0.15
          ? `Reação discreta (${peakPct >= 0 ? '+' : ''}${peakPct.toFixed(1).replace('.', ',')}%), amortecida pelo mercado`
          : 'Choque absorvido sem repasse relevante na bomba';

    episodes.push({
      id: `${factor}_${weeks[shockIdx]}`,
      factor,
      factorLabel,
      direction,
      shockWeek: weeks[shockIdx],
      shockDateLabel: shortDateBr(weeks[shockIdx]),
      shockPct: round1(shockPct),
      firstSignalDays,
      peakImpactDays,
      pumpResponsePct: round2(peakPct),
      pumpDeltaAbs,
      startPrice: round3(startPrice),
      peakPrice: round3(peakPrice),
      passThroughRatio,
      summary,
    });

    lastT = shockIdx;
  }

  return episodes;
}

const passThroughCache = new Map<string, { syncKey: string; value: PassThroughResponse }>();

export function getPassThroughAnalysis(options: {
  product: ProductFilter;
  regionId?: number;
  stateId?: number;
  windowWeeks?: number;
}): PassThroughResponse {
  const windowWeeks = options.windowWeeks === 52 ? 52 : 104;
  const syncKey = `${getMeta('last_sync_at') ?? 'init'}:${getMeta('last_macro_sync_at') ?? 'init'}`;
  const cacheKey = `${options.product}:${options.regionId ?? ''}:${options.stateId ?? ''}:${windowWeeks}`;

  const hit = passThroughCache.get(cacheKey);
  if (hit && hit.syncKey === syncKey) {
    return hit.value;
  }

  const prodClause =
    options.product === 'S10'
      ? "WHERE produto = 'DIESEL S10'"
      : options.product === 'S500'
        ? "WHERE produto = 'DIESEL'"
        : '';

  const regions = db.prepare('SELECT id, sigla, nome FROM regions ORDER BY id').all() as {
    id: number;
    sigla: string;
    nome: string;
  }[];
  const states = db
    .prepare('SELECT id, sigla, nome, region_id AS regionId FROM states ORDER BY sigla')
    .all() as { id: number; sigla: string; nome: string; regionId: number }[];
  const regionNameById = new Map(regions.map((r) => [r.id, r.nome]));

  // Single fast aggregation query by (state_id, data_coleta)
  const rawRows = db
    .prepare(`
      SELECT state_id, region_id, data_coleta, SUM(valor_venda) AS s, COUNT(*) AS c
      FROM fuel_prices
      ${prodClause}
      GROUP BY state_id, data_coleta
      ORDER BY data_coleta ASC
    `)
    .all() as { state_id: number; region_id: number; data_coleta: string; s: number; c: number }[];

  const weekSet = new Set<string>();
  const brAgg = new Map<string, { s: number; c: number }>();
  const regAgg = new Map<string, { s: number; c: number }>();
  const stAgg = new Map<string, { s: number; c: number }>();
  let latestCollectionDate = '';

  for (const r of rawRows) {
    if (r.data_coleta > latestCollectionDate) latestCollectionDate = r.data_coleta;
    const wk = mondayOf(r.data_coleta);
    weekSet.add(wk);

    const b = brAgg.get(wk);
    if (!b) brAgg.set(wk, { s: Number(r.s), c: Number(r.c) });
    else {
      b.s += Number(r.s);
      b.c += Number(r.c);
    }

    const rk = `${r.region_id}:${wk}`;
    const rg = regAgg.get(rk);
    if (!rg) regAgg.set(rk, { s: Number(r.s), c: Number(r.c) });
    else {
      rg.s += Number(r.s);
      rg.c += Number(r.c);
    }

    const sk = `${r.state_id}:${wk}`;
    const st = stAgg.get(sk);
    if (!st) stAgg.set(sk, { s: Number(r.s), c: Number(r.c) });
    else {
      st.s += Number(r.s);
      st.c += Number(r.c);
    }
  }

  const allWeeks = [...weekSet].sort();
  const weeks = windowWeeks === 52 ? allWeeks.slice(-52) : allWeeks;

  const usdMap = loadMacroWeeklyMap('USD_BRL');
  const brentMap = loadMacroWeeklyMap('BRENT_USD');
  const usdArr = carrySeries(weeks, usdMap, 5.5);
  const brentUsdArr = carrySeries(weeks, brentMap, 75);
  const brentBrlArr = weeks.map((_, i) => (brentUsdArr[i] * usdArr[i]) / BARREL_LITERS);

  const rb = logReturns(brentUsdArr);
  const ru = logReturns(usdArr);
  const rbl = logReturns(brentBrlArr);

  const getSeriesForMap = (getter: (wk: string) => { s: number; c: number } | undefined) => {
    const raw = weeks.map((wk) => {
      const v = getter(wk);
      return v && v.c > 0 ? v.s / v.c : null;
    });
    return fillPriceSeries(raw);
  };

  const brPrices = getSeriesForMap((wk) => brAgg.get(wk));

  // Determine focused series
  let focusedPrices = brPrices;
  if (options.stateId) {
    focusedPrices = getSeriesForMap((wk) => stAgg.get(`${options.stateId}:${wk}`));
  } else if (options.regionId) {
    focusedPrices = getSeriesForMap((wk) => regAgg.get(`${options.regionId}:${wk}`));
  }

  const focusedCurves = estimateFactorCurves(logReturns(focusedPrices), rb, ru, rbl);

  const factors: Record<PassThroughFactorKey, PassThroughFactorAnalysis> = {
    brent_usd: buildFactorAnalysis(
      'brent_usd',
      'Petróleo Brent (US$/barril)',
      'Brent (US$)',
      'US$/bbl',
      'Impacto puro da cotação internacional do petróleo Brent, isolando variações do câmbio.',
      focusedCurves.brent_usd
    ),
    usd_brl: buildFactorAnalysis(
      'usd_brl',
      'Dólar Comercial (USD/BRL)',
      'Dólar (R$)',
      'R$/US$',
      'Impacto puro da taxa de câmbio PTAX sobre a paridade de importação, mantendo o Brent constante.',
      focusedCurves.usd_brl
    ),
    brent_brl: buildFactorAnalysis(
      'brent_brl',
      'Brent em Reais (Brent × Dólar)',
      'Brent em R$/L',
      'R$/L',
      'Custo internacional combinado (Brent convertido pelo câmbio em R$/litro), referência direta do refino.',
      focusedCurves.brent_brl
    ),
  };

  const buildLocalitySpeed = (
    key: string,
    id: number,
    level: 'brazil' | 'region' | 'state',
    nome: string,
    sigla: string,
    parentName: string,
    prices: number[],
    precomputed?: ReturnType<typeof estimateFactorCurves>
  ): LocalityPassThroughSpeed => {
    const c = precomputed ?? estimateFactorCurves(logReturns(prices), rb, ru, rbl);
    const meanDays = c.brent_usd.overall.meanDays;
    const riseDays = c.brent_usd.rise.meanDays;
    const dropDays = c.brent_usd.drop.meanDays;
    const ratio = riseDays > 0 ? round2(dropDays / riseDays) : 1;
    const speedTier: 'rapido' | 'medio' | 'lento' =
      meanDays <= 13 ? 'rapido' : meanDays <= 17 ? 'medio' : 'lento';

    return {
      key,
      id,
      level,
      nome,
      sigla,
      parentName,
      currentPrice: round3(prices[prices.length - 1] ?? 0),
      brentOverallMeanDays: meanDays,
      brentRiseMeanDays: riseDays,
      brentDropMeanDays: dropDays,
      brentT50Days: c.brent_usd.overall.t50Days,
      brentT80Days: c.brent_usd.overall.t80Days,
      usdOverallMeanDays: c.usd_brl.overall.meanDays,
      totalElasticity: c.brent_usd.overall.totalElasticity,
      asymmetryRatio: ratio,
      speedTier,
    };
  };

  const brCurves =
    !options.stateId && !options.regionId
      ? focusedCurves
      : estimateFactorCurves(logReturns(brPrices), rb, ru, rbl);

  const brazilBenchmark = buildLocalitySpeed('BR', 0, 'brazil', 'Brasil', 'BR', 'Nacional', brPrices, brCurves);

  const regionalSpeeds = regions.map((r) => {
    const p = getSeriesForMap((wk) => regAgg.get(`${r.id}:${wk}`));
    return buildLocalitySpeed(`REG_${r.id}`, r.id, 'region', r.nome, r.sigla, 'Brasil', p);
  });

  const stateSpeeds = states.map((s) => {
    const p = getSeriesForMap((wk) => stAgg.get(`${s.id}:${wk}`));
    return buildLocalitySpeed(
      `UF_${s.id}`,
      s.id,
      'state',
      s.nome,
      s.sigla,
      regionNameById.get(s.regionId) ?? '',
      p
    );
  });

  // Detect real historical shock episodes in the selected scope
  const brentEpisodes = detectHistoricalEpisodes(weeks, focusedPrices, brentUsdArr, 'brent_usd', 0.06);
  const usdEpisodes = detectHistoricalEpisodes(weeks, focusedPrices, usdArr, 'usd_brl', 0.032);
  const episodes = [...brentEpisodes, ...usdEpisodes]
    .sort((a, b) => b.shockWeek.localeCompare(a.shockWeek))
    .slice(0, 16);

  const macroSnap = getLatestMacroSnapshot();
  const scope = getScopeDescriptor({
    product: options.product,
    period: 'last_week',
    regionId: options.regionId,
    stateId: options.stateId,
  });

  const result: PassThroughResponse = {
    scope,
    product: options.product,
    windowWeeks,
    sampleWeeks: weeks.length,
    startWeek: weeks[0] ?? null,
    endWeek: weeks[weeks.length - 1] ?? null,
    referenceDate: latestCollectionDate || new Date().toISOString().slice(0, 10),
    currentPrice: round3(focusedPrices[focusedPrices.length - 1] ?? 0),
    macro: {
      brentUsd: macroSnap.brent?.value ?? null,
      usdBrl: macroSnap.usd?.value ?? null,
      brentBrlLiter: macroSnap.brentBrlLiter ?? null,
      brentDate: macroSnap.brent?.date ?? null,
      usdDate: macroSnap.usd?.date ?? null,
    },
    factors,
    brazilBenchmark,
    regionalSpeeds,
    stateSpeeds,
    episodes,
    methodology: {
      modelName: 'Distributed Lag Não-Negativo com Regularização Ridge Padronizada (Lags 0–6 semanas)',
      maxLagWeeks: MAX_LAG,
      horizonDays: (MAX_LAG + 1) * 7,
      note: 'Estima simultaneamente o repasse do Brent (US$) e do Dólar (PTAX) em retornos logarítmicos semanais, separando choques de alta (+) e queda (−) para capturar o efeito assimétrico ("Foguete e Pena").',
    },
  };

  if (passThroughCache.size > 40) passThroughCache.clear();
  passThroughCache.set(cacheKey, { syncKey, value: result });
  return result;
}
