import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-static";

let cachedWorkerBytes: Buffer | null = null;

function getWorkerBytes(): Buffer {
  if (!cachedWorkerBytes) {
    const workerPath = path.resolve(
      process.cwd(),
      "node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs"
    );
    cachedWorkerBytes = fs.readFileSync(workerPath);
  }
  return cachedWorkerBytes;
}

export async function GET() {
  const bytes = getWorkerBytes();
  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
