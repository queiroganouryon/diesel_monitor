import { useMemo } from 'react';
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
import { TrendingUp } from 'lucide-react';
import type { TimeSeriesResponse } from '../types';
import { formatNumber } from '../lib/format';
import { useBrazilCurrency } from '../context/CurrencyContext';
import { useI18n } from '../context/I18nContext';

interface PriceTrendChartProps {
  data: TimeSeriesResponse | null;
  loading: boolean;
  granularity: 'week' | 'month';
  onChangeGranularity: (g: 'week' | 'month') => void;
  isDark: boolean;
  productLabel: string;
}

export function PriceTrendChart({
  data,
  loading,
  granularity,
  onChangeGranularity,
  isDark,
  productLabel,
}: PriceTrendChartProps) {
  const { fmt, fmtAxis } = useBrazilCurrency();
  const { tx } = useI18n();
  const points = data?.points ?? [];
  const isBrazilScope = !data || data.scope.level === 'brazil';
  const brAvgLabel = tx('Média Brasil', 'Promedio Brasil', 'Brazil Avg');

  const yDomain = useMemo<[number, number]>(() => {
    const vals: number[] = [];
    for (const p of points) {
      if (p.brazilAvg !== null) vals.push(p.brazilAvg);
      if (p.scopeAvg !== null) vals.push(p.scopeAvg);
    }
    if (vals.length === 0) return [5, 7];
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const pad = Math.max(0.12, (max - min) * 0.18);
    return [
      Math.max(0, Math.floor((min - pad) * 10) / 10),
      Math.ceil((max + pad) * 10) / 10,
    ];
  }, [points]);

  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const tickFill = isDark ? '#94A3B8' : '#64748B';
  const primaryColor = isDark ? '#10B981' : '#059669';
  const brRefColor = isDark ? '#94A3B8' : '#64748B';

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
            <TrendingUp className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {tx('Evolução Histórica (24 Meses)', 'Evolución Histórica (24 Meses)', 'Historical Evolution (24 Months)')} · {productLabel}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isBrazilScope
                ? tx(
                    'Trajetória oficial do preço médio nacional segundo a ANP',
                    'Trayectoria oficial del precio promedio nacional según la ANP',
                    'Official national average price trajectory (ANP)'
                  )
                : tx(
                    `Comparativo entre ${data?.scope.name} e a Média Brasil`,
                    `Comparativo entre ${data?.scope.name} y el Promedio Brasil`,
                    `Comparison between ${data?.scope.name} and Brazil Average`
                  )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Legend pills */}
          <div className="flex items-center gap-3 text-[11px] font-medium">
            <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
              {isBrazilScope ? brAvgLabel : data?.scope.name}
            </span>
            {!isBrazilScope && (
              <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-slate-400" />
                {brAvgLabel}
              </span>
            )}
          </div>

          {/* Granularity toggle */}
          <div className="inline-flex rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => onChangeGranularity('week')}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                granularity === 'week'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {tx('Semanal', 'Semanal', 'Weekly')}
            </button>
            <button
              type="button"
              onClick={() => onChangeGranularity('month')}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                granularity === 'month'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {tx('Mensal', 'Mensual', 'Monthly')}
            </button>
          </div>
        </div>
      </div>

      {/* Chart Area */}
      <div className="h-[270px] w-full sm:h-[300px]">
        {loading && points.length === 0 ? (
          <div className="h-full w-full animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60" />
        ) : points.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-slate-500 dark:text-slate-400">
            {tx(
              'Sem histórico disponível para esta combinação de filtros.',
              'Sin historial disponible para esta combinación de filtros.',
              'No history available for this filter combination.'
            )}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={points} margin={{ top: 8, right: 16, left: 2, bottom: 4 }}>
              <defs>
                <linearGradient id="scopeAreaGrad" x1="0" y1="0" x2="0" y2="1">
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
                domain={yDomain}
                tick={{ fill: tickFill, fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={66}
                tickFormatter={(v: number) => fmtAxis(v)}
              />

              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0].payload as TimeSeriesResponse['points'][number];
                  const diff =
                    !isBrazilScope && pt.scopeAvg !== null && pt.brazilAvg !== null
                      ? pt.scopeAvg - pt.brazilAvg
                      : null;

                  return (
                    <div className="rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {granularity === 'week'
                          ? `${tx('Semana de', 'Semana del', 'Week of')} ${label}`
                          : label}
                      </div>

                      <div className="mt-2 space-y-1.5">
                        <div className="flex items-center justify-between gap-4">
                          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                            <span className="h-2 w-2 rounded-full bg-emerald-500" />
                            {isBrazilScope ? brAvgLabel : data?.scope.name}
                          </span>
                          <strong className="font-mono-num text-slate-900 dark:text-white">
                            {pt.scopeAvg !== null ? `${fmt(pt.scopeAvg)}/L` : tx('Sem coleta', 'Sin datos', 'No data')}
                          </strong>
                        </div>

                        {!isBrazilScope && (
                          <div className="flex items-center justify-between gap-4">
                            <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                              <span className="h-2 w-2 rounded-full bg-slate-400" />
                              {brAvgLabel}
                            </span>
                            <strong className="font-mono-num text-slate-700 dark:text-slate-200">
                              {fmt(pt.brazilAvg)}/L
                            </strong>
                          </div>
                        )}

                        {diff !== null && (
                          <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-1.5 text-[11px] dark:border-slate-800">
                            <span className="text-slate-500 dark:text-slate-400">
                              {tx('Diferença vs. Brasil', 'Diferencia vs. Brasil', 'Spread vs. Brazil')}
                            </span>
                            <span
                              className={`font-mono-num font-semibold ${
                                diff > 0.005
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : diff < -0.005
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-500'
                              }`}
                            >
                              {diff >= 0 ? '+' : '-'}
                              {fmt(Math.abs(diff))}
                            </span>
                          </div>
                        )}

                        {pt.stationCount > 0 && (
                          <div className="flex items-center justify-between gap-4 text-[11px] text-slate-400">
                            <span>
                              {tx('Faixa:', 'Rango:', 'Range:')} {fmt(pt.minPrice)} – {fmt(pt.maxPrice)}
                            </span>
                            <span>
                              {formatNumber(pt.stationCount)} {tx('coletas', 'muestras', 'samples')}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }}
              />

              <Area
                type="monotone"
                dataKey="scopeAvg"
                name={isBrazilScope ? brAvgLabel : data?.scope.name ?? tx('Recorte', 'Recorte', 'Scope')}
                stroke={primaryColor}
                strokeWidth={2.5}
                fill="url(#scopeAreaGrad)"
                connectNulls
                dot={granularity === 'month' ? { r: 3.5, fill: primaryColor, strokeWidth: 0 } : false}
                activeDot={{ r: 5, fill: primaryColor, stroke: isDark ? '#0F172A' : '#FFFFFF', strokeWidth: 2 }}
              />

              {!isBrazilScope && (
                <Line
                  type="monotone"
                  dataKey="brazilAvg"
                  name={brAvgLabel}
                  stroke={brRefColor}
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={false}
                  activeDot={{ r: 4, fill: brRefColor }}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
