import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Clock,
  DollarSign,
  Flame,
  Globe2,
  Info,
  Minus,
  Moon,
  Printer,
  ShieldCheck,
  Sun,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { api } from '../../lib/api';
import { FreightRiskStrategySection } from '../latam/FreightRiskStrategySection';
import type {
  ActiveFilters,
  ForecastResponse,
  LatamDashboardResponse,
  LatamOverviewResponse,
  NewsIntelligenceResponse,
} from '../../types';

// Official Nouryon Design System Palette (extracted from nouryon.com)
// Primary Brand Blue: #194780 / #12335C / #09192D | Burgundy Accent: #712631 / #A12F38
// Segment Palette: Teal (#1396A7), Polo Blue (#2B78D6), Olive (#697E44), Burgundy (#712631)
const COUNTRY_COLORS: Record<'BR' | 'MX' | 'CL' | 'AR', string> = {
  BR: '#1396A7', // Nouryon Segment Teal
  MX: '#2B78D6', // Nouryon Polo Blue
  CL: '#697E44', // Nouryon Segment Olive
  AR: '#712631', // Nouryon Signature Burgundy
};

const COUNTRY_EN_NAMES: Record<'BR' | 'MX' | 'CL' | 'AR', string> = {
  BR: 'Brazil',
  MX: 'Mexico',
  CL: 'Chile',
  AR: 'Argentina',
};

const DEFAULT_BR_FILTERS: ActiveFilters = {
  country: 'BR',
  currency: 'USD',
  tab: 'kpis',
  product: 'S10',
  period: 'last_week',
  bandeira: 'ALL',
  mapLayer: 'state',
};

function NouryonLogo({ className = 'h-8 w-auto' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 166 54.1"
      fill="currentColor"
      aria-label="Nouryon"
      className={className}
    >
      <path d="M35.6,15.6h-3.2v-3.3h6.7v20.1c0,2.1-1.7,3.8-3.8,3.8c-1,0-2-0.4-2.7-1.1l-7.9-7.9v-4.7l10.4,10.4c0.1,0.1,0.4,0.1,0.5,0s0.1-0.2,0.1-0.2L35.6,15.6L35.6,15.6z M21.5,15.6c0-0.2,0.2-0.3,0.4-0.3l0,0c0.1,0,0.2,0,0.2,0.1l10.4,10.4V21l-7.9-7.9c-1.5-1.5-3.9-1.5-5.4,0c-0.7,0.7-1.1,1.7-1.1,2.8v20h6.7v-3.3h-3.2L21.5,15.6z M60.3,27.1c0,5-4,9-9,9s-9-4-9-9s4-9,9-9l0,0C56.3,18.1,60.3,22.2,60.3,27.1z M51.3,21.4c-3.2,0-5.8,2.5-5.8,5.7s2.5,5.8,5.7,5.8s5.8-2.5,5.8-5.7c0,0,0,0,0-0.1l0,0C57,24,54.4,21.4,51.3,21.4L51.3,21.4z M129.3,27.2c0,5-4,9-9,9s-9-4-9-9s4-9,9-9S129.3,22.2,129.3,27.2z M120.3,21.4c-3.2,0-5.8,2.6-5.8,5.8s2.6,5.8,5.8,5.8c3.2,0,5.8-2.6,5.8-5.8l0,0C126.1,24,123.5,21.4,120.3,21.4L120.3,21.4z M86,25.8c0-2.9,1.1-4.1,4.4-4.1h1.5v-3.2h-1.6c-4.8,0-7.8,2-7.8,7.4v9.9c1.2,0.3,2.3,0.3,3.5,0V25.8z M67,18.5h-3.5V29c0,3.9,2.7,7.1,7.8,7.1s7.7-3.1,7.7-7V18.5h-3.5v10.9c0,1.9-1.3,3.5-4.3,3.5s-4.3-1.6-4.3-3.5L67,18.5z M148,25.3c0-3.9-2.7-7.1-7.8-7.1s-7.8,3.2-7.8,7.1v10.6c1.2,0.3,2.4,0.3,3.5,0v-11c0-1.9,1.3-3.5,4.3-3.5s4.3,1.6,4.3,3.5v10.9c1.1,0.3,2.3,0.3,3.4,0V25.3H148z M106.7,18.5l-4.9,12.4L97,18.5h-3.6l6.6,17c-0.9,2.1-1.9,3.1-4,3.1v3.2c4.2,0,6.1-2.4,7.7-6.3l6.6-16.9L106.7,18.5z" />
    </svg>
  );
}

function fmtUsd(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `$${val.toFixed(digits)}`;
}

function fmtUsdDelta(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : val < 0 ? '-' : '';
  return `${sign}$${Math.abs(val).toFixed(digits)}`;
}

function fmtPct(val: number | null | undefined, digits = 1): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `${val > 0 ? '+' : ''}${val.toFixed(digits)}%`;
}

function fmtDateEn(iso: string | null | undefined): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function fmtWeekEn(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString('en-US', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  });
}

function outlookTag(deltaPct: number | null): {
  label: string;
  tone: 'burgundy' | 'olive' | 'teal' | 'blue';
} {
  if (deltaPct === null || !Number.isFinite(deltaPct)) {
    return { label: 'Monitoring', tone: 'blue' };
  }
  if (deltaPct >= 3.0) return { label: 'Elevated Pressure', tone: 'burgundy' };
  if (deltaPct >= 0.5) return { label: 'Mild Increase', tone: 'olive' };
  if (deltaPct <= -0.5) return { label: 'Easing', tone: 'teal' };
  return { label: 'Stable', tone: 'blue' };
}

export function ExecutiveDashboard() {
  const [isDark, setIsDark] = useState<boolean>(() =>
    document.documentElement.classList.contains('dark')
  );
  const [chartView, setChartView] = useState<'usd_liter' | 'base100_usd'>('usd_liter');
  const [ciCountry, setCiCountry] = useState<'BR' | 'MX' | 'CL' | 'AR'>('BR');
  const [overview, setOverview] = useState<LatamOverviewResponse | null>(null);
  const [brForecast, setBrForecast] = useState<ForecastResponse | null>(null);
  const [newsIntel, setNewsIntel] = useState<NewsIntelligenceResponse | null>(null);
  const [arDash, setArDash] = useState<LatamDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.title = 'Nouryon · LATAM Diesel Executive Brief (USD)';
    document.documentElement.lang = 'en';
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      api.getLatamOverview(8),
      api.getForecast(DEFAULT_BR_FILTERS, { horizon: 8 }).catch(() => null),
      api.getNewsIntelligence(DEFAULT_BR_FILTERS, { limit: 15 }).catch(() => null),
      api.getLatamDashboard('AR').catch(() => null),
    ])
      .then(([ov, fc, nw, ar]) => {
        if (cancelled) return;
        setOverview(ov);
        setBrForecast(fc);
        setNewsIntel(nw);
        setArDash(ar);
      })
      .catch((err) => console.error('Executive dashboard load error:', err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle('dark', next);
    try {
      localStorage.setItem('monitor-diesel-theme', next ? 'dark' : 'light');
    } catch {
      // ignore
    }
  };

  // Assemble clean 4-country executive snapshots (all in USD)
  const countryCards = useMemo(() => {
    if (!overview) return [];
    const arBenchUsd = arDash?.weeklyBenchmark?.priceUsd ?? null;
    const arBenchDate = arDash?.weeklyBenchmark?.asOfDate ?? null;

    return (['BR', 'MX', 'CL', 'AR'] as const).map((code) => {
      const c = overview.countries.find((x) => x.code === code);
      const gs = (overview.growthSummary ?? []).find((x) => x.code === code);
      const prof = overview.marketProfiles?.find((x) => x.code === code);

      const currentUsd =
        code === 'AR' && arBenchUsd !== null ? arBenchUsd : (c?.avgUsd ?? gs?.currentUsd ?? null);
      const latestDate =
        code === 'AR' && arBenchDate ? arBenchDate : (c?.latestDate ?? null);

      const deltaPct = gs?.forecastDeltaPct ?? null;
      const projectedUsd =
        gs?.projectedUsd ??
        (currentUsd !== null && deltaPct !== null
          ? Math.round(currentUsd * (1 + deltaPct / 100) * 1000) / 1000
          : null);
      const projectedDeltaUsd =
        gs?.projectedDeltaUsd ??
        (currentUsd !== null && projectedUsd !== null
          ? Math.round((projectedUsd - currentUsd) * 1000) / 1000
          : null);
      const low80Usd = gs?.projectedLow80Usd ?? null;
      const high80Usd = gs?.projectedHigh80Usd ?? null;

      const domesticPct = prof?.domesticSupplyPct ?? 50;
      const importedPct = prof?.importDependencyPct ?? 50;

      let cadenceLabel = '';
      let structuralLine = '';
      let actionCue = '';
      if (code === 'BR') {
        cadenceLabel = 'Weekly Pump Survey (ANP)';
        structuralLine = `${domesticPct}% domestic refining · ${importedPct}% marginal imports · 1–2w pass-through`;
        actionCue =
          deltaPct !== null && deltaPct > 1
            ? 'Watch Petrobras parity gap — consider short-term rate locks'
            : 'Lowest regional cost — maintain standard purchasing cadence';
      } else if (code === 'MX') {
        cadenceLabel = 'Daily/Weekly Pump Avg (CRE/CNE)';
        structuralLine = `${domesticPct}% domestic refining · ${importedPct}% USGC imports · IEPS tax cushion`;
        actionCue =
          deltaPct !== null && deltaPct > 1
            ? 'Monitor SHCP weekly IEPS subsidy & USD/MXN volatility'
            : 'Tax cushion absorbing crude swings — stable short-term budget';
      } else if (code === 'CL') {
        cadenceLabel = 'Weekly Pump Survey (CNE · 21d MEPCO)';
        structuralLine = `${importedPct}% international parity exposure (~39% ENAP imported crude + ~61% finished imports)`;
        actionCue =
          deltaPct !== null && deltaPct < -0.5
            ? 'Easing outlook over next 2 MEPCO cycles — defer non-urgent locks'
            : 'High parity exposure — budget around 3-week MEPCO adjustment windows';
      } else {
        const ytd = overview.arFadeeacSummary?.combYtdPct;
        const ictYtd = overview.arFadeeacSummary?.genYtdPct;
        cadenceLabel = 'Weekly National Ref. + Monthly FADEEAC';
        structuralLine =
          ytd !== undefined
            ? `${domesticPct}% domestic (Vaca Muerta) · FADEEAC Fuel ${fmtPct(ytd)} YTD`
            : `${domesticPct}% domestic supply (Vaca Muerta) · CPI & FX driven`;
        actionCue =
          ictYtd !== undefined
            ? `Align freight contracts with official FADEEAC ICT (${fmtPct(ictYtd)} YTD)`
            : 'Driven by domestic CPI inflation and official FX rather than Brent';
      }

      return {
        code,
        name: COUNTRY_EN_NAMES[code],
        color: COUNTRY_COLORS[code],
        currentUsd,
        projectedUsd,
        projectedDeltaUsd,
        low80Usd,
        high80Usd,
        deltaPct,
        tag: outlookTag(deltaPct),
        latestDate,
        fxChange30dPct: c?.fxChange30dPct ?? null,
        domesticPct,
        importedPct,
        cadenceLabel,
        structuralLine,
        actionCue,
        isWeeklyRef: code === 'AR' && arBenchUsd !== null,
      };
    });
  }, [overview, arDash]);

  // Top-level headline KPIs
  const executiveSummary = useMemo(() => {
    const priced = countryCards.filter((c) => c.currentUsd !== null);
    if (priced.length === 0) return null;

    const avgUsd = priced.reduce((s, c) => s + c.currentUsd!, 0) / priced.length;
    const sorted = [...priced].sort((a, b) => a.currentUsd! - b.currentUsd!);
    const cheapest = sorted[0];
    const priciest = sorted[sorted.length - 1];
    const spreadUsd = priciest.currentUsd! - cheapest.currentUsd!;
    // Discount of cheapest relative to priciest ("X% below / cheaper than priciest")
    const spreadDiscountPct = priciest.currentUsd! > 0 ? (spreadUsd / priciest.currentUsd!) * 100 : 0;
    // Premium of priciest relative to cheapest ("Y% more expensive than cheapest")
    const spreadPremiumPct = cheapest.currentUsd! > 0 ? (spreadUsd / cheapest.currentUsd!) * 100 : 0;

    // 4-country unified outlook (same base as avgUsd) + 3-country core (BR/MX/CL) clearly separated
    const all4Outlook = priced.filter((c) => c.deltaPct !== null);
    const avgAll4Delta =
      all4Outlook.length > 0
        ? all4Outlook.reduce((s, c) => s + c.deltaPct!, 0) / all4Outlook.length
        : 0;

    const coreOutlook = priced.filter((c) => c.code !== 'AR' && c.deltaPct !== null);
    const avgCoreDelta =
      coreOutlook.length > 0
        ? coreOutlook.reduce((s, c) => s + c.deltaPct!, 0) / coreOutlook.length
        : 0;
    const arDelta = priced.find((c) => c.code === 'AR')?.deltaPct ?? null;

    const brentSnap = overview?.fxSnapshot?.BRENT_USD ?? null;
    const brentUsd =
      brentSnap?.value ?? brForecast?.macroSnapshot?.brent?.value ?? brForecast?.scenarioInputs?.baseBrent ?? null;
    const brentChange30d = brentSnap?.change30dPct ?? brForecast?.macroSnapshot?.brent?.change30dPct ?? null;
    const brentDate = brentSnap?.date ?? brForecast?.macroSnapshot?.brent?.date ?? null;
    const brentPrev30dValue = brentSnap?.prev30dValue ?? brForecast?.macroSnapshot?.brent?.prev30dValue ?? null;
    const brentPrev30dDate = brentSnap?.prev30dDate ?? brForecast?.macroSnapshot?.brent?.prev30dDate ?? null;
    const newsScore = newsIntel?.thermometer?.score ?? 0;

    let posture: { label: string; pillBg: string; summary: string };
    const arClause = arDelta !== null ? `, while Argentina projects ${fmtPct(arDelta)} in nominal ARS` : '';
    if (avgCoreDelta >= 2.0 || newsScore >= 35) {
      posture = {
        label: 'ELEVATED COST PRESSURE',
        pillBg: 'bg-[#A12F38] text-white',
        summary: `4-country LATAM diesel averages ${fmtUsd(avgUsd)}/L (8-week 4-market avg: ${fmtPct(avgAll4Delta)}; BR/MX/CL core: ${fmtPct(avgCoreDelta)}${arClause}). Prioritize freight rate protection in import-exposed corridors.`,
      };
    } else if (avgCoreDelta >= 0.4 || newsScore >= 15) {
      posture = {
        label: 'MILD UPWARD BIAS',
        pillBg: 'bg-[#712631] text-white',
        summary: `4-country LATAM diesel averages ${fmtUsd(avgUsd)}/L (8-week 4-market avg: ${fmtPct(avgAll4Delta)}). BR/MX/CL core averages ${fmtPct(avgCoreDelta)}${arClause}.`,
      };
    } else if (avgCoreDelta <= -0.6) {
      posture = {
        label: 'EASING OUTLOOK',
        pillBg: 'bg-[#1396A7] text-white',
        summary: `4-country LATAM diesel averages ${fmtUsd(avgUsd)}/L (8-week 4-market avg: ${fmtPct(avgAll4Delta)}; BR/MX/CL core: ${fmtPct(avgCoreDelta)}${arClause}). ${cheapest.name} leads at ${fmtUsd(cheapest.currentUsd)}/L.`,
      };
    } else {
      posture = {
        label: 'STABLE CORE MARKET',
        pillBg: 'bg-[#1396A7] text-white',
        summary: `4-country LATAM diesel averages ${fmtUsd(avgUsd)}/L (8-week 4-market avg: ${fmtPct(avgAll4Delta)}; BR/MX/CL core: ${fmtPct(avgCoreDelta)}${arClause}). ${cheapest.name} (${fmtUsd(cheapest.currentUsd)}/L) is ${spreadDiscountPct.toFixed(0)}% cheaper than ${priciest.name} (${fmtUsd(priciest.currentUsd)}/L).`,
      };
    }

    const latestAsOf =
      priced
        .map((c) => c.latestDate)
        .filter((d): d is string => Boolean(d))
        .sort()
        .pop() ?? null;

    return {
      avgUsd,
      cheapest,
      priciest,
      spreadUsd,
      spreadDiscountPct,
      spreadPremiumPct,
      avgAll4Delta,
      avgCoreDelta,
      brentUsd,
      brentChange30d,
      brentDate,
      brentPrev30dValue,
      brentPrev30dDate,
      newsScore,
      posture,
      latestAsOf,
    };
  }, [countryCards, brForecast, newsIntel, overview]);

  // 12-Month Actual + 8-Week Outlook Chart Data (strictly in USD, including 80% CI band & FADEEAC-anchored Argentina)
  const { chartRows, splitLabel, lastForecastLabel } = useMemo(() => {
    const timeline = overview?.growthForecastTimeline ?? [];
    if (timeline.length === 0) {
      return { chartRows: [], splitLabel: null as string | null, lastForecastLabel: null as string | null };
    }

    const histRows = timeline.filter((r) => !r.isFuture).slice(-52);
    const futRows = timeline.filter((r) => r.isFuture);
    const sliced = [...histRows, ...futRows];

    const arCurrentUsd =
      arDash?.weeklyBenchmark?.priceUsd ??
      overview?.countries.find((c) => c.code === 'AR')?.avgUsd ??
      null;
    let lastArHistUsd: number | null = null;
    for (let i = histRows.length - 1; i >= 0; i--) {
      const v = histRows[i].AR_hist_usd;
      if (typeof v === 'number' && v > 0) {
        lastArHistUsd = v;
        break;
      }
    }
    const arUsdScale =
      arCurrentUsd !== null && lastArHistUsd !== null && lastArHistUsd > 0
        ? arCurrentUsd / lastArHistUsd
        : null;

    const anchors: Partial<Record<'BR' | 'MX' | 'CL' | 'AR', number>> = {};
    for (const code of ['BR', 'MX', 'CL', 'AR'] as const) {
      for (const r of sliced) {
        const v = r[`${code}_hist_usd`];
        if (typeof v === 'number' && v > 0) {
          anchors[code] = v;
          break;
        }
      }
    }

    const lastHistRow = histRows[histRows.length - 1];
    const lastFutRow = futRows[futRows.length - 1];
    const splitLbl = lastHistRow ? fmtWeekEn(String(lastHistRow.week ?? '')) : null;
    const endFutLbl = lastFutRow ? fmtWeekEn(String(lastFutRow.week ?? '')) : null;

    const rows = sliced.map((r) => {
      const week = String(r.week ?? '');
      const out: Record<string, string | number | boolean | number[] | null> = {
        week,
        label: fmtWeekEn(week),
        isFuture: Boolean(r.isFuture),
      };

      for (const code of ['BR', 'MX', 'CL', 'AR'] as const) {
        const hUsd = r[`${code}_hist_usd`];
        const pUsd = r[`${code}_pred_usd`];
        const loUsd = r[`${code}_low80_usd`];
        const hiUsd = r[`${code}_high80_usd`];
        if (chartView === 'usd_liter') {
          if (code === 'AR') {
            out[`${code}_hist`] =
              arUsdScale && typeof hUsd === 'number'
                ? Math.round(hUsd * arUsdScale * 1000) / 1000
                : null;
            out[`${code}_pred`] =
              arUsdScale && typeof pUsd === 'number'
                ? Math.round(pUsd * arUsdScale * 1000) / 1000
                : null;
            out[`${code}_low80`] =
              arUsdScale && typeof loUsd === 'number'
                ? Math.round(loUsd * arUsdScale * 1000) / 1000
                : null;
            out[`${code}_high80`] =
              arUsdScale && typeof hiUsd === 'number'
                ? Math.round(hiUsd * arUsdScale * 1000) / 1000
                : null;
          } else {
            out[`${code}_hist`] = typeof hUsd === 'number' ? Math.round(hUsd * 1000) / 1000 : null;
            out[`${code}_pred`] = typeof pUsd === 'number' ? Math.round(pUsd * 1000) / 1000 : null;
            out[`${code}_low80`] = typeof loUsd === 'number' ? Math.round(loUsd * 1000) / 1000 : null;
            out[`${code}_high80`] = typeof hiUsd === 'number' ? Math.round(hiUsd * 1000) / 1000 : null;
          }
        } else {
          const anc = anchors[code];
          out[`${code}_hist`] =
            anc && typeof hUsd === 'number' ? Math.round((hUsd / anc) * 1000) / 10 : null;
          out[`${code}_pred`] =
            anc && typeof pUsd === 'number' ? Math.round((pUsd / anc) * 1000) / 10 : null;
          out[`${code}_low80`] =
            anc && typeof loUsd === 'number' ? Math.round((loUsd / anc) * 1000) / 10 : null;
          out[`${code}_high80`] =
            anc && typeof hiUsd === 'number' ? Math.round((hiUsd / anc) * 1000) / 10 : null;
        }
      }

      // Active country 80% confidence band [low80, high80]
      const lo = out[`${ciCountry}_low80`];
      const hi = out[`${ciCountry}_high80`];
      out.ciBand = typeof lo === 'number' && typeof hi === 'number' ? [lo, hi] : null;
      return out;
    });

    return { chartRows: rows, splitLabel: splitLbl, lastForecastLabel: endFutLbl };
  }, [overview, arDash, chartView, ciCountry]);

  const barData = useMemo(
    () =>
      countryCards
        .filter((c) => c.currentUsd !== null)
        .map((c) => ({
          code: c.code,
          name: c.name,
          usd: Math.round(c.currentUsd! * 100) / 100,
          color: c.color,
        }))
        .sort((a, b) => a.usd - b.usd),
    [countryCards]
  );

  const gridStroke = isDark ? '#1E3A5F' : '#E6E6E6';
  const tickFill = isDark ? '#9FC9F1' : '#575757';

  return (
    <div
      style={{
        fontFamily: '"Aptos", "Segoe UI", system-ui, -apple-system, Helvetica, Arial, sans-serif',
      }}
      className="min-h-screen bg-[#FAFAFA] text-[#1A1A1A] transition-colors dark:bg-[#09192D] dark:text-white"
    >
      {/* Signature Nouryon Top Brand Ribbon */}
      <div className="h-1 w-full bg-gradient-to-r from-[#12335C] via-[#194780] via-[#1396A7] to-[#712631]" />

      {/* Clean Nouryon Corporate Executive Header */}
      <header className="border-b border-[#E6E6E6] bg-white dark:border-[#194780]/50 dark:bg-[#0E2440]">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="https://www.nouryon.com/"
              target="_blank"
              rel="noreferrer"
              className="text-[#194780] transition hover:opacity-85 dark:text-white"
            >
              <NouryonLogo className="h-9 w-auto sm:h-10" />
            </a>
            <div className="hidden h-8 w-px bg-[#D6D6D6] sm:block dark:bg-[#2260AC]/50" />
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-base font-bold tracking-tight text-[#12335C] sm:text-lg dark:text-white">
                  LATAM Diesel Executive Brief
                </h1>
                <span className="rounded-sm bg-[#EBF2FB] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#194780] dark:bg-[#194780]/60 dark:text-[#BDD4F2]">
                  USD Only · Read-Only
                </span>
              </div>
              <p className="text-xs text-[#575757] dark:text-[#BDD4F2]/80">
                Regional Logistics &amp; Fuel Cost Snapshot · Brazil, Mexico, Chile &amp; Argentina
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 print:hidden">
            {executiveSummary?.latestAsOf && (
              <span className="hidden rounded-sm border border-[#E6E6E6] bg-[#F5F5F5] px-3 py-1.5 text-xs font-medium text-[#575757] sm:inline-flex dark:border-[#2260AC]/40 dark:bg-[#12335C] dark:text-[#DDE9F8]">
                As of{' '}
                <strong className="ml-1 text-[#12335C] dark:text-white">
                  {fmtDateEn(executiveSummary.latestAsOf)}
                </strong>
              </span>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[#2260AC] bg-transparent px-3.5 py-1.5 text-xs font-semibold text-[#2260AC] transition hover:bg-[#2260AC] hover:text-white dark:border-[#5592DD] dark:text-[#8AB3E6] dark:hover:bg-[#2260AC] dark:hover:text-white"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / PDF
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#D6D6D6] bg-white text-[#575757] transition hover:border-[#2260AC] hover:text-[#194780] dark:border-[#2260AC]/50 dark:bg-[#12335C] dark:text-[#BDD4F2] dark:hover:text-white"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1320px] space-y-6 px-5 py-6 sm:px-8">
        {loading && !overview ? (
          <div className="space-y-5">
            <div className="h-24 animate-pulse rounded-md bg-[#EBF2FB] dark:bg-[#12335C]" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-32 animate-pulse rounded-md bg-[#F5F5F5] dark:bg-[#12335C]" />
              ))}
            </div>
            <div className="h-80 animate-pulse rounded-md bg-[#F5F5F5] dark:bg-[#12335C]" />
          </div>
        ) : (
          <>
            {/* 1. Nouryon Deep-Blue Executive Posture Banner */}
            {executiveSummary && (
              <section className="relative overflow-hidden rounded-md bg-gradient-to-r from-[#12335C] via-[#194780] to-[#163F71] px-6 py-5 text-white shadow-[0_6px_24px_rgba(18,51,92,0.16)]">
                {/* Subtle Nouryon geometric accent */}
                <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#2B78D6]/20 blur-2xl" />
                <div className="pointer-events-none absolute bottom-0 right-0 h-1 w-48 bg-gradient-to-r from-transparent via-[#1396A7] to-[#712631]" />

                <div className="relative flex flex-wrap items-center gap-4">
                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-sm px-3 py-1 text-[11px] font-bold tracking-wider ${executiveSummary.posture.pillBg}`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {executiveSummary.posture.label}
                  </span>
                  <p className="flex-1 text-sm font-normal leading-relaxed text-[#F1F7FD] sm:text-[15px]">
                    {executiveSummary.posture.summary}
                  </p>
                </div>
              </section>
            )}

            {/* 2. Four Headline Executive KPIs (USD Only) */}
            {executiveSummary && (
              <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {/* KPI 1: LATAM Average */}
                <div className="rounded-md border border-[#E6E6E6] border-t-2 border-t-[#194780] bg-white p-5 shadow-[0_2px_10px_rgba(18,51,92,0.04)] dark:border-[#194780]/50 dark:border-t-[#2B78D6] dark:bg-[#12335C]">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#575757] dark:text-[#BDD4F2]">
                    <span>LATAM Average Diesel</span>
                    <Globe2 className="h-4 w-4 text-[#194780] dark:text-[#5592DD]" />
                  </div>
                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="font-mono-num text-3xl font-bold tracking-tight text-[#12335C] dark:text-white">
                      {fmtUsd(executiveSummary.avgUsd)}
                    </span>
                    <span className="text-xs font-medium text-[#767676] dark:text-[#8AB3E6]">USD / liter</span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#575757] dark:text-[#BDD4F2]/85">
                    <span>8-week avg (4 mkts):</span>
                    <strong
                      className={`font-mono-num ${
                        executiveSummary.avgAll4Delta > 0.3
                          ? 'text-[#A12F38] dark:text-[#EEB5B3]'
                          : executiveSummary.avgAll4Delta < -0.3
                            ? 'text-[#157281] dark:text-[#70EBF0]'
                            : 'text-[#194780] dark:text-white'
                      }`}
                    >
                      {fmtPct(executiveSummary.avgAll4Delta)}
                    </strong>
                    <span className="text-[10px] text-[#767676] dark:text-[#8AB3E6]">
                      (BR/MX/CL: {fmtPct(executiveSummary.avgCoreDelta)})
                    </span>
                  </div>
                </div>

                {/* KPI 2: Lowest Cost Market */}
                <div className="rounded-md border border-[#E6E6E6] border-t-2 border-t-[#1396A7] bg-white p-5 shadow-[0_2px_10px_rgba(18,51,92,0.04)] dark:border-[#194780]/50 dark:border-t-[#13BBC7] dark:bg-[#12335C]">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#575757] dark:text-[#BDD4F2]">
                    <span>Lowest-Cost Market</span>
                    <TrendingDown className="h-4 w-4 text-[#1396A7] dark:text-[#2FD7E1]" />
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="font-mono-num text-3xl font-bold tracking-tight text-[#157281] dark:text-[#70EBF0]">
                      {fmtUsd(executiveSummary.cheapest.currentUsd)}
                    </span>
                    <span className="text-xs font-medium text-[#767676] dark:text-[#8AB3E6]">USD / L</span>
                  </div>
                  <div className="mt-2.5 text-xs font-semibold text-[#1A1A1A] dark:text-white">
                    {executiveSummary.cheapest.name}{' '}
                    <span className="font-normal text-[#767676] dark:text-[#BDD4F2]/80">
                      ({fmtPct(((executiveSummary.cheapest.currentUsd! / executiveSummary.avgUsd) - 1) * 100)} vs. avg)
                    </span>
                  </div>
                </div>

                {/* KPI 3: Highest Cost Market */}
                <div className="rounded-md border border-[#E6E6E6] border-t-2 border-t-[#712631] bg-white p-5 shadow-[0_2px_10px_rgba(18,51,92,0.04)] dark:border-[#194780]/50 dark:border-t-[#D55E5F] dark:bg-[#12335C]">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#575757] dark:text-[#BDD4F2]">
                    <span>Highest-Cost Market</span>
                    <TrendingUp className="h-4 w-4 text-[#712631] dark:text-[#E38A89]" />
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="font-mono-num text-3xl font-bold tracking-tight text-[#712631] dark:text-[#F6D6D5]">
                      {fmtUsd(executiveSummary.priciest.currentUsd)}
                    </span>
                    <span className="text-xs font-medium text-[#767676] dark:text-[#8AB3E6]">USD / L</span>
                  </div>
                  <div className="mt-2.5 text-xs font-semibold text-[#1A1A1A] dark:text-white">
                    {executiveSummary.priciest.name}{' '}
                    <span className="font-normal text-[#767676] dark:text-[#BDD4F2]/80">
                      (+{fmtUsd(executiveSummary.spreadUsd)}/L vs. {executiveSummary.cheapest.name})
                    </span>
                  </div>
                </div>

                {/* KPI 4: Global Brent Benchmark */}
                <div className="rounded-md border border-[#E6E6E6] border-t-2 border-t-[#697E44] bg-white p-5 shadow-[0_2px_10px_rgba(18,51,92,0.04)] dark:border-[#194780]/50 dark:border-t-[#98AD6E] dark:bg-[#12335C]">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#575757] dark:text-[#BDD4F2]">
                    <span>Brent Crude Oil</span>
                    <DollarSign className="h-4 w-4 text-[#697E44] dark:text-[#B4C492]" />
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="font-mono-num text-3xl font-bold tracking-tight text-[#12335C] dark:text-white">
                      {fmtUsd(executiveSummary.brentUsd, 1)}
                    </span>
                    <span className="text-xs font-medium text-[#767676] dark:text-[#8AB3E6]">USD / bbl</span>
                  </div>
                  <div className="mt-2.5 text-xs text-[#575757] dark:text-[#BDD4F2]/85">
                    30-day change:{' '}
                    <strong
                      className={`font-mono-num ${
                        (executiveSummary.brentChange30d ?? 0) > 0
                          ? 'text-[#A12F38] dark:text-[#EEB5B3]'
                          : 'text-[#157281] dark:text-[#70EBF0]'
                      }`}
                    >
                      {executiveSummary.brentChange30d !== null && Math.abs(executiveSummary.brentChange30d) < 0.1
                        ? fmtPct(executiveSummary.brentChange30d, 2)
                        : fmtPct(executiveSummary.brentChange30d, 1)}
                    </strong>
                    {executiveSummary.brentPrev30dValue !== null && (
                      <div className="mt-0.5 text-[10px] text-[#767676] dark:text-[#8AB3E6]">
                        vs. {fmtUsd(executiveSummary.brentPrev30dValue, 2)} ({fmtDateEn(executiveSummary.brentPrev30dDate)}) · spot {fmtDateEn(executiveSummary.brentDate)}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* 3. Country Executive Scorecards (Brazil, Mexico, Chile, Argentina) */}
            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-widest text-[#194780] dark:text-[#8AB3E6]">
                  Country Scorecards · Current Cost &amp; 8-Week Outlook (USD)
                </h2>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                {countryCards.map((c) => {
                  const pillTone =
                    c.tag.tone === 'burgundy'
                      ? 'bg-[#FDF4F3] text-[#712631] ring-1 ring-[#F6D6D5] dark:bg-[#712631]/40 dark:text-[#F6D6D5] dark:ring-[#A12F38]/50'
                      : c.tag.tone === 'olive'
                        ? 'bg-[#F5F7EE] text-[#4A5932] ring-1 ring-[#D2DBBB] dark:bg-[#4A5932]/40 dark:text-[#D2DBBB] dark:ring-[#697E44]/50'
                        : c.tag.tone === 'teal'
                          ? 'bg-[#EDFEFE] text-[#157281] ring-1 ring-[#AAF5F7] dark:bg-[#157281]/40 dark:text-[#AAF5F7] dark:ring-[#1396A7]/50'
                          : 'bg-[#EBF2FB] text-[#194780] ring-1 ring-[#BDD4F2] dark:bg-[#194780]/50 dark:text-[#BDD4F2] dark:ring-[#2B78D6]/50';

                  return (
                    <div
                      key={c.code}
                      className="flex flex-col justify-between rounded-md border border-[#E6E6E6] bg-white p-5 shadow-[0_2px_10px_rgba(18,51,92,0.04)] dark:border-[#194780]/50 dark:bg-[#12335C]"
                    >
                      <div>
                        {/* Country Header + Status */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-3 w-3 rounded-xs"
                              style={{ backgroundColor: c.color }}
                            />
                            <h3 className="text-base font-bold text-[#12335C] dark:text-white">
                              {c.name}
                            </h3>
                          </div>
                          <span className={`rounded-sm px-2 py-0.5 text-[10px] font-bold ${pillTone}`}>
                            {c.tag.label}
                          </span>
                        </div>

                        {/* Current Price + 8w Projection (USD/L + Absolute Delta + % + 80% CI) */}
                        <div className="mt-4 flex items-end justify-between border-b border-[#F0F0F0] pb-3.5 dark:border-[#194780]/60">
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#767676] dark:text-[#8AB3E6]">
                              {c.cadenceLabel}
                            </div>
                            <div className="mt-0.5 flex items-baseline gap-1">
                              <span className="font-mono-num text-2xl font-bold text-[#12335C] dark:text-white">
                                {fmtUsd(c.currentUsd)}
                              </span>
                              <span className="text-xs text-[#767676] dark:text-[#8AB3E6]">/L</span>
                            </div>
                            {c.latestDate && (
                              <div className="mt-0.5 text-[10px] text-[#767676] dark:text-[#8AB3E6]">
                                as of {fmtDateEn(c.latestDate)}
                              </div>
                            )}
                          </div>

                          <div className="text-right">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#767676] dark:text-[#8AB3E6]">
                              8-Week Outlook
                            </div>
                            <div className="mt-0.5 flex items-center justify-end gap-1">
                              {c.deltaPct !== null && c.deltaPct > 0.3 ? (
                                <ArrowUpRight className="h-3.5 w-3.5 text-[#A12F38] dark:text-[#E38A89]" />
                              ) : c.deltaPct !== null && c.deltaPct < -0.3 ? (
                                <ArrowDownRight className="h-3.5 w-3.5 text-[#1396A7] dark:text-[#70EBF0]" />
                              ) : (
                                <Minus className="h-3.5 w-3.5 text-[#767676]" />
                              )}
                              <span className="font-mono-num text-sm font-bold text-[#1A1A1A] dark:text-white">
                                {fmtUsd(c.projectedUsd)}/L
                              </span>
                            </div>
                            <div className="mt-0.5 font-mono-num text-[10px] font-semibold text-[#575757] dark:text-[#BDD4F2]">
                              {fmtUsdDelta(c.projectedDeltaUsd)}/L ({fmtPct(c.deltaPct)}
                              {c.code === 'AR' ? ' ARS*' : ''})
                            </div>
                            {c.low80Usd !== null && c.high80Usd !== null && (
                              <div className="mt-0.5 font-mono-num text-[9px] text-[#767676] dark:text-[#8AB3E6]">
                                80% CI: {fmtUsd(c.low80Usd)}–{fmtUsd(c.high80Usd)}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Slim Supply Mix Bar (Nouryon Blue = Domestic Supply, Nouryon Burgundy = Import/Parity Exposure) */}
                        <div className="mt-3">
                          <div className="mb-1 flex justify-between text-[10px] font-semibold text-[#575757] dark:text-[#BDD4F2]">
                            <span>{c.domesticPct}% Domestic Supply</span>
                            <span>{c.importedPct}% Parity/Import</span>
                          </div>
                          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#F5F5F5] dark:bg-[#09192D]">
                            {c.domesticPct > 0 && (
                              <div className="bg-[#194780] dark:bg-[#2B78D6]" style={{ width: `${c.domesticPct}%` }} />
                            )}
                            {c.importedPct > 0 && (
                              <div className="bg-[#A12F38] dark:bg-[#D55E5F]" style={{ width: `${c.importedPct}%` }} />
                            )}
                          </div>
                          <p className="mt-2 text-[11px] text-[#575757] dark:text-[#BDD4F2]/85">
                            {c.structuralLine}
                          </p>
                        </div>
                      </div>

                      {/* Executive Action Cue */}
                      <div className="mt-3.5 rounded-sm border-l-2 border-l-[#194780] bg-[#F1F7FD] px-3 py-2 text-[11px] font-medium leading-snug text-[#12335C] dark:border-l-[#5592DD] dark:bg-[#09192D]/70 dark:text-[#DDE9F8]">
                        {c.actionCue}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Standardized Definitions Strip: Frequency, Supply Exposure & Argentina FX Caveat */}
              <div className="mt-3 grid grid-cols-1 gap-2 rounded-md border border-[#E6E6E6] bg-white px-4 py-3 text-[11px] text-[#575757] md:grid-cols-3 dark:border-[#194780]/50 dark:bg-[#12335C]/70 dark:text-[#BDD4F2]/85">
                <div className="flex items-start gap-1.5">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#194780] dark:text-[#5592DD]" />
                  <span>
                    <strong className="text-[#12335C] dark:text-white">Survey Cadence:</strong> BR, MX &amp; CL reflect station-level pump averages (ANP, CRE/CNE, CNE/ENAP); AR combines weekly national USD reference with official monthly FADEEAC/INDEC freight indices.
                  </span>
                </div>
                <div className="flex items-start gap-1.5">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#194780] dark:text-[#5592DD]" />
                  <span>
                    <strong className="text-[#12335C] dark:text-white">Supply Exposure Definitions:</strong> <em>Domestic Supply %</em> = locally produced diesel insulated from direct import parity; <em>Parity/Import %</em> = exposure to international diesel or imported crude (e.g., Chile refines ~39% locally from imported crude + ~61% imported finished fuel = 95% parity exposure).
                  </span>
                </div>
                <div className="flex items-start gap-1.5">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#712631] dark:text-[#E38A89]" />
                  <span>
                    <strong className="text-[#12335C] dark:text-white">*Argentina FX Note:</strong> FADEEAC projects nominal ARS inflation (+ICL taxes). The USD/L equivalent assumes flat spot ARS/USD — any ARS depreciation partially offsets the USD increase.
                  </span>
                </div>
              </div>
            </section>

            {/* 4. Hero Trajectory Chart: 12-Month Actual + 8-Week Outlook (USD) with Forecast Zone & 80% CI Band */}
            <section className="rounded-md border border-[#E6E6E6] bg-white p-5 shadow-[0_2px_10px_rgba(18,51,92,0.04)] dark:border-[#194780]/50 dark:bg-[#12335C]">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-base font-bold text-[#12335C] dark:text-white">
                      12-Month Price Trajectory &amp; 8-Week Forecast (USD)
                    </h2>
                    {overview?.lastUpdatedAt && (
                      <span className="inline-flex items-center gap-1 rounded-sm bg-[#F1F7FD] px-2 py-0.5 text-[10px] font-semibold text-[#194780] dark:bg-[#09192D] dark:text-[#8AB3E6]">
                        <Clock className="h-3 w-3" />
                        Updated {fmtDateEn(overview.lastUpdatedAt)}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-[#575757] dark:text-[#BDD4F2]/85">
                    Solid lines = realized market history · Shaded zone &amp; dashed lines = 8-week forecast with 80% confidence interval
                    {chartView === 'usd_liter'
                      ? ' (USD/L · Argentina anchored to weekly benchmark & official FADEEAC index)'
                      : ' (Base 100 in USD · all 4 markets indexed to 100)'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 print:hidden">
                  {/* 80% CI Band Country Selector */}
                  <div className="inline-flex items-center gap-1 rounded-sm border border-[#E6E6E6] bg-[#FAFAFA] px-2 py-0.5 text-[11px] dark:border-[#2260AC]/60 dark:bg-[#09192D]">
                    <span className="text-[10px] font-semibold text-[#767676] dark:text-[#8AB3E6]">80% CI Band:</span>
                    {(['BR', 'MX', 'CL', 'AR'] as const).map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setCiCountry(code)}
                        className={`rounded-xs px-1.5 py-0.5 text-[10px] font-bold transition ${
                          ciCountry === code
                            ? 'text-white'
                            : 'text-[#575757] hover:text-[#12335C] dark:text-[#8AB3E6]'
                        }`}
                        style={ciCountry === code ? { backgroundColor: COUNTRY_COLORS[code] } : undefined}
                      >
                        {code}
                      </button>
                    ))}
                  </div>

                  {/* Nouryon Brand Blue 2-Option View Selector */}
                  <div className="inline-flex rounded-sm border border-[#BDD4F2] bg-[#EBF2FB] p-0.5 text-xs dark:border-[#2260AC]/60 dark:bg-[#09192D]">
                    <button
                      type="button"
                      onClick={() => setChartView('usd_liter')}
                      className={`rounded-xs px-3 py-1 font-semibold transition ${
                        chartView === 'usd_liter'
                          ? 'bg-[#194780] text-white shadow-2xs dark:bg-[#2260AC]'
                          : 'text-[#194780] hover:bg-white/60 dark:text-[#8AB3E6]'
                      }`}
                    >
                      USD / Liter
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartView('base100_usd')}
                      className={`rounded-xs px-3 py-1 font-semibold transition ${
                        chartView === 'base100_usd'
                          ? 'bg-[#194780] text-white shadow-2xs dark:bg-[#2260AC]'
                          : 'text-[#194780] hover:bg-white/60 dark:text-[#8AB3E6]'
                      }`}
                    >
                      12M Growth (Base 100 USD)
                    </button>
                  </div>
                </div>
              </div>

              {/* Legend: Countries + Visual History vs Forecast + 80% CI */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-xs font-semibold">
                <div className="flex flex-wrap items-center gap-4">
                  {(['BR', 'MX', 'CL', 'AR'] as const).map((code) => (
                    <span key={code} className="inline-flex items-center gap-1.5 text-[#1A1A1A] dark:text-white">
                      <span
                        className="h-2.5 w-2.5 rounded-xs"
                        style={{ backgroundColor: COUNTRY_COLORS[code] }}
                      />
                      {COUNTRY_EN_NAMES[code]}
                      {code === 'AR' && (
                        <span className="text-[10px] font-normal text-[#767676] dark:text-[#8AB3E6]">
                          {chartView === 'usd_liter' ? '(FADEEAC est.)' : '(FADEEAC)'}
                        </span>
                      )}
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#575757] dark:text-[#BDD4F2]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 bg-[#12335C] dark:bg-white" /> History
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 border-t-2 border-dashed border-[#194780] dark:border-[#8AB3E6]" /> Forecast (+8w)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-4 rounded-xs opacity-30"
                      style={{ backgroundColor: COUNTRY_COLORS[ciCountry] }}
                    />
                    80% CI ({ciCountry})
                  </span>
                </div>
              </div>

              <div className="h-[335px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartRows} margin={{ top: 14, right: 16, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: tickFill, fontSize: 11 }}
                      tickLine={false}
                      axisLine={{ stroke: gridStroke }}
                      minTickGap={34}
                    />
                    <YAxis
                      domain={['auto', 'auto']}
                      tick={{ fill: tickFill, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={58}
                      tickFormatter={(v: number) =>
                        chartView === 'usd_liter' ? `$${v.toFixed(2)}` : `${v.toFixed(0)}`
                      }
                    />
                    {splitLabel && lastForecastLabel && (
                      <ReferenceArea
                        x1={splitLabel}
                        x2={lastForecastLabel}
                        fill={isDark ? '#2B78D6' : '#194780'}
                        fillOpacity={isDark ? 0.12 : 0.06}
                        label={{
                          value: 'FORECAST ZONE (+8W)',
                          position: 'insideTop',
                          fill: isDark ? '#8AB3E6' : '#194780',
                          fontSize: 10,
                          fontWeight: 700,
                        }}
                      />
                    )}
                    {splitLabel && (
                      <ReferenceLine
                        x={splitLabel}
                        stroke={isDark ? '#5592DD' : '#194780'}
                        strokeWidth={1.5}
                        strokeDasharray="4 4"
                        label={{
                          value: 'History | Forecast',
                          position: 'insideBottomLeft',
                          fill: isDark ? '#8AB3E6' : '#194780',
                          fontSize: 10,
                          fontWeight: 700,
                        }}
                      />
                    )}
                    {chartView === 'base100_usd' && (
                      <ReferenceLine y={100} stroke={isDark ? '#2260AC' : '#BDD4F2'} strokeDasharray="3 3" />
                    )}
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const row = payload[0].payload as Record<string, string | number | boolean | number[] | null>;
                        const isFut = Boolean(row.isFuture);
                        return (
                          <div className="min-w-[235px] rounded-md border border-[#D6D6D6] bg-white/98 p-3 text-xs shadow-xl backdrop-blur-md dark:border-[#2260AC] dark:bg-[#09192D]/98">
                            <div className="flex items-center justify-between gap-3 font-bold text-[#12335C] dark:text-white">
                              <span>{fmtDateEn(String(row.week ?? ''))}</span>
                              <span
                                className={`rounded-xs px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                  isFut
                                    ? 'bg-[#EBF2FB] text-[#194780] dark:bg-[#2260AC]/40 dark:text-[#BDD4F2]'
                                    : 'bg-[#F5F5F5] text-[#575757] dark:bg-[#12335C] dark:text-[#8AB3E6]'
                                }`}
                              >
                                {isFut ? 'Forecast' : 'Actual'}
                              </span>
                            </div>
                            <div className="mt-2 space-y-1.5">
                              {(['BR', 'MX', 'CL', 'AR'] as const).map((code) => {
                                const v =
                                  (isFut ? row[`${code}_pred`] : row[`${code}_hist`]) ??
                                  row[`${code}_pred`] ??
                                  row[`${code}_hist`];
                                const lo = row[`${code}_low80`];
                                const hi = row[`${code}_high80`];
                                if (typeof v !== 'number') return null;
                                return (
                                  <div key={code} className="flex items-center justify-between gap-4">
                                    <span className="flex items-center gap-1.5 text-[#575757] dark:text-[#DDE9F8]">
                                      <span
                                        className="h-2 w-2 rounded-xs"
                                        style={{ backgroundColor: COUNTRY_COLORS[code] }}
                                      />
                                      {COUNTRY_EN_NAMES[code]}
                                      {code === 'AR' && chartView === 'usd_liter' && (
                                        <span className="text-[10px] text-[#767676] dark:text-[#8AB3E6]">(est.)</span>
                                      )}
                                    </span>
                                    <div className="text-right font-mono-num">
                                      <strong className="text-[#12335C] dark:text-white">
                                        {chartView === 'usd_liter' ? `${fmtUsd(v)}/L` : `${v.toFixed(1)}`}
                                      </strong>
                                      {isFut && typeof lo === 'number' && typeof hi === 'number' && (
                                        <span className="ml-1.5 text-[10px] text-[#767676] dark:text-[#8AB3E6]">
                                          [{chartView === 'usd_liter' ? `${fmtUsd(lo)}–${fmtUsd(hi)}` : `${lo.toFixed(0)}–${hi.toFixed(0)}`}]
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      }}
                    />

                    {/* 80% Confidence Band for Selected Country */}
                    <Area
                      type="monotone"
                      dataKey="ciBand"
                      stroke="none"
                      fill={COUNTRY_COLORS[ciCountry]}
                      fillOpacity={0.18}
                      isAnimationActive={false}
                      connectNulls
                    />

                    {(['BR', 'MX', 'CL', 'AR'] as const).map((code) => (
                      <Line
                        key={`${code}_hist`}
                        type="monotone"
                        dataKey={`${code}_hist`}
                        stroke={COUNTRY_COLORS[code]}
                        strokeWidth={2.5}
                        dot={false}
                        connectNulls
                      />
                    ))}

                    {(['BR', 'MX', 'CL', 'AR'] as const).map((code) => (
                      <Line
                        key={`${code}_pred`}
                        type="monotone"
                        dataKey={`${code}_pred`}
                        stroke={COUNTRY_COLORS[code]}
                        strokeWidth={2.5}
                        strokeDasharray="6 4"
                        dot={false}
                        connectNulls
                      />
                    ))}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              {/* Forecast Methodology & Key Assumptions Panel */}
              <div className="mt-4 rounded-sm border border-[#E6E6E6] bg-[#FAFAFA] p-3.5 text-[11px] text-[#575757] dark:border-[#194780]/60 dark:bg-[#09192D]/60 dark:text-[#BDD4F2]/90">
                <div className="font-bold text-[#12335C] dark:text-white">
                  Forecast Methodology &amp; Key Premises
                </div>
                <div className="mt-1.5 grid grid-cols-1 gap-2.5 md:grid-cols-3">
                  <div>
                    <strong className="text-[#12335C] dark:text-white">1. Model Architecture:</strong>{' '}
                    BR, MX &amp; CL use a walk-forward Multivariate Ridge + Damped Holt-Winters ensemble trained on 24 months of official prices, Brent crude, FX, parity gap, and seasonality. Argentina uses a domestic FADEEAC + INDEC CPI + ARS/USD regression.
                  </div>
                  <div>
                    <strong className="text-[#12335C] dark:text-white">2. Core Assumptions:</strong>{' '}
                    Baseline outlook holds spot Brent ({fmtUsd(executiveSummary?.brentUsd, 1)}/bbl) and spot FX constant over the 8-week horizon, letting delayed pass-through, parity gaps, and policy cycles converge.
                  </div>
                  <div>
                    <strong className="text-[#12335C] dark:text-white">3. Confidence Interval (80% CI):</strong>{' '}
                    Shaded range reflects empirical out-of-sample forecast error dispersion widened by horizon (√h). Policy shocks (IEPS subsidy cuts, Petrobras abrupt repricing, or ARS devaluation) may move prices outside the band.
                  </div>
                </div>
              </div>
            </section>

            {/* 5. Bottom Executive Row: Cost Benchmark Bar + Boardroom Risk Watchlist */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left: Side-by-side USD/L Bar Comparison */}
              <section className="rounded-md border border-[#E6E6E6] bg-white p-5 shadow-[0_2px_10px_rgba(18,51,92,0.04)] lg:col-span-5 dark:border-[#194780]/50 dark:bg-[#12335C]">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="h-4 w-4 text-[#194780] dark:text-[#5592DD]" />
                    <div>
                      <h3 className="text-sm font-bold text-[#12335C] dark:text-white">
                        Diesel Cost Ranking (USD / Liter)
                      </h3>
                      <p className="text-xs text-[#575757] dark:text-[#BDD4F2]/80">
                        Direct cross-country comparison at live spot FX
                      </p>
                    </div>
                  </div>
                  {executiveSummary && (
                    <span className="inline-flex items-center gap-1.5 rounded-sm bg-[#F1F7FD] px-2 py-0.5 text-[10px] font-bold text-[#194780] dark:bg-[#09192D] dark:text-[#8AB3E6]">
                      <span className="h-3 w-0 border-l-2 border-dashed border-[#194780] dark:border-[#8AB3E6]" />
                      LATAM Avg: {fmtUsd(executiveSummary.avgUsd)}/L
                    </span>
                  )}
                </div>

                <div className="h-[235px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={barData}
                      layout="vertical"
                      margin={{ top: 20, right: 28, left: 6, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                      <XAxis
                        type="number"
                        domain={[0, 'auto']}
                        tick={{ fill: tickFill, fontSize: 11 }}
                        tickFormatter={(v: number) => `$${v.toFixed(2)}`}
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={76}
                        tick={{ fill: tickFill, fontSize: 12, fontWeight: 600 }}
                        tickLine={false}
                        axisLine={false}
                      />
                      {executiveSummary && (
                        <ReferenceLine
                          x={executiveSummary.avgUsd}
                          stroke={isDark ? '#8AB3E6' : '#194780'}
                          strokeWidth={1.5}
                          strokeDasharray="4 4"
                          label={{
                            value: `Avg ${fmtUsd(executiveSummary.avgUsd)}`,
                            position: 'top',
                            fill: isDark ? '#8AB3E6' : '#194780',
                            fontSize: 10,
                            fontWeight: 700,
                          }}
                        />
                      )}
                      <Tooltip
                        formatter={(val: number) => [`$${val.toFixed(2)} / L`, 'Avg Diesel Price']}
                        contentStyle={{
                          backgroundColor: isDark ? '#09192D' : '#FFFFFF',
                          borderColor: isDark ? '#2260AC' : '#D6D6D6',
                          borderRadius: '6px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="usd" radius={[0, 4, 4, 0]} barSize={26}>
                        {barData.map((entry) => (
                          <Cell key={entry.code} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              {/* Right: Key Boardroom Takeaways & Risk Watchlist */}
              <section className="rounded-md border border-[#E6E6E6] bg-white p-5 shadow-[0_2px_10px_rgba(18,51,92,0.04)] lg:col-span-7 dark:border-[#194780]/50 dark:bg-[#12335C]">
                <div className="mb-3.5 flex items-center gap-2">
                  <Flame className="h-4 w-4 text-[#712631] dark:text-[#E38A89]" />
                  <div>
                    <h3 className="text-sm font-bold text-[#12335C] dark:text-white">
                      Key Takeaways &amp; Cost Watchlist
                    </h3>
                    <p className="text-xs text-[#575757] dark:text-[#BDD4F2]/80">
                      High-signal executive brief distilled from official market &amp; freight data
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {executiveSummary && (
                    <div className="rounded-sm border border-[#E6E6E6] bg-[#FAFAFA] p-3.5 dark:border-[#194780]/60 dark:bg-[#09192D]/60">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#12335C] dark:text-white">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#1396A7]" />
                        Regional Cost Spread
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#575757] dark:text-[#DDE9F8]">
                        <strong className="text-[#12335C] dark:text-white">{executiveSummary.cheapest.name}</strong> ({fmtUsd(executiveSummary.cheapest.currentUsd)}/L) is{' '}
                        <strong className="text-[#12335C] dark:text-white">{fmtUsd(executiveSummary.spreadUsd)}/L ({executiveSummary.spreadDiscountPct.toFixed(0)}%) cheaper</strong> than{' '}
                        <strong className="text-[#12335C] dark:text-white">{executiveSummary.priciest.name}</strong> ({fmtUsd(executiveSummary.priciest.currentUsd)}/L — {executiveSummary.spreadPremiumPct.toFixed(0)}% above {executiveSummary.cheapest.name}).
                      </p>
                    </div>
                  )}

                  <div className="rounded-sm border border-[#E6E6E6] bg-[#FAFAFA] p-3.5 dark:border-[#194780]/60 dark:bg-[#09192D]/60">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#12335C] dark:text-white">
                      <AlertTriangle className="h-3.5 w-3.5 text-[#697E44]" />
                      Oil &amp; FX Exposure Split
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#575757] dark:text-[#DDE9F8]">
                      <strong className="text-[#12335C] dark:text-white">Chile (95% parity exposure)</strong> and <strong className="text-[#12335C] dark:text-white">Mexico (42% finished imports)</strong> carry the highest global oil sensitivity, buffered respectively by the 21-day MEPCO cap and Mexico&apos;s IEPS tax stimulus.
                    </p>
                  </div>

                  {overview?.arFadeeacSummary && (
                    <div className="rounded-sm border border-[#F6D6D5] bg-[#FDF4F3] p-3.5 dark:border-[#872A35]/60 dark:bg-[#401117]/50">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#712631] dark:text-[#F6D6D5]">
                        <TrendingUp className="h-3.5 w-3.5 text-[#A12F38] dark:text-[#E38A89]" />
                        Argentina Freight Index (FADEEAC)
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#712631]/90 dark:text-[#FAEAE9]/90">
                        As a 95% domestic market (Vaca Muerta), Argentina tracks local inflation over Brent: official FADEEAC fuel is{' '}
                        <strong>{fmtPct(overview.arFadeeacSummary.combYtdPct)} YTD</strong> and total freight costs (ICT) are{' '}
                        <strong>{fmtPct(overview.arFadeeacSummary.genYtdPct)} YTD</strong> ({overview.arFadeeacSummary.latestLabel}).
                      </p>
                    </div>
                  )}

                  <div className="rounded-sm border border-[#BDD4F2] bg-[#F1F7FD] p-3.5 dark:border-[#2260AC]/60 dark:bg-[#0E2440]/80">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#194780] dark:text-[#BDD4F2]">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#2260AC] dark:text-[#5592DD]" />
                      8-Week Budget Posture
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#12335C]/90 dark:text-[#DDE9F8]">
                      Core markets (Brazil, Mexico &amp; Chile) signal{' '}
                      <strong>{fmtPct(executiveSummary?.avgCoreDelta)}</strong> average movement over the next 8 weeks —{' '}
                      {(executiveSummary?.avgCoreDelta ?? 0) > 1
                        ? 'recommend proactive freight rate hedging and shorter contract review cycles.'
                        : 'no immediate budget shock anticipated outside Argentina domestic indexation.'}
                    </p>
                  </div>
                </div>
              </section>
            </div>

            {/* 6. Documented Fuel-to-Freight Study, Operational Risk Matrix & Strategic Actions */}
            {overview?.freightStudy && overview?.riskMatrix && overview?.strategicPlaybook && (
              <FreightRiskStrategySection
                freightStudy={overview.freightStudy}
                riskMatrix={overview.riskMatrix}
                strategicPlaybook={overview.strategicPlaybook}
                horizon={8}
                executiveMode
              />
            )}
          </>
        )}

        {/* Minimal Nouryon Corporate Provenance Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E6E6] pb-6 pt-4 text-[11px] text-[#767676] dark:border-[#194780]/50 dark:text-[#8AB3E6]/75">
          <span>
            Nouryon · LATAM Logistics Intelligence · Read-Only Executive Brief (USD)
          </span>
          <span>
            Sources: ANP (Brazil), CRE/CNE (Mexico), CNE (Chile), FADEEAC &amp; INDEC (Argentina), GlobalPetrolPrices, BCB &amp; ICE Brent.
          </span>
        </footer>
      </main>
    </div>
  );
}
