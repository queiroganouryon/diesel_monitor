import {
  ArrowDownRight,
  ArrowUpRight,
  Building,
  Flame,
  Info,
  Minus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { SummaryResponse } from '../types';
import { formatDateBr, formatNumber, formatPrice, formatVariation } from '../lib/format';
import { useBrazilCurrency } from '../context/CurrencyContext';
import { useI18n } from '../context/I18nContext';

interface KpiCardsProps {
  summary: SummaryResponse | null;
  loading: boolean;
}

export function KpiCards({ summary, loading }: KpiCardsProps) {
  const { fmt, isUsd, usdBrl } = useBrazilCurrency();
  const { tx } = useI18n();
  if (loading && !summary) {
    return (
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-[116px] animate-pulse rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]"
          >
            <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-700" />
            <div className="mt-4 h-7 w-32 rounded bg-slate-200 dark:bg-slate-700" />
            <div className="mt-3 h-3 w-40 rounded bg-slate-100 dark:bg-slate-800" />
          </div>
        ))}
      </div>
    );
  }

  const noDataMunicipality = Boolean(summary && !summary.hasData && summary.scope.level === 'municipality');
  const varPct = summary?.variationPct ?? null;
  const diffBr = summary?.diffFromBrazilPct ?? null;

  return (
    <div className="space-y-3">
      {noDataMunicipality && summary && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>{summary.scope.name}</strong>{' '}
              {tx(
                'não possui coleta direta da ANP no período',
                'no cuenta con recolección directa de la ANP en el período',
                'has no direct ANP survey in the period'
              )}{' '}
              ({formatDateBr(summary.period.start)} {tx('a', 'a', 'to')} {formatDateBr(summary.period.end)}).
            </span>
          </div>
          {summary.stateReference && summary.stateReference.avgPrice !== null && (
            <span className="font-semibold tabular-nums">
              {tx('Referência oficial de', 'Referencia oficial de', 'Official reference for')}{' '}
              {summary.stateReference.stateName}: {fmt(summary.stateReference.avgPrice)}/L
            </span>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: Preço Médio */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs transition dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {tx('Preço Médio', 'Precio Promedio', 'Average Price')} ·{' '}
              {summary?.scope.name ?? tx('Brasil', 'Brasil', 'Brazil')}
            </span>
            {varPct !== null && (
              <span
                title={tx(
                  `Variação frente ao período anterior (${formatDateBr(summary?.period.prevStart)} a ${formatDateBr(summary?.period.prevEnd)})`,
                  `Variación frente al período anterior (${formatDateBr(summary?.period.prevStart)} a ${formatDateBr(summary?.period.prevEnd)})`,
                  `Change vs. previous period (${formatDateBr(summary?.period.prevStart)} to ${formatDateBr(summary?.period.prevEnd)})`
                )}
                className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                  varPct > 0.05
                    ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                    : varPct < -0.05
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {varPct > 0.05 ? (
                  <ArrowUpRight className="h-3 w-3" />
                ) : varPct < -0.05 ? (
                  <ArrowDownRight className="h-3 w-3" />
                ) : (
                  <Minus className="h-3 w-3" />
                )}
                {formatVariation(varPct)}
              </span>
            )}
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono-num text-2xl font-bold tracking-tight text-slate-900 sm:text-[26px] dark:text-white">
              {summary?.hasData ? fmt(summary.avgPrice) : tx('Sem coleta', 'Sin datos', 'No survey')}
            </span>
            {summary?.hasData && (
              <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
                {tx('/litro', '/litro', '/liter')}
              </span>
            )}
            {isUsd && summary?.hasData && (
              <span
                title={`BCB PTAX: R$ ${usdBrl.toFixed(2).replace('.', ',')}/US$`}
                className="ml-auto font-mono-num text-[11px] font-medium text-slate-400 dark:text-slate-500"
              >
                {formatPrice(summary.avgPrice)}
              </span>
            )}
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            {summary?.scope.level !== 'brazil' && diffBr !== null && summary?.hasData ? (
              <span>
                <strong
                  className={
                    diffBr > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }
                >
                  {formatVariation(diffBr)}
                </strong>{' '}
                {tx('vs. média Brasil', 'vs. promedio Brasil', 'vs. Brazil avg')} ({fmt(summary.brazilAvgPrice)})
              </span>
            ) : summary?.prevAvgPrice ? (
              <span>
                {tx('Período anterior:', 'Período anterior:', 'Previous period:')}{' '}
                <strong className="tabular-nums">{fmt(summary.prevAvgPrice)}</strong>
              </span>
            ) : (
              <span>
                {summary
                  ? `${formatDateBr(summary.period.start)} ${tx('a', 'a', 'to')} ${formatDateBr(summary.period.end)}`
                  : '—'}
              </span>
            )}
          </div>
        </div>

        {/* Card 2: Menor Preço */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs transition dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {tx('Menor Preço', 'Menor Precio', 'Lowest Price')}
            </span>
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
              <TrendingDown className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono-num text-2xl font-bold tracking-tight text-emerald-700 sm:text-[26px] dark:text-emerald-400">
              {fmt(summary?.minPrice)}
            </span>
            {summary?.minPrice !== null && summary?.minPrice !== undefined && (
              <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
                {tx('/litro', '/litro', '/liter')}
              </span>
            )}
          </div>
          <p
            className="mt-2 truncate text-[11px] text-slate-500 dark:text-slate-400"
            title={
              summary?.cheapestContext
                ? `${summary.cheapestContext.revenda} (${summary.cheapestContext.bandeira}) — ${summary.cheapestContext.location}`
                : undefined
            }
          >
            {summary?.cheapestContext
              ? `${summary.cheapestContext.location} · ${summary.cheapestContext.bandeira}`
              : tx('Sem registros no recorte', 'Sin registros en el recorte', 'No records in selection')}
          </p>
        </div>

        {/* Card 3: Maior Preço */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs transition dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {tx('Maior Preço', 'Mayor Precio', 'Highest Price')}
            </span>
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
              <TrendingUp className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono-num text-2xl font-bold tracking-tight text-rose-700 sm:text-[26px] dark:text-rose-400">
              {fmt(summary?.maxPrice)}
            </span>
            {summary?.spread !== null && summary?.spread !== undefined && (
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 tabular-nums dark:bg-slate-800 dark:text-slate-300">
                Δ {fmt(summary.spread)}
              </span>
            )}
          </div>
          <p
            className="mt-2 truncate text-[11px] text-slate-500 dark:text-slate-400"
            title={
              summary?.priciestContext
                ? `${summary.priciestContext.revenda} (${summary.priciestContext.bandeira}) — ${summary.priciestContext.location}`
                : undefined
            }
          >
            {summary?.priciestContext
              ? `${summary.priciestContext.location} · ${summary.priciestContext.bandeira}`
              : tx('Sem registros no recorte', 'Sin registros en el recorte', 'No records in selection')}
          </p>
        </div>

        {/* Card 4: Cobertura ANP */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs transition dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {tx('Postos Pesquisados', 'Estaciones Relevadas', 'Surveyed Stations')}
            </span>
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {summary?.hasData ? <Building className="h-3.5 w-3.5" /> : <Flame className="h-3.5 w-3.5" />}
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono-num text-2xl font-bold tracking-tight text-slate-900 sm:text-[26px] dark:text-white">
              {formatNumber(summary?.stationCount ?? 0)}
            </span>
            <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
              {tx('postos', 'estaciones', 'stations')}
            </span>
          </div>
          <p className="mt-2 truncate text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {summary
              ? `${formatNumber(summary.municipalityCount)} ${tx(
                  summary.municipalityCount === 1 ? 'município' : 'municípios',
                  summary.municipalityCount === 1 ? 'municipio' : 'municipios',
                  summary.municipalityCount === 1 ? 'city' : 'cities'
                )} · ${formatNumber(summary.sampleCount)} ${tx('coletas', 'muestras', 'samples')}`
              : '—'}
          </p>
        </div>
      </div>
    </div>
  );
}
