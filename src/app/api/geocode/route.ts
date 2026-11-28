import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NOMINATIM_BASE = "https://nominatim.openstreetmap.org";
// Bounding box covering Rio de Janeiro municipality
const RIO_VIEWBOX = "-43.796,-22.746,-43.099,-23.083";
const USER_AGENT = "OnibusRioPWA/1.0 (https://github.com/onibus-rio)";

interface NominatimAddress {
  road?: string;
  pedestrian?: string;
  house_number?: string;
  suburb?: string;
  neighbourhood?: string;
  city_district?: string;
  quarter?: string;
  city?: string;
  town?: string;
}

interface NominatimItem {
  place_id: number;
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
  address?: NominatimAddress;
}

function formatRioAddress(item: NominatimItem) {
  const addr = item.address ?? {};
  const street = addr.road || addr.pedestrian || item.name || "";
  const number = addr.house_number ? `, ${addr.house_number}` : "";
  const neighborhood =
    addr.suburb || addr.neighbourhood || addr.quarter || addr.city_district || "";

  const title = street
    ? `${street}${number}`
    : item.display_name.split(",")[0]?.trim() || "Endereço no Rio";
  const subtitle = neighborhood
    ? `${neighborhood}, Rio de Janeiro`
    : "Rio de Janeiro, RJ";

  return {
    id: String(item.place_id),
    title,
    subtitle,
    fullAddress: neighborhood ? `${title} - ${neighborhood}` : title,
    lat: Number(item.lat),
    lng: Number(item.lon),
  };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  const latParam = searchParams.get("lat");
  const lngParam = searchParams.get("lng");

  try {
    // Reverse geocode from GPS coordinates
    if (latParam && lngParam) {
      const lat = Number(latParam);
      const lng = Number(lngParam);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return NextResponse.json(
          { error: "Coordenadas inválidas." },
          { status: 400 }
        );
      }

      const url = `${NOMINATIM_BASE}/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&format=json&addressdetails=1&accept-language=pt-BR`;
      const res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) {
        throw new Error(`Nominatim reverse HTTP ${res.status}`);
      }
      const item = (await res.json()) as NominatimItem;
      return NextResponse.json({
        result: formatRioAddress(item),
      });
    }

    // Forward address search bounded to Rio de Janeiro
    if (q.length < 3) {
      return NextResponse.json({ results: [] });
    }

    const searchText = q.toLowerCase().includes("rio")
      ? q
      : `${q}, Rio de Janeiro`;

    const url = `${NOMINATIM_BASE}/search?q=${encodeURIComponent(searchText)}&format=json&addressdetails=1&limit=6&countrycodes=br&viewbox=${RIO_VIEWBOX}&bounded=1&accept-language=pt-BR`;
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });

    if (!res.ok) {
      throw new Error(`Nominatim search HTTP ${res.status}`);
    }

    const raw = (await res.json()) as NominatimItem[];
    const results = raw
      .map(formatRioAddress)
      .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng));

    return NextResponse.json(
      { results },
      {
        headers: {
          "Cache-Control": "public, max-age=300",
        },
      }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Erro ao buscar endereço.";
    return NextResponse.json({ error: message, results: [] }, { status: 502 });
  }
}
