import zlib from 'node:zlib';
import { db, getMeta, setMeta } from '../db.js';
import { addDays, mondayOf, round2 } from './forecast.js';
import type { LatamCountryCode } from './latamGeo.js';

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json,text/csv,text/plain,*/*',
};

const CL_ESTADISTICAS_URL = 'https://www.cne.cl/estadisticas/hidrocarburo/';
const CL_PAIS_FALLBACK =
  'https://www.cne.cl/wp-content/uploads/2026/11/precios_comb_liquidos_en_el_pais-2026-11-09.xlsx';
const CL_RM_FALLBACK =
  'https://www.cne.cl/wp-content/uploads/2026/10/precios_margenes_semanales_rm-2026-10-26.xlsx';

const MX_CKAN_CNE_URL =
  'https://www.datos.gob.mx/api/3/action/package_search?fq=organization:cne&rows=10';

// Official Chilean CNE region number (Row 6 of precios_comb_liquidos_en_el_pais) -> latam_admin1.code
const CL_REGION_NUM_TO_ADMIN1: Record<string, string> = {
  '1': 'CL-11',  // Tarapacá (I)
  '2': 'CL-01',  // Antofagasta (II)
  '3': 'CL-03',  // Atacama (III)
  '4': 'CL-05',  // Coquimbo (IV)
  '5': 'CL-12',  // Valparaíso (V)
  '6': 'CL-14',  // Libertador Bernardo O'Higgins (VI)
  '7': 'CL-15',  // Maule (VII)
  '8': 'CL-13',  // Bío-Bío (VIII)
  '9': 'CL-06',  // Araucanía (IX)
  '10': 'CL-07', // Lagos (X)
  '11': 'CL-04', // Aysén (XI)
  '12': 'CL-09', // Magallanes (XII)
  '13': 'CL-16', // Metropolitana de Santiago (RM)
  '14': 'CL-08', // Ríos (XIV)
  '15': 'CL-02', // Arica y Parinacota (XV)
  '16': 'CL-10', // Ñuble (XVI)
};

interface BucketAgg {
  sum: number;
  count: number;
  min: number;
  max: number;
}

const historySyncInFlight = new Map<LatamCountryCode, Promise<{ weeks: number; rows: number; source: string }>>();

function upsertHistoryRows(
  country: LatamCountryCode,
  rows: {
    admin1Code: string;
    weekStart: string;
    avgPrice: number;
    minPrice: number | null;
    maxPrice: number | null;
    sampleCount: number;
    source: string;
  }[]
): number {
  if (rows.length === 0) return 0;
  const stmt = db.prepare(`
    INSERT INTO latam_price_history (
      country, admin1_code, week_start, avg_price, min_price, max_price, sample_count, source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(country, admin1_code, week_start) DO UPDATE SET
      avg_price = excluded.avg_price,
      min_price = COALESCE(excluded.min_price, latam_price_history.min_price),
      max_price = COALESCE(excluded.max_price, latam_price_history.max_price),
      sample_count = CASE
        WHEN excluded.sample_count > 0 THEN excluded.sample_count
        ELSE latam_price_history.sample_count
      END,
      source = excluded.source
  `);

  db.exec('BEGIN');
  try {
    for (const r of rows) {
      stmt.run(
        country,
        r.admin1Code,
        r.weekStart,
        round2(r.avgPrice),
        r.minPrice !== null ? round2(r.minPrice) : null,
        r.maxPrice !== null ? round2(r.maxPrice) : null,
        r.sampleCount,
        r.source
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return rows.length;
}

/**
 * Projects all snapshots currently stored in `latam_fuel_prices` (national + by admin1)
 * into `latam_price_history` so live daily snapshots and uploaded CSVs (e.g. Argentina)
 * immediately appear in historical charts and ML training.
 */
export function recordLatamSnapshotsIntoHistory(
  country: LatamCountryCode,
  sourceLabel = 'Snapshot Oficial Vigente'
): number {
  const natRows = db
    .prepare(`
      SELECT snapshot_date AS d, AVG(price_local) AS avg_p, MIN(price_local) AS min_p,
             MAX(price_local) AS max_p, COUNT(*) AS cnt
      FROM latam_fuel_prices
      WHERE country = ?
      GROUP BY snapshot_date
      ORDER BY snapshot_date ASC
    `)
    .all(country) as { d: string; avg_p: number; min_p: number; max_p: number; cnt: number }[];

  const adminRows = db
    .prepare(`
      SELECT admin1_code AS code, snapshot_date AS d, AVG(price_local) AS avg_p,
             MIN(price_local) AS min_p, MAX(price_local) AS max_p, COUNT(*) AS cnt
      FROM latam_fuel_prices
      WHERE country = ? AND admin1_code IS NOT NULL
      GROUP BY admin1_code, snapshot_date
      ORDER BY snapshot_date ASC
    `)
    .all(country) as {
    code: string;
    d: string;
    avg_p: number;
    min_p: number;
    max_p: number;
    cnt: number;
  }[];

  // Fold multiple daily snapshots inside the same week into weekly buckets
  const buckets = new Map<string, { sum: number; weight: number; min: number; max: number }>();
  const add = (admin1: string, dateIso: string, avg: number, min: number, max: number, cnt: number) => {
    const wk = mondayOf(dateIso);
    const key = `${admin1}|${wk}`;
    const cur = buckets.get(key);
    if (!cur) {
      buckets.set(key, { sum: avg * cnt, weight: cnt, min, max });
    } else {
      cur.sum += avg * cnt;
      cur.weight += cnt;
      if (min < cur.min) cur.min = min;
      if (max > cur.max) cur.max = max;
    }
  };

  for (const r of natRows) add('ALL', r.d, r.avg_p, r.min_p, r.max_p, Number(r.cnt));
  for (const r of adminRows) add(r.code, r.d, r.avg_p, r.min_p, r.max_p, Number(r.cnt));

  const out = [...buckets.entries()].map(([key, b]) => {
    const [admin1Code, weekStart] = key.split('|');
    return {
      admin1Code,
      weekStart,
      avgPrice: b.sum / b.weight,
      minPrice: b.min,
      maxPrice: b.max,
      sampleCount: b.weight,
      source: sourceLabel,
    };
  });

  return upsertHistoryRows(country, out);
}

// =========================================================================
// Minimal Zero-Dependency XLSX (ZIP + XML) Reader for Chile CNE Spreadsheets
// =========================================================================
function unzipEntries(buf: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  let pos = buf.length - 22;
  while (pos >= 0 && buf.readUInt32LE(pos) !== 0x06054b50) pos--;
  if (pos < 0) throw new Error('Arquivo XLSX inválido (EOCD não encontrado)');

  const cdEntries = buf.readUInt16LE(pos + 10);
  const cdOffset = buf.readUInt32LE(pos + 16);
  let p = cdOffset;

  for (let i = 0; i < cdEntries; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    p += 46 + nameLen + extraLen + commentLen;

    const lNameLen = buf.readUInt16LE(localOff + 26);
    const lExtraLen = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const comp = buf.subarray(dataStart, dataStart + compSize);
    const data = method === 8 ? zlib.inflateRawSync(comp) : comp;
    entries.set(name, data);
  }
  return entries;
}

function parseSharedStrings(xml: string): string[] {
  const out: string[] = [];
  for (const m of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    const joined = [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)]
      .map((t) => t[1])
      .join('')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"');
    out.push(joined);
  }
  return out;
}

function excelSerialToIso(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 30000 || serial > 65000) return null;
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function parseSheetRows(xml: string, sst: string[]): Map<number, Record<string, string>> {
  const rows = new Map<number, Record<string, string>>();
  const rowRe = /<row[^>]*r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g;
  const cellRe =
    /<c r="([A-Z]+)\d+"(?:[^>]*t="([^"]*)")?[^>]*>(?:<f[^>]*>[\s\S]*?<\/f>)?(?:<v>([\s\S]*?)<\/v>)?<\/c>/g;

  for (const rm of xml.matchAll(rowRe)) {
    const rNum = Number(rm[1]);
    const rec: Record<string, string> = {};
    let hasCell = false;
    for (const cm of rm[2].matchAll(cellRe)) {
      const col = cm[1];
      const type = cm[2] ?? '';
      const raw = cm[3] ?? '';
      if (raw === '') continue;
      rec[col] = type === 's' ? sst[Number(raw)] ?? '' : raw;
      hasCell = true;
    }
    if (hasCell) rows.set(rNum, rec);
  }
  return rows;
}

// =========================================================================
// 1. CHILE — Histórico Oficial CNE (Semanal RM + Mensal 16 Regiões)
// =========================================================================
async function discoverChileXlsxUrls(): Promise<{ paisUrl: string; rmUrl: string }> {
  let paisUrl = CL_PAIS_FALLBACK;
  let rmUrl = CL_RM_FALLBACK;
  try {
    const res = await fetch(CL_ESTADISTICAS_URL, {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(12000),
    });
    if (res.ok) {
      const html = await res.text();
      const links = [...html.matchAll(/href=["']([^"']+\.xlsx[^"']*)["']/gi)].map((m) => m[1]);
      const foundPais = links.find((u) => /precios_comb_liquidos_en_el_pais/i.test(u));
      const foundRm = links.find((u) => /precios_margenes_semanales_rm/i.test(u));
      if (foundPais) paisUrl = foundPais;
      if (foundRm) rmUrl = foundRm;
    }
  } catch {
    // Use verified fallback URLs
  }
  return { paisUrl, rmUrl };
}

export async function syncChileHistory(force = false): Promise<{ weeks: number; rows: number; source: string }> {
  const existingCount = (
    db
      .prepare("SELECT COUNT(*) AS cnt FROM latam_price_history WHERE country = 'CL' AND admin1_code = 'ALL'")
      .get() as { cnt: number }
  ).cnt;
  const lastSync = getMeta('latam_hist_CL_synced_at');
  if (!force && existingCount >= 60 && lastSync && Date.now() - new Date(lastSync).getTime() < 24 * 60 * 60 * 1000) {
    recordLatamSnapshotsIntoHistory('CL', 'CNE Bencina en Línea (Vigente)');
    return { weeks: existingCount, rows: 0, source: 'cache' };
  }

  const inflight = historySyncInFlight.get('CL');
  if (inflight) return inflight;

  const task = (async () => {
    const { paisUrl, rmUrl } = await discoverChileXlsxUrls();
    console.log(`[LATAM HIST CL] Baixando planilhas oficiais CNE:\n  - ${paisUrl}\n  - ${rmUrl}`);

    const [paisRes, rmRes] = await Promise.all([
      fetch(paisUrl, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(25000) }),
      fetch(rmUrl, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(25000) }),
    ]);

    if (!paisRes.ok) throw new Error(`CNE precios_comb_liquidos HTTP ${paisRes.status}`);
    if (!rmRes.ok) throw new Error(`CNE precios_margenes_semanales_rm HTTP ${rmRes.status}`);

    const [paisBuf, rmBuf] = await Promise.all([
      paisRes.arrayBuffer().then((b) => Buffer.from(b)),
      rmRes.arrayBuffer().then((b) => Buffer.from(b)),
    ]);

    // 1. Parse monthly regional diesel table (Sheet 5: "Petróleo Diesel")
    const paisEntries = unzipEntries(paisBuf);
    const paisSst = paisEntries.has('xl/sharedStrings.xml')
      ? parseSharedStrings(paisEntries.get('xl/sharedStrings.xml')!.toString('utf8'))
      : [];
    const wbXml = paisEntries.get('xl/workbook.xml')?.toString('utf8') ?? '';
    const sheetTags = [...wbXml.matchAll(/<sheet[^>]*name="([^"]+)"[^>]*sheetId="(\d+)"/g)];
    let dieselSheetIndex = 5;
    sheetTags.forEach((m, idx) => {
      if (/diesel/i.test(m[1])) dieselSheetIndex = idx + 1;
    });

    const dieselXml = paisEntries.get(`xl/worksheets/sheet${dieselSheetIndex}.xml`)?.toString('utf8');
    if (!dieselXml) throw new Error('Aba Petróleo Diesel não encontrada na planilha CNE');
    const dieselRows = parseSheetRows(dieselXml, paisSst);

    // Row 6 contains official region numbers (13, 15, 1, 2, ... 12)
    const row6 = dieselRows.get(6) ?? {};
    const colToAdmin1 = new Map<string, string>();
    for (const [col, val] of Object.entries(row6)) {
      const cleanNum = String(val).trim();
      const mapped = CL_REGION_NUM_TO_ADMIN1[cleanNum];
      if (mapped) colToAdmin1.set(col, mapped);
    }

    // Collect monthly regional observations (last 30 months)
    const cutoffIso = addDays(new Date().toISOString().slice(0, 10), -30 * 31);
    const monthlyByYm = new Map<
      string,
      { dateIso: string; rmPrice: number; natAvg: number; regions: Map<string, number> }
    >();

    for (const [rNum, rec] of dieselRows.entries()) {
      if (rNum < 10 || !rec.B) continue;
      const dateIso = excelSerialToIso(Number(rec.B));
      if (!dateIso || dateIso < cutoffIso) continue;

      const regPrices = new Map<string, number>();
      let sum = 0;
      let cnt = 0;
      for (const [col, admin1Code] of colToAdmin1.entries()) {
        const v = Number(rec[col]);
        if (Number.isFinite(v) && v > 200 && v < 5000) {
          regPrices.set(admin1Code, v);
          sum += v;
          cnt++;
        }
      }
      const rmPrice = regPrices.get('CL-16');
      if (!rmPrice || cnt === 0) continue;
      monthlyByYm.set(dateIso.slice(0, 7), {
        dateIso,
        rmPrice,
        natAvg: sum / cnt,
        regions: regPrices,
      });
    }

    const sortedYms = [...monthlyByYm.keys()].sort();
    const findClosestMonth = (ym: string) => {
      if (monthlyByYm.has(ym)) return monthlyByYm.get(ym)!;
      for (let i = sortedYms.length - 1; i >= 0; i--) {
        if (sortedYms[i] <= ym) return monthlyByYm.get(sortedYms[i])!;
      }
      return sortedYms.length > 0 ? monthlyByYm.get(sortedYms[0])! : null;
    };

    // 2. Parse official weekly RM diesel series (Sheet 2: "Serie Histórica", col B = date, col L = P. DIESEL)
    const rmEntries = unzipEntries(rmBuf);
    const rmSst = rmEntries.has('xl/sharedStrings.xml')
      ? parseSharedStrings(rmEntries.get('xl/sharedStrings.xml')!.toString('utf8'))
      : [];
    const rmSheetXml = rmEntries.get('xl/worksheets/sheet2.xml')?.toString('utf8');
    if (!rmSheetXml) throw new Error('Aba Serie Histórica não encontrada na planilha semanal RM CNE');
    const rmRows = parseSheetRows(rmSheetXml, rmSst);

    const historyCutoff = addDays(new Date().toISOString().slice(0, 10), -116 * 7);
    const weeklyRm: { weekStart: string; price: number }[] = [];
    for (const [rNum, rec] of rmRows.entries()) {
      if (rNum < 6 || !rec.B || !rec.L) continue;
      const dateIso = excelSerialToIso(Number(rec.B));
      const price = Number(rec.L);
      if (!dateIso || dateIso < historyCutoff) continue;
      if (!Number.isFinite(price) || price < 200 || price > 5000) continue;
      weeklyRm.push({ weekStart: mondayOf(dateIso), price });
    }

    // Deduplicate weekly RM by weekStart
    const weeklyRmMap = new Map<string, number>();
    for (const pt of weeklyRm) weeklyRmMap.set(pt.weekStart, pt.price);

    // Combine weekly official RM trajectory with official regional CNE ratios
    const toInsert: {
      admin1Code: string;
      weekStart: string;
      avgPrice: number;
      minPrice: number | null;
      maxPrice: number | null;
      sampleCount: number;
      source: string;
    }[] = [];

    const sortedWeeklyKeys = [...weeklyRmMap.keys()].sort();
    for (const wk of sortedWeeklyKeys) {
      const rmPrice = weeklyRmMap.get(wk)!;
      const refMonth = findClosestMonth(wk.slice(0, 7));

      if (refMonth && refMonth.rmPrice > 0) {
        const regVals: number[] = [];
        for (const [admin1Code, mPrice] of refMonth.regions.entries()) {
          const scaled = admin1Code === 'CL-16' ? rmPrice : rmPrice * (mPrice / refMonth.rmPrice);
          regVals.push(scaled);
          toInsert.push({
            admin1Code,
            weekStart: wk,
            avgPrice: scaled,
            minPrice: null,
            maxPrice: null,
            sampleCount: 1,
            source: 'CNE Estadísticas Oficiales (Semanal RM + Regional)',
          });
        }
        const natScaled = rmPrice * (refMonth.natAvg / refMonth.rmPrice);
        toInsert.push({
          admin1Code: 'ALL',
          weekStart: wk,
          avgPrice: natScaled,
          minPrice: regVals.length ? Math.min(...regVals) : null,
          maxPrice: regVals.length ? Math.max(...regVals) : null,
          sampleCount: regVals.length,
          source: 'CNE Estadísticas Oficiales (Semanal)',
        });
      } else {
        toInsert.push({
          admin1Code: 'CL-16',
          weekStart: wk,
          avgPrice: rmPrice,
          minPrice: null,
          maxPrice: null,
          sampleCount: 1,
          source: 'CNE Estadísticas Oficiales (Semanal RM)',
        });
        toInsert.push({
          admin1Code: 'ALL',
          weekStart: wk,
          avgPrice: rmPrice,
          minPrice: null,
          maxPrice: null,
          sampleCount: 1,
          source: 'CNE Estadísticas Oficiales (Semanal RM)',
        });
      }
    }

    // Also insert any newer official monthly regional observation from precios_comb_liquidos (e.g. Nov 2026)
    const lastWeeklyKey = sortedWeeklyKeys[sortedWeeklyKeys.length - 1] ?? '2020-01-01';
    for (const m of monthlyByYm.values()) {
      const wk = mondayOf(m.dateIso);
      if (wk <= lastWeeklyKey) continue;
      const vals = [...m.regions.values()];
      for (const [admin1Code, price] of m.regions.entries()) {
        toInsert.push({
          admin1Code,
          weekStart: wk,
          avgPrice: price,
          minPrice: null,
          maxPrice: null,
          sampleCount: 1,
          source: 'CNE Estadísticas Oficiales (Regional)',
        });
      }
      toInsert.push({
        admin1Code: 'ALL',
        weekStart: wk,
        avgPrice: m.natAvg,
        minPrice: Math.min(...vals),
        maxPrice: Math.max(...vals),
        sampleCount: vals.length,
        source: 'CNE Estadísticas Oficiales (Nacional)',
      });
    }

    const written = upsertHistoryRows('CL', toInsert);
    // Overlay live Bencina en Línea snapshots on top so the latest week is exact!
    recordLatamSnapshotsIntoHistory('CL', 'CNE Bencina en Línea (Vigente)');
    setMeta('latam_hist_CL_synced_at', new Date().toISOString());

    const totalWeeks = (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM latam_price_history WHERE country = 'CL' AND admin1_code = 'ALL'")
        .get() as { cnt: number }
    ).cnt;
    console.log(`[LATAM HIST CL] Sincronizado: ${totalWeeks} semanas oficiais (${written} registros regionais/nacionais).`);
    return { weeks: totalWeeks, rows: written, source: 'CNE Estadísticas Oficiales' };
  })();

  historySyncInFlight.set('CL', task);
  try {
    return await task;
  } finally {
    historySyncInFlight.delete('CL');
  }
}

// =========================================================================
// 2. MÉXICO — Histórico Oficial CNE / datos.gob.mx (Streaming CSV Aggregator)
// =========================================================================
function normalizeMxPermiso(raw: string): string {
  return raw.trim().toUpperCase().replace(/^CNE\//, '');
}

function buildMxPermisoToAdmin1Map(): Map<string, string> {
  const rows = db
    .prepare(`
      SELECT DISTINCT locality, admin1_code
      FROM latam_fuel_prices
      WHERE country = 'MX' AND locality IS NOT NULL AND admin1_code IS NOT NULL
    `)
    .all() as { locality: string; admin1_code: string }[];

  const map = new Map<string, string>();
  for (const r of rows) {
    const key = normalizeMxPermiso(r.locality);
    if (key) map.set(key, r.admin1_code);
  }
  return map;
}

async function streamAggregateMxCsv(
  url: string,
  mode: 'wide_hist' | 'daily_long',
  permisoMap: Map<string, string>,
  cutoffIso: string,
  aggMap: Map<string, BucketAgg>
): Promise<number> {
  const res = await fetch(url, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(90000) });
  if (!res.ok || !res.body) {
    console.warn(`[LATAM HIST MX] Falha HTTP ${res.status} em ${url}`);
    return 0;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let leftover = '';
  let headerParsed = false;
  let idxPerm = 0;
  let idxFecha = 1;
  let idxSub = 2;
  let idxPrecio = 3;
  let idxDieselAuto = 5;
  let idxDieselDuba = 8;
  let matchedLines = 0;

  const addObs = (permRaw: string, isoDate: string, price: number) => {
    if (!Number.isFinite(price) || price < 12 || price > 50) return;
    if (isoDate < cutoffIso) return;
    const wk = mondayOf(isoDate);
    matchedLines++;

    const pushBucket = (key: string) => {
      const cur = aggMap.get(key);
      if (!cur) {
        aggMap.set(key, { sum: price, count: 1, min: price, max: price });
      } else {
        cur.sum += price;
        cur.count += 1;
        if (price < cur.min) cur.min = price;
        if (price > cur.max) cur.max = price;
      }
    };

    pushBucket(`ALL|${wk}`);
    const admin1 = permisoMap.get(normalizeMxPermiso(permRaw));
    if (admin1) pushBucket(`${admin1}|${wk}`);
  };

  const processLine = (line: string) => {
    if (!line || line.length < 10) return;
    if (!headerParsed) {
      headerParsed = true;
      const cols = line
        .replace(/^\uFEFF/, '')
        .toLowerCase()
        .split(',')
        .map((c) => c.trim().replace(/^"|"$/g, ''));
      const f = (names: string[], def: number) => {
        for (const n of names) {
          const i = cols.findIndex((c) => c === n || c.includes(n));
          if (i !== -1) return i;
        }
        return def;
      };
      idxPerm = f(['numero_permiso', 'permiso'], 0);
      idxFecha = f(['fecha'], 1);
      if (mode === 'daily_long') {
        idxSub = f(['subproducto', 'producto'], 2);
        idxPrecio = f(['precio'], 3);
      } else {
        idxDieselAuto = f(['diesel_automotriz', 'diesel'], 5);
        idxDieselDuba = f(['diesel_ultra_bajo_azufre', 'duba'], 8);
      }
      return;
    }

    if (mode === 'daily_long') {
      // Ultra-fast pre-filter: skip Regular / Premium lines without splitting!
      if (!/di[eé]sel|duba/i.test(line)) return;
      const cols = line.split(',');
      if (cols.length < 4) return;
      const sub = (cols[idxSub] ?? '').trim();
      if (!/di[eé]sel|duba/i.test(sub)) return;
      const rawDate = (cols[idxFecha] ?? '').trim();
      let isoDate = '';
      if (/^\d{4}-\d{2}-\d{2}/.test(rawDate)) {
        isoDate = rawDate.slice(0, 10);
      } else if (/^\d{2}\/\d{2}\/\d{4}/.test(rawDate)) {
        isoDate = `${rawDate.slice(6, 10)}-${rawDate.slice(3, 5)}-${rawDate.slice(0, 2)}`;
      } else {
        return;
      }
      const price = Number.parseFloat(cols[idxPrecio] ?? '');
      addObs(cols[idxPerm] ?? '', isoDate, price);
    } else {
      // Wide annual historical file (DD/MM/YYYY, cols include diesel_automotriz & DUBA)
      const cols = line.split(',');
      if (cols.length <= idxDieselAuto) return;
      const rawAuto = cols[idxDieselAuto]?.trim();
      const rawDuba = cols[idxDieselDuba]?.trim();
      if (!rawAuto && !rawDuba) return;
      const rawDate = (cols[idxFecha] ?? '').trim();
      let isoDate = '';
      if (/^\d{2}\/\d{2}\/\d{4}/.test(rawDate)) {
        isoDate = `${rawDate.slice(6, 10)}-${rawDate.slice(3, 5)}-${rawDate.slice(0, 2)}`;
      } else if (/^\d{4}-\d{2}-\d{2}/.test(rawDate)) {
        isoDate = rawDate.slice(0, 10);
      } else {
        return;
      }
      if (isoDate < cutoffIso) return;
      const price = Number.parseFloat(rawAuto || rawDuba || '');
      addObs(cols[idxPerm] ?? '', isoDate, price);
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    const chunk = leftover + decoder.decode(value, { stream: true });
    let start = 0;
    while (true) {
      const nl = chunk.indexOf('\n', start);
      if (nl === -1) break;
      const line = chunk.slice(start, nl).replace(/\r$/, '');
      processLine(line);
      start = nl + 1;
    }
    leftover = chunk.slice(start);
  }
  if (leftover.trim()) processLine(leftover.trim());

  return matchedLines;
}

export async function syncMexicoHistory(force = false): Promise<{ weeks: number; rows: number; source: string }> {
  const existingCount = (
    db
      .prepare("SELECT COUNT(*) AS cnt FROM latam_price_history WHERE country = 'MX' AND admin1_code = 'ALL'")
      .get() as { cnt: number }
  ).cnt;
  const lastSync = getMeta('latam_hist_MX_synced_at');
  if (!force && existingCount >= 40 && lastSync && Date.now() - new Date(lastSync).getTime() < 24 * 60 * 60 * 1000) {
    recordLatamSnapshotsIntoHistory('MX', 'CRE XML Oficial (Vigente)');
    return { weeks: existingCount, rows: 0, source: 'cache' };
  }

  const inflight = historySyncInFlight.get('MX');
  if (inflight) return inflight;

  const task = (async () => {
    const permisoMap = buildMxPermisoToAdmin1Map();
    const cutoffIso = addDays(new Date().toISOString().slice(0, 10), -114 * 7);

    // Discover official CNE historical & monthly 2026 CSVs from datos.gob.mx CKAN
    const ckanRes = await fetch(MX_CKAN_CNE_URL, {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(15000),
    });
    if (!ckanRes.ok) throw new Error(`datos.gob.mx CKAN HTTP ${ckanRes.status}`);
    const ckanJson = (await ckanRes.json()) as {
      result?: { results?: { title?: string; resources?: { name?: string; url?: string }[] }[] };
    };

    const petPkg = ckanJson.result?.results?.find((p) => /petrol/i.test(p.title ?? ''));
    const resources = petPkg?.resources ?? [];

    const targets: { url: string; mode: 'wide_hist' | 'daily_long'; label: string }[] = [];
    const seenUrl = new Set<string>();
    const cutoffYear = Number(cutoffIso.slice(0, 4));

    for (const r of resources) {
      const url = r.url ?? '';
      if (!url || seenUrl.has(url)) continue;
      const histM = /historico_precios_expendio_(\d{4})\.csv$/i.exec(url);
      if (histM) {
        const yr = Number(histM[1]);
        if (yr >= cutoffYear) {
          seenUrl.add(url);
          targets.push({ url, mode: 'wide_hist', label: `CNE MX Histórico ${yr}` });
        }
        continue;
      }
      if (/pl_exp_pre_dia_[^/]+\.csv$/i.test(url)) {
        seenUrl.add(url);
        targets.push({ url, mode: 'daily_long', label: `CNE MX Diário (${url.split('/').pop()})` });
      }
    }

    // Check which files were already processed in sync_sources (skip if !force)
    const syncedSet = new Set(
      (
        db.prepare("SELECT url FROM sync_sources WHERE url LIKE 'https://repodatos.atdt.gob.mx%'").all() as {
          url: string;
        }[]
      ).map((r) => r.url)
    );
    const pending = force ? targets : targets.filter((t) => !syncedSet.has(t.url));

    console.log(
      `[LATAM HIST MX] ${targets.length} arquivos oficiais CNE encontrados (${pending.length} pendentes, mapa de ${permisoMap.size} permissões).`
    );

    const markSourceStmt = db.prepare(`
      INSERT INTO sync_sources (url, label, last_synced_at, row_count)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(url) DO UPDATE SET
        last_synced_at = excluded.last_synced_at,
        row_count = excluded.row_count
    `);

    let totalRowsWritten = 0;
    // Process in small batches of 2 concurrent streams to stay fast and memory-light
    for (let i = 0; i < pending.length; i += 2) {
      const batch = pending.slice(i, i + 2);
      const batchAgg = new Map<string, BucketAgg>();
      const counts = await Promise.all(
        batch.map(async (t) => {
          const started = Date.now();
          const n = await streamAggregateMxCsv(t.url, t.mode, permisoMap, cutoffIso, batchAgg);
          console.log(
            `[LATAM HIST MX] ${t.label}: ${n.toLocaleString('pt-BR')} preços de diesel agregados em ${((Date.now() - started) / 1000).toFixed(1)}s`
          );
          return { t, n };
        })
      );

      const toInsert = [...batchAgg.entries()].map(([key, b]) => {
        const [admin1Code, weekStart] = key.split('|');
        return {
          admin1Code,
          weekStart,
          avgPrice: b.sum / b.count,
          minPrice: b.min,
          maxPrice: b.max,
          sampleCount: b.count,
          source: 'CNE / datos.gob.mx (Histórico Oficial)',
        };
      });

      totalRowsWritten += upsertHistoryRows('MX', toInsert);
      const nowIso = new Date().toISOString();
      for (const { t, n } of counts) {
        if (n > 0) markSourceStmt.run(t.url, t.label, nowIso, n);
      }
    }

    // Always overlay live CRE XML snapshot on top so latest week matches live map
    recordLatamSnapshotsIntoHistory('MX', 'CRE XML Oficial (Vigente)');
    setMeta('latam_hist_MX_synced_at', new Date().toISOString());

    const totalWeeks = (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM latam_price_history WHERE country = 'MX' AND admin1_code = 'ALL'")
        .get() as { cnt: number }
    ).cnt;
    console.log(`[LATAM HIST MX] Histórico completo pronto: ${totalWeeks} semanas oficiais.`);
    return { weeks: totalWeeks, rows: totalRowsWritten, source: 'CNE / datos.gob.mx' };
  })();

  historySyncInFlight.set('MX', task);
  try {
    return await task;
  } finally {
    historySyncInFlight.delete('MX');
  }
}

export async function syncLatamHistory(
  country: LatamCountryCode,
  force = false
): Promise<{ weeks: number; rows: number; source: string }> {
  if (country === 'CL') return syncChileHistory(force);
  if (country === 'MX') return syncMexicoHistory(force);
  const rows = recordLatamSnapshotsIntoHistory('AR', 'Secretaría de Energía (Res. 314/2016)');
  const weeks = (
    db
      .prepare("SELECT COUNT(*) AS cnt FROM latam_price_history WHERE country = 'AR' AND admin1_code = 'ALL'")
      .get() as { cnt: number }
  ).cnt;
  return { weeks, rows, source: 'Res. 314/2016 (CSV)' };
}

export async function syncAllLatamHistories(force = false): Promise<void> {
  // Run Chile first (~1.5s), then Mexico streaming in background
  await syncChileHistory(force).catch((e) => console.warn('[LATAM HIST CL] Erro:', e));
  await syncMexicoHistory(force).catch((e) => console.warn('[LATAM HIST MX] Erro:', e));
  recordLatamSnapshotsIntoHistory('AR', 'Secretaría de Energía (Res. 314/2016)');
}

export function shouldSyncLatamHistory(): boolean {
  const clCnt = (
    db
      .prepare("SELECT COUNT(*) AS cnt FROM latam_price_history WHERE country = 'CL' AND admin1_code = 'ALL'")
      .get() as { cnt: number }
  ).cnt;
  const mxCnt = (
    db
      .prepare("SELECT COUNT(*) AS cnt FROM latam_price_history WHERE country = 'MX' AND admin1_code = 'ALL'")
      .get() as { cnt: number }
  ).cnt;
  return clCnt < 40 || mxCnt < 40;
}
