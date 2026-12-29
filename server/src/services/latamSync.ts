import { db } from '../db.js';
import { normalizeName } from './ibge.js';
import { buildLatamSpatialResolver, getLatamMesh, type LatamCountryCode } from './latamGeo.js';
import { recordLatamSnapshotsIntoHistory } from './latamHistorySync.js';

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json,application/xml,text/csv,text/plain,*/*',
};

const MX_PLACES_URL = 'https://publicacionexterna.azurewebsites.net/publicaciones/places';
const MX_PRICES_URL = 'https://publicacionexterna.azurewebsites.net/publicaciones/prices';

const CL_STATIONS_URL = 'https://api.bencinaenlinea.cl/api/busqueda_estacion_filtro';
const CL_BRANDS_URL = 'https://api.bencinaenlinea.cl/api/marca';

const AR_CANDIDATE_URLS = [
  'https://datos.energia.gob.ar/dataset/1c181390-5045-475e-94dc-410429be4b17/resource/80ac25de-a44a-4445-9215-090cf55cfda5/download/precios-en-surtidor-resolucion-314-2016.csv',
  'http://datos.energia.gob.ar/dataset/1c181390-5045-475e-94dc-410429be4b17/resource/80ac25de-a44a-4445-9215-090cf55cfda5/download/precios-en-surtidor-resolucion-314-2016.csv',
];

const AR_NAFTAS_CITIES_URL = 'https://naftas.com.ar/api/cities?index=1';
const AR_NAFTAS_FUEL_URL = 'https://naftas.com.ar/api/fuel?city=';
const AR_GPP_DIESEL_URL = 'https://www.globalpetrolprices.com/Argentina/diesel_prices/';
const AR_WEEKLY_BENCHMARK_META_KEY = 'ar_weekly_benchmark';

export const LATAM_COUNTRY_META: Record<
  LatamCountryCode,
  {
    code: LatamCountryCode;
    name: string;
    currency: string;
    currencySymbol: string;
    admin1Label: string;
    admin1Plural: string;
    localityLabel: string;
    sourceName: string;
    sourceUrl: string;
  }
> = {
  MX: {
    code: 'MX',
    name: 'México',
    currency: 'MXN',
    currencySymbol: 'MX$',
    admin1Label: 'Estado',
    admin1Plural: 'Estados',
    localityLabel: 'Estação / Permiso',
    sourceName: 'CRE – Comisión Reguladora de Energía (XML Oficial)',
    sourceUrl: 'https://www.gob.mx/cre/articulos/precios-vigentes-de-gasolinas-y-diesel',
  },
  CL: {
    code: 'CL',
    name: 'Chile',
    currency: 'CLP',
    currencySymbol: 'CLP$',
    admin1Label: 'Região',
    admin1Plural: 'Regiões',
    localityLabel: 'Comuna',
    sourceName: 'CNE – Bencina en Línea (API Oficial)',
    sourceUrl: 'https://www.bencinaenlinea.cl/',
  },
  AR: {
    code: 'AR',
    name: 'Argentina',
    currency: 'ARS',
    currencySymbol: 'ARS$',
    admin1Label: 'Província',
    admin1Plural: 'Províncias',
    localityLabel: 'Localidade',
    sourceName: 'Secretaría de Energía – Res. 314/2016 (Dados Abertos)',
    sourceUrl: 'https://datos.gob.ar/dataset/energia-precios-en-surtidor---resolucion-3142016',
  },
};

export interface LatamSyncStateRow {
  country: LatamCountryCode;
  status: 'ok' | 'fallback' | 'unavailable' | 'syncing' | 'idle';
  message: string;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  latestDate: string | null;
  stationCount: number;
  rowCount: number;
  sourceName: string;
  sourceUrl: string;
}

export interface ArgentinaWeeklyBenchmark {
  priceArs: number;
  priceUsd: number | null;
  asOfDate: string;
  change1mPct: number | null;
  change3mPct: number | null;
  change1yPct: number | null;
  sourceName: string;
  sourceUrl: string;
  fetchedAt: string;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function updateSyncState(
  country: LatamCountryCode,
  status: 'ok' | 'fallback' | 'unavailable' | 'syncing',
  message: string,
  extra: { success?: boolean; sourceName?: string; sourceUrl?: string } = {}
): void {
  const meta = LATAM_COUNTRY_META[country];
  const now = new Date().toISOString();

  const stats = db
    .prepare(
      `SELECT COUNT(*) AS row_count, COUNT(DISTINCT station_id) AS st_count, MAX(collected_date) AS latest_date
       FROM latam_fuel_prices WHERE country = ?`
    )
    .get(country) as { row_count: number; st_count: number; latest_date: string | null };

  const existing = db
    .prepare('SELECT last_success_at FROM latam_sync_state WHERE country = ?')
    .get(country) as { last_success_at: string | null } | undefined;

  const lastSuccess = extra.success ? now : existing?.last_success_at ?? null;

  db.prepare(`
    INSERT INTO latam_sync_state (
      country, status, message, last_attempt_at, last_success_at, latest_date,
      station_count, row_count, source_name, source_url
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(country) DO UPDATE SET
      status = excluded.status,
      message = excluded.message,
      last_attempt_at = excluded.last_attempt_at,
      last_success_at = excluded.last_success_at,
      latest_date = excluded.latest_date,
      station_count = excluded.station_count,
      row_count = excluded.row_count,
      source_name = excluded.source_name,
      source_url = excluded.source_url
  `).run(
    country,
    status,
    message,
    now,
    lastSuccess,
    stats.latest_date ?? null,
    Number(stats.st_count ?? 0),
    Number(stats.row_count ?? 0),
    extra.sourceName ?? meta.sourceName,
    extra.sourceUrl ?? meta.sourceUrl
  );
}

export function getLatamSyncStatus(country: LatamCountryCode): LatamSyncStateRow {
  const row = db
    .prepare(`
      SELECT country, status, message, last_attempt_at AS lastAttemptAt, last_success_at AS lastSuccessAt,
             latest_date AS latestDate, station_count AS stationCount, row_count AS rowCount,
             source_name AS sourceName, source_url AS sourceUrl
      FROM latam_sync_state WHERE country = ?
    `)
    .get(country) as LatamSyncStateRow | undefined;

  if (row) return row;
  const meta = LATAM_COUNTRY_META[country];
  return {
    country,
    status: 'idle',
    message: 'Aguardando primeira sincronização',
    lastAttemptAt: null,
    lastSuccessAt: null,
    latestDate: null,
    stationCount: 0,
    rowCount: 0,
    sourceName: meta.sourceName,
    sourceUrl: meta.sourceUrl,
  };
}

function decodeXmlStr(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

const MX_BRAND_PATTERNS: [RegExp, string][] = [
  [/\bPEMEX\b/i, 'PEMEX'],
  [/\bMOBIL\b/i, 'MOBIL'],
  [/\bOXXO\s*GAS\b/i, 'OXXO GAS'],
  [/\bG500\b/i, 'G500'],
  [/\bSHELL\b/i, 'SHELL'],
  [/\bBP\b|BRITISH PETROLEUM/i, 'BP'],
  [/\bREPSOL\b/i, 'REPSOL'],
  [/\bCHEVRON\b/i, 'CHEVRON'],
  [/\bVALERO\b/i, 'VALERO'],
  [/\bTOTAL\b/i, 'TOTAL'],
  [/\bGULF\b/i, 'GULF'],
  [/\bPETRO[\s-]?7\b/i, 'PETRO-7'],
  [/\bHIDROSINA\b/i, 'HIDROSINA'],
  [/\bORSAN\b/i, 'ORSAN'],
  [/\bRENDICHICAS\b/i, 'RENDICHICAS'],
  [/\bAKRON\b/i, 'AKRON'],
  [/\bARCO\b/i, 'ARCO'],
  [/\bFULLGAS\b/i, 'FULLGAS'],
  [/\bCOSTCO\b/i, 'COSTCO'],
];

function inferMexicoBrand(name: string): string {
  for (const [re, label] of MX_BRAND_PATTERNS) {
    if (re.test(name)) return label;
  }
  return 'ESTACIÓN CRE';
}

// =========================================================================
// 1. MÉXICO — CRE Oficial (XML places + prices)
// =========================================================================
export async function syncMexico(): Promise<LatamSyncStateRow> {
  updateSyncState('MX', 'syncing', 'Sincronizando postos e preços oficiais da CRE (México)...');
  try {
    const [resolver, placesRes, pricesRes] = await Promise.all([
      buildLatamSpatialResolver('MX'),
      fetch(MX_PLACES_URL, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(25000) }),
      fetch(MX_PRICES_URL, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(25000) }),
    ]);

    if (!placesRes.ok || !pricesRes.ok) {
      throw new Error(`CRE HTTP ${placesRes.status}/${pricesRes.status}`);
    }

    const [placesXml, pricesXml] = await Promise.all([placesRes.text(), pricesRes.text()]);

    // Parse places XML
    const placeMap = new Map<
      string,
      { name: string; creId: string; lon: number; lat: number }
    >();
    const placeRe = /<place\s+place_id="([^"]+)"[^>]*>([\s\S]*?)<\/place>/gi;
    let m: RegExpExecArray | null;
    while ((m = placeRe.exec(placesXml)) !== null) {
      const id = m[1].trim();
      const body = m[2];
      const nameM = /<name>([\s\S]*?)<\/name>/i.exec(body);
      const creM = /<cre_id>([\s\S]*?)<\/cre_id>/i.exec(body);
      const xM = /<x>([^<]+)<\/x>/i.exec(body);
      const yM = /<y>([^<]+)<\/y>/i.exec(body);
      const lon = xM ? Number.parseFloat(xM[1]) : NaN;
      const lat = yM ? Number.parseFloat(yM[1]) : NaN;
      placeMap.set(id, {
        name: nameM ? decodeXmlStr(nameM[1]) : `Estación ${id}`,
        creId: creM ? decodeXmlStr(creM[1]) : '',
        lon,
        lat,
      });
    }

    // Parse diesel prices XML
    const snapDate = todayIso();
    const insertStmt = db.prepare(`
      INSERT INTO latam_fuel_prices (
        country, admin1_code, admin1_name, locality, station_id, station_name,
        brand, address, lat, lon, product, price_local, currency, collected_date, snapshot_date
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(country, station_id, product, snapshot_date) DO UPDATE SET
        price_local = excluded.price_local,
        admin1_code = excluded.admin1_code,
        admin1_name = excluded.admin1_name,
        collected_date = excluded.collected_date
    `);

    let matched = 0;
    let totalDiesel = 0;

    db.exec('BEGIN');
    try {
      const pricePlaceRe = /<place\s+place_id="([^"]+)"[^>]*>([\s\S]*?)<\/place>/gi;
      let pm: RegExpExecArray | null;
      while ((pm = pricePlaceRe.exec(pricesXml)) !== null) {
        const id = pm[1].trim();
        const body = pm[2];
        const dieselM = /<gas_price\s+type="diesel"[^>]*>([^<]+)<\/gas_price>/i.exec(body);
        if (!dieselM) continue;
        const price = Number.parseFloat(dieselM[1].trim());
        // Filter absurd outlier typos in station self-reports (valid MX diesel ~15..45 MXN/L)
        if (!Number.isFinite(price) || price < 12 || price > 50) continue;

        const pl = placeMap.get(id);
        if (!pl) continue;
        totalDiesel++;

        const admin1 = resolver.locateByPoint(pl.lon, pl.lat);
        if (admin1) matched++;

        insertStmt.run(
          'MX',
          admin1?.code ?? null,
          admin1?.name ?? 'Não identificado',
          pl.creId || null,
          id,
          pl.name,
          inferMexicoBrand(pl.name),
          pl.creId ? `Permiso CRE: ${pl.creId}` : '',
          Number.isFinite(pl.lat) ? pl.lat : null,
          Number.isFinite(pl.lon) ? pl.lon : null,
          'DIESEL',
          Math.round(price * 100) / 100,
          'MXN',
          snapDate,
          snapDate
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    recordLatamSnapshotsIntoHistory('MX', 'CRE XML Oficial (Vigente)');
    const msg = `CRE México sincronizada (${totalDiesel} postos de diesel, ${matched} mapeados nos 32 estados)`;
    updateSyncState('MX', 'ok', msg, { success: true });
    console.log(`[LATAM MX] ${msg}`);
    return getLatamSyncStatus('MX');
  } catch (err) {
    const msg = `Falha ao sincronizar CRE México: ${err instanceof Error ? err.message : String(err)}`;
    updateSyncState('MX', 'unavailable', msg);
    console.warn(`[LATAM MX] ${msg}`);
    return getLatamSyncStatus('MX');
  }
}

// =========================================================================
// 2. CHILE — CNE Bencina en Línea (JSON oficial sem token)
// =========================================================================
interface ChileStationApi {
  id: number;
  marca: number;
  direccion?: string;
  latitud?: string;
  longitud?: string;
  region?: string;
  comuna?: string;
  combustibles?: Array<{
    nombre_corto?: string;
    nombre_largo?: string;
    precio?: string;
    precio_fecha?: string;
    updated_at?: string;
    tipo_atencion_nombre?: string;
  }>;
}

export async function syncChile(): Promise<LatamSyncStateRow> {
  updateSyncState('CL', 'syncing', 'Sincronizando estações oficiais da CNE (Bencina en Línea - Chile)...');
  try {
    const [resolver, stationsRes, brandsRes] = await Promise.all([
      buildLatamSpatialResolver('CL'),
      fetch(CL_STATIONS_URL, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(25000) }),
      fetch(CL_BRANDS_URL, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(15000) }).catch(() => null),
    ]);

    if (!stationsRes.ok) {
      throw new Error(`CNE Bencina en Línea HTTP ${stationsRes.status}`);
    }

    const stationsJson = (await stationsRes.json()) as { data?: ChileStationApi[] };
    const stations = stationsJson.data ?? [];

    const brandMap = new Map<number, string>();
    if (brandsRes && brandsRes.ok) {
      try {
        const bj = (await brandsRes.json()) as { data?: Array<{ id: number; nombre: string }> };
        for (const b of bj.data ?? []) {
          brandMap.set(Number(b.id), String(b.nombre).trim().toUpperCase());
        }
      } catch {
        // ignore brand dictionary parse errors
      }
    }

    const snapDate = todayIso();
    const insertStmt = db.prepare(`
      INSERT INTO latam_fuel_prices (
        country, admin1_code, admin1_name, locality, station_id, station_name,
        brand, address, lat, lon, product, price_local, currency, collected_date, snapshot_date
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(country, station_id, product, snapshot_date) DO UPDATE SET
        price_local = excluded.price_local,
        admin1_code = excluded.admin1_code,
        admin1_name = excluded.admin1_name,
        brand = excluded.brand,
        collected_date = excluded.collected_date
    `);

    let totalDiesel = 0;
    let matched = 0;

    db.exec('BEGIN');
    try {
      for (const st of stations) {
        const fuels = st.combustibles ?? [];
        // Prefer standard DI (Atendido), fallback to ADI (Autoservicio)
        const dieselEntries = fuels.filter((c) => {
          const nc = String(c.nombre_corto ?? '').toUpperCase();
          const nl = normalizeName(String(c.nombre_largo ?? ''));
          return nc === 'DI' || nc === 'ADI' || nl.includes('DIESEL');
        });
        if (dieselEntries.length === 0) continue;

        const chosen =
          dieselEntries.find((c) => String(c.nombre_corto ?? '').toUpperCase() === 'DI') ??
          dieselEntries[0];

        const price = Number.parseFloat(String(chosen.precio ?? '').replace(',', '.'));
        // Valid Chilean diesel price (~500..3000 CLP/L)
        if (!Number.isFinite(price) || price < 300 || price > 5000) continue;

        totalDiesel++;
        const lat = Number.parseFloat(String(st.latitud ?? ''));
        const lon = Number.parseFloat(String(st.longitud ?? ''));
        const rawRegion = String(st.region ?? '').trim();

        let admin1 = resolver.locateByName(rawRegion);
        if (!admin1 && Number.isFinite(lon) && Number.isFinite(lat)) {
          admin1 = resolver.locateByPoint(lon, lat);
        }
        if (admin1) matched++;

        const brand = brandMap.get(Number(st.marca)) ?? `BANDEIRA #${st.marca}`;
        const comuna = String(st.comuna ?? '').trim();
        const address = String(st.direccion ?? '').trim();
        const fechaRaw = String(chosen.precio_fecha || chosen.updated_at || '').slice(0, 10);
        const collectedDate = /^\d{4}-\d{2}-\d{2}$/.test(fechaRaw) ? fechaRaw : snapDate;

        insertStmt.run(
          'CL',
          admin1?.code ?? null,
          admin1?.name ?? (rawRegion || 'Não identificada'),
          comuna || null,
          String(st.id),
          `${brand} · ${comuna || address || `Estación ${st.id}`}`,
          brand,
          address,
          Number.isFinite(lat) ? lat : null,
          Number.isFinite(lon) ? lon : null,
          'DIESEL',
          Math.round(price * 100) / 100,
          'CLP',
          collectedDate,
          snapDate
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    recordLatamSnapshotsIntoHistory('CL', 'CNE Bencina en Línea (Vigente)');
    const msg = `CNE Chile sincronizada (${totalDiesel} estações de diesel, ${matched} mapeadas nas 16 regiões)`;
    updateSyncState('CL', 'ok', msg, { success: true });
    console.log(`[LATAM CL] ${msg}`);
    return getLatamSyncStatus('CL');
  } catch (err) {
    const msg = `Falha ao sincronizar CNE Chile: ${err instanceof Error ? err.message : String(err)}`;
    updateSyncState('CL', 'unavailable', msg);
    console.warn(`[LATAM CL] ${msg}`);
    return getLatamSyncStatus('CL');
  }
}

// =========================================================================
// 3. ARGENTINA — Secretaría de Energía Res. 314/2016 (Auto + CSV Upload)
// =========================================================================
function parseCsvRowFlexible(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQ = !inQ;
      }
    } else if (ch === sep && !inQ) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export async function importArgentinaCsv(csvText: string, sourceLabel = 'CSV Oficial Res. 314/2016') {
  const resolver = await buildLatamSpatialResolver('AR');
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 10);
  if (lines.length < 2) {
    throw new Error('Arquivo CSV da Argentina vazio ou inválido');
  }

  const headerLine = lines[0];
  const sep = (headerLine.match(/;/g)?.length ?? 0) > (headerLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const headers = parseCsvRowFlexible(headerLine, sep).map((h) => normalizeName(h));

  const idxOf = (names: string[]) => {
    for (const n of names) {
      const i = headers.findIndex((h) => h === n || h.includes(n));
      if (i !== -1) return i;
    }
    return -1;
  };

  const idxProv = idxOf(['PROVINCIA']);
  const idxLoc = idxOf(['LOCALIDAD']);
  const idxIdEmp = idxOf(['IDEMPRESA', 'ID EMPRESA', 'CUIT']);
  const idxEmp = idxOf(['EMPRESA', 'RAZON SOCIAL']);
  const idxBand = idxOf(['EMPRESABANDERA', 'BANDERA']);
  const idxDir = idxOf(['DIRECCION']);
  const idxProd = idxOf(['PRODUCTO']);
  const idxPrecio = idxOf(['PRECIO']);
  const idxFecha = idxOf(['FECHA VIGENCIA', 'FECHAVIGENCIA', 'FECHA']);
  const idxLat = idxOf(['LATITUD']);
  const idxLon = idxOf(['LONGITUD']);
  const idxTipoHorario = idxOf(['TIPO HORARIO', 'TIPOHORARIO']);

  if (idxProv === -1 || idxProd === -1 || idxPrecio === -1) {
    throw new Error(
      `Colunas esperadas da Res. 314/2016 não encontradas (encontradas: ${headers.slice(0, 10).join(', ')})`
    );
  }

  const insertStmt = db.prepare(`
    INSERT INTO latam_fuel_prices (
      country, admin1_code, admin1_name, locality, station_id, station_name,
      brand, address, lat, lon, product, price_local, currency, collected_date, snapshot_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(country, station_id, product, snapshot_date) DO UPDATE SET
      price_local = excluded.price_local,
      collected_date = excluded.collected_date
  `);

  let parsed = 0;
  let matched = 0;
  const fallbackDate = todayIso();

  interface ParsedArCsvRow {
    admin1Code: string | null;
    admin1Name: string;
    locality: string | null;
    stId: string;
    stName: string;
    brand: string;
    address: string;
    lat: number | null;
    lon: number | null;
    product: 'DIESEL' | 'DIESEL S10';
    price: number;
    collectedDate: string;
  }

  const parsedRows: ParsedArCsvRow[] = [];
  let maxCollectedDate = '';

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvRowFlexible(lines[i], sep);
    const prodNorm = normalizeName(cols[idxProd] ?? '');
    // Filter Gas Oil Grado 2 (Comum) and Gas Oil Grado 3 (S10 / Premium)
    let product: 'DIESEL' | 'DIESEL S10' | null = null;
    if (
      prodNorm.includes('GAS OIL GRADO 3') ||
      prodNorm.includes('GASOIL GRADO 3') ||
      prodNorm.includes('INFINIA DIESEL') ||
      prodNorm.includes('V POWER DIESEL')
    ) {
      product = 'DIESEL S10';
    } else if (prodNorm.includes('GAS OIL') || prodNorm.includes('GASOIL') || prodNorm.includes('DIESEL')) {
      product = 'DIESEL';
    }
    if (!product) continue;

    // Prefer Diurno schedule if both Diurno & Nocturno exist
    if (idxTipoHorario >= 0) {
      const th = normalizeName(cols[idxTipoHorario] ?? '');
      if (th.includes('NOCTURNO')) continue;
    }

    const rawPrice = (cols[idxPrecio] ?? '').replace(',', '.');
    const price = Number.parseFloat(rawPrice);
    if (!Number.isFinite(price) || price <= 10 || price > 25000) continue;

    const rawFecha = (idxFecha >= 0 ? cols[idxFecha] ?? '' : '').trim();
    let collectedDate = fallbackDate;
    const isoM = /^(\d{4})-(\d{2})-(\d{2})/.exec(rawFecha);
    const brM = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(rawFecha);
    if (isoM) collectedDate = `${isoM[1]}-${isoM[2]}-${isoM[3]}`;
    else if (brM) collectedDate = `${brM[3]}-${brM[2]}-${brM[1]}`;
    if (collectedDate > maxCollectedDate) maxCollectedDate = collectedDate;

    const rawProv = (cols[idxProv] ?? '').trim();
    const lat = idxLat >= 0 ? Number.parseFloat((cols[idxLat] ?? '').replace(',', '.')) : NaN;
    const lon = idxLon >= 0 ? Number.parseFloat((cols[idxLon] ?? '').replace(',', '.')) : NaN;

    let admin1 = resolver.locateByName(rawProv);
    if (!admin1 && Number.isFinite(lon) && Number.isFinite(lat)) {
      admin1 = resolver.locateByPoint(lon, lat);
    }
    if (admin1) matched++;

    const stId =
      (idxIdEmp >= 0 ? cols[idxIdEmp] : '') ||
      `${rawProv}:${cols[idxLoc] ?? ''}:${cols[idxEmp] ?? i}`;
    const stName = (idxEmp >= 0 ? cols[idxEmp] : '') || `Estación ${stId}`;
    const brand = ((idxBand >= 0 ? cols[idxBand] : '') || 'SIN BANDERA').toUpperCase();
    const locality = idxLoc >= 0 ? cols[idxLoc] : '';
    const address = idxDir >= 0 ? cols[idxDir] : '';

    parsed++;
    parsedRows.push({
      admin1Code: admin1?.code ?? null,
      admin1Name: admin1?.name ?? rawProv,
      locality: locality || null,
      stId,
      stName,
      brand,
      address,
      lat: Number.isFinite(lat) ? lat : null,
      lon: Number.isFinite(lon) ? lon : null,
      product,
      price: Math.round(price * 100) / 100,
      collectedDate,
    });
  }

  const batchSnapshotDate = maxCollectedDate || fallbackDate;

  db.exec('BEGIN');
  try {
    for (const r of parsedRows) {
      insertStmt.run(
        'AR',
        r.admin1Code,
        r.admin1Name,
        r.locality,
        r.stId,
        r.stName,
        r.brand,
        r.address,
        r.lat,
        r.lon,
        r.product,
        r.price,
        'ARS',
        r.collectedDate,
        batchSnapshotDate
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  recordLatamSnapshotsIntoHistory('AR', sourceLabel);
  const msg = `${sourceLabel} importado (${parsed} registros de gasoil, ${matched} mapeados nas 24 províncias)`;
  updateSyncState('AR', 'ok', msg, { success: true });
  console.log(`[LATAM AR] ${msg}`);
  return { parsed, matched, status: getLatamSyncStatus('AR') };
}

// =========================================================================
// 3b. ARGENTINA — Fallback Automático (naftas.com.ar + GlobalPetrolPrices)
// =========================================================================
export function getArgentinaWeeklyBenchmark(): ArgentinaWeeklyBenchmark | null {
  try {
    const row = db
      .prepare('SELECT value FROM meta WHERE key = ?')
      .get(AR_WEEKLY_BENCHMARK_META_KEY) as { value: string } | undefined;
    if (!row?.value) return null;
    const parsed = JSON.parse(row.value) as ArgentinaWeeklyBenchmark;
    return Number.isFinite(parsed?.priceArs) ? parsed : null;
  } catch {
    return null;
  }
}

export async function fetchArgentinaGlobalPetrolPrices(): Promise<ArgentinaWeeklyBenchmark | null> {
  try {
    const res = await fetch(AR_GPP_DIESEL_URL, {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return getArgentinaWeeklyBenchmark();
    const html = await res.text();
    const clean = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/\s+/g, ' ');

    const arsMatch =
      /Argentina is ARS\s+([\d,]+(?:\.\d+)?)\s+per liter/i.exec(clean) ??
      /Current price\s+([\d,]+(?:\.\d+)?)\s+-/i.exec(clean);
    if (!arsMatch) return getArgentinaWeeklyBenchmark();

    const priceArs = Number.parseFloat(arsMatch[1].replace(/,/g, ''));
    if (!Number.isFinite(priceArs) || priceArs < 100 || priceArs > 50000) {
      return getArgentinaWeeklyBenchmark();
    }

    const usdMatch = /or USD\s+([\d.]+)\s+per liter/i.exec(clean);
    const priceUsd = usdMatch ? Number.parseFloat(usdMatch[1]) : null;

    const dateMatch = /Last update\s+(\d{4}-\d{2}-\d{2})/i.exec(clean);
    const asOfDate = dateMatch ? dateMatch[1] : todayIso();

    const pct1mM = /One month ago\s+[\d,.]+\s+([+-]?[\d.]+)\s*%/i.exec(clean);
    const pct3mM = /Three months ago\s+[\d,.]+\s+([+-]?[\d.]+)\s*%/i.exec(clean);
    const pct1yM = /One year ago\s+[\d,.]+\s+([+-]?[\d.]+)\s*%/i.exec(clean);

    const parsePct = (m: RegExpExecArray | null) => {
      if (!m) return null;
      const v = Number.parseFloat(m[1]);
      return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
    };

    const benchmark: ArgentinaWeeklyBenchmark = {
      priceArs: Math.round(priceArs * 100) / 100,
      priceUsd: priceUsd !== null && Number.isFinite(priceUsd) ? Math.round(priceUsd * 1000) / 1000 : null,
      asOfDate,
      change1mPct: parsePct(pct1mM),
      change3mPct: parsePct(pct3mM),
      change1yPct: parsePct(pct1yM),
      sourceName: 'GlobalPetrolPrices.com (Referência Semanal Nacional)',
      sourceUrl: AR_GPP_DIESEL_URL,
      fetchedAt: new Date().toISOString(),
    };

    db.prepare(
      `INSERT INTO meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    ).run(AR_WEEKLY_BENCHMARK_META_KEY, JSON.stringify(benchmark));

    console.log(
      `[LATAM AR] Referência semanal GlobalPetrolPrices: ARS ${benchmark.priceArs}/L (${benchmark.asOfDate})`
    );
    return benchmark;
  } catch (err) {
    console.warn(
      `[LATAM AR] GlobalPetrolPrices indisponível: ${err instanceof Error ? err.message : String(err)}`
    );
    return getArgentinaWeeklyBenchmark();
  }
}

interface NaftasCityEntry {
  nombre: string;
  provincia: string;
  lat: number;
  long: number;
  conPrecios: boolean;
}

interface NaftasFuelCityPayload {
  coordenadas?: { latitud?: number; longitud?: number };
  provincia?: string;
  horario?: string;
  empresas?: Record<string, Record<string, { precio?: number; fecha_vigencia?: string }>>;
}

const AR_PRIORITY_CITIES = new Set([
  'CAPITAL FEDERAL',
  'LA PLATA',
  'MAR DEL PLATA',
  'BAHIA BLANCA',
  'ROSARIO',
  'SANTA FE',
  'CORDOBA',
  'MENDOZA',
  'SAN MIGUEL DE TUCUMAN',
  'PARANA',
  'RESISTENCIA',
  'POSADAS',
  'NEUQUEN',
  'COMODORO RIVADAVIA',
  'SALTA',
  'SAN SALVADOR DE JUJUY',
  'CORRIENTES',
  'FORMOSA',
  'SANTA ROSA',
  'VIEDMA',
  'SAN CARLOS DE BARILOCHE',
  'SAN JUAN',
  'SAN LUIS',
  'LA RIOJA',
  'CATAMARCA',
  'SANTIAGO DEL ESTERO',
  'RIO GALLEGOS',
  'PUERTO DESEADO',
  'RIO GRANDE',
  'USHUAIA',
  'ZARATE',
  'CAMPANA',
  'SAN NICOLAS',
  'VENADO TUERTO',
  'RAFAELA',
  'RIO CUARTO',
  'VILLA MARIA',
]);

function normalizeArgentinaBrand(raw: string): string {
  const up = raw.trim().toUpperCase();
  if (up.includes('SHELL')) return 'SHELL';
  if (up.includes('YPF')) return 'YPF';
  if (up.includes('AXION')) return 'AXION';
  if (up.includes('PUMA')) return 'PUMA';
  if (up.includes('GULF')) return 'GULF';
  if (up.includes('DAPSA')) return 'DAPSA';
  if (up.includes('REFINOR')) return 'REFINOR';
  return up || 'SIN BANDERA';
}

function classifyNaftasDieselProduct(rawProd: string): 'DIESEL' | 'DIESEL S10' | null {
  const norm = normalizeName(rawProd);
  if (!norm.includes('DIESEL') && !norm.includes('GAS OIL') && !norm.includes('GASOIL')) {
    return null;
  }
  if (
    norm.includes('QUANTIUM') ||
    norm.includes('ION PUMA') ||
    norm.includes('V POWER') ||
    norm.includes('VPOWER') ||
    norm.includes('INFINIA') ||
    norm.includes('GRADO 3') ||
    norm.includes('EURO') ||
    norm.includes('PREMIUM')
  ) {
    return 'DIESEL S10';
  }
  return 'DIESEL';
}

async function syncArgentinaFromNaftasMirror(): Promise<{
  parsed: number;
  provincesCovered: number;
  citiesQueried: number;
  snapshotDate: string;
}> {
  const resolver = await buildLatamSpatialResolver('AR');
  const citiesRes = await fetch(AR_NAFTAS_CITIES_URL, {
    headers: BROWSER_HEADERS,
    signal: AbortSignal.timeout(12000),
  });
  if (!citiesRes.ok) {
    throw new Error(`naftas.com.ar/api/cities retornou HTTP ${citiesRes.status}`);
  }
  const allCities = (await citiesRes.json()) as NaftasCityEntry[];
  const withPrices = allCities.filter((c) => c?.conPrecios && c.nombre && c.provincia);
  if (withPrices.length === 0) {
    throw new Error('naftas.com.ar não retornou cidades com preços');
  }

  // Group by province and pick up to 6 representative cities per province (capitals/hubs first)
  const byProv = new Map<string, NaftasCityEntry[]>();
  for (const c of withPrices) {
    const provKey = c.provincia.trim().toUpperCase();
    const list = byProv.get(provKey) ?? [];
    list.push(c);
    byProv.set(provKey, list);
  }

  const MAX_PER_PROV = 6;
  const selectedCities: NaftasCityEntry[] = [];
  for (const [prov, list] of byProv.entries()) {
    const prioritized = [...list].sort((a, b) => {
      const aNorm = normalizeName(a.nombre);
      const bNorm = normalizeName(b.nombre);
      const aPrio = AR_PRIORITY_CITIES.has(aNorm) || aNorm === normalizeName(prov) ? 0 : 1;
      const bPrio = AR_PRIORITY_CITIES.has(bNorm) || bNorm === normalizeName(prov) ? 0 : 1;
      if (aPrio !== bPrio) return aPrio - bPrio;
      return a.nombre.localeCompare(b.nombre);
    });
    if (prioritized.length <= MAX_PER_PROV) {
      selectedCities.push(...prioritized);
    } else {
      // Take top prioritized + evenly spaced sample across province
      const chosen: NaftasCityEntry[] = [];
      const seen = new Set<string>();
      for (const c of prioritized) {
        if (chosen.length >= 2) break;
        chosen.push(c);
        seen.add(c.nombre);
      }
      const remaining = prioritized.filter((c) => !seen.has(c.nombre));
      const slots = MAX_PER_PROV - chosen.length;
      for (let i = 0; i < slots && remaining.length > 0; i++) {
        const idx = Math.floor((i * remaining.length) / slots);
        chosen.push(remaining[idx]);
      }
      selectedCities.push(...chosen);
    }
  }

  interface MirrorRow {
    admin1Code: string | null;
    admin1Name: string;
    locality: string;
    stationId: string;
    stationName: string;
    brand: string;
    address: string;
    lat: number | null;
    lon: number | null;
    product: 'DIESEL' | 'DIESEL S10';
    price: number;
    collectedDate: string;
  }

  const rows: MirrorRow[] = [];
  const provincesSet = new Set<string>();
  let maxCollectedDate = '';
  const fallbackDate = todayIso();

  // Fetch in controlled concurrent batches of 8
  const CONCURRENCY = 8;
  for (let start = 0; start < selectedCities.length; start += CONCURRENCY) {
    const batch = selectedCities.slice(start, start + CONCURRENCY);
    await Promise.all(
      batch.map(async (city) => {
        try {
          const r = await fetch(`${AR_NAFTAS_FUEL_URL}${encodeURIComponent(city.nombre)}`, {
            headers: BROWSER_HEADERS,
            signal: AbortSignal.timeout(9000),
          });
          if (!r.ok) return;
          const payload = (await r.json()) as Record<string, NaftasFuelCityPayload>;
          const entry = payload[city.nombre] ?? Object.values(payload)[0];
          if (!entry?.empresas) return;

          const lat = Number(entry.coordenadas?.latitud ?? city.lat);
          const lon = Number(entry.coordenadas?.longitud ?? city.long);
          const rawProv = String(entry.provincia ?? city.provincia).trim();
          let admin1 = resolver.locateByName(rawProv);
          if (!admin1 && Number.isFinite(lon) && Number.isFinite(lat)) {
            admin1 = resolver.locateByPoint(lon, lat);
          }

          for (const [rawBrand, prods] of Object.entries(entry.empresas)) {
            const brand = normalizeArgentinaBrand(rawBrand);
            // Deduplicate per (city, brand, product) keeping latest vigencia
            const bestByProduct = new Map<'DIESEL' | 'DIESEL S10', { price: number; date: string; rawName: string }>();

            for (const [rawProd, info] of Object.entries(prods ?? {})) {
              const product = classifyNaftasDieselProduct(rawProd);
              if (!product) continue;
              const price = Number(info?.precio);
              if (!Number.isFinite(price) || price < 100 || price > 25000) continue;
              const rawDate = String(info?.fecha_vigencia ?? '').slice(0, 10);
              const collectedDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : fallbackDate;

              const prev = bestByProduct.get(product);
              if (!prev || collectedDate >= prev.date) {
                bestByProduct.set(product, { price, date: collectedDate, rawName: rawProd });
              }
            }

            for (const [product, best] of bestByProduct.entries()) {
              if (best.date > maxCollectedDate) maxCollectedDate = best.date;
              if (admin1?.code) provincesSet.add(admin1.code);
              rows.push({
                admin1Code: admin1?.code ?? null,
                admin1Name: admin1?.name ?? rawProv,
                locality: city.nombre,
                stationId: `naftas:${admin1?.code ?? rawProv}:${city.nombre}:${brand}`,
                stationName: `${brand} · ${city.nombre}`,
                brand,
                address: `${best.rawName} · ${city.nombre}, ${admin1?.name ?? rawProv} (Espelho Res. 314)`,
                lat: Number.isFinite(lat) ? lat : null,
                lon: Number.isFinite(lon) ? lon : null,
                product,
                price: Math.round(best.price * 100) / 100,
                collectedDate: best.date,
              });
            }
          }
        } catch {
          // ignore individual city timeout so other cities succeed
        }
      })
    );
  }

  if (rows.length === 0) {
    throw new Error('naftas.com.ar não retornou registros válidos de diesel');
  }

  const batchSnapshotDate = maxCollectedDate || fallbackDate;

  const insertStmt = db.prepare(`
    INSERT INTO latam_fuel_prices (
      country, admin1_code, admin1_name, locality, station_id, station_name,
      brand, address, lat, lon, product, price_local, currency, collected_date, snapshot_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(country, station_id, product, snapshot_date) DO UPDATE SET
      price_local = excluded.price_local,
      admin1_code = excluded.admin1_code,
      admin1_name = excluded.admin1_name,
      address = excluded.address,
      collected_date = excluded.collected_date
  `);

  db.exec('BEGIN');
  try {
    for (const r of rows) {
      insertStmt.run(
        'AR',
        r.admin1Code,
        r.admin1Name,
        r.locality,
        r.stationId,
        r.stationName,
        r.brand,
        r.address,
        r.lat,
        r.lon,
        r.product,
        r.price,
        'ARS',
        r.collectedDate,
        batchSnapshotDate
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  recordLatamSnapshotsIntoHistory('AR', 'Espelho naftas.com.ar (Res. 314/2016)');
  return {
    parsed: rows.length,
    provincesCovered: provincesSet.size,
    citiesQueried: selectedCities.length,
    snapshotDate: batchSnapshotDate,
  };
}

export async function syncArgentina(): Promise<LatamSyncStateRow> {
  // Always ensure AR ADM1 mesh is cached even if fuel API is currently down
  await getLatamMesh('AR').catch(() => {});
  updateSyncState('AR', 'syncing', 'Consultando portal oficial datos.energia.gob.ar (Res. 314/2016)...');

  // Refresh weekly national benchmark (GlobalPetrolPrices) in parallel
  const weeklyBenchPromise = fetchArgentinaGlobalPetrolPrices();

  let lastErr = 'Servidor governamental argentino sem resposta';
  for (const url of AR_CANDIDATE_URLS) {
    try {
      const res = await fetch(url, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(9000) });
      if (!res.ok) {
        lastErr = `Portal oficial retornou HTTP ${res.status}`;
        continue;
      }
      const text = await res.text();
      if (text.trim().startsWith('<')) {
        lastErr = 'Portal oficial retornou página de manutenção (HTML)';
        continue;
      }
      await weeklyBenchPromise;
      await importArgentinaCsv(text, 'Secretaría de Energía (Res. 314/2016)');
      return getLatamSyncStatus('AR');
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }

  // Official portal unavailable → automatic fallback to public Res. 314 mirror (naftas.com.ar) + weekly GPP benchmark
  console.warn(`[LATAM AR] Portal oficial indisponível (${lastErr}). Acionando fallback automático (naftas.com.ar)...`);
  updateSyncState(
    'AR',
    'syncing',
    'Portal oficial fora do ar — coletando fallback automático (naftas.com.ar · 24 províncias)...'
  );

  const weeklyBench = await weeklyBenchPromise;
  try {
    const mirror = await syncArgentinaFromNaftasMirror();
    const gppSuffix = weeklyBench
      ? ` · Ref. semanal nacional: ARS ${weeklyBench.priceArs.toFixed(0)}/L (${weeklyBench.asOfDate})`
      : '';
    const msg = `Portal oficial (datos.energia.gob.ar) indisponível (${lastErr}). Fallback automático ativo via naftas.com.ar (${mirror.parsed} preços de gasoil em ${mirror.provincesCovered}/24 províncias · snapshot ${mirror.snapshotDate})${gppSuffix}.`;
    updateSyncState('AR', 'fallback', msg, {
      success: true,
      sourceName: 'naftas.com.ar (Espelho Res. 314/2016) + GlobalPetrolPrices',
      sourceUrl: 'https://naftas.com.ar/',
    });
    console.log(`[LATAM AR] ${msg}`);
    return getLatamSyncStatus('AR');
  } catch (fallbackErr) {
    const fbMsg = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
    const existing = getLatamSyncStatus('AR');
    if (existing.rowCount > 0) {
      const msg = `Portal oficial (${lastErr}) e atualização do espelho (${fbMsg}) falharam nesta tentativa — mantendo último snapshot salvo (${existing.rowCount} registros de ${existing.latestDate ?? 'cache local'}).`;
      updateSyncState('AR', 'fallback', msg, {
        sourceName: existing.sourceName || 'naftas.com.ar (Espelho Res. 314/2016) + GlobalPetrolPrices',
        sourceUrl: existing.sourceUrl || 'https://naftas.com.ar/',
      });
      console.warn(`[LATAM AR] ${msg}`);
      return getLatamSyncStatus('AR');
    }
    const msg = `Portal oficial (${lastErr}) e fallback automático (${fbMsg}) indisponíveis no momento. Importe o CSV oficial da Res. 314/2016 manualmente.`;
    updateSyncState('AR', 'unavailable', msg);
    console.warn(`[LATAM AR] ${msg}`);
    return getLatamSyncStatus('AR');
  }
}

export async function syncAllLatamCountries(): Promise<Record<LatamCountryCode, LatamSyncStateRow>> {
  const [mx, cl, ar] = await Promise.all([syncMexico(), syncChile(), syncArgentina()]);
  return { MX: mx, CL: cl, AR: ar };
}

export function shouldSyncLatam(): boolean {
  const mx = getLatamSyncStatus('MX');
  const cl = getLatamSyncStatus('CL');
  const ar = getLatamSyncStatus('AR');
  if (mx.rowCount === 0 || cl.rowCount === 0 || ar.rowCount === 0) return true;
  if (!mx.lastSuccessAt || !cl.lastSuccessAt || !ar.lastSuccessAt) return true;
  const oldest = Math.min(
    new Date(mx.lastSuccessAt).getTime(),
    new Date(cl.lastSuccessAt).getTime(),
    new Date(ar.lastSuccessAt).getTime()
  );
  return Date.now() - oldest > 12 * 60 * 60 * 1000;
}
