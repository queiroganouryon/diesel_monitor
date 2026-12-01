import { useEffect, useRef, useState } from 'react';
import { Calendar, Download, Building2, MapPin, Search, X } from 'lucide-react';
import type { ActiveFilters, FiltersMeta, ProductFilter, SearchResult } from '../types';
import { api } from '../lib/api';

interface FilterBarProps {
  filters: ActiveFilters;
  meta: FiltersMeta | null;
  onUpdate: (patch: Partial<ActiveFilters>) => void;
  onSelectLocation: (result: SearchResult) => void;
  exportUrl: string;
}

const PRODUCT_OPTIONS: { value: ProductFilter; label: string; short: string }[] = [
  { value: 'S10', label: 'Diesel S10', short: 'S10' },
  { value: 'S500', label: 'Diesel S500', short: 'S500' },
  { value: 'ALL', label: 'Ambos', short: 'Ambos' },
];

export function FilterBar({
  filters,
  meta,
  onUpdate,
  onSelectLocation,
  exportUrl,
}: FilterBarProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [openDropdown, setOpenDropdown] = useState(false);
  const [searching, setSearching] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.searchLocations(trimmed);
        if (!cancelled) {
          setResults(res.results);
          setActiveIndex(-1);
          setOpenDropdown(true);
        }
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setOpenDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleChoose = (item: SearchResult) => {
    onSelectLocation(item);
    setQuery('');
    setResults([]);
    setOpenDropdown(false);
  };

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        {/* Left filter controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Product segmented control */}
          <div
            role="group"
            aria-label="Tipo de Diesel"
            className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800/90"
          >
            {PRODUCT_OPTIONS.map((opt) => {
              const active = filters.product === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onUpdate({ product: opt.value })}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Period select */}
          <div className="relative flex items-center">
            <Calendar className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
            <select
              aria-label="Período de análise"
              value={filters.period}
              onChange={(e) => {
                const next = e.target.value;
                if (next === 'custom') {
                  onUpdate({
                    period: 'custom',
                    startDate: filters.startDate ?? meta?.minDate ?? undefined,
                    endDate: filters.endDate ?? meta?.maxDate ?? undefined,
                  });
                } else {
                  onUpdate({ period: next });
                }
              }}
              className="h-9 rounded-xl border border-slate-200 bg-slate-50/70 pl-8 pr-7 text-xs font-medium text-slate-800 transition focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:border-emerald-400"
            >
              <optgroup label="Janelas rápidas">
                <option value="last_week">Última semana oficial</option>
                <option value="last_4_weeks">Últimas 4 semanas</option>
                <option value="last_90_days">Últimos 90 dias</option>
                <option value="last_12_months">Últimos 12 meses</option>
                <option value="custom">Intervalo personalizado...</option>
              </optgroup>
              {meta && meta.months.length > 0 && (
                <optgroup label="Meses oficiais ANP">
                  {meta.months.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {/* Custom date pickers */}
          {filters.period === 'custom' && (
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800/80">
              <input
                type="date"
                aria-label="Data inicial"
                value={filters.startDate ?? ''}
                min={meta?.minDate ?? undefined}
                max={meta?.maxDate ?? undefined}
                onChange={(e) => onUpdate({ startDate: e.target.value })}
                className="bg-transparent text-xs font-medium text-slate-800 focus:outline-none dark:text-slate-100"
              />
              <span className="text-slate-400">até</span>
              <input
                type="date"
                aria-label="Data final"
                value={filters.endDate ?? ''}
                min={meta?.minDate ?? undefined}
                max={meta?.maxDate ?? undefined}
                onChange={(e) => onUpdate({ endDate: e.target.value })}
                className="bg-transparent text-xs font-medium text-slate-800 focus:outline-none dark:text-slate-100"
              />
            </div>
          )}

          {/* Bandeira select */}
          <div className="relative flex items-center">
            <Building2 className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
            <select
              aria-label="Bandeira do posto"
              value={filters.bandeira}
              onChange={(e) => onUpdate({ bandeira: e.target.value })}
              className="h-9 max-w-[210px] rounded-xl border border-slate-200 bg-slate-50/70 pl-8 pr-7 text-xs font-medium text-slate-800 transition focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:border-emerald-400"
            >
              <option value="ALL">Todas as bandeiras</option>
              {meta?.bandeiras.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Right: Global location search + Export */}
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2.5 xl:max-w-lg">
          <div ref={searchBoxRef} className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onFocus={() => results.length > 0 && setOpenDropdown(true)}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (!openDropdown || results.length === 0) return;
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActiveIndex((prev) => (prev + 1) % results.length);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActiveIndex((prev) => (prev <= 0 ? results.length - 1 : prev - 1));
                } else if (e.key === 'Enter' && activeIndex >= 0) {
                  e.preventDefault();
                  handleChoose(results[activeIndex]);
                } else if (e.key === 'Escape') {
                  setOpenDropdown(false);
                }
              }}
              placeholder="Ir para região, estado ou município..."
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-8 pr-8 text-xs font-medium text-slate-800 placeholder:text-slate-400 transition focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-400"
            />
            {query && (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => {
                  setQuery('');
                  setResults([]);
                  setOpenDropdown(false);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            {openDropdown && (results.length > 0 || searching) && (
              <div className="thin-scroll absolute left-0 right-0 top-10 z-40 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                {searching && results.length === 0 ? (
                  <div className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                    Buscando localidades IBGE...
                  </div>
                ) : (
                  results.map((item, idx) => (
                    <button
                      key={`${item.type}-${item.id}`}
                      type="button"
                      onClick={() => handleChoose(item)}
                      onMouseEnter={() => setActiveIndex(idx)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition ${
                        idx === activeIndex
                          ? 'bg-emerald-50 text-slate-900 dark:bg-emerald-500/15 dark:text-white'
                          : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/80'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold">{item.label}</div>
                          <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {item.subtitle}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          item.type === 'region'
                            ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                            : item.type === 'state'
                              ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300'
                              : item.hasAnpCoverage
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {item.type === 'region'
                          ? 'Região'
                          : item.type === 'state'
                            ? 'Estado'
                            : item.hasAnpCoverage
                              ? 'ANP'
                              : 'IBGE'}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <a
            href={exportUrl}
            download
            title="Baixar relatório em planilha (CSV compatível com Excel) do recorte atual"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Exportar planilha</span>
          </a>
        </div>
      </div>
    </section>
  );
}
