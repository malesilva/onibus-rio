"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { haversineKm } from "@/lib/geo";
import type { DropOffAlert } from "@/lib/types";

export interface TriggeredDropOffBanner {
  alertId: string;
  stopName: string;
  line?: string;
  distanceMeters: number;
}

export function computeDropOffDistanceMeters(
  userLat: number,
  userLng: number,
  targetLat: number,
  targetLng: number
): number {
  return Math.max(
    0,
    Math.round(haversineKm(userLat, userLng, targetLat, targetLng) * 1000)
  );
}

function playDropOffChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // Distinct 3-note ascending chime (E5 -> G#5 -> B5) for disembark alert
    const notes = [659.25, 830.61, 987.77];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.36);
    });
  } catch {
    // Ignore audio restrictions
  }
}

export function useDropOffAlert(
  fallbackLocation: { lat: number; lng: number } | null
) {
  const [activeDropOff, setActiveDropOff] = useState<DropOffAlert | null>(null);
  const [distanceMeters, setDistanceMeters] = useState<number | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [triggeredDropOff, setTriggeredDropOff] =
    useState<TriggeredDropOffBanner | null>(null);

  const firedIdRef = useRef<string | null>(null);

  const armDropOff = useCallback(
    (params: {
      stopName: string;
      lat: number;
      lng: number;
      line?: string;
      thresholdMeters?: number;
    }) => {
      const id = `dropoff-${params.lat.toFixed(4)}-${params.lng.toFixed(4)}-${Date.now()}`;
      firedIdRef.current = null;
      setTriggeredDropOff(null);
      setGpsError(null);

      if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "default"
      ) {
        Notification.requestPermission().catch(() => {});
      }

      const initialDist = fallbackLocation
        ? computeDropOffDistanceMeters(
            fallbackLocation.lat,
            fallbackLocation.lng,
            params.lat,
            params.lng
          )
        : null;
      setDistanceMeters(initialDist);

      setActiveDropOff({
        id,
        stopName: params.stopName,
        lat: params.lat,
        lng: params.lng,
        line: params.line,
        thresholdMeters: params.thresholdMeters ?? 400,
        createdAt: Date.now(),
      });
    },
    [fallbackLocation]
  );

  const cancelDropOff = useCallback(() => {
    setActiveDropOff(null);
    setDistanceMeters(null);
    setGpsError(null);
    firedIdRef.current = null;
  }, []);

  const dismissDropOffBanner = useCallback(() => {
    setTriggeredDropOff(null);
  }, []);

  const evaluatePosition = useCallback(
    (lat: number, lng: number, alert: DropOffAlert) => {
      if (firedIdRef.current === alert.id) return;
      const dist = computeDropOffDistanceMeters(lat, lng, alert.lat, alert.lng);
      setDistanceMeters(dist);

      if (dist <= alert.thresholdMeters) {
        firedIdRef.current = alert.id;
        setTriggeredDropOff({
          alertId: alert.id,
          stopName: alert.stopName,
          line: alert.line,
          distanceMeters: dist,
        });
        setActiveDropOff(null);

        playDropOffChime();
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          try {
            navigator.vibrate([250, 120, 250, 120, 300]);
          } catch {
            // ignore vibration errors
          }
        }

        if (
          typeof window !== "undefined" &&
          "Notification" in window &&
          Notification.permission === "granted"
        ) {
          try {
            new Notification("Prepare-se para descer!", {
              body: `Você está a ${dist}m de ${alert.stopName}.`,
              icon: "/icons/icon-192.png",
            });
          } catch {
            // ignore iOS Safari notification errors
          }
        }
      }
    },
    []
  );

  // Actively watch GPS position while a drop-off alarm is armed
  useEffect(() => {
    if (!activeDropOff) return;
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      setGpsError("GPS não disponível neste navegador.");
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsError(null);
        evaluatePosition(
          pos.coords.latitude,
          pos.coords.longitude,
          activeDropOff
        );
      },
      () => {
        setGpsError("Ative a localização para o aviso de desembarque.");
      },
      {
        enableHighAccuracy: true,
        maximumAge: 5_000,
        timeout: 15_000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [activeDropOff, evaluatePosition]);

  // Also check against shared app geolocation if it updates faster
  useEffect(() => {
    if (!activeDropOff || !fallbackLocation) return;
    evaluatePosition(fallbackLocation.lat, fallbackLocation.lng, activeDropOff);
  }, [activeDropOff, fallbackLocation, evaluatePosition]);

  return {
    activeDropOff,
    distanceMeters,
    gpsError,
    triggeredDropOff,
    armDropOff,
    cancelDropOff,
    dismissDropOffBanner,
  };
}
