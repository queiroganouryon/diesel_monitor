import { useMemo, useState } from 'react';
import { ArrowDownNarrowWide, ArrowUpNarrowWide, ChevronRight } from 'lucide-react';
import type { RankingItem, RankingResponse } from '../types';
import { formatNumber, formatVariation, getHeatColor } from '../lib/format';
import { useBrazilCurrency } from '../context/CurrencyContext';
import { useI18n } from '../context/I18nContext';

interface RankingPanelProps {
  ranking: RankingResponse | null;
  loading: boolean;
  isDark: boolean;
  highlightedId: number | null;
  selectedMunicipalityId?: number;
  onHoverItem: (id: number | null) => void;
  onSelectItem: (item: RankingItem) => void;
}

export function RankingPanel({
  ranking,
  loading,
  isDark,
  highlightedId,
  selectedMunicipalityId,
  onHoverItem,
  onSelectItem,
}: RankingPanelProps) {
  const { fmt } = useBrazilCurrency();
  const { tx } = useI18n();
  const [order, setOrder] = useState<'cheapest' | 'priciest'>('cheapest');

  const { sorted, minPrice, maxPrice } = useMemo(() => {
    const raw = ranking?.items ?? [];
    if (raw.length === 0) return { sorted: [], minPrice: 0, maxPrice: 0 };
    const minP = raw[0].avgPrice;
    const maxP = raw[raw.length - 1].avgPrice;
    const list = order === 'cheapest' ? raw : [...raw].reverse();
    return { sorted: list, minPrice: minP, maxPrice: maxP };
  }, [ranking, order]);

  const title =
    ranking?.rankLevel === 'municipality'
      ? `${tx('Municípios', 'Municipios', 'Cities')} · ${ranking.scope.state?.sigla ?? ''}`
      : ranking?.scope.region
        ? `${tx('Estados', 'Estados', 'States')} · ${tx('Região', 'Región', 'Region')} ${ranking.scope.region.nome}`
        : tx('Ranking por Estado', 'Ranking por Estado', 'Ranking by State');

  return (
    <div className="flex h-[560px] flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs lg:h-full lg:max-h-[670px] dark:border-slate-800 dark:bg-[#111827]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-3 dark:border-slate-800">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {sorted.length > 0
              ? `${formatNumber(sorted.length)} ${
                  ranking?.rankLevel === 'municipality'
                    ? tx('cidades pesquisadas', 'ciudades relevadas', 'surveyed cities')
                    : tx('estados', 'estados', 'states')
                } · ${tx('clique para explorar', 'clic para explorar', 'click to explore')}`
              : tx('Sem registros no período', 'Sin registros en el período', 'No records in period')}
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setOrder('cheapest')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
              order === 'cheapest'
                ? 'bg-white text-emerald-700 shadow-2xs dark:bg-slate-700 dark:text-emerald-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <ArrowDownNarrowWide className="h-3 w-3" />
            {tx('Mais baratos', 'Más baratos', 'Cheapest')}
          </button>
          <button
            type="button"
            onClick={() => setOrder('priciest')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
              order === 'priciest'
                ? 'bg-white text-rose-700 shadow-2xs dark:bg-slate-700 dark:text-rose-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <ArrowUpNarrowWide className="h-3 w-3" />
            {tx('Mais caros', 'Más caros', 'Priciest')}
          </button>
        </div>
      </div>

      {/* Scrollable Ranking List */}
      <div className="thin-scroll flex-1 overflow-y-auto p-2">
        {loading && sorted.length === 0 ? (
          <div className="space-y-2 p-2">
            {Array.from({ length: 10 }).map((_, idx) => (
              <div
                key={idx}
                className="h-12 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70"
              />
            ))}
          </div>
        ) : sorted.length === 0 ? (
          <div className="flex h-full items-center justify-center p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {tx(
              'Nenhum registro encontrado para os filtros ativos. Experimente ampliar o período ou selecionar todas as bandeiras.',
              'No se encontraron registros para los filtros activos. Prueba ampliar el período o seleccionar todas las banderas.',
              'No records found for active filters. Try widening the date range or selecting all brands.'
            )}
          </div>
        ) : (
          <ul className="space-y-1">
            {sorted.map((item, idx) => {
              const span = maxPrice - minPrice;
              const pct = span <= 0.001 ? 65 : 22 + ((item.avgPrice - minPrice) / span) * 78;
              const barColor = getHeatColor(item.avgPrice, minPrice, maxPrice, isDark);
              const isHighlighted = highlightedId === item.id;
              const isSelected =
                item.level === 'municipality' && selectedMunicipalityId === item.id;

              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onSelectItem(item)}
                    onMouseEnter={() => onHoverItem(item.id)}
                    onMouseLeave={() => onHoverItem(null)}
                    className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition ${
                      isSelected
                        ? 'bg-emerald-50/90 ring-1 ring-emerald-300 dark:bg-emerald-500/15 dark:ring-emerald-500/40'
                        : isHighlighted
                          ? 'bg-slate-100 dark:bg-slate-800'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    {/* Rank index */}
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tabular-nums ${
                        idx < 3
                          ? order === 'cheapest'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {idx + 1}
                    </span>

                    {/* Name + heat bar */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {item.nome}
                          {item.level === 'state' && (
                            <span className="ml-1 font-normal text-slate-400">({item.sigla})</span>
                          )}
                        </span>
                        <span className="font-mono-num shrink-0 text-xs font-bold text-slate-900 dark:text-white">
                          {fmt(item.avgPrice)}
                        </span>
                      </div>

                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{ width: `${Math.min(100, Math.max(12, pct))}%`, backgroundColor: barColor }}
                          />
                        </div>
                        <span className="shrink-0 text-[10px] text-slate-400 tabular-nums">
                          {formatNumber(item.stationCount)} {tx('postos', 'est.', 'st.')}
                        </span>
                        {item.diffFromBrazilPct !== null && (
                          <span
                            className={`hidden shrink-0 text-[10px] font-semibold tabular-nums sm:inline ${
                              item.diffFromBrazilPct > 0.05
                                ? 'text-rose-600 dark:text-rose-400'
                                : item.diffFromBrazilPct < -0.05
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-400'
                            }`}
                          >
                            {formatVariation(item.diffFromBrazilPct)}
                          </span>
                        )}
                      </div>
                    </div>

                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500 dark:text-slate-600 dark:group-hover:text-slate-300" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Footer reference */}
      {ranking?.brazilAvg !== null && ranking?.brazilAvg !== undefined && (
        <div className="flex items-center justify-between border-t border-slate-200/80 bg-slate-50/70 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
          <span>
            {tx('Referência nacional', 'Referencia nacional', 'National benchmark')} ({ranking.period.label})
          </span>
          <strong className="font-mono-num text-slate-800 dark:text-slate-200">
            {tx('Brasil', 'Brasil', 'Brazil')}: {fmt(ranking.brazilAvg)}/L
          </strong>
        </div>
      )}
    </div>
  );
}
