import { useEffect, useMemo, useRef, useState } from 'react';
import { geoMercator, geoPath } from 'd3-geo';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { ArrowLeft, Loader2, MapPin, Minus, Plus, RotateCcw } from 'lucide-react';
import type {
  CurrencyMode,
  FxCountryRate,
  LatamCountryCode,
  LatamCountryMeta,
  LatamMapItem,
} from '../../types';
import { fetchLatamMesh } from '../../lib/api';
import {
  formatLatamPrice,
  formatNumber,
  getHeatColor,
  getHeatGradientCss,
} from '../../lib/format';

interface LatamMapProps {
  country: LatamCountryCode;
  meta: LatamCountryMeta;
  currency: CurrencyMode;
  fxRate: FxCountryRate;
  items: LatamMapItem[];
  domain: { min: number; max: number; avg: number } | null;
  coveredCount: number;
  totalEntities: number;
  selectedAdmin1Code?: string;
  highlightedCode: string | null;
  isDark: boolean;
  loading: boolean;
  onHighlightChange: (code: string | null) => void;
  onSelectAdmin1: (code?: string) => void;
}

const MAP_WIDTH = 740;
const MAP_HEIGHT = 600;

interface GeoProps {
  code: string;
  name: string;
  shortName: string;
}

export function LatamMap({
  country,
  meta,
  currency,
  fxRate,
  items,
  domain,
  coveredCount,
  totalEntities,
  selectedAdmin1Code,
  highlightedCode,
  isDark,
  loading,
  onHighlightChange,
  onSelectAdmin1,
}: LatamMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);

  const [geo, setGeo] = useState<FeatureCollection<Geometry, GeoProps> | null>(null);
  const [meshLoading, setMeshLoading] = useState(false);
  const [meshError, setMeshError] = useState<string | null>(null);
  const [zoomTransform, setZoomTransform] = useState<ZoomTransform>(zoomIdentity);
  const [tooltip, setTooltip] = useState<{ item: LatamMapItem; x: number; y: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setMeshLoading(true);
    setMeshError(null);
    fetchLatamMesh(country)
      .then((fc) => {
        if (!cancelled) setGeo(fc as FeatureCollection<Geometry, GeoProps>);
      })
      .catch((err) => {
        if (!cancelled) {
          setMeshError(err instanceof Error ? err.message : 'Erro ao carregar malha geográfica');
        }
      })
      .finally(() => {
        if (!cancelled) setMeshLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [country]);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const z = zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 12])
      .translateExtent([
        [-140, -120],
        [MAP_WIDTH + 140, MAP_HEIGHT + 120],
      ])
      .on('zoom', (event) => setZoomTransform(event.transform));
    zoomRef.current = z;
    const sel = select(svgEl);
    sel.call(z);
    sel.call(z.transform, zoomIdentity);
    setZoomTransform(zoomIdentity);
    return () => {
      sel.on('.zoom', null);
    };
  }, [country]);

  const itemByCode = useMemo(() => new Map(items.map((i) => [i.code, i])), [items]);

  const renderedFeatures = useMemo(() => {
    if (!geo || geo.features.length === 0) return [];
    const projection = geoMercator().fitExtent(
      [
        [30, 22],
        [MAP_WIDTH - 30, MAP_HEIGHT - 22],
      ],
      geo
    );
    const pathGen = geoPath(projection);
    return geo.features.map((f: Feature<Geometry, GeoProps>) => {
      const c = pathGen.centroid(f);
      return {
        code: f.properties.code,
        name: f.properties.name,
        shortName: f.properties.shortName,
        d: pathGen(f) ?? '',
        centroid: Number.isFinite(c[0]) && Number.isFinite(c[1]) ? c : null,
      };
    });
  }, [geo]);

  const strokeScale = Math.max(0.2, 1 / Math.sqrt(zoomTransform.k));

  const handleZoomBy = (factor: number) => {
    if (!svgRef.current || !zoomRef.current) return;
    select(svgRef.current).call(zoomRef.current.scaleBy, factor);
  };

  const handleZoomReset = () => {
    if (!svgRef.current || !zoomRef.current) return;
    select(svgRef.current).call(zoomRef.current.transform, zoomIdentity);
  };

  const updateTooltip = (e: React.MouseEvent, item: LatamMapItem) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setTooltip({ item, x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  const tooltipStyle = useMemo(() => {
    if (!tooltip || !containerRef.current) return undefined;
    const w = containerRef.current.clientWidth;
    const h = containerRef.current.clientHeight;
    const cw = 260;
    const ch = 165;
    return {
      left: Math.max(10, tooltip.x + cw + 20 > w ? tooltip.x - cw - 14 : tooltip.x + 14),
      top: Math.max(10, tooltip.y + ch + 20 > h ? tooltip.y - ch - 12 : tooltip.y + 14),
    };
  }, [tooltip]);

  const selectedItem = selectedAdmin1Code ? itemByCode.get(selectedAdmin1Code) : null;

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
      {/* Map Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-3 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {selectedItem && (
            <button
              type="button"
              onClick={() => onSelectAdmin1(undefined)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Todo {meta.name}
            </button>
          )}
          <span className="font-bold text-slate-900 dark:text-white">
            Mapa do Diesel · {meta.name} ({meta.admin1Plural})
          </span>
          {selectedItem && (
            <span className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white dark:bg-emerald-500/20 dark:text-emerald-300">
              <MapPin className="h-3 w-3" />
              {selectedItem.name}
            </span>
          )}
        </div>

        <span className="text-[11px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
          <strong className="text-slate-800 dark:text-slate-200">{coveredCount}</strong> de{' '}
          {totalEntities} {meta.admin1Plural.toLowerCase()} com coleta
        </span>
      </div>

      {/* SVG Canvas */}
      <div
        ref={containerRef}
        className="relative flex min-h-[450px] flex-1 items-center justify-center overflow-hidden bg-slate-50/70 sm:min-h-[520px] dark:bg-[#0D1424]"
        onMouseLeave={() => {
          setTooltip(null);
          onHighlightChange(null);
        }}
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-40 dark:opacity-20"
          style={{
            backgroundImage: isDark
              ? 'radial-gradient(#334155 1px, transparent 1px)'
              : 'radial-gradient(#cbd5e1 1px, transparent 1px)',
            backgroundSize: '22px 22px',
          }}
        />

        {/* Zoom controls */}
        <div className="absolute right-3 top-3 z-20 flex flex-col gap-1 rounded-xl border border-slate-200/90 bg-white/95 p-1 shadow-sm dark:border-slate-700/90 dark:bg-slate-900/90">
          <button
            type="button"
            onClick={() => handleZoomBy(1.5)}
            aria-label="Aproximar zoom"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleZoomBy(0.68)}
            aria-label="Afastar zoom"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleZoomReset}
            aria-label="Resetar zoom"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="pointer-events-none absolute left-3 top-3 z-10 hidden rounded-lg border border-slate-200/80 bg-white/85 px-2.5 py-1 text-[11px] font-medium text-slate-600 backdrop-blur-sm sm:block dark:border-slate-700/80 dark:bg-slate-900/80 dark:text-slate-300">
          Passe o mouse para ver o preço médio · Clique em um(a) {meta.admin1Label.toLowerCase()} para filtrar os postos
        </div>

        {(meshLoading || (loading && items.length === 0)) && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-white/60 backdrop-blur-[2px] dark:bg-[#0D1424]/70">
            <Loader2 className="h-7 w-7 animate-spin text-emerald-600 dark:text-emerald-400" />
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Carregando malha de {meta.name}...
            </span>
          </div>
        )}

        {meshError && (
          <div className="z-20 max-w-sm rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-center text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {meshError}
          </div>
        )}

        <svg
          ref={svgRef}
          viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
          className="h-full max-h-[550px] w-full select-none"
          role="img"
          aria-label={`Mapa de preços de diesel — ${meta.name}`}
        >
          <g transform={zoomTransform.toString()}>
            {renderedFeatures.map((feat) => {
              const item = itemByCode.get(feat.code) ?? {
                code: feat.code,
                name: feat.name,
                hasData: false,
                avgPrice: null,
                minPrice: null,
                maxPrice: null,
                stationCount: 0,
                localityCount: 0,
              };
              const isSelected = selectedAdmin1Code === feat.code;
              const isHovered = highlightedCode === feat.code;
              const dimmed = Boolean(selectedAdmin1Code && !isSelected);

              const fill =
                item.hasData && domain
                  ? getHeatColor(item.avgPrice, domain.min, domain.max, isDark)
                  : isDark
                    ? '#1E293B'
                    : '#E2E8F0';

              const stroke = isSelected || isHovered
                ? isDark
                  ? '#FFFFFF'
                  : '#0F172A'
                : isDark
                  ? '#0F172A'
                  : '#FFFFFF';

              return (
                <path
                  key={feat.code}
                  d={feat.d}
                  fill={fill}
                  fillOpacity={dimmed ? 0.35 : 1}
                  stroke={stroke}
                  strokeWidth={(isSelected ? 2.4 : isHovered ? 2.0 : 0.9) * strokeScale}
                  className="map-polygon"
                  onMouseEnter={(e) => {
                    onHighlightChange(feat.code);
                    updateTooltip(e, item);
                  }}
                  onMouseMove={(e) => updateTooltip(e, item)}
                  onMouseLeave={() => {
                    onHighlightChange(null);
                    setTooltip(null);
                  }}
                  onClick={() => {
                    setTooltip(null);
                    onSelectAdmin1(isSelected ? undefined : feat.code);
                  }}
                />
              );
            })}

            {/* Crisp top border for selected/hovered */}
            {renderedFeatures
              .filter((f) => f.code === selectedAdmin1Code || f.code === highlightedCode)
              .map((feat) => (
                <path
                  key={`top-${feat.code}`}
                  d={feat.d}
                  fill="none"
                  pointerEvents="none"
                  stroke={isDark ? '#FFFFFF' : '#0F172A'}
                  strokeWidth={2.3 * strokeScale}
                />
              ))}

            {/* Short abbreviation labels (skip on narrow Chile unless zoomed in) */}
            {(country !== 'CL' || zoomTransform.k >= 1.8) &&
              renderedFeatures.map((feat) => {
                if (!feat.centroid) return null;
                const dimmed = Boolean(selectedAdmin1Code && selectedAdmin1Code !== feat.code);
                return (
                  <text
                    key={`lbl-${feat.code}`}
                    x={feat.centroid[0]}
                    y={feat.centroid[1]}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={9.5 * strokeScale}
                    fontWeight={800}
                    opacity={dimmed ? 0.3 : 0.92}
                    className="map-label"
                    fill={isDark ? '#F8FAFC' : '#0F172A'}
                    stroke={isDark ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.92)'}
                    strokeWidth={3 * strokeScale}
                  >
                    {feat.shortName}
                  </text>
                );
              })}
          </g>
        </svg>

        {/* Tooltip */}
        {tooltip && tooltipStyle && (
          <div
            style={tooltipStyle}
            className="pointer-events-none absolute z-30 w-[260px] rounded-xl border border-slate-200/95 bg-white/95 p-3.5 shadow-xl backdrop-blur-md dark:border-slate-700/90 dark:bg-slate-900/95"
          >
            <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
              {tooltip.item.name}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {meta.admin1Label} · {meta.name}
            </p>

            {tooltip.item.hasData ? (
              <div className="mt-2.5 space-y-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Preço médio</span>
                  <span className="font-mono-num text-lg font-bold text-slate-900 dark:text-white">
                    {formatLatamPrice(tooltip.item.avgPrice, currency, fxRate)}
                    <span className="text-[11px] font-normal text-slate-400">/L</span>
                  </span>
                </div>
                {currency !== 'LOCAL' && (
                  <div className="flex justify-between text-[11px] text-slate-400">
                    <span>Moeda local</span>
                    <span className="font-mono-num">
                      {formatLatamPrice(tooltip.item.avgPrice, 'LOCAL', fxRate)}/L
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] dark:bg-slate-800/80">
                  <div>
                    <span className="text-slate-400">Mín </span>
                    <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                      {formatLatamPrice(tooltip.item.minPrice, currency, fxRate)}
                    </strong>
                  </div>
                  <div className="h-3 w-px bg-slate-200 dark:bg-slate-700" />
                  <div>
                    <span className="text-slate-400">Máx </span>
                    <strong className="font-mono-num text-rose-700 dark:text-rose-400">
                      {formatLatamPrice(tooltip.item.maxPrice, currency, fxRate)}
                    </strong>
                  </div>
                </div>
                <div className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {formatNumber(tooltip.item.stationCount)} postos pesquisados · clique para filtrar
                </div>
              </div>
            ) : (
              <div className="mt-2.5 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                Sem coleta oficial registrada
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-[#111827]">
        {domain ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Escala
            </span>
            <span className="font-mono-num text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              {formatLatamPrice(domain.min, currency, fxRate)}
            </span>
            <div
              className="h-2.5 w-36 rounded-full ring-1 ring-black/5 sm:w-44 dark:ring-white/10"
              style={{ background: getHeatGradientCss(isDark) }}
            />
            <span className="font-mono-num text-[11px] font-semibold text-rose-700 dark:text-rose-400">
              {formatLatamPrice(domain.max, currency, fxRate)}
            </span>
          </div>
        ) : (
          <span className="text-xs text-slate-400">Aguardando dados de {meta.name}</span>
        )}
        <span className="text-[11px] text-slate-400 tabular-nums">
          Câmbio: 1 US$ = {fxRate.symbol} {fxRate.perUsd.toFixed(2).replace('.', ',')}
        </span>
      </div>
    </div>
  );
}
