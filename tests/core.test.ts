import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";
import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import {
  calculateEtaMinutes,
  calculateVehicleEta,
  findClosestFavoriteBus,
  getApproachingVehiclesForStop,
  MIN_FALLBACK_SPEED_KMH,
} from "../src/lib/eta";
import { classifyVehicle, normalizeOrdem } from "../src/lib/fleet";
import {
  CACHE_TTL_MS,
  fetchAllVehiclesCached,
  filterVehiclesByLines,
  inferLineFromRouteId,
  resetVehiclesCacheForTest,
} from "../src/lib/gtfs-rt-cache";
import { planRioTransitRoute, type RoutingGraph } from "../src/lib/router";
import {
  annotateVehicleTrafficStatus,
  type VehicleMotionSample,
} from "../src/lib/traffic";
import {
  formatGtfsMinute,
  getUpcomingScheduledArrivals,
} from "../src/lib/schedule";
import {
  resolveEffectiveTheme,
  resolveScheduledTheme,
} from "../src/lib/theme";
import type { LineDetailData, LiveVehicle } from "../src/lib/types";

const sampleLine474: LineDetailData = {
  line: "474",
  slug: "474",
  longName: "Jacaré - Copacabana",
  routeIds: ["O0474AAA0A0"],
  color: "#0284c7",
  directions: [
    {
      directionId: "0",
      headsign: "Copacabana",
      shape: [
        [-22.9000, -43.2000],
        [-22.9180, -43.2000], // ~2 km south
        [-22.9360, -43.2000], // ~4 km south
        [-22.9540, -43.2000], // ~6 km south
      ],
      stops: [
        {
          id: "S1",
          name: "Ponto Inicial",
          lat: -22.9000,
          lng: -43.2000,
          seq: 1,
          distKm: 0,
        },
        {
          id: "S2",
          name: "Ponto Meio",
          lat: -22.9180,
          lng: -43.2000,
          seq: 2,
          distKm: 2.0,
        },
        {
          id: "S3",
          name: "Ponto Copacabana",
          lat: -22.9540,
          lng: -43.2000,
          seq: 3,
          distKm: 6.0,
        },
      ],
      totalDistKm: 6.0,
    },
  ],
  schedules: {
    S3: {
      weekday: [600, 615, 630, 1455], // 10:00, 10:15, 10:30, 24:15 (00:15 next day)
      saturday: [610, 640],
      sunday: [620, 660],
    },
  },
};

describe("ETA & Speed Rules (Rio SMTR km/h + 16 km/h fallback)", () => {
  it("treats speed directly as km/h without multiplying by 3.6", () => {
    const res = calculateEtaMinutes(2, 24);
    assert.equal(res.effectiveSpeedKmh, 24);
    assert.equal(res.usedFallbackSpeed, false);
    assert.equal(res.etaMinutes, 5);
  });

  it("uses 16 km/h fallback when vehicle is stopped (speed = 0)", () => {
    const res = calculateEtaMinutes(4, 0);
    assert.equal(res.effectiveSpeedKmh, MIN_FALLBACK_SPEED_KMH);
    assert.equal(res.effectiveSpeedKmh, 16);
    assert.equal(res.usedFallbackSpeed, true);
    assert.equal(res.etaMinutes, 15);
  });

  it("clamps very low moving speeds to 16 km/h minimum fallback", () => {
    const res = calculateEtaMinutes(4, 5);
    assert.equal(res.effectiveSpeedKmh, 16);
    assert.equal(res.usedFallbackSpeed, true);
    assert.equal(res.etaMinutes, 15);
  });

  it("identifies approaching vehicles and filters out vehicles that already passed", () => {
    const approachingBus: LiveVehicle = {
      id: "v1",
      ordem: "A29039",
      line: "474",
      routeId: "O0474AAA0A0",
      directionId: 0,
      lat: -22.9090, // ~1 km along route (before S2 at 2 km)
      lng: -43.2000,
      bearing: 180,
      speedKmh: 20,
      timestamp: Math.floor(Date.now() / 1000),
    };

    const passedBus: LiveVehicle = {
      id: "v2",
      ordem: "A29060",
      line: "474",
      routeId: "O0474AAA0A0",
      directionId: 0,
      lat: -22.9450, // ~5 km along route (already passed S2 at 2 km)
      lng: -43.2000,
      bearing: 180,
      speedKmh: 25,
      timestamp: Math.floor(Date.now() / 1000),
    };

    const preds = getApproachingVehiclesForStop(
      "S2",
      { "474": sampleLine474 },
      [approachingBus, passedBus]
    );

    assert.equal(preds.length, 1);
    assert.equal(preds[0].vehicle?.id, "v1");
    assert.equal(preds[0].fleetClass, "Convencional");
    assert.ok(preds[0].etaMinutes >= 2 && preds[0].etaMinutes <= 4);
  });

  it("prioritizes selected stop, then nearest user stop for vehicle ETA", () => {
    const bus: LiveVehicle = {
      id: "v1",
      ordem: "A29145",
      line: "474",
      routeId: "O0474AAA0A0",
      directionId: 0,
      lat: -22.9000,
      lng: -43.2000,
      bearing: 180,
      speedKmh: 0,
      timestamp: Math.floor(Date.now() / 1000),
    };

    const etaSelected = calculateVehicleEta(bus, sampleLine474, "S3", {
      lat: -22.918,
      lng: -43.2,
    });
    assert.equal(etaSelected?.targetStop.id, "S3");
    assert.equal(etaSelected?.targetReason, "selected-stop");
    assert.equal(etaSelected?.usedFallbackSpeed, true);

    const etaUser = calculateVehicleEta(bus, sampleLine474, null, {
      lat: -22.9185,
      lng: -43.2001,
    });
    assert.equal(etaUser?.targetStop.id, "S2");
    assert.equal(etaUser?.targetReason, "nearest-user-stop");
  });
});

describe("Fleet Classification (local JSON map + fallback)", () => {
  it("normalizes ordem and returns expected classifications", () => {
    assert.equal(normalizeOrdem("a2-7501 "), "A27501");
    assert.equal(classifyVehicle("A27501"), "Convencional");
    assert.equal(classifyVehicle("a4-1400"), "Micro-ônibus");
    assert.equal(classifyVehicle("A29002"), "Midiônibus");
  });

  it("returns 'Não identificado' for unknown vehicles", () => {
    assert.equal(classifyVehicle("Z99999"), "Não identificado");
    assert.equal(classifyVehicle(""), "Não identificado");
    assert.equal(classifyVehicle(null), "Não identificado");
  });
});

describe("Static GTFS Schedule (Rio timezone)", () => {
  it("formats minutes including post-midnight wraparound", () => {
    assert.equal(formatGtfsMinute(365), "06:05");
    assert.equal(formatGtfsMinute(1455), "00:15");
  });

  it("returns upcoming departures for Rio local time", () => {
    // 2026-11-26 (Thursday) 09:50 BRT = 12:50 UTC
    const thursdayMorningRio = new Date("2026-11-26T12:50:00Z");
    const arrivals = getUpcomingScheduledArrivals(
      "S3",
      [sampleLine474],
      thursdayMorningRio,
      3
    );
    assert.equal(arrivals.length, 3);
    assert.equal(arrivals[0].scheduledTime, "10:00");
    assert.equal(arrivals[0].etaMinutes, 10);
    assert.equal(arrivals[1].scheduledTime, "10:15");
    assert.equal(arrivals[2].scheduledTime, "10:30");
  });
});

describe("GTFS-RT Cache (10s TTL) & Line Filtering", () => {
  beforeEach(() => {
    resetVehiclesCacheForTest();
  });

  it("decodes protobuf, caches for 10s, and filters by line", async () => {
    assert.equal(CACHE_TTL_MS, 10_000);
    const FeedMessage = GtfsRealtimeBindings.transit_realtime.FeedMessage;
    const payload = FeedMessage.encode(
      FeedMessage.create({
        header: {
          gtfsRealtimeVersion: "2.0",
          timestamp: 1795894648,
        },
        entity: [
          {
            id: "A29039",
            vehicle: {
              trip: {
                tripId: "trip-1",
                routeId: "O0474AAA0A0",
                directionId: 0,
              },
              vehicle: { id: "A29039", label: "A29039" },
              position: {
                latitude: -22.91,
                longitude: -43.2,
                bearing: 180,
                speed: 32,
              },
              timestamp: 1795894648,
            },
          },
          {
            id: "C47521",
            vehicle: {
              trip: {
                tripId: "trip-2",
                routeId: "O0309AAA0A0",
                directionId: 1,
              },
              vehicle: { id: "C47521", label: "C47521" },
              position: {
                latitude: -22.97,
                longitude: -43.19,
                bearing: 90,
                speed: 0,
              },
              timestamp: 1795894648,
            },
          },
        ],
      })
    ).finish();

    let fetchCount = 0;
    const mockFetcher = async () => {
      fetchCount++;
      return payload;
    };

    const routeMap = { O0474AAA0A0: "474", O0309AAA0A0: "309" };

    const first = await fetchAllVehiclesCached({
      fetcher: mockFetcher,
      routeIdMap: routeMap,
      nowMs: 1_000_000,
    });
    assert.equal(first.cacheHit, false);
    assert.equal(fetchCount, 1);
    assert.equal(first.vehicles.length, 2);
    assert.equal(first.vehicles[0].speedKmh, 32);
    assert.equal(first.vehicles[0].line, "474");

    // Within 20s TTL -> cache hit, no upstream call
    const second = await fetchAllVehiclesCached({
      fetcher: mockFetcher,
      routeIdMap: routeMap,
      nowMs: 1_000_000 + CACHE_TTL_MS - 1_000,
    });
    assert.equal(second.cacheHit, true);
    assert.equal(fetchCount, 1);

    // Filter by line
    const only474 = filterVehiclesByLines(second.vehicles, ["474"]);
    assert.equal(only474.length, 1);
    assert.equal(only474[0].ordem, "A29039");

    // After 20s TTL -> upstream refreshed
    const third = await fetchAllVehiclesCached({
      fetcher: mockFetcher,
      routeIdMap: routeMap,
      nowMs: 1_000_000 + CACHE_TTL_MS + 100,
    });
    assert.equal(third.cacheHit, false);
    assert.equal(fetchCount, 2);

    // Fallback route_id inference
    assert.equal(inferLineFromRouteId("O0804AAA0A0", {}), "804");
  });
});

describe("Scheduled Theme (05:00-17:59 light, 18:00-04:59 dark)", () => {
  it("switches cleanly at 05:00 and 18:00 boundaries", () => {
    const at0459 = new Date(2026, 10, 28, 4, 59);
    const at0500 = new Date(2026, 10, 28, 5, 0);
    const at1759 = new Date(2026, 10, 28, 17, 59);
    const at1800 = new Date(2026, 10, 28, 18, 0);
    const at2330 = new Date(2026, 10, 28, 23, 30);

    assert.equal(resolveScheduledTheme(at0459), "dark");
    assert.equal(resolveScheduledTheme(at0500), "light");
    assert.equal(resolveScheduledTheme(at1759), "light");
    assert.equal(resolveScheduledTheme(at1800), "dark");
    assert.equal(resolveScheduledTheme(at2330), "dark");
  });

  it("respects manual overrides over schedule", () => {
    const night = new Date(2026, 10, 28, 21, 0);
    const noon = new Date(2026, 10, 28, 12, 0);

    assert.equal(resolveEffectiveTheme("auto", night), "dark");
    assert.equal(resolveEffectiveTheme("light", night), "light");
    assert.equal(resolveEffectiveTheme("auto", noon), "light");
    assert.equal(resolveEffectiveTheme("dark", noon), "dark");
  });
});

describe("Closest Favorite Bus Bubble & Transit Router", () => {
  it("picks the closest approaching bus among favorited lines", () => {
    const closeBus: LiveVehicle = {
      id: "v-close",
      ordem: "A29039",
      line: "474",
      routeId: "O0474AAA0A0",
      directionId: 0,
      lat: -22.912,
      lng: -43.2,
      bearing: 180,
      speedKmh: 24,
      timestamp: Math.floor(Date.now() / 1000),
    };
    const farBus: LiveVehicle = {
      id: "v-far",
      ordem: "A29060",
      line: "474",
      routeId: "O0474AAA0A0",
      directionId: 0,
      lat: -22.901,
      lng: -43.2,
      bearing: 180,
      speedKmh: 20,
      timestamp: Math.floor(Date.now() / 1000),
    };

    const closest = findClosestFavoriteBus(
      ["474"],
      { "474": sampleLine474 },
      [farBus, closeBus],
      { lat: -22.9182, lng: -43.2001 }
    );

    assert.ok(closest);
    assert.equal(closest.vehicle.id, "v-close");
    assert.equal(closest.line, "474");
    assert.equal(closest.stopId, "S2");
    assert.equal(closest.fleetClass, "Convencional");
  });

  it("plans direct and 1-transfer routes cleanly on a transit graph", () => {
    const miniGraph: RoutingGraph = {
      stops: [
        ["STOP_CATUMBI", "Rua Itapiru", -22.9205, -43.1955],
        ["STOP_SAENS_1", "Saens Peña A", -22.9242, -43.2328],
        ["STOP_SAENS_2", "Saens Peña B", -22.9245, -43.2331],
        ["STOP_VP", "Vila da Penha", -22.8438, -43.3102],
      ],
      patterns: [
        {
          line: "410",
          slug: "410",
          dirId: "0",
          headsign: "Saens Peña",
          color: "#eab308",
          mode: "sppo",
          stops: [
            [0, 0],
            [1, 5.2],
          ],
        },
        {
          line: "629",
          slug: "629",
          dirId: "0",
          headsign: "Irajá",
          color: "#16a34a",
          mode: "sppo",
          stops: [
            [2, 0],
            [3, 14.5],
          ],
        },
      ],
    };

    const options = planRioTransitRoute(
      miniGraph,
      { label: "Rua Doutor Agra, 80", lat: -22.9202, lng: -43.1954 },
      { label: "Vila da Penha", lat: -22.8435, lng: -43.3101 },
      4,
      new Date("2026-05-06T15:00:00Z")
    );

    assert.equal(options.length, 1);
    assert.equal(options[0].transfers, 1);
    assert.deepEqual(options[0].lines, ["410", "629"]);
    const transitLegs = options[0].legs.filter((l) => l.type === "transit");
    assert.equal(transitLegs.length, 2);
  });

  it("integrates MetrôRio and SuperVia rail lines in route planning", () => {
    const railGraph: RoutingGraph = {
      stops: [
        ["METRO_ESTACIO", "Metrô Estácio", -22.9135, -43.2066],
        ["METRO_VICENTE", "Metrô Vicente de Carvalho", -22.854, -43.3132],
        ["BUS_CATUMBI", "Rua Itapiru", -22.9205, -43.1955],
        ["BUS_ESTACIO", "Estácio", -22.9138, -43.2058],
      ],
      patterns: [
        {
          line: "202",
          slug: "202",
          dirId: "0",
          headsign: "Estácio",
          color: "#eab308",
          mode: "sppo",
          stops: [
            [2, 0],
            [3, 1.5],
          ],
        },
        {
          line: "Metrô L2",
          slug: "metro-l2",
          dirId: "1",
          headsign: "Pavuna",
          color: "#16A34A",
          mode: "metro",
          stops: [
            [0, 0],
            [1, 13.0],
          ],
        },
      ],
    };

    const options = planRioTransitRoute(
      railGraph,
      { label: "Catumbi", lat: -22.9202, lng: -43.1954 },
      { label: "Vicente de Carvalho", lat: -22.8535, lng: -43.3128 },
      4,
      new Date("2026-05-06T15:00:00Z")
    );

    assert.ok(options.length >= 1);
    assert.deepEqual(options[0].lines, ["202", "Metrô L2"]);
    const railLeg = options[0].legs.find(
      (l) => l.type === "transit" && l.mode === "metro"
    );
    assert.ok(railLeg);
  });

  it("detects slow and stopped/congested buses across consecutive polls without red-light false positives", () => {
    const tracker = new Map<string, VehicleMotionSample>();
    const baseBus: LiveVehicle = {
      id: "v-jam",
      ordem: "A29039",
      line: "474",
      routeId: "O0474AAA0A0",
      lat: -22.91,
      lng: -43.2,
      speedKmh: 0,
      timestamp: 1000,
    };

    // First poll at 0 km/h -> flowing (could be brief traffic light)
    const p1 = annotateVehicleTrafficStatus([baseBus], tracker, 1_000_000);
    assert.equal(p1[0].trafficStatus, "flowing");

    // 25s later still stopped -> slow
    const p2 = annotateVehicleTrafficStatus([baseBus], tracker, 1_025_000);
    assert.equal(p2[0].trafficStatus, "slow");

    // 50s later still stopped -> stopped
    const p3 = annotateVehicleTrafficStatus([baseBus], tracker, 1_050_000);
    assert.equal(p3[0].trafficStatus, "stopped");

    // Moves cleanly at 28 km/h -> back to flowing
    const p4 = annotateVehicleTrafficStatus(
      [{ ...baseBus, lat: -22.912, speedKmh: 28 }],
      tracker,
      1_060_000
    );
    assert.equal(p4[0].trafficStatus, "flowing");
  });
});
