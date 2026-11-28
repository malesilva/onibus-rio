/**
 * Official Rio de Janeiro SPPO Bus Consortium colors (refined, legible tones):
 * - Intersul (prefix A, Zona Sul / Centro): Amarelo (#D99B16)
 * - Internorte (prefix B, Zona Norte): Verde (#2D8A56)
 * - Transcarioca (prefix C, Barra / Jacarepaguá): Azul (#2B6CB0)
 * - Santa Cruz (prefix D, Zona Oeste): Vermelho (#C84242)
 */
export const RIO_CONSORTIUM_COLORS = {
  intersul: "#D99B16",
  internorte: "#2D8A56",
  transcarioca: "#2B6CB0",
  santaCruz: "#C84242",
} as const;

export function getConsortiumColorFromOrdem(ordem?: string): string | null {
  if (!ordem) return null;
  const first = ordem.trim().toUpperCase()[0];
  switch (first) {
    case "A":
      return RIO_CONSORTIUM_COLORS.intersul;
    case "B":
      return RIO_CONSORTIUM_COLORS.internorte;
    case "C":
      return RIO_CONSORTIUM_COLORS.transcarioca;
    case "D":
      return RIO_CONSORTIUM_COLORS.santaCruz;
    default:
      return null;
  }
}

export function resolveLineColor(
  indexedColor?: string,
  ordem?: string
): string {
  if (indexedColor && indexedColor.startsWith("#")) {
    return indexedColor;
  }
  return getConsortiumColorFromOrdem(ordem) ?? RIO_CONSORTIUM_COLORS.transcarioca;
}
