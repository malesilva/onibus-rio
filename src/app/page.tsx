"use client";

import { AlertCircle, BellRing, Bus, Navigation, Radio, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BusMap, type MapCameraCommand } from "@/components/BusMap";
import { ClosestFavoriteBubble } from "@/components/ClosestFavoriteBubble";
import { FloatingMapControls } from "@/components/FloatingMapControls";
import {
  LineSearchBar,
  type DirectionFilter,
  type DirectionOptionLabels,
} from "@/components/LineSearchBar";
import { NearbyLinesTray } from "@/components/NearbyLinesTray";
import { RoutePlanSheet } from "@/components/RoutePlanSheet";
import { SavedPlaceModal } from "@/components/SavedPlaceModal";
import { StopBottomSheet } from "@/components/StopBottomSheet";
import { VehicleDetailCard } from "@/components/VehicleDetailCard";
import { useBusAlert } from "@/hooks/useBusAlert";
import { useDropOffAlert } from "@/hooks/useDropOffAlert";
import { useFavorites } from "@/hooks/useFavorites";
import {
  FAVORITE_STOP_TAG_LABELS,
  useFavoriteStops,
} from "@/hooks/useFavoriteStops";
import { useGeolocation } from "@/hooks/useGeolocation";
import { useLineData } from "@/hooks/useLineData";
import { useRecentTrips } from "@/hooks/useRecentTrips";
import {
  useSavedPlaces,
  type SavedPlace,
  type SavedPlaceKind,
} from "@/hooks/useSavedPlaces";
import { useTheme } from "@/hooks/useTheme";
import { useVehicles } from "@/hooks/useVehicles";
import {
  calculateVehicleEta,
  findClosestFavoriteBus,
  getApproachingVehiclesForStop,
  getUpcomingStopsForVehicle,
  matchVehicleToDirection,
} from "@/lib/eta";
import { classifyVehicle } from "@/lib/fleet";
import { resolveLineColor } from "@/lib/line-colors";
import { getUpcomingScheduledArrivals } from "@/lib/schedule";
import type {
  AggregatedStop,
  ClosestFavoriteBus,
  FavoriteStop,
  LineDetailData,
  LiveVehicle,
  NearbyResponse,
  RouteOption,
  RoutePlanResponse,
  TripPlace,
} from "@/lib/types";

const SUGGESTED_RIO_LINES = ["474", "483", "583", "35"];
const RIO_CENTER_FALLBACK = { lat: -22.9068, lng: -43.1729 };

function computeRouteBounds(
  option: RouteOption,
  origin: TripPlace,
  destination: TripPlace
): [[number, number], [number, number]] {
  let minLat = Math.min(origin.lat, destination.lat);
  let maxLat = Math.max(origin.lat, destination.lat);
  let minLng = Math.min(origin.lng, destination.lng);
  let maxLng = Math.max(origin.lng, destination.lng);

  for (const leg of option.legs) {
    if (leg.type === "walk") {
      minLat = Math.min(minLat, leg.fromLat, leg.toLat);
      maxLat = Math.max(maxLat, leg.fromLat, leg.toLat);
      minLng = Math.min(minLng, leg.fromLng, leg.toLng);
      maxLng = Math.max(maxLng, leg.fromLng, leg.toLng);
    } else {
      for (const [lat, lng] of leg.shape) {
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
      }
    }
  }

  return [
    [minLat, minLng],
    [maxLat, maxLng],
  ];
}

export default function HomePage() {
  const {
    favorites,
    isLoaded,
    isFavorite,
    toggleFavorite,
    addFavorites,
    removeFavorite,
  } = useFavorites();
  const {
    favoriteStops,
    getFavoriteStop,
    toggleFavoriteStop,
    updateFavoriteStopTag,
    removeFavoriteStop,
  } = useFavoriteStops();

  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const [searchedLine, setSearchedLine] = useState<string | null>(null);
  const [routeTrackedLines, setRouteTrackedLines] = useState<string[]>([]);
  const [directionFilter, setDirectionFilter] =
    useState<DirectionFilter>("all");
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(
    null
  );
  const [activeSheet, setActiveSheet] = useState<"none" | "stop" | "vehicle">(
    "none"
  );
  const [cameraCommand, setCameraCommand] = useState<MapCameraCommand | null>(
    null
  );
  const [nearbyData, setNearbyData] = useState<NearbyResponse | null>(null);
  const [nearbyContextLabel, setNearbyContextLabel] = useState(
    "Linhas perto de você"
  );
  const [showNearbyTray, setShowNearbyTray] = useState(false);
  const [editingPlaceKind, setEditingPlaceKind] =
    useState<SavedPlaceKind | null>(null);

  // Route planning state (Origin -> Destination step-by-step transit)
  const [tripOrigin, setTripOrigin] = useState<TripPlace | null>(null);
  const [tripDestination, setTripDestination] = useState<TripPlace | null>(
    null
  );
  const [routePlan, setRoutePlan] = useState<RoutePlanResponse | null>(null);
  const [selectedRouteOptionIndex, setSelectedRouteOptionIndex] = useState(0);
  const [isPlanningRoute, setIsPlanningRoute] = useState(false);
  const [routePlanError, setRoutePlanError] = useState<string | null>(null);

  const { places: savedPlaces, savePlace, clearPlace } = useSavedPlaces();
  const {
    preference: themePreference,
    isDark,
    toggleTheme,
  } = useTheme();

  // Visible lines = favorites U searchedLine U routeTrackedLines
  const visibleLines = useMemo(() => {
    const set = new Set<string>(favorites);
    if (searchedLine) set.add(searchedLine);
    for (const line of routeTrackedLines) set.add(line);
    return Array.from(set);
  }, [favorites, searchedLine, routeTrackedLines]);

  useEffect(() => {
    if (visibleLines.length === 0) {
      setDirectionFilter("all");
    }
  }, [visibleLines.length]);

  const {
    routesIndex,
    routeByLine,
    isLoadingIndex,
    indexError,
    lineDataMap,
  } = useLineData(visibleLines);

  const {
    vehicles,
    isLoading: isLoadingVehicles,
    error: vehiclesError,
    refresh: refreshVehicles,
  } = useVehicles(visibleLines);

  const {
    activeAlert,
    triggeredBanner,
    armAlert,
    cancelAlert,
    dismissBanner,
  } = useBusAlert(vehicles, lineDataMap);

  const {
    location: userLocation,
    isLocating,
    error: geoError,
    locate,
    clearError: clearGeoError,
  } = useGeolocation();

  const {
    activeDropOff,
    distanceMeters: dropOffDistanceMeters,
    gpsError: dropOffGpsError,
    triggeredDropOff,
    armDropOff,
    cancelDropOff,
    dismissDropOffBanner,
  } = useDropOffAlert(userLocation);

  const { recentTrips, recordTrip, removeRecentTrip } = useRecentTrips();

  const fetchNearbyForPosition = useCallback(
    async (
      lat: number,
      lng: number,
      openTray: boolean,
      label = "Linhas perto de você"
    ) => {
      try {
        const res = await fetch(
          `/api/nearby?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}&radius=500`
        );
        if (!res.ok) return;
        const data = (await res.json()) as NearbyResponse;
        setNearbyData(data);
        setNearbyContextLabel(label);
        if (openTray && data.nearbyLines.length > 0) {
          setShowNearbyTray(true);
        }
      } catch {
        // Non-blocking progressive discovery
      }
    },
    []
  );

  // Auto-discover nearby lines when location is acquired automatically
  useEffect(() => {
    if (!userLocation) return;
    fetchNearbyForPosition(
      userLocation.lat,
      userLocation.lng,
      visibleLines.length === 0 && !routePlan
    );
  }, [
    userLocation?.lat,
    userLocation?.lng,
    fetchNearbyForPosition,
    visibleLines.length,
    routePlan,
  ]);

  const rawVisibleLineDetails = useMemo(() => {
    const list: LineDetailData[] = [];
    for (const line of visibleLines) {
      const detail = lineDataMap[line];
      if (detail) list.push(detail);
    }
    return list;
  }, [visibleLines, lineDataMap]);

  // Direction labels for the compact direction switcher pill
  const directionLabels = useMemo<DirectionOptionLabels | null>(() => {
    if (rawVisibleLineDetails.length === 0) return null;
    if (rawVisibleLineDetails.length === 1) {
      const dirs = rawVisibleLineDetails[0].directions;
      if (dirs.length < 2) return null;
      const d0 = dirs.find((d) => d.directionId === "0");
      const d1 = dirs.find((d) => d.directionId === "1");
      return {
        dir0: d0?.headsign || "Ida",
        dir1: d1?.headsign || "Volta",
      };
    }
    const anyMulti = rawVisibleLineDetails.some((l) => l.directions.length > 1);
    if (!anyMulti) return null;
    return { dir0: "Ida", dir1: "Volta" };
  }, [rawVisibleLineDetails]);

  const visibleLineDetails = useMemo(() => {
    if (directionFilter === "all") return rawVisibleLineDetails;
    return rawVisibleLineDetails.map((detail) => {
      const filteredDirs = detail.directions.filter(
        (d) => d.directionId === directionFilter
      );
      return {
        ...detail,
        directions: filteredDirs.length > 0 ? filteredDirs : detail.directions,
      };
    });
  }, [rawVisibleLineDetails, directionFilter]);

  const displayedVehicles = useMemo(() => {
    if (directionFilter === "all") return vehicles;
    return vehicles.filter((v) => {
      if (v.directionId !== undefined && v.directionId !== null) {
        return String(v.directionId) === directionFilter;
      }
      const detail = lineDataMap[v.line];
      if (!detail) return true;
      const matched = matchVehicleToDirection(v, detail.directions);
      return !matched || matched.direction.directionId === directionFilter;
    });
  }, [vehicles, directionFilter, lineDataMap]);

  const lineColors = useMemo(() => {
    const colors: Record<string, string> = {};
    for (const entry of routesIndex) {
      colors[entry.line] = resolveLineColor(entry.color);
    }
    for (const detail of rawVisibleLineDetails) {
      colors[detail.line] = resolveLineColor(detail.color);
    }
    return colors;
  }, [routesIndex, rawVisibleLineDetails]);

  const aggregatedStops = useMemo(() => {
    const map = new Map<string, AggregatedStop>();
    for (const detail of visibleLineDetails) {
      for (const dir of detail.directions) {
        for (const stop of dir.stops) {
          const existing = map.get(stop.id);
          if (existing) {
            if (!existing.lines.includes(detail.line)) {
              existing.lines.push(detail.line);
            }
          } else {
            map.set(stop.id, {
              id: stop.id,
              code: stop.code,
              name: stop.name,
              lat: stop.lat,
              lng: stop.lng,
              lines: [detail.line],
            });
          }
        }
      }
    }
    return Array.from(map.values());
  }, [visibleLineDetails]);

  const selectedStop = useMemo(() => {
    const fromVisible = aggregatedStops.find((s) => s.id === selectedStopId);
    if (fromVisible) return fromVisible;
    if (selectedStopId) {
      const fav = getFavoriteStop(selectedStopId);
      if (fav) {
        return {
          id: fav.id,
          name: fav.name,
          lat: fav.lat,
          lng: fav.lng,
          lines: fav.lines,
        };
      }
    }
    return null;
  }, [aggregatedStops, selectedStopId, getFavoriteStop]);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === selectedVehicleId) ?? null,
    [vehicles, selectedVehicleId]
  );

  // Closest approaching bus among favorited lines (Requirement 5)
  const closestFavoriteBus = useMemo<ClosestFavoriteBus | null>(() => {
    if (favorites.length === 0) return null;
    const referencePoint = userLocation
      ? { lat: userLocation.lat, lng: userLocation.lng }
      : savedPlaces.home
        ? { lat: savedPlaces.home.lat, lng: savedPlaces.home.lng }
        : RIO_CENTER_FALLBACK;

    return findClosestFavoriteBus(
      favorites,
      lineDataMap,
      displayedVehicles,
      referencePoint,
      classifyVehicle
    );
  }, [
    favorites,
    lineDataMap,
    displayedVehicles,
    userLocation,
    savedPlaces.home,
  ]);

  const stopRealtimeArrivals = useMemo(() => {
    if (!selectedStop) return [];
    return getApproachingVehiclesForStop(
      selectedStop.id,
      lineDataMap,
      vehicles,
      classifyVehicle
    );
  }, [selectedStop, lineDataMap, vehicles]);

  const stopScheduledArrivals = useMemo(() => {
    if (!selectedStop) return [];
    const servingDetails = selectedStop.lines
      .map((line) => lineDataMap[line])
      .filter((d): d is LineDetailData => Boolean(d));
    return getUpcomingScheduledArrivals(selectedStop.id, servingDetails);
  }, [selectedStop, lineDataMap]);

  const selectedVehicleLineDetail = selectedVehicle
    ? lineDataMap[selectedVehicle.line]
    : undefined;

  const selectedVehicleFleetClass = useMemo(
    () => classifyVehicle(selectedVehicle?.ordem),
    [selectedVehicle?.ordem]
  );

  const selectedVehicleEta = useMemo(() => {
    if (!selectedVehicle) return null;
    return calculateVehicleEta(
      selectedVehicle,
      selectedVehicleLineDetail,
      selectedStopId,
      userLocation
    );
  }, [
    selectedVehicle,
    selectedVehicleLineDetail,
    selectedStopId,
    userLocation,
  ]);

  const selectedVehicleUpcomingStops = useMemo(() => {
    if (!selectedVehicle) return [];
    return getUpcomingStopsForVehicle(
      selectedVehicle,
      selectedVehicleLineDetail,
      selectedVehicleEta?.targetStop.id ?? selectedStopId,
      5
    );
  }, [
    selectedVehicle,
    selectedVehicleLineDetail,
    selectedVehicleEta?.targetStop.id,
    selectedStopId,
  ]);

  // Plan transit route from Origin to Destination (Requirements 1, 2, 3)
  const handlePlanRoute = useCallback(
    async (origin: TripPlace, destination: TripPlace) => {
      setTripOrigin(origin);
      setTripDestination(destination);
      setIsPlanningRoute(true);
      setRoutePlanError(null);
      setRoutePlan(null);
      setSelectedRouteOptionIndex(0);
      setRouteTrackedLines([]);
      setActiveSheet("none");
      setShowNearbyTray(false);
      setIsSearchExpanded(false);

      try {
        const params = new URLSearchParams({
          oLat: String(origin.lat),
          oLng: String(origin.lng),
          oLabel: origin.label,
          dLat: String(destination.lat),
          dLng: String(destination.lng),
          dLabel: destination.label,
        });
        const res = await fetch(`/api/route?${params.toString()}`);
        const data = (await res.json()) as RoutePlanResponse & {
          error?: string;
        };
        if (!res.ok) {
          throw new Error(
            data.error || "Não foi possível calcular o trajeto."
          );
        }
        setRoutePlan(data);
        setSelectedRouteOptionIndex(0);
        recordTrip(data.origin, data.destination, data.options[0]?.lines);
        if (data.options[0]) {
          setCameraCommand({
            type: "bounds",
            bounds: computeRouteBounds(
              data.options[0],
              data.origin,
              data.destination
            ),
            nonce: Date.now(),
          });
        }
      } catch (err) {
        setRoutePlanError(
          err instanceof Error
            ? err.message
            : "Falha ao calcular caminho de ônibus."
        );
      } finally {
        setIsPlanningRoute(false);
      }
    },
    [recordTrip]
  );

  const handleSelectRouteOption = useCallback(
    (index: number) => {
      setSelectedRouteOptionIndex(index);
      const opt = routePlan?.options[index];
      if (opt && routePlan) {
        setCameraCommand({
          type: "bounds",
          bounds: computeRouteBounds(
            opt,
            routePlan.origin,
            routePlan.destination
          ),
          nonce: Date.now(),
        });
      }
    },
    [routePlan]
  );

  const handleCloseRoutePlan = useCallback(() => {
    setRoutePlan(null);
    setRoutePlanError(null);
    setIsPlanningRoute(false);
    setRouteTrackedLines([]);
  }, []);

  const handleFocusLine = useCallback(
    (line: string) => {
      const detail = lineDataMap[line];
      if (!detail) return;
      let minLat = Infinity;
      let maxLat = -Infinity;
      let minLng = Infinity;
      let maxLng = -Infinity;
      let count = 0;

      for (const dir of detail.directions) {
        for (const [lat, lng] of dir.shape) {
          if (lat < minLat) minLat = lat;
          if (lat > maxLat) maxLat = lat;
          if (lng < minLng) minLng = lng;
          if (lng > maxLng) maxLng = lng;
          count++;
        }
        if (count === 0) {
          for (const s of dir.stops) {
            if (s.lat < minLat) minLat = s.lat;
            if (s.lat > maxLat) maxLat = s.lat;
            if (s.lng < minLng) minLng = s.lng;
            if (s.lng > maxLng) maxLng = s.lng;
            count++;
          }
        }
      }

      if (count > 0) {
        setCameraCommand({
          type: "bounds",
          bounds: [
            [minLat, minLng],
            [maxLat, maxLng],
          ],
          nonce: Date.now(),
        });
      }
    },
    [lineDataMap]
  );

  const handleSelectStop = useCallback((stop: AggregatedStop) => {
    setSelectedStopId(stop.id);
    setActiveSheet("stop");
    setShowNearbyTray(false);
    setIsSearchExpanded(false);
    setCameraCommand({
      type: "fly",
      lat: stop.lat,
      lng: stop.lng,
      zoom: 16,
      nonce: Date.now(),
    });
  }, []);

  const handleSelectFavoriteStop = useCallback(
    (stop: FavoriteStop) => {
      const missingLines = stop.lines.filter((l) => !visibleLines.includes(l));
      if (missingLines.length > 0) {
        addFavorites(missingLines);
      }
      setDirectionFilter("all");
      setSelectedStopId(stop.id);
      setActiveSheet("stop");
      setShowNearbyTray(false);
      setIsSearchExpanded(false);
      setCameraCommand({
        type: "fly",
        lat: stop.lat,
        lng: stop.lng,
        zoom: 16,
        nonce: Date.now(),
      });
    },
    [visibleLines, addFavorites]
  );

  const handleSelectVehicle = useCallback((vehicle: LiveVehicle) => {
    setSelectedVehicleId(vehicle.id);
    setActiveSheet("vehicle");
    setShowNearbyTray(false);
    setIsSearchExpanded(false);
    setCameraCommand({
      type: "fly",
      lat: vehicle.lat,
      lng: vehicle.lng,
      zoom: 15,
      nonce: Date.now(),
    });
  }, []);

  const handleSelectClosestFavorite = useCallback((bus: ClosestFavoriteBus) => {
    setSelectedStopId(bus.stopId);
    setSelectedVehicleId(bus.vehicle.id);
    setActiveSheet("vehicle");
    setShowNearbyTray(false);
    setIsSearchExpanded(false);
    setCameraCommand({
      type: "fly",
      lat: bus.vehicle.lat,
      lng: bus.vehicle.lng,
      zoom: 15.5,
      nonce: Date.now(),
    });
  }, []);

  const handleSelectSavedPlace = useCallback(
    (place: SavedPlace) => {
      setActiveSheet("none");
      setIsSearchExpanded(false);
      setCameraCommand({
        type: "fly",
        lat: place.lat,
        lng: place.lng,
        zoom: 16,
        nonce: Date.now(),
      });
      fetchNearbyForPosition(
        place.lat,
        place.lng,
        true,
        place.kind === "home"
          ? "Linhas perto de Casa"
          : "Linhas perto do Trabalho"
      );
    },
    [fetchNearbyForPosition]
  );

  const handleLocateMe = useCallback(() => {
    locate((pos) => {
      setActiveSheet("none");
      setCameraCommand({
        type: "fly",
        lat: pos.lat,
        lng: pos.lng,
        zoom: 15.5,
        nonce: Date.now(),
      });
      if (!routePlan) {
        fetchNearbyForPosition(pos.lat, pos.lng, true, "Linhas perto de você");
      }
    });
  }, [locate, fetchNearbyForPosition, routePlan]);

  const handleMapBackgroundClick = useCallback(() => {
    setActiveSheet("none");
    setSelectedVehicleId(null);
    setIsSearchExpanded(false);
  }, []);

  const quickSuggestions = useMemo(() => {
    if (routesIndex.length === 0) return [];
    const found = SUGGESTED_RIO_LINES.filter((l) => routeByLine.has(l));
    if (found.length > 0) return found;
    return routesIndex.slice(0, 4).map((r) => r.line);
  }, [routesIndex, routeByLine]);

  const routeSheetVisible = Boolean(
    routePlan || isPlanningRoute || routePlanError
  );

  const activeRouteOption =
    routePlan?.options[selectedRouteOptionIndex] ??
    routePlan?.options[0] ??
    null;

  const nearbyTrayVisible =
    showNearbyTray &&
    activeSheet === "none" &&
    !routeSheetVisible &&
    Boolean(nearbyData && nearbyData.nearbyLines.length > 0);

  const emptyStateVisible =
    isLoaded &&
    visibleLines.length === 0 &&
    !indexError &&
    !nearbyTrayVisible &&
    !routeSheetVisible;

  const closestBubbleVisible =
    Boolean(closestFavoriteBus) &&
    activeSheet === "none" &&
    !routeSheetVisible &&
    !nearbyTrayVisible &&
    !emptyStateVisible &&
    !isSearchExpanded;

  const floatingControlsMode:
    | "none"
    | "stop"
    | "vehicle"
    | "tray"
    | "route"
    | "bubble" =
    activeSheet !== "none"
      ? activeSheet
      : routeSheetVisible
        ? "route"
        : nearbyTrayVisible || emptyStateVisible
          ? "tray"
          : closestBubbleVisible
            ? "bubble"
            : "none";

  return (
    <main className="fixed inset-0 w-full overflow-hidden bg-[#F6F6F3] dark:bg-[#121A24]">
      {/* Fullscreen Interactive Leaflet + Always Aero Neutro Vector Map */}
      <BusMap
        visibleLineDetails={visibleLineDetails}
        aggregatedStops={aggregatedStops}
        vehicles={displayedVehicles}
        lineColors={lineColors}
        isDark={isDark}
        selectedStopId={selectedStopId}
        selectedVehicleId={
          activeSheet === "vehicle" ? selectedVehicleId : null
        }
        userLocation={userLocation}
        savedPlaces={savedPlaces}
        activeRouteOption={activeRouteOption}
        routeOrigin={routePlan?.origin ?? null}
        routeDestination={routePlan?.destination ?? null}
        cameraCommand={cameraCommand}
        onSelectStop={handleSelectStop}
        onSelectVehicle={handleSelectVehicle}
        onMapBackgroundClick={handleMapBackgroundClick}
      />

      {/* Collapsible Top Search (Magnifying Glass -> Origin/Destination + Full Address + Line Search) */}
      <LineSearchBar
        routesIndex={routesIndex}
        isLoadingIndex={isLoadingIndex}
        favorites={favorites}
        favoriteStops={favoriteStops}
        savedPlaces={savedPlaces}
        userLocation={userLocation}
        searchedLine={searchedLine}
        lineColors={lineColors}
        routeByLine={routeByLine}
        directionFilter={directionFilter}
        directionLabels={directionLabels}
        isExpanded={isSearchExpanded}
        initialOrigin={tripOrigin}
        initialDestination={tripDestination}
        recentTrips={recentTrips}
        onSelectRecentTrip={(trip) =>
          handlePlanRoute(trip.origin, trip.destination)
        }
        onRemoveRecentTrip={removeRecentTrip}
        onExpandedChange={setIsSearchExpanded}
        onPlanRoute={handlePlanRoute}
        onRequestGpsLocation={handleLocateMe}
        onChangeDirectionFilter={setDirectionFilter}
        onToggleFavorite={toggleFavorite}
        onRemoveFavorite={removeFavorite}
        onSelectSavedPlace={handleSelectSavedPlace}
        onEditSavedPlace={setEditingPlaceKind}
        onSelectFavoriteStop={handleSelectFavoriteStop}
        onRemoveFavoriteStop={removeFavoriteStop}
        onSelectSearchedLine={setSearchedLine}
        onFocusLine={handleFocusLine}
      />

      {/* Triggered Arrival or Disembark ("Estou dentro do ônibus") Banner */}
      {(triggeredDropOff || triggeredBanner) && (
        <div
          className="fixed inset-x-0 z-[1060] mx-auto w-full max-w-md px-3.5"
          style={{
            top: "calc(env(safe-area-inset-top, 0px) + 6.5rem)",
          }}
        >
          {triggeredDropOff ? (
            <div
              role="alert"
              className="flex items-center gap-3 rounded-2xl border border-indigo-200 bg-indigo-600 px-4 py-3 text-white shadow-xl shadow-indigo-950/30"
            >
              <BellRing
                aria-hidden="true"
                className="h-5 w-5 shrink-0 animate-bounce"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold">
                  Prepare-se para descer! ({triggeredDropOff.distanceMeters} m)
                </p>
                <p className="truncate text-[11px] text-indigo-100">
                  {triggeredDropOff.stopName}
                  {triggeredDropOff.line ? ` · ${triggeredDropOff.line}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={dismissDropOffBanner}
                aria-label="Fechar aviso de desembarque"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          ) : (
            triggeredBanner && (
              <div
                role="alert"
                className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-600 px-4 py-3 text-white shadow-xl shadow-emerald-950/25"
              >
                <BellRing
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 animate-bounce"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold">
                    Ônibus {triggeredBanner.line}{" "}
                    {triggeredBanner.etaMinutes <= 0
                      ? "chegando agora!"
                      : `a ${triggeredBanner.etaMinutes} min!`}
                  </p>
                  <p className="truncate text-[11px] text-emerald-100">
                    {triggeredBanner.stopName}
                    {triggeredBanner.ordem ? ` · ${triggeredBanner.ordem}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={dismissBanner}
                  aria-label="Fechar alerta de chegada"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>
            )
          )}
        </div>
      )}

      {/* Subtle Live Status, Armed Arrival Alert & Armed Drop-Off Pill */}
      {(visibleLines.length > 0 || activeDropOff) &&
        activeSheet === "none" &&
        !routeSheetVisible &&
        !nearbyTrayVisible && (
          <div
            className="fixed left-3.5 z-[1030] flex flex-col items-start gap-2 transition-[bottom] duration-200"
            style={{
              left: "max(0.875rem, env(safe-area-inset-left, 0px))",
              bottom: closestBubbleVisible
                ? "calc(5.6rem + env(safe-area-inset-bottom, 0px))"
                : "calc(1.75rem + env(safe-area-inset-bottom, 0px))",
            }}
          >
            {activeDropOff && (
              <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200/90 bg-indigo-50/95 py-1 pl-3 pr-1.5 text-xs font-semibold text-indigo-900 shadow-md backdrop-blur-xl dark:border-indigo-800/70 dark:bg-indigo-950/92 dark:text-indigo-200">
                <BellRing aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                <span className="max-w-[13rem] truncate">
                  A bordo ·{" "}
                  {dropOffDistanceMeters !== null
                    ? dropOffDistanceMeters < 1000
                      ? `${dropOffDistanceMeters} m`
                      : `${(dropOffDistanceMeters / 1000).toFixed(1).replace(".", ",")} km`
                    : "GPS"}{" "}
                  p/ {activeDropOff.stopName}
                </span>
                <button
                  type="button"
                  onClick={cancelDropOff}
                  aria-label="Cancelar aviso de desembarque"
                  className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-indigo-200/60 dark:hover:bg-indigo-900"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {activeAlert && (
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-200/90 bg-amber-50/94 py-1 pl-3 pr-1.5 text-xs font-semibold text-amber-900 shadow-md backdrop-blur-xl dark:border-amber-800/70 dark:bg-amber-950/90 dark:text-amber-200">
                <BellRing aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                <span className="max-w-[11rem] truncate">
                  Alerta: {activeAlert.line} · ≤ {activeAlert.thresholdMinutes}{" "}
                  min
                </span>
                <button
                  type="button"
                  onClick={cancelAlert}
                  aria-label="Cancelar alerta de aproximação"
                  className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-amber-200/60 dark:hover:bg-amber-900"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {visibleLines.length > 0 && !closestBubbleVisible && (
              <div className="pointer-events-none inline-flex items-center gap-2 rounded-full border border-white/95 bg-white/84 px-3.5 py-2 text-xs font-medium text-slate-600 shadow-[0_6px_20px_rgba(15,23,42,0.08)] backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/84 dark:text-slate-300 dark:shadow-[0_6px_20px_rgba(0,0,0,0.35)]">
                <Radio
                  aria-hidden="true"
                  className={`h-3.5 w-3.5 ${
                    isLoadingVehicles
                      ? "animate-pulse text-sky-500"
                      : "text-emerald-500"
                  }`}
                />
                <span>{displayedVehicles.length} ao vivo</span>
              </div>
            )}
          </div>
        )}

      {/* Bottom-Center Floating Bubble: Closest Approaching Favorite Bus (Requirement 5) */}
      {closestBubbleVisible && (
        <ClosestFavoriteBubble
          closestBus={closestFavoriteBus}
          onSelect={handleSelectClosestFavorite}
        />
      )}

      {/* Nearby Lines Discovery Tray */}
      {nearbyTrayVisible && nearbyData && (
        <NearbyLinesTray
          nearbyLines={nearbyData.nearbyLines}
          radiusMeters={nearbyData.radiusMeters}
          contextLabel={nearbyContextLabel}
          favorites={favorites}
          onToggleFavorite={toggleFavorite}
          onAddTopNearby={(lines) => {
            addFavorites(lines);
            setShowNearbyTray(false);
          }}
          onDismiss={() => setShowNearbyTray(false)}
        />
      )}

      {/* Clean Airy Welcome Card */}
      {emptyStateVisible && (
        <div
          className="fixed inset-x-0 bottom-0 z-[1030] mx-auto w-full max-w-md px-3.5"
          style={{
            paddingBottom: "max(1.25rem, env(safe-area-inset-bottom, 0px))",
          }}
        >
          <div className="rounded-[26px] border border-white/95 bg-white/94 p-4 shadow-[0_12px_36px_rgba(15,23,42,0.10)] backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/94 dark:shadow-[0_14px_40px_rgba(0,0,0,0.45)]">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <Bus aria-hidden="true" className="h-5 w-5" />
              </span>
              <div>
                <h1 className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                  Ônibus Rio
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Toque na lupa à direita para traçar um trajeto ou acompanhar uma
                  linha.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLocateMe}
              disabled={isLocating}
              className="mt-3.5 flex w-full items-center justify-center gap-2 rounded-2xl bg-sky-50 px-3.5 py-2.5 text-xs font-semibold text-sky-700 transition-colors hover:bg-sky-100/80 active:bg-sky-100 disabled:opacity-70 dark:bg-sky-950/70 dark:text-sky-300 dark:hover:bg-sky-900/60"
            >
              <Navigation aria-hidden="true" className="h-3.5 w-3.5" />
              <span>
                {isLocating
                  ? "Localizando no mapa..."
                  : "Usar minha localização"}
              </span>
            </button>

            {favoriteStops.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  Paradas:
                </span>
                {favoriteStops.slice(0, 3).map((stop) => (
                  <button
                    key={stop.id}
                    type="button"
                    onClick={() => handleSelectFavoriteStop(stop)}
                    className="inline-flex min-h-[34px] items-center rounded-full border border-blue-200/80 bg-blue-50/80 px-3 py-1 text-xs font-semibold text-blue-800 dark:border-blue-800/70 dark:bg-blue-950/70 dark:text-blue-200"
                  >
                    {stop.tag !== "outro"
                      ? FAVORITE_STOP_TAG_LABELS[stop.tag]
                      : stop.name}
                  </button>
                ))}
              </div>
            )}

            {quickSuggestions.length > 0 && (
              <div className="no-scrollbar mt-3 flex flex-nowrap items-center gap-1.5 overflow-x-auto">
                <span className="shrink-0 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  Sugestões:
                </span>
                {quickSuggestions.map((line) => {
                  const isBrt = routeByLine.get(line)?.mode === "brt";
                  return (
                    <button
                      key={line}
                      type="button"
                      onClick={() => toggleFavorite(line)}
                      className="inline-flex min-h-[34px] shrink-0 items-center rounded-full border border-slate-200/80 bg-white px-3 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      + {isBrt ? `BRT ${line}` : line}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Non-blocking Error Pill */}
      {(geoError || dropOffGpsError || indexError || vehiclesError) &&
        !triggeredBanner &&
        !triggeredDropOff && (
        <div
          className="fixed inset-x-0 z-[1045] mx-auto w-full max-w-md px-3.5"
          style={{
            top: "calc(env(safe-area-inset-top, 0px) + 6.5rem)",
          }}
        >
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-2xl border border-rose-100 bg-white/96 px-4 py-2.5 text-xs font-medium text-rose-700 shadow-[0_8px_24px_rgba(15,23,42,0.10)] backdrop-blur-xl dark:border-rose-900/60 dark:bg-slate-900/96 dark:text-rose-300"
          >
            <AlertCircle
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-rose-500"
            />
            <span className="flex-1">
              {geoError || dropOffGpsError || indexError || vehiclesError}
            </span>
            {geoError && (
              <button
                type="button"
                onClick={clearGeoError}
                className="min-h-0 px-2 py-1 font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              >
                OK
              </button>
            )}
          </div>
        </div>
      )}

      {/* Unified Apple-Maps Liquid Glass Floating Controls (Search + Theme + Locate) */}
      <FloatingMapControls
        isDark={isDark}
        themePreference={themePreference}
        onToggleTheme={toggleTheme}
        isSearchExpanded={isSearchExpanded}
        hasActiveRoute={Boolean(activeRouteOption)}
        onToggleSearch={() => setIsSearchExpanded((prev) => !prev)}
        isLocating={isLocating}
        hasLocation={Boolean(userLocation)}
        sheetMode={floatingControlsMode}
        onLocate={handleLocateMe}
      />

      {/* Step-by-Step Planned Route Sheet (Bus + BRT + MetrôRio + SuperVia + Drop-off Alarm) */}
      <RoutePlanSheet
        plan={routePlan}
        selectedOptionIndex={selectedRouteOptionIndex}
        isLoading={isPlanningRoute}
        error={routePlanError}
        activeDropOff={activeDropOff}
        dropOffDistanceMeters={dropOffDistanceMeters}
        onArmDropOff={armDropOff}
        onCancelDropOff={cancelDropOff}
        onSelectOption={handleSelectRouteOption}
        onTrackRouteLines={(lines) => {
          setRouteTrackedLines(lines);
          if (activeRouteOption && routePlan) {
            setCameraCommand({
              type: "bounds",
              bounds: computeRouteBounds(
                activeRouteOption,
                routePlan.origin,
                routePlan.destination
              ),
              nonce: Date.now(),
            });
          }
        }}
        onEditTrip={() => setIsSearchExpanded(true)}
        onClose={handleCloseRoutePlan}
      />

      {/* Breathable Stop Bottom Sheet with Favorite Stop, Arrival & Drop-Off Alerts */}
      <StopBottomSheet
        stop={activeSheet === "stop" ? selectedStop : null}
        lineColors={lineColors}
        favoriteStopEntry={selectedStop ? getFavoriteStop(selectedStop.id) : null}
        activeAlert={activeAlert}
        activeDropOff={activeDropOff}
        dropOffDistanceMeters={dropOffDistanceMeters}
        realtimeArrivals={stopRealtimeArrivals}
        scheduledArrivals={stopScheduledArrivals}
        isRefreshing={isLoadingVehicles}
        onRefresh={refreshVehicles}
        onToggleFavoriteStop={toggleFavoriteStop}
        onUpdateFavoriteStopTag={updateFavoriteStopTag}
        onArmAlert={armAlert}
        onCancelAlert={cancelAlert}
        onArmDropOff={armDropOff}
        onCancelDropOff={cancelDropOff}
        onSelectVehicle={handleSelectVehicle}
        onClose={() => setActiveSheet("none")}
      />

      {/* Airy Vehicle Detail Sheet with Upcoming Stops Timeline & Alert */}
      <VehicleDetailCard
        vehicle={activeSheet === "vehicle" ? selectedVehicle : null}
        lineDetail={selectedVehicleLineDetail}
        isFavorite={selectedVehicle ? isFavorite(selectedVehicle.line) : false}
        fleetClass={selectedVehicleFleetClass}
        etaInfo={selectedVehicleEta}
        upcomingStops={selectedVehicleUpcomingStops}
        activeAlert={activeAlert}
        onArmAlert={armAlert}
        onCancelAlert={cancelAlert}
        onToggleFavorite={toggleFavorite}
        onSelectTargetStop={(stopId) => {
          const stop = aggregatedStops.find((s) => s.id === stopId);
          if (stop) {
            handleSelectStop(stop);
          }
        }}
        onClose={() => {
          setActiveSheet("none");
          setSelectedVehicleId(null);
        }}
      />

      {/* Casa & Trabalho Full Address Picker Modal (Requirement 7) */}
      <SavedPlaceModal
        kind={editingPlaceKind}
        currentPlace={
          editingPlaceKind ? savedPlaces[editingPlaceKind] : null
        }
        onSave={(kind, place) => {
          savePlace(kind, place);
          handleSelectSavedPlace({ ...place, kind });
        }}
        onClear={clearPlace}
        onClose={() => setEditingPlaceKind(null)}
      />
    </main>
  );
}
