import { useMemo, useRef, useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  ExternalLink,
  Eye,
  Flag,
  HelpCircle,
  Layers,
  Minus,
  RotateCcw,
  Sliders,
  Zap,
} from 'lucide-react';
import type {
  ChartEventMarker,
  FactorTimelinePoint,
  ForecastResponse,
} from '../../types';
import { formatDateBr, formatVariation } from '../../lib/format';
import { useBrazilCurrency } from '../../context/CurrencyContext';
import { useI18n } from '../../context/I18nContext';

interface ForecastSectionProps {
  data: ForecastResponse | null;
  loading: boolean;
  isDark: boolean;
  productLabel: string;
  horizon: 4 | 8 | 12;
  onChangeHorizon: (h: 4 | 8 | 12) => void;
  scenario: {
    usdTarget?: number;
    brentTarget?: number;
    shockPct: number;
    applyEventsPulse: boolean;
  };
  onChangeScenario: (next: {
    usdTarget?: number;
    brentTarget?: number;
    shockPct: number;
    applyEventsPulse: boolean;
  }) => void;
  chartMarkers: ChartEventMarker[];
}

interface UnifiedChartPoint {
  week: string;
  label: string;
  isFuture: boolean;
  actual: number | null;
  backtestPred: number | null;
  forecastPred: number | null;
  baseForecastPred: number | null;
  band80: [number, number] | null;
  band95: [number, number] | null;
  low80: number | null;
  high80: number | null;
  low95: number | null;
  high95: number | null;
  usd?: number;
  brentUsd?: number;
  eventMarker?: ChartEventMarker | null;
}

interface FloatingEventPopup {
  marker: ChartEventMarker;
  x: number;
  y: number;
}

const FACTOR_SERIES_CONFIG: Record<
  string,
  {
    dataKey: keyof FactorTimelinePoint;
    label: string;
    color: string;
    formatTick: (v: number) => string;
    formatVal: (v: number) => string;
  }
> = {
  brent_brl: {
    dataKey: 'brentBrl',
    label: 'Petróleo Brent (em R$/L)',
    color: '#F59E0B',
    formatTick: (v) => `R$ ${v.toFixed(2).replace('.', ',')}`,
    formatVal: (v) => `R$ ${v.toFixed(2).replace('.', ',')}/L`,
  },
  momentum: {
    dataKey: 'momentumPct',
    label: 'Variação das Últimas 2 Semanas na Bomba (%)',
    color: '#2563EB',
    formatTick: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
    formatVal: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2).replace('.', ',')}%`,
  },
  parity: {
    dataKey: 'parityGapPct',
    label: 'Gap de Paridade vs. Brent (%)',
    color: '#EC4899',
    formatTick: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(0)}%`,
    formatVal: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2).replace('.', ',')}%`,
  },
  season: {
    dataKey: 'seasonPct',
    label: 'Efeito da Época do Ano / Safra (% por semana)',
    color: '#8B5CF6',
    formatTick: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`,
    formatVal: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2).replace('.', ',')}%`,
  },
  ipca: {
    dataKey: 'ipcaMom',
    label: 'IPCA Mensal BCB (%)',
    color: '#06B6D4',
    formatTick: (v) => `${v.toFixed(2)}%`,
    formatVal: (v) => `${v.toFixed(2).replace('.', ',')}% a.m.`,
  },
  usd: {
    dataKey: 'usd',
    label: 'Dólar PTAX BCB (R$)',
    color: '#EA580C',
    formatTick: (v) => `R$ ${v.toFixed(2).replace('.', ',')}`,
    formatVal: (v) => `R$ ${v.toFixed(2).replace('.', ',')}`,
  },
};

export function ForecastSection({
  data,
  loading,
  isDark,
  productLabel,
  horizon,
  onChangeHorizon,
  scenario,
  onChangeScenario,
  chartMarkers,
}: ForecastSectionProps) {
  const { fmt, fmtAxis, fmtSubunitDelta, unitLabel } = useBrazilCurrency();
  const { tx, translateFeature } = useI18n();
  const [historyWindow, setHistoryWindow] = useState<36 | 52 | 104>(52);
  const [showBacktest, setShowBacktest] = useState(true);
  const [showEvents, setShowEvents] = useState(true);

  // Interactive Factor vs Real Price chart state
  const [selectedFactorKey, setSelectedFactorKey] = useState<string>('brent_brl');
  const [factorChartMode, setFactorChartMode] = useState<'overlay' | 'decomposition'>('overlay');

  // Floating mouse-following popup for hovered event markers (with clickable link bridge!)
  const [hoveredEvent, setHoveredEvent] = useState<FloatingEventPopup | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const cancelClosePopup = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const openOrMovePopup = (marker: ChartEventMarker, clientX: number, clientY: number) => {
    cancelClosePopup();
    setHoveredEvent({ marker, x: clientX, y: clientY });
  };

  const scheduleClosePopup = () => {
    cancelClosePopup();
    closeTimerRef.current = window.setTimeout(() => {
      setHoveredEvent(null);
    }, 260);
  };

  const baseUsd = data?.scenarioInputs?.baseUsd ?? 5.5;
  const baseBrent = data?.scenarioInputs?.baseBrent ?? 75;
  const activeUsd = scenario.usdTarget ?? baseUsd;
  const activeBrent = scenario.brentTarget ?? baseBrent;
  const activeShock = scenario.shockPct;
  const isCustomScenario = Boolean(data?.hasScenarioOverride);

  // Merge historical points + forecast continuation seamlessly
  const { chartData, yDomain, splitLabel, visibleMarkers } = useMemo(() => {
    if (!data?.ready || !data.history || !data.forecast || data.history.length === 0) {
      return {
        chartData: [] as UnifiedChartPoint[],
        yDomain: [5, 8] as [number, number],
        splitLabel: null as string | null,
        visibleMarkers: [] as (ChartEventMarker & { label: string })[],
      };
    }

    const slicedHistory = data.history.slice(-historyWindow);
    const lastHist = slicedHistory[slicedHistory.length - 1];

    // Map markers by week (prefer custom event if both exist on same week)
    const markerByWeek = new Map<string, ChartEventMarker>();
    for (const mk of chartMarkers) {
      const existing = markerByWeek.get(mk.week);
      if (!existing || mk.isCustom) {
        markerByWeek.set(mk.week, mk);
      }
    }

    const points: UnifiedChartPoint[] = slicedHistory.map((h, idx) => {
      const isJoinPoint = idx === slicedHistory.length - 1;
      return {
        week: h.week,
        label: h.label,
        isFuture: false,
        actual: h.actual,
        backtestPred: h.backtestPred,
        forecastPred: isJoinPoint ? h.actual : null,
        baseForecastPred: isJoinPoint ? h.actual : null,
        band80: isJoinPoint ? [h.actual, h.actual] : null,
        band95: isJoinPoint ? [h.actual, h.actual] : null,
        low80: isJoinPoint ? h.actual : null,
        high80: isJoinPoint ? h.actual : null,
        low95: isJoinPoint ? h.actual : null,
        high95: isJoinPoint ? h.actual : null,
        usd: h.usd,
        brentUsd: h.brentUsd,
        eventMarker: markerByWeek.get(h.week) ?? null,
      };
    });

    for (const f of data.forecast) {
      points.push({
        week: f.week,
        label: f.label,
        isFuture: true,
        actual: null,
        backtestPred: null,
        forecastPred: f.predicted,
        baseForecastPred: f.basePredicted,
        band80: [f.low80, f.high80],
        band95: [f.low95, f.high95],
        low80: f.low80,
        high80: f.high80,
        low95: f.low95,
        high95: f.high95,
        eventMarker: markerByWeek.get(f.week) ?? null,
      });
    }

    const vals: number[] = [];
    for (const p of points) {
      if (p.actual !== null) vals.push(p.actual);
      if (p.forecastPred !== null) vals.push(p.forecastPred);
      if (p.baseForecastPred !== null) vals.push(p.baseForecastPred);
      if (p.low95 !== null) vals.push(p.low95);
      if (p.high95 !== null) vals.push(p.high95);
    }
    const min = vals.length ? Math.min(...vals) : 5.5;
    const max = vals.length ? Math.max(...vals) : 8.0;
    const pad = Math.max(0.12, (max - min) * 0.14);

    const weekToLabel = new Map(points.map((p) => [p.week, p.label]));
    const matchedMarkers = chartMarkers
      .filter((m) => weekToLabel.has(m.week))
      .map((m) => ({ ...m, label: weekToLabel.get(m.week)! }));

    return {
      chartData: points,
      yDomain: [
        Math.max(0, Math.floor((min - pad) * 10) / 10),
        Math.ceil((max + pad) * 10) / 10,
      ] as [number, number],
      splitLabel: lastHist.label,
      visibleMarkers: matchedMarkers,
    };
  }, [data, historyWindow, chartMarkers]);

  const applyPreset = (preset: 'base' | 'optimistic' | 'stress') => {
    if (preset === 'base') {
      onChangeScenario({
        usdTarget: undefined,
        brentTarget: undefined,
        shockPct: 0,
        applyEventsPulse: false,
      });
    } else if (preset === 'optimistic') {
      onChangeScenario({
        ...scenario,
        usdTarget: Math.round(baseUsd * 0.94 * 20) / 20,
        brentTarget: Math.round(baseBrent * 0.88),
        shockPct: -2,
      });
    } else {
      onChangeScenario({
        ...scenario,
        usdTarget: Math.round(baseUsd * 1.1 * 20) / 20,
        brentTarget: Math.round(baseBrent * 1.18),
        shockPct: 4,
      });
    }
  };

  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const tickFill = isDark ? '#94A3B8' : '#64748B';
  const actualColor = isDark ? '#10B981' : '#059669';
  const forecastColor = isCustomScenario
    ? isDark
      ? '#F59E0B'
      : '#D97706'
    : isDark
      ? '#38BDF8'
      : '#2563EB';
  const baseLineColor = isDark ? '#94A3B8' : '#64748B';

  const features = data?.model?.featureImportance ?? [];
  const metrics = data?.model?.metrics;
  const headline = data?.headline;
  const eventsInf = data?.eventsInfluence;
  const factorTimeline = data?.factorTimeline ?? [];
  const factorLabelsI18n: Record<string, string> = {
    brent_brl: tx(`Petróleo Brent (em ${unitLabel})`, `Petróleo Brent (en ${unitLabel})`, `Brent Crude (in ${unitLabel})`),
    momentum: tx(
      'Variação das Últimas 2 Semanas na Bomba (%)',
      'Variación en Surtidor Últimas 2 Semanas (%)',
      'Last 2 Weeks Pump Change (%)'
    ),
    parity: tx('Gap de Paridade vs. Brent (%)', 'Brecha de Paridad vs. Brent (%)', 'Parity Gap vs. Brent (%)'),
    season: tx(
      'Efeito da Época do Ano / Safra (% por semana)',
      'Efecto de la Época del Año / Cosecha (% semanal)',
      'Time-of-Year / Harvest Effect (% per week)'
    ),
    ipca: tx('IPCA Mensal BCB (%)', 'IPCA Mensual BCB (%)', 'Monthly CPI IPCA (%)'),
    usd: tx('Dólar PTAX BCB (R$)', 'Dólar PTAX BCB (R$)', 'USD/BRL Exchange Rate (PTAX)'),
  };
  const baseFactorCfg = FACTOR_SERIES_CONFIG[selectedFactorKey] ?? FACTOR_SERIES_CONFIG.brent_brl;
  const activeFactorCfg =
    selectedFactorKey === 'brent_brl'
      ? {
          ...baseFactorCfg,
          label: factorLabelsI18n.brent_brl,
          formatTick: (v: number) => fmtAxis(v),
          formatVal: (v: number) => `${fmt(v)}/L`,
        }
      : {
          ...baseFactorCfg,
          label: factorLabelsI18n[selectedFactorKey] ?? baseFactorCfg.label,
        };
  const activeFactorMeta = features.find((f) => f.key === selectedFactorKey) ?? features[0];

  // Clamp fixed popup smoothly inside viewport
  const popupCoords = useMemo(() => {
    if (!hoveredEvent) return null;
    const cardW = 330;
    const cardH = 220;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const left =
      hoveredEvent.x + cardW + 20 > vw
        ? Math.max(12, hoveredEvent.x - cardW - 14)
        : hoveredEvent.x + 14;
    const top =
      hoveredEvent.y + cardH + 20 > vh
        ? Math.max(12, hoveredEvent.y - cardH - 12)
        : hoveredEvent.y + 12;
    return { left, top };
  }, [hoveredEvent]);

  return (
    <div className="space-y-5">
      {/* Main Grid: Predictive Chart (8 cols) + What-If Simulator (4 cols) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Predictive Growth Chart */}
        <section className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 xl:col-span-8 dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-3.5 flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                  {tx('Crescimento & Continuação Preditiva', 'Crecimiento y Proyección Predictiva', 'Price Growth & Predictive Forecast')} · {data?.scope.name ?? tx('Brasil', 'Brasil', 'Brazil')}
                </h2>
                <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                  +{horizon} {tx('semanas', 'semanas', 'weeks')}
                </span>
                {/* Layperson-friendly "?" tooltip explaining model training metrics */}
                <div className="group relative inline-flex items-center">
                  <button
                    type="button"
                    aria-label={tx('Quais métricas treinam este modelo?', '¿Qué métricas entrenan este modelo?', 'Which metrics train this model?')}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition hover:bg-sky-100 hover:text-sky-700 focus:outline-none dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-sky-500/20 dark:hover:text-sky-300"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                  </button>
                  <div className="pointer-events-none invisible absolute left-0 top-7 z-40 w-[320px] rounded-xl border border-slate-200 bg-white/98 p-3.5 text-xs opacity-0 shadow-2xl backdrop-blur-md transition-all duration-150 group-hover:visible group-hover:opacity-100 sm:w-[360px] dark:border-slate-700 dark:bg-slate-900/98">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {tx('O que o modelo usa para prever o preço?', '¿Qué usa el modelo para predecir el precio?', 'What signals does the model use?')}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {tx(
                        'Ele cruza ',
                        'Cruza ',
                        'It combines '
                      )}
                      <strong>
                        {metrics?.trainingWeeks ?? 109} {tx('semanas', 'semanas', 'weeks')}
                      </strong>{' '}
                      {tx(
                        'de histórico real com 6 sinais de mercado:',
                        'de historial real con 6 señales de mercado:',
                        'of official history with 6 market signals:'
                      )}
                    </p>
                    <ul className="mt-2 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                      <li>
                        <strong className="text-slate-800 dark:text-slate-100">
                          1. {tx('Petróleo Brent em R$:', 'Petróleo Brent en R$:', 'Brent Crude in BRL:')}
                        </strong>{' '}
                        {tx(
                          'preço do barril convertido para reais (com defasagem de 1 a 3 semanas).',
                          'precio del barril convertido a reales (con rezago de 1 a 3 semanas).',
                          'crude oil barrel converted into BRL (1 to 3-week lag).'
                        )}
                      </li>
                      <li>
                        <strong className="text-slate-800 dark:text-slate-100">
                          2. {tx('Variação das últimas 2 semanas (na bomba):', 'Variación de las últimas 2 semanas (en surtidor):', 'Last 2 weeks pump change (carry-over):')}
                        </strong>{' '}
                        {tx(
                          'mede o quanto o preço nos postos já subiu ou caiu recentemente — como os postos repassam reajustes aos poucos, um movimento iniciado costuma continuar na semana seguinte.',
                          'mide cuánto subió o bajó el precio en estaciones recientemente — como el traslado de costos es gradual, un movimiento iniciado suele continuar la semana siguiente.',
                          'measures how much station prices rose or fell over the last 2 weeks — because stations adjust gradually, a move that started tends to carry into next week.'
                        )}
                      </li>
                      <li>
                        <strong className="text-slate-800 dark:text-slate-100">
                          3. {tx('Gap de paridade:', 'Brecha de paridad:', 'Parity gap:')}
                        </strong>{' '}
                        {tx(
                          'se o preço na bomba está atrasado ou adiantado frente ao petróleo.',
                          'si el precio en surtidor está atrasado o adelantado frente al petróleo.',
                          'whether pump prices are lagging behind or ahead of crude oil.'
                        )}
                      </li>
                      <li>
                        <strong className="text-slate-800 dark:text-slate-100">
                          4. {tx('Dólar PTAX (BCB):', 'Dólar PTAX (BCB):', 'USD/BRL FX Rate (PTAX):')}
                        </strong>{' '}
                        {tx(
                          'oscilação do câmbio oficial que encarece ou barateia importações.',
                          'oscilación del tipo de cambio oficial que encarece o abarata importaciones.',
                          'official FX movements that raise or lower fuel import costs.'
                        )}
                      </li>
                      <li>
                        <strong className="text-slate-800 dark:text-slate-100">
                          5. {tx('IPCA & Época do Ano (Safra/Calendário):', 'IPCA y Época del Año (Calendario):', 'Inflation (IPCA) & Time of Year (Calendar):')}
                        </strong>{' '}
                        {tx(
                          'inflação mensal (BCB) + padrões que se repetem todo ano na mesma época (safra, pico de frete no 2º semestre e virada de ICMS) — pequenos por semana (~0,1%), mas acumulativos ao longo dos meses.',
                          'inflación mensual (BCB) + patrones anuales recurrentes (cosecha, pico logístico del 2º semestre y cambios fiscales) — pequeños por semana (~0,1%), pero acumulativos mes a mes.',
                          'monthly inflation (BCB) + recurring annual patterns (harvest hauling, H2 freight peaks & tax calendar) — small per week (~0.1%), but compounding steadily across months.'
                        )}
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {productLabel} ·{' '}
                {tx(
                  'Série oficial ANP + projeção Ensemble ML · passe o mouse nos marcadores de eventos para abrir a matéria',
                  'Serie oficial ANP + proyección Ensemble ML · pasa el mouse sobre los eventos para abrir la noticia',
                  'Official ANP series + Ensemble ML forecast · hover event markers to open the source article'
                )}
              </p>
            </div>

            {/* Chart controls */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
                {([36, 52, 104] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setHistoryWindow(w)}
                    className={`rounded-lg px-2 py-1 font-semibold transition ${
                      historyWindow === w
                        ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {w === 36 ? '9m' : w === 52 ? '12m' : '24m'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowBacktest((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition ${
                  showBacktest
                    ? 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300'
                    : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                <Eye className="h-3 w-3" />
                Backtest
              </button>

              <button
                type="button"
                onClick={() => setShowEvents((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition ${
                  showEvents
                    ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
                    : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                <Flag className="h-3 w-3" />
                Eventos ({visibleMarkers.length})
              </button>
            </div>
          </div>

          {/* Inline Legend */}
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
              Realizado (ANP)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-0.5 w-4 border-t-2 border-dashed"
                style={{ borderColor: forecastColor }}
              />
              {isCustomScenario
                ? scenario.applyEventsPulse
                  ? tx('Projeção + Eventos / Cenário', 'Proyección + Eventos / Escenario', 'Forecast + Events / Scenario')
                  : tx('Cenário Simulado ("E se?")', 'Escenario Simulado ("¿Y si?")', 'What-If Scenario')
                : tx('Previsão Base ML', 'Pronóstico Base ML', 'ML Base Forecast')}
            </span>
            {isCustomScenario && (
              <span className="inline-flex items-center gap-1.5 text-slate-400">
                <span className="inline-block h-0.5 w-4 border-t-2 border-dotted border-slate-400" />
                {tx('Previsão Base', 'Pronóstico Base', 'Base Forecast')}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-4 rounded-xs"
                style={{ backgroundColor: forecastColor, opacity: 0.25 }}
              />
              {tx('IC 80% / 95%', 'IC 80% / 95%', '80% / 95% CI')}
            </span>
            {showEvents && (
              <span className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                <span className="h-2.5 w-2.5 rounded-full border-2 border-white bg-rose-500 shadow-xs dark:border-slate-900" />
                {tx('Pin de Evento (passe o mouse)', 'Marcador de Evento (pasa el mouse)', 'Event Pin (hover)')}
              </span>
            )}
          </div>

          {/* Chart Canvas */}
          <div className="h-[340px] w-full flex-1 sm:h-[365px]">
            {loading && chartData.length === 0 ? (
              <div className="h-full w-full animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70" />
            ) : !data?.ready ? (
              <div className="flex h-full items-center justify-center rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500 dark:bg-slate-900/50 dark:text-slate-400">
                {data?.message ?? 'Carregando histórico para modelagem preditiva...'}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 12, right: 16, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickFill, fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: gridStroke }}
                    minTickGap={26}
                  />
                  <YAxis
                    domain={yDomain}
                    tick={{ fill: tickFill, fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={66}
                    tickFormatter={(v: number) => fmtAxis(v)}
                  />

                  {splitLabel && (
                    <ReferenceLine
                      x={splitLabel}
                      stroke={isDark ? '#475569' : '#94A3B8'}
                      strokeDasharray="4 4"
                      label={{
                        value: tx('Hoje / Previsão →', 'Hoy / Pronóstico →', 'Today / Forecast →'),
                        position: 'insideTopRight',
                        fill: tickFill,
                        fontSize: 10,
                        fontWeight: 700,
                      }}
                    />
                  )}

                  {showEvents &&
                    visibleMarkers.map((mk, idx) => (
                      <ReferenceLine
                        key={`${mk.week}-${idx}`}
                        x={mk.label}
                        stroke={
                          mk.isCustom
                            ? '#8B5CF6'
                            : mk.sentiment === 'alta'
                              ? '#F43F5E'
                              : '#10B981'
                        }
                        strokeOpacity={mk.isCustom ? 0.7 : 0.35}
                        strokeDasharray="2 3"
                      />
                    ))}

                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0 || hoveredEvent) return null;
                      const pt = payload[0].payload as UnifiedChartPoint;

                      return (
                        <div className="max-w-[280px] rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900 dark:text-white">
                              Semana de {formatDateBr(pt.week)}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                pt.isFuture
                                  ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
                                  : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                              }`}
                            >
                              {pt.isFuture ? 'Previsão' : 'Oficial ANP'}
                            </span>
                          </div>

                          <div className="mt-2 space-y-1.5">
                            {pt.actual !== null && (
                              <div className="flex items-center justify-between gap-4">
                                <span className="text-slate-600 dark:text-slate-300">Realizado ANP</span>
                                <strong className="font-mono-num text-sm text-emerald-700 dark:text-emerald-400">
                                  {fmt(pt.actual)}/L
                                </strong>
                              </div>
                            )}

                            {pt.backtestPred !== null && showBacktest && (
                              <div className="flex items-center justify-between gap-4">
                                <span className="text-violet-600 dark:text-violet-400">Backtest ML</span>
                                <strong className="font-mono-num text-violet-700 dark:text-violet-300">
                                  {fmt(pt.backtestPred)}/L
                                </strong>
                              </div>
                            )}

                            {pt.isFuture && pt.forecastPred !== null && (
                              <>
                                <div className="flex items-center justify-between gap-4">
                                  <span className="text-slate-600 dark:text-slate-300">
                                    {isCustomScenario ? 'Projeção Ativa' : 'Previsão ML'}
                                  </span>
                                  <strong
                                    className="font-mono-num text-sm"
                                    style={{ color: forecastColor }}
                                  >
                                    {fmt(pt.forecastPred)}/L
                                  </strong>
                                </div>
                                {isCustomScenario && pt.baseForecastPred !== null && (
                                  <div className="flex items-center justify-between gap-4 text-[11px] text-slate-500">
                                    <span>Cenário Base</span>
                                    <span className="font-mono-num">{fmt(pt.baseForecastPred)}/L</span>
                                  </div>
                                )}
                                <div className="rounded-lg bg-slate-50 px-2 py-1.5 text-[11px] text-slate-600 dark:bg-slate-800/80 dark:text-slate-300">
                                  <div className="flex justify-between">
                                    <span>IC 80%:</span>
                                    <span className="font-mono-num font-semibold">
                                      {fmt(pt.low80)} – {fmt(pt.high80)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between text-slate-400">
                                    <span>IC 95%:</span>
                                    <span className="font-mono-num">
                                      {fmt(pt.low95)} – {fmt(pt.high95)}
                                    </span>
                                  </div>
                                </div>
                              </>
                            )}

                            {!pt.isFuture && pt.usd && pt.brentUsd && (
                              <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-1.5 text-[11px] text-slate-400 dark:border-slate-800">
                                <span>Dólar: R$ {pt.usd.toFixed(2).replace('.', ',')}</span>
                                <span>Brent: US$ {pt.brentUsd.toFixed(1)}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    }}
                  />

                  <Area
                    type="monotone"
                    dataKey="band95"
                    stroke="none"
                    fill={forecastColor}
                    fillOpacity={isDark ? 0.14 : 0.11}
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="band80"
                    stroke="none"
                    fill={forecastColor}
                    fillOpacity={isDark ? 0.24 : 0.2}
                    isAnimationActive={false}
                  />

                  {/* Historical Official ANP Line with interactive hoverable Event Pins right on the curve */}
                  <Line
                    type="monotone"
                    dataKey="actual"
                    stroke={actualColor}
                    strokeWidth={2.6}
                    isAnimationActive={false}
                    dot={(dotProps: {
                      cx?: number;
                      cy?: number;
                      payload?: UnifiedChartPoint;
                      index?: number;
                    }) => {
                      const mk = dotProps.payload?.eventMarker;
                      if (!showEvents || !mk || dotProps.cx === undefined || dotProps.cy === undefined) {
                        return <g key={`empty-${dotProps.index}`} />;
                      }
                      const pinColor = mk.isCustom
                        ? '#8B5CF6'
                        : mk.sentiment === 'alta'
                          ? '#F43F5E'
                          : '#10B981';
                      return (
                        <g
                          key={`pin-${dotProps.index}`}
                          className="cursor-pointer"
                          onMouseEnter={(e) => openOrMovePopup(mk, e.clientX, e.clientY)}
                          onMouseMove={(e) => openOrMovePopup(mk, e.clientX, e.clientY)}
                          onMouseLeave={scheduleClosePopup}
                        >
                          <circle cx={dotProps.cx} cy={dotProps.cy} r={11} fill={pinColor} fillOpacity={0.18} />
                          <circle
                            cx={dotProps.cx}
                            cy={dotProps.cy}
                            r={5.5}
                            fill={pinColor}
                            stroke={isDark ? '#0F172A' : '#FFFFFF'}
                            strokeWidth={2}
                          />
                        </g>
                      );
                    }}
                    activeDot={{ r: 5, fill: actualColor, stroke: isDark ? '#0F172A' : '#FFF', strokeWidth: 2 }}
                  />

                  {showBacktest && (
                    <Line
                      type="monotone"
                      dataKey="backtestPred"
                      stroke="#8B5CF6"
                      strokeWidth={1.8}
                      strokeDasharray="3 3"
                      dot={false}
                      connectNulls={false}
                    />
                  )}

                  {isCustomScenario && (
                    <Line
                      type="monotone"
                      dataKey="baseForecastPred"
                      stroke={baseLineColor}
                      strokeWidth={1.8}
                      strokeDasharray="3 4"
                      dot={false}
                    />
                  )}

                  <Line
                    type="monotone"
                    dataKey="forecastPred"
                    stroke={forecastColor}
                    strokeWidth={2.8}
                    strokeDasharray="6 4"
                    dot={{ r: 3, fill: forecastColor, strokeWidth: 0 }}
                    activeDot={{ r: 5.5, fill: forecastColor, stroke: '#FFF', strokeWidth: 2 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Interactive Event Chips Strip (hover follows mouse with article link!) */}
          {showEvents && visibleMarkers.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
              <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                Eventos na linha do tempo (passe o mouse):
              </span>
              {visibleMarkers.slice(-7).map((m, i) => (
                <button
                  key={`${m.week}-${i}`}
                  type="button"
                  onMouseEnter={(e) => openOrMovePopup(m, e.clientX, e.clientY)}
                  onMouseMove={(e) => openOrMovePopup(m, e.clientX, e.clientY)}
                  onMouseLeave={scheduleClosePopup}
                  onClick={() => {
                    if (m.url) window.open(m.url, '_blank', 'noopener,noreferrer');
                  }}
                  className={`inline-flex max-w-[235px] items-center gap-1.5 truncate rounded-md px-2 py-1 text-[10px] font-medium transition hover:ring-1 ${
                    m.isCustom
                      ? 'bg-violet-50 text-violet-700 ring-violet-300 dark:bg-violet-500/15 dark:text-violet-300'
                      : m.sentiment === 'alta'
                        ? 'bg-rose-50 text-rose-700 ring-rose-300 dark:bg-rose-500/10 dark:text-rose-300'
                        : 'bg-emerald-50 text-emerald-700 ring-emerald-300 dark:bg-emerald-500/10 dark:text-emerald-300'
                  }`}
                >
                  <span className="font-mono-num font-bold">{m.label}</span>
                  <span className="truncate">{m.title}</span>
                  {m.url && <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-70" />}
                </button>
              ))}
            </div>
          )}

          {/* Dedicated Transparent Panel: How Events & News Influence the Prediction */}
          {eventsInf && (
            <div className="mt-3 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/50">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                    <Zap className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                      <span>Influência dos Eventos &amp; Notícias na Predição</span>
                      <span
                        className={`font-mono-num rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                          eventsInf.totalPulsePct > 0.05
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                            : eventsInf.totalPulsePct < -0.05
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                              : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        Pulso atual: {formatVariation(eventsInf.totalPulsePct)} (
                        {eventsInf.totalPulseAbs >= 0 ? '+' : '-'}
                        {fmt(Math.abs(eventsInf.totalPulseAbs))}/L)
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Notícias recentes (21d):{' '}
                      <strong className="font-mono-num">{formatVariation(eventsInf.newsPulsePct)}</strong> ·
                      Eventos registrados (35d):{' '}
                      <strong className="font-mono-num">{formatVariation(eventsInf.customPulsePct)}</strong> ·
                      Estimativa ajustada:{' '}
                      <strong className="font-mono-num text-slate-800 dark:text-slate-200">
                        {fmt(eventsInf.eventAdjustedEndPrice)}/L
                      </strong>
                    </p>
                  </div>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={scenario.applyEventsPulse}
                    onChange={(e) =>
                      onChangeScenario({ ...scenario, applyEventsPulse: e.target.checked })
                    }
                    className="h-3.5 w-3.5 accent-amber-500"
                  />
                  <span>Aplicar pulso na curva</span>
                </label>
              </div>

              {eventsInf.activeEvents.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {eventsInf.activeEvents.slice(0, 4).map((ev) => (
                    <a
                      key={ev.id}
                      href={ev.url ?? undefined}
                      target={ev.url ? '_blank' : undefined}
                      rel="noreferrer"
                      onMouseEnter={(e) =>
                        openOrMovePopup(
                          {
                            week: ev.date,
                            date: ev.date,
                            title: ev.title,
                            driver: (ev.driver as ChartEventMarker['driver']) || 'petrobras',
                            driverLabel: ev.driver,
                            sentiment: ev.sentiment,
                            isCustom: ev.isCustom,
                            source: ev.source,
                            url: ev.url,
                            impactPct: ev.contributionPct,
                            observedDelta2wPct: null,
                            observedDelta2wAbs: null,
                          },
                          e.clientX,
                          e.clientY
                        )
                      }
                      onMouseMove={(e) =>
                        openOrMovePopup(
                          {
                            week: ev.date,
                            date: ev.date,
                            title: ev.title,
                            driver: (ev.driver as ChartEventMarker['driver']) || 'petrobras',
                            driverLabel: ev.driver,
                            sentiment: ev.sentiment,
                            isCustom: ev.isCustom,
                            source: ev.source,
                            url: ev.url,
                            impactPct: ev.contributionPct,
                            observedDelta2wPct: null,
                            observedDelta2wAbs: null,
                          },
                          e.clientX,
                          e.clientY
                        )
                      }
                      onMouseLeave={scheduleClosePopup}
                      className="inline-flex max-w-[300px] items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white px-2 py-1 text-[10px] text-slate-700 transition hover:border-amber-300 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
                    >
                      <span
                        className={`font-mono-num shrink-0 font-bold ${
                          ev.contributionPct > 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : ev.contributionPct < 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {ev.contributionPct > 0 ? '+' : ''}
                        {ev.contributionPct.toFixed(2).replace('.', ',')}%
                      </span>
                      <span className="truncate">{ev.title}</span>
                      {ev.url && <ExternalLink className="h-2.5 w-2.5 shrink-0 text-slate-400" />}
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Interactive What-If Scenario Simulator */}
        <aside className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 xl:col-span-4 dark:border-slate-800 dark:bg-[#111827]">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
                  <Sliders className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {tx('Simulador "E se?"', 'Simulador "¿Qué pasaría si?"', '"What-If" Simulator')}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {tx(
                      'Teste choques de câmbio, petróleo e refinaria',
                      'Prueba shocks de tipo de cambio, petróleo y refinería',
                      'Test FX, Brent crude, and refinery/tax shocks'
                    )}
                  </p>
                </div>
              </div>

              {isCustomScenario && (
                <button
                  type="button"
                  onClick={() => applyPreset('base')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3 w-3" />
                  {tx('Base', 'Base', 'Reset')}
                </button>
              )}
            </div>

            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {tx('Horizonte da projeção', 'Horizonte de proyección', 'Forecast horizon')}
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                {([4, 8, 12] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => onChangeHorizon(h)}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                      horizon === h
                        ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {h} {tx('semanas', 'semanas', 'weeks')}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {tx('Cenários prontos', 'Escenarios predefinidos', 'Preset scenarios')}
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => applyPreset('optimistic')}
                  className="rounded-xl border border-emerald-200/90 bg-emerald-50/70 px-2 py-1.5 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-100/80 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
                >
                  {tx('Otimista', 'Optimista', 'Optimistic')}
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('base')}
                  className={`rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${
                    !isCustomScenario
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-sky-400 dark:bg-sky-500/20 dark:text-sky-200'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {tx('Base (Atual)', 'Base (Actual)', 'Base (Current)')}
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('stress')}
                  className="rounded-xl border border-rose-200/90 bg-rose-50/70 px-2 py-1.5 text-[11px] font-semibold text-rose-800 transition hover:bg-rose-100/80 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
                >
                  {tx('Estresse', 'Estrés', 'Stress')}
                </button>
              </div>
            </div>

            <div className="space-y-3.5 pt-1">
              <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/60">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {tx('Dólar PTAX (alvo)', 'Dólar PTAX (objetivo)', 'Target USD/BRL FX')}
                  </span>
                  <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                    R$ {activeUsd.toFixed(2).replace('.', ',')}
                  </span>
                </div>
                <input
                  type="range"
                  min={Math.max(3.5, Math.round((baseUsd - 1.2) * 20) / 20)}
                  max={Math.round((baseUsd + 1.5) * 20) / 20}
                  step={0.05}
                  value={activeUsd}
                  onChange={(e) =>
                    onChangeScenario({ ...scenario, usdTarget: Number(e.target.value) })
                  }
                  className="mt-2 h-1.5 w-full cursor-pointer accent-emerald-600 dark:accent-emerald-400"
                />
                <div className="mt-1 flex justify-between text-[10px] text-slate-400 tabular-nums">
                  <span>Spot BCB: R$ {baseUsd.toFixed(2).replace('.', ',')}</span>
                  <span>{formatVariation(((activeUsd - baseUsd) / baseUsd) * 100)}</span>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/60">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {tx('Petróleo Brent (barril)', 'Petróleo Brent (barril)', 'Brent Crude (barrel)')}
                  </span>
                  <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                    US$ {activeBrent.toFixed(1).replace('.', ',')}
                  </span>
                </div>
                <input
                  type="range"
                  min={Math.max(40, Math.round(baseBrent - 25))}
                  max={Math.round(baseBrent + 35)}
                  step={1}
                  value={activeBrent}
                  onChange={(e) =>
                    onChangeScenario({ ...scenario, brentTarget: Number(e.target.value) })
                  }
                  className="mt-2 h-1.5 w-full cursor-pointer accent-emerald-600 dark:accent-emerald-400"
                />
                <div className="mt-1 flex justify-between text-[10px] text-slate-400 tabular-nums">
                  <span>Spot Brent: US$ {baseBrent.toFixed(1).replace('.', ',')}</span>
                  <span>{formatVariation(((activeBrent - baseBrent) / baseBrent) * 100)}</span>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/60">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {tx('Choque Refinaria / ICMS', 'Shock Refinería / Impuestos', 'Refinery / Tax Shock')}
                  </span>
                  <span
                    className={`font-mono-num font-bold ${
                      activeShock > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : activeShock < 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {activeShock > 0 ? '+' : ''}
                    {activeShock.toFixed(1).replace('.', ',')}%
                  </span>
                </div>
                <input
                  type="range"
                  min={-10}
                  max={15}
                  step={0.5}
                  value={activeShock}
                  onChange={(e) =>
                    onChangeScenario({ ...scenario, shockPct: Number(e.target.value) })
                  }
                  className="mt-2 h-1.5 w-full cursor-pointer accent-amber-500"
                />
                <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                  <span>-10% ({tx('Alívio', 'Alivio', 'Relief')})</span>
                  <span>0%</span>
                  <span>+15% ({tx('Choque', 'Shock', 'Shock')})</span>
                </div>
              </div>
            </div>
          </div>

          {headline && (
            <div
              className={`mt-4 rounded-xl border p-3.5 ${
                isCustomScenario
                  ? 'border-amber-200 bg-amber-50/70 dark:border-amber-500/30 dark:bg-amber-500/10'
                  : 'border-slate-200 bg-slate-50/80 dark:border-slate-700/80 dark:bg-slate-800/70'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span>
                  {isCustomScenario
                    ? tx(`Projeção ativa (${horizon} sem.)`, `Proyección activa (${horizon} sem.)`, `Active scenario (${horizon} wks)`)
                    : tx(`Projeção base (${horizon} sem.)`, `Proyección base (${horizon} sem.)`, `Baseline forecast (${horizon} wks)`)}
                </span>
                <span>{formatDateBr(headline.projectedWeek)}</span>
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2">
                <span className="font-mono-num text-xl font-bold text-slate-900 dark:text-white">
                  {fmt(headline.projectedPrice)}
                  <span className="text-xs font-normal text-slate-400">/L</span>
                </span>
                <span
                  className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${
                    headline.expectedDeltaPct > 0.2
                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                      : headline.expectedDeltaPct < -0.2
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'bg-slate-200/80 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                  }`}
                >
                  {headline.expectedDeltaPct > 0.2 ? (
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  ) : headline.expectedDeltaPct < -0.2 ? (
                    <ArrowDownRight className="h-3.5 w-3.5" />
                  ) : (
                    <Minus className="h-3.5 w-3.5" />
                  )}
                  {formatVariation(headline.expectedDeltaPct)}
                </span>
              </div>
              {isCustomScenario && (
                <p className="mt-1.5 text-[11px] text-amber-900 dark:text-amber-200">
                  Diferença frente à Base ({fmt(headline.baseProjectedPrice)}):{' '}
                  <strong className="font-mono-num">
                    {headline.scenarioDiffAbs >= 0 ? '+' : '-'}
                    {fmt(Math.abs(headline.scenarioDiffAbs))}/L
                  </strong>
                </p>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* What Influences Price Most vs Least (clickable to inspect vs Real Price!) */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
              <BarChart3 className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {tx(
                  'O que Mais e Menos Influencia o Diesel',
                  'Qué Más y Menos Influye en el Diésel',
                  'Top & Bottom Diesel Price Drivers'
                )}{' '}
                ({data?.scope.name ?? tx('Brasil', 'Brasil', 'Brazil')})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  'Clique em qualquer fator para comparar sua curva com o preço real no gráfico abaixo',
                  'Haz clic en cualquier factor para comparar su curva con el precio real en el gráfico de abajo',
                  'Click any driver to overlay its curve against the actual pump price below'
                )}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {features.map((f, idx) => {
            const isTop = idx === 0;
            const isBottom = idx === features.length - 1;
            const isSelected = selectedFactorKey === f.key;
            const tr = translateFeature(f.key, f.label, f.description, { country: 'BR' });
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => {
                  setSelectedFactorKey(f.key);
                  setFactorChartMode('overlay');
                }}
                className={`w-full rounded-xl border p-3 text-left transition ${
                  isSelected
                    ? 'border-emerald-500 bg-emerald-50/50 ring-1 ring-emerald-500/25 dark:border-emerald-400 dark:bg-emerald-500/10'
                    : 'border-slate-100 bg-slate-50/60 hover:border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/40 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-md text-[11px] font-bold ${
                        isTop
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {f.rank}
                    </span>
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {tr.label}
                    </span>
                    {isTop && (
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                        {tx('Maior influência', 'Mayor influencia', 'Top driver')}
                      </span>
                    )}
                    {isBottom && features.length > 2 && (
                      <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                        {tx('Menor influência', 'Menor influencia', 'Lowest weight')}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-[11px]">
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                        f.direction === 'alta'
                          ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                          : f.direction === 'queda'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {f.direction === 'alta'
                        ? tx('Sinal: Alta', 'Señal: Alza', 'Signal: Up')
                        : f.direction === 'queda'
                          ? tx('Sinal: Queda', 'Señal: Baja', 'Signal: Down')
                          : tx('Neutro', 'Neutro', 'Neutral')}
                    </span>
                    <strong className="font-mono-num w-12 text-right text-xs text-slate-900 dark:text-white">
                      {f.weightPct.toFixed(1).replace('.', ',')}%
                    </strong>
                  </div>
                </div>

                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      isTop
                        ? 'bg-emerald-500'
                        : idx === 1
                          ? 'bg-sky-500'
                          : idx === 2
                            ? 'bg-amber-500'
                            : 'bg-slate-400 dark:bg-slate-500'
                    }`}
                    style={{ width: `${Math.max(4, Math.min(100, f.weightPct * 2.2))}%` }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {tr.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* NEW: Interactive Factor Influence vs. Real Diesel Price Chart */}
      {factorTimeline.length > 0 && (
        <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-3.5 flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
                <Layers className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                  {factorChartMode === 'overlay'
                    ? tx(
                        `Influência Comparada ao Preço Real: ${activeFactorCfg.label} × Diesel ANP`,
                        `Influencia Comparada al Precio Real: ${activeFactorCfg.label} × Diésel ANP`,
                        `Driver vs. Actual Price: ${activeFactorCfg.label} × ANP Diesel`
                      )
                    : tx(
                        `Decomposição Semanal da Influência ML (${unitLabel} por Fator) × Preço Real`,
                        `Descomposición Semanal ML (${unitLabel} por Factor) × Precio Real`,
                        `Weekly ML Attribution (${unitLabel} per Driver) × Actual Price`
                      )}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {factorChartMode === 'overlay'
                    ? tx(
                        `Visualize diretamente como ${activeFactorCfg.label.toLowerCase()} antecipa ou acompanha o preço oficial na bomba (peso ML ${activeFactorMeta?.weightPct.toFixed(1).replace('.', ',') ?? '—'}%, r = ${activeFactorMeta?.correlation.toFixed(2).replace('.', ',') ?? '—'})`,
                        `Visualiza cómo ${activeFactorCfg.label.toLowerCase()} anticipa o acompaña el precio oficial en surtidor (peso ML ${activeFactorMeta?.weightPct.toFixed(1).replace('.', ',') ?? '—'}%, r = ${activeFactorMeta?.correlation.toFixed(2).replace('.', ',') ?? '—'})`,
                        `See how ${activeFactorCfg.label.toLowerCase()} leads or tracks official pump prices (ML weight ${activeFactorMeta?.weightPct.toFixed(1) ?? '—'}%, r = ${activeFactorMeta?.correlation.toFixed(2) ?? '—'})`
                      )
                    : tx(
                        'Quanto cada variável empurrou o modelo para cima (+) ou para baixo (−) semana a semana frente ao preço realizado',
                        'Cuánto empujó cada variable el modelo hacia arriba (+) o hacia abajo (−) semana a semana',
                        'How much each driver pushed the forecast up (+) or down (−) week by week vs. actual price'
                      )}
                </p>
              </div>
            </div>

            {/* Mode Switcher */}
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setFactorChartMode('overlay')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  factorChartMode === 'overlay'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {tx('Fator vs. Preço Real', 'Factor vs. Precio Real', 'Driver vs. Actual Price')}
              </button>
              <button
                type="button"
                onClick={() => setFactorChartMode('decomposition')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  factorChartMode === 'decomposition'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {tx('Decomposição Semanal (ML)', 'Descomposición Semanal (ML)', 'Weekly Breakdown (ML)')}
              </button>
            </div>
          </div>

          {/* Quick Factor Pills in Overlay Mode */}
          {factorChartMode === 'overlay' && (
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              {features.map((f) => {
                const cfg = FACTOR_SERIES_CONFIG[f.key];
                if (!cfg) return null;
                const active = selectedFactorKey === f.key;
                const tr = translateFeature(f.key, f.label, f.description, { country: 'BR' });
                return (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setSelectedFactorKey(f.key)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-200'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: cfg.color }} />
                    {tr.label}
                    <span className="font-mono-num text-[10px] opacity-75">
                      {f.weightPct.toFixed(0)}%
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Dual-Axis Chart */}
          <div className="h-[290px] w-full sm:h-[310px]">
            <ResponsiveContainer width="100%" height="100%">
              {factorChartMode === 'overlay' ? (
                <ComposedChart data={factorTimeline} margin={{ top: 8, right: 16, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickFill, fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: gridStroke }}
                    minTickGap={26}
                  />
                  <YAxis
                    yAxisId="price"
                    domain={['auto', 'auto']}
                    tick={{ fill: actualColor, fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={66}
                    tickFormatter={(v: number) => fmtAxis(v)}
                  />
                  <YAxis
                    yAxisId="factor"
                    orientation="right"
                    domain={['auto', 'auto']}
                    tick={{ fill: activeFactorCfg.color, fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={66}
                    tickFormatter={activeFactorCfg.formatTick}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const pt = payload[0].payload as FactorTimelinePoint;
                      const factorVal = Number(pt[activeFactorCfg.dataKey]);
                      return (
                        <div className="rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95">
                          <div className="font-bold text-slate-900 dark:text-white">
                            Semana de {formatDateBr(pt.week)}
                          </div>
                          <div className="mt-2 space-y-1.5">
                            <div className="flex items-center justify-between gap-4">
                              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                                Preço Real Diesel ANP
                              </span>
                              <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                                {fmt(pt.actual)}/L
                              </strong>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: activeFactorCfg.color }}
                                />
                                {activeFactorCfg.label}
                              </span>
                              <strong
                                className="font-mono-num"
                                style={{ color: activeFactorCfg.color }}
                              >
                                {activeFactorCfg.formatVal(factorVal)}
                              </strong>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Line
                    yAxisId="price"
                    type="monotone"
                    dataKey="actual"
                    name="Preço Real Diesel ANP"
                    stroke={actualColor}
                    strokeWidth={2.6}
                    dot={false}
                  />
                  <Line
                    yAxisId="factor"
                    type="monotone"
                    dataKey={activeFactorCfg.dataKey}
                    name={activeFactorCfg.label}
                    stroke={activeFactorCfg.color}
                    strokeWidth={2.2}
                    strokeDasharray="4 3"
                    dot={false}
                  />
                </ComposedChart>
              ) : (
                <ComposedChart
                  data={factorTimeline.slice(-40)}
                  margin={{ top: 8, right: 16, left: 4, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickFill, fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: gridStroke }}
                    minTickGap={22}
                  />
                  <YAxis
                    yAxisId="contrib"
                    tick={{ fill: tickFill, fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={68}
                    tickFormatter={(v: number) => fmtSubunitDelta(v)}
                  />
                  <YAxis
                    yAxisId="price"
                    orientation="right"
                    domain={['auto', 'auto']}
                    tick={{ fill: actualColor, fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={66}
                    tickFormatter={(v: number) => fmtAxis(v)}
                  />
                  <ReferenceLine yAxisId="contrib" y={0} stroke={isDark ? '#475569' : '#94A3B8'} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const pt = payload[0].payload as FactorTimelinePoint;
                      const rows: [string, number, string][] = [
                        [tx('Petróleo Brent (R$)', 'Petróleo Brent (R$)', 'Brent Crude (BRL)'), pt.contribBrent, '#F59E0B'],
                        [
                          tx('Variação Últimas 2 Sem. (Bomba)', 'Variación Últimas 2 Sem. (Surtidor)', 'Last 2 Wks Pump Change'),
                          pt.contribMomentum,
                          '#2563EB',
                        ],
                        [tx('Gap de Paridade', 'Brecha de Paridad', 'Parity Gap'), pt.contribParity, '#EC4899'],
                        [tx('Época do Ano (Safra/Calendário)', 'Época del Año (Calendario)', 'Time of Year (Calendar)'), pt.contribSeason, '#8B5CF6'],
                        [tx('Inflação (IPCA)', 'Inflación (IPCA)', 'Inflation (IPCA)'), pt.contribIpca, '#06B6D4'],
                        [tx('Dólar PTAX isolado', 'Dólar PTAX aislado', 'USD/BRL FX (isolated)'), pt.contribUsd, '#EA580C'],
                      ];
                      return (
                        <div className="min-w-[235px] rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95">
                          <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                            <span>Semana {formatDateBr(pt.week)}</span>
                            <span className="font-mono-num text-emerald-600 dark:text-emerald-400">
                              {fmt(pt.actual)}/L
                            </span>
                          </div>
                          <div className="mt-2 space-y-1 text-[11px]">
                            {rows.map(([lbl, v, col]) => (
                              <div key={lbl} className="flex items-center justify-between gap-3">
                                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                                  <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: col }} />
                                  {lbl}
                                </span>
                                <strong
                                  className={`font-mono-num ${
                                    v > 0.001
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : v < -0.001
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-slate-400'
                                  }`}
                                >
                                  {fmtSubunitDelta(v)}
                                </strong>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar yAxisId="contrib" dataKey="contribBrent" stackId="a" fill="#F59E0B" />
                  <Bar yAxisId="contrib" dataKey="contribMomentum" stackId="a" fill="#2563EB" />
                  <Bar yAxisId="contrib" dataKey="contribParity" stackId="a" fill="#EC4899" />
                  <Bar yAxisId="contrib" dataKey="contribSeason" stackId="a" fill="#8B5CF6" />
                  <Bar yAxisId="contrib" dataKey="contribIpca" stackId="a" fill="#06B6D4" />
                  <Bar yAxisId="contrib" dataKey="contribUsd" stackId="a" fill="#EA580C" />
                  <Line
                    yAxisId="price"
                    type="monotone"
                    dataKey="actual"
                    stroke={actualColor}
                    strokeWidth={2.5}
                    dot={false}
                  />
                </ComposedChart>
              )}
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Floating Mouse-Following Event Pop-up with Clickable Article Link! */}
      {hoveredEvent && popupCoords && (
        <div
          style={{ left: popupCoords.left, top: popupCoords.top }}
          onMouseEnter={cancelClosePopup}
          onMouseLeave={scheduleClosePopup}
          className="fixed z-50 w-[330px] rounded-xl border border-slate-200 bg-white/98 p-3.5 text-xs shadow-2xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/98"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {hoveredEvent.marker.driverLabel}
              </span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                  hoveredEvent.marker.isCustom
                    ? 'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300'
                    : hoveredEvent.marker.sentiment === 'alta'
                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                      : hoveredEvent.marker.sentiment === 'queda'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {hoveredEvent.marker.isCustom
                  ? 'Evento Registrado'
                  : hoveredEvent.marker.sentiment === 'alta'
                    ? 'Pressão de Alta ↑'
                    : hoveredEvent.marker.sentiment === 'queda'
                      ? 'Pressão de Queda ↓'
                      : 'Informativo'}
              </span>
            </div>
            <span className="font-mono-num text-[10px] text-slate-400">
              {formatDateBr(hoveredEvent.marker.date)}
            </span>
          </div>

          <h4 className="mt-2 text-xs font-bold leading-snug text-slate-900 dark:text-white">
            {hoveredEvent.marker.title}
          </h4>

          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Fonte: {hoveredEvent.marker.source}
          </p>

          {hoveredEvent.marker.notes && (
            <p className="mt-1.5 rounded-lg bg-slate-50 p-2 text-[11px] text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
              {hoveredEvent.marker.notes}
            </p>
          )}

          {/* Observed / Registered Price Impact */}
          {(hoveredEvent.marker.observedDelta2wPct !== null ||
            hoveredEvent.marker.impactPct !== null) && (
            <div className="mt-2.5 flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] dark:bg-slate-800/80">
              <span className="text-slate-500 dark:text-slate-400">
                {hoveredEvent.marker.observedDelta2wPct !== null
                  ? 'Diesel nas 2 sem. após:'
                  : 'Impacto registrado na previsão:'}
              </span>
              {hoveredEvent.marker.observedDelta2wPct !== null ? (
                <strong
                  className={`font-mono-num ${
                    hoveredEvent.marker.observedDelta2wPct > 0.05
                      ? 'text-rose-600 dark:text-rose-400'
                      : hoveredEvent.marker.observedDelta2wPct < -0.05
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {formatVariation(hoveredEvent.marker.observedDelta2wPct)}
                  {hoveredEvent.marker.observedDelta2wAbs !== null &&
                    ` (${hoveredEvent.marker.observedDelta2wAbs >= 0 ? '+' : '-'}${fmt(
                      Math.abs(hoveredEvent.marker.observedDelta2wAbs)
                    )})`}
                </strong>
              ) : (
                <strong className="font-mono-num text-violet-700 dark:text-violet-300">
                  {formatVariation(hoveredEvent.marker.impactPct)}
                </strong>
              )}
            </div>
          )}

          {/* Direct Clickable Article Link */}
          {hoveredEvent.marker.url && (
            <a
              href={hoveredEvent.marker.url}
              target="_blank"
              rel="noreferrer"
              className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <span>Abrir matéria completa</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}
    </div>
  );
}
