export type FleetClass =
  | "Micro-ônibus"
  | "Midiônibus"
  | "Convencional"
  | "Não identificado";

export type RouteMode = "sppo" | "brt" | "metro" | "train";

export type VehicleTrafficStatus = "flowing" | "slow" | "stopped";

export type ServiceBucket = "weekday" | "saturday" | "sunday";

export interface RouteIndexEntry {
  line: string;
  slug: string;
  longName: string;
  routeIds: string[];
  color: string;
  mode?: RouteMode;
  stopCount: number;
}

export interface GtfsStop {
  id: string;
  code?: string;
  name: string;
  lat: number;
  lng: number;
  seq: number;
  distKm: number;
}

export interface LineDirectionData {
  directionId: string;
  headsign: string;
  shape: [number, number][];
  stops: GtfsStop[];
  totalDistKm: number;
}

export interface StopScheduleBuckets {
  weekday?: number[];
  saturday?: number[];
  sunday?: number[];
}

export interface LineDetailData {
  line: string;
  slug: string;
  longName: string;
  routeIds: string[];
  color: string;
  mode?: RouteMode;
  directions: LineDirectionData[];
  /** Map stopId -> schedule buckets (sorted minutes since midnight) */
  schedules: Record<string, StopScheduleBuckets>;
}

export interface LiveVehicle {
  id: string;
  ordem: string;
  line: string;
  routeId: string;
  mode?: RouteMode;
  tripId?: string;
  directionId?: number;
  lat: number;
  lng: number;
  bearing?: number;
  /** Speed directly in km/h from Rio SMTR GTFS-RT */
  speedKmh: number;
  /** Unix epoch in seconds */
  timestamp: number;
  /** Client-computed traffic congestion status from consecutive live polls */
  trafficStatus?: VehicleTrafficStatus;
  /** Approx seconds vehicle has remained nearly stationary */
  stoppedSeconds?: number;
}

export interface VehiclesApiResponse {
  vehicles: LiveVehicle[];
  fetchedAt: number;
  cacheHit: boolean;
  cacheTtlSeconds: number;
  totalFeedVehicles: number;
  filteredCount: number;
}

export interface AggregatedStop {
  id: string;
  code?: string;
  name: string;
  lat: number;
  lng: number;
  lines: string[];
}

export interface StopArrivalPrediction {
  kind: "realtime" | "scheduled";
  line: string;
  color: string;
  headsign?: string;
  etaMinutes: number;
  /** Formatted HH:MM for scheduled departures */
  scheduledTime?: string;
  distanceKm?: number;
  vehicle?: LiveVehicle;
  fleetClass?: FleetClass;
  usedFallbackSpeed?: boolean;
  trafficStatus?: VehicleTrafficStatus;
}

export interface VehicleEtaInfo {
  targetStop: GtfsStop;
  targetReason: "selected-stop" | "nearest-user-stop" | "next-route-stop";
  distanceKm: number;
  etaMinutes: number;
  effectiveSpeedKmh: number;
  usedFallbackSpeed: boolean;
}

export interface UpcomingStopEta {
  stop: GtfsStop;
  distanceKm: number;
  etaMinutes: number;
  estimatedClock: string;
  isTarget: boolean;
}

export type MapStyleId =
  | "aero-neutral"
  | "esri-topo"
  | "esri-satellite"
  | "carto-positron";

export interface NearbyLineEntry {
  line: string;
  longName: string;
  color: string;
  nearestStopId: string;
  nearestStopName: string;
  distanceMeters: number;
}

export interface NearbyStopEntry {
  id: string;
  name: string;
  lat: number;
  lng: number;
  distanceMeters: number;
  lines: string[];
}

export interface NearbyResponse {
  lat: number;
  lng: number;
  radiusMeters: number;
  nearbyStops: NearbyStopEntry[];
  nearbyLines: NearbyLineEntry[];
}

export type FavoriteStopTag = "casa" | "trabalho" | "faculdade" | "outro";

export interface FavoriteStop {
  id: string;
  name: string;
  lat: number;
  lng: number;
  lines: string[];
  tag: FavoriteStopTag;
  customLabel?: string;
}

export interface BusArrivalAlert {
  id: string;
  line: string;
  vehicleId?: string;
  ordem?: string;
  stopId: string;
  stopName: string;
  thresholdMinutes: number;
  createdAt: number;
}

export interface GeocodeSuggestion {
  id: string;
  title: string;
  subtitle: string;
  fullAddress: string;
  lat: number;
  lng: number;
}

export interface TripPlace {
  label: string;
  lat: number;
  lng: number;
  source?: "gps" | "home" | "work" | "address";
}

export interface RouteWalkLeg {
  type: "walk";
  fromName: string;
  toName: string;
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
  distanceMeters: number;
  durationMinutes: number;
}

export interface RouteTransitLeg {
  type: "transit";
  line: string;
  slug: string;
  mode: RouteMode;
  color: string;
  headsign: string;
  boardStopId: string;
  boardStopName: string;
  boardLat: number;
  boardLng: number;
  alightStopId: string;
  alightStopName: string;
  alightLat: number;
  alightLng: number;
  stopCount: number;
  distanceKm: number;
  durationMinutes: number;
  shape: [number, number][];
  liveNextBusMinutes?: number | null;
  liveVehicleOrdem?: string;
}

export type RouteLeg = RouteWalkLeg | RouteTransitLeg;

export interface RouteOption {
  id: string;
  totalMinutes: number;
  totalWalkMeters: number;
  transfers: number;
  lines: string[];
  legs: RouteLeg[];
}

export interface RoutePlanResponse {
  origin: TripPlace;
  destination: TripPlace;
  options: RouteOption[];
  computedAt: number;
}

export interface ClosestFavoriteBus {
  line: string;
  color: string;
  mode?: RouteMode;
  headsign: string;
  etaMinutes: number;
  distanceKm: number;
  stopId: string;
  stopName: string;
  vehicle: LiveVehicle;
  fleetClass: FleetClass;
  trafficStatus?: VehicleTrafficStatus;
}

export interface DropOffAlert {
  id: string;
  stopName: string;
  lat: number;
  lng: number;
  line?: string;
  thresholdMeters: number;
  createdAt: number;
}

export interface RecentTripEntry {
  id: string;
  origin: TripPlace;
  destination: TripPlace;
  linesSummary?: string[];
  searchedAt: number;
}
