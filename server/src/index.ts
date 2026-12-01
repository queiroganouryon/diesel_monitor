import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { registerApiRoutes } from './routes/api.js';
import { shouldAutoSync, triggerAnpSync } from './services/anpSync.js';
import { ensureIbgeLocalities } from './services/ibge.js';
import { shouldSyncMacro, syncMacroIndicators } from './services/macroSync.js';
import { shouldSyncNews, syncNewsFeeds } from './services/newsIntel.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '127.0.0.1';
const DAILY_INTERVAL_MS = 24 * 60 * 60 * 1000;

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? 'info',
  },
});

await app.register(cors, { origin: true });
await registerApiRoutes(app);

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
    }
  } catch (err) {
    console.error('[SERVER] Erro na inicialização automática:', err);
  }
})();

// Daily background check for fresh official ANP + macro + news data
const timer = setInterval(() => {
  if (shouldAutoSync()) {
    console.log('[SCHEDULER] Verificação diária: atualizando ANP + BCB/Brent + Notícias...');
    void triggerAnpSync({ force: false, months: 24 });
  } else {
    if (shouldSyncMacro()) void syncMacroIndicators().catch(() => {});
    if (shouldSyncNews()) void syncNewsFeeds().catch(() => {});
  }
}, DAILY_INTERVAL_MS);
timer.unref();
