import { NextRequest, NextResponse } from "next/server";
import {
  CACHE_TTL_MS,
  fetchAllVehiclesCached,
  filterVehiclesByLines,
  loadBrtLinesSet,
} from "@/lib/gtfs-rt-cache";
import type { LiveVehicle, VehiclesApiResponse } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const linesParam = searchParams.get("lines") ?? "";
  const includeAll = searchParams.get("all") === "1";

  const requestedLines = linesParam
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  // Avoid returning the entire Rio fleet when no lines are requested
  if (requestedLines.length === 0 && !includeAll) {
    const emptyBody: VehiclesApiResponse = {
      vehicles: [],
      fetchedAt: Date.now(),
      cacheHit: true,
      cacheTtlSeconds: CACHE_TTL_MS / 1000,
      totalFeedVehicles: 0,
      filteredCount: 0,
    };
    return NextResponse.json(emptyBody, {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  }

  try {
    const brtLines = loadBrtLinesSet();
    const wantsBrt =
      includeAll ||
      requestedLines.some(
        (l) => brtLines.has(l.toUpperCase()) || l.startsWith("2000")
      );
    const wantsSppo =
      includeAll ||
      requestedLines.some(
        (l) => !brtLines.has(l.toUpperCase()) && !l.startsWith("2000")
      );

    const tasks: Promise<{
      vehicles: LiveVehicle[];
      fetchedAt: number;
      cacheHit: boolean;
    }>[] = [];

    if (wantsSppo) tasks.push(fetchAllVehiclesCached({ mode: "sppo" }));
    if (wantsBrt) tasks.push(fetchAllVehiclesCached({ mode: "brt" }));

    const settled = await Promise.allSettled(tasks);
    const allVehicles: LiveVehicle[] = [];
    let latestFetchedAt = Date.now();
    let allCacheHit = true;
    let firstError: Error | null = null;

    for (const outcome of settled) {
      if (outcome.status === "fulfilled") {
        allVehicles.push(...outcome.value.vehicles);
        latestFetchedAt = outcome.value.fetchedAt;
        if (!outcome.value.cacheHit) allCacheHit = false;
      } else if (!firstError) {
        firstError =
          outcome.reason instanceof Error
            ? outcome.reason
            : new Error(String(outcome.reason));
      }
    }

    if (allVehicles.length === 0 && firstError) {
      throw firstError;
    }

    const filtered = includeAll
      ? allVehicles
      : filterVehiclesByLines(allVehicles, requestedLines);

    const body: VehiclesApiResponse = {
      vehicles: filtered,
      fetchedAt: latestFetchedAt,
      cacheHit: allCacheHit,
      cacheTtlSeconds: CACHE_TTL_MS / 1000,
      totalFeedVehicles: allVehicles.length,
      filteredCount: filtered.length,
    };

    return NextResponse.json(body, {
      headers: {
        "Cache-Control": "public, max-age=15, stale-while-revalidate=5",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Falha ao consultar GTFS-RT da SMTR";
    return NextResponse.json(
      {
        error: message,
        vehicles: [],
      },
      { status: 502 }
    );
  }
}
