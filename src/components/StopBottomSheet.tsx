"use client";

import {
  Bell,
  BellRing,
  Bus,
  Clock,
  Heart,
  RefreshCw,
  X,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { FAVORITE_STOP_TAG_LABELS } from "@/hooks/useFavoriteStops";
import { resolveLineColor } from "@/lib/line-colors";
import { getTrafficBadgeMeta } from "@/lib/traffic";
import type {
  AggregatedStop,
  BusArrivalAlert,
  DropOffAlert,
  FavoriteStop,
  FavoriteStopTag,
  LiveVehicle,
  StopArrivalPrediction,
} from "@/lib/types";

interface StopBottomSheetProps {
  stop: AggregatedStop | null;
  lineColors: Record<string, string>;
  favoriteStopEntry: FavoriteStop | null;
  activeAlert: BusArrivalAlert | null;
  activeDropOff: DropOffAlert | null;
  dropOffDistanceMeters: number | null;
  realtimeArrivals: StopArrivalPrediction[];
  scheduledArrivals: StopArrivalPrediction[];
  isRefreshing: boolean;
  onRefresh: () => void;
  onToggleFavoriteStop: (stop: AggregatedStop) => void;
  onUpdateFavoriteStopTag: (stopId: string, tag: FavoriteStopTag) => void;
  onArmAlert: (params: {
    line: string;
    stopId: string;
    stopName: string;
    vehicleId?: string;
    ordem?: string;
    thresholdMinutes?: number;
  }) => void;
  onCancelAlert: () => void;
  onArmDropOff: (params: {
    stopName: string;
    lat: number;
    lng: number;
    line?: string;
    thresholdMeters?: number;
  }) => void;
  onCancelDropOff: () => void;
  onSelectVehicle: (vehicle: LiveVehicle) => void;
  onClose: () => void;
}

function BlueBusStopSign() {
  return (
    <div
      aria-hidden="true"
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-50/90 dark:bg-blue-950/60"
    >
      <svg width="28" height="30" viewBox="0 0 28 30" fill="none">
        <path
          d="M14 20.5V28"
          stroke="#64748B"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <rect x="4" y="2" width="20" height="20" rx="5" fill="#2563EB" />
        <rect
          x="5.5"
          y="3.5"
          width="17"
          height="17"
          rx="3.8"
          stroke="#FFFFFF"
          strokeOpacity="0.85"
          strokeWidth="1.2"
        />
        <rect x="8.2" y="6.8" width="11.6" height="9.4" rx="2" fill="#FFFFFF" />
        <rect
          x="9.8"
          y="8.4"
          width="8.4"
          height="3.6"
          rx="0.8"
          fill="#2563EB"
        />
        <circle cx="10.8" cy="14.2" r="0.95" fill="#2563EB" />
        <circle cx="17.2" cy="14.2" r="0.95" fill="#2563EB" />
        <path
          d="M10.4 16.4V17.8M17.6 16.4V17.8"
          stroke="#FFFFFF"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

function formatFleetBadge(fleetClass?: string): {
  label: string;
  tone: string;
} | null {
  switch (fleetClass) {
    case "Micro-ônibus":
      return {
        label: "Micro-ônibus",
        tone: "bg-amber-50 text-amber-800 ring-1 ring-amber-200/70 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/60",
      };
    case "Midiônibus":
      return {
        label: "Midiônibus",
        tone: "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/70 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800/60",
      };
    case "Convencional":
      return {
        label: "Ônibus grande",
        tone: "bg-slate-100 text-slate-700 ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700",
      };
    default:
      return null;
  }
}

function formatCleanEta(minutes: number): { value: string; unit?: string } {
  if (minutes <= 0) return { value: "Chegando" };
  if (minutes === 1) return { value: "<1", unit: "min" };
  if (minutes < 60) return { value: String(minutes), unit: "min" };
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return { value: m === 0 ? `${h}h` : `${h}h ${m}m` };
}

const STOP_TAGS: FavoriteStopTag[] = ["casa", "trabalho", "faculdade", "outro"];

export function StopBottomSheet({
  stop,
  lineColors,
  favoriteStopEntry,
  activeAlert,
  activeDropOff,
  dropOffDistanceMeters,
  realtimeArrivals,
  scheduledArrivals,
  isRefreshing,
  onRefresh,
  onToggleFavoriteStop,
  onUpdateFavoriteStopTag,
  onArmAlert,
  onCancelAlert,
  onArmDropOff,
  onCancelDropOff,
  onSelectVehicle,
  onClose,
}: StopBottomSheetProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (stop && !dialog.open) {
      dialog.show();
    } else if (!stop && dialog.open) {
      dialog.close();
    }
  }, [stop]);

  const isFavStop = Boolean(favoriteStopEntry);

  return (
    <dialog
      ref={dialogRef}
      className="rio-sheet"
      aria-labelledby="stop-sheet-title"
      onClose={() => {
        if (stop) onClose();
      }}
    >
      {stop && (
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

          {/* Breathable Header with Simple Blue Bus Stop Sign + Favorite Stop Heart */}
          <div className="border-b border-slate-100 px-5 pb-3.5 pt-1 dark:border-slate-800">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex min-w-0 flex-1 items-start gap-3.5">
                <BlueBusStopSign />
                <div className="min-w-0 flex-1 pt-0.5">
                  <span className="block text-[11px] font-medium text-slate-400 dark:text-slate-500">
                    Ponto de ônibus
                    {stop.code ? ` · #${stop.code}` : ""}
                  </span>
                  <h2
                    id="stop-sheet-title"
                    className="truncate text-[17px] font-semibold tracking-tight text-slate-900 dark:text-slate-50"
                  >
                    {stop.name}
                  </h2>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {stop.lines.map((line) => (
                      <span
                        key={line}
                        className="inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold text-white"
                        style={{
                          backgroundColor: resolveLineColor(lineColors[line]),
                        }}
                      >
                        {line}
                      </span>
                    ))}
                    {(() => {
                      const isDropOffHere =
                        Boolean(activeDropOff) &&
                        Math.abs((activeDropOff?.lat ?? 0) - stop.lat) <
                          0.0005 &&
                        Math.abs((activeDropOff?.lng ?? 0) - stop.lng) < 0.0005;
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            if (isDropOffHere) {
                              onCancelDropOff();
                            } else {
                              onArmDropOff({
                                stopName: stop.name,
                                lat: stop.lat,
                                lng: stop.lng,
                                line: stop.lines[0],
                                thresholdMeters: 400,
                              });
                            }
                          }}
                          className={`inline-flex min-h-[26px] items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                            isDropOffHere
                              ? "bg-indigo-600 text-white"
                              : "bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
                          }`}
                        >
                          <BellRing aria-hidden="true" className="h-3 w-3" />
                          <span>
                            {isDropOffHere
                              ? dropOffDistanceMeters !== null
                                ? `Descer aqui · ${dropOffDistanceMeters < 1000 ? `${dropOffDistanceMeters}m` : `${(dropOffDistanceMeters / 1000).toFixed(1).replace(".", ",")}km`}`
                                : "Aviso desembarque ativo"
                              : "Avisar p/ descer aqui"}
                          </span>
                        </button>
                      );
                    })()}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => onToggleFavoriteStop(stop)}
                  aria-label={
                    isFavStop
                      ? "Remover parada dos favoritos"
                      : "Salvar parada nos favoritos"
                  }
                  className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                    isFavStop
                      ? "border-rose-100 bg-rose-50/80 dark:border-rose-900/60 dark:bg-rose-950/50"
                      : "border-slate-200/80 bg-white text-slate-400 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
                  }`}
                >
                  <Heart
                    aria-hidden="true"
                    className={`h-4 w-4 ${
                      isFavStop
                        ? "fill-rose-500 text-rose-500"
                        : "text-slate-400"
                    }`}
                  />
                </button>
                <button
                  type="button"
                  onClick={onRefresh}
                  aria-label="Atualizar previsões em tempo real"
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                >
                  <RefreshCw
                    aria-hidden="true"
                    className={`h-4 w-4 ${isRefreshing ? "animate-spin text-sky-500" : ""}`}
                  />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fechar detalhes do ponto"
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Quick Tag Picker when this stop is favorited (Casa / Trabalho / Faculdade) */}
            {favoriteStopEntry && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-400">
                  Salvar como:
                </span>
                {STOP_TAGS.map((tag) => {
                  const selected = favoriteStopEntry.tag === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => onUpdateFavoriteStopTag(stop.id, tag)}
                      className={`min-h-[28px] rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                        selected
                          ? "bg-blue-600 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {FAVORITE_STOP_TAG_LABELS[tag]}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Breathable Arrivals Feed */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-3">
            {/* Explicit "Próximos ônibus" Heading */}
            <section aria-label="Próximos ônibus">
              <div className="flex items-baseline justify-between pb-1.5">
                <h3 className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  Próximos ônibus
                </h3>
                <span className="text-xs text-slate-400 dark:text-slate-500">
                  {realtimeArrivals.length === 0
                    ? "Tempo real indisponível agora"
                    : `${realtimeArrivals.length} em tempo real`}
                </span>
              </div>

              {realtimeArrivals.length === 0 ? (
                <p className="py-3 text-xs text-slate-400 dark:text-slate-500">
                  Nenhum ônibus das suas linhas se aproximando deste ponto
                  agora.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {realtimeArrivals.map((item) => {
                    const eta = formatCleanEta(item.etaMinutes);
                    const color = resolveLineColor(
                      lineColors[item.line] ?? item.color,
                      item.vehicle?.ordem
                    );
                    const isArriving = item.etaMinutes <= 1;
                    const isArmedForThis =
                      Boolean(activeAlert) &&
                      activeAlert?.stopId === stop.id &&
                      activeAlert?.line === item.line &&
                      (!activeAlert.vehicleId ||
                        activeAlert.vehicleId === item.vehicle?.id);

                    return (
                      <li
                        key={`${item.vehicle?.id ?? item.line}-${item.etaMinutes}`}
                        className="flex items-center gap-2 py-3.5"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (item.vehicle) onSelectVehicle(item.vehicle);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left transition-colors hover:opacity-90"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <Bus
                                aria-hidden="true"
                                className="h-3.5 w-3.5 shrink-0"
                                style={{ color }}
                              />
                              <span
                                className="inline-flex min-w-[2.5rem] shrink-0 items-center justify-center rounded-md px-1.5 py-0.5 text-xs font-bold text-white"
                                style={{ backgroundColor: color }}
                              >
                                {item.line}
                              </span>
                              <span className="truncate text-[15px] font-medium text-slate-900 dark:text-slate-100">
                                {item.headsign}
                              </span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500">
                              <span className="font-mono text-slate-500 dark:text-slate-400">
                                {item.vehicle?.ordem}
                              </span>
                              {(() => {
                                const badge = formatFleetBadge(item.fleetClass);
                                return badge ? (
                                  <span
                                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.tone}`}
                                  >
                                    {badge.label}
                                  </span>
                                ) : null;
                              })()}
                              {(() => {
                                const trafficBadge = getTrafficBadgeMeta(
                                  item.trafficStatus
                                );
                                return trafficBadge ? (
                                  <span
                                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${trafficBadge.tone}`}
                                  >
                                    {trafficBadge.shortLabel}
                                  </span>
                                ) : null;
                              })()}
                              {item.distanceKm !== undefined && (
                                <span>
                                  ·{" "}
                                  {item.distanceKm
                                    .toFixed(1)
                                    .replace(".", ",")}{" "}
                                  km
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="shrink-0 text-right">
                            {isArriving ? (
                              <div className="flex flex-col items-end gap-1">
                                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                  No ponto
                                </span>
                                <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-700 dark:bg-sky-950/70 dark:text-sky-300">
                                  <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
                                  {eta.value}
                                  {eta.unit ? ` ${eta.unit}` : ""}
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-baseline justify-end gap-1">
                                <span className="h-1.5 w-1.5 self-center rounded-full bg-emerald-500" />
                                <span className="text-[19px] font-semibold tabular-nums tracking-tight text-slate-900 dark:text-slate-50">
                                  {eta.value}
                                </span>
                                {eta.unit && (
                                  <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
                                    {eta.unit}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </button>

                        {/* 1-tap Arrival Alert Bell (<= 3 min) */}
                        {item.etaMinutes > 3 && (
                          <button
                            type="button"
                            onClick={() => {
                              if (isArmedForThis) {
                                onCancelAlert();
                              } else {
                                onArmAlert({
                                  line: item.line,
                                  stopId: stop.id,
                                  stopName: stop.name,
                                  vehicleId: item.vehicle?.id,
                                  ordem: item.vehicle?.ordem,
                                  thresholdMinutes: 3,
                                });
                              }
                            }}
                            aria-label={
                              isArmedForThis
                                ? "Cancelar alerta de aproximação"
                                : `Me avise quando ônibus ${item.line} estiver a 3 minutos`
                            }
                            title={
                              isArmedForThis
                                ? "Alerta ativo (≤ 3 min)"
                                : "Me avise quando faltar 3 min"
                            }
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                              isArmedForThis
                                ? "bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300"
                                : "text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                            }`}
                          >
                            {isArmedForThis ? (
                              <BellRing
                                aria-hidden="true"
                                className="h-4 w-4"
                              />
                            ) : (
                              <Bell aria-hidden="true" className="h-4 w-4" />
                            )}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Static GTFS Schedule section */}
            <section
              aria-label="Grade programada do GTFS"
              className="mt-2 border-t border-slate-100 pt-3 dark:border-slate-800"
            >
              <div className="flex items-center justify-between pb-1">
                <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  <Clock aria-hidden="true" className="h-3 w-3" />
                  Grade programada
                </span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                  GTFS
                </span>
              </div>

              {scheduledArrivals.length === 0 ? (
                <p className="py-3 text-xs text-slate-400 dark:text-slate-500">
                  Sem partidas programadas nas próximas 3 horas.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {scheduledArrivals.map((item, idx) => {
                    const eta = formatCleanEta(item.etaMinutes);
                    const color = resolveLineColor(
                      lineColors[item.line] ?? item.color
                    );
                    return (
                      <li
                        key={`${item.line}-${item.scheduledTime}-${idx}`}
                        className="flex items-center justify-between gap-3 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className="inline-flex min-w-[2.5rem] shrink-0 items-center justify-center rounded-md px-1.5 py-0.5 text-xs font-bold text-white opacity-85"
                              style={{ backgroundColor: color }}
                            >
                              {item.line}
                            </span>
                            <span className="truncate text-sm font-medium text-slate-700 dark:text-slate-200">
                              {item.headsign}
                            </span>
                          </div>
                          <span className="mt-0.5 block text-xs text-slate-400 dark:text-slate-500">
                            Previsto às {item.scheduledTime}
                          </span>
                        </div>

                        <div className="shrink-0 text-right">
                          <span className="text-[15px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                            {eta.value}
                            {eta.unit ? (
                              <span className="ml-0.5 text-xs font-normal text-slate-400 dark:text-slate-500">
                                {eta.unit}
                              </span>
                            ) : null}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </dialog>
  );
}
