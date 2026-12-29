import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from './db.js';
import {
  getFiltersMeta,
  getMapData,
  getRanking,
  getStations,
  getSummary,
  getTimeSeries,
  type QueryFilters,
} from './services/analytics.js';
import { getSyncStatus, triggerAnpSync } from './services/anpSync.js';
import { getArgentinaFadeeacAnalytics } from './services/fadeeacAnalytics.js';
import { syncFadeeacAndArgentinaMacro } from './services/fadeeacSync.js';
import { getForecastAnalysis } from './services/forecast.js';
import { ensureIbgeLocalities, getIbgeMesh } from './services/ibge.js';
import {
  getLatamCountryDashboard,
  getLatamIntelligence,
  getLatamOverview,
  getLatamStations,
  getLatamTimeSeries,
} from './services/latamAnalytics.js';
import { getLatamMesh, type LatamCountryCode } from './services/latamGeo.js';
import { syncAllLatamHistories } from './services/latamHistorySync.js';
import { syncAllLatamCountries } from './services/latamSync.js';
import { getLatamFxSnapshot, syncMacroIndicators } from './services/macroSync.js';
import { getCountryMarketProfile } from './services/marketProfiles.js';
import { getModelArenaBenchmark } from './services/modelArena.js';
import { getNewsIntelligence, syncNewsFeeds } from './services/newsIntel.js';
import { getPassThroughAnalysis } from './services/passThrough.js';
import { getRelationalAnalysis } from './services/relations.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUT_DIR = path.resolve(__dirname, '..', '..', 'client', 'public', 'data');

const SHOULD_SYNC = process.argv.includes('--sync');

function writeJson(relPath: string, data: unknown) {
  const full = path.join(OUT_DIR, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, JSON.stringify(data), 'utf-8');
}

async function runSafe(label: string, fn: () => Promise<unknown>) {
  try {
    console.log(`[EXPORT] Sync: ${label}...`);
    await fn();
  } catch (err) {
    console.warn(`[EXPORT] Aviso em ${label}:`, err instanceof Error ? err.message : err);
  }
}

function seedPublicHistoryIfPresent() {
  const seedPath = path.resolve(__dirname, '..', 'seed', 'latam-history-seed.json');
  if (!fs.existsSync(seedPath)) return;
  try {
    const raw = JSON.parse(fs.readFileSync(seedPath, 'utf-8')) as {
      latamHistory?: Array<{
        country: string;
        admin1_code: string;
        week_start: string;
        avg_price: number;
        min_price: number | null;
        max_price: number | null;
        sample_count: number | null;
        source: string | null;
      }>;
      fadeeacMonthly?: Array<{
        ym: string;
        rubro_code: string;
        rubro_label: string;
        mom_pct: number;
        ytd_index: number | null;
        source_url: string | null;
      }>;
    };
    const insHist = db.prepare(`
      INSERT OR IGNORE INTO latam_price_history
        (country, admin1_code, week_start, avg_price, min_price, max_price, sample_count, source)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let hCount = 0;
    for (const r of raw.latamHistory ?? []) {
      const info = insHist.run(
        r.country,
        r.admin1_code,
        r.week_start,
        r.avg_price,
        r.min_price,
        r.max_price,
        r.sample_count,
        r.source
      );
      if (info.changes > 0) hCount += 1;
    }

    const insFad = db.prepare(`
      INSERT OR IGNORE INTO fadeeac_monthly
        (ym, rubro_code, rubro_label, mom_pct, ytd_index, source_url)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    let fCount = 0;
    for (const r of raw.fadeeacMonthly ?? []) {
      const info = insFad.run(
        r.ym,
        r.rubro_code,
        r.rubro_label,
        r.mom_pct,
        r.ytd_index,
        r.source_url
      );
      if (info.changes > 0) fCount += 1;
    }
    if (hCount > 0 || fCount > 0) {
      console.log(`[EXPORT] Seed aplicado: +${hCount} semanas LATAM, +${fCount} linhas FADEEAC`);
    }
  } catch (err) {
    console.warn('[EXPORT] Aviso ao aplicar seed histórico:', err instanceof Error ? err.message : err);
  }
}

async function main() {
  const t0 = Date.now();
  fs.mkdirSync(OUT_DIR, { recursive: true });

  seedPublicHistoryIfPresent();

  if (SHOULD_SYNC) {
    await runSafe('IBGE localities', () => ensureIbgeLocalities());
    await runSafe('ANP (24m)', () => triggerAnpSync({ force: false, months: 24 }));
    await runSafe('Macro (BCB + Brent)', () => syncMacroIndicators());
    await runSafe('News feeds', () => syncNewsFeeds());
    await runSafe('LATAM snapshots', () => syncAllLatamCountries());
    await runSafe('LATAM histories', () => syncAllLatamHistories(false));
    await runSafe('Argentina FADEEAC + INDEC', () => syncFadeeacAndArgentinaMacro(false));
  }

  console.log(`[EXPORT] Gerando JSONs estáticos em ${OUT_DIR}...`);

  // 1. Core metadata & sync status
  const syncStatus = getSyncStatus();
  const filtersMeta = getFiltersMeta();
  writeJson('sync-status.json', syncStatus);
  writeJson('filters.json', filtersMeta);

  // 2. Brazil default national views (S10, last_week + other key periods)
  const brPeriods = ['last_week', 'last_4_weeks', 'last_90_days', 'last_12_months'] as const;
  for (const period of brPeriods) {
    const f: QueryFilters = { product: 'S10', period, bandeira: 'ALL' };
    writeJson(`br/summary-${period}.json`, getSummary(f));
    writeJson(`br/map-state-${period}.json`, getMapData(f, 'state'));
    writeJson(`br/map-region-${period}.json`, getMapData(f, 'region'));
    writeJson(`br/ranking-${period}.json`, getRanking(f));
  }
  const brBase: QueryFilters = { product: 'S10', period: 'last_week', bandeira: 'ALL' };
  writeJson('br/timeseries-week.json', getTimeSeries(brBase, 'week'));
  writeJson('br/timeseries-month.json', getTimeSeries(brBase, 'month'));
  writeJson('br/stations.json', getStations(brBase, { limit: 200, offset: 0, sortBy: 'price_asc' }));

  // 3. Brazil Intelligence (Forecast, Models Arena, Relations, Pass-Through, News)
  const brProfile = getCountryMarketProfile('BR');
  for (const h of [4, 8, 12] as const) {
    writeJson(`br/forecast-${h}.json`, {
      ...getForecastAnalysis({ product: 'S10', horizon: h }),
      marketProfile: brProfile,
    });
    writeJson(`br/models-${h}.json`, getModelArenaBenchmark({ product: 'S10', horizon: h }));
  }
  for (const w of [26, 52, 104] as const) {
    writeJson(`br/relations-${w}.json`, getRelationalAnalysis({ product: 'S10', windowWeeks: w }));
  }
  for (const w of [52, 104] as const) {
    writeJson(`br/passthrough-${w}.json`, getPassThroughAnalysis({ product: 'S10', windowWeeks: w }));
  }
  writeJson(
    'br/news.json',
    getNewsIntelligence({ country: 'BR', driver: 'ALL', sentiment: 'ALL', limit: 40, product: 'S10' })
  );

  // 4. LATAM Overview & FX
  writeJson('latam/fx.json', getLatamFxSnapshot());
  for (const h of [4, 8, 12] as const) {
    writeJson(`latam/overview-${h}.json`, getLatamOverview(h));
  }

  // 5. LATAM Country Dashboards, Time Series, Intelligence & Stations
  const latamCodes: LatamCountryCode[] = ['MX', 'CL', 'AR'];
  for (const code of latamCodes) {
    writeJson(`latam/${code}/dashboard.json`, getLatamCountryDashboard(code));
    writeJson(`latam/${code}/timeseries-week.json`, getLatamTimeSeries(code, { granularity: 'week' }));
    writeJson(`latam/${code}/timeseries-month.json`, getLatamTimeSeries(code, { granularity: 'month' }));
    writeJson(
      `latam/${code}/stations.json`,
      getLatamStations(code, { limit: 150, offset: 0, sortBy: 'price_asc' })
    );
    for (const h of [4, 8, 12] as const) {
      writeJson(`latam/${code}/intelligence-${h}.json`, getLatamIntelligence(code, { horizon: h }));
    }
  }
  for (const hm of [3, 6] as const) {
    writeJson(`latam/AR/fadeeac-${hm}.json`, getArgentinaFadeeacAnalytics({ horizonMonths: hm }));
  }

  // 6. Per-State Brazil drill-down data + Geographic Meshes (IBGE + LATAM)
  await runSafe('IBGE mesh regions', async () => {
    writeJson('geo/mesh-regions.json', await getIbgeMesh('regions'));
  });
  await runSafe('IBGE mesh states', async () => {
    writeJson('geo/mesh-states.json', await getIbgeMesh('states'));
  });
  for (const st of filtersMeta.states) {
    const sf: QueryFilters = { product: 'S10', period: 'last_week', bandeira: 'ALL', stateId: st.id };
    writeJson(`br/state/${st.id}/summary.json`, getSummary(sf));
    writeJson(`br/state/${st.id}/map-municipality.json`, getMapData(sf, 'municipality'));
    writeJson(`br/state/${st.id}/ranking.json`, getRanking(sf));
    writeJson(`br/state/${st.id}/timeseries-week.json`, getTimeSeries(sf, 'week'));
    writeJson(`br/state/${st.id}/timeseries-month.json`, getTimeSeries(sf, 'month'));
    await runSafe(`IBGE mesh state ${st.id} (${st.sigla})`, async () => {
      writeJson(`geo/mesh-state-${st.id}.json`, await getIbgeMesh('state', st.id));
    });
  }
  for (const code of latamCodes) {
    await runSafe(`LATAM mesh ${code}`, async () => {
      writeJson(`geo/latam-${code}.json`, await getLatamMesh(code));
    });
  }

  writeJson('static-meta.json', {
    exportedAt: new Date().toISOString(),
    mode: 'static',
  });

  console.log(`[EXPORT] Concluído em ${((Date.now() - t0) / 1000).toFixed(1)}s!`);
}

main().catch((err) => {
  console.error('[EXPORT] Erro fatal:', err);
  process.exit(1);
});
