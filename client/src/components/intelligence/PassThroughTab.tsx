import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  Clock,
  Flame,
  Gauge,
  History,
  Info,
  MapPin,
  Scale,
  Timer,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type {
  ActiveFilters,
  FiltersMeta,
  LocalityPassThroughSpeed,
  PassThroughFactorKey,
  PassThroughResponse,
  ProductFilter,
} from '../../types';
import { api } from '../../lib/api';
import { formatDateBr, formatProductLabel, formatVariation } from '../../lib/format';
import { useBrazilCurrency } from '../../context/CurrencyContext';
import { useI18n } from '../../context/I18nContext';

interface PassThroughTabProps {
  filters: ActiveFilters;
  meta: FiltersMeta | null;
  isDark: boolean;
  refreshTick: number;
  onUpdateFilters: (patch: Partial<ActiveFilters>) => void;
  onNavigateBrazil: () => void;
  onNavigateRegion: (regionId: number) => void;
  onNavigateState: (stateId: number, regionId?: number) => void;
  embedded?: boolean;
}

const PRODUCT_OPTIONS: { value: ProductFilter; label: string }[] = [
  { value: 'S10', label: 'Diesel S10' },
  { value: 'S500', label: 'Diesel S500' },
  { value: 'ALL', label: 'Ambos' },
];

const QUICK_SCENARIOS: {
  id: string;
  label: string;
  factor: PassThroughFactorKey;
  shockPct: number;
}[] = [
  { id: 'brent_drop_10', label: 'Brent cai -10%', factor: 'brent_usd', shockPct: -10 },
  { id: 'brent_rise_10', label: 'Brent sobe +10%', factor: 'brent_usd', shockPct: 10 },
  { id: 'usd_rise_5', label: 'Dólar sobe +5%', factor: 'usd_brl', shockPct: 5 },
  { id: 'usd_drop_5', label: 'Dólar cai -5%', factor: 'usd_brl', shockPct: -5 },
  { id: 'brent_brl_drop_10', label: 'Brent R$ -10%', factor: 'brent_brl', shockPct: -10 },
  { id: 'brent_brl_rise_10', label: 'Brent R$ +10%', factor: 'brent_brl', shockPct: 10 },
];

function addDaysToIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + Math.round(days));
  return `${String(dt.getUTCDate()).padStart(2, '0')}/${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function fmtDays(days: number): string {
  return `${Math.round(days)} ${Math.round(days) === 1 ? 'dia' : 'dias'}`;
}

function fmtWeeks(days: number): string {
  const w = days / 7;
  return `${w.toFixed(1).replace('.', ',')} sem.`;
}

export function PassThroughTab({
  filters,
  meta,
  isDark,
  refreshTick,
  onUpdateFilters,
  onNavigateBrazil,
  onNavigateRegion,
  onNavigateState,
  embedded = false,
}: PassThroughTabProps) {
  const { fmt, fmtSubunitDelta, unitLabel } = useBrazilCurrency();
  const { tx } = useI18n();
  const [windowWeeks, setWindowWeeks] = useState<52 | 104>(104);
  const [data, setData] = useState<PassThroughResponse | null>(null);
  const [loading, setLoading] = useState(true);

  // Interactive shock stopwatch state (defaults to Brent -10% as asked!)
  const [simFactor, setSimFactor] = useState<PassThroughFactorKey>('brent_usd');
  const [simShockPct, setSimShockPct] = useState<number>(-10);
  const [simChartUnit, setSimChartUnit] = useState<'share' | 'delta'>('share');

  // Asymmetry section factor selector
  const [asymFactor, setAsymFactor] = useState<PassThroughFactorKey>('brent_usd');

  // Locality speed ranking controls
  const [speedScope, setSpeedScope] = useState<'regions' | 'states'>('regions');
  const [speedSort, setSpeedSort] = useState<'fastest' | 'slowest' | 'asymmetry'>('fastest');

  // Historical episodes filter
  const [episodeFilter, setEpisodeFilter] = useState<'all' | 'brent_usd' | 'usd_brl' | 'alta' | 'queda'>('all');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getPassThrough(filters, windowWeeks)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => console.error('Erro ao calcular tempo de repasse:', err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filters.product, filters.regionId, filters.stateId, windowWeeks, refreshTick]);

  const handleScopeSelect = (val: string) => {
    if (val === 'BR') onNavigateBrazil();
    else if (val.startsWith('REG:')) onNavigateRegion(Number(val.slice(4)));
    else if (val.startsWith('UF:')) {
      const stateId = Number(val.slice(3));
      const st = meta?.states.find((s) => s.id === stateId);
      onNavigateState(stateId, st?.regionId);
    }
  };

  const handleFocusLocality = (loc: LocalityPassThroughSpeed) => {
    if (loc.level === 'region') onNavigateRegion(loc.id);
    else if (loc.level === 'state') {
      const st = meta?.states.find((s) => s.id === loc.id);
      onNavigateState(loc.id, st?.regionId);
    } else {
      onNavigateBrazil();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const currentScopeValue = filters.stateId
    ? `UF:${filters.stateId}`
    : filters.regionId
      ? `REG:${filters.regionId}`
      : 'BR';

  // Active simulated factor + direction curve
  const activeSimFactor = data?.factors[simFactor] ?? null;
  const isDrop = simShockPct < 0;
  const activeSimCurve = activeSimFactor ? (isDrop ? activeSimFactor.drop : activeSimFactor.rise) : null;

  // Simulated price numbers
  const simSummary = useMemo(() => {
    if (!data || !activeSimCurve) return null;
    const totalPctImpact = simShockPct * activeSimCurve.totalElasticity;
    const totalPriceDelta = data.currentPrice * (totalPctImpact / 100);
    const finalPrice = data.currentPrice + totalPriceDelta;

    const refDate = data.referenceDate || new Date().toISOString().slice(0, 10);

    // Macro target preview
    let macroBefore = '';
    let macroAfter = '';
    if (simFactor === 'brent_usd' && data.macro.brentUsd) {
      const after = data.macro.brentUsd * (1 + simShockPct / 100);
      macroBefore = `US$ ${data.macro.brentUsd.toFixed(1).replace('.', ',')}`;
      macroAfter = `US$ ${after.toFixed(1).replace('.', ',')}`;
    } else if (simFactor === 'usd_brl' && data.macro.usdBrl) {
      const after = data.macro.usdBrl * (1 + simShockPct / 100);
      macroBefore = `R$ ${data.macro.usdBrl.toFixed(2).replace('.', ',')}`;
      macroAfter = `R$ ${after.toFixed(2).replace('.', ',')}`;
    } else if (simFactor === 'brent_brl' && data.macro.brentBrlLiter) {
      const after = data.macro.brentBrlLiter * (1 + simShockPct / 100);
      macroBefore = `R$ ${data.macro.brentBrlLiter.toFixed(2).replace('.', ',')}/L`;
      macroAfter = `R$ ${after.toFixed(2).replace('.', ',')}/L`;
    }

    const rows = activeSimCurve.curve.map((pt) => {
      const margPct = simShockPct * pt.marginalBeta;
      const cumPct = simShockPct * pt.cumulativeBeta;
      const margDelta = data.currentPrice * (margPct / 100);
      const cumDelta = data.currentPrice * (cumPct / 100);
      return {
        ...pt,
        dateEstimate: addDaysToIso(refDate, pt.dayEnd),
        margPct: Math.round(margPct * 100) / 100,
        cumPct: Math.round(cumPct * 100) / 100,
        absCumPct: Math.abs(Math.round(cumPct * 100) / 100),
        absMargPct: Math.abs(Math.round(margPct * 100) / 100),
        margDelta,
        cumDelta,
        isPeak: pt.lagWeeks === activeSimCurve.peakWeek,
      };
    });

    const milestones = [
      {
        step: 1,
        tag: 'Dia 0',
        date: addDaysToIso(refDate, 0),
        title: 'Choque no Mercado',
        subtitle: `${activeSimFactor?.shortLabel ?? ''} ${simShockPct > 0 ? '+' : ''}${simShockPct}%`,
        delta: 0,
        price: data.currentPrice,
        sharePct: 0,
      },
      {
        step: 2,
        tag: `~${activeSimCurve.t25Days} dias`,
        date: addDaysToIso(refDate, activeSimCurve.t25Days),
        title: '1º Sinal na Bomba',
        subtitle: '25% do repasse sentido',
        delta: totalPriceDelta * 0.25,
        price: data.currentPrice + totalPriceDelta * 0.25,
        sharePct: 25,
      },
      {
        step: 3,
        tag: `~${activeSimCurve.t50Days} dias`,
        date: addDaysToIso(refDate, activeSimCurve.t50Days),
        title: 'Meia-Vida do Efeito',
        subtitle: '50% já refletido no preço',
        delta: totalPriceDelta * 0.5,
        price: data.currentPrice + totalPriceDelta * 0.5,
        sharePct: 50,
      },
      {
        step: 4,
        tag: `~${activeSimCurve.t80Days} dias`,
        date: addDaysToIso(refDate, activeSimCurve.t80Days),
        title: 'Efeito Consolidado',
        subtitle: '80%+ absorvido pelo mercado',
        delta: totalPriceDelta * 0.85,
        price: data.currentPrice + totalPriceDelta * 0.85,
        sharePct: 85,
      },
    ];

    return {
      totalPctImpact,
      totalPriceDelta,
      finalPrice,
      macroBefore,
      macroAfter,
      rows,
      milestones,
    };
  }, [data, activeSimCurve, activeSimFactor, simFactor, simShockPct]);

  // Asymmetry comparison chart series (Day 0 to Day 49)
  const asymChartData = useMemo(() => {
    if (!data) return [];
    const f = data.factors[asymFactor];
    if (!f) return [];
    const points: {
      day: number;
      label: string;
      riseShare: number;
      dropShare: number;
      riseBeta10: number;
      dropBeta10: number;
    }[] = [
      { day: 0, label: 'Dia 0', riseShare: 0, dropShare: 0, riseBeta10: 0, dropBeta10: 0 },
    ];
    for (let k = 0; k < f.rise.curve.length; k++) {
      const r = f.rise.curve[k];
      const d = f.drop.curve[k];
      points.push({
        day: r.dayEnd,
        label: `${r.dayEnd}d`,
        riseShare: r.cumulativeSharePct,
        dropShare: d.cumulativeSharePct,
        riseBeta10: Math.round(r.cumulativeBeta * 1000) / 100, // % response to 10% shock
        dropBeta10: Math.round(d.cumulativeBeta * 1000) / 100,
      });
    }
    return points;
  }, [data, asymFactor]);

  // Regional / state sorted speed comparison
  const sortedLocalities = useMemo(() => {
    if (!data) return [];
    const list = speedScope === 'regions' ? [...data.regionalSpeeds] : [...data.stateSpeeds];
    if (speedSort === 'fastest') {
      list.sort((a, b) => a.brentOverallMeanDays - b.brentOverallMeanDays);
    } else if (speedSort === 'slowest') {
      list.sort((a, b) => b.brentOverallMeanDays - a.brentOverallMeanDays);
    } else {
      list.sort((a, b) => b.asymmetryRatio - a.asymmetryRatio);
    }
    return list;
  }, [data, speedScope, speedSort]);

  const filteredEpisodes = useMemo(() => {
    if (!data) return [];
    return data.episodes.filter((ep) => {
      if (episodeFilter === 'all') return true;
      if (episodeFilter === 'brent_usd' || episodeFilter === 'usd_brl') return ep.factor === episodeFilter;
      return ep.direction === episodeFilter;
    });
  }, [data, episodeFilter]);

  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const tickFill = isDark ? '#94A3B8' : '#64748B';
  const brentFactor = data?.factors.brent_usd ?? null;
  const usdFactor = data?.factors.usd_brl ?? null;
  const activeAsymFactor = data?.factors[asymFactor] ?? null;

  return (
    <div className="space-y-5">
      {/* 1. Context Control Bar (compact header when embedded in KPIs & Previsão) */}
      {embedded ? (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
              <Clock className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                {tx(
                  'Tempo de Repasse de Mercado (Brent & Dólar → Bomba)',
                  'Tiempo de Traslado de Mercado (Brent y Dólar → Surtidor)',
                  'Market Pass-Through Lag (Brent & FX → Pump)'
                )}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {data
                  ? `${formatProductLabel(filters.product)} · ${data.scope.name} · ${data.sampleWeeks} ${tx('semanas analisadas', 'semanas analizadas', 'weeks analyzed')}`
                  : tx('Calculando velocidade de transmissão...', 'Calculando velocidad de traslado...', 'Computing pass-through speed...')}
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs dark:bg-slate-800/90">
            {([104, 52] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWindowWeeks(w)}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  windowWeeks === w
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {w === 104
                  ? tx('Base 24m (Completa)', 'Base 24m (Completa)', 'Full 24m Base')
                  : tx('Últimos 12m', 'Últimos 12m', 'Last 12m')}
              </button>
            ))}
          </div>
        </section>
      ) : (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Product Toggle */}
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

          {/* Scope Selector */}
          <div className="relative flex items-center">
            <MapPin className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            <select
              aria-label="Recorte geográfico do tempo de repasse"
              value={currentScopeValue}
              onChange={(e) => handleScopeSelect(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-slate-50/70 pl-8 pr-7 text-xs font-semibold text-slate-800 focus:border-amber-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
            >
              <option value="BR">{tx('Brasil (Nacional)', 'Brasil (Nacional)', 'Brazil (National)')}</option>
              {meta && meta.regions.length > 0 && (
                <optgroup label={tx('Grandes Regiões', 'Grandes Regiones', 'Regions')}>
                  {meta.regions.map((r) => (
                    <option key={r.id} value={`REG:${r.id}`}>
                      {tx('Região', 'Región', 'Region')} {r.nome}
                    </option>
                  ))}
                </optgroup>
              )}
              {meta && meta.states.length > 0 && (
                <optgroup label={tx('Estados (UF)', 'Estados (UF)', 'States (UF)')}>
                  {meta.states.map((s) => (
                    <option key={s.id} value={`UF:${s.id}`}>
                      {s.nome} ({s.sigla})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {/* Historical Window */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs dark:bg-slate-800/90">
            {([104, 52] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWindowWeeks(w)}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  windowWeeks === w
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {w === 104
                  ? tx('Base 24m (Completa)', 'Base 24m (Completa)', 'Full 24m Base')
                  : tx('Últimos 12m', 'Últimos 12m', 'Last 12m')}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <Clock className="h-3.5 w-3.5 text-amber-500" />
          {data ? (
            <span className="tabular-nums">
              {formatProductLabel(filters.product)} · <strong className="text-slate-700 dark:text-slate-200">{data.scope.name}</strong> ·{' '}
              {data.sampleWeeks} {tx('semanas analisadas', 'semanas analizadas', 'weeks analyzed')}
            </span>
          ) : (
            <span>{tx('Calculando velocidade de transmissão...', 'Calculando velocidad de traslado...', 'Computing pass-through speed...')}</span>
          )}
        </div>
      </section>
      )}

      {/* 2. Top 4 Executive Timing KPI Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {/* KPI 1: Brent Rise Time */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {tx('Se o Brent Sobe (↑)', 'Si el Brent Sube (↑)', 'When Brent Rises (↑)')}
            </span>
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
              <TrendingUp className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono-num text-2xl font-bold text-rose-600 sm:text-[26px] dark:text-rose-400">
              {brentFactor ? `~${fmtDays(brentFactor.rise.meanDays)}` : '—'}
            </span>
            {brentFactor && (
              <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 tabular-nums dark:bg-rose-500/15 dark:text-rose-300">
                {fmtWeeks(brentFactor.rise.meanDays)}
              </span>
            )}
          </div>
          <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {brentFactor
              ? `1º sinal em ~${brentFactor.rise.t25Days}d · 80% na bomba em ~${brentFactor.rise.t80Days}d`
              : 'Estimando resposta de alta...'}
          </p>
        </div>

        {/* KPI 2: Brent Drop Time */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Se o Brent Cai (↓)
            </span>
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
              <TrendingDown className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono-num text-2xl font-bold text-emerald-700 sm:text-[26px] dark:text-emerald-400">
              {brentFactor ? `~${fmtDays(brentFactor.drop.meanDays)}` : '—'}
            </span>
            {brentFactor && (
              <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 tabular-nums dark:bg-emerald-500/15 dark:text-emerald-300">
                {fmtWeeks(brentFactor.drop.meanDays)}
              </span>
            )}
          </div>
          <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {brentFactor
              ? `1º alívio em ~${brentFactor.drop.t25Days}d · 80% na bomba em ~${brentFactor.drop.t80Days}d`
              : 'Estimando resposta de queda...'}
          </p>
        </div>

        {/* KPI 3: USD Shock Time */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Choque no Dólar (US$)
            </span>
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400">
              <Gauge className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono-num text-2xl font-bold text-slate-900 sm:text-[26px] dark:text-white">
              {usdFactor ? `~${fmtDays(usdFactor.rise.meanDays)}` : '—'}
            </span>
            {usdFactor && (
              <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 tabular-nums dark:bg-sky-500/15 dark:text-sky-300">
                na alta ↑
              </span>
            )}
          </div>
          <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {usdFactor
              ? `Queda do dólar: ~${usdFactor.drop.meanDays}d · Média geral: ~${usdFactor.overall.meanDays}d`
              : 'Isolando impacto cambial...'}
          </p>
        </div>

        {/* KPI 4: Rockets & Feathers Asymmetry */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Assimetria Alta × Queda
            </span>
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
              <Flame className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono-num text-2xl font-bold text-amber-600 sm:text-[26px] dark:text-amber-400">
              {brentFactor ? `${brentFactor.asymmetryRatio.toFixed(1).replace('.', ',')}×` : '—'}
            </span>
            {brentFactor && (
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                  brentFactor.asymmetryStatus === 'rockets_feathers'
                    ? 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {brentFactor.asymmetryStatus === 'rockets_feathers'
                  ? 'Foguete e Pena'
                  : brentFactor.asymmetryLabel}
              </span>
            )}
          </div>
          <p className="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {brentFactor
              ? brentFactor.asymmetryDiffDays > 0
                ? `Quedas demoram +${brentFactor.asymmetryDiffDays} dias a mais que altas`
                : brentFactor.asymmetryDiffDays < 0
                  ? `Quedas chegam ${Math.abs(brentFactor.asymmetryDiffDays)} dias mais rápido`
                  : 'Tempo parecido para subir e para cair'
              : 'Comparando velocidades...'}
          </p>
        </div>
      </div>

      {/* 3. CROWN JEWEL: Interactive Shock Stopwatch Simulator */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
              <Timer className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                Cronômetro de Repasse: Se mudar hoje, quando chega no preço?
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Simule uma queda ou alta no Brent ou no Dólar e veja a linha do tempo estimada semana a semana para{' '}
                <strong className="text-slate-700 dark:text-slate-200">{data?.scope.name ?? 'Brasil'}</strong>
              </p>
            </div>
          </div>

          {/* Quick Scenario Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_SCENARIOS.map((sc) => {
              const active = simFactor === sc.factor && simShockPct === sc.shockPct;
              const scDrop = sc.shockPct < 0;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => {
                    setSimFactor(sc.factor);
                    setSimShockPct(sc.shockPct);
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? scDrop
                        ? 'border-emerald-500 bg-emerald-600 text-white shadow-2xs'
                        : 'border-rose-500 bg-rose-600 text-white shadow-2xs'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {scDrop ? (
                    <ArrowDownRight className="h-3 w-3" />
                  ) : (
                    <ArrowUpRight className="h-3 w-3" />
                  )}
                  {sc.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Controls Bar: Factor + Intensity Slider */}
        <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900/50">
          <div className="flex flex-col justify-center gap-1.5 lg:col-span-5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Variável que mudou
            </span>
            <div className="inline-flex rounded-xl bg-white p-1 ring-1 ring-slate-200/90 dark:bg-slate-800 dark:ring-slate-700">
              {(
                [
                  { key: 'brent_usd', label: 'Brent (US$)' },
                  { key: 'usd_brl', label: 'Dólar (R$)' },
                  { key: 'brent_brl', label: 'Brent × Dólar' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setSimFactor(opt.key)}
                  className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    simFactor === opt.key
                      ? 'bg-slate-900 text-white shadow-2xs dark:bg-emerald-500 dark:text-slate-950'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-center gap-1.5 lg:col-span-4">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Variação simulada
              </span>
              <span
                className={`font-mono-num rounded-md px-2 py-0.5 font-bold ${
                  isDrop
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                    : 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                }`}
              >
                {simShockPct > 0 ? `+${simShockPct}%` : `${simShockPct}%`}
                {simSummary?.macroBefore && simSummary?.macroAfter
                  ? ` (${simSummary.macroBefore} → ${simSummary.macroAfter})`
                  : ''}
              </span>
            </div>
            <input
              type="range"
              aria-label="Intensidade da variação simulada em percentual"
              min={-25}
              max={25}
              step={1}
              value={simShockPct}
              onChange={(e) => {
                const v = Number(e.target.value);
                setSimShockPct(v === 0 ? (simShockPct > 0 ? -1 : 1) : v);
              }}
              className="h-2 w-full cursor-pointer accent-amber-500"
            />
            <div className="flex justify-between text-[10px] font-medium text-slate-400 tabular-nums">
              <span>-25% (queda forte)</span>
              <span>0%</span>
              <span>+25% (alta forte)</span>
            </div>
          </div>

          {/* Direct Result Callout */}
          <div className="flex flex-col justify-center rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 lg:col-span-3 dark:border-slate-700/80 dark:bg-slate-800/80">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Resultado Estimado na Bomba
            </span>
            {simSummary && activeSimCurve ? (
              <>
                <div className="mt-1 flex items-baseline gap-2">
                  <span
                    className={`font-mono-num text-lg font-extrabold ${
                      isDrop ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {fmtSubunitDelta(simSummary.totalPriceDelta)}
                  </span>
                  <span className="font-mono-num text-xs font-bold text-slate-500 dark:text-slate-300">
                    ({formatVariation(simSummary.totalPctImpact)})
                  </span>
                </div>
                <span className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  Média <strong className="text-slate-800 dark:text-slate-100">~{fmtDays(activeSimCurve.meanDays)}</strong> · Preço:{' '}
                  {fmt(data!.currentPrice)} → <strong>{fmt(simSummary.finalPrice)}</strong>
                </span>
              </>
            ) : (
              <span className="mt-1 text-xs text-slate-400">Calculando...</span>
            )}
          </div>
        </div>

        {/* Visual Horizontal Milestone Relay Timeline */}
        {simSummary && (
          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                <CalendarClock className="h-3.5 w-3.5 text-amber-500" />
                Linha do Tempo de Transmissão (a partir de {formatDateBr(data?.referenceDate ?? null)})
              </span>
              {activeSimCurve && (
                <span className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  Pico de chegada: <strong className="text-slate-800 dark:text-slate-100">{activeSimCurve.peakWindowLabel}</strong>
                </span>
              )}
            </div>

            <div className="relative grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {/* Connector line on large screens */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute left-8 right-8 top-6 hidden h-0.5 lg:block ${
                  isDrop
                    ? 'bg-gradient-to-r from-slate-200 via-emerald-300 to-emerald-500 dark:from-slate-700 dark:via-emerald-700 dark:to-emerald-400'
                    : 'bg-gradient-to-r from-slate-200 via-rose-300 to-rose-500 dark:from-slate-700 dark:via-rose-700 dark:to-rose-400'
                }`}
              />
              {simSummary.milestones.map((m, idx) => (
                <div
                  key={m.step}
                  className={`relative rounded-xl border p-3 transition ${
                    idx === 3
                      ? isDrop
                        ? 'border-emerald-300/90 bg-emerald-50/60 dark:border-emerald-500/35 dark:bg-emerald-500/10'
                        : 'border-rose-300/90 bg-rose-50/60 dark:border-rose-500/35 dark:bg-rose-500/10'
                      : 'border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-extrabold tabular-nums ${
                        idx === 0
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                          : isDrop
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                      }`}
                    >
                      {m.tag}
                    </span>
                    <span className="font-mono-num text-[11px] font-semibold text-slate-400">
                      prev. {m.date}
                    </span>
                  </div>

                  <div className="mt-2 text-xs font-bold text-slate-900 dark:text-white">{m.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{m.subtitle}</div>

                  <div className="mt-2 flex items-baseline justify-between border-t border-slate-100 pt-2 text-[11px] tabular-nums dark:border-slate-800">
                    <span className="font-mono-num font-bold text-slate-800 dark:text-slate-100">
                      {fmt(m.price)}
                    </span>
                    {idx > 0 ? (
                      <span
                        className={`font-mono-num font-bold ${
                          isDrop ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {fmtSubunitDelta(m.delta)}
                      </span>
                    ) : (
                      <span className="text-slate-400">Base atual</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Week-by-Week Transmission Composed Chart */}
        <div className="mt-5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Curva de Chegada Semana a Semana (0 a 49 dias)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Barras mostram a parcela que chega <strong>em cada semana</strong>; a linha mostra o <strong>efeito acumulado</strong> até estabilizar
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setSimChartUnit('share')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  simChartUnit === 'share'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                % do Repasse Total
              </button>
              <button
                type="button"
                onClick={() => setSimChartUnit('delta')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  simChartUnit === 'delta'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                Impacto na Bomba (%)
              </button>
            </div>
          </div>

          <div className="h-[290px] w-full">
            {loading || !simSummary ? (
              <div className="flex h-full items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-400 dark:bg-slate-900/40">
                Calculando curva de impulso-resposta...
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={simSummary.rows} margin={{ top: 12, right: 18, left: 0, bottom: 4 }}>
                  <defs>
                    <linearGradient id="ptCumGradDrop" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="ptCumGradRise" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#F43F5E" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#F43F5E" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="windowLabel"
                    tick={{ fontSize: 11, fill: tickFill, fontWeight: 600 }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: tickFill }}
                    axisLine={false}
                    tickLine={false}
                    domain={simChartUnit === 'share' ? [0, 105] : ['auto', 'auto']}
                    tickFormatter={(v: number) =>
                      simChartUnit === 'share'
                        ? `${Math.round(v)}%`
                        : `${v > 0 ? '+' : ''}${v.toFixed(1).replace('.', ',')}%`
                    }
                    width={48}
                  />
                  {simChartUnit === 'share' && (
                    <>
                      <ReferenceLine
                        y={50}
                        stroke={isDark ? '#64748B' : '#94A3B8'}
                        strokeDasharray="4 4"
                        label={{
                          value: '50% (Meia-vida)',
                          position: 'insideTopRight',
                          fill: tickFill,
                          fontSize: 10,
                        }}
                      />
                      <ReferenceLine
                        y={80}
                        stroke={isDark ? '#64748B' : '#94A3B8'}
                        strokeDasharray="4 4"
                        label={{
                          value: '80% (Consolidado)',
                          position: 'insideTopRight',
                          fill: tickFill,
                          fontSize: 10,
                        }}
                      />
                    </>
                  )}
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0].payload as (typeof simSummary.rows)[number];
                      return (
                        <div className="rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95">
                          <div className="flex items-center justify-between gap-4 font-bold text-slate-900 dark:text-white">
                            <span>
                              {row.weekLabel} ({row.windowLabel})
                            </span>
                            <span className="font-mono-num text-[11px] font-medium text-slate-400">
                              até {row.dateEstimate}
                            </span>
                          </div>
                          {row.isPeak && (
                            <div className="mt-1 inline-flex rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                              Semana de pico do repasse
                            </div>
                          )}
                          <div className="mt-2 space-y-1 tabular-nums">
                            <div className="flex justify-between gap-4">
                              <span className="text-slate-500 dark:text-slate-400">Chega nesta semana:</span>
                              <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                                {row.marginalSharePct.toFixed(1).replace('.', ',')}% ({fmtSubunitDelta(row.margDelta)})
                              </span>
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="text-slate-500 dark:text-slate-400">Acumulado até aqui:</span>
                              <span
                                className={`font-mono-num font-bold ${
                                  isDrop
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {row.cumulativeSharePct.toFixed(1).replace('.', ',')}% ({fmtSubunitDelta(row.cumDelta)})
                              </span>
                            </div>
                            <div className="flex justify-between gap-4 border-t border-slate-100 pt-1 dark:border-slate-800">
                              <span className="text-slate-500 dark:text-slate-400">Variação na bomba:</span>
                              <span className="font-mono-num font-semibold text-slate-700 dark:text-slate-200">
                                {formatVariation(row.cumPct)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey={simChartUnit === 'share' ? 'cumulativeSharePct' : 'absCumPct'}
                    fill={isDrop ? 'url(#ptCumGradDrop)' : 'url(#ptCumGradRise)'}
                    stroke={isDrop ? '#10B981' : '#F43F5E'}
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: isDrop ? '#10B981' : '#F43F5E', strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
                  />
                  <Bar
                    dataKey={simChartUnit === 'share' ? 'marginalSharePct' : 'absMargPct'}
                    barSize={32}
                    radius={[6, 6, 0, 0]}
                  >
                    {simSummary.rows.map((entry) => (
                      <Cell
                        key={entry.weekLabel}
                        fill={
                          entry.isPeak
                            ? isDrop
                              ? '#059669'
                              : '#E11D48'
                            : isDrop
                              ? isDark
                                ? 'rgba(16, 185, 129, 0.42)'
                                : 'rgba(16, 185, 129, 0.35)'
                              : isDark
                                ? 'rgba(244, 63, 94, 0.42)'
                                : 'rgba(244, 63, 94, 0.35)'
                        }
                      />
                    ))}
                  </Bar>
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </section>

      {/* 4. Asymmetric Comparison ("Foguete na Alta, Pena na Queda") */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
              <Scale className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                Alta (↑) vs Queda (↓): Efeito &ldquo;Foguete e Pena&rdquo;
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Compare quão rápido o mercado repassa uma <strong>subida</strong> versus quanto segura uma <strong>queda</strong> ({data?.scope.name ?? 'Brasil'})
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
            {(
              [
                { key: 'brent_usd', label: 'Brent (US$)' },
                { key: 'usd_brl', label: 'Dólar (R$)' },
                { key: 'brent_brl', label: 'Brent em R$/L' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setAsymFactor(opt.key)}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  asymFactor === opt.key
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Dual-Curve Area Chart */}
          <div className="xl:col-span-7">
            <div className="mb-2 flex flex-wrap items-center gap-4 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                Quando SOBE (Alta ↑)
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                Quando CAI (Queda ↓)
              </span>
            </div>
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={asymChartData} margin={{ top: 10, right: 14, left: 0, bottom: 4 }}>
                  <defs>
                    <linearGradient id="asymRiseFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#F43F5E" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#F43F5E" stopOpacity={0.01} />
                    </linearGradient>
                    <linearGradient id="asymDropFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: tickFill, fontWeight: 600 }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: tickFill }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => `${v}%`}
                    width={42}
                  />
                  <ReferenceLine y={50} stroke={isDark ? '#475569' : '#CBD5E1'} strokeDasharray="4 4" />
                  <ReferenceLine y={80} stroke={isDark ? '#475569' : '#CBD5E1'} strokeDasharray="4 4" />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0].payload as (typeof asymChartData)[number];
                      return (
                        <div className="rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900/95">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {pt.day === 0 ? 'Dia 0 (Início do choque)' : `Após ${pt.day} dias`}
                          </div>
                          <div className="mt-1.5 space-y-1 tabular-nums">
                            <div className="flex justify-between gap-4 text-rose-600 dark:text-rose-400">
                              <span>Repasse de Alta (↑):</span>
                              <strong className="font-mono-num">{pt.riseShare.toFixed(1).replace('.', ',')}%</strong>
                            </div>
                            <div className="flex justify-between gap-4 text-emerald-600 dark:text-emerald-400">
                              <span>Repasse de Queda (↓):</span>
                              <strong className="font-mono-num">{pt.dropShare.toFixed(1).replace('.', ',')}%</strong>
                            </div>
                            {pt.day > 0 && (
                              <div className="border-t border-slate-100 pt-1 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                                Diferença de avanço:{' '}
                                <strong className="text-slate-700 dark:text-slate-200">
                                  {(pt.riseShare - pt.dropShare >= 0 ? '+' : '') +
                                    (pt.riseShare - pt.dropShare).toFixed(1).replace('.', ',')}{' '}
                                  p.p.
                                </strong>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="riseShare"
                    stroke="#F43F5E"
                    strokeWidth={2.5}
                    fill="url(#asymRiseFill)"
                    dot={{ r: 3, fill: '#F43F5E', strokeWidth: 0 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="dropShare"
                    stroke="#10B981"
                    strokeWidth={2.5}
                    fill="url(#asymDropFill)"
                    dot={{ r: 3, fill: '#10B981', strokeWidth: 0 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Side-by-Side Metrics Comparison */}
          <div className="flex flex-col justify-between gap-3 xl:col-span-5">
            {activeAsymFactor && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  {/* Rise Card */}
                  <div className="rounded-xl border border-rose-200/80 bg-rose-50/50 p-3.5 dark:border-rose-500/25 dark:bg-rose-500/10">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                      <ArrowUpRight className="h-3.5 w-3.5" />
                      Na Alta (↑)
                    </div>
                    <div className="mt-1.5 font-mono-num text-2xl font-extrabold text-rose-700 dark:text-rose-300">
                      ~{fmtDays(activeAsymFactor.rise.meanDays)}
                    </div>
                    <div className="mt-2 space-y-1 text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
                      <div className="flex justify-between">
                        <span>1º sinal (25%):</span>
                        <strong>{activeAsymFactor.rise.t25Days}d</strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Meia-vida (50%):</span>
                        <strong>{activeAsymFactor.rise.t50Days}d</strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Consolidado (80%):</span>
                        <strong>{activeAsymFactor.rise.t80Days}d</strong>
                      </div>
                      <div className="flex justify-between border-t border-rose-200/60 pt-1 dark:border-rose-500/20">
                        <span>Pico semanal:</span>
                        <strong>{activeAsymFactor.rise.peakWindowLabel}</strong>
                      </div>
                    </div>
                  </div>

                  {/* Drop Card */}
                  <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3.5 dark:border-emerald-500/25 dark:bg-emerald-500/10">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                      <ArrowDownRight className="h-3.5 w-3.5" />
                      Na Queda (↓)
                    </div>
                    <div className="mt-1.5 font-mono-num text-2xl font-extrabold text-emerald-700 dark:text-emerald-300">
                      ~{fmtDays(activeAsymFactor.drop.meanDays)}
                    </div>
                    <div className="mt-2 space-y-1 text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
                      <div className="flex justify-between">
                        <span>1º sinal (25%):</span>
                        <strong>{activeAsymFactor.drop.t25Days}d</strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Meia-vida (50%):</span>
                        <strong>{activeAsymFactor.drop.t50Days}d</strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Consolidado (80%):</span>
                        <strong>{activeAsymFactor.drop.t80Days}d</strong>
                      </div>
                      <div className="flex justify-between border-t border-emerald-200/60 pt-1 dark:border-emerald-500/20">
                        <span>Pico semanal:</span>
                        <strong>{activeAsymFactor.drop.peakWindowLabel}</strong>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Plain-Portuguese Verdict Box */}
                <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                  <div className="mb-1 flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                    <Activity className="h-3.5 w-3.5 text-amber-500" />
                    Leitura prática · {activeAsymFactor.shortLabel}
                  </div>
                  {activeAsymFactor.asymmetryStatus === 'rockets_feathers' ? (
                    <p>
                      Em <strong>{data?.scope.name}</strong>, o mercado apresenta forte comportamento{' '}
                      <strong className="text-amber-700 dark:text-amber-400">&ldquo;Foguete na Alta, Pena na Queda&rdquo;</strong>:
                      uma alta chega em média em <strong>{fmtDays(activeAsymFactor.rise.meanDays)}</strong>, enquanto uma queda
                      leva <strong>{fmtDays(activeAsymFactor.drop.meanDays)}</strong> ({activeAsymFactor.asymmetryRatio.toFixed(1).replace('.', ',')}×
                      mais lento, ou <strong>+{activeAsymFactor.asymmetryDiffDays} dias extras</strong> de espera para sentir alívio na bomba).
                    </p>
                  ) : activeAsymFactor.asymmetryStatus === 'faster_drop' ? (
                    <p>
                      Neste recorte, quedas chegam ligeiramente mais rápido (<strong>{fmtDays(activeAsymFactor.drop.meanDays)}</strong>) do que
                      altas (<strong>{fmtDays(activeAsymFactor.rise.meanDays)}</strong>).
                    </p>
                  ) : (
                    <p>
                      Neste recorte, o tempo médio de repasse é equilibrado entre altas (<strong>{fmtDays(activeAsymFactor.rise.meanDays)}</strong>) e
                      quedas (<strong>{fmtDays(activeAsymFactor.drop.meanDays)}</strong>).
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* 5. Regional & State Speed Comparison + Real Historical Episodes */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left: Regional / State Speed Ranking */}
        <section className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 xl:col-span-7 dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Onde o mercado sente mais rápido? (Dias até o repasse)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tempo médio de resposta ao Brent em <strong>Alta (↑)</strong> vs <strong>Queda (↓)</strong> — clique para focar
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setSpeedScope('regions')}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    speedScope === 'regions'
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  5 Regiões
                </button>
                <button
                  type="button"
                  onClick={() => setSpeedScope('states')}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    speedScope === 'states'
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  27 Estados
                </button>
              </div>

              <select
                aria-label="Ordenar localidades por velocidade"
                value={speedSort}
                onChange={(e) => setSpeedSort(e.target.value as typeof speedSort)}
                className="h-7 rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-slate-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="fastest">Mais rápidos primeiro</option>
                <option value="slowest">Mais lentos primeiro</option>
                <option value="asymmetry">Maior assimetria (Foguete/Pena)</option>
              </select>
            </div>
          </div>

          {/* Horizontal Bar Chart for Regions (or Top 10 States) */}
          {sortedLocalities.length > 0 && (
            <div className={speedScope === 'regions' ? 'h-[225px] w-full' : 'h-[265px] w-full'}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  layout="vertical"
                  data={speedScope === 'regions' ? sortedLocalities : sortedLocalities.slice(0, 10)}
                  margin={{ top: 4, right: 20, left: 6, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 10, fill: tickFill }}
                    tickFormatter={(v: number) => `${v}d`}
                    domain={[0, 'dataMax + 4']}
                  />
                  <YAxis
                    type="category"
                    dataKey={speedScope === 'regions' ? 'nome' : 'sigla'}
                    tick={{ fontSize: 11, fill: tickFill, fontWeight: 600 }}
                    width={speedScope === 'regions' ? 92 : 36}
                    axisLine={false}
                    tickLine={false}
                  />
                  {data?.brazilBenchmark && (
                    <ReferenceLine
                      x={data.brazilBenchmark.brentOverallMeanDays}
                      stroke="#F59E0B"
                      strokeDasharray="4 4"
                      label={{
                        value: `BR (${data.brazilBenchmark.brentOverallMeanDays}d)`,
                        position: 'top',
                        fill: '#D97706',
                        fontSize: 10,
                      }}
                    />
                  )}
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const loc = payload[0].payload as LocalityPassThroughSpeed;
                      return (
                        <div className="rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900/95">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {loc.nome} ({loc.sigla})
                          </div>
                          <div className="mt-1.5 space-y-1 tabular-nums">
                            <div className="flex justify-between gap-4">
                              <span className="text-slate-500">Média geral Brent:</span>
                              <strong>~{fmtDays(loc.brentOverallMeanDays)}</strong>
                            </div>
                            <div className="flex justify-between gap-4 text-rose-600 dark:text-rose-400">
                              <span>Quando sobe (↑):</span>
                              <strong>~{fmtDays(loc.brentRiseMeanDays)}</strong>
                            </div>
                            <div className="flex justify-between gap-4 text-emerald-600 dark:text-emerald-400">
                              <span>Quando cai (↓):</span>
                              <strong>~{fmtDays(loc.brentDropMeanDays)}</strong>
                            </div>
                            <div className="flex justify-between gap-4 text-sky-600 dark:text-sky-400">
                              <span>Choque no Dólar:</span>
                              <strong>~{fmtDays(loc.usdOverallMeanDays)}</strong>
                            </div>
                            <div className="border-t border-slate-100 pt-1 text-[11px] text-slate-500 dark:border-slate-800">
                              80% do efeito em ~{loc.brentT80Days} dias · Preço atual {fmt(loc.currentPrice)}
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="brentRiseMeanDays"
                    name="Alta (↑)"
                    fill="#F43F5E"
                    radius={[0, 4, 4, 0]}
                    barSize={speedScope === 'regions' ? 12 : 8}
                  />
                  <Bar
                    dataKey="brentDropMeanDays"
                    name="Queda (↓)"
                    fill="#10B981"
                    radius={[0, 4, 4, 0]}
                    barSize={speedScope === 'regions' ? 12 : 8}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Compact Interactive Locality Table */}
          <div className="thin-scroll mt-3 max-h-[245px] overflow-y-auto rounded-xl border border-slate-100 dark:border-slate-800">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                <tr>
                  <th className="px-2.5 py-2">Localidade</th>
                  <th className="px-2 py-2 text-right">Média</th>
                  <th className="px-2 py-2 text-right">Alta ↑</th>
                  <th className="px-2 py-2 text-right">Queda ↓</th>
                  <th className="px-2 py-2 text-right">Dólar</th>
                  <th className="px-2.5 py-2 text-right">Ritmo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {sortedLocalities.map((loc) => (
                  <tr
                    key={loc.key}
                    onClick={() => handleFocusLocality(loc)}
                    title="Clique para abrir o cronômetro detalhado desta localidade"
                    className="cursor-pointer transition hover:bg-amber-50/50 dark:hover:bg-slate-800/60"
                  >
                    <td className="px-2.5 py-2">
                      <span className="font-semibold text-slate-900 dark:text-white">{loc.nome}</span>{' '}
                      <span className="text-[10px] text-slate-400">({loc.sigla})</span>
                    </td>
                    <td className="font-mono-num px-2 py-2 text-right font-bold text-slate-800 dark:text-slate-100">
                      {loc.brentOverallMeanDays}d
                    </td>
                    <td className="font-mono-num px-2 py-2 text-right font-semibold text-rose-600 dark:text-rose-400">
                      {loc.brentRiseMeanDays}d
                    </td>
                    <td className="font-mono-num px-2 py-2 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                      {loc.brentDropMeanDays}d
                    </td>
                    <td className="font-mono-num px-2 py-2 text-right text-slate-600 dark:text-slate-300">
                      {loc.usdOverallMeanDays}d
                    </td>
                    <td className="px-2.5 py-2 text-right">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          loc.speedTier === 'rapido'
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                            : loc.speedTier === 'lento'
                              ? 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {loc.speedTier === 'rapido' ? 'Rápido' : loc.speedTier === 'lento' ? 'Lento' : 'Médio'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right: Real Historical Shocks Proof (Event Study) */}
        <section className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 xl:col-span-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400">
                <History className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Prova Real: Últimos Choques na Base ANP
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Quanto tempo cada grande oscilação real levou para chegar na bomba
                </p>
              </div>
            </div>
          </div>

          {/* Filter Chips */}
          <div className="mb-3 flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'brent_usd', label: 'Brent' },
                { id: 'usd_brl', label: 'Dólar' },
                { id: 'alta', label: 'Altas ↑' },
                { id: 'queda', label: 'Quedas ↓' },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setEpisodeFilter(chip.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  episodeFilter === chip.id
                    ? 'bg-slate-900 text-white dark:bg-slate-200 dark:text-slate-900'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="thin-scroll max-h-[470px] space-y-2.5 overflow-y-auto pr-1">
            {filteredEpisodes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400 dark:border-slate-700">
                Nenhum episódio encontrado para este filtro na janela selecionada.
              </div>
            ) : (
              filteredEpisodes.map((ep) => {
                const isUp = ep.direction === 'alta';
                return (
                  <div
                    key={ep.id}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-slate-700"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            isUp
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                          }`}
                        >
                          {isUp ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                          {ep.factor === 'brent_usd' ? 'Brent' : 'Dólar'}{' '}
                          {ep.shockPct > 0 ? `+${ep.shockPct.toFixed(1).replace('.', ',')}%` : `${ep.shockPct.toFixed(1).replace('.', ',')}%`}
                        </span>
                        <span className="font-mono-num text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {ep.shockDateLabel}
                        </span>
                      </div>

                      <span
                        className={`font-mono-num text-xs font-extrabold ${
                          ep.pumpResponsePct > 0.2
                            ? 'text-rose-600 dark:text-rose-400'
                            : ep.pumpResponsePct < -0.2
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {ep.pumpResponsePct !== 0
                          ? `${ep.pumpResponsePct > 0 ? '+' : ''}${ep.pumpResponsePct.toFixed(1).replace('.', ',')}% (${fmtSubunitDelta(ep.pumpDeltaAbs)})`
                          : 'Neutro'}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
                      <span>
                        1º sinal:{' '}
                        <strong className="text-slate-900 dark:text-white">
                          {ep.firstSignalDays !== null ? `~${ep.firstSignalDays}d` : 'Amortecido'}
                        </strong>
                      </span>
                      <span>
                        Pico na bomba:{' '}
                        <strong className="text-slate-900 dark:text-white">
                          {ep.peakImpactDays !== null ? `~${ep.peakImpactDays}d` : '—'}
                        </strong>
                      </span>
                      <span className="text-slate-400">
                        {fmt(ep.startPrice)} → {fmt(ep.peakPrice)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* 6. Methodology & Reading Guide Footer */}
      {data && (
        <section className="rounded-2xl border border-slate-200/80 bg-white/80 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
          <div className="flex items-start gap-2.5">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <div className="space-y-1 leading-relaxed">
              <div className="font-bold text-slate-800 dark:text-slate-200">
                Como o tempo de repasse é calculado ({data.methodology.modelName})
              </div>
              <p>{data.methodology.note}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                <strong>Dica prática ({unitLabel}):</strong> Os prazos refletem o comportamento empírico dos últimos{' '}
                {data.sampleWeeks} dados semanais oficiais da ANP cruzados com Brent (BZ=F) e Dólar PTAX (BCB). Decisões pontuais da
                Petrobras, estoques de distribuidoras e reajustes de ICMS podem antecipar ou atrasar repasses isolados.
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
