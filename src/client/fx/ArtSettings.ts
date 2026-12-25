// One definition for the inspector, saved maps and uniforms. Select values
// are stored as indices so translating a label never changes a saved look.
export type ArtValues = Record<string, number | string>;
export type ArtControl =
  | { type: "toggle"; label: string; value: number }
  | { type: "range"; label: string; value: number; min: number; max: number; step: number }
  | { type: "select"; label: string; value: number; options: string[] }
  | { type: "color"; label: string; value: string };

const range = (label: string, value: number, min: number, max: number, step = 0.01): ArtControl =>
  ({ type: "range", label, value, min, max, step });
const select = (label: string, options: string[], value = 0): ArtControl => ({ type: "select", label, options, value });
const color = (label: string, value: string): ArtControl => ({ type: "color", label, value });

export const artNames = {
  vanGogh: "Van Gogh",
  kuwahara: "Kuwahara · Óleo y acuarela",
  halftone: "Halftone · Cómic CMYK",
  dither: "Dithering · Bayer y paleta"
};
export type ArtId = keyof typeof artNames;

export const artControls: Record<ArtId, Record<string, ArtControl>> = {
  vanGogh: {
    worldAnchor: { type: "toggle", label: "Fijar pinceladas al mundo", value: 0 },
    worldSize: range("Tamaño de pincel (m)", 0.22, 0.03, 2),
    strokeSize: range("Tamaño de pincel (px)", 10, 3, 32, 0.5),
    brushWidth: range("Grosor del trazo", 0.38, 0.15, 0.8),
    brushAngle: range("Dirección base (°)", 15, -180, 180, 1),
    swirl: range("Remolinos", 0.8, 0, 2),
    flowScale: range("Escala del flujo (px)", 110, 30, 500, 1),
    contour: range("Seguir contornos", 0.86, 0, 1),
    pigment: range("Variación de pigmento", 0.52, 0, 1),
    impasto: range("Relieve de las cerdas", 0.56, 0, 1),
    canvasGrain: range("Textura del lienzo", 0.16, 0, 1),
    saturation: range("Saturación", 1.28, 0, 2.5),
    toning: range("Tinte de luces y sombras", 0.24, 0, 1),
    shadowTint: color("Sombras", "#183987"),
    lightTint: color("Luces", "#ffca49"),
    animationSpeed: range("Velocidad del flujo", 0, 0, 2, 0.05)
  },
  kuwahara: {
    kernelMode: select("Variante", ["Clásica", "Anisotrópica"], 1),
    radiusPx: range("Radio (px)", 5, 1, 16, 0.5),
    sampleQuality: select("Muestreo", ["Rápido · 25", "Medio · 49", "Fino · 81"]),
    anisotropy: range("Elongación", 0.68, 0, 1),
    sharpness: range("Selección de bordes", 4, 1, 12, 0.25),
    detail: range("Recuperar detalle", 0.08, 0, 1)
  },
  halftone: {
    patternMode: select("Trama", ["Puntos", "Líneas"]),
    spacingPx: range("Separación (px)", 7, 2, 32, 0.5),
    rotationDeg: range("Giro general (°)", 0, -180, 180, 1),
    cyanAngle: range("Cian (°)", 15, 0, 180, 1),
    magentaAngle: range("Magenta (°)", 75, 0, 180, 1),
    yellowAngle: range("Amarillo (°)", 0, 0, 180, 1),
    keyAngle: range("Negro (°)", 45, 0, 180, 1),
    depthRange: range("Distancia de transición (m)", 60, 1, 500, 1),
    depthScale: range("Escala a distancia", 0.7, 0.35, 2),
    depthTurn: range("Giro a distancia (°)", 4, -45, 45, 0.5),
    misprint: range("Desregistro (px)", 0.45, 0, 5, 0.05),
    inkGain: range("Carga de tinta", 1, 0.3, 2),
    printContrast: range("Contraste de trama", 0.68, 0, 1),
    blackInk: range("Separación de negro", 0.9, 0, 1),
    paperColor: color("Papel", "#fff5dc")
  },
  dither: {
    matrixIndex: select("Matriz Bayer", ["2 × 2", "4 × 4", "8 × 8"], 1),
    pixelSize: range("Tamaño de píxel", 2, 1, 12, 1),
    dithering: range("Fuerza del tramado", 0.9, 0, 1),
    colorMode: select("Cuantización", ["Niveles RGB", "Escala de grises", "Paleta personalizada"]),
    levels: range("Niveles por canal", 5, 2, 32, 1),
    colorCount: range("Colores de la paleta", 8, 2, 8, 1),
    ink0: color("Color 1", "#17172b"), ink1: color("Color 2", "#42365c"),
    ink2: color("Color 3", "#355797"), ink3: color("Color 4", "#2d9c95"),
    ink4: color("Color 5", "#df5363"), ink5: color("Color 6", "#f48f56"),
    ink6: color("Color 7", "#f9cf72"), ink7: color("Color 8", "#fff5dc")
  }
};

export function isArtEffect(id: string): id is ArtId {
  return Object.hasOwn(artNames, id);
}

export function normalizeArt(id: ArtId, input?: ArtValues): ArtValues {
  const values: ArtValues = {};
  for (const [key, control] of Object.entries(artControls[id])) {
    const v = input?.[key];
    if (control.type === "color") {
      values[key] = typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : control.value;
    } else if (typeof v !== "number" || !Number.isFinite(v)) {
      values[key] = control.value;
    } else if (control.type === "toggle") {
      values[key] = v === 1 ? 1 : 0;
    } else if (control.type === "select") {
      values[key] = Number.isInteger(v) && control.options[v] ? v : control.value;
    } else {
      const n = Math.max(control.min, Math.min(control.max, v));
      values[key] = control.step === 1 ? Math.round(n) : n;
    }
  }
  return values;
}
