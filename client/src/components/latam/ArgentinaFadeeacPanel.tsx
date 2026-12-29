import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  BarChart3,
  BrainCircuit,
  ExternalLink,
  FileText,
  Flame,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Truck,
} from 'lucide-react';
import type { ArgentinaFadeeacResponse } from '../../types';
import { api } from '../../lib/api';
import { formatVariation } from '../../lib/format';
import { MarketStructureCard } from './MarketStructureCard';
import { useI18n } from '../../context/I18nContext';

interface ArgentinaFadeeacPanelProps {
  isDark: boolean;
  refreshTick: number;
  mode: 'overview' | 'user' | 'eng';
}

export function ArgentinaFadeeacPanel({
  isDark,
  refreshTick,
  mode,
}: ArgentinaFadeeacPanelProps) {
  const { tx, translateFeature } = useI18n();
  const [horizonMonths, setHorizonMonths] = useState<3 | 6>(3);
  const [chartView, setChartView] = useState<'base100' | 'mom'>('base100');
  const [rubroMetric, setRubroMetric] = useState<'ytd' | 'mom'>('ytd');
  const [scenario, setScenario] = useState<{
    ipcTargetMom?: number;
    fxTarget?: number;
    shockPct: number;
  }>({ shockPct: 0 });
  const [debouncedScenario, setDebouncedScenario] = useState(scenario);
  const [data, setData] = useState<ArgentinaFadeeacResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [localTick, setLocalTick] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedScenario(scenario), 140);
    return () => clearTimeout(t);
  }, [scenario]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getArgentinaFadeeac({
        horizonMonths,
        ipcTargetMom: debouncedScenario.ipcTargetMom,
        fxTarget: debouncedScenario.fxTarget,
        shockPct: debouncedScenario.shockPct,
      })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => console.error('Erro FADEEAC Argentina:', err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [horizonMonths, debouncedScenario, refreshTick, localTick]);

  const handleSyncFadeeac = async () => {
    setSyncing(true);
    try {
      await api.syncArgentinaFadeeac(true);
      setLocalTick((n) => n + 1);
    } finally {
      setSyncing(false);
    }
  };

  const baseIpc = data?.scenarioInputs?.baseIpcMom ?? 2.3;
  const baseFx = data?.scenarioInputs?.baseFx ?? 1600;
  const activeIpc = scenario.ipcTargetMom ?? baseIpc;
  const activeFx = scenario.fxTarget ?? baseFx;
  const activeShock = scenario.shockPct;
  const hasOverride = Boolean(data?.scenarioInputs?.hasOverride);

  // Build unified monthly series + forecast continuation
  const { unifiedSeries, splitLabel } = useMemo(() => {
    if (!data?.ready || !data.series.length) {
      return { unifiedSeries: [], splitLabel: null as string | null };
    }
    const lastHist = data.series[data.series.length - 1];
    const rows = data.series.map((s, idx) => {
      const isJoin = idx === data.series.length - 1;
      return {
        ym: s.ym,
        label: s.label,
        isFuture: false,
        combIndex: s.combIndex,
        genIndex: s.genIndex,
        ipcIndex: s.ipcIndex,
        combMomPct: s.combMomPct,
        genMomPct: s.genMomPct,
        ipcMomPct: s.ipcMomPct,
        predCombIndex: isJoin ? s.combIndex : null,
        predGenIndex: isJoin ? s.genIndex : null,
        predCombMomPct: isJoin ? s.combMomPct : null,
        band80: isJoin ? ([s.combIndex, s.combIndex] as [number, number]) : null,
      };
    });

    for (const f of data.forecast) {
      rows.push({
        ym: f.ym,
        label: f.label,
        isFuture: true,
        combIndex: null as unknown as number,
        genIndex: null as unknown as number,
        ipcIndex: null as unknown as number,
        combMomPct: null as unknown as number,
        genMomPct: null as unknown as number,
        ipcMomPct: null as unknown as number,
        predCombIndex: f.combIndex,
        predGenIndex: f.genIndex,
        predCombMomPct: f.combMomPct,
        band80: [f.low80, f.high80],
      });
    }

    return { unifiedSeries: rows, splitLabel: lastHist.label };
  }, [data]);

  const rubrosSorted = useMemo(() => {
    if (!data?.rubrosBreakdown) return [];
    return [...data.rubrosBreakdown].sort((a, b) =>
      rubroMetric === 'ytd' ? b.ytdPct - a.ytdPct : b.momPct - a.momPct
    );
  }, [data, rubroMetric]);

  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const tickFill = isDark ? '#94A3B8' : '#64748B';
  const summary = data?.summary;

  return (
    <div className="space-y-5">
      {/* Market Structure Card (Argentina ~95-100% domestic via Vaca Muerta + FADEEAC) */}
      {data?.marketProfile && (
        <MarketStructureCard profile={data.marketProfile} countryName="Argentina" />
      )}

      {/* Official FADEEAC Header Banner */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-200/80 bg-violet-50/60 px-4 py-3.5 dark:border-violet-500/25 dark:bg-violet-500/10">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white shadow-xs">
            <Truck className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {tx(
                  'Índice FADEEAC (ICT & Combustible) · Referência Oficial de Frete na Argentina',
                  'Índice FADEEAC (ICT y Combustible) · Referencia Oficial de Flete en Argentina',
                  'FADEEAC Index (ICT & Fuel) · Official Argentine Freight Cost Benchmark'
                )}
              </h2>
              {data?.latestLabel && (
                <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800 dark:bg-violet-500/25 dark:text-violet-200">
                  {tx('Boletim', 'Boletín', 'Report')} {data.latestLabel} · {summary?.monthsCount ?? 35}{' '}
                  {tx('meses', 'meses', 'months')}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
              {tx(
                'Auditado pela Faculdade de Ciências Econômicas da UBA · cruzado com o ',
                'Auditado por la Facultad de Ciencias Económicas de la UBA · cruzado con el ',
                'Audited by UBA School of Economics · combined with '
              )}
              <strong>{tx('IPC Nacional (INDEC)', 'IPC Nacional (INDEC)', 'National CPI (INDEC)')}</strong>{' '}
              {tx(
                'e câmbio oficial para refletir a matriz ~95–100% doméstica (Vaca Muerta)',
                'y tipo de cambio oficial para reflejar la matriz ~95–100% local (Vaca Muerta)',
                'and official FX to reflect Argentina’s ~95–100% domestic supply (Vaca Muerta)'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data?.latestSourceUrl && (
            <a
              href={data.latestSourceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-violet-300/80 bg-white px-2.5 text-[11px] font-semibold text-violet-800 transition hover:bg-violet-50 dark:border-violet-500/35 dark:bg-slate-900 dark:text-violet-300"
            >
              <FileText className="h-3.5 w-3.5" />
              PDF Oficial ({data.latestLabel})
              <ExternalLink className="h-3 w-3 opacity-70" />
            </a>
          )}
          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncFadeeac}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-violet-600 px-3 text-[11px] font-semibold text-white transition hover:bg-violet-500 disabled:opacity-60"
          >
            <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
            {syncing
              ? tx('Atualizando FADEEAC...', 'Actualizando FADEEAC...', 'Syncing FADEEAC...')
              : tx('Atualizar FADEEAC', 'Actualizar FADEEAC', 'Refresh FADEEAC')}
          </button>
        </div>
      </section>

      {/* 4 Official FADEEAC + IPC KPI Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              FADEEAC Combustible ({data?.latestLabel ?? '—'})
            </span>
            <Flame className="h-4 w-4 text-rose-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
              {summary ? formatVariation(summary.combustible.momPct) : '—'}
            </span>
            <span className="text-xs text-slate-400">{tx('no mês', 'en el mes', 'MoM')}</span>
          </div>
          <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {summary
              ? `${tx('Acum. ano:', 'Acum. año:', 'YTD:')} ${formatVariation(summary.combustible.ytdPct)}${summary.combustible.yoyPct !== null ? ` · 12m: ${formatVariation(summary.combustible.yoyPct)}` : ''}`
              : tx('Carregando...', 'Cargando...', 'Loading...')}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {tx('ICT Geral FADEEAC', 'ICT General FADEEAC', 'FADEEAC Freight Index')} ({data?.latestLabel ?? '—'})
            </span>
            <Truck className="h-4 w-4 text-violet-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
              {summary ? formatVariation(summary.general.momPct) : '—'}
            </span>
            <span className="text-xs text-slate-400">{tx('no mês', 'en el mes', 'MoM')}</span>
          </div>
          <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {summary
              ? `Acum. ano: ${formatVariation(summary.general.ytdPct)}${summary.general.yoyPct !== null ? ` · 12m: ${formatVariation(summary.general.yoyPct)}` : ''}`
              : 'Carregando...'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              IPC Nacional (INDEC)
            </span>
            <BarChart3 className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
              {summary ? formatVariation(summary.ipc.momPct) : '—'}
            </span>
            <span className="text-xs text-slate-400">mensal</span>
          </div>
          <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {summary?.ipc.yoyPct !== null && summary?.ipc.yoyPct !== undefined
              ? `Inflação 12m: ${formatVariation(summary.ipc.yoyPct)} · Âncora doméstica`
              : 'API oficial datos.gob.ar (INDEC)'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Projeção Combustible (+{horizonMonths}m)
            </span>
            <BrainCircuit className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono-num text-2xl font-bold text-emerald-700 dark:text-emerald-400">
              {summary ? formatVariation(summary.combustible.projectedDeltaPct) : '—'}
            </span>
            <span className="inline-flex items-center text-[11px] font-semibold text-slate-400">
              <ArrowUpRight className="h-3 w-3" />
              ICT: {summary ? formatVariation(summary.general.projectedDeltaPct) : '—'}
            </span>
          </div>
          <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {mode === 'eng' && data?.metrics
              ? `Backtest ML: Direção ${data.metrics.directionalAccuracy.toFixed(0)}% · MAPE ${data.metrics.mape.toFixed(1).replace('.', ',')}%`
              : tx('Modelo doméstico (IPC + ARS)', 'Modelo doméstico (IPC + ARS)', 'Domestic model (CPI + ARS)')}
          </p>
        </div>
      </div>

      {/* Engineering Validation Strip (only in ML Engineering mode) */}
      {mode === 'eng' && data?.metrics && (
        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-violet-200/80 bg-violet-50/40 p-4 sm:grid-cols-4 dark:border-violet-500/25 dark:bg-violet-500/10">
          <div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {tx('Erro Médio (MAPE)', 'Error Promedio (MAPE)', 'Mean Error (MAPE)')}
            </span>
            <div className="mt-0.5 font-mono-num text-lg font-bold text-emerald-700 dark:text-emerald-400">
              {data.metrics.mape.toFixed(2).replace('.', ',')}%
            </div>
          </div>
          <div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {tx('Erro Absoluto (MAE m/m)', 'Error Absoluto (MAE m/m)', 'Mean Abs. Error (MAE MoM)')}
            </span>
            <div className="mt-0.5 font-mono-num text-lg font-bold text-slate-900 dark:text-white">
              {data.metrics.maeMomPct.toFixed(2).replace('.', ',')} p.p.
            </div>
          </div>
          <div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {tx('Acerto Direcional', 'Acierto Direccional', 'Directional Accuracy')}
            </span>
            <div className="mt-0.5 font-mono-num text-lg font-bold text-slate-900 dark:text-white">
              {data.metrics.directionalAccuracy.toFixed(1).replace('.', ',')}%
            </div>
          </div>
          <div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {tx('Treino / Backtest / λ', 'Entrenamiento / Backtest / λ', 'Train / Backtest / λ')}
            </span>
            <div className="mt-0.5 font-mono-num text-sm font-bold text-violet-700 dark:text-violet-300">
              {data.metrics.trainingMonths}m / {data.metrics.backtestMonths}m · λ={data.metrics.bestLambda}
            </div>
          </div>
        </div>
      )}

      {/* Main Chart (35m FADEEAC + IPC + ML Forecast) + Domestic What-If Simulator */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section
          className={`rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-[#111827] ${
            mode === 'user' ? 'xl:col-span-8' : 'xl:col-span-12'
          }`}
        >
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                Evolução &amp; Projeção Doméstica: FADEEAC Combustible × ICT Geral × IPC INDEC
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {chartView === 'base100'
                  ? 'Índice encadeado Base 100 (Jan/24 = 100) com continuação preditiva ML (+3/+6 meses) e IC 80%'
                  : 'Variação percentual mês a mês (% m/m) de Combustible, ICT Geral e Inflação INDEC'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setChartView('base100')}
                  className={`rounded-lg px-2.5 py-1 font-semibold ${
                    chartView === 'base100'
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500'
                  }`}
                >
                  Base 100 (Acum.)
                </button>
                <button
                  type="button"
                  onClick={() => setChartView('mom')}
                  className={`rounded-lg px-2.5 py-1 font-semibold ${
                    chartView === 'mom'
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500'
                  }`}
                >
                  Variação % Mensal
                </button>
              </div>
              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
                {([3, 6] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setHorizonMonths(h)}
                    className={`rounded-lg px-2 py-1 font-semibold ${
                      horizonMonths === h
                        ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                        : 'text-slate-500'
                    }`}
                  >
                    +{h}m
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Inline Legend */}
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-violet-600" />
              FADEEAC Combustible (Gasoil)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              {tx('ICT Geral FADEEAC (Frete)', 'ICT General FADEEAC (Flete)', 'FADEEAC Overall ICT (Freight)')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 border-t-2 border-dotted border-amber-500" />
              {tx('IPC Nacional INDEC', 'IPC Nacional INDEC', 'INDEC National CPI')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-sky-500" />
              {tx('Previsão ML Doméstica', 'Pronóstico ML Doméstico', 'Domestic ML Forecast')}
            </span>
          </div>

          <div className="h-[310px] w-full">
            {loading && unifiedSeries.length === 0 ? (
              <div className="h-full w-full animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={unifiedSeries} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: tickFill, fontSize: 11 }} tickLine={false} minTickGap={16} />
                  <YAxis
                    domain={['auto', 'auto']}
                    tick={{ fill: tickFill, fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={56}
                    tickFormatter={(v: number) => (chartView === 'base100' ? `${Math.round(v)}` : `${v.toFixed(0)}%`)}
                  />
                  {splitLabel && (
                    <ReferenceLine
                      x={splitLabel}
                      stroke={isDark ? '#64748B' : '#94A3B8'}
                      strokeDasharray="4 4"
                      label={{
                        value: tx('Previsão ML →', 'Pronóstico ML →', 'ML Forecast →'),
                        position: 'insideTopRight',
                        fill: tickFill,
                        fontSize: 10,
                        fontWeight: 700,
                      }}
                    />
                  )}
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const pt = payload[0].payload as (typeof unifiedSeries)[number];
                      return (
                        <div className="min-w-[225px] rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-xl dark:border-slate-700 dark:bg-slate-900/95">
                          <div className="flex items-center justify-between gap-2 font-bold text-slate-900 dark:text-white">
                            <span>{pt.label}</span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] uppercase ${
                                pt.isFuture
                                  ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
                                  : 'bg-violet-50 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300'
                              }`}
                            >
                              {pt.isFuture ? 'Previsão ML' : 'Oficial FADEEAC'}
                            </span>
                          </div>
                          <div className="mt-2 space-y-1">
                            {!pt.isFuture ? (
                              <>
                                <div className="flex justify-between gap-4">
                                  <span className="text-violet-700 dark:text-violet-300">Combustible:</span>
                                  <strong className="font-mono-num">
                                    {pt.combIndex.toFixed(1).replace('.', ',')} ({formatVariation(pt.combMomPct)})
                                  </strong>
                                </div>
                                <div className="flex justify-between gap-4">
                                  <span className="text-emerald-700 dark:text-emerald-300">ICT Geral:</span>
                                  <strong className="font-mono-num">
                                    {pt.genIndex.toFixed(1).replace('.', ',')} ({formatVariation(pt.genMomPct)})
                                  </strong>
                                </div>
                                <div className="flex justify-between gap-4">
                                  <span className="text-amber-700 dark:text-amber-300">IPC INDEC:</span>
                                  <strong className="font-mono-num">
                                    {pt.ipcIndex.toFixed(1).replace('.', ',')} ({formatVariation(pt.ipcMomPct)})
                                  </strong>
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="flex justify-between gap-4">
                                  <span className="text-sky-600 dark:text-sky-400">Prev. Combustible:</span>
                                  <strong className="font-mono-num">
                                    {pt.predCombIndex?.toFixed(1).replace('.', ',')} ({formatVariation(pt.predCombMomPct)})
                                  </strong>
                                </div>
                                <div className="flex justify-between gap-4">
                                  <span className="text-emerald-600 dark:text-emerald-400">Prev. ICT Geral:</span>
                                  <strong className="font-mono-num">
                                    {pt.predGenIndex?.toFixed(1).replace('.', ',')}
                                  </strong>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    }}
                  />
                  {chartView === 'base100' ? (
                    <>
                      <Area
                        type="monotone"
                        dataKey="band80"
                        stroke="none"
                        fill="#38BDF8"
                        fillOpacity={isDark ? 0.2 : 0.16}
                        isAnimationActive={false}
                      />
                      <Line type="monotone" dataKey="combIndex" stroke="#7C3AED" strokeWidth={2.6} dot={false} />
                      <Line type="monotone" dataKey="genIndex" stroke="#10B981" strokeWidth={2.2} dot={false} />
                      <Line
                        type="monotone"
                        dataKey="ipcIndex"
                        stroke="#F59E0B"
                        strokeWidth={1.8}
                        strokeDasharray="3 3"
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="predCombIndex"
                        stroke="#0EA5E9"
                        strokeWidth={2.6}
                        strokeDasharray="6 4"
                        dot={{ r: 3, fill: '#0EA5E9', strokeWidth: 0 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="predGenIndex"
                        stroke="#10B981"
                        strokeWidth={2}
                        strokeDasharray="5 4"
                        dot={false}
                      />
                    </>
                  ) : (
                    <>
                      <Line type="monotone" dataKey="combMomPct" stroke="#7C3AED" strokeWidth={2.4} dot={{ r: 2 }} />
                      <Line type="monotone" dataKey="genMomPct" stroke="#10B981" strokeWidth={2} dot={false} />
                      <Line
                        type="monotone"
                        dataKey="ipcMomPct"
                        stroke="#F59E0B"
                        strokeWidth={1.8}
                        strokeDasharray="3 3"
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="predCombMomPct"
                        stroke="#0EA5E9"
                        strokeWidth={2.5}
                        strokeDasharray="6 4"
                        dot={{ r: 3, fill: '#0EA5E9', strokeWidth: 0 }}
                      />
                    </>
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* Domestic What-If Simulator (shown in End-User mode) */}
        {mode === 'user' && (
          <aside className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 xl:col-span-4 dark:border-slate-800 dark:bg-[#111827]">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400">
                    <Sliders className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Simulador Doméstico (AR)
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      IPC INDEC, Câmbio USD/ARS e impostos ICL/Buffer
                    </p>
                  </div>
                </div>
                {hasOverride && (
                  <button
                    type="button"
                    onClick={() => setScenario({ ipcTargetMom: undefined, fxTarget: undefined, shockPct: 0 })}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Base
                  </button>
                )}
              </div>

              <div className="space-y-3">
                <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/60">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Inflação IPC mensal (alvo)
                    </span>
                    <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                      {activeIpc.toFixed(1).replace('.', ',')}% a.m.
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={8}
                    step={0.2}
                    value={activeIpc}
                    onChange={(e) => setScenario({ ...scenario, ipcTargetMom: Number(e.target.value) })}
                    className="mt-2 h-1.5 w-full cursor-pointer accent-violet-600"
                  />
                  <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                    <span>Média 3m INDEC: {baseIpc.toFixed(1).replace('.', ',')}%</span>
                    <span>{formatVariation(((activeIpc - baseIpc) / Math.max(0.1, baseIpc)) * 100)}</span>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/60">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Câmbio Oficial (ARS/USD)
                    </span>
                    <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                      ARS$ {Math.round(activeFx)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={Math.round(baseFx * 0.85)}
                    max={Math.round(baseFx * 1.45)}
                    step={20}
                    value={activeFx}
                    onChange={(e) => setScenario({ ...scenario, fxTarget: Number(e.target.value) })}
                    className="mt-2 h-1.5 w-full cursor-pointer accent-violet-600"
                  />
                  <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                    <span>Spot: ARS$ {Math.round(baseFx)}</span>
                    <span>{formatVariation(((activeFx - baseFx) / baseFx) * 100)}</span>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/60">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Choque Imposto ICL / Buffer
                    </span>
                    <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                      {activeShock > 0 ? '+' : ''}
                      {activeShock.toFixed(1).replace('.', ',')}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-5}
                    max={18}
                    step={0.5}
                    value={activeShock}
                    onChange={(e) => setScenario({ ...scenario, shockPct: Number(e.target.value) })}
                    className="mt-2 h-1.5 w-full cursor-pointer accent-amber-500"
                  />
                </div>
              </div>
            </div>

            {summary && (
              <div className="mt-4 rounded-xl border border-violet-200/80 bg-violet-50/60 p-3 dark:border-violet-500/30 dark:bg-violet-500/10">
                <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Reajuste projetado em {horizonMonths} meses
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="font-mono-num text-xl font-bold text-violet-800 dark:text-violet-300">
                    {formatVariation(summary.combustible.projectedDeltaPct)}
                  </span>
                  <span className="font-mono-num text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    ICT Frete: {formatVariation(summary.general.projectedDeltaPct)}
                  </span>
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Bottom Grid: 11 Rubros Breakdown (Negotiation Table!) + Domestic Fuel Drivers */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section
          className={`rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-[#111827] ${
            (mode === 'user' || mode === 'eng') && data?.featureImportance?.length ? 'lg:col-span-7' : 'lg:col-span-12'
          }`}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {tx(
                  `Matriz dos 11 Rubros FADEEAC (${data?.latestLabel ?? '—'}) — Apoio à Negociação de Frete`,
                  `Matriz de los 11 Rubros FADEEAC (${data?.latestLabel ?? '—'}) — Apoyo a Negociación de Fletes`,
                  `FADEEAC 11 Cost Categories (${data?.latestLabel ?? '—'}) — Freight Negotiation Matrix`
                )}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  'Veja exatamente quanto subiu o Combustible frente a Peaje, Personal, Neumáticos e Reparaciones',
                  'Compara exactamente cuánto subió el Combustible frente a Peaje, Personal, Neumáticos y Reparaciones',
                  'Compare how much Fuel rose vs. Tolls, Labor, Tires, and Maintenance'
                )}
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setRubroMetric('ytd')}
                className={`rounded-lg px-2.5 py-1 font-semibold ${
                  rubroMetric === 'ytd'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500'
                }`}
              >
                {tx('Acumulado no Ano', 'Acumulado Anual', 'Year-to-Date')}
              </button>
              <button
                type="button"
                onClick={() => setRubroMetric('mom')}
                className={`rounded-lg px-2.5 py-1 font-semibold ${
                  rubroMetric === 'mom'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500'
                }`}
              >
                {tx('Último Mês', 'Último Mes', 'Latest Month')}
              </button>
            </div>
          </div>

          <div className="h-[310px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={rubrosSorted.map((r) => ({
                  ...r,
                  val: rubroMetric === 'ytd' ? r.ytdPct : r.momPct,
                }))}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: tickFill, fontSize: 10 }}
                  tickFormatter={(v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(0)}%`}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={138}
                  tick={{ fill: tickFill, fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  formatter={(val: number) => [formatVariation(val), rubroMetric === 'ytd' ? 'Acum. Ano' : 'Mês']}
                  contentStyle={{
                    backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                    borderColor: isDark ? '#334155' : '#E2E8F0',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="val" radius={[0, 6, 6, 0]}>
                  {rubrosSorted.map((r) => (
                    <Cell
                      key={r.code}
                      fill={
                        r.code === 'COMBUSTIBLE'
                          ? '#7C3AED'
                          : r.code === 'PEAJE'
                            ? '#F43F5E'
                            : r.code === 'PERSONAL'
                              ? '#10B981'
                              : '#64748B'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {(mode === 'user' || mode === 'eng') && data?.featureImportance && data.featureImportance.length > 0 && (
          <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 lg:col-span-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {tx(
                    'Drivers Domésticos do Combustível (AR)',
                    'Impulsores Domésticos del Combustible (AR)',
                    'Domestic Fuel Drivers (AR)'
                  )}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tx(
                    'Peso real aprendido pelo modelo ML (confirma baixa dependência de Brent)',
                    'Peso real aprendido por el modelo ML (confirma baja dependencia del Brent)',
                    'Learned ML model weights (confirms low Brent dependency)'
                  )}
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              {data.featureImportance.map((f, idx) => {
                const tr = translateFeature(f.key, f.label, f.description, { country: 'AR' });
                return (
                <div
                  key={f.key}
                  className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-900/40"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      {idx + 1}. {tr.label}
                    </span>
                    <strong className="font-mono-num text-violet-700 dark:text-violet-300">
                      {f.weightPct.toFixed(1).replace('.', ',')}%
                    </strong>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full ${
                        idx === 0 ? 'bg-violet-500' : idx === 1 ? 'bg-emerald-500' : 'bg-slate-400'
                      }`}
                      style={{ width: `${Math.max(4, Math.min(100, f.weightPct * 2))}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">{tr.description}</p>
                </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
