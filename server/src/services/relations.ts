import { db, getMeta } from '../db.js';
import type { ProductFilter } from './analytics.js';

const BARREL_LITERS = 158.9873;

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

function shortLabel(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function pearson(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 5) return 0;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i];
    my += ys[i];
  }
  mx /= n;
  my /= n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx;
    const b = ys[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const denom = Math.sqrt(dx * dy);
  return denom > 1e-12 ? num / denom : 0;
}

function stdDev(arr: number[]): number {
  if (arr.length < 2) return 0;
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  const variance = arr.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (arr.length - 1);
  return Math.sqrt(variance);
}

function weeklyReturns(prices: (number | null)[]): (number | null)[] {
  const res: (number | null)[] = [null];
  for (let i = 1; i < prices.length; i++) {
    const prev = prices[i - 1];
    const curr = prices[i];
    if (prev !== null && curr !== null && prev > 0) {
      res.push((curr - prev) / prev);
    } else {
      res.push(null);
    }
  }
  return res;
}

function alignedCorr(a: (number | null)[], b: (number | null)[], lagB = 0): number {
  // lagB > 0 means comparing a[t] with b[t - lagB] (i.e., b leads a by lagB weeks)
  const xs: number[] = [];
  const ys: number[] = [];
  for (let t = 0; t < a.length; t++) {
    const tb = t - lagB;
    if (tb < 0 || tb >= b.length) continue;
    const va = a[t];
    const vb = b[tb];
    if (va !== null && vb !== null) {
      xs.push(va);
      ys.push(vb);
    }
  }
  return pearson(xs, ys);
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

const relationsCache = new Map<string, { syncKey: string; value: unknown }>();

export function getRelationalAnalysis(options: {
  product: ProductFilter;
  windowWeeks?: number; // 26 | 52 | 104
  focusStateId?: number;
}) {
  const windowWeeks = options.windowWeeks === 26 || options.windowWeeks === 52 ? options.windowWeeks : 104;
  const syncKey = `${getMeta('last_sync_at') ?? 'init'}:${getMeta('last_macro_sync_at') ?? 'init'}`;
  const cacheKey = `${options.product}:${windowWeeks}:${options.focusStateId ?? ''}`;

  const hit = relationsCache.get(cacheKey);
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

  // Single fast query aggregating by (state_id, data_coleta)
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
  const regAgg = new Map<string, { s: number; c: number }>(); // `${regId}:${wk}`
  const stAgg = new Map<string, { s: number; c: number }>(); // `${stId}:${wk}`

  for (const r of rawRows) {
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
  const weeks = allWeeks.slice(-windowWeeks);
  const weekLabels = weeks.map(shortLabel);

  const usdMap = loadMacroWeeklyMap('USD_BRL');
  const brentMap = loadMacroWeeklyMap('BRENT_USD');
  const usdArr = carrySeries(weeks, usdMap, 5.5);
  const brentUsdArr = carrySeries(weeks, brentMap, 75);
  const brentBrlArr = weeks.map((_, i) => (brentUsdArr[i] * usdArr[i]) / BARREL_LITERS);

  const brPrices = weeks.map((wk) => {
    const v = brAgg.get(wk);
    return v ? v.s / v.c : null;
  });

  const fillSeries = (raw: (number | null)[]): number[] => {
    let firstValid = raw.find((v) => v !== null) ?? 6;
    let last = firstValid;
    return raw.map((v) => {
      if (v !== null) {
        last = v;
        return v;
      }
      return last;
    });
  };

  const brFilled = fillSeries(brPrices);
  const brRet = weeklyReturns(brFilled);
  const brentBrlRet = weeklyReturns(brentBrlArr);
  const usdRet = weeklyReturns(usdArr);

  const toBase100 = (arr: number[]): number[] => {
    const base = arr[0] || 1;
    return arr.map((v) => round2((v / base) * 100));
  };

  // Build entity analytics (Regions + States)
  interface EntitySummary {
    key: string;
    id: number;
    level: 'brazil' | 'region' | 'state';
    nome: string;
    sigla: string;
    parentName: string;
    currentPrice: number;
    startPrice: number;
    cumulativeChangePct: number;
    cumulativeChangeAbs: number;
    volatilityPct: number;
    spreadVsBrazilAbs: number;
    spreadVsBrazilPct: number;
    corrWithBrazil: number;
    corrWithBrentBrl: number;
    bestLagBrazil: number; // -2..+2 (negative = leads Brazil, 0 = synchronous, positive = lags Brazil)
    bestLagBrent: number;  // 0..4 weeks after Brent in R$
    bestCorrBrent: number;
    passThroughSpeed: 'rapido' | 'sincrono' | 'lento';
    prices: number[];
    base100: number[];
  }

  const analyzeEntity = (
    key: string,
    id: number,
    level: 'brazil' | 'region' | 'state',
    nome: string,
    sigla: string,
    parentName: string,
    filled: number[]
  ): EntitySummary => {
    const rets = weeklyReturns(filled);
    const cleanRets = rets.filter((v): v is number => v !== null);
    const startP = filled[0];
    const endP = filled[filled.length - 1];
    const brEnd = brFilled[brFilled.length - 1];

    const corrBr0 = alignedCorr(rets, brRet, 0);

    // Lead-lag vs Brazil (-2..+2): if corr at lag -1 > lag 0 + 0.04, entity leads Brazil; if lag +1 > lag 0 + 0.04, lags Brazil
    let bestLagBr = 0;
    let bestCorrBr = corrBr0;
    for (const lag of [-2, -1, 0, 1, 2]) {
      const c = alignedCorr(rets, brRet, lag);
      if (c > bestCorrBr + (lag === 0 ? 0 : 0.03)) {
        bestCorrBr = c;
        bestLagBr = lag;
      }
    }

    const corrBrent1 = alignedCorr(rets, brentBrlRet, 1);

    // Lead-lag vs Brent in R$ (0..4 weeks: Brent leads pump diesel)
    let bestLagBrent = 1;
    let bestCorrBrent = -2;
    for (const lag of [0, 1, 2, 3, 4]) {
      const c = alignedCorr(rets, brentBrlRet, lag);
      if (c > bestCorrBrent) {
        bestCorrBrent = c;
        bestLagBrent = lag;
      }
    }

    // Immediate pass-through speed blends lag timing + strength of 1-week Brent transmission
    const passThroughSpeed: 'rapido' | 'sincrono' | 'lento' =
      bestLagBrent <= 1 && corrBrent1 >= 0.43
        ? 'rapido'
        : bestLagBrent >= 2 || corrBrent1 < 0.32 || corrBr0 < 0.65
          ? 'lento'
          : 'sincrono';

    return {
      key,
      id,
      level,
      nome,
      sigla,
      parentName,
      currentPrice: round3(endP),
      startPrice: round3(startP),
      cumulativeChangePct: round2(((endP - startP) / startP) * 100),
      cumulativeChangeAbs: round3(endP - startP),
      volatilityPct: round2(stdDev(cleanRets) * 100),
      spreadVsBrazilAbs: round3(endP - brEnd),
      spreadVsBrazilPct: round2(((endP - brEnd) / brEnd) * 100),
      corrWithBrazil: round2(corrBr0),
      corrWithBrentBrl: round2(corrBrent1),
      bestLagBrazil: bestLagBr,
      bestLagBrent,
      bestCorrBrent: round2(bestCorrBrent),
      passThroughSpeed,
      prices: filled.map(round3),
      base100: toBase100(filled),
    };
  };

  const brazilEntity = analyzeEntity('BR', 0, 'brazil', 'Brasil', 'BR', 'Nacional', brFilled);

  const regionEntities: EntitySummary[] = regions.map((r) => {
    const raw = weeks.map((wk) => {
      const v = regAgg.get(`${r.id}:${wk}`);
      return v ? v.s / v.c : null;
    });
    return analyzeEntity(`REG_${r.id}`, r.id, 'region', r.nome, r.sigla, 'Brasil', fillSeries(raw));
  });

  const stateEntities: EntitySummary[] = states.map((s) => {
    const raw = weeks.map((wk) => {
      const v = stAgg.get(`${s.id}:${wk}`);
      return v ? v.s / v.c : null;
    });
    return analyzeEntity(
      `UF_${s.id}`,
      s.id,
      'state',
      s.nome,
      s.sigla,
      regionNameById.get(s.regionId) ?? '',
      fillSeries(raw)
    );
  });

  // Correlation matrix builder
  const buildMatrix = (
    nodes: { key: string; label: string; shortLabel: string; rets: (number | null)[] }[]
  ) => {
    const cells: number[][] = [];
    for (let i = 0; i < nodes.length; i++) {
      const row: number[] = [];
      for (let j = 0; j < nodes.length; j++) {
        row.push(i === j ? 1 : round2(alignedCorr(nodes[i].rets, nodes[j].rets, 0)));
      }
      cells.push(row);
    }
    return {
      labels: nodes.map((n) => ({ key: n.key, label: n.label, shortLabel: n.shortLabel })),
      cells,
    };
  };

  // Region Correlation Matrix (Brasil + 5 Regiões + Brent R$ + Dólar)
  const regionMatrixNodes = [
    { key: 'BR', label: 'Brasil', shortLabel: 'BR', rets: brRet },
    ...regionEntities.map((r) => ({
      key: r.key,
      label: r.nome,
      shortLabel: r.sigla,
      rets: weeklyReturns(r.prices),
    })),
    { key: 'BRENT_BRL', label: 'Brent (R$)', shortLabel: 'Brent R$', rets: brentBrlRet },
    { key: 'USD_BRL', label: 'Dólar PTAX', shortLabel: 'Dólar', rets: usdRet },
  ];

  // Key States Correlation Matrix (Brasil + 9 major/diverse states + active focusStateId if different + Brent R$ + Dólar)
  const majorSiglas = ['SP', 'MG', 'RJ', 'PR', 'RS', 'BA', 'MT', 'GO', 'PA'];
  const selectedStatesForMatrix = stateEntities.filter(
    (s) => majorSiglas.includes(s.sigla) || s.id === options.focusStateId
  ).slice(0, 10);

  const stateMatrixNodes = [
    { key: 'BR', label: 'Brasil', shortLabel: 'BR', rets: brRet },
    ...selectedStatesForMatrix.map((s) => ({
      key: s.key,
      label: `${s.nome} (${s.sigla})`,
      shortLabel: s.sigla,
      rets: weeklyReturns(s.prices),
    })),
    { key: 'BRENT_BRL', label: 'Brent (R$)', shortLabel: 'Brent R$', rets: brentBrlRet },
    { key: 'USD_BRL', label: 'Dólar PTAX', shortLabel: 'Dólar', rets: usdRet },
  ];

  // Multi-line chart data payload: compact map of series arrays keyed by entity key
  const seriesLookup: Record<
    string,
    { key: string; label: string; shortLabel: string; level: string; prices: number[]; base100: number[] }
  > = {
    BR: {
      key: 'BR',
      label: 'Brasil (Média)',
      shortLabel: 'Brasil',
      level: 'brazil',
      prices: brazilEntity.prices,
      base100: brazilEntity.base100,
    },
  };

  for (const r of regionEntities) {
    seriesLookup[r.key] = {
      key: r.key,
      label: `Região ${r.nome}`,
      shortLabel: r.nome,
      level: 'region',
      prices: r.prices,
      base100: r.base100,
    };
  }
  for (const s of stateEntities) {
    seriesLookup[s.key] = {
      key: s.key,
      label: `${s.nome} (${s.sigla})`,
      shortLabel: s.sigla,
      level: 'state',
      prices: s.prices,
      base100: s.base100,
    };
  }

  // Also expose Brent R$/L normalized Base 100 so users can overlay Brent right on the growth chart!
  seriesLookup['BRENT_BRL'] = {
    key: 'BRENT_BRL',
    label: 'Petróleo Brent (em R$/L)',
    shortLabel: 'Brent R$',
    level: 'macro',
    prices: brentBrlArr.map(round3),
    base100: toBase100(brentBrlArr),
  };

  const stripArrays = ({ prices: _p, base100: _b, ...rest }: EntitySummary) => rest;

  const result = {
    windowWeeks: weeks.length,
    startWeek: weeks[0] ?? null,
    endWeek: weeks[weeks.length - 1] ?? null,
    weeks,
    weekLabels,
    brazil: stripArrays(brazilEntity),
    regions: regionEntities.map(stripArrays),
    states: stateEntities.map(stripArrays),
    matrices: {
      regions: buildMatrix(regionMatrixNodes),
      states: buildMatrix(stateMatrixNodes),
    },
    series: seriesLookup,
  };

  if (relationsCache.size > 40) relationsCache.clear();
  relationsCache.set(cacheKey, { syncKey, value: result });
  return result;
}
