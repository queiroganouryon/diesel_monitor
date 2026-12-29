import { getMeta } from '../db.js';
import { getScopeDescriptor, type ProductFilter } from './analytics.js';
import {
  addDays,
  buildFeatureVector,
  buildWeeklySeries,
  fitRidge,
  holtDampedStep,
  holtMultiStep,
  predictRidge,
  round2,
  round3,
  shortWeekLabel,
  weekOfYear,
} from './forecast.js';
import { getLatestMacroSnapshot } from './macroSync.js';

const BARREL_LITERS = 158.9873;

export interface ArenaRequest {
  product: ProductFilter;
  regionId?: number;
  stateId?: number;
  horizon?: number; // 4 | 8 | 12
}

interface StandardizedData {
  XStd: number[][];
  means: number[];
  stds: number[];
}

function standardizeFit(X: number[][]): StandardizedData {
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
  const XStd = X.map((row) =>
    row.map((v, j) => (stds[j] === 1 && Math.abs(v - means[j]) < 1e-9 ? 0 : (v - means[j]) / stds[j]))
  );
  return { XStd, means, stds };
}

function standardizeRow(row: number[], means: number[], stds: number[]): number[] {
  return row.map((v, j) => (stds[j] === 1 && Math.abs(v - means[j]) < 1e-9 ? 0 : (v - means[j]) / stds[j]));
}

function clampRet(r: number): number {
  return Math.max(-0.06, Math.min(0.06, r));
}

// =========================================================================
// Model A: Lasso / Elastic Net via Coordinate Descent
// =========================================================================
interface LinearCdModel {
  intercept: number;
  weights: number[];
  means: number[];
  stds: number[];
}

function softThreshold(z: number, gamma: number): number {
  if (z > gamma) return z - gamma;
  if (z < -gamma) return z + gamma;
  return 0;
}

function fitElasticNet(
  X: number[][],
  y: number[],
  alpha: number,
  l1Ratio: number,
  maxIter = 80
): LinearCdModel {
  const { XStd, means, stds } = standardizeFit(X);
  const n = XStd.length;
  const p = XStd[0].length;
  const yMean = y.reduce((a, b) => a + b, 0) / n;
  const yCentered = y.map((v) => v - yMean);

  const w = new Array<number>(p).fill(0);
  const pred = new Array<number>(n).fill(0);

  const colNormSq = new Array<number>(p).fill(0);
  for (let j = 0; j < p; j++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += XStd[i][j] * XStd[i][j];
    colNormSq[j] = s;
  }

  const l1 = alpha * l1Ratio * n;
  const l2 = alpha * (1 - l1Ratio) * n;

  for (let iter = 0; iter < maxIter; iter++) {
    let maxChange = 0;
    for (let j = 0; j < p; j++) {
      if (colNormSq[j] < 1e-9) continue;
      const oldW = w[j];
      let rho = 0;
      for (let i = 0; i < n; i++) {
        const resWithoutJ = yCentered[i] - (pred[i] - oldW * XStd[i][j]);
        rho += XStd[i][j] * resWithoutJ;
      }
      const newW = softThreshold(rho, l1) / (colNormSq[j] + l2);
      const diff = newW - oldW;
      if (Math.abs(diff) > 1e-10) {
        w[j] = newW;
        for (let i = 0; i < n; i++) pred[i] += diff * XStd[i][j];
        if (Math.abs(diff) > maxChange) maxChange = Math.abs(diff);
      }
    }
    if (maxChange < 1e-6) break;
  }

  return { intercept: yMean, weights: w, means, stds };
}

function predictLinearCd(m: LinearCdModel, feat: number[]): number {
  const z = standardizeRow(feat, m.means, m.stds);
  let y = m.intercept;
  for (let j = 0; j < m.weights.length; j++) y += m.weights[j] * z[j];
  return clampRet(y);
}

// =========================================================================
// Model B: Gradient Boosted Regression Trees (Depth-2 CART Stumps)
// =========================================================================
interface TreeNode {
  leaf: boolean;
  value: number;
  featureIdx?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

function fitTree(X: number[][], y: number[], indices: number[], depth: number, minLeaf = 5): TreeNode {
  const n = indices.length;
  let sum = 0;
  for (const idx of indices) sum += y[idx];
  const mean = n > 0 ? sum / n : 0;

  if (depth <= 0 || n < minLeaf * 2) {
    return { leaf: true, value: mean };
  }

  const p = X[0].length;
  let bestGain = 1e-10;
  let bestFeature = -1;
  let bestThreshold = 0;
  let bestLeft: number[] = [];
  let bestRight: number[] = [];

  const totalVar = indices.reduce((acc, idx) => acc + (y[idx] - mean) ** 2, 0);

  for (let f = 0; f < p; f++) {
    const sorted = [...indices].sort((a, b) => X[a][f] - X[b][f]);
    // Evaluate up to 10 quantile thresholds per feature for speed & regularization
    const step = Math.max(1, Math.floor(sorted.length / 10));
    for (let pos = minLeaf; pos <= sorted.length - minLeaf; pos += step) {
      const vLeft = X[sorted[pos - 1]][f];
      const vRight = X[sorted[pos]][f];
      if (Math.abs(vRight - vLeft) < 1e-9) continue;
      const thr = (vLeft + vRight) / 2;

      let sL = 0;
      let cL = 0;
      let sR = 0;
      let cR = 0;
      for (const idx of indices) {
        if (X[idx][f] <= thr) {
          sL += y[idx];
          cL++;
        } else {
          sR += y[idx];
          cR++;
        }
      }
      if (cL < minLeaf || cR < minLeaf) continue;
      const mL = sL / cL;
      const mR = sR / cR;

      let sse = 0;
      for (const idx of indices) {
        const diff = X[idx][f] <= thr ? y[idx] - mL : y[idx] - mR;
        sse += diff * diff;
      }
      const gain = totalVar - sse;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = f;
        bestThreshold = thr;
      }
    }
  }

  if (bestFeature === -1) {
    return { leaf: true, value: mean };
  }

  for (const idx of indices) {
    if (X[idx][bestFeature] <= bestThreshold) bestLeft.push(idx);
    else bestRight.push(idx);
  }

  return {
    leaf: false,
    value: mean,
    featureIdx: bestFeature,
    threshold: bestThreshold,
    left: fitTree(X, y, bestLeft, depth - 1, minLeaf),
    right: fitTree(X, y, bestRight, depth - 1, minLeaf),
  };
}

function predictTree(node: TreeNode, x: number[]): number {
  let cur = node;
  while (!cur.leaf && cur.featureIdx !== undefined && cur.threshold !== undefined) {
    cur = x[cur.featureIdx] <= cur.threshold ? cur.left! : cur.right!;
  }
  return cur.value;
}

interface GbrtModel {
  baseValue: number;
  lr: number;
  trees: TreeNode[];
}

function fitGbrt(X: number[][], y: number[], nTrees = 26, lr = 0.08, maxDepth = 2): GbrtModel {
  const n = X.length;
  const baseValue = y.reduce((a, b) => a + b, 0) / n;
  const preds = new Array<number>(n).fill(baseValue);
  const allIdx = Array.from({ length: n }, (_, i) => i);
  const trees: TreeNode[] = [];

  for (let m = 0; m < nTrees; m++) {
    const residuals = y.map((yi, i) => yi - preds[i]);
    const tree = fitTree(X, residuals, allIdx, maxDepth, 6);
    trees.push(tree);
    for (let i = 0; i < n; i++) {
      preds[i] += lr * predictTree(tree, X[i]);
    }
  }

  return { baseValue, lr, trees };
}

function predictGbrt(model: GbrtModel, feat: number[]): number {
  let y = model.baseValue;
  for (const tree of model.trees) {
    y += model.lr * predictTree(tree, feat);
  }
  return clampRet(y);
}

// =========================================================================
// Model C: Distance-Weighted k-NN of Analogous Macro Weeks
// =========================================================================
interface KnnModel {
  XStd: number[][];
  y: number[];
  means: number[];
  stds: number[];
  k: number;
}

function fitKnn(X: number[][], y: number[], k = 9): KnnModel {
  const { XStd, means, stds } = standardizeFit(X);
  return { XStd, y, means, stds, k: Math.min(k, Math.max(3, Math.floor(X.length / 4))) };
}

function predictKnn(model: KnnModel, feat: number[]): number {
  const z = standardizeRow(feat, model.means, model.stds);
  // Upweight Brent R$, Parity Gap, and Momentum slightly in Euclidean distance
  const fWeights = [1.4, 0.8, 1.5, 1.2, 0.9, 0.8, 1.3, 0.6, 0.5, 0.5];
  const dists = model.XStd.map((row, idx) => {
    let d2 = 0;
    for (let j = 0; j < z.length; j++) {
      const diff = row[j] - z[j];
      d2 += (fWeights[j] ?? 1) * diff * diff;
    }
    return { dist: Math.sqrt(d2), y: model.y[idx] };
  });
  dists.sort((a, b) => a.dist - b.dist);
  const top = dists.slice(0, model.k);
  let wSum = 0;
  let ySum = 0;
  for (const item of top) {
    const w = 1 / (item.dist + 0.35);
    wSum += w;
    ySum += w * item.y;
  }
  return clampRet(wSum > 0 ? ySum / wSum : 0);
}

// =========================================================================
// Model D: Classic AR(4) + Fourier Seasonality (Univariate Econometric)
// =========================================================================
function buildArFeatures(prices: number[], woys: number[], t: number): number[] {
  const r1 = Math.log(prices[t - 1] / prices[t - 2]);
  const r2 = Math.log(prices[t - 2] / prices[t - 3]);
  const r3 = Math.log(prices[t - 3] / prices[t - 4]);
  const r4 = t >= 5 ? Math.log(prices[t - 4] / prices[t - 5]) : r3;
  const angle = (2 * Math.PI * woys[t]) / 52;
  return [r1, r2, r3, r4, Math.sin(angle), Math.cos(angle)];
}

// =========================================================================
// Arena Evaluation & Orchestrator
// =========================================================================
interface ModelMeta {
  id: string;
  name: string;
  shortName: string;
  family: string;
  usesMacro: boolean;
  isCurrent: boolean;
  isBaseline: boolean;
  color: string;
  pros: string;
  cons: string;
  summary: string;
}

const MODEL_CATALOG: Record<string, ModelMeta> = {
  ensemble_atual: {
    id: 'ensemble_atual',
    name: 'Ensemble Atual (Ridge + Holt-Winters)',
    shortName: 'Ensemble Atual',
    family: 'Híbrido (ML + Estatístico)',
    usesMacro: true,
    isCurrent: true,
    isBaseline: false,
    color: '#059669',
    pros: 'Combina sinais macro (Brent/Dólar) com a variação recente na bomba; estável e explicável',
    cons: 'Requer manutenção das séries macro (já automatizada)',
    summary: 'Modelo ativo na aba KPIs & Previsão — balanceia precisão de nível e reação a choques externos.',
  },
  ridge_macro: {
    id: 'ridge_macro',
    name: 'Ridge Multivariado (L2 Macro + Lags)',
    shortName: 'Ridge Macro',
    family: 'ML Linear Regularizado',
    usesMacro: true,
    isCurrent: false,
    isBaseline: false,
    color: '#2563EB',
    pros: 'Alta interpretabilidade dos coeficientes; captura repasse do Brent em R$ com lags',
    cons: 'Assume relação linear entre variações macro e bomba',
    summary: 'Regressão L2 pura usando lags de Brent em R$, Dólar, gap de paridade, IPCA e safra.',
  },
  elastic_net: {
    id: 'elastic_net',
    name: 'Elastic Net (L1 + L2 Híbrido)',
    shortName: 'Elastic Net',
    family: 'ML Regularizado Híbrido',
    usesMacro: true,
    isCurrent: false,
    isBaseline: false,
    color: '#0891B2',
    pros: 'Seleciona variáveis relevantes sem descartar pares correlacionados (Brent + Dólar)',
    cons: 'Pode encolher demais sinais fracos em janelas curtas',
    summary: 'Combina penalidade L1 (esparsidade) e L2 (estabilidade) via Coordinate Descent.',
  },
  lasso_sparse: {
    id: 'lasso_sparse',
    name: 'Lasso L1 (Seleção Esparsa)',
    shortName: 'Lasso L1',
    family: 'ML Esparso',
    usesMacro: true,
    isCurrent: false,
    isBaseline: false,
    color: '#7C3AED',
    pros: 'Zera automaticamente variáveis redundantes, reduzindo ruído',
    cons: 'Tende a ficar conservador quando múltiplas variáveis carregam sinal dividido',
    summary: 'Regressão L1 pura que mantém apenas os drivers mais fortes no período.',
  },
  gbrt_boosted: {
    id: 'gbrt_boosted',
    name: 'Gradient Boosting Trees (GBRT)',
    shortName: 'Gradient Boosting',
    family: 'ML Não-Linear (Árvores)',
    usesMacro: true,
    isCurrent: false,
    isBaseline: false,
    color: '#D97706',
    pros: 'Captura interações não-lineares (ex.: Brent disparando junto com gap alto)',
    cons: 'Mais sensível a ruído em séries semanais de ~100 pontos; extrapola pior tendências extremas',
    summary: 'Boosting sequencial de 26 árvores de decisão (profundidade 2) sobre os retornos semanais.',
  },
  knn_analogues: {
    id: 'knn_analogues',
    name: 'k-NN Semanas Análogas',
    shortName: 'k-NN Análogos',
    family: 'ML Não-Paramétrico',
    usesMacro: true,
    isCurrent: false,
    isBaseline: false,
    color: '#EC4899',
    pros: 'Não assume fórmula fixa; busca semanas históricas com cenário macro semelhante',
    cons: 'Sofre quando o mercado entra em regime inédito sem análogo próximo no histórico',
    summary: 'Média ponderada por distância das 9 semanas mais parecidas dos últimos 24 meses.',
  },
  holt_damped: {
    id: 'holt_damped',
    name: 'Holt-Winters Tendência Amortecida',
    shortName: 'Holt-Winters',
    family: 'Estatístico Univariado',
    usesMacro: false,
    isCurrent: false,
    isBaseline: false,
    color: '#EA580C',
    pros: 'Simples, robusto e suave; não depende de nenhuma fonte externa',
    cons: 'Cego a choques súbitos de Petróleo Brent ou Dólar antes de chegarem na bomba',
    summary: 'Suavização exponencial dupla com fator de amortecimento otimizado fora da amostra.',
  },
  ar_seasonal: {
    id: 'ar_seasonal',
    name: 'AR(4) + Sazonalidade Fourier',
    shortName: 'AR(4) Sazonal',
    family: 'Econométrico Univariado',
    usesMacro: false,
    isCurrent: false,
    isBaseline: false,
    color: '#4F46E5',
    pros: 'Clássico econométrico; captura ciclos de safra e autocorrelação pura do diesel',
    cons: 'Ignora câmbio e petróleo internacional',
    summary: 'Modelo autorregressivo de 4 defasagens combinado com ondas sazonais de 52 semanas.',
  },
  naive_rw: {
    id: 'naive_rw',
    name: 'Baseline Ingênuo (Random Walk)',
    shortName: 'Baseline (Naive)',
    family: 'Referência Mínima',
    usesMacro: false,
    isCurrent: false,
    isBaseline: true,
    color: '#64748B',
    pros: 'Referência padrão de mercado: assume que a próxima semana repete o preço atual',
    cons: 'Não prevê tendência nem repasse; serve como régua para provar valor real do ML',
    summary: 'Qualquer modelo consistente precisa superar este baseline em RMSE/MAPE e direção.',
  },
};

function computeMetrics(actuals: number[], prevs: number[], preds: number[]) {
  const n = actuals.length;
  let absSum = 0;
  let sqSum = 0;
  let apeSum = 0;
  let maxAbsErr = 0;
  let dirHits = 0;
  let dirTotal = 0;

  for (let i = 0; i < n; i++) {
    const err = actuals[i] - preds[i];
    const absErr = Math.abs(err);
    absSum += absErr;
    sqSum += err * err;
    apeSum += absErr / actuals[i];
    if (absErr > maxAbsErr) maxAbsErr = absErr;

    const actDir = actuals[i] - prevs[i];
    const predDir = preds[i] - prevs[i];
    if (Math.abs(actDir) > 0.002) {
      dirTotal++;
      if (Math.abs(predDir) > 1e-6 && actDir * predDir > 0) dirHits++;
    }
  }

  const meanA = actuals.reduce((a, b) => a + b, 0) / n;
  const ssTot = actuals.reduce((acc, v) => acc + (v - meanA) ** 2, 0);
  const rmse = Math.sqrt(sqSum / n);
  const r2 = ssTot > 1e-9 ? Math.max(-1, 1 - sqSum / ssTot) : 0;

  return {
    mape: round2((apeSum / n) * 100),
    rmse: round3(rmse),
    mae: round3(absSum / n),
    maxError: round3(maxAbsErr),
    r2: round2(r2),
    directionalAccuracy: dirTotal > 0 ? round2((dirHits / dirTotal) * 100) : 50,
    rawRmse: rmse,
  };
}

const arenaCache = new Map<string, { syncKey: string; value: unknown }>();

export function getModelArenaBenchmark(req: ArenaRequest) {
  const horizon = req.horizon === 4 || req.horizon === 12 ? req.horizon : 8;
  const syncKey = `${getMeta('last_sync_at') ?? 'init'}:${getMeta('last_macro_sync_at') ?? 'init'}`;
  const cacheKey = `${req.product}:${req.regionId ?? ''}:${req.stateId ?? ''}:${horizon}`;
  const hit = arenaCache.get(cacheKey);
  if (hit && hit.syncKey === syncKey) {
    return hit.value;
  }

  const scope = getScopeDescriptor({
    product: req.product,
    period: 'last_week',
    regionId: req.regionId,
    stateId: req.stateId,
  });

  const series = buildWeeklySeries({
    product: req.product,
    regionId: req.regionId,
    stateId: req.stateId,
  });

  if (series.length < 22) {
    return {
      ready: false,
      scope,
      horizon,
      message: 'Histórico insuficiente para executar a bateria de modelos neste recorte.',
    };
  }

  const prices = series.map((s) => s.price);
  const brentBrl = series.map((s) => s.brentBrlLiter);
  const usds = series.map((s) => s.usd);
  const ipcas = series.map((s) => s.ipcaMom);
  const woys = series.map((s) => s.weekOfYear);

  const startIdx = 4;
  const XAll: number[][] = [];
  const XArAll: number[][] = [];
  const yAll: number[] = [];
  const idxMap: number[] = [];

  for (let t = startIdx; t < series.length; t++) {
    XAll.push(buildFeatureVector(prices, brentBrl, usds, ipcas, woys, t));
    XArAll.push(buildArFeatures(prices, woys, t));
    yAll.push(Math.log(prices[t] / prices[t - 1]));
    idxMap.push(t);
  }

  const totalSamples = XAll.length;
  const valCount = Math.min(22, Math.max(10, Math.floor(totalSamples * 0.25)));
  const trainMin = totalSamples - valCount;

  const actuals: number[] = [];
  const prevs: number[] = [];
  const valWeeks: { week: string; label: string; actual: number }[] = [];

  for (let i = 0; i < valCount; i++) {
    const t = idxMap[trainMin + i];
    actuals.push(prices[t]);
    prevs.push(prices[t - 1]);
    valWeeks.push({ week: series[t].week, label: series[t].label, actual: round3(prices[t]) });
  }

  // 1. Walk-forward Ridge (tune lambda identically to production forecast.ts)
  const lambdas = [1, 3, 8, 18, 35, 70];
  let bestLambda = 18;
  let bestRidgeSse = Infinity;
  let ridgeValPreds: number[] = [];
  for (const lam of lambdas) {
    let sse = 0;
    const preds: number[] = [];
    for (let k = trainMin; k < totalSamples; k++) {
      const m = fitRidge(XAll.slice(0, k), yAll.slice(0, k), lam);
      const t = idxMap[k];
      const p = prices[t - 1] * Math.exp(predictRidge(m, XAll[k]));
      preds.push(p);
      sse += (prices[t] - p) ** 2;
    }
    if (sse < bestRidgeSse) {
      bestRidgeSse = sse;
      bestLambda = lam;
      ridgeValPreds = preds;
    }
  }

  // 2. Walk-forward Holt-Winters Damped
  const alphas = [0.25, 0.45, 0.65];
  const betas = [0.05, 0.15, 0.28];
  const phis = [0.72, 0.85, 0.92];
  let bestHolt = { alpha: 0.45, beta: 0.15, phi: 0.85 };
  let bestHoltSse = Infinity;
  let holtValPreds: number[] = [];
  for (const alpha of alphas) {
    for (const beta of betas) {
      for (const phi of phis) {
        let sse = 0;
        const preds: number[] = [];
        for (let k = trainMin; k < totalSamples; k++) {
          const t = idxMap[k];
          const p = holtDampedStep(prices.slice(0, t), alpha, beta, phi).nextPred;
          preds.push(p);
          sse += (prices[t] - p) ** 2;
        }
        if (sse < bestHoltSse) {
          bestHoltSse = sse;
          bestHolt = { alpha, beta, phi };
          holtValPreds = preds;
        }
      }
    }
  }

  // 3. Ensemble Atual (exact blend weight as production)
  let bestW = 0.6;
  let bestEnsSse = Infinity;
  for (let step = 35; step <= 95; step += 5) {
    const w = step / 100;
    let sse = 0;
    for (let i = 0; i < valCount; i++) {
      const p = w * ridgeValPreds[i] + (1 - w) * holtValPreds[i];
      sse += (actuals[i] - p) ** 2;
    }
    if (sse < bestEnsSse) {
      bestEnsSse = sse;
      bestW = w;
    }
  }
  const ensembleValPreds = ridgeValPreds.map((rp, i) => bestW * rp + (1 - bestW) * holtValPreds[i]);

  // 4. Walk-forward Lasso L1
  const lassoAlphas = [0.0005, 0.0015, 0.003, 0.006];
  let bestLassoAlpha = 0.0015;
  let bestLassoSse = Infinity;
  let lassoValPreds: number[] = [];
  for (const a of lassoAlphas) {
    let sse = 0;
    const preds: number[] = [];
    for (let k = trainMin; k < totalSamples; k++) {
      const m = fitElasticNet(XAll.slice(0, k), yAll.slice(0, k), a, 1.0);
      const t = idxMap[k];
      const p = prices[t - 1] * Math.exp(predictLinearCd(m, XAll[k]));
      preds.push(p);
      sse += (prices[t] - p) ** 2;
    }
    if (sse < bestLassoSse) {
      bestLassoSse = sse;
      bestLassoAlpha = a;
      lassoValPreds = preds;
    }
  }

  // 5. Walk-forward Elastic Net (L1=0.45, L2=0.55)
  const enAlphas = [0.001, 0.003, 0.008, 0.02];
  let bestEnAlpha = 0.003;
  let bestEnSse = Infinity;
  let enValPreds: number[] = [];
  for (const a of enAlphas) {
    let sse = 0;
    const preds: number[] = [];
    for (let k = trainMin; k < totalSamples; k++) {
      const m = fitElasticNet(XAll.slice(0, k), yAll.slice(0, k), a, 0.45);
      const t = idxMap[k];
      const p = prices[t - 1] * Math.exp(predictLinearCd(m, XAll[k]));
      preds.push(p);
      sse += (prices[t] - p) ** 2;
    }
    if (sse < bestEnSse) {
      bestEnSse = sse;
      bestEnAlpha = a;
      enValPreds = preds;
    }
  }

  // 6. Walk-forward Gradient Boosted Trees (GBRT)
  const gbrtValPreds: number[] = [];
  for (let k = trainMin; k < totalSamples; k++) {
    const m = fitGbrt(XAll.slice(0, k), yAll.slice(0, k), 24, 0.08, 2);
    const t = idxMap[k];
    gbrtValPreds.push(prices[t - 1] * Math.exp(predictGbrt(m, XAll[k])));
  }

  // 7. Walk-forward k-NN Analogues
  const knnValPreds: number[] = [];
  for (let k = trainMin; k < totalSamples; k++) {
    const m = fitKnn(XAll.slice(0, k), yAll.slice(0, k), 9);
    const t = idxMap[k];
    knnValPreds.push(prices[t - 1] * Math.exp(predictKnn(m, XAll[k])));
  }

  // 8. Walk-forward AR(4) + Fourier Seasonality
  const arValPreds: number[] = [];
  for (let k = trainMin; k < totalSamples; k++) {
    const m = fitRidge(XArAll.slice(0, k), yAll.slice(0, k), 6);
    const t = idxMap[k];
    arValPreds.push(prices[t - 1] * Math.exp(predictRidge(m, XArAll[k])));
  }

  // 9. Baseline Naive Random Walk
  const naiveValPreds = prevs.slice();

  // =========================================================================
  // Fit all 9 models on FULL 109-week series and generate multi-step forecast
  // =========================================================================
  const lastObs = series[series.length - 1];
  const macro = getLatestMacroSnapshot();
  const baseUsd = macro.usd?.value ?? lastObs.usd;
  const baseBrent = macro.brent?.value ?? lastObs.brentUsd;
  const baseBrentBrl = (baseBrent * baseUsd) / BARREL_LITERS;

  const fullRidge = fitRidge(XAll, yAll, bestLambda);
  const fullHolt = holtDampedStep(prices, bestHolt.alpha, bestHolt.beta, bestHolt.phi);
  const fullLasso = fitElasticNet(XAll, yAll, bestLassoAlpha, 1.0);
  const fullEn = fitElasticNet(XAll, yAll, bestEnAlpha, 0.45);
  const fullGbrt = fitGbrt(XAll, yAll, 24, 0.08, 2);
  const fullKnn = fitKnn(XAll, yAll, 9);
  const fullAr = fitRidge(XArAll, yAll, 6);

  const futureWeeks: { week: string; label: string }[] = [];
  for (let h = 1; h <= horizon; h++) {
    const wk = addDays(lastObs.week, h * 7);
    futureWeeks.push({ week: wk, label: shortWeekLabel(wk) });
  }

  const rolloutMacroModel = (predictRetFn: (feat: number[]) => number): number[] => {
    const pArr = [...prices];
    const bArr = [...brentBrl];
    const uArr = [...usds];
    const ipArr = [...ipcas];
    const wArr = [...woys];
    const out: number[] = [];
    for (let h = 1; h <= horizon; h++) {
      const t = pArr.length;
      const nextWk = futureWeeks[h - 1].week;
      pArr.push(pArr[t - 1]);
      bArr.push(baseBrentBrl);
      uArr.push(baseUsd);
      ipArr.push(ipArr[t - 1]);
      wArr.push(weekOfYear(nextWk));
      const feat = buildFeatureVector(pArr, bArr, uArr, ipArr, wArr, t);
      const nextP = pArr[t - 1] * Math.exp(predictRetFn(feat));
      pArr[t] = nextP;
      out.push(round3(nextP));
    }
    return out;
  };

  const ridgeFuture = rolloutMacroModel((f) => predictRidge(fullRidge, f));
  const lassoFuture = rolloutMacroModel((f) => predictLinearCd(fullLasso, f));
  const enFuture = rolloutMacroModel((f) => predictLinearCd(fullEn, f));
  const gbrtFuture = rolloutMacroModel((f) => predictGbrt(fullGbrt, f));
  const knnFuture = rolloutMacroModel((f) => predictKnn(fullKnn, f));

  const holtFuture: number[] = [];
  for (let h = 1; h <= horizon; h++) {
    holtFuture.push(round3(holtMultiStep(fullHolt.level, fullHolt.trend, bestHolt.phi, h)));
  }

  // Exact Ensemble Atual rollout
  const ensFuture: number[] = [];
  {
    const pArr = [...prices];
    const bArr = [...brentBrl];
    const uArr = [...usds];
    const ipArr = [...ipcas];
    const wArr = [...woys];
    for (let h = 1; h <= horizon; h++) {
      const t = pArr.length;
      const nextWk = futureWeeks[h - 1].week;
      pArr.push(pArr[t - 1]);
      bArr.push(baseBrentBrl);
      uArr.push(baseUsd);
      ipArr.push(ipArr[t - 1]);
      wArr.push(weekOfYear(nextWk));
      const feat = buildFeatureVector(pArr, bArr, uArr, ipArr, wArr, t);
      const rP = pArr[t - 1] * Math.exp(predictRidge(fullRidge, feat));
      const hP = holtMultiStep(fullHolt.level, fullHolt.trend, bestHolt.phi, h);
      const comb = bestW * rP + (1 - bestW) * hP;
      pArr[t] = comb;
      ensFuture.push(round3(comb));
    }
  }

  // AR(4) rollout
  const arFuture: number[] = [];
  {
    const pArr = [...prices];
    const wArr = [...woys];
    for (let h = 1; h <= horizon; h++) {
      const t = pArr.length;
      const nextWk = futureWeeks[h - 1].week;
      pArr.push(pArr[t - 1]);
      wArr.push(weekOfYear(nextWk));
      const feat = buildArFeatures(pArr, wArr, t);
      const nextP = pArr[t - 1] * Math.exp(predictRidge(fullAr, feat));
      pArr[t] = nextP;
      arFuture.push(round3(nextP));
    }
  }

  const naiveFuture = Array.from({ length: horizon }, () => round3(lastObs.price));

  // Assemble all model entries
  const rawModels: { id: string; valPreds: number[]; future: number[] }[] = [
    { id: 'ensemble_atual', valPreds: ensembleValPreds, future: ensFuture },
    { id: 'ridge_macro', valPreds: ridgeValPreds, future: ridgeFuture },
    { id: 'elastic_net', valPreds: enValPreds, future: enFuture },
    { id: 'lasso_sparse', valPreds: lassoValPreds, future: lassoFuture },
    { id: 'gbrt_boosted', valPreds: gbrtValPreds, future: gbrtFuture },
    { id: 'knn_analogues', valPreds: knnValPreds, future: knnFuture },
    { id: 'holt_damped', valPreds: holtValPreds, future: holtFuture },
    { id: 'ar_seasonal', valPreds: arValPreds, future: arFuture },
    { id: 'naive_rw', valPreds: naiveValPreds, future: naiveFuture },
  ];

  const naiveMetrics = computeMetrics(actuals, prevs, naiveValPreds);

  const models = rawModels
    .map((entry) => {
      const meta = MODEL_CATALOG[entry.id];
      const m = computeMetrics(actuals, prevs, entry.valPreds);
      const skillVsNaivePct =
        naiveMetrics.rawRmse > 1e-9 ? round2((1 - m.rawRmse / naiveMetrics.rawRmse) * 100) : 0;
      const endPrice = entry.future[entry.future.length - 1];
      const projectedDeltaPct = round2(((endPrice - lastObs.price) / lastObs.price) * 100);

      // Composite score (0..100): rewards lower RMSE/MAPE + higher Directional Accuracy + R²
      const rmseScore = Math.max(0, Math.min(100, (1 - m.rawRmse / Math.max(0.08, naiveMetrics.rawRmse * 1.4)) * 100));
      const dirScore = m.directionalAccuracy;
      const r2Score = Math.max(0, m.r2 * 100);
      const overallScore = round2(rmseScore * 0.45 + dirScore * 0.35 + r2Score * 0.2);

      return {
        ...meta,
        metrics: {
          mape: m.mape,
          rmse: m.rmse,
          mae: m.mae,
          maxError: m.maxError,
          r2: m.r2,
          directionalAccuracy: m.directionalAccuracy,
          skillVsNaivePct,
          overallScore,
        },
        projectedEndPrice: endPrice,
        projectedDeltaPct,
        backtest: entry.valPreds.map(round3),
        forecast: entry.future,
      };
    })
    .sort((a, b) => a.metrics.rmse - b.metrics.rmse);

  // Identify winners (excluding naive baseline for ML badges)
  const nonNaive = models.filter((m) => !m.isBaseline);
  const bestRmseId = nonNaive[0]?.id ?? models[0].id;
  const bestDirId = [...nonNaive].sort(
    (a, b) => b.metrics.directionalAccuracy - a.metrics.directionalAccuracy
  )[0]?.id;
  const currentModel = models.find((m) => m.isCurrent)!;
  const bestRmseModel = models.find((m) => m.id === bestRmseId)!;

  // Build aligned backtest chart rows
  const backtestTimeline = valWeeks.map((w, idx) => {
    const row: Record<string, string | number> = {
      week: w.week,
      label: w.label,
      actual: w.actual,
    };
    for (const m of models) {
      row[m.id] = m.backtest[idx];
    }
    return row;
  });

  // Build aligned future comparison rows (including last actual point as anchor + consensus median/min/max)
  const forecastTimeline: Record<string, string | number | [number, number]>[] = [];
  // Include last 8 real weeks for smooth visual takeoff
  const tailHist = series.slice(-8);
  for (let i = 0; i < tailHist.length; i++) {
    const s = tailHist[i];
    const isAnchor = i === tailHist.length - 1;
    const row: Record<string, string | number | [number, number]> = {
      week: s.week,
      label: s.label,
      actual: round3(s.price),
      isFuture: 0,
    };
    if (isAnchor) {
      for (const m of models) row[m.id] = round3(s.price);
      row.consensusMedian = round3(s.price);
      row.consensusBand = [round3(s.price), round3(s.price)];
    }
    forecastTimeline.push(row);
  }

  for (let h = 0; h < horizon; h++) {
    const fw = futureWeeks[h];
    const row: Record<string, string | number | [number, number]> = {
      week: fw.week,
      label: fw.label,
      isFuture: 1,
    };
    const vals: number[] = [];
    for (const m of models) {
      row[m.id] = m.forecast[h];
      if (!m.isBaseline) vals.push(m.forecast[h]);
    }
    vals.sort((a, b) => a - b);
    const mid = Math.floor(vals.length / 2);
    const median = vals.length % 2 === 1 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2;
    row.consensusMedian = round3(median);
    row.consensusBand = [vals[0], vals[vals.length - 1]];
    forecastTimeline.push(row);
  }

  const endPrices = nonNaive.map((m) => m.projectedEndPrice).sort((a, b) => a - b);
  const midIdx = Math.floor(endPrices.length / 2);
  const consensusEndMedian = round3(
    endPrices.length % 2 === 1
      ? endPrices[midIdx]
      : (endPrices[midIdx - 1] + endPrices[midIdx]) / 2
  );

  // Analytical verdict comparing Ensemble Atual vs Best Challenger
  const currentRank = models.findIndex((m) => m.isCurrent) + 1;
  const rmseGap = round3(currentModel.metrics.rmse - bestRmseModel.metrics.rmse);
  const verdict =
    currentModel.id === bestRmseModel.id
      ? `O Ensemble Atual (Ridge + Holt-Winters) ficou em 1º lugar geral no backtest (MAPE ${currentModel.metrics.mape.toFixed(2).replace('.', ',')}%, ganho de +${currentModel.metrics.skillVsNaivePct.toFixed(1).replace('.', ',')}% sobre o baseline ingênuo), confirmando que manter a configuração atual é a escolha mais sólida.`
      : `O modelo líder em RMSE foi ${bestRmseModel.shortName} (RMSE R$ ${bestRmseModel.metrics.rmse.toFixed(3).replace('.', ',')}), apenas R$ ${rmseGap.toFixed(3).replace('.', ',')}/L à frente do Ensemble Atual (#${currentRank}, MAPE ${currentModel.metrics.mape.toFixed(2).replace('.', ',')}%). O Ensemble Atual continua excelente se você prioriza estabilidade macro + suavidade.`;

  const result = {
    ready: true,
    scope,
    horizon,
    currentPrice: round3(lastObs.price),
    currentWeek: lastObs.week,
    trainingWeeks: series.length,
    backtestWeeks: valCount,
    bestRmseId,
    bestDirId,
    consensus: {
      medianEndPrice: consensusEndMedian,
      minEndPrice: endPrices[0],
      maxEndPrice: endPrices[endPrices.length - 1],
      spreadAbs: round3(endPrices[endPrices.length - 1] - endPrices[0]),
    },
    verdict,
    models: models.map((m, idx) => ({
      ...m,
      rank: idx + 1,
      isBestRmse: m.id === bestRmseId,
      isBestDir: m.id === bestDirId,
    })),
    backtestTimeline,
    forecastTimeline,
  };

  if (arenaCache.size > 40) arenaCache.clear();
  arenaCache.set(cacheKey, { syncKey, value: result });
  return result;
}
