import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { haversineKm } from "@/lib/geo";
import type { NearbyResponse, RouteIndexEntry } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type CompactStopRow = [string, string, number, number, string[]];

let cachedStops: CompactStopRow[] | null = null;
let cachedRoutesMap: Map<string, RouteIndexEntry> | null = null;

function loadIndexes() {
  if (!cachedStops) {
    const stopsPath = path.resolve(process.cwd(), "public/gtfs/stops-index.json");
    cachedStops = JSON.parse(
      fs.readFileSync(stopsPath, "utf8")
    ) as CompactStopRow[];
  }
  if (!cachedRoutesMap) {
    const routesPath = path.resolve(
      process.cwd(),
      "public/gtfs/routes-index.json"
    );
    const routes = JSON.parse(
      fs.readFileSync(routesPath, "utf8")
    ) as RouteIndexEntry[];
    cachedRoutesMap = new Map(routes.map((r) => [r.line, r]));
  }
  return { stops: cachedStops, routesMap: cachedRoutesMap };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));
  const requestedRadius = Number(searchParams.get("radius") ?? "500");

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json(
      { error: "Parâmetros lat e lng são obrigatórios." },
      { status: 400 }
    );
  }

  const baseRadiusM = Math.min(
    Math.max(Number.isFinite(requestedRadius) ? requestedRadius : 500, 150),
    2000
  );

  try {
    const { stops, routesMap } = loadIndexes();

    const findWithin = (radiusM: number) => {
      const radiusKm = radiusM / 1000;
      const latDelta = radiusKm / 111.32;
      const lngDelta =
        radiusKm / (111.32 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));

      const matches: {
        id: string;
        name: string;
        lat: number;
        lng: number;
        distanceMeters: number;
        lines: string[];
      }[] = [];

      for (const [id, name, sLat, sLng, lines] of stops) {
        if (Math.abs(sLat - lat) > latDelta || Math.abs(sLng - lng) > lngDelta) {
          continue;
        }
        const distM = Math.round(haversineKm(lat, lng, sLat, sLng) * 1000);
        if (distM <= radiusM) {
          matches.push({
            id,
            name,
            lat: sLat,
            lng: sLng,
            distanceMeters: distM,
            lines,
          });
        }
      }

      matches.sort((a, b) => a.distanceMeters - b.distanceMeters);
      return matches;
    };

    let usedRadius = baseRadiusM;
    let nearbyStops = findWithin(usedRadius);

    // Auto-expand up to 1.5 km if user is slightly farther from a bus corridor
    if (nearbyStops.length === 0 && usedRadius < 1500) {
      usedRadius = 1500;
      nearbyStops = findWithin(usedRadius);
    }

    const lineBest = new Map<
      string,
      {
        line: string;
        longName: string;
        color: string;
        nearestStopId: string;
        nearestStopName: string;
        distanceMeters: number;
      }
    >();

    for (const stop of nearbyStops) {
      for (const line of stop.lines) {
        if (lineBest.has(line)) continue;
        const routeMeta = routesMap.get(line);
        lineBest.set(line, {
          line,
          longName: routeMeta?.longName ?? `Linha ${line}`,
          color: routeMeta?.color ?? "#0284c7",
          nearestStopId: stop.id,
          nearestStopName: stop.name,
          distanceMeters: stop.distanceMeters,
        });
      }
    }

    const nearbyLines = Array.from(lineBest.values())
      .sort((a, b) => a.distanceMeters - b.distanceMeters)
      .slice(0, 14);

    const body: NearbyResponse = {
      lat,
      lng,
      radiusMeters: usedRadius,
      nearbyStops: nearbyStops.slice(0, 10),
      nearbyLines,
    };

    return NextResponse.json(body, {
      headers: {
        "Cache-Control": "public, max-age=60",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Erro ao buscar pontos próximos.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
