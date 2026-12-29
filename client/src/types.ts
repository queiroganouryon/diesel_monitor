export type ProductFilter = 'S10' | 'S500' | 'ALL';
export type MapLayer = 'state' | 'region';
export type AppTab = 'map' | 'kpis' | 'ml' | 'modelos';
export type CountryScope = 'BR' | 'MX' | 'CL' | 'AR' | 'LATAM';
export type LatamCountryCode = 'MX' | 'CL' | 'AR';
export type CurrencyMode = 'LOCAL' | 'BRL' | 'USD';

export interface ActiveFilters {
  country: CountryScope;
  currency: CurrencyMode;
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
  admin1Code?: string;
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
  usd: { date: string; value: number; change30dPct: number | null; prev30dValue?: number | null; prev30dDate?: string | null } | null;
  brent: { date: string; value: number; change30dPct: number | null; prev30dValue?: number | null; prev30dDate?: string | null } | null;
  brentBrlLiter: number | null;
  ipca: { date: string; value: number; change30dPct: number | null; prev30dValue?: number | null; prev30dDate?: string | null } | null;
  selic: { date: string; value: number; change30dPct: number | null; prev30dValue?: number | null; prev30dDate?: string | null } | null;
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
  marketProfile?: CountryMarketProfile;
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

// =========================================================================
// Phase 3: Multi-Country LATAM Types
// =========================================================================

export interface FxCountryRate {
  currency: string;
  symbol: string;
  perUsd: number;
  toUsd: number;
  toBrl: number;
}

export interface LatamSyncState {
  country: LatamCountryCode;
  status: 'ok' | 'fallback' | 'unavailable' | 'syncing' | 'idle';
  message: string;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  latestDate: string | null;
  stationCount: number;
  rowCount: number;
  sourceName: string;
  sourceUrl: string;
}

export interface ArgentinaWeeklyBenchmark {
  priceArs: number;
  priceUsd: number | null;
  asOfDate: string;
  change1mPct: number | null;
  change3mPct: number | null;
  change1yPct: number | null;
  sourceName: string;
  sourceUrl: string;
  fetchedAt: string;
}

export interface LatamCountryMeta {
  code: LatamCountryCode;
  name: string;
  currency: string;
  currencySymbol: string;
  admin1Label: string;
  admin1Plural: string;
  localityLabel: string;
  sourceName: string;
  sourceUrl: string;
}

export interface LatamMapItem {
  code: string;
  name: string;
  hasData: boolean;
  avgPrice: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  stationCount: number;
  localityCount: number;
}

export interface LatamRankingItem {
  code: string;
  name: string;
  avgPrice: number;
  minPrice: number | null;
  maxPrice: number | null;
  stationCount: number;
  diffFromNatPct: number | null;
}

export interface CountryMarketProfile {
  code: 'BR' | 'MX' | 'CL' | 'AR';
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
  empiricalBeta4w: number | null;
  empiricalCorr4w: number | null;
  dominantLagWeeks: number | null;
  dominantLagCorr: number | null;
  stableWeeksPct: number | null;
}

export interface ArgentinaFadeeacResponse {
  ready: boolean;
  message?: string;
  marketProfile: CountryMarketProfile;
  lastSyncedAt: string | null;
  latestYm: string | null;
  latestLabel: string | null;
  latestSourceUrl: string | null;
  horizonMonths?: number;
  summary: {
    combustible: {
      momPct: number;
      ytdPct: number;
      yoyPct: number | null;
      indexBase100: number;
      projectedDeltaPct: number;
      projectedIndex: number;
    };
    general: {
      momPct: number;
      ytdPct: number;
      yoyPct: number | null;
      indexBase100: number;
      projectedDeltaPct: number;
      projectedIndex: number;
    };
    ipc: {
      momPct: number;
      yoyPct: number | null;
      indexBase100: number;
    };
    monthsCount: number;
  } | null;
  rubrosBreakdown: {
    code: string;
    label: string;
    momPct: number;
    ytdPct: number;
  }[];
  series: {
    ym: string;
    label: string;
    combMomPct: number;
    genMomPct: number;
    ipcMomPct: number;
    combIndex: number;
    genIndex: number;
    ipcIndex: number;
    arsIndex: number;
    brentArsIndex: number;
    backtestCombIndex: number | null;
    usdArs: number;
  }[];
  forecast: {
    ym: string;
    label: string;
    baseCombMomPct: number;
    combMomPct: number;
    baseCombIndex: number;
    combIndex: number;
    low80: number;
    high80: number;
    low95: number;
    high95: number;
    genMomPct: number;
    genIndex: number;
  }[];
  metrics: {
    mape: number;
    maeMomPct: number;
    directionalAccuracy: number;
    backtestMonths: number;
    trainingMonths: number;
    bestLambda: number;
  } | null;
  featureImportance: {
    key: string;
    label: string;
    weightPct: number;
    correlation: number;
    direction: 'alta' | 'queda' | 'neutro';
    description: string;
  }[];
  scenarioInputs: {
    baseIpcMom: number;
    baseFx: number;
    ipcTargetMom: number;
    fxTarget: number;
    shockPct: number;
    hasOverride: boolean;
  } | null;
}

export interface LatamDashboardResponse {
  country: LatamCountryCode;
  meta: LatamCountryMeta;
  marketProfile?: CountryMarketProfile;
  syncStatus: LatamSyncState;
  weeklyBenchmark?: ArgentinaWeeklyBenchmark | null;
  fxRate: FxCountryRate;
  hasData: boolean;
  snapshotDate: string | null;
  snapshotWeeksCount: number;
  activeAdmin1?: { code: string; name: string } | null;
  filtersMeta: {
    products: string[];
    brands: { value: string; count: number }[];
    admin1: { code: string; name: string }[];
  };
  summary: {
    scopeName: string;
    avgPrice: number | null;
    minPrice: number | null;
    maxPrice: number | null;
    spread: number | null;
    stationCount: number;
    sampleCount: number;
    localityCount: number;
    nationalAvgPrice: number | null;
    diffFromNationalPct: number | null;
    latestCollectedDate: string | null;
    cheapestContext: {
      price: number;
      station: string;
      location: string;
      brand: string;
    } | null;
    priciestContext: {
      price: number;
      station: string;
      location: string;
      brand: string;
    } | null;
  } | null;
  map: {
    domain: { min: number; max: number; avg: number } | null;
    coveredCount: number;
    totalEntities: number;
    items: LatamMapItem[];
  };
  ranking: LatamRankingItem[];
}

export interface LatamStationItem {
  id: number;
  admin1Code: string | null;
  admin1Name: string;
  locality: string | null;
  stationId: string;
  stationName: string;
  brand: string;
  address: string | null;
  product: string;
  priceLocal: number;
  currency: string;
  collectedDate: string;
}

export interface LatamStationsResponse {
  total: number;
  limit: number;
  offset: number;
  items: LatamStationItem[];
}

export interface LatamTimeSeriesPoint {
  period: string;
  label: string;
  scopeAvg: number | null;
  nationalAvg: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  sampleCount: number;
}

export interface LatamTimeSeriesResponse {
  country: LatamCountryCode;
  granularity: 'week' | 'month';
  scopeName: string;
  isNational: boolean;
  sourceLabel: string;
  weeksCount: number;
  points: LatamTimeSeriesPoint[];
}

export interface LatamIntelligenceResponse {
  country: LatamCountryCode;
  meta: LatamCountryMeta;
  marketProfile?: CountryMarketProfile;
  fxRate: FxCountryRate;
  horizon: number;
  mode: 'ml_ready' | 'structural_parity';
  accumulatedWeeks: number;
  mlThresholdWeeks: number;
  historySource?: string;
  hasData: boolean;
  currentPrice: number | null;
  currentDate: string | null;
  scenarioInputs: {
    baseFx: number;
    baseBrent: number;
    fxTarget: number;
    brentTarget: number;
    shockPct: number;
    ignoreCushion?: boolean;
    hasOverride: boolean;
  };
  macroKpis: {
    brentUsd: number;
    brentChange30dPct: number | null;
    fxPerUsd: number;
    fxChange30dPct: number | null;
    brentLocalLiter: number;
    paritySharePct: number | null;
    elasticityPct: number;
  };
  headline: {
    currentPrice: number;
    projectedPrice: number;
    baseProjectedPrice: number;
    projectedWeek: string;
    low80: number;
    high80: number;
    deltaPct: number;
    scenarioDiffLocal: number;
  } | null;
  metrics?: {
    mape: number;
    rmse: number;
    mae: number;
    r2: number;
    directionalAccuracy: number;
    backtestWeeks: number;
    trainingWeeks: number;
    ridgeWeightPct: number;
    holtWeightPct: number;
  } | null;
  featureImportance?: {
    key: string;
    label: string;
    weightPct: number;
    correlation: number;
    direction: 'alta' | 'queda' | 'neutro';
    description: string;
  }[];
  history?: {
    week: string;
    label: string;
    actual: number;
    backtestPred: number | null;
    brentLocalLiter: number;
    fxPerUsd: number;
  }[];
  snapshotsHistory: { date: string; avgPrice: number; stationCount: number }[];
  forecast: {
    week: string;
    label: string;
    basePredicted: number;
    predicted: number;
    low80: number;
    high80: number;
    low95: number;
    high95: number;
  }[];
  macroSeries: {
    week: string;
    label: string;
    brentUsd: number;
    fxPerUsd: number;
    brentLocalLiter: number;
  }[];
  news: NewsIntelligenceResponse;
}

export interface LatamOverviewCountry {
  code: 'BR' | 'MX' | 'CL' | 'AR';
  name: string;
  currency: string;
  currencySymbol: string;
  sourceName: string;
  status: string;
  statusMessage?: string;
  latestDate: string | null;
  stationCount: number;
  avgLocal: number | null;
  minLocal: number | null;
  maxLocal: number | null;
  avgUsd: number | null;
  minUsd: number | null;
  maxUsd: number | null;
  avgBrl: number | null;
  minBrl: number | null;
  maxBrl: number | null;
  fxPerUsd: number;
  fxChange30dPct: number | null;
  brentLocalLiter: number;
  brentSharePct: number | null;
}

export interface LatamOverviewSubdivision {
  country: 'BR' | 'MX' | 'CL' | 'AR';
  countryName: string;
  code: string;
  name: string;
  avgLocal: number;
  currencySymbol: string;
  avgUsd: number;
  avgBrl: number;
  stationCount: number;
}

export interface LocalizedText {
  pt: string;
  es: string;
  en: string;
}

export interface CountryFreightImpact {
  code: 'BR' | 'MX' | 'CL' | 'AR';
  fuelShareMinPct: number;
  fuelShareMaxPct: number;
  fuelShareMidPct: number;
  sensitivityPer10Pct: number;
  officialSource: string;
  surveyCadence: LocalizedText;
  methodologyNote: LocalizedText;
  costBreakdown: {
    fuelPct: number;
    laborPct: number;
    maintenanceTiresPct: number;
    tollsAdminOtherPct: number;
  };
  currentUsd: number | null;
  projectedUsd: number | null;
  projectedDeltaUsd: number | null;
  projectedFuelDeltaPct: number | null;
  low80Usd: number | null;
  high80Usd: number | null;
  projectedFreightImpactPct: number | null;
  projectedFreightImpactMinPct: number | null;
  projectedFreightImpactMaxPct: number | null;
  currencyNote: LocalizedText | null;
}

export type RiskLevel = 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW';

export interface StrategicActionItem {
  country: 'BR' | 'MX' | 'CL' | 'AR' | 'LATAM';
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
  code: 'BR' | 'MX' | 'CL' | 'AR';
  probabilityScore: number;
  impactScore: number;
  overallRiskScore: number;
  riskLevel: RiskLevel;
  costIncreaseAlert: boolean;
  projectedFuelDeltaPct: number | null;
  projectedFreightImpactPct: number | null;
  topRiskDrivers: LocalizedText[];
  recommendedActions: StrategicActionItem[];
  scoreBreakdown?: RiskScoreBreakdown;
}

export interface LatamGrowthSummaryItem {
  code: 'BR' | 'MX' | 'CL' | 'AR';
  name: string;
  currency: string;
  currencySymbol: string;
  mode: 'ml_ready' | 'structural_parity' | 'fadeeac_index' | 'offline';
  isIndexOnly?: boolean;
  hasHistory: boolean;
  weeksCount: number;
  mape: number | null;
  currentLocal: number | null;
  projectedLocal: number | null;
  currentUsd: number | null;
  projectedUsd: number | null;
  projectedDeltaUsd?: number | null;
  projectedLow80Usd?: number | null;
  projectedHigh80Usd?: number | null;
  currentBrl: number | null;
  projectedBrl: number | null;
  forecastDeltaPct: number | null;
}

export interface LatamOverviewResponse {
  horizon?: number;
  lastUpdatedAt?: string;
  splitWeekLabel?: string | null;
  marketProfiles?: CountryMarketProfile[];
  freightStudy?: CountryFreightImpact[];
  riskMatrix?: CountryRiskAssessment[];
  strategicPlaybook?: StrategicActionItem[];
  arFadeeacSummary?: {
    latestLabel: string | null;
    combMomPct: number;
    combYtdPct: number;
    combYoyPct: number | null;
    genMomPct: number;
    genYtdPct: number;
    ipcMomPct: number;
    monthsCount: number;
  } | null;
  fxSnapshot: {
    USD_BRL: { date: string | null; value: number; change30dPct: number | null; prev30dValue?: number | null; prev30dDate?: string | null };
    USD_MXN: { date: string | null; value: number; change30dPct: number | null; prev30dValue?: number | null; prev30dDate?: string | null };
    USD_CLP: { date: string | null; value: number; change30dPct: number | null; prev30dValue?: number | null; prev30dDate?: string | null };
    USD_ARS: { date: string | null; value: number; change30dPct: number | null; prev30dValue?: number | null; prev30dDate?: string | null };
    BRENT_USD: { date: string | null; value: number; change30dPct: number | null; prev30dValue?: number | null; prev30dDate?: string | null };
    rates: Record<'BR' | 'MX' | 'CL' | 'AR', FxCountryRate>;
  };
  countries: LatamOverviewCountry[];
  cheapestSubdivisions: LatamOverviewSubdivision[];
  priciestSubdivisions: LatamOverviewSubdivision[];
  totalSubdivisions: number;
  brentBase100Series: {
    week: string;
    label: string;
    BR: number;
    MX: number;
    CL: number;
    AR: number;
    USD: number;
  }[];
  growthForecastTimeline?: Record<string, string | number | boolean | null>[];
  growthSummary?: LatamGrowthSummaryItem[];
}

// =========================================================================
// Market Pass-Through Timing (Tempo de Repasse de Mercado)
// =========================================================================

export type PassThroughFactorKey = 'brent_usd' | 'usd_brl' | 'brent_brl';

export interface PassThroughLagPoint {
  lagWeeks: number;
  dayStart: number;
  dayEnd: number;
  dayMid: number;
  weekLabel: string;
  windowLabel: string;
  marginalBeta: number;
  cumulativeBeta: number;
  marginalSharePct: number;
  cumulativeSharePct: number;
}

export interface PassThroughCurveSummary {
  totalElasticity: number;
  meanDays: number;
  meanWeeks: number;
  t25Days: number;
  t50Days: number;
  t80Days: number;
  peakWeek: number;
  peakWindowLabel: string;
  hasSignal: boolean;
  curve: PassThroughLagPoint[];
}

export interface PassThroughFactorAnalysis {
  key: PassThroughFactorKey;
  label: string;
  shortLabel: string;
  unitHint: string;
  description: string;
  overall: PassThroughCurveSummary;
  rise: PassThroughCurveSummary;
  drop: PassThroughCurveSummary;
  asymmetryRatio: number;
  asymmetryDiffDays: number;
  asymmetryStatus: 'rockets_feathers' | 'symmetric' | 'faster_drop';
  asymmetryLabel: string;
}

export interface LocalityPassThroughSpeed {
  key: string;
  id: number;
  level: 'brazil' | 'region' | 'state';
  nome: string;
  sigla: string;
  parentName: string;
  currentPrice: number;
  brentOverallMeanDays: number;
  brentRiseMeanDays: number;
  brentDropMeanDays: number;
  brentT50Days: number;
  brentT80Days: number;
  usdOverallMeanDays: number;
  totalElasticity: number;
  asymmetryRatio: number;
  speedTier: 'rapido' | 'medio' | 'lento';
}

export interface HistoricalShockEpisode {
  id: string;
  factor: 'brent_usd' | 'usd_brl';
  factorLabel: string;
  direction: 'alta' | 'queda';
  shockWeek: string;
  shockDateLabel: string;
  shockPct: number;
  firstSignalDays: number | null;
  peakImpactDays: number | null;
  pumpResponsePct: number;
  pumpDeltaAbs: number;
  startPrice: number;
  peakPrice: number;
  passThroughRatio: number;
  summary: string;
}

export interface PassThroughResponse {
  scope: ScopeDescriptor;
  product: ProductFilter;
  windowWeeks: number;
  sampleWeeks: number;
  startWeek: string | null;
  endWeek: string | null;
  referenceDate: string;
  currentPrice: number;
  macro: {
    brentUsd: number | null;
    usdBrl: number | null;
    brentBrlLiter: number | null;
    brentDate: string | null;
    usdDate: string | null;
  };
  factors: Record<PassThroughFactorKey, PassThroughFactorAnalysis>;
  brazilBenchmark: LocalityPassThroughSpeed;
  regionalSpeeds: LocalityPassThroughSpeed[];
  stateSpeeds: LocalityPassThroughSpeed[];
  episodes: HistoricalShockEpisode[];
  methodology: {
    modelName: string;
    maxLagWeeks: number;
    horizonDays: number;
    note: string;
  };
}
