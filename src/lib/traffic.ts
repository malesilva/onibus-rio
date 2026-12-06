import { haversineKm } from "./geo";
import type { LiveVehicle, VehicleTrafficStatus } from "./types";

export interface VehicleMotionSample {
  lat: number;
  lng: number;
  lowSpeedSinceMs: number | null;
  lastSeenMs: number;
}

const STOPPED_THRESHOLD_SEC = 45;
const SLOW_PERSIST_THRESHOLD_SEC = 20;
const NEARLY_STATIONARY_METERS = 25;

/**
 * Tracks consecutive live polls per vehicle to detect stopped/congested buses
 * without falsely flagging brief traffic-light stops on the first poll.
 */
export function annotateVehicleTrafficStatus(
  vehicles: LiveVehicle[],
  tracker: Map<string, VehicleMotionSample>,
  nowMs: number = Date.now()
): LiveVehicle[] {
  const activeIds = new Set<string>();

  const annotated = vehicles.map((v) => {
    activeIds.add(v.id);
    const prev = tracker.get(v.id);
    const movedMeters = prev
      ? haversineKm(prev.lat, prev.lng, v.lat, v.lng) * 1000
      : Infinity;

    const isStoppedOrCrawling =
      v.speedKmh <= 3 || (prev !== undefined && movedMeters < NEARLY_STATIONARY_METERS && v.speedKmh <= 6);

    let lowSpeedSinceMs: number | null = null;
    if (isStoppedOrCrawling) {
      lowSpeedSinceMs = prev?.lowSpeedSinceMs ?? nowMs;
    }

    tracker.set(v.id, {
      lat: v.lat,
      lng: v.lng,
      lowSpeedSinceMs,
      lastSeenMs: nowMs,
    });

    const stoppedSeconds =
      lowSpeedSinceMs !== null
        ? Math.max(0, Math.round((nowMs - lowSpeedSinceMs) / 1000))
        : 0;

    let trafficStatus: VehicleTrafficStatus = "flowing";
    if (stoppedSeconds >= STOPPED_THRESHOLD_SEC) {
      trafficStatus = "stopped";
    } else if (
      stoppedSeconds >= SLOW_PERSIST_THRESHOLD_SEC ||
      (v.speedKmh > 0 && v.speedKmh <= 7)
    ) {
      trafficStatus = "slow";
    }

    return {
      ...v,
      trafficStatus,
      stoppedSeconds,
    };
  });

  // Prune stale vehicles unseen for > 5 minutes
  for (const [id, sample] of tracker.entries()) {
    if (!activeIds.has(id) && nowMs - sample.lastSeenMs > 300_000) {
      tracker.delete(id);
    }
  }

  return annotated;
}

export function getTrafficBadgeMeta(status?: VehicleTrafficStatus): {
  label: string;
  shortLabel: string;
  tone: string;
} | null {
  if (status === "stopped") {
    return {
      label: "Parado · engarrafado",
      shortLabel: "Parado",
      tone: "bg-rose-50 text-rose-700 ring-1 ring-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800/60",
    };
  }
  if (status === "slow") {
    return {
      label: "Trânsito lento",
      shortLabel: "Trânsito lento",
      tone: "bg-amber-50 text-amber-800 ring-1 ring-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/60",
    };
  }
  return null;
}
