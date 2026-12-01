import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DATA_DIR = path.resolve(__dirname, '..', '..', 'data');
export const MESH_CACHE_DIR = path.join(DATA_DIR, 'meshes');
export const DB_PATH = path.join(DATA_DIR, 'diesel.sqlite');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(MESH_CACHE_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA temp_store = MEMORY;
  PRAGMA cache_size = -64000;

  CREATE TABLE IF NOT EXISTS regions (
    id INTEGER PRIMARY KEY,
    sigla TEXT NOT NULL UNIQUE,
    nome TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS states (
    id INTEGER PRIMARY KEY,
    sigla TEXT NOT NULL UNIQUE,
    nome TEXT NOT NULL,
    region_id INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS municipalities (
    id INTEGER PRIMARY KEY,
    nome TEXT NOT NULL,
    nome_norm TEXT NOT NULL,
    state_id INTEGER NOT NULL,
    state_sigla TEXT NOT NULL,
    region_id INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS fuel_prices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    region_id INTEGER NOT NULL,
    state_id INTEGER NOT NULL,
    state_sigla TEXT NOT NULL,
    municipio_id INTEGER,
    municipio_nome TEXT NOT NULL,
    revenda TEXT NOT NULL,
    cnpj TEXT NOT NULL,
    endereco TEXT,
    bairro TEXT,
    cep TEXT,
    produto TEXT NOT NULL,
    data_coleta TEXT NOT NULL,
    ano_mes TEXT NOT NULL,
    valor_venda REAL NOT NULL,
    bandeira TEXT NOT NULL,
    UNIQUE(cnpj, produto, data_coleta, valor_venda)
  );

  CREATE TABLE IF NOT EXISTS sync_sources (
    url TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    last_synced_at TEXT NOT NULL,
    row_count INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS macro_indicators (
    series TEXT NOT NULL,
    data TEXT NOT NULL,
    valor REAL NOT NULL,
    PRIMARY KEY (series, data)
  );

  CREATE TABLE IF NOT EXISTS news_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    title_norm TEXT NOT NULL UNIQUE,
    source TEXT NOT NULL,
    url TEXT NOT NULL,
    published_at TEXT NOT NULL,
    driver TEXT NOT NULL,
    sentiment TEXT NOT NULL,
    relevance REAL NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS custom_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_date TEXT NOT NULL,
    title TEXT NOT NULL,
    driver TEXT NOT NULL,
    sentiment TEXT NOT NULL,
    notes TEXT,
    impact_pct REAL,
    url TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_mun_norm ON municipalities(state_sigla, nome_norm);
  CREATE INDEX IF NOT EXISTS idx_mun_state ON municipalities(state_id);
  CREATE INDEX IF NOT EXISTS idx_fp_date_prod ON fuel_prices(data_coleta, produto);
  CREATE INDEX IF NOT EXISTS idx_fp_prod_date ON fuel_prices(produto, data_coleta);
  CREATE INDEX IF NOT EXISTS idx_fp_state_date ON fuel_prices(state_id, data_coleta, produto);
  CREATE INDEX IF NOT EXISTS idx_fp_mun_date ON fuel_prices(municipio_id, data_coleta, produto);
  CREATE INDEX IF NOT EXISTS idx_fp_reg_date ON fuel_prices(region_id, data_coleta, produto);
  CREATE INDEX IF NOT EXISTS idx_fp_bandeira ON fuel_prices(bandeira, data_coleta, produto);
  CREATE INDEX IF NOT EXISTS idx_fp_anomes ON fuel_prices(ano_mes, produto);
  CREATE INDEX IF NOT EXISTS idx_macro_series_date ON macro_indicators(series, data);
  CREATE INDEX IF NOT EXISTS idx_news_pub ON news_events(published_at DESC);
  CREATE INDEX IF NOT EXISTS idx_news_driver ON news_events(driver, published_at DESC);
  CREATE INDEX IF NOT EXISTS idx_custom_events_date ON custom_events(event_date DESC);
`);

// Safe incremental column migration for existing SQLite databases
try {
  const cols = db.prepare('PRAGMA table_info(custom_events)').all() as { name: string }[];
  if (!cols.some((c) => c.name === 'url')) {
    db.exec('ALTER TABLE custom_events ADD COLUMN url TEXT');
  }
} catch {
  // ignore if already present
}

export function getMeta(key: string): string | null {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function setMeta(key: string, value: string): void {
  db.prepare(
    'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value);
}

export function getDbStats(): {
  totalRows: number;
  matchedRows: number;
  unmatchedRows: number;
  latestDate: string | null;
  earliestDate: string | null;
  lastSyncAt: string | null;
} {
  const row = db.prepare(`
    SELECT
      COUNT(*) AS total_rows,
      SUM(CASE WHEN municipio_id IS NOT NULL THEN 1 ELSE 0 END) AS matched_rows,
      MAX(data_coleta) AS latest_date,
      MIN(data_coleta) AS earliest_date
    FROM fuel_prices
  `).get() as {
    total_rows: number;
    matched_rows: number | null;
    latest_date: string | null;
    earliest_date: string | null;
  };

  const totalRows = Number(row.total_rows ?? 0);
  const matchedRows = Number(row.matched_rows ?? 0);

  return {
    totalRows,
    matchedRows,
    unmatchedRows: totalRows - matchedRows,
    latestDate: row.latest_date ?? null,
    earliestDate: row.earliest_date ?? null,
    lastSyncAt: getMeta('last_sync_at'),
  };
}
