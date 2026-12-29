import fs from 'node:fs';
import path from 'node:path';
import { db, MESH_CACHE_DIR } from '../db.js';
import { normalizeName } from './ibge.js';

export type LatamCountryCode = 'MX' | 'CL' | 'AR';

const ISO3_MAP: Record<LatamCountryCode, string> = {
  MX: 'MEX',
  CL: 'CHL',
  AR: 'ARG',
};

const USER_AGENT = 'MonitorDieselLATAM/1.0 (+https://www.geoboundaries.org)';

interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

interface GeoJsonMultiPolygon {
  type: 'MultiPolygon';
  coordinates: number[][][][];
}

export interface LatamGeoFeature {
  type: 'Feature';
  properties: {
    code: string;
    name: string;
    shortName: string;
    shapeName?: string;
    shapeISO?: string;
    shapeID?: string;
  };
  geometry: GeoJsonPolygon | GeoJsonMultiPolygon;
}

export interface LatamFeatureCollection {
  type: 'FeatureCollection';
  features: LatamGeoFeature[];
}

function fixMojibake(raw: string): string {
  if (!raw) return raw;
  // Detect UTF-8 bytes accidentally decoded as Latin-1 (e.g., "RegiÃ³n" -> "Región")
  if (/Ã[\u0080-\u00BF]|Â[\u0080-\u00BF]/.test(raw)) {
    try {
      const fixed = Buffer.from(raw, 'latin1').toString('utf8');
      if (!fixed.includes('\uFFFD')) return fixed;
    } catch {
      // fall through
    }
  }
  return raw;
}

function cleanAdminName(country: LatamCountryCode, raw: string): string {
  let s = fixMojibake(raw).replace(/\s+/g, ' ').trim();
  if (country === 'CL') {
    s = s
      .replace(/^Regi[oó]n\s+(de\s+la\s+|de\s+los\s+|del\s+|de\s+|Metropolitana\s+de\s+)?/i, (m) =>
        /Metropolitana/i.test(m) ? 'Metropolitana de ' : ''
      )
      .replace(/Gral\.?\s*Iba[nñ]ez/i, 'Gral. Carlos Ibáñez')
      .replace(/O['’`]?Higgins/i, "O'Higgins")
      .trim();
  }
  if (country === 'AR') {
    if (/Ciudad Aut[oó]noma de Buenos Aires|Capital Federal|CABA/i.test(s)) {
      return 'Ciudad Autónoma de Buenos Aires';
    }
    if (/Tierra del Fuego/i.test(s)) {
      return 'Tierra del Fuego';
    }
  }
  return s;
}

function makeShortLabel(country: LatamCountryCode, code: string, name: string): string {
  if (country === 'MX' && code.startsWith('MX-')) {
    return code.slice(3);
  }
  const mapAr: Record<string, string> = {
    'CIUDAD AUTONOMA DE BUENOS AIRES': 'CABA',
    'BUENOS AIRES': 'BA',
    'CATAMARCA': 'CT',
    'CHACO': 'CC',
    'CHUBUT': 'CH',
    'CORDOBA': 'CB',
    'CORRIENTES': 'CR',
    'ENTRE RIOS': 'ER',
    'FORMOSA': 'FM',
    'JUJUY': 'JY',
    'LA PAMPA': 'LP',
    'LA RIOJA': 'LR',
    'MENDOZA': 'MZ',
    'MISIONES': 'MN',
    'NEUQUEN': 'NQ',
    'RIO NEGRO': 'RN',
    'SALTA': 'SA',
    'SAN JUAN': 'SJ',
    'SAN LUIS': 'SL',
    'SANTA CRUZ': 'SC',
    'SANTA FE': 'SF',
    'SANTIAGO DEL ESTERO': 'SE',
    'TIERRA DEL FUEGO': 'TF',
    'TUCUMAN': 'TM',
  };
  const mapCl: Record<string, string> = {
    'ARICA Y PARINACOTA': 'AP',
    'TARAPACA': 'TA',
    'ANTOFAGASTA': 'AN',
    'ATACAMA': 'AT',
    'COQUIMBO': 'CO',
    'VALPARAISO': 'VS',
    'METROPOLITANA DE SANTIAGO': 'RM',
    'LIBERTADOR GENERAL BERNARDO O HIGGINS': 'OH',
    'MAULE': 'ML',
    'NUBLE': 'NB',
    'BIOBIO': 'BI',
    'ARAUCANIA': 'AR',
    'LOS RIOS': 'LR',
    'LOS LAGOS': 'LL',
    'AYSEN': 'AI',
    'MAGALLANES': 'MA',
  };
  const norm = normalizeName(name);
  if (country === 'AR' && mapAr[norm]) return mapAr[norm];
  if (country === 'CL') {
    for (const [k, v] of Object.entries(mapCl)) {
      if (norm.includes(k) || k.includes(norm)) return v;
    }
  }
  return name.slice(0, 3).toUpperCase();
}

const inFlightLatamMeshes = new Map<LatamCountryCode, Promise<LatamFeatureCollection>>();
const memoryMeshCache = new Map<LatamCountryCode, LatamFeatureCollection>();

// =========================================================================
// Geometry Rewinding (RFC 7946 -> D3-geo clockwise exterior rings) &
// Lightweight Douglas-Peucker Simplification + Continental Framing
// =========================================================================
function ringSignedArea(ring: number[][]): number {
  let area = 0;
  for (let i = 0, n = ring.length; i < n - 1; i++) {
    area += (ring[i + 1][0] - ring[i][0]) * (ring[i + 1][1] + ring[i][1]);
  }
  // In standard (lon, lat) Cartesian coords: positive => clockwise, negative => counter-clockwise
  return area / 2;
}

function rewindRing(ring: number[][], wantClockwise: boolean): number[][] {
  const isCw = ringSignedArea(ring) >= 0;
  return isCw === wantClockwise ? ring : [...ring].reverse();
}

function perpDistSq(pt: number[], a: number[], b: number[]): number {
  let dx = b[0] - a[0];
  let dy = b[1] - a[1];
  if (dx === 0 && dy === 0) {
    return (pt[0] - a[0]) ** 2 + (pt[1] - a[1]) ** 2;
  }
  const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  const px = a[0] + t * dx;
  const py = a[1] + t * dy;
  return (pt[0] - px) ** 2 + (pt[1] - py) ** 2;
}

function simplifyLine(pts: number[][], tolSq: number): number[][] {
  if (pts.length <= 4) return pts;
  let maxDist = 0;
  let maxIdx = 0;
  const last = pts.length - 1;
  for (let i = 1; i < last; i++) {
    const d = perpDistSq(pts[i], pts[0], pts[last]);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }
  if (maxDist > tolSq) {
    const left = simplifyLine(pts.slice(0, maxIdx + 1), tolSq);
    const right = simplifyLine(pts.slice(maxIdx), tolSq);
    return [...left.slice(0, -1), ...right];
  }
  return [pts[0], pts[last]];
}

function simplifyAndRewindRing(ring: number[][], wantClockwise: boolean, tol: number): number[][] | null {
  if (ring.length < 4) return null;
  const simplified = simplifyLine(ring, tol * tol).map(([x, y]) => [
    Math.round(x * 1000) / 1000,
    Math.round(y * 1000) / 1000,
  ]);
  if (simplified.length < 4) return null;
  // Ensure closed ring
  const first = simplified[0];
  const last = simplified[simplified.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    simplified.push([first[0], first[1]]);
  }
  return rewindRing(simplified, wantClockwise);
}

function ringCentroidLon(ring: number[][]): number {
  let s = 0;
  for (const pt of ring) s += pt[0];
  return ring.length > 0 ? s / ring.length : 0;
}

function cleanGeometryForD3(
  country: LatamCountryCode,
  geom: GeoJsonPolygon | GeoJsonMultiPolygon
): GeoJsonPolygon | GeoJsonMultiPolygon {
  const rawPolys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  // Tolerance ~0.015 deg (~1.5km) keeps sharp country silhouettes while cutting 7MB fjord meshes down to ~200KB
  const tol = country === 'CL' ? 0.018 : 0.012;

  const cleanedPolys: number[][][][] = [];
  for (const poly of rawPolys) {
    const outer = poly[0];
    if (!outer || outer.length < 4) continue;

    // Exclude remote Pacific islands (Easter Island / Juan Fernández) from Chile's continental map frame
    if (country === 'CL' && ringCentroidLon(outer) < -77) continue;

    // Skip microscopic uninhabited islets (< 0.0008 deg^2) if there are larger polygons
    const absArea = Math.abs(ringSignedArea(outer));
    if (rawPolys.length > 1 && absArea < 0.0008) continue;

    const cleanOuter = simplifyAndRewindRing(outer, true, tol); // D3-geo requires CLOCKWISE exterior rings
    if (!cleanOuter) continue;

    const cleanRings: number[][][] = [cleanOuter];
    for (let h = 1; h < poly.length; h++) {
      if (Math.abs(ringSignedArea(poly[h])) < 0.001) continue;
      const cleanHole = simplifyAndRewindRing(poly[h], false, tol); // Holes counter-clockwise
      if (cleanHole) cleanRings.push(cleanHole);
    }
    cleanedPolys.push(cleanRings);
  }

  // Fallback: if filtering dropped everything, keep largest polygon rewound
  if (cleanedPolys.length === 0 && rawPolys.length > 0) {
    let bestPoly = rawPolys[0];
    let bestArea = -1;
    for (const p of rawPolys) {
      const a = Math.abs(ringSignedArea(p[0] ?? []));
      if (a > bestArea) {
        bestArea = a;
        bestPoly = p;
      }
    }
    const r = rewindRing(bestPoly[0], true);
    cleanedPolys.push([r]);
  }

  if (cleanedPolys.length === 1) {
    return { type: 'Polygon', coordinates: cleanedPolys[0] };
  }
  return { type: 'MultiPolygon', coordinates: cleanedPolys };
}

export async function getLatamMesh(country: LatamCountryCode): Promise<LatamFeatureCollection> {
  const mem = memoryMeshCache.get(country);
  if (mem) return mem;

  const filePath = path.join(MESH_CACHE_DIR, `latam-${country}-adm1-v2.geo.json`);
  if (fs.existsSync(filePath)) {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as LatamFeatureCollection;
    ensureAdmin1Rows(country, parsed);
    memoryMeshCache.set(country, parsed);
    return parsed;
  }

  if (inFlightLatamMeshes.has(country)) {
    return inFlightLatamMeshes.get(country)!;
  }

  const promise = (async () => {
    try {
      const iso3 = ISO3_MAP[country];
      const metaRes = await fetch(`https://www.geoboundaries.org/api/current/gbOpen/${iso3}/ADM1/`, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(15000),
      });
      if (!metaRes.ok) {
        throw new Error(`geoBoundaries ${iso3} meta HTTP ${metaRes.status}`);
      }
      const meta = (await metaRes.json()) as {
        simplifiedGeometryGeoJSON?: string;
        gjDownloadURL?: string;
      };
      const gjUrl = meta.simplifiedGeometryGeoJSON || meta.gjDownloadURL;
      if (!gjUrl) {
        throw new Error(`geoBoundaries ${iso3} sem URL GeoJSON`);
      }

      const gjRes = await fetch(gjUrl, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(25000),
      });
      if (!gjRes.ok) {
        throw new Error(`geoBoundaries ${iso3} GeoJSON HTTP ${gjRes.status}`);
      }
      const rawGj = (await gjRes.json()) as {
        type: 'FeatureCollection';
        features: Array<{
          type: 'Feature';
          properties: { shapeName?: string; shapeISO?: string; shapeID?: string };
          geometry: GeoJsonPolygon | GeoJsonMultiPolygon;
        }>;
      };

      const usedCodes = new Set<string>();
      const features: LatamGeoFeature[] = rawGj.features.map((f, idx) => {
        const cleanName = cleanAdminName(country, f.properties?.shapeName || `Região ${idx + 1}`);
        let code =
          f.properties?.shapeISO &&
          f.properties.shapeISO.includes('-') &&
          !usedCodes.has(f.properties.shapeISO)
            ? f.properties.shapeISO
            : `${country}-${String(idx + 1).padStart(2, '0')}`;
        if (usedCodes.has(code)) {
          code = `${country}-${String(idx + 1).padStart(2, '0')}`;
        }
        usedCodes.add(code);

        return {
          type: 'Feature',
          properties: {
            ...f.properties,
            code,
            name: cleanName,
            shortName: makeShortLabel(country, code, cleanName),
          },
          geometry: cleanGeometryForD3(country, f.geometry),
        };
      });

      const normalized: LatamFeatureCollection = {
        type: 'FeatureCollection',
        features,
      };

      const tmpPath = `${filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(normalized), 'utf8');
      fs.renameSync(tmpPath, filePath);

      ensureAdmin1Rows(country, normalized);
      memoryMeshCache.set(country, normalized);
      console.log(`[LATAM GEO] Malha ${country} carregada: ${features.length} subdivisões ADM1.`);
      return normalized;
    } finally {
      inFlightLatamMeshes.delete(country);
    }
  })();

  inFlightLatamMeshes.set(country, promise);
  return promise;
}

function ensureAdmin1Rows(country: LatamCountryCode, fc: LatamFeatureCollection): void {
  const cntRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM latam_admin1 WHERE country = ?')
    .get(country) as { cnt: number };
  if (Number(cntRow.cnt) >= fc.features.length) return;

  const stmt = db.prepare(`
    INSERT INTO latam_admin1 (country, code, name, name_norm)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(country, code) DO UPDATE SET name = excluded.name, name_norm = excluded.name_norm
  `);
  db.exec('BEGIN');
  try {
    for (const f of fc.features) {
      stmt.run(country, f.properties.code, f.properties.name, normalizeName(f.properties.name));
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// =========================================================================
// Fast Point-in-Polygon (Bounding Box + Ray Casting) & Name Resolver
// =========================================================================
interface IndexedPoly {
  code: string;
  name: string;
  nameNorm: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  rings: number[][][][]; // list of polygons, each polygon is list of rings ([outer, ...holes])
}

const spatialIndexCache = new Map<LatamCountryCode, IndexedPoly[]>();

function pointInRing(lon: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-15) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygon(lon: number, lat: number, polyRings: number[][][]): boolean {
  if (!polyRings.length || !pointInRing(lon, lat, polyRings[0])) return false;
  for (let h = 1; h < polyRings.length; h++) {
    if (pointInRing(lon, lat, polyRings[h])) return false; // inside hole
  }
  return true;
}

export async function buildLatamSpatialResolver(country: LatamCountryCode) {
  let index = spatialIndexCache.get(country);
  if (!index) {
    const fc = await getLatamMesh(country);
    index = fc.features.map((f) => {
      const rings: number[][][][] =
        f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const poly of rings) {
        for (const ring of poly) {
          for (const pt of ring) {
            if (pt[0] < minX) minX = pt[0];
            if (pt[0] > maxX) maxX = pt[0];
            if (pt[1] < minY) minY = pt[1];
            if (pt[1] > maxY) maxY = pt[1];
          }
        }
      }
      return {
        code: f.properties.code,
        name: f.properties.name,
        nameNorm: normalizeName(f.properties.name),
        minX,
        maxX,
        minY,
        maxY,
        rings,
      };
    });
    spatialIndexCache.set(country, index);
  }

  const locateByPoint = (lon: number, lat: number): { code: string; name: string } | null => {
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
    for (const poly of index!) {
      if (lon < poly.minX || lon > poly.maxX || lat < poly.minY || lat > poly.maxY) continue;
      for (const p of poly.rings) {
        if (pointInPolygon(lon, lat, p)) {
          return { code: poly.code, name: poly.name };
        }
      }
    }
    // Nearest bounding-box center fallback within ~0.35 deg for coastal/border points slightly outside simplified polygon
    let best: { code: string; name: string } | null = null;
    let bestDist = 0.35;
    for (const poly of index!) {
      const clampedX = Math.max(poly.minX, Math.min(poly.maxX, lon));
      const clampedY = Math.max(poly.minY, Math.min(poly.maxY, lat));
      const d = Math.hypot(lon - clampedX, lat - clampedY);
      if (d < bestDist) {
        bestDist = d;
        best = { code: poly.code, name: poly.name };
      }
    }
    return best;
  };

  const locateByName = (raw: string): { code: string; name: string } | null => {
    const clean = cleanAdminName(country, raw);
    const norm = normalizeName(clean);
    if (!norm) return null;

    // 1. Exact normalized match
    for (const poly of index!) {
      if (poly.nameNorm === norm) return { code: poly.code, name: poly.name };
    }
    // 2. Substring / key token match (handles "Del Biobío" vs "Biobío", "Aysén del Gral..." vs "Aysén", "CABA" vs "Ciudad Autónoma...")
    for (const poly of index!) {
      if (poly.nameNorm.includes(norm) || norm.includes(poly.nameNorm)) {
        return { code: poly.code, name: poly.name };
      }
    }
    // 3. Distinctive token overlap (for long Chilean region names like "O'Higgins", "Magallanes", "Aysén")
    const tokens = norm.split(' ').filter((t) => t.length >= 4 && !['REGION', 'GRAL', 'GENERAL', 'CAMPO', 'DEL', 'LOS', 'LAS'].includes(t));
    for (const poly of index!) {
      if (tokens.some((tok) => poly.nameNorm.includes(tok))) {
        return { code: poly.code, name: poly.name };
      }
    }
    return null;
  };

  return { locateByPoint, locateByName, items: index };
}
