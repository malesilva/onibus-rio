"use client";

import {
  ArrowLeftRight,
  ArrowRight,
  ArrowUpDown,
  Briefcase,
  Clock,
  Eye,
  GraduationCap,
  Heart,
  Home,
  Loader2,
  MapPin,
  Navigation,
  Pencil,
  Route,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  SavedPlace,
  SavedPlaceKind,
  SavedPlacesState,
} from "@/hooks/useSavedPlaces";
import { resolveLineColor } from "@/lib/line-colors";
import type {
  FavoriteStop,
  FavoriteStopTag,
  GeocodeSuggestion,
  RecentTripEntry,
  RouteIndexEntry,
  TripPlace,
} from "@/lib/types";

export type DirectionFilter = "all" | "0" | "1";

export interface DirectionOptionLabels {
  dir0?: string;
  dir1?: string;
}

interface LineSearchBarProps {
  routesIndex: RouteIndexEntry[];
  isLoadingIndex: boolean;
  favorites: string[];
  favoriteStops: FavoriteStop[];
  savedPlaces: SavedPlacesState;
  userLocation: { lat: number; lng: number } | null;
  searchedLine: string | null;
  lineColors: Record<string, string>;
  routeByLine: Map<string, RouteIndexEntry>;
  directionFilter: DirectionFilter;
  directionLabels: DirectionOptionLabels | null;
  isExpanded: boolean;
  initialOrigin?: TripPlace | null;
  initialDestination?: TripPlace | null;
  recentTrips: RecentTripEntry[];
  onSelectRecentTrip: (trip: RecentTripEntry) => void;
  onRemoveRecentTrip: (id: string) => void;
  onExpandedChange: (open: boolean) => void;
  onPlanRoute: (origin: TripPlace, destination: TripPlace) => void;
  onRequestGpsLocation: () => void;
  onChangeDirectionFilter: (next: DirectionFilter) => void;
  onToggleFavorite: (line: string) => void;
  onRemoveFavorite: (line: string) => void;
  onSelectSavedPlace: (place: SavedPlace) => void;
  onEditSavedPlace: (kind: SavedPlaceKind) => void;
  onSelectFavoriteStop: (stop: FavoriteStop) => void;
  onRemoveFavoriteStop: (stopId: string) => void;
  onSelectSearchedLine: (line: string | null) => void;
  onFocusLine: (line: string) => void;
}

function FavoriteStopIcon({ tag }: { tag: FavoriteStopTag }) {
  switch (tag) {
    case "casa":
      return (
        <Home
          aria-hidden="true"
          className="h-4 w-4 text-slate-500 dark:text-slate-400"
        />
      );
    case "trabalho":
      return (
        <Briefcase
          aria-hidden="true"
          className="h-4 w-4 text-slate-500 dark:text-slate-400"
        />
      );
    case "faculdade":
      return (
        <GraduationCap
          aria-hidden="true"
          className="h-4 w-4 text-slate-500 dark:text-slate-400"
        />
      );
    default:
      return (
        <MapPin
          aria-hidden="true"
          className="h-4 w-4 text-slate-500 dark:text-slate-400"
        />
      );
  }
}

export function LineSearchBar({
  routesIndex,
  isLoadingIndex,
  favorites,
  favoriteStops,
  savedPlaces,
  userLocation,
  searchedLine,
  lineColors,
  routeByLine,
  directionFilter,
  directionLabels,
  isExpanded,
  initialOrigin,
  initialDestination,
  recentTrips,
  onSelectRecentTrip,
  onRemoveRecentTrip,
  onExpandedChange,
  onPlanRoute,
  onRequestGpsLocation,
  onChangeDirectionFilter,
  onToggleFavorite,
  onRemoveFavorite,
  onSelectSavedPlace,
  onEditSavedPlace,
  onSelectFavoriteStop,
  onRemoveFavoriteStop,
  onSelectSearchedLine,
  onFocusLine,
}: LineSearchBarProps) {
  const [activeField, setActiveField] = useState<"origin" | "destination">(
    "destination"
  );
  const [originQuery, setOriginQuery] = useState("");
  const [destQuery, setDestQuery] = useState("");
  const [selectedOrigin, setSelectedOrigin] = useState<TripPlace | null>(null);
  const [selectedDestination, setSelectedDestination] =
    useState<TripPlace | null>(null);

  const [modeFilter, setModeFilter] = useState<"all" | "sppo" | "brt">("all");
  const [addressSuggestions, setAddressSuggestions] = useState<
    GeocodeSuggestion[]
  >([]);
  const [isGeocoding, setIsGeocoding] = useState(false);

  const originInputRef = useRef<HTMLInputElement | null>(null);
  const destInputRef = useRef<HTMLInputElement | null>(null);

  // Sync external route edits into fields when panel opens
  useEffect(() => {
    if (!isExpanded) return;

    if (initialOrigin) {
      setSelectedOrigin(initialOrigin);
      setOriginQuery(initialOrigin.label);
    } else if (!selectedOrigin && userLocation) {
      setSelectedOrigin({
        label: "Minha localização atual",
        lat: userLocation.lat,
        lng: userLocation.lng,
        source: "gps",
      });
      setOriginQuery("Minha localização atual");
    } else if (!selectedOrigin && savedPlaces.home) {
      setSelectedOrigin({
        label: savedPlaces.home.address,
        lat: savedPlaces.home.lat,
        lng: savedPlaces.home.lng,
        source: "home",
      });
      setOriginQuery(savedPlaces.home.address);
    }

    if (initialDestination) {
      setSelectedDestination(initialDestination);
      setDestQuery(initialDestination.label);
    }

    // Focus destination input smoothly when opened
    const timer = window.setTimeout(() => {
      destInputRef.current?.focus();
    }, 50);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isExpanded]);

  // Keep GPS origin coordinates fresh if user selected GPS
  useEffect(() => {
    if (selectedOrigin?.source === "gps" && userLocation) {
      setSelectedOrigin({
        label: "Minha localização atual",
        lat: userLocation.lat,
        lng: userLocation.lng,
        source: "gps",
      });
    }
  }, [userLocation, selectedOrigin?.source]);

  const activeQuery = activeField === "origin" ? originQuery : destQuery;
  const normalizedActiveQuery = activeQuery.trim().toLowerCase();

  // Bus/BRT line matches (only shown when typing in destination/search field)
  const lineMatches = useMemo(() => {
    if (activeField !== "destination") return [];
    if (!normalizedActiveQuery && modeFilter === "all") return [];

    const exactPrefix: RouteIndexEntry[] = [];
    const contains: RouteIndexEntry[] = [];

    for (const route of routesIndex) {
      if (modeFilter !== "all" && (route.mode ?? "sppo") !== modeFilter) {
        continue;
      }

      if (!normalizedActiveQuery) {
        contains.push(route);
        if (contains.length >= 8) break;
        continue;
      }

      const lineLower = route.line.toLowerCase();
      const nameLower = route.longName.toLowerCase();
      if (
        lineLower === normalizedActiveQuery ||
        lineLower.startsWith(normalizedActiveQuery) ||
        (normalizedActiveQuery === "brt" && route.mode === "brt")
      ) {
        exactPrefix.push(route);
      } else if (
        lineLower.includes(normalizedActiveQuery) ||
        nameLower.includes(normalizedActiveQuery)
      ) {
        contains.push(route);
      }
      if (exactPrefix.length + contains.length >= 16) break;
    }

    return [...exactPrefix, ...contains].slice(0, 8);
  }, [routesIndex, normalizedActiveQuery, modeFilter, activeField]);

  // Debounced full-address geocoding in Rio de Janeiro
  useEffect(() => {
    if (!isExpanded) {
      setAddressSuggestions([]);
      setIsGeocoding(false);
      return;
    }

    const trimmed = activeQuery.trim();
    const matchesSelectedLabel =
      (activeField === "origin" &&
        (trimmed === "Minha localização atual" ||
          trimmed === selectedOrigin?.label)) ||
      (activeField === "destination" && trimmed === selectedDestination?.label);

    // Skip geocoding for pure 1-3 digit bus line numbers like "410" or "474"
    const looksLikePureLineNumber = /^\d{1,4}$/.test(trimmed);

    if (
      trimmed.length < 3 ||
      matchesSelectedLabel ||
      (activeField === "destination" && looksLikePureLineNumber)
    ) {
      setAddressSuggestions([]);
      setIsGeocoding(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsGeocoding(true);
      try {
        const res = await fetch(
          `/api/geocode?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          setAddressSuggestions([]);
          return;
        }
        const data = (await res.json()) as { results?: GeocodeSuggestion[] };
        setAddressSuggestions(data.results ?? []);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setAddressSuggestions([]);
      } finally {
        setIsGeocoding(false);
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    isExpanded,
    activeField,
    activeQuery,
    selectedOrigin?.label,
    selectedDestination?.label,
  ]);

  const collapsePanel = () => {
    onExpandedChange(false);
    setModeFilter("all");
    setAddressSuggestions([]);
    originInputRef.current?.blur();
    destInputRef.current?.blur();
  };

  const triggerRouteIfReady = (
    origin: TripPlace | null,
    destination: TripPlace | null
  ) => {
    if (origin && destination) {
      onPlanRoute(origin, destination);
      collapsePanel();
      return true;
    }
    return false;
  };

  const handleChoosePlace = (place: TripPlace) => {
    if (activeField === "origin") {
      setSelectedOrigin(place);
      setOriginQuery(place.label);
      setAddressSuggestions([]);
      if (!triggerRouteIfReady(place, selectedDestination)) {
        setActiveField("destination");
        setTimeout(() => destInputRef.current?.focus(), 30);
      }
    } else {
      setSelectedDestination(place);
      setDestQuery(place.label);
      setAddressSuggestions([]);

      const effectiveOrigin: TripPlace | null =
        selectedOrigin ??
        (userLocation
          ? {
              label: "Minha localização atual",
              lat: userLocation.lat,
              lng: userLocation.lng,
              source: "gps",
            }
          : null);

      if (effectiveOrigin) {
        setSelectedOrigin(effectiveOrigin);
        setOriginQuery(effectiveOrigin.label);
        onPlanRoute(effectiveOrigin, place);
        collapsePanel();
      } else {
        setActiveField("origin");
        setTimeout(() => originInputRef.current?.focus(), 30);
      }
    }
  };

  const handleSwapPlaces = () => {
    const nextOrigin = selectedDestination;
    const nextDest = selectedOrigin;
    const nextOriginText = destQuery;
    const nextDestText = originQuery;

    setSelectedOrigin(nextOrigin);
    setSelectedDestination(nextDest);
    setOriginQuery(nextOriginText);
    setDestQuery(nextDestText);
  };

  const handleSelectLineRow = (line: string) => {
    onToggleFavorite(line);
    onFocusLine(line);
    setDestQuery("");
    collapsePanel();
  };

  const handlePreviewOnly = (e: React.MouseEvent, line: string) => {
    e.stopPropagation();
    onSelectSearchedLine(line);
    onFocusLine(line);
    setDestQuery("");
    collapsePanel();
  };

  const canPlanNow = Boolean(selectedOrigin && selectedDestination);

  return (
    <header
      className="pointer-events-none fixed inset-x-0 top-0 z-[1050] mx-auto w-full max-w-lg"
      style={{
        paddingTop: "calc(env(safe-area-inset-top, 0px) + 1.75rem)",
        paddingLeft: "calc(env(safe-area-inset-left, 0px) + 0.875rem)",
        paddingRight: "calc(env(safe-area-inset-right, 0px) + 0.875rem)",
      }}
    >
      <div className="pointer-events-auto">
        {/* COLLAPSED STATE: Clean Horizontal Quick Chips only (magnifying glass lives in right floating capsule) */}
        {!isExpanded && (
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-0.5">
              {favorites.map((line) => {
                const color = resolveLineColor(lineColors[line]);
                const isBrt = routeByLine.get(line)?.mode === "brt";
                return (
                  <div
                    key={line}
                    className="inline-flex shrink-0 items-center rounded-full border border-white/95 bg-white/88 pl-3 pr-1 shadow-[0_4px_14px_rgba(15,23,42,0.08)] backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/88 dark:shadow-[0_4px_14px_rgba(0,0,0,0.35)]"
                  >
                    <button
                      type="button"
                      onClick={() => onFocusLine(line)}
                      aria-label={`Centralizar linha favorita ${line}`}
                      className="flex min-h-[36px] items-center gap-1.5 pr-1 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: color }}
                      />
                      <span>{isBrt ? `BRT ${line}` : line}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveFavorite(line)}
                      aria-label={`Remover linha ${line} dos favoritos`}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <X aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}

              {searchedLine && !favorites.includes(searchedLine) && (
                <div className="inline-flex shrink-0 items-center rounded-full border border-sky-100 bg-sky-50/92 pl-3 pr-1 shadow-[0_4px_14px_rgba(15,23,42,0.07)] backdrop-blur-xl dark:border-sky-800/60 dark:bg-sky-950/85">
                  <button
                    type="button"
                    onClick={() => onFocusLine(searchedLine)}
                    className="flex min-h-[36px] items-center gap-1.5 pr-1 text-xs font-semibold text-sky-800 dark:text-sky-200"
                  >
                    <Eye
                      aria-hidden="true"
                      className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400"
                    />
                    <span>{searchedLine}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(searchedLine)}
                    aria-label={`Favoritar linha ${searchedLine}`}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-rose-500 hover:bg-sky-100/80 dark:hover:bg-sky-900/60"
                  >
                    <Heart aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectSearchedLine(null)}
                    aria-label={`Fechar visualização da linha ${searchedLine}`}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-sky-600 hover:bg-sky-100/80 dark:text-sky-300 dark:hover:bg-sky-900/60"
                  >
                    <X aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {savedPlaces.home ? (
                <div className="inline-flex shrink-0 items-center rounded-full border border-white/95 bg-white/88 pl-3 pr-1 shadow-[0_4px_14px_rgba(15,23,42,0.08)] backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/88 dark:shadow-[0_4px_14px_rgba(0,0,0,0.35)]">
                  <button
                    type="button"
                    onClick={() => onSelectSavedPlace(savedPlaces.home!)}
                    className="flex min-h-[36px] items-center gap-1.5 pr-1 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <Home
                      aria-hidden="true"
                      className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400"
                    />
                    <span>Casa</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditSavedPlace("home")}
                    aria-label="Editar endereço de Casa"
                    title="Editar Casa"
                    className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    <Pencil aria-hidden="true" className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onEditSavedPlace("home")}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-white/95 bg-white/88 px-3 py-1 text-xs font-semibold text-slate-700 shadow-[0_4px_14px_rgba(15,23,42,0.08)] backdrop-blur-xl transition-colors hover:bg-white dark:border-slate-700/80 dark:bg-slate-900/88 dark:text-slate-200"
                >
                  <Home
                    aria-hidden="true"
                    className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400"
                  />
                  <span>Definir Casa</span>
                </button>
              )}

              {savedPlaces.work ? (
                <div className="inline-flex shrink-0 items-center rounded-full border border-white/95 bg-white/88 pl-3 pr-1 shadow-[0_4px_14px_rgba(15,23,42,0.08)] backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/88 dark:shadow-[0_4px_14px_rgba(0,0,0,0.35)]">
                  <button
                    type="button"
                    onClick={() => onSelectSavedPlace(savedPlaces.work!)}
                    className="flex min-h-[36px] items-center gap-1.5 pr-1 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <Briefcase
                      aria-hidden="true"
                      className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400"
                    />
                    <span>Trabalho</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditSavedPlace("work")}
                    aria-label="Editar endereço do Trabalho"
                    title="Editar Trabalho"
                    className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    <Pencil aria-hidden="true" className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onEditSavedPlace("work")}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-white/95 bg-white/88 px-3 py-1 text-xs font-semibold text-slate-700 shadow-[0_4px_14px_rgba(15,23,42,0.08)] backdrop-blur-xl transition-colors hover:bg-white dark:border-slate-700/80 dark:bg-slate-900/88 dark:text-slate-200"
                >
                  <Briefcase
                    aria-hidden="true"
                    className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400"
                  />
                  <span>Definir Trabalho</span>
                </button>
              )}
          </div>
        )}

        {/* EXPANDED STATE: Origin + Destination + Full Address & Bus/BRT Search */}
        {isExpanded && (
          <div className="rounded-[26px] border border-white/95 bg-white/96 p-3 shadow-[0_18px_48px_rgba(15,23,42,0.16)] backdrop-blur-2xl dark:border-slate-700/80 dark:bg-slate-900/96 dark:shadow-[0_18px_48px_rgba(0,0,0,0.55)]">
            {/* Panel header */}
            <div className="mb-2.5 flex items-center justify-between px-1">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Trajeto ou linha
              </span>
              <button
                type="button"
                onClick={collapsePanel}
                aria-label="Fechar busca"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>

            {/* Origin & Destination Dual Inputs */}
            <div className="flex items-center gap-2">
              {/* Visual route dots */}
              <div
                aria-hidden="true"
                className="flex flex-col items-center gap-1 py-2 pl-1"
              >
                <span className="h-2.5 w-2.5 rounded-full bg-blue-500 ring-2 ring-blue-100 dark:ring-blue-950" />
                <span className="h-6 w-0.5 rounded-full bg-slate-200 dark:bg-slate-700" />
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-rose-100 dark:ring-rose-950" />
              </div>

              <div className="min-w-0 flex-1 space-y-2">
                {/* Onde estou */}
                <div
                  className={`flex items-center rounded-2xl border px-3 transition-colors ${
                    activeField === "origin"
                      ? "border-blue-500 bg-white dark:border-blue-400 dark:bg-slate-800"
                      : "border-slate-200/80 bg-slate-50/90 dark:border-slate-700/80 dark:bg-slate-800/70"
                  }`}
                >
                  <input
                    ref={originInputRef}
                    type="text"
                    autoComplete="off"
                    value={originQuery}
                    onFocus={() => setActiveField("origin")}
                    onChange={(e) => {
                      setOriginQuery(e.target.value);
                      setSelectedOrigin(null);
                      setActiveField("origin");
                    }}
                    placeholder="Onde estou (rua, nº, bairro)..."
                    aria-label="Onde estou: endereço de partida"
                    className="w-full bg-transparent py-2.5 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                  {originQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setOriginQuery("");
                        setSelectedOrigin(null);
                        setActiveField("origin");
                        originInputRef.current?.focus();
                      }}
                      aria-label="Limpar origem"
                      className="ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-700"
                    >
                      <X aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Para onde quero ir */}
                <div
                  className={`flex items-center rounded-2xl border px-3 transition-colors ${
                    activeField === "destination"
                      ? "border-blue-500 bg-white dark:border-blue-400 dark:bg-slate-800"
                      : "border-slate-200/80 bg-slate-50/90 dark:border-slate-700/80 dark:bg-slate-800/70"
                  }`}
                >
                  <input
                    ref={destInputRef}
                    type="text"
                    inputMode="search"
                    enterKeyHint="search"
                    autoComplete="off"
                    value={destQuery}
                    onFocus={() => setActiveField("destination")}
                    onChange={(e) => {
                      setDestQuery(e.target.value);
                      setSelectedDestination(null);
                      setActiveField("destination");
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        collapsePanel();
                      } else if (
                        e.key === "Enter" &&
                        !e.nativeEvent.isComposing
                      ) {
                        if (addressSuggestions.length > 0) {
                          e.preventDefault();
                          const first = addressSuggestions[0];
                          handleChoosePlace({
                            label: first.fullAddress,
                            lat: first.lat,
                            lng: first.lng,
                            source: "address",
                          });
                        } else if (lineMatches.length > 0) {
                          e.preventDefault();
                          handleSelectLineRow(lineMatches[0].line);
                        }
                      }
                    }}
                    placeholder={
                      isLoadingIndex
                        ? "Carregando linhas..."
                        : "Para onde ir ou nº do ônibus..."
                    }
                    aria-label="Para onde quero ir: endereço completo ou linha de ônibus"
                    className="w-full bg-transparent py-2.5 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                  {isGeocoding ? (
                    <Loader2
                      aria-hidden="true"
                      className="ml-1 h-4 w-4 shrink-0 animate-spin text-blue-500"
                    />
                  ) : (
                    destQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setDestQuery("");
                          setSelectedDestination(null);
                          setActiveField("destination");
                          destInputRef.current?.focus();
                        }}
                        aria-label="Limpar destino"
                        className="ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-700"
                      >
                        <X aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Swap origin/destination button */}
              <button
                type="button"
                onClick={handleSwapPlaces}
                aria-label="Inverter origem e destino"
                title="Inverter"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-800 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <ArrowUpDown aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>

            {/* Direct CTA when both places are set */}
            {canPlanNow && (
              <button
                type="button"
                onClick={() =>
                  triggerRouteIfReady(selectedOrigin, selectedDestination)
                }
                className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-transform hover:bg-blue-700 active:scale-[0.99]"
              >
                <Route aria-hidden="true" className="h-4 w-4" />
                <span>Ver caminho de ônibus</span>
              </button>
            )}

            {/* Quick shortcuts row: GPS / Casa / Trabalho for active field */}
            <div className="no-scrollbar mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => {
                  if (userLocation) {
                    handleChoosePlace({
                      label: "Minha localização atual",
                      lat: userLocation.lat,
                      lng: userLocation.lng,
                      source: "gps",
                    });
                  } else {
                    onRequestGpsLocation();
                  }
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 dark:bg-sky-950/70 dark:text-sky-300"
              >
                <Navigation aria-hidden="true" className="h-3.5 w-3.5" />
                <span>
                  {userLocation ? "Localização atual" : "Ativar GPS"}
                </span>
              </button>

              {savedPlaces.home && (
                <button
                  type="button"
                  onClick={() =>
                    handleChoosePlace({
                      label: savedPlaces.home!.address,
                      lat: savedPlaces.home!.lat,
                      lng: savedPlaces.home!.lng,
                      source: "home",
                    })
                  }
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Home aria-hidden="true" className="h-3.5 w-3.5 text-blue-500" />
                  <span>Casa</span>
                </button>
              )}

              {savedPlaces.work && (
                <button
                  type="button"
                  onClick={() =>
                    handleChoosePlace({
                      label: savedPlaces.work!.address,
                      lat: savedPlaces.work!.lat,
                      lng: savedPlaces.work!.lng,
                      source: "work",
                    })
                  }
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Briefcase
                    aria-hidden="true"
                    className="h-3.5 w-3.5 text-slate-500"
                  />
                  <span>Trabalho</span>
                </button>
              )}

              {/* Mode filters when browsing lines in destination field */}
              {activeField === "destination" && (
                <>
                  <span
                    aria-hidden="true"
                    className="mx-0.5 h-4 w-px shrink-0 bg-slate-200 dark:bg-slate-700"
                  />
                  {(
                    [
                      { id: "sppo", label: "Ônibus" },
                      { id: "brt", label: "BRT" },
                    ] as const
                  ).map((tab) => {
                    const active = modeFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() =>
                          setModeFilter(active ? "all" : tab.id)
                        }
                        className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </>
              )}
            </div>

            {/* Scrollable results area */}
            <div className="mt-1.5 max-h-[46dvh] overflow-y-auto overscroll-contain">
              {/* 1. Full Address Suggestions */}
              {addressSuggestions.length > 0 && (
                <div className="pb-2">
                  <span className="block px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Endereços no Rio de Janeiro
                  </span>
                  <ul className="divide-y divide-slate-100/90 dark:divide-slate-800">
                    {addressSuggestions.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() =>
                            handleChoosePlace({
                              label: item.fullAddress,
                              lat: item.lat,
                              lng: item.lng,
                              source: "address",
                            })
                          }
                          className="flex w-full items-start gap-2.5 rounded-2xl px-2.5 py-2.5 text-left transition-colors hover:bg-slate-50 active:bg-slate-100 dark:hover:bg-slate-800/70"
                        >
                          <MapPin
                            aria-hidden="true"
                            className="mt-0.5 h-4 w-4 shrink-0 text-blue-500"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13.5px] font-semibold text-slate-900 dark:text-slate-100">
                              {item.title}
                            </span>
                            <span className="block truncate text-xs text-slate-400 dark:text-slate-500">
                              {item.subtitle}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 2. Bus / BRT Line Results */}
              {activeField === "destination" && lineMatches.length > 0 && (
                <div className="pb-1">
                  <span className="block px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Linhas de ônibus e BRT
                  </span>
                  <ul
                    role="listbox"
                    aria-label="Linhas encontradas"
                    className="divide-y divide-slate-100/90 dark:divide-slate-800"
                  >
                    {lineMatches.map((route) => {
                      const fav = favorites.includes(route.line);
                      const consortiumColor = resolveLineColor(route.color);
                      const isBrt = route.mode === "brt";
                      return (
                        <li
                          key={route.line}
                          className="flex items-center gap-1 py-0.5"
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectLineRow(route.line)}
                            className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition-colors hover:bg-slate-50 active:bg-slate-100/70 dark:hover:bg-slate-800/70"
                          >
                            <span
                              className="inline-flex min-w-[3rem] shrink-0 items-center justify-center rounded-lg px-2 py-1 text-xs font-bold text-white"
                              style={{ backgroundColor: consortiumColor }}
                            >
                              {route.line}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5">
                                <span className="truncate text-[13.5px] font-medium text-slate-800 dark:text-slate-100">
                                  {route.longName}
                                </span>
                                {isBrt && (
                                  <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                                    BRT
                                  </span>
                                )}
                              </span>
                              <span className="block text-[11px] text-slate-400 dark:text-slate-500">
                                {fav
                                  ? "Nos favoritos · toque para remover"
                                  : "Toque para favoritar e acompanhar"}
                              </span>
                            </span>
                            <Heart
                              aria-hidden="true"
                              className={`h-4 w-4 shrink-0 ${
                                fav
                                  ? "fill-rose-500 text-rose-500"
                                  : "text-slate-300 dark:text-slate-600"
                              }`}
                            />
                          </button>
                          {!fav && (
                            <button
                              type="button"
                              onClick={(e) => handlePreviewOnly(e, route.line)}
                              aria-label={`Visualizar linha ${route.line} sem favoritar`}
                              title="Apenas visualizar"
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                            >
                              <Eye aria-hidden="true" className="h-4 w-4" />
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {/* 3. Saved Casa & Trabalho + Favorite Stops (when not actively typing suggestions) */}
              {addressSuggestions.length === 0 &&
                lineMatches.length === 0 &&
                !isGeocoding && (
                  <div className="space-y-2 px-0.5 pt-1 pb-1">
                    {normalizedActiveQuery.length >= 3 &&
                      normalizedActiveQuery !== "minha localização atual" && (
                        <p className="px-2 py-2 text-center text-xs text-slate-400">
                          Nenhum endereço ou linha encontrado. Tente incluir o
                          bairro (ex: Rua Doutor Agra, 80, Catumbi).
                        </p>
                      )}

                    {/* Recent Trips History (Improvement 4) */}
                    {recentTrips.length > 0 && (
                      <div className="pb-1">
                        <span className="block px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Trajetos recentes
                        </span>
                        <ul className="space-y-1.5">
                          {recentTrips.map((trip) => {
                            const shortOrig =
                              trip.origin.label.split(",")[0]?.trim() ||
                              trip.origin.label;
                            const shortDest =
                              trip.destination.label.split(",")[0]?.trim() ||
                              trip.destination.label;
                            return (
                              <li
                                key={trip.id}
                                className="flex items-center gap-1 rounded-2xl bg-slate-50/90 px-2.5 py-2 dark:bg-slate-800/70"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    onSelectRecentTrip(trip);
                                    collapsePanel();
                                  }}
                                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                                >
                                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-slate-500 shadow-2xs dark:bg-slate-900 dark:text-slate-400">
                                    <Clock
                                      aria-hidden="true"
                                      className="h-3.5 w-3.5"
                                    />
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="flex items-center gap-1 text-[12.5px] font-semibold text-slate-900 dark:text-slate-100">
                                      <span className="truncate">{shortOrig}</span>
                                      <ArrowRight
                                        aria-hidden="true"
                                        className="h-3 w-3 shrink-0 text-slate-400"
                                      />
                                      <span className="truncate">{shortDest}</span>
                                    </span>
                                    {trip.linesSummary &&
                                      trip.linesSummary.length > 0 && (
                                        <span className="block truncate text-[11px] font-medium text-blue-600 dark:text-blue-400">
                                          {trip.linesSummary.join(" → ")}
                                        </span>
                                      )}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRemoveRecentTrip(trip.id)}
                                  aria-label={`Remover trajeto recente para ${shortDest}`}
                                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/60 hover:text-slate-600 dark:hover:bg-slate-700"
                                >
                                  <X aria-hidden="true" className="h-3.5 w-3.5" />
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}

                    <span className="block px-2 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Seus endereços
                    </span>
                    <div className="space-y-1.5">
                      {(
                        [
                          {
                            kind: "home" as const,
                            label: "Casa",
                            emptyText: "Definir endereço completo de casa",
                            place: savedPlaces.home,
                            Icon: Home,
                          },
                          {
                            kind: "work" as const,
                            label: "Trabalho",
                            emptyText: "Definir endereço completo do trabalho",
                            place: savedPlaces.work,
                            Icon: Briefcase,
                          },
                        ] as const
                      ).map(({ kind, label, emptyText, place, Icon }) => (
                        <div
                          key={kind}
                          className="flex items-center gap-1 rounded-2xl bg-slate-50/90 px-2.5 py-2 dark:bg-slate-800/70"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (place) {
                                handleChoosePlace({
                                  label: place.address,
                                  lat: place.lat,
                                  lng: place.lng,
                                  source: kind,
                                });
                              } else {
                                collapsePanel();
                                onEditSavedPlace(kind);
                              }
                            }}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-slate-600 shadow-2xs dark:bg-slate-900 dark:text-slate-300">
                              <Icon aria-hidden="true" className="h-4 w-4" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                                {label}
                              </span>
                              <span className="block truncate text-xs text-slate-400 dark:text-slate-500">
                                {place ? place.address : emptyText}
                              </span>
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              collapsePanel();
                              onEditSavedPlace(kind);
                            }}
                            aria-label={`Editar endereço de ${label}`}
                            title={`Alterar ${label}`}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                          >
                            <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {favoriteStops.length > 0 && (
                      <div className="pt-1">
                        <span className="block px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Paradas favoritas
                        </span>
                        <ul className="space-y-1.5">
                          {favoriteStops.map((stop) => (
                            <li
                              key={stop.id}
                              className="flex items-center gap-1 rounded-2xl bg-slate-50/90 px-2.5 py-2 dark:bg-slate-800/70"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectFavoriteStop(stop);
                                  collapsePanel();
                                }}
                                className="flex min-w-0 flex-1 items-center gap-3 text-left"
                              >
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white shadow-2xs dark:bg-slate-900">
                                  <FavoriteStopIcon tag={stop.tag} />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                                    {stop.name}
                                  </span>
                                  <span className="block truncate text-xs text-slate-400 dark:text-slate-500">
                                    {stop.lines.join(" · ")}
                                  </span>
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onRemoveFavoriteStop(stop.id)}
                                aria-label={`Remover parada favorita ${stop.name}`}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/60 hover:text-rose-500 dark:hover:bg-slate-700"
                              >
                                <Heart
                                  aria-hidden="true"
                                  className="h-4 w-4 fill-rose-500 text-rose-500"
                                />
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
            </div>
          </div>
        )}

        {/* Direction Filter Pill (Ida / Volta / Ambos) — visible when collapsed */}
        {!isExpanded &&
          directionLabels &&
          (directionLabels.dir0 || directionLabels.dir1) && (
            <div className="no-scrollbar mt-2 flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <div
                role="group"
                aria-label="Filtrar sentido da linha"
                className="inline-flex items-center gap-0.5 rounded-full border border-white/95 bg-white/86 p-0.5 shadow-[0_4px_14px_rgba(15,23,42,0.06)] backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/86"
              >
                <button
                  type="button"
                  onClick={() => onChangeDirectionFilter("all")}
                  aria-pressed={directionFilter === "all"}
                  className={`inline-flex min-h-[28px] items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    directionFilter === "all"
                      ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                  }`}
                >
                  <ArrowLeftRight aria-hidden="true" className="h-3 w-3" />
                  <span>Ambos</span>
                </button>
                {directionLabels.dir0 && (
                  <button
                    type="button"
                    onClick={() => onChangeDirectionFilter("0")}
                    aria-pressed={directionFilter === "0"}
                    className={`max-w-[10.5rem] min-h-[28px] truncate rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      directionFilter === "0"
                        ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                    }`}
                  >
                    → {directionLabels.dir0}
                  </button>
                )}
                {directionLabels.dir1 && (
                  <button
                    type="button"
                    onClick={() => onChangeDirectionFilter("1")}
                    aria-pressed={directionFilter === "1"}
                    className={`max-w-[10.5rem] min-h-[28px] truncate rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      directionFilter === "1"
                        ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                    }`}
                  >
                    → {directionLabels.dir1}
                  </button>
                )}
              </div>
            </div>
          )}
      </div>
    </header>
  );
}
