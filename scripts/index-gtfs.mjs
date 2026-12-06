import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import yauzl from "yauzl";

const GTFS_SCHEDULE_URL = "https://dados.mobilidade.rio/gtfs/schedule";
const TMP_DIR = path.resolve(process.cwd(), ".gtfs-tmp");
const ZIP_PATH = path.join(TMP_DIR, "gtfs.zip");
const OUT_DIR = path.resolve(process.cwd(), "public/gtfs");
const LINES_OUT_DIR = path.join(OUT_DIR, "lines");

// Official Rio de Janeiro SPPO Consortium + MOBI-Rio BRT colors
const RIO_CONSORTIUM_COLORS = {
  "20001": "#0284C7", // MOBI-Rio BRT (Azul BRT)
  "22002": "#D99B16", // Intersul (Amarelo)
  "22003": "#2D8A56", // Internorte (Verde)
  "22004": "#2B6CB0", // Transcarioca (Azul)
  "22005": "#C84242", // Santa Cruz (Vermelho)
};

function pickColor(line, agencyId = "") {
  const byAgency = RIO_CONSORTIUM_COLORS[agencyId];
  if (byAgency) return byAgency;
  let hash = 0;
  for (let i = 0; i < line.length; i++) {
    hash = (hash * 31 + line.charCodeAt(i)) >>> 0;
  }
  const fallback = Object.values(RIO_CONSORTIUM_COLORS);
  return fallback[hash % fallback.length];
}

function makeSlug(line) {
  return line
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "linha";
}

function parseCsvLine(line) {
  const fields = [];
  let cur = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  fields.push(cur);
  return fields;
}

function parseGtfsTimeToMinute(timeStr) {
  if (!timeStr) return null;
  const parts = timeStr.trim().split(":");
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function roundCoord(val) {
  return Math.round(val * 100000) / 100000;
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLng = (lng2 - lng1) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function perpDistDeg(pt, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (dx === 0 && dy === 0) {
    return Math.hypot(pt[0] - a[0], pt[1] - a[1]);
  }
  const t = Math.max(
    0,
    Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / (dx * dx + dy * dy))
  );
  const px = a[0] + t * dx;
  const py = a[1] + t * dy;
  return Math.hypot(pt[0] - px, pt[1] - py);
}

/** Douglas-Peucker simplification (~0.00014 deg ≈ 15m in Rio) */
function simplifyPolyline(points, tolerance = 0.00014) {
  if (points.length <= 2) return points;

  const stack = [[0, points.length - 1]];
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  while (stack.length > 0) {
    const [start, end] = stack.pop();
    let maxDist = 0;
    let index = start;
    for (let i = start + 1; i < end; i++) {
      const d = perpDistDeg(points[i], points[start], points[end]);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (maxDist > tolerance && index > start && index < end) {
      keep[index] = 1;
      stack.push([start, index]);
      stack.push([index, end]);
    }
  }

  const result = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i]) {
      result.push([roundCoord(points[i][0]), roundCoord(points[i][1])]);
    }
  }
  return result;
}

function projectDistAlongShapeKm(lat, lng, shape) {
  if (!shape || shape.length < 2) return null;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const kmLat = 111.32;
  const kmLng = 111.32 * cosLat;
  const px = lng * kmLng;
  const py = lat * kmLat;

  let bestDistSq = Infinity;
  let bestAlong = 0;
  let cum = 0;

  for (let i = 0; i < shape.length - 1; i++) {
    const [aLat, aLng] = shape[i];
    const [bLat, bLng] = shape[i + 1];
    const ax = aLng * kmLng;
    const ay = aLat * kmLat;
    const bx = bLng * kmLng;
    const by = bLat * kmLat;
    const dx = bx - ax;
    const dy = by - ay;
    const segLenSq = dx * dx + dy * dy;
    const segLen = Math.sqrt(segLenSq);
    let t = 0;
    if (segLenSq > 1e-12) {
      t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / segLenSq));
    }
    const qx = ax + t * dx;
    const qy = ay + t * dy;
    const dSq = (px - qx) ** 2 + (py - qy) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestAlong = cum + t * segLen;
    }
    cum += segLen;
  }

  return { distAlongKm: bestAlong, totalKm: cum, perpDistKm: Math.sqrt(bestDistSq) };
}

async function downloadGtfsZip(useCache) {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  if (useCache && fs.existsSync(ZIP_PATH) && fs.statSync(ZIP_PATH).size > 1_000_000) {
    console.log(`Using cached GTFS zip at ${ZIP_PATH}`);
    return;
  }

  console.log(`Downloading GTFS static schedule from ${GTFS_SCHEDULE_URL}...`);
  const res = await fetch(GTFS_SCHEDULE_URL, {
    headers: { Accept: "application/zip" },
  });
  if (!res.ok || !res.body) {
    throw new Error(`Failed to download GTFS zip: HTTP ${res.status}`);
  }
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(ZIP_PATH));
  const sizeMb = (fs.statSync(ZIP_PATH).size / (1024 * 1024)).toFixed(2);
  console.log(`Downloaded gtfs.zip (${sizeMb} MB)`);
}

function readZipEntryLines(zipPath, targetFileName, onRow) {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true }, (err, zipfile) => {
      if (err) return reject(err);
      let found = false;

      zipfile.readEntry();
      zipfile.on("entry", (entry) => {
        const baseName = path.posix.basename(entry.fileName);
        if (baseName !== targetFileName) {
          zipfile.readEntry();
          return;
        }
        found = true;
        zipfile.openReadStream(entry, (streamErr, readStream) => {
          if (streamErr) {
            zipfile.close();
            return reject(streamErr);
          }

          const rl = readline.createInterface({
            input: readStream,
            crlfDelay: Infinity,
          });

          let headers = null;
          let idxMap = null;

          rl.on("line", (rawLine) => {
            if (!rawLine) return;
            if (!headers) {
              const cleanHeader = rawLine.replace(/^\uFEFF/, "");
              headers = parseCsvLine(cleanHeader).map((h) => h.trim());
              idxMap = Object.create(null);
              headers.forEach((h, i) => {
                idxMap[h] = i;
              });
              return;
            }
            const cols = parseCsvLine(rawLine);
            onRow(cols, idxMap);
          });

          rl.on("close", () => {
            zipfile.close();
            resolve(true);
          });

          rl.on("error", (rlErr) => {
            zipfile.close();
            reject(rlErr);
          });
        });
      });

      zipfile.on("end", () => {
        if (!found) resolve(false);
      });

      zipfile.on("error", reject);
    });
  });
}

function getBucketFromYyyymmdd(dateStr) {
  if (!dateStr || dateStr.length !== 8) return null;
  const y = Number(dateStr.slice(0, 4));
  const m = Number(dateStr.slice(4, 6)) - 1;
  const d = Number(dateStr.slice(6, 8));
  const dt = new Date(Date.UTC(y, m, d));
  const dow = dt.getUTCDay();
  if (dow === 0) return "sunday";
  if (dow === 6) return "saturday";
  return "weekday";
}

async function main() {
  const startedAt = Date.now();
  const useCache = process.argv.includes("--cached");
  await downloadGtfsZip(useCache);

  // 1. Read agencies to identify BRT / non-SPPO agencies
  const agencies = new Map();
  await readZipEntryLines(ZIP_PATH, "agency.txt", (cols, idx) => {
    const id = (cols[idx.agency_id] ?? "").trim();
    const name = (cols[idx.agency_name] ?? "").trim();
    if (id || name) agencies.set(id, name);
  });
  console.log("Agencies:", Object.fromEntries(agencies));

  // 2. Read routes.txt and include Rio SPPO bus routes + MOBI-Rio BRT routes
  const routeIdToLine = Object.create(null);
  const brtLinesSet = new Set();
  const lineGroups = new Map(); // line -> { line, slug, longName, routeIds: Set, color, mode }
  let totalRoutes = 0;

  await readZipEntryLines(ZIP_PATH, "routes.txt", (cols, idx) => {
    totalRoutes++;
    const routeId = (cols[idx.route_id] ?? "").trim();
    const agencyId = (cols[idx.agency_id] ?? "").trim();
    const shortName = (cols[idx.route_short_name] ?? "").trim();
    const longName = (cols[idx.route_long_name] ?? "").trim();
    const routeType = (cols[idx.route_type] ?? "").trim();

    if (!routeId) return;

    const agencyName = (agencies.get(agencyId) ?? "").toUpperCase();
    const isBusType =
      routeType === "3" || routeType === "700" || routeType === "702";
    const isBrt =
      agencyId === "20001" ||
      agencyName.includes("BRT") ||
      agencyName.includes("MOBI-RIO");
    const isSppo =
      !isBrt &&
      (routeId.toUpperCase().startsWith("O") ||
        (isBusType &&
          !agencyName.includes("VLT") &&
          !agencyName.includes("METRO")));

    if (!isSppo && !isBrt) return;

    const line = (shortName || routeId).trim();
    if (!line) return;

    const mode = isBrt && !routeId.toUpperCase().startsWith("O") ? "brt" : "sppo";
    if (mode === "brt") brtLinesSet.add(line);

    routeIdToLine[routeId] = line;

    let group = lineGroups.get(line);
    if (!group) {
      group = {
        line,
        slug: makeSlug(line),
        longName: longName || `Linha ${line}`,
        routeIds: new Set(),
        color: pickColor(line, agencyId),
        mode,
      };
      lineGroups.set(line, group);
    } else if (longName && longName.length > group.longName.length) {
      group.longName = longName;
    }
    group.routeIds.add(routeId);
  });

  // Resolve rare slug collisions deterministically
  const usedSlugs = new Set();
  for (const group of lineGroups.values()) {
    let candidate = group.slug;
    let suffix = 2;
    while (usedSlugs.has(candidate)) {
      candidate = `${group.slug}-${suffix++}`;
    }
    group.slug = candidate;
    usedSlugs.add(candidate);
  }

  console.log(
    `Filtered ${Object.keys(routeIdToLine).length}/${totalRoutes} bus route_ids into ${lineGroups.size} commercial lines`
  );

  // 3. Calendar / calendar_dates -> service_id -> Set<bucket>
  const serviceBuckets = new Map();
  const addServiceBucket = (serviceId, bucket) => {
    if (!serviceId || !bucket) return;
    let set = serviceBuckets.get(serviceId);
    if (!set) {
      set = new Set();
      serviceBuckets.set(serviceId, set);
    }
    set.add(bucket);
  };

  await readZipEntryLines(ZIP_PATH, "calendar.txt", (cols, idx) => {
    const sid = (cols[idx.service_id] ?? "").trim();
    if (!sid) return;
    if (
      cols[idx.monday] === "1" ||
      cols[idx.tuesday] === "1" ||
      cols[idx.wednesday] === "1" ||
      cols[idx.thursday] === "1" ||
      cols[idx.friday] === "1"
    ) {
      addServiceBucket(sid, "weekday");
    }
    if (cols[idx.saturday] === "1") addServiceBucket(sid, "saturday");
    if (cols[idx.sunday] === "1") addServiceBucket(sid, "sunday");
  });

  await readZipEntryLines(ZIP_PATH, "calendar_dates.txt", (cols, idx) => {
    const sid = (cols[idx.service_id] ?? "").trim();
    const exc = (cols[idx.exception_type] ?? "").trim();
    if (!sid || exc !== "1") return;
    const bucket = getBucketFromYyyymmdd((cols[idx.date] ?? "").trim());
    addServiceBucket(sid, bucket);
  });

  // 4. Read trips.txt
  const tripMeta = new Map(); // tripId -> { line, dirKey, shapeId, headsign, buckets }
  const shapeFreqByLineDir = new Map(); // `${line}|${dirKey}` -> Map<shapeId, { count, headsign }>

  await readZipEntryLines(ZIP_PATH, "trips.txt", (cols, idx) => {
    const routeId = (cols[idx.route_id] ?? "").trim();
    const line = routeIdToLine[routeId];
    if (!line) return;

    const tripId = (cols[idx.trip_id] ?? "").trim();
    if (!tripId) return;

    const serviceId = (cols[idx.service_id] ?? "").trim();
    const dirKey = (cols[idx.direction_id] ?? "0").trim() || "0";
    const shapeId = (cols[idx.shape_id] ?? "").trim();
    const headsign = (cols[idx.trip_headsign] ?? "").trim();

    const bucketsSet = serviceBuckets.get(serviceId);
    const buckets =
      bucketsSet && bucketsSet.size > 0 ? Array.from(bucketsSet) : ["weekday"];

    tripMeta.set(tripId, { line, dirKey, shapeId, headsign, buckets });

    const ldKey = `${line}|${dirKey}`;
    let freqMap = shapeFreqByLineDir.get(ldKey);
    if (!freqMap) {
      freqMap = new Map();
      shapeFreqByLineDir.set(ldKey, freqMap);
    }
    const shapeKey = shapeId || "__none__";
    const cur = freqMap.get(shapeKey) ?? { count: 0, headsign: "" };
    cur.count++;
    if (headsign && !cur.headsign) cur.headsign = headsign;
    freqMap.set(shapeKey, cur);
  });

  // Pick canonical shapeId per (line, dirKey)
  const canonicalShapeByLineDir = new Map();
  const neededShapeIds = new Set();

  for (const [ldKey, freqMap] of shapeFreqByLineDir.entries()) {
    let bestShape = "";
    let bestCount = -1;
    let bestHeadsign = "";
    for (const [shapeId, info] of freqMap.entries()) {
      if (info.count > bestCount) {
        bestCount = info.count;
        bestShape = shapeId === "__none__" ? "" : shapeId;
        bestHeadsign = info.headsign;
      }
    }
    canonicalShapeByLineDir.set(ldKey, {
      shapeId: bestShape,
      headsign: bestHeadsign,
    });
    if (bestShape) neededShapeIds.add(bestShape);
  }

  console.log(
    `Indexed ${tripMeta.size} bus trips across ${canonicalShapeByLineDir.size} line directions (${neededShapeIds.size} canonical shapes)`
  );

  // 5. Read stops.txt
  const stopsById = new Map();
  await readZipEntryLines(ZIP_PATH, "stops.txt", (cols, idx) => {
    const id = (cols[idx.stop_id] ?? "").trim();
    const lat = Number(cols[idx.stop_lat]);
    const lng = Number(cols[idx.stop_lon]);
    if (!id || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    stopsById.set(id, {
      id,
      code: (cols[idx.stop_code] ?? "").trim() || undefined,
      name: (cols[idx.stop_name] ?? "").trim() || `Ponto ${id}`,
      lat: roundCoord(lat),
      lng: roundCoord(lng),
    });
  });
  console.log(`Loaded ${stopsById.size} stops`);

  // 6. Read shapes.txt (only canonical shapes)
  const rawShapes = new Map(); // shapeId -> Array<[seq, lat, lng]>
  await readZipEntryLines(ZIP_PATH, "shapes.txt", (cols, idx) => {
    const shapeId = (cols[idx.shape_id] ?? "").trim();
    if (!neededShapeIds.has(shapeId)) return;
    const lat = Number(cols[idx.shape_pt_lat]);
    const lng = Number(cols[idx.shape_pt_lon]);
    const seq = Number(cols[idx.shape_pt_sequence]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    let list = rawShapes.get(shapeId);
    if (!list) {
      list = [];
      rawShapes.set(shapeId, list);
    }
    list.push([Number.isFinite(seq) ? seq : list.length, lat, lng]);
  });

  const simplifiedShapes = new Map();
  for (const [shapeId, pts] of rawShapes.entries()) {
    pts.sort((a, b) => a[0] - b[0]);
    const coords = pts.map((p) => [p[1], p[2]]);
    simplifiedShapes.set(shapeId, simplifyPolyline(coords));
  }
  rawShapes.clear();
  console.log(`Simplified ${simplifiedShapes.size} canonical route shapes`);

  // 7. Stream stop_times.txt to build canonical stop sequences & compact schedules
  // Map `${line}|${dirKey}` -> { bestStopList: Array<{ stopId, seq }>, headsign }
  const canonicalStopsByLineDir = new Map();
  // Map line -> Map<stopId, { weekday: Set<number>, saturday: Set<number>, sunday: Set<number> }>
  const schedulesByLine = new Map();

  let currentTripId = null;
  let currentTripStops = [];

  const flushTrip = () => {
    if (!currentTripId || currentTripStops.length === 0) return;
    const meta = tripMeta.get(currentTripId);
    if (!meta) return;

    const ldKey = `${meta.line}|${meta.dirKey}`;
    const canonical = canonicalShapeByLineDir.get(ldKey);
    const matchesCanonicalShape =
      !canonical?.shapeId || meta.shapeId === canonical.shapeId;

    const existing = canonicalStopsByLineDir.get(ldKey);
    if (
      !existing ||
      (matchesCanonicalShape && !existing.matchesShape) ||
      (matchesCanonicalShape === existing.matchesShape &&
        currentTripStops.length > existing.stops.length)
    ) {
      const sortedStops = currentTripStops
        .slice()
        .sort((a, b) => a.seq - b.seq);
      canonicalStopsByLineDir.set(ldKey, {
        stops: sortedStops,
        matchesShape: matchesCanonicalShape,
        headsign: meta.headsign || canonical?.headsign || "",
      });
    }

    // Record compact schedule times per stop
    let lineSched = schedulesByLine.get(meta.line);
    if (!lineSched) {
      lineSched = new Map();
      schedulesByLine.set(meta.line, lineSched);
    }

    for (const item of currentTripStops) {
      if (item.minute === null) continue;
      let stopBuckets = lineSched.get(item.stopId);
      if (!stopBuckets) {
        stopBuckets = {
          weekday: new Set(),
          saturday: new Set(),
          sunday: new Set(),
        };
        lineSched.set(item.stopId, stopBuckets);
      }
      for (const b of meta.buckets) {
        stopBuckets[b].add(item.minute);
      }
    }
  };

  let stopTimeRows = 0;
  await readZipEntryLines(ZIP_PATH, "stop_times.txt", (cols, idx) => {
    const tripId = (cols[idx.trip_id] ?? "").trim();
    if (!tripMeta.has(tripId)) return;
    stopTimeRows++;

    if (tripId !== currentTripId) {
      flushTrip();
      currentTripId = tripId;
      currentTripStops = [];
    }

    const stopId = (cols[idx.stop_id] ?? "").trim();
    if (!stopId || !stopsById.has(stopId)) return;

    const seq = Number(cols[idx.stop_sequence] ?? currentTripStops.length);
    const depTime =
      (cols[idx.departure_time] ?? "").trim() ||
      (cols[idx.arrival_time] ?? "").trim();
    const minute = parseGtfsTimeToMinute(depTime);

    currentTripStops.push({
      stopId,
      seq: Number.isFinite(seq) ? seq : currentTripStops.length,
      minute,
    });
  });
  flushTrip();
  console.log(`Processed ${stopTimeRows} bus stop_times rows`);

  // 8. Assemble and write lightweight per-line JSON files
  fs.rmSync(LINES_OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(LINES_OUT_DIR, { recursive: true });

  const routesIndex = [];
  const stopToLines = new Map(); // stopId -> { id, name, lat, lng, lines: Set<string> }
  const graphStopIdx = new Map(); // stopId -> integer index
  const graphStops = []; // [id, name, lat, lng]
  const graphPatterns = []; // { line, slug, dirId, headsign, color, mode, stops: [stopIdx, distKm][] }
  let totalStopsIndexed = 0;

  for (const group of lineGroups.values()) {
    const directions = [];
    const uniqueStopIds = new Set();

    for (const dirKey of ["0", "1"]) {
      const ldKey = `${group.line}|${dirKey}`;
      const canonStopEntry = canonicalStopsByLineDir.get(ldKey);
      const canonShapeEntry = canonicalShapeByLineDir.get(ldKey);
      if (!canonStopEntry && !canonShapeEntry) continue;

      const shape =
        (canonShapeEntry?.shapeId &&
          simplifiedShapes.get(canonShapeEntry.shapeId)) ||
        [];

      const rawStops = canonStopEntry?.stops ?? [];
      const stops = [];
      let prevDistKm = 0;
      let prevLatLng = null;

      for (let i = 0; i < rawStops.length; i++) {
        const stopInfo = stopsById.get(rawStops[i].stopId);
        if (!stopInfo) continue;
        uniqueStopIds.add(stopInfo.id);

        let stopEntry = stopToLines.get(stopInfo.id);
        if (!stopEntry) {
          stopEntry = {
            id: stopInfo.id,
            name: stopInfo.name,
            lat: stopInfo.lat,
            lng: stopInfo.lng,
            lines: new Set(),
          };
          stopToLines.set(stopInfo.id, stopEntry);
        }
        stopEntry.lines.add(group.line);

        let distKm = prevDistKm;
        if (shape.length >= 2) {
          const proj = projectDistAlongShapeKm(stopInfo.lat, stopInfo.lng, shape);
          if (proj && proj.distAlongKm >= prevDistKm - 0.15) {
            distKm = Math.max(prevDistKm, proj.distAlongKm);
          } else if (prevLatLng) {
            distKm =
              prevDistKm +
              haversineKm(prevLatLng[0], prevLatLng[1], stopInfo.lat, stopInfo.lng);
          }
        } else if (prevLatLng) {
          distKm =
            prevDistKm +
            haversineKm(prevLatLng[0], prevLatLng[1], stopInfo.lat, stopInfo.lng);
        }

        prevDistKm = distKm;
        prevLatLng = [stopInfo.lat, stopInfo.lng];

        stops.push({
          id: stopInfo.id,
          code: stopInfo.code,
          name: stopInfo.name,
          lat: stopInfo.lat,
          lng: stopInfo.lng,
          seq: i + 1,
          distKm: Math.round(distKm * 1000) / 1000,
        });
      }

      if (stops.length === 0 && shape.length === 0) continue;

      let totalDistKm = prevDistKm;
      if (shape.length >= 2) {
        let shapeLen = 0;
        for (let i = 0; i < shape.length - 1; i++) {
          shapeLen += haversineKm(
            shape[i][0],
            shape[i][1],
            shape[i + 1][0],
            shape[i + 1][1]
          );
        }
        totalDistKm = Math.max(totalDistKm, shapeLen);
      }

      directions.push({
        directionId: dirKey,
        headsign:
          canonStopEntry?.headsign ||
          canonShapeEntry?.headsign ||
          group.longName,
        shape,
        stops,
        totalDistKm: Math.round(totalDistKm * 100) / 100,
      });

      if (stops.length >= 2) {
        const compactStops = stops.map((s) => {
          let sIdx = graphStopIdx.get(s.id);
          if (sIdx === undefined) {
            sIdx = graphStops.length;
            graphStopIdx.set(s.id, sIdx);
            graphStops.push([s.id, s.name, s.lat, s.lng]);
          }
          return [sIdx, Math.round(s.distKm * 100) / 100];
        });
        graphPatterns.push({
          line: group.line,
          slug: group.slug,
          dirId: dirKey,
          headsign:
            canonStopEntry?.headsign ||
            canonShapeEntry?.headsign ||
            group.longName,
          color: group.color,
          mode: group.mode,
          stops: compactStops,
        });
      }
    }

    if (directions.length === 0) continue;

    // Build compact schedules object only for canonical stops of this line
    const lineSchedMap = schedulesByLine.get(group.line);
    const schedules = Object.create(null);
    if (lineSchedMap) {
      for (const stopId of uniqueStopIds) {
        const b = lineSchedMap.get(stopId);
        if (!b) continue;
        const entry = {};
        if (b.weekday.size > 0) {
          entry.weekday = Array.from(b.weekday).sort((x, y) => x - y);
        }
        if (b.saturday.size > 0) {
          entry.saturday = Array.from(b.saturday).sort((x, y) => x - y);
        }
        if (b.sunday.size > 0) {
          entry.sunday = Array.from(b.sunday).sort((x, y) => x - y);
        }
        if (Object.keys(entry).length > 0) {
          schedules[stopId] = entry;
        }
      }
    }

    const lineDetail = {
      line: group.line,
      slug: group.slug,
      longName: group.longName,
      routeIds: Array.from(group.routeIds).sort(),
      color: group.color,
      mode: group.mode,
      directions,
      schedules,
    };

    fs.writeFileSync(
      path.join(LINES_OUT_DIR, `${group.slug}.json`),
      JSON.stringify(lineDetail)
    );

    routesIndex.push({
      line: group.line,
      slug: group.slug,
      longName: group.longName,
      routeIds: lineDetail.routeIds,
      color: group.color,
      mode: group.mode,
      stopCount: uniqueStopIds.size,
    });
    totalStopsIndexed += uniqueStopIds.size;
  }

  // Sort routes naturally (numeric first, then alpha: 100, 104, ..., 474, SV474)
  routesIndex.sort((a, b) =>
    a.line.localeCompare(b.line, "pt-BR", { numeric: true, sensitivity: "base" })
  );

  fs.writeFileSync(
    path.join(OUT_DIR, "routes-index.json"),
    JSON.stringify(routesIndex)
  );
  fs.writeFileSync(
    path.join(OUT_DIR, "route-id-map.json"),
    JSON.stringify(routeIdToLine)
  );
  fs.writeFileSync(
    path.join(OUT_DIR, "brt-lines.json"),
    JSON.stringify(Array.from(brtLinesSet).sort())
  );
  const stopsIndex = Array.from(stopToLines.values()).map((s) => [
    s.id,
    s.name,
    s.lat,
    s.lng,
    Array.from(s.lines),
  ]);
  fs.writeFileSync(
    path.join(OUT_DIR, "stops-index.json"),
    JSON.stringify(stopsIndex)
  );

  // Merge MetrôRio & SuperVia rail stations/lines into routing-graph.json
  const railNetworkPath = path.resolve(
    process.cwd(),
    "src/data/rio-rail-network.json"
  );
  if (fs.existsSync(railNetworkPath)) {
    const railData = JSON.parse(fs.readFileSync(railNetworkPath, "utf8"));
    let railPatternCount = 0;
    for (const railLine of railData.lines ?? []) {
      const addDirection = (stopsList, dirId, headsign) => {
        let cumDistKm = 0;
        const compactStops = [];
        for (let i = 0; i < stopsList.length; i++) {
          const st = stopsList[i];
          if (i > 0) {
            cumDistKm +=
              haversineKm(
                stopsList[i - 1].lat,
                stopsList[i - 1].lng,
                st.lat,
                st.lng
              ) * 1.12;
          }
          let sIdx = graphStopIdx.get(st.id);
          if (sIdx === undefined) {
            sIdx = graphStops.length;
            graphStopIdx.set(st.id, sIdx);
            graphStops.push([st.id, st.name, st.lat, st.lng]);
          }
          compactStops.push([sIdx, Math.round(cumDistKm * 100) / 100]);
        }
        graphPatterns.push({
          line: railLine.line,
          slug: railLine.slug,
          dirId,
          headsign,
          color: railLine.color,
          mode: railLine.mode,
          stops: compactStops,
        });
        railPatternCount++;
      };

      addDirection(railLine.stops, "0", railLine.headsign0);
      addDirection(railLine.stops.slice().reverse(), "1", railLine.headsign1);
    }
    console.log(
      `Merged ${railPatternCount} MetrôRio & SuperVia directions into routing-graph.json`
    );
  }

  fs.writeFileSync(
    path.join(OUT_DIR, "routing-graph.json"),
    JSON.stringify({ stops: graphStops, patterns: graphPatterns })
  );
  fs.writeFileSync(
    path.join(OUT_DIR, "meta.json"),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        sourceUrl: GTFS_SCHEDULE_URL,
        lineCount: routesIndex.length,
        routeIdCount: Object.keys(routeIdToLine).length,
        totalLineStopPairs: totalStopsIndexed,
      },
      null,
      2
    )
  );

  const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(
    `Done in ${elapsed}s! Indexed ${routesIndex.length} lines into public/gtfs/`
  );
}

main().catch((err) => {
  console.error("GTFS indexing failed:", err);
  process.exit(1);
});
