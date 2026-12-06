"use client";

import {
  ArrowRight,
  BellRing,
  Bus,
  ChevronDown,
  ChevronUp,
  Footprints,
  MapPin,
  Pencil,
  Radio,
  Repeat,
  TrainFront,
  TrainTrack,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { resolveLineColor } from "@/lib/line-colors";
import type {
  DropOffAlert,
  RouteMode,
  RouteOption,
  RoutePlanResponse,
  RouteTransitLeg,
} from "@/lib/types";

interface RoutePlanSheetProps {
  plan: RoutePlanResponse | null;
  selectedOptionIndex: number;
  isLoading: boolean;
  error: string | null;
  activeDropOff: DropOffAlert | null;
  dropOffDistanceMeters: number | null;
  onArmDropOff: (params: {
    stopName: string;
    lat: number;
    lng: number;
    line?: string;
    thresholdMeters?: number;
  }) => void;
  onCancelDropOff: () => void;
  onSelectOption: (index: number) => void;
  onTrackRouteLines: (lines: string[]) => void;
  onEditTrip: () => void;
  onClose: () => void;
}

function formatWalk(meters: number): string {
  if (meters < 1000) return `${meters} m`;
  return `${(meters / 1000).toFixed(1).replace(".", ",")} km`;
}

function shortPlaceName(label: string): string {
  const firstPart = label.split(",")[0]?.trim() || label;
  return firstPart.length > 34 ? `${firstPart.slice(0, 32)}…` : firstPart;
}

function ModeIcon({ mode }: { mode: RouteMode }) {
  if (mode === "metro") {
    return <TrainFront aria-hidden="true" className="h-3.5 w-3.5" />;
  }
  if (mode === "train") {
    return <TrainTrack aria-hidden="true" className="h-3.5 w-3.5" />;
  }
  return <Bus aria-hidden="true" className="h-3.5 w-3.5" />;
}

function formatLegLineLabel(leg: RouteTransitLeg): string {
  if (leg.mode === "brt") return `BRT ${leg.line}`;
  return leg.line;
}

export function RoutePlanSheet({
  plan,
  selectedOptionIndex,
  isLoading,
  error,
  activeDropOff,
  dropOffDistanceMeters,
  onArmDropOff,
  onCancelDropOff,
  onSelectOption,
  onTrackRouteLines,
  onEditTrip,
  onClose,
}: RoutePlanSheetProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [minimized, setMinimized] = useState(false);

  const isOpen = Boolean(plan || isLoading || error);
  const activeOption: RouteOption | null =
    plan?.options[selectedOptionIndex] ?? plan?.options[0] ?? null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      if (!dialog.open) dialog.show();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    if (plan) setMinimized(false);
  }, [plan]);

  if (!isOpen) {
    return <dialog ref={dialogRef} className="hidden" />;
  }

  const trackableBusLines = activeOption
    ? activeOption.legs
        .filter(
          (l): l is RouteTransitLeg =>
            l.type === "transit" && (l.mode === "sppo" || l.mode === "brt")
        )
        .map((l) => l.line)
    : [];

  const lastTransitLeg = activeOption
    ? [...activeOption.legs]
        .reverse()
        .find((l): l is RouteTransitLeg => l.type === "transit") ?? null
    : null;

  return (
    <dialog
      ref={dialogRef}
      aria-label="Roteiro de transporte"
      className="rio-sheet pointer-events-auto"
    >
      <div
        className="flex max-h-[min(68dvh,34rem)] flex-col overflow-hidden rounded-t-[28px] border-t border-white/90 bg-white/96 text-slate-900 shadow-[0_-12px_40px_rgba(15,23,42,0.16)] backdrop-blur-2xl dark:border-slate-800/80 dark:bg-slate-950/96 dark:text-white"
        style={{
          paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 0.85rem)",
        }}
      >
        {/* Drag handle & collapse toggle */}
        <button
          type="button"
          onClick={() => setMinimized((m) => !m)}
          aria-label={
            minimized ? "Expandir passos do trajeto" : "Minimizar para ver mapa"
          }
          className="flex w-full shrink-0 items-center justify-center pt-2.5 pb-1"
        >
          <span className="h-1 w-10 rounded-full bg-slate-300/90 dark:bg-slate-700" />
        </button>

        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-2 px-4 pt-1 pb-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              <span>Trajeto sugerido</span>
              {activeOption && (
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:bg-blue-950/70 dark:text-blue-300">
                  {activeOption.transfers === 0
                    ? "Direto"
                    : `${activeOption.transfers} baldeação`}
                </span>
              )}
            </div>
            {plan && (
              <div className="mt-1 flex items-center gap-1.5 text-[13px] font-semibold text-slate-800 dark:text-slate-100">
                <span className="truncate">
                  {shortPlaceName(plan.origin.label)}
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="truncate">
                  {shortPlaceName(plan.destination.label)}
                </span>
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onEditTrip}
              aria-label="Editar origem ou destino"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMinimized((m) => !m)}
              aria-label={minimized ? "Expandir roteiro" : "Recolher roteiro"}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
            >
              {minimized ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar trajeto"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Loading state */}
        {isLoading && (
          <div className="flex items-center gap-3 px-4 py-5 text-sm text-slate-500 dark:text-slate-400">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
            <span>Calculando ônibus, BRT, MetrôRio e SuperVia...</span>
          </div>
        )}

        {/* Error state */}
        {!isLoading && error && (
          <div className="px-4 pb-3 pt-1">
            <div className="rounded-2xl bg-rose-50 px-3.5 py-3 text-xs font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
              {error}
            </div>
          </div>
        )}

        {/* Empty state */}
        {!isLoading && !error && plan && plan.options.length === 0 && (
          <div className="px-4 pb-3 pt-1">
            <div className="rounded-2xl bg-slate-100/90 px-4 py-3.5 text-xs text-slate-600 dark:bg-slate-900 dark:text-slate-300">
              Não encontramos uma rota direta ou com 1 baldeação entre esses
              pontos. Tente um endereço próximo de uma via principal.
            </div>
          </div>
        )}

        {/* Route Options & Step-by-step */}
        {!isLoading && !error && plan && activeOption && (
          <>
            {/* Option selector pills */}
            <div className="no-scrollbar flex shrink-0 gap-2 overflow-x-auto px-4 pb-3">
              {plan.options.map((opt, idx) => {
                const selected = idx === selectedOptionIndex;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSelectOption(idx)}
                    className={`flex shrink-0 items-center gap-2 rounded-2xl border px-3 py-2 text-left transition-all ${
                      selected
                        ? "border-blue-500 bg-blue-50/90 shadow-sm dark:border-blue-400 dark:bg-blue-950/60"
                        : "border-slate-200/80 bg-slate-50/80 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/70"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-1">
                        {opt.lines.length === 0 ? (
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                            A pé
                          </span>
                        ) : (
                          opt.lines.map((line, lineIdx) => {
                            const legMatch = opt.legs.find(
                              (l) => l.type === "transit" && l.line === line
                            );
                            const color =
                              legMatch?.type === "transit" &&
                              (legMatch.mode === "metro" ||
                                legMatch.mode === "train")
                                ? legMatch.color
                                : resolveLineColor(
                                    line,
                                    legMatch?.type === "transit"
                                      ? legMatch.color
                                      : undefined
                                  );
                            return (
                              <span
                                key={`${opt.id}-${line}-${lineIdx}`}
                                className="inline-flex items-center gap-1"
                              >
                                {lineIdx > 0 && (
                                  <ArrowRight className="h-3 w-3 text-slate-400" />
                                )}
                                <span
                                  className="inline-flex rounded-md px-1.5 py-0.5 text-[11px] font-bold text-white"
                                  style={{ backgroundColor: color }}
                                >
                                  {line}
                                </span>
                              </span>
                            );
                          })
                        )}
                      </div>
                      <p className="mt-1 text-[11px] font-semibold text-slate-600 tabular-nums dark:text-slate-300">
                        ~{opt.totalMinutes} min ·{" "}
                        {formatWalk(opt.totalWalkMeters)} a pé
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Step-by-step legs (hidden when minimized) */}
            {!minimized && (
              <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-2">
                <ol className="space-y-2.5">
                  {activeOption.legs.map((leg, idx) => {
                    if (leg.type === "walk") {
                      const isTransferWalk =
                        idx > 0 && idx < activeOption.legs.length - 1;
                      return (
                        <li
                          key={`walk-${idx}`}
                          className="flex items-start gap-3 rounded-2xl bg-slate-50/90 px-3 py-2.5 dark:bg-slate-900/70"
                        >
                          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {isTransferWalk ? (
                              <Repeat className="h-3.5 w-3.5" />
                            ) : (
                              <Footprints className="h-3.5 w-3.5" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[12.5px] font-semibold text-slate-800 dark:text-slate-100">
                              {isTransferWalk
                                ? `Baldeação a pé · ${formatWalk(leg.distanceMeters)} (${leg.durationMinutes} min)`
                                : `Caminhe ${formatWalk(leg.distanceMeters)} (${leg.durationMinutes} min)`}
                            </p>
                            <p className="mt-0.5 text-[11.5px] text-slate-500 dark:text-slate-400">
                              Até{" "}
                              <span className="font-medium text-slate-700 dark:text-slate-200">
                                {leg.toName}
                              </span>
                            </p>
                          </div>
                        </li>
                      );
                    }

                    const isRail = leg.mode === "metro" || leg.mode === "train";
                    const badgeColor = isRail
                      ? leg.color
                      : resolveLineColor(leg.line, leg.color);

                    const isDropOffArmedForLeg =
                      Boolean(activeDropOff) &&
                      activeDropOff?.stopName === leg.alightStopName &&
                      Math.abs((activeDropOff?.lat ?? 0) - leg.alightLat) <
                        0.0005;

                    return (
                      <li
                        key={`transit-${leg.line}-${idx}`}
                        className="rounded-2xl border border-slate-200/80 bg-white px-3.5 py-3 shadow-[0_2px_10px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-slate-900/90"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-0.5 text-[12.5px] font-bold text-white shadow-xs"
                              style={{ backgroundColor: badgeColor }}
                            >
                              <ModeIcon mode={leg.mode} />
                              {formatLegLineLabel(leg)}
                            </span>
                            <span className="truncate text-[12.5px] font-semibold text-slate-800 dark:text-slate-100">
                              Sentido {leg.headsign}
                            </span>
                          </div>
                          <span className="shrink-0 text-[12px] font-bold text-slate-500 tabular-nums dark:text-slate-400">
                            ~{leg.durationMinutes} min
                          </span>
                        </div>

                        {leg.mode === "metro" && (
                          <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-2.5 py-0.5 text-[11px] font-semibold text-orange-700 dark:bg-orange-950/60 dark:text-orange-300">
                            <span>MetrôRio · intervalos de 4 a 6 min</span>
                          </div>
                        )}

                        {leg.mode === "train" && (
                          <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-2.5 py-0.5 text-[11px] font-semibold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                            <span>SuperVia · ramal ferroviário</span>
                          </div>
                        )}

                        {!isRail &&
                          leg.liveNextBusMinutes !== undefined &&
                          leg.liveNextBusMinutes !== null && (
                            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                              <span>
                                Próx. ônibus ao vivo em{" "}
                                {leg.liveNextBusMinutes <= 1
                                  ? "menos de 1 min"
                                  : `${leg.liveNextBusMinutes} min`}
                              </span>
                            </div>
                          )}

                        <div
                          className="mt-2.5 space-y-1.5 border-l-2 pl-3 text-[12px]"
                          style={{ borderColor: badgeColor }}
                        >
                          <div>
                            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                              Embarque
                            </span>
                            <p className="font-medium text-slate-800 dark:text-slate-100">
                              {leg.boardStopName}
                            </p>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {leg.stopCount}{" "}
                            {isRail
                              ? leg.stopCount === 1
                                ? "estação"
                                : "estações"
                              : leg.stopCount === 1
                                ? "ponto"
                                : "pontos"}{" "}
                            · {leg.distanceKm.toFixed(1).replace(".", ",")} km
                          </p>
                          <div className="flex items-end justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <span className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                                Desembarque
                              </span>
                              <p className="font-medium text-slate-800 dark:text-slate-100">
                                {leg.alightStopName}
                              </p>
                            </div>

                            {/* "Estou no ônibus / metrô · Avisar para descer" button */}
                            <button
                              type="button"
                              onClick={() => {
                                if (isDropOffArmedForLeg) {
                                  onCancelDropOff();
                                } else {
                                  onArmDropOff({
                                    stopName: leg.alightStopName,
                                    lat: leg.alightLat,
                                    lng: leg.alightLng,
                                    line: leg.line,
                                    thresholdMeters: 400,
                                  });
                                }
                              }}
                              className={`inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                isDropOffArmedForLeg
                                  ? "bg-indigo-600 text-white shadow-xs"
                                  : "bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
                              }`}
                            >
                              <BellRing
                                aria-hidden="true"
                                className="h-3 w-3 shrink-0"
                              />
                              <span>
                                {isDropOffArmedForLeg
                                  ? dropOffDistanceMeters !== null
                                    ? `A bordo · ${formatWalk(dropOffDistanceMeters)}`
                                    : "Aviso ativo"
                                  : "Avisar p/ descer"}
                              </span>
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}

                  {/* Final destination marker row */}
                  <li className="flex items-center gap-2.5 px-2 pt-0.5 text-[12px] font-semibold text-slate-700 dark:text-slate-200">
                    <MapPin className="h-4 w-4 shrink-0 text-rose-500" />
                    <span className="truncate">{plan.destination.label}</span>
                  </li>
                </ol>
              </div>
            )}

            {/* Action bar */}
            <div className="shrink-0 px-4 pt-2">
              {trackableBusLines.length > 0 ? (
                <button
                  type="button"
                  onClick={() => onTrackRouteLines(trackableBusLines)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 py-3 text-[13.5px] font-semibold text-white shadow-sm transition-transform hover:bg-blue-700 active:scale-[0.99]"
                >
                  <Radio className="h-4 w-4" />
                  <span>
                    Ver {trackableBusLines.join(" e ")} ao vivo no mapa
                  </span>
                </button>
              ) : (
                lastTransitLeg && (
                  <button
                    type="button"
                    onClick={() =>
                      onArmDropOff({
                        stopName: lastTransitLeg.alightStopName,
                        lat: lastTransitLeg.alightLat,
                        lng: lastTransitLeg.alightLng,
                        line: lastTransitLeg.line,
                        thresholdMeters: 400,
                      })
                    }
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-3 text-[13.5px] font-semibold text-white shadow-sm transition-transform hover:bg-indigo-700 active:scale-[0.99]"
                  >
                    <BellRing className="h-4 w-4" />
                    <span>
                      Estou a bordo · avisar antes de{" "}
                      {shortPlaceName(lastTransitLeg.alightStopName)}
                    </span>
                  </button>
                )
              )}
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
