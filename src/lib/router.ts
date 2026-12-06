import { haversineKm } from "./geo";
import type {
  RouteLeg,
  RouteMode,
  RouteOption,
  RouteTransitLeg,
  RouteWalkLeg,
  TripPlace,
} from "./types";

export type CompactGraphStop = [
  id: string,
  name: string,
  lat: number,
  lng: number,
];

export interface CompactGraphPattern {
  line: string;
  slug: string;
  dirId: string;
  headsign: string;
  color: string;
  mode: RouteMode;
  /** Array of [stopIndex, distKmAlongPattern] */
  stops: [number, number][];
}

export interface RoutingGraph {
  stops: CompactGraphStop[];
  patterns: CompactGraphPattern[];
}

const WALK_SINUOSITY = 1.22;
const WALK_SPEED_M_PER_MIN = 75; // ~4.5 km/h
const BUS_SPEED_KMH = 22;
const BRT_SPEED_KMH = 30;
const METRO_SPEED_KMH = 40;
const TRAIN_SPEED_KMH = 38;
const INITIAL_WAIT_SPPO_MIN = 4;
const INITIAL_WAIT_BRT_MIN = 3;
const INITIAL_WAIT_METRO_MIN = 3;
const INITIAL_WAIT_TRAIN_MIN = 6;
const TRANSFER_WAIT_PENALTY_MIN = 6;

function isRailMode(mode: RouteMode): boolean {
  return mode === "metro" || mode === "train";
}

function initialWaitMin(mode: RouteMode): number {
  switch (mode) {
    case "metro":
      return INITIAL_WAIT_METRO_MIN;
    case "train":
      return INITIAL_WAIT_TRAIN_MIN;
    case "brt":
      return INITIAL_WAIT_BRT_MIN;
    default:
      return INITIAL_WAIT_SPPO_MIN;
  }
}

function getRioHour(now: Date = new Date()): number {
  try {
    const h = Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Sao_Paulo",
        hour: "2-digit",
        hour12: false,
      }).format(now)
    );
    return Number.isFinite(h) ? h % 24 : now.getHours();
  } catch {
    return now.getHours();
  }
}

function lineServicePenalty(line: string, isNightRio: boolean): number {
  const upper = line.toUpperCase();
  // Night-only services (SN...) should only be prioritized late at night (23:00-04:59)
  if (upper.startsWith("SN")) return isNightRio ? 0 : 28;
  // Experimental lines (LECD...) have very low frequency compared to regular lines
  if (upper.startsWith("LECD")) return 10;
  // Special variants (SV, SP, SE, SR) slightly behind trunk regular lines when tied
  if (/^(SV|SP|SE|SR)\d/.test(upper)) return 2;
  return 0;
}

function baseLineNumber(line: string): string {
  const m = line.toUpperCase().match(/(\d+[A-Z]?)$/);
  return m ? m[1] : line.toUpperCase();
}

const CELL_DEG = 0.0038; // ~420m in Rio

function cellKey(lat: number, lng: number): string {
  return `${Math.floor(lat / CELL_DEG)},${Math.floor(lng / CELL_DEG)}`;
}

function walkMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  return Math.round(haversineKm(lat1, lng1, lat2, lng2) * 1000 * WALK_SINUOSITY);
}

function walkMinutes(meters: number): number {
  if (meters <= 25) return 0;
  return Math.max(1, Math.round(meters / WALK_SPEED_M_PER_MIN));
}

function rideMinutes(distKm: number, mode: RouteMode): number {
  const speed =
    mode === "metro"
      ? METRO_SPEED_KMH
      : mode === "train"
        ? TRAIN_SPEED_KMH
        : mode === "brt"
          ? BRT_SPEED_KMH
          : BUS_SPEED_KMH;
  return Math.max(2, Math.round((Math.max(0.2, distKm) / speed) * 60));
}

function buildStopGrid(stops: CompactGraphStop[]): Map<string, number[]> {
  const grid = new Map<string, number[]>();
  for (let i = 0; i < stops.length; i++) {
    const [, , lat, lng] = stops[i];
    const key = cellKey(lat, lng);
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = [];
      grid.set(key, bucket);
    }
    bucket.push(i);
  }
  return grid;
}

function findNearbyStopIndices(
  stops: CompactGraphStop[],
  grid: Map<string, number[]>,
  lat: number,
  lng: number,
  maxRadiusMeters: number
): Map<number, number> {
  const cellRadius = Math.max(1, Math.ceil(maxRadiusMeters / 400));
  const baseLat = Math.floor(lat / CELL_DEG);
  const baseLng = Math.floor(lng / CELL_DEG);
  const result = new Map<number, number>(); // stopIdx -> walkMeters

  for (let dLat = -cellRadius; dLat <= cellRadius; dLat++) {
    for (let dLng = -cellRadius; dLng <= cellRadius; dLng++) {
      const bucket = grid.get(`${baseLat + dLat},${baseLng + dLng}`);
      if (!bucket) continue;
      for (const sIdx of bucket) {
        const [, , sLat, sLng] = stops[sIdx];
        const straightM = haversineKm(lat, lng, sLat, sLng) * 1000;
        if (straightM <= maxRadiusMeters) {
          result.set(sIdx, Math.round(straightM * WALK_SINUOSITY));
        }
      }
    }
  }
  return result;
}

interface OriginPatternCandidate {
  patternIdx: number;
  boardPos: number;
  boardStopIdx: number;
  boardDistKm: number;
  originWalkM: number;
}

interface DestPatternCandidate {
  patternIdx: number;
  alightPos: number;
  alightStopIdx: number;
  alightDistKm: number;
  destWalkM: number;
}

interface ScoredOption {
  score: number;
  key: string;
  firstLine: string;
  option: RouteOption;
}

/**
 * Slices a GTFS polyline shape between two coordinates (boarding & alighting stops)
 * so the map renders only the exact segment ridden by the user.
 */
export function sliceShapeBetweenStops(
  shape: [number, number][],
  boardLat: number,
  boardLng: number,
  alightLat: number,
  alightLng: number
): [number, number][] {
  if (!shape || shape.length < 2) {
    return [
      [boardLat, boardLng],
      [alightLat, alightLng],
    ];
  }

  let bestBoardIdx = 0;
  let bestBoardDist = Infinity;
  for (let i = 0; i < shape.length; i++) {
    const d = haversineKm(boardLat, boardLng, shape[i][0], shape[i][1]);
    if (d < bestBoardDist) {
      bestBoardDist = d;
      bestBoardIdx = i;
    }
  }

  let bestAlightIdx = bestBoardIdx;
  let bestAlightDist = Infinity;
  for (let i = bestBoardIdx; i < shape.length; i++) {
    const d = haversineKm(alightLat, alightLng, shape[i][0], shape[i][1]);
    if (d < bestAlightDist) {
      bestAlightDist = d;
      bestAlightIdx = i;
    }
  }

  // If the pattern shape looped or reversed slightly, check full shape fallback
  if (bestAlightIdx <= bestBoardIdx) {
    return [
      [boardLat, boardLng],
      [alightLat, alightLng],
    ];
  }

  const sliced = shape.slice(bestBoardIdx, bestAlightIdx + 1);
  if (sliced.length < 2) {
    return [
      [boardLat, boardLng],
      [alightLat, alightLng],
    ];
  }

  return [[boardLat, boardLng], ...sliced, [alightLat, alightLng]];
}

/**
 * Computes direct (0-transfer) and 1-transfer (baldeação) transit routes
 * across Rio de Janeiro's GTFS bus + BRT network.
 */
export function planRioTransitRoute(
  graph: RoutingGraph,
  origin: TripPlace,
  destination: TripPlace,
  maxOptions = 4,
  now: Date = new Date()
): RouteOption[] {
  const { stops, patterns } = graph;
  if (stops.length === 0 || patterns.length === 0) return [];

  const rioHour = getRioHour(now);
  const isNightRio = rioHour >= 23 || rioHour < 5;

  const directTripKm = haversineKm(
    origin.lat,
    origin.lng,
    destination.lat,
    destination.lng
  );

  // If origin and destination are within ~350m, just return a pure walk option
  if (directTripKm < 0.35) {
    const walkM = Math.max(
      20,
      walkMeters(origin.lat, origin.lng, destination.lat, destination.lng)
    );
    const walkMin = Math.max(1, walkMinutes(walkM));
    return [
      {
        id: "walk-only",
        totalMinutes: walkMin,
        totalWalkMeters: walkM,
        transfers: 0,
        lines: [],
        legs: [
          {
            type: "walk",
            fromName: origin.label,
            toName: destination.label,
            fromLat: origin.lat,
            fromLng: origin.lng,
            toLat: destination.lat,
            toLng: destination.lng,
            distanceMeters: walkM,
            durationMinutes: walkMin,
          },
        ],
      },
    ];
  }

  const stopGrid = buildStopGrid(stops);

  // 1. Find candidate origin & destination stops (plus slightly wider radius for MetrôRio/SuperVia stations)
  let originStops = findNearbyStopIndices(
    stops,
    stopGrid,
    origin.lat,
    origin.lng,
    650
  );
  if (originStops.size < 4) {
    originStops = findNearbyStopIndices(
      stops,
      stopGrid,
      origin.lat,
      origin.lng,
      1200
    );
  }
  const railOriginStops = findNearbyStopIndices(
    stops,
    stopGrid,
    origin.lat,
    origin.lng,
    1150
  );
  for (const [sIdx, walkM] of railOriginStops.entries()) {
    const id = stops[sIdx][0];
    if ((id.startsWith("METRO_") || id.startsWith("TRAIN_")) && !originStops.has(sIdx)) {
      originStops.set(sIdx, walkM);
    }
  }

  let destStops = findNearbyStopIndices(
    stops,
    stopGrid,
    destination.lat,
    destination.lng,
    700
  );
  if (destStops.size < 4) {
    destStops = findNearbyStopIndices(
      stops,
      stopGrid,
      destination.lat,
      destination.lng,
      1300
    );
  }
  const railDestStops = findNearbyStopIndices(
    stops,
    stopGrid,
    destination.lat,
    destination.lng,
    1250
  );
  for (const [sIdx, walkM] of railDestStops.entries()) {
    const id = stops[sIdx][0];
    if ((id.startsWith("METRO_") || id.startsWith("TRAIN_")) && !destStops.has(sIdx)) {
      destStops.set(sIdx, walkM);
    }
  }

  if (originStops.size === 0 || destStops.size === 0) return [];

  const originCandidates: OriginPatternCandidate[] = [];
  const destCandidates: DestPatternCandidate[] = [];

  const directBestByLine = new Map<string, ScoredOption>();

  // 2. Scan all patterns to find origin/destination candidates AND direct (0-transfer) routes
  for (let pIdx = 0; pIdx < patterns.length; pIdx++) {
    const pattern = patterns[pIdx];
    const pStops = pattern.stops;
    if (pStops.length < 2) continue;

    // Best boarding stop near origin (minimizing walk + slight preference for earlier stops)
    let bestBoardPos = -1;
    let bestBoardWalkM = Infinity;

    // Best alighting stop near destination
    let bestAlightPos = -1;
    let bestAlightWalkM = Infinity;

    // Also track all matching origin/dest positions on this pattern for optimal direct pair
    const matchedOrigPositions: Array<{ pos: number; walkM: number }> = [];
    const matchedDestPositions: Array<{ pos: number; walkM: number }> = [];

    for (let pos = 0; pos < pStops.length; pos++) {
      const sIdx = pStops[pos][0];
      const oWalk = originStops.get(sIdx);
      if (oWalk !== undefined) {
        matchedOrigPositions.push({ pos, walkM: oWalk });
        if (oWalk < bestBoardWalkM) {
          bestBoardWalkM = oWalk;
          bestBoardPos = pos;
        }
      }
      const dWalk = destStops.get(sIdx);
      if (dWalk !== undefined) {
        matchedDestPositions.push({ pos, walkM: dWalk });
        if (dWalk < bestAlightWalkM) {
          bestAlightWalkM = dWalk;
          bestAlightPos = pos;
        }
      }
    }

    if (bestBoardPos >= 0 && bestBoardPos < pStops.length - 1) {
      originCandidates.push({
        patternIdx: pIdx,
        boardPos: bestBoardPos,
        boardStopIdx: pStops[bestBoardPos][0],
        boardDistKm: pStops[bestBoardPos][1],
        originWalkM: bestBoardWalkM,
      });
    }

    if (bestAlightPos > 0) {
      destCandidates.push({
        patternIdx: pIdx,
        alightPos: bestAlightPos,
        alightStopIdx: pStops[bestAlightPos][0],
        alightDistKm: pStops[bestAlightPos][1],
        destWalkM: bestAlightWalkM,
      });
    }

    // Check direct (0-transfer) pairs
    if (matchedOrigPositions.length > 0 && matchedDestPositions.length > 0) {
      let bestDirectScore = Infinity;
      let bestPair: {
        oPos: number;
        oWalkM: number;
        dPos: number;
        dWalkM: number;
      } | null = null;

      for (const o of matchedOrigPositions) {
        for (const d of matchedDestPositions) {
          if (d.pos <= o.pos) continue;
          const legDistKm = Math.max(
            0.2,
            pStops[d.pos][1] - pStops[o.pos][1]
          );
          const totalMin =
            walkMinutes(o.walkM) +
            initialWaitMin(pattern.mode) +
            rideMinutes(legDistKm, pattern.mode) +
            walkMinutes(d.walkM);

          if (totalMin < bestDirectScore) {
            bestDirectScore = totalMin;
            bestPair = {
              oPos: o.pos,
              oWalkM: o.walkM,
              dPos: d.pos,
              dWalkM: d.walkM,
            };
          }
        }
      }

      if (bestPair) {
        const boardStop = stops[pStops[bestPair.oPos][0]];
        const alightStop = stops[pStops[bestPair.dPos][0]];
        const legDistKm = Math.max(
          0.2,
          Math.round(
            (pStops[bestPair.dPos][1] - pStops[bestPair.oPos][1]) * 10
          ) / 10
        );
        const legRideMin = rideMinutes(legDistKm, pattern.mode);
        const oWalkMin = walkMinutes(bestPair.oWalkM);
        const dWalkMin = walkMinutes(bestPair.dWalkM);
        const waitMin = initialWaitMin(pattern.mode);
        const totalMin = oWalkMin + waitMin + legRideMin + dWalkMin;

        const legs: RouteLeg[] = [];
        if (bestPair.oWalkM > 25) {
          legs.push({
            type: "walk",
            fromName: origin.label,
            toName: boardStop[1],
            fromLat: origin.lat,
            fromLng: origin.lng,
            toLat: boardStop[2],
            toLng: boardStop[3],
            distanceMeters: bestPair.oWalkM,
            durationMinutes: oWalkMin,
          });
        }
        legs.push({
          type: "transit",
          line: pattern.line,
          slug: pattern.slug,
          mode: pattern.mode,
          color: pattern.color,
          headsign: pattern.headsign,
          boardStopId: boardStop[0],
          boardStopName: boardStop[1],
          boardLat: boardStop[2],
          boardLng: boardStop[3],
          alightStopId: alightStop[0],
          alightStopName: alightStop[1],
          alightLat: alightStop[2],
          alightLng: alightStop[3],
          stopCount: bestPair.dPos - bestPair.oPos,
          distanceKm: legDistKm,
          durationMinutes: legRideMin,
          shape: pStops
            .slice(bestPair.oPos, bestPair.dPos + 1)
            .map(([idx]) => [stops[idx][2], stops[idx][3]]),
        });
        if (bestPair.dWalkM > 25) {
          legs.push({
            type: "walk",
            fromName: alightStop[1],
            toName: destination.label,
            fromLat: alightStop[2],
            fromLng: alightStop[3],
            toLat: destination.lat,
            toLng: destination.lng,
            distanceMeters: bestPair.dWalkM,
            durationMinutes: dWalkMin,
          });
        }

        // Direct routes get a -4 min ranking bonus over 1-transfer routes
        const totalWalkM = bestPair.oWalkM + bestPair.dWalkM;
        const rankScore =
          totalMin -
          4 +
          lineServicePenalty(pattern.line, isNightRio) +
          (totalWalkM > 500 ? (totalWalkM - 500) / 220 : 0) +
          (legDistKm > directTripKm * 2.5 ? (legDistKm - directTripKm * 2.5) * 2 : 0);

        const baseKey = baseLineNumber(pattern.line);
        const existing = directBestByLine.get(baseKey);
        if (!existing || rankScore < existing.score) {
          directBestByLine.set(baseKey, {
            score: rankScore,
            key: `direct|${baseKey}`,
            firstLine: baseKey,
            option: {
              id: `direct-${pattern.line}-${pattern.dirId}`,
              totalMinutes: totalMin,
              totalWalkMeters: totalWalkM,
              transfers: 0,
              lines: [pattern.line],
              legs,
            },
          });
        }
      }
    }
  }

  // 3. Find 1-transfer (baldeação) routes
  // Index upstream stops of destination candidates into a spatial grid for fast O(1) lookup
  interface DestTransferTarget {
    destCand: DestPatternCandidate;
    boardPos2: number;
    boardStopIdx2: number;
    leg2DistKm: number;
    leg2RideMin: number;
    destWalkMin: number;
  }

  // Always preserve rail candidates alongside closest bus candidates
  destCandidates.sort((a, b) => a.destWalkM - b.destWalkM);
  const railDestCands = destCandidates.filter((c) =>
    isRailMode(patterns[c.patternIdx].mode)
  );
  const busDestCands = destCandidates
    .filter((c) => !isRailMode(patterns[c.patternIdx].mode))
    .slice(0, 75);
  const topDestCandidates = [...railDestCands, ...busDestCands];

  originCandidates.sort((a, b) => a.originWalkM - b.originWalkM);
  const railOrigCands = originCandidates.filter((c) =>
    isRailMode(patterns[c.patternIdx].mode)
  );
  const busOrigCands = originCandidates
    .filter((c) => !isRailMode(patterns[c.patternIdx].mode))
    .slice(0, 75);
  const topOriginCandidates = [...railOrigCands, ...busOrigCands];

  const transferGrid = new Map<string, DestTransferTarget[]>();
  const TRANSFER_CELL_DEG = 0.0042; // ~460m so bus-to-Metrô/SuperVia hub transfers match cleanly
  const transferCellKey = (lat: number, lng: number) =>
    `${Math.floor(lat / TRANSFER_CELL_DEG)},${Math.floor(lng / TRANSFER_CELL_DEG)}`;

  for (const dc of topDestCandidates) {
    const p2 = patterns[dc.patternIdx];
    const destWalkMin = walkMinutes(dc.destWalkM);
    for (let pos2 = 0; pos2 < dc.alightPos; pos2++) {
      const sIdx2 = p2.stops[pos2][0];
      const leg2DistKm = Math.max(0.2, dc.alightDistKm - p2.stops[pos2][1]);
      // Skip degenerate <300m second leg unless the whole trip is tiny
      if (leg2DistKm < 0.3 && directTripKm > 1.5) continue;

      const [, , lat2, lng2] = stops[sIdx2];
      const key = transferCellKey(lat2, lng2);
      let bucket = transferGrid.get(key);
      if (!bucket) {
        bucket = [];
        transferGrid.set(key, bucket);
      }
      bucket.push({
        destCand: dc,
        boardPos2: pos2,
        boardStopIdx2: sIdx2,
        leg2DistKm,
        leg2RideMin: rideMinutes(leg2DistKm, p2.mode),
        destWalkMin,
      });
    }
  }

  const MAX_TRANSFER_WALK_M = 340;
  const MAX_RAIL_TRANSFER_WALK_M = 450;
  const transferBestByPair = new Map<string, ScoredOption>();

  for (const oc of topOriginCandidates) {
    const p1 = patterns[oc.patternIdx];
    const oWalkMin = walkMinutes(oc.originWalkM);
    const wait1Min = initialWaitMin(p1.mode);

    for (let pos1 = oc.boardPos + 1; pos1 < p1.stops.length; pos1++) {
      const sIdx1 = p1.stops[pos1][0];
      const leg1DistKm = Math.max(0.2, p1.stops[pos1][1] - oc.boardDistKm);
      if (leg1DistKm < 0.35 && directTripKm > 1.5) continue;

      const stop1 = stops[sIdx1];
      const baseLat = Math.floor(stop1[2] / TRANSFER_CELL_DEG);
      const baseLng = Math.floor(stop1[3] / TRANSFER_CELL_DEG);
      const leg1RideMin = rideMinutes(leg1DistKm, p1.mode);

      for (let dLat = -1; dLat <= 1; dLat++) {
        for (let dLng = -1; dLng <= 1; dLng++) {
          const bucket = transferGrid.get(`${baseLat + dLat},${baseLng + dLng}`);
          if (!bucket) continue;

          for (const target of bucket) {
            const p2 = patterns[target.destCand.patternIdx];
            if (p2.line === p1.line) continue;

            const stop2 = stops[target.boardStopIdx2];
            const straightTransferM =
              sIdx1 === target.boardStopIdx2
                ? 0
                : haversineKm(stop1[2], stop1[3], stop2[2], stop2[3]) * 1000;
            const maxAllowedTransfer =
              isRailMode(p1.mode) || isRailMode(p2.mode)
                ? MAX_RAIL_TRANSFER_WALK_M
                : MAX_TRANSFER_WALK_M;
            if (straightTransferM > maxAllowedTransfer) continue;

            const transferWalkM =
              straightTransferM === 0
                ? 0
                : Math.round(straightTransferM * WALK_SINUOSITY);
            const transferWalkMin = walkMinutes(transferWalkM);
            const totalRideKm = leg1DistKm + target.leg2DistKm;

            // Avoid extreme detours (> 2.8x direct crow-flies distance when trip > 2km)
            if (directTripKm > 2 && totalRideKm > directTripKm * 2.8) continue;

            const totalMin =
              oWalkMin +
              wait1Min +
              leg1RideMin +
              transferWalkMin +
              TRANSFER_WAIT_PENALTY_MIN +
              target.leg2RideMin +
              target.destWalkMin;

            const totalWalkM =
              oc.originWalkM + transferWalkM + target.destCand.destWalkM;
            const pairKey = `${baseLineNumber(p1.line)}|${baseLineNumber(p2.line)}`;
            const rankScore =
              totalMin +
              lineServicePenalty(p1.line, isNightRio) +
              lineServicePenalty(p2.line, isNightRio) +
              (totalWalkM > 550 ? (totalWalkM - 550) / 180 : 0) +
              (transferWalkM > 180 ? 1.5 : 0) +
              (totalRideKm > directTripKm * 2.1
                ? (totalRideKm - directTripKm * 2.1) * 1.5
                : 0);

            const existing = transferBestByPair.get(pairKey);
            if (existing && existing.score <= rankScore) continue;

            const boardStop1 = stops[oc.boardStopIdx];
            const alightStop1 = stop1;
            const boardStop2 = stop2;
            const alightStop2 = stops[target.destCand.alightStopIdx];

            const legs: RouteLeg[] = [];
            if (oc.originWalkM > 25) {
              legs.push({
                type: "walk",
                fromName: origin.label,
                toName: boardStop1[1],
                fromLat: origin.lat,
                fromLng: origin.lng,
                toLat: boardStop1[2],
                toLng: boardStop1[3],
                distanceMeters: oc.originWalkM,
                durationMinutes: oWalkMin,
              });
            }

            const leg1Transit: RouteTransitLeg = {
              type: "transit",
              line: p1.line,
              slug: p1.slug,
              mode: p1.mode,
              color: p1.color,
              headsign: p1.headsign,
              boardStopId: boardStop1[0],
              boardStopName: boardStop1[1],
              boardLat: boardStop1[2],
              boardLng: boardStop1[3],
              alightStopId: alightStop1[0],
              alightStopName: alightStop1[1],
              alightLat: alightStop1[2],
              alightLng: alightStop1[3],
              stopCount: pos1 - oc.boardPos,
              distanceKm: Math.round(leg1DistKm * 10) / 10,
              durationMinutes: leg1RideMin,
              shape: p1.stops
                .slice(oc.boardPos, pos1 + 1)
                .map(([idx]) => [stops[idx][2], stops[idx][3]]),
            };
            legs.push(leg1Transit);

            if (transferWalkM > 25) {
              const transferWalk: RouteWalkLeg = {
                type: "walk",
                fromName: alightStop1[1],
                toName: boardStop2[1],
                fromLat: alightStop1[2],
                fromLng: alightStop1[3],
                toLat: boardStop2[2],
                toLng: boardStop2[3],
                distanceMeters: transferWalkM,
                durationMinutes: transferWalkMin,
              };
              legs.push(transferWalk);
            }

            const leg2Transit: RouteTransitLeg = {
              type: "transit",
              line: p2.line,
              slug: p2.slug,
              mode: p2.mode,
              color: p2.color,
              headsign: p2.headsign,
              boardStopId: boardStop2[0],
              boardStopName: boardStop2[1],
              boardLat: boardStop2[2],
              boardLng: boardStop2[3],
              alightStopId: alightStop2[0],
              alightStopName: alightStop2[1],
              alightLat: alightStop2[2],
              alightLng: alightStop2[3],
              stopCount: target.destCand.alightPos - target.boardPos2,
              distanceKm: Math.round(target.leg2DistKm * 10) / 10,
              durationMinutes: target.leg2RideMin,
              shape: p2.stops
                .slice(target.boardPos2, target.destCand.alightPos + 1)
                .map(([idx]) => [stops[idx][2], stops[idx][3]]),
            };
            legs.push(leg2Transit);

            if (target.destCand.destWalkM > 25) {
              legs.push({
                type: "walk",
                fromName: alightStop2[1],
                toName: destination.label,
                fromLat: alightStop2[2],
                fromLng: alightStop2[3],
                toLat: destination.lat,
                toLng: destination.lng,
                distanceMeters: target.destCand.destWalkM,
                durationMinutes: target.destWalkMin,
              });
            }

            transferBestByPair.set(pairKey, {
              score: rankScore,
              key: pairKey,
              firstLine: baseLineNumber(p1.line),
              option: {
                id: `transfer-${p1.line}-${p2.line}`,
                totalMinutes: totalMin,
                totalWalkMeters: totalWalkM,
                transfers: 1,
                lines: [p1.line, p2.line],
                legs,
              },
            });
          }
        }
      }
    }
  }

  // 4. Combine & select diverse top options
  const fastestDirectTimeByLine = new Map<string, number>();
  for (const d of directBestByLine.values()) {
    fastestDirectTimeByLine.set(d.firstLine, d.option.totalMinutes);
  }

  const allCandidates: ScoredOption[] = [
    ...directBestByLine.values(),
    ...Array.from(transferBestByPair.values()).filter((cand) => {
      // Skip redundant transfer that includes a line already offering a faster direct ride
      return !cand.option.lines.some((line) => {
        const directMin = fastestDirectTimeByLine.get(baseLineNumber(line));
        return directMin !== undefined && directMin <= cand.option.totalMinutes + 2;
      });
    }),
  ];
  allCandidates.sort((a, b) => a.score - b.score);

  const chosen: RouteOption[] = [];
  const firstLineCounts = new Map<string, number>();
  const secondLineCounts = new Map<string, number>();

  for (const cand of allCandidates) {
    if (chosen.length >= maxOptions) break;
    const count1 = firstLineCounts.get(cand.firstLine) ?? 0;
    const secondLine = cand.option.lines[1]
      ? baseLineNumber(cand.option.lines[1])
      : null;
    const count2 = secondLine ? (secondLineCounts.get(secondLine) ?? 0) : 0;

    if (count1 >= 2 && allCandidates.length > maxOptions) continue;
    if (secondLine && count2 >= 2 && allCandidates.length > maxOptions) continue;

    chosen.push(cand.option);
    firstLineCounts.set(cand.firstLine, count1 + 1);
    if (secondLine) secondLineCounts.set(secondLine, count2 + 1);
  }

  // If diversity filter left slots unfilled, backfill
  if (chosen.length < maxOptions) {
    const chosenIds = new Set(chosen.map((c) => c.id));
    for (const cand of allCandidates) {
      if (chosen.length >= maxOptions) break;
      if (chosenIds.has(cand.option.id)) continue;
      chosen.push(cand.option);
      chosenIds.add(cand.option.id);
    }
  }

  return chosen;
}
