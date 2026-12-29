import { db } from '../db.js';
import {
  addDays,
  fitRidge,
  getForecastAnalysis,
  holtDampedStep,
  holtMultiStep,
  mondayOf,
  pearsonCorr,
  predictRidge,
  round2,
  round3,
  shortWeekLabel,
  weekOfYear,
  type RidgeModel,
} from './forecast.js';
import type { LatamCountryCode } from './latamGeo.js';
import { getArgentinaFadeeacAnalytics } from './fadeeacAnalytics.js';
import { getArgentinaWeeklyBenchmark, getLatamSyncStatus, LATAM_COUNTRY_META } from './latamSync.js';
import { getLatamFxSnapshot } from './macroSync.js';
import { getAllMarketProfiles, getCountryMarketProfile } from './marketProfiles.js';
import { buildFreightAndRiskStudy } from './freightRiskStudy.js';
import { getNewsIntelligence } from './newsIntel.js';

const BARREL_LITERS = 158.9873;

export interface LatamFilterOptions {
  product?: string; // 'ALL' | 'DIESEL' | 'DIESEL S10'
  brand?: string;   // 'ALL' or exact brand
  admin1Code?: string;
}

function getLatestSnapshotDate(country: LatamCountryCode): string | null {
  const row = db
    .prepare('SELECT MAX(snapshot_date) AS max_snap FROM latam_fuel_prices WHERE country = ?')
    .get(country) as { max_snap: string | null } | undefined;
  return row?.max_snap ?? null;
}

function buildLatamWhere(
  country: LatamCountryCode,
  snapshotDate: string,
  opts: LatamFilterOptions,
  includeAdmin1 = true
): { sql: string; params: (string | number)[] } {
  const clauses = ['country = ?', 'snapshot_date = ?'];
  const params: (string | number)[] = [country, snapshotDate];

  if (opts.product && opts.product !== 'ALL') {
    clauses.push('product = ?');
    params.push(opts.product);
  }
  if (opts.brand && opts.brand !== 'ALL') {
    clauses.push('brand = ?');
    params.push(opts.brand);
  }
  if (includeAdmin1 && opts.admin1Code) {
    clauses.push('admin1_code = ?');
    params.push(opts.admin1Code);
  }

  return { sql: `WHERE ${clauses.join(' AND ')}`, params };
}

export function getLatamCountryDashboard(country: LatamCountryCode, opts: LatamFilterOptions = {}) {
  const meta = LATAM_COUNTRY_META[country];
  const syncStatus = getLatamSyncStatus(country);
  const fx = getLatamFxSnapshot();
  const rate = fx.rates[country];
  const latestSnap = getLatestSnapshotDate(country);

  const admin1List = db
    .prepare('SELECT code, name FROM latam_admin1 WHERE country = ? ORDER BY name')
    .all(country) as { code: string; name: string }[];

  const weeklyBenchmark = country === 'AR' ? getArgentinaWeeklyBenchmark() : null;

  if (!latestSnap) {
    return {
      country,
      meta,
      marketProfile: getCountryMarketProfile(country),
      syncStatus,
      weeklyBenchmark,
      fxRate: rate,
      hasData: false,
      snapshotDate: null,
      snapshotWeeksCount: 0,
      filtersMeta: { products: [] as string[], brands: [] as { value: string; count: number }[], admin1: admin1List },
      summary: null,
      map: {
        domain: null,
        coveredCount: 0,
        totalEntities: admin1List.length,
        items: admin1List.map((a) => ({
          code: a.code,
          name: a.name,
          hasData: false,
          avgPrice: null,
          minPrice: null,
          maxPrice: null,
          stationCount: 0,
          localityCount: 0,
        })),
      },
      ranking: [],
    };
  }

  const histWeeksRow = db
    .prepare("SELECT COUNT(*) AS w_cnt FROM latam_price_history WHERE country = ? AND admin1_code = 'ALL'")
    .get(country) as { w_cnt: number };
  const snapWeeksRow = db
    .prepare("SELECT COUNT(DISTINCT strftime('%Y-%W', snapshot_date)) AS w_cnt FROM latam_fuel_prices WHERE country = ?")
    .get(country) as { w_cnt: number };
  const totalHistWeeks = Math.max(Number(histWeeksRow.w_cnt ?? 0), Number(snapWeeksRow.w_cnt ?? 0));

  const products = (
    db
      .prepare('SELECT DISTINCT product FROM latam_fuel_prices WHERE country = ? AND snapshot_date = ? ORDER BY product')
      .all(country, latestSnap) as { product: string }[]
  ).map((r) => r.product);

  const brands = (
    db
      .prepare(`
        SELECT brand AS value, COUNT(*) AS count
        FROM latam_fuel_prices
        WHERE country = ? AND snapshot_date = ?
        GROUP BY brand
        ORDER BY count DESC
        LIMIT 30
      `)
      .all(country, latestSnap) as { value: string; count: number }[]
  ).map((b) => ({ value: b.value, count: Number(b.count) }));

  // Summary for active scope (country or selected admin1)
  const scopeWhere = buildLatamWhere(country, latestSnap, opts, true);
  const natWhere = buildLatamWhere(country, latestSnap, opts, false);

  const sumRow = db
    .prepare(`
      SELECT AVG(price_local) AS avg_p,
             MIN(price_local) AS min_p,
             MAX(price_local) AS max_p,
             COUNT(DISTINCT station_id) AS st_cnt,
             COUNT(*) AS sample_cnt,
             COUNT(DISTINCT COALESCE(locality, admin1_code)) AS loc_cnt,
             MAX(collected_date) AS latest_col
      FROM latam_fuel_prices
      ${scopeWhere.sql}
    `)
    .get(...scopeWhere.params) as {
      avg_p: number | null;
      min_p: number | null;
      max_p: number | null;
      st_cnt: number;
      sample_cnt: number;
      loc_cnt: number;
      latest_col: string | null;
    };

  const natRow = db
    .prepare(`SELECT AVG(price_local) AS avg_p FROM latam_fuel_prices ${natWhere.sql}`)
    .get(...natWhere.params) as { avg_p: number | null };

  const cheapest = db
    .prepare(`
      SELECT price_local, station_name, brand, admin1_name, locality
      FROM latam_fuel_prices
      ${scopeWhere.sql}
      ORDER BY price_local ASC LIMIT 1
    `)
    .get(...scopeWhere.params) as
    | { price_local: number; station_name: string; brand: string; admin1_name: string; locality: string | null }
    | undefined;

  const priciest = db
    .prepare(`
      SELECT price_local, station_name, brand, admin1_name, locality
      FROM latam_fuel_prices
      ${scopeWhere.sql}
      ORDER BY price_local DESC LIMIT 1
    `)
    .get(...scopeWhere.params) as
    | { price_local: number; station_name: string; brand: string; admin1_name: string; locality: string | null }
    | undefined;

  // Map data aggregated by ADM1 (always nationwide for full choropleth)
  const adminAggRows = db
    .prepare(`
      SELECT admin1_code AS code,
             AVG(price_local) AS avg_p,
             MIN(price_local) AS min_p,
             MAX(price_local) AS max_p,
             COUNT(DISTINCT station_id) AS st_cnt,
             COUNT(DISTINCT locality) AS loc_cnt
      FROM latam_fuel_prices
      ${natWhere.sql}
      AND admin1_code IS NOT NULL
      GROUP BY admin1_code
    `)
    .all(...natWhere.params) as {
      code: string;
      avg_p: number;
      min_p: number;
      max_p: number;
      st_cnt: number;
      loc_cnt: number;
    }[];

  const aggMap = new Map(adminAggRows.map((r) => [r.code, r]));

  const mapItems = admin1List.map((a) => {
    const r = aggMap.get(a.code);
    return {
      code: a.code,
      name: a.name,
      hasData: Boolean(r && r.st_cnt > 0),
      avgPrice: r ? round2(r.avg_p) : null,
      minPrice: r ? round2(r.min_p) : null,
      maxPrice: r ? round2(r.max_p) : null,
      stationCount: r ? Number(r.st_cnt) : 0,
      localityCount: r ? Number(r.loc_cnt) : 0,
    };
  });

  const priced = mapItems.filter((i) => i.hasData && i.avgPrice !== null);
  const domain =
    priced.length > 0
      ? {
          min: round2(Math.min(...priced.map((i) => i.avgPrice!))),
          max: round2(Math.max(...priced.map((i) => i.avgPrice!))),
          avg: round2(priced.reduce((s, i) => s + i.avgPrice!, 0) / priced.length),
        }
      : null;

  const natAvg = natRow.avg_p ? round2(natRow.avg_p) : null;
  const activeAdmin1 = opts.admin1Code
    ? admin1List.find((a) => a.code === opts.admin1Code) ?? null
    : null;

  const ranking = priced
    .map((item) => ({
      code: item.code,
      name: item.name,
      avgPrice: item.avgPrice!,
      minPrice: item.minPrice,
      maxPrice: item.maxPrice,
      stationCount: item.stationCount,
      diffFromNatPct:
        natAvg && natAvg > 0 ? round2(((item.avgPrice! - natAvg) / natAvg) * 100) : null,
    }))
    .sort((a, b) => a.avgPrice - b.avgPrice);

  const avgP = sumRow.avg_p !== null ? round2(sumRow.avg_p) : null;
  const minP = sumRow.min_p !== null ? round2(sumRow.min_p) : null;
  const maxP = sumRow.max_p !== null ? round2(sumRow.max_p) : null;

  return {
    country,
    meta,
    marketProfile: getCountryMarketProfile(country),
    syncStatus,
    weeklyBenchmark,
    fxRate: rate,
    hasData: Number(sumRow.sample_cnt ?? 0) > 0,
    snapshotDate: latestSnap,
    snapshotWeeksCount: totalHistWeeks,
    activeAdmin1,
    filtersMeta: {
      products,
      brands,
      admin1: admin1List,
    },
    summary: {
      scopeName: activeAdmin1 ? `${activeAdmin1.name} · ${meta.name}` : meta.name,
      avgPrice: avgP,
      minPrice: minP,
      maxPrice: maxP,
      spread: minP !== null && maxP !== null ? round2(maxP - minP) : null,
      stationCount: Number(sumRow.st_cnt ?? 0),
      sampleCount: Number(sumRow.sample_cnt ?? 0),
      localityCount: Number(sumRow.loc_cnt ?? 0),
      nationalAvgPrice: natAvg,
      diffFromNationalPct:
        avgP !== null && natAvg && natAvg > 0 ? round2(((avgP - natAvg) / natAvg) * 100) : null,
      latestCollectedDate: sumRow.latest_col,
      cheapestContext: cheapest
        ? {
            price: round2(cheapest.price_local),
            station: cheapest.station_name,
            location: [cheapest.locality, cheapest.admin1_name].filter(Boolean).join(' · '),
            brand: cheapest.brand,
          }
        : null,
      priciestContext: priciest
        ? {
            price: round2(priciest.price_local),
            station: priciest.station_name,
            location: [priciest.locality, priciest.admin1_name].filter(Boolean).join(' · '),
            brand: priciest.brand,
          }
        : null,
    },
    map: {
      domain,
      coveredCount: priced.length,
      totalEntities: admin1List.length,
      items: mapItems,
    },
    ranking,
  };
}

export function getLatamStations(
  country: LatamCountryCode,
  opts: LatamFilterOptions & {
    search?: string;
    sortBy?: 'price_asc' | 'price_desc' | 'name_asc';
    limit?: number;
    offset?: number;
  } = {}
) {
  const latestSnap = getLatestSnapshotDate(country);
  if (!latestSnap) {
    return { total: 0, limit: 25, offset: 0, items: [] };
  }
  const where = buildLatamWhere(country, latestSnap, opts, true);
  const clauses = [where.sql.replace(/^WHERE\s+/i, '')];
  const params = [...where.params];

  if (opts.search && opts.search.trim()) {
    const q = `%${opts.search.trim().toUpperCase()}%`;
    clauses.push("(UPPER(station_name) LIKE ? OR UPPER(brand) LIKE ? OR UPPER(COALESCE(locality, '')) LIKE ? OR UPPER(COALESCE(address, '')) LIKE ? OR UPPER(admin1_name) LIKE ?)");
    params.push(q, q, q, q, q);
  }
  const finalWhere = `WHERE ${clauses.join(' AND ')}`;
  const orderSql =
    opts.sortBy === 'price_desc'
      ? 'price_local DESC, station_name ASC'
      : opts.sortBy === 'name_asc'
        ? 'station_name ASC, price_local ASC'
        : 'price_local ASC, station_name ASC';
  const limit = Math.min(Math.max(opts.limit ?? 25, 1), 100);
  const offset = Math.max(opts.offset ?? 0, 0);

  const countRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM latam_fuel_prices ${finalWhere}`)
    .get(...params) as { cnt: number };

  const rows = db
    .prepare(`
      SELECT id, admin1_code AS admin1Code, admin1_name AS admin1Name, locality,
             station_id AS stationId, station_name AS stationName, brand, address,
             product, price_local AS priceLocal, currency, collected_date AS collectedDate
      FROM latam_fuel_prices
      ${finalWhere}
      ORDER BY ${orderSql}
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset) as {
      id: number;
      admin1Code: string | null;
      admin1Name: string;
      locality: string | null;
      stationId: string;
      stationName: string;
      brand: string;
      address: string | null;
      product: string;
      priceLocal: number;
      currency: string;
      collectedDate: string;
    }[];

  return {
    total: Number(countRow.cnt ?? 0),
    limit,
    offset,
    items: rows.map((r) => ({ ...r, priceLocal: round2(r.priceLocal) })),
  };
}

export function buildLatamExportCsv(country: LatamCountryCode, opts: LatamFilterOptions = {}) {
  const dash = getLatamCountryDashboard(country, opts);
  const fx = dash.fxRate;
  const header = [
    'Pais',
    'Codigo',
    dash.meta.admin1Label,
    `Preco Medio (${dash.meta.currency}/L)`,
    'Preco Medio (USD/L)',
    'Preco Medio (BRL/L)',
    `Minimo (${dash.meta.currency}/L)`,
    `Maximo (${dash.meta.currency}/L)`,
    'Postos Pesquisados',
    'Data Snapshot',
  ];

  const fmt = (v: number | null, d = 2) => (v === null ? '' : v.toFixed(d).replace('.', ','));
  const rows = dash.map.items
    .filter((i) => i.hasData && i.avgPrice !== null)
    .sort((a, b) => a.avgPrice! - b.avgPrice!)
    .map((i) =>
      [
        dash.meta.name,
        i.code,
        i.name,
        fmt(i.avgPrice, 2),
        fmt(i.avgPrice! * fx.toUsd, 3),
        fmt(i.avgPrice! * fx.toBrl, 2),
        fmt(i.minPrice, 2),
        fmt(i.maxPrice, 2),
        i.stationCount,
        dash.snapshotDate ?? '',
      ].join(';')
    );

  return {
    filename: `diesel-${country.toLowerCase()}-${dash.snapshotDate ?? 'atual'}.csv`,
    content: '\uFEFF' + [header.join(';'), ...rows].join('\r\n'),
  };
}

// =========================================================================
// LATAM Historical Time Series (24m Weekly / Monthly for Mapa & Preços tab)
// =========================================================================
const MONTH_PT_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function monthLabelPt(ym: string): string {
  const m = Number(ym.slice(5, 7)) - 1;
  return `${MONTH_PT_SHORT[m] ?? ym.slice(5, 7)}/${ym.slice(2, 4)}`;
}

export function getLatamTimeSeries(
  country: LatamCountryCode,
  opts: { admin1Code?: string; granularity?: 'week' | 'month' } = {}
) {
  const meta = LATAM_COUNTRY_META[country];
  const granularity = opts.granularity === 'month' ? 'month' : 'week';
  const admin1Code = opts.admin1Code || undefined;

  const admin1Row = admin1Code
    ? (db
        .prepare('SELECT code, name FROM latam_admin1 WHERE country = ? AND code = ?')
        .get(country, admin1Code) as { code: string; name: string } | undefined)
    : undefined;

  const natRows = db
    .prepare(`
      SELECT week_start AS wk, avg_price AS avgP, min_price AS minP, max_price AS maxP,
             sample_count AS cnt, source
      FROM latam_price_history
      WHERE country = ? AND admin1_code = 'ALL'
      ORDER BY week_start ASC
    `)
    .all(country) as {
    wk: string;
    avgP: number;
    minP: number | null;
    maxP: number | null;
    cnt: number;
    source: string;
  }[];

  const scopeRows = admin1Code
    ? (db
        .prepare(`
          SELECT week_start AS wk, avg_price AS avgP, min_price AS minP, max_price AS maxP,
                 sample_count AS cnt, source
          FROM latam_price_history
          WHERE country = ? AND admin1_code = ?
          ORDER BY week_start ASC
        `)
        .all(country, admin1Code) as {
        wk: string;
        avgP: number;
        minP: number | null;
        maxP: number | null;
        cnt: number;
        source: string;
      }[])
    : natRows;

  const natByWk = new Map(natRows.map((r) => [r.wk, r]));
  const scopeByWk = new Map(scopeRows.map((r) => [r.wk, r]));
  const allWeeks = [...new Set([...natByWk.keys(), ...scopeByWk.keys()])].sort().slice(-112);

  if (granularity === 'week') {
    const points = allWeeks.map((wk) => {
      const s = scopeByWk.get(wk);
      const n = natByWk.get(wk);
      return {
        period: wk,
        label: shortWeekLabel(wk),
        scopeAvg: s ? round2(s.avgP) : null,
        nationalAvg: n ? round2(n.avgP) : null,
        minPrice: s?.minP !== null && s?.minP !== undefined ? round2(s.minP) : null,
        maxPrice: s?.maxP !== null && s?.maxP !== undefined ? round2(s.maxP) : null,
        sampleCount: s ? Number(s.cnt) : 0,
      };
    });

    return {
      country,
      granularity,
      scopeName: admin1Row ? admin1Row.name : meta.name,
      isNational: !admin1Code,
      sourceLabel: natRows.length > 0 ? natRows[0].source : meta.sourceName,
      weeksCount: natRows.length,
      points,
    };
  }

  // Monthly folding
  const byMonth = new Map<
    string,
    { sSum: number; sCnt: number; nSum: number; nCnt: number; minP: number | null; maxP: number | null; samples: number }
  >();
  for (const wk of allWeeks) {
    const ym = wk.slice(0, 7);
    let b = byMonth.get(ym);
    if (!b) {
      b = { sSum: 0, sCnt: 0, nSum: 0, nCnt: 0, minP: null, maxP: null, samples: 0 };
      byMonth.set(ym, b);
    }
    const s = scopeByWk.get(wk);
    const n = natByWk.get(wk);
    if (s) {
      b.sSum += s.avgP;
      b.sCnt += 1;
      b.samples += Number(s.cnt);
      if (s.minP !== null && (b.minP === null || s.minP < b.minP)) b.minP = s.minP;
      if (s.maxP !== null && (b.maxP === null || s.maxP > b.maxP)) b.maxP = s.maxP;
    }
    if (n) {
      b.nSum += n.avgP;
      b.nCnt += 1;
    }
  }

  const points = [...byMonth.keys()].sort().map((ym) => {
    const b = byMonth.get(ym)!;
    return {
      period: ym,
      label: monthLabelPt(ym),
      scopeAvg: b.sCnt > 0 ? round2(b.sSum / b.sCnt) : null,
      nationalAvg: b.nCnt > 0 ? round2(b.nSum / b.nCnt) : null,
      minPrice: b.minP !== null ? round2(b.minP) : null,
      maxPrice: b.maxP !== null ? round2(b.maxP) : null,
      sampleCount: b.samples,
    };
  });

  return {
    country,
    granularity,
    scopeName: admin1Row ? admin1Row.name : meta.name,
    isNational: !admin1Code,
    sourceLabel: natRows.length > 0 ? natRows[0].source : meta.sourceName,
    weeksCount: natRows.length,
    points,
  };
}

// =========================================================================
// LATAM Country Intelligence: Real Historical ML Ensemble + Macro 24m + What-If
// =========================================================================
function loadWeeklyMacro(series: string): Map<string, number> {
  const rows = db
    .prepare('SELECT data, valor FROM macro_indicators WHERE series = ? ORDER BY data ASC')
    .all(series) as { data: string; valor: number }[];
  const byWk = new Map<string, { s: number; c: number }>();
  for (const r of rows) {
    const wk = mondayOf(r.data);
    const cur = byWk.get(wk);
    if (!cur) byWk.set(wk, { s: r.valor, c: 1 });
    else {
      cur.s += r.valor;
      cur.c += 1;
    }
  }
  const res = new Map<string, number>();
  for (const [k, v] of byWk.entries()) res.set(k, v.s / v.c);
  return res;
}

function carryLookupWeeks(sortedWeeks: string[], map: Map<string, number>, fallback: number): number[] {
  const knownKeys = [...map.keys()].sort();
  let lastVal = fallback;
  if (knownKeys.length > 0 && sortedWeeks.length > 0) {
    for (const k of knownKeys) {
      if (k <= sortedWeeks[0]) lastVal = map.get(k)!;
      else break;
    }
    if (lastVal === fallback) lastVal = map.get(knownKeys[0])!;
  }
  return sortedWeeks.map((wk) => {
    const d = map.get(wk);
    if (d !== undefined) {
      lastVal = d;
      return d;
    }
    for (let i = knownKeys.length - 1; i >= 0; i--) {
      if (knownKeys[i] <= wk) {
        lastVal = map.get(knownKeys[i])!;
        break;
      }
    }
    return lastVal;
  });
}

function rollingMeanArr(arr: number[], endIdx: number, win: number): number {
  const start = Math.max(0, endIdx - win + 1);
  let s = 0;
  let c = 0;
  for (let i = start; i <= endIdx; i++) {
    s += arr[i];
    c++;
  }
  return c > 0 ? s / c : arr[endIdx];
}

function buildLatamFeatureVector(
  prices: number[],
  brentLocal: number[],
  fxs: number[],
  woys: number[],
  t: number
): number[] {
  const d1 = Math.log(prices[t - 1] / prices[t - 2]);
  const d2 = Math.log(prices[t - 2] / prices[t - 3]);
  const b1 = Math.log(brentLocal[t - 1] / brentLocal[t - 2]);
  const b2 = Math.log(brentLocal[t - 2] / brentLocal[t - 3]);
  const b3 = Math.log(brentLocal[t - 3] / brentLocal[t - 4]);
  const f1 = Math.log(fxs[t - 1] / fxs[t - 2]);
  const maB = rollingMeanArr(brentLocal, t - 1, 12);
  const maP = rollingMeanArr(prices, t - 1, 12);
  const parityGap = Math.log(brentLocal[t - 1] / maB) - Math.log(prices[t - 1] / maP);
  const angle = (2 * Math.PI * woys[t]) / 52;
  return [d1, d2, b1, b2, b3, f1, parityGap, Math.sin(angle), Math.cos(angle)];
}

/**
 * Chile-specific MEPCO 21-day feature vector:
 * Empirical lag analysis on CNE Chile series showed Brent/FX pass-through peaks at lag 3–4
 * (r_L4 = 0.44 vs r_L1 = 0.06) due to the statutory 21-day (3-week) MEPCO adjustment cadence.
 */
function buildChileMepcoFeatureVector(
  prices: number[],
  brentLocal: number[],
  fxs: number[],
  woys: number[],
  t: number
): number[] {
  const d1 = Math.log(prices[t - 1] / prices[t - 2]);
  const d2 = Math.log(prices[t - 2] / prices[t - 3]);
  const b2 = Math.log(brentLocal[t - 2] / brentLocal[t - 3]);
  const b3 = Math.log(brentLocal[t - 3] / brentLocal[t - 4]);
  const b4 = Math.log(brentLocal[t - 4] / brentLocal[t - 5]);
  const brent3w = Math.log(brentLocal[t - 1] / brentLocal[t - 4]);
  const fx3 = Math.log(fxs[t - 3] / fxs[t - 4]);
  const fx4 = Math.log(fxs[t - 4] / fxs[t - 5]);
  const maB = rollingMeanArr(brentLocal, t - 1, 12);
  const maP = rollingMeanArr(prices, t - 1, 12);
  const parityGap = Math.log(brentLocal[t - 1] / maB) - Math.log(prices[t - 1] / maP);

  // Weeks elapsed since last MEPCO step (>= 1.0% weekly change), normalized [0..1]
  let weeksSinceJump = 0;
  for (let k = 1; k <= 4 && t - k >= 1; k++) {
    const chg = Math.abs((prices[t - k] - prices[t - k - 1]) / prices[t - k - 1]);
    if (chg >= 0.01) {
      weeksSinceJump = k;
      break;
    }
    weeksSinceJump = k;
  }
  const mepcoDue = weeksSinceJump >= 3 ? 1 : 0;

  const angle = (2 * Math.PI * woys[t]) / 52;
  return [
    d1,
    d2,
    b2,
    b3,
    b4,
    brent3w,
    fx3,
    fx4,
    parityGap,
    mepcoDue * Math.sign(parityGap || 1),
    Math.sin(angle),
    Math.cos(angle),
  ];
}

function daysBetweenIso(a: string, b: string): number {
  const da = Date.parse(`${a}T00:00:00Z`);
  const dbMs = Date.parse(`${b}T00:00:00Z`);
  return Math.round((dbMs - da) / 86400000);
}

export function getLatamIntelligence(
  country: LatamCountryCode,
  opts: {
    admin1Code?: string;
    horizon?: number;
    fxTarget?: number;
    brentTarget?: number;
    shockPct?: number;
    ignoreCushion?: boolean;
  } = {}
) {
  const horizon = opts.horizon === 4 || opts.horizon === 12 ? opts.horizon : 8;
  const meta = LATAM_COUNTRY_META[country];
  const marketProfile = getCountryMarketProfile(country);
  const fx = getLatamFxSnapshot();
  const fxSeriesKey = country === 'MX' ? 'USD_MXN' : country === 'CL' ? 'USD_CLP' : 'USD_ARS';
  const rate = fx.rates[country];
  const latestSnap = getLatestSnapshotDate(country);

  // Macro 24m weekly series (Brent USD, Local FX, Brent in Local Currency per liter)
  const brentWk = loadWeeklyMacro('BRENT_USD');
  const fxWk = loadWeeklyMacro(fxSeriesKey);
  const allMacroWeeks = [...new Set([...brentWk.keys(), ...fxWk.keys()])].sort().slice(-104);

  let lastB = fx.BRENT_USD.value;
  let lastFx = rate.perUsd;
  const macroSeries = allMacroWeeks.map((wk) => {
    if (brentWk.has(wk)) lastB = brentWk.get(wk)!;
    if (fxWk.has(wk)) lastFx = fxWk.get(wk)!;
    const brentLocalLiter = (lastB * lastFx) / BARREL_LITERS;
    return {
      week: wk,
      label: shortWeekLabel(wk),
      brentUsd: round2(lastB),
      fxPerUsd: round2(lastFx),
      brentLocalLiter: round2(brentLocalLiter),
    };
  });

  // Load official historical weekly series (specific ADM1 if available with >=18w, else national 'ALL')
  const requestedAdmin1 = opts.admin1Code || 'ALL';
  let histSeriesRows = db
    .prepare(`
      SELECT week_start AS week, avg_price AS price, sample_count AS cnt, source
      FROM latam_price_history
      WHERE country = ? AND admin1_code = ?
      ORDER BY week_start ASC
    `)
    .all(country, requestedAdmin1) as { week: string; price: number; cnt: number; source: string }[];

  if (histSeriesRows.length < 18 && requestedAdmin1 !== 'ALL') {
    const natFallback = db
      .prepare(`
        SELECT week_start AS week, avg_price AS price, sample_count AS cnt, source
        FROM latam_price_history
        WHERE country = ? AND admin1_code = 'ALL'
        ORDER BY week_start ASC
      `)
      .all(country) as { week: string; price: number; cnt: number; source: string }[];
    if (natFallback.length > histSeriesRows.length) {
      histSeriesRows = natFallback;
    }
  }

  // Fallback to raw snapshots if latam_price_history hasn't been populated yet
  if (histSeriesRows.length === 0) {
    const snapClauses = ['country = ?'];
    const snapParams: (string | number)[] = [country];
    if (opts.admin1Code) {
      snapClauses.push('admin1_code = ?');
      snapParams.push(opts.admin1Code);
    }
    const rawSnaps = db
      .prepare(`
        SELECT snapshot_date AS date, AVG(price_local) AS avg_p, COUNT(DISTINCT station_id) AS st_cnt
        FROM latam_fuel_prices
        WHERE ${snapClauses.join(' AND ')}
        GROUP BY snapshot_date
        ORDER BY snapshot_date ASC
      `)
      .all(...snapParams) as { date: string; avg_p: number; st_cnt: number }[];
    histSeriesRows = rawSnaps.map((r) => ({
      week: mondayOf(r.date),
      price: r.avg_p,
      cnt: Number(r.st_cnt),
      source: meta.sourceName,
    }));
  }

  const trimmedHist = histSeriesRows.slice(-112);
  const distinctWeeks = trimmedHist.length;
  const currentPrice =
    trimmedHist.length > 0 ? round2(trimmedHist[trimmedHist.length - 1].price) : null;
  const currentDate =
    trimmedHist.length > 0 ? trimmedHist[trimmedHist.length - 1].week : latestSnap;

  const baseFx = rate.perUsd;
  const baseBrent = fx.BRENT_USD.value;
  const targetFx =
    typeof opts.fxTarget === 'number' && Number.isFinite(opts.fxTarget) && opts.fxTarget > 0
      ? opts.fxTarget
      : baseFx;
  const targetBrent =
    typeof opts.brentTarget === 'number' && Number.isFinite(opts.brentTarget) && opts.brentTarget > 20
      ? opts.brentTarget
      : baseBrent;
  const shockPct =
    typeof opts.shockPct === 'number' && Number.isFinite(opts.shockPct)
      ? Math.max(-25, Math.min(25, opts.shockPct))
      : 0;

  const ignoreCushion = Boolean(opts.ignoreCushion && marketProfile.hasCushionToggle);
  const hasOverride =
    opts.fxTarget !== undefined ||
    opts.brentTarget !== undefined ||
    (opts.shockPct !== undefined && opts.shockPct !== 0) ||
    ignoreCushion;

  // Country-specific structural elasticity calibrated from supply dependency & fiscal cushions:
  // - CL: ~95-100% import exposure (ENAP imports crude + diesel) with 21-day MEPCO step curve
  // - MX: ~42% imported but SHCP IEPS cushions ~65% of short-term shocks (0.16 w/ IEPS vs 0.42 w/o IEPS)
  // - AR: ~95-100% domestic (Vaca Muerta) -> lower direct Brent elasticity (0.12)
  const elasticity =
    ignoreCushion && marketProfile.noCushionElasticity !== null
      ? marketProfile.noCushionElasticity
      : marketProfile.baseSimulatorElasticity;
  const basePassCurve =
    country === 'CL'
      ? [0.12, 0.25, 0.55, 0.72, 0.88, 1.0] // MEPCO 21-day step cadence
      : [0.22, 0.45, 0.68, 0.85, 0.95, 1.0];
  const scenarioDeltaLog = Math.log((targetBrent * targetFx) / (baseBrent * baseFx));
  const shockCurve = [0.4, 0.78, 1.0];
  const baseWeek = currentDate ? mondayOf(currentDate) : mondayOf(new Date().toISOString().slice(0, 10));

  let mode: 'ml_ready' | 'structural_parity' = distinctWeeks >= 18 ? 'ml_ready' : 'structural_parity';
  let historyPoints: {
    week: string;
    label: string;
    actual: number;
    backtestPred: number | null;
    brentLocalLiter: number;
    fxPerUsd: number;
  }[] = [];
  let forecastPoints: {
    week: string;
    label: string;
    basePredicted: number;
    predicted: number;
    low80: number;
    high80: number;
    low95: number;
    high95: number;
  }[] = [];
  let modelMetrics: {
    mape: number;
    rmse: number;
    mae: number;
    r2: number;
    directionalAccuracy: number;
    backtestWeeks: number;
    trainingWeeks: number;
    ridgeWeightPct: number;
    holtWeightPct: number;
  } | null = null;
  let featureImportance: {
    key: string;
    label: string;
    weightPct: number;
    correlation: number;
    direction: 'alta' | 'queda' | 'neutro';
    description: string;
  }[] = [];

  if (mode === 'ml_ready' && currentPrice !== null) {
    const weeks = trimmedHist.map((r) => r.week);
    const prices = trimmedHist.map((r) => r.price);
    const brentArr = carryLookupWeeks(weeks, brentWk, baseBrent);
    const fxArr = carryLookupWeeks(weeks, fxWk, baseFx);
    const brentLocalArr = weeks.map((_, i) => (brentArr[i] * fxArr[i]) / BARREL_LITERS);
    const woys = weeks.map((w) => weekOfYear(w));

    const isChileMepco = country === 'CL';
    const minStartIdx = isChileMepco ? 5 : 4;
    const featFn = isChileMepco ? buildChileMepcoFeatureVector : buildLatamFeatureVector;

    // Only include consecutive weekly transitions (skip large multi-week source gaps)
    const validSampleIdx: number[] = [];
    for (let t = minStartIdx; t < weeks.length; t++) {
      if (daysBetweenIso(weeks[t - 1], weeks[t]) <= 21 && daysBetweenIso(weeks[t - 2], weeks[t - 1]) <= 21) {
        validSampleIdx.push(t);
      }
    }

    if (validSampleIdx.length >= 16) {
      const btCount = Math.min(22, Math.max(8, Math.floor(validSampleIdx.length * 0.28)));
      const btIndices = validSampleIdx.slice(-btCount);
      const lambdas = [0.8, 2.5, 6.0, 15.0];

      // Tune Ridge lambda via walk-forward
      let bestLambda = 2.5;
      let bestRidgeSe = Number.POSITIVE_INFINITY;
      let bestRidgePreds: number[] = [];

      for (const lam of lambdas) {
        let se = 0;
        const preds: number[] = [];
        for (const t of btIndices) {
          const trainIdx = validSampleIdx.filter((idx) => idx < t);
          if (trainIdx.length < 8) {
            preds.push(prices[t - 1]);
            continue;
          }
          const X = trainIdx.map((idx) => featFn(prices, brentLocalArr, fxArr, woys, idx));
          const y = trainIdx.map((idx) => Math.log(prices[idx] / prices[idx - 1]));
          const mdl = fitRidge(X, y, lam);
          const yhat = predictRidge(mdl, featFn(prices, brentLocalArr, fxArr, woys, t));
          const pHat = prices[t - 1] * Math.exp(yhat);
          preds.push(pHat);
          se += (pHat - prices[t]) ** 2;
        }
        if (se < bestRidgeSe) {
          bestRidgeSe = se;
          bestLambda = lam;
          bestRidgePreds = preds;
        }
      }

      // Holt-Winters damped predictions over same walk-forward indices
      const holtCfg = { alpha: 0.55, beta: 0.18, phi: 0.85 };
      const holtPreds = btIndices.map((t) => {
        const sub = prices.slice(0, t);
        return holtDampedStep(sub, holtCfg.alpha, holtCfg.beta, holtCfg.phi).nextPred;
      });

      // Optimal blend weight between Ridge and Holt-Winters
      let bestW = 0.65;
      let bestBlendSe = Number.POSITIVE_INFINITY;
      for (let w = 0.25; w <= 0.9; w += 0.05) {
        let se = 0;
        for (let i = 0; i < btIndices.length; i++) {
          const pred = w * bestRidgePreds[i] + (1 - w) * holtPreds[i];
          se += (pred - prices[btIndices[i]]) ** 2;
        }
        if (se < bestBlendSe) {
          bestBlendSe = se;
          bestW = Math.round(w * 100) / 100;
        }
      }

      // Compute out-of-sample walk-forward metrics
      const backtestPredByWeek = new Map<string, number>();
      let sumAe = 0;
      let sumSe = 0;
      let sumApe = 0;
      let dirHits = 0;
      let dirTotal = 0;
      const actualBt: number[] = [];
      const logResiduals: number[] = [];

      for (let i = 0; i < btIndices.length; i++) {
        const t = btIndices[i];
        const actual = prices[t];
        const prev = prices[t - 1];
        const pred = bestW * bestRidgePreds[i] + (1 - bestW) * holtPreds[i];
        backtestPredByWeek.set(weeks[t], round2(pred));

        const err = pred - actual;
        sumAe += Math.abs(err);
        sumSe += err * err;
        sumApe += Math.abs(err / actual) * 100;
        actualBt.push(actual);
        logResiduals.push(Math.log(actual / pred));

        const actualDir = actual - prev;
        const predDir = pred - prev;
        if (Math.abs(actualDir) > 1e-6) {
          dirTotal++;
          if (Math.abs(predDir) > 1e-6 && actualDir * predDir > 0) dirHits++;
        }
      }

      const nBt = Math.max(1, btIndices.length);
      const meanAct = actualBt.reduce((s, v) => s + v, 0) / nBt;
      const ssTot = actualBt.reduce((s, v) => s + (v - meanAct) ** 2, 0);
      const r2 = ssTot > 1e-9 ? Math.max(-1, 1 - sumSe / ssTot) : 0;

      const meanRes = logResiduals.reduce((s, v) => s + v, 0) / nBt;
      const varRes = logResiduals.reduce((s, v) => s + (v - meanRes) ** 2, 0) / Math.max(1, nBt - 1);
      const stepResidualStd = Math.max(0.005, Math.min(0.035, Math.sqrt(varRes)));

      modelMetrics = {
        mape: round2(sumApe / nBt),
        rmse: round3(Math.sqrt(sumSe / nBt)),
        mae: round3(sumAe / nBt),
        r2: round2(r2),
        directionalAccuracy: dirTotal > 0 ? round2((dirHits / dirTotal) * 100) : 50,
        backtestWeeks: nBt,
        trainingWeeks: weeks.length,
        ridgeWeightPct: Math.round(bestW * 100),
        holtWeightPct: Math.round((1 - bestW) * 100),
      };

      // Fit full Ridge + Holt on all valid samples
      const fullX = validSampleIdx.map((idx) => featFn(prices, brentLocalArr, fxArr, woys, idx));
      const fullY = validSampleIdx.map((idx) => Math.log(prices[idx] / prices[idx - 1]));
      const fullRidge: RidgeModel = fitRidge(fullX, fullY, bestLambda);
      const fullHolt = holtDampedStep(prices, holtCfg.alpha, holtCfg.beta, holtCfg.phi);

      // Feature importance grouped cleanly into 5 economic drivers
      const featGroups: { key: string; label: string; indices: number[]; desc: string }[] = isChileMepco
        ? [
            {
              key: 'brent_local',
              label: `Petróleo Brent em CLP (Ciclo MEPCO 2–4 sem.)`,
              indices: [2, 3, 4, 5],
              desc: 'Variação acumulada de 3 semanas e lags 2–4 do Brent em CLP (capturando o repasse de 21 dias do MEPCO)',
            },
            {
              key: 'parity',
              label: 'Gap de Paridade & Gatilho MEPCO (21d)',
              indices: [8, 9],
              desc: 'Defasagem frente à paridade internacional (USGC) combinada com o ciclo de 3 semanas do MEPCO',
            },
            {
              key: 'fx',
              label: 'Câmbio USD/CLP (Lags 3–4 sem.)',
              indices: [6, 7],
              desc: 'Repasse cambial defasado pela janela de paridade semanal da CNE/ENAP',
            },
            {
              key: 'momentum',
              label: 'Variação Recente na Bomba (Ciclo MEPCO)',
              indices: [0, 1],
              desc: 'Mede se o preço nos postos mudou nas últimas semanas — refletindo a continuidade gradual entre cada janela de reajuste de 21 dias do MEPCO.',
            },
            {
              key: 'season',
              label: 'Época do Ano (Ciclo de Demanda & Frete)',
              indices: [10, 11],
              desc: 'Captura padrões que se repetem todo ano na mesma época (mineração, transporte e logística no Chile). Mesmo com efeito pequeno por semana (~0,1%), acumula mês a mês.',
            },
          ]
        : [
            {
              key: 'brent_local',
              label: `Petróleo Brent (em ${meta.currency})`,
              indices: [2, 3, 4],
              desc: `Variação do barril Brent convertido para ${meta.currency} (lags de 1 a 3 semanas)`,
            },
            {
              key: 'momentum',
              label: 'Variação das Últimas 2 Semanas (Na Bomba)',
              indices: [0, 1],
              desc: 'Mede se o preço nos postos já subiu ou caiu nas últimas 2 semanas. Como o repasse nos postos é gradual, um movimento recém-iniciado tende a continuar na semana seguinte.',
            },
            {
              key: 'parity',
              label: 'Gap de Paridade (Repasse)',
              indices: [6],
              desc: `Defasagem acumulada entre a bomba e a média móvel do Brent em ${meta.currency}`,
            },
            {
              key: 'fx',
              label: `Câmbio USD/${meta.currency}`,
              indices: [5],
              desc: `Pressão direta da taxa de câmbio local frente ao dólar americano`,
            },
            {
              key: 'season',
              label: 'Época do Ano (Ciclo de Demanda & Frete)',
              indices: [7, 8],
              desc: 'Captura padrões que se repetem todo ano na mesma época (picos logísticos, turismo e virada fiscal). Embora o ajuste por semana seja pequeno (~0,1%), acumula ao longo dos meses.',
            },
          ];

      const rawWeights = featGroups.map((g) => {
        const wSum = g.indices.reduce((s, idx) => s + Math.abs(fullRidge.weights[idx] ?? 0), 0);
        const colVals = fullX.map((row) => g.indices.reduce((s, idx) => s + row[idx], 0));
        const corr = pearsonCorr(colVals, fullY);
        const lastRow = fullX[fullX.length - 1];
        const signedContrib = g.indices.reduce((s, idx) => {
          const z =
            fullRidge.stds[idx] === 1 && Math.abs(lastRow[idx] - fullRidge.means[idx]) < 1e-9
              ? 0
              : (lastRow[idx] - fullRidge.means[idx]) / fullRidge.stds[idx];
          return s + (fullRidge.weights[idx] ?? 0) * z;
        }, 0);
        return { g, wSum, corr, signedContrib };
      });
      const totalW = rawWeights.reduce((s, r) => s + r.wSum, 0) || 1;
      featureImportance = rawWeights
        .map(({ g, wSum, corr, signedContrib }) => ({
          key: g.key,
          label: g.label,
          weightPct: round2((wSum / totalW) * 100),
          correlation: round2(corr),
          direction: (signedContrib > 0.0008 ? 'alta' : signedContrib < -0.0008 ? 'queda' : 'neutro') as
            | 'alta'
            | 'queda'
            | 'neutro',
          description: g.desc,
        }))
        .sort((a, b) => b.weightPct - a.weightPct);

      // Build historical output array
      historyPoints = weeks.map((wk, i) => ({
        week: wk,
        label: shortWeekLabel(wk),
        actual: round2(prices[i]),
        backtestPred: backtestPredByWeek.get(wk) ?? null,
        brentLocalLiter: round2(brentLocalArr[i]),
        fxPerUsd: round2(fxArr[i]),
      }));

      // Iterative multi-step base ML projection + clean non-decaying What-If multiplier overlay
      const simPrices = [...prices];
      const simBrentLocal = [...brentLocalArr];
      const simFx = [...fxArr];
      const simWoys = [...woys];
      const spotBrentLocal = (baseBrent * baseFx) / BARREL_LITERS;

      for (let h = 1; h <= horizon; h++) {
        const wk = addDays(baseWeek, h * 7);
        simBrentLocal.push(spotBrentLocal);
        simFx.push(baseFx);
        simWoys.push(weekOfYear(wk));

        const t = simPrices.length;
        const feat = featFn(simPrices, simBrentLocal, simFx, simWoys, t);
        const ridgeRet = predictRidge(fullRidge, feat);
        const ridgeNext = simPrices[t - 1] * Math.exp(ridgeRet);
        const holtNext = holtMultiStep(fullHolt.level, fullHolt.trend, holtCfg.phi, h);
        const baseP = bestW * ridgeNext + (1 - bestW) * holtNext;
        simPrices.push(baseP);

        const fracBase = basePassCurve[Math.min(h - 1, basePassCurve.length - 1)];
        const scenMacroFactor =
          Math.abs(scenarioDeltaLog) > 0.0005 ? Math.exp(scenarioDeltaLog * elasticity * fracBase) : 1;
        const shockFactor =
          Math.abs(shockPct) > 0.01
            ? 1 + (shockPct / 100) * shockCurve[Math.min(h - 1, shockCurve.length - 1)]
            : 1;
        const finalP = baseP * scenMacroFactor * shockFactor;
        const sigH = stepResidualStd * Math.sqrt(h);

        forecastPoints.push({
          week: wk,
          label: shortWeekLabel(wk),
          basePredicted: round2(baseP),
          predicted: round2(finalP),
          low80: round2(finalP * Math.exp(-1.2816 * sigH)),
          high80: round2(finalP * Math.exp(1.2816 * sigH)),
          low95: round2(finalP * Math.exp(-1.96 * sigH)),
          high95: round2(finalP * Math.exp(1.96 * sigH)),
        });
      }
    } else {
      mode = 'structural_parity';
    }
  }

  // Fallback: Structural Parity projection when <18 weeks of history (e.g. Argentina before CSV upload)
  if (mode === 'structural_parity') {
    historyPoints = trimmedHist.map((r) => ({
      week: r.week,
      label: shortWeekLabel(r.week),
      actual: round2(r.price),
      backtestPred: null,
      brentLocalLiter: round2((baseBrent * baseFx) / BARREL_LITERS),
      fxPerUsd: round2(baseFx),
    }));

    let recentBrentLocalDriftLog = 0;
    if (macroSeries.length >= 9) {
      const nowBL = macroSeries[macroSeries.length - 1].brentLocalLiter;
      const prevBL = macroSeries[macroSeries.length - 9].brentLocalLiter;
      if (prevBL > 0) {
        recentBrentLocalDriftLog = Math.max(-0.12, Math.min(0.12, Math.log(nowBL / prevBL)));
      }
    }
    const weeklySigma = country === 'AR' ? 0.022 : country === 'CL' ? 0.011 : 0.012;

    if (currentPrice !== null) {
      for (let h = 1; h <= horizon; h++) {
        const wk = addDays(baseWeek, h * 7);
        const fracBase = basePassCurve[Math.min(h - 1, basePassCurve.length - 1)];
        const baseP = currentPrice * Math.exp(recentBrentLocalDriftLog * elasticity * 0.45 * fracBase);
        const scenMacroFactor =
          Math.abs(scenarioDeltaLog) > 0.0005 ? Math.exp(scenarioDeltaLog * elasticity * fracBase) : 1;
        const shockFactor =
          Math.abs(shockPct) > 0.01
            ? 1 + (shockPct / 100) * shockCurve[Math.min(h - 1, shockCurve.length - 1)]
            : 1;
        const finalP = baseP * scenMacroFactor * shockFactor;
        const sigH = weeklySigma * Math.sqrt(h);

        forecastPoints.push({
          week: wk,
          label: shortWeekLabel(wk),
          basePredicted: round2(baseP),
          predicted: round2(finalP),
          low80: round2(finalP * Math.exp(-1.2816 * sigH)),
          high80: round2(finalP * Math.exp(1.2816 * sigH)),
          low95: round2(finalP * Math.exp(-1.96 * sigH)),
          high95: round2(finalP * Math.exp(1.96 * sigH)),
        });
      }
    }
  }

  const endPt = forecastPoints[forecastPoints.length - 1] ?? null;
  const brentLocalToday = round2((baseBrent * baseFx) / BARREL_LITERS);
  const paritySharePct =
    currentPrice && currentPrice > 0 ? round2((brentLocalToday / currentPrice) * 100) : null;

  const news = getNewsIntelligence({ country, limit: 25 });

  return {
    country,
    meta,
    marketProfile,
    fxRate: rate,
    horizon,
    mode,
    accumulatedWeeks: distinctWeeks,
    mlThresholdWeeks: 18,
    historySource: trimmedHist.length > 0 ? trimmedHist[0].source : meta.sourceName,
    hasData: currentPrice !== null,
    currentPrice,
    currentDate,
    scenarioInputs: {
      baseFx: round2(baseFx),
      baseBrent: round2(baseBrent),
      fxTarget: round2(targetFx),
      brentTarget: round2(targetBrent),
      shockPct: round2(shockPct),
      ignoreCushion,
      hasOverride,
    },
    macroKpis: {
      brentUsd: fx.BRENT_USD.value,
      brentChange30dPct: fx.BRENT_USD.change30dPct,
      fxPerUsd: rate.perUsd,
      fxChange30dPct:
        country === 'MX'
          ? fx.USD_MXN.change30dPct
          : country === 'CL'
            ? fx.USD_CLP.change30dPct
            : fx.USD_ARS.change30dPct,
      brentLocalLiter: brentLocalToday,
      paritySharePct,
      elasticityPct: Math.round(elasticity * 100),
    },
    headline:
      currentPrice !== null && endPt
        ? {
            currentPrice,
            projectedPrice: endPt.predicted,
            baseProjectedPrice: endPt.basePredicted,
            projectedWeek: endPt.week,
            low80: endPt.low80,
            high80: endPt.high80,
            deltaPct: round2(((endPt.predicted - currentPrice) / currentPrice) * 100),
            scenarioDiffLocal: round2(endPt.predicted - endPt.basePredicted),
          }
        : null,
    metrics: modelMetrics,
    featureImportance,
    history: historyPoints,
    snapshotsHistory: trimmedHist.map((r) => ({
      date: r.week,
      avgPrice: round2(r.price),
      stationCount: Number(r.cnt),
    })),
    forecast: forecastPoints,
    macroSeries,
    news,
  };
}

// =========================================================================
// Cross-Country LATAM Overview (BR + MX + CL + AR in USD/L and BRL/L)
// =========================================================================
export function getLatamOverview(horizonParam: number = 8) {
  const horizon: 4 | 8 | 12 = horizonParam === 4 || horizonParam === 12 ? horizonParam : 8;
  const fx = getLatamFxSnapshot();
  const brentUsd = fx.BRENT_USD.value;

  // 1. Brazil latest week official ANP (Diesel S10)
  const brMaxRow = db
    .prepare("SELECT MAX(data_coleta) AS max_d FROM fuel_prices WHERE produto = 'DIESEL S10'")
    .get() as { max_d: string | null };
  const brEnd = brMaxRow.max_d ?? '2026-11-27';
  const brStart = addDays(brEnd, -6);
  const brAgg = db
    .prepare(`
      SELECT AVG(valor_venda) AS avg_p, MIN(valor_venda) AS min_p, MAX(valor_venda) AS max_p,
             COUNT(DISTINCT cnpj) AS st_cnt
      FROM fuel_prices
      WHERE produto = 'DIESEL S10' AND data_coleta BETWEEN ? AND ?
    `)
    .get(brStart, brEnd) as {
      avg_p: number | null;
      min_p: number | null;
      max_p: number | null;
      st_cnt: number;
    };

  const brStates = db
    .prepare(`
      SELECT s.sigla AS code, s.nome AS name, AVG(fp.valor_venda) AS avg_p, COUNT(DISTINCT fp.cnpj) AS st_cnt
      FROM fuel_prices fp
      JOIN states s ON s.id = fp.state_id
      WHERE fp.produto = 'DIESEL S10' AND fp.data_coleta BETWEEN ? AND ?
      GROUP BY s.id
    `)
    .all(brStart, brEnd) as { code: string; name: string; avg_p: number; st_cnt: number }[];

  const mxDash = getLatamCountryDashboard('MX');
  const clDash = getLatamCountryDashboard('CL');
  const arDash = getLatamCountryDashboard('AR');

  const countries = [
    {
      code: 'BR' as const,
      name: 'Brasil',
      currency: 'BRL',
      currencySymbol: 'R$',
      sourceName: 'ANP – Dados Abertos (Diesel S10)',
      status: brAgg.avg_p ? 'ok' : 'idle',
      latestDate: brEnd,
      stationCount: Number(brAgg.st_cnt ?? 0),
      avgLocal: brAgg.avg_p ? round2(brAgg.avg_p) : null,
      minLocal: brAgg.min_p ? round2(brAgg.min_p) : null,
      maxLocal: brAgg.max_p ? round2(brAgg.max_p) : null,
      avgUsd: brAgg.avg_p ? round3(brAgg.avg_p * fx.rates.BR.toUsd) : null,
      minUsd: brAgg.min_p ? round3(brAgg.min_p * fx.rates.BR.toUsd) : null,
      maxUsd: brAgg.max_p ? round3(brAgg.max_p * fx.rates.BR.toUsd) : null,
      avgBrl: brAgg.avg_p ? round2(brAgg.avg_p) : null,
      minBrl: brAgg.min_p ? round2(brAgg.min_p) : null,
      maxBrl: brAgg.max_p ? round2(brAgg.max_p) : null,
      fxPerUsd: fx.USD_BRL.value,
      fxChange30dPct: fx.USD_BRL.change30dPct,
      brentLocalLiter: round2((brentUsd * fx.USD_BRL.value) / BARREL_LITERS),
      brentSharePct:
        brAgg.avg_p ? round2((((brentUsd * fx.USD_BRL.value) / BARREL_LITERS) / brAgg.avg_p) * 100) : null,
    },
    ...([mxDash, clDash, arDash] as const).map((d) => {
      const r = fx.rates[d.country];
      const fxMeta =
        d.country === 'MX' ? fx.USD_MXN : d.country === 'CL' ? fx.USD_CLP : fx.USD_ARS;
      const avgL = d.summary?.avgPrice ?? null;
      const minL = d.summary?.minPrice ?? null;
      const maxL = d.summary?.maxPrice ?? null;
      const brentLocal = round2((brentUsd * r.perUsd) / BARREL_LITERS);
      return {
        code: d.country,
        name: d.meta.name,
        currency: d.meta.currency,
        currencySymbol: d.meta.currencySymbol,
        sourceName: d.meta.sourceName,
        status: d.syncStatus.status,
        statusMessage: d.syncStatus.message,
        latestDate: d.summary?.latestCollectedDate ?? d.snapshotDate,
        stationCount: d.summary?.stationCount ?? 0,
        avgLocal: avgL,
        minLocal: minL,
        maxLocal: maxL,
        avgUsd: avgL !== null ? round3(avgL * r.toUsd) : null,
        minUsd: minL !== null ? round3(minL * r.toUsd) : null,
        maxUsd: maxL !== null ? round3(maxL * r.toUsd) : null,
        avgBrl: avgL !== null ? round2(avgL * r.toBrl) : null,
        minBrl: minL !== null ? round2(minL * r.toBrl) : null,
        maxBrl: maxL !== null ? round2(maxL * r.toBrl) : null,
        fxPerUsd: fxMeta.value,
        fxChange30dPct: fxMeta.change30dPct,
        brentLocalLiter: brentLocal,
        brentSharePct: avgL ? round2((brentLocal / avgL) * 100) : null,
      };
    }),
  ];

  // Consolidated LATAM Ranking of Subdivisions (States/Regions/Provinces across all active countries in USD/L & BRL/L)
  const subdivisions: {
    country: 'BR' | 'MX' | 'CL' | 'AR';
    countryName: string;
    code: string;
    name: string;
    avgLocal: number;
    currencySymbol: string;
    avgUsd: number;
    avgBrl: number;
    stationCount: number;
  }[] = [];

  for (const s of brStates) {
    subdivisions.push({
      country: 'BR',
      countryName: 'Brasil',
      code: s.code,
      name: s.name,
      avgLocal: round2(s.avg_p),
      currencySymbol: 'R$',
      avgUsd: round3(s.avg_p * fx.rates.BR.toUsd),
      avgBrl: round2(s.avg_p),
      stationCount: Number(s.st_cnt),
    });
  }
  for (const d of [mxDash, clDash, arDash]) {
    const r = fx.rates[d.country];
    for (const item of d.map.items) {
      if (!item.hasData || item.avgPrice === null) continue;
      subdivisions.push({
        country: d.country,
        countryName: d.meta.name,
        code: item.code,
        name: item.name,
        avgLocal: item.avgPrice,
        currencySymbol: d.meta.currencySymbol,
        avgUsd: round3(item.avgPrice * r.toUsd),
        avgBrl: round2(item.avgPrice * r.toBrl),
        stationCount: item.stationCount,
      });
    }
  }
  subdivisions.sort((a, b) => a.avgUsd - b.avgUsd);

  // 24-month Base 100 Brent-in-Local-Currency comparison across all 4 currencies!
  const brentWk = loadWeeklyMacro('BRENT_USD');
  const brlWk = loadWeeklyMacro('USD_BRL');
  const mxnWk = loadWeeklyMacro('USD_MXN');
  const clpWk = loadWeeklyMacro('USD_CLP');
  const arsWk = loadWeeklyMacro('USD_ARS');
  const weeks = [...brentWk.keys()].sort().slice(-104);

  let lb = brentUsd;
  let lBrl = fx.USD_BRL.value;
  let lMxn = fx.USD_MXN.value;
  let lClp = fx.USD_CLP.value;
  let lArs = fx.USD_ARS.value;

  const rawMacroPts = weeks.map((wk) => {
    if (brentWk.has(wk)) lb = brentWk.get(wk)!;
    if (brlWk.has(wk)) lBrl = brlWk.get(wk)!;
    if (mxnWk.has(wk)) lMxn = mxnWk.get(wk)!;
    if (clpWk.has(wk)) lClp = clpWk.get(wk)!;
    if (arsWk.has(wk)) lArs = arsWk.get(wk)!;
    return {
      week: wk,
      label: shortWeekLabel(wk),
      BR: lb * lBrl,
      MX: lb * lMxn,
      CL: lb * lClp,
      AR: lb * lArs,
      USD: lb,
    };
  });

  const base0 = rawMacroPts[0];
  const brentBase100Series = base0
    ? rawMacroPts.map((pt) => ({
        week: pt.week,
        label: pt.label,
        BR: round2((pt.BR / base0.BR) * 100),
        MX: round2((pt.MX / base0.MX) * 100),
        CL: round2((pt.CL / base0.CL) * 100),
        AR: round2((pt.AR / base0.AR) * 100),
        USD: round2((pt.USD / base0.USD) * 100),
      }))
    : [];

  // Unified Cross-Country Growth (24m History) + ML Forecasts (BR + MX + CL + AR)
  const brForecast = getForecastAnalysis({ product: 'S10', horizon });
  const mxIntel = getLatamIntelligence('MX', { horizon });
  const clIntel = getLatamIntelligence('CL', { horizon });
  const arIntel = getLatamIntelligence('AR', { horizon });
  const arFadeeac = getArgentinaFadeeacAnalytics({ horizonMonths: 3 });

  type CountryCode4 = 'BR' | 'MX' | 'CL' | 'AR';
  const fxMaps: Record<CountryCode4, Map<string, number>> = {
    BR: brlWk,
    MX: mxnWk,
    CL: clpWk,
    AR: arsWk,
  };

  interface CountrySeriesPack {
    code: CountryCode4;
    name: string;
    mode: 'ml_ready' | 'structural_parity' | 'fadeeac_index' | 'offline';
    isIndexOnly: boolean;
    mape: number | null;
    hist: Map<string, number>; // week -> local price (or FADEEAC index when isIndexOnly)
    pred: Map<string, number>; // week -> local predicted price/index (includes join point!)
    low80: Map<string, number>; // week -> lower 80% CI bound
    high80: Map<string, number>; // week -> upper 80% CI bound
    lastHistWeek: string | null;
    currentLocal: number | null;
    projectedLocal: number | null;
    projectedLow80Local: number | null;
    projectedHigh80Local: number | null;
    forecastDeltaPct: number | null;
  }

  const packs: CountrySeriesPack[] = [];

  // Brazil pack
  {
    const hist = new Map<string, number>();
    const pred = new Map<string, number>();
    const low80 = new Map<string, number>();
    const high80 = new Map<string, number>();
    const brHist = brForecast.ready && brForecast.history ? brForecast.history.slice(-112) : [];
    for (const h of brHist) hist.set(h.week, h.actual);
    const lastH = brHist.length > 0 ? brHist[brHist.length - 1] : null;
    if (lastH) {
      pred.set(lastH.week, lastH.actual);
      low80.set(lastH.week, lastH.actual);
      high80.set(lastH.week, lastH.actual);
    }
    const brPred = brForecast.ready && brForecast.forecast ? brForecast.forecast : [];
    for (const f of brPred) {
      pred.set(f.week, f.predicted);
      low80.set(f.week, f.low80);
      high80.set(f.week, f.high80);
    }
    const curL = lastH ? round2(lastH.actual) : null;
    const lastBrPred = brPred.length > 0 ? brPred[brPred.length - 1] : null;
    const endL = lastBrPred ? round2(lastBrPred.predicted) : null;
    packs.push({
      code: 'BR',
      name: 'Brasil',
      mode: brForecast.ready ? 'ml_ready' : 'offline',
      isIndexOnly: false,
      mape: brForecast.ready && brForecast.model ? brForecast.model.metrics.mape : null,
      hist,
      pred,
      low80,
      high80,
      lastHistWeek: lastH?.week ?? null,
      currentLocal: curL,
      projectedLocal: endL,
      projectedLow80Local: lastBrPred ? round2(lastBrPred.low80) : null,
      projectedHigh80Local: lastBrPred ? round2(lastBrPred.high80) : null,
      forecastDeltaPct: curL && endL ? round2(((endL - curL) / curL) * 100) : null,
    });
  }

  // MX, CL, AR packs
  for (const intel of [mxIntel, clIntel, arIntel]) {
    const hist = new Map<string, number>();
    const pred = new Map<string, number>();
    const low80 = new Map<string, number>();
    const high80 = new Map<string, number>();
    const ih = (intel.history ?? []).slice(-112);

    // For Argentina without Res. 314/2016 CSV, project official FADEEAC Combustible monthly index + ML onto weekly timeline!
    if (intel.country === 'AR' && ih.length < 4 && arFadeeac.ready && arFadeeac.series.length > 0) {
      const fSeries = arFadeeac.series;
      // Place each monthly FADEEAC point at the 15th of its month (snapped to Monday) and interpolate weekly between months
      const monthPts = fSeries.map((s) => ({
        wk: mondayOf(`${s.ym}-15`),
        val: s.combIndex,
      }));
      for (let i = 0; i < monthPts.length; i++) {
        hist.set(monthPts[i].wk, monthPts[i].val);
        if (i + 1 < monthPts.length) {
          const curWk = monthPts[i].wk;
          const nextWk = monthPts[i + 1].wk;
          const totalDays = daysBetweenIso(curWk, nextWk);
          for (let d = 7; d < totalDays; d += 7) {
            const frac = d / totalDays;
            hist.set(addDays(curWk, d), round2(monthPts[i].val + frac * (monthPts[i + 1].val - monthPts[i].val)));
          }
        }
      }
      const lastMPt = monthPts[monthPts.length - 1];
      // Align Argentina's split point to the latest weekly survey across BR/MX/CL so its forecast never sits in the past
      let weeklyAnchor = lastMPt.wk;
      for (const existing of packs) {
        if (!existing.isIndexOnly && existing.lastHistWeek && existing.lastHistWeek > weeklyAnchor) {
          weeklyAnchor = existing.lastHistWeek;
        }
      }

      // Build full monthly trajectory from last published FADEEAC month through forecast months
      const fcPts = [
        { wk: lastMPt.wk, val: lastMPt.val, lo: lastMPt.val, hi: lastMPt.val },
        ...arFadeeac.forecast.map((f) => ({
          wk: mondayOf(`${f.ym}-15`),
          val: f.combIndex,
          lo: f.low80,
          hi: f.high80,
        })),
      ];
      const maxPredWk = addDays(weeklyAnchor, horizon * 7);

      // If monthly forecast horizon stops before maxPredWk, continue the final monthly trend linearly
      if (fcPts.length >= 2) {
        while (fcPts[fcPts.length - 1].wk < maxPredWk) {
          const prev = fcPts[fcPts.length - 2];
          const curr = fcPts[fcPts.length - 1];
          const stepRate = prev.val > 0 ? curr.val / prev.val : 1.02;
          const loRate = prev.lo > 0 ? curr.lo / prev.lo : stepRate * 0.99;
          const hiRate = prev.hi > 0 ? curr.hi / prev.hi : stepRate * 1.01;
          fcPts.push({
            wk: addDays(curr.wk, 28),
            val: round2(curr.val * stepRate),
            lo: round2(curr.lo * loRate),
            hi: round2(curr.hi * hiRate),
          });
        }
      }

      // Weeks <= weeklyAnchor bridge the monthly publication lag into hist (nowcast); weeks >= weeklyAnchor are true future forecast
      let todayVal = lastMPt.val;
      for (let i = 0; i + 1 < fcPts.length; i++) {
        const a = fcPts[i];
        const b = fcPts[i + 1];
        const span = Math.max(7, daysBetweenIso(a.wk, b.wk));
        for (let d = 7; d <= span; d += 7) {
          const wk = addDays(a.wk, d);
          if (wk > maxPredWk) break;
          const frac = d / span;
          const interpVal = round2(a.val + frac * (b.val - a.val));
          const interpLo = round2(a.lo + frac * (b.lo - a.lo));
          const interpHi = round2(a.hi + frac * (b.hi - a.hi));
          if (wk <= weeklyAnchor) {
            hist.set(wk, interpVal);
            todayVal = interpVal;
          }
          if (wk >= weeklyAnchor) {
            pred.set(wk, interpVal);
            low80.set(wk, wk === weeklyAnchor ? interpVal : interpLo);
            high80.set(wk, wk === weeklyAnchor ? interpVal : interpHi);
          }
        }
      }
      if (!pred.has(weeklyAnchor)) {
        pred.set(weeklyAnchor, todayVal);
        low80.set(weeklyAnchor, todayVal);
        high80.set(weeklyAnchor, todayVal);
      }

      const endPredWk = [...pred.keys()].sort().pop();
      const endPredVal = endPredWk ? pred.get(endPredWk)! : todayVal;
      const endLoVal = endPredWk ? (low80.get(endPredWk) ?? endPredVal) : todayVal;
      const endHiVal = endPredWk ? (high80.get(endPredWk) ?? endPredVal) : todayVal;
      const horizonDeltaPct = todayVal > 0 ? round2(((endPredVal / todayVal) - 1) * 100) : null;

      packs.push({
        code: 'AR',
        name: 'Argentina (FADEEAC)',
        mode: 'fadeeac_index',
        isIndexOnly: true,
        mape: arFadeeac.metrics?.mape ?? null,
        hist,
        pred,
        low80,
        high80,
        lastHistWeek: weeklyAnchor,
        currentLocal: null,
        projectedLocal: null,
        projectedLow80Local: todayVal > 0 ? round2(((endLoVal / todayVal) - 1) * 100) : null,
        projectedHigh80Local: todayVal > 0 ? round2(((endHiVal / todayVal) - 1) * 100) : null,
        forecastDeltaPct: horizonDeltaPct,
      });
      continue;
    }

    for (const h of ih) hist.set(h.week, h.actual);
    const lastH = ih.length > 0 ? ih[ih.length - 1] : null;
    if (lastH) {
      pred.set(lastH.week, lastH.actual);
      low80.set(lastH.week, lastH.actual);
      high80.set(lastH.week, lastH.actual);
    }
    for (const f of intel.forecast) {
      pred.set(f.week, f.predicted);
      low80.set(f.week, f.low80);
      high80.set(f.week, f.high80);
    }
    const curL = intel.currentPrice;
    const endL = intel.headline?.projectedPrice ?? null;
    packs.push({
      code: intel.country,
      name: intel.meta.name,
      mode: !intel.hasData ? 'offline' : intel.mode,
      isIndexOnly: false,
      mape: intel.metrics?.mape ?? null,
      hist,
      pred,
      low80,
      high80,
      lastHistWeek: lastH?.week ?? null,
      currentLocal: curL,
      projectedLocal: endL,
      projectedLow80Local: intel.headline?.low80 ?? null,
      projectedHigh80Local: intel.headline?.high80 ?? null,
      forecastDeltaPct: intel.headline?.deltaPct ?? null,
    });
  }

  // Union of all historical + forecast weeks across countries
  const allTimelineWeeksSet = new Set<string>();
  let latestActualWeek: string | null = null;
  for (const p of packs) {
    for (const wk of p.hist.keys()) allTimelineWeeksSet.add(wk);
    for (const wk of p.pred.keys()) allTimelineWeeksSet.add(wk);
    if (!p.isIndexOnly && p.lastHistWeek && (!latestActualWeek || p.lastHistWeek > latestActualWeek)) {
      latestActualWeek = p.lastHistWeek;
    }
  }
  const sortedTimelineWeeks = [...allTimelineWeeksSet].sort();

  // Carry-lookup weekly FX rates for accurate historical USD/L & BRL/L conversion
  const brlTimelineArr = carryLookupWeeks(sortedTimelineWeeks, fxMaps.BR, fx.rates.BR.perUsd);
  const mxnTimelineArr = carryLookupWeeks(sortedTimelineWeeks, fxMaps.MX, fx.rates.MX.perUsd);
  const clpTimelineArr = carryLookupWeeks(sortedTimelineWeeks, fxMaps.CL, fx.rates.CL.perUsd);
  const arsTimelineArr = carryLookupWeeks(sortedTimelineWeeks, fxMaps.AR, fx.rates.AR.perUsd);

  const fxPerUsdAt = (code: CountryCode4, idx: number, isFut: boolean): number => {
    if (isFut) return fx.rates[code].perUsd;
    if (code === 'BR') return brlTimelineArr[idx];
    if (code === 'MX') return mxnTimelineArr[idx];
    if (code === 'CL') return clpTimelineArr[idx];
    return arsTimelineArr[idx];
  };

  const growthForecastTimeline = sortedTimelineWeeks.map((wk, idx) => {
    const isFuture = Boolean(latestActualWeek && wk > latestActualWeek);
    const brlRate = isFuture ? fx.rates.BR.perUsd : brlTimelineArr[idx];
    const row: Record<string, string | number | boolean | null> = {
      week: wk,
      label: shortWeekLabel(wk),
      isFuture,
    };
    for (const p of packs) {
      const hVal = p.hist.get(wk) ?? null;
      const fVal = p.pred.get(wk) ?? null;
      const loVal = p.low80.get(wk) ?? null;
      const hiVal = p.high80.get(wk) ?? null;
      const rateAtWk = fxPerUsdAt(p.code, idx, isFuture);

      row[`${p.code}_hist_local`] = hVal !== null ? round2(hVal) : null;
      row[`${p.code}_pred_local`] = fVal !== null ? round2(fVal) : null;

      const hUsd = hVal !== null && rateAtWk > 0 ? hVal / rateAtWk : null;
      const fUsd = fVal !== null && fx.rates[p.code].perUsd > 0 ? fVal / fx.rates[p.code].perUsd : null;
      const loUsd = loVal !== null && fx.rates[p.code].perUsd > 0 ? loVal / fx.rates[p.code].perUsd : null;
      const hiUsd = hiVal !== null && fx.rates[p.code].perUsd > 0 ? hiVal / fx.rates[p.code].perUsd : null;
      row[`${p.code}_hist_usd`] = hUsd !== null ? round3(hUsd) : null;
      row[`${p.code}_pred_usd`] = fUsd !== null ? round3(fUsd) : null;
      row[`${p.code}_low80_usd`] = loUsd !== null ? round3(loUsd) : null;
      row[`${p.code}_high80_usd`] = hiUsd !== null ? round3(hiUsd) : null;

      // For index-only countries (AR FADEEAC without CSV), do NOT emit fake nominal BRL/L prices!
      row[`${p.code}_hist_brl`] = !p.isIndexOnly && hUsd !== null ? round2(hUsd * brlRate) : null;
      row[`${p.code}_pred_brl`] = !p.isIndexOnly && fUsd !== null ? round2(fUsd * fx.rates.BR.perUsd) : null;
    }
    return row;
  });

  const arBenchUsd = arDash.weeklyBenchmark?.priceUsd ?? null;
  const growthSummary = packs.map((p) => {
    const r = fx.rates[p.code];
    const currentUsd =
      p.currentLocal !== null
        ? round3(p.currentLocal * r.toUsd)
        : p.code === 'AR' && arBenchUsd !== null
          ? round3(arBenchUsd)
          : null;
    const projectedUsd =
      p.projectedLocal !== null
        ? round3(p.projectedLocal * r.toUsd)
        : currentUsd !== null && p.forecastDeltaPct !== null
          ? round3(currentUsd * (1 + p.forecastDeltaPct / 100))
          : null;
    const projectedLow80Usd =
      !p.isIndexOnly && p.projectedLow80Local !== null
        ? round3(p.projectedLow80Local * r.toUsd)
        : p.isIndexOnly && currentUsd !== null && p.projectedLow80Local !== null
          ? round3(currentUsd * (1 + p.projectedLow80Local / 100))
          : null;
    const projectedHigh80Usd =
      !p.isIndexOnly && p.projectedHigh80Local !== null
        ? round3(p.projectedHigh80Local * r.toUsd)
        : p.isIndexOnly && currentUsd !== null && p.projectedHigh80Local !== null
          ? round3(currentUsd * (1 + p.projectedHigh80Local / 100))
          : null;
    const projectedDeltaUsd =
      currentUsd !== null && projectedUsd !== null ? round3(projectedUsd - currentUsd) : null;

    return {
      code: p.code,
      name: p.name,
      currency: r.currency,
      currencySymbol: r.symbol,
      mode: p.mode,
      isIndexOnly: p.isIndexOnly,
      hasHistory: p.hist.size > 1,
      weeksCount: p.hist.size,
      mape: p.mape,
      currentLocal: p.currentLocal,
      projectedLocal: p.projectedLocal,
      currentUsd,
      projectedUsd,
      projectedDeltaUsd,
      projectedLow80Usd,
      projectedHigh80Usd,
      currentBrl: p.currentLocal !== null ? round2(p.currentLocal * r.toBrl) : null,
      projectedBrl: p.projectedLocal !== null ? round2(p.projectedLocal * r.toBrl) : null,
      forecastDeltaPct: p.forecastDeltaPct,
    };
  });

  const marketProfiles = getAllMarketProfiles();
  const { freightStudy, riskMatrix, strategicPlaybook } = buildFreightAndRiskStudy(
    (['BR', 'MX', 'CL', 'AR'] as const).map((code) => {
      const gs = growthSummary.find((x) => x.code === code);
      const c = countries.find((x) => x.code === code);
      const prof = marketProfiles.find((x) => x.code === code)!;
      return {
        code,
        currentUsd: gs?.currentUsd ?? c?.avgUsd ?? null,
        projectedUsd: gs?.projectedUsd ?? null,
        low80Usd: gs?.projectedLow80Usd ?? null,
        high80Usd: gs?.projectedHigh80Usd ?? null,
        forecastDeltaPct: gs?.forecastDeltaPct ?? null,
        fxChange30dPct: c?.fxChange30dPct ?? null,
        brentChange30dPct: fx.BRENT_USD.change30dPct ?? null,
        profile: prof,
        arFadeeacCombYtdPct: code === 'AR' && arFadeeac.ready ? arFadeeac.summary?.combustible.ytdPct ?? null : null,
        arFadeeacIpcMomPct: code === 'AR' && arFadeeac.ready ? arFadeeac.summary?.ipc.momPct ?? null : null,
      };
    })
  );

  return {
    horizon,
    lastUpdatedAt: new Date().toISOString(),
    splitWeekLabel: latestActualWeek ? shortWeekLabel(latestActualWeek) : null,
    fxSnapshot: fx,
    marketProfiles,
    freightStudy,
    riskMatrix,
    strategicPlaybook,
    arFadeeacSummary: arFadeeac.ready
      ? {
          latestLabel: arFadeeac.latestLabel,
          combMomPct: arFadeeac.summary!.combustible.momPct,
          combYtdPct: arFadeeac.summary!.combustible.ytdPct,
          combYoyPct: arFadeeac.summary!.combustible.yoyPct,
          genMomPct: arFadeeac.summary!.general.momPct,
          genYtdPct: arFadeeac.summary!.general.ytdPct,
          ipcMomPct: arFadeeac.summary!.ipc.momPct,
          monthsCount: arFadeeac.summary!.monthsCount,
        }
      : null,
    countries,
    cheapestSubdivisions: subdivisions.slice(0, 12),
    priciestSubdivisions: subdivisions.slice(-12).reverse(),
    totalSubdivisions: subdivisions.length,
    brentBase100Series,
    growthForecastTimeline,
    growthSummary,
  };
}
