export function formatPrice(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `R$ ${value.toFixed(digits).replace('.', ',')}`;
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('pt-BR').format(value);
}

export function formatVariation(pct: number | null | undefined): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return '—';
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(2).replace('.', ',')}%`;
}

export function formatDateBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function formatProductLabel(product: 'S10' | 'S500' | 'ALL'): string {
  if (product === 'S10') return 'Diesel S10';
  if (product === 'S500') return 'Diesel Comum (S500)';
  return 'Diesel S10 e S500';
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

const LIGHT_STOPS: { t: number; c: Rgb }[] = [
  { t: 0.0, c: { r: 21, g: 128, b: 61 } },   // #15803D emerald-700
  { t: 0.28, c: { r: 34, g: 197, b: 94 } },  // #22C55E green-500
  { t: 0.52, c: { r: 250, g: 204, b: 21 } }, // #FACC15 yellow-400
  { t: 0.76, c: { r: 249, g: 115, b: 22 } }, // #F97316 orange-500
  { t: 1.0, c: { r: 220, g: 38, b: 38 } },   // #DC2626 red-600
];

const DARK_STOPS: { t: number; c: Rgb }[] = [
  { t: 0.0, c: { r: 16, g: 185, b: 129 } },  // #10B981 emerald-500
  { t: 0.28, c: { r: 74, g: 222, b: 128 } }, // #4ADE80 green-400
  { t: 0.52, c: { r: 250, g: 204, b: 21 } }, // #FACC15 yellow-400
  { t: 0.76, c: { r: 251, g: 146, b: 60 } }, // #FB923C orange-400
  { t: 1.0, c: { r: 239, g: 68, b: 68 } },   // #EF4444 red-500
];

export function getHeatColor(
  value: number | null | undefined,
  min: number,
  max: number,
  isDark: boolean
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return isDark ? '#1E293B' : '#E2E8F0';
  }
  const stops = isDark ? DARK_STOPS : LIGHT_STOPS;
  const span = max - min;
  const t = span <= 0.0001 ? 0.5 : Math.max(0, Math.min(1, (value - min) / span));

  let low = stops[0];
  let high = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (t >= stops[i].t && t <= stops[i + 1].t) {
      low = stops[i];
      high = stops[i + 1];
      break;
    }
  }
  const localT = high.t === low.t ? 0 : (t - low.t) / (high.t - low.t);
  const r = Math.round(low.c.r + (high.c.r - low.c.r) * localT);
  const g = Math.round(low.c.g + (high.c.g - low.c.g) * localT);
  const b = Math.round(low.c.b + (high.c.b - low.c.b) * localT);
  return `rgb(${r}, ${g}, ${b})`;
}

export function getHeatGradientCss(isDark: boolean): string {
  const stops = isDark ? DARK_STOPS : LIGHT_STOPS;
  const parts = stops.map((s) => `rgb(${s.c.r}, ${s.c.g}, ${s.c.b}) ${Math.round(s.t * 100)}%`);
  return `linear-gradient(90deg, ${parts.join(', ')})`;
}

export function convertLocalPrice(
  localValue: number | null | undefined,
  mode: 'LOCAL' | 'BRL' | 'USD',
  fx?: { toUsd: number; toBrl: number } | null
): number | null {
  if (localValue === null || localValue === undefined || !Number.isFinite(localValue)) return null;
  if (mode === 'LOCAL' || !fx) return localValue;
  return mode === 'USD' ? localValue * fx.toUsd : localValue * fx.toBrl;
}

export function formatLatamPrice(
  localValue: number | null | undefined,
  mode: 'LOCAL' | 'BRL' | 'USD',
  fx?: { currency: string; symbol: string; toUsd: number; toBrl: number } | null
): string {
  const v = convertLocalPrice(localValue, mode, fx);
  if (v === null) return '—';
  if (mode === 'BRL') {
    return `R$ ${v.toFixed(2).replace('.', ',')}`;
  }
  if (mode === 'USD') {
    return `US$ ${v.toFixed(2).replace('.', ',')}`;
  }
  const currency = fx?.currency ?? 'BRL';
  const sym = fx?.symbol ?? 'R$';
  if (currency === 'CLP' || (currency === 'ARS' && v >= 100)) {
    return `${sym} ${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(Math.round(v))}`;
  }
  return `${sym} ${v.toFixed(2).replace('.', ',')}`;
}
