import type {
  LineDetailData,
  ServiceBucket,
  StopArrivalPrediction,
} from "./types";

const RIO_TIMEZONE = "America/Sao_Paulo";

export interface RioTimeContext {
  bucket: ServiceBucket;
  previousBucket: ServiceBucket;
  currentMinute: number;
}

export function getRioTimeContext(now: Date = new Date()): RioTimeContext {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: RIO_TIMEZONE,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const weekdayStr = parts.find((p) => p.type === "weekday")?.value ?? "Mon";
  const hourStr = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minuteStr = parts.find((p) => p.type === "minute")?.value ?? "00";

  const hour = Number(hourStr) % 24;
  const minute = Number(minuteStr);
  const currentMinute = hour * 60 + minute;

  let bucket: ServiceBucket = "weekday";
  let previousBucket: ServiceBucket = "weekday";

  if (weekdayStr === "Sat") {
    bucket = "saturday";
    previousBucket = "weekday";
  } else if (weekdayStr === "Sun") {
    bucket = "sunday";
    previousBucket = "saturday";
  } else if (weekdayStr === "Mon") {
    bucket = "weekday";
    previousBucket = "sunday";
  }

  return { bucket, previousBucket, currentMinute };
}

export function formatGtfsMinute(totalMinutes: number): string {
  const wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(wrapped / 60)).padStart(2, "0");
  const mm = String(wrapped % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function getUpcomingScheduledArrivals(
  stopId: string,
  lines: LineDetailData[],
  now: Date = new Date(),
  maxPerLine = 3,
  horizonMinutes = 180
): StopArrivalPrediction[] {
  const { bucket, previousBucket, currentMinute } = getRioTimeContext(now);
  const results: StopArrivalPrediction[] = [];

  for (const lineData of lines) {
    const stopSchedule = lineData.schedules[stopId];
    if (!stopSchedule) continue;

    const candidates: number[] = [];

    // Early morning (00:00 - 03:59): include post-midnight GTFS trips (>= 1440) from previous day
    if (currentMinute < 240) {
      const prevTimes =
        stopSchedule[previousBucket] ?? stopSchedule.weekday ?? [];
      const shiftedNow = currentMinute + 1440;
      for (const m of prevTimes) {
        if (m >= shiftedNow && m <= shiftedNow + horizonMinutes) {
          candidates.push(m - shiftedNow);
        }
      }
    }

    // Current day's service bucket (fallback to weekday if weekend bucket missing)
    const todayTimes = stopSchedule[bucket] ?? stopSchedule.weekday ?? [];
    for (const m of todayTimes) {
      if (m >= currentMinute && m <= currentMinute + horizonMinutes) {
        candidates.push(m - currentMinute);
      }
    }

    // Late night (after 21:00): include early next-day departures (< 180)
    if (currentMinute >= 1260) {
      for (const m of todayTimes) {
        if (m < horizonMinutes) {
          const delta = 1440 - currentMinute + m;
          if (delta <= horizonMinutes) {
            candidates.push(delta);
          }
        }
      }
    }

    const uniqueDeltas = Array.from(new Set(candidates))
      .sort((a, b) => a - b)
      .slice(0, maxPerLine);

    const matchingDir = lineData.directions.find((d) =>
      d.stops.some((s) => s.id === stopId)
    );

    for (const delta of uniqueDeltas) {
      results.push({
        kind: "scheduled",
        line: lineData.line,
        color: lineData.color,
        headsign: matchingDir?.headsign || lineData.longName,
        etaMinutes: delta,
        scheduledTime: formatGtfsMinute(currentMinute + delta),
      });
    }
  }

  results.sort((a, b) => a.etaMinutes - b.etaMinutes);
  return results;
}
