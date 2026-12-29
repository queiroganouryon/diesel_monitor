import { db, getMeta, setMeta } from '../db.js';

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json,text/plain,*/*',
};

function formatBcbDate(d: Date): string {
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function bcbDateToIso(raw: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw.trim());
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

interface BcbPoint {
  data: string;
  valor: string;
}

async function fetchBcbSeries(
  sgsCode: number,
  seriesKey: string,
  monthsBack = 30
): Promise<number> {
  const end = new Date();
  const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - monthsBack, 1));
  const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${sgsCode}/dados?formato=json&dataInicial=${formatBcbDate(start)}&dataFinal=${formatBcbDate(end)}`;

  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  if (!res.ok) {
    throw new Error(`BCB SGS ${sgsCode} retornou HTTP ${res.status}`);
  }
  const data = (await res.json()) as BcbPoint[];
  if (!Array.isArray(data)) return 0;

  const stmt = db.prepare(
    `INSERT INTO macro_indicators (series, data, valor) VALUES (?, ?, ?)
     ON CONFLICT(series, data) DO UPDATE SET valor = excluded.valor`
  );

  let count = 0;
  db.exec('BEGIN');
  try {
    for (const pt of data) {
      const iso = bcbDateToIso(pt.data);
      const val = Number.parseFloat(String(pt.valor).replace(',', '.'));
      if (!iso || !Number.isFinite(val)) continue;
      stmt.run(seriesKey, iso, val);
      count++;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return count;
}

interface YahooChartResp {
  chart?: {
    result?: Array<{
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          close?: Array<number | null>;
        }>;
      };
    }>;
  };
}

async function fetchYahooSeries(symbol: string, seriesKey: string, decimals = 2): Promise<number> {
  const urls = [
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=3y&interval=1d`,
    `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=2y&interval=1d`,
  ];

  let parsed: YahooChartResp | null = null;
  let lastErr: unknown = null;

  for (const url of urls) {
    try {
      const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
      if (!res.ok) {
        lastErr = new Error(`Yahoo ${symbol} HTTP ${res.status}`);
        continue;
      }
      parsed = (await res.json()) as YahooChartResp;
      if (parsed?.chart?.result?.[0]?.timestamp?.length) break;
    } catch (err) {
      lastErr = err;
    }
  }

  const result = parsed?.chart?.result?.[0];
  const timestamps = result?.timestamp ?? [];
  const closes = result?.indicators?.quote?.[0]?.close ?? [];

  if (timestamps.length === 0) {
    throw lastErr instanceof Error ? lastErr : new Error(`Não foi possível obter série ${symbol}`);
  }

  const stmt = db.prepare(
    `INSERT INTO macro_indicators (series, data, valor) VALUES (?, ?, ?)
     ON CONFLICT(series, data) DO UPDATE SET valor = excluded.valor`
  );

  const mult = 10 ** decimals;
  let count = 0;
  db.exec('BEGIN');
  try {
    for (let i = 0; i < timestamps.length; i++) {
      const ts = timestamps[i];
      const close = closes[i];
      if (typeof ts !== 'number' || typeof close !== 'number' || !Number.isFinite(close) || close <= 0) {
        continue;
      }
      const d = new Date(ts * 1000);
      const iso = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
      stmt.run(seriesKey, iso, Math.round(close * mult) / mult);
      count++;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return count;
}

export interface MacroSyncResult {
  usdCount: number;
  ipcaCount: number;
  selicCount: number;
  brentCount: number;
  mxnCount: number;
  clpCount: number;
  arsCount: number;
  errors: string[];
  syncedAt: string;
}

export async function syncMacroIndicators(): Promise<MacroSyncResult> {
  const errors: string[] = [];
  let usdCount = 0;
  let ipcaCount = 0;
  let selicCount = 0;
  let brentCount = 0;
  let mxnCount = 0;
  let clpCount = 0;
  let arsCount = 0;

  const jobs = await Promise.allSettled([
    fetchBcbSeries(1, 'USD_BRL', 30),
    fetchBcbSeries(433, 'IPCA_MOM', 30),
    fetchBcbSeries(432, 'SELIC', 30),
    fetchYahooSeries('BZ=F', 'BRENT_USD', 2),
    fetchYahooSeries('MXN=X', 'USD_MXN', 4),
    fetchYahooSeries('CLP=X', 'USD_CLP', 2),
    fetchYahooSeries('ARS=X', 'USD_ARS', 2),
  ]);

  if (jobs[0].status === 'fulfilled') usdCount = jobs[0].value;
  else errors.push(`Dólar BCB: ${jobs[0].reason}`);

  if (jobs[1].status === 'fulfilled') ipcaCount = jobs[1].value;
  else errors.push(`IPCA BCB: ${jobs[1].reason}`);

  if (jobs[2].status === 'fulfilled') selicCount = jobs[2].value;
  else errors.push(`SELIC BCB: ${jobs[2].reason}`);

  if (jobs[3].status === 'fulfilled') brentCount = jobs[3].value;
  else errors.push(`Brent: ${jobs[3].reason}`);

  if (jobs[4].status === 'fulfilled') mxnCount = jobs[4].value;
  else errors.push(`USD/MXN: ${jobs[4].reason}`);

  if (jobs[5].status === 'fulfilled') clpCount = jobs[5].value;
  else errors.push(`USD/CLP: ${jobs[5].reason}`);

  if (jobs[6].status === 'fulfilled') arsCount = jobs[6].value;
  else errors.push(`USD/ARS: ${jobs[6].reason}`);

  const syncedAt = new Date().toISOString();
  setMeta('last_macro_sync_at', syncedAt);

  console.log(
    `[MACRO] Sincronizado: BRL=${usdCount}, Brent=${brentCount}, MXN=${mxnCount}, CLP=${clpCount}, ARS=${arsCount}, IPCA=${ipcaCount}` +
      (errors.length ? ` | avisos: ${errors.join('; ')}` : '')
  );

  return { usdCount, ipcaCount, selicCount, brentCount, mxnCount, clpCount, arsCount, errors, syncedAt };
}

export function shouldSyncMacro(): boolean {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM macro_indicators').get() as { cnt: number };
  if (Number(row.cnt) < 100) return true;
  const mxnRow = db.prepare("SELECT COUNT(*) AS cnt FROM macro_indicators WHERE series = 'USD_MXN'").get() as { cnt: number };
  if (Number(mxnRow.cnt) < 50) return true;
  const last = getMeta('last_macro_sync_at');
  if (!last) return true;
  return Date.now() - new Date(last).getTime() > 12 * 60 * 60 * 1000;
}

export function getLatamFxSnapshot() {
  const latestOf = (series: string, fallback: number) => {
    const rows = db
      .prepare('SELECT data, valor FROM macro_indicators WHERE series = ? ORDER BY data DESC LIMIT 30')
      .all(series) as { data: string; valor: number }[];
    if (rows.length === 0) {
      return {
        date: null as string | null,
        value: fallback,
        change30dPct: null as number | null,
        prev30dValue: null as number | null,
        prev30dDate: null as string | null,
      };
    }
    const latest = rows[0];
    const prev = rows[Math.min(rows.length - 1, 20)];
    const change30dPct =
      prev && prev.valor !== 0 ? Math.round(((latest.valor - prev.valor) / prev.valor) * 10000) / 100 : null;
    return {
      date: latest.data,
      value: latest.valor,
      change30dPct,
      prev30dValue: prev ? prev.valor : null,
      prev30dDate: prev ? prev.data : null,
    };
  };

  const brl = latestOf('USD_BRL', 5.5);
  const mxn = latestOf('USD_MXN', 19.5);
  const clp = latestOf('USD_CLP', 950);
  const ars = latestOf('USD_ARS', 1100);
  const brent = latestOf('BRENT_USD', 75);

  return {
    USD_BRL: brl,
    USD_MXN: mxn,
    USD_CLP: clp,
    USD_ARS: ars,
    BRENT_USD: brent,
    // Convenience multipliers: localPrice * toUsd = USD; localPrice * toBrl = BRL
    rates: {
      BR: { currency: 'BRL', symbol: 'R$', perUsd: brl.value, toUsd: 1 / brl.value, toBrl: 1 },
      MX: { currency: 'MXN', symbol: 'MX$', perUsd: mxn.value, toUsd: 1 / mxn.value, toBrl: brl.value / mxn.value },
      CL: { currency: 'CLP', symbol: 'CLP$', perUsd: clp.value, toUsd: 1 / clp.value, toBrl: brl.value / clp.value },
      AR: { currency: 'ARS', symbol: 'ARS$', perUsd: ars.value, toUsd: 1 / ars.value, toBrl: brl.value / ars.value },
    },
  };
}

export function getLatestMacroSnapshot() {
  const latestOf = (series: string) => {
    const rows = db
      .prepare('SELECT data, valor FROM macro_indicators WHERE series = ? ORDER BY data DESC LIMIT 30')
      .all(series) as { data: string; valor: number }[];
    if (rows.length === 0) return null;
    const latest = rows[0];
    const prev = rows[Math.min(rows.length - 1, 20)];
    const changePct = prev && prev.valor !== 0 ? Math.round(((latest.valor - prev.valor) / prev.valor) * 10000) / 100 : null;
    return {
      date: latest.data,
      value: latest.valor,
      change30dPct: changePct,
      prev30dValue: prev ? prev.valor : null,
      prev30dDate: prev ? prev.data : null,
    };
  };

  const usd = latestOf('USD_BRL');
  const brent = latestOf('BRENT_USD');
  const ipca = latestOf('IPCA_MOM');
  const selic = latestOf('SELIC');

  const brentBrlLiter =
    usd && brent ? Math.round(((brent.value * usd.value) / 158.9873) * 1000) / 1000 : null;

  return {
    usd,
    brent,
    brentBrlLiter,
    ipca,
    selic,
    lastMacroSyncAt: getMeta('last_macro_sync_at'),
  };
}
