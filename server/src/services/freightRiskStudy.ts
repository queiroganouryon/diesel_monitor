import type { CountryMarketProfile, MarketCountryCode } from './marketProfiles.js';
import { round2, round3 } from './forecast.js';

export interface LocalizedText {
  pt: string;
  es: string;
  en: string;
}

export interface FreightCostBreakdown {
  fuelPct: number;
  laborPct: number;
  maintenanceTiresPct: number;
  tollsAdminOtherPct: number;
}

export interface CountryFreightBenchmark {
  code: MarketCountryCode;
  fuelShareMinPct: number;
  fuelShareMaxPct: number;
  fuelShareMidPct: number;
  /** % impact on total road freight cost for every +10% move in diesel price */
  sensitivityPer10Pct: number;
  officialSource: string;
  surveyCadence: LocalizedText;
  methodologyNote: LocalizedText;
  costBreakdown: FreightCostBreakdown;
}

export interface CountryFreightImpact extends CountryFreightBenchmark {
  currentUsd: number | null;
  projectedUsd: number | null;
  projectedDeltaUsd: number | null;
  projectedFuelDeltaPct: number | null;
  low80Usd: number | null;
  high80Usd: number | null;
  /** Expected % impact on total road freight cost over the forecast horizon */
  projectedFreightImpactPct: number | null;
  projectedFreightImpactMinPct: number | null;
  projectedFreightImpactMaxPct: number | null;
  /** Currency caveat (e.g., Argentina nominal ARS vs USD) */
  currencyNote: LocalizedText | null;
}

export type RiskLevel = 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW';

export interface StrategicActionItem {
  country: MarketCountryCode | 'LATAM';
  priority: 'IMMEDIATE' | 'SHORT_TERM' | 'MONITOR';
  title: LocalizedText;
  detail: LocalizedText;
  expectedImpact: LocalizedText;
}

export interface RiskScoreFactor {
  key: string;
  label: LocalizedText;
  valueLabel: string;
  points: number;
  maxPoints: number;
  explanation: LocalizedText;
}

export interface RiskScoreBreakdown {
  quadrant: 'CRITICAL' | 'HIGH_IMPACT_WATCH' | 'MODERATE_PRESSURE' | 'LOW_RISK';
  quadrantLabel: LocalizedText;
  quadrantExplanation: LocalizedText;
  probabilityFactors: RiskScoreFactor[];
  impactFactors: RiskScoreFactor[];
  snapshot: {
    currentUsd: number | null;
    projectedUsd: number | null;
    projectedDeltaUsd: number | null;
    forecastDeltaPct: number | null;
    fxChange30dPct: number | null;
    brentChange30dPct: number | null;
    fuelShareMidPct: number;
    domesticSupplyPct: number;
    importDependencyPct: number;
    pricingRegime: string;
    cushionMechanism: string;
    typicalLagLabel: string;
  };
}

export interface CountryRiskAssessment {
  code: MarketCountryCode;
  probabilityScore: number; // 0..100
  impactScore: number; // 0..100
  overallRiskScore: number; // 0..100
  riskLevel: RiskLevel;
  costIncreaseAlert: boolean;
  projectedFuelDeltaPct: number | null;
  projectedFreightImpactPct: number | null;
  topRiskDrivers: LocalizedText[];
  recommendedActions: StrategicActionItem[];
  scoreBreakdown: RiskScoreBreakdown;
}

export const FREIGHT_FUEL_BENCHMARKS: Record<MarketCountryCode, CountryFreightBenchmark> = {
  BR: {
    code: 'BR',
    fuelShareMinPct: 35,
    fuelShareMaxPct: 42,
    fuelShareMidPct: 38.5,
    sensitivityPer10Pct: 3.85,
    officialSource: 'ANTT (Res. nº 5.867/2020 — Piso Mínimo de Frete) & NTC&Logística / CNT (INCT)',
    surveyCadence: {
      pt: 'Pesquisa semanal oficial de postos (ANP)',
      es: 'Encuesta semanal oficial de estaciones (ANP)',
      en: 'Official weekly pump survey (ANP)',
    },
    methodologyNote: {
      pt: 'Na matriz rodoviária brasileira de longa distância (carga geral / química granel), o diesel responde por 35% a 42% do custo operacional total (média de 38,5%). A própria tabela de Piso Mínimo da ANTT usa o coeficiente de deslocamento (CCD) indexado diretamente ao diesel S10.',
      es: 'En el transporte vial de larga distancia en Brasil, el diésel representa del 35% al 42% del costo operativo total (promedio 38,5%). La tabla oficial de Piso Mínimo (ANTT) indexa el coeficiente de desplazamiento directamente al diésel S10.',
      en: 'In Brazilian long-haul road freight (general & bulk chemical cargo), diesel accounts for 35%–42% of total operating cost (38.5% midpoint). ANTT’s statutory minimum freight table (Res. 5.867/2020) indexes distance coefficients directly to Diesel S10.',
    },
    costBreakdown: {
      fuelPct: 38.5,
      laborPct: 24.5,
      maintenanceTiresPct: 16.0,
      tollsAdminOtherPct: 21.0,
    },
  },
  MX: {
    code: 'MX',
    fuelShareMinPct: 30,
    fuelShareMaxPct: 36,
    fuelShareMidPct: 33.0,
    sensitivityPer10Pct: 3.3,
    officialSource: 'CANACAR & IMT (Instituto Mexicano del Transporte / SICT)',
    surveyCadence: {
      pt: 'Média diária/semanal de postos reportados (CRE / CNE)',
      es: 'Promedio diario/semanal de estaciones reportadas (CRE / CNE)',
      en: 'Daily/weekly reported station average (CRE / CNE)',
    },
    methodologyNote: {
      pt: 'No transporte rodoviário mexicano (corredores industriais e fronteira), o diesel representa entre 30% e 36% do custo operacional (média 33%), abaixo do Brasil devido ao peso maior de pedágios (casetas) e segurança patrimonial, mas com alto risco se o estímulo fiscal IEPS for reduzido.',
      es: 'En el autotransporte mexicano, el diésel representa entre el 30% y 36% del costo operativo (promedio 33%), moderado por el mayor peso de casetas y seguridad, pero altamente sensible a recortes del estímulo fiscal IEPS.',
      en: 'In Mexican road freight, diesel accounts for 30%–36% of total operating cost (33% midpoint). Higher toll (casetas) and security shares dilute fuel slightly vs. Brazil, but freight remains exposed whenever SHCP trims the weekly IEPS fiscal stimulus.',
    },
    costBreakdown: {
      fuelPct: 33.0,
      laborPct: 25.0,
      maintenanceTiresPct: 17.0,
      tollsAdminOtherPct: 25.0,
    },
  },
  CL: {
    code: 'CL',
    fuelShareMinPct: 28,
    fuelShareMaxPct: 35,
    fuelShareMidPct: 31.5,
    sensitivityPer10Pct: 3.15,
    officialSource: 'INE Chile (ICT — Índice de Costos del Transporte) & CNTC',
    surveyCadence: {
      pt: 'Pesquisa semanal oficial de postos (CNE / ENAP · ciclo MEPCO 21 dias)',
      es: 'Encuesta semanal oficial de estaciones (CNE / ENAP · ciclo MEPCO 21 días)',
      en: 'Official weekly pump survey (CNE / ENAP · 21-day MEPCO cycle)',
    },
    methodologyNote: {
      pt: 'No Índice de Costos del Transporte (ICT) do INE Chile, combustíveis respondem por 28% a 35% da estrutura de custos (média 31,5%), atrás apenas de recursos humanos/mão de obra. Como ~95% do diesel depende de paridade internacional (USGC), variações do Brent + CLP chegam em degraus a cada 21 dias.',
      es: 'En el Índice de Costos del Transporte (ICT) del INE Chile, el combustible pesa entre 28% y 35% (promedio 31,5%). Con ~95% de exposición a la paridad internacional (USGC), los movimientos de Brent + CLP se trasladan en escalones cada 21 días vía MEPCO.',
      en: 'In INE Chile’s official Transport Cost Index (ICT), fuel represents 28%–35% of total freight costs (31.5% midpoint). Because ~95% of supply is exposed to international USGC parity, Brent and CLP swings hit freight in 21-day MEPCO steps.',
    },
    costBreakdown: {
      fuelPct: 31.5,
      laborPct: 31.0,
      maintenanceTiresPct: 16.5,
      tollsAdminOtherPct: 21.0,
    },
  },
  AR: {
    code: 'AR',
    fuelShareMinPct: 32,
    fuelShareMaxPct: 38,
    fuelShareMidPct: 35.0,
    sensitivityPer10Pct: 3.5,
    officialSource: 'FADEEAC (ICT — Índice de Costos del Transporte, auditado pela UBA)',
    surveyCadence: {
      pt: 'Referência nacional semanal (USD/L) + Índice mensal oficial FADEEAC/INDEC',
      es: 'Referencia nacional semanal (USD/L) + Índice mensual oficial FADEEAC/INDEC',
      en: 'Weekly national benchmark (USD/L) + Official monthly FADEEAC/INDEC index',
    },
    methodologyNote: {
      pt: 'No índice oficial da FADEEAC (auditado pela Universidade de Buenos Aires), "Combustible" é o item nº 1 da matriz de frete (32% a 38%, média 35%), seguido por Personal (~25–30%). Como a produção é ~95–100% doméstica (Vaca Muerta), o reajuste de frete responde a IPC INDEC, câmbio ARS e impostos ICL/IDC.',
      es: 'En el índice oficial de FADEEAC (auditado por la UBA), "Combustible" es el rubro #1 de la estructura de fletes (32% a 38%, promedio 35%), seguido por Personal (~25–30%). Al ser ~95–100% producción interna (Vaca Muerta), el traslado responde a IPC INDEC, tipo de cambio ARS e impuestos ICL/IDC.',
      en: 'In FADEEAC’s official freight cost index (audited by UBA), Fuel ("Combustible") is the #1 single component (32%–38%, 35% midpoint), ahead of Labor (~25%–30%). Because supply is ~95%–100% domestic (Vaca Muerta), freight adjustments track INDEC CPI, ARS FX, and ICL/IDC taxes rather than Brent.',
    },
    costBreakdown: {
      fuelPct: 35.0,
      laborPct: 28.0,
      maintenanceTiresPct: 16.0,
      tollsAdminOtherPct: 21.0,
    },
  },
};

export interface BuildStudyInput {
  code: MarketCountryCode;
  currentUsd: number | null;
  projectedUsd: number | null;
  low80Usd: number | null;
  high80Usd: number | null;
  forecastDeltaPct: number | null;
  fxChange30dPct: number | null;
  brentChange30dPct: number | null;
  profile: CountryMarketProfile;
  arFadeeacCombYtdPct?: number | null;
  arFadeeacIpcMomPct?: number | null;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function buildFreightAndRiskStudy(inputs: BuildStudyInput[]): {
  freightStudy: CountryFreightImpact[];
  riskMatrix: CountryRiskAssessment[];
  strategicPlaybook: StrategicActionItem[];
} {
  const freightStudy: CountryFreightImpact[] = [];
  const riskMatrix: CountryRiskAssessment[] = [];

  for (const item of inputs) {
    const bench = FREIGHT_FUEL_BENCHMARKS[item.code];
    const deltaPct = item.forecastDeltaPct;
    const projectedUsd =
      item.projectedUsd ??
      (item.currentUsd !== null && deltaPct !== null
        ? round3(item.currentUsd * (1 + deltaPct / 100))
        : null);
    const projectedDeltaUsd =
      item.currentUsd !== null && projectedUsd !== null
        ? round3(projectedUsd - item.currentUsd)
        : null;

    const projectedFreightImpactPct =
      deltaPct !== null ? round2((bench.fuelShareMidPct / 100) * deltaPct) : null;
    const projectedFreightImpactMinPct =
      deltaPct !== null ? round2((bench.fuelShareMinPct / 100) * deltaPct) : null;
    const projectedFreightImpactMaxPct =
      deltaPct !== null ? round2((bench.fuelShareMaxPct / 100) * deltaPct) : null;

    const currencyNote: LocalizedText | null =
      item.code === 'AR'
        ? {
            pt: 'A projeção FADEEAC mede alta nominal em ARS (inflação doméstica + impostos ICL). O valor projetado em USD/L assume câmbio spot ARS/USD constante; eventual desvalorização do peso reduz o impacto líquido em dólar.',
            es: 'La proyección FADEEAC mide variación nominal en ARS (inflación interna + impuestos ICL). El equivalente en USD/L asume tipo de cambio spot constante; una depreciación del ARS reduce el impacto neto en dólares.',
            en: 'FADEEAC forecasts nominal ARS inflation (+ICL taxes). The USD/L projection assumes flat spot ARS/USD — any ARS depreciation (crawling peg) offsets part of the USD cost increase.',
          }
        : null;

    freightStudy.push({
      ...bench,
      currentUsd: item.currentUsd,
      projectedUsd,
      projectedDeltaUsd,
      projectedFuelDeltaPct: deltaPct,
      low80Usd: item.low80Usd,
      high80Usd: item.high80Usd,
      projectedFreightImpactPct,
      projectedFreightImpactMinPct,
      projectedFreightImpactMaxPct,
      currencyNote,
    });

    // --- Risk Matrix Scoring (Probability vs. Operational Freight Impact) ---
    const upsideDelta = Math.max(0, deltaPct ?? 0);
    const fxDeprec = Math.max(0, item.fxChange30dPct ?? 0);
    const brentUp = Math.max(0, item.brentChange30dPct ?? 0);

    // Probability of meaningful upward cost move in the next 4-8 weeks (0..100)
    const probBase = 22;
    const probForecast = round2(Math.min(48, upsideDelta * 9.5));
    const probFx = round2(Math.min(18, fxDeprec * 3.5));
    const arIpcVal = Math.max(0, item.arFadeeacIpcMomPct ?? 2.2);
    const probMacro =
      item.code === 'AR'
        ? round2(Math.min(22, arIpcVal * 6.5))
        : round2(Math.min(14, brentUp * 1.4 * (item.profile.importDependencyPct / 100 + 0.35)));
    const prob = probBase + probForecast + probFx + probMacro;
    const probabilityScore = Math.round(clamp(prob, 15, 95));

    const probabilityFactors: RiskScoreFactor[] = [
      {
        key: 'base',
        label: {
          pt: 'Risco Estrutural Base',
          es: 'Riesgo Estructural Base',
          en: 'Baseline Market Volatility',
        },
        valueLabel: 'Baseline',
        points: probBase,
        maxPoints: 22,
        explanation: {
          pt: 'Piso mínimo de volatilidade inerente a mercados de combustíveis fósseis e logística rodoviária.',
          es: 'Piso mínimo de volatilidad inherente a los mercados de combustibles y transporte vial.',
          en: 'Baseline volatility floor inherent to diesel and road logistics markets.',
        },
      },
      {
        key: 'forecast',
        label: {
          pt: 'Projeção de Alta do Diesel (+8 sem.)',
          es: 'Proyección de Alza del Diésel (+8 sem.)',
          en: '8-Week Diesel Upside Forecast',
        },
        valueLabel: deltaPct !== null ? `${deltaPct > 0 ? '+' : ''}${deltaPct.toFixed(1)}%` : '—',
        points: Math.round(probForecast),
        maxPoints: 48,
        explanation: {
          pt:
            upsideDelta > 0
              ? `O modelo projeta alta de +${upsideDelta.toFixed(1)}% nas próximas semanas, elevando diretamente a probabilidade de repasse.`
              : 'O modelo projeta estabilidade ou alívio no diesel, portanto não adiciona pressão de alta neste fator (0 pts).',
          es:
            upsideDelta > 0
              ? `El modelo proyecta un alza de +${upsideDelta.toFixed(1)}% en las próximas semanas, elevando la probabilidad de traslado.`
              : 'El modelo proyecta estabilidad o baja en el diésel, por lo que no suma presión alcista (0 pts).',
          en:
            upsideDelta > 0
              ? `Model forecasts a +${upsideDelta.toFixed(1)}% upside move over the next weeks, directly raising surcharge probability.`
              : 'Model projects flat or easing diesel prices, adding 0 upside probability points.',
        },
      },
      {
        key: 'fx',
        label: {
          pt: 'Desvalorização Cambial (30 dias)',
          es: 'Depreciación Cambiaria (30 días)',
          en: '30-Day Local FX Depreciation',
        },
        valueLabel:
          item.fxChange30dPct !== null
            ? `${item.fxChange30dPct > 0 ? '+' : ''}${item.fxChange30dPct.toFixed(1)}%`
            : '—',
        points: Math.round(probFx),
        maxPoints: 18,
        explanation: {
          pt:
            fxDeprec > 0
              ? `O dólar valorizou +${fxDeprec.toFixed(1)}% nos últimos 30 dias frente à moeda local, encarecendo a paridade do diesel.`
              : 'Moeda local estável ou valorizada nos últimos 30 dias — sem pressão cambial adicional (0 pts).',
          es:
            fxDeprec > 0
              ? `El dólar subió +${fxDeprec.toFixed(1)}% en 30 días frente a la moneda local, encareciendo la paridad.`
              : 'Moneda local estable o apreciada en los últimos 30 días — sin presión cambiaria adicional (0 pts).',
          en:
            fxDeprec > 0
              ? `USD strengthened +${fxDeprec.toFixed(1)}% over 30 days against local currency, lifting local import parity.`
              : 'Local currency remained flat or strengthened over 30 days — 0 additional FX risk points.',
        },
      },
      item.code === 'AR'
        ? {
            key: 'cpi',
            label: {
              pt: 'Inflação Doméstica (IPC INDEC m/m)',
              es: 'Inflación Doméstica (IPC INDEC m/m)',
              en: 'Domestic Inflation (INDEC CPI MoM)',
            },
            valueLabel: `+${arIpcVal.toFixed(1)}% m/m`,
            points: Math.round(probMacro),
            maxPoints: 22,
            explanation: {
              pt: 'Na Argentina (95% produção interna), o IPC mensal e atualizações de impostos ICL/IDC determinam os reajustes mensais do diesel em ARS.',
              es: 'En Argentina (95% producción interna), el IPC mensual y los impuestos ICL/IDC determinan los ajustes mensuales en ARS.',
              en: 'In Argentina (95% domestic supply), monthly INDEC CPI and ICL/IDC tax updates drive recurring pump adjustments in ARS.',
            },
          }
        : {
            key: 'brent',
            label: {
              pt: 'Momento do Petróleo Brent (30 dias)',
              es: 'Tendencia del Petróleo Brent (30 días)',
              en: 'Brent Crude 30-Day Momentum',
            },
            valueLabel:
              item.brentChange30dPct !== null
                ? `${item.brentChange30dPct > 0 ? '+' : ''}${item.brentChange30dPct.toFixed(2)}%`
                : '—',
            points: Math.round(probMacro),
            maxPoints: 14,
            explanation: {
              pt:
                brentUp > 0.2
                  ? `Alta de +${brentUp.toFixed(1)}% do Brent em 30 dias ponderada pela exposição à paridade internacional (${item.profile.importDependencyPct}%).`
                  : 'Brent estável ou em queda nos últimos 30 dias — pressão externa contida neste momento.',
              es:
                brentUp > 0.2
                  ? `Alza de +${brentUp.toFixed(1)}% del Brent en 30 días ponderada por la exposición a paridad (${item.profile.importDependencyPct}%).`
                  : 'Brent estable o a la baja en los últimos 30 días — presión externa contenida.',
              en:
                brentUp > 0.2
                  ? `+${brentUp.toFixed(1)}% 30-day Brent gain weighted by international parity exposure (${item.profile.importDependencyPct}%).`
                  : 'Brent crude is flat or easing over the last 30 days — external crude pressure is currently contained.',
            },
          },
    ];

    // Operational Impact if a cost spike occurs (0..100)
    const impBase = 28;
    const impFreightShare = round2(((bench.fuelShareMidPct - 28) / 14) * 26);
    const impParity = round2((item.profile.importDependencyPct / 100) * 24);
    const impPolicy = item.code === 'MX' ? -8 : item.code === 'AR' ? 16 : 0;
    const impHighUsd = item.currentUsd !== null && item.currentUsd >= 1.3 ? 8 : 0;
    const imp = impBase + impFreightShare + impParity + impPolicy + impHighUsd;
    const impactScore = Math.round(clamp(imp, 25, 95));

    const impactFactors: RiskScoreFactor[] = [
      {
        key: 'imp_base',
        label: {
          pt: 'Sensibilidade Operacional Base',
          es: 'Sensibilidad Operativa Base',
          en: 'Baseline Operational Sensitivity',
        },
        valueLabel: 'Baseline',
        points: impBase,
        maxPoints: 28,
        explanation: {
          pt: 'Impacto mínimo estrutural do diesel sobre qualquer operação de transporte rodoviário na LATAM.',
          es: 'Impacto mínimo estructural del diésel sobre cualquier operación de transporte vial en LATAM.',
          en: 'Structural baseline impact of diesel across LATAM road freight operations.',
        },
      },
      {
        key: 'freight_share',
        label: {
          pt: 'Peso do Diesel na Matriz de Frete',
          es: 'Peso del Diésel en la Matriz de Flete',
          en: 'Diesel Share of Road Freight',
        },
        valueLabel: `${bench.fuelShareMinPct}–${bench.fuelShareMaxPct}% (${bench.fuelShareMidPct}%)`,
        points: Math.round(impFreightShare),
        maxPoints: 26,
        explanation: {
          pt: `Cada +10% no diesel aumenta o frete total em +${bench.sensitivityPer10Pct.toFixed(2)}% (fonte: ${bench.officialSource.split('&')[0].trim()}).`,
          es: `Cada +10% en diésel sube el flete total en +${bench.sensitivityPer10Pct.toFixed(2)}% (fuente: ${bench.officialSource.split('&')[0].trim()}).`,
          en: `Every +10% diesel move lifts total freight cost by +${bench.sensitivityPer10Pct.toFixed(2)}% (source: ${bench.officialSource.split('&')[0].trim()}).`,
        },
      },
      {
        key: 'parity',
        label: {
          pt: 'Exposição à Paridade Internacional',
          es: 'Exposición a Paridad Internacional',
          en: 'International Parity / Import Exposure',
        },
        valueLabel: `${item.profile.importDependencyPct}%`,
        points: Math.round(impParity),
        maxPoints: 24,
        explanation: {
          pt: `Quanto maior a exposição externa (${item.profile.importDependencyPct}%), mais rápido e intenso é o repasse de choques globais de petróleo/câmbio.`,
          es: `Cuanto mayor es la exposición externa (${item.profile.importDependencyPct}%), más rápido se trasladan los shocks globales.`,
          en: `Higher external parity exposure (${item.profile.importDependencyPct}%) accelerates pass-through of global crude and FX shocks.`,
        },
      },
      {
        key: 'policy_usd',
        label: {
          pt: 'Amortecedores Fiscais & Patamar de Preço USD',
          es: 'Amortiguadores Fiscales y Nivel de Precio USD',
          en: 'Policy Cushions & USD Price Base',
        },
        valueLabel:
          item.currentUsd !== null
            ? `$${item.currentUsd.toFixed(2)}/L${item.code === 'MX' ? ' · IEPS' : item.code === 'AR' ? ' · CPI' : ''}`
            : '—',
        points: impPolicy + impHighUsd,
        maxPoints: 24,
        explanation: {
          pt:
            item.code === 'MX'
              ? `Estímulo fiscal IEPS reduz impacto imediato (-8 pts), mas preço alto em USD (≥ $1,30/L) amplifica o gasto por viagem (+${impHighUsd} pts).`
              : item.code === 'AR'
                ? `Indexação mensal por inflação doméstica compõe o custo (+16 pts)${impHighUsd > 0 ? ' e patamar em USD ≥ $1,30/L soma +8 pts' : ''}.`
                : impHighUsd > 0
                  ? 'Preço vigente acima de US$ 1,30/L amplifica o impacto absoluto em dólares por quilômetro rodado (+8 pts).'
                  : 'Patamar de preço abaixo de US$ 1,30/L contém o impacto absoluto em dólar por viagem (0 pts extras).',
          es:
            item.code === 'MX'
              ? `El estímulo IEPS amortigua shocks (-8 pts), pero el nivel alto en USD (≥ $1,30/L) eleva el gasto por viaje (+${impHighUsd} pts).`
              : item.code === 'AR'
                ? `La indexación mensual por inflación compone el costo (+16 pts)${impHighUsd > 0 ? ' y el nivel ≥ $1,30/L suma +8 pts' : ''}.`
                : impHighUsd > 0
                  ? 'Precio vigente superior a US$ 1,30/L amplifica el impacto absoluto en dólares por viaje (+8 pts).'
                  : 'Precio inferior a US$ 1,30/L modera el impacto absoluto en dólares por viaje (0 pts extras).',
          en:
            item.code === 'MX'
              ? `Weekly IEPS tax stimulus dampens immediate shocks (-8 pts), offset by a high USD/L base ≥ $1.30/L (+${impHighUsd} pts).`
              : item.code === 'AR'
                ? `Compounding monthly CPI freight renegotiations add +16 pts${impHighUsd > 0 ? ', plus +8 pts from a ≥ $1.30/L USD base' : ''}.`
                : impHighUsd > 0
                  ? 'Current pump price above $1.30/L amplifies absolute USD spend per trip (+8 pts).'
                  : 'Current USD/L base below $1.30/L keeps absolute USD spend impact contained (0 extra pts).',
        },
      },
    ];

    const overallRiskScore = Math.round(probabilityScore * 0.55 + impactScore * 0.45);
    const riskLevel: RiskLevel =
      overallRiskScore >= 72
        ? 'CRITICAL'
        : overallRiskScore >= 56
          ? 'HIGH'
          : overallRiskScore >= 40
            ? 'MODERATE'
            : 'LOW';

    const quadrant: RiskScoreBreakdown['quadrant'] =
      probabilityScore >= 50 && impactScore >= 50
        ? 'CRITICAL'
        : probabilityScore < 50 && impactScore >= 50
          ? 'HIGH_IMPACT_WATCH'
          : probabilityScore >= 50 && impactScore < 50
            ? 'MODERATE_PRESSURE'
            : 'LOW_RISK';

    const quadrantLabel: LocalizedText =
      quadrant === 'CRITICAL'
        ? { pt: 'Zona Crítica (Ação Imediata)', es: 'Zona Crítica (Acción Inmediata)', en: 'Critical Zone (Immediate Action)' }
        : quadrant === 'HIGH_IMPACT_WATCH'
          ? { pt: 'Alto Impacto / Vigiar', es: 'Alto Impacto / Vigilar', en: 'High Impact / Watch Closely' }
          : quadrant === 'MODERATE_PRESSURE'
            ? { pt: 'Pressão Moderada', es: 'Presión Moderada', en: 'Moderate Pressure' }
            : { pt: 'Baixo Risco Operacional', es: 'Bajo Riesgo Operativo', en: 'Low Operational Risk' };

    const quadrantExplanation: LocalizedText =
      quadrant === 'CRITICAL'
        ? {
            pt: `Probabilidade alta (${probabilityScore}/100) combinada com alto impacto no frete (${impactScore}/100): risco elevado de aumento operacional relevante nas próximas semanas.`,
            es: `Alta probabilidad (${probabilityScore}/100) combinada con alto impacto en flete (${impactScore}/100): riesgo elevado de aumento operativo en las próximas semanas.`,
            en: `High upside probability (${probabilityScore}/100) paired with high freight impact (${impactScore}/100): elevated risk of meaningful near-term operational cost increases.`,
          }
        : quadrant === 'HIGH_IMPACT_WATCH'
          ? {
              pt: `Probabilidade imediata controlada (${probabilityScore}/100), porém alto impacto estrutural (${impactScore}/100): qualquer choque de Brent, câmbio ou subsídio bate forte no frete.`,
              es: `Probabilidad inmediata controlada (${probabilityScore}/100), pero alto impacto estructural (${impactScore}/100): cualquier shock pega fuerte en el flete.`,
              en: `Near-term probability is contained (${probabilityScore}/100), but structural freight sensitivity is high (${impactScore}/100): any Brent, FX, or policy shock hits hard.`,
            }
          : quadrant === 'MODERATE_PRESSURE'
            ? {
                pt: `Probabilidade elevada de alta (${probabilityScore}/100), mas com impacto relativo moderado (${impactScore}/100) na matriz de frete.`,
                es: `Probabilidad elevada de alza (${probabilityScore}/100), con impacto relativo moderado (${impactScore}/100) en la matriz de flete.`,
                en: `Elevated upside probability (${probabilityScore}/100), moderated by lower structural freight impact (${impactScore}/100).`,
              }
            : {
                pt: `Probabilidade (${probabilityScore}/100) e impacto (${impactScore}/100) controlados — cenário operacional estável no curto prazo.`,
                es: `Probabilidad (${probabilityScore}/100) e impacto (${impactScore}/100) controlados — escenario operativo estable a corto plazo.`,
                en: `Both upside probability (${probabilityScore}/100) and freight impact (${impactScore}/100) are contained — stable short-term outlook.`,
              };

    const scoreBreakdown: RiskScoreBreakdown = {
      quadrant,
      quadrantLabel,
      quadrantExplanation,
      probabilityFactors,
      impactFactors,
      snapshot: {
        currentUsd: item.currentUsd,
        projectedUsd,
        projectedDeltaUsd,
        forecastDeltaPct: deltaPct,
        fxChange30dPct: item.fxChange30dPct,
        brentChange30dPct: item.brentChange30dPct,
        fuelShareMidPct: bench.fuelShareMidPct,
        domesticSupplyPct: item.profile.domesticSupplyPct,
        importDependencyPct: item.profile.importDependencyPct,
        pricingRegime: item.profile.pricingRegime,
        cushionMechanism: item.profile.cushionMechanism,
        typicalLagLabel: item.profile.typicalLagLabel,
      },
    };

    const costIncreaseAlert =
      riskLevel === 'CRITICAL' ||
      riskLevel === 'HIGH' ||
      (deltaPct !== null && deltaPct >= 2.0) ||
      (projectedFreightImpactPct !== null && projectedFreightImpactPct >= 0.8);

    const topRiskDrivers: LocalizedText[] = [];
    const recommendedActions: StrategicActionItem[] = [];

    if (item.code === 'BR') {
      topRiskDrivers.push(
        {
          pt: `Combustível pesa ${bench.fuelShareMidPct}% no frete rodoviário (maior participação da região — cada +10% no diesel eleva o frete em +${bench.sensitivityPer10Pct.toFixed(1)}%).`,
          es: `El combustible pesa ${bench.fuelShareMidPct}% en el flete vial (mayor peso regional: cada +10% en diésel sube el flete +${bench.sensitivityPer10Pct.toFixed(1)}%).`,
          en: `Diesel represents ${bench.fuelShareMidPct}% of road freight (highest regional share — every +10% diesel move lifts freight by +${bench.sensitivityPer10Pct.toFixed(1)}%).`,
        },
        {
          pt: `Repasse rápido (1–2 semanas) quando o gap de paridade da Petrobras ou o USD/BRL pressionam o refino doméstico (${item.profile.domesticSupplyPct}%).`,
          es: `Traslado rápido (1–2 semanas) cuando la brecha de paridad de Petrobras o el USD/BRL presionan el refino doméstico (${item.profile.domesticSupplyPct}%).`,
          en: `Fast 1–2 week pass-through whenever Petrobras parity gap or USD/BRL pressures domestic refining (${item.profile.domesticSupplyPct}%).`,
        }
      );
      recommendedActions.push(
        deltaPct !== null && deltaPct >= 1.2
          ? {
              country: 'BR',
              priority: 'IMMEDIATE',
              title: {
                pt: 'Travar tabelas de frete spot e revisar gatilhos de diesel (ANTT)',
                es: 'Fijar tarifas de flete spot y revisar gatillos de diésel (ANTT)',
                en: 'Lock short-term spot freight rates & audit ANTT fuel triggers',
              },
              detail: {
                pt: `Com projeção de ${deltaPct > 0 ? '+' : ''}${deltaPct.toFixed(1)}% no diesel (+${(projectedFreightImpactPct ?? 0).toFixed(2)}% no frete), negocie travas de 30–60 dias com transportadoras antes do próximo reajuste de refinaria.`,
                es: `Con proyección de ${deltaPct > 0 ? '+' : ''}${deltaPct.toFixed(1)}% en diésel (+${(projectedFreightImpactPct ?? 0).toFixed(2)}% en flete), negocia tarifas fijas a 30–60 días antes del próximo ajuste.`,
                en: `With ${deltaPct > 0 ? '+' : ''}${deltaPct.toFixed(1)}% diesel outlook (+${(projectedFreightImpactPct ?? 0).toFixed(2)}% freight impact), lock 30–60 day carrier rates ahead of refinery adjustments.`,
              },
              expectedImpact: {
                pt: 'Evita repasse imediato de +0,5% a +1,5% nas rotas de maior volume',
                es: 'Evita traslado inmediato de +0,5% a +1,5% en rutas troncales',
                en: 'Shields core lanes from +0.5% to +1.5% immediate surcharge creep',
              },
            }
          : {
              country: 'BR',
              priority: 'MONITOR',
              title: {
                pt: 'Manter cadência atual e exigir cláusula simétrica de repasse',
                es: 'Mantener cadencia actual y exigir cláusula simétrica de traslado',
                en: 'Maintain standard cadence with symmetric fuel surcharge clauses',
              },
              detail: {
                pt: 'Brasil segue como menor custo USD/L da região. Garanta que contratos indexados à ANP reflitam tanto altas quanto quedas (evitando efeito "foguete e pena").',
                es: 'Brasil sigue siendo el menor costo USD/L regional. Asegura que los contratos indexados a ANP trasladen tanto alzas como bajas.',
                en: 'Brazil remains the lowest-cost USD/L market. Ensure ANP-indexed carrier clauses pass through both increases and declines symmetrically.',
              },
              expectedImpact: {
                pt: 'Preserva margem em cenários de queda do Brent/USD',
                es: 'Preserva margen en escenarios de baja de Brent/USD',
                en: 'Captures freight savings promptly if Brent or USD/BRL softens',
              },
            }
      );
    } else if (item.code === 'MX') {
      topRiskDrivers.push(
        {
          pt: `Risco fiscal semanal: ${item.profile.importDependencyPct}% de dependência de importação (USGC) amortecida pelo estímulo IEPS — retirada do subsídio gera repasse abrupto.`,
          es: `Riesgo fiscal semanal: ${item.profile.importDependencyPct}% de dependencia importada (USGC) amortiguada por el estímulo IEPS; su recorte genera traslado abrupto.`,
          en: `Weekly fiscal policy risk: ${item.profile.importDependencyPct}% USGC import dependency buffered by IEPS stimulus — subsidy cuts trigger abrupt pump jumps.`,
        },
        {
          pt: `Sensibilidade cambial (USD/MXN 30d: ${item.fxChange30dPct !== null ? `${item.fxChange30dPct > 0 ? '+' : ''}${item.fxChange30dPct.toFixed(1)}%` : '—'}) sobre um frete onde diesel pesa ${bench.fuelShareMidPct}%.`,
          es: `Sensibilidad cambiaria (USD/MXN 30d: ${item.fxChange30dPct !== null ? `${item.fxChange30dPct > 0 ? '+' : ''}${item.fxChange30dPct.toFixed(1)}%` : '—'}) sobre un flete con ${bench.fuelShareMidPct}% de peso del diésel.`,
          en: `FX sensitivity (USD/MXN 30d: ${item.fxChange30dPct !== null ? `${item.fxChange30dPct > 0 ? '+' : ''}${item.fxChange30dPct.toFixed(1)}%` : '—'}) on a ${bench.fuelShareMidPct}% freight fuel share.`,
        }
      );
      recommendedActions.push({
        country: 'MX',
        priority: costIncreaseAlert ? 'SHORT_TERM' : 'MONITOR',
        title: {
          pt: 'Monitorar publicação semanal do IEPS (DOF) e proteger rotas fronteiriças',
          es: 'Monitorear publicación semanal del IEPS (DOF) y cubrir rutas fronterizas',
          en: 'Track weekly SHCP/DOF IEPS decrees & optimize cross-border fueling',
        },
        detail: {
          pt: 'Como o México tem o maior preço USD/L da região, priorize abastecimento otimizado em corredores fronteiriços e renegocie faixas de fuel surcharge separando variação de Brent vs. câmbio MXN.',
          es: 'Al ser el mayor costo USD/L regional, prioriza carga optimizada en corredores fronterizos y separa Brent vs. tipo de cambio MXN en las fórmulas de recargo.',
          en: 'As the highest USD/L market in LATAM, optimize cross-border corridor refueling and split crude vs. MXN FX components in carrier fuel surcharges.',
        },
        expectedImpact: {
          pt: 'Redução potencial de 2% a 4% no custo de combustível em corredores de alto preço',
          es: 'Ahorro potencial del 2% al 4% en combustible en corredores de alto costo',
          en: 'Potential 2%–4% fuel spend optimization on high-cost corridors',
        },
      });
    } else if (item.code === 'CL') {
      topRiskDrivers.push(
        {
          pt: `Exposição de ~95% à paridade internacional (USGC): ~39% refinado pela ENAP com cru importado + ~61% diesel acabado importado.`,
          es: `Exposición de ~95% a paridad internacional (USGC): ~39% refinado por ENAP con crudo importado + ~61% diésel terminado importado.`,
          en: `~95% international USGC parity exposure (~39% ENAP local refining from imported crude + ~61% imported finished diesel).`,
        },
        {
          pt: `Reajustes concentrados em degraus a cada 21 dias (ciclo MEPCO) — alta acumulada no Brent/CLP se materializa em bloco.`,
          es: `Ajustes concentrados en escalones cada 21 días (ciclo MEPCO): las alzas acumuladas de Brent/CLP se materializan en bloque.`,
          en: `Adjustments hit in discrete 21-day MEPCO steps — accumulated Brent + CLP spikes materialize in sudden step-ups.`,
        }
      );
      recommendedActions.push({
        country: 'CL',
        priority: deltaPct !== null && deltaPct > 0.8 ? 'IMMEDIATE' : 'SHORT_TERM',
        title: {
          pt:
            deltaPct !== null && deltaPct < -0.5
              ? 'Adiar travas longas e capturar alívio nos próximos 2 ciclos MEPCO'
              : 'Programar negociações de frete alinhadas às janelas MEPCO de 21 dias',
          es:
            deltaPct !== null && deltaPct < -0.5
              ? 'Postergar cierres largos y capturar baja en los próximos 2 ciclos MEPCO'
              : 'Programar negociaciones de flete alineadas a las ventanas MEPCO de 21 días',
          en:
            deltaPct !== null && deltaPct < -0.5
              ? 'Defer long rate locks to capture easing over the next 2 MEPCO cycles'
              : 'Align freight contract reviews to 21-day MEPCO adjustment windows',
        },
        detail: {
          pt: `Com peso de ${bench.fuelShareMidPct}% no frete (INE ICT) e alta elasticidade à paridade USGC, use o ciclo de 3 semanas da ENAP para antecipar ou adiar embarques não urgentes.`,
          es: `Con peso del ${bench.fuelShareMidPct}% en flete (INE ICT) y alta elasticidad a USGC, utiliza el ciclo de 3 semanas de ENAP para programar despachos.`,
          en: `With a ${bench.fuelShareMidPct}% freight share (INE ICT) and high USGC elasticity, use ENAP’s 3-week cycle to time contract reviews and bulk dispatches.`,
        },
        expectedImpact: {
          pt: 'Evita surpresas de orçamento em degraus MEPCO de 3 semanas',
          es: 'Evita desvíos presupuestarios en escalones MEPCO de 3 semanas',
          en: 'Eliminates budget surprises across 3-week MEPCO step windows',
        },
      });
    } else {
      topRiskDrivers.push(
        {
          pt: `Pressão inflacionária doméstica (IPC INDEC + impostos ICL/IDC) puxando o diesel nominal em ARS (${deltaPct !== null ? `${deltaPct > 0 ? '+' : ''}${deltaPct.toFixed(1)}%` : '—'} em 8 sem.).`,
          es: `Presión inflacionaria doméstica (IPC INDEC + impuestos ICL/IDC) impulsando el diésel nominal en ARS (${deltaPct !== null ? `${deltaPct > 0 ? '+' : ''}${deltaPct.toFixed(1)}%` : '—'} en 8 sem.).`,
          en: `Domestic inflation pressure (INDEC CPI + ICL/IDC tax updates) pushing nominal ARS diesel (${deltaPct !== null ? `${deltaPct > 0 ? '+' : ''}${deltaPct.toFixed(1)}%` : '—'} over 8 wks).`,
        },
        {
          pt: `Risco de descasamento cambial: se o diesel em ARS subir mais rápido que o câmbio oficial (ARS/USD), o custo do frete sobe diretamente em dólar (combustível = ${bench.fuelShareMidPct}% do ICT FADEEAC).`,
          es: `Riesgo cambiario: si el diésel en ARS sube más rápido que el tipo de cambio oficial (ARS/USD), el costo del flete se encarece en dólares (combustible = ${bench.fuelShareMidPct}% del ICT FADEEAC).`,
          en: `FX mismatch risk: when nominal ARS fuel rises faster than the official ARS/USD crawl, freight costs inflate directly in USD (fuel = ${bench.fuelShareMidPct}% of FADEEAC ICT).`,
        }
      );
      recommendedActions.push({
        country: 'AR',
        priority: 'IMMEDIATE',
        title: {
          pt: 'Indexar contratos ao ICT FADEEAC oficial e revisar teto cambial em USD',
          es: 'Indexar contratos al ICT FADEEAC oficial y revisar techo cambiario en USD',
          en: 'Benchmark carrier claims strictly to FADEEAC ICT & cap USD pass-through',
        },
        detail: {
          pt: 'Evite reajustes arbitrários acima da inflação oficial: use a matriz dos 11 rubros da FADEEAC (onde Combustible pesa ~35%) para auditar pedidos de reajuste e limitar repasses em USD.',
          es: 'Evita ajustes arbitrarios por encima de la inflación oficial: usa la matriz de 11 rubros FADEEAC (Combustible ~35%) para auditar reclamos de transportistas.',
          en: 'Prevent arbitrary carrier surcharges by auditing every rate request against the official 11-item FADEEAC matrix (Fuel ~35%) and capping USD-denominated escalation.',
        },
        expectedImpact: {
          pt: 'Contém excessos de 2% a 5% em renegociações mensais de frete',
          es: 'Contiene excesos del 2% al 5% en renegociaciones mensuales de flete',
          en: 'Prevents 2%–5% unjustified escalation in monthly carrier renegotiations',
        },
      });
    }

    riskMatrix.push({
      code: item.code,
      probabilityScore,
      impactScore,
      overallRiskScore,
      riskLevel,
      costIncreaseAlert,
      projectedFuelDeltaPct: deltaPct,
      projectedFreightImpactPct,
      topRiskDrivers,
      recommendedActions,
      scoreBreakdown,
    });
  }

  // Sort strategic playbook: IMMEDIATE first, then SHORT_TERM, then MONITOR
  const priorityRank: Record<StrategicActionItem['priority'], number> = {
    IMMEDIATE: 0,
    SHORT_TERM: 1,
    MONITOR: 2,
  };
  const strategicPlaybook = riskMatrix
    .flatMap((r) => r.recommendedActions)
    .sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority]);

  return { freightStudy, riskMatrix, strategicPlaybook };
}
