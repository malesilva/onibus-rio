"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { LineDetailData, RouteIndexEntry } from "@/lib/types";

export function useLineData(visibleLines: string[]) {
  const [routesIndex, setRoutesIndex] = useState<RouteIndexEntry[]>([]);
  const [isLoadingIndex, setIsLoadingIndex] = useState(true);
  const [indexError, setIndexError] = useState<string | null>(null);
  const [lineDataMap, setLineDataMap] = useState<Record<string, LineDetailData>>(
    {}
  );
  const [loadingLines, setLoadingLines] = useState<string[]>([]);

  const fetchedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    setIsLoadingIndex(true);
    fetch("/gtfs/routes-index.json")
      .then((res) => {
        if (!res.ok) {
          throw new Error(
            "Índice GTFS não encontrado. Execute `npm run gtfs:index`."
          );
        }
        return res.json() as Promise<RouteIndexEntry[]>;
      })
      .then((data) => {
        if (!active) return;
        setRoutesIndex(data);
        setIndexError(null);
      })
      .catch((err) => {
        if (!active) return;
        setIndexError(
          err instanceof Error ? err.message : "Erro ao carregar linhas GTFS."
        );
      })
      .finally(() => {
        if (active) setIsLoadingIndex(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const routeByLine = useMemo(() => {
    const map = new Map<string, RouteIndexEntry>();
    for (const entry of routesIndex) {
      map.set(entry.line, entry);
    }
    return map;
  }, [routesIndex]);

  useEffect(() => {
    if (routesIndex.length === 0 || visibleLines.length === 0) return;

    const toFetch = visibleLines.filter((line) => {
      if (fetchedRef.current.has(line)) return false;
      return routeByLine.has(line);
    });

    if (toFetch.length === 0) return;

    toFetch.forEach((line) => fetchedRef.current.add(line));
    setLoadingLines((prev) => Array.from(new Set([...prev, ...toFetch])));

    Promise.all(
      toFetch.map(async (line) => {
        const entry = routeByLine.get(line);
        if (!entry) return null;
        try {
          const res = await fetch(`/gtfs/lines/${entry.slug}.json`);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const detail = (await res.json()) as LineDetailData;
          return { line, detail };
        } catch {
          fetchedRef.current.delete(line);
          return null;
        }
      })
    ).then((results) => {
      const updates: Record<string, LineDetailData> = {};
      for (const item of results) {
        if (item) updates[item.line] = item.detail;
      }
      if (Object.keys(updates).length > 0) {
        setLineDataMap((prev) => ({ ...prev, ...updates }));
      }
      setLoadingLines((prev) => prev.filter((l) => !toFetch.includes(l)));
    });
  }, [routesIndex, routeByLine, visibleLines]);

  return {
    routesIndex,
    routeByLine,
    isLoadingIndex,
    indexError,
    lineDataMap,
    isLoadingLines: loadingLines.length > 0,
  };
}
