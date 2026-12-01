import { db, getMeta } from '../db.js';
import { normalizeName } from './ibge.js';

// Lightweight in-memory cache for expensive full-history queries, invalidated automatically on sync
const analyticsCache = new Map<string, { syncKey: string; value: unknown }>();

function getCacheSyncKey(): string {
  return getMeta('last_sync_at') ?? 'init';
}

function cached<T>(key: string, compute: () => T): T {
  const syncKey = getCacheSyncKey();
  const hit = analyticsCache.get(key);
  if (hit && hit.syncKey === syncKey) {
    return hit.value as T;
  }
  const value = compute();
  if (analyticsCache.size > 200) {
    analyticsCache.clear();
  }
  analyticsCache.set(key, { syncKey, value });
  return value;
}

export type ProductFilter = 'S10' | 'S500' | 'ALL';

export interface QueryFilters {
  product: ProductFilter;
  period: string; // 'last_week' | 'last_4_weeks' | 'last_90_days' | 'last_12_months' | 'custom' | 'month:YYYY-MM'
  startDate?: string;
  endDate?: string;
  bandeira?: string; // 'ALL' or exact bandeira name
  regionId?: number;
  stateId?: number;
  municipalityId?: number;
}

export interface ResolvedPeriod {
  label: string;
  start: string;
  end: string;
  prevStart: string;
  prevEnd: string;
  latestAvailableDate: string | null;
}

function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatIsoDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(iso: string, delta: number): string {
  const d = parseIsoDate(iso);
  d.setUTCDate(d.getUTCDate() + delta);
  return formatIsoDate(d);
}

function lastDayOfMonth(year: number, month1Based: number): string {
  const d = new Date(Date.UTC(year, month1Based, 0));
  return formatIsoDate(d);
}

function monthLabelPt(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number);
  const names = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  return `${names[(m - 1) % 12]}/${y}`;
}

export function getLatestAvailableDate(product: ProductFilter): string | null {
  if (product === 'S10' || product === 'S500') {
    const prodStr = product === 'S10' ? 'DIESEL S10' : 'DIESEL';
    const row = db
      .prepare('SELECT MAX(data_coleta) AS max_date FROM fuel_prices WHERE produto = ?')
      .get(prodStr) as { max_date: string | null } | undefined;
    if (row?.max_date) return row.max_date;
  }
  const row = db.prepare('SELECT MAX(data_coleta) AS max_date FROM fuel_prices').get() as
    | { max_date: string | null }
    | undefined;
  return row?.max_date ?? null;
}

export function resolvePeriod(filters: QueryFilters): ResolvedPeriod {
  const latest = getLatestAvailableDate(filters.product);
  const fallbackEnd = latest ?? formatIsoDate(new Date());

  if (filters.period.startsWith('month:')) {
    const ym = filters.period.slice('month:'.length);
    if (/^\d{4}-\d{2}$/.test(ym)) {
      const [y, m] = ym.split('-').map(Number);
      const start = `${ym}-01`;
      const end = lastDayOfMonth(y, m);
      const prevMonthDate = new Date(Date.UTC(y, m - 2, 1));
      const py = prevMonthDate.getUTCFullYear();
      const pm = prevMonthDate.getUTCMonth() + 1;
      const prevStart = `${py}-${String(pm).padStart(2, '0')}-01`;
      const prevEnd = lastDayOfMonth(py, pm);
      return {
        label: monthLabelPt(ym),
        start,
        end,
        prevStart,
        prevEnd,
        latestAvailableDate: latest,
      };
    }
  }

  if (filters.period === 'custom' && filters.startDate && filters.endDate) {
    const s = filters.startDate <= filters.endDate ? filters.startDate : filters.endDate;
    const e = filters.startDate <= filters.endDate ? filters.endDate : filters.startDate;
    const spanDays = Math.max(
      1,
      Math.round((parseIsoDate(e).getTime() - parseIsoDate(s).getTime()) / 86400000) + 1
    );
    return {
      label: 'Período personalizado',
      start: s,
      end: e,
      prevStart: addDays(s, -spanDays),
      prevEnd: addDays(s, -1),
      latestAvailableDate: latest,
    };
  }

  if (filters.period === 'last_4_weeks') {
    const end = fallbackEnd;
    const start = addDays(end, -27);
    return {
      label: 'Últimas 4 semanas',
      start,
      end,
      prevStart: addDays(start, -28),
      prevEnd: addDays(start, -1),
      latestAvailableDate: latest,
    };
  }

  if (filters.period === 'last_90_days') {
    const end = fallbackEnd;
    const start = addDays(end, -89);
    return {
      label: 'Últimos 90 dias',
      start,
      end,
      prevStart: addDays(start, -90),
      prevEnd: addDays(start, -1),
      latestAvailableDate: latest,
    };
  }

  if (filters.period === 'last_12_months') {
    const end = fallbackEnd;
    const start = addDays(end, -364);
    return {
      label: 'Últimos 12 meses',
      start,
      end,
      prevStart: addDays(start, -365),
      prevEnd: addDays(start, -1),
      latestAvailableDate: latest,
    };
  }

  // Default: last_week (7 days ending at latest official ANP collection date)
  const end = fallbackEnd;
  const start = addDays(end, -6);
  return {
    label: 'Última semana oficial',
    start,
    end,
    prevStart: addDays(start, -7),
    prevEnd: addDays(start, -1),
    latestAvailableDate: latest,
  };
}

function buildWhereClause(
  filters: QueryFilters,
  dateRange: { start: string; end: string } | null,
  options: { includeGeo?: boolean; alias?: string } = {}
): { sql: string; params: (string | number)[] } {
  const prefix = options.alias ? `${options.alias}.` : '';
  const clauses: string[] = [];
  const params: (string | number)[] = [];

  if (dateRange) {
    clauses.push(`${prefix}data_coleta BETWEEN ? AND ?`);
    params.push(dateRange.start, dateRange.end);
  }

  if (filters.product === 'S10') {
    clauses.push(`${prefix}produto = ?`);
    params.push('DIESEL S10');
  } else if (filters.product === 'S500') {
    clauses.push(`${prefix}produto = ?`);
    params.push('DIESEL');
  }

  if (filters.bandeira && filters.bandeira !== 'ALL') {
    clauses.push(`${prefix}bandeira = ?`);
    params.push(filters.bandeira.toUpperCase());
  }

  if (options.includeGeo !== false) {
    if (filters.municipalityId) {
      clauses.push(`${prefix}municipio_id = ?`);
      params.push(filters.municipalityId);
    } else if (filters.stateId) {
      clauses.push(`${prefix}state_id = ?`);
      params.push(filters.stateId);
    } else if (filters.regionId) {
      clauses.push(`${prefix}region_id = ?`);
      params.push(filters.regionId);
    }
  }

  return {
    sql: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
    params,
  };
}

function roundPrice(v: number | null | undefined): number | null {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return null;
  return Math.round(Number(v) * 1000) / 1000;
}

function calcVariationPct(curr: number | null, prev: number | null): number | null {
  if (curr === null || prev === null || prev === 0) return null;
  return Math.round(((curr - prev) / prev) * 10000) / 100;
}

export function getFiltersMeta() {
  return cached('filters_meta', () => {
    const bounds = db
      .prepare('SELECT MIN(data_coleta) AS min_date, MAX(data_coleta) AS max_date FROM fuel_prices')
      .get() as { min_date: string | null; max_date: string | null };

    const months = (
      db
        .prepare('SELECT DISTINCT ano_mes FROM fuel_prices ORDER BY ano_mes DESC')
        .all() as { ano_mes: string }[]
    ).map((r) => ({
      value: `month:${r.ano_mes}`,
      anoMes: r.ano_mes,
      label: monthLabelPt(r.ano_mes),
    }));

    const bandeiras = (
      db
        .prepare(`
          SELECT bandeira, COUNT(*) AS cnt
          FROM fuel_prices
          GROUP BY bandeira
          HAVING cnt >= 30
          ORDER BY cnt DESC
          LIMIT 30
        `)
        .all() as { bandeira: string; cnt: number }[]
    ).map((r) => ({
      value: r.bandeira,
      label: r.bandeira,
      count: Number(r.cnt),
    }));

    const regions = db
      .prepare('SELECT id, sigla, nome FROM regions ORDER BY nome')
      .all() as { id: number; sigla: string; nome: string }[];

    const states = db
      .prepare(`
        SELECT s.id, s.sigla, s.nome, s.region_id AS regionId, r.nome AS regionNome, r.sigla AS regionSigla
        FROM states s
        JOIN regions r ON r.id = s.region_id
        ORDER BY s.nome
      `)
      .all() as {
        id: number;
        sigla: string;
        nome: string;
        regionId: number;
        regionNome: string;
        regionSigla: string;
      }[];

    return {
      minDate: bounds.min_date ?? null,
      maxDate: bounds.max_date ?? null,
      months,
      bandeiras,
      regions,
      states,
    };
  });
}

export function getScopeDescriptor(filters: QueryFilters): {
  level: 'brazil' | 'region' | 'state' | 'municipality';
  name: string;
  region?: { id: number; sigla: string; nome: string };
  state?: { id: number; sigla: string; nome: string; regionId: number };
  municipality?: { id: number; nome: string; stateId: number; stateSigla: string; regionId: number };
} {
  if (filters.municipalityId) {
    const mun = db
      .prepare(`
        SELECT m.id, m.nome, m.state_id, m.state_sigla, m.region_id,
               s.nome AS state_nome, r.nome AS region_nome, r.sigla AS region_sigla
        FROM municipalities m
        JOIN states s ON s.id = m.state_id
        JOIN regions r ON r.id = m.region_id
        WHERE m.id = ?
      `)
      .get(filters.municipalityId) as
      | {
          id: number;
          nome: string;
          state_id: number;
          state_sigla: string;
          region_id: number;
          state_nome: string;
          region_nome: string;
          region_sigla: string;
        }
      | undefined;

    if (mun) {
      return {
        level: 'municipality',
        name: `${mun.nome} (${mun.state_sigla})`,
        region: { id: mun.region_id, sigla: mun.region_sigla, nome: mun.region_nome },
        state: { id: mun.state_id, sigla: mun.state_sigla, nome: mun.state_nome, regionId: mun.region_id },
        municipality: {
          id: mun.id,
          nome: mun.nome,
          stateId: mun.state_id,
          stateSigla: mun.state_sigla,
          regionId: mun.region_id,
        },
      };
    }
  }

  if (filters.stateId) {
    const st = db
      .prepare(`
        SELECT s.id, s.sigla, s.nome, s.region_id, r.nome AS region_nome, r.sigla AS region_sigla
        FROM states s
        JOIN regions r ON r.id = s.region_id
        WHERE s.id = ?
      `)
      .get(filters.stateId) as
      | { id: number; sigla: string; nome: string; region_id: number; region_nome: string; region_sigla: string }
      | undefined;

    if (st) {
      return {
        level: 'state',
        name: `${st.nome} (${st.sigla})`,
        region: { id: st.region_id, sigla: st.region_sigla, nome: st.region_nome },
        state: { id: st.id, sigla: st.sigla, nome: st.nome, regionId: st.region_id },
      };
    }
  }

  if (filters.regionId) {
    const reg = db
      .prepare('SELECT id, sigla, nome FROM regions WHERE id = ?')
      .get(filters.regionId) as { id: number; sigla: string; nome: string } | undefined;
    if (reg) {
      return {
        level: 'region',
        name: `Região ${reg.nome}`,
        region: reg,
      };
    }
  }

  return { level: 'brazil', name: 'Brasil' };
}

export function getSummary(filters: QueryFilters) {
  const period = resolvePeriod(filters);
  const scope = getScopeDescriptor(filters);

  const currWhere = buildWhereClause(filters, { start: period.start, end: period.end }, { includeGeo: true });
  const prevWhere = buildWhereClause(filters, { start: period.prevStart, end: period.prevEnd }, { includeGeo: true });
  const brWhere = buildWhereClause(filters, { start: period.start, end: period.end }, { includeGeo: false });

  const aggSql = (whereSql: string) => `
    SELECT
      AVG(valor_venda) AS avg_price,
      MIN(valor_venda) AS min_price,
      MAX(valor_venda) AS max_price,
      COUNT(DISTINCT cnpj) AS station_count,
      COUNT(*) AS sample_count,
      COUNT(DISTINCT municipio_id) AS municipality_count
    FROM fuel_prices
    ${whereSql}
  `;

  const curr = db.prepare(aggSql(currWhere.sql)).get(...currWhere.params) as {
    avg_price: number | null;
    min_price: number | null;
    max_price: number | null;
    station_count: number;
    sample_count: number;
    municipality_count: number;
  };

  const prev = db
    .prepare(`SELECT AVG(valor_venda) AS avg_price FROM fuel_prices ${prevWhere.sql}`)
    .get(...prevWhere.params) as { avg_price: number | null };

  const br = db
    .prepare(`SELECT AVG(valor_venda) AS avg_price FROM fuel_prices ${brWhere.sql}`)
    .get(...brWhere.params) as { avg_price: number | null };

  // Find cheapest & priciest sample context within active scope
  const cheapestSample = db
    .prepare(`
      SELECT valor_venda, revenda, municipio_nome, state_sigla, bandeira
      FROM fuel_prices
      ${currWhere.sql}
      ORDER BY valor_venda ASC
      LIMIT 1
    `)
    .get(...currWhere.params) as
    | { valor_venda: number; revenda: string; municipio_nome: string; state_sigla: string; bandeira: string }
    | undefined;

  const priciestSample = db
    .prepare(`
      SELECT valor_venda, revenda, municipio_nome, state_sigla, bandeira
      FROM fuel_prices
      ${currWhere.sql}
      ORDER BY valor_venda DESC
      LIMIT 1
    `)
    .get(...currWhere.params) as
    | { valor_venda: number; revenda: string; municipio_nome: string; state_sigla: string; bandeira: string }
    | undefined;

  // If viewing a municipality, also return state reference average
  let stateReference: {
    stateName: string;
    stateSigla: string;
    avgPrice: number | null;
    minPrice: number | null;
    maxPrice: number | null;
    stationCount: number;
  } | null = null;

  if (scope.state) {
    const stateFilters: QueryFilters = { ...filters, municipalityId: undefined, stateId: scope.state.id };
    const stWhere = buildWhereClause(stateFilters, { start: period.start, end: period.end }, { includeGeo: true });
    const stRow = db.prepare(aggSql(stWhere.sql)).get(...stWhere.params) as {
      avg_price: number | null;
      min_price: number | null;
      max_price: number | null;
      station_count: number;
    };
    stateReference = {
      stateName: scope.state.nome,
      stateSigla: scope.state.sigla,
      avgPrice: roundPrice(stRow.avg_price),
      minPrice: roundPrice(stRow.min_price),
      maxPrice: roundPrice(stRow.max_price),
      stationCount: Number(stRow.station_count ?? 0),
    };
  }

  const avgPrice = roundPrice(curr.avg_price);
  const prevAvgPrice = roundPrice(prev.avg_price);
  const brazilAvgPrice = roundPrice(br.avg_price);
  const minPrice = roundPrice(curr.min_price);
  const maxPrice = roundPrice(curr.max_price);

  return {
    scope,
    period,
    hasData: Number(curr.sample_count ?? 0) > 0,
    avgPrice,
    minPrice,
    maxPrice,
    spread: minPrice !== null && maxPrice !== null ? roundPrice(maxPrice - minPrice) : null,
    stationCount: Number(curr.station_count ?? 0),
    sampleCount: Number(curr.sample_count ?? 0),
    municipalityCount: Number(curr.municipality_count ?? 0),
    prevAvgPrice,
    variationPct: calcVariationPct(avgPrice, prevAvgPrice),
    variationAbs: avgPrice !== null && prevAvgPrice !== null ? roundPrice(avgPrice - prevAvgPrice) : null,
    brazilAvgPrice,
    diffFromBrazilPct: calcVariationPct(avgPrice, brazilAvgPrice),
    cheapestContext: cheapestSample
      ? {
          price: roundPrice(cheapestSample.valor_venda),
          revenda: cheapestSample.revenda,
          location: `${cheapestSample.municipio_nome} - ${cheapestSample.state_sigla}`,
          bandeira: cheapestSample.bandeira,
        }
      : null,
    priciestContext: priciestSample
      ? {
          price: roundPrice(priciestSample.valor_venda),
          revenda: priciestSample.revenda,
          location: `${priciestSample.municipio_nome} - ${priciestSample.state_sigla}`,
          bandeira: priciestSample.bandeira,
        }
      : null,
    stateReference,
  };
}

export interface MapFeatureDatum {
  id: number;
  code: string;
  nome: string;
  sigla?: string;
  regionId?: number;
  stateId?: number;
  stateSigla?: string;
  hasData: boolean;
  avgPrice: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  stationCount: number;
  sampleCount: number;
  municipalityCount: number;
  prevAvgPrice: number | null;
  variationPct: number | null;
}

export function getMapData(
  filters: QueryFilters,
  level: 'region' | 'state' | 'municipality'
): {
  level: 'region' | 'state' | 'municipality';
  period: ResolvedPeriod;
  domain: { min: number; max: number; avg: number } | null;
  coveredCount: number;
  totalEntities: number;
  stateReference: {
    id: number;
    nome: string;
    sigla: string;
    avgPrice: number | null;
    minPrice: number | null;
    maxPrice: number | null;
    stationCount: number;
  } | null;
  items: MapFeatureDatum[];
} {
  const period = resolvePeriod(filters);
  const currWhere = buildWhereClause(filters, { start: period.start, end: period.end }, { includeGeo: false });
  const prevWhere = buildWhereClause(filters, { start: period.prevStart, end: period.prevEnd }, { includeGeo: false });

  let items: MapFeatureDatum[] = [];
  let stateReference: {
    id: number;
    nome: string;
    sigla: string;
    avgPrice: number | null;
    minPrice: number | null;
    maxPrice: number | null;
    stationCount: number;
  } | null = null;

  if (level === 'region') {
    const regions = db.prepare('SELECT id, sigla, nome FROM regions ORDER BY id').all() as {
      id: number;
      sigla: string;
      nome: string;
    }[];

    const currRows = db
      .prepare(`
        SELECT region_id AS id,
               AVG(valor_venda) AS avg_price,
               MIN(valor_venda) AS min_price,
               MAX(valor_venda) AS max_price,
               COUNT(DISTINCT cnpj) AS station_count,
               COUNT(*) AS sample_count,
               COUNT(DISTINCT municipio_id) AS municipality_count
        FROM fuel_prices
        ${currWhere.sql}
        GROUP BY region_id
      `)
      .all(...currWhere.params) as {
        id: number;
        avg_price: number;
        min_price: number;
        max_price: number;
        station_count: number;
        sample_count: number;
        municipality_count: number;
      }[];

    const prevRows = db
      .prepare(`
        SELECT region_id AS id, AVG(valor_venda) AS avg_price
        FROM fuel_prices
        ${prevWhere.sql}
        GROUP BY region_id
      `)
      .all(...prevWhere.params) as { id: number; avg_price: number }[];

    const currMap = new Map(currRows.map((r) => [Number(r.id), r]));
    const prevMap = new Map(prevRows.map((r) => [Number(r.id), Number(r.avg_price)]));

    items = regions.map((r) => {
      const c = currMap.get(r.id);
      const avg = c ? roundPrice(c.avg_price) : null;
      const prevAvg = roundPrice(prevMap.get(r.id));
      return {
        id: r.id,
        code: String(r.id),
        nome: r.nome,
        sigla: r.sigla,
        regionId: r.id,
        hasData: Boolean(c && c.sample_count > 0),
        avgPrice: avg,
        minPrice: c ? roundPrice(c.min_price) : null,
        maxPrice: c ? roundPrice(c.max_price) : null,
        stationCount: c ? Number(c.station_count) : 0,
        sampleCount: c ? Number(c.sample_count) : 0,
        municipalityCount: c ? Number(c.municipality_count) : 0,
        prevAvgPrice: prevAvg,
        variationPct: calcVariationPct(avg, prevAvg),
      };
    });
  } else if (level === 'state') {
    const states = db
      .prepare('SELECT id, sigla, nome, region_id FROM states ORDER BY id')
      .all() as { id: number; sigla: string; nome: string; region_id: number }[];

    const currRows = db
      .prepare(`
        SELECT state_id AS id,
               AVG(valor_venda) AS avg_price,
               MIN(valor_venda) AS min_price,
               MAX(valor_venda) AS max_price,
               COUNT(DISTINCT cnpj) AS station_count,
               COUNT(*) AS sample_count,
               COUNT(DISTINCT municipio_id) AS municipality_count
        FROM fuel_prices
        ${currWhere.sql}
        GROUP BY state_id
      `)
      .all(...currWhere.params) as {
        id: number;
        avg_price: number;
        min_price: number;
        max_price: number;
        station_count: number;
        sample_count: number;
        municipality_count: number;
      }[];

    const prevRows = db
      .prepare(`
        SELECT state_id AS id, AVG(valor_venda) AS avg_price
        FROM fuel_prices
        ${prevWhere.sql}
        GROUP BY state_id
      `)
      .all(...prevWhere.params) as { id: number; avg_price: number }[];

    const currMap = new Map(currRows.map((r) => [Number(r.id), r]));
    const prevMap = new Map(prevRows.map((r) => [Number(r.id), Number(r.avg_price)]));

    items = states.map((s) => {
      const c = currMap.get(s.id);
      const avg = c ? roundPrice(c.avg_price) : null;
      const prevAvg = roundPrice(prevMap.get(s.id));
      return {
        id: s.id,
        code: String(s.id),
        nome: s.nome,
        sigla: s.sigla,
        regionId: s.region_id,
        stateId: s.id,
        stateSigla: s.sigla,
        hasData: Boolean(c && c.sample_count > 0),
        avgPrice: avg,
        minPrice: c ? roundPrice(c.min_price) : null,
        maxPrice: c ? roundPrice(c.max_price) : null,
        stationCount: c ? Number(c.station_count) : 0,
        sampleCount: c ? Number(c.sample_count) : 0,
        municipalityCount: c ? Number(c.municipality_count) : 0,
        prevAvgPrice: prevAvg,
        variationPct: calcVariationPct(avg, prevAvg),
      };
    });
  } else {
    // Municipality level for a given stateId
    const stateId = filters.stateId;
    if (!stateId) {
      return {
        level,
        period,
        domain: null,
        coveredCount: 0,
        totalEntities: 0,
        stateReference: null,
        items: [],
      };
    }

    const stInfo = db
      .prepare('SELECT id, sigla, nome, region_id FROM states WHERE id = ?')
      .get(stateId) as { id: number; sigla: string; nome: string; region_id: number } | undefined;

    const muns = db
      .prepare('SELECT id, nome, state_id, state_sigla, region_id FROM municipalities WHERE state_id = ? ORDER BY nome')
      .all(stateId) as { id: number; nome: string; state_id: number; state_sigla: string; region_id: number }[];

    const stFilter: QueryFilters = { ...filters, stateId, municipalityId: undefined };
    const stCurrWhere = buildWhereClause(stFilter, { start: period.start, end: period.end }, { includeGeo: true });
    const stPrevWhere = buildWhereClause(stFilter, { start: period.prevStart, end: period.prevEnd }, { includeGeo: true });

    const stAgg = db
      .prepare(`
        SELECT AVG(valor_venda) AS avg_price,
               MIN(valor_venda) AS min_price,
               MAX(valor_venda) AS max_price,
               COUNT(DISTINCT cnpj) AS station_count
        FROM fuel_prices
        ${stCurrWhere.sql}
      `)
      .get(...stCurrWhere.params) as {
        avg_price: number | null;
        min_price: number | null;
        max_price: number | null;
        station_count: number;
      };

    if (stInfo) {
      stateReference = {
        id: stInfo.id,
        nome: stInfo.nome,
        sigla: stInfo.sigla,
        avgPrice: roundPrice(stAgg.avg_price),
        minPrice: roundPrice(stAgg.min_price),
        maxPrice: roundPrice(stAgg.max_price),
        stationCount: Number(stAgg.station_count ?? 0),
      };
    }

    const currRows = db
      .prepare(`
        SELECT municipio_id AS id,
               AVG(valor_venda) AS avg_price,
               MIN(valor_venda) AS min_price,
               MAX(valor_venda) AS max_price,
               COUNT(DISTINCT cnpj) AS station_count,
               COUNT(*) AS sample_count
        FROM fuel_prices
        ${stCurrWhere.sql}
        AND municipio_id IS NOT NULL
        GROUP BY municipio_id
      `)
      .all(...stCurrWhere.params) as {
        id: number;
        avg_price: number;
        min_price: number;
        max_price: number;
        station_count: number;
        sample_count: number;
      }[];

    const prevRows = db
      .prepare(`
        SELECT municipio_id AS id, AVG(valor_venda) AS avg_price
        FROM fuel_prices
        ${stPrevWhere.sql}
        AND municipio_id IS NOT NULL
        GROUP BY municipio_id
      `)
      .all(...stPrevWhere.params) as { id: number; avg_price: number }[];

    const currMap = new Map(currRows.map((r) => [Number(r.id), r]));
    const prevMap = new Map(prevRows.map((r) => [Number(r.id), Number(r.avg_price)]));

    items = muns.map((m) => {
      const c = currMap.get(m.id);
      const avg = c ? roundPrice(c.avg_price) : null;
      const prevAvg = roundPrice(prevMap.get(m.id));
      return {
        id: m.id,
        code: String(m.id),
        nome: m.nome,
        regionId: m.region_id,
        stateId: m.state_id,
        stateSigla: m.state_sigla,
        hasData: Boolean(c && c.sample_count > 0),
        avgPrice: avg,
        minPrice: c ? roundPrice(c.min_price) : null,
        maxPrice: c ? roundPrice(c.max_price) : null,
        stationCount: c ? Number(c.station_count) : 0,
        sampleCount: c ? Number(c.sample_count) : 0,
        municipalityCount: c && c.sample_count > 0 ? 1 : 0,
        prevAvgPrice: prevAvg,
        variationPct: calcVariationPct(avg, prevAvg),
      };
    });
  }

  // Domain calculated over entities with data (if regionId is active at state level, keep domain across all states for fair comparison)
  const priced = items.filter((i) => i.hasData && i.avgPrice !== null);
  let domain: { min: number; max: number; avg: number } | null = null;
  if (priced.length > 0) {
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    for (const p of priced) {
      const v = p.avgPrice!;
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
    }
    domain = {
      min: roundPrice(min)!,
      max: roundPrice(max)!,
      avg: roundPrice(sum / priced.length)!,
    };
  }

  return {
    level,
    period,
    domain,
    coveredCount: priced.length,
    totalEntities: items.length,
    stateReference,
    items,
  };
}

function mondayOfIsoDate(iso: string): string {
  const d = parseIsoDate(iso);
  const dow = (d.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
  d.setUTCDate(d.getUTCDate() - dow);
  return formatIsoDate(d);
}

interface DailyAggRow {
  data_coleta: string;
  ano_mes: string;
  sum_price: number;
  cnt: number;
  min_price: number;
  max_price: number;
}

interface BucketAgg {
  sum: number;
  cnt: number;
  min: number;
  max: number;
}

function aggregateRowsIntoBuckets(rows: DailyAggRow[], granularity: 'week' | 'month'): Map<string, BucketAgg> {
  const map = new Map<string, BucketAgg>();
  for (const r of rows) {
    const key = granularity === 'month' ? r.ano_mes : mondayOfIsoDate(r.data_coleta);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        sum: Number(r.sum_price),
        cnt: Number(r.cnt),
        min: Number(r.min_price),
        max: Number(r.max_price),
      });
    } else {
      existing.sum += Number(r.sum_price);
      existing.cnt += Number(r.cnt);
      if (r.min_price < existing.min) existing.min = Number(r.min_price);
      if (r.max_price > existing.max) existing.max = Number(r.max_price);
    }
  }
  return map;
}

export function getTimeSeries(filters: QueryFilters, granularity: 'week' | 'month' = 'week') {
  const cacheKey = `ts:${granularity}:${filters.product}:${filters.bandeira ?? 'ALL'}:${filters.regionId ?? ''}:${filters.stateId ?? ''}:${filters.municipalityId ?? ''}`;
  const period = resolvePeriod(filters);

  const series = cached(cacheKey, () => {
    const scope = getScopeDescriptor(filters);
    const scopeWhere = buildWhereClause(filters, null, { includeGeo: true });
    const brWhere = buildWhereClause(filters, null, { includeGeo: false });

    const dailySql = (whereSql: string) => `
      SELECT data_coleta,
             ano_mes,
             SUM(valor_venda) AS sum_price,
             COUNT(*) AS cnt,
             MIN(valor_venda) AS min_price,
             MAX(valor_venda) AS max_price
      FROM fuel_prices
      ${whereSql}
      GROUP BY data_coleta
      ORDER BY data_coleta ASC
    `;

    const brDaily = db.prepare(dailySql(brWhere.sql)).all(...brWhere.params) as unknown as DailyAggRow[];
    const brBuckets = aggregateRowsIntoBuckets(brDaily, granularity);

    const isBrazilScope = scope.level === 'brazil';
    const scopeBuckets = isBrazilScope
      ? brBuckets
      : aggregateRowsIntoBuckets(
          db.prepare(dailySql(scopeWhere.sql)).all(...scopeWhere.params) as unknown as DailyAggRow[],
          granularity
        );

    const keys = [...brBuckets.keys()].sort();
    const points = keys.map((bucket) => {
      const br = brBuckets.get(bucket)!;
      const sc = scopeBuckets.get(bucket);
      const label =
        granularity === 'month'
          ? monthLabelPt(bucket)
          : `${bucket.slice(8, 10)}/${bucket.slice(5, 7)}/${bucket.slice(2, 4)}`;

      return {
        bucket,
        label,
        brazilAvg: roundPrice(br.sum / br.cnt),
        scopeAvg: sc ? roundPrice(sc.sum / sc.cnt) : null,
        minPrice: sc ? roundPrice(sc.min) : null,
        maxPrice: sc ? roundPrice(sc.max) : null,
        stationCount: sc ? sc.cnt : 0,
      };
    });

    return { granularity, scope, points };
  });

  return {
    ...series,
    activePeriod: { start: period.start, end: period.end },
  };
}

export function getRanking(filters: QueryFilters) {
  const period = resolvePeriod(filters);
  const scope = getScopeDescriptor(filters);
  const brWhere = buildWhereClause(filters, { start: period.start, end: period.end }, { includeGeo: false });
  const brRow = db
    .prepare(`SELECT AVG(valor_venda) AS avg_price FROM fuel_prices ${brWhere.sql}`)
    .get(...brWhere.params) as { avg_price: number | null };
  const brazilAvg = roundPrice(brRow.avg_price);

  if (scope.state) {
    // Rank municipalities inside the active state
    const mapData = getMapData({ ...filters, stateId: scope.state.id, municipalityId: undefined }, 'municipality');
    const priced = mapData.items
      .filter((m) => m.hasData && m.avgPrice !== null)
      .map((m) => ({
        id: m.id,
        level: 'municipality' as const,
        nome: m.nome,
        sigla: m.stateSigla ?? scope.state!.sigla,
        parentName: scope.state!.nome,
        stateId: scope.state!.id,
        regionId: scope.state!.regionId,
        avgPrice: m.avgPrice!,
        minPrice: m.minPrice,
        maxPrice: m.maxPrice,
        stationCount: m.stationCount,
        variationPct: m.variationPct,
        diffFromBrazilPct: calcVariationPct(m.avgPrice, brazilAvg),
      }))
      .sort((a, b) => a.avgPrice - b.avgPrice);

    return {
      rankLevel: 'municipality' as const,
      scope,
      period,
      brazilAvg,
      items: priced,
    };
  }

  // Rank states (all Brazil or within active Region)
  const mapData = getMapData(filters, 'state');
  const regions = db.prepare('SELECT id, nome FROM regions').all() as { id: number; nome: string }[];
  const regMap = new Map(regions.map((r) => [r.id, r.nome]));

  const priced = mapData.items
    .filter((s) => s.hasData && s.avgPrice !== null && (!filters.regionId || s.regionId === filters.regionId))
    .map((s) => ({
      id: s.id,
      level: 'state' as const,
      nome: s.nome,
      sigla: s.sigla ?? '',
      parentName: regMap.get(s.regionId ?? 0) ?? '',
      stateId: s.id,
      regionId: s.regionId ?? 0,
      avgPrice: s.avgPrice!,
      minPrice: s.minPrice,
      maxPrice: s.maxPrice,
      stationCount: s.stationCount,
      variationPct: s.variationPct,
      diffFromBrazilPct: calcVariationPct(s.avgPrice, brazilAvg),
    }))
    .sort((a, b) => a.avgPrice - b.avgPrice);

  return {
    rankLevel: 'state' as const,
    scope,
    period,
    brazilAvg,
    items: priced,
  };
}

export function getStations(
  filters: QueryFilters,
  options: {
    search?: string;
    sortBy?: 'price_asc' | 'price_desc' | 'date_desc' | 'name_asc';
    limit?: number;
    offset?: number;
  } = {}
) {
  const period = resolvePeriod(filters);
  const scope = getScopeDescriptor(filters);
  const where = buildWhereClause(filters, { start: period.start, end: period.end }, { includeGeo: true });

  const clauses = where.sql ? [where.sql.replace(/^WHERE\s+/i, '')] : [];
  const params = [...where.params];

  if (options.search && options.search.trim().length > 0) {
    const q = `%${options.search.trim().toUpperCase()}%`;
    clauses.push('(UPPER(revenda) LIKE ? OR UPPER(bairro) LIKE ? OR UPPER(endereco) LIKE ? OR UPPER(bandeira) LIKE ? OR UPPER(municipio_nome) LIKE ?)');
    params.push(q, q, q, q, q);
  }

  const finalWhere = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';

  const orderMap: Record<string, string> = {
    price_asc: 'valor_venda ASC, data_coleta DESC',
    price_desc: 'valor_venda DESC, data_coleta DESC',
    date_desc: 'data_coleta DESC, valor_venda ASC',
    name_asc: 'revenda ASC, valor_venda ASC',
  };
  const orderSql = orderMap[options.sortBy ?? 'price_asc'] ?? orderMap.price_asc;
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
  const offset = Math.max(options.offset ?? 0, 0);

  const countRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM fuel_prices ${finalWhere}`)
    .get(...params) as { cnt: number };

  const rows = db
    .prepare(`
      SELECT id, revenda, cnpj, bandeira, endereco, bairro, cep,
             municipio_id AS municipioId, municipio_nome AS municipioNome,
             state_sigla AS stateSigla, produto, data_coleta AS dataColeta,
             valor_venda AS valorVenda
      FROM fuel_prices
      ${finalWhere}
      ORDER BY ${orderSql}
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset) as {
      id: number;
      revenda: string;
      cnpj: string;
      bandeira: string;
      endereco: string;
      bairro: string;
      cep: string;
      municipioId: number | null;
      municipioNome: string;
      stateSigla: string;
      produto: string;
      dataColeta: string;
      valorVenda: number;
    }[];

  return {
    scope,
    period,
    total: Number(countRow.cnt ?? 0),
    limit,
    offset,
    items: rows.map((r) => ({
      ...r,
      valorVenda: roundPrice(r.valorVenda)!,
    })),
  };
}

export function searchLocations(rawQuery: string, limit = 15) {
  const norm = normalizeName(rawQuery);
  if (!norm) return [];

  const like = `%${norm}%`;
  const starts = `${norm}%`;

  const regions = db
    .prepare(`SELECT id, sigla, nome FROM regions WHERE UPPER(nome) LIKE ? OR UPPER(sigla) LIKE ? LIMIT 5`)
    .all(`%${rawQuery.trim().toUpperCase()}%`, `%${rawQuery.trim().toUpperCase()}%`) as {
      id: number;
      sigla: string;
      nome: string;
    }[];

  const states = db
    .prepare(`
      SELECT s.id, s.sigla, s.nome, s.region_id AS regionId, r.nome AS regionNome
      FROM states s
      JOIN regions r ON r.id = s.region_id
      WHERE UPPER(s.sigla) = ? OR UPPER(s.nome) LIKE ?
      ORDER BY CASE WHEN UPPER(s.sigla) = ? THEN 0 ELSE 1 END, s.nome
      LIMIT 6
    `)
    .all(norm, `%${rawQuery.trim().toUpperCase()}%`, norm) as {
      id: number;
      sigla: string;
      nome: string;
      regionId: number;
      regionNome: string;
    }[];

  const municipalities = db
    .prepare(`
      SELECT m.id, m.nome, m.state_id AS stateId, m.state_sigla AS stateSigla, m.region_id AS regionId,
             EXISTS(SELECT 1 FROM fuel_prices fp WHERE fp.municipio_id = m.id) AS hasAnpCoverage
      FROM municipalities m
      WHERE m.nome_norm LIKE ?
      ORDER BY
        CASE WHEN m.nome_norm = ? THEN 0 WHEN m.nome_norm LIKE ? THEN 1 ELSE 2 END,
        hasAnpCoverage DESC,
        m.nome ASC
      LIMIT ?
    `)
    .all(like, norm, starts, limit) as {
      id: number;
      nome: string;
      stateId: number;
      stateSigla: string;
      regionId: number;
      hasAnpCoverage: number;
    }[];

  return [
    ...regions.map((r) => ({
      type: 'region' as const,
      id: r.id,
      label: `Região ${r.nome}`,
      subtitle: 'Grande Região · Brasil',
      regionId: r.id,
      hasAnpCoverage: true,
    })),
    ...states.map((s) => ({
      type: 'state' as const,
      id: s.id,
      label: `${s.nome} (${s.sigla})`,
      subtitle: `Estado · Região ${s.regionNome}`,
      regionId: s.regionId,
      stateId: s.id,
      hasAnpCoverage: true,
    })),
    ...municipalities.map((m) => ({
      type: 'municipality' as const,
      id: m.id,
      label: `${m.nome} - ${m.stateSigla}`,
      subtitle: m.hasAnpCoverage ? 'Município com coleta ANP' : 'Município (sem coleta direta ANP)',
      regionId: m.regionId,
      stateId: m.stateId,
      municipalityId: m.id,
      hasAnpCoverage: Boolean(m.hasAnpCoverage),
    })),
  ].slice(0, limit);
}

function csvEscape(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  const str = String(v);
  if (str.includes(';') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function fmtBrCsvNum(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined) return '';
  return v.toFixed(digits).replace('.', ',');
}

export function buildExportCsv(filters: QueryFilters, mapLayer: 'region' | 'state' = 'state'): {
  filename: string;
  content: string;
} {
  const period = resolvePeriod(filters);
  const scope = getScopeDescriptor(filters);
  const prodSlug = filters.product.toLowerCase();

  if (scope.municipality) {
    const stations = getStations(filters, { limit: 500, offset: 0, sortBy: 'price_asc' });
    const header = [
      'Municipio',
      'UF',
      'Produto',
      'Revenda',
      'CNPJ',
      'Bandeira',
      'Endereco',
      'Bairro',
      'CEP',
      'Data da Coleta',
      'Valor de Venda (R$/L)',
    ];
    const rows = stations.items.map((s) =>
      [
        s.municipioNome,
        s.stateSigla,
        s.produto,
        s.revenda,
        s.cnpj,
        s.bandeira,
        s.endereco,
        s.bairro,
        s.cep,
        s.dataColeta,
        fmtBrCsvNum(s.valorVenda, 2),
      ]
        .map(csvEscape)
        .join(';')
    );
    const slug = normalizeName(scope.municipality.nome).toLowerCase().replace(/\s+/g, '-');
    return {
      filename: `diesel-${prodSlug}-postos-${slug}-${period.end}.csv`,
      content: '\uFEFF' + [header.join(';'), ...rows].join('\r\n'),
    };
  }

  const level = scope.state ? 'municipality' : mapLayer;
  const mapData = getMapData(filters, level);
  const filteredItems =
    level === 'state' && filters.regionId
      ? mapData.items.filter((i) => i.regionId === filters.regionId)
      : mapData.items;

  const header = [
    'Codigo IBGE',
    'Localidade',
    'UF/Sigla',
    'Coleta ANP no Periodo',
    'Preco Medio (R$/L)',
    'Preco Minimo (R$/L)',
    'Preco Maximo (R$/L)',
    'Variacao vs Periodo Anterior (%)',
    'Postos Pesquisados',
    'Periodo Inicio',
    'Periodo Fim',
    'Produto',
    'Bandeira',
  ];

  const rows = filteredItems
    .slice()
    .sort((a, b) => {
      if (a.hasData !== b.hasData) return a.hasData ? -1 : 1;
      return (a.avgPrice ?? 999) - (b.avgPrice ?? 999);
    })
    .map((item) =>
      [
        item.code,
        item.nome,
        item.stateSigla ?? item.sigla ?? '',
        item.hasData ? 'Sim' : 'Sem coleta ANP',
        fmtBrCsvNum(item.avgPrice, 3),
        fmtBrCsvNum(item.minPrice, 2),
        fmtBrCsvNum(item.maxPrice, 2),
        fmtBrCsvNum(item.variationPct, 2),
        item.stationCount,
        period.start,
        period.end,
        filters.product === 'S10' ? 'Diesel S10' : filters.product === 'S500' ? 'Diesel S500' : 'Diesel S10 e S500',
        filters.bandeira && filters.bandeira !== 'ALL' ? filters.bandeira : 'Todas',
      ]
        .map(csvEscape)
        .join(';')
    );

  const scopeSlug = scope.state
    ? scope.state.sigla.toLowerCase()
    : scope.region
      ? scope.region.sigla.toLowerCase()
      : level === 'region'
        ? 'regioes'
        : 'estados';

  return {
    filename: `diesel-${prodSlug}-${scopeSlug}-${period.end}.csv`,
    content: '\uFEFF' + [header.join(';'), ...rows].join('\r\n'),
  };
}
