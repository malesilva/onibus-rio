"use client";

import { Bell, BellRing, Bus, Heart, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { resolveLineColor } from "@/lib/line-colors";
import { getTrafficBadgeMeta } from "@/lib/traffic";
import type {
  BusArrivalAlert,
  FleetClass,
  LineDetailData,
  LiveVehicle,
  UpcomingStopEta,
  VehicleEtaInfo,
} from "@/lib/types";

interface VehicleDetailCardProps {
  vehicle: LiveVehicle | null;
  lineDetail: LineDetailData | undefined;
  isFavorite: boolean;
  fleetClass: FleetClass;
  etaInfo: VehicleEtaInfo | null;
  upcomingStops: UpcomingStopEta[];
  activeAlert: BusArrivalAlert | null;
  onArmAlert: (params: {
    line: string;
    stopId: string;
    stopName: string;
    vehicleId?: string;
    ordem?: string;
    thresholdMinutes?: number;
  }) => void;
  onCancelAlert: () => void;
  onToggleFavorite: (line: string) => void;
  onSelectTargetStop?: (stopId: string) => void;
  onClose: () => void;
}

function formatFreshness(timestampSec: number): string {
  const diffSec = Math.max(0, Math.round(Date.now() / 1000 - timestampSec));
  if (diffSec < 10) return "agora";
  if (diffSec < 60) return `há ${diffSec}s`;
  const mins = Math.floor(diffSec / 60);
  return `há ${mins} min`;
}

function formatTargetBadge(reason: VehicleEtaInfo["targetReason"]): string {
  switch (reason) {
    case "selected-stop":
      return "Ponto selecionado";
    case "nearest-user-stop":
      return "Mais perto de você";
    case "next-route-stop":
      return "Próximo ponto";
  }
}

function formatFleetSizeLabel(fleetClass: FleetClass): {
  label: string;
  tone: string;
} {
  switch (fleetClass) {
    case "Micro-ônibus":
      return {
        label: "Micro-ônibus · Pequeno",
        tone: "bg-amber-50 text-amber-800 ring-1 ring-amber-200/70 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/60",
      };
    case "Midiônibus":
      return {
        label: "Midiônibus · Médio",
        tone: "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/70 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800/60",
      };
    case "Convencional":
      return {
        label: "Convencional · Grande",
        tone: "bg-slate-100 text-slate-700 ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700",
      };
    default:
      return {
        label: "Não identificado",
        tone: "bg-slate-100/90 text-slate-500 dark:bg-slate-800/80 dark:text-slate-400",
      };
  }
}

export function VehicleDetailCard({
  vehicle,
  lineDetail,
  isFavorite,
  fleetClass,
  etaInfo,
  upcomingStops,
  activeAlert,
  onArmAlert,
  onCancelAlert,
  onToggleFavorite,
  onSelectTargetStop,
  onClose,
}: VehicleDetailCardProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (vehicle && !dialog.open) {
      dialog.show();
    } else if (!vehicle && dialog.open) {
      dialog.close();
    }
  }, [vehicle]);

  const color = vehicle
    ? resolveLineColor(lineDetail?.color, vehicle.ordem)
    : "#2B6CB0";
  const roundedSpeed = vehicle ? Math.round(vehicle.speedKmh) : 0;
  const isStopped = roundedSpeed === 0;

  return (
    <dialog
      ref={dialogRef}
      className="rio-sheet"
      aria-labelledby="vehicle-card-title"
      onClose={() => {
        if (vehicle) onClose();
      }}
    >
      {vehicle && (
        <div
          className="flex max-h-full flex-col overflow-hidden rounded-t-[28px] bg-white shadow-[0_-10px_40px_rgba(15,23,42,0.10)] dark:border-t dark:border-slate-800 dark:bg-slate-900 dark:shadow-[0_-12px_42px_rgba(0,0,0,0.5)]"
          style={{
            paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))",
            paddingLeft: "env(safe-area-inset-left, 0px)",
            paddingRight: "env(safe-area-inset-right, 0px)",
          }}
        >
          {/* Subtle drag handle */}
          <div className="flex justify-center pt-3 pb-2">
            <span
              aria-hidden="true"
              className="h-1 w-9 rounded-full bg-slate-200 dark:bg-slate-700"
            />
          </div>

          {/* Clean Breathable Header */}
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 pb-3.5 pt-1 dark:border-slate-800">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <Bus
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-slate-400"
                />
                <span
                  className="inline-flex min-w-[2.5rem] shrink-0 items-center justify-center rounded-md px-1.5 py-0.5 text-xs font-bold text-white"
                  style={{ backgroundColor: color }}
                >
                  {vehicle.line}
                </span>
                <h2
                  id="vehicle-card-title"
                  className="truncate text-[17px] font-semibold tracking-tight text-slate-900 dark:text-slate-50"
                >
                  {lineDetail?.longName ?? `Linha ${vehicle.line}`}
                </h2>
              </div>

              {/* Clean Neutral Vehicle Telemetry Pills */}
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                <span className="rounded-full bg-slate-100/90 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {vehicle.ordem}
                </span>
                {(() => {
                  const fleetBadge = formatFleetSizeLabel(fleetClass);
                  return (
                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${fleetBadge.tone}`}
                    >
                      {fleetBadge.label}
                    </span>
                  );
                })()}
                <span className="rounded-full bg-slate-100/90 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {isStopped ? "Parado · 0 km/h" : `${roundedSpeed} km/h`}
                </span>
                {(() => {
                  const trafficBadge = getTrafficBadgeMeta(
                    vehicle.trafficStatus
                  );
                  return trafficBadge ? (
                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${trafficBadge.tone}`}
                    >
                      {trafficBadge.label}
                    </span>
                  ) : null;
                })()}
                <span className="ml-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                  {formatFreshness(vehicle.timestamp)}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => onToggleFavorite(vehicle.line)}
                aria-label={
                  isFavorite
                    ? `Remover linha ${vehicle.line} dos favoritos`
                    : `Favoritar linha ${vehicle.line}`
                }
                className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                  isFavorite
                    ? "border-rose-100 bg-rose-50/70 dark:border-rose-900/60 dark:bg-rose-950/50"
                    : "border-slate-200/80 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
                }`}
              >
                <Heart
                  aria-hidden="true"
                  className={`h-4 w-4 ${
                    isFavorite
                      ? "fill-rose-500 text-rose-500"
                      : "text-slate-400"
                  }`}
                />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar detalhes do ônibus"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Vertical Upcoming Stops Timeline */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-3">
            {etaInfo && (
              <div className="mb-3 rounded-2xl bg-slate-50/90 px-3.5 py-2.5 dark:bg-slate-800/75">
                <div className="flex items-center justify-between">
                  <div className="min-w-0 flex-1">
                    <span className="block text-[11px] font-medium text-slate-400 dark:text-slate-500">
                      {formatTargetBadge(etaInfo.targetReason)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectTargetStop?.(etaInfo.targetStop.id)}
                      className="mt-0.5 block min-h-0 max-w-full truncate text-left text-sm font-semibold text-slate-800 hover:text-sky-600 dark:text-slate-100 dark:hover:text-sky-400"
                    >
                      {etaInfo.targetStop.name}
                    </button>
                  </div>
                  <div className="ml-3 shrink-0 text-right">
                    <span className="block text-base font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {etaInfo.etaMinutes <= 0
                        ? "Chegando"
                        : `${etaInfo.etaMinutes} min`}
                    </span>
                    <span className="block text-[11px] text-slate-400 dark:text-slate-500">
                      {etaInfo.distanceKm.toFixed(1).replace(".", ",")} km
                      {etaInfo.usedFallbackSpeed ? " · base 16 km/h" : ""}
                    </span>
                  </div>
                </div>

                {/* "Me avise" arrival alert button */}
                {(() => {
                  const isArmed =
                    Boolean(activeAlert) &&
                    activeAlert?.vehicleId === vehicle.id &&
                    activeAlert?.stopId === etaInfo.targetStop.id;
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        if (isArmed) {
                          onCancelAlert();
                        } else {
                          onArmAlert({
                            line: vehicle.line,
                            vehicleId: vehicle.id,
                            ordem: vehicle.ordem,
                            stopId: etaInfo.targetStop.id,
                            stopName: etaInfo.targetStop.name,
                            thresholdMinutes: 3,
                          });
                        }
                      }}
                      className={`mt-2.5 flex w-full min-h-[36px] items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                        isArmed
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300"
                          : "bg-white text-slate-700 ring-1 ring-slate-200/80 hover:bg-slate-100/70 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-800"
                      }`}
                    >
                      {isArmed ? (
                        <>
                          <BellRing aria-hidden="true" className="h-3.5 w-3.5" />
                          <span>Alerta ativo (≤ 3 min) · tocar para cancelar</span>
                        </>
                      ) : (
                        <>
                          <Bell aria-hidden="true" className="h-3.5 w-3.5" />
                          <span>Me avise quando faltar 3 min</span>
                        </>
                      )}
                    </button>
                  );
                })()}
              </div>
            )}

            {upcomingStops.length > 0 && (
              <ul className="relative">
                {upcomingStops.map((item, idx) => {
                  const isFirst = idx === 0;
                  const isLast = idx === upcomingStops.length - 1;
                  return (
                    <li
                      key={item.stop.id}
                      className="relative flex items-stretch gap-3.5"
                    >
                      <div className="relative flex w-6 shrink-0 flex-col items-center">
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-0 w-3 rounded-full"
                          style={{
                            backgroundColor: `${color}26`,
                            top: isFirst ? "0.5rem" : 0,
                            bottom: isLast ? "0.75rem" : 0,
                          }}
                        />
                        {isFirst ? (
                          <span
                            className="relative z-10 mt-2.5 flex h-6 w-5 items-center justify-center rounded-full text-white shadow-xs"
                            style={{ backgroundColor: color }}
                          >
                            <Bus aria-hidden="true" className="h-3 w-3" />
                          </span>
                        ) : (
                          <span
                            aria-hidden="true"
                            className="relative z-10 mt-4 h-2 w-2 rounded-full"
                            style={{ backgroundColor: color }}
                          />
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectTargetStop?.(item.stop.id)}
                        className={`flex min-w-0 flex-1 items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/50 ${
                          !isLast
                            ? "border-b border-slate-100 dark:border-slate-800"
                            : ""
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <span
                            className={`block truncate text-[14px] ${
                              item.isTarget || isFirst
                                ? "font-semibold text-slate-900 dark:text-slate-50"
                                : "font-medium text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            {item.stop.name}
                          </span>
                          <span className="mt-0.5 block text-xs text-slate-400 dark:text-slate-500">
                            {item.isTarget && etaInfo
                              ? `${formatTargetBadge(etaInfo.targetReason)} · `
                              : ""}
                            {item.distanceKm.toFixed(1).replace(".", ",")} km
                          </span>
                        </div>

                        <div className="shrink-0 text-right">
                          <span
                            className={`block text-sm font-semibold tabular-nums ${
                              isFirst || item.isTarget
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            {item.estimatedClock}
                          </span>
                          {(isFirst || item.isTarget) && (
                            <span className="mt-0.5 inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                              {item.etaMinutes <= 0
                                ? "Chegando"
                                : `${item.etaMinutes} min`}
                            </span>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
