import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { GitCompare, Grid3X3, Plus, Timer, X } from 'lucide-react';
import type { RelationEntitySummary, RelationsResponse } from '../../types';
import { formatVariation } from '../../lib/format';
import { useBrazilCurrency } from '../../context/CurrencyContext';
import { useI18n } from '../../context/I18nContext';

interface RelationsSectionProps {
  data: RelationsResponse | null;
  loading: boolean;
  isDark: boolean;
  windowWeeks: 26 | 52 | 104;
  onChangeWindow: (w: 26 | 52 | 104) => void;
  onFocusScope: (entity: RelationEntitySummary) => void;
}

const LINE_PALETTE = [
  '#0F172A', // Brasil (or white in dark)
  '#10B981', // Emerald
  '#2563EB', // Blue
  '#F59E0B', // Amber
  '#EF4444', // Red
  '#8B5CF6', // Violet
  '#06B6D4', // Cyan
  '#EC4899', // Pink
  '#84CC16', // Lime
];

function corrCellColor(r: number, isDark: boolean): { bg: string; text: string } {
  const clamped = Math.max(-1, Math.min(1, r));
  if (clamped >= 0.85) {
    return isDark
      ? { bg: 'rgba(16, 185, 129, 0.72)', text: '#FFFFFF' }
      : { bg: '#059669', text: '#FFFFFF' };
  }
  if (clamped >= 0.65) {
    return isDark
      ? { bg: 'rgba(16, 185, 129, 0.45)', text: '#ECFDF5' }
      : { bg: '#34D399', text: '#064E3B' };
  }
  if (clamped >= 0.35) {
    return isDark
      ? { bg: 'rgba(56, 189, 248, 0.30)', text: '#E0F2FE' }
      : { bg: '#BAE6FD', text: '#0C4A6E' };
  }
  if (clamped >= 0.1) {
    return isDark
      ? { bg: 'rgba(148, 163, 184, 0.16)', text: '#CBD5E1' }
      : { bg: '#F1F5F9', text: '#334155' };
  }
  if (clamped >= -0.15) {
    return isDark
      ? { bg: 'rgba(148, 163, 184, 0.08)', text: '#94A3B8' }
      : { bg: '#F8FAFC', text: '#64748B' };
  }
  return isDark
    ? { bg: 'rgba(244, 63, 94, 0.35)', text: '#FFE4E6' }
    : { bg: '#FECDD3', text: '#881337' };
}

function interpretCorr(r: number): string {
  const abs = Math.abs(r);
  const dir = r >= 0 ? 'positiva' : 'inversa';
  if (abs >= 0.85) return `Correlação ${dir} fortíssima — caminham quase juntos semana a semana`;
  if (abs >= 0.65) return `Correlação ${dir} forte — repasse sincronizado na maior parte do período`;
  if (abs >= 0.35) return `Correlação ${dir} moderada — sensível a fatores regionais ou defasagem`;
  if (abs >= 0.15) return `Correlação ${dir} fraca — dinâmica local relevante`;
  return 'Praticamente sem correlação linear direta no curto prazo';
}

export function RelationsSection({
  data,
  loading,
  isDark,
  windowWeeks,
  onChangeWindow,
  onFocusScope,
}: RelationsSectionProps) {
  const { fmt, fmtAxis, unitLabel } = useBrazilCurrency();
  const { tx } = useI18n();
  const [metricMode, setMetricMode] = useState<'base100' | 'price'>('base100');
  const [selectedKeys, setSelectedKeys] = useState<string[]>([
    'BR',
    'REG_1',
    'REG_2',
    'REG_3',
    'REG_4',
    'REG_5',
  ]);
  const [matrixMode, setMatrixMode] = useState<'regions' | 'states'>('regions');
  const [hoveredCell, setHoveredCell] = useState<{
    rowLabel: string;
    colLabel: string;
    value: number;
  } | null>(null);
  const [tableScope, setTableScope] = useState<'regions' | 'states'>('states');
  const [tableSort, setTableSort] = useState<'change' | 'volatility' | 'brent' | 'price'>('change');

  const toggleKey = (key: string) => {
    setSelectedKeys((prev) => {
      if (prev.includes(key)) {
        return prev.length > 1 ? prev.filter((k) => k !== key) : prev;
      }
      return [...prev, key].slice(0, 9);
    });
  };

  // Multi-series chart rows
  const multiChartRows = useMemo(() => {
    if (!data || !data.weeks.length) return [];
    const activeKeys = selectedKeys.filter((k) => Boolean(data.series[k]));
    return data.weeks.map((wk, idx) => {
      const row: Record<string, string | number> = {
        week: wk,
        label: data.weekLabels[idx],
      };
      for (const k of activeKeys) {
        const s = data.series[k];
        row[k] = metricMode === 'base100' ? s.base100[idx] : s.prices[idx];
      }
      return row;
    });
  }, [data, selectedKeys, metricMode]);

  const activeMatrix = data
    ? matrixMode === 'regions'
      ? data.matrices.regions
      : data.matrices.states
    : null;

  const sortedEntities = useMemo(() => {
    if (!data) return [];
    const list = tableScope === 'regions' ? [...data.regions] : [...data.states];
    if (tableSort === 'change') list.sort((a, b) => b.cumulativeChangePct - a.cumulativeChangePct);
    else if (tableSort === 'volatility') list.sort((a, b) => b.volatilityPct - a.volatilityPct);
    else if (tableSort === 'brent') list.sort((a, b) => b.corrWithBrentBrl - a.corrWithBrentBrl);
    else list.sort((a, b) => b.currentPrice - a.currentPrice);
    return list;
  }, [data, tableScope, tableSort]);

  const getLineColor = (key: string, idx: number) => {
    if (key === 'BR') return isDark ? '#F8FAFC' : '#0F172A';
    if (key === 'BRENT_BRL') return isDark ? '#FBBF24' : '#D97706';
    return LINE_PALETTE[(idx % (LINE_PALETTE.length - 1)) + 1];
  };

  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const tickFill = isDark ? '#94A3B8' : '#64748B';

  return (
    <div className="space-y-5">
      {/* 1. Multi-Locality Growth Comparison Chart */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
        <div className="mb-3.5 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400">
              <GitCompare className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                {tx(
                  'Variação Comparativa: Brasil, Regiões, Estados & Brent',
                  'Variación Comparativa: Brasil, Regiones, Estados y Brent',
                  'Comparative Variation: Brazil, Regions, States & Brent'
                )}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {metricMode === 'base100'
                  ? tx(
                      'Compare quem subiu mais rápido no período (Índice Base 100 no início da janela)',
                      'Compara qué mercado subió más rápido (Índice Base 100 al inicio de la ventana)',
                      'Compare which region rose fastest (Base 100 index at window start)'
                    )
                  : tx(
                      `Compare o preço real no período (${unitLabel})`,
                      `Compara el precio real en el período (${unitLabel})`,
                      `Compare actual price over the period (${unitLabel})`
                    )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Base 100 vs Price */}
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setMetricMode('base100')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  metricMode === 'base100'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                Índice Base 100
              </button>
              <button
                type="button"
                onClick={() => setMetricMode('price')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  metricMode === 'price'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                Preço ({unitLabel})
              </button>
            </div>

            {/* Window selector */}
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
              {([26, 52, 104] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => onChangeWindow(w)}
                  className={`rounded-lg px-2 py-1 font-semibold transition ${
                    windowWeeks === w
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  {w === 26 ? '6m' : w === 52 ? '12m' : '24m'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Series Selector Chips */}
        {data && (
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            {['BR', 'REG_1', 'REG_2', 'REG_3', 'REG_4', 'REG_5'].map((key, idx) => {
              const s = data.series[key];
              if (!s) return null;
              const active = selectedKeys.includes(key);
              const color = getLineColor(key, idx);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggleKey(key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? 'border-slate-300 bg-slate-100/90 text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white'
                      : 'border-slate-200/80 text-slate-400 hover:border-slate-300 hover:text-slate-600 dark:border-slate-800 dark:text-slate-500'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: active ? color : '#94A3B8' }}
                  />
                  {s.shortLabel}
                </button>
              );
            })}

            {/* Optional Brent Base 100 overlay */}
            {metricMode === 'base100' && data.series['BRENT_BRL'] && (
              <button
                type="button"
                onClick={() => toggleKey('BRENT_BRL')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                  selectedKeys.includes('BRENT_BRL')
                    ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300'
                    : 'border-dashed border-amber-300/70 text-amber-700/70 hover:bg-amber-50/50 dark:border-amber-500/30 dark:text-amber-400/70'
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                + Brent (R$)
              </button>
            )}

            {/* Selected custom States chips */}
            {selectedKeys
              .filter((k) => k.startsWith('UF_'))
              .map((k, idx) => {
                const s = data.series[k];
                if (!s) return null;
                return (
                  <span
                    key={k}
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: getLineColor(k, idx + 5) }}
                    />
                    {s.shortLabel}
                    <button
                      type="button"
                      onClick={() => toggleKey(k)}
                      aria-label={`Remover ${s.label}`}
                      className="ml-0.5 hover:text-rose-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                );
              })}

            {/* Add any State dropdown */}
            <div className="relative inline-flex items-center">
              <Plus className="pointer-events-none absolute left-2 h-3 w-3 text-slate-400" />
              <select
                aria-label="Adicionar estado ao gráfico comparativo"
                value=""
                onChange={(e) => {
                  if (e.target.value) toggleKey(e.target.value);
                }}
                className="h-7 rounded-lg border border-dashed border-slate-300 bg-transparent pl-6 pr-5 text-[11px] font-semibold text-slate-600 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:text-slate-300"
              >
                <option value="">Adicionar Estado...</option>
                {data.states
                  .filter((st) => !selectedKeys.includes(st.key))
                  .map((st) => (
                    <option key={st.key} value={st.key}>
                      {st.nome} ({st.sigla})
                    </option>
                  ))}
              </select>
            </div>
          </div>
        )}

        {/* Multi-Line Chart */}
        <div className="h-[290px] w-full sm:h-[310px]">
          {loading && multiChartRows.length === 0 ? (
            <div className="h-full w-full animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70" />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={multiChartRows} margin={{ top: 8, right: 16, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: tickFill, fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: gridStroke }}
                  minTickGap={26}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  tick={{ fill: tickFill, fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={66}
                  tickFormatter={(v: number) =>
                    metricMode === 'base100' ? `${v.toFixed(0)}` : fmtAxis(v)
                  }
                />
                {metricMode === 'base100' && (
                  <ReferenceLine y={100} stroke={isDark ? '#475569' : '#CBD5E1'} strokeDasharray="4 4" />
                )}
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const sortedPayload = [...payload].sort(
                      (a, b) => Number(b.value ?? 0) - Number(a.value ?? 0)
                    );
                    return (
                      <div className="min-w-[210px] rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95">
                        <div className="mb-1.5 font-bold text-slate-900 dark:text-white">
                          Semana de {label}
                        </div>
                        <div className="space-y-1">
                          {sortedPayload.map((entry) => {
                            const k = String(entry.dataKey);
                            const meta = data?.series[k];
                            const val = Number(entry.value ?? 0);
                            return (
                              <div key={k} className="flex items-center justify-between gap-3">
                                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                                  <span
                                    className="h-2 w-2 rounded-full"
                                    style={{ backgroundColor: entry.color }}
                                  />
                                  {meta?.shortLabel ?? k}
                                </span>
                                <strong className="font-mono-num text-slate-900 dark:text-white">
                                  {metricMode === 'base100'
                                    ? `${val.toFixed(1).replace('.', ',')} (${val >= 100 ? '+' : ''}${(val - 100).toFixed(1).replace('.', ',')}%)`
                                    : `${fmt(val)}/L`}
                                </strong>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  }}
                />
                {selectedKeys
                  .filter((k) => Boolean(data?.series[k]) && (metricMode === 'base100' || k !== 'BRENT_BRL'))
                  .map((key, idx) => {
                    const color = getLineColor(key, idx);
                    const isBr = key === 'BR';
                    const isBrent = key === 'BRENT_BRL';
                    return (
                      <Line
                        key={key}
                        type="monotone"
                        dataKey={key}
                        stroke={color}
                        strokeWidth={isBr ? 2.8 : isBrent ? 2 : 1.9}
                        strokeDasharray={isBrent ? '5 4' : undefined}
                        dot={false}
                        activeDot={{ r: 4, fill: color }}
                      />
                    );
                  })}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* 2. Correlation Matrix Heatmap + 3. Pass-Through / Volatility Table */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Interactive Correlation Matrix */}
        <section className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 xl:col-span-6 dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                <Grid3X3 className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Matriz de Correlação (Variações Semanais)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Como Brasil, regiões, estados, Brent e Dólar se movimentam juntos
                </p>
              </div>
            </div>

            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setMatrixMode('regions')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  matrixMode === 'regions'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Regiões + Macro
              </button>
              <button
                type="button"
                onClick={() => setMatrixMode('states')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  matrixMode === 'states'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Estados + Macro
              </button>
            </div>
          </div>

          {activeMatrix && (
            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-1 text-center text-[10px]">
                <thead>
                  <tr>
                    <th className="w-14" />
                    {activeMatrix.labels.map((col) => (
                      <th
                        key={col.key}
                        title={col.label}
                        className="px-0.5 py-1 font-bold text-slate-500 dark:text-slate-400"
                      >
                        {col.shortLabel}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {activeMatrix.labels.map((row, rIdx) => (
                    <tr key={row.key}>
                      <th
                        title={row.label}
                        className="whitespace-nowrap pr-1.5 text-right font-bold text-slate-600 dark:text-slate-300"
                      >
                        {row.shortLabel}
                      </th>
                      {activeMatrix.cells[rIdx].map((val, cIdx) => {
                        const col = activeMatrix.labels[cIdx];
                        const colors = corrCellColor(val, isDark);
                        return (
                          <td
                            key={col.key}
                            onMouseEnter={() =>
                              setHoveredCell({ rowLabel: row.label, colLabel: col.label, value: val })
                            }
                            onMouseLeave={() => setHoveredCell(null)}
                            style={{ backgroundColor: colors.bg, color: colors.text }}
                            className="font-mono-num h-7 min-w-[34px] cursor-default rounded-md font-semibold transition-transform hover:scale-105"
                          >
                            {val.toFixed(2).replace('.', ',')}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pair interpretation footer */}
          <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
            {hoveredCell ? (
              <div>
                <strong className="text-slate-900 dark:text-white">
                  {hoveredCell.rowLabel} × {hoveredCell.colLabel}
                </strong>{' '}
                (r = <strong className="font-mono-num">{hoveredCell.value.toFixed(2).replace('.', ',')}</strong>):{' '}
                {interpretCorr(hoveredCell.value)}
              </div>
            ) : (
              <span>
                Passe o mouse sobre qualquer célula da matriz para ver a leitura estatística do par (r próximo de +1,00 indica sincronia total).
              </span>
            )}
          </div>
        </section>

        {/* Volatility, Growth & Lead-Lag Pass-Through Table */}
        <section className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 xl:col-span-6 dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
                <Timer className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Volatilidade &amp; Velocidade de Repasse (Lead-Lag)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Quem mais acumulou alta, quem oscila mais e quem repassa o Brent primeiro
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setTableScope('regions')}
                  className={`rounded-lg px-2 py-1 font-semibold transition ${
                    tableScope === 'regions'
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {tx('Regiões', 'Regiones', 'Regions')}
                </button>
                <button
                  type="button"
                  onClick={() => setTableScope('states')}
                  className={`rounded-lg px-2 py-1 font-semibold transition ${
                    tableScope === 'states'
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {tx('Estados', 'Estados', 'States')}
                </button>
              </div>

              <select
                aria-label={tx('Ordenar tabela relacional', 'Ordenar tabla relacional', 'Sort relational table')}
                value={tableSort}
                onChange={(e) => setTableSort(e.target.value as typeof tableSort)}
                className="h-7 rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-slate-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="change">{tx('Maior alta acumulada', 'Mayor alza acumulada', 'Highest total gain')}</option>
                <option value="brent">{tx('Maior sensibilidade Brent', 'Mayor sensibilidad Brent', 'Highest Brent sensitivity')}</option>
                <option value="volatility">{tx('Maior volatilidade', 'Mayor volatilidad', 'Highest volatility')}</option>
                <option value="price">Maior preço atual</option>
              </select>
            </div>
          </div>

          <div className="thin-scroll max-h-[385px] overflow-y-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                <tr>
                  <th className="px-2.5 py-2">Localidade</th>
                  <th className="px-2 py-2 text-right">Alta Período</th>
                  <th className="px-2 py-2 text-right">Volatil.</th>
                  <th className="px-2 py-2 text-right">r Brent (1s)</th>
                  <th className="px-2.5 py-2 text-right">Repasse</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {sortedEntities.map((item) => (
                  <tr
                    key={item.key}
                    onClick={() => onFocusScope(item)}
                    title="Clique para treinar/focar a previsão ML nesta localidade"
                    className="cursor-pointer transition hover:bg-emerald-50/50 dark:hover:bg-slate-800/60"
                  >
                    <td className="px-2.5 py-2">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {item.nome}{' '}
                        <span className="font-normal text-slate-400">({item.sigla})</span>
                      </div>
                      <div className="text-[10px] text-slate-400 tabular-nums">
                        Atual {fmt(item.currentPrice)} · r BR = {item.corrWithBrazil.toFixed(2).replace('.', ',')}
                      </div>
                    </td>
                    <td className="font-mono-num whitespace-nowrap px-2 py-2 text-right font-bold">
                      <span
                        className={
                          item.cumulativeChangePct > 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }
                      >
                        {formatVariation(item.cumulativeChangePct)}
                      </span>
                    </td>
                    <td className="font-mono-num whitespace-nowrap px-2 py-2 text-right text-slate-600 dark:text-slate-300">
                      ±{item.volatilityPct.toFixed(2).replace('.', ',')}%
                    </td>
                    <td className="font-mono-num whitespace-nowrap px-2 py-2 text-right text-slate-700 dark:text-slate-200">
                      {item.corrWithBrentBrl.toFixed(2).replace('.', ',')}
                      <span className="ml-1 text-[10px] text-slate-400">({item.bestLagBrent}s)</span>
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2 text-right">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          item.passThroughSpeed === 'rapido'
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                            : item.passThroughSpeed === 'lento'
                              ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {item.passThroughSpeed === 'rapido'
                          ? 'Rápido'
                          : item.passThroughSpeed === 'lento'
                            ? 'Lento / Descolado'
                            : 'Síncrono'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2.5 text-[10px] text-slate-400">
            Clique em qualquer região ou estado da tabela para atualizar imediatamente a previsão ML e o simulador para aquele recorte.
          </p>
        </section>
      </div>
    </div>
  );
}
