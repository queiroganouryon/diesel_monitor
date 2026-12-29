import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  BrainCircuit,
  DollarSign,
  Eye,
  HelpCircle,
  Info,
  Minus,
  Newspaper,
  RotateCcw,
  Sliders,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  CurrencyMode,
  LatamCountryCode,
  LatamIntelligenceResponse,
  NewsDriverKey,
  NewsSentiment,
} from '../../types';
import { api } from '../../lib/api';
import {
  convertLocalPrice,
  formatDateBr,
  formatLatamPrice,
  formatVariation,
} from '../../lib/format';
import { NewsIntelSection } from '../intelligence/NewsIntelSection';
import { MarketStructureCard } from './MarketStructureCard';
import { CountryFreightRiskCard } from './CountryFreightRiskCard';
import { ArgentinaFadeeacPanel } from './ArgentinaFadeeacPanel';
import { useI18n } from '../../context/I18nContext';

interface LatamIntelligenceViewProps {
  country: LatamCountryCode;
  currency: CurrencyMode;
  admin1Code?: string;
  isDark: boolean;
  refreshTick: number;
  mode: 'user' | 'eng';
}

interface UnifiedLatamPoint {
  week: string;
  label: string;
  isFuture: boolean;
  actual: number | null;
  backtestPred: number | null;
  forecastPred: number | null;
  baseForecastPred: number | null;
  band80: [number, number] | null;
  band95: [number, number] | null;
  rawActual: number | null;
  rawBacktest: number | null;
  rawPredicted: number | null;
  rawBasePredicted: number | null;
  rawLow80: number | null;
  rawHigh80: number | null;
  rawLow95: number | null;
  rawHigh95: number | null;
}

export function LatamIntelligenceView({
  country,
  currency,
  admin1Code,
  isDark,
  refreshTick,
  mode,
}: LatamIntelligenceViewProps) {
  const { tx, translateFeature, countryName } = useI18n();
  const [horizon, setHorizon] = useState<4 | 8 | 12>(8);
  const [historyWindow, setHistoryWindow] = useState<36 | 52 | 112>(52);
  const [showBacktest, setShowBacktest] = useState(false);
  const [scenario, setScenario] = useState<{
    fxTarget?: number;
    brentTarget?: number;
    shockPct: number;
    ignoreCushion: boolean;
  }>({ shockPct: 0, ignoreCushion: false });
  const [debouncedScenario, setDebouncedScenario] = useState(scenario);
  const [driverFilter, setDriverFilter] = useState('ALL');
  const [sentimentFilter, setSentimentFilter] = useState('ALL');
  const [localRefresh, setLocalRefresh] = useState(0);

  const [data, setData] = useState<LatamIntelligenceResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setScenario({ shockPct: 0, ignoreCushion: false });
    setDriverFilter('ALL');
    setSentimentFilter('ALL');
  }, [country]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedScenario(scenario), 140);
    return () => clearTimeout(t);
  }, [scenario]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getLatamIntelligence(country, {
        admin1Code,
        horizon,
        fxTarget: debouncedScenario.fxTarget,
        brentTarget: debouncedScenario.brentTarget,
        shockPct: debouncedScenario.shockPct,
        ignoreCushion: debouncedScenario.ignoreCushion,
      })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => console.error(`Erro inteligência ${country}:`, err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [country, admin1Code, horizon, debouncedScenario, refreshTick, localRefresh]);

  const handleCreateEvent = async (payload: {
    eventDate: string;
    title: string;
    driver: NewsDriverKey;
    sentiment: NewsSentiment;
    notes?: string;
    impactPct?: number | null;
    url?: string | null;
  }) => {
    await api.createCustomEvent({ ...payload, country });
    setLocalRefresh((n) => n + 1);
  };

  const handleDeleteEvent = async (id: number) => {
    await api.deleteCustomEvent(id);
    setLocalRefresh((n) => n + 1);
  };

  const fx = data?.fxRate;
  const meta = data?.meta;
  const metrics = data?.metrics ?? null;
  const features = data?.featureImportance ?? [];
  const isMlReady = data?.mode === 'ml_ready' && Boolean(metrics);
  const baseFx = data?.scenarioInputs.baseFx ?? 20;
  const baseBrent = data?.scenarioInputs.baseBrent ?? 75;
  const activeFx = scenario.fxTarget ?? baseFx;
  const activeBrent = scenario.brentTarget ?? baseBrent;
  const activeShock = scenario.shockPct;
  const hasOverride = Boolean(data?.scenarioInputs.hasOverride);

  // Merge official historical series + continuous ML/structural forecast
  const { unifiedRows, yDomain, splitLabel } = useMemo(() => {
    if (!data?.hasData || data.currentPrice === null || !fx) {
      return {
        unifiedRows: [] as UnifiedLatamPoint[],
        yDomain: [0, 10] as [number, number],
        splitLabel: null as string | null,
      };
    }

    const rawHist = (data.history ?? []).slice(-historyWindow);
    const rows: UnifiedLatamPoint[] = [];

    if (rawHist.length > 0) {
      rawHist.forEach((h, idx) => {
        const isJoin = idx === rawHist.length - 1;
        const actConv = convertLocalPrice(h.actual, currency, fx)!;
        const btConv = h.backtestPred !== null ? convertLocalPrice(h.backtestPred, currency, fx) : null;
        rows.push({
          week: h.week,
          label: h.label,
          isFuture: false,
          actual: actConv,
          backtestPred: btConv,
          forecastPred: isJoin ? actConv : null,
          baseForecastPred: isJoin ? actConv : null,
          band80: isJoin ? [actConv, actConv] : null,
          band95: isJoin ? [actConv, actConv] : null,
          rawActual: h.actual,
          rawBacktest: h.backtestPred,
          rawPredicted: isJoin ? h.actual : null,
          rawBasePredicted: isJoin ? h.actual : null,
          rawLow80: isJoin ? h.actual : null,
          rawHigh80: isJoin ? h.actual : null,
          rawLow95: isJoin ? h.actual : null,
          rawHigh95: isJoin ? h.actual : null,
        });
      });
    } else {
      const curConv = convertLocalPrice(data.currentPrice, currency, fx)!;
      rows.push({
        week: data.currentDate ?? '',
        label: 'Hoje',
        isFuture: false,
        actual: curConv,
        backtestPred: null,
        forecastPred: curConv,
        baseForecastPred: curConv,
        band80: [curConv, curConv],
        band95: [curConv, curConv],
        rawActual: data.currentPrice,
        rawBacktest: null,
        rawPredicted: data.currentPrice,
        rawBasePredicted: data.currentPrice,
        rawLow80: data.currentPrice,
        rawHigh80: data.currentPrice,
        rawLow95: data.currentPrice,
        rawHigh95: data.currentPrice,
      });
    }

    const splitLbl = rows[rows.length - 1]?.label ?? null;

    for (const pt of data.forecast) {
      const predConv = convertLocalPrice(pt.predicted, currency, fx)!;
      const baseConv = convertLocalPrice(pt.basePredicted, currency, fx)!;
      const l80 = convertLocalPrice(pt.low80, currency, fx)!;
      const h80 = convertLocalPrice(pt.high80, currency, fx)!;
      const l95 = convertLocalPrice(pt.low95, currency, fx)!;
      const h95 = convertLocalPrice(pt.high95, currency, fx)!;
      rows.push({
        week: pt.week,
        label: pt.label,
        isFuture: true,
        actual: null,
        backtestPred: null,
        forecastPred: predConv,
        baseForecastPred: baseConv,
        band80: [l80, h80],
        band95: [l95, h95],
        rawActual: null,
        rawBacktest: null,
        rawPredicted: pt.predicted,
        rawBasePredicted: pt.basePredicted,
        rawLow80: pt.low80,
        rawHigh80: pt.high80,
        rawLow95: pt.low95,
        rawHigh95: pt.high95,
      });
    }

    const vals: number[] = [];
    for (const r of rows) {
      if (r.actual !== null) vals.push(r.actual);
      if (r.forecastPred !== null) vals.push(r.forecastPred);
      if (r.baseForecastPred !== null) vals.push(r.baseForecastPred);
      if (r.band95) {
        vals.push(r.band95[0], r.band95[1]);
      }
    }
    const min = vals.length ? Math.min(...vals) : 0;
    const max = vals.length ? Math.max(...vals) : 10;
    const pad = Math.max((max - min) * 0.14, max * 0.02);

    return {
      unifiedRows: rows,
      yDomain: [Math.max(0, min - pad), max + pad] as [number, number],
      splitLabel: splitLbl,
    };
  }, [data, currency, fx, historyWindow]);

  const filteredNews = useMemo(() => {
    if (!data?.news) return null;
    const feed = data.news.feed.filter((n) => {
      if (driverFilter !== 'ALL' && n.driver !== driverFilter) return false;
      if (sentimentFilter !== 'ALL' && n.sentiment !== sentimentFilter) return false;
      return true;
    });
    return { ...data.news, feed };
  }, [data, driverFilter, sentimentFilter]);

  const applyPreset = (preset: 'base' | 'optimistic' | 'stress') => {
    if (preset === 'base') {
      setScenario({ fxTarget: undefined, brentTarget: undefined, shockPct: 0, ignoreCushion: false });
    } else if (preset === 'optimistic') {
      setScenario({
        ...scenario,
        fxTarget: Math.round(baseFx * 0.94 * 100) / 100,
        brentTarget: Math.round(baseBrent * 0.88),
        shockPct: -2,
      });
    } else {
      setScenario({
        ...scenario,
        fxTarget: Math.round(baseFx * 1.1 * 100) / 100,
        brentTarget: Math.round(baseBrent * 1.18),
        shockPct: 4,
      });
    }
  };

  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const tickFill = isDark ? '#94A3B8' : '#64748B';
  const actualColor = isDark ? '#10B981' : '#059669';
  const forecastColor = hasOverride
    ? isDark
      ? '#F59E0B'
      : '#D97706'
    : isDark
      ? '#38BDF8'
      : '#2563EB';
  const fxStep = baseFx >= 200 ? 10 : baseFx >= 15 ? 0.25 : 0.05;

  const formatAxisTick = (v: number) => {
    if (currency === 'BRL') return `R$ ${v.toFixed(2).replace('.', ',')}`;
    if (currency === 'USD') return `US$ ${v.toFixed(2).replace('.', ',')}`;
    if (fx?.currency === 'CLP' || fx?.currency === 'ARS') return `${fx.symbol} ${Math.round(v)}`;
    return `${fx?.symbol ?? ''} ${v.toFixed(2).replace('.', ',')}`;
  };

  // Dedicated Argentina Domestic Intelligence View (FADEEAC + INDEC IPC + Local News)
  if (country === 'AR' && !data?.hasData) {
    return (
      <div className="space-y-5">
        <ArgentinaFadeeacPanel isDark={isDark} refreshTick={refreshTick} mode={mode} />
        {mode === 'user' && (
          <CountryFreightRiskCard country="AR" horizon={horizon} refreshTick={refreshTick} />
        )}
        {mode === 'user' && (
          <NewsIntelSection
            data={filteredNews}
            loading={loading}
            driverFilter={driverFilter}
            sentimentFilter={sentimentFilter}
            onChangeDriverFilter={setDriverFilter}
            onChangeSentimentFilter={setSentimentFilter}
            onCreateEvent={handleCreateEvent}
            onDeleteEvent={handleDeleteEvent}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Structural Supply & Pricing Dynamics Card (End-User Context) */}
      {mode === 'user' && data?.marketProfile && (
        <MarketStructureCard profile={data.marketProfile} countryName={meta?.name ?? country} />
      )}

      {/* Country Freight Share, Operational Risk & Recommended Actions */}
      {mode === 'user' && (
        <CountryFreightRiskCard country={country} horizon={horizon} refreshTick={refreshTick} />
      )}

      {/* Status Banner (shown in End-User mode when history is still <18w, e.g. Argentina) */}
      {mode === 'user' && data && !isMlReady && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-200/80 bg-sky-50/75 px-4 py-3 text-xs text-sky-950 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-100">
          <div className="flex items-start gap-2">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <span>
              <strong>Modo Projeção Macro/Paridade ({data.meta.name}):</strong> histórico atual com{' '}
              <strong>
                {data.accumulatedWeeks}/{data.mlThresholdWeeks} semanas
              </strong>{' '}
              para ativar o Ensemble ML completo. Enquanto isso, a projeção usa{' '}
              <strong>
                Brent em {data.meta.currency} (24 meses reais) + elasticidade de repasse (
                {data.macroKpis.elasticityPct}%)
              </strong>
              .
            </span>
          </div>
        </div>
      )}

      {/* Top 4 KPI Cards — End-User (Market Data + Forecast) vs ML Engineering Metrics */}
      {mode === 'user' ? (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {/* End-User KPI 1: Forecast Projection */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {tx('Projeção', 'Proyección', 'Forecast')} ({horizon} {tx('sem.', 'sem.', 'wks')})
              </span>
              {data?.headline && (
                <span
                  className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                    data.headline.deltaPct > 0.2
                      ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                      : data.headline.deltaPct < -0.2
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {data.headline.deltaPct > 0.2 ? (
                    <ArrowUpRight className="h-3 w-3" />
                  ) : data.headline.deltaPct < -0.2 ? (
                    <ArrowDownRight className="h-3 w-3" />
                  ) : (
                    <Minus className="h-3 w-3" />
                  )}
                  {formatVariation(data.headline.deltaPct)}
                </span>
              )}
            </div>
            <div className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
              {formatLatamPrice(data?.headline?.projectedPrice, currency, fx)}
              <span className="ml-1 text-xs font-normal text-slate-400">/L</span>
            </div>
            <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {data?.headline
                ? `${tx('Atual', 'Actual', 'Now')} ${formatLatamPrice(data.headline.currentPrice, currency, fx)} · IC 80%: ${formatLatamPrice(data.headline.low80, currency, fx)} – ${formatLatamPrice(data.headline.high80, currency, fx)}`
                : tx('Sem coleta ativa neste país', 'Sin recolección activa', 'No active survey')}
            </p>
          </div>

          {/* BI KPI 2: Brent in Local Currency & Parity Share */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {tx(`Brent em ${meta?.currency ?? ''}`, `Brent en ${meta?.currency ?? ''}`, `Brent in ${meta?.currency ?? ''}`)}
              </span>
              <TrendingUp className="h-4 w-4 text-amber-500" />
            </div>
            <div className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
              {formatLatamPrice(data?.macroKpis.brentLocalLiter, currency, fx)}
              <span className="ml-1 text-xs font-normal text-slate-400">/L</span>
            </div>
            <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {data?.macroKpis.paritySharePct !== null && data?.macroKpis.paritySharePct !== undefined
                ? `${data.macroKpis.paritySharePct.toFixed(1).replace('.', ',')}% ${tx('do preço na bomba', 'del precio en surtidor', 'of pump price')}`
                : tx('Paridade internacional', 'Paridad internacional', 'International parity')}
            </p>
          </div>

          {/* BI KPI 3: Brent & FX */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {tx(`Brent & Câmbio (${meta?.currency ?? ''})`, `Brent y Cambio (${meta?.currency ?? ''})`, `Brent & FX (${meta?.currency ?? ''})`)}
              </span>
              <DollarSign className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                {data?.macroKpis.brentUsd ? `US$ ${data.macroKpis.brentUsd.toFixed(1).replace('.', ',')}` : '—'}
              </span>
              {data?.macroKpis.fxPerUsd && (
                <span className="font-mono-num text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {meta?.currencySymbol} {data.macroKpis.fxPerUsd.toFixed(2).replace('.', ',')}
                </span>
              )}
            </div>
            <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              FX 30d:{' '}
              <strong
                className={
                  (data?.macroKpis.fxChange30dPct ?? 0) > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {formatVariation(data?.macroKpis.fxChange30dPct)}
              </strong>{' '}
              · {tx('Elasticidade:', 'Elasticidad:', 'Elasticity:')} {data?.macroKpis.elasticityPct ?? '—'}%
            </p>
          </div>

          {/* BI KPI 4: Local News Thermometer */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {tx(`Notícias Locais (${country})`, `Noticias Locales (${country})`, `Local News (${country})`)}
              </span>
              <Newspaper className="h-4 w-4 text-sky-500" />
            </div>
            <div className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
              {data?.news.thermometer.label ?? '—'}
            </div>
            <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {data?.news.thermometer
                ? `${data.news.thermometer.alta} ${tx('alta', 'alza', 'up')} ↑ · ${data.news.thermometer.queda} ${tx('queda', 'baja', 'down')} ↓ · ${data.news.thermometer.neutro} ${tx('neutras', 'neutras', 'neutral')}`
                : '—'}
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {/* Engineering KPI 1: Model Sample & Horizon */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {tx('Base de Treino & Amostra', 'Base de Entreno y Muestra', 'Training Base & Sample')}
              </span>
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                <BarChart3 className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                {data?.accumulatedWeeks ?? 0}
              </span>
              <span className="text-xs text-slate-400">
                / {data?.mlThresholdWeeks ?? 18} {tx('sem. mín.', 'sem. mín.', 'min wks')}
              </span>
            </div>
            <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {data?.historySource ?? 'Walk-Forward'} · +{horizon} {tx('sem. horizonte', 'sem. horizonte', 'wks horizon')}
            </p>
          </div>

          {/* ML KPI 2: Backtest ML Accuracy & R² */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {tx('Acurácia & Ajuste (R²)', 'Precisión y Ajuste (R²)', 'Accuracy & Fit (R²)')}
              </span>
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400">
                <BrainCircuit className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono-num text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                {isMlReady && metrics ? `${(100 - metrics.mape).toFixed(2).replace('.', ',')}%` : '—'}
              </span>
              {isMlReady && metrics && (
                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 tabular-nums dark:bg-slate-800 dark:text-slate-300">
                  R² {metrics.r2.toFixed(2).replace('.', ',')}
                </span>
              )}
            </div>
            <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {isMlReady && metrics
                ? `${metrics.trainingWeeks} ${tx('sem. treino', 'sem. entreno', 'train wks')} · ${metrics.backtestWeeks} ${tx('sem. teste', 'sem. prueba', 'test wks')}`
                : tx('Modo paridade estrutural', 'Modo paridad estructural', 'Structural parity mode')}
            </p>
          </div>

          {/* ML KPI 3: Error Metrics (MAPE / RMSE / MAE) */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {tx('Erro Backtest (MAPE)', 'Error Backtest (MAPE)', 'Backtest Error (MAPE)')}
              </span>
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                {isMlReady && metrics ? `${metrics.mape.toFixed(2).replace('.', ',')}%` : '—'}
              </span>
              {isMlReady && metrics && (
                <span className="font-mono-num text-xs font-semibold text-slate-500 dark:text-slate-400">
                  RMSE {formatLatamPrice(metrics.rmse, currency, fx)}
                </span>
              )}
            </div>
            <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {isMlReady && metrics
                ? `MAE ${formatLatamPrice(metrics.mae, currency, fx)}/L · ${data?.historySource ?? 'Walk-Forward'}`
                : '—'}
            </p>
          </div>

          {/* ML KPI 4: Directional Accuracy & Ensemble Mix */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {tx('Acerto Direcional & Ensemble', 'Acierto Direccional y Ensemble', 'Directional Hit & Ensemble')}
              </span>
              <TrendingUp className="h-4 w-4 text-emerald-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                {isMlReady && metrics ? `${metrics.directionalAccuracy.toFixed(1).replace('.', ',')}%` : '—'}
              </span>
              <span className="text-xs text-slate-400">{tx('sobe vs. cai', 'sube vs. baja', 'up vs. down')}</span>
            </div>
            <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {isMlReady && metrics
                ? `Ridge ${metrics.ridgeWeightPct}% + Holt-Winters ${metrics.holtWeightPct}%`
                : '—'}
            </p>
          </div>
        </div>
      )}

      {mode === 'user' && (
        <>
          {/* Main Grid: Historical Growth + Predictive Continuation (8 cols) + What-If Simulator (4 cols) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 xl:col-span-8 dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2.5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                  {tx('Crescimento & Continuação Preditiva', 'Crecimiento y Proyección Predictiva', 'Price Growth & Predictive Forecast')} · {countryName(country)}
                </h2>
                <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                  +{horizon} {tx('semanas', 'semanas', 'weeks')}
                </span>
                {/* Layperson "?" tooltip */}
                <div className="group relative inline-flex items-center">
                  <button
                    type="button"
                    aria-label={tx('Quais métricas treinam este modelo?', '¿Qué métricas entrenan este modelo?', 'Which metrics train this model?')}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition hover:bg-sky-100 hover:text-sky-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-sky-500/20 dark:hover:text-sky-300"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                  </button>
                  <div className="pointer-events-none invisible absolute left-0 top-7 z-40 w-[310px] rounded-xl border border-slate-200 bg-white/98 p-3.5 text-xs opacity-0 shadow-2xl backdrop-blur-md transition-all duration-150 group-hover:visible group-hover:opacity-100 sm:w-[350px] dark:border-slate-700 dark:bg-slate-900/98">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {tx(
                        `O que o modelo usa para prever (${countryName(country)})?`,
                        `¿Qué usa el modelo para predecir (${countryName(country)})?`,
                        `What signals power the ${countryName(country)} model?`
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {isMlReady && metrics
                        ? tx(
                            `Cruza ${metrics.trainingWeeks} semanas oficiais (${data?.historySource}) com 5 sinais reais:`,
                            `Cruza ${metrics.trainingWeeks} semanas oficiales (${data?.historySource}) con 5 señales reales:`,
                            `Combines ${metrics.trainingWeeks} official weeks (${data?.historySource}) with 5 real market signals:`
                          )
                        : tx(
                            'Combina o preço vigente com 24 meses de Brent internacional e câmbio local:',
                            'Combina el precio vigente con 24 meses de Brent internacional y tipo de cambio local:',
                            'Combines current pump prices with 24 months of global Brent and local FX:'
                          )}
                    </p>
                    <ul className="mt-2 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                      {country === 'CL' ? (
                        <>
                          <li>
                            <strong>1. {tx('Ciclo MEPCO 21 dias (Lags 2–4 sem.):', 'Ciclo MEPCO 21 días (Rezagos 2–4 sem.):', '21-Day MEPCO Cycle (2–4 wk lags):')}</strong>{' '}
                            {tx(
                              'captura o repasse atrasado de 3–4 semanas do Brent em CLP e do câmbio.',
                              'captura el traslado rezagado de 3–4 semanas del Brent en CLP y el tipo de cambio.',
                              'captures the 3–4 week delayed pass-through of Brent in CLP and FX.'
                            )}
                          </li>
                          <li>
                            <strong>2. {tx('Gap de paridade & gatilho MEPCO:', 'Brecha de paridad y gatillo MEPCO:', 'Parity gap & MEPCO trigger:')}</strong>{' '}
                            {tx(
                              'defasagem frente à paridade internacional (USGC) + contagem de semanas desde o último degrau.',
                              'rezago frente a la paridad internacional (USGC) + semanas desde el último escalón.',
                              'spread vs. import parity (USGC) + weeks elapsed since the last step.'
                            )}
                          </li>
                          <li>
                            <strong>3. {tx('Câmbio USD/CLP (Lags 3–4 sem.):', 'Tipo de cambio USD/CLP (Rezagos 3–4 sem.):', 'USD/CLP FX (3–4 wk lags):')}</strong>{' '}
                            {tx(
                              'oscilação cambial na janela da CNE/ENAP.',
                              'oscilación cambiaria en la ventana de la CNE/ENAP.',
                              'FX fluctuations during CNE/ENAP pricing windows.'
                            )}
                          </li>
                          <li>
                            <strong>4. {tx('Variação recente na bomba & Época do Ano:', 'Variación reciente en surtidor y Época del Año:', 'Recent pump change & Time of Year:')}</strong>{' '}
                            {tx(
                              'mede se o preço nos postos mudou entre janelas de 21 dias + padrões que se repetem todo ano na mesma época (efeito pequeno por semana, acumulativo ao longo dos meses).',
                              'mide si el precio en estaciones cambió entre ventanas de 21 días + patrones anuales recurrentes (efecto pequeño por semana, acumulativo mes a mes).',
                              'measures pump moves between 21-day windows + recurring annual calendar cycles (small per week, compounding over months).'
                            )}
                          </li>
                        </>
                      ) : (
                        <>
                          <li>
                            <strong>1. {tx(`Petróleo Brent em ${meta?.currency}:`, `Petróleo Brent en ${meta?.currency}:`, `Brent Crude in ${meta?.currency}:`)}</strong>{' '}
                            {tx(
                              'custo do barril convertido para moeda local (lags 1–3 sem.).',
                              'costo del barril convertido a moneda local (rezagos 1–3 sem.).',
                              'barrel cost converted to local currency (1–3 week lags).'
                            )}
                          </li>
                          <li>
                            <strong>2. {tx('Variação das últimas 2 semanas (na bomba):', 'Variación de las últimas 2 semanas (en surtidor):', 'Last 2 weeks pump change (carry-over):')}</strong>{' '}
                            {tx(
                              'mede o quanto o preço nos postos já subiu ou caiu recentemente — como os postos reajustam aos poucos, o movimento iniciado tende a continuar.',
                              'mide cuánto subió o bajó el precio en estaciones recientemente — como el ajuste es gradual, el movimiento iniciado suele continuar.',
                              'measures how much station prices rose or fell over the last 2 weeks — because pass-through is gradual, a started move tends to continue.'
                            )}
                          </li>
                          <li>
                            <strong>3. {tx('Gap de paridade:', 'Brecha de paridad:', 'Parity gap:')}</strong>{' '}
                            {tx(
                              'defasagem entre o preço na bomba e o petróleo.',
                              'rezago entre el precio en surtidor y el petróleo.',
                              'spread between current pump prices and Brent crude.'
                            )}
                          </li>
                          <li>
                            <strong>4. {tx(`Câmbio USD/${meta?.currency}:`, `Tipo de cambio USD/${meta?.currency}:`, `USD/${meta?.currency} FX:`)}</strong>{' '}
                            {tx(
                              'oscilação cambial frente ao dólar.',
                              'oscilación cambiaria frente al dólar.',
                              'local currency moves against the US dollar.'
                            )}
                          </li>
                          <li>
                            <strong>5. {tx('Época do Ano (Ciclo de Demanda & Calendário):', 'Época del Año (Ciclo de Demanda y Calendario):', 'Time of Year (Demand & Calendar Cycle):')}</strong>{' '}
                            {tx(
                              'padrões que se repetem todo ano na mesma época (picos logísticos, turismo e virada fiscal) — variação semanal pequena (~0,1%), mas acumulativa mês a mês.',
                              'patrones que se repiten cada año en la misma época (picos logísticos y calendario fiscal) — variación semanal pequeña (~0,1%), pero acumulativa mes a mes.',
                              'recurring annual patterns (freight peaks & tax calendar) — small per week (~0.1%), but compounding steadily across months.'
                            )}
                          </li>
                        </>
                      )}
                    </ul>
                  </div>
                </div>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {isMlReady
                  ? tx(
                      `Série histórica oficial (${data?.accumulatedWeeks} semanas) + Ensemble ML (Ridge + Holt-Winters) e IC 80% / 95%`,
                      `Serie histórica oficial (${data?.accumulatedWeeks} semanas) + Ensemble ML (Ridge + Holt-Winters) e IC 80% / 95%`,
                      `Official history (${data?.accumulatedWeeks} weeks) + Ensemble ML (Ridge + Holt-Winters) & 80% / 95% CI`
                    )
                  : tx(
                      `Baseada no preço oficial atual, Brent em ${meta?.currency} e cones IC 80% / 95%`,
                      `Basada en el precio oficial actual, Brent en ${meta?.currency} y bandas IC 80% / 95%`,
                      `Based on current official price, Brent in ${meta?.currency}, and 80% / 95% CI cones`
                    )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(data?.history?.length ?? 0) > 12 && (
                <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
                  {([36, 52, 112] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setHistoryWindow(w)}
                      className={`rounded-lg px-2 py-1 font-semibold transition ${
                        historyWindow === w
                          ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                          : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {w === 36 ? '9m' : w === 52 ? '12m' : '24m'}
                    </button>
                  ))}
                </div>
              )}

              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
                {([4, 8, 12] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setHorizon(h)}
                    className={`rounded-lg px-2 py-1 font-semibold ${
                      horizon === h
                        ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                        : 'text-slate-500'
                    }`}
                  >
                    +{h}s
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Inline Legend */}
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
              Histórico Oficial ({meta?.name})
            </span>
            {isMlReady && showBacktest && (
              <span className="inline-flex items-center gap-1.5 text-violet-600 dark:text-violet-400">
                <span className="inline-block h-0.5 w-4 border-t-2 border-dotted border-violet-500" />
                Backtest ML
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-0.5 w-4 border-t-2 border-dashed"
                style={{ borderColor: forecastColor }}
              />
              {hasOverride
                ? tx('Cenário Simulado ("E se?")', 'Escenario Simulado ("¿Y si?")', 'What-If Scenario')
                : isMlReady
                  ? tx('Previsão Base ML', 'Pronóstico Base ML', 'ML Base Forecast')
                  : tx('Projeção Macro', 'Proyección Macro', 'Macro Projection')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-4 rounded-xs"
                style={{ backgroundColor: forecastColor, opacity: 0.24 }}
              />
              {tx('IC 80% / 95%', 'IC 80% / 95%', '80% / 95% CI')}
            </span>
          </div>

          <div className="h-[340px] w-full flex-1">
            {loading && unifiedRows.length === 0 ? (
              <div className="h-full w-full animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70" />
            ) : unifiedRows.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500 dark:bg-slate-900/50">
                Sem preço base ativo para {meta?.name ?? country}. Sincronize os dados na aba Mapa &amp; Preços (ou importe o CSV oficial da Argentina) para liberar histórico e projeção.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={unifiedRows} margin={{ top: 12, right: 16, left: 6, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickFill, fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: gridStroke }}
                    minTickGap={24}
                  />
                  <YAxis
                    domain={yDomain}
                    tick={{ fill: tickFill, fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={72}
                    tickFormatter={formatAxisTick}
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
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const pt = payload[0].payload as UnifiedLatamPoint;
                      return (
                        <div className="min-w-[225px] rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95">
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
                              {pt.isFuture ? 'Previsão' : 'Oficial'}
                            </span>
                          </div>
                          <div className="mt-2 space-y-1.5">
                            {pt.rawActual !== null && (
                              <div className="flex justify-between gap-4">
                                <span className="text-slate-600 dark:text-slate-300">Realizado:</span>
                                <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                                  {formatLatamPrice(pt.rawActual, currency, fx)}/L
                                </strong>
                              </div>
                            )}
                            {pt.rawBacktest !== null && showBacktest && (
                              <div className="flex justify-between gap-4">
                                <span className="text-violet-600 dark:text-violet-400">Backtest ML:</span>
                                <strong className="font-mono-num text-violet-700 dark:text-violet-300">
                                  {formatLatamPrice(pt.rawBacktest, currency, fx)}/L
                                </strong>
                              </div>
                            )}
                            {pt.isFuture && pt.rawPredicted !== null && (
                              <>
                                <div className="flex justify-between gap-4">
                                  <span className="text-slate-600 dark:text-slate-300">
                                    {hasOverride ? 'Projeção Ativa:' : 'Previsão ML:'}
                                  </span>
                                  <strong className="font-mono-num" style={{ color: forecastColor }}>
                                    {formatLatamPrice(pt.rawPredicted, currency, fx)}/L
                                  </strong>
                                </div>
                                {hasOverride && pt.rawBasePredicted !== null && (
                                  <div className="flex justify-between gap-4 text-[11px] text-slate-500">
                                    <span>Cenário Base:</span>
                                    <span className="font-mono-num">
                                      {formatLatamPrice(pt.rawBasePredicted, currency, fx)}/L
                                    </span>
                                  </div>
                                )}
                                <div className="rounded-lg bg-slate-50 px-2 py-1 text-[11px] text-slate-600 dark:bg-slate-800/80 dark:text-slate-300">
                                  <div className="flex justify-between">
                                    <span>IC 80%:</span>
                                    <span className="font-mono-num font-semibold">
                                      {formatLatamPrice(pt.rawLow80, currency, fx)} –{' '}
                                      {formatLatamPrice(pt.rawHigh80, currency, fx)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between text-slate-400">
                                    <span>IC 95%:</span>
                                    <span className="font-mono-num">
                                      {formatLatamPrice(pt.rawLow95, currency, fx)} –{' '}
                                      {formatLatamPrice(pt.rawHigh95, currency, fx)}
                                    </span>
                                  </div>
                                </div>
                              </>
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
                  <Line
                    type="monotone"
                    dataKey="actual"
                    stroke={actualColor}
                    strokeWidth={2.6}
                    dot={false}
                    connectNulls
                    isAnimationActive={false}
                  />
                  {isMlReady && showBacktest && (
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
                  {hasOverride && (
                    <Line
                      type="monotone"
                      dataKey="baseForecastPred"
                      stroke="#94A3B8"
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
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* What-If Simulator */}
        <aside className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 xl:col-span-4 dark:border-slate-800 dark:bg-[#111827]">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
                  <Sliders className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {tx('Simulador "E se?"', 'Simulador "¿Qué pasaría si?"', '"What-If" Simulator')} ({countryName(country)})
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {tx(
                      `Câmbio ${meta?.currency}, Brent e choque fiscal/refinaria`,
                      `Tipo de cambio ${meta?.currency}, Brent y shock fiscal/refinería`,
                      `${meta?.currency} FX, Brent crude, and tax/refinery shock`
                    )}
                  </p>
                </div>
              </div>
              {hasOverride && (
                <button
                  type="button"
                  onClick={() => applyPreset('base')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                >
                  <RotateCcw className="h-3 w-3" />
                  {tx('Base', 'Base', 'Reset')}
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => applyPreset('optimistic')}
                className="rounded-xl border border-emerald-200 bg-emerald-50/70 py-1.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300"
              >
                {tx('Otimista', 'Optimista', 'Optimistic')}
              </button>
              <button
                type="button"
                onClick={() => applyPreset('base')}
                className="rounded-xl border border-slate-300 bg-slate-100 py-1.5 text-[11px] font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {tx('Base', 'Base', 'Base')}
              </button>
              <button
                type="button"
                onClick={() => applyPreset('stress')}
                className="rounded-xl border border-rose-200 bg-rose-50/70 py-1.5 text-[11px] font-semibold text-rose-800 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300"
              >
                {tx('Estresse', 'Estrés', 'Stress')}
              </button>
            </div>

            <div className="space-y-3">
              <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/60">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Câmbio ({meta?.currency}/USD)
                  </span>
                  <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                    {activeFx.toFixed(baseFx >= 100 ? 0 : 2).replace('.', ',')}
                  </span>
                </div>
                <input
                  type="range"
                  min={Math.max(1, Math.round(baseFx * 0.78))}
                  max={Math.round(baseFx * 1.3)}
                  step={fxStep}
                  value={activeFx}
                  onChange={(e) => setScenario({ ...scenario, fxTarget: Number(e.target.value) })}
                  className="mt-2 h-1.5 w-full cursor-pointer accent-emerald-600"
                />
                <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                  <span>Spot: {baseFx.toFixed(baseFx >= 100 ? 0 : 2)}</span>
                  <span>{formatVariation(((activeFx - baseFx) / baseFx) * 100)}</span>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/60">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Petróleo Brent (US$)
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
                  onChange={(e) => setScenario({ ...scenario, brentTarget: Number(e.target.value) })}
                  className="mt-2 h-1.5 w-full cursor-pointer accent-emerald-600"
                />
                <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                  <span>Spot: US$ {baseBrent.toFixed(1)}</span>
                  <span>{formatVariation(((activeBrent - baseBrent) / baseBrent) * 100)}</span>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/60">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Choque Impostos / Refinaria
                  </span>
                  <span className="font-mono-num font-bold text-slate-900 dark:text-white">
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
                  onChange={(e) => setScenario({ ...scenario, shockPct: Number(e.target.value) })}
                  className="mt-2 h-1.5 w-full cursor-pointer accent-amber-500"
                />
              </div>

              {data?.marketProfile?.hasCushionToggle && (
                <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 p-2.5 text-[11px] text-amber-950 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-100">
                  <input
                    type="checkbox"
                    checked={scenario.ignoreCushion}
                    onChange={(e) => setScenario({ ...scenario, ignoreCushion: e.target.checked })}
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-amber-600"
                  />
                  <span>
                    <strong>{data.marketProfile.cushionToggleLabel}</strong>
                    <span className="mt-0.5 block text-[10px] text-amber-800/80 dark:text-amber-300/80">
                      Elasticidade atual no simulador:{' '}
                      <strong>
                        {Math.round(
                          (scenario.ignoreCushion && data.marketProfile.noCushionElasticity
                            ? data.marketProfile.noCushionElasticity
                            : data.marketProfile.baseSimulatorElasticity) * 100
                        )}
                        %
                      </strong>
                    </span>
                  </span>
                </label>
              )}
            </div>
          </div>

          {data?.headline && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-700 dark:bg-slate-800/70">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Preço projetado em {horizon} semanas
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="font-mono-num text-xl font-bold text-slate-900 dark:text-white">
                  {formatLatamPrice(data.headline.projectedPrice, currency, fx)}/L
                </span>
                <span className="font-mono-num text-xs font-bold text-slate-600 dark:text-slate-300">
                  {formatVariation(data.headline.deltaPct)}
                </span>
              </div>
              {hasOverride && (
                <p className="mt-1 text-[11px] text-amber-800 dark:text-amber-300">
                  Diferença vs. Base: {data.headline.scenarioDiffLocal >= 0 ? '+' : '-'}
                  {formatLatamPrice(Math.abs(data.headline.scenarioDiffLocal), currency, fx)}/L
                </p>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* End-User Driver Influence (Full width 2-col grid, without raw engineering metrics) */}
      {isMlReady && metrics && features.length > 0 && (
        <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-3.5 flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
              <BarChart3 className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {tx(
                  `O que Mais e Menos Influencia o Diesel (${meta?.name})`,
                  `Qué Más y Menos Influye en el Diésel (${meta?.name})`,
                  `Top & Bottom Diesel Price Drivers (${meta?.name})`
                )}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  `Peso de cada fator de mercado calculado sobre ${metrics.trainingWeeks} semanas oficiais`,
                  `Peso de cada factor de mercado calculado sobre ${metrics.trainingWeeks} semanas oficiales`,
                  `Weight of each market driver calculated over ${metrics.trainingWeeks} official weeks`
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {features.map((f, idx) => {
              const tr = translateFeature(f.key, f.label, f.description, {
                country,
                currency: meta?.currency,
              });
              return (
                <div
                  key={f.key}
                  className="rounded-xl border border-slate-100 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/40"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-md text-[11px] font-bold ${
                          idx === 0
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {tr.label}
                      </span>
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
                      className={`h-full rounded-full ${
                        idx === 0 ? 'bg-emerald-500' : idx === 1 ? 'bg-sky-500' : idx === 2 ? 'bg-amber-500' : 'bg-slate-400'
                      }`}
                      style={{ width: `${Math.max(4, Math.min(100, f.weightPct * 2))}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{tr.description}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}

          {/* 24-Month Macro Driver Chart (Brent in Local Currency vs FX) */}
          {data && data.macroSeries.length > 0 && (
            <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
              <div className="mb-3">
                <h3 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                  {tx(
                    `Drivers Macro (24 Meses): Petróleo Brent em ${meta?.currency}/L × Câmbio (${meta?.currency}/USD)`,
                    `Drivers Macro (24 Meses): Petróleo Brent en ${meta?.currency}/L × Cambio (${meta?.currency}/USD)`,
                    `Macro Drivers (24 Months): Brent in ${meta?.currency}/L × FX (${meta?.currency}/USD)`
                  )}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tx(
                    `Série histórica real de 2 anos mostrando como petróleo internacional e câmbio pressionam o custo do diesel em ${meta?.name}`,
                    `Serie histórica real de 2 años que muestra cómo el petróleo y el tipo de cambio presionan el diésel en ${meta?.name}`,
                    `2-year actual series showing how global crude and FX drive diesel cost pressure in ${countryName(country)}`
                  )}
                </p>
              </div>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={data.macroSeries} margin={{ top: 8, right: 16, left: 6, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: tickFill, fontSize: 11 }} minTickGap={26} tickLine={false} />
                    <YAxis
                      yAxisId="brent"
                      domain={['auto', 'auto']}
                      tick={{ fill: '#F59E0B', fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={68}
                    />
                    <YAxis
                      yAxisId="fx"
                      orientation="right"
                      domain={['auto', 'auto']}
                      tick={{ fill: '#0EA5E9', fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={64}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                        borderColor: isDark ? '#334155' : '#E2E8F0',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Line
                      yAxisId="brent"
                      type="monotone"
                      dataKey="brentLocalLiter"
                      name={`Brent (${meta?.currency}/L)`}
                      stroke="#F59E0B"
                      strokeWidth={2.4}
                      dot={false}
                    />
                    <Line
                      yAxisId="fx"
                      type="monotone"
                      dataKey="fxPerUsd"
                      name={`${tx('Câmbio', 'Cambio', 'FX')} (${meta?.currency}/USD)`}
                      stroke="#0EA5E9"
                      strokeWidth={2}
                      strokeDasharray="4 3"
                      dot={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {/* Local Country News Intelligence & Custom Events Notebook */}
          <NewsIntelSection
            data={filteredNews}
            loading={loading}
            driverFilter={driverFilter}
            sentimentFilter={sentimentFilter}
            onChangeDriverFilter={setDriverFilter}
            onChangeSentimentFilter={setSentimentFilter}
            onCreateEvent={handleCreateEvent}
            onDeleteEvent={handleDeleteEvent}
          />
        </>
      )}

      {/* ML Engineering Mode: Walk-Forward Validation + Learned Feature Weights */}
      {mode === 'eng' && (
        isMlReady && metrics ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 lg:col-span-5 dark:border-slate-800 dark:bg-[#111827]">
              <div>
                <div className="mb-4 flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {tx('Validação Walk-Forward', 'Validación Walk-Forward', 'Walk-Forward Validation')} ({countryName(country)})
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {tx(
                        'Backtest fora da amostra sem vazamento futuro',
                        'Backtest fuera de muestra sin fuga de futuro',
                        'Out-of-sample backtest with zero look-ahead leakage'
                      )}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {tx('Erro Médio (MAPE)', 'Error Promedio (MAPE)', 'Mean Error (MAPE)')}
                    </span>
                    <div className="mt-1 font-mono-num text-xl font-bold text-emerald-700 dark:text-emerald-400">
                      {metrics.mape.toFixed(2).replace('.', ',')}%
                    </div>
                    <span className="text-[10px] text-slate-400">
                      MAE: {formatLatamPrice(metrics.mae, currency, fx)}/L
                    </span>
                  </div>

                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {tx('Acerto Direcional', 'Acierto Direccional', 'Directional Accuracy')}
                    </span>
                    <div className="mt-1 font-mono-num text-xl font-bold text-slate-900 dark:text-white">
                      {metrics.directionalAccuracy.toFixed(1).replace('.', ',')}%
                    </div>
                    <span className="text-[10px] text-slate-400">
                      {tx(
                        `nas ${metrics.backtestWeeks} sem. de teste`,
                        `en ${metrics.backtestWeeks} sem. de prueba`,
                        `over ${metrics.backtestWeeks} test wks`
                      )}
                    </span>
                  </div>

                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {tx('Erro Quadrático (RMSE)', 'Error Cuadrático (RMSE)', 'Root Mean Sq. Error (RMSE)')}
                    </span>
                    <div className="mt-1 font-mono-num text-xl font-bold text-slate-900 dark:text-white">
                      {formatLatamPrice(metrics.rmse, currency, fx)}
                    </div>
                    <span className="text-[10px] text-slate-400">
                      {tx('por litro (1 sem. à frente)', 'por litro (1 sem. adelante)', 'per liter (1 wk ahead)')}
                    </span>
                  </div>

                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {tx('Ajuste (R² Backtest)', 'Ajuste (R² Backtest)', 'Fit (Backtest R²)')}
                    </span>
                    <div className="mt-1 font-mono-num text-xl font-bold text-sky-700 dark:text-sky-400">
                      {metrics.r2.toFixed(2).replace('.', ',')}
                    </div>
                    <span className="text-[10px] text-slate-400">
                      {metrics.trainingWeeks} {tx('semanas oficiais', 'semanas oficiales', 'official weeks')}
                    </span>
                  </div>
                </div>

                <div className="mt-4 space-y-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-900/50">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                    <Activity className="h-3.5 w-3.5 text-violet-500" />
                    {tx('Composição ótima do Ensemble', 'Composición óptima del Ensemble', 'Optimal Ensemble Mix')}
                  </div>
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div className="bg-emerald-500" style={{ width: `${metrics.ridgeWeightPct}%` }} />
                    <div className="bg-violet-500" style={{ width: `${metrics.holtWeightPct}%` }} />
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>Ridge Multivariado ({metrics.ridgeWeightPct}%)</span>
                    <span>Holt-Winters ({metrics.holtWeightPct}%)</span>
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 lg:col-span-7 dark:border-slate-800 dark:bg-[#111827]">
              <div className="mb-3.5 flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                  <BarChart3 className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {tx(
                      `Coeficientes & Correlações Aprendidas (${meta?.name})`,
                      `Coeficientes y Correlaciones Aprendidas (${meta?.name})`,
                      `Learned Weights & Correlations (${meta?.name})`
                    )}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tx(
                      `Pesos da regressão Ridge multivariada em ${metrics.trainingWeeks} semanas oficiais`,
                      `Pesos de la regresión Ridge multivariada en ${metrics.trainingWeeks} semanas oficiales`,
                      `Multivariate Ridge regression weights over ${metrics.trainingWeeks} official weeks`
                    )}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {features.map((f, idx) => {
                  const tr = translateFeature(f.key, f.label, f.description, {
                    country,
                    currency: meta?.currency,
                  });
                  return (
                    <div
                      key={f.key}
                      className="rounded-xl border border-slate-100 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/40"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`flex h-5 w-5 items-center justify-center rounded-md text-[11px] font-bold ${
                              idx === 0
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            {tr.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px]">
                          <span className="font-mono-num text-slate-500 dark:text-slate-400">
                            r = {f.correlation.toFixed(2).replace('.', ',')}
                          </span>
                          <strong className="font-mono-num w-12 text-right text-xs text-slate-900 dark:text-white">
                            {f.weightPct.toFixed(1).replace('.', ',')}%
                          </strong>
                        </div>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full ${
                            idx === 0 ? 'bg-emerald-500' : idx === 1 ? 'bg-sky-500' : idx === 2 ? 'bg-amber-500' : 'bg-slate-400'
                          }`}
                          style={{ width: `${Math.max(4, Math.min(100, f.weightPct * 2))}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        ) : (
          <div className="flex items-start gap-2.5 rounded-2xl border border-sky-200/80 bg-sky-50/75 px-4 py-3.5 text-xs text-sky-950 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-100">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <span>
              <strong>{tx('Modo Paridade Estrutural', 'Modo Paridad Estructural', 'Structural Parity Mode')} ({meta?.name}):</strong>{' '}
              {tx(
                `histórico atual com ${data?.accumulatedWeeks ?? 0}/${data?.mlThresholdWeeks ?? 18} semanas — o pipeline Ridge + Holt-Winters será ativado automaticamente ao atingir 18 semanas locais.`,
                `histórico actual con ${data?.accumulatedWeeks ?? 0}/${data?.mlThresholdWeeks ?? 18} semanas — el pipeline Ridge + Holt-Winters se activará automáticamente al alcanzar 18 semanas locales.`,
                `currently ${data?.accumulatedWeeks ?? 0}/${data?.mlThresholdWeeks ?? 18} weeks — the Ridge + Holt-Winters pipeline activates automatically once 18 local weeks are reached.`
              )}
            </span>
          </div>
        )
      )}
    </div>
  );
}
