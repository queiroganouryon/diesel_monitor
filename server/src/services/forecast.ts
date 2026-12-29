import { db, getMeta } from '../db.js';
import { getScopeDescriptor, type ProductFilter } from './analytics.js';
import { getLatestMacroSnapshot } from './macroSync.js';
import { classifyNewsTitle } from './newsIntel.js';

const BARREL_LITERS = 158.9873;

export interface ForecastRequest {
  product: ProductFilter;
  regionId?: number;
  stateId?: number;
  horizon?: number; // 4 | 8 | 12
  usdTarget?: number;
  brentTarget?: number;
  shockPct?: number; // direct refinery / ICMS % shock
  applyEventsPulse?: boolean; // optional overlay of recent news + custom events into projection
}

export interface WeeklyObs {
  week: string; // Monday YYYY-MM-DD
  label: string;
  price: number;
  minPrice: number;
  maxPrice: number;
  samples: number;
  usd: number;
  brentUsd: number;
  brentBrlLiter: number;
  ipcaMom: number;
  weekOfYear: number;
}

export interface RidgeModel {
  intercept: number;
  weights: number[]; // on standardized features
  means: number[];
  stds: number[];
  lambda: number;
}

function parseIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fmtIso(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function addDays(iso: string, delta: number): string {
  const d = parseIso(iso);
  d.setUTCDate(d.getUTCDate() + delta);
  return fmtIso(d);
}

export function mondayOf(iso: string): string {
  const d = parseIso(iso);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return fmtIso(d);
}

export function weekOfYear(iso: string): number {
  const d = parseIso(iso);
  const start = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const diffDays = Math.floor((d.getTime() - start.getTime()) / 86400000);
  return Math.max(1, Math.min(52, Math.floor(diffDays / 7) + 1));
}

export function shortWeekLabel(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`;
}

export function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function loadMacroWeeklyLookup(series: string): Map<string, number> {
  const rows = db
    .prepare('SELECT data, valor FROM macro_indicators WHERE series = ? ORDER BY data ASC')
    .all(series) as { data: string; valor: number }[];

  const byWeek = new Map<string, { sum: number; cnt: number }>();
  for (const r of rows) {
    const wk = mondayOf(r.data);
    const cur = byWeek.get(wk);
    if (!cur) byWeek.set(wk, { sum: r.valor, cnt: 1 });
    else {
      cur.sum += r.valor;
      cur.cnt += 1;
    }
  }
  const res = new Map<string, number>();
  for (const [wk, v] of byWeek.entries()) {
    res.set(wk, v.sum / v.cnt);
  }
  return res;
}

function loadIpcaMonthlyLookup(): Map<string, number> {
  const rows = db
    .prepare('SELECT data, valor FROM macro_indicators WHERE series = ? ORDER BY data ASC')
    .all('IPCA_MOM') as { data: string; valor: number }[];
  const res = new Map<string, number>();
  for (const r of rows) {
    res.set(r.data.slice(0, 7), r.valor);
  }
  return res;
}

function carryLookup(sortedWeeks: string[], map: Map<string, number>, fallback: number): number[] {
  const knownKeys = [...map.keys()].sort();
  let lastVal = fallback;
  // Seed lastVal with closest observation before or at first week
  if (knownKeys.length > 0 && sortedWeeks.length > 0) {
    for (const k of knownKeys) {
      if (k <= sortedWeeks[0]) lastVal = map.get(k)!;
      else break;
    }
    if (lastVal === fallback) lastVal = map.get(knownKeys[0])!;
  }

  return sortedWeeks.map((wk) => {
    const direct = map.get(wk);
    if (direct !== undefined) {
      lastVal = direct;
      return direct;
    }
    // Check closest prior week in map
    for (let i = knownKeys.length - 1; i >= 0; i--) {
      if (knownKeys[i] <= wk) {
        lastVal = map.get(knownKeys[i])!;
        break;
      }
    }
    return lastVal;
  });
}

export function buildWeeklySeries(req: ForecastRequest): WeeklyObs[] {
  const clauses: string[] = [];
  const params: (string | number)[] = [];

  if (req.product === 'S10') {
    clauses.push('produto = ?');
    params.push('DIESEL S10');
  } else if (req.product === 'S500') {
    clauses.push('produto = ?');
    params.push('DIESEL');
  }

  if (req.stateId) {
    clauses.push('state_id = ?');
    params.push(req.stateId);
  } else if (req.regionId) {
    clauses.push('region_id = ?');
    params.push(req.regionId);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`
      SELECT data_coleta, SUM(valor_venda) AS s, COUNT(*) AS c, MIN(valor_venda) AS mn, MAX(valor_venda) AS mx
      FROM fuel_prices
      ${whereSql}
      GROUP BY data_coleta
      ORDER BY data_coleta ASC
    `)
    .all(...params) as { data_coleta: string; s: number; c: number; mn: number; mx: number }[];

  const weekly = new Map<string, { s: number; c: number; mn: number; mx: number }>();
  for (const r of rows) {
    const wk = mondayOf(r.data_coleta);
    const cur = weekly.get(wk);
    if (!cur) {
      weekly.set(wk, { s: Number(r.s), c: Number(r.c), mn: Number(r.mn), mx: Number(r.mx) });
    } else {
      cur.s += Number(r.s);
      cur.c += Number(r.c);
      if (r.mn < cur.mn) cur.mn = Number(r.mn);
      if (r.mx > cur.mx) cur.mx = Number(r.mx);
    }
  }

  const sortedWeeks = [...weekly.keys()].sort();
  if (sortedWeeks.length === 0) return [];

  const usdMap = loadMacroWeeklyLookup('USD_BRL');
  const brentMap = loadMacroWeeklyLookup('BRENT_USD');
  const ipcaMap = loadIpcaMonthlyLookup();

  const usdArr = carryLookup(sortedWeeks, usdMap, 5.5);
  const brentArr = carryLookup(sortedWeeks, brentMap, 75);

  const ipcaKeys = [...ipcaMap.keys()].sort();
  let lastIpca = ipcaKeys.length > 0 ? ipcaMap.get(ipcaKeys[0])! : 0.35;

  return sortedWeeks.map((wk, i) => {
    const agg = weekly.get(wk)!;
    const ym = wk.slice(0, 7);
    if (ipcaMap.has(ym)) lastIpca = ipcaMap.get(ym)!;
    else {
      for (let j = ipcaKeys.length - 1; j >= 0; j--) {
        if (ipcaKeys[j] <= ym) {
          lastIpca = ipcaMap.get(ipcaKeys[j])!;
          break;
        }
      }
    }

    const usd = usdArr[i];
    const brentUsd = brentArr[i];
    return {
      week: wk,
      label: shortWeekLabel(wk),
      price: agg.s / agg.c,
      minPrice: agg.mn,
      maxPrice: agg.mx,
      samples: agg.c,
      usd,
      brentUsd,
      brentBrlLiter: (brentUsd * usd) / BARREL_LITERS,
      ipcaMom: lastIpca,
      weekOfYear: weekOfYear(wk),
    };
  });
}

// Feature names aligned with buildFeatureVector()
export const FEATURE_SPECS = [
  { key: 'diesel_lag1', group: 'momentum', label: 'Variação das Últimas 2 Semanas (Na Bomba)' },
  { key: 'diesel_lag2', group: 'momentum', label: 'Variação das Últimas 2 Semanas (Na Bomba)' },
  { key: 'brent_brl_lag1', group: 'brent_brl', label: 'Petróleo Brent (em R$)' },
  { key: 'brent_brl_lag2', group: 'brent_brl', label: 'Petróleo Brent (em R$)' },
  { key: 'brent_brl_lag3', group: 'brent_brl', label: 'Petróleo Brent (em R$)' },
  { key: 'usd_lag1', group: 'usd', label: 'Dólar PTAX (Câmbio)' },
  { key: 'parity_gap', group: 'parity', label: 'Gap de Paridade (Atraso vs Brent)' },
  { key: 'ipca_mom', group: 'ipca', label: 'Inflação (IPCA)' },
  { key: 'season_sin', group: 'season', label: 'Época do Ano (Safra, Frete & Calendário)' },
  { key: 'season_cos', group: 'season', label: 'Época do Ano (Safra, Frete & Calendário)' },
] as const;

const GROUP_DESCRIPTIONS: Record<string, string> = {
  brent_brl: 'Variação recente do petróleo Brent convertido em reais (lags de 1 a 3 semanas)',
  usd: 'Pressão direta da taxa de câmbio PTAX oficial do Banco Central',
  parity: 'Defasagem acumulada entre o nível do diesel na bomba e a média móvel do Brent em R$',
  momentum:
    'Mede se o preço nos postos já subiu ou caiu nas últimas 2 semanas. Como os postos repassam reajustes aos poucos (e não tudo de uma vez), uma alta ou queda recém-iniciada tende a continuar na semana seguinte.',
  season:
    'Captura padrões que se repetem todo ano na mesma época — como escoamento da safra agrícola, pico de frete/varejo no 2º semestre e virada fiscal (ICMS). O efeito por semana é pequeno (~0,1%–0,2%), mas acumula de forma constante ao longo dos meses.',
  ipca: 'Pressão inflacionária mensal (IPCA/BCB) sobre margens, frete e custos operacionais',
};

function rollingMean(arr: number[], endIdx: number, window: number): number {
  const start = Math.max(0, endIdx - window + 1);
  let s = 0;
  let c = 0;
  for (let i = start; i <= endIdx; i++) {
    s += arr[i];
    c++;
  }
  return c > 0 ? s / c : arr[endIdx];
}

export function buildFeatureVector(
  prices: number[],
  brentBrl: number[],
  usds: number[],
  ipcas: number[],
  woys: number[],
  t: number
): number[] {
  // Predict return at t using information strictly available up to t-1
  const d1 = Math.log(prices[t - 1] / prices[t - 2]);
  const d2 = Math.log(prices[t - 2] / prices[t - 3]);
  const b1 = Math.log(brentBrl[t - 1] / brentBrl[t - 2]);
  const b2 = Math.log(brentBrl[t - 2] / brentBrl[t - 3]);
  const b3 = Math.log(brentBrl[t - 3] / brentBrl[t - 4]);
  const u1 = Math.log(usds[t - 1] / usds[t - 2]);

  const maBrent = rollingMean(brentBrl, t - 1, 12);
  const maPrice = rollingMean(prices, t - 1, 12);
  const parityGap = Math.log(brentBrl[t - 1] / maBrent) - Math.log(prices[t - 1] / maPrice);

  const ipca = ipcas[t - 1];
  const angle = (2 * Math.PI * woys[t]) / 52;
  return [d1, d2, b1, b2, b3, u1, parityGap, ipca, Math.sin(angle), Math.cos(angle)];
}

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    // Partial pivoting
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = r;
      }
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const diag = M[col][col];
    if (Math.abs(diag) < 1e-12) continue;

    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / diag;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    x[i] = Math.abs(M[i][i]) > 1e-12 ? sum / M[i][i] : 0;
  }
  return x;
}

export function fitRidge(X: number[][], y: number[], lambda: number): RidgeModel {
  const n = X.length;
  const p = X[0].length;
  const means = new Array<number>(p).fill(0);
  const stds = new Array<number>(p).fill(1);

  for (let j = 0; j < p; j++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += X[i][j];
    means[j] = s / n;
  }
  for (let j = 0; j < p; j++) {
    let ss = 0;
    for (let i = 0; i < n; i++) {
      const d = X[i][j] - means[j];
      ss += d * d;
    }
    const sd = Math.sqrt(ss / Math.max(1, n));
    stds[j] = sd > 1e-9 ? sd : 1;
  }

  // Standardized design matrix with intercept column at index 0
  const dim = p + 1;
  const XtX = Array.from({ length: dim }, () => new Array<number>(dim).fill(0));
  const Xty = new Array<number>(dim).fill(0);

  for (let i = 0; i < n; i++) {
    const row = new Array<number>(dim);
    row[0] = 1;
    for (let j = 0; j < p; j++) {
      row[j + 1] = stds[j] === 1 && Math.abs(X[i][j] - means[j]) < 1e-9 ? 0 : (X[i][j] - means[j]) / stds[j];
    }
    for (let a = 0; a < dim; a++) {
      Xty[a] += row[a] * y[i];
      for (let b = a; b < dim; b++) {
        XtX[a][b] += row[a] * row[b];
      }
    }
  }
  for (let a = 0; a < dim; a++) {
    for (let b = 0; b < a; b++) XtX[a][b] = XtX[b][a];
    if (a > 0) XtX[a][a] += lambda; // Regularize feature weights, not intercept
  }

  const beta = solveLinearSystem(XtX, Xty);
  return {
    intercept: beta[0],
    weights: beta.slice(1),
    means,
    stds,
    lambda,
  };
}

export function predictRidge(model: RidgeModel, feat: number[]): number {
  let yHat = model.intercept;
  for (let j = 0; j < model.weights.length; j++) {
    const z = model.stds[j] === 1 && Math.abs(feat[j] - model.means[j]) < 1e-9 ? 0 : (feat[j] - model.means[j]) / model.stds[j];
    yHat += model.weights[j] * z;
  }
  return Math.max(-0.06, Math.min(0.06, yHat));
}

// Damped Holt-Winters double exponential smoothing
export function holtDampedStep(
  series: number[],
  alpha: number,
  beta: number,
  phi: number
): { level: number; trend: number; nextPred: number } {
  let level = series[0];
  let trend = series.length > 1 ? series[1] - series[0] : 0;
  for (let i = 1; i < series.length; i++) {
    const prevLevel = level;
    const prevTrend = trend;
    level = alpha * series[i] + (1 - alpha) * (prevLevel + phi * prevTrend);
    trend = beta * (level - prevLevel) + (1 - beta) * phi * prevTrend;
  }
  return { level, trend, nextPred: level + phi * trend };
}

export function holtMultiStep(level: number, trend: number, phi: number, h: number): number {
  let dampSum = 0;
  let p = phi;
  for (let i = 1; i <= h; i++) {
    dampSum += p;
    p *= phi;
  }
  return level + dampSum * trend;
}

export function pearsonCorr(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 4) return 0;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i];
    mb += b[i];
  }
  ma /= n;
  mb /= n;
  let num = 0;
  let da = 0;
  let db2 = 0;
  for (let i = 0; i < n; i++) {
    const xa = a[i] - ma;
    const xb = b[i] - mb;
    num += xa * xb;
    da += xa * xa;
    db2 += xb * xb;
  }
  const denom = Math.sqrt(da * db2);
  return denom > 1e-12 ? num / denom : 0;
}

const forecastBaseCache = new Map<string, { syncKey: string; value: unknown }>();

interface BaseModelArtifact {
  series: WeeklyObs[];
  bestLambda: number;
  bestHolt: { alpha: number; beta: number; phi: number };
  ridgeWeight: number;
  fullRidge: RidgeModel;
  fullHoltState: { level: number; trend: number };
  stepResidualStd: number; // 1-week out-of-sample residual std on log-return
  metrics: {
    mape: number;
    rmse: number;
    mae: number;
    r2: number;
    directionalAccuracy: number;
    backtestWeeks: number;
    trainingWeeks: number;
    ridgeWeightPct: number;
    holtWeightPct: number;
  };
  backtestPoints: {
    week: string;
    label: string;
    actual: number;
    predicted: number;
    ridgePred: number;
    holtPred: number;
    errorPct: number;
  }[];
  featureImportance: {
    key: string;
    label: string;
    description: string;
    weightPct: number;
    correlation: number;
    direction: 'alta' | 'queda' | 'estavel';
    rank: number;
  }[];
  empiricalBrentPassThrough: number; // sensitivity used smoothly in scenario simulator
}

function trainAndValidateBase(req: ForecastRequest): BaseModelArtifact | null {
  const syncKey = `${getMeta('last_sync_at') ?? 'init'}:${getMeta('last_macro_sync_at') ?? 'init'}`;
  const cacheKey = `${req.product}:${req.regionId ?? ''}:${req.stateId ?? ''}`;
  const hit = forecastBaseCache.get(cacheKey);
  if (hit && hit.syncKey === syncKey) {
    return hit.value as BaseModelArtifact;
  }

  const series = buildWeeklySeries(req);
  if (series.length < 18) return null;

  const prices = series.map((s) => s.price);
  const brentBrl = series.map((s) => s.brentBrlLiter);
  const usds = series.map((s) => s.usd);
  const ipcas = series.map((s) => s.ipcaMom);
  const woys = series.map((s) => s.weekOfYear);

  // Build aligned (X, y) starting at index 4 (because of lag 3)
  const startIdx = 4;
  const XAll: number[][] = [];
  const yAll: number[] = [];
  const idxMap: number[] = [];

  for (let t = startIdx; t < series.length; t++) {
    XAll.push(buildFeatureVector(prices, brentBrl, usds, ipcas, woys, t));
    yAll.push(Math.log(prices[t] / prices[t - 1]));
    idxMap.push(t);
  }

  const totalSamples = XAll.length;
  const valCount = Math.min(22, Math.max(8, Math.floor(totalSamples * 0.25)));
  const trainMin = totalSamples - valCount;

  // 1. Tune Ridge lambda via expanding-window walk-forward validation
  const lambdas = [1, 3, 8, 18, 35, 70];
  let bestLambda = 18;
  let bestRidgeSse = Infinity;
  let bestRidgePreds: number[] = [];

  for (const lam of lambdas) {
    let sse = 0;
    const preds: number[] = [];
    for (let k = trainMin; k < totalSamples; k++) {
      const m = fitRidge(XAll.slice(0, k), yAll.slice(0, k), lam);
      const predRet = predictRidge(m, XAll[k]);
      const t = idxMap[k];
      const predPrice = prices[t - 1] * Math.exp(predRet);
      preds.push(predPrice);
      const err = prices[t] - predPrice;
      sse += err * err;
    }
    if (sse < bestRidgeSse) {
      bestRidgeSse = sse;
      bestLambda = lam;
      bestRidgePreds = preds;
    }
  }

  // 2. Tune Damped Holt-Winters via same walk-forward folds
  const alphas = [0.25, 0.45, 0.65];
  const betas = [0.05, 0.15, 0.28];
  const phis = [0.72, 0.85, 0.92];
  let bestHolt = { alpha: 0.45, beta: 0.15, phi: 0.85 };
  let bestHoltSse = Infinity;
  let bestHoltPreds: number[] = [];

  for (const alpha of alphas) {
    for (const beta of betas) {
      for (const phi of phis) {
        let sse = 0;
        const preds: number[] = [];
        for (let k = trainMin; k < totalSamples; k++) {
          const t = idxMap[k];
          const h = holtDampedStep(prices.slice(0, t), alpha, beta, phi);
          preds.push(h.nextPred);
          const err = prices[t] - h.nextPred;
          sse += err * err;
        }
        if (sse < bestHoltSse) {
          bestHoltSse = sse;
          bestHolt = { alpha, beta, phi };
          bestHoltPreds = preds;
        }
      }
    }
  }

  // 3. Tune Ensemble blend weight w * Ridge + (1-w) * Holt (keep Ridge >= 0.35 so macro signal stays active)
  let bestW = 0.6;
  let bestEnsSse = Infinity;
  for (let step = 35; step <= 95; step += 5) {
    const w = step / 100;
    let sse = 0;
    for (let i = 0; i < valCount; i++) {
      const t = idxMap[trainMin + i];
      const pred = w * bestRidgePreds[i] + (1 - w) * bestHoltPreds[i];
      const err = prices[t] - pred;
      sse += err * err;
    }
    if (sse < bestEnsSse) {
      bestEnsSse = sse;
      bestW = w;
    }
  }

  // 4. Compute honest out-of-sample walk-forward metrics & empirical residual std
  let absErrSum = 0;
  let sqErrSum = 0;
  let apeSum = 0;
  let dirHits = 0;
  let dirTotal = 0;
  const actualVal: number[] = [];
  const logResiduals: number[] = [];
  const backtestPoints: BaseModelArtifact['backtestPoints'] = [];

  for (let i = 0; i < valCount; i++) {
    const t = idxMap[trainMin + i];
    const actual = prices[t];
    const prev = prices[t - 1];
    const ridgeP = bestRidgePreds[i];
    const holtP = bestHoltPreds[i];
    const pred = bestW * ridgeP + (1 - bestW) * holtP;

    actualVal.push(actual);
    const err = actual - pred;
    absErrSum += Math.abs(err);
    sqErrSum += err * err;
    apeSum += Math.abs(err) / actual;
    logResiduals.push(Math.log(actual / pred));

    const actualDir = actual - prev;
    const predDir = pred - prev;
    if (Math.abs(actualDir) > 0.002) {
      dirTotal++;
      if (Math.abs(predDir) > 1e-6 && actualDir * predDir > 0) dirHits++;
    }

    backtestPoints.push({
      week: series[t].week,
      label: series[t].label,
      actual: round3(actual),
      predicted: round3(pred),
      ridgePred: round3(ridgeP),
      holtPred: round3(holtP),
      errorPct: round2(((pred - actual) / actual) * 100),
    });
  }

  const meanActual = actualVal.reduce((a, b) => a + b, 0) / actualVal.length;
  const ssTot = actualVal.reduce((acc, v) => acc + (v - meanActual) ** 2, 0);
  const r2 = ssTot > 1e-9 ? Math.max(-1, 1 - sqErrSum / ssTot) : 0;

  const meanRes = logResiduals.reduce((a, b) => a + b, 0) / logResiduals.length;
  const varRes =
    logResiduals.reduce((acc, r) => acc + (r - meanRes) ** 2, 0) / Math.max(1, logResiduals.length - 1);
  const stepResidualStd = Math.max(0.005, Math.min(0.04, Math.sqrt(varRes)));

  // 5. Fit final models on ALL available weeks
  const fullRidge = fitRidge(XAll, yAll, bestLambda);
  const fullHolt = holtDampedStep(prices, bestHolt.alpha, bestHolt.beta, bestHolt.phi);

  // 6. Feature Attribution & Empirical Driver Ranking ("O que mais e menos influencia")
  const groupScores = new Map<string, { label: string; score: number; corrs: number[]; recentEffect: number }>();
  const latestFeat = XAll[XAll.length - 1];

  for (let j = 0; j < FEATURE_SPECS.length; j++) {
    const spec = FEATURE_SPECS[j];
    const colVals = XAll.map((r) => r[j]);
    const corr = pearsonCorr(colVals, yAll);
    const stdCoef = Math.abs(fullRidge.weights[j]);
    const zLatest =
      fullRidge.stds[j] > 1e-9 ? (latestFeat[j] - fullRidge.means[j]) / fullRidge.stds[j] : 0;
    const recentEffect = fullRidge.weights[j] * zLatest;

    // Combine learned Ridge standardized importance + empirical correlation magnitude
    const combined = stdCoef * 65 + Math.abs(corr) * 0.35;
    const cur = groupScores.get(spec.group);
    if (!cur) {
      groupScores.set(spec.group, {
        label: spec.label,
        score: combined,
        corrs: [corr],
        recentEffect,
      });
    } else {
      cur.score += combined;
      cur.corrs.push(corr);
      cur.recentEffect += recentEffect;
    }
  }

  const totalScore = Math.max(
    1e-6,
    [...groupScores.values()].reduce((acc, g) => acc + g.score, 0)
  );

  const featureImportance = [...groupScores.entries()]
    .map(([key, g]) => {
      // Pick strongest correlation in the group by absolute magnitude
      let strongestCorr = 0;
      for (const c of g.corrs) {
        if (Math.abs(c) > Math.abs(strongestCorr)) strongestCorr = c;
      }
      const direction: 'alta' | 'queda' | 'estavel' =
        g.recentEffect > 0.0005 ? 'alta' : g.recentEffect < -0.0005 ? 'queda' : 'estavel';
      return {
        key,
        label: g.label,
        description: GROUP_DESCRIPTIONS[key] ?? '',
        weightPct: round2((g.score / totalScore) * 100),
        correlation: round2(strongestCorr),
        direction,
        rank: 0,
      };
    })
    .sort((a, b) => b.weightPct - a.weightPct)
    .map((item, idx) => ({ ...item, rank: idx + 1 }));

  // Estimate realistic cumulative pass-through elasticity of Brent in R$ to pump diesel
  // Physical Brazilian refinery parity floor is ~0.35 (diesel crude realization share), blended with empirical lag sum
  const empiricalLagSum =
    (fullRidge.weights[2] / Math.max(0.01, fullRidge.stds[2]) +
      fullRidge.weights[3] / Math.max(0.01, fullRidge.stds[3]) +
      fullRidge.weights[4] / Math.max(0.01, fullRidge.stds[4])) *
    0.04;
  const empiricalBrentPassThrough = Math.max(0.32, Math.min(0.58, 0.42 + empiricalLagSum * 0.15));

  const artifact: BaseModelArtifact = {
    series,
    bestLambda,
    bestHolt,
    ridgeWeight: bestW,
    fullRidge,
    fullHoltState: { level: fullHolt.level, trend: fullHolt.trend },
    stepResidualStd,
    metrics: {
      mape: round2((apeSum / valCount) * 100),
      rmse: round3(Math.sqrt(sqErrSum / valCount)),
      mae: round3(absErrSum / valCount),
      r2: round2(r2),
      directionalAccuracy: dirTotal > 0 ? round2((dirHits / dirTotal) * 100) : 50,
      backtestWeeks: valCount,
      trainingWeeks: series.length,
      ridgeWeightPct: Math.round(bestW * 100),
      holtWeightPct: Math.round((1 - bestW) * 100),
    },
    backtestPoints,
    featureImportance,
    empiricalBrentPassThrough,
  };

  if (forecastBaseCache.size > 80) forecastBaseCache.clear();
  forecastBaseCache.set(cacheKey, { syncKey, value: artifact });
  return artifact;
}

function projectPath(
  artifact: BaseModelArtifact,
  horizon: number,
  scenario: { usdTarget?: number; brentTarget?: number; shockPct?: number }
): {
  week: string;
  label: string;
  predicted: number;
  low80: number;
  high80: number;
  low95: number;
  high95: number;
}[] {
  const { series, fullRidge, fullHoltState, bestHolt, ridgeWeight, stepResidualStd, empiricalBrentPassThrough } =
    artifact;

  const prices = series.map((s) => s.price);
  const brentBrl = series.map((s) => s.brentBrlLiter);
  const usds = series.map((s) => s.usd);
  const ipcas = series.map((s) => s.ipcaMom);
  const woys = series.map((s) => s.weekOfYear);

  const lastObs = series[series.length - 1];
  const latestMacro = getLatestMacroSnapshot();
  const baseUsd = latestMacro.usd?.value ?? lastObs.usd;
  const baseBrent = latestMacro.brent?.value ?? lastObs.brentUsd;
  const baseBrentBrl = (baseBrent * baseUsd) / BARREL_LITERS;

  const targetUsd =
    typeof scenario.usdTarget === 'number' && Number.isFinite(scenario.usdTarget) && scenario.usdTarget > 2
      ? scenario.usdTarget
      : baseUsd;
  const targetBrent =
    typeof scenario.brentTarget === 'number' && Number.isFinite(scenario.brentTarget) && scenario.brentTarget > 20
      ? scenario.brentTarget
      : baseBrent;
  const shockPct =
    typeof scenario.shockPct === 'number' && Number.isFinite(scenario.shockPct)
      ? Math.max(-25, Math.min(25, scenario.shockPct))
      : 0;

  const targetBrentBrl = (targetBrent * targetUsd) / BARREL_LITERS;
  const macroDeltaLog = Math.log(targetBrentBrl / baseBrentBrl);

  // Cumulative pass-through curves (weeks 1..4 -> permanently retained at 100% thereafter)
  const macroCumPass = [0.24, 0.56, 0.82, 1.0];
  const shockCumPass = [0.40, 0.78, 1.0];

  const out: {
    week: string;
    label: string;
    predicted: number;
    low80: number;
    high80: number;
    low95: number;
    high95: number;
  }[] = [];

  for (let h = 1; h <= horizon; h++) {
    const nextWeek = addDays(lastObs.week, h * 7);
    const nextWoy = weekOfYear(nextWeek);

    // 1. Pure Base Ensemble step (spot macro held at current market levels)
    const t = prices.length;
    prices.push(prices[t - 1]);
    brentBrl.push(baseBrentBrl);
    usds.push(baseUsd);
    ipcas.push(ipcas[t - 1]);
    woys.push(nextWoy);

    const feat = buildFeatureVector(prices, brentBrl, usds, ipcas, woys, t);
    const ridgeRet = predictRidge(fullRidge, feat);
    const ridgePrice = prices[t - 1] * Math.exp(ridgeRet);
    const holtPrice = holtMultiStep(fullHoltState.level, fullHoltState.trend, bestHolt.phi, h);
    const basePrice = ridgeWeight * ridgePrice + (1 - ridgeWeight) * holtPrice;
    prices[t] = basePrice;

    // 2. Apply coherent cumulative scenario impulse (retained across entire horizon without artificial decay)
    const macroFactor =
      Math.abs(macroDeltaLog) > 0.0005
        ? Math.exp(macroDeltaLog * empiricalBrentPassThrough * macroCumPass[Math.min(h - 1, macroCumPass.length - 1)])
        : 1;
    const shockFactor =
      Math.abs(shockPct) > 0.01
        ? 1 + (shockPct / 100) * shockCumPass[Math.min(h - 1, shockCumPass.length - 1)]
        : 1;

    const finalPrice = basePrice * macroFactor * shockFactor;

    // Empirical multi-step confidence cone growing with sqrt(h)
    const sigmaH = stepResidualStd * Math.sqrt(h) * (1 + 0.04 * (h - 1));
    out.push({
      week: nextWeek,
      label: shortWeekLabel(nextWeek),
      predicted: round3(finalPrice),
      low80: round3(finalPrice * Math.exp(-1.2816 * sigmaH)),
      high80: round3(finalPrice * Math.exp(1.2816 * sigmaH)),
      low95: round3(finalPrice * Math.exp(-1.96 * sigmaH)),
      high95: round3(finalPrice * Math.exp(1.96 * sigmaH)),
    });
  }

  return out;
}

function computeFactorTimeline(artifact: BaseModelArtifact) {
  const { series, fullRidge } = artifact;
  const prices = series.map((s) => s.price);
  const brentBrl = series.map((s) => s.brentBrlLiter);
  const usds = series.map((s) => s.usd);
  const ipcas = series.map((s) => s.ipcaMom);
  const woys = series.map((s) => s.weekOfYear);

  const out: {
    week: string;
    label: string;
    actual: number;
    brentBrl: number;
    usd: number;
    parityGapPct: number;
    momentumPct: number;
    ipcaMom: number;
    seasonPct: number;
    // Weekly ML centavo contributions (R$/L pushed UP or DOWN by each driver)
    contribBrent: number;
    contribMomentum: number;
    contribParity: number;
    contribSeason: number;
    contribIpca: number;
    contribUsd: number;
  }[] = [];

  for (let t = 4; t < series.length; t++) {
    const feat = buildFeatureVector(prices, brentBrl, usds, ipcas, woys, t);
    const prevP = prices[t - 1];

    const groupContrib: Record<string, number> = {
      brent_brl: 0,
      momentum: 0,
      parity: 0,
      season: 0,
      ipca: 0,
      usd: 0,
    };

    for (let j = 0; j < FEATURE_SPECS.length; j++) {
      const z =
        fullRidge.stds[j] === 1 && Math.abs(feat[j] - fullRidge.means[j]) < 1e-9
          ? 0
          : (feat[j] - fullRidge.means[j]) / fullRidge.stds[j];
      const deltaLog = fullRidge.weights[j] * z;
      const spec = FEATURE_SPECS[j];
      groupContrib[spec.group] = (groupContrib[spec.group] ?? 0) + prevP * deltaLog;
    }

    const seasonWave =
      (fullRidge.weights[8] * ((feat[8] - fullRidge.means[8]) / fullRidge.stds[8]) +
        fullRidge.weights[9] * ((feat[9] - fullRidge.means[9]) / fullRidge.stds[9])) *
      100;

    out.push({
      week: series[t].week,
      label: series[t].label,
      actual: round3(series[t].price),
      brentBrl: round3(series[t].brentBrlLiter),
      usd: round3(series[t].usd),
      parityGapPct: round2(feat[6] * 100),
      momentumPct: round2(((prices[t - 1] - prices[Math.max(0, t - 3)]) / prices[Math.max(0, t - 3)]) * 100),
      ipcaMom: round2(series[t].ipcaMom),
      seasonPct: round2(seasonWave),
      contribBrent: round3(groupContrib.brent_brl),
      contribMomentum: round3(groupContrib.momentum),
      contribParity: round3(groupContrib.parity),
      contribSeason: round3(groupContrib.season),
      contribIpca: round3(groupContrib.ipca),
      contribUsd: round3(groupContrib.usd),
    });
  }

  return out;
}

function computeEventsInfluence(latestWeek: string, baseEndPrice: number) {
  const cutoffPast = addDays(latestWeek, -35);
  const cutoffNews = addDays(latestWeek, -21);

  const recentCustom = db
    .prepare(`
      SELECT id, event_date AS eventDate, title, driver, sentiment, impact_pct AS impactPct, url, notes
      FROM custom_events
      WHERE country = 'BR' AND event_date >= ?
      ORDER BY event_date DESC
    `)
    .all(cutoffPast) as {
      id: number;
      eventDate: string;
      title: string;
      driver: string;
      sentiment: 'alta' | 'queda' | 'neutro';
      impactPct: number | null;
      url: string | null;
      notes: string | null;
    }[];

  const recentNews = db
    .prepare(`
      SELECT id, title, source, url, published_at AS publishedAt, driver, sentiment, relevance
      FROM news_events
      WHERE country = 'BR' AND published_at >= ?
      ORDER BY published_at DESC, relevance DESC
      LIMIT 60
    `)
    .all(cutoffNews) as {
      id: number;
      title: string;
      source: string;
      url: string;
      publishedAt: string;
      driver: string;
      sentiment: 'alta' | 'queda' | 'neutro';
      relevance: number;
    }[];

  let customPulsePct = 0;
  const activeEvents: {
    id: string;
    date: string;
    title: string;
    driver: string;
    sentiment: 'alta' | 'queda' | 'neutro';
    source: string;
    url: string | null;
    isCustom: boolean;
    contributionPct: number;
  }[] = [];

  for (const ce of recentCustom) {
    let pct = 0;
    if (ce.impactPct !== null && Number.isFinite(ce.impactPct)) {
      pct = ce.impactPct;
    } else if (ce.sentiment === 'alta') {
      pct = 0.5;
    } else if (ce.sentiment === 'queda') {
      pct = -0.5;
    }
    customPulsePct += pct;
    activeEvents.push({
      id: `custom-${ce.id}`,
      date: ce.eventDate,
      title: ce.title,
      driver: ce.driver,
      sentiment: ce.sentiment,
      source: ce.url ? 'Notícia fixada' : 'Anotação registrada',
      url: ce.url,
      isCustom: true,
      contributionPct: round2(pct),
    });
  }

  // Recent news sentiment balance
  const altaNews = recentNews.filter((n) => n.sentiment === 'alta');
  const quedaNews = recentNews.filter((n) => n.sentiment === 'queda');
  const dirNewsCount = altaNews.length + quedaNews.length;
  const newsBalanceScore =
    recentNews.length > 0 ? Math.round(((altaNews.length - quedaNews.length) / recentNews.length) * 100) : 0;
  // Gentle bounded news pulse (-1.2% .. +1.2%)
  const newsPulsePct =
    dirNewsCount >= 3 ? round2(Math.max(-1.2, Math.min(1.2, newsBalanceScore * 0.015))) : 0;

  // Include top 4 recent directional Brazilian/global oil headlines as visible drivers
  const topRecentNews = recentNews
    .filter((n) => n.sentiment !== 'neutro' && classifyNewsTitle(n.title).relevance >= 65)
    .slice(0, 4);

  for (const n of topRecentNews) {
    const perNewsShare =
      topRecentNews.length > 0
        ? round2((n.sentiment === 'alta' ? 1 : -1) * (Math.abs(newsPulsePct) / topRecentNews.length || 0.1))
        : 0;
    activeEvents.push({
      id: `news-${n.id}`,
      date: n.publishedAt,
      title: n.title,
      driver: n.driver,
      sentiment: n.sentiment,
      source: n.source,
      url: n.url,
      isCustom: false,
      contributionPct: perNewsShare,
    });
  }

  const totalPulsePct = round2(Math.max(-10, Math.min(12, customPulsePct + newsPulsePct)));
  const totalPulseAbs = round3(baseEndPrice * (totalPulsePct / 100));

  return {
    totalPulsePct,
    totalPulseAbs,
    newsBalanceScore,
    newsPulsePct: round2(newsPulsePct),
    customPulsePct: round2(customPulsePct),
    recentNewsCount: recentNews.length,
    customEventsCount: recentCustom.length,
    activeEvents,
  };
}

export function getForecastAnalysis(req: ForecastRequest) {
  const horizon = req.horizon === 4 || req.horizon === 12 ? req.horizon : 8;
  const scope = getScopeDescriptor({
    product: req.product,
    period: 'last_week',
    regionId: req.regionId,
    stateId: req.stateId,
  });

  const artifact = trainAndValidateBase(req);
  const macroSnapshot = getLatestMacroSnapshot();

  if (!artifact) {
    return {
      ready: false,
      scope,
      horizon,
      macroSnapshot,
      message: 'Histórico insuficiente para treinar o modelo preditivo neste recorte.',
    };
  }

  const latestObs = artifact.series[artifact.series.length - 1];
  const baseForecast = projectPath(artifact, horizon, {});
  const endBase = baseForecast[baseForecast.length - 1];

  const eventsInfluence = computeEventsInfluence(latestObs.week, endBase.predicted);
  const applyEventsPulse = Boolean(req.applyEventsPulse);
  const combinedShockPct = (req.shockPct ?? 0) + (applyEventsPulse ? eventsInfluence.totalPulsePct : 0);

  const hasScenarioOverride =
    req.usdTarget !== undefined ||
    req.brentTarget !== undefined ||
    (req.shockPct !== undefined && req.shockPct !== 0) ||
    (applyEventsPulse && Math.abs(eventsInfluence.totalPulsePct) > 0.01);

  const activeForecast = hasScenarioOverride
    ? projectPath(artifact, horizon, {
        usdTarget: req.usdTarget,
        brentTarget: req.brentTarget,
        shockPct: combinedShockPct,
      })
    : baseForecast;

  const endActive = activeForecast[activeForecast.length - 1];

  const expectedDeltaAbs = round3(endActive.predicted - latestObs.price);
  const expectedDeltaPct = round2(((endActive.predicted - latestObs.price) / latestObs.price) * 100);
  const baseDeltaPct = round2(((endBase.predicted - latestObs.price) / latestObs.price) * 100);

  const trendLabel: 'alta' | 'queda' | 'estavel' =
    expectedDeltaPct >= 0.4 ? 'alta' : expectedDeltaPct <= -0.4 ? 'queda' : 'estavel';

  // Map backtest predictions by week for easy overlay in the historical chart
  const backtestByWeek = new Map(artifact.backtestPoints.map((b) => [b.week, b]));

  const history = artifact.series.map((s) => {
    const bt = backtestByWeek.get(s.week);
    return {
      week: s.week,
      label: s.label,
      actual: round3(s.price),
      minPrice: round3(s.minPrice),
      maxPrice: round3(s.maxPrice),
      samples: s.samples,
      usd: round3(s.usd),
      brentUsd: round2(s.brentUsd),
      brentBrlLiter: round3(s.brentBrlLiter),
      backtestPred: bt ? bt.predicted : null,
    };
  });

  const forecast = activeForecast.map((pt, idx) => ({
    ...pt,
    basePredicted: baseForecast[idx].predicted,
  }));

  const factorTimeline = computeFactorTimeline(artifact);

  return {
    ready: true,
    scope,
    horizon,
    hasScenarioOverride,
    applyEventsPulse,
    eventsInfluence: {
      ...eventsInfluence,
      applied: applyEventsPulse,
      eventAdjustedEndPrice: round3(endBase.predicted * (1 + eventsInfluence.totalPulsePct / 100)),
    },
    scenarioInputs: {
      baseUsd: round3(macroSnapshot.usd?.value ?? latestObs.usd),
      baseBrent: round2(macroSnapshot.brent?.value ?? latestObs.brentUsd),
      usdTarget: round3(req.usdTarget ?? macroSnapshot.usd?.value ?? latestObs.usd),
      brentTarget: round2(req.brentTarget ?? macroSnapshot.brent?.value ?? latestObs.brentUsd),
      shockPct: round2(req.shockPct ?? 0),
    },
    macroSnapshot,
    headline: {
      currentPrice: round3(latestObs.price),
      currentWeek: latestObs.week,
      projectedPrice: endActive.predicted,
      projectedWeek: endActive.week,
      projectedLow80: endActive.low80,
      projectedHigh80: endActive.high80,
      projectedLow95: endActive.low95,
      projectedHigh95: endActive.high95,
      expectedDeltaAbs,
      expectedDeltaPct,
      baseProjectedPrice: endBase.predicted,
      baseDeltaPct,
      scenarioDiffAbs: round3(endActive.predicted - endBase.predicted),
      trendLabel,
    },
    model: {
      name: 'Ensemble ML (Ridge Multivariado com Lags + Holt-Winters Amortecido)',
      bestLambda: artifact.bestLambda,
      holtParams: artifact.bestHolt,
      metrics: artifact.metrics,
      featureImportance: artifact.featureImportance,
    },
    history,
    forecast,
    factorTimeline,
  };
}
