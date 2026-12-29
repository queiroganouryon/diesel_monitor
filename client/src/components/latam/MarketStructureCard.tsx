import { Factory, Globe, Scale, Shield, Timer } from 'lucide-react';
import type { CountryMarketProfile } from '../../types';
import { useI18n } from '../../context/I18nContext';

interface MarketStructureCardProps {
  profile: CountryMarketProfile;
  countryName: string;
}

export function MarketStructureCard({ profile, countryName }: MarketStructureCardProps) {
  const { tx, translateMarketProfile, countryName: localizeCountry } = useI18n();
  const p = translateMarketProfile(profile);
  const displayCountry = localizeCountry(profile.code) || countryName;

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-[240px] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Factory className="h-3.5 w-3.5" />
            </span>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              {tx(
                'Estrutura de Oferta & Formação de Preço',
                'Estructura de Oferta y Formación de Precio',
                'Supply Structure & Price Formation'
              )}{' '}
              · {displayCountry}
            </h3>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              {p.supplySourceNote}
            </span>
          </div>

          {/* Domestic vs Import Horizontal Split Bar */}
          <div className="mt-2.5">
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold tabular-nums">
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                {tx('Produção Interna:', 'Producción Local:', 'Domestic Supply:')}{' '}
                {p.domesticSupplyPct}%
              </span>
              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                {tx('Exposição Importada:', 'Exposición Importada:', 'Import Dependency:')}{' '}
                {p.importDependencyPct}%
                <span className="h-2 w-2 rounded-full bg-amber-500" />
              </span>
            </div>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              {p.domesticSupplyPct > 0 && (
                <div
                  className="bg-emerald-500 transition-all duration-500"
                  style={{ width: `${p.domesticSupplyPct}%` }}
                />
              )}
              {p.importDependencyPct > 0 && (
                <div
                  className="bg-amber-500 transition-all duration-500"
                  style={{ width: `${p.importDependencyPct}%` }}
                />
              )}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {p.supplyBreakdownNote}
            </p>
          </div>
        </div>

        {/* 3 Compact Logistics Buying Pill Badges */}
        <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-3 xl:w-auto xl:min-w-[540px]">
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/50">
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
              <Shield className="h-3 w-3 text-sky-500" />
              {tx('Amortecedor / Regime', 'Amortiguador / Régimen', 'Cushion / Regime')}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold leading-snug text-slate-800 dark:text-slate-100">
              {p.cushionMechanism}
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/50">
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
              <Timer className="h-3 w-3 text-amber-500" />
              {tx('Repasse & Elasticidade', 'Traslado y Elasticidad', 'Pass-Through & Lag')}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold leading-snug text-slate-800 tabular-nums dark:text-slate-100">
              {p.typicalLagLabel}
              {p.empiricalBeta4w !== null && (
                <span className="ml-1 font-mono-num text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                  (β 4{tx('s', 's', 'w')} = {p.empiricalBeta4w.toFixed(2).replace('.', ',')})
                </span>
              )}
            </div>
            {p.dominantLagWeeks !== null && p.dominantLagCorr !== null && (
              <div className="text-[10px] text-slate-400 tabular-nums">
                {tx('Pico empírico:', 'Pico empírico:', 'Empirical peak:')} Lag{' '}
                {p.dominantLagWeeks}
                {tx('s', 's', 'w')} (r={p.dominantLagCorr.toFixed(2).replace('.', ',')})
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/50">
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
              <Scale className="h-3 w-3 text-violet-500" />
              {tx('Referência Compras', 'Referencia Compras', 'Procurement Benchmark')}
            </div>
            <div className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold leading-snug text-slate-800 dark:text-slate-100">
              <Globe className="h-3 w-3 shrink-0 text-slate-400" />
              <span>{p.logisticsBenchmark}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
