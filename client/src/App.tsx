import { useCallback, useEffect, useRef, useState } from 'react';
import { AppWalkthroughModal } from './components/AppWalkthroughModal';
import { BrazilMap } from './components/BrazilMap';
import { FilterBar } from './components/FilterBar';
import { Header } from './components/Header';
import { IntelligenceTab } from './components/intelligence/IntelligenceTab';
import { KpiCards } from './components/KpiCards';
import { LatamCountryView } from './components/latam/LatamCountryView';
import { LatamIntelligenceView } from './components/latam/LatamIntelligenceView';
import { LatamOverviewView } from './components/latam/LatamOverviewView';
import { ModelArenaTab } from './components/models/ModelArenaTab';
import { BrazilCurrencyProvider } from './context/CurrencyContext';
import { useI18n } from './context/I18nContext';
import { PriceTrendChart } from './components/PriceTrendChart';
import { RankingPanel } from './components/RankingPanel';
import { StationsTable } from './components/StationsTable';
import { useUrlFilters } from './hooks/useUrlFilters';
import { api } from './lib/api';
import { formatDateBr, formatProductLabel } from './lib/format';
import type {
  FiltersMeta,
  MapResponse,
  RankingItem,
  RankingResponse,
  SearchResult,
  SummaryResponse,
  SyncStatus,
  TimeSeriesResponse,
} from './types';

export function App() {
  const { tx } = useI18n();
  const {
    filters,
    updateFilters,
    navigateToBrazil,
    navigateToRegion,
    navigateToState,
    navigateToMunicipality,
  } = useUrlFilters();

  const [isDark, setIsDark] = useState<boolean>(() =>
    document.documentElement.classList.contains('dark')
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [filtersMeta, setFiltersMeta] = useState<FiltersMeta | null>(null);
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [mapData, setMapData] = useState<MapResponse | null>(null);
  const [ranking, setRanking] = useState<RankingResponse | null>(null);
  const [timeSeries, setTimeSeries] = useState<TimeSeriesResponse | null>(null);
  const [granularity, setGranularity] = useState<'week' | 'month'>('week');
  const [loadingCore, setLoadingCore] = useState(true);
  const [loadingSeries, setLoadingSeries] = useState(true);
  const [highlightedId, setHighlightedId] = useState<number | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [usdBrl, setUsdBrl] = useState<number>(5.65);
  const [guideOpen, setGuideOpen] = useState(false);
  const wasSyncingRef = useRef(false);

  // Load live official BCB USD/BRL rate for global Brazil currency conversion
  useEffect(() => {
    let cancelled = false;
    api
      .getLatamFx()
      .then((res) => {
        if (!cancelled && res.USD_BRL?.value > 0) setUsdBrl(res.USD_BRL.value);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  const toggleTheme = useCallback(() => {
    setIsDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      try {
        localStorage.setItem('monitor-diesel-theme', next ? 'dark' : 'light');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  // Poll sync status (fast while running, slow when idle)
  useEffect(() => {
    let cancelled = false;
    let timerId: number | undefined;

    const poll = async () => {
      try {
        const st = await api.getSyncStatus();
        if (cancelled) return;
        setSyncStatus(st);

        // When a sync finishes (or new rows appear), refresh dashboard data automatically
        if (wasSyncingRef.current && !st.running) {
          setRefreshTick((t) => t + 1);
        }
        wasSyncingRef.current = st.running;

        const delay = st.running ? 2000 : 60000;
        timerId = window.setTimeout(poll, delay);
      } catch {
        if (!cancelled) {
          timerId = window.setTimeout(poll, 5000);
        }
      }
    };

    void poll();
    return () => {
      cancelled = true;
      if (timerId) window.clearTimeout(timerId);
    };
  }, []);

  // Load filter metadata (available months, bandeiras, regions, states)
  useEffect(() => {
    let cancelled = false;
    api
      .getFiltersMeta()
      .then((m) => {
        if (!cancelled) setFiltersMeta(m);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  // Load Summary + Map Data + Ranking whenever filters change
  useEffect(() => {
    let cancelled = false;
    setLoadingCore(true);

    const activeMapLevel: 'region' | 'state' | 'municipality' = filters.stateId
      ? 'municipality'
      : filters.mapLayer;

    Promise.all([
      api.getSummary(filters),
      api.getMapData(filters, activeMapLevel),
      api.getRanking(filters),
    ])
      .then(([sumRes, mapRes, rankRes]) => {
        if (cancelled) return;
        setSummary(sumRes);
        setMapData(mapRes);
        setRanking(rankRes);
      })
      .catch((err) => {
        console.error('Erro ao carregar dados:', err);
      })
      .finally(() => {
        if (!cancelled) setLoadingCore(false);
      });

    return () => {
      cancelled = true;
    };
  }, [filters, refreshTick]);

  // Load 12-month time series whenever scope, product, bandeira or granularity changes
  useEffect(() => {
    let cancelled = false;
    setLoadingSeries(true);

    api
      .getTimeSeries(filters, granularity)
      .then((res) => {
        if (!cancelled) setTimeSeries(res);
      })
      .catch((err) => {
        console.error('Erro ao carregar série histórica:', err);
      })
      .finally(() => {
        if (!cancelled) setLoadingSeries(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    filters.product,
    filters.bandeira,
    filters.regionId,
    filters.stateId,
    filters.municipalityId,
    granularity,
    refreshTick,
  ]);

  const handleTriggerSync = async () => {
    try {
      const res = await api.triggerSync(false);
      setSyncStatus(res.status);
      wasSyncingRef.current = true;
      // Fast poll until finished
      const interval = window.setInterval(async () => {
        try {
          const st = await api.getSyncStatus();
          setSyncStatus(st);
          if (!st.running) {
            window.clearInterval(interval);
            wasSyncingRef.current = false;
            setRefreshTick((t) => t + 1);
          }
        } catch {
          window.clearInterval(interval);
        }
      }, 1800);
    } catch (err) {
      console.error('Falha ao disparar atualização ANP:', err);
    }
  };

  const handleSelectSearchLocation = (item: SearchResult) => {
    setHighlightedId(null);
    if (item.type === 'region') {
      navigateToRegion(item.regionId);
    } else if (item.type === 'state' && item.stateId) {
      navigateToState(item.stateId, item.regionId);
    } else if (item.type === 'municipality' && item.municipalityId && item.stateId) {
      navigateToMunicipality(item.municipalityId, item.stateId, item.regionId);
    }
  };

  const handleSelectRankingItem = (item: RankingItem) => {
    setHighlightedId(null);
    if (item.level === 'state') {
      navigateToState(item.stateId, item.regionId);
    } else {
      navigateToMunicipality(item.id, item.stateId, item.regionId);
    }
  };

  const handleChangeCountry = (nextCountry: typeof filters.country) => {
    setHighlightedId(null);
    updateFilters({
      country: nextCountry,
      admin1Code: undefined,
      // Model Arena is Brazil-specific; fall back to 'kpis' if switching away from BR
      tab:
        nextCountry !== 'BR' && filters.tab === 'modelos'
          ? 'kpis'
          : filters.tab,
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-[#0B1120] dark:text-slate-100">
      <Header
        country={filters.country}
        onChangeCountry={handleChangeCountry}
        currency={filters.currency}
        onChangeCurrency={(currency) => updateFilters({ currency })}
        activeTab={filters.tab}
        onChangeTab={(tab) => updateFilters({ tab })}
        syncStatus={syncStatus}
        onTriggerSync={handleTriggerSync}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        onOpenGuide={() => setGuideOpen(true)}
        onResetHome={() => {
          updateFilters({ country: 'BR', tab: 'map', admin1Code: undefined });
          navigateToBrazil('state');
        }}
      />

      <AppWalkthroughModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        onNavigate={(country, tab) => {
          updateFilters({
            country,
            tab: tab ?? (country === 'LATAM' ? 'map' : filters.tab),
            admin1Code: undefined,
          });
        }}
      />

      <BrazilCurrencyProvider currency={filters.currency} usdBrl={usdBrl}>
        <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6">
        {filters.country === 'LATAM' ? (
          <LatamOverviewView
            currency={filters.currency}
            isDark={isDark}
            refreshTick={refreshTick}
            onOpenCountry={(c) => handleChangeCountry(c)}
          />
        ) : filters.country !== 'BR' ? (
          filters.tab === 'kpis' || filters.tab === 'ml' || filters.tab === 'modelos' ? (
            <LatamIntelligenceView
              country={filters.country}
              currency={filters.currency}
              admin1Code={filters.admin1Code}
              isDark={isDark}
              refreshTick={refreshTick}
              mode={filters.tab === 'ml' || filters.tab === 'modelos' ? 'eng' : 'user'}
            />
          ) : (
            <LatamCountryView
              country={filters.country}
              currency={filters.currency}
              admin1Code={filters.admin1Code}
              isDark={isDark}
              refreshTick={refreshTick}
              onSelectAdmin1={(admin1Code) => updateFilters({ admin1Code })}
            />
          )
        ) : filters.tab === 'kpis' ? (
          <IntelligenceTab
            filters={filters}
            meta={filtersMeta}
            isDark={isDark}
            refreshTick={refreshTick}
            onUpdateFilters={updateFilters}
            onNavigateBrazil={() => navigateToBrazil()}
            onNavigateRegion={navigateToRegion}
            onNavigateState={navigateToState}
          />
        ) : filters.tab === 'modelos' || filters.tab === 'ml' ? (
          <ModelArenaTab
            filters={filters}
            meta={filtersMeta}
            isDark={isDark}
            refreshTick={refreshTick}
            onUpdateFilters={updateFilters}
            onNavigateBrazil={() => navigateToBrazil()}
            onNavigateRegion={navigateToRegion}
            onNavigateState={navigateToState}
          />
        ) : (
          <>
            {/* Global Filters & Search */}
            <FilterBar
              filters={filters}
              meta={filtersMeta}
              onUpdate={updateFilters}
              onSelectLocation={handleSelectSearchLocation}
              exportUrl={api.getExportUrl(filters)}
            />

            {/* Dynamic KPI Strip */}
            <KpiCards summary={summary} loading={loadingCore} />

            {/* Primary Visual Core: Interactive Brazil Map + Interactive Ranking */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="lg:col-span-7 xl:col-span-8">
                <BrazilMap
                  filters={filters}
                  mapData={mapData}
                  scope={summary?.scope ?? null}
                  loading={loadingCore}
                  isDark={isDark}
                  highlightedId={highlightedId}
                  onHighlightChange={setHighlightedId}
                  onChangeLayer={(layer) => updateFilters({ mapLayer: layer })}
                  onNavigateBrazil={() => navigateToBrazil()}
                  onNavigateRegion={navigateToRegion}
                  onNavigateState={navigateToState}
                  onNavigateMunicipality={navigateToMunicipality}
                />
              </div>
              <div className="lg:col-span-5 xl:col-span-4">
                <RankingPanel
                  ranking={ranking}
                  loading={loadingCore}
                  isDark={isDark}
                  highlightedId={highlightedId}
                  selectedMunicipalityId={filters.municipalityId}
                  onHoverItem={setHighlightedId}
                  onSelectItem={handleSelectRankingItem}
                />
              </div>
            </div>

            {/* Historical Trend Chart */}
            <PriceTrendChart
              data={timeSeries}
              loading={loadingSeries}
              granularity={granularity}
              onChangeGranularity={setGranularity}
              isDark={isDark}
              productLabel={formatProductLabel(filters.product)}
            />

            {/* Surveyed Gas Stations Drill-down Table */}
            <StationsTable
              filters={filters}
              summary={summary}
              refreshTick={refreshTick}
              onViewStateStations={navigateToState}
            />
          </>
        )}

        {/* Editorial Footer with Official Provenance */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pb-6 pt-4 text-[11px] text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
          <div>
            <strong>
              {tx('Fontes oficiais gratuitas:', 'Fuentes oficiales gratuitas:', 'Free official data sources:')}
            </strong>{' '}
            {tx('Preços via', 'Precios vía', 'Prices via')}{' '}
            <a
              href="https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/serie-historica-de-precos-de-combustiveis"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-slate-700 underline decoration-slate-300 underline-offset-2 hover:text-emerald-600 dark:text-slate-300 dark:decoration-slate-600 dark:hover:text-emerald-400"
            >
              {tx('ANP – Dados Abertos', 'ANP – Datos Abiertos', 'ANP – Open Data')}
            </a>{' '}
            · {tx('Malhas via', 'Mapas vía', 'Geometries via')}{' '}
            <a
              href="https://servicodados.ibge.gov.br/api/docs/malhas?versao=3"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-slate-700 underline decoration-slate-300 underline-offset-2 hover:text-emerald-600 dark:text-slate-300 dark:decoration-slate-600 dark:hover:text-emerald-400"
            >
              IBGE Malhas v3
            </a>{' '}
            · {tx('Dólar/IPCA/Selic via', 'Dólar/IPCA/Selic vía', 'FX/CPI/Selic via')}{' '}
            <a
              href="https://dadosabertos.bcb.gov.br/"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-slate-700 underline decoration-slate-300 underline-offset-2 hover:text-emerald-600 dark:text-slate-300 dark:decoration-slate-600 dark:hover:text-emerald-400"
            >
              {tx('Banco Central (SGS)', 'Banco Central (SGS)', 'Central Bank of Brazil (SGS)')}
            </a>{' '}
            ·{' '}
            {tx(
              'LATAM via CRE México, CNE Chile (Bencina en Línea), FADEEAC/INDEC AR, naftas.com.ar & geoBoundaries.',
              'LATAM vía CRE México, CNE Chile (Bencina en Línea), FADEEAC/INDEC AR, naftas.com.ar y geoBoundaries.',
              'LATAM via CRE Mexico, CNE Chile (Bencina en Línea), FADEEAC/INDEC AR, naftas.com.ar & geoBoundaries.'
            )}
          </div>
          {syncStatus?.earliestCollectionDate && syncStatus?.latestCollectionDate && (
            <div className="tabular-nums">
              {tx('Base local:', 'Base local:', 'Local DB:')}{' '}
              {formatDateBr(syncStatus.earliestCollectionDate)}{' '}
              {tx('até', 'hasta', 'to')} {formatDateBr(syncStatus.latestCollectionDate)}
            </div>
          )}
        </footer>
        </main>
      </BrazilCurrencyProvider>
    </div>
  );
}

export default App;
