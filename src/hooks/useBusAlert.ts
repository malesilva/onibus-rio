"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getApproachingVehiclesForStop } from "@/lib/eta";
import { classifyVehicle } from "@/lib/fleet";
import type {
  BusArrivalAlert,
  LineDetailData,
  LiveVehicle,
} from "@/lib/types";

export interface TriggeredAlertBanner {
  alertId: string;
  line: string;
  ordem?: string;
  stopName: string;
  etaMinutes: number;
}

function playGentleChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [587.33, 880]; // D5 -> A5 gentle transit chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.16 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.38);
    });
  } catch {
    // Ignore audio context restrictions
  }
}

export function useBusAlert(
  vehicles: LiveVehicle[],
  lineDataMap: Record<string, LineDetailData>
) {
  const [activeAlert, setActiveAlert] = useState<BusArrivalAlert | null>(null);
  const [triggeredBanner, setTriggeredBanner] =
    useState<TriggeredAlertBanner | null>(null);
  const firedForAlertIdRef = useRef<string | null>(null);

  const armAlert = useCallback(
    (params: {
      line: string;
      stopId: string;
      stopName: string;
      vehicleId?: string;
      ordem?: string;
      thresholdMinutes?: number;
    }) => {
      const id = `${params.line}-${params.stopId}-${params.vehicleId ?? "any"}-${Date.now()}`;
      firedForAlertIdRef.current = null;
      setTriggeredBanner(null);

      // Request notification permission politely on user tap if supported
      if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "default"
      ) {
        Notification.requestPermission().catch(() => {});
      }

      setActiveAlert({
        id,
        line: params.line,
        vehicleId: params.vehicleId,
        ordem: params.ordem,
        stopId: params.stopId,
        stopName: params.stopName,
        thresholdMinutes: params.thresholdMinutes ?? 3,
        createdAt: Date.now(),
      });
    },
    []
  );

  const cancelAlert = useCallback(() => {
    setActiveAlert(null);
    firedForAlertIdRef.current = null;
  }, []);

  const dismissBanner = useCallback(() => {
    setTriggeredBanner(null);
  }, []);

  // Evaluate live vehicle positions against the armed alert
  useEffect(() => {
    if (!activeAlert) return;
    if (firedForAlertIdRef.current === activeAlert.id) return;

    const lineDetail = lineDataMap[activeAlert.line];
    if (!lineDetail) return;

    const relevantVehicles = activeAlert.vehicleId
      ? vehicles.filter((v) => v.id === activeAlert.vehicleId)
      : vehicles.filter((v) => v.line === activeAlert.line);

    if (relevantVehicles.length === 0) return;

    const approaching = getApproachingVehiclesForStop(
      activeAlert.stopId,
      { [activeAlert.line]: lineDetail },
      relevantVehicles,
      classifyVehicle
    );

    const match = approaching.find(
      (p) => p.etaMinutes <= activeAlert.thresholdMinutes
    );

    if (match) {
      firedForAlertIdRef.current = activeAlert.id;
      const etaLabel =
        match.etaMinutes <= 0
          ? "chegando agora"
          : `a ${match.etaMinutes} min`;

      setTriggeredBanner({
        alertId: activeAlert.id,
        line: activeAlert.line,
        ordem: match.vehicle?.ordem ?? activeAlert.ordem,
        stopName: activeAlert.stopName,
        etaMinutes: match.etaMinutes,
      });
      setActiveAlert(null);

      playGentleChime();
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try {
          navigator.vibrate([200, 100, 200]);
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
          new Notification(`Ônibus ${activeAlert.line} se aproximando!`, {
            body: `Linha ${activeAlert.line} ${etaLabel} de ${activeAlert.stopName}.`,
            icon: "/icons/icon-192.png",
          });
        } catch {
          // ignore notification constructor errors on iOS Safari without SW
        }
      }
    }
  }, [activeAlert, vehicles, lineDataMap]);

  return {
    activeAlert,
    triggeredBanner,
    armAlert,
    cancelAlert,
    dismissBanner,
  };
}
