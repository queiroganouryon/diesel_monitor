import { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  DollarSign,
  Globe2,
  MapPin,
  Minus,
  Newspaper,
  RefreshCw,
  Scale,
  TrendingUp,
} from 'lucide-react';
import type {
  ActiveFilters,
  FiltersMeta,
  ForecastResponse,
  NewsDriverKey,
  NewsIntelligenceResponse,
  NewsSentiment,
  ProductFilter,
  RelationEntitySummary,
  RelationsResponse,
} from '../../types';
import { api } from '../../lib/api';
import { formatDateBr, formatPrice, formatProductLabel, formatVariation } from '../../lib/format';
import { useBrazilCurrency } from '../../context/CurrencyContext';
import { useI18n } from '../../context/I18nContext';
import { ForecastSection } from './ForecastSection';
import { NewsIntelSection } from './NewsIntelSection';
import { PassThroughTab } from './PassThroughTab';
import { RelationsSection } from './RelationsSection';
import { MarketStructureCard } from '../latam/MarketStructureCard';
import { CountryFreightRiskCard } from '../latam/CountryFreightRiskCard';

interface IntelligenceTabProps {
  filters: ActiveFilters;
  meta: FiltersMeta | null;
  isDark: boolean;
  refreshTick: number;
  onUpdateFilters: (patch: Partial<ActiveFilters>) => void;
  onNavigateBrazil: () => void;
  onNavigateRegion: (regionId: number) => void;
  onNavigateState: (stateId: number, regionId?: number) => void;
}

const PRODUCT_OPTIONS: { value: ProductFilter; label: string }[] = [
  { value: 'S10', label: 'Diesel S10' },
  { value: 'S500', label: 'Diesel S500' },
  { value: 'ALL', label: 'Ambos' },
];

export function IntelligenceTab({
  filters,
  meta,
  isDark,
  refreshTick,
  onUpdateFilters,
  onNavigateBrazil,
  onNavigateRegion,
  onNavigateState,
}: IntelligenceTabProps) {
  const { fmt, isUsd } = useBrazilCurrency();
  const { tx } = useI18n();
  const [horizon, setHorizon] = useState<4 | 8 | 12>(8);
  const [scenario, setScenario] = useState<{
    usdTarget?: number;
    brentTarget?: number;
    shockPct: number;
    applyEventsPulse: boolean;
  }>({ shockPct: 0, applyEventsPulse: false });
  const [debouncedScenario, setDebouncedScenario] = useState(scenario);
  const [windowWeeks, setWindowWeeks] = useState<26 | 52 | 104>(104);
  const [driverFilter, setDriverFilter] = useState('ALL');
  const [sentimentFilter, setSentimentFilter] = useState('ALL');
  const [intelRefresh, setIntelRefresh] = useState(0);
  const [syncingIntel, setSyncingIntel] = useState(false);

  const [forecast, setForecast] = useState<ForecastResponse | null>(null);
  const [relations, setRelations] = useState<RelationsResponse | null>(null);
  const [newsIntel, setNewsIntel] = useState<NewsIntelligenceResponse | null>(null);
  const [loadingForecast, setLoadingForecast] = useState(true);
  const [loadingRelations, setLoadingRelations] = useState(true);
  const [loadingNews, setLoadingNews] = useState(true);

  // Debounce slider moves cleanly so dragging feels buttery smooth
  useEffect(() => {
    const t = setTimeout(() => setDebouncedScenario(scenario), 140);
    return () => clearTimeout(t);
  }, [scenario]);

  // Fetch ML Forecast + Scenario
  useEffect(() => {
    let cancelled = false;
    setLoadingForecast(true);
    api
      .getForecast(filters, {
        horizon,
        usdTarget: debouncedScenario.usdTarget,
        brentTarget: debouncedScenario.brentTarget,
        shockPct: debouncedScenario.shockPct,
        applyEventsPulse: debouncedScenario.applyEventsPulse,
      })
      .then((res) => {
        if (!cancelled) setForecast(res);
      })
      .catch((err) => console.error('Erro ao calcular previsão ML:', err))
      .finally(() => {
        if (!cancelled) setLoadingForecast(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    filters.product,
    filters.regionId,
    filters.stateId,
    horizon,
    debouncedScenario,
    refreshTick,
    intelRefresh,
  ]);

  // Fetch Relational Analytics (Multi-series, Correlation Matrix, Lead-Lag)
  useEffect(() => {
    let cancelled = false;
    setLoadingRelations(true);
    api
      .getRelations(filters, windowWeeks)
      .then((res) => {
        if (!cancelled) setRelations(res);
      })
      .catch((err) => console.error('Erro ao carregar análise relacional:', err))
      .finally(() => {
        if (!cancelled) setLoadingRelations(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filters.product, filters.stateId, windowWeeks, refreshTick, intelRefresh]);

  // Fetch News Intelligence & Custom Events
  useEffect(() => {
    let cancelled = false;
    setLoadingNews(true);
    api
      .getNewsIntelligence(filters, {
        driver: driverFilter,
        sentiment: sentimentFilter,
        limit: 45,
      })
      .then((res) => {
        if (!cancelled) setNewsIntel(res);
      })
      .catch((err) => console.error('Erro ao carregar radar de notícias:', err))
      .finally(() => {
        if (!cancelled) setLoadingNews(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filters.product, driverFilter, sentimentFilter, refreshTick, intelRefresh]);

  const handleSyncIntel = async () => {
    setSyncingIntel(true);
    try {
      await api.syncIntelligence();
      setIntelRefresh((n) => n + 1);
    } finally {
      setSyncingIntel(false);
    }
  };

  const handleCreateEvent = async (payload: {
    eventDate: string;
    title: string;
    driver: NewsDriverKey;
    sentiment: NewsSentiment;
    notes?: string;
    impactPct?: number | null;
    url?: string | null;
  }) => {
    await api.createCustomEvent(payload);
    setIntelRefresh((n) => n + 1);
  };

  const handleDeleteEvent = async (id: number) => {
    await api.deleteCustomEvent(id);
    setIntelRefresh((n) => n + 1);
  };

  const handleScopeSelectValue = (val: string) => {
    if (val === 'BR') {
      onNavigateBrazil();
    } else if (val.startsWith('REG:')) {
      onNavigateRegion(Number(val.slice(4)));
    } else if (val.startsWith('UF:')) {
      const stateId = Number(val.slice(3));
      const st = meta?.states.find((s) => s.id === stateId);
      onNavigateState(stateId, st?.regionId);
    }
  };

  const currentScopeValue = filters.stateId
    ? `UF:${filters.stateId}`
    : filters.regionId
      ? `REG:${filters.regionId}`
      : 'BR';

  const handleFocusFromTable = (entity: RelationEntitySummary) => {
    if (entity.level === 'region') {
      onNavigateRegion(entity.id);
    } else if (entity.level === 'state') {
      const st = meta?.states.find((s) => s.id === entity.id);
      onNavigateState(entity.id, st?.regionId);
    } else {
      onNavigateBrazil();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const headline = forecast?.headline;
  const macro = forecast?.macroSnapshot;
  const thermo = newsIntel?.thermometer;
  const brentSharePct =
    headline?.currentPrice && macro?.brentBrlLiter
      ? (macro.brentBrlLiter / headline.currentPrice) * 100
      : null;

  return (
    <div className="space-y-5">
      {/* Context Control Bar (Synced with Map Tab) */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Product Toggle */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800/90">
            {PRODUCT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onUpdateFilters({ product: opt.value })}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  filters.product === opt.value
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Scope Selector */}
          <div className="relative flex items-center">
            <MapPin className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <select
              aria-label={tx('Recorte geográfico da previsão', 'Recorte geográfico del pronóstico', 'Forecast geographic scope')}
              value={currentScopeValue}
              onChange={(e) => handleScopeSelectValue(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-slate-50/70 pl-8 pr-7 text-xs font-semibold text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
            >
              <option value="BR">{tx('Brasil (Nacional)', 'Brasil (Nacional)', 'Brazil (National)')}</option>
              {meta && meta.regions.length > 0 && (
                <optgroup label={tx('Grandes Regiões', 'Grandes Regiones', 'Regions')}>
                  {meta.regions.map((r) => (
                    <option key={r.id} value={`REG:${r.id}`}>
                      {tx('Região', 'Región', 'Region')} {r.nome}
                    </option>
                  ))}
                </optgroup>
              )}
              {meta && meta.states.length > 0 && (
                <optgroup label={tx('Estados (UF)', 'Estados (UF)', 'States (UF)')}>
                  {meta.states.map((s) => (
                    <option key={s.id} value={`UF:${s.id}`}>
                      {s.nome} ({s.sigla})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        </div>

        <button
          type="button"
          disabled={syncingIntel}
          onClick={handleSyncIntel}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncingIntel ? 'animate-spin' : ''}`} />
          {syncingIntel
            ? tx('Atualizando BCB, Brent e Notícias...', 'Actualizando BCB, Brent y Noticias...', 'Syncing FX, Brent & News...')
            : tx('Atualizar Macro & Notícias', 'Actualizar Macro y Noticias', 'Refresh Macro & News')}
        </button>
      </section>

      {/* Top 4 KPI Cards — Market Data + Forecast Outcome for End Users */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {/* KPI 1: Forecast Projection */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {tx('Projeção', 'Proyección', 'Forecast')} ({horizon} {tx('sem.', 'sem.', 'wks')})
            </span>
            {headline && (
              <span
                className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                  headline.expectedDeltaPct > 0.25
                    ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                    : headline.expectedDeltaPct < -0.25
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {headline.expectedDeltaPct > 0.25 ? (
                  <ArrowUpRight className="h-3 w-3" />
                ) : headline.expectedDeltaPct < -0.25 ? (
                  <ArrowDownRight className="h-3 w-3" />
                ) : (
                  <Minus className="h-3 w-3" />
                )}
                {formatVariation(headline.expectedDeltaPct)}
              </span>
            )}
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono-num text-2xl font-bold text-slate-900 sm:text-[26px] dark:text-white">
              {headline ? fmt(headline.projectedPrice) : '—'}
            </span>
            <span className="text-xs text-slate-400">{tx('/litro', '/litro', '/liter')}</span>
            {isUsd && headline && (
              <span className="ml-auto font-mono-num text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {formatPrice(headline.projectedPrice)}
              </span>
            )}
          </div>
          <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {headline ? (
              <>
                {tx('Hoje', 'Hoy', 'Today')} {fmt(headline.currentPrice)} · IC 80%:{' '}
                <strong className="text-slate-700 dark:text-slate-200">
                  {fmt(headline.projectedLow80)} – {fmt(headline.projectedHigh80)}
                </strong>
              </>
            ) : (
              tx('Calculando projeção...', 'Calculando proyección...', 'Computing forecast...')
            )}
          </p>
        </div>

          {/* BI KPI 2: Brent & USD PTAX (BCB) */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {tx('Brent & Dólar PTAX (BCB)', 'Brent y Dólar PTAX (BCB)', 'Brent & USD/BRL FX (PTAX)')}
              </span>
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
                <DollarSign className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono-num text-2xl font-bold text-slate-900 sm:text-[26px] dark:text-white">
                {macro?.brent ? `US$ ${macro.brent.value.toFixed(1).replace('.', ',')}` : '—'}
              </span>
              {macro?.usd && (
                <span className="font-mono-num text-xs font-semibold text-slate-500 dark:text-slate-400">
                  USD R$ {macro.usd.value.toFixed(2).replace('.', ',')}
                </span>
              )}
            </div>
            <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {macro?.brentBrlLiter ? (
                <>
                  Brent equiv.: <strong className="text-slate-700 dark:text-slate-200">{fmt(macro.brentBrlLiter)}/L</strong>
                  {macro.selic ? ` · Selic ${macro.selic.value.toFixed(2).replace('.', ',')}%` : ''}
                </>
              ) : (
                tx('Sincronizando BCB e Brent...', 'Sincronizando BCB y Brent...', 'Syncing BCB & Brent...')
              )}
            </p>
          </div>

          {/* BI KPI 3: Oil Parity Share & Macro Inflation */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {tx('Paridade Brent & IPCA', 'Paridad Brent e IPCA', 'Brent Parity & CPI (IPCA)')}
              </span>
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                <Scale className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono-num text-2xl font-bold text-slate-900 sm:text-[26px] dark:text-white">
                {brentSharePct !== null ? `${brentSharePct.toFixed(1).replace('.', ',')}%` : '—'}
              </span>
              <span className="text-xs text-slate-400">
                {tx('peso do Brent na bomba', 'peso del Brent en surtidor', 'Brent share of pump')}
              </span>
            </div>
            <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {macro?.ipca
                ? `IPCA (BCB): ${macro.ipca.value.toFixed(2).replace('.', ',')}% ${tx('a.m.', 'm/m', 'MoM')}`
                : tx('Indicador oficial BCB SGS', 'Indicador oficial BCB SGS', 'Official BCB SGS indicator')}
              {macro?.brent?.change30dPct !== null && macro?.brent?.change30dPct !== undefined
                ? ` · Brent 30d: ${formatVariation(macro.brent.change30dPct)}`
                : ''}
            </p>
          </div>

          {/* BI KPI 4: News Pressure Thermometer */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {tx('Termômetro de Notícias', 'Termómetro de Noticias', 'News Thermometer')}
              </span>
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400">
                {thermo && thermo.score >= 20 ? (
                  <TrendingUp className="h-3.5 w-3.5 text-rose-500" />
                ) : (
                  <Newspaper className="h-3.5 w-3.5" />
                )}
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span
                className={`text-lg font-bold tracking-tight sm:text-xl ${
                  thermo && thermo.score >= 20
                    ? 'text-rose-600 dark:text-rose-400'
                    : thermo && thermo.score <= -20
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-900 dark:text-white'
                }`}
              >
                {thermo?.label ?? tx('Analisando...', 'Analizando...', 'Analyzing...')}
              </span>
            </div>
            <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {thermo
                ? `${thermo.alta} ${tx('alta', 'alza', 'up')} ↑ · ${thermo.queda} ${tx('queda', 'baja', 'down')} ↓ · ${thermo.neutro} ${tx('neutras', 'neutras', 'neutral')} (${thermo.sampleSize})`
                : 'Agência Brasil + Google News'}
            </p>
          </div>
        </div>

      {/* Section 0: Brazil Structural Supply & Pricing Profile */}
      {forecast?.marketProfile && (
        <MarketStructureCard profile={forecast.marketProfile} countryName="Brasil" />
      )}

      {/* Section 0.5: Brazil Freight Share, Operational Risk & Recommended Actions */}
      <CountryFreightRiskCard country="BR" horizon={horizon} refreshTick={refreshTick} />

      {/* Section 1: Predictive Growth Chart + What-If Simulator + Feature Influence */}
      <ForecastSection
        data={forecast}
        loading={loadingForecast}
        isDark={isDark}
        productLabel={formatProductLabel(filters.product)}
        horizon={horizon}
        onChangeHorizon={setHorizon}
        scenario={scenario}
        onChangeScenario={setScenario}
        chartMarkers={newsIntel?.chartMarkers ?? []}
      />

      {/* Section 2: Multi-Locality Variation, Correlation Heatmap & Lead-Lag */}
      <RelationsSection
        data={relations}
        loading={loadingRelations}
        isDark={isDark}
        windowWeeks={windowWeeks}
        onChangeWindow={setWindowWeeks}
        onFocusScope={handleFocusFromTable}
      />

      {/* Section 3: Market Pass-Through Lag (Brent & FX → Pump) */}
      <PassThroughTab
        filters={filters}
        meta={meta}
        isDark={isDark}
        refreshTick={refreshTick}
        onUpdateFilters={onUpdateFilters}
        onNavigateBrazil={onNavigateBrazil}
        onNavigateRegion={onNavigateRegion}
        onNavigateState={onNavigateState}
        embedded
      />

      {/* Section 4: News Radar, Empirical Driver Impact & Custom Event Notebook */}
      <NewsIntelSection
        data={newsIntel}
        loading={loadingNews}
        driverFilter={driverFilter}
        sentimentFilter={sentimentFilter}
        onChangeDriverFilter={setDriverFilter}
        onChangeSentimentFilter={setSentimentFilter}
        onCreateEvent={handleCreateEvent}
        onDeleteEvent={handleDeleteEvent}
      />

      {/* Data Sources & Methodology Footer Note */}
      {macro?.usd && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-white/70 px-4 py-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Globe2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            {tx(
              `Fontes da aba preditiva: ANP (24 meses oficiais), Banco Central do Brasil SGS (Dólar PTAX até ${formatDateBr(macro.usd.date)}, IPCA e Selic), Petróleo Brent (BZ=F), Agência Brasil (EBC) e Google News.`,
              `Fuentes de la pestaña predictiva: ANP (24 meses oficiales), Banco Central de Brasil SGS (Dólar PTAX hasta ${formatDateBr(macro.usd.date)}, IPCA y Selic), Petróleo Brent (BZ=F), Agência Brasil (EBC) y Google News.`,
              `Forecast tab sources: ANP (24 official months), Central Bank of Brazil SGS (USD PTAX through ${formatDateBr(macro.usd.date)}, IPCA & Selic), Brent Crude (BZ=F), Agência Brasil (EBC) & Google News.`
            )}
          </span>
        </div>
      )}
    </div>
  );
}
