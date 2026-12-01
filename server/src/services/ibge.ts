import fs from 'node:fs';
import path from 'node:path';
import { db, MESH_CACHE_DIR } from '../db.js';

const USER_AGENT = 'MonitorDieselBrasil/1.0 (+https://servicodados.ibge.gov.br)';

export interface MunicipalityRecord {
  id: number;
  nome: string;
  nome_norm: string;
  state_id: number;
  state_sigla: string;
  region_id: number;
}

export interface StateRecord {
  id: number;
  sigla: string;
  nome: string;
  region_id: number;
}

export function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/['’`´\-./]/g, ' ')
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Known spelling differences between ANP datasets and IBGE official municipality names
const ANP_TO_IBGE_ALIASES: Record<string, string> = {
  'RS:SANTANA DO LIVRAMENTO': 'SANT ANA DO LIVRAMENTO',
  'SP:MOJI MIRIM': 'MOGI MIRIM',
  'SP:MOJI GUACU': 'MOGI GUACU',
  'SP:EMBU': 'EMBU DAS ARTES',
  'SP:SAO LUIZ DO PARAITINGA': 'SAO LUIS DO PARAITINGA',
  'SP:BIRITIBA MIRIM': 'BIRITIBA MIRIM',
  'SP:FLORINIA': 'FLORINEA',
  'RJ:PARATI': 'PARATY',
  'RJ:TRAJANO DE MORAIS': 'TRAJANO DE MORAES',
  'MG:DONA EUSEBIA': 'DONA EUZEBIA',
  'MG:SAO TOME DAS LETRAS': 'SAO THOME DAS LETRAS',
  'MG:BRASOPOLIS': 'BRAZOPOLIS',
  'MG:PASSA VINTE': 'PASSA VINTE',
  'CE:ITAPAGE': 'ITAPAJE',
  'MT:POXOREO': 'POXOREU',
  'PA:SANTA ISABEL DO PARA': 'SANTA IZABEL DO PARA',
  'PA:ELDORADO DOS CARAJAS': 'ELDORADO DO CARAJAS',
  'RN:ASSU': 'ACU',
  'RN:AUGUSTO SEVERO': 'CAMPO GRANDE',
  'RN:JANUARIO CICCO': 'BOA SAUDE',
  'TO:FORTALEZA DO TABOCAO': 'TABOCAO',
  'PB:SERIDO': 'SAO VICENTE DO SERIDO',
  'PB:CAMPO DE SANTANA': 'TACIMA',
  'PB:SANTAREM': 'JOCA CLAUDINO',
  'BA:MUQUEM DE SAO FRANCISCO': 'MUQUEM DO SAO FRANCISCO',
  'SC:PICARRAS': 'BALNEARIO PICARRAS',
  'SC:SAO CRISTOVAO DO SUL': 'SAO CRISTOVAO DO SUL',
  'PR:VILA ALTA': 'ALTO PARAISO',
  'PR:BELA VISTA DO CAROBA': 'BELA VISTA DA CAROBA',
  'GO:SAO LUIZ DO NORTE': 'SAO LUIZ DO NORTE',
  'PE:BELEM DE SAO FRANCISCO': 'BELEM DO SAO FRANCISCO',
  'PE:IGUARACI': 'IGUARACY',
  'MA:PINDARE MIRIM': 'PINDARE MIRIM',
  'SE:GRACHO CARDOSO': 'GRACCHO CARDOSO',
};

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 99;
  const m = a.length;
  const n = b.length;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    let minRow = curr[0];
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < minRow) minRow = curr[j];
    }
    if (minRow > 2) return 99;
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

interface IbgeRegiaoApi {
  id: number;
  sigla: string;
  nome: string;
}

interface IbgeEstadoApi {
  id: number;
  sigla: string;
  nome: string;
  regiao: IbgeRegiaoApi;
}

interface IbgeMunicipioApi {
  id: number;
  nome: string;
  microrregiao?: {
    mesorregiao?: {
      UF?: {
        id: number;
        sigla: string;
        regiao?: { id: number };
      };
    };
  };
  'regiao-imediata'?: {
    'regiao-intermediaria'?: {
      UF?: {
        id: number;
        sigla: string;
        regiao?: { id: number };
      };
    };
  };
}

export async function ensureIbgeLocalities(): Promise<void> {
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM municipalities').get() as { cnt: number };
  if (Number(countRow.cnt) >= 5500) {
    return;
  }

  console.log('[IBGE] Baixando localidades oficiais (Regiões, Estados e Municípios)...');

  const [regRes, estRes, munRes] = await Promise.all([
    fetch('https://servicodados.ibge.gov.br/api/v1/localidades/regioes', { headers: { 'User-Agent': USER_AGENT } }),
    fetch('https://servicodados.ibge.gov.br/api/v1/localidades/estados', { headers: { 'User-Agent': USER_AGENT } }),
    fetch('https://servicodados.ibge.gov.br/api/v1/localidades/municipios', { headers: { 'User-Agent': USER_AGENT } }),
  ]);

  if (!regRes.ok || !estRes.ok || !munRes.ok) {
    throw new Error(`Falha ao consultar API de Localidades do IBGE (${regRes.status}/${estRes.status}/${munRes.status})`);
  }

  const regions = (await regRes.json()) as IbgeRegiaoApi[];
  const states = (await estRes.json()) as IbgeEstadoApi[];
  const municipalities = (await munRes.json()) as IbgeMunicipioApi[];

  const stateById = new Map<number, { sigla: string; regionId: number }>();
  for (const s of states) {
    stateById.set(s.id, { sigla: s.sigla.toUpperCase(), regionId: s.regiao.id });
  }

  const insertReg = db.prepare(
    'INSERT INTO regions (id, sigla, nome) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET sigla = excluded.sigla, nome = excluded.nome'
  );
  const insertState = db.prepare(
    'INSERT INTO states (id, sigla, nome, region_id) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET sigla = excluded.sigla, nome = excluded.nome, region_id = excluded.region_id'
  );
  const insertMun = db.prepare(
    `INSERT INTO municipalities (id, nome, nome_norm, state_id, state_sigla, region_id)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET nome = excluded.nome, nome_norm = excluded.nome_norm, state_id = excluded.state_id, state_sigla = excluded.state_sigla, region_id = excluded.region_id`
  );

  db.exec('BEGIN');
  try {
    for (const r of regions) {
      insertReg.run(r.id, r.sigla.toUpperCase(), r.nome);
    }
    for (const s of states) {
      insertState.run(s.id, s.sigla.toUpperCase(), s.nome, s.regiao.id);
    }
    for (const m of municipalities) {
      const ufObj = m.microrregiao?.mesorregiao?.UF ?? m['regiao-imediata']?.['regiao-intermediaria']?.UF;
      const stateId = ufObj?.id ?? Number(String(m.id).slice(0, 2));
      const st = stateById.get(stateId);
      if (!st) continue;
      insertMun.run(m.id, m.nome, normalizeName(m.nome), stateId, st.sigla, st.regionId);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  console.log(`[IBGE] Localidades carregadas: ${regions.length} regiões, ${states.length} estados, ${municipalities.length} municípios.`);
}

export interface LocalityResolver {
  getStateBySigla: (sigla: string) => StateRecord | undefined;
  resolveMunicipality: (stateSigla: string, rawName: string) => MunicipalityRecord | null;
}

export function buildLocalityResolver(): LocalityResolver {
  const states = db.prepare('SELECT id, sigla, nome, region_id FROM states').all() as unknown as StateRecord[];
  const stateMap = new Map<string, StateRecord>();
  for (const s of states) {
    stateMap.set(s.sigla.toUpperCase(), s);
  }

  const municipalities = db
    .prepare('SELECT id, nome, nome_norm, state_id, state_sigla, region_id FROM municipalities')
    .all() as unknown as MunicipalityRecord[];

  const byState = new Map<string, Map<string, MunicipalityRecord>>();
  const compactByState = new Map<string, Map<string, MunicipalityRecord>>();
  const listByState = new Map<string, MunicipalityRecord[]>();

  for (const m of municipalities) {
    const uf = m.state_sigla.toUpperCase();
    if (!byState.has(uf)) {
      byState.set(uf, new Map());
      compactByState.set(uf, new Map());
      listByState.set(uf, []);
    }
    byState.get(uf)!.set(m.nome_norm, m);
    compactByState.get(uf)!.set(m.nome_norm.replace(/\s+/g, ''), m);
    listByState.get(uf)!.push(m);
  }

  const cache = new Map<string, MunicipalityRecord | null>();

  return {
    getStateBySigla(sigla: string) {
      return stateMap.get(sigla.toUpperCase());
    },
    resolveMunicipality(stateSigla: string, rawName: string): MunicipalityRecord | null {
      const uf = stateSigla.toUpperCase();
      const cacheKey = `${uf}:${rawName}`;
      if (cache.has(cacheKey)) {
        return cache.get(cacheKey)!;
      }

      const norm = normalizeName(rawName);
      const stateMuns = byState.get(uf);
      if (!stateMuns) {
        cache.set(cacheKey, null);
        return null;
      }

      // 1. Exact normalized match
      let found = stateMuns.get(norm);

      // 2. Alias lookup
      if (!found) {
        const aliasTarget = ANP_TO_IBGE_ALIASES[`${uf}:${norm}`];
        if (aliasTarget) {
          found = stateMuns.get(aliasTarget);
        }
      }

      // 3. Space-insensitive match (e.g. "SANTANA" vs "SANT ANA", "D OESTE" vs "DOESTE")
      if (!found) {
        found = compactByState.get(uf)?.get(norm.replace(/\s+/g, ''));
      }

      // 4. Fuzzy match (Levenshtein <= 2 within same UF)
      if (!found && norm.length >= 4) {
        const candidates = listByState.get(uf) ?? [];
        let bestDist = 3;
        let bestMatch: MunicipalityRecord | undefined;
        for (const c of candidates) {
          const dist = levenshtein(norm, c.nome_norm);
          if (dist < bestDist) {
            bestDist = dist;
            bestMatch = c;
            if (dist === 1) break;
          }
        }
        found = bestMatch;
      }

      const result = found ?? null;
      cache.set(cacheKey, result);
      return result;
    },
  };
}

const inFlightMeshes = new Map<string, Promise<unknown>>();

export async function getIbgeMesh(
  level: 'regions' | 'states' | 'state',
  stateId?: number
): Promise<unknown> {
  let cacheName: string;
  let ibgeUrl: string;
  let fallbackUrl: string;

  if (level === 'regions') {
    cacheName = 'regions.topo.json';
    ibgeUrl =
      'https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?intrarregiao=regiao&formato=application/json&qualidade=intermediaria';
    fallbackUrl =
      'https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?intrarregiao=regiao&formato=application/json&qualidade=minima';
  } else if (level === 'states') {
    cacheName = 'states.topo.json';
    ibgeUrl =
      'https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?intrarregiao=UF&formato=application/json&qualidade=intermediaria';
    fallbackUrl =
      'https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?intrarregiao=UF&formato=application/json&qualidade=minima';
  } else {
    if (!stateId || !Number.isInteger(stateId)) {
      throw new Error('Código de estado IBGE inválido');
    }
    cacheName = `state-${stateId}.topo.json`;
    // Use minima/intermediaria balanced quality so large states like MG (853 muns) render fast and crisp
    ibgeUrl = `https://servicodados.ibge.gov.br/api/v3/malhas/estados/${stateId}?intrarregiao=municipio&formato=application/json&qualidade=intermediaria`;
    fallbackUrl = `https://servicodados.ibge.gov.br/api/v3/malhas/estados/${stateId}?intrarregiao=municipio&formato=application/json&qualidade=minima`;
  }

  const filePath = path.join(MESH_CACHE_DIR, cacheName);
  if (fs.existsSync(filePath)) {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  }

  if (inFlightMeshes.has(cacheName)) {
    return inFlightMeshes.get(cacheName)!;
  }

  const promise = (async () => {
    try {
      let res = await fetch(ibgeUrl, { headers: { 'User-Agent': USER_AGENT } });
      if (!res.ok) {
        res = await fetch(fallbackUrl, { headers: { 'User-Agent': USER_AGENT } });
      }
      if (!res.ok) {
        throw new Error(`Erro ao baixar malha IBGE (${res.status}) para ${cacheName}`);
      }
      const text = await res.text();
      const parsed = JSON.parse(text);
      const tmpPath = `${filePath}.tmp`;
      fs.writeFileSync(tmpPath, text, 'utf8');
      fs.renameSync(tmpPath, filePath);
      return parsed;
    } finally {
      inFlightMeshes.delete(cacheName);
    }
  })();

  inFlightMeshes.set(cacheName, promise);
  return promise;
}
