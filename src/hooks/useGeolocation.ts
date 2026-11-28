"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface UserLocation {
  lat: number;
  lng: number;
  accuracy: number;
  updatedAt: number;
}

export function useGeolocation() {
  const [location, setLocation] = useState<UserLocation | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [isTracking, setIsTracking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const stopWatching = useCallback(() => {
    if (
      watchIdRef.current !== null &&
      typeof window !== "undefined" &&
      "geolocation" in navigator
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
      setIsTracking(false);
    }
  }, []);

  const startWatching = useCallback(() => {
    if (
      typeof window === "undefined" ||
      !("geolocation" in navigator) ||
      watchIdRef.current !== null
    ) {
      return;
    }

    setIsTracking(true);
    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        setLocation({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
          updatedAt: Date.now(),
        });
        setError(null);
      },
      () => {
        // Keep last known position if a transient watch error happens
      },
      {
        enableHighAccuracy: true,
        timeout: 15_000,
        maximumAge: 10_000,
      }
    );
  }, []);

  const locate = useCallback(
    (onSuccess?: (pos: UserLocation) => void) => {
      if (typeof window === "undefined" || !("geolocation" in navigator)) {
        setError("Geolocalização não suportada neste navegador.");
        return;
      }

      setIsLocating(true);
      setError(null);

      navigator.geolocation.getCurrentPosition(
        (position) => {
          const next: UserLocation = {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            accuracy: position.coords.accuracy,
            updatedAt: Date.now(),
          };
          setLocation(next);
          setIsLocating(false);
          setError(null);
          startWatching();
          onSuccess?.(next);
        },
        (geoError) => {
          setIsLocating(false);
          switch (geoError.code) {
            case geoError.PERMISSION_DENIED:
              setError(
                "Permissão de localização negada. Ative em Ajustes > Safari > Localização."
              );
              break;
            case geoError.POSITION_UNAVAILABLE:
              setError("Não foi possível obter sua localização atual.");
              break;
            case geoError.TIMEOUT:
              setError("Tempo esgotado ao buscar o GPS. Tente novamente.");
              break;
            default:
              setError("Erro ao obter sua localização.");
          }
        },
        {
          enableHighAccuracy: true,
          timeout: 12_000,
          maximumAge: 15_000,
        }
      );
    },
    [startWatching]
  );

  // If user already granted permission previously, silently acquire location on load
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !("permissions" in navigator) ||
      !("geolocation" in navigator)
    ) {
      return;
    }

    let cancelled = false;
    navigator.permissions
      .query({ name: "geolocation" as PermissionName })
      .then((status) => {
        if (!cancelled && status.state === "granted") {
          locate();
        }
      })
      .catch(() => {
        // Safari older versions may not support permissions.query for geolocation
      });

    return () => {
      cancelled = true;
      stopWatching();
    };
  }, [locate, stopWatching]);

  const clearError = useCallback(() => setError(null), []);

  return {
    location,
    isLocating,
    isTracking,
    error,
    locate,
    clearError,
  };
}
