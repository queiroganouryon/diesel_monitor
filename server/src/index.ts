import fs from 'node:fs';
import path from 'node:path';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';

// Trust OS root CAs (e.g. Windows corporate/system store) alongside Node's bundled Mozilla CAs
if (
  typeof (tls as unknown as { getCACertificates?: unknown }).getCACertificates === 'function' &&
  typeof (tls as unknown as { setDefaultCACertificates?: unknown }).setDefaultCACertificates === 'function'
) {
  try {
    const tlsExt = tls as unknown as {
      getCACertificates: (type: 'default' | 'system') => string[];
      setDefaultCACertificates: (certs: string[]) => void;
    };
    const merged = [...tlsExt.getCACertificates('default'), ...tlsExt.getCACertificates('system')];
    if (merged.length > 0) {
      tlsExt.setDefaultCACertificates(merged);
    }
  } catch {
    // ignore on runtimes without system CA store
  }
}
import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { registerApiRoutes } from './routes/api.js';
import { registerLatamRoutes } from './routes/latam.js';
import { shouldAutoSync, triggerAnpSync } from './services/anpSync.js';
import { ensureIbgeLocalities } from './services/ibge.js';
import { shouldSyncFadeeac, syncFadeeacAndArgentinaMacro } from './services/fadeeacSync.js';
import { shouldSyncLatam, syncAllLatamCountries } from './services/latamSync.js';
import { shouldSyncLatamHistory, syncAllLatamHistories } from './services/latamHistorySync.js';
import { shouldSyncMacro, syncMacroIndicators } from './services/macroSync.js';
import { shouldSyncNews, syncNewsFeeds } from './services/newsIntel.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '127.0.0.1';
const DAILY_INTERVAL_MS = 24 * 60 * 60 * 1000;

const app = Fastify({
  bodyLimit: 25 * 1024 * 1024, // Support official Argentina Res. 314/2016 CSV upload if needed
  logger: {
    level: process.env.LOG_LEVEL ?? 'info',
  },
});

await app.register(cors, { origin: true });
await registerApiRoutes(app);
await registerLatamRoutes(app);

// Serve production frontend build if present
const clientDist = path.resolve(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  await app.register(fastifyStatic, {
    root: clientDist,
    prefix: '/',
  });
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) {
      reply.code(404).send({ error: 'Rota não encontrada' });
      return;
    }
    return reply.sendFile('index.html');
  });
}

await app.listen({ port: PORT, host: HOST });
console.log(`[SERVER] Monitor Diesel Brasil API rodando em http://${HOST}:${PORT}`);

// Ensure IBGE localities and run initial auto-sync without blocking server startup
void (async () => {
  try {
    await ensureIbgeLocalities();
    if (shouldAutoSync()) {
      console.log('[SERVER] Banco vazio ou desatualizado (>24h). Iniciando sincronização automática ANP (24m) + Macro + Notícias...');
      await triggerAnpSync({ force: false, months: 24 });
    } else {
      if (shouldSyncMacro()) {
        console.log('[SERVER] Atualizando indicadores macro (BCB + Brent)...');
        await syncMacroIndicators().catch((e) => console.warn('[MACRO] Erro:', e));
      }
      if (shouldSyncNews()) {
        console.log('[SERVER] Atualizando radar de notícias...');
        await syncNewsFeeds().catch((e) => console.warn('[NEWS] Erro:', e));
      }
      if (shouldSyncLatam()) {
        console.log('[SERVER] Sincronizando países LATAM (México, Chile, Argentina)...');
        await syncAllLatamCountries().catch((e) => console.warn('[LATAM] Erro:', e));
      }
      if (shouldSyncLatamHistory()) {
        console.log('[SERVER] Sincronizando séries históricas oficiais LATAM (Chile CNE + México CNE)...');
        void syncAllLatamHistories().catch((e) => console.warn('[LATAM HIST] Erro:', e));
      }
      if (shouldSyncFadeeac()) {
        console.log('[SERVER] Sincronizando Índice FADEEAC + IPC INDEC (Argentina)...');
        void syncFadeeacAndArgentinaMacro().catch((e) => console.warn('[FADEEAC] Erro:', e));
      }
    }
  } catch (err) {
    console.error('[SERVER] Erro na inicialização automática:', err);
  }
})();

// Daily background check for fresh official ANP + LATAM + macro + news data
const timer = setInterval(() => {
  if (shouldAutoSync()) {
    console.log('[SCHEDULER] Verificação diária: atualizando ANP + BCB/Brent + Notícias + LATAM...');
    void triggerAnpSync({ force: false, months: 24 });
    void syncAllLatamCountries().catch(() => {});
  } else {
    if (shouldSyncMacro()) void syncMacroIndicators().catch(() => {});
    if (shouldSyncNews()) void syncNewsFeeds().catch(() => {});
    if (shouldSyncLatam()) void syncAllLatamCountries().catch(() => {});
  }
}, DAILY_INTERVAL_MS);
timer.unref();
