import { db } from '../db.js';
import { mondayOf, pearsonCorr, round2 } from './forecast.js';

export type MarketCountryCode = 'BR' | 'MX' | 'CL' | 'AR';

export interface CountryMarketProfile {
  code: MarketCountryCode;
  domesticSupplyPct: number;
  importDependencyPct: number;
  supplyBreakdownNote: string;
  pricingRegime: string;
  cushionMechanism: string;
  logisticsBenchmark: string;
  typicalLagLabel: string;
  baseSimulatorElasticity: number;
  noCushionElasticity: number | null;
  hasCushionToggle: boolean;
  cushionToggleLabel?: string;
  supplySourceNote: string;
  // Computed dynamically from real SQLite history when available
  empiricalBeta4w: number | null;
  empiricalCorr4w: number | null;
  dominantLagWeeks: number | null;
  dominantLagCorr: number | null;
  stableWeeksPct: number | null;
}

const STATIC_MARKET_PROFILES: Record<
  MarketCountryCode,
  Omit<
    CountryMarketProfile,
    'empiricalBeta4w' | 'empiricalCorr4w' | 'dominantLagWeeks' | 'dominantLagCorr' | 'stableWeeksPct'
  >
> = {
  BR: {
    code: 'BR',
    domesticSupplyPct: 72,
    importDependencyPct: 28,
    supplyBreakdownNote:
      '~72% refino doméstico (Petrobras + privadas) e ~28% importação marginal (Rússia/EUA) + mistura obrigatória B15 de biodiesel.',
    pricingRegime: 'Custo Alternativo + Valor Marginal (Petrobras)',
    cushionMechanism: 'ICMS ad rem fixo/L (Confaz) + Biodiesel B15',
    logisticsBenchmark: 'ANP Semanal + Brent/USD',
    typicalLagLabel: '1–2 semanas',
    baseSimulatorElasticity: 0.28,
    noCushionElasticity: null,
    hasCushionToggle: false,
    supplySourceNote: 'ANP / EPE (2024–2025)',
  },
  MX: {
    code: 'MX',
    domesticSupplyPct: 58,
    importDependencyPct: 42,
    supplyBreakdownNote:
      '~58% refino nacional (Pemex SNR/Olmeca) e ~42% importado (majoritariamente USGC/EUA), com forte amortecimento fiscal na bomba.',
    pricingRegime: 'Preço livre amortecido por estímulo fiscal semanal',
    cushionMechanism: 'Estímulo Fiscal IEPS (SHCP/DOF — até 100% subsídio)',
    logisticsBenchmark: 'CRE/CNE + Estímulo IEPS (DOF)',
    typicalLagLabel: '1–2 semanas (amortecido)',
    baseSimulatorElasticity: 0.16,
    noCushionElasticity: 0.42,
    hasCushionToggle: true,
    cushionToggleLabel: 'Desativar amortecedor fiscal IEPS (simular repasse pleno)',
    supplySourceNote: 'SENER / Pemex / SHCP (2024–2025)',
  },
  CL: {
    code: 'CL',
    domesticSupplyPct: 5,
    importDependencyPct: 95,
    supplyBreakdownNote:
      '~39% refinado pela ENAP (com ~98% de petróleo cru importado) + ~61% diesel acabado importado → exposição ~95–100% à paridade internacional (USGC).',
    pricingRegime: 'Paridade de Importação CNE/ENAP (USGC)',
    cushionMechanism: 'MEPCO (reajustes em ciclos de 21 dias / 3 semanas via IEC)',
    logisticsBenchmark: 'CNE / ENAP (Paridade + Ciclo MEPCO 21d)',
    typicalLagLabel: '3–4 semanas (degrau MEPCO)',
    baseSimulatorElasticity: 0.48,
    noCushionElasticity: null,
    hasCushionToggle: false,
    supplySourceNote: 'CNE / ENAP Chile (2024–2026)',
  },
  AR: {
    code: 'AR',
    domesticSupplyPct: 95,
    importDependencyPct: 5,
    supplyBreakdownNote:
      '~95–100% produção interna consolidada via Vaca Muerta (importações cortadas >75% em 2025–26, passando a exportar excedentes).',
    pricingRegime: 'Mercado Doméstico (IPC INDEC + Câmbio + Impostos ICL/IDC)',
    cushionMechanism: 'Esquema Buffer YPF + diferimentos de impostos internos (ICL/IDC)',
    logisticsBenchmark: 'Índice FADEEAC (ICT & Combustible — auditado UBA)',
    typicalLagLabel: 'Mensal (IPC + Câmbio + ICL)',
    baseSimulatorElasticity: 0.12,
    noCushionElasticity: null,
    hasCushionToggle: false,
    supplySourceNote: 'Secretaría de Energía / IAPG / FADEEAC (2025–2026)',
  },
};

function loadWeeklyMacroMap(series: string): Map<string, number> {
  const rows = db
    .prepare('SELECT data, valor FROM macro_indicators WHERE series = ? ORDER BY data ASC')
    .all(series) as { data: string; valor: number }[];
  const byWk = new Map<string, { s: number; c: number }>();
  for (const r of rows) {
    const wk = mondayOf(r.data);
    const cur = byWk.get(wk);
    if (!cur) byWk.set(wk, { s: r.valor, c: 1 });
    else {
      cur.s += r.valor;
      cur.c += 1;
    }
  }
  const out = new Map<string, number>();
  for (const [k, v] of byWk.entries()) out.set(k, v.s / v.c);
  return out;
}

function lookupCarry(map: Map<string, number>, sortedKeys: string[], wk: string, fallback: number): number {
  const direct = map.get(wk);
  if (direct !== undefined) return direct;
  for (let i = sortedKeys.length - 1; i >= 0; i--) {
    if (sortedKeys[i] <= wk) return map.get(sortedKeys[i])!;
  }
  return sortedKeys.length > 0 ? map.get(sortedKeys[0])! : fallback;
}

function daysDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

const empiricalCache = new Map<
  MarketCountryCode,
  {
    ts: number;
    data: {
      empiricalBeta4w: number | null;
      empiricalCorr4w: number | null;
      dominantLagWeeks: number | null;
      dominantLagCorr: number | null;
      stableWeeksPct: number | null;
    };
  }
>();

function computeEmpiricalStats(country: MarketCountryCode) {
  const cached = empiricalCache.get(country);
  if (cached && Date.now() - cached.ts < 5 * 60 * 1000) return cached.data;

  if (country === 'AR') {
    const empty = {
      empiricalBeta4w: null,
      empiricalCorr4w: null,
      dominantLagWeeks: null,
      dominantLagCorr: null,
      stableWeeksPct: null,
    };
    empiricalCache.set(country, { ts: Date.now(), data: empty });
    return empty;
  }

  let weeklyPrices: { wk: string; p: number }[] = [];
  if (country === 'BR') {
    const raw = db
      .prepare("SELECT data_coleta AS d, AVG(valor_venda) AS p FROM fuel_prices WHERE produto = 'DIESEL S10' GROUP BY data_coleta ORDER BY data_coleta ASC")
      .all() as { d: string; p: number }[];
    const wm = new Map<string, { s: number; c: number }>();
    for (const r of raw) {
      const wk = mondayOf(r.d);
      const cur = wm.get(wk);
      if (!cur) wm.set(wk, { s: r.p, c: 1 });
      else {
        cur.s += r.p;
        cur.c += 1;
      }
    }
    weeklyPrices = [...wm.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([wk, v]) => ({ wk, p: v.s / v.c }));
  } else {
    weeklyPrices = db
      .prepare("SELECT week_start AS wk, avg_price AS p FROM latam_price_history WHERE country = ? AND admin1_code = 'ALL' ORDER BY week_start ASC")
      .all(country) as { wk: string; p: number }[];
  }

  if (weeklyPrices.length < 18) {
    const empty = {
      empiricalBeta4w: null,
      empiricalCorr4w: null,
      dominantLagWeeks: null,
      dominantLagCorr: null,
      stableWeeksPct: null,
    };
    empiricalCache.set(country, { ts: Date.now(), data: empty });
    return empty;
  }

  const brentMap = loadWeeklyMacroMap('BRENT_USD');
  const fxKey = country === 'BR' ? 'USD_BRL' : country === 'MX' ? 'USD_MXN' : 'USD_CLP';
  const fxMap = loadWeeklyMacroMap(fxKey);
  const bKeys = [...brentMap.keys()].sort();
  const fKeys = [...fxMap.keys()].sort();

  const series = weeklyPrices.map((r) => {
    const b = lookupCarry(brentMap, bKeys, r.wk, 75);
    const f = lookupCarry(fxMap, fKeys, r.wk, country === 'BR' ? 5.5 : country === 'MX' ? 19 : 950);
    return { wk: r.wk, p: r.p, bl: (b * f) / 158.9873 };
  });

  // Empirical 4-week pass-through beta & correlation
  const dp4: number[] = [];
  const dbl4: number[] = [];
  for (let i = 5; i < series.length; i++) {
    if (daysDiff(series[i - 4].wk, series[i].wk) > 35) continue;
    dp4.push(Math.log(series[i].p / series[i - 4].p));
    dbl4.push(Math.log(series[i - 1].bl / series[i - 5].bl));
  }
  let empBeta4w: number | null = null;
  let empCorr4w: number | null = null;
  if (dp4.length >= 10) {
    const mp = dp4.reduce((s, v) => s + v, 0) / dp4.length;
    const mb = dbl4.reduce((s, v) => s + v, 0) / dbl4.length;
    let cov = 0;
    let varB = 0;
    for (let i = 0; i < dp4.length; i++) {
      cov += (dbl4[i] - mb) * (dp4[i] - mp);
      varB += (dbl4[i] - mb) ** 2;
    }
    empBeta4w = varB > 1e-9 ? round2(cov / varB) : null;
    empCorr4w = round2(pearsonCorr(dp4, dbl4));
  }

  // Dominant lag (1..5 weeks)
  let bestLag = 1;
  let bestLagCorr = -2;
  for (let lag = 1; lag <= 5; lag++) {
    const dp: number[] = [];
    const dbl: number[] = [];
    for (let i = lag + 1; i < series.length; i++) {
      if (daysDiff(series[i - 1].wk, series[i].wk) > 14) continue;
      dp.push(Math.log(series[i].p / series[i - 1].p));
      dbl.push(Math.log(series[i - lag].bl / series[i - lag - 1].bl));
    }
    const c = pearsonCorr(dp, dbl);
    if (c > bestLagCorr) {
      bestLagCorr = c;
      bestLag = lag;
    }
  }

  // Share of stable weeks (<0.35% weekly change)
  let stable = 0;
  let total = 0;
  for (let i = 1; i < series.length; i++) {
    if (daysDiff(series[i - 1].wk, series[i].wk) > 14) continue;
    total++;
    const pct = Math.abs((series[i].p - series[i - 1].p) / series[i - 1].p) * 100;
    if (pct < 0.35) stable++;
  }

  const data = {
    empiricalBeta4w: empBeta4w,
    empiricalCorr4w: empCorr4w,
    dominantLagWeeks: bestLagCorr > -1 ? bestLag : null,
    dominantLagCorr: bestLagCorr > -1 ? round2(bestLagCorr) : null,
    stableWeeksPct: total > 0 ? Math.round((stable / total) * 100) : null,
  };
  empiricalCache.set(country, { ts: Date.now(), data });
  return data;
}

export function getCountryMarketProfile(country: MarketCountryCode): CountryMarketProfile {
  return {
    ...STATIC_MARKET_PROFILES[country],
    ...computeEmpiricalStats(country),
  };
}

export function getAllMarketProfiles(): CountryMarketProfile[] {
  return (['BR', 'MX', 'CL', 'AR'] as const).map((c) => getCountryMarketProfile(c));
}
