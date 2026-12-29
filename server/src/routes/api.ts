import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  buildExportCsv,
  getFiltersMeta,
  getMapData,
  getRanking,
  getStations,
  getSummary,
  getTimeSeries,
  searchLocations,
  type ProductFilter,
  type QueryFilters,
} from '../services/analytics.js';
import { getSyncStatus, triggerAnpSync } from '../services/anpSync.js';
import { getForecastAnalysis } from '../services/forecast.js';
import { getIbgeMesh } from '../services/ibge.js';
import { syncMacroIndicators } from '../services/macroSync.js';
import { getCountryMarketProfile } from '../services/marketProfiles.js';
import { getModelArenaBenchmark } from '../services/modelArena.js';
import {
  createCustomEvent,
  deleteCustomEvent,
  getNewsIntelligence,
  syncNewsFeeds,
  type NewsDriverKey,
  type NewsSentiment,
} from '../services/newsIntel.js';
import { getRelationalAnalysis } from '../services/relations.js';
import { getPassThroughAnalysis } from '../services/passThrough.js';

interface RawQuery {
  product?: string;
  period?: string;
  startDate?: string;
  endDate?: string;
  bandeira?: string;
  regionId?: string;
  stateId?: string;
  municipalityId?: string;
  level?: string;
  granularity?: string;
  search?: string;
  sortBy?: string;
  limit?: string;
  offset?: string;
  q?: string;
  mapLayer?: string;
  force?: string;
  horizon?: string;
  usdTarget?: string;
  brentTarget?: string;
  shockPct?: string;
  applyEventsPulse?: string;
  windowWeeks?: string;
  driver?: string;
  sentiment?: string;
  country?: string;
}

function parseOptionalFloat(v?: string): number | undefined {
  if (v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function parseOptionalInt(v?: string): number | undefined {
  if (!v) return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

function parseFilters(q: RawQuery): QueryFilters {
  const prodRaw = (q.product ?? 'S10').toUpperCase();
  const product: ProductFilter =
    prodRaw === 'S500' || prodRaw === 'DIESEL'
      ? 'S500'
      : prodRaw === 'ALL' || prodRaw === 'AMBOS'
        ? 'ALL'
        : 'S10';

  return {
    product,
    period: q.period || 'last_week',
    startDate: q.startDate || undefined,
    endDate: q.endDate || undefined,
    bandeira: q.bandeira || 'ALL',
    regionId: parseOptionalInt(q.regionId),
    stateId: parseOptionalInt(q.stateId),
    municipalityId: parseOptionalInt(q.municipalityId),
  };
}

export async function registerApiRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/health', async () => {
    return { ok: true, sync: getSyncStatus() };
  });

  app.get('/api/sync/status', async () => {
    return getSyncStatus();
  });

  app.post('/api/sync/trigger', async (req: FastifyRequest<{ Querystring: RawQuery }>) => {
    const force = req.query.force === 'true' || req.query.force === '1';
    const current = getSyncStatus();
    if (!current.running) {
      // Trigger asynchronously so HTTP responds immediately and UI polls live progress
      void triggerAnpSync({ force });
    }
    return { started: !current.running, status: getSyncStatus() };
  });

  app.get('/api/filters', async () => {
    return getFiltersMeta();
  });

  app.get('/api/summary', async (req: FastifyRequest<{ Querystring: RawQuery }>) => {
    const filters = parseFilters(req.query);
    return getSummary(filters);
  });

  app.get('/api/map', async (req: FastifyRequest<{ Querystring: RawQuery }>) => {
    const filters = parseFilters(req.query);
    const rawLevel = req.query.level;
    const level: 'region' | 'state' | 'municipality' =
      rawLevel === 'region' || rawLevel === 'municipality' || rawLevel === 'state'
        ? rawLevel
        : filters.stateId
          ? 'municipality'
          : 'state';
    return getMapData(filters, level);
  });

  app.get('/api/timeseries', async (req: FastifyRequest<{ Querystring: RawQuery }>) => {
    const filters = parseFilters(req.query);
    const granularity = req.query.granularity === 'month' ? 'month' : 'week';
    return getTimeSeries(filters, granularity);
  });

  app.get('/api/ranking', async (req: FastifyRequest<{ Querystring: RawQuery }>) => {
    const filters = parseFilters(req.query);
    return getRanking(filters);
  });

  app.get('/api/stations', async (req: FastifyRequest<{ Querystring: RawQuery }>) => {
    const filters = parseFilters(req.query);
    const sortRaw = req.query.sortBy;
    const sortBy =
      sortRaw === 'price_desc' || sortRaw === 'date_desc' || sortRaw === 'name_asc'
        ? sortRaw
        : 'price_asc';
    return getStations(filters, {
      search: req.query.search,
      sortBy,
      limit: parseOptionalInt(req.query.limit) ?? 50,
      offset: Number(req.query.offset ?? 0) || 0,
    });
  });

  app.get('/api/geo/search', async (req: FastifyRequest<{ Querystring: RawQuery }>) => {
    const q = (req.query.q ?? '').trim();
    const limit = parseOptionalInt(req.query.limit) ?? 12;
    return { results: searchLocations(q, limit) };
  });

  app.get('/api/geo/mesh/regions', async (_req, reply) => {
    const mesh = await getIbgeMesh('regions');
    reply.header('Cache-Control', 'public, max-age=86400');
    return mesh;
  });

  app.get('/api/geo/mesh/states', async (_req, reply) => {
    const mesh = await getIbgeMesh('states');
    reply.header('Cache-Control', 'public, max-age=86400');
    return mesh;
  });

  app.get(
    '/api/geo/mesh/state/:stateId',
    async (req: FastifyRequest<{ Params: { stateId: string } }>, reply) => {
      const stateId = Number(req.params.stateId);
      if (!Number.isInteger(stateId) || stateId < 11 || stateId > 53) {
        reply.code(400);
        return { error: 'Código de UF IBGE inválido' };
      }
      const mesh = await getIbgeMesh('state', stateId);
      reply.header('Cache-Control', 'public, max-age=86400');
      return mesh;
    }
  );

  app.get('/api/export', async (req: FastifyRequest<{ Querystring: RawQuery }>, reply) => {
    const filters = parseFilters(req.query);
    const mapLayer = req.query.mapLayer === 'region' ? 'region' : 'state';
    const { filename, content } = buildExportCsv(filters, mapLayer);
    reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${filename}"`)
      .send(content);
  });

  // =========================================================================
  // Phase 2: Intelligence, ML Forecast, Relations & News Radar Endpoints
  // =========================================================================

  app.get('/api/intelligence/forecast', async (req: FastifyRequest<{ Querystring: RawQuery }>) => {
    const filters = parseFilters(req.query);
    const horizonRaw = parseOptionalInt(req.query.horizon);
    const horizon = horizonRaw === 4 || horizonRaw === 12 ? horizonRaw : 8;
    const applyEventsPulse =
      req.query.applyEventsPulse === '1' || req.query.applyEventsPulse === 'true';
    const forecastRes = getForecastAnalysis({
      product: filters.product,
      regionId: filters.regionId,
      stateId: filters.stateId,
      horizon,
      usdTarget: parseOptionalFloat(req.query.usdTarget),
      brentTarget: parseOptionalFloat(req.query.brentTarget),
      shockPct: parseOptionalFloat(req.query.shockPct),
      applyEventsPulse,
    });
    return {
      ...forecastRes,
      marketProfile: getCountryMarketProfile('BR'),
    };
  });

  app.get('/api/intelligence/models-arena', async (req: FastifyRequest<{ Querystring: RawQuery }>) => {
    const filters = parseFilters(req.query);
    const horizonRaw = parseOptionalInt(req.query.horizon);
    const horizon = horizonRaw === 4 || horizonRaw === 12 ? horizonRaw : 8;
    return getModelArenaBenchmark({
      product: filters.product,
      regionId: filters.regionId,
      stateId: filters.stateId,
      horizon,
    });
  });

  app.get('/api/intelligence/relations', async (req: FastifyRequest<{ Querystring: RawQuery }>) => {
    const filters = parseFilters(req.query);
    const wRaw = parseOptionalInt(req.query.windowWeeks);
    const windowWeeks = wRaw === 26 || wRaw === 52 ? wRaw : 104;
    return getRelationalAnalysis({
      product: filters.product,
      windowWeeks,
      focusStateId: filters.stateId,
    });
  });

  app.get('/api/intelligence/pass-through', async (req: FastifyRequest<{ Querystring: RawQuery }>) => {
    const filters = parseFilters(req.query);
    const wRaw = parseOptionalInt(req.query.windowWeeks);
    const windowWeeks = wRaw === 52 ? 52 : 104;
    return getPassThroughAnalysis({
      product: filters.product,
      regionId: filters.regionId,
      stateId: filters.stateId,
      windowWeeks,
    });
  });

  app.get('/api/intelligence/news', async (req: FastifyRequest<{ Querystring: RawQuery }>) => {
    const filters = parseFilters(req.query);
    const cRaw = (req.query.country ?? 'BR').toUpperCase();
    const country = cRaw === 'MX' || cRaw === 'CL' || cRaw === 'AR' ? cRaw : 'BR';
    return getNewsIntelligence({
      country,
      driver: req.query.driver || 'ALL',
      sentiment: req.query.sentiment || 'ALL',
      limit: parseOptionalInt(req.query.limit) ?? 40,
      product: filters.product,
    });
  });

  app.post('/api/intelligence/sync', async () => {
    const [macro, news] = await Promise.all([syncMacroIndicators(), syncNewsFeeds()]);
    return { ok: true, macro, news };
  });

  app.post(
    '/api/intelligence/events',
    async (
      req: FastifyRequest<{
        Body: {
          eventDate?: string;
          title?: string;
          driver?: NewsDriverKey;
          sentiment?: NewsSentiment;
          notes?: string;
          impactPct?: number | null;
          url?: string | null;
          country?: 'BR' | 'MX' | 'CL' | 'AR';
        };
      }>,
      reply
    ) => {
      const body = req.body ?? {};
      if (!body.title || !body.title.trim()) {
        reply.code(400);
        return { error: 'O título do evento é obrigatório' };
      }
      const cRaw = (body.country ?? 'BR').toUpperCase();
      const country = cRaw === 'MX' || cRaw === 'CL' || cRaw === 'AR' ? cRaw : 'BR';
      const created = createCustomEvent({
        eventDate: body.eventDate || new Date().toISOString().slice(0, 10),
        title: body.title,
        driver: body.driver ?? 'petrobras',
        sentiment: body.sentiment ?? 'neutro',
        notes: body.notes,
        impactPct: body.impactPct ?? null,
        url: body.url ?? null,
        country,
      });
      reply.code(201);
      return created;
    }
  );

  app.delete(
    '/api/intelligence/events/:id',
    async (req: FastifyRequest<{ Params: { id: string } }>, reply) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        reply.code(400);
        return { error: 'ID inválido' };
      }
      const deleted = deleteCustomEvent(id);
      if (!deleted) {
        reply.code(404);
        return { error: 'Evento não encontrado' };
      }
      return { ok: true, id };
    }
  );
}
