import type {
  ActiveFilters,
  ArgentinaFadeeacResponse,
  CustomEventItem,
  FiltersMeta,
  ForecastResponse,
  LatamCountryCode,
  LatamDashboardResponse,
  LatamIntelligenceResponse,
  LatamOverviewResponse,
  LatamStationsResponse,
  LatamSyncState,
  LatamTimeSeriesResponse,
  MapResponse,
  ModelArenaResponse,
  NewsDriverKey,
  NewsIntelligenceResponse,
  NewsSentiment,
  PassThroughResponse,
  RankingResponse,
  RelationsResponse,
  SearchResult,
  StationsResponse,
  SummaryResponse,
  SyncStatus,
  TimeSeriesResponse,
} from '../types';
import { isStaticMode, resolveStaticUrl } from './staticApi';

function buildFilterParams(
  filters: ActiveFilters,
  extra: Record<string, string | number | undefined> = {}
): string {
  const params = new URLSearchParams();
  params.set('product', filters.product);
  params.set('period', filters.period);
  if (filters.period === 'custom') {
    if (filters.startDate) params.set('startDate', filters.startDate);
    if (filters.endDate) params.set('endDate', filters.endDate);
  }
  if (filters.bandeira && filters.bandeira !== 'ALL') {
    params.set('bandeira', filters.bandeira);
  }
  if (filters.regionId) params.set('regionId', String(filters.regionId));
  if (filters.stateId) params.set('stateId', String(filters.stateId));
  if (filters.municipalityId) params.set('municipalityId', String(filters.municipalityId));

  for (const [k, v] of Object.entries(extra)) {
    if (v !== undefined && v !== '') {
      params.set(k, String(v));
    }
  }
  return params.toString();
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  if (isStaticMode()) {
    const method = (init?.method ?? 'GET').toUpperCase();
    if (method !== 'GET') {
      return { ok: true, started: false, staticMode: true } as unknown as T;
    }
    const mapped = resolveStaticUrl(url);
    if (!mapped) {
      throw new Error(`Endpoint não disponível no modo estático: ${url}`);
    }
    const res = await fetch(mapped);
    if (!res.ok) {
      throw new Error(`Erro ao carregar snapshot estático (${res.status}): ${mapped}`);
    }
    return (await res.json()) as T;
  }
  const res = await fetch(url, init);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Erro na API (${res.status}): ${text || res.statusText}`);
  }
  return (await res.json()) as T;
}

export const api = {
  getSyncStatus: () => fetchJson<SyncStatus>('/api/sync/status'),
  triggerSync: (force = false) =>
    fetchJson<{ started: boolean; status: SyncStatus }>(`/api/sync/trigger?force=${force ? '1' : '0'}`, {
      method: 'POST',
    }),
  getFiltersMeta: () => fetchJson<FiltersMeta>('/api/filters'),
  getSummary: (filters: ActiveFilters) =>
    fetchJson<SummaryResponse>(`/api/summary?${buildFilterParams(filters)}`),
  getMapData: (filters: ActiveFilters, level: 'region' | 'state' | 'municipality') =>
    fetchJson<MapResponse>(`/api/map?${buildFilterParams(filters, { level })}`),
  getTimeSeries: (filters: ActiveFilters, granularity: 'week' | 'month') =>
    fetchJson<TimeSeriesResponse>(`/api/timeseries?${buildFilterParams(filters, { granularity })}`),
  getRanking: (filters: ActiveFilters) =>
    fetchJson<RankingResponse>(`/api/ranking?${buildFilterParams(filters)}`),
  getStations: (
    filters: ActiveFilters,
    opts: { search?: string; sortBy?: string; limit?: number; offset?: number } = {}
  ) => fetchJson<StationsResponse>(`/api/stations?${buildFilterParams(filters, opts)}`),
  searchLocations: (q: string) =>
    fetchJson<{ results: SearchResult[] }>(`/api/geo/search?q=${encodeURIComponent(q)}&limit=12`),
  getExportUrl: (filters: ActiveFilters) =>
    `/api/export?${buildFilterParams(filters, { mapLayer: filters.mapLayer })}`,
  getForecast: (
    filters: ActiveFilters,
    opts: {
      horizon?: number;
      usdTarget?: number;
      brentTarget?: number;
      shockPct?: number;
      applyEventsPulse?: boolean;
    } = {}
  ) => {
    const params = new URLSearchParams();
    params.set('product', filters.product);
    if (filters.regionId) params.set('regionId', String(filters.regionId));
    if (filters.stateId) params.set('stateId', String(filters.stateId));
    if (opts.horizon) params.set('horizon', String(opts.horizon));
    if (opts.usdTarget !== undefined) params.set('usdTarget', String(opts.usdTarget));
    if (opts.brentTarget !== undefined) params.set('brentTarget', String(opts.brentTarget));
    if (opts.shockPct !== undefined && opts.shockPct !== 0) params.set('shockPct', String(opts.shockPct));
    if (opts.applyEventsPulse) params.set('applyEventsPulse', '1');
    return fetchJson<ForecastResponse>(`/api/intelligence/forecast?${params.toString()}`);
  },
  getModelArena: (filters: ActiveFilters, horizon: 4 | 8 | 12 = 8) => {
    const params = new URLSearchParams();
    params.set('product', filters.product);
    params.set('horizon', String(horizon));
    if (filters.regionId) params.set('regionId', String(filters.regionId));
    if (filters.stateId) params.set('stateId', String(filters.stateId));
    return fetchJson<ModelArenaResponse>(`/api/intelligence/models-arena?${params.toString()}`);
  },
  getRelations: (filters: ActiveFilters, windowWeeks: 26 | 52 | 104 = 104) => {
    const params = new URLSearchParams();
    params.set('product', filters.product);
    params.set('windowWeeks', String(windowWeeks));
    if (filters.stateId) params.set('stateId', String(filters.stateId));
    return fetchJson<RelationsResponse>(`/api/intelligence/relations?${params.toString()}`);
  },
  getPassThrough: (filters: ActiveFilters, windowWeeks: 52 | 104 = 104) => {
    const params = new URLSearchParams();
    params.set('product', filters.product);
    params.set('windowWeeks', String(windowWeeks));
    if (filters.regionId) params.set('regionId', String(filters.regionId));
    if (filters.stateId) params.set('stateId', String(filters.stateId));
    return fetchJson<PassThroughResponse>(`/api/intelligence/pass-through?${params.toString()}`);
  },
  getNewsIntelligence: (
    filters: ActiveFilters,
    opts: { driver?: string; sentiment?: string; limit?: number } = {}
  ) => {
    const params = new URLSearchParams();
    params.set('product', filters.product);
    if (opts.driver && opts.driver !== 'ALL') params.set('driver', opts.driver);
    if (opts.sentiment && opts.sentiment !== 'ALL') params.set('sentiment', opts.sentiment);
    if (opts.limit) params.set('limit', String(opts.limit));
    return fetchJson<NewsIntelligenceResponse>(`/api/intelligence/news?${params.toString()}`);
  },
  syncIntelligence: () =>
    fetchJson<{ ok: boolean }>('/api/intelligence/sync', { method: 'POST' }),
  createCustomEvent: (payload: {
    eventDate: string;
    title: string;
    driver: NewsDriverKey;
    sentiment: NewsSentiment;
    notes?: string;
    impactPct?: number | null;
    url?: string | null;
    country?: 'BR' | 'MX' | 'CL' | 'AR';
  }) =>
    fetchJson<CustomEventItem>('/api/intelligence/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  deleteCustomEvent: (id: number) =>
    fetchJson<{ ok: boolean }>(`/api/intelligence/events/${id}`, { method: 'DELETE' }),
  // Phase 3: LATAM Multi-Country API
  getLatamFx: () =>
    fetchJson<{
      USD_BRL: { date: string | null; value: number; change30dPct: number | null };
    }>('/api/latam/fx'),
  getLatamOverview: (horizon: 4 | 8 | 12 = 8) =>
    fetchJson<LatamOverviewResponse>(`/api/latam/overview?horizon=${horizon}`),
  getLatamDashboard: (
    country: LatamCountryCode,
    opts: { product?: string; brand?: string; admin1Code?: string } = {}
  ) => {
    const params = new URLSearchParams();
    if (opts.product && opts.product !== 'ALL') params.set('product', opts.product);
    if (opts.brand && opts.brand !== 'ALL') params.set('brand', opts.brand);
    if (opts.admin1Code) params.set('admin1Code', opts.admin1Code);
    const qs = params.toString();
    return fetchJson<LatamDashboardResponse>(`/api/latam/${country}/dashboard${qs ? `?${qs}` : ''}`);
  },
  getLatamStations: (
    country: LatamCountryCode,
    opts: {
      product?: string;
      brand?: string;
      admin1Code?: string;
      search?: string;
      sortBy?: string;
      limit?: number;
      offset?: number;
    } = {}
  ) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(opts)) {
      if (v !== undefined && v !== '' && v !== 'ALL') params.set(k, String(v));
    }
    return fetchJson<LatamStationsResponse>(`/api/latam/${country}/stations?${params.toString()}`);
  },
  getLatamTimeSeries: (
    country: LatamCountryCode,
    opts: { admin1Code?: string; granularity?: 'week' | 'month' } = {}
  ) => {
    const params = new URLSearchParams();
    if (opts.admin1Code) params.set('admin1Code', opts.admin1Code);
    if (opts.granularity) params.set('granularity', opts.granularity);
    const qs = params.toString();
    return fetchJson<LatamTimeSeriesResponse>(`/api/latam/${country}/timeseries${qs ? `?${qs}` : ''}`);
  },
  syncLatamHistory: (country: LatamCountryCode, force = false) =>
    fetchJson<{ ok: boolean; weeks: number; rows: number; source: string }>(
      `/api/latam/${country}/sync-history${force ? '?force=1' : ''}`,
      { method: 'POST' }
    ),
  getLatamIntelligence: (
    country: LatamCountryCode,
    opts: {
      admin1Code?: string;
      horizon?: number;
      fxTarget?: number;
      brentTarget?: number;
      shockPct?: number;
      ignoreCushion?: boolean;
    } = {}
  ) => {
    const params = new URLSearchParams();
    if (opts.admin1Code) params.set('admin1Code', opts.admin1Code);
    if (opts.horizon) params.set('horizon', String(opts.horizon));
    if (opts.fxTarget !== undefined) params.set('fxTarget', String(opts.fxTarget));
    if (opts.brentTarget !== undefined) params.set('brentTarget', String(opts.brentTarget));
    if (opts.shockPct !== undefined && opts.shockPct !== 0) params.set('shockPct', String(opts.shockPct));
    if (opts.ignoreCushion) params.set('ignoreCushion', '1');
    return fetchJson<LatamIntelligenceResponse>(
      `/api/latam/${country}/intelligence?${params.toString()}`
    );
  },
  getArgentinaFadeeac: (
    opts: {
      horizonMonths?: 3 | 6;
      ipcTargetMom?: number;
      fxTarget?: number;
      shockPct?: number;
    } = {}
  ) => {
    const params = new URLSearchParams();
    if (opts.horizonMonths) params.set('horizonMonths', String(opts.horizonMonths));
    if (opts.ipcTargetMom !== undefined) params.set('ipcTargetMom', String(opts.ipcTargetMom));
    if (opts.fxTarget !== undefined) params.set('fxTarget', String(opts.fxTarget));
    if (opts.shockPct !== undefined && opts.shockPct !== 0) params.set('shockPct', String(opts.shockPct));
    const qs = params.toString();
    return fetchJson<ArgentinaFadeeacResponse>(`/api/latam/AR/fadeeac${qs ? `?${qs}` : ''}`);
  },
  syncArgentinaFadeeac: (force = true) =>
    fetchJson<{ ok: boolean; months: number; rows: number; ipcMonths: number }>(
      `/api/latam/AR/sync-fadeeac${force ? '?force=1' : ''}`,
      { method: 'POST' }
    ),
  syncLatamCountry: (country: LatamCountryCode) =>
    fetchJson<{ ok: boolean; status: LatamSyncState }>(`/api/latam/${country}/sync`, {
      method: 'POST',
    }),
  syncAllLatam: () => fetchJson<{ ok: boolean }>('/api/latam/sync', { method: 'POST' }),
  importArgentinaCsv: (csvText: string) =>
    fetchJson<{ ok: boolean; parsed: number; matched: number; status: LatamSyncState }>(
      '/api/latam/AR/import-csv',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csvText }),
      }
    ),
  getLatamExportUrl: (
    country: LatamCountryCode,
    opts: { product?: string; brand?: string; admin1Code?: string } = {}
  ) => {
    const params = new URLSearchParams();
    if (opts.product && opts.product !== 'ALL') params.set('product', opts.product);
    if (opts.brand && opts.brand !== 'ALL') params.set('brand', opts.brand);
    if (opts.admin1Code) params.set('admin1Code', opts.admin1Code);
    return `/api/latam/${country}/export?${params.toString()}`;
  },
};

const latamMeshCache = new Map<LatamCountryCode, Promise<unknown>>();
export function fetchLatamMesh(country: LatamCountryCode): Promise<unknown> {
  if (!latamMeshCache.has(country)) {
    const p = fetchJson<unknown>(`/api/latam/${country}/mesh?v=2`).catch((err) => {
      latamMeshCache.delete(country);
      throw err;
    });
    latamMeshCache.set(country, p);
  }
  return latamMeshCache.get(country)!;
}

// Client-side cache for official IBGE TopoJSON meshes
const meshCache = new Map<string, Promise<unknown>>();

export function fetchIbgeMesh(
  level: 'regions' | 'states' | 'state',
  stateId?: number
): Promise<unknown> {
  const key = level === 'state' ? `state:${stateId}` : level;
  if (!meshCache.has(key)) {
    const url =
      level === 'regions'
        ? '/api/geo/mesh/regions'
        : level === 'states'
          ? '/api/geo/mesh/states'
          : `/api/geo/mesh/state/${stateId}`;
    const p = fetchJson<unknown>(url).catch((err) => {
      meshCache.delete(key);
      throw err;
    });
    meshCache.set(key, p);
  }
  return meshCache.get(key)!;
}
