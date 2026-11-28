"use client";

import "leaflet/dist/leaflet.css";
import "maplibre-gl/dist/maplibre-gl.css";
import L from "leaflet";
import { setWorkerUrl } from "maplibre-gl";
import maplibreGL from "@maplibre/maplibre-gl-leaflet";
import { useEffect, useRef } from "react";
import { resolveLineColor } from "@/lib/line-colors";
import type {
  AggregatedStop,
  LineDetailData,
  LiveVehicle,
  MapStyleId,
} from "@/lib/types";
import type { UserLocation } from "@/hooks/useGeolocation";
import type { SavedPlacesState } from "@/hooks/useSavedPlaces";

const RIO_CENTER: [number, number] = [-22.9068, -43.1729];
const RIO_DEFAULT_ZOOM = 13.5;

export interface MapCameraCommand {
  type: "fly" | "bounds";
  lat?: number;
  lng?: number;
  zoom?: number;
  bounds?: [[number, number], [number, number]];
  nonce: number;
}

interface LeafletMapCanvasProps {
  visibleLineDetails: LineDetailData[];
  aggregatedStops: AggregatedStop[];
  vehicles: LiveVehicle[];
  lineColors: Record<string, string>;
  mapStyle: MapStyleId;
  isDark: boolean;
  selectedStopId: string | null;
  selectedVehicleId: string | null;
  userLocation: UserLocation | null;
  savedPlaces: SavedPlacesState;
  cameraCommand: MapCameraCommand | null;
  onSelectStop: (stop: AggregatedStop) => void;
  onSelectVehicle: (vehicle: LiveVehicle) => void;
  onMapBackgroundClick: () => void;
}

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") || canvas.getContext("webgl"))
    );
  } catch {
    return false;
  }
}

function createBaseLayer(style: MapStyleId, isDark: boolean): L.Layer {
  const cartoApiKey = process.env.NEXT_PUBLIC_CARTO_API_KEY?.trim();

  if (style === "carto-positron" && cartoApiKey) {
    const variant = isDark ? "dark_all" : "light_all";
    return L.tileLayer(
      `https://{s}.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(cartoApiKey)}`,
      {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OSM</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a>',
        subdomains: "abcd",
        maxZoom: 20,
      }
    );
  }

  if (style === "esri-topo") {
    return L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
      {
        attribution:
          'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noreferrer">Esri</a>',
        maxZoom: 19,
      }
    );
  }

  if (style === "esri-satellite") {
    return L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        attribution:
          'Imagery &copy; <a href="https://www.esri.com/" target="_blank" rel="noreferrer">Esri</a>',
        maxZoom: 19,
      }
    );
  }

  // Default: Aero Neutral vector map (light or night mode, buildings hidden below z=16.5)
  if (supportsWebGL()) {
    setWorkerUrl("/api/map-worker");
    return maplibreGL({
      style: `/api/map-style?theme=${isDark ? "dark" : "light"}`,
      interactive: false,
      attributionControl: false,
    });
  }

  // Non-WebGL graceful fallback: Esri Dark Gray or Light Gray
  const baseCanvas = isDark
    ? "World_Dark_Gray_Base"
    : "World_Light_Gray_Base";
  const refCanvas = isDark
    ? "World_Dark_Gray_Reference"
    : "World_Light_Gray_Reference";

  return L.layerGroup([
    L.tileLayer(
      `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${baseCanvas}/MapServer/tile/{z}/{y}/{x}`,
      {
        attribution:
          'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noreferrer">Esri</a>',
        maxZoom: 16,
      }
    ),
    L.tileLayer(
      `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${refCanvas}/MapServer/tile/{z}/{y}/{x}`,
      {
        maxZoom: 16,
      }
    ),
  ]);
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function createBusDivIcon(
  line: string,
  color: string,
  bearing: number | undefined,
  isSelected: boolean,
  isDark: boolean
): L.DivIcon {
  const safeLine = escapeHtml(line);
  const rotation =
    bearing !== undefined && Number.isFinite(bearing)
      ? Math.round(bearing)
      : null;

  const pillBg = isDark ? "#0F172A" : "#ffffff";
  const pillText = isDark ? "#F8FAFC" : "#0f172a";

  const ring = isSelected
    ? `border: 2.5px solid ${color}; box-shadow: 0 0 0 3px ${color}44, 0 8px 20px rgba(0,0,0,0.34); transform: scale(1.08);`
    : `border: 2px solid ${color}; box-shadow: 0 3px 12px rgba(0,0,0,${isDark ? "0.42" : "0.16"});`;

  const arrowHtml =
    rotation !== null
      ? `<span style="
          position:absolute;
          top:-6px;
          left:50%;
          width:0;
          height:0;
          margin-left:-4.5px;
          border-left:4.5px solid transparent;
          border-right:4.5px solid transparent;
          border-bottom:7px solid ${color};
          transform-origin:4.5px 25px;
          transform:rotate(${rotation}deg);
          filter:drop-shadow(0 1px 1px rgba(${isDark ? "15,23,42" : "255,255,255"},0.9));
        "></span>`
      : "";

  // Bus body painted in the exact consortium & route color so bus color === route color
  const busSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" style="flex-shrink:0;">
    <rect x="3.5" y="3" width="17" height="15" rx="3.5" fill="${color}"/>
    <rect x="6" y="5.5" width="12" height="5.5" rx="1.4" fill="#ffffff" fill-opacity="0.92"/>
    <circle cx="7.8" cy="14.5" r="1.25" fill="#ffffff"/>
    <circle cx="16.2" cy="14.5" r="1.25" fill="#ffffff"/>
    <path d="M6.8 18v2.2M17.2 18v2.2" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`;

  const html = `
    <div style="position:relative;width:66px;height:46px;display:flex;align-items:center;justify-content:center;">
      ${arrowHtml}
      <div style="
        background:${pillBg};
        color:${pillText};
        display:inline-flex;
        align-items:center;
        gap:4px;
        font-weight:700;
        font-size:11px;
        line-height:1;
        padding:3.5px 7px 3.5px 5px;
        border-radius:9999px;
        white-space:nowrap;
        letter-spacing:-0.01em;
        ${ring}
      ">${busSvg}<span>${safeLine}</span></div>
    </div>
  `;

  return L.divIcon({
    className: "rio-bus-marker",
    html,
    iconSize: [66, 46],
    iconAnchor: [33, 23],
  });
}

function createStopDivIcon(isSelected: boolean): L.DivIcon {
  const w = isSelected ? 24 : 18;
  const h = isSelected ? 28 : 22;
  const signSize = isSelected ? 22 : 17;
  const blue = isSelected ? "#1D4ED8" : "#2563EB";
  const halo = isSelected
    ? "box-shadow: 0 0 0 2px #ffffff, 0 0 0 6px rgba(37,99,235,0.22), 0 4px 10px rgba(15,23,42,0.2);"
    : "box-shadow: 0 0 0 1.5px #ffffff, 0 2px 6px rgba(15,23,42,0.18);";

  // Clean, simple blue bus-stop road sign with crisp white bus silhouette
  const busGlyph = `<svg width="${isSelected ? 13 : 10}" height="${isSelected ? 13 : 10}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="4" y="3.5" width="16" height="14.5" rx="3" fill="#ffffff"/>
    <rect x="6.5" y="6" width="11" height="5" rx="1.2" fill="${blue}"/>
    <circle cx="8" cy="14.5" r="1.2" fill="${blue}"/>
    <circle cx="16" cy="14.5" r="1.2" fill="${blue}"/>
    <path d="M7 18v2M17 18v2" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`;

  return L.divIcon({
    className: "rio-stop-marker",
    html: `<div style="display:flex;flex-direction:column;align-items:center;">
      <div style="width:${signSize}px;height:${signSize}px;border-radius:5px;background:${blue};display:flex;align-items:center;justify-content:center;${halo}">${busGlyph}</div>
      <span style="width:2px;height:${isSelected ? 5 : 4}px;background:#64748B;border-radius:0 0 2px 2px;"></span>
    </div>`,
    iconSize: [w, h],
    iconAnchor: [w / 2, h],
  });
}

function createUserLocationIcon(): L.DivIcon {
  return L.divIcon({
    className: "",
    html: `
      <div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
        <span class="rio-user-pulse" style="position:absolute;width:24px;height:24px;border-radius:9999px;background:rgba(10,132,255,0.35);"></span>
        <span style="position:relative;width:15px;height:15px;border-radius:9999px;background:#0A84FF;border:3px solid #ffffff;box-shadow:0 2px 8px rgba(10,132,255,0.45);"></span>
      </div>
    `,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

function createSavedPlaceIcon(kind: "home" | "work"): L.DivIcon {
  const glyph =
    kind === "home"
      ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/></svg>`
      : `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`;
  const bg = kind === "home" ? "#0f172a" : "#334155";
  return L.divIcon({
    className: "rio-place-marker",
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:${bg};display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 2.5px #ffffff, 0 4px 12px rgba(15,23,42,0.28);">${glyph}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

export default function LeafletMapCanvas({
  visibleLineDetails,
  aggregatedStops,
  vehicles,
  lineColors,
  mapStyle,
  isDark,
  selectedStopId,
  selectedVehicleId,
  userLocation,
  savedPlaces,
  cameraCommand,
  onSelectStop,
  onSelectVehicle,
  onMapBackgroundClick,
}: LeafletMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.Layer | null>(null);
  const shapesLayerRef = useRef<L.LayerGroup | null>(null);
  const stopsLayerRef = useRef<L.LayerGroup | null>(null);
  const placesLayerRef = useRef<L.LayerGroup | null>(null);
  const vehiclesLayerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const vehicleMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const vectorAttrAddedRef = useRef(false);

  const callbacksRef = useRef({
    onSelectStop,
    onSelectVehicle,
    onMapBackgroundClick,
  });
  callbacksRef.current = {
    onSelectStop,
    onSelectVehicle,
    onMapBackgroundClick,
  };

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: RIO_CENTER,
      zoom: RIO_DEFAULT_ZOOM,
      zoomSnap: 0.25,
      zoomControl: false,
      attributionControl: true,
      preferCanvas: true,
    });

    const initialLayer = createBaseLayer(mapStyle, isDark);
    initialLayer.addTo(map);
    baseLayerRef.current = initialLayer;

    if (mapStyle === "aero-neutral" && supportsWebGL()) {
      map.attributionControl?.addAttribution(
        '<a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OSM</a>'
      );
      vectorAttrAddedRef.current = true;
    }

    shapesLayerRef.current = L.layerGroup().addTo(map);
    stopsLayerRef.current = L.layerGroup().addTo(map);
    placesLayerRef.current = L.layerGroup().addTo(map);
    userLayerRef.current = L.layerGroup().addTo(map);
    vehiclesLayerRef.current = L.layerGroup().addTo(map);

    map.on("click", () => {
      callbacksRef.current.onMapBackgroundClick();
    });

    mapRef.current = map;

    const handleResize = () => {
      map.invalidateSize();
    };
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      vehicleMarkersRef.current.clear();
      baseLayerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Swap base map layer cleanly when style changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
    }

    const vectorAttr =
      '<a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OSM</a>';

    if (vectorAttrAddedRef.current) {
      map.attributionControl?.removeAttribution(vectorAttr);
      vectorAttrAddedRef.current = false;
    }

    const nextLayer = createBaseLayer(mapStyle, isDark);
    nextLayer.addTo(map);
    if ("bringToBack" in nextLayer && typeof nextLayer.bringToBack === "function") {
      nextLayer.bringToBack();
    }
    baseLayerRef.current = nextLayer;

    if (mapStyle === "aero-neutral" && supportsWebGL()) {
      map.attributionControl?.addAttribution(vectorAttr);
      vectorAttrAddedRef.current = true;
    }
  }, [mapStyle, isDark]);

  // Handle camera commands (flyTo / fitBounds)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !cameraCommand) return;

    if (
      cameraCommand.type === "fly" &&
      cameraCommand.lat !== undefined &&
      cameraCommand.lng !== undefined
    ) {
      map.flyTo(
        [cameraCommand.lat, cameraCommand.lng],
        cameraCommand.zoom ?? 15,
        {
          duration: 0.65,
        }
      );
    } else if (cameraCommand.type === "bounds" && cameraCommand.bounds) {
      map.fitBounds(cameraCommand.bounds, {
        paddingTopLeft: [28, 132],
        paddingBottomRight: [28, 104],
        maxZoom: 15,
        animate: true,
      });
    }
  }, [cameraCommand]);

  // Render route polylines in the exact same consortium color as the bus illustrations
  useEffect(() => {
    const layer = shapesLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const lineDetail of visibleLineDetails) {
      const color = resolveLineColor(
        lineColors[lineDetail.line] ?? lineDetail.color
      );
      for (const dir of lineDetail.directions) {
        if (dir.shape.length < 2) continue;

        // Clean outer casing adapted to light/dark map background
        L.polyline(dir.shape, {
          color: isDark ? "#0f172a" : "#ffffff",
          weight: 7,
          opacity: isDark ? 0.85 : 0.92,
          interactive: false,
          lineCap: "round",
          lineJoin: "round",
        }).addTo(layer);

        L.polyline(dir.shape, {
          color,
          weight: 4,
          opacity: 0.96,
          interactive: false,
          lineCap: "round",
          lineJoin: "round",
        }).addTo(layer);
      }
    }
  }, [visibleLineDetails, lineColors, isDark]);

  // Render simple blue bus-stop sign pins on the map
  useEffect(() => {
    const layer = stopsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const stop of aggregatedStops) {
      const isSelected = stop.id === selectedStopId;

      const marker = L.marker([stop.lat, stop.lng], {
        icon: createStopDivIcon(isSelected),
        zIndexOffset: isSelected ? 600 : 120,
      });

      marker.on("click", (e) => {
        L.DomEvent.stopPropagation(e);
        callbacksRef.current.onSelectStop(stop);
      });

      marker.addTo(layer);
    }
  }, [aggregatedStops, selectedStopId]);

  // Render & smoothly update active vehicle markers
  useEffect(() => {
    const layer = vehiclesLayerRef.current;
    if (!layer) return;

    const existingMap = vehicleMarkersRef.current;
    const activeIds = new Set<string>();

    for (const vehicle of vehicles) {
      activeIds.add(vehicle.id);
      const color = resolveLineColor(lineColors[vehicle.line], vehicle.ordem);
      const isSelected = vehicle.id === selectedVehicleId;
      const icon = createBusDivIcon(
        vehicle.line,
        color,
        vehicle.bearing,
        isSelected,
        isDark
      );

      const existing = existingMap.get(vehicle.id);
      if (existing) {
        existing.setLatLng([vehicle.lat, vehicle.lng]);
        existing.setIcon(icon);
        existing.setZIndexOffset(isSelected ? 900 : 400);
        existing.off("click");
        existing.on("click", (e) => {
          L.DomEvent.stopPropagation(e);
          callbacksRef.current.onSelectVehicle(vehicle);
        });
      } else {
        const marker = L.marker([vehicle.lat, vehicle.lng], {
          icon,
          zIndexOffset: isSelected ? 900 : 400,
        });
        marker.on("click", (e) => {
          L.DomEvent.stopPropagation(e);
          callbacksRef.current.onSelectVehicle(vehicle);
        });
        marker.addTo(layer);
        existingMap.set(vehicle.id, marker);
      }
    }

    for (const [id, marker] of existingMap.entries()) {
      if (!activeIds.has(id)) {
        layer.removeLayer(marker);
        existingMap.delete(id);
      }
    }
  }, [vehicles, lineColors, selectedVehicleId, isDark]);

  // Render Apple-Maps-like blue location dot + accuracy halo
  useEffect(() => {
    const layer = userLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (!userLocation) return;

    if (userLocation.accuracy > 0 && userLocation.accuracy < 1500) {
      L.circle([userLocation.lat, userLocation.lng], {
        radius: userLocation.accuracy,
        color: "#0A84FF",
        weight: 1,
        opacity: 0.35,
        fillColor: "#0A84FF",
        fillOpacity: 0.12,
        interactive: false,
      }).addTo(layer);
    }

    L.marker([userLocation.lat, userLocation.lng], {
      icon: createUserLocationIcon(),
      interactive: false,
      zIndexOffset: 650,
    }).addTo(layer);
  }, [userLocation]);

  // Render saved Home & Work address pins on the map
  useEffect(() => {
    const layer = placesLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (savedPlaces.home) {
      L.marker([savedPlaces.home.lat, savedPlaces.home.lng], {
        icon: createSavedPlaceIcon("home"),
        interactive: false,
        zIndexOffset: 550,
      }).addTo(layer);
    }
    if (savedPlaces.work) {
      L.marker([savedPlaces.work.lat, savedPlaces.work.lng], {
        icon: createSavedPlaceIcon("work"),
        interactive: false,
        zIndexOffset: 550,
      }).addTo(layer);
    }
  }, [savedPlaces]);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="Mapa interativo de ônibus do Rio de Janeiro"
      className="h-full w-full"
    />
  );
}
