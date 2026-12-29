import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  buildLatamExportCsv,
  getLatamCountryDashboard,
  getLatamIntelligence,
  getLatamOverview,
  getLatamStations,
  getLatamTimeSeries,
} from '../services/latamAnalytics.js';
import { getArgentinaFadeeacAnalytics } from '../services/fadeeacAnalytics.js';
import { syncFadeeacAndArgentinaMacro } from '../services/fadeeacSync.js';
import { getLatamMesh, type LatamCountryCode } from '../services/latamGeo.js';
import { syncAllLatamHistories, syncLatamHistory } from '../services/latamHistorySync.js';
import {
  getLatamSyncStatus,
  importArgentinaCsv,
  syncAllLatamCountries,
  syncArgentina,
  syncChile,
  syncMexico,
} from '../services/latamSync.js';
import { getLatamFxSnapshot, syncMacroIndicators } from '../services/macroSync.js';
import { syncNewsFeeds } from '../services/newsIntel.js';

function parseLatamCountry(raw?: string): LatamCountryCode | null {
  const up = (raw ?? '').toUpperCase();
  if (up === 'MX' || up === 'CL' || up === 'AR') return up;
  return null;
}

function parseOptionalFloat(v?: string): number | undefined {
  if (v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

interface LatamQuery {
  product?: string;
  brand?: string;
  admin1Code?: string;
  search?: string;
  sortBy?: string;
  limit?: string;
  offset?: string;
  horizon?: string;
  fxTarget?: string;
  brentTarget?: string;
  shockPct?: string;
  ignoreCushion?: string;
  ipcTargetMom?: string;
  horizonMonths?: string;
}

export async function registerLatamRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/latam/fx', async () => {
    return getLatamFxSnapshot();
  });

  app.get('/api/latam/overview', async (req: FastifyRequest<{ Querystring: { horizon?: string } }>) => {
    const hRaw = Number(req.query.horizon);
    const horizon = hRaw === 4 || hRaw === 12 ? hRaw : 8;
    return getLatamOverview(horizon);
  });

  app.get('/api/latam/status', async () => {
    return {
      MX: getLatamSyncStatus('MX'),
      CL: getLatamSyncStatus('CL'),
      AR: getLatamSyncStatus('AR'),
    };
  });

  app.post('/api/latam/sync', async () => {
    await syncMacroIndicators().catch(() => {});
    const [countries] = await Promise.all([
      syncAllLatamCountries(),
      syncNewsFeeds().catch(() => {}),
    ]);
    void syncAllLatamHistories(false).catch((e) => console.warn('[LATAM HIST] Erro:', e));
    return { ok: true, countries };
  });

  app.post(
    '/api/latam/:country/sync',
    async (req: FastifyRequest<{ Params: { country: string } }>, reply) => {
      const country = parseLatamCountry(req.params.country);
      if (!country) {
        reply.code(400);
        return { error: 'País inválido. Use MX, CL ou AR.' };
      }
      await syncMacroIndicators().catch(() => {});
      const status =
        country === 'MX'
          ? await syncMexico()
          : country === 'CL'
            ? await syncChile()
            : await syncArgentina();
      const history = await syncLatamHistory(country, false).catch(() => null);
      await syncNewsFeeds().catch(() => {});
      return { ok: true, status, history };
    }
  );

  app.post(
    '/api/latam/:country/sync-history',
    async (
      req: FastifyRequest<{ Params: { country: string }; Querystring: { force?: string } }>,
      reply
    ) => {
      const country = parseLatamCountry(req.params.country);
      if (!country) {
        reply.code(400);
        return { error: 'País inválido. Use MX, CL ou AR.' };
      }
      const force = req.query.force === '1' || req.query.force === 'true';
      const result = await syncLatamHistory(country, force);
      return { ok: true, ...result };
    }
  );

  // Manual official CSV import for Argentina Res. 314/2016 when datos.energia.gob.ar is down
  app.post(
    '/api/latam/AR/import-csv',
    async (req: FastifyRequest<{ Body: { csvText?: string } }>, reply) => {
      const csvText = req.body?.csvText;
      if (!csvText || typeof csvText !== 'string' || csvText.trim().length < 20) {
        reply.code(400);
        return { error: 'Envie o conteúdo do arquivo CSV oficial da Res. 314/2016.' };
      }
      try {
        const res = await importArgentinaCsv(csvText, 'CSV Oficial Res. 314/2016 (Importado)');
        return { ok: true, ...res };
      } catch (err) {
        reply.code(400);
        return { error: err instanceof Error ? err.message : 'Erro ao processar CSV argentino' };
      }
    }
  );

  app.get(
    '/api/latam/:country/mesh',
    async (req: FastifyRequest<{ Params: { country: string } }>, reply) => {
      const country = parseLatamCountry(req.params.country);
      if (!country) {
        reply.code(400);
        return { error: 'País inválido' };
      }
      const mesh = await getLatamMesh(country);
      reply.header('Cache-Control', 'public, max-age=86400');
      return mesh;
    }
  );

  app.get(
    '/api/latam/:country/dashboard',
    async (
      req: FastifyRequest<{ Params: { country: string }; Querystring: LatamQuery }>,
      reply
    ) => {
      const country = parseLatamCountry(req.params.country);
      if (!country) {
        reply.code(400);
        return { error: 'País inválido' };
      }
      return getLatamCountryDashboard(country, {
        product: req.query.product || 'ALL',
        brand: req.query.brand || 'ALL',
        admin1Code: req.query.admin1Code || undefined,
      });
    }
  );

  app.get(
    '/api/latam/:country/stations',
    async (
      req: FastifyRequest<{ Params: { country: string }; Querystring: LatamQuery }>,
      reply
    ) => {
      const country = parseLatamCountry(req.params.country);
      if (!country) {
        reply.code(400);
        return { error: 'País inválido' };
      }
      const sortBy =
        req.query.sortBy === 'price_desc' || req.query.sortBy === 'name_asc'
          ? req.query.sortBy
          : 'price_asc';
      return getLatamStations(country, {
        product: req.query.product || 'ALL',
        brand: req.query.brand || 'ALL',
        admin1Code: req.query.admin1Code || undefined,
        search: req.query.search,
        sortBy,
        limit: Number(req.query.limit ?? 25) || 25,
        offset: Number(req.query.offset ?? 0) || 0,
      });
    }
  );

  app.get(
    '/api/latam/:country/timeseries',
    async (
      req: FastifyRequest<{
        Params: { country: string };
        Querystring: { admin1Code?: string; granularity?: string };
      }>,
      reply
    ) => {
      const country = parseLatamCountry(req.params.country);
      if (!country) {
        reply.code(400);
        return { error: 'País inválido' };
      }
      const granularity = req.query.granularity === 'month' ? 'month' : 'week';
      return getLatamTimeSeries(country, {
        admin1Code: req.query.admin1Code || undefined,
        granularity,
      });
    }
  );

  app.get(
    '/api/latam/AR/fadeeac',
    async (req: FastifyRequest<{ Querystring: LatamQuery }>) => {
      const hRaw = Number(req.query.horizonMonths);
      return getArgentinaFadeeacAnalytics({
        horizonMonths: hRaw === 6 ? 6 : 3,
        ipcTargetMom: parseOptionalFloat(req.query.ipcTargetMom),
        fxTarget: parseOptionalFloat(req.query.fxTarget),
        shockPct: parseOptionalFloat(req.query.shockPct),
      });
    }
  );

  app.post(
    '/api/latam/AR/sync-fadeeac',
    async (req: FastifyRequest<{ Querystring: { force?: string } }>) => {
      const force = req.query.force === '1' || req.query.force === 'true';
      const result = await syncFadeeacAndArgentinaMacro(force);
      return { ok: true, ...result };
    }
  );

  app.get(
    '/api/latam/:country/intelligence',
    async (
      req: FastifyRequest<{ Params: { country: string }; Querystring: LatamQuery }>,
      reply
    ) => {
      const country = parseLatamCountry(req.params.country);
      if (!country) {
        reply.code(400);
        return { error: 'País inválido' };
      }
      const hRaw = Number(req.query.horizon);
      const horizon = hRaw === 4 || hRaw === 12 ? hRaw : 8;
      const ignoreCushion = req.query.ignoreCushion === '1' || req.query.ignoreCushion === 'true';
      return getLatamIntelligence(country, {
        admin1Code: req.query.admin1Code || undefined,
        horizon,
        fxTarget: parseOptionalFloat(req.query.fxTarget),
        brentTarget: parseOptionalFloat(req.query.brentTarget),
        shockPct: parseOptionalFloat(req.query.shockPct),
        ignoreCushion,
      });
    }
  );

  app.get(
    '/api/latam/:country/export',
    async (
      req: FastifyRequest<{ Params: { country: string }; Querystring: LatamQuery }>,
      reply
    ) => {
      const country = parseLatamCountry(req.params.country);
      if (!country) {
        reply.code(400);
        return { error: 'País inválido' };
      }
      const { filename, content } = buildLatamExportCsv(country, {
        product: req.query.product || 'ALL',
        brand: req.query.brand || 'ALL',
        admin1Code: req.query.admin1Code || undefined,
      });
      reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', `attachment; filename="${filename}"`)
        .send(content);
    }
  );
}
