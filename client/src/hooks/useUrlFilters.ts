import { useCallback, useEffect, useState } from 'react';
import type {
  ActiveFilters,
  AppTab,
  CountryScope,
  CurrencyMode,
  MapLayer,
  ProductFilter,
} from '../types';

function parseNum(v: string | null): number | undefined {
  if (!v) return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

function readFiltersFromUrl(): ActiveFilters {
  const params = new URLSearchParams(window.location.search);
  const countryRaw = (params.get('pais') ?? 'BR').toUpperCase();
  const country: CountryScope =
    countryRaw === 'MX' || countryRaw === 'CL' || countryRaw === 'AR' || countryRaw === 'LATAM'
      ? countryRaw
      : 'BR';

  const currRaw = (params.get('moeda') ?? 'LOCAL').toUpperCase();
  const currency: CurrencyMode =
    currRaw === 'BRL' || currRaw === 'USD' ? currRaw : 'LOCAL';

  const tabRaw = params.get('aba');
  const tab: AppTab =
    tabRaw === 'kpis'
      ? 'kpis'
      : tabRaw === 'ml'
        ? 'ml'
        : tabRaw === 'repasse'
          ? 'kpis'
          : tabRaw === 'modelos'
            ? 'modelos'
            : 'map';

  const prodRaw = (params.get('produto') ?? 'S10').toUpperCase();
  const product: ProductFilter =
    prodRaw === 'S500' ? 'S500' : prodRaw === 'ALL' ? 'ALL' : 'S10';

  const layerRaw = params.get('camada');
  const mapLayer: MapLayer = layerRaw === 'region' ? 'region' : 'state';

  return {
    country,
    currency,
    tab,
    product,
    period: params.get('periodo') || 'last_week',
    startDate: params.get('inicio') || undefined,
    endDate: params.get('fim') || undefined,
    bandeira: params.get('bandeira') || 'ALL',
    mapLayer,
    regionId: parseNum(params.get('regiao')),
    stateId: parseNum(params.get('uf')),
    municipalityId: parseNum(params.get('municipio')),
    admin1Code: params.get('admin1') || undefined,
  };
}

function writeFiltersToUrl(filters: ActiveFilters): void {
  const params = new URLSearchParams();
  if (filters.country !== 'BR') params.set('pais', filters.country);
  if (filters.currency !== 'LOCAL') params.set('moeda', filters.currency);
  if (filters.tab !== 'map') params.set('aba', filters.tab);
  if (filters.product !== 'S10') params.set('produto', filters.product);
  if (filters.period !== 'last_week') params.set('periodo', filters.period);
  if (filters.period === 'custom') {
    if (filters.startDate) params.set('inicio', filters.startDate);
    if (filters.endDate) params.set('fim', filters.endDate);
  }
  if (filters.bandeira && filters.bandeira !== 'ALL') {
    params.set('bandeira', filters.bandeira);
  }
  if (filters.mapLayer !== 'state') params.set('camada', filters.mapLayer);
  if (filters.regionId) params.set('regiao', String(filters.regionId));
  if (filters.stateId) params.set('uf', String(filters.stateId));
  if (filters.municipalityId) params.set('municipio', String(filters.municipalityId));
  if (filters.admin1Code) params.set('admin1', filters.admin1Code);

  const query = params.toString();
  const nextUrl = query ? `${window.location.pathname}?${query}` : window.location.pathname;
  if (nextUrl !== `${window.location.pathname}${window.location.search}`) {
    window.history.replaceState(null, '', nextUrl);
  }
}

export function useUrlFilters() {
  const [filters, setFiltersState] = useState<ActiveFilters>(() => readFiltersFromUrl());

  useEffect(() => {
    writeFiltersToUrl(filters);
  }, [filters]);

  useEffect(() => {
    const onPopState = () => setFiltersState(readFiltersFromUrl());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const updateFilters = useCallback((patch: Partial<ActiveFilters>) => {
    setFiltersState((prev) => ({ ...prev, ...patch }));
  }, []);

  const navigateToBrazil = useCallback((layer?: MapLayer) => {
    setFiltersState((prev) => ({
      ...prev,
      mapLayer: layer ?? prev.mapLayer,
      regionId: undefined,
      stateId: undefined,
      municipalityId: undefined,
    }));
  }, []);

  const navigateToRegion = useCallback((regionId: number) => {
    setFiltersState((prev) => ({
      ...prev,
      mapLayer: 'state',
      regionId,
      stateId: undefined,
      municipalityId: undefined,
    }));
  }, []);

  const navigateToState = useCallback((stateId: number, regionId?: number) => {
    setFiltersState((prev) => ({
      ...prev,
      regionId: regionId ?? prev.regionId,
      stateId,
      municipalityId: undefined,
    }));
  }, []);

  const navigateToMunicipality = useCallback(
    (municipalityId: number, stateId: number, regionId?: number) => {
      setFiltersState((prev) => ({
        ...prev,
        regionId: regionId ?? prev.regionId,
        stateId,
        municipalityId,
      }));
    },
    []
  );

  return {
    filters,
    updateFilters,
    navigateToBrazil,
    navigateToRegion,
    navigateToState,
    navigateToMunicipality,
  };
}
