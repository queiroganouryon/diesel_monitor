import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Factory,
  Globe2,
  Minus,
  RefreshCw,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { CountryScope, CurrencyMode, LatamOverviewResponse } from '../../types';
import { api } from '../../lib/api';
import { formatDateBr, formatNumber, formatPrice, formatVariation } from '../../lib/format';
import { useI18n } from '../../context/I18nContext';
import { FreightRiskStrategySection } from './FreightRiskStrategySection';

interface LatamOverviewViewProps {
  currency: CurrencyMode;
  isDark: boolean;
  refreshTick: number;
  onOpenCountry: (country: CountryScope) => void;
}

const COUNTRY_COLORS: Record<string, string> = {
  BR: '#10B981',
  MX: '#2563EB',
  CL: '#F59E0B',
  AR: '#8B5CF6',
};

const ALL_COUNTRY_CODES = ['BR', 'MX', 'CL', 'AR'] as const;
type CountryCode4 = (typeof ALL_COUNTRY_CODES)[number];
type GrowthChartMode = 'base100_local' | 'price' | 'base100_usd';

export function LatamOverviewView({
  currency,
  isDark,
  refreshTick,
  onOpenCountry,
}: LatamOverviewViewProps) {
  const { tx, countryName, translateMarketProfile } = useI18n();
  const [data, setData] = useState<LatamOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [localTick, setLocalTick] = useState(0);

  // Unified Growth & Forecast Chart controls
  const [horizon, setHorizon] = useState<4 | 8 | 12>(8);
  const [historyWindow, setHistoryWindow] = useState<36 | 52 | 112>(52);
  const [chartMode, setChartMode] = useState<GrowthChartMode>('base100_local');
  const [visibleCountries, setVisibleCountries] = useState<Set<CountryCode4>>(
    () => new Set(['BR', 'MX', 'CL', 'AR'])
  );

  // In LATAM comparison view, LOCAL defaults to BRL so all 4 countries sit on the same comparable ruler!
  const compareUnit: 'BRL' | 'USD' = currency === 'USD' ? 'USD' : 'BRL';

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getLatamOverview(horizon)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => console.error('Erro LATAM overview:', err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshTick, localTick, horizon]);

  const handleSyncAll = async () => {
    setSyncing(true);
    try {
      await api.syncAllLatam();
      setLocalTick((n) => n + 1);
    } finally {
      setSyncing(false);
    }
  };

  const toggleCountry = (code: CountryCode4) => {
    setVisibleCountries((prev) => {
      const next = new Set(prev);
      if (next.has(code)) {
        if (next.size > 1) next.delete(code);
      } else {
        next.add(code);
      }
      return next;
    });
  };

  const fmtUnit = (brl: number | null, usd: number | null) => {
    if (compareUnit === 'USD') {
      return usd !== null ? `US$ ${usd.toFixed(2).replace('.', ',')}` : '—';
    }
    return brl !== null ? formatPrice(brl) : '—';
  };

  const countries = data?.countries ?? [];
  const growthSummary = data?.growthSummary ?? [];

  // Build unified multi-country Growth + Forecast chart rows dynamically for active window & mode
  const unifiedGrowthRows = useMemo(() => {
    const raw = data?.growthForecastTimeline ?? [];
    if (raw.length === 0) return [];

    // Keep last `historyWindow` historical weeks + all future forecast weeks
    const histRows = raw.filter((r) => !r.isFuture).slice(-historyWindow);
    const futureRows = raw.filter((r) => Boolean(r.isFuture));
    const sliced = [...histRows, ...futureRows];

    const unitSuffix =
      chartMode === 'base100_local'
        ? 'local'
        : chartMode === 'base100_usd'
          ? 'usd'
          : compareUnit === 'USD'
            ? 'usd'
            : 'brl';

    // Find first non-null historical anchor value per country inside selected window (for Base 100)
    const anchors: Partial<Record<CountryCode4, number>> = {};
    if (chartMode !== 'price') {
      for (const code of ALL_COUNTRY_CODES) {
        for (const r of sliced) {
          const v = r[`${code}_hist_${unitSuffix}`];
          if (typeof v === 'number' && v > 0) {
            anchors[code] = v;
            break;
          }
        }
      }
    }

    return sliced.map((r) => {
      const out: Record<string, string | number | boolean | null> = {
        week: String(r.week ?? ''),
        label: String(r.label ?? ''),
        isFuture: Boolean(r.isFuture),
      };

      for (const code of ALL_COUNTRY_CODES) {
        const hRaw = r[`${code}_hist_${unitSuffix}`];
        const pRaw = r[`${code}_pred_${unitSuffix}`];
        const hPrice =
          compareUnit === 'USD' ? r[`${code}_hist_usd`] : r[`${code}_hist_brl`];
        const pPrice =
          compareUnit === 'USD' ? r[`${code}_pred_usd`] : r[`${code}_pred_brl`];

        out[`${code}_ref_hist_price`] = typeof hPrice === 'number' ? hPrice : null;
        out[`${code}_ref_pred_price`] = typeof pPrice === 'number' ? pPrice : null;

        if (chartMode === 'price') {
          out[`${code}_hist`] = typeof hRaw === 'number' ? hRaw : null;
          out[`${code}_pred`] = typeof pRaw === 'number' ? pRaw : null;
        } else {
          const anc = anchors[code];
          out[`${code}_hist`] =
            anc && typeof hRaw === 'number' ? Math.round((hRaw / anc) * 1000) / 10 : null;
          out[`${code}_pred`] =
            anc && typeof pRaw === 'number' ? Math.round((pRaw / anc) * 1000) / 10 : null;
        }
      }
      return out;
    });
  }, [data, historyWindow, chartMode, compareUnit]);

  const activeCountriesInChart = useMemo(
    () =>
      growthSummary.filter((g) => {
        if (!visibleCountries.has(g.code)) return false;
        if (chartMode === 'price' && g.isIndexOnly) return false;
        return g.hasHistory || g.currentLocal !== null;
      }),
    [growthSummary, visibleCountries, chartMode]
  );

  const barData = countries
    .filter((c) => c.avgUsd !== null)
    .map((c) => ({
      code: c.code,
      name: c.name,
      value: compareUnit === 'USD' ? c.avgUsd! : c.avgBrl!,
      min: compareUnit === 'USD' ? c.minUsd! : c.minBrl!,
      max: compareUnit === 'USD' ? c.maxUsd! : c.maxBrl!,
      color: COUNTRY_COLORS[c.code] ?? '#64748B',
    }))
    .sort((a, b) => a.value - b.value);

  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const tickFill = isDark ? '#94A3B8' : '#64748B';

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:px-5 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
            <Globe2 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {tx(
                'Comparativo LATAM — Brasil, México, Chile e Argentina',
                'Comparativo LATAM — Brasil, México, Chile y Argentina',
                'LATAM Overview — Brazil, Mexico, Chile & Argentina'
              )}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tx(
                `Todos os países convertidos na mesma régua (${compareUnit === 'USD' ? 'Dólar US$/L' : 'Real R$/L'}) com câmbio diário real · alterne entre R$ e US$ no topo`,
                `Todos los países convertidos en la misma moneda (${compareUnit === 'USD' ? 'Dólar US$/L' : 'Real R$/L'}) con tipo de cambio diario real · cambia entre R$ y US$ arriba`,
                `All countries normalized to the same currency (${compareUnit === 'USD' ? 'US$/L' : 'R$/L'}) using live daily FX · switch R$ / US$ in the top bar`
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={syncing}
          onClick={handleSyncAll}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
          {syncing
            ? tx('Sincronizando LATAM...', 'Sincronizando LATAM...', 'Syncing LATAM...')
            : tx('Sincronizar MX, CL e AR', 'Sincronizar MX, CL y AR', 'Sync MX, CL & AR')}
        </button>
      </section>

      {/* 4 Country Comparative Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {loading && countries.length === 0
          ? [0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-[190px] animate-pulse rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]"
              />
            ))
          : countries.map((c) => {
              const online = c.avgLocal !== null;
              const arFad = c.code === 'AR' && !online ? data?.arFadeeacSummary ?? null : null;
              const gs = growthSummary.find((g) => g.code === c.code);
              const fs = data?.freightStudy?.find((f) => f.code === c.code);
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => onOpenCountry(c.code)}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 text-left shadow-2xs transition hover:border-emerald-400 hover:shadow-md dark:border-slate-800 dark:bg-[#111827] dark:hover:border-emerald-500/50"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: COUNTRY_COLORS[c.code] }}
                        />
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{countryName(c.code)}</h3>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          online && c.status === 'fallback'
                            ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300'
                            : online
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                              : arFad
                                ? 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300'
                                : 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                        }`}
                      >
                        {online && c.status === 'fallback'
                          ? `Fallback · ${formatNumber(c.stationCount)} pts`
                          : online
                            ? `${formatNumber(c.stationCount)} ${tx('postos', 'estaciones', 'stations')}`
                            : arFad
                              ? `FADEEAC · ${arFad.monthsCount}m`
                              : tx('Portal offline', 'Portal offline', 'Portal offline')}
                      </span>
                    </div>

                    <div className="mt-3 flex items-baseline gap-2">
                      <span className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                        {online
                          ? fmtUnit(c.avgBrl, c.avgUsd)
                          : arFad
                            ? formatVariation(arFad.combYtdPct)
                            : tx('Indisponível', 'No disponible', 'Unavailable')}
                      </span>
                      {online && <span className="text-xs text-slate-400">/L</span>}
                      {!online && arFad && (
                        <span className="text-[11px] font-medium text-slate-400">
                          {tx('Gasoil YTD', 'Gasoil YTD', 'Fuel YTD')}
                        </span>
                      )}
                      {(online || arFad) &&
                        gs?.forecastDeltaPct !== null &&
                        gs?.forecastDeltaPct !== undefined && (
                          <span
                            title={tx(`Previsão ML (+${horizon} sem.)`, `Proyección ML (+${horizon} sem.)`, `ML Forecast (+${horizon}w)`)}
                            className={`ml-auto inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                              gs.forecastDeltaPct > 0.2
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                                : gs.forecastDeltaPct < -0.2
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {gs.forecastDeltaPct > 0.2 ? (
                              <ArrowUpRight className="h-2.5 w-2.5" />
                            ) : gs.forecastDeltaPct < -0.2 ? (
                              <ArrowDownRight className="h-2.5 w-2.5" />
                            ) : (
                              <Minus className="h-2.5 w-2.5" />
                            )}
                            {formatVariation(gs.forecastDeltaPct)}
                          </span>
                        )}
                    </div>

                    {online ? (
                      <div className="mt-1.5 space-y-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        <div>
                          Local:{' '}
                          <strong className="font-mono-num text-slate-700 dark:text-slate-200">
                            {c.currencySymbol}{' '}
                            {c.currency === 'CLP' || c.currency === 'ARS'
                              ? formatNumber(Math.round(c.avgLocal!))
                              : c.avgLocal!.toFixed(2).replace('.', ',')}
                          </strong>{' '}
                          · {compareUnit === 'USD' ? formatPrice(c.avgBrl) : `US$ ${c.avgUsd?.toFixed(2).replace('.', ',')}`}
                        </div>
                        <div>
                          {tx('Paridade Brent:', 'Paridad Brent:', 'Brent parity:')}{' '}
                          <strong className="text-slate-700 dark:text-slate-200">
                            {c.brentSharePct?.toFixed(1).replace('.', ',')}%
                          </strong>{' '}
                          · {tx('Câmbio 30d:', 'Cambio 30d:', 'FX 30d:')} {formatVariation(c.fxChange30dPct)}
                        </div>
                      </div>
                    ) : arFad ? (
                      <div className="mt-1.5 space-y-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        <div>
                          {tx('ICT Geral:', 'ICT General:', 'Overall ICT:')}{' '}
                          <strong className="font-mono-num text-violet-700 dark:text-violet-300">
                            {formatVariation(arFad.genYtdPct)} YTD
                          </strong>{' '}
                          ({formatVariation(arFad.genMomPct)} {tx('mês', 'mes', 'MoM')})
                        </div>
                        <div>
                          IPC INDEC:{' '}
                          <strong className="text-slate-700 dark:text-slate-200">
                            {formatVariation(arFad.ipcMomPct)}/{tx('mês', 'mes', 'MoM')}
                          </strong>{' '}
                          · {tx('95% interno', '95% interno', '95% domestic')}
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 line-clamp-2 text-[11px] text-amber-700 dark:text-amber-300">
                        {c.statusMessage || tx('Clique para tentar sincronizar ou importar o CSV oficial.', 'Haz clic para sincronizar o importar el CSV oficial.', 'Click to retry sync or import the official CSV.')}
                      </p>
                    )}

                    {fs && (
                      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] dark:bg-slate-800/70">
                        <span className="text-slate-500 dark:text-slate-400">
                          {tx('Peso no frete:', 'Peso en flete:', 'Freight share:')}{' '}
                          <strong className="font-mono-num text-slate-800 dark:text-slate-100">
                            {fs.fuelShareMinPct}–{fs.fuelShareMaxPct}%
                          </strong>
                        </span>
                        {fs.projectedFreightImpactPct !== null && (
                          <span
                            className={`font-mono-num font-bold ${
                              fs.projectedFreightImpactPct > 0.25
                                ? 'text-rose-600 dark:text-rose-400'
                                : fs.projectedFreightImpactPct < -0.25
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {fs.projectedFreightImpactPct > 0 ? '+' : ''}
                            {fs.projectedFreightImpactPct.toFixed(2).replace('.', ',')}% {tx('frete', 'flete', 'freight')}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] font-semibold text-emerald-700 dark:border-slate-800 dark:text-emerald-400">
                    <span>
                      {c.latestDate
                        ? `${tx('Atualizado:', 'Actualizado:', 'Updated:')} ${formatDateBr(c.latestDate)}`
                        : arFad?.latestLabel
                          ? `${tx('Boletim FADEEAC:', 'Boletín FADEEAC:', 'FADEEAC Bulletin:')} ${arFad.latestLabel}`
                          : tx('Abrir painel', 'Abrir panel', 'Open dashboard')}
                    </span>
                    <span className="inline-flex items-center gap-1 transition group-hover:translate-x-0.5">
                      {tx('Explorar', 'Explorar', 'Explore')} <ArrowRight className="h-3 w-3" />
                    </span>
                  </div>
                </button>
              );
            })}
      </div>

      {/* HERO UNIFIED CHART: All Countries Growth (24m History) + ML Forecasts Together */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
        <div className="mb-3.5 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                  {tx(
                    'Crescimento Histórico & Previsões ML Comparadas — Todos os Países',
                    'Crecimiento Histórico y Pronósticos ML Comparados — Todos los Países',
                    'Historical Growth & ML Forecasts Compared — All Countries'
                  )}
                </h3>
                <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                  +{horizon} {tx('semanas', 'semanas', 'weeks')}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  'Linha contínua = histórico oficial realizado · Linha tracejada = projeção Ensemble ML de cada país',
                  'Línea continua = historial oficial real · Línea punteada = proyección Ensemble ML de cada país',
                  'Solid line = official realized history · Dashed line = Ensemble ML forecast for each country'
                )}{' '}
                (
                {chartMode === 'base100_local'
                  ? tx('Índice Base 100 na moeda local', 'Índice Base 100 en moneda local', 'Base 100 index in local currency')
                  : chartMode === 'base100_usd'
                    ? tx('Índice Base 100 em Dólar (US$)', 'Índice Base 100 en Dólar (US$)', 'Base 100 index in USD')
                    : tx(
                        `Preço real convertido em ${compareUnit === 'USD' ? 'US$/L' : 'R$/L'}`,
                        `Precio real convertido a ${compareUnit === 'USD' ? 'US$/L' : 'R$/L'}`,
                        `Actual price converted to ${compareUnit === 'USD' ? 'US$/L' : 'R$/L'}`
                      )}
                )
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Metric Mode Toggle */}
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setChartMode('base100_local')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  chartMode === 'base100_local'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                {tx('Base 100 (Local)', 'Base 100 (Local)', 'Base 100 (Local)')}
              </button>
              <button
                type="button"
                onClick={() => setChartMode('price')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  chartMode === 'price'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                {tx('Preço', 'Precio', 'Price')} ({compareUnit === 'USD' ? 'US$/L' : 'R$/L'})
              </button>
              <button
                type="button"
                onClick={() => setChartMode('base100_usd')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  chartMode === 'base100_usd'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                Base 100 (US$)
              </button>
            </div>

            {/* History Window */}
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

            {/* Forecast Horizon */}
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
              {([4, 8, 12] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setHorizon(h)}
                  className={`rounded-lg px-2 py-1 font-semibold transition ${
                    horizon === h
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                >
                  +{h}s
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Interactive Country Toggle Pills with Forecast Delta Badges */}
        {growthSummary.length > 0 && (
          <div className="mb-3.5 flex flex-wrap items-center gap-2">
            {growthSummary.map((g) => {
              const hasSeries = g.currentLocal !== null || (g.isIndexOnly && g.hasHistory);
              const disabledForMode = !hasSeries || (chartMode === 'price' && Boolean(g.isIndexOnly));
              const active = visibleCountries.has(g.code) && !disabledForMode;
              const color = COUNTRY_COLORS[g.code];
              return (
                <button
                  key={g.code}
                  type="button"
                  disabled={disabledForMode}
                  title={
                    chartMode === 'price' && g.isIndexOnly
                      ? 'Argentina exibe índice FADEEAC nos modos Base 100 (importe o CSV da Res. 314/2016 para preço em R$/L)'
                      : undefined
                  }
                  onClick={() => toggleCountry(g.code)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs transition ${
                    disabledForMode
                      ? 'cursor-not-allowed border-dashed border-slate-200 bg-slate-50/50 text-slate-400 opacity-60 dark:border-slate-800 dark:bg-slate-900/40'
                      : active
                        ? 'border-slate-300 bg-slate-50 text-slate-900 shadow-2xs dark:border-slate-600 dark:bg-slate-800 dark:text-white'
                        : 'border-slate-200/80 text-slate-400 hover:border-slate-300 dark:border-slate-800 dark:text-slate-500'
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: active ? color : '#94A3B8' }}
                  />
                  <span className="font-bold">{g.name}</span>
                  {hasSeries ? (
                    <>
                      {g.isIndexOnly ? (
                        <span className="text-[10px] font-medium text-violet-600 dark:text-violet-300">
                          {chartMode === 'price' ? 'apenas Base 100' : 'Índice FADEEAC'}
                        </span>
                      ) : (
                        <span className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                          {fmtUnit(g.currentBrl, g.currentUsd)} →{' '}
                          <strong className="text-slate-800 dark:text-slate-100">
                            {fmtUnit(g.projectedBrl, g.projectedUsd)}
                          </strong>
                        </span>
                      )}
                      {g.forecastDeltaPct !== null && (
                        <span
                          className={`font-mono-num rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            g.forecastDeltaPct > 0.2
                              ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                              : g.forecastDeltaPct < -0.2
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                : 'bg-slate-200/80 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {formatVariation(g.forecastDeltaPct)}
                          {g.projectedDeltaUsd !== null && g.projectedDeltaUsd !== undefined && (
                            <span className="ml-1 opacity-80">
                              ({g.projectedDeltaUsd >= 0 ? '+' : '-'}${Math.abs(g.projectedDeltaUsd).toFixed(2)})
                            </span>
                          )}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-[10px]">sem dados</span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Unified Multi-Country Chart Canvas */}
        <div className="h-[340px] w-full sm:h-[370px]">
          {loading && unifiedGrowthRows.length === 0 ? (
            <div className="h-full w-full animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70" />
          ) : unifiedGrowthRows.length === 0 ? (
            <div className="flex h-full items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-500 dark:bg-slate-900/50">
              Carregando séries históricas e previsões LATAM...
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={unifiedGrowthRows} margin={{ top: 12, right: 18, left: 6, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: tickFill, fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: gridStroke }}
                  minTickGap={26}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  tick={{ fill: tickFill, fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={chartMode === 'price' ? 68 : 48}
                  tickFormatter={(v: number) =>
                    chartMode === 'price'
                      ? compareUnit === 'USD'
                        ? `US$ ${v.toFixed(2).replace('.', ',')}`
                        : `R$ ${v.toFixed(2).replace('.', ',')}`
                      : `${v.toFixed(0)}`
                  }
                />
                {chartMode !== 'price' && (
                  <ReferenceLine y={100} stroke={isDark ? '#475569' : '#CBD5E1'} strokeDasharray="3 3" />
                )}
                {data?.splitWeekLabel && unifiedGrowthRows.length > 0 && (
                  <ReferenceArea
                    x1={data.splitWeekLabel}
                    x2={String(unifiedGrowthRows[unifiedGrowthRows.length - 1].label ?? '')}
                    fill={isDark ? '#38BDF8' : '#0EA5E9'}
                    fillOpacity={isDark ? 0.08 : 0.06}
                    label={{
                      value: tx(`ZONA DE PROJEÇÃO (+${horizon}s)`, `ZONA PROYECCIÓN (+${horizon}s)`, `FORECAST ZONE (+${horizon}w)`),
                      position: 'insideTop',
                      fill: isDark ? '#7DD3FC' : '#0369A1',
                      fontSize: 10,
                      fontWeight: 700,
                    }}
                  />
                )}
                {data?.splitWeekLabel && (
                  <ReferenceLine
                    x={data.splitWeekLabel}
                    stroke={isDark ? '#64748B' : '#94A3B8'}
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    label={{
                      value: tx('Histórico | Previsão →', 'Historial | Proyección →', 'History | Forecast →'),
                      position: 'insideBottomLeft',
                      fill: tickFill,
                      fontSize: 10,
                      fontWeight: 700,
                    }}
                  />
                )}
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0].payload as Record<string, string | number | boolean | null>;
                    const isFut = Boolean(row.isFuture);

                    const items = activeCountriesInChart
                      .map((g) => {
                        const rawVal = isFut ? row[`${g.code}_pred`] : row[`${g.code}_hist`];
                        const fallbackVal = !isFut ? row[`${g.code}_pred`] : null;
                        const val = typeof rawVal === 'number' ? rawVal : typeof fallbackVal === 'number' ? fallbackVal : null;
                        const refP = isFut
                          ? row[`${g.code}_ref_pred_price`]
                          : row[`${g.code}_ref_hist_price`];
                        return {
                          code: g.code,
                          name: g.name,
                          color: COUNTRY_COLORS[g.code],
                          val,
                          refPrice: typeof refP === 'number' ? refP : null,
                        };
                      })
                      .filter((i) => i.val !== null)
                      .sort((a, b) => (b.val ?? 0) - (a.val ?? 0));

                    return (
                      <div className="min-w-[240px] rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-white">
                            Semana de {formatDateBr(String(row.week ?? ''))}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                              isFut
                                ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
                                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                            }`}
                          >
                            {isFut ? 'Previsão ML' : 'Realizado'}
                          </span>
                        </div>
                        <div className="mt-2 space-y-1.5">
                          {items.map((it) => (
                            <div key={it.code} className="flex items-center justify-between gap-4">
                              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                                <span
                                  className="h-2.5 w-2.5 rounded-full"
                                  style={{ backgroundColor: it.color }}
                                />
                                {it.name}
                              </span>
                              <span className="font-mono-num text-right">
                                <strong className="text-slate-900 dark:text-white">
                                  {chartMode === 'price'
                                    ? compareUnit === 'USD'
                                      ? `US$ ${it.val!.toFixed(2).replace('.', ',')}/L`
                                      : `R$ ${it.val!.toFixed(2).replace('.', ',')}/L`
                                    : `${it.val!.toFixed(1).replace('.', ',')} (${it.val! >= 100 ? '+' : ''}${(it.val! - 100).toFixed(1).replace('.', ',')}%)`}
                                </strong>
                                {chartMode !== 'price' && it.refPrice !== null && (
                                  <span className="ml-1.5 text-[10px] text-slate-400">
                                    {compareUnit === 'USD'
                                      ? `US$ ${it.refPrice.toFixed(2).replace('.', ',')}`
                                      : `R$ ${it.refPrice.toFixed(2).replace('.', ',')}`}
                                  </span>
                                )}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  }}
                />
                {activeCountriesInChart.map((g) => {
                  const color = COUNTRY_COLORS[g.code];
                  return (
                    <Line
                      key={`${g.code}-hist`}
                      type="monotone"
                      dataKey={`${g.code}_hist`}
                      name={`${g.name} (Realizado)`}
                      stroke={color}
                      strokeWidth={2.6}
                      dot={false}
                      connectNulls
                      isAnimationActive={false}
                    />
                  );
                })}
                {activeCountriesInChart.map((g) => {
                  const color = COUNTRY_COLORS[g.code];
                  return (
                    <Line
                      key={`${g.code}-pred`}
                      type="monotone"
                      dataKey={`${g.code}_pred`}
                      name={`${g.name} (Previsão ML)`}
                      stroke={color}
                      strokeWidth={2.5}
                      strokeDasharray="6 4"
                      dot={{ r: 2.5, fill: color, strokeWidth: 0 }}
                      activeDot={{ r: 5, fill: color, stroke: '#FFFFFF', strokeWidth: 2 }}
                      connectNulls
                      isAnimationActive={false}
                    />
                  );
                })}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* Documented Fuel-to-Freight Study, Operational Risk Matrix & Strategic Actions (with Optional AI Advisor) */}
      {data?.freightStudy && data?.riskMatrix && data?.strategicPlaybook && (
        <FreightRiskStrategySection
          freightStudy={data.freightStudy}
          riskMatrix={data.riskMatrix}
          strategicPlaybook={data.strategicPlaybook}
          horizon={horizon}
        />
      )}

      {/* Structural Supply & Pricing Dynamics Comparison Table (4 Countries) */}
      {data?.marketProfiles && data.marketProfiles.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-3.5 sm:px-5 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <Factory className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {tx(
                    'Dinâmica Estrutural de Oferta & Formação de Preço na LATAM',
                    'Dinámica Estructural de Oferta y Formación de Precio en LATAM',
                    'LATAM Structural Supply & Pricing Dynamics'
                  )}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tx(
                    'Por que cada país reage diferente ao petróleo: autossuficiência vs. importação, amortecedores fiscais e indicador de compras logísticas',
                    'Por qué cada país reacciona distinto al petróleo: autosuficiencia vs. importación, amortiguadores fiscales e indicador logístico',
                    'Why each country reacts differently to Brent: self-sufficiency vs. imports, tax cushions & freight benchmarks'
                  )}
                </p>
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                  <th className="px-4 py-2.5">{tx('País', 'País', 'Country')}</th>
                  <th className="px-3 py-2.5">{tx('Produção Interna vs. Importado', 'Producción Local vs. Importado', 'Domestic vs. Imported Supply')}</th>
                  <th className="px-3 py-2.5">{tx('Regime / Amortecedor', 'Régimen / Amortiguador', 'Regime / Cushion')}</th>
                  <th className="px-3 py-2.5 text-right">{tx('Beta 4s (Brent)', 'Beta 4s (Brent)', '4w Beta (Brent)')}</th>
                  <th className="px-3 py-2.5">{tx('Defasagem Repasse', 'Rezago Traslado', 'Pass-Through Lag')}</th>
                  <th className="px-4 py-2.5">{tx('Referência Compras Logísticas', 'Referencia Compras Logísticas', 'Procurement Benchmark')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {data.marketProfiles.map((rawP) => {
                  const p = translateMarketProfile(rawP);
                  const cname = countryName(p.code);
                  return (
                    <tr
                      key={p.code}
                      onClick={() => onOpenCountry(p.code)}
                      className="cursor-pointer transition hover:bg-slate-50/90 dark:hover:bg-slate-800/40"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-bold text-slate-900 dark:text-white">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: COUNTRY_COLORS[p.code] }}
                          />
                          {cname}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="w-[175px]">
                          <div className="mb-1 flex justify-between text-[10px] font-semibold tabular-nums">
                            <span className="text-emerald-700 dark:text-emerald-400">
                              {p.domesticSupplyPct}% {tx('int.', 'loc.', 'dom.')}
                            </span>
                            <span className="text-amber-700 dark:text-amber-400">
                              {p.importDependencyPct}% imp.
                            </span>
                          </div>
                          <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div className="bg-emerald-500" style={{ width: `${p.domesticSupplyPct}%` }} />
                            <div className="bg-amber-500" style={{ width: `${p.importDependencyPct}%` }} />
                          </div>
                        </div>
                      </td>
                      <td className="max-w-[230px] px-3 py-3 text-[11px] text-slate-700 dark:text-slate-300">
                        {p.cushionMechanism}
                      </td>
                      <td className="font-mono-num whitespace-nowrap px-3 py-3 text-right font-bold text-slate-800 dark:text-slate-200">
                        {p.empiricalBeta4w !== null
                          ? p.empiricalBeta4w.toFixed(2).replace('.', ',')
                          : tx('Doméstico', 'Doméstico', 'Domestic')}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-[11px] text-slate-600 dark:text-slate-300">
                        {p.typicalLagLabel}
                        {p.dominantLagWeeks !== null && (
                          <span className="ml-1 font-mono-num text-[10px] text-slate-400">
                            (L{p.dominantLagWeeks})
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                        {p.logisticsBenchmark}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Charts Row: Country Price Comparison + 24m Brent-in-Local-Currency Base 100 */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Bar Chart */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 xl:col-span-5 dark:border-slate-800 dark:bg-[#111827]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {tx(
              `Preço Médio do Diesel na América Latina (${compareUnit === 'USD' ? 'US$/L' : 'R$/L'})`,
              `Precio Promedio del Diésel en América Latina (${compareUnit === 'USD' ? 'US$/L' : 'R$/L'})`,
              `Average Diesel Price in LATAM (${compareUnit === 'USD' ? 'US$/L' : 'R$/L'})`
            )}
          </h3>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            {tx(
              'Comparação direta convertida pelo câmbio spot oficial',
              'Comparación directa convertida al tipo de cambio spot oficial',
              'Direct cross-country comparison at live spot FX'
            )}
          </p>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData} layout="vertical" margin={{ top: 8, right: 24, left: 10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: tickFill, fontSize: 11 }}
                  tickFormatter={(v: number) =>
                    compareUnit === 'USD' ? `US$ ${v.toFixed(2)}` : `R$ ${v.toFixed(2)}`
                  }
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={80}
                  tick={{ fill: tickFill, fontSize: 12, fontWeight: 600 }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  formatter={(v: number) => [
                    compareUnit === 'USD'
                      ? `US$ ${v.toFixed(2).replace('.', ',')}/L`
                      : `R$ ${v.toFixed(2).replace('.', ',')}/L`,
                    'Preço Médio',
                  ]}
                  contentStyle={{
                    backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                    borderColor: isDark ? '#334155' : '#E2E8F0',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="value" radius={[0, 8, 8, 0]} barSize={32}>
                  {barData.map((b) => (
                    <Cell key={b.code} fill={b.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 24m Brent in Local Currencies Base 100 */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 xl:col-span-7 dark:border-slate-800 dark:bg-[#111827]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {tx(
              'Pressão Cambial do Petróleo Brent por País (Índice Base 100 · 24 Meses)',
              'Presión Cambiaria del Petróleo Brent por País (Índice Base 100 · 24 Meses)',
              'Brent Crude FX Pressure by Country (Base 100 Index · 24 Months)'
            )}
          </h3>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            {tx(
              'Evolução do custo do barril Brent convertido em BRL, MXN, CLP e ARS frente ao Brent em USD',
              'Evolución del costo del barril Brent convertido en BRL, MXN, CLP y ARS frente al Brent en USD',
              '24-month trajectory of Brent crude converted to BRL, MXN, CLP & ARS vs. USD Brent'
            )}
          </p>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data?.brentBase100Series ?? []} margin={{ top: 8, right: 16, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: tickFill, fontSize: 10 }} minTickGap={26} tickLine={false} />
                <YAxis domain={['auto', 'auto']} tick={{ fill: tickFill, fontSize: 10 }} tickLine={false} axisLine={false} width={44} />
                <ReferenceLine y={100} stroke="#94A3B8" strokeDasharray="4 4" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                    borderColor: isDark ? '#334155' : '#E2E8F0',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Line type="monotone" dataKey="BR" name="Brasil (BRL)" stroke="#10B981" strokeWidth={2.3} dot={false} />
                <Line type="monotone" dataKey="MX" name="México (MXN)" stroke="#2563EB" strokeWidth={2.2} dot={false} />
                <Line type="monotone" dataKey="CL" name="Chile (CLP)" stroke="#F59E0B" strokeWidth={2.2} dot={false} />
                <Line type="monotone" dataKey="AR" name="Argentina (ARS)" stroke="#8B5CF6" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="USD" name="Brent (USD)" stroke="#94A3B8" strokeWidth={1.6} strokeDasharray="4 3" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Consolidated LATAM Cheapest vs Priciest Subdivisions */}
      {data && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="mb-3 flex items-center gap-2">
              <TrendingDown className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {tx(
                  'Top 12 Regiões / Estados Mais Baratos da LATAM',
                  'Top 12 Regiones / Estados Más Baratos de LATAM',
                  'Top 12 Cheapest Regions / States in LATAM'
                )}
              </h3>
            </div>
            <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {data.cheapestSubdivisions.map((s, idx) => (
                <div key={`${s.country}-${s.code}`} className="flex items-center justify-between py-2">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-num w-5 text-[11px] font-bold text-slate-400">
                      {idx + 1}
                    </span>
                    <span
                      className="rounded px-1.5 py-0.5 text-[9px] font-extrabold text-white"
                      style={{ backgroundColor: COUNTRY_COLORS[s.country] }}
                    >
                      {s.country}
                    </span>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">{s.name}</span>
                  </div>
                  <div className="font-mono-num text-right">
                    <strong className="text-emerald-700 dark:text-emerald-400">
                      {fmtUnit(s.avgBrl, s.avgUsd)}
                    </strong>
                    <span className="ml-2 text-[10px] text-slate-400">
                      ({s.currencySymbol} {s.avgLocal})
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="mb-3 flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-rose-600 dark:text-rose-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {tx(
                  'Top 12 Regiões / Estados Mais Caros da LATAM',
                  'Top 12 Regiones / Estados Más Caros de LATAM',
                  'Top 12 Most Expensive Regions / States in LATAM'
                )}
              </h3>
            </div>
            <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {data.priciestSubdivisions.map((s, idx) => (
                <div key={`${s.country}-${s.code}`} className="flex items-center justify-between py-2">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-num w-5 text-[11px] font-bold text-slate-400">
                      {idx + 1}
                    </span>
                    <span
                      className="rounded px-1.5 py-0.5 text-[9px] font-extrabold text-white"
                      style={{ backgroundColor: COUNTRY_COLORS[s.country] }}
                    >
                      {s.country}
                    </span>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">{s.name}</span>
                  </div>
                  <div className="font-mono-num text-right">
                    <strong className="text-rose-700 dark:text-rose-400">
                      {fmtUnit(s.avgBrl, s.avgUsd)}
                    </strong>
                    <span className="ml-2 text-[10px] text-slate-400">
                      ({s.currencySymbol} {s.avgLocal})
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
