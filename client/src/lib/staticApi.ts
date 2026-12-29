/// <reference types="vite/client" />

const BASE = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');

function dataUrl(relPath: string): string {
  return `${BASE}data/${relPath}`;
}

export function resolveStaticUrl(rawUrl: string): string | null {
  const [pathname, queryStr = ''] = rawUrl.split('?');
  const params = new URLSearchParams(queryStr);

  if (pathname === '/api/sync/status') return dataUrl('sync-status.json');
  if (pathname === '/api/filters') return dataUrl('filters.json');

  // Brazil Map & Overview
  const period = params.get('period') || 'last_week';
  const safePeriod =
    period === 'last_4_weeks' || period === 'last_90_days' || period === 'last_12_months'
      ? period
      : 'last_week';

  const stateId = params.get('stateId');

  if (pathname === '/api/summary') {
    return stateId
      ? dataUrl(`br/state/${stateId}/summary.json`)
      : dataUrl(`br/summary-${safePeriod}.json`);
  }
  if (pathname === '/api/map') {
    const level = params.get('level');
    if (level === 'municipality' && stateId) {
      return dataUrl(`br/state/${stateId}/map-municipality.json`);
    }
    const safeLevel = level === 'region' ? 'region' : 'state';
    return dataUrl(`br/map-${safeLevel}-${safePeriod}.json`);
  }
  if (pathname === '/api/ranking') {
    return stateId
      ? dataUrl(`br/state/${stateId}/ranking.json`)
      : dataUrl(`br/ranking-${safePeriod}.json`);
  }
  if (pathname === '/api/timeseries') {
    const g = params.get('granularity') === 'month' ? 'month' : 'week';
    return stateId
      ? dataUrl(`br/state/${stateId}/timeseries-${g}.json`)
      : dataUrl(`br/timeseries-${g}.json`);
  }
  if (pathname === '/api/stations') return dataUrl('br/stations.json');

  // Brazil Intelligence
  if (pathname === '/api/intelligence/forecast') {
    const h = params.get('horizon');
    const safeH = h === '4' || h === '12' ? h : '8';
    return dataUrl(`br/forecast-${safeH}.json`);
  }
  if (pathname === '/api/intelligence/models-arena') {
    const h = params.get('horizon');
    const safeH = h === '4' || h === '12' ? h : '8';
    return dataUrl(`br/models-${safeH}.json`);
  }
  if (pathname === '/api/intelligence/relations') {
    const w = params.get('windowWeeks');
    const safeW = w === '26' || w === '52' ? w : '104';
    return dataUrl(`br/relations-${safeW}.json`);
  }
  if (pathname === '/api/intelligence/pass-through') {
    const w = params.get('windowWeeks') === '52' ? '52' : '104';
    return dataUrl(`br/passthrough-${w}.json`);
  }
  if (pathname === '/api/intelligence/news') return dataUrl('br/news.json');

  // LATAM
  if (pathname === '/api/latam/fx') return dataUrl('latam/fx.json');
  if (pathname === '/api/latam/overview') {
    const h = params.get('horizon');
    const safeH = h === '4' || h === '12' ? h : '8';
    return dataUrl(`latam/overview-${safeH}.json`);
  }
  const latamDash = /^\/api\/latam\/(MX|CL|AR)\/dashboard$/i.exec(pathname);
  if (latamDash) return dataUrl(`latam/${latamDash[1].toUpperCase()}/dashboard.json`);

  const latamStations = /^\/api\/latam\/(MX|CL|AR)\/stations$/i.exec(pathname);
  if (latamStations) return dataUrl(`latam/${latamStations[1].toUpperCase()}/stations.json`);

  const latamTs = /^\/api\/latam\/(MX|CL|AR)\/timeseries$/i.exec(pathname);
  if (latamTs) {
    const g = params.get('granularity') === 'month' ? 'month' : 'week';
    return dataUrl(`latam/${latamTs[1].toUpperCase()}/timeseries-${g}.json`);
  }

  const latamIntel = /^\/api\/latam\/(MX|CL|AR)\/intelligence$/i.exec(pathname);
  if (latamIntel) {
    const h = params.get('horizon');
    const safeH = h === '4' || h === '12' ? h : '8';
    return dataUrl(`latam/${latamIntel[1].toUpperCase()}/intelligence-${safeH}.json`);
  }

  if (pathname === '/api/latam/AR/fadeeac') {
    const hm = params.get('horizonMonths') === '6' ? '6' : '3';
    return dataUrl(`latam/AR/fadeeac-${hm}.json`);
  }

  // Geo Meshes
  if (pathname === '/api/geo/mesh/regions') return dataUrl('geo/mesh-regions.json');
  if (pathname === '/api/geo/mesh/states') return dataUrl('geo/mesh-states.json');
  const brStateMesh = /^\/api\/geo\/mesh\/state\/(\d+)$/.exec(pathname);
  if (brStateMesh) return dataUrl(`geo/mesh-state-${brStateMesh[1]}.json`);
  const latamMesh = /^\/api\/latam\/(MX|CL|AR)\/mesh$/i.exec(pathname);
  if (latamMesh) return dataUrl(`geo/latam-${latamMesh[1].toUpperCase()}.json`);

  return null;
}

export function isStaticMode(): boolean {
  return import.meta.env.VITE_STATIC_MODE === 'true';
}
