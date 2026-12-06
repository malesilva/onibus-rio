import { NextRequest, NextResponse } from "next/server";
import type { GeocodeSuggestion } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NOMINATIM_BASE = "https://nominatim.openstreetmap.org";
const PHOTON_BASE = "https://photon.komoot.io/api";
// Bounding box covering Rio de Janeiro municipality
const RIO_VIEWBOX = "-43.796,-22.746,-43.099,-23.083";
const RIO_BOUNDS = {
  minLat: -23.09,
  maxLat: -22.74,
  minLng: -43.8,
  maxLng: -43.09,
};
const USER_AGENT = "OnibusRioPWA/1.0 (https://github.com/malesilva/onibus-rio)";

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
  postcode?: string;
}

interface NominatimItem {
  place_id: number;
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
  address?: NominatimAddress;
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    name?: string;
    street?: string;
    housenumber?: string;
    district?: string;
    locality?: string;
    city?: string;
    state?: string;
    postcode?: string;
  };
}

function isInsideRio(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= RIO_BOUNDS.minLat &&
    lat <= RIO_BOUNDS.maxLat &&
    lng >= RIO_BOUNDS.minLng &&
    lng <= RIO_BOUNDS.maxLng
  );
}

/** Extracts an explicit Brazilian street number like "Rua Doutor Agra, 80" or "Av Rio Branco 156" */
function extractTypedHouseNumber(rawQuery: string): string | null {
  const match = rawQuery.match(
    /(?:,\s*|\s+(?:n[º°.]?\s*)?)(\d{1,5}[A-Za-z]?)(?=\s*(?:,|-|$))/
  );
  if (!match) return null;
  // Avoid mistaking a 5-digit CEP prefix (e.g. 20251-590) for a house number
  if (rawQuery.includes(`${match[1]}-`)) return null;
  return match[1];
}

function cleanRioQuery(rawQuery: string): string {
  return rawQuery
    .replace(/\s*[-–]\s*RJ\b/gi, "")
    .replace(/,\s*RJ\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function formatNominatimItem(
  item: NominatimItem,
  typedHouseNumber: string | null
): GeocodeSuggestion {
  const addr = item.address ?? {};
  const street = addr.road || addr.pedestrian || item.name || "";
  const houseNumber = addr.house_number || (street ? typedHouseNumber : null);
  const neighborhood =
    addr.suburb ||
    addr.neighbourhood ||
    addr.quarter ||
    addr.city_district ||
    "";
  const postcode = addr.postcode ? ` · ${addr.postcode}` : "";

  const baseTitle = street
    ? houseNumber && !street.includes(houseNumber)
      ? `${street}, ${houseNumber}`
      : street
    : item.display_name.split(",")[0]?.trim() || "Endereço no Rio";

  const subtitle = neighborhood
    ? `${neighborhood}, Rio de Janeiro - RJ${postcode}`
    : `Rio de Janeiro - RJ${postcode}`;

  const fullAddress = neighborhood
    ? `${baseTitle}, ${neighborhood}, Rio de Janeiro - RJ`
    : `${baseTitle}, Rio de Janeiro - RJ`;

  return {
    id: `nom-${item.place_id}`,
    title: baseTitle,
    subtitle,
    fullAddress,
    lat: Number(item.lat),
    lng: Number(item.lon),
  };
}

function formatPhotonFeature(
  feat: PhotonFeature,
  idx: number,
  typedHouseNumber: string | null
): GeocodeSuggestion | null {
  const coords = feat.geometry?.coordinates;
  if (!coords || coords.length < 2) return null;
  const [lng, lat] = coords;
  if (!isInsideRio(lat, lng)) return null;

  const p = feat.properties ?? {};
  const street = p.street || p.name || "";
  if (!street) return null;

  const houseNumber = p.housenumber || typedHouseNumber;
  const neighborhood = p.district || p.locality || "";
  const postcode = p.postcode ? ` · ${p.postcode}` : "";

  const title =
    houseNumber && !street.includes(houseNumber) && p.street
      ? `${street}, ${houseNumber}`
      : houseNumber && !street.includes(houseNumber) && street.match(/^(Rua|Av|Avenida|Estrada|Travessa|Praça|Largo|Alameda)/i)
        ? `${street}, ${houseNumber}`
        : street;

  const subtitle = neighborhood
    ? `${neighborhood}, Rio de Janeiro - RJ${postcode}`
    : `Rio de Janeiro - RJ${postcode}`;

  const fullAddress = neighborhood
    ? `${title}, ${neighborhood}, Rio de Janeiro - RJ`
    : `${title}, Rio de Janeiro - RJ`;

  return {
    id: `pho-${p.osm_id ?? idx}-${lat.toFixed(4)}`,
    title,
    subtitle,
    fullAddress,
    lat,
    lng,
  };
}

function deduplicateResults(items: GeocodeSuggestion[]): GeocodeSuggestion[] {
  const seen = new Set<string>();
  const out: GeocodeSuggestion[] = [];
  for (const item of items) {
    if (!isInsideRio(item.lat, item.lng)) continue;
    const key = `${item.title.toLowerCase()}|${item.subtitle.split("·")[0].trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

async function queryNominatim(
  searchText: string,
  typedHouseNumber: string | null
): Promise<GeocodeSuggestion[]> {
  const url = `${NOMINATIM_BASE}/search?q=${encodeURIComponent(searchText)}&format=jsonv2&addressdetails=1&limit=6&countrycodes=br&viewbox=${RIO_VIEWBOX}&bounded=1&accept-language=pt-BR`;
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(7_000),
  });
  if (!res.ok) return [];
  const raw = (await res.json()) as NominatimItem[];
  return raw.map((item) => formatNominatimItem(item, typedHouseNumber));
}

async function queryPhoton(
  searchText: string,
  typedHouseNumber: string | null
): Promise<GeocodeSuggestion[]> {
  const url = `${PHOTON_BASE}?q=${encodeURIComponent(searchText)}&lat=-22.9068&lon=-43.1729&limit=6`;
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(7_000),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { features?: PhotonFeature[] };
  return (data.features ?? [])
    .map((f, idx) => formatPhotonFeature(f, idx, typedHouseNumber))
    .filter((x): x is GeocodeSuggestion => Boolean(x));
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const rawQ = (searchParams.get("q") ?? "").trim();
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

      const url = `${NOMINATIM_BASE}/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&format=jsonv2&addressdetails=1&accept-language=pt-BR`;
      const res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(7_000),
      });
      if (!res.ok) {
        throw new Error(`Nominatim reverse HTTP ${res.status}`);
      }
      const item = (await res.json()) as NominatimItem;
      return NextResponse.json({
        result: formatNominatimItem(item, null),
      });
    }

    if (rawQ.length < 3) {
      return NextResponse.json({ results: [] });
    }

    const cleaned = cleanRioQuery(rawQ);
    const typedNumber = extractTypedHouseNumber(cleaned);
    const searchText = cleaned.toLowerCase().includes("rio de janeiro")
      ? cleaned
      : `${cleaned}, Rio de Janeiro`;

    // Query Nominatim & Photon in parallel for maximum full-address precision in Rio
    const [nomSettled, phoSettled] = await Promise.allSettled([
      queryNominatim(searchText, typedNumber),
      queryPhoton(searchText, typedNumber),
    ]);

    const combined: GeocodeSuggestion[] = [];
    if (nomSettled.status === "fulfilled") combined.push(...nomSettled.value);
    if (phoSettled.status === "fulfilled") combined.push(...phoSettled.value);

    // If strict house-number query returned nothing, retry without the house number while keeping it in display
    if (combined.length === 0 && typedNumber) {
      const withoutNum = searchText
        .replace(new RegExp(`(?:,\\s*|\\s+)${typedNumber}\\b`), "")
        .replace(/\s+/g, " ")
        .trim();
      const fallback = await queryPhoton(withoutNum, typedNumber).catch(
        () => []
      );
      combined.push(...fallback);
    }

    const results = deduplicateResults(combined).slice(0, 6);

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
