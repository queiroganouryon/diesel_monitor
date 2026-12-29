import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Award,
  Check,
  Compass,
  FlaskConical,
  MapPin,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import type {
  ActiveFilters,
  ArenaModelEntry,
  FiltersMeta,
  ModelArenaResponse,
  ProductFilter,
} from '../../types';
import { api } from '../../lib/api';
import { formatDateBr, formatProductLabel, formatVariation } from '../../lib/format';
import { useBrazilCurrency } from '../../context/CurrencyContext';
import { useI18n } from '../../context/I18nContext';

interface ModelArenaTabProps {
  filters: ActiveFilters;
  meta: FiltersMeta | null;
  isDark: boolean;
  refreshTick: number;
  onUpdateFilters: (patch: Partial<ActiveFilters>) => void;
  onNavigateBrazil: () => void;
  onNavigateRegion: (regionId: number) => void;
  onNavigateState: (stateId: number, regionId?: number) => void;
}

const PRODUCT_OPTIONS: { value: ProductFilter; label: string }[] = [
  { value: 'S10', label: 'Diesel S10' },
  { value: 'S500', label: 'Diesel S500' },
  { value: 'ALL', label: 'Ambos' },
];

const DEFAULT_VISIBLE = new Set([
  'ensemble_atual',
  'ar_seasonal',
  'elastic_net',
  'ridge_macro',
  'gbrt_boosted',
]);

export function ModelArenaTab({
  filters,
  meta,
  isDark,
  refreshTick,
  onUpdateFilters,
  onNavigateBrazil,
  onNavigateRegion,
  onNavigateState,
}: ModelArenaTabProps) {
  const { fmt, fmtAxis, fmtSubunitDelta, unitLabel, isUsd, convert } = useBrazilCurrency();
  const { tx } = useI18n();
  const [horizon, setHorizon] = useState<4 | 8 | 12>(8);
  const [data, setData] = useState<ModelArenaResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [visibleIds, setVisibleIds] = useState<Set<string>>(() => new Set(DEFAULT_VISIBLE));
  const [showConsensusBand, setShowConsensusBand] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getModelArena(filters, horizon)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => console.error('Erro na bateria de modelos:', err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filters.product, filters.regionId, filters.stateId, horizon, refreshTick]);

  const toggleModel = (id: string) => {
    setVisibleIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        if (next.size > 1) next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleScopeSelect = (val: string) => {
    if (val === 'BR') onNavigateBrazil();
    else if (val.startsWith('REG:')) onNavigateRegion(Number(val.slice(4)));
    else if (val.startsWith('UF:')) {
      const stateId = Number(val.slice(3));
      const st = meta?.states.find((s) => s.id === stateId);
      onNavigateState(stateId, st?.regionId);
    }
  };

  const currentScopeValue = filters.stateId
    ? `UF:${filters.stateId}`
    : filters.regionId
      ? `REG:${filters.regionId}`
      : 'BR';

  const models = data?.models ?? [];
  const activeModels = useMemo(
    () => models.filter((m) => visibleIds.has(m.id)),
    [models, visibleIds]
  );

  const splitForecastLabel = useMemo(() => {
    if (!data?.forecastTimeline) return null;
    const lastActualRow = [...data.forecastTimeline].reverse().find((r) => r.isFuture === 0);
    return lastActualRow ? String(lastActualRow.label) : null;
  }, [data]);

  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const tickFill = isDark ? '#94A3B8' : '#64748B';
  const actualStroke = isDark ? '#F8FAFC' : '#0F172A';

  const currentModel = models.find((m) => m.isCurrent);
  const bestRmseModel = models.find((m) => m.isBestRmse);
  const bestDirModel = models.find((m) => m.isBestDir);

  return (
    <div className="space-y-5">
      {/* Control Bar & Isolation Notice */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Product toggle */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800/90">
            {PRODUCT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onUpdateFilters({ product: opt.value })}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  filters.product === opt.value
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Scope selector */}
          <div className="relative flex items-center">
            <MapPin className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
            <select
              aria-label="Recorte geográfico do laboratório de modelos"
              value={currentScopeValue}
              onChange={(e) => handleScopeSelect(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-slate-50/70 pl-8 pr-7 text-xs font-semibold text-slate-800 focus:border-violet-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
            >
              <option value="BR">Brasil (Nacional)</option>
              {meta && meta.regions.length > 0 && (
                <optgroup label="Grandes Regiões">
                  {meta.regions.map((r) => (
                    <option key={r.id} value={`REG:${r.id}`}>
                      Região {r.nome}
                    </option>
                  ))}
                </optgroup>
              )}
              {meta && meta.states.length > 0 && (
                <optgroup label="Estados (UF)">
                  {meta.states.map((s) => (
                    <option key={s.id} value={`UF:${s.id}`}>
                      {s.nome} ({s.sigla})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {/* Horizon selector */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs dark:bg-slate-800/90">
            {([4, 8, 12] as const).map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setHorizon(h)}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  horizon === h
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                +{h} sem.
              </button>
            ))}
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200/80 bg-violet-50/70 px-3 py-1.5 text-[11px] font-semibold text-violet-800 dark:border-violet-500/25 dark:bg-violet-500/10 dark:text-violet-300">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          {tx(
            'Ambiente isolado · não altera o modelo ativo na aba KPIs & Previsão',
            'Entorno aislado · no altera el modelo activo en KPIs y Pronóstico',
            'Isolated sandbox · does not alter the active model in KPIs & Forecast'
          )}
        </div>
      </section>

      {/* Analytical Verdict + 3 Benchmark Highlight Cards */}
      {data?.ready && (
        <div className="space-y-3.5">
          {data.verdict && (
            <div className="flex items-start gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-4 text-xs text-emerald-950 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-100">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <FlaskConical className="h-4 w-4" />
              </div>
              <div>
                <div className="font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                  {tx(
                    `Veredito da Bateria (${models.length} Modelos · ${data.backtestWeeks} semanas walk-forward)`,
                    `Veredicto del Laboratorio (${models.length} Modelos · ${data.backtestWeeks} semanas walk-forward)`,
                    `Benchmark Verdict (${models.length} Models · ${data.backtestWeeks} walk-forward weeks)`
                  )}
                </div>
                <p className="mt-0.5 leading-relaxed">{data.verdict}</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            {/* Card 1: Modelo em uso (Atual) */}
            <div className="rounded-2xl border border-emerald-200/90 bg-white p-4 shadow-2xs dark:border-emerald-500/30 dark:bg-[#111827]">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                <span>{tx('Modelo Atual (Aba KPIs)', 'Modelo Actual (KPIs)', 'Active Model (KPIs Tab)')}</span>
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <div className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">
                {currentModel?.shortName ?? 'Ensemble Atual'} (#{currentModel?.rank})
              </div>
              <div className="mt-2 flex items-center gap-3 text-xs tabular-nums">
                <span>
                  MAPE <strong>{currentModel?.metrics.mape.toFixed(2).replace('.', ',')}%</strong>
                </span>
                <span>
                  Dir. <strong>{currentModel?.metrics.directionalAccuracy.toFixed(0)}%</strong>
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                RMSE {fmt(currentModel?.metrics.rmse, 3)} · Skill{' '}
                <strong>{formatVariation(currentModel?.metrics.skillVsNaivePct)}</strong> vs. Naive
              </p>
            </div>

            {/* Card 2: Menor Erro RMSE */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-400">
                <span>Menor Erro (RMSE)</span>
                <Award className="h-3.5 w-3.5" />
              </div>
              <div className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">
                {bestRmseModel?.shortName}
              </div>
              <div className="mt-2 font-mono-num text-lg font-bold text-sky-700 dark:text-sky-400">
                {fmt(bestRmseModel?.metrics.rmse, 3)}/L
              </div>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                MAPE {bestRmseModel?.metrics.mape.toFixed(2).replace('.', ',')}% · Ganho{' '}
                <strong>{formatVariation(bestRmseModel?.metrics.skillVsNaivePct)}</strong> vs. Naive
              </p>
            </div>

            {/* Card 3: Melhor Acerto Direcional */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-violet-700 dark:text-violet-400">
                <span>Melhor Direção (Sobe/Cai)</span>
                <Compass className="h-3.5 w-3.5" />
              </div>
              <div className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">
                {bestDirModel?.shortName}
              </div>
              <div className="mt-2 font-mono-num text-lg font-bold text-violet-700 dark:text-violet-400">
                {bestDirModel?.metrics.directionalAccuracy.toFixed(1).replace('.', ',')}%
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Acertos direcionais nas {data.backtestWeeks} sem. de teste
              </p>
            </div>

            {/* Card 4: Consenso Futuro */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                <span>Consenso (+{horizon} sem.)</span>
                <Target className="h-3.5 w-3.5" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <span className="font-mono-num text-xl font-bold text-slate-900 dark:text-white">
                  {fmt(data.consensus?.medianEndPrice)}
                </span>
                <span className="text-[11px] text-slate-400">mediana</span>
              </div>
              <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                Faixa entre modelos:{' '}
                <strong className="text-slate-700 dark:text-slate-200">
                  {fmt(data.consensus?.minEndPrice)} – {fmt(data.consensus?.maxEndPrice)}
                </strong>
              </p>
              <p className="mt-0.5 text-[10px] text-slate-400 tabular-nums">
                Dispersão: {fmt(data.consensus?.spreadAbs)} · Atual: {fmt(data.currentPrice)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Leaderboard Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-3.5 sm:px-5 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              Placar Comparativo — Walk-Forward Backtest ({data?.scope.name ?? 'Brasil'} ·{' '}
              {formatProductLabel(filters.product)})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Todos os modelos avaliados exatamente nas mesmas {data?.backtestWeeks ?? 22} semanas fora da amostra · clique nas linhas para exibir/ocultar nos gráficos
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setVisibleIds(new Set(models.map((m) => m.id)))}
              className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Marcar todos
            </button>
            <button
              type="button"
              onClick={() => setVisibleIds(new Set(DEFAULT_VISIBLE))}
              className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Top 5 padrão
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                <th className="w-10 px-4 py-2.5 text-center">Ver</th>
                <th className="px-3 py-2.5">Rank &amp; Modelo</th>
                <th className="px-3 py-2.5 text-right">MAPE</th>
                <th className="px-3 py-2.5 text-right">RMSE ({unitLabel})</th>
                <th className="px-3 py-2.5 text-right">MAE ({unitLabel})</th>
                <th className="px-3 py-2.5 text-right">R²</th>
                <th className="px-3 py-2.5 text-right">Direção</th>
                <th className="px-3 py-2.5 text-right">Skill vs. Naive</th>
                <th className="px-4 py-2.5 text-right">Projeção +{horizon}s</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {loading && models.length === 0 ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={9} className="px-5 py-3.5">
                      <div className="h-4 w-full rounded bg-slate-100 dark:bg-slate-800" />
                    </td>
                  </tr>
                ))
              ) : (
                models.map((m) => {
                  const checked = visibleIds.has(m.id);
                  return (
                    <tr
                      key={m.id}
                      onClick={() => toggleModel(m.id)}
                      className={`cursor-pointer transition ${
                        m.isCurrent
                          ? 'bg-emerald-50/50 hover:bg-emerald-50/80 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/15'
                          : checked
                            ? 'bg-white hover:bg-slate-50 dark:bg-[#111827] dark:hover:bg-slate-800/50'
                            : 'opacity-55 hover:opacity-90'
                      }`}
                    >
                      <td className="px-4 py-2.5 text-center">
                        <span
                          className="inline-flex h-5 w-5 items-center justify-center rounded-md border transition"
                          style={{
                            backgroundColor: checked ? m.color : 'transparent',
                            borderColor: checked ? m.color : isDark ? '#475569' : '#CBD5E1',
                          }}
                        >
                          {checked && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono-num text-[11px] font-bold text-slate-400">
                            #{m.rank}
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white">{m.name}</span>
                          {m.isCurrent && (
                            <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                              Atual (KPIs)
                            </span>
                          )}
                          {m.isBestRmse && (
                            <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-sky-800 dark:bg-sky-500/20 dark:text-sky-300">
                              Menor Erro
                            </span>
                          )}
                          {m.isBestDir && (
                            <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-violet-800 dark:bg-violet-500/20 dark:text-violet-300">
                              Melhor Direção
                            </span>
                          )}
                          {m.isBaseline && (
                            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                              Baseline
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {m.family} · {m.usesMacro ? 'Usa Brent + Dólar + IPCA' : 'Apenas série ANP'}
                        </div>
                      </td>
                      <td className="font-mono-num whitespace-nowrap px-3 py-2.5 text-right font-bold text-slate-900 dark:text-white">
                        {m.metrics.mape.toFixed(2).replace('.', ',')}%
                      </td>
                      <td className="font-mono-num whitespace-nowrap px-3 py-2.5 text-right font-semibold text-slate-800 dark:text-slate-200">
                        {fmt(m.metrics.rmse, 3)}
                      </td>
                      <td className="font-mono-num whitespace-nowrap px-3 py-2.5 text-right text-slate-600 dark:text-slate-300">
                        {fmt(m.metrics.mae, 3)}
                      </td>
                      <td className="font-mono-num whitespace-nowrap px-3 py-2.5 text-right text-slate-600 dark:text-slate-300">
                        {m.metrics.r2.toFixed(2).replace('.', ',')}
                      </td>
                      <td className="font-mono-num whitespace-nowrap px-3 py-2.5 text-right font-semibold">
                        {m.isBaseline ? (
                          <span className="text-slate-400">N/A</span>
                        ) : (
                          <span
                            className={
                              m.metrics.directionalAccuracy >= 60
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-600 dark:text-slate-300'
                            }
                          >
                            {m.metrics.directionalAccuracy.toFixed(1).replace('.', ',')}%
                          </span>
                        )}
                      </td>
                      <td className="font-mono-num whitespace-nowrap px-3 py-2.5 text-right font-bold">
                        <span
                          className={
                            m.metrics.skillVsNaivePct > 1
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : m.metrics.skillVsNaivePct < -1
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-400'
                          }
                        >
                          {formatVariation(m.metrics.skillVsNaivePct)}
                        </span>
                      </td>
                      <td className="font-mono-num whitespace-nowrap px-4 py-2.5 text-right">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {fmt(m.projectedEndPrice)}
                        </div>
                        <div
                          className={`text-[10px] font-semibold ${
                            m.projectedDeltaPct > 0.2
                              ? 'text-rose-600 dark:text-rose-400'
                              : m.projectedDeltaPct < -0.2
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {formatVariation(m.projectedDeltaPct)}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Two Comparison Charts: Backtest vs Real + Future Divergence */}
      {data?.ready && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Chart A: Backtest Comparison */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 xl:col-span-6 dark:border-slate-800 dark:bg-[#111827]">
            <div className="mb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Backtest Fora da Amostra: Real ANP vs. Modelos ({data.backtestWeeks} semanas)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Linha preta/branca sólida é o preço real; veja qual modelo aderiu melhor às viradas de preço
              </p>
            </div>
            <div className="h-[310px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={data.backtestTimeline ?? []}
                  margin={{ top: 8, right: 12, left: 2, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickFill, fontSize: 10 }}
                    tickLine={false}
                    axisLine={{ stroke: gridStroke }}
                    minTickGap={20}
                  />
                  <YAxis
                    domain={['auto', 'auto']}
                    tick={{ fill: tickFill, fontSize: 10 }}
                    tickLine={false}
                    axisLine={false}
                    width={64}
                    tickFormatter={(v: number) => fmtAxis(v)}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const row = payload[0].payload as Record<string, string | number>;
                      const actualVal = Number(row.actual);
                      return (
                        <div className="min-w-[220px] rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95">
                          <div className="font-bold text-slate-900 dark:text-white">
                            Semana de {formatDateBr(String(row.week))}
                          </div>
                          <div className="mt-1.5 flex items-center justify-between border-b border-slate-100 pb-1.5 dark:border-slate-800">
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                              Realizado ANP
                            </span>
                            <strong className="font-mono-num text-sm text-slate-900 dark:text-white">
                              {fmt(actualVal)}/L
                            </strong>
                          </div>
                          <div className="mt-1.5 space-y-1 text-[11px]">
                            {activeModels.map((m) => {
                              const pred = Number(row[m.id]);
                              const err = pred - actualVal;
                              return (
                                <div key={m.id} className="flex items-center justify-between gap-3">
                                  <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                                    <span
                                      className="h-2 w-2 rounded-full"
                                      style={{ backgroundColor: m.color }}
                                    />
                                    {m.shortName}
                                  </span>
                                  <span className="font-mono-num">
                                    <strong>{fmt(pred)}</strong>{' '}
                                    <span className="text-[10px] text-slate-400">
                                      ({fmtSubunitDelta(err)})
                                    </span>
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="actual"
                    stroke={actualStroke}
                    strokeWidth={3}
                    dot={false}
                    name="Realizado ANP"
                  />
                  {activeModels.map((m) => (
                    <Line
                      key={m.id}
                      type="monotone"
                      dataKey={m.id}
                      stroke={m.color}
                      strokeWidth={m.isCurrent ? 2.4 : 1.7}
                      strokeDasharray={m.isBaseline ? '4 4' : undefined}
                      dot={false}
                      name={m.shortName}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Chart B: Future Forecast Comparison + Consensus Band */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 xl:col-span-6 dark:border-slate-800 dark:bg-[#111827]">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Projeção Futura Comparada (+{horizon} semanas)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Onde os modelos concordam e onde divergem nas próximas semanas
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={showConsensusBand}
                  onChange={(e) => setShowConsensusBand(e.target.checked)}
                  className="h-3 w-3 accent-sky-600"
                />
                Faixa de consenso
              </label>
            </div>
            <div className="h-[310px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={data.forecastTimeline ?? []}
                  margin={{ top: 8, right: 12, left: 2, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickFill, fontSize: 10 }}
                    tickLine={false}
                    axisLine={{ stroke: gridStroke }}
                    minTickGap={16}
                  />
                  <YAxis
                    domain={['auto', 'auto']}
                    tick={{ fill: tickFill, fontSize: 10 }}
                    tickLine={false}
                    axisLine={false}
                    width={64}
                    tickFormatter={(v: number) => fmtAxis(v)}
                  />
                  {splitForecastLabel && (
                    <ReferenceLine
                      x={splitForecastLabel}
                      stroke={isDark ? '#475569' : '#94A3B8'}
                      strokeDasharray="4 4"
                    />
                  )}
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const row = payload[0].payload as Record<string, string | number>;
                      const isFut = row.isFuture === 1;
                      return (
                        <div className="min-w-[215px] rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95">
                          <div className="font-bold text-slate-900 dark:text-white">
                            Semana de {formatDateBr(String(row.week))}
                          </div>
                          {!isFut && row.actual !== undefined && (
                            <div className="mt-1.5 flex justify-between">
                              <span className="text-slate-600 dark:text-slate-300">Realizado ANP</span>
                              <strong className="font-mono-num">{fmt(Number(row.actual))}/L</strong>
                            </div>
                          )}
                          {isFut && (
                            <div className="mt-1.5 space-y-1 text-[11px]">
                              {activeModels
                                .slice()
                                .sort((a, b) => Number(row[b.id] ?? 0) - Number(row[a.id] ?? 0))
                                .map((m) => (
                                  <div key={m.id} className="flex items-center justify-between gap-3">
                                    <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                                      <span
                                        className="h-2 w-2 rounded-full"
                                        style={{ backgroundColor: m.color }}
                                      />
                                      {m.shortName}
                                    </span>
                                    <strong className="font-mono-num text-slate-900 dark:text-white">
                                      {fmt(Number(row[m.id]))}
                                    </strong>
                                  </div>
                                ))}
                            </div>
                          )}
                        </div>
                      );
                    }}
                  />
                  {showConsensusBand && (
                    <Area
                      type="monotone"
                      dataKey="consensusBand"
                      stroke="none"
                      fill="#38BDF8"
                      fillOpacity={isDark ? 0.16 : 0.14}
                      isAnimationActive={false}
                    />
                  )}
                  <Line
                    type="monotone"
                    dataKey="actual"
                    stroke={actualStroke}
                    strokeWidth={3}
                    dot={false}
                  />
                  {activeModels.map((m) => (
                    <Line
                      key={m.id}
                      type="monotone"
                      dataKey={m.id}
                      stroke={m.color}
                      strokeWidth={m.isCurrent ? 2.6 : 1.8}
                      strokeDasharray={m.isCurrent ? '6 3' : '4 3'}
                      dot={{ r: 2.2, fill: m.color, strokeWidth: 0 }}
                    />
                  ))}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}

      {/* Visual Error vs Directional Bar Charts + Model Profile Cards */}
      {data?.ready && models.length > 0 && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* RMSE Bar Chart */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 xl:col-span-6 dark:border-slate-800 dark:bg-[#111827]">
            <div className="mb-3 flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Erro Quadrático Médio — RMSE (menor é melhor)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Erro em {isUsd ? 'centavos de dólar' : 'centavos'} por litro nas 22 semanas de validação
                </p>
              </div>
            </div>
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={models.map((m) => ({
                    name: m.shortName,
                    rmseCents: Math.round((convert(m.metrics.rmse) ?? m.metrics.rmse) * 1000) / 10,
                    color: m.color,
                  }))}
                  layout="vertical"
                  margin={{ top: 4, right: 24, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fill: tickFill, fontSize: 10 }}
                    tickFormatter={(v: number) => `${v.toFixed(1)}${isUsd ? '¢ US' : '¢'}`}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={118}
                    tick={{ fill: tickFill, fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    formatter={(val: number) => [
                      `${val.toFixed(1).replace('.', ',')} ${isUsd ? 'centavos de dólar/L' : 'centavos/L'}`,
                      'RMSE',
                    ]}
                    contentStyle={{
                      backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                      borderColor: isDark ? '#334155' : '#E2E8F0',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="rmseCents" radius={[0, 6, 6, 0]}>
                    {models.map((m) => (
                      <Cell key={m.id} fill={m.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Directional Accuracy Bar Chart */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 xl:col-span-6 dark:border-slate-800 dark:bg-[#111827]">
            <div className="mb-3 flex items-center gap-2">
              <Compass className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Acerto Direcional — Sobe vs. Cai (maior é melhor)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Percentual de semanas em que o modelo acertou a direção real do preço (acima de 50% supera cara-ou-coroa)
                </p>
              </div>
            </div>
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={models
                    .filter((m) => !m.isBaseline)
                    .sort((a, b) => b.metrics.directionalAccuracy - a.metrics.directionalAccuracy)
                    .map((m) => ({
                      name: m.shortName,
                      dir: m.metrics.directionalAccuracy,
                      color: m.color,
                    }))}
                  layout="vertical"
                  margin={{ top: 4, right: 24, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                  <XAxis
                    type="number"
                    domain={[0, 100]}
                    tick={{ fill: tickFill, fontSize: 10 }}
                    tickFormatter={(v: number) => `${v}%`}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={118}
                    tick={{ fill: tickFill, fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <ReferenceLine x={50} stroke="#94A3B8" strokeDasharray="3 3" />
                  <Tooltip
                    formatter={(val: number) => [`${val.toFixed(1).replace('.', ',')}%`, 'Acerto Direcional']}
                    contentStyle={{
                      backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                      borderColor: isDark ? '#334155' : '#E2E8F0',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="dir" radius={[0, 6, 6, 0]}>
                    {models
                      .filter((m) => !m.isBaseline)
                      .sort((a, b) => b.metrics.directionalAccuracy - a.metrics.directionalAccuracy)
                      .map((m) => (
                        <Cell key={m.id} fill={m.color} />
                      ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}

      {/* Technical Profile Cards (Pros / Cons to help choose!) */}
      {models.length > 0 && (
        <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              Guia de Decisão — Perfil, Prós e Contras de Cada Modelo
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Entenda o comportamento técnico de cada família para decidir qual faz mais sentido para o seu uso
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {models.map((m: ArenaModelEntry) => (
              <div
                key={m.id}
                className={`flex flex-col justify-between rounded-xl border p-3.5 text-xs ${
                  m.isCurrent
                    ? 'border-emerald-300 bg-emerald-50/40 dark:border-emerald-500/35 dark:bg-emerald-500/10'
                    : 'border-slate-200/80 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-900/40'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: m.color }}
                      />
                      <span className="font-bold text-slate-900 dark:text-white">{m.shortName}</span>
                    </div>
                    <span className="font-mono-num text-[11px] font-bold text-slate-500">
                      #{m.rank} · MAPE {m.metrics.mape.toFixed(2).replace('.', ',')}%
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300">{m.summary}</p>
                </div>

                <div className="mt-3 space-y-1 border-t border-slate-200/60 pt-2 text-[11px] dark:border-slate-800">
                  <div>
                    <strong className="text-emerald-700 dark:text-emerald-400">Prós:</strong>{' '}
                    <span className="text-slate-600 dark:text-slate-300">{m.pros}</span>
                  </div>
                  <div>
                    <strong className="text-rose-700 dark:text-rose-400">Contras:</strong>{' '}
                    <span className="text-slate-600 dark:text-slate-300">{m.cons}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
