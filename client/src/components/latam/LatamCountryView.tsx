import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownNarrowWide,
  ArrowUpNarrowWide,
  Building,
  Building2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Fuel,
  Globe2,
  MapPin,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
  Upload,
} from 'lucide-react';
import type {
  CurrencyMode,
  LatamCountryCode,
  LatamDashboardResponse,
  LatamStationsResponse,
  LatamTimeSeriesResponse,
} from '../../types';
import { api } from '../../lib/api';
import {
  convertLocalPrice,
  formatDateBr,
  formatLatamPrice,
  formatNumber,
  formatVariation,
  getHeatColor,
} from '../../lib/format';
import { LatamMap } from './LatamMap';
import { MarketStructureCard } from './MarketStructureCard';
import { ArgentinaFadeeacPanel } from './ArgentinaFadeeacPanel';
import { useI18n } from '../../context/I18nContext';

interface LatamCountryViewProps {
  country: LatamCountryCode;
  currency: CurrencyMode;
  admin1Code?: string;
  isDark: boolean;
  refreshTick: number;
  onSelectAdmin1: (code?: string) => void;
}

const PAGE_SIZE = 25;

export function LatamCountryView({
  country,
  currency,
  admin1Code,
  isDark,
  refreshTick,
  onSelectAdmin1,
}: LatamCountryViewProps) {
  const { tx, countryName, admin1Label } = useI18n();
  const [product, setProduct] = useState('ALL');
  const [brand, setBrand] = useState('ALL');
  const [dashboard, setDashboard] = useState<LatamDashboardResponse | null>(null);
  const [loadingDash, setLoadingDash] = useState(true);
  const [highlightedCode, setHighlightedCode] = useState<string | null>(null);
  const [rankOrder, setRankOrder] = useState<'cheapest' | 'priciest'>('cheapest');

  // Stations state
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortBy, setSortBy] = useState<'price_asc' | 'price_desc' | 'name_asc'>('price_asc');
  const [page, setPage] = useState(0);
  const [stations, setStations] = useState<LatamStationsResponse | null>(null);
  const [loadingStations, setLoadingStations] = useState(false);

  // Historical Time Series (24m)
  const [granularity, setGranularity] = useState<'week' | 'month'>('week');
  const [timeSeries, setTimeSeries] = useState<LatamTimeSeriesResponse | null>(null);
  const [loadingTs, setLoadingTs] = useState(false);

  // Sync / Argentina CSV upload state
  const [syncing, setSyncing] = useState(false);
  const [uploadingCsv, setUploadingCsv] = useState(false);
  const [uploadFeedback, setUploadFeedback] = useState<string | null>(null);
  const [localRefresh, setLocalRefresh] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Reset sub-filters when switching country
  useEffect(() => {
    setProduct('ALL');
    setBrand('ALL');
    setSearch('');
    setDebouncedSearch('');
    setPage(0);
    setUploadFeedback(null);
  }, [country]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(0);
    }, 200);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(0);
  }, [product, brand, admin1Code, sortBy]);

  useEffect(() => {
    let cancelled = false;
    setLoadingDash(true);
    api
      .getLatamDashboard(country, { product, brand, admin1Code })
      .then((res) => {
        if (!cancelled) setDashboard(res);
      })
      .catch((err) => console.error(`Erro dashboard ${country}:`, err))
      .finally(() => {
        if (!cancelled) setLoadingDash(false);
      });
    return () => {
      cancelled = true;
    };
  }, [country, product, brand, admin1Code, refreshTick, localRefresh]);

  useEffect(() => {
    let cancelled = false;
    setLoadingStations(true);
    api
      .getLatamStations(country, {
        product,
        brand,
        admin1Code,
        search: debouncedSearch,
        sortBy,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      })
      .then((res) => {
        if (!cancelled) setStations(res);
      })
      .catch(() => {
        if (!cancelled) setStations(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingStations(false);
      });
    return () => {
      cancelled = true;
    };
  }, [country, product, brand, admin1Code, debouncedSearch, sortBy, page, refreshTick, localRefresh]);

  useEffect(() => {
    let cancelled = false;
    setLoadingTs(true);
    api
      .getLatamTimeSeries(country, { admin1Code, granularity })
      .then((res) => {
        if (!cancelled) setTimeSeries(res);
      })
      .catch(() => {
        if (!cancelled) setTimeSeries(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingTs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [country, admin1Code, granularity, refreshTick, localRefresh]);

  const handleSyncCountry = async () => {
    setSyncing(true);
    setUploadFeedback(null);
    try {
      await api.syncLatamCountry(country);
      setLocalRefresh((n) => n + 1);
    } finally {
      setSyncing(false);
    }
  };

  const handleArgentinaFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCsv(true);
    setUploadFeedback(null);
    try {
      const text = await file.text();
      const res = await api.importArgentinaCsv(text);
      setUploadFeedback(
        `CSV oficial importado com sucesso: ${formatNumber(res.parsed)} registros de gasoil (${formatNumber(res.matched)} mapeados nas 24 províncias).`
      );
      setLocalRefresh((n) => n + 1);
    } catch (err) {
      setUploadFeedback(
        `Erro ao importar CSV: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setUploadingCsv(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const fx = dashboard?.fxRate;
  const meta = dashboard?.meta;
  const summary = dashboard?.summary;
  const syncSt = dashboard?.syncStatus;

  const { sortedRanking, minR, maxR } = useMemo(() => {
    const raw = dashboard?.ranking ?? [];
    if (raw.length === 0) return { sortedRanking: [], minR: 0, maxR: 0 };
    const list = rankOrder === 'cheapest' ? raw : [...raw].reverse();
    return { sortedRanking: list, minR: raw[0].avgPrice, maxR: raw[raw.length - 1].avgPrice };
  }, [dashboard, rankOrder]);

  const totalStations = stations?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalStations / PAGE_SIZE));

  // Converted historical time series points for chart
  const tsChartRows = useMemo(() => {
    if (!timeSeries?.points || !fx) return [];
    return timeSeries.points.map((pt) => ({
      ...pt,
      scopeConv: pt.scopeAvg !== null ? convertLocalPrice(pt.scopeAvg, currency, fx) : null,
      natConv: pt.nationalAvg !== null ? convertLocalPrice(pt.nationalAvg, currency, fx) : null,
    }));
  }, [timeSeries, currency, fx]);

  const tsYDomain = useMemo<[number, number]>(() => {
    const vals: number[] = [];
    for (const p of tsChartRows) {
      if (p.scopeConv !== null) vals.push(p.scopeConv);
      if (p.natConv !== null) vals.push(p.natConv);
    }
    if (vals.length === 0) return [0, 10];
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const pad = Math.max((max - min) * 0.16, max * 0.02);
    return [Math.max(0, min - pad), max + pad];
  }, [tsChartRows]);

  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const tickFill = isDark ? '#94A3B8' : '#64748B';
  const primaryColor = isDark ? '#10B981' : '#059669';
  const natRefColor = isDark ? '#94A3B8' : '#64748B';

  return (
    <div className="space-y-5">
      {/* Official Argentina FADEEAC Panel (always live even when Res. 314/2016 portal is offline) */}
      {country === 'AR' && (
        <ArgentinaFadeeacPanel isDark={isDark} refreshTick={refreshTick} mode="overview" />
      )}

      {/* Structural Supply & Pricing Dynamics Card (MX / CL) */}
      {country !== 'AR' && dashboard?.marketProfile && (
        <MarketStructureCard profile={dashboard.marketProfile} countryName={meta?.name ?? country} />
      )}

      {/* Resilient / Fallback Banner for Argentina (or any temporarily unavailable official server) */}
      {syncSt && (syncSt.status === 'fallback' || syncSt.status === 'unavailable' || !dashboard?.hasData) && (() => {
        const isFallback = syncSt.status === 'fallback' && Boolean(dashboard?.hasData);
        const wb = dashboard?.weeklyBenchmark ?? null;
        return (
          <div
            className={`rounded-2xl border p-4 text-xs ${
              isFallback
                ? 'border-sky-200 bg-sky-50/80 text-sky-950 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-100'
                : 'border-amber-200 bg-amber-50/85 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                {isFallback ? (
                  <Globe2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-sky-600 dark:text-sky-400" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-600 dark:text-amber-400" />
                )}
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-bold">
                    <span>
                      {isFallback
                        ? `${meta?.name ?? country} — Fallback Automático Ativo (${syncSt.sourceName})`
                        : `${meta?.name ?? country} — Status da Fonte Oficial (${syncSt.sourceName})`}
                    </span>
                    {isFallback && (
                      <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        24 Províncias · Espelho Público
                      </span>
                    )}
                  </div>
                  <p
                    className={
                      isFallback
                        ? 'text-sky-900/90 dark:text-sky-200/90'
                        : 'text-amber-900/90 dark:text-amber-200/90'
                    }
                  >
                    {syncSt.message}
                  </p>
                  {country === 'AR' && (
                    <p
                      className={`text-[11px] ${
                        isFallback
                          ? 'text-sky-800/80 dark:text-sky-300/80'
                          : 'text-amber-800/80 dark:text-amber-300/80'
                      }`}
                    >
                      O portal oficial{' '}
                      <a
                        href={meta?.sourceUrl ?? syncSt.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold underline"
                      >
                        datos.gob.ar (Res. 314/2016)
                      </a>{' '}
                      é sempre testado primeiro; enquanto estiver offline, o mapa usa o espelho gratuito{' '}
                      <a
                        href="https://naftas.com.ar/"
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold underline"
                      >
                        naftas.com.ar
                      </a>{' '}
                      — ou você pode subir um CSV oficial manualmente.
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={syncing}
                  onClick={handleSyncCountry}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-white transition disabled:opacity-60 ${
                    isFallback
                      ? 'bg-sky-600 hover:bg-sky-500'
                      : 'bg-amber-600 hover:bg-amber-500'
                  }`}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing
                    ? 'Sincronizando...'
                    : isFallback
                      ? 'Tentar fonte oficial'
                      : 'Tentar sincronizar agora'}
                </button>

                {country === 'AR' && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".csv,text/csv"
                      onChange={handleArgentinaFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingCsv}
                      onClick={() => fileInputRef.current?.click()}
                      className={`inline-flex items-center gap-1.5 rounded-xl border bg-white px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60 dark:bg-slate-900 ${
                        isFallback
                          ? 'border-sky-300 text-sky-900 hover:bg-sky-50 dark:border-sky-500/40 dark:text-sky-200'
                          : 'border-amber-400 text-amber-900 hover:bg-amber-50 dark:border-amber-500/40 dark:text-amber-200'
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingCsv ? 'Importando CSV...' : 'Importar CSV oficial Res. 314'}
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Weekly National Benchmark (GlobalPetrolPrices) for Argentina */}
            {country === 'AR' && wb && fx && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200/80 bg-white/85 px-3.5 py-2.5 dark:border-sky-500/25 dark:bg-slate-900/75">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    {tx('Referência Semanal Nacional:', 'Referencia Semanal Nacional:', 'Weekly National Benchmark:')}
                  </span>
                  <span className="font-mono-num text-sm font-extrabold text-slate-900 dark:text-white">
                    {formatLatamPrice(wb.priceArs, currency, fx)}/L
                  </span>
                  {currency !== 'LOCAL' && (
                    <span className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                      (ARS$ {formatNumber(Math.round(wb.priceArs))}/L)
                    </span>
                  )}
                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {tx('Atualizado em', 'Actualizado el', 'Updated')} {formatDateBr(wb.asOfDate)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  {wb.change1mPct !== null && (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono-num font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      1m: {formatVariation(wb.change1mPct)}
                    </span>
                  )}
                  {wb.change3mPct !== null && (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono-num font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      3m: {formatVariation(wb.change3mPct)}
                    </span>
                  )}
                  {wb.change1yPct !== null && (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono-num font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      12m: {formatVariation(wb.change1yPct)}
                    </span>
                  )}
                  <a
                    href={wb.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline dark:text-sky-400"
                  >
                    GlobalPetrolPrices
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            )}

            {uploadFeedback && (
              <div className="mt-2.5 rounded-lg bg-white/80 px-3 py-1.5 text-[11px] font-semibold text-slate-800 dark:bg-slate-900/70 dark:text-slate-200">
                {uploadFeedback}
              </div>
            )}
          </div>
        );
      })()}

      {/* Filter Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Product pills (when multiple exist, e.g., AR Grado 2 / Grado 3) */}
          {dashboard && dashboard.filtersMeta.products.length > 1 ? (
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs dark:bg-slate-800">
              {['ALL', ...dashboard.filtersMeta.products].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setProduct(p)}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    product === p
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                    {p === 'ALL' ? tx('Todos Diesel', 'Todos Diésel', 'All Diesel') : p}
                  </button>
                ))}
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                <Fuel className="h-3.5 w-3.5" />
                {tx('Diesel', 'Diésel', 'Diesel')} · {countryName(country)}
              </span>
            )}

            {/* ADM1 Selector */}
            <div className="relative flex items-center">
              <MapPin className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
              <select
                aria-label={`${tx('Selecionar', 'Seleccionar', 'Select')} ${admin1Label(country)}`}
                value={admin1Code ?? ''}
                onChange={(e) => onSelectAdmin1(e.target.value || undefined)}
                className="h-9 rounded-xl border border-slate-200 bg-slate-50/70 pl-8 pr-7 text-xs font-medium text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
              >
                <option value="">
                  {tx('Todos(as)', 'Todos(as)', 'All')} {admin1Label(country, true)}
                </option>
                {dashboard?.filtersMeta.admin1.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Brand Selector */}
            <div className="relative flex items-center">
              <Building2 className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
              <select
                aria-label={tx('Bandeira', 'Bandera', 'Brand')}
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="h-9 max-w-[210px] rounded-xl border border-slate-200 bg-slate-50/70 pl-8 pr-7 text-xs font-medium text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
              >
                <option value="ALL">
                  {tx('Todas as bandeiras', 'Todas las banderas', 'All brands')}
                </option>
                {dashboard?.filtersMeta.brands.map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.value} ({b.count})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncing}
              onClick={handleSyncCountry}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing
                ? tx('Sincronizando...', 'Sincronizando...', 'Syncing...')
                : `${tx('Atualizar', 'Actualizar', 'Refresh')} ${countryName(country)}`}
          </button>

          {dashboard?.hasData && (
            <a
              href={api.getLatamExportUrl(country, { product, brand, admin1Code })}
              download
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <Download className="h-3.5 w-3.5" />
              {tx('Exportar planilha', 'Exportar CSV', 'Export CSV')}
            </a>
          )}
        </div>
      </section>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {tx('Preço Médio', 'Precio Promedio', 'Average Price')} · {summary?.scopeName ?? countryName(country)}
            </span>
            {summary?.diffFromNationalPct !== null &&
              summary?.diffFromNationalPct !== undefined &&
              admin1Code && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                    summary.diffFromNationalPct > 0.05
                      ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                      : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                  }`}
                >
                  {formatVariation(summary.diffFromNationalPct)} vs país
                </span>
              )}
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono-num text-2xl font-bold text-slate-900 sm:text-[26px] dark:text-white">
              {formatLatamPrice(summary?.avgPrice, currency, fx)}
            </span>
            {summary?.avgPrice !== null && summary?.avgPrice !== undefined && (
              <span className="text-xs text-slate-400">/litro</span>
            )}
          </div>
          <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {summary?.avgPrice && fx
              ? currency === 'LOCAL'
                ? `Equiv.: ${formatLatamPrice(summary.avgPrice, 'BRL', fx)} · ${formatLatamPrice(summary.avgPrice, 'USD', fx)}`
                : `Local: ${formatLatamPrice(summary.avgPrice, 'LOCAL', fx)}/L`
              : 'Sem coleta disponível'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Menor Preço
            </span>
            <TrendingDown className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-emerald-700 sm:text-[26px] dark:text-emerald-400">
            {formatLatamPrice(summary?.minPrice, currency, fx)}
          </div>
          <p className="mt-2 truncate text-[11px] text-slate-500 dark:text-slate-400">
            {summary?.cheapestContext
              ? `${summary.cheapestContext.location} · ${summary.cheapestContext.brand}`
              : '—'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Maior Preço
            </span>
            <TrendingUp className="h-4 w-4 text-rose-600 dark:text-rose-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono-num text-2xl font-bold text-rose-700 sm:text-[26px] dark:text-rose-400">
              {formatLatamPrice(summary?.maxPrice, currency, fx)}
            </span>
          </div>
          <p className="mt-2 truncate text-[11px] text-slate-500 dark:text-slate-400">
            {summary?.priciestContext
              ? `${summary.priciestContext.location} · ${summary.priciestContext.brand}`
              : '—'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {tx('Postos Monitorados', 'Estaciones Monitoreadas', 'Monitored Stations')}
            </span>
            <Building className="h-4 w-4 text-slate-500 dark:text-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono-num text-2xl font-bold text-slate-900 sm:text-[26px] dark:text-white">
              {formatNumber(summary?.stationCount ?? 0)}
            </span>
            <span className="text-xs text-slate-400">{tx('postos', 'estaciones', 'stations')}</span>
          </div>
          <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {dashboard?.snapshotDate
              ? `Snapshot: ${formatDateBr(dashboard.snapshotDate)}`
              : tx('Aguardando sincronização', 'Esperando sincronización', 'Awaiting sync')}
          </p>
        </div>
      </div>

      {/* Map + Ranking Split */}
      {meta && fx && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7 xl:col-span-8">
            <LatamMap
              country={country}
              meta={meta}
              currency={currency}
              fxRate={fx}
              items={dashboard?.map.items ?? []}
              domain={dashboard?.map.domain ?? null}
              coveredCount={dashboard?.map.coveredCount ?? 0}
              totalEntities={dashboard?.map.totalEntities ?? 0}
              selectedAdmin1Code={admin1Code}
              highlightedCode={highlightedCode}
              isDark={isDark}
              loading={loadingDash}
              onHighlightChange={setHighlightedCode}
              onSelectAdmin1={onSelectAdmin1}
            />
          </div>

          {/* Ranking Panel */}
          <div className="flex h-[540px] flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs lg:col-span-5 lg:h-full lg:max-h-[640px] xl:col-span-4 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-3 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Ranking · {meta.admin1Plural}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {sortedRanking.length} com coleta · clique para filtrar
                </p>
              </div>
              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setRankOrder('cheapest')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold ${
                    rankOrder === 'cheapest'
                      ? 'bg-white text-emerald-700 shadow-2xs dark:bg-slate-700 dark:text-emerald-400'
                      : 'text-slate-500'
                  }`}
                >
                  <ArrowDownNarrowWide className="h-3 w-3" />
                  Baratos
                </button>
                <button
                  type="button"
                  onClick={() => setRankOrder('priciest')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold ${
                    rankOrder === 'priciest'
                      ? 'bg-white text-rose-700 shadow-2xs dark:bg-slate-700 dark:text-rose-400'
                      : 'text-slate-500'
                  }`}
                >
                  <ArrowUpNarrowWide className="h-3 w-3" />
                  Caros
                </button>
              </div>
            </div>

            <div className="thin-scroll flex-1 overflow-y-auto p-2">
              {sortedRanking.length === 0 ? (
                <div className="flex h-full items-center justify-center p-6 text-center text-xs text-slate-400">
                  Sem dados disponíveis neste país no momento.
                </div>
              ) : (
                <ul className="space-y-1">
                  {sortedRanking.map((item, idx) => {
                    const span = maxR - minR;
                    const pct = span <= 0.001 ? 65 : 22 + ((item.avgPrice - minR) / span) * 78;
                    const barColor = getHeatColor(item.avgPrice, minR, maxR, isDark);
                    const isSelected = admin1Code === item.code;
                    const isHl = highlightedCode === item.code;
                    return (
                      <li key={item.code}>
                        <button
                          type="button"
                          onClick={() => onSelectAdmin1(isSelected ? undefined : item.code)}
                          onMouseEnter={() => setHighlightedCode(item.code)}
                          onMouseLeave={() => setHighlightedCode(null)}
                          className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition ${
                            isSelected
                              ? 'bg-emerald-50 ring-1 ring-emerald-300 dark:bg-emerald-500/15 dark:ring-emerald-500/40'
                              : isHl
                                ? 'bg-slate-100 dark:bg-slate-800'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[11px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                            {idx + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                                {item.name}
                              </span>
                              <span className="font-mono-num shrink-0 text-xs font-bold text-slate-900 dark:text-white">
                                {formatLatamPrice(item.avgPrice, currency, fx)}
                              </span>
                            </div>
                            <div className="mt-1.5 flex items-center gap-2">
                              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                <div
                                  className="h-full rounded-full"
                                  style={{ width: `${Math.min(100, pct)}%`, backgroundColor: barColor }}
                                />
                              </div>
                              <span className="text-[10px] text-slate-400 tabular-nums">
                                {formatNumber(item.stationCount)} postos
                              </span>
                            </div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Historical Evolution Chart (24 Months Official Data) */}
      {dashboard?.hasData && (
        <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                <TrendingUp className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Evolução Histórica (24 Meses) · Diesel ({timeSeries?.scopeName ?? meta?.name})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {timeSeries && timeSeries.weeksCount > 1
                    ? `${timeSeries.isNational ? 'Série histórica oficial nacional' : `Comparativo entre ${timeSeries.scopeName} e Média ${meta?.name}`} · ${timeSeries.weeksCount} semanas (${timeSeries.sourceLabel})`
                    : 'Série histórica em sincronização com o portal oficial'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {timeSeries && !timeSeries.isNational && (
                <div className="flex items-center gap-3 text-[11px] font-medium">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                    {timeSeries.scopeName}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-slate-400" />
                    Média {meta?.name}
                  </span>
                </div>
              )}

              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setGranularity('week')}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    granularity === 'week'
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Semanal
                </button>
                <button
                  type="button"
                  onClick={() => setGranularity('month')}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    granularity === 'month'
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Mensal
                </button>
              </div>
            </div>
          </div>

          <div className="h-[260px] w-full sm:h-[290px]">
            {loadingTs && tsChartRows.length === 0 ? (
              <div className="h-full w-full animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60" />
            ) : tsChartRows.length < 2 ? (
              <div className="flex h-full items-center justify-center rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500 dark:bg-slate-900/40 dark:text-slate-400">
                {country === 'AR'
                  ? 'Importe o CSV histórico oficial da Res. 314/2016 para visualizar a evolução de 24 meses.'
                  : 'Sincronizando série histórica oficial — clique em "Atualizar" em alguns segundos para exibir o gráfico completo.'}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={tsChartRows} margin={{ top: 8, right: 16, left: 6, bottom: 4 }}>
                  <defs>
                    <linearGradient id={`latamArea-${country}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={primaryColor} stopOpacity={isDark ? 0.32 : 0.22} />
                      <stop offset="95%" stopColor={primaryColor} stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickFill, fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: gridStroke }}
                    minTickGap={24}
                  />
                  <YAxis
                    domain={tsYDomain}
                    tick={{ fill: tickFill, fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={72}
                    tickFormatter={(v: number) =>
                      currency === 'BRL'
                        ? `R$ ${v.toFixed(2).replace('.', ',')}`
                        : currency === 'USD'
                          ? `US$ ${v.toFixed(2).replace('.', ',')}`
                          : fx?.currency === 'CLP' || fx?.currency === 'ARS'
                            ? `${fx.symbol} ${Math.round(v)}`
                            : `${fx?.symbol ?? ''} ${v.toFixed(2).replace('.', ',')}`
                    }
                  />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const pt = payload[0].payload as (typeof tsChartRows)[number];
                      return (
                        <div className="rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {granularity === 'week' ? `Semana de ${label}` : label}
                          </div>
                          <div className="mt-2 space-y-1.5">
                            <div className="flex items-center justify-between gap-4">
                              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                                {timeSeries?.scopeName ?? meta?.name}
                              </span>
                              <strong className="font-mono-num text-slate-900 dark:text-white">
                                {pt.scopeAvg !== null
                                  ? `${formatLatamPrice(pt.scopeAvg, currency, fx)}/L`
                                  : 'Sem coleta'}
                              </strong>
                            </div>
                            {timeSeries && !timeSeries.isNational && pt.nationalAvg !== null && (
                              <div className="flex items-center justify-between gap-4">
                                <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                                  <span className="h-2 w-2 rounded-full bg-slate-400" />
                                  Média {meta?.name}
                                </span>
                                <strong className="font-mono-num text-slate-700 dark:text-slate-200">
                                  {formatLatamPrice(pt.nationalAvg, currency, fx)}/L
                                </strong>
                              </div>
                            )}
                            {pt.minPrice !== null && pt.maxPrice !== null && (
                              <div className="text-[11px] text-slate-400">
                                Faixa: {formatLatamPrice(pt.minPrice, currency, fx)} –{' '}
                                {formatLatamPrice(pt.maxPrice, currency, fx)}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="scopeConv"
                    stroke={primaryColor}
                    strokeWidth={2.5}
                    fill={`url(#latamArea-${country})`}
                    connectNulls
                    dot={granularity === 'month' ? { r: 3.5, fill: primaryColor, strokeWidth: 0 } : false}
                    activeDot={{ r: 5, fill: primaryColor, stroke: isDark ? '#0F172A' : '#FFFFFF', strokeWidth: 2 }}
                  />
                  {timeSeries && !timeSeries.isNational && (
                    <Line
                      type="monotone"
                      dataKey="natConv"
                      stroke={natRefColor}
                      strokeWidth={2}
                      strokeDasharray="5 4"
                      connectNulls
                      dot={false}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      )}

      {/* Stations Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-col gap-3 border-b border-slate-200/80 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {tx('Postos Pesquisados', 'Estaciones Encuestadas', 'Surveyed Stations')} · {summary?.scopeName ?? meta?.name}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {formatNumber(totalStations)} {tx('postos oficiais', 'estaciones oficiales', 'official stations')} ({meta?.sourceName})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tx('Filtrar posto, cidade ou bandeira...', 'Filtrar estación, ciudad o marca...', 'Filter station, city or brand...')}
                className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-8 pr-3 text-xs text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="h-8 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="price_asc">{tx('Menor preço', 'Menor precio', 'Lowest price')}</option>
              <option value="price_desc">{tx('Maior preço', 'Mayor precio', 'Highest price')}</option>
              <option value="name_asc">{tx('Nome A–Z', 'Nombre A–Z', 'Name A–Z')}</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                <th className="px-4 py-2.5 sm:px-5">{tx('Estação / Endereço', 'Estación / Dirección', 'Station / Address')}</th>
                <th className="px-3 py-2.5">{meta?.admin1Label ?? tx('Região', 'Región', 'Region')}</th>
                <th className="px-3 py-2.5">{tx('Bandeira', 'Marca', 'Brand')}</th>
                <th className="px-3 py-2.5">{tx('Atualização', 'Actualización', 'Updated')}</th>
                <th className="px-4 py-2.5 text-right sm:px-5">{tx('Preço', 'Precio', 'Price')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {loadingStations && !stations ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-xs text-slate-400">
                    {tx('Carregando postos...', 'Cargando estaciones...', 'Loading stations...')}
                  </td>
                </tr>
              ) : stations && stations.items.length > 0 ? (
                stations.items.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40">
                    <td className="max-w-[320px] px-4 py-2.5 sm:px-5">
                      <div className="truncate font-semibold text-slate-900 dark:text-white">
                        {st.stationName}
                      </div>
                      <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {[st.address, st.locality].filter(Boolean).join(' · ') || '—'}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-700 dark:text-slate-300">
                      {st.admin1Name}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {st.brand}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-500 tabular-nums dark:text-slate-400">
                      {formatDateBr(st.collectedDate)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right sm:px-5">
                      <div className="font-mono-num text-sm font-bold text-slate-900 dark:text-white">
                        {formatLatamPrice(st.priceLocal, currency, fx)}
                      </div>
                      {currency !== 'LOCAL' && (
                        <div className="font-mono-num text-[10px] text-slate-400">
                          {formatLatamPrice(st.priceLocal, 'LOCAL', fx)}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-xs text-slate-400">
                    Nenhum posto encontrado para os filtros ativos.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {totalStations > 0 && (
          <div className="flex items-center justify-between border-t border-slate-200/80 bg-slate-50/60 px-4 py-2.5 text-xs text-slate-500 sm:px-5 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
            <span className="tabular-nums">
              Página {page + 1} de {totalPages} ({formatNumber(totalStations)} postos)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Anterior
              </button>
              <button
                type="button"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Próxima
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
