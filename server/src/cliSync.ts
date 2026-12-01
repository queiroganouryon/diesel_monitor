import { triggerAnpSync } from './services/anpSync.js';

const force = process.argv.includes('--force');

console.log('[CLI] Iniciando sincronização oficial ANP (24m) + IBGE + BCB/Brent + Notícias...');
const status = await triggerAnpSync({ force, months: 24 });
console.log('[CLI] Resultado final:', JSON.stringify(status, null, 2));

if (status.phase === 'error') {
  process.exit(1);
}
