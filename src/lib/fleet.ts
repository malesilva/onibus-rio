import fleetData from "@/data/fleet-map.json";
import type { FleetClass } from "./types";

const VALID_CLASSES = new Set<FleetClass>([
  "Micro-ônibus",
  "Midiônibus",
  "Convencional",
]);

export function normalizeOrdem(ordem: string): string {
  return ordem.trim().toUpperCase().replace(/[\s-]+/g, "");
}

function buildNormalizedIndex(
  rawMap: Record<string, string>
): Map<string, FleetClass> {
  const index = new Map<string, FleetClass>();
  for (const [key, value] of Object.entries(rawMap)) {
    if (key.startsWith("_")) continue;
    const normalizedClass = value.trim() as FleetClass;
    if (!VALID_CLASSES.has(normalizedClass)) continue;
    index.set(key.trim().toUpperCase(), normalizedClass);
    index.set(normalizeOrdem(key), normalizedClass);
  }
  return index;
}

const defaultFleetIndex = buildNormalizedIndex(
  fleetData as Record<string, string>
);

export function classifyVehicle(
  ordem: string | undefined | null,
  customMap?: Record<string, string>
): FleetClass {
  if (!ordem || !ordem.trim()) {
    return "Não identificado";
  }

  const index = customMap ? buildNormalizedIndex(customMap) : defaultFleetIndex;
  const upper = ordem.trim().toUpperCase();
  const normalized = normalizeOrdem(ordem);

  return index.get(upper) ?? index.get(normalized) ?? "Não identificado";
}
