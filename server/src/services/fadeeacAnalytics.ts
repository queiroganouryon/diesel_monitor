import { db, getMeta } from '../db.js';
import { fitRidge, pearsonCorr, predictRidge, round2, round3 } from './forecast.js';
import { getLatamFxSnapshot } from './macroSync.js';
import { getCountryMarketProfile } from './marketProfiles.js';

const MONTH_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function ymLabelPt(ym: string): string {
  const m = Number(ym.slice(5, 7)) - 1;
  return `${MONTH_PT[m] ?? ym.slice(5, 7)}/${ym.slice(2, 4)}`;
}

function addMonthsYm(ym: string, delta: number): string {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7)) - 1;
  const d = new Date(Date.UTC(y, m + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function loadMonthlyMacroAvg(series: string): Map<string, number> {
  const rows = db
    .prepare('SELECT data, valor FROM macro_indicators WHERE series = ? ORDER BY data ASC')
    .all(series) as { data: string; valor: number }[];
  const agg = new Map<string, { s: number; c: number }>();
  for (const r of rows) {
    const ym = r.data.slice(0, 7);
    const cur = agg.get(ym);
    if (!cur) agg.set(ym, { s: r.valor, c: 1 });
    else {
      cur.s += r.valor;
      cur.c += 1;
    }
  }
  const out = new Map<string, number>();
  for (const [ym, v] of agg.entries()) out.set(ym, v.s / v.c);
  return out;
}

function carryMonthly(yms: string[], map: Map<string, number>, fallback: number): number[] {
  const keys = [...map.keys()].sort();
  let last = fallback;
  if (keys.length > 0 && yms.length > 0) {
    for (const k of keys) {
      if (k <= yms[0]) last = map.get(k)!;
      else break;
    }
    if (last === fallback) last = map.get(keys[0])!;
  }
  return yms.map((ym) => {
    const direct = map.get(ym);
    if (direct !== undefined) {
      last = direct;
      return direct;
    }
    for (let i = keys.length - 1; i >= 0; i--) {
      if (keys[i] <= ym) {
        last = map.get(keys[i])!;
        break;
      }
    }
    return last;
  });
}

export interface FadeeacAnalyticsOptions {
  horizonMonths?: number; // 3 | 6
  ipcTargetMom?: number;  // monthly % IPC target
  fxTarget?: number;      // USD/ARS target
  shockPct?: number;      // ICL / Buffer direct shock %
}

export function getArgentinaFadeeacAnalytics(opts: FadeeacAnalyticsOptions = {}) {
  const horizonMonths = opts.horizonMonths === 6 ? 6 : 3;
  const fxSnap = getLatamFxSnapshot();
  const profile = getCountryMarketProfile('AR');

  const allRows = db
    .prepare(`
      SELECT ym, rubro_code AS code, rubro_label AS label, mom_pct AS momPct,
             ytd_index AS ytdIndex, source_url AS sourceUrl
      FROM fadeeac_monthly
      ORDER BY ym ASC
    `)
    .all() as {
    ym: string;
    code: string;
    label: string;
    momPct: number;
    ytdIndex: number | null;
    sourceUrl: string;
  }[];

  const byYm = new Map<string, Map<string, { label: string; momPct: number; ytdIndex: number | null; sourceUrl: string }>>();
  for (const r of allRows) {
    let m = byYm.get(r.ym);
    if (!m) {
      m = new Map();
      byYm.set(r.ym, m);
    }
    m.set(r.code, { label: r.label, momPct: r.momPct, ytdIndex: r.ytdIndex, sourceUrl: r.sourceUrl });
  }

  const yms = [...byYm.keys()].sort().filter((ym) => byYm.get(ym)!.has('COMBUSTIBLE') && byYm.get(ym)!.has('GENERAL'));

  if (yms.length === 0) {
    return {
      ready: false,
      message: 'Sincronizando boletins oficiais da FADEEAC e IPC INDEC...',
      marketProfile: profile,
      lastSyncedAt: getMeta('fadeeac_last_synced_at'),
      latestYm: null,
      latestLabel: null,
      latestSourceUrl: null,
      summary: null,
      rubrosBreakdown: [],
      series: [],
      forecast: [],
      metrics: null,
      featureImportance: [],
      scenarioInputs: null,
    };
  }

  // Load official INDEC IPC monthly %, USD/ARS, and Brent USD
  const ipcMomMap = loadMonthlyMacroAvg('AR_IPC_MOM');
  const arsMap = loadMonthlyMacroAvg('USD_ARS');
  const brentMap = loadMonthlyMacroAvg('BRENT_USD');

  const ipcMomArr = carryMonthly(yms, ipcMomMap, 2.5);
  const arsArr = carryMonthly(yms, arsMap, fxSnap.USD_ARS.value);
  const brentArr = carryMonthly(yms, brentMap, fxSnap.BRENT_USD.value);

  // Chain continuous Base 100 indices starting before yms[0] (so yms[0] reflects its first MoM move, or anchor yms[0]=100)
  // Using anchor yms[0] = 100 makes cross-series visual comparisons super clean!
  const combIdx: number[] = [];
  const genIdx: number[] = [];
  const ipcIdx: number[] = [];
  const arsIdx: number[] = [];
  const brentArsIdx: number[] = [];
  const combMom: number[] = [];
  const genMom: number[] = [];

  for (let i = 0; i < yms.length; i++) {
    const m = byYm.get(yms[i])!;
    const cM = m.get('COMBUSTIBLE')!.momPct;
    const gM = m.get('GENERAL')!.momPct;
    const iM = ipcMomArr[i];
    combMom.push(cM);
    genMom.push(gM);

    if (i === 0) {
      combIdx.push(100);
      genIdx.push(100);
      ipcIdx.push(100);
      arsIdx.push(100);
      brentArsIdx.push(100);
    } else {
      combIdx.push(combIdx[i - 1] * (1 + cM / 100));
      genIdx.push(genIdx[i - 1] * (1 + gM / 100));
      ipcIdx.push(ipcIdx[i - 1] * (1 + iM / 100));
      arsIdx.push((arsArr[i] / arsArr[0]) * 100);
      brentArsIdx.push(((brentArr[i] * arsArr[i]) / (brentArr[0] * arsArr[0])) * 100);
    }
  }

  const lastIdx = yms.length - 1;
  const latestYm = yms[lastIdx];
  const latestMap = byYm.get(latestYm)!;
  const latestComb = latestMap.get('COMBUSTIBLE')!;
  const latestGen = latestMap.get('GENERAL')!;

  const computeYoyPct = (idxArr: number[]): number | null => {
    if (idxArr.length < 13) return null;
    const cur = idxArr[idxArr.length - 1];
    const prev12 = idxArr[idxArr.length - 13];
    return prev12 > 0 ? round2(((cur / prev12) - 1) * 100) : null;
  };

  // Compute YTD % from same-year months if ytdIndex is missing
  const computeYtdPct = (code: string, fallbackYtdIndex: number | null): number => {
    if (fallbackYtdIndex !== null && fallbackYtdIndex > 0) {
      return round2(fallbackYtdIndex - 100);
    }
    const curYear = latestYm.slice(0, 4);
    let acc = 1;
    for (const ym of yms) {
      if (!ym.startsWith(curYear)) continue;
      const entry = byYm.get(ym)?.get(code);
      if (entry) acc *= 1 + entry.momPct / 100;
    }
    return round2((acc - 1) * 100);
  };

  // 11 Rubros Breakdown for the latest published month
  const rubrosBreakdown = [...latestMap.entries()]
    .filter(([code]) => code !== 'GENERAL')
    .map(([code, r]) => ({
      code,
      label: r.label,
      momPct: round2(r.momPct),
      ytdPct: computeYtdPct(code, r.ytdIndex),
    }))
    .sort((a, b) => b.ytdPct - a.ytdPct);

  // =========================================================================
  // Walk-Forward Domestic ML Model for FADEEAC Combustible (Monthly)
  // Features strictly reflect Argentina's ~95-100% domestic supply dynamics:
  //   0: combustible_lag1 (local inertia)
  //   1: combustible_lag2 (local inertia)
  //   2: ipc_mom_cur_or_lag1 (INDEC domestic inflation)
  //   3: fx_ars_mom_lag1 (USD/ARS exchange rate move)
  //   4: general_ict_lag1 (broader domestic transport cost pressure)
  //   5: brent_ars_mom_lag1 (international oil pressure - secondary)
  // =========================================================================
  const buildArFeat = (
    cArr: number[],
    gArr: number[],
    ipcArr: number[],
    fxArr: number[],
    bArr: number[],
    t: number
  ): number[] => {
    const c1 = cArr[t - 1] / 100;
    const c2 = cArr[t - 2] / 100;
    const ipc1 = ipcArr[t - 1] / 100;
    const fx1 = Math.log(fxArr[t - 1] / fxArr[t - 2]);
    const g1 = gArr[t - 1] / 100;
    const b1 = Math.log((bArr[t - 1] * fxArr[t - 1]) / (bArr[t - 2] * fxArr[t - 2]));
    return [c1, c2, ipc1, fx1, g1, b1];
  };

  // Skip the extreme Jan-2024 post-devaluation outlier (+22.59%) from regression training if enough months exist
  const startT = yms.length >= 20 ? 3 : 2;
  const sampleIdx: number[] = [];
  for (let t = startT; t < yms.length; t++) {
    sampleIdx.push(t);
  }

  const btCount = Math.min(10, Math.max(5, Math.floor(sampleIdx.length * 0.32)));
  const btIndices = sampleIdx.slice(-btCount);
  const lambdas = [2.0, 5.0, 12.0, 25.0];

  let bestLambda = 12.0;
  let bestSe = Number.POSITIVE_INFINITY;
  let bestBtPreds: number[] = [];

  for (const lam of lambdas) {
    let se = 0;
    const preds: number[] = [];
    for (const t of btIndices) {
      const trainIdx = sampleIdx.filter((i) => i < t);
      if (trainIdx.length < 6) {
        preds.push(combMom[t - 1] / 100);
        continue;
      }
      const X = trainIdx.map((i) => buildArFeat(combMom, genMom, ipcMomArr, arsArr, brentArr, i));
      const y = trainIdx.map((i) => combMom[i] / 100);
      const mdl = fitRidge(X, y, lam);
      const yHat = Math.max(-0.05, Math.min(0.18, predictRidge(mdl, buildArFeat(combMom, genMom, ipcMomArr, arsArr, brentArr, t))));
      preds.push(yHat);
      se += (yHat - combMom[t] / 100) ** 2;
    }
    if (se < bestSe) {
      bestSe = se;
      bestLambda = lam;
      bestBtPreds = preds;
    }
  }

  // Compute Backtest metrics on chained index level
  const backtestIdxByYm = new Map<string, number>();
  let sumApe = 0;
  let sumAeMom = 0;
  let dirHits = 0;
  let dirTotal = 0;
  const residualsMom: number[] = [];

  for (let i = 0; i < btIndices.length; i++) {
    const t = btIndices[i];
    const predMom = bestBtPreds[i];
    const actMom = combMom[t] / 100;
    const predLevel = combIdx[t - 1] * (1 + predMom);
    backtestIdxByYm.set(yms[t], round2(predLevel));
    sumApe += Math.abs((predLevel - combIdx[t]) / combIdx[t]) * 100;
    sumAeMom += Math.abs((predMom - actMom) * 100);
    residualsMom.push(actMom - predMom);

    const prevMom = combMom[t - 1] / 100;
    const actAccel = actMom - prevMom;
    const predAccel = predMom - prevMom;
    if (Math.abs(actAccel) > 1e-4) {
      dirTotal++;
      if (Math.abs(predAccel) > 1e-4 && actAccel * predAccel > 0) dirHits++;
    }
  }

  const nBt = Math.max(1, btIndices.length);
  const meanRes = residualsMom.reduce((s, v) => s + v, 0) / nBt;
  const resVar = residualsMom.reduce((s, v) => s + (v - meanRes) ** 2, 0) / Math.max(1, nBt - 1);
  const monthlySigma = Math.max(0.012, Math.min(0.055, Math.sqrt(resVar)));

  // Fit full model on all samples
  const fullX = sampleIdx.map((i) => buildArFeat(combMom, genMom, ipcMomArr, arsArr, brentArr, i));
  const fullY = sampleIdx.map((i) => combMom[i] / 100);
  const fullRidge = fitRidge(fullX, fullY, bestLambda);

  // Feature Importance (Domestic-first)
  const groups = [
    {
      key: 'ipc',
      label: 'Inflação Interna (IPC INDEC)',
      indices: [2],
      desc: 'Índice de Precios al Consumidor Nacional (INDEC) — principal âncora doméstica de preços e salários',
    },
    {
      key: 'fx_ars',
      label: 'Câmbio Oficial (USD/ARS)',
      indices: [3],
      desc: 'Desvalorização mensal do peso argentino e ritmo de crawling peg',
    },
    {
      key: 'inertia',
      label: 'Ritmo dos Últimos 2 Meses (Reajustes na Bomba)',
      indices: [0, 1],
      desc: 'Mede o quanto o combustível já subiu nos últimos 2 meses: quando as refinarias locais (YPF/Axion/Shell/Puma) entram em sequência de reajustes, esse ritmo tende a se repetir no mês seguinte.',
    },
    {
      key: 'ict_general',
      label: 'Pressão de Custos ICT Geral',
      indices: [4],
      desc: 'Transmissão cruzada dos demais 10 rubros de custo logístico da FADEEAC',
    },
    {
      key: 'brent_ars',
      label: 'Petróleo Brent em ARS (Secundário)',
      indices: [5],
      desc: 'Influência reduzida por conta da autossuficiência de ~95–100% via Vaca Muerta',
    },
  ];

  const rawImp = groups.map((g) => {
    const wSum = g.indices.reduce((s, idx) => s + Math.abs(fullRidge.weights[idx] ?? 0), 0);
    const colVals = fullX.map((row) => g.indices.reduce((s, idx) => s + row[idx], 0));
    const corr = pearsonCorr(colVals, fullY);
    const lastRow = fullX[fullX.length - 1];
    const signed = g.indices.reduce((s, idx) => {
      const z =
        fullRidge.stds[idx] === 1 && Math.abs(lastRow[idx] - fullRidge.means[idx]) < 1e-9
          ? 0
          : (lastRow[idx] - fullRidge.means[idx]) / fullRidge.stds[idx];
      return s + (fullRidge.weights[idx] ?? 0) * z;
    }, 0);
    return { g, wSum, corr, signed };
  });
  const totW = rawImp.reduce((s, r) => s + r.wSum, 0) || 1;
  const featureImportance = rawImp
    .map(({ g, wSum, corr, signed }) => ({
      key: g.key,
      label: g.label,
      weightPct: round2((wSum / totW) * 100),
      correlation: round2(corr),
      direction: (signed > 0.002 ? 'alta' : signed < -0.002 ? 'queda' : 'neutro') as 'alta' | 'queda' | 'neutro',
      description: g.desc,
    }))
    .sort((a, b) => b.weightPct - a.weightPct);

  // What-If Domestic Scenario Parameters
  const recentIpcAvg =
    ipcMomArr.slice(-3).reduce((s, v) => s + v, 0) / Math.max(1, ipcMomArr.slice(-3).length);
  const baseIpcMom = round2(recentIpcAvg);
  const baseFx = round2(fxSnap.USD_ARS.value);

  const targetIpcMom =
    typeof opts.ipcTargetMom === 'number' && Number.isFinite(opts.ipcTargetMom)
      ? Math.max(0, Math.min(15, opts.ipcTargetMom))
      : baseIpcMom;
  const targetFx =
    typeof opts.fxTarget === 'number' && Number.isFinite(opts.fxTarget) && opts.fxTarget > 100
      ? opts.fxTarget
      : baseFx;
  const shockPct =
    typeof opts.shockPct === 'number' && Number.isFinite(opts.shockPct)
      ? Math.max(-15, Math.min(25, opts.shockPct))
      : 0;
  const hasOverride =
    opts.ipcTargetMom !== undefined ||
    opts.fxTarget !== undefined ||
    (opts.shockPct !== undefined && opts.shockPct !== 0);

  // Project +1..+horizonMonths forward for FADEEAC Combustible & ICT Geral
  const simCombMom = [...combMom];
  const simGenMom = [...genMom];
  const simIpcMom = [...ipcMomArr];
  const simArs = [...arsArr];
  const simBrent = [...brentArr];

  // Historical ratio of ICT General MoM vs Combustible/IPC
  const recentGenBaseMom =
    genMom.slice(-4).reduce((s, v) => s + v, 0) / Math.max(1, genMom.slice(-4).length);

  let baseCombLevel = combIdx[lastIdx];
  let scenCombLevel = combIdx[lastIdx];
  let scenGenLevel = genIdx[lastIdx];

  // Monthly FX step from current baseFx to targetFx spread over horizon
  const fxDeltaLogTotal = Math.log(targetFx / baseFx);
  const ipcDeltaMonthly = (targetIpcMom - baseIpcMom) / 100;
  const shockWeights = horizonMonths === 3 ? [0.55, 0.30, 0.15] : [0.40, 0.25, 0.15, 0.10, 0.05, 0.05];

  const forecast: {
    ym: string;
    label: string;
    baseCombMomPct: number;
    combMomPct: number;
    baseCombIndex: number;
    combIndex: number;
    low80: number;
    high80: number;
    low95: number;
    high95: number;
    genMomPct: number;
    genIndex: number;
  }[] = [];

  for (let h = 1; h <= horizonMonths; h++) {
    const ym = addMonthsYm(latestYm, h);
    const t = simCombMom.length;
    const rawPred = predictRidge(fullRidge, buildArFeat(simCombMom, simGenMom, simIpcMom, simArs, simBrent, t));
    // Anchor gently toward domestic inflation floor to prevent unrealistic negative drift in an inflationary economy
    const baseMom = Math.max(-0.02, Math.min(0.12, 0.65 * rawPred + 0.35 * (baseIpcMom / 100)));

    // Apply domestic What-If deltas: IPC pass-through ~0.85, FX pass-through ~0.48, direct ICL/Buffer shock
    const fxStepLog = fxDeltaLogTotal / horizonMonths;
    const shockStep = (shockPct / 100) * (shockWeights[h - 1] ?? 0);
    const scenMom = Math.max(
      -0.05,
      Math.min(0.25, baseMom + ipcDeltaMonthly * 0.85 + fxStepLog * 0.48 + shockStep)
    );

    baseCombLevel = baseCombLevel * (1 + baseMom);
    scenCombLevel = scenCombLevel * (1 + scenMom);

    // ICT General responds ~35% to fuel + ~65% to IPC/general cost trend
    const genMomStep = Math.max(
      -0.02,
      0.35 * scenMom + 0.65 * ((recentGenBaseMom / 100) + ipcDeltaMonthly * 0.7)
    );
    scenGenLevel = scenGenLevel * (1 + genMomStep);

    const sigH = monthlySigma * Math.sqrt(h);
    forecast.push({
      ym,
      label: ymLabelPt(ym),
      baseCombMomPct: round2(baseMom * 100),
      combMomPct: round2(scenMom * 100),
      baseCombIndex: round2(baseCombLevel),
      combIndex: round2(scenCombLevel),
      low80: round2(scenCombLevel * Math.exp(-1.2816 * sigH)),
      high80: round2(scenCombLevel * Math.exp(1.2816 * sigH)),
      low95: round2(scenCombLevel * Math.exp(-1.96 * sigH)),
      high95: round2(scenCombLevel * Math.exp(1.96 * sigH)),
      genMomPct: round2(genMomStep * 100),
      genIndex: round2(scenGenLevel),
    });

    simCombMom.push(baseMom * 100);
    simGenMom.push(genMomStep * 100);
    simIpcMom.push(baseIpcMom);
    simArs.push(simArs[simArs.length - 1] * (1 + Math.max(0, baseIpcMom * 0.4) / 100));
    simBrent.push(simBrent[simBrent.length - 1]);
  }

  const endFc = forecast[forecast.length - 1];
  const projectedCombDeltaPct = endFc ? round2(((endFc.combIndex / combIdx[lastIdx]) - 1) * 100) : 0;
  const projectedGenDeltaPct = endFc ? round2(((endFc.genIndex / genIdx[lastIdx]) - 1) * 100) : 0;

  const series = yms.map((ym, i) => ({
    ym,
    label: ymLabelPt(ym),
    combMomPct: round2(combMom[i]),
    genMomPct: round2(genMom[i]),
    ipcMomPct: round2(ipcMomArr[i]),
    combIndex: round2(combIdx[i]),
    genIndex: round2(genIdx[i]),
    ipcIndex: round2(ipcIdx[i]),
    arsIndex: round2(arsIdx[i]),
    brentArsIndex: round2(brentArsIdx[i]),
    backtestCombIndex: backtestIdxByYm.get(ym) ?? null,
    usdArs: round2(arsArr[i]),
  }));

  return {
    ready: true,
    marketProfile: profile,
    lastSyncedAt: getMeta('fadeeac_last_synced_at'),
    latestYm,
    latestLabel: ymLabelPt(latestYm),
    latestSourceUrl: latestComb.sourceUrl,
    horizonMonths,
    summary: {
      combustible: {
        momPct: round2(latestComb.momPct),
        ytdPct: computeYtdPct('COMBUSTIBLE', latestComb.ytdIndex),
        yoyPct: computeYoyPct(combIdx),
        indexBase100: round2(combIdx[lastIdx]),
        projectedDeltaPct: projectedCombDeltaPct,
        projectedIndex: endFc?.combIndex ?? round2(combIdx[lastIdx]),
      },
      general: {
        momPct: round2(latestGen.momPct),
        ytdPct: computeYtdPct('GENERAL', latestGen.ytdIndex),
        yoyPct: computeYoyPct(genIdx),
        indexBase100: round2(genIdx[lastIdx]),
        projectedDeltaPct: projectedGenDeltaPct,
        projectedIndex: endFc?.genIndex ?? round2(genIdx[lastIdx]),
      },
      ipc: {
        momPct: round2(ipcMomArr[lastIdx]),
        yoyPct: computeYoyPct(ipcIdx),
        indexBase100: round2(ipcIdx[lastIdx]),
      },
      monthsCount: yms.length,
    },
    rubrosBreakdown,
    series,
    forecast,
    metrics: {
      mape: round2(sumApe / nBt),
      maeMomPct: round2(sumAeMom / nBt),
      directionalAccuracy: dirTotal > 0 ? round2((dirHits / dirTotal) * 100) : 50,
      backtestMonths: nBt,
      trainingMonths: yms.length,
      bestLambda,
    },
    featureImportance,
    scenarioInputs: {
      baseIpcMom,
      baseFx,
      ipcTargetMom: round2(targetIpcMom),
      fxTarget: round2(targetFx),
      shockPct: round2(shockPct),
      hasOverride,
    },
  };
}
