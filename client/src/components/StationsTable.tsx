import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Fuel,
  MapPin,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type { ActiveFilters, StationsResponse, SummaryResponse } from '../types';
import { api } from '../lib/api';
import { formatDateBr, formatNumber, formatPrice } from '../lib/format';
import { useBrazilCurrency } from '../context/CurrencyContext';
import { useI18n } from '../context/I18nContext';

interface StationsTableProps {
  filters: ActiveFilters;
  summary: SummaryResponse | null;
  refreshTick: number;
  onViewStateStations: (stateId: number, regionId?: number) => void;
}

const PAGE_SIZE = 25;

export function StationsTable({
  filters,
  summary,
  refreshTick,
  onViewStateStations,
}: StationsTableProps) {
  const { fmt, unitLabel, isUsd } = useBrazilCurrency();
  const { tx } = useI18n();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortBy, setSortBy] = useState<'price_asc' | 'price_desc' | 'date_desc' | 'name_asc'>('price_asc');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<StationsResponse | null>(null);
  const [loading, setLoading] = useState(false);

  // Debounce search input
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(0);
    }, 220);
    return () => clearTimeout(t);
  }, [search]);

  // Reset pagination when geographic or main filters change
  useEffect(() => {
    setPage(0);
  }, [
    filters.product,
    filters.period,
    filters.startDate,
    filters.endDate,
    filters.bandeira,
    filters.regionId,
    filters.stateId,
    filters.municipalityId,
    sortBy,
  ]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getStations(filters, {
        search: debouncedSearch,
        sortBy,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [filters, debouncedSearch, sortBy, page, refreshTick]);

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const startRow = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const endRow = Math.min(total, (page + 1) * PAGE_SIZE);

  const scopeName = data?.scope.name ?? summary?.scope.name ?? 'Brasil';
  const isMunicipality = Boolean(filters.municipalityId);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
      {/* Header & controls */}
      <div className="flex flex-col gap-3 border-b border-slate-200/80 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <Fuel className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {tx('Postos Pesquisados pela ANP', 'Estaciones Relevadas por la ANP', 'ANP Surveyed Stations')} · {scopeName}
              </h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 tabular-nums dark:bg-slate-800 dark:text-slate-300">
                {formatNumber(total)}{' '}
                {total === 1
                  ? tx('coleta', 'muestra', 'sample')
                  : tx('coletas', 'muestras', 'samples')}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isMunicipality
                ? tx(
                    'Microdados oficiais por posto revendedor no município selecionado',
                    'Microdatos oficiales por estación de servicio en el municipio seleccionado',
                    'Official retail station microdata for the selected municipality'
                  )
                : tx(
                    'Clique em um município no mapa ou ranking para filtrar os postos locais',
                    'Haz clic en un municipio en el mapa o ranking para filtrar las estaciones locales',
                    'Click any city on the map or ranking to filter local stations'
                  )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Table Search */}
          <div className="relative min-w-[200px] flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tx(
                'Filtrar revenda, bairro ou bandeira...',
                'Filtrar estación, barrio o bandera...',
                'Filter station, district or brand...'
              )}
              className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          {/* Sort */}
          <div className="relative flex items-center">
            <SlidersHorizontal className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
            <select
              aria-label={tx('Ordenar postos', 'Ordenar estaciones', 'Sort stations')}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="h-8 rounded-lg border border-slate-200 bg-slate-50/70 pl-8 pr-6 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
            >
              <option value="price_asc">{tx('Menor preço', 'Menor precio', 'Lowest price')}</option>
              <option value="price_desc">{tx('Maior preço', 'Mayor precio', 'Highest price')}</option>
              <option value="date_desc">{tx('Coleta mais recente', 'Muestra más reciente', 'Latest survey')}</option>
              <option value="name_asc">{tx('Nome (A–Z)', 'Nombre (A–Z)', 'Name (A–Z)')}</option>
            </select>
          </div>
        </div>
      </div>

      {/* Empty State for non-surveyed municipality */}
      {!loading && total === 0 && isMunicipality && !debouncedSearch ? (
        <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800">
            <MapPin className="h-5 w-5" />
          </div>
          <div className="max-w-md space-y-1">
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
              {tx(
                `Sem coleta direta da ANP em ${scopeName} neste período`,
                `Sin relevamiento directo de la ANP en ${scopeName} en este período`,
                `No direct ANP survey in ${scopeName} for this period`
              )}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tx(
                'A pesquisa semanal da ANP cobre uma amostra selecionada de municípios brasileiros.',
                'La encuesta semanal de la ANP cubre una muestra seleccionada de municipios brasileños.',
                'ANP weekly surveys cover a selected sample of Brazilian municipalities.'
              )}
              {summary?.stateReference && summary.stateReference.avgPrice !== null && (
                <>
                  {' '}
                  {tx('A média oficial de referência para', 'El promedio oficial de referencia para', 'The official benchmark for')}{' '}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {summary.stateReference.stateName}
                  </strong>{' '}
                  {tx('neste período é', 'en este período es', 'in this period is')}{' '}
                  <strong className="font-mono-num text-slate-900 dark:text-white">
                    {fmt(summary.stateReference.avgPrice)}/L
                  </strong>
                  .
                </>
              )}
            </p>
          </div>
          {summary?.scope.state && (
            <button
              type="button"
              onClick={() =>
                onViewStateStations(summary.scope.state!.id, summary.scope.state!.regionId)
              }
              className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {tx(
                `Ver postos pesquisados em ${summary.scope.state.nome}`,
                `Ver estaciones relevadas en ${summary.scope.state.nome}`,
                `View surveyed stations in ${summary.scope.state.nome}`
              )}
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Responsive Table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                  <th className="px-4 py-2.5 sm:px-5">
                    {tx('Posto Revendedor & Endereço', 'Estación y Dirección', 'Retail Station & Address')}
                  </th>
                  {!isMunicipality && (
                    <th className="px-3 py-2.5">{tx('Município', 'Municipio', 'City')}</th>
                  )}
                  <th className="px-3 py-2.5">{tx('Bandeira', 'Bandera', 'Brand')}</th>
                  <th className="px-3 py-2.5">{tx('Produto', 'Producto', 'Product')}</th>
                  <th className="px-3 py-2.5">{tx('Data da Coleta', 'Fecha', 'Survey Date')}</th>
                  <th className="px-4 py-2.5 text-right sm:px-5">
                    {tx('Preço', 'Precio', 'Price')} ({unitLabel})
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {loading && (!data || data.items.length === 0) ? (
                  Array.from({ length: 6 }).map((_, idx) => (
                    <tr key={idx} className="animate-pulse">
                      <td colSpan={isMunicipality ? 5 : 6} className="px-5 py-3.5">
                        <div className="h-4 w-full rounded bg-slate-100 dark:bg-slate-800" />
                      </td>
                    </tr>
                  ))
                ) : data && data.items.length > 0 ? (
                  data.items.map((st) => (
                    <tr
                      key={st.id}
                      className="transition hover:bg-slate-50/90 dark:hover:bg-slate-800/40"
                    >
                      <td className="max-w-[340px] px-4 py-3 sm:px-5">
                        <div className="truncate font-semibold text-slate-900 dark:text-slate-100" title={st.revenda}>
                          {st.revenda}
                        </div>
                        <div
                          className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400"
                          title={[st.endereco, st.bairro, st.cep].filter(Boolean).join(' · ')}
                        >
                          {[st.endereco, st.bairro].filter(Boolean).join(' · ') || 'Endereço não informado'}
                        </div>
                      </td>
                      {!isMunicipality && (
                        <td className="whitespace-nowrap px-3 py-3 text-slate-700 dark:text-slate-300">
                          {st.municipioNome} <span className="text-slate-400">({st.stateSigla})</span>
                        </td>
                      )}
                      <td className="whitespace-nowrap px-3 py-3">
                        <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {st.bandeira}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            st.produto === 'DIESEL S10'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                              : 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                          }`}
                        >
                          {st.produto === 'DIESEL S10' ? 'Diesel S10' : 'Diesel S500'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-600 tabular-nums dark:text-slate-400">
                        {formatDateBr(st.dataColeta)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right sm:px-5">
                        <div className="font-mono-num text-sm font-bold text-slate-900 dark:text-white">
                          {fmt(st.valorVenda)}
                        </div>
                        {isUsd && (
                          <div className="font-mono-num text-[10px] text-slate-400">
                            {formatPrice(st.valorVenda)}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={isMunicipality ? 5 : 6}
                      className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                    >
                      {tx(
                        'Nenhum posto encontrado para os filtros aplicados.',
                        'No se encontraron estaciones para los filtros aplicados.',
                        'No stations found for the applied filters.'
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          {total > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 bg-slate-50/60 px-4 py-2.5 text-xs text-slate-500 sm:px-5 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
              <span className="tabular-nums">
                {tx('Exibindo', 'Mostrando', 'Showing')}{' '}
                <strong className="text-slate-800 dark:text-slate-200">{startRow}–{endRow}</strong>{' '}
                {tx('de', 'de', 'of')}{' '}
                <strong className="text-slate-800 dark:text-slate-200">{formatNumber(total)}</strong>{' '}
                {tx('coletas', 'muestras', 'samples')}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  {tx('Anterior', 'Anterior', 'Previous')}
                </button>
                <span className="px-2 font-medium tabular-nums">
                  {page + 1} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page + 1 >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {tx('Próxima', 'Siguiente', 'Next')}
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
