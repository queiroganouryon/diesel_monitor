import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { CurrencyMode } from '../types';

interface BrazilCurrencyContextValue {
  currency: CurrencyMode;
  usdBrl: number;
  isUsd: boolean;
  symbol: string;
  unitLabel: string;
  convert: (brlValue: number | null | undefined) => number | null;
  fmt: (brlValue: number | null | undefined, digits?: number) => string;
  fmtAxis: (brlValue: number) => string;
  fmtSubunitDelta: (brlDelta: number) => string;
}

const BrazilCurrencyContext = createContext<BrazilCurrencyContextValue>({
  currency: 'LOCAL',
  usdBrl: 5.5,
  isUsd: false,
  symbol: 'R$',
  unitLabel: 'R$/L',
  convert: (v) => (v === null || v === undefined || !Number.isFinite(v) ? null : v),
  fmt: (v, digits = 2) =>
    v === null || v === undefined || !Number.isFinite(v)
      ? '—'
      : `R$ ${v.toFixed(digits).replace('.', ',')}`,
  fmtAxis: (v) => `R$ ${v.toFixed(2).replace('.', ',')}`,
  fmtSubunitDelta: (v) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1).replace('.', ',')}¢`,
});

export function BrazilCurrencyProvider({
  currency,
  usdBrl,
  children,
}: {
  currency: CurrencyMode;
  usdBrl: number;
  children: ReactNode;
}) {
  const value = useMemo<BrazilCurrencyContextValue>(() => {
    const isUsd = currency === 'USD';
    const rate = usdBrl > 0.5 ? usdBrl : 5.5;
    const symbol = isUsd ? 'US$' : 'R$';
    const unitLabel = isUsd ? 'US$/L' : 'R$/L';

    const convert = (brlValue: number | null | undefined): number | null => {
      if (brlValue === null || brlValue === undefined || !Number.isFinite(brlValue)) return null;
      return isUsd ? brlValue / rate : brlValue;
    };

    const fmt = (brlValue: number | null | undefined, digits = 2): string => {
      const v = convert(brlValue);
      if (v === null) return '—';
      return `${symbol} ${v.toFixed(digits).replace('.', ',')}`;
    };

    const fmtAxis = (brlValue: number): string => {
      const v = isUsd ? brlValue / rate : brlValue;
      return `${symbol} ${v.toFixed(2).replace('.', ',')}`;
    };

    const fmtSubunitDelta = (brlDelta: number): string => {
      const v = isUsd ? brlDelta / rate : brlDelta;
      return `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1).replace('.', ',')}${isUsd ? '¢ US' : '¢'}`;
    };

    return { currency, usdBrl: rate, isUsd, symbol, unitLabel, convert, fmt, fmtAxis, fmtSubunitDelta };
  }, [currency, usdBrl]);

  return (
    <BrazilCurrencyContext.Provider value={value}>{children}</BrazilCurrencyContext.Provider>
  );
}

export function useBrazilCurrency() {
  return useContext(BrazilCurrencyContext);
}
