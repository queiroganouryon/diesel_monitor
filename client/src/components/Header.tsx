import {
  AlertCircle,
  CheckCircle2,
  FlaskConical,
  Fuel,
  Map as MapIcon,
  Moon,
  RefreshCw,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { AppTab, SyncStatus } from '../types';
import { formatDateBr, formatNumber } from '../lib/format';

interface HeaderProps {
  activeTab: AppTab;
  onChangeTab: (tab: AppTab) => void;
  syncStatus: SyncStatus | null;
  onTriggerSync: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onResetHome: () => void;
}

export function Header({
  activeTab,
  onChangeTab,
  syncStatus,
  onTriggerSync,
  isDark,
  onToggleTheme,
  onResetHome,
}: HeaderProps) {
  const isSyncing = Boolean(syncStatus?.running);
  const progressPct =
    syncStatus && syncStatus.totalFiles > 0
      ? Math.round((syncStatus.completedFiles / syncStatus.totalFiles) * 100)
      : 0;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0F172A]/90">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Left: Brand + Tab Switcher */}
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={onResetHome}
            className="group flex items-center gap-3 text-left focus:outline-none"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-emerald-400 shadow-sm transition-transform group-hover:scale-[1.03] dark:bg-emerald-500/15 dark:text-emerald-400 dark:ring-1 dark:ring-emerald-500/30">
              <Fuel className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-white">
                  Monitor Diesel Brasil
                </h1>
                <span className="hidden rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/80 sm:inline-flex dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/25">
                  ANP · IBGE · BCB
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Preços oficiais, inteligência de mercado e previsão ML
              </p>
            </div>
          </button>

          {/* Primary Tab Switcher */}
          <nav
            aria-label="Seções da plataforma"
            className="inline-flex items-center rounded-xl bg-slate-100 p-1 dark:bg-slate-800/90"
          >
            <button
              type="button"
              onClick={() => onChangeTab('map')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'map'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              Mapa &amp; Preços
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('kpis')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'kpis'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              KPIs &amp; Previsão
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('modelos')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'modelos'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
              Bateria de Modelos
              <span className="rounded bg-violet-100 px-1.5 py-0.2 text-[9px] font-bold uppercase text-violet-800 dark:bg-violet-500/20 dark:text-violet-300">
                Lab
              </span>
            </button>
          </nav>
        </div>

        {/* Right Controls */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {syncStatus && (
            <div className="flex items-center gap-2 rounded-lg border border-slate-200/90 bg-slate-50/90 px-3 py-1.5 text-xs dark:border-slate-700/80 dark:bg-slate-800/70">
              {isSyncing ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-600 dark:text-emerald-400" />
                  <div className="flex flex-col">
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {syncStatus.message}
                    </span>
                    {syncStatus.totalFiles > 1 && (
                      <div className="mt-1 h-1 w-32 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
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
                    Falha na última sincronização
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-slate-600 dark:text-slate-300">
                    Coleta ANP:{' '}
                    <strong className="font-semibold text-slate-900 tabular-nums dark:text-white">
                      {formatDateBr(syncStatus.latestCollectionDate)}
                    </strong>
                  </span>
                  <span className="hidden text-slate-300 xl:inline dark:text-slate-600">|</span>
                  <span className="hidden text-slate-500 tabular-nums xl:inline dark:text-slate-400">
                    {formatNumber(syncStatus.totalRows)} registros
                  </span>
                </>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={isSyncing}
            onClick={onTriggerSync}
            title="Atualizar dados oficiais (ANP + Banco Central + Brent + Notícias)"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">
              {isSyncing ? 'Sincronizando...' : 'Atualizar dados'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
            title={isDark ? 'Modo Claro' : 'Modo Escuro'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
