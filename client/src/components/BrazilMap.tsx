import { useEffect, useMemo, useRef, useState } from 'react';
import { geoMercator, geoPath } from 'd3-geo';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import * as topojson from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import {
  ArrowLeft,
  ChevronRight,
  Layers,
  Loader2,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
} from 'lucide-react';
import type {
  ActiveFilters,
  MapFeatureDatum,
  MapLayer,
  MapResponse,
  ScopeDescriptor,
} from '../types';
import { fetchIbgeMesh } from '../lib/api';
import {
  formatNumber,
  formatVariation,
  getHeatColor,
  getHeatGradientCss,
} from '../lib/format';
import { useBrazilCurrency } from '../context/CurrencyContext';

interface BrazilMapProps {
  filters: ActiveFilters;
  mapData: MapResponse | null;
  scope: ScopeDescriptor | null;
  loading: boolean;
  isDark: boolean;
  highlightedId: number | null;
  onHighlightChange: (id: number | null) => void;
  onChangeLayer: (layer: MapLayer) => void;
  onNavigateBrazil: () => void;
  onNavigateRegion: (regionId: number) => void;
  onNavigateState: (stateId: number, regionId?: number) => void;
  onNavigateMunicipality: (municipalityId: number, stateId: number, regionId?: number) => void;
}

const MAP_WIDTH = 760;
const MAP_HEIGHT = 650;

// Subtle label pixel nudges for small/coastal states so abbreviations never collide
const STATE_LABEL_OFFSETS: Record<string, [number, number]> = {
  '24': [16, -6],  // RN
  '25': [22, 2],   // PB
  '26': [24, 6],   // PE
  '27': [24, 10],  // AL
  '28': [22, 12],  // SE
  '32': [18, 6],   // ES
  '33': [16, 12],  // RJ
  '53': [0, -14],  // DF
};

// Region centroid tweaks for cleaner label placement
const REGION_LABEL_OFFSETS: Record<string, [number, number]> = {
  '1': [-10, 6],   // Norte
  '2': [10, 4],    // Nordeste
  '3': [6, 6],     // Sudeste
  '4': [0, 4],     // Sul
  '5': [-4, 4],    // Centro-Oeste
};

interface TooltipState {
  datum: MapFeatureDatum;
  x: number;
  y: number;
}

export function BrazilMap({
  filters,
  mapData,
  scope,
  loading,
  isDark,
  highlightedId,
  onHighlightChange,
  onChangeLayer,
  onNavigateBrazil,
  onNavigateRegion,
  onNavigateState,
  onNavigateMunicipality,
}: BrazilMapProps) {
  const { fmt, unitLabel } = useBrazilCurrency();
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomBehaviorRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);

  const [meshLoading, setMeshLoading] = useState(false);
  const [meshError, setMeshError] = useState<string | null>(null);
  const [geoCollection, setGeoCollection] = useState<FeatureCollection<Geometry, { codarea: string }> | null>(null);
  const [zoomTransform, setZoomTransform] = useState<ZoomTransform>(zoomIdentity);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const activeLevel: 'region' | 'state' | 'municipality' = filters.stateId
    ? 'municipality'
    : filters.mapLayer;

  const meshKey =
    activeLevel === 'municipality' && filters.stateId
      ? `state-${filters.stateId}`
      : activeLevel === 'region'
        ? 'regions'
        : 'states';

  // Load official IBGE TopoJSON for active map level
  useEffect(() => {
    let cancelled = false;
    setMeshLoading(true);
    setMeshError(null);

    const load = async () => {
      try {
        const topo = (await fetchIbgeMesh(
          activeLevel === 'municipality' ? 'state' : activeLevel === 'region' ? 'regions' : 'states',
          filters.stateId
        )) as Topology;

        if (cancelled) return;
        const firstKey = Object.keys(topo.objects)[0];
        const obj = topo.objects[firstKey] as GeometryCollection<{ codarea: string }>;
        const fc = topojson.feature(topo, obj) as FeatureCollection<Geometry, { codarea: string }>;
        setGeoCollection(fc);
      } catch (err) {
        if (!cancelled) {
          setMeshError(err instanceof Error ? err.message : 'Erro ao carregar malha do IBGE');
        }
      } finally {
        if (!cancelled) setMeshLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [activeLevel, filters.stateId]);

  // Setup d3-zoom and reset smoothly whenever mesh changes
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const z = zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 9])
      .translateExtent([
        [-120, -100],
        [MAP_WIDTH + 120, MAP_HEIGHT + 100],
      ])
      .on('zoom', (event) => {
        setZoomTransform(event.transform);
      });

    zoomBehaviorRef.current = z;
    const svgSel = select(svgEl);
    svgSel.call(z);
    svgSel.call(z.transform, zoomIdentity);
    setZoomTransform(zoomIdentity);

    return () => {
      svgSel.on('.zoom', null);
    };
  }, [meshKey]);

  const handleZoomBy = (factor: number) => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    select(svgRef.current).call(zoomBehaviorRef.current.scaleBy, factor);
  };

  const handleZoomReset = () => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    select(svgRef.current).call(zoomBehaviorRef.current.transform, zoomIdentity);
  };

  // Build lookup from codarea -> MapFeatureDatum
  const datumByCode = useMemo(() => {
    const map = new Map<string, MapFeatureDatum>();
    if (mapData?.items) {
      for (const item of mapData.items) {
        map.set(item.code, item);
      }
    }
    return map;
  }, [mapData]);

  // Compute projection and paths
  const renderedFeatures = useMemo(() => {
    if (!geoCollection || geoCollection.features.length === 0) return [];
    const projection = geoMercator().fitExtent(
      [
        [28, 22],
        [MAP_WIDTH - 28, MAP_HEIGHT - 22],
      ],
      geoCollection
    );
    const pathGen = geoPath(projection);

    return geoCollection.features.map((f: Feature<Geometry, { codarea: string }>) => {
      const code = String(f.properties?.codarea ?? '');
      const d = pathGen(f) ?? '';
      const centroid = pathGen.centroid(f);
      return {
        code,
        d,
        centroid: Number.isFinite(centroid[0]) && Number.isFinite(centroid[1]) ? centroid : null,
      };
    });
  }, [geoCollection]);

  const domain = mapData?.domain ?? null;
  const strokeScale = Math.max(0.25, 1 / Math.sqrt(zoomTransform.k));

  const updatePointerTooltip = (e: React.MouseEvent, datum: MapFeatureDatum) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setTooltip({
      datum,
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  const handleFeatureClick = (datum: MapFeatureDatum) => {
    setTooltip(null);
    if (activeLevel === 'region') {
      onNavigateRegion(datum.id);
    } else if (activeLevel === 'state') {
      onNavigateState(datum.id, datum.regionId);
    } else if (activeLevel === 'municipality' && filters.stateId) {
      if (filters.municipalityId === datum.id) {
        onNavigateState(filters.stateId, filters.regionId);
      } else {
        onNavigateMunicipality(datum.id, filters.stateId, datum.regionId);
      }
    }
  };

  // Determine smart tooltip placement inside container
  const tooltipStyle = useMemo(() => {
    if (!tooltip || !containerRef.current) return undefined;
    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight;
    const cardW = 264;
    const cardH = 178;
    const flipX = tooltip.x + cardW + 22 > width;
    const flipY = tooltip.y + cardH + 22 > height;
    const left = Math.max(10, flipX ? tooltip.x - cardW - 14 : tooltip.x + 16);
    const top = Math.max(10, flipY ? tooltip.y - cardH - 12 : tooltip.y + 14);
    return { left, top };
  }, [tooltip]);

  const selectedMunicipalityFeature = useMemo(() => {
    if (activeLevel !== 'municipality' || !filters.municipalityId) return null;
    return renderedFeatures.find((f) => f.code === String(filters.municipalityId)) ?? null;
  }, [activeLevel, filters.municipalityId, renderedFeatures]);

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs dark:border-slate-800 dark:bg-[#111827]">
      {/* Map Header Bar: Breadcrumb + Layer Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200/80 px-4 py-3 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {filters.stateId && (
            <button
              type="button"
              onClick={onNavigateBrazil}
              className="mr-1 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Brasil
            </button>
          )}

          {/* Breadcrumb */}
          <nav aria-label="Navegação geográfica" className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={onNavigateBrazil}
              className={`rounded-md px-1.5 py-0.5 font-semibold transition ${
                !filters.regionId && !filters.stateId
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Brasil
            </button>

            {scope?.region && (
              <>
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                <button
                  type="button"
                  onClick={() => onNavigateRegion(scope.region!.id)}
                  className={`rounded-md px-1.5 py-0.5 font-semibold transition ${
                    !filters.stateId
                      ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {scope.region.nome}
                </button>
              </>
            )}

            {scope?.state && (
              <>
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                <button
                  type="button"
                  onClick={() => onNavigateState(scope.state!.id, scope.state!.regionId)}
                  className={`rounded-md px-1.5 py-0.5 font-semibold transition ${
                    !filters.municipalityId
                      ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {scope.state.nome} ({scope.state.sigla})
                </button>
              </>
            )}

            {scope?.municipality && (
              <>
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                <span className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-0.5 font-semibold text-white dark:bg-emerald-500/20 dark:text-emerald-300">
                  <MapPin className="h-3 w-3" />
                  {scope.municipality.nome}
                </span>
              </>
            )}
          </nav>
        </div>

        {/* Right header control: Layer Switcher OR Municipal coverage counter */}
        {!filters.stateId ? (
          <div className="flex items-center gap-2">
            {filters.regionId && (
              <button
                type="button"
                onClick={onNavigateBrazil}
                className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Limpar região
              </button>
            )}
            <div className="inline-flex items-center rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => onChangeLayer('state')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  filters.mapLayer === 'state'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Layers className="h-3 w-3" />
                Estados
              </button>
              <button
                type="button"
                onClick={() => onChangeLayer('region')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  filters.mapLayer === 'region'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Regiões
              </button>
            </div>
          </div>
        ) : (
          <div className="text-[11px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
            {mapData ? (
              <>
                <strong className="text-slate-800 dark:text-slate-200">
                  {formatNumber(mapData.coveredCount)}
                </strong>{' '}
                de {formatNumber(mapData.totalEntities)} municípios com coleta ANP
              </>
            ) : null}
          </div>
        )}
      </div>

      {/* Interactive SVG Map Canvas */}
      <div
        ref={containerRef}
        className="relative flex min-h-[460px] flex-1 items-center justify-center overflow-hidden bg-slate-50/70 sm:min-h-[540px] dark:bg-[#0D1424]"
        onMouseLeave={() => {
          setTooltip(null);
          onHighlightChange(null);
        }}
      >
        {/* Subtle dot grid texture */}
        <div
          className="pointer-events-none absolute inset-0 opacity-40 dark:opacity-20"
          style={{
            backgroundImage: isDark
              ? 'radial-gradient(#334155 1px, transparent 1px)'
              : 'radial-gradient(#cbd5e1 1px, transparent 1px)',
            backgroundSize: '22px 22px',
          }}
        />

        {/* Zoom Controls */}
        <div className="absolute right-3 top-3 z-20 flex flex-col gap-1 rounded-xl border border-slate-200/90 bg-white/95 p-1 shadow-sm backdrop-blur-sm dark:border-slate-700/90 dark:bg-slate-900/90">
          <button
            type="button"
            onClick={() => handleZoomBy(1.45)}
            aria-label="Aproximar zoom"
            title="Aproximar"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleZoomBy(0.7)}
            aria-label="Afastar zoom"
            title="Afastar"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleZoomReset}
            aria-label="Resetar enquadramento"
            title="Centralizar mapa"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Instruction hint pill */}
        <div className="pointer-events-none absolute left-3 top-3 z-10 hidden rounded-lg border border-slate-200/80 bg-white/85 px-2.5 py-1 text-[11px] font-medium text-slate-600 backdrop-blur-sm sm:block dark:border-slate-700/80 dark:bg-slate-900/80 dark:text-slate-300">
          {activeLevel === 'region'
            ? 'Passe o mouse para ver a média · Clique em uma região para filtrar'
            : activeLevel === 'state'
              ? 'Passe o mouse para ver a média · Clique em um estado para abrir os municípios'
              : 'Passe o mouse nos municípios · Clique para listar os postos pesquisados'}
        </div>

        {/* Loading / Error Overlays */}
        {(meshLoading || (loading && !mapData)) && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-white/60 backdrop-blur-[2px] dark:bg-[#0D1424]/70">
            <Loader2 className="h-7 w-7 animate-spin text-emerald-600 dark:text-emerald-400" />
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Carregando malha oficial do IBGE...
            </span>
          </div>
        )}

        {meshError && (
          <div className="z-20 max-w-sm rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-center text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {meshError}
          </div>
        )}

        {/* Main Vector Map */}
        <svg
          ref={svgRef}
          viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
          className="h-full max-h-[580px] w-full select-none"
          role="img"
          aria-label="Mapa interativo de preços médios do diesel no Brasil"
        >
          <g transform={zoomTransform.toString()}>
            {renderedFeatures.map((feat) => {
              const datum = datumByCode.get(feat.code);
              const isHighlighted = datum ? highlightedId === datum.id : false;
              const isSelectedMun =
                activeLevel === 'municipality' &&
                filters.municipalityId !== undefined &&
                feat.code === String(filters.municipalityId);
              const dimmedByRegion =
                activeLevel === 'state' &&
                filters.regionId !== undefined &&
                datum?.regionId !== filters.regionId;

              const fill =
                datum && datum.hasData && domain
                  ? getHeatColor(datum.avgPrice, domain.min, domain.max, isDark)
                  : isDark
                    ? '#1E293B'
                    : '#E2E8F0';

              const baseStroke = isDark
                ? datum?.hasData
                  ? '#0F172A'
                  : '#334155'
                : datum?.hasData
                  ? '#FFFFFF'
                  : '#CBD5E1';

              const stroke = isSelectedMun
                ? isDark
                  ? '#F8FAFC'
                  : '#0F172A'
                : isHighlighted
                  ? isDark
                    ? '#FFFFFF'
                    : '#0F172A'
                  : baseStroke;

              const strokeWidth = isSelectedMun
                ? 2.6 * strokeScale
                : isHighlighted
                  ? 2.2 * strokeScale
                  : (activeLevel === 'municipality' ? 0.55 : 1.1) * strokeScale;

              return (
                <path
                  key={feat.code}
                  d={feat.d}
                  fill={fill}
                  fillOpacity={dimmedByRegion ? 0.24 : 1}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  className="map-polygon"
                  onMouseEnter={(e) => {
                    if (!datum) return;
                    onHighlightChange(datum.id);
                    updatePointerTooltip(e, datum);
                  }}
                  onMouseMove={(e) => {
                    if (!datum) return;
                    updatePointerTooltip(e, datum);
                  }}
                  onMouseLeave={() => {
                    onHighlightChange(null);
                    setTooltip(null);
                  }}
                  onClick={() => {
                    if (datum) handleFeatureClick(datum);
                  }}
                />
              );
            })}

            {/* Re-render highlighted / selected polygon border on top so stroke never gets clipped by neighbors */}
            {renderedFeatures
              .filter((feat) => {
                const datum = datumByCode.get(feat.code);
                if (!datum) return false;
                return (
                  highlightedId === datum.id ||
                  (activeLevel === 'municipality' && filters.municipalityId === datum.id)
                );
              })
              .map((feat) => (
                <path
                  key={`top-${feat.code}`}
                  d={feat.d}
                  fill="none"
                  pointerEvents="none"
                  stroke={isDark ? '#FFFFFF' : '#0F172A'}
                  strokeWidth={2.4 * strokeScale}
                />
              ))}

            {/* Region Labels + Avg Price directly on canvas */}
            {activeLevel === 'region' &&
              renderedFeatures.map((feat) => {
                const datum = datumByCode.get(feat.code);
                if (!datum || !feat.centroid) return null;
                const [dx, dy] = REGION_LABEL_OFFSETS[feat.code] ?? [0, 0];
                const x = feat.centroid[0] + dx;
                const y = feat.centroid[1] + dy;
                return (
                  <g key={`lbl-reg-${feat.code}`} className="map-label">
                    <text
                      x={x}
                      y={y - 4}
                      textAnchor="middle"
                      fontSize={13 * strokeScale}
                      fontWeight={800}
                      fill={isDark ? '#FFFFFF' : '#0F172A'}
                      stroke={isDark ? 'rgba(15,23,42,0.85)' : 'rgba(255,255,255,0.92)'}
                      strokeWidth={3.6 * strokeScale}
                    >
                      {datum.nome}
                    </text>
                    {datum.hasData && (
                      <text
                        x={x}
                        y={y + 13 * strokeScale}
                        textAnchor="middle"
                        fontSize={12 * strokeScale}
                        fontWeight={700}
                        className="font-mono-num"
                        fill={isDark ? '#F8FAFC' : '#0F172A'}
                        stroke={isDark ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.95)'}
                        strokeWidth={3.4 * strokeScale}
                      >
                        {fmt(datum.avgPrice)}
                      </text>
                    )}
                  </g>
                );
              })}

            {/* State Abbreviation Labels */}
            {activeLevel === 'state' &&
              renderedFeatures.map((feat) => {
                const datum = datumByCode.get(feat.code);
                if (!datum || !feat.centroid) return null;
                const [dx, dy] = STATE_LABEL_OFFSETS[feat.code] ?? [0, 0];
                const dimmed =
                  filters.regionId !== undefined && datum.regionId !== filters.regionId;
                return (
                  <text
                    key={`lbl-uf-${feat.code}`}
                    x={feat.centroid[0] + dx}
                    y={feat.centroid[1] + dy}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={11 * strokeScale}
                    fontWeight={800}
                    opacity={dimmed ? 0.3 : 1}
                    className="map-label"
                    fill={isDark ? '#F8FAFC' : '#0F172A'}
                    stroke={isDark ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.92)'}
                    strokeWidth={3.2 * strokeScale}
                  >
                    {datum.sigla}
                  </text>
                );
              })}

            {/* Selected Municipality Marker */}
            {selectedMunicipalityFeature && selectedMunicipalityFeature.centroid && (
              <g pointerEvents="none">
                <circle
                  cx={selectedMunicipalityFeature.centroid[0]}
                  cy={selectedMunicipalityFeature.centroid[1]}
                  r={5.5 * strokeScale}
                  fill={isDark ? '#10B981' : '#0F172A'}
                  stroke="#FFFFFF"
                  strokeWidth={2 * strokeScale}
                />
              </g>
            )}
          </g>
        </svg>

        {/* Floating Interactive Tooltip */}
        {tooltip && tooltipStyle && (
          <div
            style={tooltipStyle}
            className="pointer-events-none absolute z-30 w-[264px] rounded-xl border border-slate-200/95 bg-white/95 p-3.5 shadow-xl backdrop-blur-md dark:border-slate-700/90 dark:bg-slate-900/95"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {tooltip.datum.nome}
                </h3>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {activeLevel === 'region'
                    ? `Região ${tooltip.datum.sigla ?? ''}`
                    : activeLevel === 'state'
                      ? `Estado · ${tooltip.datum.sigla ?? ''}`
                      : `Município · ${tooltip.datum.stateSigla ?? ''}`}
                </p>
              </div>
              {tooltip.datum.hasData && tooltip.datum.variationPct !== null && (
                <span
                  className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                    tooltip.datum.variationPct > 0.05
                      ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                      : tooltip.datum.variationPct < -0.05
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {formatVariation(tooltip.datum.variationPct)}
                </span>
              )}
            </div>

            {tooltip.datum.hasData ? (
              <div className="mt-2.5 space-y-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Preço médio
                  </span>
                  <span className="font-mono-num text-lg font-bold text-slate-900 dark:text-white">
                    {fmt(tooltip.datum.avgPrice)}
                    <span className="text-[11px] font-normal text-slate-400">/L</span>
                  </span>
                </div>

                {/* Min - Max range */}
                <div className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] dark:bg-slate-800/80">
                  <div>
                    <span className="text-slate-400">Mín </span>
                    <strong className="font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                      {fmt(tooltip.datum.minPrice)}
                    </strong>
                  </div>
                  <div className="h-3 w-px bg-slate-200 dark:bg-slate-700" />
                  <div>
                    <span className="text-slate-400">Máx </span>
                    <strong className="font-mono-num font-semibold text-rose-700 dark:text-rose-400">
                      {fmt(tooltip.datum.maxPrice)}
                    </strong>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  <span>{formatNumber(tooltip.datum.stationCount)} postos pesquisados</span>
                  {activeLevel !== 'municipality' && (
                    <span>{formatNumber(tooltip.datum.municipalityCount)} cidades</span>
                  )}
                </div>

                <div className="border-t border-slate-100 pt-1.5 text-[10px] font-medium text-emerald-700 dark:border-slate-800 dark:text-emerald-400">
                  {activeLevel === 'region'
                    ? 'Clique para filtrar estados desta região →'
                    : activeLevel === 'state'
                      ? 'Clique para explorar municípios deste estado →'
                      : 'Clique para listar os postos pesquisados →'}
                </div>
              </div>
            ) : (
              <div className="mt-2.5 space-y-2">
                <div className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  Sem coleta ANP no período
                </div>
                {mapData?.stateReference && mapData.stateReference.avgPrice !== null && (
                  <div className="border-t border-slate-100 pt-2 dark:border-slate-800">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Referência estadual ({mapData.stateReference.sigla})
                    </div>
                    <div className="mt-0.5 flex items-baseline justify-between">
                      <span className="text-xs text-slate-600 dark:text-slate-300">
                        Média {mapData.stateReference.nome}
                      </span>
                      <span className="font-mono-num text-sm font-bold text-slate-900 dark:text-white">
                        {fmt(mapData.stateReference.avgPrice)}/L
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Legend Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-[#111827]">
        {domain ? (
          <div className="flex flex-1 flex-wrap items-center gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Escala ({unitLabel})
            </span>
            <div className="flex items-center gap-2">
              <span className="font-mono-num text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                {fmt(domain.min)}
              </span>
              <div
                className="h-2.5 w-36 rounded-full ring-1 ring-black/5 sm:w-48 dark:ring-white/10"
                style={{ background: getHeatGradientCss(isDark) }}
              />
              <span className="font-mono-num text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                {fmt(domain.max)}
              </span>
            </div>
            <span className="hidden text-[11px] text-slate-400 sm:inline dark:text-slate-500">
              Média do mapa:{' '}
              <strong className="font-mono-num text-slate-700 dark:text-slate-200">
                {fmt(domain.avg)}
              </strong>
            </span>
          </div>
        ) : (
          <span className="text-xs text-slate-400">Sem dados no recorte selecionado</span>
        )}

        {activeLevel === 'municipality' && (
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <span
              className="inline-block h-3 w-3 rounded-xs border border-slate-300 dark:border-slate-600"
              style={{ backgroundColor: isDark ? '#1E293B' : '#E2E8F0' }}
            />
            <span>Sem coleta ANP no período</span>
          </div>
        )}
      </div>
    </div>
  );
}
