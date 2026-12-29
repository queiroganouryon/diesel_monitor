import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  ShieldAlert,
  Truck,
  X,
} from 'lucide-react';
import type {
  CountryFreightImpact,
  CountryRiskAssessment,
  LocalizedText,
  StrategicActionItem,
} from '../../types';
import { useI18n } from '../../context/I18nContext';

interface FreightRiskStrategySectionProps {
  freightStudy: CountryFreightImpact[];
  riskMatrix: CountryRiskAssessment[];
  strategicPlaybook: StrategicActionItem[];
  horizon: 4 | 8 | 12;
  /** When true, renders in Nouryon Executive Brief English-only read-only style */
  executiveMode?: boolean;
}

const COUNTRY_COLORS_STD: Record<'BR' | 'MX' | 'CL' | 'AR', string> = {
  BR: '#10B981',
  MX: '#2563EB',
  CL: '#F59E0B',
  AR: '#8B5CF6',
};

const COUNTRY_COLORS_EXEC: Record<'BR' | 'MX' | 'CL' | 'AR', string> = {
  BR: '#1396A7',
  MX: '#2B78D6',
  CL: '#697E44',
  AR: '#712631',
};

const COUNTRY_NAMES_EN: Record<'BR' | 'MX' | 'CL' | 'AR', string> = {
  BR: 'Brazil',
  MX: 'Mexico',
  CL: 'Chile',
  AR: 'Argentina',
};

export function FreightRiskStrategySection({
  freightStudy,
  riskMatrix,
  strategicPlaybook,
  horizon,
  executiveMode = false,
}: FreightRiskStrategySectionProps) {
  const { lang, tx, countryName } = useI18n();
  const [selectedDocCountry, setSelectedDocCountry] = useState<'BR' | 'MX' | 'CL' | 'AR'>('BR');
  const [inspectedRiskCountry, setInspectedRiskCountry] = useState<'BR' | 'MX' | 'CL' | 'AR' | null>(null);

  useEffect(() => {
    if (!inspectedRiskCountry) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspectedRiskCountry(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inspectedRiskCountry]);

  if (!freightStudy || freightStudy.length === 0) return null;

  const inspectedRisk = inspectedRiskCountry
    ? riskMatrix.find((r) => r.code === inspectedRiskCountry) ?? null
    : null;
  const inspectedFreight = inspectedRiskCountry
    ? freightStudy.find((f) => f.code === inspectedRiskCountry) ?? null
    : null;

  const activeLang: 'pt' | 'es' | 'en' = executiveMode ? 'en' : lang;
  const pick = (t: LocalizedText) => t[activeLang];
  const label = (pt: string, es: string, en: string) => (executiveMode ? en : tx(pt, es, en));
  const cName = (code: 'BR' | 'MX' | 'CL' | 'AR') =>
    executiveMode ? COUNTRY_NAMES_EN[code] : countryName(code);
  const colors = executiveMode ? COUNTRY_COLORS_EXEC : COUNTRY_COLORS_STD;

  const flaggedCountries = riskMatrix
    .filter((r) => r.costIncreaseAlert)
    .sort((a, b) => b.overallRiskScore - a.overallRiskScore);
  const highestRisk = [...riskMatrix].sort((a, b) => b.overallRiskScore - a.overallRiskScore)[0];
  const selectedDoc = freightStudy.find((f) => f.code === selectedDocCountry) ?? freightStudy[0];

  const cardClass = executiveMode
    ? 'rounded-md border border-[#E6E6E6] bg-white p-5 shadow-[0_2px_10px_rgba(18,51,92,0.04)] dark:border-[#194780]/50 dark:bg-[#12335C]'
    : 'rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-[#111827]';

  const headingClass = executiveMode
    ? 'text-base font-bold text-[#12335C] dark:text-white'
    : 'text-sm font-bold text-slate-900 sm:text-base dark:text-white';

  const subTextClass = executiveMode
    ? 'text-xs text-[#575757] dark:text-[#BDD4F2]/85'
    : 'text-xs text-slate-500 dark:text-slate-400';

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
    if (level === 'CRITICAL') return label('Crítico', 'Crítico', 'Critical');
    if (level === 'HIGH') return label('Alto', 'Alto', 'High');
    if (level === 'MODERATE') return label('Moderado', 'Moderado', 'Moderate');
    return label('Baixo', 'Bajo', 'Low');
  };

  const priorityBadge = (p: StrategicActionItem['priority']) => {
    if (p === 'IMMEDIATE') {
      return {
        cls: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200',
        text: label('Ação Imediata', 'Acción Inmediata', 'Immediate'),
      };
    }
    if (p === 'SHORT_TERM') {
      return {
        cls: 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200',
        text: label('Curto Prazo', 'Corto Plazo', 'Short-Term'),
      };
    }
    return {
      cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
      text: label('Monitorar', 'Monitorear', 'Monitor'),
    };
  };

  return (
    <div className="space-y-5">
      {/* 1. DOCUMENTED STUDY: FUEL SHARE IN ROAD FREIGHT & PASS-THROUGH IMPACT */}
      <section className={cardClass}>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                executiveMode
                  ? 'bg-[#EBF2FB] text-[#194780] dark:bg-[#194780]/60 dark:text-[#BDD4F2]'
                  : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400'
              }`}
            >
              <Truck className="h-4 w-4" />
            </div>
            <div>
              <h2 className={headingClass}>
                {label(
                  'Estudo Documentado: Peso do Combustível no Frete & Impacto Operacional',
                  'Estudio Documentado: Peso del Combustible en el Flete e Impacto Operativo',
                  'Documented Study: Diesel Share of Road Freight & Operational Impact'
                )}
              </h2>
              <p className={`mt-0.5 ${subTextClass}`}>
                {label(
                  `Quanto o diesel representa no custo total do frete rodoviário por país e como a variação projetada (+${horizon} sem.) impacta o orçamento logístico`,
                  `Cuánto representa el diésel en el costo total del flete vial por país y cómo la variación proyectada (+${horizon} sem.) impacta el presupuesto`,
                  `Official fuel share of total road freight cost by country and projected operational freight impact over the next ${horizon} weeks`
                )}
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold ${
              executiveMode
                ? 'bg-[#F1F7FD] text-[#194780] dark:bg-[#09192D] dark:text-[#BDD4F2]'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            ANTT · CANACAR/IMT · INE ICT · FADEEAC/UBA
          </span>
        </div>

        {/* Country Freight Impact Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr
                className={`border-b text-[10px] font-bold uppercase tracking-wider ${
                  executiveMode
                    ? 'border-[#E6E6E6] text-[#575757] dark:border-[#194780]/60 dark:text-[#8AB3E6]'
                    : 'border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400'
                }`}
              >
                <th className="py-2.5 pr-3">{label('País', 'País', 'Country')}</th>
                <th className="px-3 py-2.5 text-right">{label('Peso no Frete', 'Peso en Flete', 'Fuel Share of Freight')}</th>
                <th className="px-3 py-2.5 text-right">{label('Regra (+10% Diesel)', 'Regla (+10% Diésel)', 'Rule (+10% Diesel)')}</th>
                <th className="px-3 py-2.5 text-right">{label(`Projeção Diesel (+${horizon}s)`, `Proyección Diésel (+${horizon}s)`, `Diesel Outlook (+${horizon}w)`)}</th>
                <th className="px-3 py-2.5 text-right">{label('Impacto no Frete', 'Impacto en Flete', 'Est. Freight Impact')}</th>
                <th className="py-2.5 pl-3">{label('Composição do Custo de Frete', 'Estructura del Flete', 'Freight Cost Mix')}</th>
              </tr>
            </thead>
            <tbody
              className={`divide-y ${
                executiveMode
                  ? 'divide-[#F0F0F0] dark:divide-[#194780]/40'
                  : 'divide-slate-100 dark:divide-slate-800/80'
              }`}
            >
              {freightStudy.map((f) => {
                const isSelected = selectedDocCountry === f.code;
                const impactPos = (f.projectedFreightImpactPct ?? 0) > 0.25;
                const impactNeg = (f.projectedFreightImpactPct ?? 0) < -0.25;
                return (
                  <tr
                    key={f.code}
                    onClick={() => setSelectedDocCountry(f.code)}
                    className={`cursor-pointer transition ${
                      isSelected
                        ? executiveMode
                          ? 'bg-[#F1F7FD] dark:bg-[#0E2440]'
                          : 'bg-indigo-50/50 dark:bg-indigo-500/10'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-3 pr-3 font-bold">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-xs"
                          style={{ backgroundColor: colors[f.code] }}
                        />
                        <div>
                          <div className={executiveMode ? 'text-[#12335C] dark:text-white' : 'text-slate-900 dark:text-white'}>
                            {cName(f.code)}
                          </div>
                          <div className="text-[10px] font-normal text-slate-400">
                            {f.officialSource.split('&')[0].trim()}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {f.fuelShareMinPct}% – {f.fuelShareMaxPct}%
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {label('média', 'prom.', 'mid')} {f.fuelShareMidPct.toFixed(1)}%
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num font-semibold text-slate-700 dark:text-slate-200">
                      +{f.sensitivityPer10Pct.toFixed(2)}% {label('frete', 'flete', 'freight')}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {f.projectedFuelDeltaPct !== null
                          ? `${f.projectedFuelDeltaPct > 0 ? '+' : ''}${f.projectedFuelDeltaPct.toFixed(1)}%`
                          : '—'}
                        {f.code === 'AR' && (
                          <span className="ml-1 text-[10px] font-normal text-slate-400">(ARS)</span>
                        )}
                      </div>
                      {f.projectedDeltaUsd !== null && (
                        <div className="text-[10px] text-slate-400">
                          {f.projectedDeltaUsd >= 0 ? '+' : '-'}${Math.abs(f.projectedDeltaUsd).toFixed(2)}/L USD
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num">
                      <span
                        className={`inline-block rounded-md px-2 py-0.5 text-xs font-bold ${
                          impactPos
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                            : impactNeg
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {f.projectedFreightImpactPct !== null
                          ? `${f.projectedFreightImpactPct > 0 ? '+' : ''}${f.projectedFreightImpactPct.toFixed(2)}%`
                          : '—'}
                      </span>
                      {f.projectedFreightImpactMinPct !== null && f.projectedFreightImpactMaxPct !== null && (
                        <div className="mt-0.5 text-[10px] text-slate-400">
                          [{f.projectedFreightImpactMinPct > 0 ? '+' : ''}
                          {f.projectedFreightImpactMinPct.toFixed(1)}% a {f.projectedFreightImpactMaxPct > 0 ? '+' : ''}
                          {f.projectedFreightImpactMaxPct.toFixed(1)}%]
                        </div>
                      )}
                    </td>
                    <td className="min-w-[175px] py-3 pl-3">
                      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          title={`Diesel: ${f.costBreakdown.fuelPct}%`}
                          style={{ width: `${f.costBreakdown.fuelPct}%`, backgroundColor: colors[f.code] }}
                        />
                        <div
                          title={`Labor: ${f.costBreakdown.laborPct}%`}
                          className="bg-slate-400 dark:bg-slate-500"
                          style={{ width: `${f.costBreakdown.laborPct}%` }}
                        />
                        <div
                          title={`Maint./Tires: ${f.costBreakdown.maintenanceTiresPct}%`}
                          className="bg-slate-300 dark:bg-slate-600"
                          style={{ width: `${f.costBreakdown.maintenanceTiresPct}%` }}
                        />
                        <div
                          title={`Tolls/Admin: ${f.costBreakdown.tollsAdminOtherPct}%`}
                          className="bg-slate-200 dark:bg-slate-700"
                          style={{ width: `${f.costBreakdown.tollsAdminOtherPct}%` }}
                        />
                      </div>
                      <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                        <span>Diesel {f.costBreakdown.fuelPct}%</span>
                        <span>{label('M.O.', 'Pers.', 'Labor')} {f.costBreakdown.laborPct}%</span>
                        <span>{label('Outros', 'Otros', 'Other')} {(f.costBreakdown.maintenanceTiresPct + f.costBreakdown.tollsAdminOtherPct).toFixed(0)}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Documented Methodology Note for Selected Country */}
        {selectedDoc && (
          <div
            className={`mt-4 rounded-xl border p-3.5 text-xs ${
              executiveMode
                ? 'border-[#BDD4F2] bg-[#F1F7FD] text-[#12335C] dark:border-[#2260AC]/50 dark:bg-[#09192D]/70 dark:text-[#DDE9F8]'
                : 'border-slate-200/80 bg-slate-50/80 text-slate-700 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-300'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-xs"
                  style={{ backgroundColor: colors[selectedDoc.code] }}
                />
                {label('Documentação Técnica', 'Documentación Técnica', 'Technical Documentation')} · {cName(selectedDoc.code)}
              </strong>
              <span className="text-[11px] opacity-80">
                {label('Fonte:', 'Fuente:', 'Source:')} <strong>{selectedDoc.officialSource}</strong>
              </span>
            </div>
            <p className="mt-1.5 leading-relaxed">{pick(selectedDoc.methodologyNote)}</p>
            {selectedDoc.currencyNote && (
              <p className="mt-1.5 rounded-md bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-900 dark:text-amber-200">
                <strong>{label('Nota Cambial:', 'Nota Cambiaria:', 'FX Caveat:')}</strong> {pick(selectedDoc.currencyNote)}
              </p>
            )}
          </div>
        )}
      </section>

      {/* 2. OPERATIONAL RISK MATRIX + COUNTRY RISK WATCHLIST */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Visual 2x2 Operational Risk Matrix */}
        <section className={`${cardClass} lg:col-span-5`}>
          <div className="mb-3 flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-rose-600 dark:text-rose-400" />
              <div>
                <h3 className={headingClass}>
                  {label('Matriz de Risco Operacional', 'Matriz de Riesgo Operativo', 'Operational Cost Risk Matrix')}
                </h3>
                <p className={subTextClass}>
                  {label(
                    `Probabilidade de alta vs. impacto no frete (+${horizon} sem.)`,
                    `Probabilidad de alza vs. impacto en flete (+${horizon} sem.)`,
                    `Upside probability vs. freight cost impact (+${horizon}w)`
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* 2x2 Quadrant Grid */}
          <div className="relative mt-2 pl-7 pb-6">
            {/* Y-axis label */}
            <div className="absolute left-0 top-1/2 -translate-y-1/2 -rotate-90 origin-center text-[10px] font-bold uppercase tracking-wider text-slate-400 whitespace-nowrap">
              {label('Impacto no Frete ↑', 'Impacto Flete ↑', 'Freight Impact ↑')}
            </div>

            <div className="relative h-[235px] w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
              {/* 4 Quadrant Backgrounds */}
              <div className="grid h-full w-full grid-cols-2 grid-rows-2">
                {/* Top-Left: High Impact, Low Prob */}
                <div className="border-b border-r border-slate-200/70 bg-amber-50/45 p-2 dark:border-slate-700/70 dark:bg-amber-500/5">
                  <span className="text-[9px] font-bold uppercase text-amber-700/80 dark:text-amber-300/70">
                    {label('Alto Impacto / Vigiar', 'Alto Impacto / Vigilar', 'High Impact / Watch')}
                  </span>
                </div>
                {/* Top-Right: Critical Zone */}
                <div className="border-b border-slate-200/70 bg-rose-50/65 p-2 text-right dark:border-slate-700/70 dark:bg-rose-500/10">
                  <span className="text-[9px] font-bold uppercase text-rose-700 dark:text-rose-300">
                    {label('Zona Crítica (Ação)', 'Zona Crítica (Acción)', 'Critical Zone (Act)')}
                  </span>
                </div>
                {/* Bottom-Left: Low Risk */}
                <div className="border-r border-slate-200/70 bg-emerald-50/45 p-2 flex items-end dark:border-slate-700/70 dark:bg-emerald-500/5">
                  <span className="text-[9px] font-bold uppercase text-emerald-700/80 dark:text-emerald-300/70">
                    {label('Baixo Risco', 'Bajo Riesgo', 'Low Risk')}
                  </span>
                </div>
                {/* Bottom-Right: Moderate */}
                <div className="bg-sky-50/45 p-2 flex items-end justify-end dark:bg-sky-500/5">
                  <span className="text-[9px] font-bold uppercase text-sky-700/80 dark:text-sky-300/70">
                    {label('Pressão Moderada', 'Presión Moderada', 'Moderate Pressure')}
                  </span>
                </div>
              </div>

              {/* Plotted Country Bubbles (Clickable to inspect full breakdown!) */}
              {riskMatrix.map((r) => (
                <button
                  key={r.code}
                  type="button"
                  onClick={() => setInspectedRiskCountry(r.code)}
                  title={`${cName(r.code)} — Prob: ${r.probabilityScore}/100 · Impact: ${r.impactScore}/100 · Score: ${r.overallRiskScore}/100 (${label('Clique para detalhar', 'Haz clic para ver detalles', 'Click for details')})`}
                  style={{
                    left: `${Math.max(8, Math.min(92, r.probabilityScore))}%`,
                    bottom: `${Math.max(10, Math.min(90, r.impactScore))}%`,
                    backgroundColor: colors[r.code],
                  }}
                  className="absolute -translate-x-1/2 translate-y-1/2 flex h-10 w-10 cursor-pointer flex-col items-center justify-center rounded-full border-2 border-white text-[11px] font-extrabold text-white shadow-lg transition-transform hover:scale-115 focus:outline-none focus:ring-2 focus:ring-offset-2 dark:border-slate-900"
                >
                  <span>{r.code}</span>
                  <span className="text-[8px] font-semibold opacity-90">{r.overallRiskScore}</span>
                </button>
              ))}
            </div>

            {/* X-axis label */}
            <div className="mt-1.5 text-center text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {label(
                `Probabilidade de Alta de Custo (+${horizon} sem.) →`,
                `Probabilidad de Alza (+${horizon} sem.) →`,
                `Probability of Cost Spike (+${horizon}w) →`
              )}
            </div>
          </div>

          {/* Highest-Risk Operational Cost Alert */}
          {highestRisk && (
            <div className="mt-1 rounded-xl border border-rose-200/80 bg-rose-50/70 p-3 text-xs text-rose-950 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-100">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                {label(
                  'Maior risco de aumento operacional nas próximas semanas:',
                  'Mayor riesgo de aumento operativo en las próximas semanas:',
                  'Highest near-term operational cost increase risk:'
                )}{' '}
                <span>{cName(highestRisk.code)} ({highestRisk.overallRiskScore}/100)</span>
              </div>
              <p className="mt-1 text-[11px] opacity-90">
                {flaggedCountries.length > 0
                  ? label(
                      `Países em alerta de custo: ${flaggedCountries.map((c) => cName(c.code)).join(', ')}.`,
                      `Países en alerta de costo: ${flaggedCountries.map((c) => cName(c.code)).join(', ')}.`,
                      `Countries flagged for elevated operational cost risk: ${flaggedCountries.map((c) => cName(c.code)).join(', ')}.`
                    )
                  : label(
                      'Nenhum país em zona crítica imediata — monitoramento contínuo de câmbio e paridade.',
                      'Ningún país en zona crítica inmediata — monitoreo continuo de cambio y paridad.',
                      'No market in immediate critical zone — maintain continuous FX and parity tracking.'
                    )}
              </p>
            </div>
          )}
        </section>

        {/* Right: Country-by-Country Risk Drivers */}
        <section className={`${cardClass} lg:col-span-7`}>
          <div className="mb-3.5 flex items-center justify-between gap-2">
            <div>
              <h3 className={headingClass}>
                {label(
                  'Riscos por País nas Próximas Semanas',
                  'Riesgos por País en las Próximas Semanas',
                  'Country Risk Breakdown (Next 4–8 Weeks)'
                )}
              </h3>
              <p className={subTextClass}>
                {label(
                  'Score combinado de probabilidade (projeção, câmbio, inflação) × impacto operacional no frete',
                  'Puntaje combinado de probabilidad (proyección, cambio, inflación) × impacto operativo en flete',
                  'Composite score of upside probability (forecast, FX, CPI) × operational freight sensitivity'
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {riskMatrix.map((r) => (
              <button
                key={r.code}
                type="button"
                onClick={() => setInspectedRiskCountry(r.code)}
                className={`group flex flex-col justify-between rounded-xl border p-3.5 text-left transition ${
                  executiveMode
                    ? 'border-[#E6E6E6] bg-[#FAFAFA] hover:border-[#194780] hover:bg-[#F1F7FD] dark:border-[#194780]/60 dark:bg-[#09192D]/60 dark:hover:border-[#5592DD]'
                    : 'border-slate-200/80 bg-slate-50/60 hover:border-indigo-400 hover:bg-indigo-50/30 dark:border-slate-800 dark:bg-slate-900/40 dark:hover:border-indigo-500/60'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-xs"
                        style={{ backgroundColor: colors[r.code] }}
                      />
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {cName(r.code)}
                      </span>
                    </div>
                    <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${riskBadgeStyle(r.riskLevel)}`}>
                      {riskLevelLabel(r.riskLevel)} · {r.overallRiskScore}
                    </span>
                  </div>

                  <div className="mt-2 flex items-center gap-3 text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                    <span>
                      {label('Prob.:', 'Prob.:', 'Prob:')} <strong className="text-slate-800 dark:text-slate-200">{r.probabilityScore}</strong>
                    </span>
                    <span>
                      {label('Impacto:', 'Impacto:', 'Impact:')} <strong className="text-slate-800 dark:text-slate-200">{r.impactScore}</strong>
                    </span>
                    <span>
                      {label('Frete:', 'Flete:', 'Freight:')}{' '}
                      <strong className="text-slate-800 dark:text-slate-200">
                        {r.projectedFreightImpactPct !== null
                          ? `${r.projectedFreightImpactPct > 0 ? '+' : ''}${r.projectedFreightImpactPct.toFixed(2)}%`
                          : '—'}
                      </strong>
                    </span>
                  </div>

                  <ul className="mt-2 space-y-1.5 text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                    {r.topRiskDrivers.map((d, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                        <span>{pick(d)}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div
                  className={`mt-3 flex items-center justify-between border-t pt-2 text-[11px] font-semibold ${
                    executiveMode
                      ? 'border-[#E6E6E6] text-[#194780] dark:border-[#194780]/50 dark:text-[#8AB3E6]'
                      : 'border-slate-200/70 text-indigo-600 dark:border-slate-800 dark:text-indigo-400'
                  }`}
                >
                  <span>
                    {label(
                      'Ver decomposição completa do risco',
                      'Ver desglose completo del riesgo',
                      'Click for full risk breakdown'
                    )}
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* 3. STRATEGIC ACTION PLAYBOOK + OPTIONAL AI ADVISOR (API KEY) */}
      <section className={cardClass}>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                executiveMode
                  ? 'bg-[#EBF2FB] text-[#194780] dark:bg-[#194780]/60 dark:text-[#BDD4F2]'
                  : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400'
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
            </div>
            <div>
              <h3 className={headingClass}>
                {label(
                  'Plano de Ações Recomendadas (Compras & Logística)',
                  'Plan de Acciones Recomendadas (Compras y Logística)',
                  'Recommended Procurement & Logistics Actions'
                )}
              </h3>
              <p className={subTextClass}>
                {label(
                  'Ações práticas geradas automaticamente a partir da projeção de diesel, impacto no frete e matriz de risco',
                  'Acciones prácticas generadas automáticamente según proyección de diésel, impacto en flete y matriz de riesgo',
                  'Actionable playbook derived from live diesel forecasts, freight sensitivity, and risk scoring'
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Deterministic Strategic Actions Grid */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {strategicPlaybook.map((act, idx) => {
            const pb = priorityBadge(act.priority);
            return (
              <div
                key={`${act.country}-${idx}`}
                className={`flex flex-col justify-between rounded-xl border p-3.5 ${
                  executiveMode
                    ? 'border-[#E6E6E6] bg-[#FAFAFA] dark:border-[#194780]/60 dark:bg-[#09192D]/60'
                    : 'border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                      {act.country !== 'LATAM' && (
                        <span
                          className="h-2.5 w-2.5 rounded-xs"
                          style={{ backgroundColor: colors[act.country] }}
                        />
                      )}
                      {act.country === 'LATAM' ? 'LATAM' : cName(act.country)}
                    </span>
                    <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${pb.cls}`}>
                      {pb.text}
                    </span>
                  </div>
                  <h4 className="mt-1.5 text-xs font-bold text-slate-900 dark:text-white">
                    {pick(act.title)}
                  </h4>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                    {pick(act.detail)}
                  </p>
                </div>
                <div className="mt-2.5 border-t border-slate-200/70 pt-2 text-[11px] font-semibold text-emerald-700 dark:border-slate-700/60 dark:text-emerald-400">
                  {label('Impacto esperado:', 'Impacto esperado:', 'Expected impact:')} {pick(act.expectedImpact)}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* FULL COUNTRY RISK DECOMPOSITION MODAL */}
      {inspectedRisk && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-xs sm:p-6 print:hidden"
          onClick={() => setInspectedRiskCountry(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#0F172A]"
          >
            {/* Modal Sticky Header */}
            <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-5 py-4 backdrop-blur-md dark:border-slate-800 dark:bg-[#0F172A]/95">
              <div className="flex items-center gap-3">
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-xl text-xs font-extrabold text-white shadow-xs"
                  style={{ backgroundColor: colors[inspectedRisk.code] }}
                >
                  {inspectedRisk.code}
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      {cName(inspectedRisk.code)} —{' '}
                      {label('Raio-X Completo do Risco Operacional', 'Análisis Completo del Riesgo Operativo', 'Full Operational Risk Breakdown')}
                    </h3>
                    <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${riskBadgeStyle(inspectedRisk.riskLevel)}`}>
                      {riskLevelLabel(inspectedRisk.riskLevel)} · {inspectedRisk.overallRiskScore}/100
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {inspectedRisk.scoreBreakdown
                      ? pick(inspectedRisk.scoreBreakdown.quadrantLabel)
                      : label(`Horizonte +${horizon} semanas`, `Horizonte +${horizon} semanas`, `+${horizon}-week horizon`)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {/* Quick Country Switcher inside Modal */}
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
                  {riskMatrix.map((rm) => (
                    <button
                      key={rm.code}
                      type="button"
                      onClick={() => setInspectedRiskCountry(rm.code)}
                      className={`rounded-md px-2 py-1 font-bold transition ${
                        rm.code === inspectedRisk.code
                          ? 'text-white shadow-2xs'
                          : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                      style={rm.code === inspectedRisk.code ? { backgroundColor: colors[rm.code] } : undefined}
                    >
                      {rm.code}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedRiskCountry(null)}
                  aria-label="Close"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="space-y-5 p-5">
              {/* 1. Why it sits in this Quadrant + Formula Strip */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    {label(
                      'Por que este país está nesta posição da matriz?',
                      '¿Por qué este país se ubica en esta posición de la matriz?',
                      'Why is this country positioned here in the matrix?'
                    )}
                  </span>
                  <span className="font-mono-num rounded-md bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700">
                    Score = 55% × {inspectedRisk.probabilityScore} + 45% × {inspectedRisk.impactScore} ={' '}
                    <span className="text-indigo-600 dark:text-indigo-400">{inspectedRisk.overallRiskScore}/100</span>
                  </span>
                </div>
                {inspectedRisk.scoreBreakdown && (
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {pick(inspectedRisk.scoreBreakdown.quadrantExplanation)}
                  </p>
                )}

                {/* Threshold Scale */}
                <div className="mt-3 grid grid-cols-4 gap-1.5 text-center text-[10px] font-bold">
                  {(
                    [
                      { lvl: 'LOW', range: '0–39', lbl: label('Baixo', 'Bajo', 'Low'), cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200' },
                      { lvl: 'MODERATE', range: '40–55', lbl: label('Moderado', 'Moderado', 'Moderate'), cls: 'bg-sky-100 text-sky-900 dark:bg-sky-500/20 dark:text-sky-200' },
                      { lvl: 'HIGH', range: '56–71', lbl: label('Alto', 'Alto', 'High'), cls: 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200' },
                      { lvl: 'CRITICAL', range: '72–100', lbl: label('Crítico', 'Crítico', 'Critical'), cls: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200' },
                    ] as const
                  ).map((band) => (
                    <div
                      key={band.lvl}
                      className={`rounded-md py-1 ${band.cls} ${
                        inspectedRisk.riskLevel === band.lvl
                          ? 'ring-2 ring-slate-900 dark:ring-white'
                          : 'opacity-50'
                      }`}
                    >
                      {band.lbl} ({band.range})
                    </div>
                  ))}
                </div>
              </div>

              {/* 2. Live Market Snapshot KPIs for this Country */}
              {inspectedRisk.scoreBreakdown?.snapshot && (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                  {[
                    {
                      k: label('Preço Atual', 'Precio Actual', 'Current Price'),
                      v:
                        inspectedRisk.scoreBreakdown.snapshot.currentUsd !== null
                          ? `$${inspectedRisk.scoreBreakdown.snapshot.currentUsd.toFixed(2)}/L`
                          : '—',
                    },
                    {
                      k: label(`Projeção (+${horizon}s)`, `Proyección (+${horizon}s)`, `Outlook (+${horizon}w)`),
                      v:
                        inspectedRisk.scoreBreakdown.snapshot.forecastDeltaPct !== null
                          ? `${inspectedRisk.scoreBreakdown.snapshot.forecastDeltaPct > 0 ? '+' : ''}${inspectedRisk.scoreBreakdown.snapshot.forecastDeltaPct.toFixed(1)}%`
                          : '—',
                    },
                    {
                      k: label('Impacto Frete', 'Impacto Flete', 'Freight Impact'),
                      v:
                        inspectedRisk.projectedFreightImpactPct !== null
                          ? `${inspectedRisk.projectedFreightImpactPct > 0 ? '+' : ''}${inspectedRisk.projectedFreightImpactPct.toFixed(2)}%`
                          : '—',
                    },
                    {
                      k: label('Peso no Frete', 'Peso en Flete', 'Freight Share'),
                      v: `${inspectedRisk.scoreBreakdown.snapshot.fuelShareMidPct.toFixed(1)}%`,
                    },
                    {
                      k: label('Paridade/Imp.', 'Paridad/Imp.', 'Parity/Import'),
                      v: `${inspectedRisk.scoreBreakdown.snapshot.importDependencyPct}%`,
                    },
                    {
                      k: label('Repasse Típico', 'Traslado Típico', 'Typical Lag'),
                      v: inspectedRisk.scoreBreakdown.snapshot.typicalLagLabel,
                    },
                  ].map((m, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200/80 bg-white p-2.5 text-center dark:border-slate-800 dark:bg-slate-900/40"
                    >
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        {m.k}
                      </div>
                      <div className="mt-1 font-mono-num text-xs font-bold text-slate-900 dark:text-white">
                        {m.v}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* 3. Two-Column Factor-by-Factor Mathematical Decomposition */}
              {inspectedRisk.scoreBreakdown && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {/* Probability Axis Decomposition */}
                  <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/40">
                    <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
                      <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                          {label('Eixo X · Probabilidade de Alta', 'Eje X · Probabilidad de Alza', 'X-Axis · Upside Probability')}
                        </h4>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {label('Peso de 55% no score final', 'Peso del 55% en el puntaje final', '55% weight in overall score')}
                        </p>
                      </div>
                      <span className="font-mono-num text-lg font-extrabold text-indigo-600 dark:text-indigo-400">
                        {inspectedRisk.probabilityScore}/100
                      </span>
                    </div>

                    <div className="space-y-3">
                      {inspectedRisk.scoreBreakdown.probabilityFactors.map((f) => {
                        const pct = Math.max(0, Math.min(100, (Math.abs(f.points) / Math.max(1, f.maxPoints)) * 100));
                        return (
                          <div key={f.key} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-bold text-slate-800 dark:text-slate-100">
                                {pick(f.label)}
                              </span>
                              <span className="font-mono-num shrink-0 text-[11px]">
                                <span className="mr-1.5 text-slate-400">{f.valueLabel}</span>
                                <strong className={f.points > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500'}>
                                  {f.points >= 0 ? `+${f.points}` : f.points} pts
                                </strong>
                                <span className="text-[10px] text-slate-400">/{f.maxPoints}</span>
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                              <div
                                className="h-full rounded-full bg-indigo-500"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                              {pick(f.explanation)}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Impact Axis Decomposition */}
                  <div className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/40">
                    <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
                      <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                          {label('Eixo Y · Impacto Operacional no Frete', 'Eje Y · Impacto Operativo en Flete', 'Y-Axis · Operational Freight Impact')}
                        </h4>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {label('Peso de 45% no score final', 'Peso del 45% en el puntaje final', '45% weight in overall score')}
                        </p>
                      </div>
                      <span className="font-mono-num text-lg font-extrabold text-rose-600 dark:text-rose-400">
                        {inspectedRisk.impactScore}/100
                      </span>
                    </div>

                    <div className="space-y-3">
                      {inspectedRisk.scoreBreakdown.impactFactors.map((f) => {
                        const pct = Math.max(0, Math.min(100, (Math.abs(f.points) / Math.max(1, f.maxPoints)) * 100));
                        return (
                          <div key={f.key} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-bold text-slate-800 dark:text-slate-100">
                                {pick(f.label)}
                              </span>
                              <span className="font-mono-num shrink-0 text-[11px]">
                                <span className="mr-1.5 text-slate-400">{f.valueLabel}</span>
                                <strong
                                  className={
                                    f.points < 0
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : f.points > 0
                                        ? 'text-amber-700 dark:text-amber-400'
                                        : 'text-slate-500'
                                  }
                                >
                                  {f.points >= 0 ? `+${f.points}` : f.points} pts
                                </strong>
                                <span className="text-[10px] text-slate-400">/{f.maxPoints}</span>
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                              <div
                                className={`h-full rounded-full ${f.points < 0 ? 'bg-emerald-500' : 'bg-amber-500'}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                              {pick(f.explanation)}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* 4. Structural Mechanism + Recommended Actions for this Country */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {inspectedRisk.scoreBreakdown?.snapshot && (
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900/40">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {label('Regime de Preço & Amortecedores', 'Régimen de Precio y Amortiguadores', 'Pricing Regime & Policy Cushions')}
                    </div>
                    <div className="mt-2 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                      <div>
                        <strong>{label('Regime:', 'Régimen:', 'Regime:')}</strong> {inspectedRisk.scoreBreakdown.snapshot.pricingRegime}
                      </div>
                      <div>
                        <strong>{label('Amortecedor:', 'Amortiguador:', 'Cushion:')}</strong> {inspectedRisk.scoreBreakdown.snapshot.cushionMechanism}
                      </div>
                      {inspectedFreight && (
                        <div>
                          <strong>{label('Fonte Frete:', 'Fuente Flete:', 'Freight Source:')}</strong> {inspectedFreight.officialSource}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 text-xs dark:border-emerald-500/25 dark:bg-emerald-500/10">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-900 dark:text-emerald-200">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {label('Ação Recomendada para este País', 'Acción Recomendada para este País', 'Recommended Action for This Country')}
                  </div>
                  <div className="mt-2 space-y-2">
                    {inspectedRisk.recommendedActions.map((a, idx) => (
                      <div key={idx} className="text-[11px]">
                        <div className="font-bold text-slate-900 dark:text-white">{pick(a.title)}</div>
                        <p className="mt-0.5 leading-snug text-slate-600 dark:text-slate-300">{pick(a.detail)}</p>
                        <p className="mt-1 font-semibold text-emerald-700 dark:text-emerald-400">{pick(a.expectedImpact)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
