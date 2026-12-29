import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CountryMarketProfile, CountryScope } from '../types';

export type AppLang = 'pt' | 'es' | 'en';

const STORAGE_KEY = 'monitor-diesel-lang';

function readInitialLang(): AppLang {
  if (typeof window === 'undefined') return 'pt';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'pt' || saved === 'es' || saved === 'en') return saved;
  } catch {
    // ignore storage errors
  }
  return 'pt';
}

export interface I18nContextValue {
  lang: AppLang;
  setLang: (lang: AppLang) => void;
  tx: (pt: string, es: string, en: string) => string;
  countryName: (code: CountryScope | 'BR' | 'MX' | 'CL' | 'AR' | 'LATAM') => string;
  admin1Label: (country: 'BR' | 'MX' | 'CL' | 'AR', plural?: boolean) => string;
  translateFeature: (
    key: string,
    fallbackLabel: string,
    fallbackDesc: string,
    opts?: { country?: 'BR' | 'MX' | 'CL' | 'AR'; currency?: string }
  ) => { label: string; description: string };
  translateMarketProfile: (profile: CountryMarketProfile) => CountryMarketProfile;
  translateDirection: (dir: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<AppLang>(readInitialLang);

  const setLang = (next: AppLang) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    document.documentElement.lang =
      lang === 'es' ? 'es' : lang === 'en' ? 'en' : 'pt-BR';
  }, [lang]);

  const value = useMemo<I18nContextValue>(() => {
    const tx = (pt: string, es: string, en: string) =>
      lang === 'es' ? es : lang === 'en' ? en : pt;

    const countryName = (code: CountryScope | 'BR' | 'MX' | 'CL' | 'AR' | 'LATAM') => {
      switch (code) {
        case 'BR':
          return tx('Brasil', 'Brasil', 'Brazil');
        case 'MX':
          return tx('México', 'México', 'Mexico');
        case 'CL':
          return 'Chile';
        case 'AR':
          return 'Argentina';
        case 'LATAM':
          return 'LATAM';
      }
    };

    const admin1Label = (country: 'BR' | 'MX' | 'CL' | 'AR', plural = false) => {
      if (country === 'CL') {
        return plural
          ? tx('Regiões', 'Regiones', 'Regions')
          : tx('Região', 'Región', 'Region');
      }
      if (country === 'AR') {
        return plural
          ? tx('Províncias', 'Provincias', 'Provinces')
          : tx('Província', 'Provincia', 'Province');
      }
      return plural
        ? tx('Estados', 'Estados', 'States')
        : tx('Estado', 'Estado', 'State');
    };

    const translateFeature: I18nContextValue['translateFeature'] = (
      key,
      fallbackLabel,
      fallbackDesc,
      opts
    ) => {
      const curr = opts?.currency ?? (opts?.country === 'MX' ? 'MXN' : opts?.country === 'CL' ? 'CLP' : opts?.country === 'AR' ? 'ARS' : 'R$');
      const isChile = opts?.country === 'CL';

      switch (key) {
        case 'momentum':
          if (isChile) {
            return {
              label: tx(
                'Variação Recente na Bomba (Ciclo MEPCO)',
                'Variación Reciente en Surtidor (Ciclo MEPCO)',
                'Recent Pump Change (MEPCO Cycle)'
              ),
              description: tx(
                'Mede o quanto o preço nos postos subiu ou caiu nas últimas semanas — refletindo a continuidade gradual entre cada janela de reajuste de 21 dias do MEPCO.',
                'Mide cuánto subió o bajó el precio en estaciones durante las últimas semanas, reflejando la continuidad gradual entre cada ventana de ajuste de 21 días del MEPCO.',
                'Measures how much station prices rose or fell in recent weeks, reflecting gradual carry-over between each 21-day MEPCO adjustment window.'
              ),
            };
          }
          return {
            label: tx(
              'Variação das Últimas 2 Semanas (Na Bomba)',
              'Variación de las Últimas 2 Semanas (En Surtidor)',
              'Last 2 Weeks Pump Change (Carry-over)'
            ),
            description: tx(
              'Mede se o preço nos postos já subiu ou caiu nas últimas 2 semanas. Como os postos repassam reajustes aos poucos (e não de uma vez), uma alta ou queda recém-iniciada tende a continuar na semana seguinte.',
              'Mide si el precio en estaciones ya subió o bajó en las últimas 2 semanas. Como el traslado de costos es gradual (y no de golpe), un movimiento recién iniciado suele continuar la semana siguiente.',
              'Measures whether station prices have already risen or fallen over the last 2 weeks. Because stations pass cost changes gradually rather than all at once, a move that just started tends to carry into the next week.'
            ),
          };
        case 'brent_brl':
          return {
            label: tx('Petróleo Brent (em R$)', 'Petróleo Brent (en R$)', 'Brent Crude (in BRL)'),
            description: tx(
              'Variação recente do petróleo Brent convertido em reais (defasagem de 1 a 3 semanas).',
              'Variación reciente del petróleo Brent convertido a reales (rezago de 1 a 3 semanas).',
              'Recent Brent crude variation converted into BRL (1 to 3-week lag).'
            ),
          };
        case 'brent_local':
          return {
            label: isChile
              ? tx(
                  'Brent em CLP (Ciclo MEPCO 2–4 sem.)',
                  'Brent en CLP (Ciclo MEPCO 2–4 sem.)',
                  'Brent in CLP (MEPCO 2–4 wk Cycle)'
                )
              : tx(
                  `Petróleo Brent (em ${curr})`,
                  `Petróleo Brent (en ${curr})`,
                  `Brent Crude (in ${curr})`
                ),
            description: isChile
              ? tx(
                  'Variação do petróleo em pesos chilenos acumulada nas janelas de 21 dias (lags 2–4 semanas).',
                  'Variación del petróleo en pesos chilenos acumulada en ventanas de 21 días (rezagos de 2–4 semanas).',
                  'Crude oil change in Chilean pesos accumulated across 21-day MEPCO windows (2–4 week lags).'
                )
              : tx(
                  `Variação do barril Brent convertido para ${curr} (defasagem de 1 a 3 semanas).`,
                  `Variación del barril Brent convertido a ${curr} (rezago de 1 a 3 semanas).`,
                  `Brent barrel price change converted to ${curr} (1 to 3-week lag).`
                ),
          };
        case 'parity':
          return {
            label: isChile
              ? tx(
                  'Gap de Paridade & Limite MEPCO',
                  'Brecha de Paridad y Tope MEPCO',
                  'Parity Gap & MEPCO Cap'
                )
              : tx(
                  'Gap de Paridade (Atraso vs Brent)',
                  'Brecha de Paridad (Rezago vs Brent)',
                  'Parity Gap (Lag vs Brent)'
                ),
            description: isChile
              ? tx(
                  'Diferença entre o preço local e a paridade internacional (USGC) combinada ao ciclo de 3 semanas do MEPCO.',
                  'Diferencia entre el precio local y la paridad internacional (USGC) combinada con el ciclo de 3 semanas del MEPCO.',
                  'Spread between local pump prices and international import parity (USGC) combined with the 3-week MEPCO cycle.'
                )
              : tx(
                  `Diferença acumulada entre o preço atual na bomba e o custo recente do Brent em ${curr} — indica se há reajuste represado.`,
                  `Diferencia acumulada entre el precio actual en surtidor y el costo reciente del Brent en ${curr}: indica si hay ajustes represados.`,
                  `Accumulated spread between current pump price and recent Brent cost in ${curr} — signals pent-up adjustment pressure.`
                ),
          };
        case 'usd':
          return {
            label: tx('Dólar PTAX (Câmbio)', 'Dólar PTAX (Tipo de Cambio)', 'USD/BRL Exchange Rate (PTAX)'),
            description: tx(
              'Pressão direta da taxa de câmbio oficial do Banco Central sobre a parcela importada do diesel.',
              'Presión directa del tipo de cambio oficial del Banco Central sobre la fracción importada del diésel.',
              'Direct exchange-rate pressure from the Central Bank official FX rate on imported diesel costs.'
            ),
          };
        case 'fx':
          return {
            label: isChile
              ? tx(
                  'Câmbio USD/CLP (Lags 3–4 sem.)',
                  'Tipo de Cambio USD/CLP (Rezagos 3–4 sem.)',
                  'USD/CLP FX Rate (3–4 wk Lags)'
                )
              : tx(
                  `Câmbio USD/${curr}`,
                  `Tipo de Cambio USD/${curr}`,
                  `USD/${curr} Exchange Rate`
                ),
            description: isChile
              ? tx(
                  'Repasse cambial defasado pela janela de paridade semanal da CNE/ENAP.',
                  'Traslado cambiario rezagado por la ventana de paridad semanal de la CNE/ENAP.',
                  'FX pass-through lagged by CNE/ENAP weekly import-parity pricing windows.'
                )
              : tx(
                  'Pressão direta da taxa de câmbio local frente ao dólar americano.',
                  'Presión directa del tipo de cambio local frente al dólar estadounidense.',
                  'Direct local currency exchange-rate pressure against the US dollar.'
                ),
          };
        case 'ipca':
          return {
            label: tx('Inflação (IPCA)', 'Inflación (IPCA)', 'Inflation (IPCA)'),
            description: tx(
              'Pressão inflacionária mensal (IPCA/BCB) sobre margens, frete e custos operacionais dos postos.',
              'Presión inflacionaria mensual (IPCA/BCB) sobre márgenes, flete y costos operativos.',
              'Monthly inflation pressure (IPCA/BCB) on retail margins, freight, and operating costs.'
            ),
          };
        case 'season':
          if (opts?.country && opts.country !== 'BR') {
            return {
              label: tx(
                'Época do Ano (Ciclo de Demanda & Frete)',
                'Época del Año (Ciclo de Demanda y Flete)',
                'Time of Year (Freight & Demand Cycle)'
              ),
              description: tx(
                'Captura padrões que se repetem todo ano na mesma época — picos de logística, transporte, mineração/turismo e virada fiscal. O ajuste por semana é pequeno (~0,1%), mas se acumula de forma constante ao longo dos meses.',
                'Captura patrones que se repiten cada año en la misma época — picos logísticos, transporte y ajustes fiscales. Aunque el efecto por semana es pequeño (~0,1%), se acumula de forma constante mes a mes.',
                'Captures recurring annual calendar patterns — peak logistics, freight demand, and start-of-year tax resets. Even though the weekly effect is small (~0.1%), it compounds steadily across months.'
              ),
            };
          }
          return {
            label: tx(
              'Época do Ano (Safra, Frete & Calendário)',
              'Época del Año (Cosecha, Flete y Calendario)',
              'Time of Year (Harvest, Freight & Calendar)'
            ),
            description: tx(
              'Captura padrões que se repetem todo ano na mesma época — como escoamento da safra agrícola, pico de frete/varejo no 2º semestre e virada fiscal (ICMS). O efeito por semana é pequeno (~0,1%–0,2%), mas como se acumula de forma constante ao longo dos meses, ajuda o modelo a calibrar o rumo do preço.',
              'Captura patrones que se repiten cada año en la misma época — transporte de cosechas, pico logístico del 2º semestre y ajustes fiscales. Aunque el ajuste semanal es pequeño (~0,1%–0,2%), se acumula de forma constante a lo largo de los meses.',
              'Captures recurring patterns that repeat every year — harvest hauling, H2 freight peaks, and annual tax resets (ICMS). Although the single-week effect is small (~0.1%–0.2%), it compounds steadily across months to calibrate the forecast.'
            ),
          };
        // Argentina FADEEAC domestic model features
        case 'ipc':
          return {
            label: tx('Inflação Doméstica (INDEC IPC)', 'Inflación Doméstica (INDEC IPC)', 'Domestic Inflation (INDEC CPI)'),
            description: tx(
              'Inflação mensal oficial da Argentina (INDEC), principal motorista de reajustes domésticos de custos e combustíveis.',
              'Inflación mensual oficial de Argentina (INDEC), principal motor de ajustes internos de costos y combustibles.',
              'Official Argentine monthly inflation (INDEC), the primary driver of domestic fuel and cost adjustments.'
            ),
          };
        case 'fx_ars':
          return {
            label: tx('Câmbio Oficial (USD/ARS)', 'Tipo de Cambio Oficial (USD/ARS)', 'Official FX Rate (USD/ARS)'),
            description: tx(
              'Desvalorização mensal do peso argentino e ritmo de ajuste cambial (crawling peg).',
              'Devaluación mensual del peso argentino y ritmo de ajuste cambiario (crawling peg).',
              'Monthly Argentine peso depreciation and crawling-peg exchange rate pace.'
            ),
          };
        case 'inertia':
          return {
            label: tx(
              'Ritmo dos Últimos 2 Meses (Reajustes na Bomba)',
              'Ritmo de los Últimos 2 Meses (Ajustes en Surtidor)',
              'Last 2 Months Adjustment Pace (Pump)'
            ),
            description: tx(
              'Mede o quanto o combustível já subiu nos últimos 2 meses: quando as refinarias locais (YPF/Axion/Shell/Puma) entram em sequência de reajustes, esse ritmo tende a se repetir no mês seguinte.',
              'Mide cuánto subió el combustible en los últimos 2 meses: cuando las refinerías locales (YPF/Axion/Shell/Puma) encadenan aumentos mensuales, ese ritmo suele repetirse al mes siguiente.',
              'Measures how much fuel rose over the last 2 months: when local refineries (YPF/Axion/Shell/Puma) enter a monthly adjustment streak, that pace tends to repeat the next month.'
            ),
          };
        case 'ict_general':
          return {
            label: tx(
              'Pressão de Custos ICT Geral',
              'Presión de Costos ICT General',
              'Overall Freight Cost Pressure (ICT)'
            ),
            description: tx(
              'Transmissão cruzada dos demais 10 rubros de custo logístico acompanhados pela FADEEAC.',
              'Transmisión cruzada de los otros 10 rubros de costo logístico relevados por FADEEAC.',
              'Cross-transmission from the other 10 logistics cost categories tracked by FADEEAC.'
            ),
          };
        case 'brent_ars':
          return {
            label: tx(
              'Petróleo Brent em ARS (Secundário)',
              'Petróleo Brent en ARS (Secundario)',
              'Brent Crude in ARS (Secondary)'
            ),
            description: tx(
              'Influência reduzida devido à autossuficiência de ~95–100% da Argentina via produção doméstica (Vaca Muerta).',
              'Influencia reducida debido a la autosuficiencia de ~95–100% de Argentina vía producción local (Vaca Muerta).',
              'Limited influence due to Argentina’s ~95–100% domestic self-sufficiency (Vaca Muerta).'
            ),
          };
        default:
          return { label: fallbackLabel, description: fallbackDesc };
      }
    };

    const translateMarketProfile = (profile: CountryMarketProfile): CountryMarketProfile => {
      if (lang === 'pt') return profile;
      const overrides: Record<
        CountryMarketProfile['code'],
        Partial<CountryMarketProfile>
      > = {
        BR:
          lang === 'es'
            ? {
                supplyBreakdownNote: '~70% refinación doméstica (Petrobras/Acelen) · ~30% importado (EE.UU./Rusia)',
                pricingRegime: 'Híbrido (Comercial Petrobras + Paridad de Importación PPI en el margen)',
                cushionMechanism: 'Sin fondo estabilizador automático — el colchón depende de la política de reajustes de Petrobras y PIS/COFINS',
                logisticsBenchmark: 'ANP Semanal + Índice NTC/SETCEPAR (Transporte Brasileño)',
                typicalLagLabel: '1 a 3 semanas (repase gradual en la bomba)',
                supplySourceNote: 'ANP / EPE — Balance Energético Nacional (~70% producción local, ~30% importación)',
              }
            : {
                supplyBreakdownNote: '~70% domestic refining (Petrobras/Acelen) · ~30% imported (US/Russia)',
                pricingRegime: 'Hybrid (Petrobras Commercial Strategy + Import Parity PPI at the margin)',
                cushionMechanism: 'No automatic stabilization fund — smoothing depends on Petrobras pricing policy & federal taxes',
                logisticsBenchmark: 'ANP Weekly Survey + NTC Freight Cost Index',
                typicalLagLabel: '1 to 3 weeks (gradual pump pass-through)',
                supplySourceNote: 'ANP / EPE — National Energy Balance (~70% local output, ~30% imports)',
              },
        MX:
          lang === 'es'
            ? {
                supplyBreakdownNote: '~35–40% refinación local (Pemex/Deer Park/Dos Bocas) · ~60–65% importado (EE.UU. USGC)',
                pricingRegime: 'Libre en surtidor con fuerte amortiguación fiscal federal (Estímulo IEPS)',
                cushionMechanism: 'Estímulo Fiscal Semanal del IEPS (SHCP) — el gobierno reduce el impuesto cuando sube el Brent para contener el precio en surtidor',
                logisticsBenchmark: 'CRE / CNE Diario + Índice CANACAR de Costos del Autotransporte',
                typicalLagLabel: '1 a 2 semanas (suavizado por el colchón IEPS)',
                cushionToggleLabel: 'Simular SIN colchón fiscal IEPS (estrés total)',
                supplySourceNote: 'SENER / EIA — México importa ~60–65% del diésel consumido vía USGC',
              }
            : {
                supplyBreakdownNote: '~35–40% local refining (Pemex/Deer Park/Dos Bocas) · ~60–65% imported (US Gulf Coast)',
                pricingRegime: 'Deregulated retail with strong federal tax cushioning (IEPS Stimulus)',
                cushionMechanism: 'Weekly IEPS Tax Stimulus (SHCP) — government cuts excise tax when Brent rises to stabilize retail diesel',
                logisticsBenchmark: 'CRE / CNE Daily Prices + CANACAR Freight Index',
                typicalLagLabel: '1 to 2 weeks (smoothed by IEPS tax cushion)',
                cushionToggleLabel: 'Simulate WITHOUT IEPS tax cushion (full stress)',
                supplySourceNote: 'SENER / EIA — Mexico imports ~60–65% of its diesel demand via USGC',
              },
        CL:
          lang === 'es'
            ? {
                supplyBreakdownNote: '95–100% dependiente de importación (crudo refinado por ENAP + diésel importado directo)',
                pricingRegime: 'Paridad de Importación (USGC) con ajustes escalonados cada 21 días (MEPCO)',
                cushionMechanism: 'MEPCO (Mecanismo de Estabilización) — mantiene el precio estable por 3 semanas y limita la variación por ventana',
                logisticsBenchmark: 'CNE Bencina en Línea + Índice INE ICT (Transporte de Carga)',
                typicalLagLabel: 'Ciclo escalonado de 21 días (rezago de 2 a 4 semanas)',
                supplySourceNote: 'CNE / ENAP — Chile importa ~98% del petróleo crudo y complementa con diésel terminado',
              }
            : {
                supplyBreakdownNote: '95–100% import-dependent (imported crude refined by ENAP + direct diesel imports)',
                pricingRegime: 'Import Parity (USGC) with stepped adjustments every 21 days (MEPCO)',
                cushionMechanism: 'MEPCO Stabilization Mechanism — holds prices flat for 3 weeks and caps each window’s price step',
                logisticsBenchmark: 'CNE Bencina en Línea + INE Freight Cost Index (ICT)',
                typicalLagLabel: '21-day stepped cycle (2 to 4-week lag)',
                supplySourceNote: 'CNE / ENAP — Chile imports ~98% of crude oil plus finished diesel',
              },
        AR:
          lang === 'es'
            ? {
                supplyBreakdownNote: '~95–100% producción doméstica (Vaca Muerta + refinerías YPF, Shell/Raízen, Axion, Puma)',
                pricingRegime: 'Doméstico (guiado por Inflación IPC, Tipo de Cambio oficial, Impuestos ICL/IDC y política YPF)',
                cushionMechanism: 'Autosuficiencia energética — el precio en pesos responde a la inflación local (IPC) y al dólar oficial mucho más que al Brent semanal',
                logisticsBenchmark: 'FADEEAC ICT (Índice de Costos del Transporte de Cargas — 11 rubros)',
                typicalLagLabel: 'Reajustes mensuales (1º de cada mes / ciclo IPC + crawling peg)',
                supplySourceNote: 'Secretaría de Energía / FADEEAC — Mercado interno autosuficiente; FADEEAC es la referencia oficial del transporte',
              }
            : {
                supplyBreakdownNote: '~95–100% domestic production (Vaca Muerta + local refineries YPF, Shell/Raízen, Axion, Puma)',
                pricingRegime: 'Domestic (driven by INDEC CPI inflation, official FX crawling peg, ICL/IDC taxes & YPF pricing)',
                cushionMechanism: 'Energy self-sufficiency — ARS prices track domestic inflation (CPI) and official FX far more than weekly Brent',
                logisticsBenchmark: 'FADEEAC ICT (Official Freight Cost Index — 11 cost categories)',
                typicalLagLabel: 'Monthly adjustments (1st of month / CPI + FX crawling peg cycle)',
                supplySourceNote: 'Secretaría de Energía / FADEEAC — Self-sufficient domestic market; FADEEAC is the logistics industry benchmark',
              },
      };
      return { ...profile, ...(overrides[profile.code] ?? {}) };
    };

    const translateDirection = (dir: string) => {
      const d = dir.toLowerCase();
      if (d === 'alta') return tx('Alta', 'Alza', 'Upward');
      if (d === 'queda') return tx('Queda', 'Baja', 'Downward');
      if (d === 'estavel' || d === 'estável') return tx('Estável', 'Estable', 'Stable');
      return tx('Neutro', 'Neutro', 'Neutral');
    };

    return {
      lang,
      setLang,
      tx,
      countryName,
      admin1Label,
      translateFeature,
      translateMarketProfile,
      translateDirection,
    };
  }, [lang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}
