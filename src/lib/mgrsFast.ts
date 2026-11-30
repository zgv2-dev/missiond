import type { MgrsPoint, MgrsPrecision, ParsedTargetLine } from "../types/mission";

const WGS84_A = 6_378_137.0;
const WGS84_F = 1.0 / 298.257_223_563;
const WGS84_E2 = WGS84_F * (2.0 - WGS84_F);
const WGS84_EP2 = WGS84_E2 / (1.0 - WGS84_E2);
const UTM_K0 = 0.9996;
const EARTH_RADIUS_M = 6_371_000.0;

const BAND_LETTERS = "CDEFGHJKLMNPQRSTUVWX";
const ROW_LETTERS = "ABCDEFGHJKLMNPQRSTUV";
const COL_SETS = ["ABCDEFGH", "JKLMNPQR", "STUVWXYZ"];

export const NIGHT_OPS_PALETTE = [
  "#5FA8B8", // Steel Cyan
  "#C4944E", // Warm Ochre
  "#B86D88", // Dusty Rose
  "#8BA85E", // Field Olive
  "#8A7FB8", // Slate Lavender
  "#BD775C", // Muted Terracotta
  "#6FBC91", // Phosphor Sage
  "#A87B5A", // Bronze Amber
];

function utmZone(lat: number, lon: number): number {
  let lonNorm = ((((lon + 180) % 360) + 360) % 360) - 180;
  if (lon >= 180) lonNorm = 179.999999;
  let zone = Math.floor((lonNorm + 180) / 6) + 1;
  if (zone > 60) zone = 60;
  if (lat >= 56 && lat < 64 && lonNorm >= 3 && lonNorm < 12) zone = 32;
  if (lat >= 72 && lat <= 84) {
    if (lonNorm >= 0 && lonNorm < 9) zone = 31;
    else if (lonNorm >= 9 && lonNorm < 21) zone = 33;
    else if (lonNorm >= 21 && lonNorm < 33) zone = 35;
    else if (lonNorm >= 33 && lonNorm < 42) zone = 37;
  }
  return zone;
}

function latitudeBand(lat: number): string {
  if (lat < -80 || lat > 84) {
    throw new Error(`Latitude ${lat} out of MGRS bounds`);
  }
  if (lat >= 72) return "X";
  const idx = Math.floor((lat + 80) / 8);
  return BAND_LETTERS[Math.min(idx, BAND_LETTERS.length - 1)];
}

function bandLatBounds(band: string): [number, number] {
  const idx = BAND_LETTERS.indexOf(band);
  if (idx < 0) throw new Error(`Invalid band ${band}`);
  const minLat = -80 + idx * 8;
  const maxLat = band === "X" ? 84 : minLat + 8;
  return [minLat, maxLat];
}

function meridionalArc(phi: number): number {
  const e2 = WGS84_E2;
  const e4 = e2 * e2;
  const e6 = e4 * e2;
  return (
    WGS84_A *
    ((1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi -
      ((3 * e2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) -
      ((35 * e6) / 3072) * Math.sin(6 * phi))
  );
}

export function latlonToUtm(lat: number, lon: number) {
  const zone = utmZone(lat, lon);
  const band = latitudeBand(lat);
  const lon0Deg = (zone - 1) * 6 - 180 + 3;
  const lonNorm = lon === 180 ? -180 : lon;

  const phi = (lat * Math.PI) / 180;
  const lam = (lonNorm * Math.PI) / 180;
  const lam0 = (lon0Deg * Math.PI) / 180;

  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const tanPhi = Math.tan(phi);
  const nu = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinPhi * sinPhi);
  const t = tanPhi * tanPhi;
  const c = WGS84_EP2 * cosPhi * cosPhi;
  const a = cosPhi * (lam - lam0);
  const a2 = a * a;
  const a3 = a2 * a;
  const a4 = a3 * a;
  const a5 = a4 * a;
  const a6 = a5 * a;
  const m = meridionalArc(phi);

  const easting =
    UTM_K0 *
      nu *
      (a +
        ((1 - t + c) * a3) / 6 +
        ((5 - 18 * t + t * t + 72 * c - 58 * WGS84_EP2) * a5) / 120) +
    500_000;

  let northing =
    UTM_K0 *
    (m +
      nu *
        tanPhi *
        (a2 / 2 +
          ((5 - t + 9 * c + 4 * c * c) * a4) / 24 +
          ((61 - 58 * t + t * t + 600 * c - 330 * WGS84_EP2) * a6) / 720));

  const isNorth = lat >= 0;
  if (!isNorth) northing += 10_000_000;
  return { zone, band, easting, northing, isNorth };
}

export function utmToLatlon(
  zone: number,
  isNorth: boolean,
  easting: number,
  northing: number
): [number, number] {
  const x = easting - 500_000;
  const y = isNorth ? northing : northing - 10_000_000;
  const m = y / UTM_K0;
  const mu =
    m /
    (WGS84_A *
      (1 -
        WGS84_E2 / 4 -
        (3 * WGS84_E2 ** 2) / 64 -
        (5 * WGS84_E2 ** 3) / 256));

  const e1 = (1 - Math.sqrt(1 - WGS84_E2)) / (1 + Math.sqrt(1 - WGS84_E2));
  const e1_2 = e1 * e1;
  const e1_3 = e1_2 * e1;
  const e1_4 = e1_3 * e1;

  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1_3) / 32) * Math.sin(2 * mu) +
    ((21 * e1_2) / 16 - (55 * e1_4) / 32) * Math.sin(4 * mu) +
    ((151 * e1_3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1_4) / 512) * Math.sin(8 * mu);

  const sinP1 = Math.sin(phi1);
  const cosP1 = Math.cos(phi1);
  const tanP1 = Math.tan(phi1);
  const nu1 = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinP1 * sinP1);
  const rho1 = (WGS84_A * (1 - WGS84_E2)) / Math.pow(1 - WGS84_E2 * sinP1 * sinP1, 1.5);
  const t1 = tanP1 * tanP1;
  const c1 = WGS84_EP2 * cosP1 * cosP1;
  const d = x / (nu1 * UTM_K0);
  const d2 = d * d;
  const d3 = d2 * d;
  const d4 = d3 * d;
  const d5 = d4 * d;
  const d6 = d5 * d;

  const latRad =
    phi1 -
    ((nu1 * tanP1) / rho1) *
      (d2 / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * WGS84_EP2) * d4) / 24 +
        ((61 +
          90 * t1 +
          298 * c1 +
          45 * t1 * t1 -
          252 * WGS84_EP2 -
          3 * c1 * c1) *
          d6) /
          720);

  const lon0Rad = (((zone - 1) * 6 - 180 + 3) * Math.PI) / 180;
  const lonRad =
    lon0Rad +
    (d -
      ((1 + 2 * t1 + c1) * d3) / 6 +
      ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * WGS84_EP2 + 24 * t1 * t1) *
        d5) /
        120) /
      cosP1;

  return [(latRad * 180) / Math.PI, (lonRad * 180) / Math.PI];
}

export function latlonToMgrsFast(
  lat: number,
  lon: number,
  precision: MgrsPrecision = 5
): string {
  if (lat < -80 || lat > 84 || Number.isNaN(lat) || Number.isNaN(lon)) {
    return "OUT OF MGRS";
  }
  const utm = latlonToUtm(lat, lon);
  const eM = Math.min(899_999, Math.max(100_000, Math.floor(utm.easting)));
  const nM = Math.min(9_999_999, Math.max(0, Math.floor(utm.northing)));
  const e100k = Math.floor(eM / 100_000);
  const n100k = Math.floor(nM / 100_000);

  const setIdx = (utm.zone - 1) % 6 % 3;
  const col = COL_SETS[setIdx][e100k - 1];
  const rowOrigin = utm.zone % 2 === 1 ? 0 : 5;
  const row = ROW_LETTERS[(n100k + rowOrigin) % 20];

  const div = Math.pow(10, 5 - precision);
  const eDig = String(Math.floor((eM % 100_000) / div)).padStart(precision, "0");
  const nDig = String(Math.floor((nM % 100_000) / div)).padStart(precision, "0");

  return `${utm.zone}${utm.band} ${col}${row} ${eDig} ${nDig}`;
}

export function mgrsToLatlonFast(input: string): MgrsPoint {
  const cleaned = input.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (cleaned.length < 5) throw new Error("Invalid MGRS");

  let pos = 0;
  while (pos < cleaned.length && /\d/.test(cleaned[pos])) pos++;
  if (pos === 0 || pos > 2) throw new Error("Invalid UTM zone");

  const zone = Number(cleaned.slice(0, pos));
  if (zone < 1 || zone > 60) throw new Error("UTM zone out of range");

  const band = cleaned[pos];
  const col = cleaned[pos + 1];
  const row = cleaned[pos + 2];
  const digits = cleaned.slice(pos + 3);
  if (digits.length % 2 !== 0 || digits.length > 10 || !/^\d*$/.test(digits)) {
    throw new Error("Invalid MGRS coordinate digits");
  }

  const precision = digits.length / 2;
  const setIdx = (zone - 1) % 6 % 3;
  const colIdx = COL_SETS[setIdx].indexOf(col);
  if (colIdx < 0) throw new Error(`Invalid column ${col} for zone ${zone}`);
  const rowIdx = ROW_LETTERS.indexOf(row);
  if (rowIdx < 0) throw new Error(`Invalid row ${row}`);

  const e100k = colIdx + 1;
  const rowOrigin = zone % 2 === 1 ? 0 : 5;
  const rowOffset = (rowIdx + 20 - rowOrigin) % 20;

  let eRem = 0;
  let nRem = 0;
  let halfCell = 50_000;
  if (precision > 0) {
    const mult = Math.pow(10, 5 - precision);
    eRem = Number(digits.slice(0, precision)) * mult;
    nRem = Number(digits.slice(precision)) * mult;
    halfCell = 0.5 * mult;
  }

  const easting = e100k * 100_000 + eRem + halfCell;
  const isNorth = band >= "N";
  const [bandMinLat, bandMaxLat] = bandLatBounds(band);
  const midLat = 0.5 * (bandMinLat + bandMaxLat);
  const cmLon = (zone - 1) * 6 - 180 + 3;
  const minUtm = latlonToUtm(Math.max(-79.999, bandMinLat), cmLon);
  const maxUtm = latlonToUtm(Math.min(83.999, bandMaxLat), cmLon);
  const maxN = !isNorth && bandMaxLat === 0 ? 10_000_000 : maxUtm.northing + 100_000;
  const targetMidN = 0.5 * (minUtm.northing + maxN);

  const baseN = rowOffset * 100_000 + nRem + halfCell;
  let bestNorthing = baseN;
  let bestScore = Infinity;
  for (let k = 0; k <= 5; k++) {
    const candN = k * 2_000_000 + baseN;
    const [cLat] = utmToLatlon(zone, isNorth, easting, candN);
    if (cLat >= bandMinLat - 0.5 && cLat <= bandMaxLat + 0.5) {
      const score = Math.abs(cLat - midLat) + Math.abs(candN - targetMidN) * 1e-7;
      if (score < bestScore) {
        bestScore = score;
        bestNorthing = candN;
      }
    }
  }
  if (!Number.isFinite(bestScore)) {
    const k = Math.max(0, Math.round((targetMidN - baseN) / 2_000_000));
    bestNorthing = k * 2_000_000 + baseN;
  }

  const [lat, lon] = utmToLatlon(zone, isNorth, easting, bestNorthing);
  const canonical =
    precision === 0
      ? `${zone}${band} ${col}${row}`
      : `${zone}${band} ${col}${row} ${digits.slice(0, precision)} ${digits.slice(precision)}`;

  return {
    lat,
    lon,
    mgrs: canonical,
    compactMgrs: canonical.replace(/\s+/g, ""),
    precision,
    resolutionMeters: Math.pow(10, 5 - precision),
    gzd: `${zone}${band}`,
    square100k: `${col}${row}`,
  };
}

export function parseMgrsTargetsFast(text: string): ParsedTargetLine[] {
  const results: ParsedTargetLine[] = [];
  const rawLines = text.split(/\r?\n/);
  rawLines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//")) return;
    const lineNumber = idx + 1;
    const tokens = trimmed.replace(/,/g, " ").split(/\s+/).filter(Boolean);
    let matched: { pt: MgrsPoint; consumed: number } | null = null;
    for (let take = Math.min(tokens.length, 4); take >= 1; take--) {
      try {
        const pt = mgrsToLatlonFast(tokens.slice(0, take).join(" "));
        if (pt.precision >= 1 || take <= 2) {
          matched = { pt, consumed: take };
          break;
        }
      } catch {
        // try shorter prefix
      }
    }

    if (!matched) {
      results.push({
        lineNumber,
        raw: trimmed,
        valid: false,
        error: "Invalid MGRS",
        mgrs: null,
        precision: null,
        resolutionMeters: null,
        lat: null,
        lon: null,
        alt: null,
        label: null,
      });
      return;
    }

    let alt: number | null = null;
    const labelParts: string[] = [];
    for (const tok of tokens.slice(matched.consumed)) {
      if (alt === null) {
        const num = Number(tok.replace(/[mM]$/, ""));
        if (!Number.isNaN(num) && tok.replace(/[mM]$/, "") !== "") {
          alt = num;
          continue;
        }
      }
      labelParts.push(tok);
    }

    results.push({
      lineNumber,
      raw: trimmed,
      valid: true,
      error: null,
      mgrs: matched.pt.mgrs,
      precision: matched.pt.precision,
      resolutionMeters: matched.pt.resolutionMeters,
      lat: matched.pt.lat,
      lon: matched.pt.lon,
      alt,
      label: labelParts.length > 0 ? labelParts.join(" ") : null,
    });
  });
  return results;
}

export function haversineDistanceM(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dPhi = ((lat2 - lat1) * Math.PI) / 180;
  const dLam = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dPhi * 0.5) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLam * 0.5) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return EARTH_RADIUS_M * c;
}

export function initialBearingDeg(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dLam = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(dLam) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLam);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function destinationPoint(
  lat: number,
  lon: number,
  bearingDeg: number,
  distanceM: number
): [number, number] {
  const delta = distanceM / EARTH_RADIUS_M;
  const theta = (bearingDeg * Math.PI) / 180;
  const phi1 = (lat * Math.PI) / 180;
  const lam1 = (lon * Math.PI) / 180;
  const sinPhi2 =
    Math.sin(phi1) * Math.cos(delta) +
    Math.cos(phi1) * Math.sin(delta) * Math.cos(theta);
  const phi2 = Math.asin(Math.max(-1, Math.min(1, sinPhi2)));
  const y = Math.sin(theta) * Math.sin(delta) * Math.cos(phi1);
  const x = Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2);
  const lam2 = lam1 + Math.atan2(y, x);
  const lonDeg = ((((lam2 * 180) / Math.PI + 540) % 360) + 360) % 360 - 180;
  return [(phi2 * 180) / Math.PI, lonDeg];
}

export function circlePolygonCoords(
  lat: number,
  lon: number,
  radiusM: number,
  segments = 48
): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= segments; i++) {
    const brg = (i / segments) * 360;
    const [pLat, pLon] = destinationPoint(lat, lon, brg, radiusM);
    pts.push([pLon, pLat]);
  }
  return pts;
}

export function catmullRomSpline(
  pts: Array<{ lat: number; lon: number; command: number }>
): [number, number][] {
  if (pts.length < 2) return pts.map((p) => [p.lon, p.lat]);
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p1 = pts[i];
    const p2 = pts[i + 1];
    if (p1.command === 82 || p2.command === 82) {
      const p0 = i === 0 ? p1 : pts[i - 1];
      const p3 = i + 2 >= pts.length ? p2 : pts[i + 2];
      const steps = 16;
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const t2 = t * t;
        const t3 = t2 * t;
        const lat =
          0.5 *
          (2 * p1.lat +
            (-p0.lat + p2.lat) * t +
            (2 * p0.lat - 5 * p1.lat + 4 * p2.lat - p3.lat) * t2 +
            (-p0.lat + 3 * p1.lat - 3 * p2.lat + p3.lat) * t3);
        const lon =
          0.5 *
          (2 * p1.lon +
            (-p0.lon + p2.lon) * t +
            (2 * p0.lon - 5 * p1.lon + 4 * p2.lon - p3.lon) * t2 +
            (-p0.lon + 3 * p1.lon - 3 * p2.lon + p3.lon) * t3);
        out.push([lon, lat]);
      }
    } else {
      out.push([p1.lon, p1.lat]);
    }
  }
  const last = pts[pts.length - 1];
  out.push([last.lon, last.lat]);
  return out;
}

export function formatDistance(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(2)} km`;
  return `${Math.round(m)} m`;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const min = Math.floor(s / 60);
  const sec = s % 60;
  return min > 0 ? `${min}m ${String(sec).padStart(2, "0")}s` : `${sec}s`;
}
