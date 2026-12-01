import { db, getDbStats, setMeta } from '../db.js';
import { buildLocalityResolver, ensureIbgeLocalities, normalizeName } from './ibge.js';
import { syncMacroIndicators } from './macroSync.js';
import { syncNewsFeeds } from './newsIntel.js';

const ANP_INDEX_URL =
  'https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/serie-historica-de-precos-de-combustiveis';
const ANP_LAST_4_WEEKS_URL =
  'https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/shpc/qus/ultimas-4-semanas-diesel-gnv.csv';

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/csv,text/plain,text/html,*/*',
};

export interface SyncStatus {
  running: boolean;
  phase: 'idle' | 'ibge' | 'recent' | 'history' | 'done' | 'error';
  message: string;
  completedFiles: number;
  totalFiles: number;
  currentFile: string | null;
  lastSyncAt: string | null;
  latestCollectionDate: string | null;
  earliestCollectionDate: string | null;
  totalRows: number;
  matchedRows: number;
  unmatchedRows: number;
  error: string | null;
}

interface DiscoveredSource {
  url: string;
  label: string;
  yearMonth: number; // e.g. 202610
  alwaysRefresh: boolean;
}

let activeSyncPromise: Promise<SyncStatus> | null = null;

const state: SyncStatus = {
  running: false,
  phase: 'idle',
  message: 'Aguardando verificação',
  completedFiles: 0,
  totalFiles: 0,
  currentFile: null,
  lastSyncAt: null,
  latestCollectionDate: null,
  earliestCollectionDate: null,
  totalRows: 0,
  matchedRows: 0,
  unmatchedRows: 0,
  error: null,
};

function refreshStateStats(): void {
  const stats = getDbStats();
  state.totalRows = stats.totalRows;
  state.matchedRows = stats.matchedRows;
  state.unmatchedRows = stats.unmatchedRows;
  state.latestCollectionDate = stats.latestDate;
  state.earliestCollectionDate = stats.earliestDate;
  state.lastSyncAt = stats.lastSyncAt;
}

export function getSyncStatus(): SyncStatus {
  refreshStateStats();
  return { ...state };
}

function decodeAnpBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('iso-8859-1').decode(bytes);
  }
}

function parseSemicolonLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ';' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseBrDate(raw: string): { iso: string; anoMes: string } | null {
  const trimmed = raw.trim();
  // DD/MM/YYYY
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (m) {
    const [, dd, mm, yyyy] = m;
    return { iso: `${yyyy}-${mm}-${dd}`, anoMes: `${yyyy}-${mm}` };
  }
  // YYYY-MM-DD
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (iso) {
    return { iso: trimmed, anoMes: `${iso[1]}-${iso[2]}` };
  }
  return null;
}

function parseBrNumber(raw: string): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/\./g, '').replace(',', '.');
  const val = Number.parseFloat(cleaned);
  if (!Number.isFinite(val) || val <= 0 || val > 50) return null;
  return Math.round(val * 1000) / 1000;
}

function normalizeProduct(raw: string): 'DIESEL S10' | 'DIESEL' | null {
  const up = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  if (up === 'DIESEL S10' || up === 'OLEO DIESEL S10') return 'DIESEL S10';
  if (up === 'DIESEL' || up === 'DIESEL S500' || up === 'OLEO DIESEL') return 'DIESEL';
  return null;
}

function extractMonthFromUrl(url: string, year: number): number | null {
  const filename = url.split('/').pop() ?? '';
  // Pattern 1: starts with MM- (e.g. 10-diesel-gnv.csv, 04-dados-abertos-precos-diesel-gnv)
  const leading = /^(\d{2})-/.exec(filename);
  if (leading) {
    const mm = Number(leading[1]);
    if (mm >= 1 && mm <= 12) return mm;
  }
  // Pattern 2: contains YYYY-MM (e.g. 2026-09)
  const ym = new RegExp(`${year}-(\\d{2})`).exec(filename);
  if (ym) {
    const mm = Number(ym[1]);
    if (mm >= 1 && mm <= 12) return mm;
  }
  // Pattern 3: ends with -MM.csv (e.g. precos-diesel-gnv-12.csv)
  const trailing = /-(\d{2})(?:\.csv)?$/i.exec(filename);
  if (trailing) {
    const mm = Number(trailing[1]);
    if (mm >= 1 && mm <= 12) return mm;
  }
  return null;
}

async function discoverMonthlySources(maxMonths = 12): Promise<DiscoveredSource[]> {
  const res = await fetch(ANP_INDEX_URL, { headers: BROWSER_HEADERS });
  if (!res.ok) {
    throw new Error(`Falha ao consultar índice oficial da ANP (${res.status})`);
  }
  const html = await res.text();
  const regex = /https:\/\/[^"'\s<>]+?\/shpc\/dsan\/(20\d{2})\/[^"'\s<>]*?diesel[^"'\s<>]*/gi;

  const byYearMonth = new Map<number, DiscoveredSource>();
  let match: RegExpExecArray | null;

  while ((match = regex.exec(html)) !== null) {
    const url = match[0].replace(/&amp;/g, '&');
    if (/\.(zip|xlsx?|pdf)$/i.test(url)) continue;

    const year = Number(match[1]);
    const month = extractMonthFromUrl(url, year);
    if (!month) continue;

    const ymKey = year * 100 + month;
    if (!byYearMonth.has(ymKey)) {
      const mmStr = String(month).padStart(2, '0');
      byYearMonth.set(ymKey, {
        url,
        label: `ANP Diesel ${mmStr}/${year}`,
        yearMonth: ymKey,
        alwaysRefresh: false,
      });
    }
  }

  const sorted = [...byYearMonth.values()].sort((a, b) => b.yearMonth - a.yearMonth);
  const selected = sorted.slice(0, maxMonths);

  // Mark the 2 most recent monthly files as alwaysRefresh because ANP can append weeks to the latest month
  for (let i = 0; i < Math.min(2, selected.length); i++) {
    selected[i].alwaysRefresh = true;
  }

  return selected;
}

async function ingestCsvSource(
  source: { url: string; label: string },
  resolver: ReturnType<typeof buildLocalityResolver>
): Promise<{ inserted: number; parsed: number }> {
  const res = await fetch(source.url, { headers: BROWSER_HEADERS });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ao baixar ${source.url}`);
  }

  const buffer = await res.arrayBuffer();
  const text = decodeAnpBuffer(buffer).replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/);
  if (lines.length < 2) {
    return { inserted: 0, parsed: 0 };
  }

  const headers = parseSemicolonLine(lines[0]).map((h) => normalizeName(h));
  const colIdx = (candidates: string[]): number => {
    for (const c of candidates) {
      const idx = headers.findIndex((h) => h === c || h.includes(c));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const idxEstado = colIdx(['ESTADO SIGLA', 'ESTADO']);
  const idxMunicipio = colIdx(['MUNICIPIO']);
  const idxRevenda = colIdx(['REVENDA']);
  const idxCnpj = colIdx(['CNPJ DA REVENDA', 'CNPJ']);
  const idxRua = colIdx(['NOME DA RUA']);
  const idxNum = colIdx(['NUMERO RUA']);
  const idxBairro = colIdx(['BAIRRO']);
  const idxCep = colIdx(['CEP']);
  const idxProduto = colIdx(['PRODUTO']);
  const idxData = colIdx(['DATA DA COLETA']);
  const idxValor = colIdx(['VALOR DE VENDA']);
  const idxBandeira = colIdx(['BANDEIRA']);

  if (idxEstado === -1 || idxMunicipio === -1 || idxProduto === -1 || idxData === -1 || idxValor === -1) {
    throw new Error(`Formato inesperado no CSV ANP (${source.label}): colunas=${headers.join(', ')}`);
  }

  const insertStmt = db.prepare(`
    INSERT OR IGNORE INTO fuel_prices (
      region_id, state_id, state_sigla, municipio_id, municipio_nome,
      revenda, cnpj, endereco, bairro, cep,
      produto, data_coleta, ano_mes, valor_venda, bandeira
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const upsertSourceStmt = db.prepare(`
    INSERT INTO sync_sources (url, label, last_synced_at, row_count)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(url) DO UPDATE SET label = excluded.label, last_synced_at = excluded.last_synced_at, row_count = excluded.row_count
  `);

  let parsed = 0;
  let inserted = 0;

  db.exec('BEGIN');
  try {
    for (let i = 1; i < lines.length; i++) {
      const rawLine = lines[i];
      if (!rawLine || rawLine.length < 10) continue;

      const cols = parseSemicolonLine(rawLine);
      const produto = normalizeProduct(cols[idxProduto] ?? '');
      if (!produto) continue;

      const valor = parseBrNumber(cols[idxValor] ?? '');
      if (valor === null) continue;

      const dateParsed = parseBrDate(cols[idxData] ?? '');
      if (!dateParsed) continue;

      const ufSigla = (cols[idxEstado] ?? '').trim().toUpperCase();
      const stateRec = resolver.getStateBySigla(ufSigla);
      if (!stateRec) continue;

      const rawMun = (cols[idxMunicipio] ?? '').trim();
      const munRec = resolver.resolveMunicipality(ufSigla, rawMun);

      const revenda = (cols[idxRevenda] ?? '').trim() || 'REVENDA NÃO INFORMADA';
      const cnpj = (cols[idxCnpj] ?? '').trim() || `${ufSigla}:${rawMun}:${revenda}`;
      const rua = idxRua >= 0 ? (cols[idxRua] ?? '').trim() : '';
      const num = idxNum >= 0 ? (cols[idxNum] ?? '').trim() : '';
      const endereco = rua ? (num && num !== 'S/N' ? `${rua}, ${num}` : rua) : '';
      const bairro = idxBairro >= 0 ? (cols[idxBairro] ?? '').trim() : '';
      const cep = idxCep >= 0 ? (cols[idxCep] ?? '').trim() : '';
      const bandeira = (idxBandeira >= 0 ? (cols[idxBandeira] ?? '').trim().toUpperCase() : '') || 'NÃO INFORMADA';

      parsed++;
      const resRun = insertStmt.run(
        stateRec.region_id,
        stateRec.id,
        stateRec.sigla,
        munRec ? munRec.id : null,
        munRec ? munRec.nome : rawMun,
        revenda,
        cnpj,
        endereco,
        bairro,
        cep,
        produto,
        dateParsed.iso,
        dateParsed.anoMes,
        valor,
        bandeira
      );
      if (Number(resRun.changes) > 0) {
        inserted++;
      }
    }

    upsertSourceStmt.run(source.url, source.label, new Date().toISOString(), parsed);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { inserted, parsed };
}

export function triggerAnpSync(options: { force?: boolean; months?: number } = {}): Promise<SyncStatus> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  const force = Boolean(options.force);
  const maxMonths = options.months ?? 24;

  activeSyncPromise = (async () => {
    state.running = true;
    state.error = null;
    state.completedFiles = 0;
    state.totalFiles = 1;
    state.phase = 'ibge';
    state.message = 'Carregando localidades oficiais do IBGE...';
    state.currentFile = 'IBGE Localidades v1';

    try {
      await ensureIbgeLocalities();
      const resolver = buildLocalityResolver();

      // Stage 1: Always sync the rolling official 4-week file first so the UI gets fresh data right away
      state.phase = 'recent';
      state.message = 'Baixando últimas 4 semanas oficiais da ANP...';
      state.currentFile = 'ANP Últimas 4 semanas (Diesel)';
      console.log('[ANP] Sincronizando arquivo oficial das últimas 4 semanas...');

      const recentRes = await ingestCsvSource(
        { url: ANP_LAST_4_WEEKS_URL, label: 'ANP Últimas 4 Semanas' },
        resolver
      );
      console.log(`[ANP] Últimas 4 semanas: ${recentRes.parsed} linhas diesel, ${recentRes.inserted} novas.`);
      state.completedFiles = 1;
      refreshStateStats();

      // Stage 2: Discover and sync up to 24 monthly official Diesel files
      state.phase = 'history';
      state.message = `Consultando série histórica mensal (${maxMonths} meses) na ANP...`;
      let monthlySources: DiscoveredSource[] = [];
      try {
        monthlySources = await discoverMonthlySources(maxMonths);
      } catch (err) {
        console.warn('[ANP] Aviso ao descobrir arquivos mensais:', err);
      }

      const syncedUrls = new Set(
        (db.prepare('SELECT url FROM sync_sources').all() as { url: string }[]).map((r) => r.url)
      );

      const pendingSources = monthlySources.filter(
        (src) => force || src.alwaysRefresh || !syncedUrls.has(src.url)
      );

      state.totalFiles = 1 + pendingSources.length + 2;

      for (const src of pendingSources) {
        state.currentFile = src.label;
        state.message = `Importando ${src.label} (${state.completedFiles}/${state.totalFiles})...`;
        try {
          const r = await ingestCsvSource(src, resolver);
          console.log(`[ANP] ${src.label}: ${r.parsed} linhas diesel, ${r.inserted} novas.`);
        } catch (fileErr) {
          console.warn(`[ANP] Falha ao importar ${src.label}:`, fileErr);
        }
        state.completedFiles++;
        refreshStateStats();
      }

      // Stage 3: Sync official BCB macro indicators + Brent crude
      state.currentFile = 'BCB (Dólar/IPCA/SELIC) & Brent';
      state.message = 'Sincronizando indicadores macro (Banco Central + Brent)...';
      try {
        await syncMacroIndicators();
      } catch (macroErr) {
        console.warn('[MACRO] Aviso ao sincronizar indicadores macro:', macroErr);
      }
      state.completedFiles++;

      // Stage 4: Sync News RSS feeds (Agência Brasil + Google News)
      state.currentFile = 'Radar de Notícias (Agência Brasil + Google News)';
      state.message = 'Atualizando radar de notícias do setor...';
      try {
        await syncNewsFeeds();
      } catch (newsErr) {
        console.warn('[NEWS] Aviso ao sincronizar notícias:', newsErr);
      }
      state.completedFiles++;

      setMeta('last_sync_at', new Date().toISOString());
      state.running = false;
      state.phase = 'done';
      state.currentFile = null;
      state.message = 'Dados oficiais ANP sincronizados';
      refreshStateStats();
      console.log(
        `[ANP] Sincronização concluída: ${state.totalRows} registros (${state.earliestCollectionDate} até ${state.latestCollectionDate}), casados IBGE: ${state.matchedRows}/${state.totalRows}.`
      );
      return getSyncStatus();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      state.running = false;
      state.phase = 'error';
      state.error = msg;
      state.message = `Erro na sincronização: ${msg}`;
      console.error('[ANP] Erro na sincronização:', err);
      refreshStateStats();
      return getSyncStatus();
    } finally {
      state.running = false;
      activeSyncPromise = null;
    }
  })();

  return activeSyncPromise;
}

export function shouldAutoSync(): boolean {
  const stats = getDbStats();
  if (stats.totalRows === 0) return true;
  if (!stats.lastSyncAt) return true;
  const ageMs = Date.now() - new Date(stats.lastSyncAt).getTime();
  return ageMs > 24 * 60 * 60 * 1000;
}
