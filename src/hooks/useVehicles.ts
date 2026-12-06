"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  annotateVehicleTrafficStatus,
  type VehicleMotionSample,
} from "@/lib/traffic";
import type { LiveVehicle, VehiclesApiResponse } from "@/lib/types";

const POLL_INTERVAL_MS = 10_000;

export function useVehicles(visibleLines: string[]) {
  const [vehicles, setVehicles] = useState<LiveVehicle[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);

  const linesKey = visibleLines.slice().sort().join(",");
  const abortRef = useRef<AbortController | null>(null);
  const motionTrackerRef = useRef<Map<string, VehicleMotionSample>>(new Map());

  const fetchVehicles = useCallback(async () => {
    if (!linesKey) {
      setVehicles([]);
      setError(null);
      setIsLoading(false);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    try {
      const res = await fetch(
        `/api/vehicles?lines=${encodeURIComponent(linesKey)}`,
        {
          cache: "no-store",
          signal: controller.signal,
        }
      );
      if (!res.ok) {
        throw new Error(`Erro ao atualizar posições (HTTP ${res.status})`);
      }
      const data = (await res.json()) as VehiclesApiResponse;
      const nowMs = Date.now();
      const annotated = annotateVehicleTrafficStatus(
        data.vehicles ?? [],
        motionTrackerRef.current,
        nowMs
      );
      setVehicles(annotated);
      setLastUpdatedAt(data.fetchedAt ?? nowMs);
      setError(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError(
        err instanceof Error ? err.message : "Falha na conexão com o feed ao vivo"
      );
    } finally {
      setIsLoading(false);
    }
  }, [linesKey]);

  useEffect(() => {
    if (!linesKey) {
      setVehicles([]);
      setError(null);
      return;
    }

    fetchVehicles();

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchVehicles();
      }
    }, POLL_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchVehicles();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
      abortRef.current?.abort();
    };
  }, [linesKey, fetchVehicles]);

  return {
    vehicles,
    isLoading,
    error,
    lastUpdatedAt,
    refresh: fetchVehicles,
  };
}
