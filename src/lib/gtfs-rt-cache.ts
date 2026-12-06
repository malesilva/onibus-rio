import fs from "node:fs";
import path from "node:path";
import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import type { LiveVehicle, RouteMode } from "./types";

export const GTFS_RT_VEHICLE_POSITIONS_URL =
  "https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions";

export const GTFS_RT_BRT_VEHICLE_POSITIONS_URL =
  "https://dados.mobilidade.rio/gtfs/realtime/brt/vehicle-positions";

export const CACHE_TTL_MS = 10_000;

interface CachedFeed {
  vehicles: LiveVehicle[];
  fetchedAt: number;
}

type GtfsRtFeedMode = "sppo" | "brt";

const feedCacheByMode: Record<GtfsRtFeedMode, CachedFeed | null> = {
  sppo: null,
  brt: null,
};

const inFlightByMode: Record<GtfsRtFeedMode, Promise<CachedFeed> | null> = {
  sppo: null,
  brt: null,
};

let cachedRouteIdMap: Record<string, string> | null = null;
let cachedRouteMapMtime = 0;

let cachedBrtLines: Set<string> | null = null;
let cachedBrtLinesMtime = 0;

function loadRouteIdMap(): Record<string, string> {
  const mapPath = path.resolve(process.cwd(), "public/gtfs/route-id-map.json");
  try {
    const stat = fs.statSync(mapPath);
    if (cachedRouteIdMap && stat.mtimeMs === cachedRouteMapMtime) {
      return cachedRouteIdMap;
    }
    const raw = fs.readFileSync(mapPath, "utf8");
    cachedRouteIdMap = JSON.parse(raw) as Record<string, string>;
    cachedRouteMapMtime = stat.mtimeMs;
    return cachedRouteIdMap;
  } catch {
    return cachedRouteIdMap ?? {};
  }
}

export function loadBrtLinesSet(): Set<string> {
  const brtPath = path.resolve(process.cwd(), "public/gtfs/brt-lines.json");
  try {
    const stat = fs.statSync(brtPath);
    if (cachedBrtLines && stat.mtimeMs === cachedBrtLinesMtime) {
      return cachedBrtLines;
    }
    const raw = fs.readFileSync(brtPath, "utf8");
    const arr = JSON.parse(raw) as string[];
    cachedBrtLines = new Set(arr.map((l) => l.trim().toUpperCase()));
    cachedBrtLinesMtime = stat.mtimeMs;
    return cachedBrtLines;
  } catch {
    return cachedBrtLines ?? new Set();
  }
}

/**
 * Fallback line extractor for Rio SMTR route_id codes (e.g. "O0804AAA0A0" -> "804").
 * Primary lookup always uses the indexed public/gtfs/route-id-map.json.
 */
export function inferLineFromRouteId(
  routeId: string,
  routeIdMap: Record<string, string>
): string {
  if (!routeId) return "";
  const exact = routeIdMap[routeId];
  if (exact) return exact;

  // Common SMTR SPPO pattern: O0474AAA0A0 (O + zero-padded line digits + 3-letter service suffix)
  const match = routeId.match(/^O0*([0-9]+)[A-Z]{2,}/i);
  if (match && match[1]) {
    return match[1].toUpperCase();
  }

  // BRT route_id pattern (e.g. 200002211100 -> 22)
  const brtMatch = routeId.match(/^20000*([0-9]{1,3})[0-9]{4,}$/);
  if (brtMatch && brtMatch[1]) {
    return brtMatch[1];
  }

  return routeId.trim();
}

export function decodeGtfsRtFeed(
  buffer: Uint8Array,
  routeIdMap: Record<string, string>,
  mode: RouteMode = "sppo"
): LiveVehicle[] {
  const feed =
    GtfsRealtimeBindings.transit_realtime.FeedMessage.decode(buffer);

  const vehicles: LiveVehicle[] = [];
  const headerTs = Number(feed.header?.timestamp ?? 0);

  for (const entity of feed.entity ?? []) {
    const v = entity.vehicle;
    const pos = v?.position;
    if (!v || !pos) continue;

    const lat = Number(pos.latitude);
    const lng = Number(pos.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (lat === 0 && lng === 0) continue;

    const routeId = (v.trip?.routeId ?? "").trim();
    const line = inferLineFromRouteId(routeId, routeIdMap);
    if (!line) continue;

    // Mandatory constraint: Rio SMTR GTFS-RT speed field is already in km/h
    const rawSpeed = Number(pos.speed ?? 0);
    const speedKmh =
      Number.isFinite(rawSpeed) && rawSpeed > 0
        ? Math.round(rawSpeed * 10) / 10
        : 0;

    const rawBearing =
      pos.bearing !== undefined && pos.bearing !== null
        ? Number(pos.bearing)
        : undefined;
    const bearing =
      rawBearing !== undefined && Number.isFinite(rawBearing)
        ? ((rawBearing % 360) + 360) % 360
        : undefined;

    const ordem = (
      v.vehicle?.label ||
      v.vehicle?.id ||
      entity.id ||
      ""
    ).trim();

    const ts = Number(v.timestamp ?? headerTs ?? Math.floor(Date.now() / 1000));

    vehicles.push({
      id: (entity.id || ordem || `${mode}-${line}-${lat}-${lng}`).trim(),
      ordem: ordem || "Desconhecido",
      line,
      routeId,
      mode,
      tripId: v.trip?.tripId || undefined,
      directionId:
        v.trip?.directionId !== undefined && v.trip?.directionId !== null
          ? Number(v.trip.directionId)
          : undefined,
      lat,
      lng,
      bearing,
      speedKmh,
      timestamp:
        Number.isFinite(ts) && ts > 0 ? ts : Math.floor(Date.now() / 1000),
    });
  }

  return vehicles;
}

export async function fetchAllVehiclesCached(options?: {
  mode?: GtfsRtFeedMode;
  fetcher?: (url: string) => Promise<Uint8Array>;
  routeIdMap?: Record<string, string>;
  nowMs?: number;
  forceRefresh?: boolean;
}): Promise<{
  vehicles: LiveVehicle[];
  fetchedAt: number;
  cacheHit: boolean;
}> {
  const mode: GtfsRtFeedMode = options?.mode ?? "sppo";
  const url =
    mode === "brt"
      ? GTFS_RT_BRT_VEHICLE_POSITIONS_URL
      : GTFS_RT_VEHICLE_POSITIONS_URL;
  const now = options?.nowMs ?? Date.now();
  const cached = feedCacheByMode[mode];

  if (!options?.forceRefresh && cached && now - cached.fetchedAt < CACHE_TTL_MS) {
    return {
      vehicles: cached.vehicles,
      fetchedAt: cached.fetchedAt,
      cacheHit: true,
    };
  }

  const existingInFlight = inFlightByMode[mode];
  if (existingInFlight && !options?.forceRefresh) {
    const res = await existingInFlight;
    return {
      vehicles: res.vehicles,
      fetchedAt: res.fetchedAt,
      cacheHit: true,
    };
  }

  const doFetch = async (): Promise<CachedFeed> => {
    let bytes: Uint8Array;
    if (options?.fetcher) {
      bytes = await options.fetcher(url);
    } else {
      const response = await fetch(url, {
        cache: "no-store",
        headers: {
          Accept: "application/x-protobuf",
        },
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        throw new Error(
          `SMTR GTFS-RT (${mode.toUpperCase()}) respondeu HTTP ${response.status}`
        );
      }
      bytes = new Uint8Array(await response.arrayBuffer());
    }

    const routeMap = options?.routeIdMap ?? loadRouteIdMap();
    const vehicles = decodeGtfsRtFeed(bytes, routeMap, mode);
    const snapshot: CachedFeed = {
      vehicles,
      fetchedAt: options?.nowMs ?? Date.now(),
    };
    feedCacheByMode[mode] = snapshot;
    return snapshot;
  };

  inFlightByMode[mode] = doFetch();
  try {
    const result = await inFlightByMode[mode]!;
    return {
      vehicles: result.vehicles,
      fetchedAt: result.fetchedAt,
      cacheHit: false,
    };
  } catch (error) {
    if (cached && now - cached.fetchedAt < CACHE_TTL_MS * 6) {
      return {
        vehicles: cached.vehicles,
        fetchedAt: cached.fetchedAt,
        cacheHit: true,
      };
    }
    throw error;
  } finally {
    inFlightByMode[mode] = null;
  }
}

export function filterVehiclesByLines(
  vehicles: LiveVehicle[],
  requestedLines: string[]
): LiveVehicle[] {
  if (requestedLines.length === 0) return [];
  const normalizedSet = new Set(
    requestedLines.map((l) => l.trim().toUpperCase()).filter(Boolean)
  );
  if (normalizedSet.size === 0) return [];

  return vehicles.filter(
    (v) =>
      normalizedSet.has(v.line.toUpperCase()) ||
      normalizedSet.has(v.routeId.toUpperCase())
  );
}

/** Test utility to reset in-memory cache between unit tests */
export function resetVehiclesCacheForTest() {
  feedCacheByMode.sppo = null;
  feedCacheByMode.brt = null;
  inFlightByMode.sppo = null;
  inFlightByMode.brt = null;
}
