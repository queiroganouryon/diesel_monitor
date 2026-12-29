import zlib from 'node:zlib';
import { db, getMeta, setMeta } from '../db.js';
import { round2 } from './forecast.js';

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json,application/pdf,*/*',
};

const FADEEAC_PAGE_API = 'https://www.fadeeac.org.ar/wp-json/wp/v2/pages/1802';
const FADEEAC_FALLBACK_PDFS: Record<number, string> = {
  2026: 'https://www.fadeeac.org.ar/wp-content/uploads/2026/12/Noviembre-2026.pdf',
  2025: 'https://www.fadeeac.org.ar/wp-content/uploads/2026/01/Diciembre-2025.pdf',
  2024: 'https://www.fadeeac.org.ar/wp-content/uploads/2025/01/DICIEMBRE-2024-.pdf',
};

const AR_INDEC_IPC_URL =
  'https://apis.datos.gob.ar/series/api/series?ids=148.3_INIVELNAL_DICI_M_26&start_date=2023-11-01&format=json';

export const FADEEAC_RUBROS: {
  code: string;
  label: string;
  pdfPatterns: RegExp[];
}[] = [
  { code: 'COMBUSTIBLE', label: 'Combustible (Gasoil)', pdfPatterns: [/1\s+COMBUSTIBLE/i] },
  { code: 'LUBRICANTES', label: 'Lubricantes', pdfPatterns: [/2\s+LUBRICANTES/i] },
  { code: 'NEUMATICOS', label: 'Neumáticos', pdfPatterns: [/3\s+NEUM[AÁ]TICOS/i] },
  { code: 'REPARACIONES', label: 'Reparaciones', pdfPatterns: [/4\s+REPARACIONES/i] },
  { code: 'MATERIAL_RODANTE', label: 'Material Rodante', pdfPatterns: [/5\s+MATERIAL\s+RODANTE/i] },
  { code: 'PERSONAL', label: 'Personal (Conducción)', pdfPatterns: [/6\s+PERSONAL/i] },
  { code: 'SEGUROS', label: 'Seguros', pdfPatterns: [/7\s+SEGUROS/i] },
  { code: 'PATENTES', label: 'Patentes y Tasas', pdfPatterns: [/8\s+PATENTES\s+Y\s+TASAS/i] },
  { code: 'COSTO_FINANCIERO', label: 'Costo Financiero', pdfPatterns: [/9\s+C[O0]STO\s+FINANCIERO/i] },
  { code: 'GASTOS_GENERALES', label: 'Gastos Generales', pdfPatterns: [/10\s+GASTOS\s+GENERALES/i] },
  { code: 'PEAJE', label: 'Peaje', pdfPatterns: [/11\s+PEAJE/i] },
  { code: 'GENERAL', label: 'ICT Geral (FADEEAC)', pdfPatterns: [/COSTO\s+GENERAL/i, /ACUMULADO\s+GRAL\.?/i] },
];

function extractPdfText(buf: Buffer): string {
  const raw = buf.toString('latin1');
  let out = '';
  for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    try {
      const inf = zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
      if (!inf.includes('BT')) continue;
      const tokens = [...inf.matchAll(/\(([^()]*)\)\s*Tj|\[([^\]]*)\]\s*TJ/g)]
        .map((x) =>
          (x[1] || x[2] || '')
            .replace(/\)-?\d+(?:\.\d+)?\(/g, '')
            .replace(/[()]/g, '')
            .replace(/\\(\d{3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)))
        )
        .join(' ');
      if (tokens.trim()) out += ' ' + tokens;
    } catch {
      // Skip non-FlateDecode / binary image streams
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function parseArDecimal(raw: string): number {
  const clean = raw.trim().replace('%', '').replace(/\./g, '').replace(',', '.');
  return Number.parseFloat(clean);
}

interface ParsedFadeeacRow {
  ym: string;
  rubroCode: string;
  rubroLabel: string;
  momPct: number;
  ytdIndex: number | null;
  sourceUrl: string;
}

function parseFadeeacPdf(text: string, year: number, sourceUrl: string): ParsedFadeeacRow[] {
  // Split into Table 1 (Monthly % evolution) and Table 2 (YTD accumulated index)
  const splitIdx = text.search(/INDICE\s+ACUMULADO\s+DE\s+AUMENTO/i);
  const momSection = splitIdx > 0 ? text.slice(0, splitIdx) : text;
  const ytdSection = splitIdx > 0 ? text.slice(splitIdx) : '';

  const yy = String(year).slice(-2);
  // Extract ordered list of months declared in header (01/26 .. 12/26)
  const monthMatches = [...momSection.matchAll(new RegExp(`\\b(0[1-9]|1[0-2])/${yy}\\b`, 'g'))];
  const months = monthMatches.length > 0
    ? [...new Set(monthMatches.map((m) => `${year}-${m[1]}`))]
    : Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);

  // Helper: slice text between rubro header and next rubro header
  const extractValuesForRubro = (
    section: string,
    rubroIdx: number,
    isPercent: boolean
  ): number[] => {
    if (!section) return [];
    const cur = FADEEAC_RUBROS[rubroIdx];
    let startPos = -1;
    let matchLen = 0;
    for (const pat of cur.pdfPatterns) {
      const m = pat.exec(section);
      if (m) {
        startPos = m.index;
        matchLen = m[0].length;
        break;
      }
    }
    if (startPos === -1) return [];

    // Find start of next rubro after startPos + matchLen
    let endPos = section.length;
    for (let j = rubroIdx + 1; j < FADEEAC_RUBROS.length; j++) {
      for (const pat of FADEEAC_RUBROS[j].pdfPatterns) {
        const sub = section.slice(startPos + matchLen);
        const m = pat.exec(sub);
        if (m) {
          endPos = Math.min(endPos, startPos + matchLen + m.index);
        }
      }
    }
    const slice = section.slice(startPos + matchLen, endPos);
    const numRe = isPercent ? /-?\d+,\d+%/g : /\b\d{2,4},\d{2}\b/g;
    return [...slice.matchAll(numRe)]
      .map((m) => parseArDecimal(m[0]))
      .filter((n) => Number.isFinite(n))
      .slice(0, 12);
  };

  const rows: ParsedFadeeacRow[] = [];
  for (let rIdx = 0; rIdx < FADEEAC_RUBROS.length; rIdx++) {
    const rubro = FADEEAC_RUBROS[rIdx];
    const momVals = extractValuesForRubro(momSection, rIdx, true);
    const ytdVals = extractValuesForRubro(ytdSection, rIdx, false);
    const count = Math.min(months.length, momVals.length);

    for (let i = 0; i < count; i++) {
      rows.push({
        ym: months[i],
        rubroCode: rubro.code,
        rubroLabel: rubro.label,
        momPct: round2(momVals[i]),
        ytdIndex: ytdVals[i] !== undefined ? round2(ytdVals[i]) : null,
        sourceUrl,
      });
    }
  }
  return rows;
}

async function discoverFadeeacPdfUrls(): Promise<Map<number, string>> {
  const byYear = new Map<number, string>(
    Object.entries(FADEEAC_FALLBACK_PDFS).map(([y, u]) => [Number(y), u])
  );
  try {
    const res = await fetch(FADEEAC_PAGE_API, {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return byYear;
    const json = (await res.json()) as { content?: { rendered?: string } };
    const html = json.content?.rendered ?? '';
    const pdfs = [...html.matchAll(/https?:\/\/[^"'\s<>]+\.pdf/gi)].map((m) => m[0]);

    const currentYear = new Date().getUTCFullYear();
    const targetYears = [currentYear, currentYear - 1, currentYear - 2];

    for (const yr of targetYears) {
      // Find first monthly/annual ICT PDF for this year (e.g. Noviembre-2026.pdf, Diciembre-2025.pdf, DICIEMBRE-2024-.pdf)
      const match = pdfs.find((u) => {
        const fname = u.split('/').pop() ?? '';
        return (
          new RegExp(`(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|ene|dic).*${yr}`, 'i').test(
            fname
          ) && !/acuerdo|derechos/i.test(fname)
        );
      });
      if (match) byYear.set(yr, match);
    }
  } catch {
    // Use verified fallback URLs
  }
  return byYear;
}

async function syncArgentinaIndecIpc(): Promise<number> {
  try {
    const res = await fetch(AR_INDEC_IPC_URL, {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return 0;
    const json = (await res.json()) as { data?: [string, number | null][] };
    const pts = (json.data ?? []).filter(
      (row): row is [string, number] =>
        typeof row[0] === 'string' && typeof row[1] === 'number' && Number.isFinite(row[1]) && row[1] > 0
    );
    if (pts.length < 2) return 0;

    const stmt = db.prepare(`
      INSERT INTO macro_indicators (series, data, valor)
      VALUES (?, ?, ?)
      ON CONFLICT(series, data) DO UPDATE SET valor = excluded.valor
    `);

    db.exec('BEGIN');
    try {
      for (let i = 0; i < pts.length; i++) {
        const [dateIso, idxVal] = pts[i];
        stmt.run('AR_IPC_IDX', dateIso, idxVal);
        if (i > 0) {
          const prevVal = pts[i - 1][1];
          const momPct = ((idxVal - prevVal) / prevVal) * 100;
          stmt.run('AR_IPC_MOM', dateIso, round2(momPct));
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return pts.length;
  } catch (err) {
    console.warn('[FADEEAC] Falha ao sincronizar IPC Nacional INDEC:', err instanceof Error ? err.message : err);
    return 0;
  }
}

let fadeeacInFlight: Promise<{ months: number; rows: number; ipcMonths: number }> | null = null;

export async function syncFadeeacAndArgentinaMacro(
  force = false
): Promise<{ months: number; rows: number; ipcMonths: number }> {
  const existingMonths = (
    db
      .prepare("SELECT COUNT(DISTINCT ym) AS cnt FROM fadeeac_monthly WHERE rubro_code = 'COMBUSTIBLE'")
      .get() as { cnt: number }
  ).cnt;
  const lastSync = getMeta('fadeeac_last_synced_at');
  if (
    !force &&
    existingMonths >= 24 &&
    lastSync &&
    Date.now() - new Date(lastSync).getTime() < 24 * 60 * 60 * 1000
  ) {
    return { months: existingMonths, rows: 0, ipcMonths: 0 };
  }

  if (fadeeacInFlight) return fadeeacInFlight;

  fadeeacInFlight = (async () => {
    const [pdfMap, ipcMonths] = await Promise.all([
      discoverFadeeacPdfUrls(),
      syncArgentinaIndecIpc(),
    ]);

    const yearsSorted = [...pdfMap.keys()].sort((a, b) => a - b);
    const allParsed: ParsedFadeeacRow[] = [];

    for (const yr of yearsSorted) {
      const url = pdfMap.get(yr)!;
      try {
        const res = await fetch(url, {
          headers: BROWSER_HEADERS,
          signal: AbortSignal.timeout(20000),
        });
        if (!res.ok) {
          console.warn(`[FADEEAC] HTTP ${res.status} em ${url}`);
          continue;
        }
        const buf = Buffer.from(await res.arrayBuffer());
        const text = extractPdfText(buf);
        const rows = parseFadeeacPdf(text, yr, url);
        allParsed.push(...rows);
        console.log(`[FADEEAC] ${yr}: ${rows.length} valores extraídos de ${url.split('/').pop()}`);
      } catch (err) {
        console.warn(`[FADEEAC] Erro ao baixar ${yr} (${url}):`, err instanceof Error ? err.message : err);
      }
    }

    if (allParsed.length > 0) {
      const stmt = db.prepare(`
        INSERT INTO fadeeac_monthly (ym, rubro_code, rubro_label, mom_pct, ytd_index, source_url)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(ym, rubro_code) DO UPDATE SET
          rubro_label = excluded.rubro_label,
          mom_pct = excluded.mom_pct,
          ytd_index = excluded.ytd_index,
          source_url = excluded.source_url
      `);

      db.exec('BEGIN');
      try {
        for (const r of allParsed) {
          stmt.run(r.ym, r.rubroCode, r.rubroLabel, r.momPct, r.ytdIndex, r.sourceUrl);
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      setMeta('fadeeac_last_synced_at', new Date().toISOString());
    }

    const totalMonths = (
      db
        .prepare("SELECT COUNT(DISTINCT ym) AS cnt FROM fadeeac_monthly WHERE rubro_code = 'COMBUSTIBLE'")
        .get() as { cnt: number }
    ).cnt;
    console.log(
      `[FADEEAC] Sincronização concluída: ${totalMonths} meses FADEEAC (${allParsed.length} registros) + ${ipcMonths} meses IPC INDEC.`
    );
    return { months: totalMonths, rows: allParsed.length, ipcMonths };
  })();

  try {
    return await fadeeacInFlight;
  } finally {
    fadeeacInFlight = null;
  }
}

export function shouldSyncFadeeac(): boolean {
  const cnt = (
    db
      .prepare("SELECT COUNT(DISTINCT ym) AS cnt FROM fadeeac_monthly WHERE rubro_code = 'COMBUSTIBLE'")
      .get() as { cnt: number }
  ).cnt;
  if (cnt < 24) return true;
  const lastSync = getMeta('fadeeac_last_synced_at');
  if (!lastSync) return true;
  return Date.now() - new Date(lastSync).getTime() > 24 * 60 * 60 * 1000;
}
