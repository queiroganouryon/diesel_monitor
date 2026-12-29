import { db, getMeta, setMeta } from '../db.js';
import { normalizeName } from './ibge.js';

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/rss+xml,application/xml,text/xml,*/*',
};

export type NewsDriverKey =
  | 'petrobras'
  | 'brent'
  | 'dolar'
  | 'impostos'
  | 'biodiesel'
  | 'logistica';

export type NewsSentiment = 'alta' | 'queda' | 'neutro';

export const DRIVER_META: Record<
  NewsDriverKey,
  { key: NewsDriverKey; label: string; shortLabel: string; description: string }
> = {
  petrobras: {
    key: 'petrobras',
    label: 'Petrobras & Refinarias',
    shortLabel: 'Petrobras',
    description: 'Reajustes na refinaria, política de preços, paridade (PPI) e distribuidoras',
  },
  brent: {
    key: 'brent',
    label: 'Petróleo Brent & OPEP',
    shortLabel: 'Brent / OPEP',
    description: 'Cotação internacional do barril, cortes da OPEP+ e tensões geopolíticas',
  },
  dolar: {
    key: 'dolar',
    label: 'Dólar & Câmbio',
    shortLabel: 'Câmbio',
    description: 'Oscilações do dólar PTAX, política monetária (Selic/Fed) e custo de importação',
  },
  impostos: {
    key: 'impostos',
    label: 'Impostos & ICMS',
    shortLabel: 'ICMS / Tributos',
    description: 'Alíquotas estaduais de ICMS (ad rem), PIS/Cofins, Cide e decisões do Confaz',
  },
  biodiesel: {
    key: 'biodiesel',
    label: 'Biodiesel & Mistura',
    shortLabel: 'Biodiesel',
    description: 'Percentual obrigatório de mistura (B14/B15/B16), preço da soja e leilões',
  },
  logistica: {
    key: 'logistica',
    label: 'Logística, Safra & Demanda',
    shortLabel: 'Logística / Safra',
    description: 'Escoamento de safra, demanda de frete rodoviário, estoques e movimentações do setor',
  },
};

const RSS_FEEDS: { name: string; country: 'BR' | 'MX' | 'CL' | 'AR'; url: string; filterRelevant: boolean }[] = [
  {
    name: 'Agência Brasil',
    country: 'BR',
    url: 'https://agenciabrasil.ebc.com.br/rss/economia/feed.xml',
    filterRelevant: true,
  },
  {
    name: 'Google News',
    country: 'BR',
    url: 'https://news.google.com/rss/search?q=%22pre%C3%A7o+do+diesel%22+OR+%22diesel+S10%22+OR+%22reajuste+diesel%22&hl=pt-BR&gl=BR&ceid=BR:pt-419',
    filterRelevant: false,
  },
  {
    name: 'Google News',
    country: 'BR',
    url: 'https://news.google.com/rss/search?q=petrobras+diesel+OR+refinaria+diesel&hl=pt-BR&gl=BR&ceid=BR:pt-419',
    filterRelevant: false,
  },
  {
    name: 'Google News',
    country: 'BR',
    url: 'https://news.google.com/rss/search?q=%22petr%C3%B3leo+brent%22+OR+OPEP+combust%C3%ADveis+brasil&hl=pt-BR&gl=BR&ceid=BR:pt-419',
    filterRelevant: false,
  },
  {
    name: 'Google News',
    country: 'BR',
    url: 'https://news.google.com/rss/search?q=ICMS+combust%C3%ADveis+OR+ICMS+diesel+OR+biodiesel+mistura&hl=pt-BR&gl=BR&ceid=BR:pt-419',
    filterRelevant: false,
  },
  {
    name: 'Google News',
    country: 'BR',
    url: 'https://news.google.com/rss/search?q=ANP+combust%C3%ADveis+diesel+pre%C3%A7o+m%C3%A9dio&hl=pt-BR&gl=BR&ceid=BR:pt-419',
    filterRelevant: false,
  },
  // México (es-MX)
  {
    name: 'Google News MX',
    country: 'MX',
    url: 'https://news.google.com/rss/search?q=precio+diesel+mexico+OR+pemex+diesel+OR+IEPS+diesel&hl=es-419&gl=MX&ceid=MX:es-419',
    filterRelevant: false,
  },
  {
    name: 'Google News MX',
    country: 'MX',
    url: 'https://news.google.com/rss/search?q=CRE+combustibles+mexico+OR+gasolineras+diesel+mexico&hl=es-419&gl=MX&ceid=MX:es-419',
    filterRelevant: false,
  },
  // Chile (es-CL)
  {
    name: 'Google News CL',
    country: 'CL',
    url: 'https://news.google.com/rss/search?q=ENAP+diesel+chile+OR+precio+petroleo+diesel+chile+OR+MEPCO&hl=es-419&gl=CL&ceid=CL:es-419',
    filterRelevant: false,
  },
  {
    name: 'Google News CL',
    country: 'CL',
    url: 'https://news.google.com/rss/search?q=bencina+en+linea+CNE+OR+combustibles+ENAP+chile&hl=es-419&gl=CL&ceid=CL:es-419',
    filterRelevant: false,
  },
  // Argentina (es-AR)
  {
    name: 'Google News AR',
    country: 'AR',
    url: 'https://news.google.com/rss/search?q=YPF+gasoil+OR+precio+gasoil+argentina+OR+surtidor+combustibles+argentina&hl=es-419&gl=AR&ceid=AR:es-419',
    filterRelevant: false,
  },
  {
    name: 'Google News AR',
    country: 'AR',
    url: 'https://news.google.com/rss/search?q=aumento+combustibles+argentina+OR+impuesto+combustibles+gasoil&hl=es-419&gl=AR&ceid=AR:es-419',
    filterRelevant: false,
  },
];

const DRIVER_KEYWORDS: Record<NewsDriverKey, string[]> = {
  petrobras: [
    'PETROBRAS', 'REFINARIA', 'REFINARIAS', 'REFINERIA', 'REAJUSTE', 'PARIDADE', 'PPI', 'ACELEN',
    'MATARIPE', 'DISTRIBUIDORA', 'BOMBA', 'POSTOS', 'ANP', 'COMBUSTIVEIS', 'COMBUSTIBLES',
    'PEMEX', 'ENAP', 'YPF', 'COPEC', 'AXION', 'SHELL', 'SURTIDOR', 'GASOLINERA', 'CRE', 'CNE',
  ],
  brent: [
    'BRENT', 'OPEP', 'BARRIL', 'PETROLEO', 'WTI', 'ORIENTE MEDIO', 'GEOPOLITIC',
    'CONFLITO', 'CONFLICTO', 'GUERRA', 'OFERTA MUNDIAL', 'ESTOQUES DE PETROLEO', 'CRUDE',
  ],
  dolar: [
    'DOLAR', 'CAMBIO', 'PTAX', 'SELIC', 'BANCO CENTRAL', 'MOEDA', 'JUROS', 'FED',
    'INFLACAO', 'INFLACION', 'IPCA', 'PESO MEXICANO', 'PESO CHILENO', 'PESO ARGENTINO', 'BANXICO', 'BCRA',
  ],
  impostos: [
    'ICMS', 'IMPOSTO', 'IMPUESTO', 'TRIBUTO', 'ALIQUOTA', 'CONFAZ', 'PIS', 'COFINS', 'CIDE',
    'AD REM', 'ONERACAO', 'DESONERACAO', 'FISCAL', 'SUBSIDIO', 'IEPS', 'MEPCO', 'HACIENDA',
  ],
  biodiesel: [
    'BIODIESEL', 'B14', 'B15', 'B16', 'B13', 'MISTURA OBRIGATORIA', 'BIOCOMBUSTIVEL', 'BIOCOMBUSTIBLE',
    'SOJA', 'CNPE', 'DIESEL VERDE', 'HVO',
  ],
  logistica: [
    'FRETE', 'FLETE', 'SAFRA', 'COSECHA', 'CAMINHONEIRO', 'CAMIONERO', 'RODOVIA', 'TRANSPORTE',
    'DEMANDA', 'COLHEITA', 'ESCOAMENTO', 'FROTA', 'GREVE', 'PARALISACAO', 'PARO', 'LOGISTICA',
  ],
};

const UP_WORDS = [
  'SOBE', 'SUBIU', 'SUBE', 'SUBIO', 'ALTA', 'ALZA', 'AUMENTO', 'AUMENTA', 'ENCARECE', 'DISPARA', 'DISPAROU',
  'PRESSIONA', 'PRESIONA', 'RECORDE', 'RECORD', 'AVANCA', 'AVANZA', 'ELEVACAO', 'MAIS CARO', 'MAS CARO',
  'ACELERA', 'REAJUSTE', 'CORTE DE PRODUCAO', 'TENSAO', 'TENSION', 'GUERRA', 'ESCALADA', 'IMPULSIONA',
  'VALORIZA', 'ACIMA', 'MAXIMA', 'CRESCIMENTO', 'SALTA', 'RETOMA ALTA', 'FORTE ALTA',
];

const DOWN_WORDS = [
  'CAI', 'CAIU', 'CAE', 'CAYO', 'QUEDA', 'CAIDA', 'REDUCAO', 'REDUCCION', 'REDUZ', 'REDUCE', 'BARATEIA',
  'RECUA', 'RETROCEDE', 'DESABA', 'ALIVIO', 'CORTA PRECO', 'BAIXA', 'BAJA', 'BAJO', 'DESACELERA',
  'MAIS BARATO', 'MAS BARATO', 'DESVALORIZA', 'MENOR NIVEL', 'MINIMA', 'RETRAI', 'REDUZIU', 'DESCONTO',
  'DERRUBA', 'DESPENCA', 'RECUO',
];

const CORE_FUEL_TERMS = [
  'DIESEL', 'COMBUSTIV', 'PETROBRAS', 'PETROLEO', 'BRENT', 'OPEP', 'ANP',
  'BIODIESEL', 'ICMS', 'GASOLINA', 'REFINARIA', 'FRETE', 'DOLAR', 'IPCA',
];

function decodeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = re.exec(block);
  return m ? decodeXmlEntities(m[1]) : '';
}

interface ParsedNewsItem {
  title: string;
  source: string;
  url: string;
  publishedAt: string; // YYYY-MM-DD
}

function parseRssXml(xml: string, defaultSource: string): ParsedNewsItem[] {
  const items: ParsedNewsItem[] = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;

  while ((m = itemRegex.exec(xml)) !== null) {
    const block = m[1];
    let title = extractTag(block, 'title');
    const link = extractTag(block, 'link');
    const pubRaw = extractTag(block, 'pubDate');
    const xmlSource = extractTag(block, 'source');

    if (!title || !link) continue;

    // Google News titles often end with " - SourceName"; split cleanly
    let source = xmlSource || defaultSource;
    if (!xmlSource && defaultSource === 'Google News') {
      const idx = title.lastIndexOf(' - ');
      if (idx > 20) {
        source = title.slice(idx + 3).trim();
        title = title.slice(0, idx).trim();
      }
    } else if (xmlSource && title.endsWith(` - ${xmlSource}`)) {
      title = title.slice(0, -(` - ${xmlSource}`.length)).trim();
    }

    const parsedDate = pubRaw ? new Date(pubRaw) : new Date();
    const validDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
    const publishedAt = `${validDate.getUTCFullYear()}-${String(validDate.getUTCMonth() + 1).padStart(2, '0')}-${String(validDate.getUTCDate()).padStart(2, '0')}`;

    items.push({ title, source, url: link, publishedAt });
  }

  return items;
}

export function classifyNewsTitle(title: string): {
  driver: NewsDriverKey;
  sentiment: NewsSentiment;
  relevance: number;
  isFuelRelated: boolean;
} {
  const norm = normalizeName(title);
  const isFuelRelated = CORE_FUEL_TERMS.some((term) => norm.includes(term));

  // Score each driver
  const scores: Record<NewsDriverKey, number> = {
    petrobras: 0,
    brent: 0,
    dolar: 0,
    impostos: 0,
    biodiesel: 0,
    logistica: 0,
  };

  for (const [key, keywords] of Object.entries(DRIVER_KEYWORDS) as [NewsDriverKey, string[]][]) {
    for (const kw of keywords) {
      if (norm.includes(kw)) {
        scores[key] += kw.length >= 6 ? 2 : 1.3;
      }
    }
  }

  // Slight boost to specific non-generic drivers when mentioned explicitly
  if (scores.biodiesel > 0) scores.biodiesel += 1.5;
  if (scores.impostos > 0) scores.impostos += 1.2;
  if (scores.brent > 0) scores.brent += 1.0;

  let bestDriver: NewsDriverKey = 'petrobras';
  let bestScore = -1;
  for (const [k, sc] of Object.entries(scores) as [NewsDriverKey, number][]) {
    if (sc > bestScore) {
      bestScore = sc;
      bestDriver = k;
    }
  }

  // Sentiment scoring
  let upHits = 0;
  let downHits = 0;
  for (const w of UP_WORDS) if (norm.includes(w)) upHits++;
  for (const w of DOWN_WORDS) if (norm.includes(w)) downHits++;

  let sentiment: NewsSentiment = 'neutro';
  if (upHits > downHits) sentiment = 'alta';
  else if (downHits > upHits) sentiment = 'queda';

  // Relevance 0..100 (prioritize Brazilian fuel market + global oil/FX drivers over unrelated local foreign news)
  let relevance = 40;
  if (norm.includes('DIESEL')) relevance += 26;
  if (norm.includes('PETROBRAS') || norm.includes('ANP') || norm.includes('BRASIL')) relevance += 18;
  if (norm.includes('BRENT') || norm.includes('OPEP') || norm.includes('ICMS') || norm.includes('BIODIESEL')) relevance += 14;
  if (sentiment !== 'neutro') relevance += 8;
  const foreignLocal = ['BOLIVIA', 'PORTUGAL', 'ANGOLA', 'MOCAMBIQUE', 'CHILE', 'PERU', 'COLOMBIA', 'URUGUAI'];
  if (foreignLocal.some((c) => norm.includes(c)) && !norm.includes('BRASIL') && !norm.includes('PETROBRAS')) {
    relevance -= 35;
  }
  relevance = Math.max(10, Math.min(100, relevance));

  return { driver: bestDriver, sentiment, relevance, isFuelRelated };
}

export async function syncNewsFeeds(): Promise<{ fetched: number; inserted: number; errors: string[] }> {
  let fetched = 0;
  let inserted = 0;
  const errors: string[] = [];

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO news_events (
      title, title_norm, source, url, published_at, driver, sentiment, relevance, country, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const nowIso = new Date().toISOString();

  const results = await Promise.allSettled(
    RSS_FEEDS.map(async (feed) => {
      const res = await fetch(feed.url, { headers: HEADERS, signal: AbortSignal.timeout(12000) });
      if (!res.ok) throw new Error(`${feed.name}: HTTP ${res.status}`);
      const xml = await res.text();
      return { feed, items: parseRssXml(xml, feed.name) };
    })
  );

  db.exec('BEGIN');
  try {
    for (const r of results) {
      if (r.status === 'rejected') {
        errors.push(String(r.reason));
        continue;
      }
      const { feed, items } = r.value;
      for (const item of items) {
        const cls = classifyNewsTitle(item.title);
        if (feed.filterRelevant && !cls.isFuelRelated) continue;
        fetched++;
        const titleNorm = normalizeName(item.title).slice(0, 140);
        if (!titleNorm) continue;
        const runRes = stmt.run(
          item.title,
          titleNorm,
          item.source,
          item.url,
          item.publishedAt,
          cls.driver,
          cls.sentiment,
          cls.relevance,
          feed.country,
          nowIso
        );
        if (Number(runRes.changes) > 0) inserted++;
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  setMeta('last_news_sync_at', nowIso);
  console.log(`[NEWS] Sincronizado: ${fetched} relevantes analisadas, ${inserted} novas gravadas.`);
  return { fetched, inserted, errors };
}

export function shouldSyncNews(): boolean {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM news_events').get() as { cnt: number };
  if (Number(row.cnt) < 10) return true;
  const last = getMeta('last_news_sync_at');
  if (!last) return true;
  return Date.now() - new Date(last).getTime() > 6 * 60 * 60 * 1000;
}

export interface CustomEventInput {
  eventDate: string;
  title: string;
  driver: NewsDriverKey;
  sentiment: NewsSentiment;
  notes?: string;
  impactPct?: number | null;
  url?: string | null;
  country?: 'BR' | 'MX' | 'CL' | 'AR';
}

export function createCustomEvent(input: CustomEventInput) {
  const validDriver = (input.driver in DRIVER_META ? input.driver : 'petrobras') as NewsDriverKey;
  const validSent: NewsSentiment =
    input.sentiment === 'alta' || input.sentiment === 'queda' ? input.sentiment : 'neutro';
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(input.eventDate)
    ? input.eventDate
    : new Date().toISOString().slice(0, 10);
  const createdAt = new Date().toISOString();
  const cleanUrl = input.url && /^https?:\/\//i.test(input.url.trim()) ? input.url.trim() : null;
  const country = input.country ?? 'BR';

  const res = db
    .prepare(`
      INSERT INTO custom_events (event_date, title, driver, sentiment, notes, impact_pct, url, country, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      cleanDate,
      input.title.trim().slice(0, 180),
      validDriver,
      validSent,
      (input.notes ?? '').trim().slice(0, 500) || null,
      typeof input.impactPct === 'number' && Number.isFinite(input.impactPct)
        ? Math.round(input.impactPct * 100) / 100
        : null,
      cleanUrl,
      country,
      createdAt
    );

  return db
    .prepare(
      `SELECT id, event_date AS eventDate, title, driver, sentiment, notes, impact_pct AS impactPct, url, country, created_at AS createdAt
       FROM custom_events WHERE id = ?`
    )
    .get(Number(res.lastInsertRowid));
}

export function deleteCustomEvent(id: number): boolean {
  const res = db.prepare('DELETE FROM custom_events WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

function mondayOfIso(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - dow);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function getNewsIntelligence(options: {
  country?: 'BR' | 'MX' | 'CL' | 'AR';
  driver?: string;
  sentiment?: string;
  limit?: number;
  product?: 'S10' | 'S500' | 'ALL';
} = {}) {
  const country = options.country ?? 'BR';
  const limit = Math.min(Math.max(options.limit ?? 40, 1), 120);

  // 1. All recent news for the selected country
  const allNews = db
    .prepare(`
      SELECT id, title, source, url, published_at AS publishedAt, driver, sentiment, relevance
      FROM news_events
      WHERE country = ?
      ORDER BY published_at DESC, relevance DESC
      LIMIT 400
    `)
    .all(country) as {
      id: number;
      title: string;
      source: string;
      url: string;
      publishedAt: string;
      driver: NewsDriverKey;
      sentiment: NewsSentiment;
      relevance: number;
    }[];

  const customEvents = db
    .prepare(`
      SELECT id, event_date AS eventDate, title, driver, sentiment, notes, impact_pct AS impactPct, url, created_at AS createdAt
      FROM custom_events
      WHERE country = ?
      ORDER BY event_date DESC, id DESC
    `)
    .all(country) as {
      id: number;
      eventDate: string;
      title: string;
      driver: NewsDriverKey;
      sentiment: NewsSentiment;
      notes: string | null;
      impactPct: number | null;
      url: string | null;
      createdAt: string;
    }[];

  // Build weekly Brazil diesel average lookup to measure real 2-week price move after news mentions
  const prodClause =
    options.product === 'S10'
      ? "WHERE produto = 'DIESEL S10'"
      : options.product === 'S500'
        ? "WHERE produto = 'DIESEL'"
        : '';

  const dailyPrices = db
    .prepare(`SELECT data_coleta, SUM(valor_venda) AS s, COUNT(*) AS c FROM fuel_prices ${prodClause} GROUP BY data_coleta ORDER BY data_coleta ASC`)
    .all() as { data_coleta: string; s: number; c: number }[];

  const weeklyMap = new Map<string, { s: number; c: number }>();
  for (const r of dailyPrices) {
    const wk = mondayOfIso(r.data_coleta);
    const cur = weeklyMap.get(wk);
    if (!cur) weeklyMap.set(wk, { s: r.s, c: r.c });
    else {
      cur.s += r.s;
      cur.c += r.c;
    }
  }
  const sortedWeeks = [...weeklyMap.keys()].sort();
  const weekPrice = new Map<string, number>();
  for (const w of sortedWeeks) {
    const v = weeklyMap.get(w)!;
    weekPrice.set(w, v.s / v.c);
  }
  const weekIndex = new Map<string, number>(sortedWeeks.map((w, i) => [w, i]));

  // Aggregate driver stats
  const driverStats = new Map<
    NewsDriverKey,
    {
      count: number;
      alta: number;
      queda: number;
      neutro: number;
      observedMoves: number[];
      latestTitle: string | null;
      latestDate: string | null;
    }
  >();

  for (const k of Object.keys(DRIVER_META) as NewsDriverKey[]) {
    driverStats.set(k, {
      count: 0,
      alta: 0,
      queda: 0,
      neutro: 0,
      observedMoves: [],
      latestTitle: null,
      latestDate: null,
    });
  }

  for (const n of allNews) {
    const bucket = driverStats.get(n.driver) ?? driverStats.get('petrobras')!;
    bucket.count++;
    bucket[n.sentiment]++;
    if (!bucket.latestTitle) {
      bucket.latestTitle = n.title;
      bucket.latestDate = n.publishedAt;
    }
    const wk = mondayOfIso(n.publishedAt);
    const idx = weekIndex.get(wk);
    if (idx !== undefined && idx + 2 < sortedWeeks.length) {
      const p0 = weekPrice.get(sortedWeeks[idx])!;
      const p2 = weekPrice.get(sortedWeeks[idx + 2])!;
      if (p0 > 0) bucket.observedMoves.push(((p2 - p0) / p0) * 100);
    }
  }

  // Include custom events in driver counts too
  for (const ce of customEvents) {
    const bucket = driverStats.get(ce.driver) ?? driverStats.get('petrobras')!;
    bucket.count++;
    bucket[ce.sentiment]++;
  }

  const totalMentions = Math.max(1, [...driverStats.values()].reduce((acc, b) => acc + b.count, 0));

  const driversSummary = (Object.keys(DRIVER_META) as NewsDriverKey[])
    .map((key) => {
      const meta = DRIVER_META[key];
      const st = driverStats.get(key)!;
      const netScore = st.count > 0 ? Math.round(((st.alta - st.queda) / st.count) * 100) : 0;
      const avgObservedMovePct =
        st.observedMoves.length > 0
          ? Math.round(
              (st.observedMoves.reduce((a, b) => a + b, 0) / st.observedMoves.length) * 100
            ) / 100
          : null;
      const sharePct = Math.round((st.count / totalMentions) * 1000) / 10;
      const predominant: NewsSentiment =
        netScore >= 15 ? 'alta' : netScore <= -15 ? 'queda' : 'neutro';

      return {
        ...meta,
        count: st.count,
        sharePct,
        alta: st.alta,
        queda: st.queda,
        neutro: st.neutro,
        netScore,
        predominant,
        avgObservedMovePct,
        latestTitle: st.latestTitle,
        latestDate: st.latestDate,
      };
    })
    .sort((a, b) => b.count - a.count);

  // Overall sentiment thermometer (last 30 days of news)
  const cutoff30 = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const recent30 = allNews.filter((n) => n.publishedAt >= cutoff30);
  const recentBase = recent30.length >= 5 ? recent30 : allNews.slice(0, 30);
  const altaCnt = recentBase.filter((n) => n.sentiment === 'alta').length;
  const quedaCnt = recentBase.filter((n) => n.sentiment === 'queda').length;
  const neutroCnt = recentBase.filter((n) => n.sentiment === 'neutro').length;
  const thermometerScore =
    recentBase.length > 0 ? Math.round(((altaCnt - quedaCnt) / recentBase.length) * 100) : 0;

  // Filtered feed
  const filteredFeed = allNews
    .filter((n) => {
      if (options.driver && options.driver !== 'ALL' && n.driver !== options.driver) return false;
      if (options.sentiment && options.sentiment !== 'ALL' && n.sentiment !== options.sentiment)
        return false;
      return true;
    })
    .slice(0, limit);

  // Helper to measure actual observed price move in the 2 weeks following a given week
  const computeObserved2w = (wk: string): { deltaPct: number | null; deltaAbs: number | null } => {
    const idx = weekIndex.get(wk);
    if (idx === undefined) return { deltaPct: null, deltaAbs: null };
    const targetIdx = Math.min(sortedWeeks.length - 1, idx + 2);
    if (targetIdx <= idx) return { deltaPct: null, deltaAbs: null };
    const p0 = weekPrice.get(sortedWeeks[idx])!;
    const p2 = weekPrice.get(sortedWeeks[targetIdx])!;
    if (!p0 || p0 <= 0) return { deltaPct: null, deltaAbs: null };
    return {
      deltaPct: Math.round(((p2 - p0) / p0) * 10000) / 100,
      deltaAbs: Math.round((p2 - p0) * 1000) / 1000,
    };
  };

  // Chart markers: ALL custom events + top high-relevance news per week (up to 12 automatic markers)
  const markerByWeek = new Map<
    string,
    {
      week: string;
      date: string;
      title: string;
      driver: NewsDriverKey;
      driverLabel: string;
      sentiment: NewsSentiment;
      isCustom: boolean;
      source: string;
      url: string | null;
      impactPct: number | null;
      observedDelta2wPct: number | null;
      observedDelta2wAbs: number | null;
      notes?: string | null;
    }
  >();

  for (const ce of customEvents) {
    const wk = mondayOfIso(ce.eventDate);
    const obs = computeObserved2w(wk);
    markerByWeek.set(`custom-${ce.id}`, {
      week: wk,
      date: ce.eventDate,
      title: ce.title,
      driver: ce.driver,
      driverLabel: DRIVER_META[ce.driver]?.shortLabel ?? ce.driver,
      sentiment: ce.sentiment,
      isCustom: true,
      source: ce.url ? 'Notícia fixada' : 'Anotação do usuário',
      url: ce.url ?? null,
      impactPct: ce.impactPct,
      observedDelta2wPct: obs.deltaPct,
      observedDelta2wAbs: obs.deltaAbs,
      notes: ce.notes,
    });
  }

  const autoWeeksUsed = new Set<string>();
  for (const n of allNews) {
    if (autoWeeksUsed.size >= 12) break;
    if (classifyNewsTitle(n.title).relevance < 65 || n.sentiment === 'neutro') continue;
    const wk = mondayOfIso(n.publishedAt);
    if (!weekIndex.has(wk) || autoWeeksUsed.has(wk)) continue;
    autoWeeksUsed.add(wk);
    const obs = computeObserved2w(wk);
    markerByWeek.set(`news-${wk}`, {
      week: wk,
      date: n.publishedAt,
      title: n.title,
      driver: n.driver,
      driverLabel: DRIVER_META[n.driver]?.shortLabel ?? n.driver,
      sentiment: n.sentiment,
      isCustom: false,
      source: n.source,
      url: n.url,
      impactPct: null,
      observedDelta2wPct: obs.deltaPct,
      observedDelta2wAbs: obs.deltaAbs,
    });
  }

  return {
    lastNewsSyncAt: getMeta('last_news_sync_at'),
    thermometer: {
      score: thermometerScore, // -100 (forte queda) .. +100 (forte alta)
      label:
        thermometerScore >= 20
          ? 'Pressão de Alta'
          : thermometerScore <= -20
            ? 'Pressão de Queda'
            : 'Equilibrado / Neutro',
      alta: altaCnt,
      queda: quedaCnt,
      neutro: neutroCnt,
      sampleSize: recentBase.length,
    },
    driversSummary,
    chartMarkers: [...markerByWeek.values()].sort((a, b) => a.week.localeCompare(b.week)),
    feed: filteredFeed.map((n) => ({
      ...n,
      driverLabel: DRIVER_META[n.driver]?.label ?? n.driver,
      driverShort: DRIVER_META[n.driver]?.shortLabel ?? n.driver,
    })),
    customEvents: customEvents.map((ce) => ({
      ...ce,
      driverLabel: DRIVER_META[ce.driver]?.label ?? ce.driver,
      driverShort: DRIVER_META[ce.driver]?.shortLabel ?? ce.driver,
    })),
  };
}
