const EARTH_RADIUS_KM = 6371;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLng = (lng2 - lng1) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * DEG_TO_RAD) *
      Math.cos(lat2 * DEG_TO_RAD) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function bearingDeg(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const dLambda = (lng2 - lng1) * DEG_TO_RAD;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return (Math.atan2(y, x) * RAD_TO_DEG + 360) % 360;
}

export function angularDiffDeg(a: number, b: number): number {
  const diff = Math.abs(((a - b) % 360 + 540) % 360 - 180);
  return diff;
}

export interface ShapeProjection {
  distAlongKm: number;
  perpDistKm: number;
  segmentBearing: number;
}

/**
 * Projects a lat/lng coordinate onto the nearest segment of a polyline shape.
 * Uses local equirectangular approximation (highly accurate within Rio's city bounds).
 */
export function projectPointOnShape(
  lat: number,
  lng: number,
  shape: [number, number][]
): ShapeProjection | null {
  if (!shape || shape.length === 0) return null;
  if (shape.length === 1) {
    return {
      distAlongKm: 0,
      perpDistKm: haversineKm(lat, lng, shape[0][0], shape[0][1]),
      segmentBearing: 0,
    };
  }

  const cosLat = Math.cos(lat * DEG_TO_RAD);
  const kmPerDegLat = 111.32;
  const kmPerDegLng = 111.32 * cosLat;

  const px = lng * kmPerDegLng;
  const py = lat * kmPerDegLat;

  let bestPerpSq = Infinity;
  let bestDistAlongKm = 0;
  let bestBearing = 0;
  let cumulativeKm = 0;

  for (let i = 0; i < shape.length - 1; i++) {
    const [aLat, aLng] = shape[i];
    const [bLat, bLng] = shape[i + 1];

    const ax = aLng * kmPerDegLng;
    const ay = aLat * kmPerDegLat;
    const bx = bLng * kmPerDegLng;
    const by = bLat * kmPerDegLat;

    const dx = bx - ax;
    const dy = by - ay;
    const segLenSq = dx * dx + dy * dy;
    const segLen = Math.sqrt(segLenSq);

    let t = 0;
    if (segLenSq > 1e-12) {
      t = ((px - ax) * dx + (py - ay) * dy) / segLenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }

    const projX = ax + t * dx;
    const projY = ay + t * dy;
    const distSq = (px - projX) * (px - projX) + (py - projY) * (py - projY);

    if (distSq < bestPerpSq) {
      bestPerpSq = distSq;
      bestDistAlongKm = cumulativeKm + t * segLen;
      bestBearing =
        segLenSq > 1e-12 ? bearingDeg(aLat, aLng, bLat, bLng) : bestBearing;
    }

    cumulativeKm += segLen;
  }

  return {
    distAlongKm: bestDistAlongKm,
    perpDistKm: Math.sqrt(bestPerpSq),
    segmentBearing: bestBearing,
  };
}
