"use client";

import dynamic from "next/dynamic";
import type { MapCameraCommand } from "./LeafletMapCanvas";
import type {
  AggregatedStop,
  LineDetailData,
  LiveVehicle,
  RouteOption,
  TripPlace,
} from "@/lib/types";
import type { UserLocation } from "@/hooks/useGeolocation";
import type { SavedPlacesState } from "@/hooks/useSavedPlaces";

const LeafletMapCanvas = dynamic(() => import("./LeafletMapCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#f6f6f3] text-sm font-medium text-slate-500 dark:bg-[#121a24] dark:text-slate-400">
      Carregando mapa do Rio de Janeiro...
    </div>
  ),
});

interface BusMapProps {
  visibleLineDetails: LineDetailData[];
  aggregatedStops: AggregatedStop[];
  vehicles: LiveVehicle[];
  lineColors: Record<string, string>;
  isDark: boolean;
  selectedStopId: string | null;
  selectedVehicleId: string | null;
  userLocation: UserLocation | null;
  savedPlaces: SavedPlacesState;
  activeRouteOption: RouteOption | null;
  routeOrigin: TripPlace | null;
  routeDestination: TripPlace | null;
  cameraCommand: MapCameraCommand | null;
  onSelectStop: (stop: AggregatedStop) => void;
  onSelectVehicle: (vehicle: LiveVehicle) => void;
  onMapBackgroundClick: () => void;
}

export function BusMap(props: BusMapProps) {
  return <LeafletMapCanvas {...props} />;
}

export type { MapCameraCommand };
