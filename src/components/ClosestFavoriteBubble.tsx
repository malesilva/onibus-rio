"use client";

import { Heart } from "lucide-react";
import { resolveLineColor } from "@/lib/line-colors";
import { getTrafficBadgeMeta } from "@/lib/traffic";
import type { ClosestFavoriteBus, FleetClass } from "@/lib/types";

interface ClosestFavoriteBubbleProps {
  closestBus: ClosestFavoriteBus | null;
  onSelect: (bus: ClosestFavoriteBus) => void;
}

function shortFleetLabel(fleetClass: FleetClass): string | null {
  switch (fleetClass) {
    case "Micro-ônibus":
      return "Micro";
    case "Midiônibus":
      return "Midi";
    case "Convencional":
      return "Grande";
    default:
      return null;
  }
}

export function ClosestFavoriteBubble({
  closestBus,
  onSelect,
}: ClosestFavoriteBubbleProps) {
  if (!closestBus) return null;

  const badgeColor = resolveLineColor(closestBus.line, closestBus.color);
  const fleetShort = shortFleetLabel(closestBus.fleetClass);
  const trafficBadge = getTrafficBadgeMeta(closestBus.trafficStatus);
  const etaText =
    closestBus.etaMinutes <= 1 ? "Agora" : `${closestBus.etaMinutes} min`;
  const distText =
    closestBus.distanceKm < 1
      ? `${Math.max(50, Math.round(closestBus.distanceKm * 1000))}m`
      : `${closestBus.distanceKm.toFixed(1).replace(".", ",")} km`;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-[1040] flex justify-center px-4"
      style={{
        bottom: "calc(env(safe-area-inset-bottom, 0px) + 1rem)",
      }}
    >
      <button
        type="button"
        onClick={() => onSelect(closestBus)}
        aria-label={`Favorito mais próximo: linha ${closestBus.line}, chegando em ${etaText} no ponto ${closestBus.stopName}`}
        className="pointer-events-auto flex max-w-[min(92vw,23rem)] items-center gap-3 rounded-full border border-white/95 bg-white/92 py-2 pl-2.5 pr-4 text-left shadow-[0_12px_32px_rgba(15,23,42,0.16)] backdrop-blur-xl transition-transform active:scale-[0.98] dark:border-slate-700/80 dark:bg-slate-900/92 dark:shadow-[0_12px_32px_rgba(0,0,0,0.48)]"
      >
        {/* Line badge with favorite heart badge */}
        <div className="relative shrink-0">
          <span
            className="inline-flex h-10 min-w-[2.9rem] items-center justify-center rounded-full px-2.5 text-[14px] font-bold tracking-tight text-white shadow-sm"
            style={{ backgroundColor: badgeColor }}
          >
            {closestBus.mode === "brt"
              ? `BRT ${closestBus.line}`
              : closestBus.line}
          </span>
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-white ring-2 ring-white dark:ring-slate-900"
          >
            <Heart className="h-2.5 w-2.5 fill-current" />
          </span>
        </div>

        {/* Stop & metadata */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-emerald-500" />
            <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Favorito mais próximo
            </span>
          </div>
          <p className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">
            {closestBus.stopName}
          </p>
          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
            {distText}
            {fleetShort ? ` · ${fleetShort}` : ""}
            {trafficBadge ? (
              <span className="ml-1 font-semibold text-amber-600 dark:text-amber-400">
                · {trafficBadge.shortLabel}
              </span>
            ) : null}
          </p>
        </div>

        {/* Prominent ETA */}
        <div className="shrink-0 pl-1 text-right">
          <span
            className={`block text-[17px] font-extrabold leading-none tabular-nums ${
              closestBus.etaMinutes <= 3
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-slate-900 dark:text-white"
            }`}
          >
            {etaText}
          </span>
          <span className="mt-0.5 block text-[10px] font-medium text-slate-400 dark:text-slate-500">
            ao vivo
          </span>
        </div>
      </button>
    </div>
  );
}
