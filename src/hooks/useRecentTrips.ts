"use client";

import { useCallback, useEffect, useState } from "react";
import type { RecentTripEntry, TripPlace } from "@/lib/types";

const STORAGE_KEY = "onibus-rio:recent-trips:v1";
const MAX_RECENT_TRIPS = 5;

function tripKey(origin: TripPlace, destination: TripPlace): string {
  return `${origin.label.trim().toLowerCase()}|${destination.label.trim().toLowerCase()}`;
}

export function useRecentTrips() {
  const [recentTrips, setRecentTrips] = useState<RecentTripEntry[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        setRecentTrips(parsed.slice(0, MAX_RECENT_TRIPS));
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const persist = useCallback((next: RecentTripEntry[]) => {
    setRecentTrips(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }, []);

  const recordTrip = useCallback(
    (origin: TripPlace, destination: TripPlace, linesSummary?: string[]) => {
      const key = tripKey(origin, destination);
      setRecentTrips((prev) => {
        const filtered = prev.filter(
          (item) => tripKey(item.origin, item.destination) !== key
        );
        const entry: RecentTripEntry = {
          id: `trip-${Date.now()}`,
          origin,
          destination,
          linesSummary:
            linesSummary && linesSummary.length > 0 ? linesSummary : undefined,
          searchedAt: Date.now(),
        };
        const next = [entry, ...filtered].slice(0, MAX_RECENT_TRIPS);
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    },
    []
  );

  const removeRecentTrip = useCallback(
    (id: string) => {
      persist(recentTrips.filter((t) => t.id !== id));
    },
    [recentTrips, persist]
  );

  const clearRecentTrips = useCallback(() => {
    persist([]);
  }, [persist]);

  return {
    recentTrips,
    recordTrip,
    removeRecentTrip,
    clearRecentTrips,
  };
}
