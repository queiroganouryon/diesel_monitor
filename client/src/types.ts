export type ProductFilter = 'S10' | 'S500' | 'ALL';
export type MapLayer = 'state' | 'region';
export type AppTab = 'map' | 'kpis' | 'modelos';

export interface ActiveFilters {
  tab: AppTab;
  product: ProductFilter;
  period: string; // 'last_week' | 'last_4_weeks' | 'last_90_days' | 'last_12_months' | 'custom' | 'month:YYYY-MM'
  startDate?: string;
  endDate?: string;
  bandeira: string;
  mapLayer: MapLayer;
  regionId?: number;
  stateId?: number;
  municipalityId?: number;
}

export interface SyncStatus {
  running: boolean;
  phase: 'idle' | 'ibge' | 'recent' | 'history' | 'done' | 'error';
  message: string;
  completedFiles: number;
  totalFiles: number;
  currentFile: string | null;
  lastSyncAt: string | null;
  latestCollectionDate: string | null;
  earliestCollectionDate: string | null;
  totalRows: number;
  matchedRows: number;
  unmatchedRows: number;
  error: string | null;
}

export interface FiltersMeta {
  minDate: string | null;
  maxDate: string | null;
  months: { value: string; anoMes: string; label: string }[];
  bandeiras: { value: string; label: string; count: number }[];
  regions: { id: number; sigla: string; nome: string }[];
  states: {
    id: number;
    sigla: string;
    nome: string;
    regionId: number;
    regionNome: string;
    regionSigla: string;
  }[];
}

export interface ScopeDescriptor {
  level: 'brazil' | 'region' | 'state' | 'municipality';
  name: string;
  region?: { id: number; sigla: string; nome: string };
  state?: { id: number; sigla: string; nome: string; regionId: number };
  municipality?: { id: number; nome: string; stateId: number; stateSigla: string; regionId: number };
}

export interface ResolvedPeriod {
  label: string;
  start: string;
  end: string;
  prevStart: string;
  prevEnd: string;
  latestAvailableDate: string | null;
}

export interface SummaryResponse {
  scope: ScopeDescriptor;
  period: ResolvedPeriod;
  hasData: boolean;
  avgPrice: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  spread: number | null;
  stationCount: number;
  sampleCount: number;
  municipalityCount: number;
  prevAvgPrice: number | null;
  variationPct: number | null;
  variationAbs: number | null;
  brazilAvgPrice: number | null;
  diffFromBrazilPct: number | null;
  cheapestContext: {
    price: number | null;
    revenda: string;
    location: string;
    bandeira: string;
  } | null;
  priciestContext: {
    price: number | null;
    revenda: string;
    location: string;
    bandeira: string;
  } | null;
  stateReference: {
    stateName: string;
    stateSigla: string;
    avgPrice: number | null;
    minPrice: number | null;
    maxPrice: number | null;
    stationCount: number;
  } | null;
}

export interface MapFeatureDatum {
  id: number;
  code: string;
  nome: string;
  sigla?: string;
  regionId?: number;
  stateId?: number;
  stateSigla?: string;
  hasData: boolean;
  avgPrice: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  stationCount: number;
  sampleCount: number;
  municipalityCount: number;
  prevAvgPrice: number | null;
  variationPct: number | null;
}

export interface MapResponse {
  level: 'region' | 'state' | 'municipality';
  period: ResolvedPeriod;
  domain: { min: number; max: number; avg: number } | null;
  coveredCount: number;
  totalEntities: number;
  stateReference: {
    id: number;
    nome: string;
    sigla: string;
    avgPrice: number | null;
    minPrice: number | null;
    maxPrice: number | null;
    stationCount: number;
  } | null;
  items: MapFeatureDatum[];
}

export interface TimeSeriesPoint {
  bucket: string;
  label: string;
  brazilAvg: number | null;
  scopeAvg: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  stationCount: number;
}

export interface TimeSeriesResponse {
  granularity: 'week' | 'month';
  scope: ScopeDescriptor;
  activePeriod: { start: string; end: string };
  points: TimeSeriesPoint[];
}

export interface RankingItem {
  id: number;
  level: 'state' | 'municipality';
  nome: string;
  sigla: string;
  parentName: string;
  stateId: number;
  regionId: number;
  avgPrice: number;
  minPrice: number | null;
  maxPrice: number | null;
  stationCount: number;
  variationPct: number | null;
  diffFromBrazilPct: number | null;
}

export interface RankingResponse {
  rankLevel: 'state' | 'municipality';
  scope: ScopeDescriptor;
  period: ResolvedPeriod;
  brazilAvg: number | null;
  items: RankingItem[];
}

export interface StationItem {
  id: number;
  revenda: string;
  cnpj: string;
  bandeira: string;
  endereco: string;
  bairro: string;
  cep: string;
  municipioId: number | null;
  municipioNome: string;
  stateSigla: string;
  produto: string;
  dataColeta: string;
  valorVenda: number;
}

export interface StationsResponse {
  scope: ScopeDescriptor;
  period: ResolvedPeriod;
  total: number;
  limit: number;
  offset: number;
  items: StationItem[];
}

export interface SearchResult {
  type: 'region' | 'state' | 'municipality';
  id: number;
  label: string;
  subtitle: string;
  regionId: number;
  stateId?: number;
  municipalityId?: number;
  hasAnpCoverage: boolean;
}

// =========================================================================
// Phase 2: Intelligence, ML Forecast, Relations & News Types
// =========================================================================

export type NewsDriverKey =
  | 'petrobras'
  | 'brent'
  | 'dolar'
  | 'impostos'
  | 'biodiesel'
  | 'logistica';

export type NewsSentiment = 'alta' | 'queda' | 'neutro';

export interface MacroSnapshot {
  usd: { date: string; value: number; change30dPct: number | null } | null;
  brent: { date: string; value: number; change30dPct: number | null } | null;
  brentBrlLiter: number | null;
  ipca: { date: string; value: number; change30dPct: number | null } | null;
  selic: { date: string; value: number; change30dPct: number | null } | null;
  lastMacroSyncAt: string | null;
}

export interface ForecastHistoryPoint {
  week: string;
  label: string;
  actual: number;
  minPrice: number;
  maxPrice: number;
  samples: number;
  usd: number;
  brentUsd: number;
  brentBrlLiter: number;
  backtestPred: number | null;
}

export interface ForecastFuturePoint {
  week: string;
  label: string;
  predicted: number;
  basePredicted: number;
  low80: number;
  high80: number;
  low95: number;
  high95: number;
}

export interface FeatureImportanceItem {
  key: string;
  label: string;
  description: string;
  weightPct: number;
  correlation: number;
  direction: 'alta' | 'queda' | 'estavel';
  rank: number;
}

export interface FactorTimelinePoint {
  week: string;
  label: string;
  actual: number;
  brentBrl: number;
  usd: number;
  parityGapPct: number;
  momentumPct: number;
  ipcaMom: number;
  seasonPct: number;
  contribBrent: number;
  contribMomentum: number;
  contribParity: number;
  contribSeason: number;
  contribIpca: number;
  contribUsd: number;
}

export interface ActiveEventInfluenceItem {
  id: string;
  date: string;
  title: string;
  driver: string;
  sentiment: NewsSentiment;
  source: string;
  url: string | null;
  isCustom: boolean;
  contributionPct: number;
}

export interface EventsInfluenceSummary {
  applied: boolean;
  totalPulsePct: number;
  totalPulseAbs: number;
  eventAdjustedEndPrice: number;
  newsBalanceScore: number;
  newsPulsePct: number;
  customPulsePct: number;
  recentNewsCount: number;
  customEventsCount: number;
  activeEvents: ActiveEventInfluenceItem[];
}

export interface ForecastResponse {
  ready: boolean;
  message?: string;
  scope: ScopeDescriptor;
  horizon: number;
  hasScenarioOverride?: boolean;
  applyEventsPulse?: boolean;
  eventsInfluence?: EventsInfluenceSummary;
  scenarioInputs?: {
    baseUsd: number;
    baseBrent: number;
    usdTarget: number;
    brentTarget: number;
    shockPct: number;
  };
  macroSnapshot: MacroSnapshot;
  headline?: {
    currentPrice: number;
    currentWeek: string;
    projectedPrice: number;
    projectedWeek: string;
    projectedLow80: number;
    projectedHigh80: number;
    projectedLow95: number;
    projectedHigh95: number;
    expectedDeltaAbs: number;
    expectedDeltaPct: number;
    baseProjectedPrice: number;
    baseDeltaPct: number;
    scenarioDiffAbs: number;
    trendLabel: 'alta' | 'queda' | 'estavel';
  };
  model?: {
    name: string;
    bestLambda: number;
    holtParams: { alpha: number; beta: number; phi: number };
    metrics: {
      mape: number;
      rmse: number;
      mae: number;
      r2: number;
      directionalAccuracy: number;
      backtestWeeks: number;
      trainingWeeks: number;
      ridgeWeightPct: number;
      holtWeightPct: number;
    };
    featureImportance: FeatureImportanceItem[];
  };
  history?: ForecastHistoryPoint[];
  forecast?: ForecastFuturePoint[];
  factorTimeline?: FactorTimelinePoint[];
}

export interface RelationEntitySummary {
  key: string;
  id: number;
  level: 'brazil' | 'region' | 'state';
  nome: string;
  sigla: string;
  parentName: string;
  currentPrice: number;
  startPrice: number;
  cumulativeChangePct: number;
  cumulativeChangeAbs: number;
  volatilityPct: number;
  spreadVsBrazilAbs: number;
  spreadVsBrazilPct: number;
  corrWithBrazil: number;
  corrWithBrentBrl: number;
  bestLagBrazil: number;
  bestLagBrent: number;
  bestCorrBrent: number;
  passThroughSpeed: 'rapido' | 'sincrono' | 'lento';
}

export interface CorrelationMatrix {
  labels: { key: string; label: string; shortLabel: string }[];
  cells: number[][];
}

export interface RelationsResponse {
  windowWeeks: number;
  startWeek: string | null;
  endWeek: string | null;
  weeks: string[];
  weekLabels: string[];
  brazil: RelationEntitySummary;
  regions: RelationEntitySummary[];
  states: RelationEntitySummary[];
  matrices: {
    regions: CorrelationMatrix;
    states: CorrelationMatrix;
  };
  series: Record<
    string,
    {
      key: string;
      label: string;
      shortLabel: string;
      level: string;
      prices: number[];
      base100: number[];
    }
  >;
}

export interface NewsDriverSummary {
  key: NewsDriverKey;
  label: string;
  shortLabel: string;
  description: string;
  count: number;
  sharePct: number;
  alta: number;
  queda: number;
  neutro: number;
  netScore: number;
  predominant: NewsSentiment;
  avgObservedMovePct: number | null;
  latestTitle: string | null;
  latestDate: string | null;
}

export interface ChartEventMarker {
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

export interface NewsFeedItem {
  id: number;
  title: string;
  source: string;
  url: string;
  publishedAt: string;
  driver: NewsDriverKey;
  driverLabel: string;
  driverShort: string;
  sentiment: NewsSentiment;
  relevance: number;
}

export interface CustomEventItem {
  id: number;
  eventDate: string;
  title: string;
  driver: NewsDriverKey;
  driverLabel: string;
  driverShort: string;
  sentiment: NewsSentiment;
  notes: string | null;
  impactPct: number | null;
  url: string | null;
  createdAt: string;
}

export interface ArenaModelEntry {
  id: string;
  rank: number;
  name: string;
  shortName: string;
  family: string;
  usesMacro: boolean;
  isCurrent: boolean;
  isBaseline: boolean;
  isBestRmse: boolean;
  isBestDir: boolean;
  color: string;
  pros: string;
  cons: string;
  summary: string;
  metrics: {
    mape: number;
    rmse: number;
    mae: number;
    maxError: number;
    r2: number;
    directionalAccuracy: number;
    skillVsNaivePct: number;
    overallScore: number;
  };
  projectedEndPrice: number;
  projectedDeltaPct: number;
  backtest: number[];
  forecast: number[];
}

export interface ModelArenaResponse {
  ready: boolean;
  message?: string;
  scope: ScopeDescriptor;
  horizon: number;
  currentPrice?: number;
  currentWeek?: string;
  trainingWeeks?: number;
  backtestWeeks?: number;
  bestRmseId?: string;
  bestDirId?: string;
  consensus?: {
    medianEndPrice: number;
    minEndPrice: number;
    maxEndPrice: number;
    spreadAbs: number;
  };
  verdict?: string;
  models?: ArenaModelEntry[];
  backtestTimeline?: Record<string, string | number>[];
  forecastTimeline?: Record<string, string | number | [number, number]>[];
}

export interface NewsIntelligenceResponse {
  lastNewsSyncAt: string | null;
  thermometer: {
    score: number;
    label: string;
    alta: number;
    queda: number;
    neutro: number;
    sampleSize: number;
  };
  driversSummary: NewsDriverSummary[];
  chartMarkers: ChartEventMarker[];
  feed: NewsFeedItem[];
  customEvents: CustomEventItem[];
}
