import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getApproachingVehiclesForStop } from "@/lib/eta";
import {
  fetchAllVehiclesCached,
  filterVehiclesByLines,
} from "@/lib/gtfs-rt-cache";
import {
  planRioTransitRoute,
  sliceShapeBetweenStops,
  type RoutingGraph,
} from "@/lib/router";
import type {
  LineDetailData,
  RouteMode,
  RoutePlanResponse,
  RouteTransitLeg,
  TripPlace,
} from "@/lib/types";

export const dynamic = "force-dynamic";

let cachedGraph: RoutingGraph | null = null;
let cachedGraphMtime = 0;

function loadRoutingGraph(): RoutingGraph {
  const filePath = path.resolve(
    process.cwd(),
    "public/gtfs/routing-graph.json"
  );
  const stat = fs.statSync(filePath);
  if (cachedGraph && stat.mtimeMs === cachedGraphMtime) {
    return cachedGraph;
  }
  const raw = fs.readFileSync(filePath, "utf8");
  cachedGraph = JSON.parse(raw) as RoutingGraph;
  cachedGraphMtime = stat.mtimeMs;
  return cachedGraph;
}

const lineDetailCache = new Map<string, LineDetailData>();

function loadLineDetail(slug: string): LineDetailData | null {
  const cached = lineDetailCache.get(slug);
  if (cached) return cached;
  try {
    const filePath = path.resolve(
      process.cwd(),
      `public/gtfs/lines/${slug}.json`
    );
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw) as LineDetailData;
    if (lineDetailCache.size > 120) {
      const oldestKey = lineDetailCache.keys().next().value;
      if (oldestKey) lineDetailCache.delete(oldestKey);
    }
    lineDetailCache.set(slug, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const oLat = Number(sp.get("oLat"));
  const oLng = Number(sp.get("oLng"));
  const dLat = Number(sp.get("dLat"));
  const dLng = Number(sp.get("dLng"));
  const oLabel = (sp.get("oLabel") ?? "Origem").trim().slice(0, 140);
  const dLabel = (sp.get("dLabel") ?? "Destino").trim().slice(0, 140);

  if (
    !Number.isFinite(oLat) ||
    !Number.isFinite(oLng) ||
    !Number.isFinite(dLat) ||
    !Number.isFinite(dLng)
  ) {
    return NextResponse.json(
      { error: "Coordenadas de origem e destino são obrigatórias." },
      { status: 400 }
    );
  }

  try {
    const graph = loadRoutingGraph();
    const origin: TripPlace = { label: oLabel || "Origem", lat: oLat, lng: oLng };
    const destination: TripPlace = {
      label: dLabel || "Destino",
      lat: dLat,
      lng: dLng,
    };

    const options = planRioTransitRoute(graph, origin, destination, 4);

    // Collect line details for accurate GTFS shape slicing & live ETA enrichment
    const lineDataByLine: Record<string, LineDetailData> = {};
    const firstLegLines = new Set<string>();
    const neededModes = new Set<"sppo" | "brt">();

    for (const option of options) {
      let seenFirstTransit = false;
      for (const leg of option.legs) {
        if (leg.type !== "transit") continue;
        const isLiveBusMode = leg.mode === "sppo" || leg.mode === "brt";
        if (isLiveBusMode) {
          const detail = loadLineDetail(leg.slug);
          if (detail) {
            lineDataByLine[leg.line] = detail;
            const matchingDir =
              detail.directions.find(
                (d) =>
                  d.stops.some((s) => s.id === leg.boardStopId) &&
                  d.stops.some((s) => s.id === leg.alightStopId)
              ) ?? detail.directions[0];
            if (matchingDir && matchingDir.shape.length >= 2) {
              leg.shape = sliceShapeBetweenStops(
                matchingDir.shape,
                leg.boardLat,
                leg.boardLng,
                leg.alightLat,
                leg.alightLng
              );
            }
          }
          if (!seenFirstTransit) {
            firstLegLines.add(leg.line);
            neededModes.add(leg.mode as "sppo" | "brt");
          }
        }
        seenFirstTransit = true;
      }
    }

    // Best-effort real-time enrichment for the first transit leg of each option
    if (firstLegLines.size > 0) {
      try {
        const modeList = Array.from(neededModes);
        const feeds = await Promise.all(
          modeList.map((mode) =>
            fetchAllVehiclesCached({ mode }).catch(() => ({
              vehicles: [],
              fetchedAt: Date.now(),
              cacheHit: false,
            }))
          )
        );
        const allVehicles = feeds.flatMap((f) => f.vehicles);
        const relevantVehicles = filterVehiclesByLines(
          allVehicles,
          Array.from(firstLegLines)
        );

        for (const option of options) {
          const firstTransit = option.legs.find(
            (l): l is RouteTransitLeg => l.type === "transit"
          );
          if (!firstTransit) continue;
          const lineDetail = lineDataByLine[firstTransit.line];
          if (!lineDetail) continue;

          const preds = getApproachingVehiclesForStop(
            firstTransit.boardStopId,
            { [firstTransit.line]: lineDetail },
            relevantVehicles
          );
          if (preds.length > 0) {
            firstTransit.liveNextBusMinutes = preds[0].etaMinutes;
            firstTransit.liveVehicleOrdem = preds[0].vehicle?.ordem;
          } else {
            firstTransit.liveNextBusMinutes = null;
          }
        }
      } catch {
        // Non-blocking: route still works cleanly without live ETA
      }
    }

    const payload: RoutePlanResponse = {
      origin,
      destination,
      options,
      computedAt: Date.now(),
    };

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Não foi possível calcular o trajeto.",
      },
      { status: 500 }
    );
  }
}
