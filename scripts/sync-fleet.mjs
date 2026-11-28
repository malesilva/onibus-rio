import fs from "node:fs";
import path from "node:path";

const SMTR_FLEET_URL =
  "https://siurblab.rio.rj.gov.br/SMTR/DADOS%20CADASTRAIS/Cadastro%20de%20Veiculos.txt";
const OUT_PATH = path.resolve(process.cwd(), "src/data/fleet-map.json");

function classifyTipoVeiculo(tipoRaw, lotacaoSentado) {
  const tipo = (tipoRaw || "").toUpperCase();

  if (tipo.includes("MINI") || tipo.includes("MICRO")) {
    return "Micro-ônibus";
  }
  if (tipo.includes("MIDI")) {
    return "Midiônibus";
  }
  if (
    tipo.includes("ONIBUS") ||
    tipo.includes("ONBUS") ||
    tipo.includes("ONIB") ||
    tipo.includes("RODOV") ||
    tipo.includes("ROD.") ||
    tipo.includes("PDRON") ||
    tipo.includes("PADRON") ||
    tipo.includes("ARTIC")
  ) {
    return "Convencional";
  }

  // Secondary fallback by seated capacity if tipo_veiculo is unusual
  if (lotacaoSentado > 0 && lotacaoSentado <= 24) return "Micro-ônibus";
  if (lotacaoSentado > 24 && lotacaoSentado <= 33) return "Midiônibus";
  if (lotacaoSentado > 33) return "Convencional";
  return null;
}

function normalizeOrdem(raw) {
  return (raw || "").trim().toUpperCase().replace(/[\s-]+/g, "");
}

async function main() {
  console.log(`Downloading SMTR fleet registry from ${SMTR_FLEET_URL}...`);
  const res = await fetch(SMTR_FLEET_URL, {
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} downloading SMTR fleet registry`);
  }

  const text = await res.text();
  const rows = text.split(/\r?\n/).filter(Boolean);

  const fleetMap = {
    _meta: `Frota oficial SMTR Rio sincronizada em ${new Date().toISOString()} (${SMTR_FLEET_URL})`,
  };

  const stats = {
    "Micro-ônibus": 0,
    Midiônibus: 0,
    Convencional: 0,
  };

  for (const row of rows) {
    const cols = row.split(";");
    if (cols.length < 17) continue;

    const ordem = normalizeOrdem(cols[1]);
    if (!ordem) continue;

    const seated = Number((cols[12] || "").trim()) || 0;
    const fleetClass = classifyTipoVeiculo(cols[16], seated);
    if (!fleetClass) continue;

    fleetMap[ordem] = fleetClass;
    stats[fleetClass]++;
  }

  // Sort keys cleanly for deterministic diffs
  const sorted = { _meta: fleetMap._meta };
  for (const key of Object.keys(fleetMap)
    .filter((k) => k !== "_meta")
    .sort()) {
    sorted[key] = fleetMap[key];
  }

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(sorted, null, 2));

  const total = Object.keys(sorted).length - 1;
  const sizeKb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
  console.log(`Saved ${total} Rio buses to src/data/fleet-map.json (${sizeKb} KB)`);
  console.log("Breakdown:", stats);
}

main().catch((err) => {
  console.error("Failed to sync fleet:", err);
  process.exit(1);
});
