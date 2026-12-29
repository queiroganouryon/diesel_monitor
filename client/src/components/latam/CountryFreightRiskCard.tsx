import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ShieldAlert,
  Truck,
} from 'lucide-react';
import type {
  CountryFreightImpact,
  CountryRiskAssessment,
  LocalizedText,
  StrategicActionItem,
} from '../../types';
import { api } from '../../lib/api';
import { useI18n } from '../../context/I18nContext';

interface CountryFreightRiskCardProps {
  country: 'BR' | 'MX' | 'CL' | 'AR';
  horizon?: 4 | 8 | 12;
  refreshTick?: number;
}

const COUNTRY_ACCENT: Record<'BR' | 'MX' | 'CL' | 'AR', string> = {
  BR: '#10B981',
  MX: '#2563EB',
  CL: '#F59E0B',
  AR: '#8B5CF6',
};

export function CountryFreightRiskCard({
  country,
  horizon = 8,
  refreshTick = 0,
}: CountryFreightRiskCardProps) {
  const { lang, tx, countryName } = useI18n();
  const [freight, setFreight] = useState<CountryFreightImpact | null>(null);
  const [risk, setRisk] = useState<CountryRiskAssessment | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getLatamOverview(horizon)
      .then((ov) => {
        if (cancelled) return;
        setFreight(ov.freightStudy?.find((f) => f.code === country) ?? null);
        setRisk(ov.riskMatrix?.find((r) => r.code === country) ?? null);
      })
      .catch((err) => console.error(`Erro freight/risk ${country}:`, err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [country, horizon, refreshTick]);

  if (loading && !freight) {
    return (
      <div className="h-44 animate-pulse rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-[#111827]" />
    );
  }

  if (!freight || !risk) return null;

  const pick = (t: LocalizedText) => t[lang];
  const accent = COUNTRY_ACCENT[country];

  const riskBadgeStyle = (level: CountryRiskAssessment['riskLevel']) => {
    if (level === 'CRITICAL') {
      return 'bg-rose-100 text-rose-800 ring-1 ring-rose-300 dark:bg-rose-500/20 dark:text-rose-200 dark:ring-rose-500/40';
    }
    if (level === 'HIGH') {
      return 'bg-amber-100 text-amber-900 ring-1 ring-amber-300 dark:bg-amber-500/20 dark:text-amber-200 dark:ring-amber-500/40';
    }
    if (level === 'MODERATE') {
      return 'bg-sky-100 text-sky-900 ring-1 ring-sky-300 dark:bg-sky-500/20 dark:text-sky-200 dark:ring-sky-500/40';
    }
    return 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-200 dark:ring-emerald-500/40';
  };

  const riskLevelLabel = (level: CountryRiskAssessment['riskLevel']) => {
    if (level === 'CRITICAL') return tx('Crítico', 'Crítico', 'Critical');
    if (level === 'HIGH') return tx('Alto', 'Alto', 'High');
    if (level === 'MODERATE') return tx('Moderado', 'Moderado', 'Moderate');
    return tx('Baixo', 'Bajo', 'Low');
  };

  const priorityBadge = (p: StrategicActionItem['priority']) => {
    if (p === 'IMMEDIATE') {
      return {
        cls: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200',
        text: tx('Ação Imediata', 'Acción Inmediata', 'Immediate'),
      };
    }
    if (p === 'SHORT_TERM') {
      return {
        cls: 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200',
        text: tx('Curto Prazo', 'Corto Plazo', 'Short-Term'),
      };
    }
    return {
      cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
      text: tx('Monitorar', 'Monitorear', 'Monitor'),
    };
  };

  const impactPos = (freight.projectedFreightImpactPct ?? 0) > 0.25;
  const impactNeg = (freight.projectedFreightImpactPct ?? 0) < -0.25;

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
            <Truck className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              {tx(
                `Impacto no Frete, Risco Operacional & Ações — ${countryName(country)}`,
                `Impacto en Flete, Riesgo Operativo y Acciones — ${countryName(country)}`,
                `Freight Impact, Operational Risk & Actions — ${countryName(country)}`
              )}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tx(
                `Peso documentado do diesel no frete rodoviário, risco nas próximas ${horizon} semanas e recomendação prática`,
                `Peso documentado del diésel en el flete vial, riesgo en las próximas ${horizon} semanas y recomendación práctica`,
                `Documented diesel share of road freight, ${horizon}-week operational cost risk, and recommended procurement actions`
              )}
            </p>
          </div>
        </div>

        <span className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold ${riskBadgeStyle(risk.riskLevel)}`}>
          <ShieldAlert className="h-3.5 w-3.5" />
          {tx('Risco Operacional:', 'Riesgo Operativo:', 'Operational Risk:')}{' '}
          {riskLevelLabel(risk.riskLevel)} ({risk.overallRiskScore}/100)
        </span>
      </div>

      {/* Top 4 Country Freight & Risk KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {tx('Peso do Diesel no Frete', 'Peso del Diésel en Flete', 'Diesel Share of Freight')}
          </span>
          <div className="mt-1.5 font-mono-num text-xl font-bold text-slate-900 dark:text-white">
            {freight.fuelShareMinPct}% – {freight.fuelShareMaxPct}%
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {tx('Média estrutural:', 'Promedio:', 'Midpoint:')}{' '}
            <strong className="text-slate-700 dark:text-slate-200">{freight.fuelShareMidPct.toFixed(1).replace('.', ',')}%</strong>
          </p>
        </div>

        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {tx('Sensibilidade do Frete', 'Sensibilidad del Flete', 'Freight Sensitivity')}
          </span>
          <div className="mt-1.5 font-mono-num text-xl font-bold text-slate-900 dark:text-white">
            +{freight.sensitivityPer10Pct.toFixed(2).replace('.', ',')}%
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {tx('no frete total a cada +10% no diesel', 'en flete total por cada +10% en diésel', 'in total freight per +10% diesel move')}
          </p>
        </div>

        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {tx(`Impacto Projetado (+${horizon}s)`, `Impacto Proyectado (+${horizon}s)`, `Est. Freight Impact (+${horizon}w)`)}
          </span>
          <div
            className={`mt-1.5 font-mono-num text-xl font-bold ${
              impactPos
                ? 'text-rose-600 dark:text-rose-400'
                : impactNeg
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-900 dark:text-white'
            }`}
          >
            {freight.projectedFreightImpactPct !== null
              ? `${freight.projectedFreightImpactPct > 0 ? '+' : ''}${freight.projectedFreightImpactPct.toFixed(2).replace('.', ',')}%`
              : '—'}
          </div>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {freight.projectedFreightImpactMinPct !== null && freight.projectedFreightImpactMaxPct !== null
              ? `${tx('Faixa:', 'Rango:', 'Range:')} ${freight.projectedFreightImpactMinPct > 0 ? '+' : ''}${freight.projectedFreightImpactMinPct.toFixed(1).replace('.', ',')}% a ${freight.projectedFreightImpactMaxPct > 0 ? '+' : ''}${freight.projectedFreightImpactMaxPct.toFixed(1).replace('.', ',')}%`
              : '—'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {tx('Matriz de Risco (Prob × Imp)', 'Matriz de Riesgo (Prob × Imp)', 'Risk Matrix (Prob × Imp)')}
          </span>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono-num">
            <span className="text-xl font-bold text-slate-900 dark:text-white">
              {risk.probabilityScore}
            </span>
            <span className="text-xs text-slate-400">×</span>
            <span className="text-xl font-bold text-slate-900 dark:text-white">
              {risk.impactScore}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {risk.costIncreaseAlert
              ? tx('Alerta de aumento operacional ativo', 'Alerta de aumento operativo activa', 'Operational cost increase alert active')
              : tx('Sem alerta crítico imediato', 'Sin alerta crítica inmediata', 'No immediate critical cost alert')}
          </p>
        </div>
      </div>

      {/* Cost Breakdown Bar + Documentation */}
      <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
            <BookOpen className="h-3.5 w-3.5 text-indigo-500" />
            {tx('Estrutura de Custo do Frete Rodoviário', 'Estructura del Flete Vial', 'Road Freight Cost Structure')}
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {tx('Fonte:', 'Fuente:', 'Source:')} <strong className="text-slate-700 dark:text-slate-200">{freight.officialSource}</strong>
          </span>
        </div>

        <div className="mt-2.5 flex h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div style={{ width: `${freight.costBreakdown.fuelPct}%`, backgroundColor: accent }} title={`Diesel: ${freight.costBreakdown.fuelPct}%`} />
          <div className="bg-slate-500" style={{ width: `${freight.costBreakdown.laborPct}%` }} title={`Mão de Obra: ${freight.costBreakdown.laborPct}%`} />
          <div className="bg-slate-400" style={{ width: `${freight.costBreakdown.maintenanceTiresPct}%` }} title={`Manutenção/Pneus: ${freight.costBreakdown.maintenanceTiresPct}%`} />
          <div className="bg-slate-300 dark:bg-slate-600" style={{ width: `${freight.costBreakdown.tollsAdminOtherPct}%` }} title={`Pedágios/Outros: ${freight.costBreakdown.tollsAdminOtherPct}%`} />
        </div>
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accent }} />
            <strong>Diesel {freight.costBreakdown.fuelPct}%</strong>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-slate-500" />
            {tx('Mão de Obra', 'Personal', 'Labor')} {freight.costBreakdown.laborPct}%
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-slate-400" />
            {tx('Manutenção/Pneus', 'Mant./Neumáticos', 'Maint./Tires')} {freight.costBreakdown.maintenanceTiresPct}%
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-slate-300 dark:bg-slate-600" />
            {tx('Pedágios/Outros', 'Peajes/Otros', 'Tolls/Other')} {freight.costBreakdown.tollsAdminOtherPct}%
          </span>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {pick(freight.methodologyNote)}
        </p>
        {freight.currencyNote && (
          <p className="mt-2 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-900 dark:text-amber-200">
            <strong>{tx('Nota Cambial:', 'Nota Cambiaria:', 'FX Note:')}</strong> {pick(freight.currencyNote)}
          </p>
        )}
      </div>

      {/* Bottom 2 Columns: Risk Drivers + Recommended Actions */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-900/30">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
            {tx('Principais Riscos nas Próximas Semanas', 'Principales Riesgos Próximas Semanas', 'Key Risks Over Next Weeks')}
          </div>
          <ul className="mt-2 space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {risk.topRiskDrivers.map((d, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                <span>{pick(d)}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-900/30">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            {tx('Ações Recomendadas (Compras & Frete)', 'Acciones Recomendadas (Compras y Flete)', 'Recommended Actions (Procurement & Freight)')}
          </div>
          <div className="mt-2 space-y-2.5">
            {risk.recommendedActions.map((act, i) => {
              const pb = priorityBadge(act.priority);
              return (
                <div key={i} className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {pick(act.title)}
                    </span>
                    <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${pb.cls}`}>
                      {pb.text}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                    {pick(act.detail)}
                  </p>
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    {tx('Impacto esperado:', 'Impacto esperado:', 'Expected impact:')} {pick(act.expectedImpact)}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
