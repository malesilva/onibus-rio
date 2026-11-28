import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OPENFREEMAP_POSITRON_URL =
  "https://tiles.openfreemap.org/styles/positron";

interface MapLibreLayer {
  id: string;
  type: string;
  "source-layer"?: string;
  minzoom?: number;
  maxzoom?: number;
  layout?: Record<string, unknown>;
  paint?: Record<string, unknown>;
  [key: string]: unknown;
}

interface MapLibreStyle {
  version: number;
  layers: MapLibreLayer[];
  [key: string]: unknown;
}

let cachedBase: MapLibreStyle | null = null;
let cachedLight: MapLibreStyle | null = null;
let cachedDark: MapLibreStyle | null = null;
let cachedAt = 0;

function transformStyle(
  base: MapLibreStyle,
  mode: "light" | "dark"
): MapLibreStyle {
  const isDark = mode === "dark";

  const layers = base.layers.map((raw) => {
    const layer: MapLibreLayer = {
      ...raw,
      paint: raw.paint ? { ...raw.paint } : undefined,
      layout: raw.layout ? { ...raw.layout } : undefined,
    };

    switch (layer.id) {
      case "background":
        layer.paint = {
          ...layer.paint,
          "background-color": isDark ? "#121A24" : "#F6F6F3",
        };
        break;

      case "landuse_residential":
        layer.paint = {
          ...layer.paint,
          "fill-color": isDark ? "#16202C" : "#F2F2EE",
          "fill-opacity": isDark ? 0.55 : 0.65,
        };
        break;

      case "park":
      case "landcover_wood":
        layer.paint = {
          ...layer.paint,
          "fill-color": isDark ? "#172E28" : "#D7EED3",
          "fill-opacity": layer.id === "park" ? (isDark ? 0.8 : 0.72) : 0.48,
        };
        break;

      case "water":
        layer.paint = {
          ...layer.paint,
          "fill-color": isDark ? "#0C1E30" : "#CFE6F5",
        };
        break;

      case "waterway":
        layer.paint = {
          ...layer.paint,
          "line-color": isDark ? "#10283E" : "#C4DFEE",
        };
        break;

      case "building":
        // Hide buildings below zoom 16.5; fade in softly only when zoomed close
        layer.minzoom = 16.5;
        layer.paint = {
          ...layer.paint,
          "fill-color": isDark ? "#1F2B3A" : "#E8E8E3",
          "fill-outline-color": isDark ? "#29384B" : "#DFDFD9",
          "fill-opacity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            16.5,
            0,
            17.4,
            0.7,
          ],
        };
        break;

      case "highway_minor":
      case "highway_major_inner":
        layer.paint = {
          ...layer.paint,
          "line-color": isDark ? "#253345" : "#FFFFFF",
        };
        break;

      case "highway_major_casing":
      case "highway_major_subtle":
        layer.paint = {
          ...layer.paint,
          "line-color": isDark ? "#1B2635" : "#E4E5E9",
        };
        break;

      case "highway_motorway_inner":
      case "highway_motorway_bridge_inner":
      case "tunnel_motorway_inner":
        layer.paint = {
          ...layer.paint,
          "line-color": isDark ? "#334155" : "#F8F3E6",
        };
        break;

      case "highway_motorway_casing":
      case "highway_motorway_bridge_casing":
      case "tunnel_motorway_casing":
      case "highway_motorway_subtle":
        layer.paint = {
          ...layer.paint,
          "line-color": isDark ? "#1E293B" : "#E2DDD0",
        };
        break;

      case "highway_path":
        layer.minzoom = 15.5;
        layer.paint = {
          ...layer.paint,
          "line-color": isDark ? "#233040" : "#E4E4DF",
        };
        break;

      case "aeroway-area":
      case "aeroway-runway":
      case "aeroway-taxiway":
      case "aeroway-runway-casing":
        if (isDark && layer.type === "fill") {
          layer.paint = { ...layer.paint, "fill-color": "#1A2433" };
        } else if (isDark && layer.type === "line") {
          layer.paint = { ...layer.paint, "line-color": "#28374B" };
        }
        break;

      case "boundary_3":
      case "boundary_2":
      case "boundary_disputed":
        if (isDark) {
          layer.paint = { ...layer.paint, "line-color": "#2D3B4E" };
        }
        break;

      case "highway-name-minor":
        layer.minzoom = 15;
        layer.paint = {
          ...layer.paint,
          "text-color": isDark ? "#94A3B8" : "#64748B",
          "text-halo-color": isDark
            ? "rgba(18,26,36,0.92)"
            : "rgba(255,255,255,0.92)",
          "text-halo-width": 1.6,
        };
        break;

      case "highway-name-major":
        layer.paint = {
          ...layer.paint,
          "text-color": isDark ? "#CBD5E1" : "#475569",
          "text-halo-color": isDark
            ? "rgba(18,26,36,0.94)"
            : "rgba(255,255,255,0.95)",
          "text-halo-width": 1.8,
        };
        break;

      default:
        if (
          layer.type === "symbol" &&
          (layer.id.startsWith("label_") ||
            layer.id.includes("water") ||
            layer.id === "airport")
        ) {
          layer.paint = {
            ...layer.paint,
            "text-color": isDark ? "#94A3B8" : "#475569",
            "text-halo-color": isDark
              ? "rgba(18,26,36,0.94)"
              : "rgba(255,255,255,0.94)",
            "text-halo-width": 1.8,
          };
        }
        break;
    }

    return layer;
  });

  return {
    ...base,
    name: isDark ? "Onibus Rio Aero Dark" : "Onibus Rio Aero Light",
    layers,
  };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode: "light" | "dark" =
    searchParams.get("theme") === "dark" ? "dark" : "light";

  const now = Date.now();
  const cacheValid = cachedBase && now - cachedAt < 24 * 60 * 60 * 1000;

  if (cacheValid) {
    const hit = mode === "dark" ? cachedDark : cachedLight;
    if (hit) {
      return NextResponse.json(hit, {
        headers: {
          "Cache-Control": "public, max-age=86400, stale-while-revalidate=3600",
        },
      });
    }
  }

  try {
    const res = await fetch(OPENFREEMAP_POSITRON_URL, {
      cache: "force-cache",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      throw new Error(`OpenFreeMap style HTTP ${res.status}`);
    }
    cachedBase = (await res.json()) as MapLibreStyle;
    cachedLight = transformStyle(cachedBase, "light");
    cachedDark = transformStyle(cachedBase, "dark");
    cachedAt = now;

    const chosen = mode === "dark" ? cachedDark : cachedLight;
    return NextResponse.json(chosen, {
      headers: {
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=3600",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Erro ao carregar estilo vetorial";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
