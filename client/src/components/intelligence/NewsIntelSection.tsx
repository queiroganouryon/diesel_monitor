import { useState } from 'react';
import {
  BookmarkPlus,
  ExternalLink,
  Flame,
  Newspaper,
  Pin,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  NewsDriverKey,
  NewsFeedItem,
  NewsIntelligenceResponse,
  NewsSentiment,
} from '../../types';
import { formatDateBr, formatVariation } from '../../lib/format';

interface NewsIntelSectionProps {
  data: NewsIntelligenceResponse | null;
  loading: boolean;
  driverFilter: string;
  sentimentFilter: string;
  onChangeDriverFilter: (d: string) => void;
  onChangeSentimentFilter: (s: string) => void;
  onCreateEvent: (payload: {
    eventDate: string;
    title: string;
    driver: NewsDriverKey;
    sentiment: NewsSentiment;
    notes?: string;
    impactPct?: number | null;
    url?: string | null;
  }) => Promise<void>;
  onDeleteEvent: (id: number) => Promise<void>;
}

const DRIVER_OPTIONS: { value: NewsDriverKey; label: string }[] = [
  { value: 'petrobras', label: 'Petrobras & Refinarias' },
  { value: 'brent', label: 'Petróleo Brent & OPEP' },
  { value: 'dolar', label: 'Dólar & Câmbio' },
  { value: 'impostos', label: 'Impostos & ICMS' },
  { value: 'biodiesel', label: 'Biodiesel & Mistura' },
  { value: 'logistica', label: 'Logística & Safra' },
];

export function NewsIntelSection({
  data,
  loading,
  driverFilter,
  sentimentFilter,
  onChangeDriverFilter,
  onChangeSentimentFilter,
  onCreateEvent,
  onDeleteEvent,
}: NewsIntelSectionProps) {
  const [title, setTitle] = useState('');
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [driver, setDriver] = useState<NewsDriverKey>('petrobras');
  const [sentiment, setSentiment] = useState<NewsSentiment>('alta');
  const [impactPct, setImpactPct] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pinnedId, setPinnedId] = useState<number | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      const parsedImpact = impactPct.trim()
        ? Number.parseFloat(impactPct.replace(',', '.'))
        : null;
      await onCreateEvent({
        eventDate,
        title: title.trim(),
        driver,
        sentiment,
        notes: notes.trim() || undefined,
        impactPct: parsedImpact !== null && Number.isFinite(parsedImpact) ? parsedImpact : null,
      });
      setTitle('');
      setImpactPct('');
      setNotes('');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePinNews = async (item: NewsFeedItem) => {
    setPinnedId(item.id);
    try {
      await onCreateEvent({
        eventDate: item.publishedAt,
        title: item.title,
        driver: item.driver,
        sentiment: item.sentiment,
        notes: `Notícia fixada · Fonte: ${item.source}`,
        url: item.url,
      });
    } finally {
      setPinnedId(null);
    }
  };

  const drivers = data?.driversSummary ?? [];
  const feed = data?.feed ?? [];
  const customEvents = data?.customEvents ?? [];

  return (
    <div className="space-y-5">
      {/* 1. Driver Impact Overview Grid */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
              <Flame className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                Radar de Drivers nas Notícias &amp; Impacto Observado
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Classificação automática de Agência Brasil + Google News cruzada com a variação real do diesel nas 2 semanas seguintes
              </p>
            </div>
          </div>

          {driverFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => onChangeDriverFilter('ALL')}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Limpar filtro de tema
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {drivers.map((d) => {
            const active = driverFilter === d.key;
            const total = Math.max(1, d.count);
            const altaW = (d.alta / total) * 100;
            const quedaW = (d.queda / total) * 100;
            const neutroW = Math.max(0, 100 - altaW - quedaW);

            return (
              <button
                key={d.key}
                type="button"
                onClick={() => onChangeDriverFilter(active ? 'ALL' : d.key)}
                className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition ${
                  active
                    ? 'border-emerald-500 bg-emerald-50/50 ring-1 ring-emerald-500/30 dark:border-emerald-400 dark:bg-emerald-500/10'
                    : 'border-slate-200/80 bg-slate-50/60 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/40 dark:hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {d.label}
                    </span>
                    <span className="font-mono-num shrink-0 rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700">
                      {d.count} {d.count === 1 ? 'menção' : 'menções'}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                    {d.description}
                  </p>
                </div>

                <div className="mt-3 space-y-2">
                  {/* Sentiment split bar */}
                  <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div className="bg-rose-500" style={{ width: `${altaW}%` }} title={`Alta: ${d.alta}`} />
                    <div className="bg-slate-300 dark:bg-slate-600" style={{ width: `${neutroW}%` }} title={`Neutro: ${d.neutro}`} />
                    <div className="bg-emerald-500" style={{ width: `${quedaW}%` }} title={`Queda: ${d.queda}`} />
                  </div>

                  <div className="flex items-center justify-between text-[10px]">
                    <span
                      className={`font-bold ${
                        d.predominant === 'alta'
                          ? 'text-rose-600 dark:text-rose-400'
                          : d.predominant === 'queda'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {d.predominant === 'alta'
                        ? 'Viés: Alta'
                        : d.predominant === 'queda'
                          ? 'Viés: Queda'
                          : 'Viés: Neutro'}{' '}
                      ({d.alta}↑ / {d.queda}↓)
                    </span>

                    {d.avgObservedMovePct !== null ? (
                      <span className="font-mono-num text-slate-600 dark:text-slate-300">
                        2 sem. após:{' '}
                        <strong
                          className={
                            d.avgObservedMovePct > 0.1
                              ? 'text-rose-600 dark:text-rose-400'
                              : d.avgObservedMovePct < -0.1
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : ''
                          }
                        >
                          {formatVariation(d.avgObservedMovePct)}
                        </strong>
                      </span>
                    ) : (
                      <span className="text-slate-400">Amostra recente</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. News Feed (7 cols) + Custom Events Notebook (5 cols) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Live News Feed */}
        <section className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 xl:col-span-7 dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Newspaper className="h-4 w-4 text-slate-600 dark:text-slate-300" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Notícias Monitoradas (Agência Brasil &amp; Mercado)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Clique em &ldquo;Fixar no gráfico&rdquo; para marcar qualquer notícia na linha do tempo preditiva
                </p>
              </div>
            </div>

            {/* Sentiment filter */}
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
              {(
                [
                  ['ALL', 'Todas'],
                  ['alta', 'Alta ↑'],
                  ['queda', 'Queda ↓'],
                  ['neutro', 'Neutro'],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onChangeSentimentFilter(val)}
                  className={`rounded-lg px-2 py-1 font-semibold transition ${
                    sentimentFilter === val
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="thin-scroll max-h-[470px] space-y-2.5 overflow-y-auto pr-1">
            {loading && feed.length === 0 ? (
              Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70"
                />
              ))
            ) : feed.length === 0 ? (
              <div className="rounded-xl bg-slate-50 p-8 text-center text-xs text-slate-500 dark:bg-slate-900/40 dark:text-slate-400">
                Nenhuma notícia encontrada para essa combinação de tema e direção.
              </div>
            ) : (
              feed.map((item) => (
                <article
                  key={item.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/60 p-3 transition hover:border-slate-200 hover:bg-white dark:border-slate-800/80 dark:bg-slate-900/40 dark:hover:border-slate-700 dark:hover:bg-slate-800/60"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {item.driverShort}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-bold ${
                            item.sentiment === 'alta'
                              ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                              : item.sentiment === 'queda'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {item.sentiment === 'alta'
                            ? 'Pressão de Alta'
                            : item.sentiment === 'queda'
                              ? 'Pressão de Queda'
                              : 'Informativo'}
                        </span>
                        <span className="text-slate-400">
                          {item.source} · {formatDateBr(item.publishedAt)}
                        </span>
                      </div>

                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1.5 inline-flex items-start gap-1 text-xs font-semibold leading-snug text-slate-900 hover:text-emerald-700 dark:text-slate-100 dark:hover:text-emerald-400"
                      >
                        <span>{item.title}</span>
                        <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 opacity-60" />
                      </a>
                    </div>

                    <button
                      type="button"
                      disabled={pinnedId === item.id}
                      onClick={() => handlePinNews(item)}
                      title="Fixar esta notícia como marcador no gráfico preditivo"
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-violet-500/40 dark:hover:bg-violet-500/15 dark:hover:text-violet-300"
                    >
                      <Pin className="h-3 w-3" />
                      {pinnedId === item.id ? 'Fixando...' : 'Fixar'}
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>

        {/* User Intelligence Notebook (Custom Events saved in SQLite) */}
        <section className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 xl:col-span-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-3.5 flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400">
              <BookmarkPlus className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Caderno de Eventos &amp; Fatores Registrados
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Registre reajustes, mudanças de ICMS ou alertas próprios — salvos no SQLite e marcados no gráfico
              </p>
            </div>
          </div>

          {/* Add Custom Event Form */}
          <form
            onSubmit={handleSubmit}
            className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50"
          >
            <div>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Reajuste Petrobras +R$ 0,22/L ou Alta do ICMS ad rem"
                className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <select
                value={driver}
                onChange={(e) => setDriver(e.target.value as NewsDriverKey)}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {DRIVER_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={sentiment}
                onChange={(e) => setSentiment(e.target.value as NewsSentiment)}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="alta">Pressão de Alta ↑</option>
                <option value="queda">Pressão de Queda ↓</option>
                <option value="neutro">Neutro / Observação</option>
              </select>
              <input
                type="text"
                value={impactPct}
                onChange={(e) => setImpactPct(e.target.value)}
                placeholder="Impacto % (opcional)"
                className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500"
              />
            </div>

            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notas analíticas (opcional)..."
              className="w-full resize-none rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500"
            />

            <button
              type="submit"
              disabled={submitting || !title.trim()}
              className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-violet-600 text-xs font-semibold text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {submitting ? 'Salvando...' : 'Registrar evento no gráfico'}
            </button>
          </form>

          {/* Saved Custom Events List */}
          <div className="thin-scroll mt-3.5 max-h-[250px] flex-1 space-y-2 overflow-y-auto pr-1">
            {customEvents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-[11px] text-slate-400 dark:border-slate-800">
                Nenhum evento manual registrado ainda. Use o formulário acima ou clique em{' '}
                <strong>&ldquo;Fixar&rdquo;</strong> em qualquer notícia ao lado.
              </div>
            ) : (
              customEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-violet-200/70 bg-violet-50/40 p-2.5 text-xs dark:border-violet-500/20 dark:bg-violet-500/10"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="font-mono-num font-bold text-violet-700 dark:text-violet-300">
                        {formatDateBr(ev.eventDate)}
                      </span>
                      <span className="rounded bg-white/90 px-1.5 py-0.2 font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {ev.driverShort}
                      </span>
                      {ev.impactPct !== null && (
                        <span className="font-mono-num font-bold text-slate-700 dark:text-slate-200">
                          {ev.impactPct > 0 ? '+' : ''}
                          {ev.impactPct.toFixed(1).replace('.', ',')}%
                        </span>
                      )}
                    </div>
                    <div className="mt-1 font-semibold text-slate-900 dark:text-white">
                      {ev.title}
                    </div>
                    {ev.notes && (
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {ev.notes}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteEvent(ev.id)}
                    aria-label="Excluir anotação"
                    title="Remover evento"
                    className="rounded-lg p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
