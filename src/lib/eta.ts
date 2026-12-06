import { classifyVehicle } from "./fleet";
import { angularDiffDeg, haversineKm, projectPointOnShape } from "./geo";
import { formatGtfsMinute, getRioTimeContext } from "./schedule";
import type {
  ClosestFavoriteBus,
  FleetClass,
  GtfsStop,
  LineDetailData,
  LineDirectionData,
  LiveVehicle,
  StopArrivalPrediction,
  UpcomingStopEta,
  VehicleEtaInfo,
} from "./types";

/**
 * Mandatory minimum fallback speed (km/h) used when vehicle is stopped or very slow.
 * The Rio SMTR GTFS-RT `speed` field is already in km/h.
 */
export const MIN_FALLBACK_SPEED_KMH = 16;
export const MAX_REALISTIC_SPEED_KMH = 95;
const URBAN_SINUOSITY_FACTOR = 1.25;
const MAX_CORRIDOR_PERP_DIST_KM = 1.1;
const MAX_APPROACH_DIST_KM = 18;
const ARRIVED_TOLERANCE_KM = 0.08;

export interface EffectiveSpeedResult {
  speedKmh: number;
  usedFallback: boolean;
}

export function getEffectiveSpeedKmh(
  rawSpeedKmh: number
): EffectiveSpeedResult {
  if (
    !Number.isFinite(rawSpeedKmh) ||
    rawSpeedKmh <= 0 ||
    rawSpeedKmh < MIN_FALLBACK_SPEED_KMH
  ) {
    return { speedKmh: MIN_FALLBACK_SPEED_KMH, usedFallback: true };
  }
  return {
    speedKmh: Math.min(rawSpeedKmh, MAX_REALISTIC_SPEED_KMH),
    usedFallback: false,
  };
}

export function calculateEtaMinutes(
  distanceKm: number,
  rawSpeedKmh: number
): {
  etaMinutes: number;
  effectiveSpeedKmh: number;
  usedFallbackSpeed: boolean;
} {
  const safeDist = Math.max(0, distanceKm);
  const { speedKmh, usedFallback } = getEffectiveSpeedKmh(rawSpeedKmh);
  const etaMinutes = Math.max(0, Math.round((safeDist / speedKmh) * 60));
  return {
    etaMinutes,
    effectiveSpeedKmh: speedKmh,
    usedFallbackSpeed: usedFallback,
  };
}

interface MatchedDirection {
  direction: LineDirectionData;
  vehicleDistAlongKm: number;
  perpDistKm: number;
}

function projectVehicleOnDirection(
  vehicle: LiveVehicle,
  direction: LineDirectionData
): MatchedDirection | null {
  if (direction.shape.length >= 2) {
    const proj = projectPointOnShape(vehicle.lat, vehicle.lng, direction.shape);
    if (proj) {
      return {
        direction,
        vehicleDistAlongKm: proj.distAlongKm,
        perpDistKm: proj.perpDistKm,
      };
    }
  }

  // Fallback: project onto stop chain if shape is unavailable
  if (direction.stops.length > 0) {
    const stopCoords: [number, number][] = direction.stops.map((s) => [
      s.lat,
      s.lng,
    ]);
    const proj = projectPointOnShape(vehicle.lat, vehicle.lng, stopCoords);
    if (proj) {
      return {
        direction,
        vehicleDistAlongKm: proj.distAlongKm,
        perpDistKm: proj.perpDistKm,
      };
    }
  }

  return null;
}

export function matchVehicleToDirection(
  vehicle: LiveVehicle,
  directions: LineDirectionData[]
): MatchedDirection | null {
  if (!directions || directions.length === 0) return null;

  // If GTFS-RT provides a valid directionId matching one of our directions, prefer it when close enough
  if (vehicle.directionId !== undefined && vehicle.directionId !== null) {
    const exact = directions.find(
      (d) => d.directionId === String(vehicle.directionId)
    );
    if (exact) {
      const proj = projectVehicleOnDirection(vehicle, exact);
      if (proj && proj.perpDistKm <= MAX_CORRIDOR_PERP_DIST_KM * 1.5) {
        return proj;
      }
    }
  }

  let best: MatchedDirection | null = null;
  let bestScore = Infinity;

  for (const dir of directions) {
    const proj = projectVehicleOnDirection(vehicle, dir);
    if (!proj) continue;

    let score = proj.perpDistKm;
    if (
      vehicle.bearing !== undefined &&
      vehicle.bearing > 0 &&
      dir.shape.length >= 2
    ) {
      const rawProj = projectPointOnShape(vehicle.lat, vehicle.lng, dir.shape);
      if (rawProj) {
        const angleDiff = angularDiffDeg(
          vehicle.bearing,
          rawProj.segmentBearing
        );
        // Penalize opposite-direction segments heavily
        score += (angleDiff / 180) * 0.9;
      }
    }

    if (score < bestScore) {
      bestScore = score;
      best = proj;
    }
  }

  return best;
}

/**
 * Returns real-time arriving bus predictions for a specific stop across visible lines.
 */
export function getApproachingVehiclesForStop(
  stopId: string,
  lineDataMap: Record<string, LineDetailData>,
  vehicles: LiveVehicle[],
  fleetClassifier: (ordem: string) => FleetClass = classifyVehicle
): StopArrivalPrediction[] {
  const predictions: StopArrivalPrediction[] = [];

  for (const vehicle of vehicles) {
    const lineData = lineDataMap[vehicle.line];
    if (!lineData) continue;

    const matched = matchVehicleToDirection(vehicle, lineData.directions);
    if (!matched) continue;

    // Look for the target stop in the matched direction
    const stopInMatchedDir = matched.direction.stops.find(
      (s) => s.id === stopId
    );
    if (!stopInMatchedDir) continue;
    if (matched.perpDistKm > MAX_CORRIDOR_PERP_DIST_KM) continue;

    const remainingKm = stopInMatchedDir.distKm - matched.vehicleDistAlongKm;
    // Skip buses that have already passed this stop or are too far away
    if (
      remainingKm < -ARRIVED_TOLERANCE_KM ||
      remainingKm > MAX_APPROACH_DIST_KM
    ) {
      continue;
    }

    const clampedDistKm = Math.max(0, remainingKm);
    const { etaMinutes, usedFallbackSpeed } = calculateEtaMinutes(
      clampedDistKm,
      vehicle.speedKmh
    );

    predictions.push({
      kind: "realtime",
      line: lineData.line,
      color: lineData.color,
      headsign: matched.direction.headsign || lineData.longName,
      etaMinutes,
      distanceKm: Math.round(clampedDistKm * 10) / 10,
      vehicle,
      fleetClass: fleetClassifier(vehicle.ordem),
      usedFallbackSpeed,
      trafficStatus: vehicle.trafficStatus,
    });
  }

  predictions.sort((a, b) => a.etaMinutes - b.etaMinutes);
  return predictions;
}

/**
 * Calculates ETA for a clicked bus to either:
 * 1. The currently selected stop (if on that bus's line),
 * 2. The nearest stop to the user's location on that bus's line, or
 * 3. The next upcoming stop along the bus's route (fallback if no location/selected stop).
 */
export function calculateVehicleEta(
  vehicle: LiveVehicle,
  lineData: LineDetailData | undefined,
  selectedStopId: string | null,
  userLocation: { lat: number; lng: number } | null
): VehicleEtaInfo | null {
  if (!lineData || lineData.directions.length === 0) return null;

  const matched = matchVehicleToDirection(vehicle, lineData.directions);
  const activeDirection = matched?.direction ?? lineData.directions[0];
  const vehicleDistKm = matched?.vehicleDistAlongKm ?? 0;

  let targetStop: GtfsStop | null = null;
  let targetReason: VehicleEtaInfo["targetReason"] = "next-route-stop";
  let sameDirectionTarget = false;

  // 1. Selected stop on this line takes priority
  if (selectedStopId) {
    const inActive = activeDirection.stops.find((s) => s.id === selectedStopId);
    if (inActive) {
      targetStop = inActive;
      targetReason = "selected-stop";
      sameDirectionTarget = true;
    } else {
      for (const dir of lineData.directions) {
        const found = dir.stops.find((s) => s.id === selectedStopId);
        if (found) {
          targetStop = found;
          targetReason = "selected-stop";
          sameDirectionTarget = false;
          break;
        }
      }
    }
  }

  // 2. Nearest stop to user on this line
  if (!targetStop && userLocation) {
    let bestStop: GtfsStop | null = null;
    let bestUserDist = Infinity;

    // Prefer stops on the vehicle's active direction first
    for (const stop of activeDirection.stops) {
      const d = haversineKm(
        userLocation.lat,
        userLocation.lng,
        stop.lat,
        stop.lng
      );
      if (d < bestUserDist) {
        bestUserDist = d;
        bestStop = stop;
      }
    }

    if (bestStop) {
      targetStop = bestStop;
      targetReason = "nearest-user-stop";
      sameDirectionTarget = true;
    }
  }

  // 3. Fallback: next upcoming stop along the bus's route
  if (!targetStop && activeDirection.stops.length > 0) {
    const upcoming = activeDirection.stops.find(
      (s) => s.distKm >= vehicleDistKm - ARRIVED_TOLERANCE_KM
    );
    targetStop = upcoming ?? activeDirection.stops[activeDirection.stops.length - 1];
    targetReason = "next-route-stop";
    sameDirectionTarget = true;
  }

  if (!targetStop) return null;

  let distanceKm: number;
  if (
    matched &&
    sameDirectionTarget &&
    matched.perpDistKm <= MAX_CORRIDOR_PERP_DIST_KM &&
    targetStop.distKm >= vehicleDistKm - ARRIVED_TOLERANCE_KM
  ) {
    distanceKm = Math.max(0, targetStop.distKm - vehicleDistKm);
  } else {
    distanceKm =
      haversineKm(vehicle.lat, vehicle.lng, targetStop.lat, targetStop.lng) *
      URBAN_SINUOSITY_FACTOR;
  }

  const { etaMinutes, effectiveSpeedKmh, usedFallbackSpeed } =
    calculateEtaMinutes(distanceKm, vehicle.speedKmh);

  return {
    targetStop,
    targetReason,
    distanceKm: Math.round(distanceKm * 10) / 10,
    etaMinutes,
    effectiveSpeedKmh,
    usedFallbackSpeed,
  };
}

/**
 * Returns the next upcoming stops along a vehicle's matched direction with ETA clock times,
 * powering the clean vertical stop timeline inside the Vehicle Detail sheet.
 */
export function getUpcomingStopsForVehicle(
  vehicle: LiveVehicle,
  lineData: LineDetailData | undefined,
  targetStopId: string | null,
  maxStops = 5,
  now: Date = new Date()
): UpcomingStopEta[] {
  if (!lineData || lineData.directions.length === 0) return [];

  const matched = matchVehicleToDirection(vehicle, lineData.directions);
  const direction = matched?.direction ?? lineData.directions[0];
  const vehicleDistKm = matched?.vehicleDistAlongKm ?? 0;
  const { currentMinute } = getRioTimeContext(now);

  const upcoming = direction.stops.filter(
    (s) => s.distKm >= vehicleDistKm - ARRIVED_TOLERANCE_KM
  );

  const slice = upcoming.slice(0, maxStops);
  if (
    targetStopId &&
    !slice.some((s) => s.id === targetStopId) &&
    upcoming.some((s) => s.id === targetStopId)
  ) {
    const target = upcoming.find((s) => s.id === targetStopId);
    if (target) {
      slice[slice.length - 1] = target;
    }
  }

  return slice.map((stop) => {
    const distKm = Math.max(0, stop.distKm - vehicleDistKm);
    const { etaMinutes } = calculateEtaMinutes(distKm, vehicle.speedKmh);
    return {
      stop,
      distanceKm: Math.round(distKm * 10) / 10,
      etaMinutes,
      estimatedClock: formatGtfsMinute(currentMinute + etaMinutes),
      isTarget: stop.id === targetStopId,
    };
  });
}

/**
 * Finds the single closest approaching live bus among the user's favorited lines,
 * anchored to the nearest stop to `referencePoint` (GPS -> Casa -> Centro do Rio).
 */
export function findClosestFavoriteBus(
  favoriteLines: string[],
  lineDataMap: Record<string, LineDetailData>,
  vehicles: LiveVehicle[],
  referencePoint: { lat: number; lng: number },
  fleetClassifier: (ordem: string) => FleetClass = classifyVehicle
): ClosestFavoriteBus | null {
  if (favoriteLines.length === 0 || vehicles.length === 0) return null;

  const favSet = new Set(favoriteLines.map((l) => l.trim().toUpperCase()));
  const favVehicles = vehicles.filter((v) => favSet.has(v.line.toUpperCase()));
  if (favVehicles.length === 0) return null;

  let best: ClosestFavoriteBus | null = null;
  let bestScore = Infinity;

  // 1. Primary pass: approaching buses heading toward the nearest stop of each favorite line direction
  for (const favLine of favoriteLines) {
    const lineData = lineDataMap[favLine];
    if (!lineData || lineData.directions.length === 0) continue;

    const lineVehicles = favVehicles.filter(
      (v) => v.line.toUpperCase() === favLine.toUpperCase()
    );
    if (lineVehicles.length === 0) continue;

    const checkedStopIds = new Set<string>();
    for (const dir of lineData.directions) {
      if (dir.stops.length === 0) continue;
      let nearestStop: GtfsStop = dir.stops[0];
      let nearestDistKm = Infinity;

      for (const s of dir.stops) {
        const d = haversineKm(
          referencePoint.lat,
          referencePoint.lng,
          s.lat,
          s.lng
        );
        if (d < nearestDistKm) {
          nearestDistKm = d;
          nearestStop = s;
        }
      }

      if (checkedStopIds.has(nearestStop.id)) continue;
      checkedStopIds.add(nearestStop.id);

      const approaching = getApproachingVehiclesForStop(
        nearestStop.id,
        { [lineData.line]: lineData },
        lineVehicles,
        fleetClassifier
      );

      for (const pred of approaching) {
        if (!pred.vehicle) continue;
        // Slight preference for stops closer to the user when ETAs tie
        const score = pred.etaMinutes + Math.min(nearestDistKm, 4) * 0.5;
        if (score < bestScore) {
          bestScore = score;
          best = {
            line: lineData.line,
            color: lineData.color,
            mode: lineData.mode,
            headsign: pred.headsign || lineData.longName,
            etaMinutes: pred.etaMinutes,
            distanceKm: pred.distanceKm ?? 0,
            stopId: nearestStop.id,
            stopName: nearestStop.name,
            vehicle: pred.vehicle,
            fleetClass: pred.fleetClass ?? fleetClassifier(pred.vehicle.ordem),
            trafficStatus: pred.vehicle.trafficStatus,
          };
        }
      }
    }
  }

  if (best) return best;

  // 2. Fallback pass: closest live favorite vehicle even if none is directly approaching the nearest stop
  for (const vehicle of favVehicles) {
    const lineData = lineDataMap[vehicle.line];
    if (!lineData) continue;
    const eta = calculateVehicleEta(vehicle, lineData, null, referencePoint);
    if (!eta) continue;
    const score = eta.etaMinutes + eta.distanceKm * 0.1;
    if (score < bestScore) {
      bestScore = score;
      best = {
        line: lineData.line,
        color: lineData.color,
        mode: lineData.mode,
        headsign: lineData.longName,
        etaMinutes: eta.etaMinutes,
        distanceKm: eta.distanceKm,
        stopId: eta.targetStop.id,
        stopName: eta.targetStop.name,
        vehicle,
        fleetClass: fleetClassifier(vehicle.ordem),
        trafficStatus: vehicle.trafficStatus,
      };
    }
  }

  return best;
}
