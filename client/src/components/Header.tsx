import {
  AlertCircle,
  BookOpen,
  Briefcase,
  CheckCircle2,
  FlaskConical,
  Fuel,
  Globe2,
  Languages,
  Map as MapIcon,
  Moon,
  RefreshCw,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { AppTab, CountryScope, CurrencyMode, SyncStatus } from '../types';
import { formatDateBr, formatNumber } from '../lib/format';
import { useI18n, type AppLang } from '../context/I18nContext';

interface HeaderProps {
  country: CountryScope;
  onChangeCountry: (country: CountryScope) => void;
  currency: CurrencyMode;
  onChangeCurrency: (currency: CurrencyMode) => void;
  activeTab: AppTab;
  onChangeTab: (tab: AppTab) => void;
  syncStatus: SyncStatus | null;
  onTriggerSync: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenGuide: () => void;
  onResetHome: () => void;
}

const COUNTRY_CODES: { code: CountryScope; badge: string }[] = [
  { code: 'BR', badge: 'BR' },
  { code: 'MX', badge: 'MX' },
  { code: 'CL', badge: 'CL' },
  { code: 'AR', badge: 'AR' },
  { code: 'LATAM', badge: '4P' },
];

const LANG_OPTIONS: { value: AppLang; label: string; title: string }[] = [
  { value: 'pt', label: 'PT', title: 'Português' },
  { value: 'es', label: 'ES', title: 'Español' },
  { value: 'en', label: 'EN', title: 'English' },
];

export function Header({
  country,
  onChangeCountry,
  currency,
  onChangeCurrency,
  activeTab,
  onChangeTab,
  syncStatus,
  onTriggerSync,
  isDark,
  onToggleTheme,
  onOpenGuide,
  onResetHome,
}: HeaderProps) {
  const { lang, setLang, tx, countryName } = useI18n();
  const isSyncing = Boolean(syncStatus?.running);
  const progressPct =
    syncStatus && syncStatus.totalFiles > 0
      ? Math.round((syncStatus.completedFiles / syncStatus.totalFiles) * 100)
      : 0;

  const currencyOptions: { value: CurrencyMode; label: string }[] = [
    { value: 'LOCAL', label: tx('Local', 'Local', 'Local') },
    { value: 'BRL', label: 'R$' },
    { value: 'USD', label: 'US$' },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0F172A]/90">
      <div className="mx-auto max-w-[1440px] px-4 py-2.5 sm:px-6">
        {/* Top Row: Brand + Right Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Brand */}
          <button
            type="button"
            onClick={onResetHome}
            className="group flex items-center gap-2.5 text-left focus:outline-none"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-emerald-400 shadow-sm transition-transform group-hover:scale-[1.03] dark:bg-emerald-500/15 dark:text-emerald-400 dark:ring-1 dark:ring-emerald-500/30">
              <Fuel className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                  {tx('Monitor Diesel LATAM', 'Monitor Diésel LATAM', 'LATAM Diesel Monitor')}
                </h1>
                <span className="hidden rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200/80 sm:inline-flex dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/25">
                  ANP · CRE · CNE · BCB
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {tx(
                  'Preços oficiais do diesel, mapas e inteligência preditiva',
                  'Precios oficiales del diésel, mapas e inteligencia predictiva',
                  'Official diesel prices, interactive maps & predictive intelligence'
                )}
              </p>
            </div>
          </button>

          {/* Right Controls: Language + Global Currency + Sync + Guide + Theme */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Language Toggle (PT | ES | EN) */}
            <div
              role="group"
              aria-label={tx('Idioma da interface', 'Idioma de la interfaz', 'Interface language')}
              title={tx(
                'Alterar idioma (Português / Español / English)',
                'Cambiar idioma (Português / Español / English)',
                'Switch language (Português / Español / English)'
              )}
              className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200/90 bg-slate-100/90 p-0.5 text-[11px] dark:border-slate-700/80 dark:bg-slate-800/90"
            >
              <Languages className="ml-1.5 mr-0.5 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  title={opt.title}
                  onClick={() => setLang(opt.value)}
                  className={`rounded-md px-1.5 py-1 font-bold transition ${
                    lang === opt.value
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Global Currency Switcher */}
            <div
              role="group"
              aria-label={tx('Moeda de exibição', 'Moneda de visualización', 'Display currency')}
              title={tx(
                'Alterar moeda de exibição (Local / Real / Dólar)',
                'Cambiar moneda (Local / Real / Dólar)',
                'Switch display currency (Local / BRL / USD)'
              )}
              className="inline-flex items-center rounded-lg border border-slate-200/90 bg-slate-100/90 p-0.5 text-[11px] dark:border-slate-700/80 dark:bg-slate-800/90"
            >
              {currencyOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeCurrency(opt.value)}
                  className={`rounded-md px-2 py-1 font-bold transition ${
                    currency === opt.value
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {country === 'BR' && syncStatus && (
              <div className="hidden items-center gap-2 rounded-lg border border-slate-200/90 bg-slate-50/90 px-2.5 py-1 text-[11px] xl:flex dark:border-slate-700/80 dark:bg-slate-800/70">
                {isSyncing ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-600 dark:text-emerald-400" />
                    <div className="flex flex-col">
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {syncStatus.message}
                      </span>
                      {syncStatus.totalFiles > 1 && (
                        <div className="mt-1 h-1 w-28 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                          <div
                            className="h-full bg-emerald-500 transition-all duration-300"
                            style={{ width: `${Math.max(8, progressPct)}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </>
                ) : syncStatus.phase === 'error' ? (
                  <>
                    <AlertCircle className="h-3.5 w-3.5 text-rose-500" />
                    <span className="font-medium text-rose-600 dark:text-rose-400">
                      {tx('Erro sync', 'Error sync', 'Sync error')}
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-slate-600 dark:text-slate-300">
                      ANP:{' '}
                      <strong className="font-semibold text-slate-900 tabular-nums dark:text-white">
                        {formatDateBr(syncStatus.latestCollectionDate)}
                      </strong>
                    </span>
                    <span className="text-slate-300 dark:text-slate-600">|</span>
                    <span className="text-slate-500 tabular-nums dark:text-slate-400">
                      {formatNumber(syncStatus.totalRows)} {tx('reg.', 'reg.', 'rows')}
                    </span>
                  </>
                )}
              </div>
            )}

            <a
              href={`${(import.meta.env.BASE_URL || '/').replace(/\/?$/, '/')}executive`}
              target="_blank"
              rel="noreferrer"
              title={tx(
                'Abrir painel executivo separado (somente leitura · Inglês · USD)',
                'Abrir panel ejecutivo separado (solo lectura · Inglés · USD)',
                'Open standalone Executive Brief (read-only · English · USD)'
              )}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <Briefcase className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden md:inline">Executive</span>
            </a>

            <button
              type="button"
              onClick={onOpenGuide}
              title={tx(
                'Abrir guia interativo (Walkthrough do sistema)',
                'Abrir guía interactiva (Recorrido del sistema)',
                'Open interactive guide (System walkthrough)'
              )}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200/90 bg-emerald-50/80 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 shadow-2xs transition hover:border-emerald-300 hover:bg-emerald-100/90 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>{tx('Guia', 'Guía', 'Guide')}</span>
            </button>

            <button
              type="button"
              disabled={isSyncing}
              onClick={onTriggerSync}
              title={tx('Atualizar dados oficiais', 'Actualizar datos oficiales', 'Refresh official data')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">
                {isSyncing
                  ? tx('Atualizando...', 'Actualizando...', 'Syncing...')
                  : tx('Atualizar', 'Actualizar', 'Refresh')}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                isDark
                  ? tx('Alternar para modo claro', 'Cambiar a modo claro', 'Switch to light mode')
                  : tx('Alternar para modo escuro', 'Cambiar a modo oscuro', 'Switch to dark mode')
              }
              title={
                isDark
                  ? tx('Modo Claro', 'Modo Claro', 'Light Mode')
                  : tx('Modo Escuro', 'Modo Oscuro', 'Dark Mode')
              }
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Second Row: Country Switcher + Section Tabs */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
          {/* Country Switcher */}
          <nav
            aria-label={tx('Selecionar país', 'Seleccionar país', 'Select country')}
            className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-slate-100/90 p-1 dark:bg-slate-800/90"
          >
            {COUNTRY_CODES.map((c) => {
              const active = country === c.code;
              const isLatam = c.code === 'LATAM';
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => onChangeCountry(c.code)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    active
                      ? isLatam
                        ? 'bg-emerald-600 text-white shadow-xs dark:bg-emerald-500'
                        : 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {isLatam ? (
                    <Globe2 className="h-3.5 w-3.5" />
                  ) : (
                    <span
                      className={`rounded px-1 py-0.2 text-[9px] font-extrabold uppercase ${
                        active
                          ? 'bg-slate-900 text-white dark:bg-emerald-500/25 dark:text-emerald-300'
                          : 'bg-slate-200/90 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {c.badge}
                    </span>
                  )}
                  <span>{countryName(c.code)}</span>
                </button>
              );
            })}
          </nav>

          {/* Sub-Tabs (Shown when inside a specific country; hidden in LATAM Overview) */}
          {country !== 'LATAM' && (
            <nav
              aria-label={tx('Seções da plataforma', 'Secciones de la plataforma', 'Platform sections')}
              className="inline-flex items-center rounded-xl bg-slate-100/90 p-1 dark:bg-slate-800/90"
            >
              <button
                type="button"
                onClick={() => onChangeTab('map')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  activeTab === 'map'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                {tx('Mapa & Preços', 'Mapa y Precios', 'Map & Prices')}
              </button>
              <button
                type="button"
                onClick={() => onChangeTab('kpis')}
                title={tx(
                  'Visão de Negócio / BI: KPIs de mercado, resposta da previsão, simulador e influência dos fatores',
                  'Vista de Negocio / BI: KPIs de mercado, pronóstico, simulador e influencia de factores',
                  'Business / BI View: market KPIs, price forecast, simulator & driver influence'
                )}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  activeTab === 'kpis'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                {tx('KPIs & Previsão', 'KPIs y Pronóstico', 'KPIs & Forecast')}
              </button>
              <button
                type="button"
                onClick={() => onChangeTab(country === 'BR' ? 'modelos' : 'ml')}
                title={tx(
                  'Visão de Engenharia ML: métricas de erro (MAPE/RMSE/R²), backtest walk-forward e comparação de modelos',
                  'Vista de Ingeniería ML: métricas de error (MAPE/RMSE/R²), backtest y comparación de modelos',
                  'ML Engineering View: error metrics (MAPE/RMSE/R²), walk-forward backtest & model benchmark'
                )}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  activeTab === 'modelos' || activeTab === 'ml'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <FlaskConical className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                {tx('Engenharia ML', 'Ingeniería ML', 'ML Engineering')}
                <span className="rounded bg-violet-100 px-1.5 py-0.2 text-[9px] font-bold uppercase text-violet-800 dark:bg-violet-500/20 dark:text-violet-300">
                  {country === 'BR' ? 'Lab' : 'ML'}
                </span>
              </button>
            </nav>
          )}
        </div>
      </div>
    </header>
  );
}
