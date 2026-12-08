/* ---------------------------------------------------------------
   Poster — Datenmodell, Formate, Formen und der Entwurfsspeicher.
   Alles bleibt im Browser: Bilder liegen als Data-URL im Entwurf,
   der Entwurf in IndexedDB (localStorage waere fuer Fotos zu klein).
----------------------------------------------------------------- */

export type FormatId = "hoch" | "quer" | "quadrat";

/** Logische Groesse der Arbeitsflaeche. A4-Seitenverhaeltnis 1 : √2. */
export const FORMATE: Record<FormatId, { name: string; w: number; h: number }> = {
  hoch: { name: "Hoch", w: 1200, h: 1697 },
  quer: { name: "Quer", w: 1697, h: 1200 },
  quadrat: { name: "Quadrat", w: 1200, h: 1200 },
};

type Basis = {
  id: string;
  x: number;
  y: number;
  rotation: number;
};

export type Zuschnitt = { x: number; y: number; width: number; height: number };

export type BildEl = Basis & {
  typ: "bild";
  src: string;
  /** natuerliche Bildgroesse — fuer den Zuschnitt "fuellen statt verzerren" */
  natW: number;
  natH: number;
  w: number;
  h: number;
  ecken: number;
  rahmen: "ohne" | "weiss" | "schwarz";
  schatten: boolean;
};

export type TextEl = Basis & {
  typ: "text";
  text: string;
  w: number;
  schrift: string;
  groesse: number;
  farbe: string;
  fett: boolean;
  kursiv: boolean;
  ausrichtung: "left" | "center" | "right";
  kontur: boolean;
};

export type FormArt = "rechteck" | "kreis" | "stern" | "pfeil" | "blase" | "herz";

export type FormEl = Basis & {
  typ: "form";
  form: FormArt;
  w: number;
  h: number;
  fuellung: string;
  linie: string;
  linienBreite: number;
};

export type StrichEl = Basis & {
  typ: "strich";
  punkte: number[];
  farbe: string;
  breite: number;
  marker: boolean;
  scaleX: number;
  scaleY: number;
};

export type Element = BildEl | TextEl | FormEl | StrichEl;

export type Hintergrund = { farbe: string; verlauf: [string, string] | null };

export type PosterDoc = {
  format: FormatId;
  hintergrund: Hintergrund;
  elemente: Element[];
};

export const LEERES_POSTER: PosterDoc = {
  format: "hoch",
  hintergrund: { farbe: "#ffffff", verlauf: null },
  elemente: [],
};

export function neueId(): string {
  return Math.random().toString(36).slice(2, 10);
}

/* --------------------------- Farben ---------------------------- */

export const FARBEN = [
  "#121a2e",
  "#ffffff",
  "#2c5aa0",
  "#4fa3e0",
  "#2f8757",
  "#8cc63f",
  "#f2c230",
  "#e9942c",
  "#c23f36",
  "#e0609a",
  "#7b4fc4",
  "#8a6a4f",
];

export const HINTERGRUENDE = [
  "#ffffff",
  "#fbf6ea",
  "#f2f2f2",
  "#e8eff9",
  "#e6f4ea",
  "#fdf0de",
  "#fde8ef",
  "#efe8fb",
  "#121a2e",
  "#2c5aa0",
];

export const VERLAEUFE: [string, string][] = [
  ["#fdf0de", "#f7c6a3"],
  ["#e8eff9", "#a9c7ef"],
  ["#e6f4ea", "#9fd4b4"],
  ["#efe8fb", "#f3c1d9"],
  ["#1e3f73", "#121a2e"],
];

/** true fuer dunkle Farben — dann bekommt neuer Text Weiss. */
export function istDunkel(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b < 140;
}

/* --------------------------- Formen ---------------------------- */

/** Alle Formen leben in einer 100er-Box und werden nur skaliert. */
export const FORM_PFADE: Record<FormArt, string> = {
  rechteck:
    "M8 0H92A8 8 0 0 1 100 8V92A8 8 0 0 1 92 100H8A8 8 0 0 1 0 92V8A8 8 0 0 1 8 0Z",
  kreis: "M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z",
  stern: sternPfad(),
  pfeil: "M0 32H58V6L100 50L58 94V68H0Z",
  blase:
    "M12 0H88A12 12 0 0 1 100 12V62A12 12 0 0 1 88 74H44L22 98L26 74H12A12 12 0 0 1 0 62V12A12 12 0 0 1 12 0Z",
  herz: "M50 94C22 72 0 54 0 30A25 25 0 0 1 50 16A25 25 0 0 1 100 30C100 54 78 72 50 94Z",
};

export const FORM_NAMEN: Record<FormArt, string> = {
  rechteck: "Rechteck",
  kreis: "Kreis",
  stern: "Stern",
  pfeil: "Pfeil",
  blase: "Sprechblase",
  herz: "Herz",
};

/**
 * Rechnet einen Formpfad auf die echte Groesse um, statt die Form zu
 * skalieren — so bleibt der Rand bei jeder Groesse und jedem Zoom
 * gleich dick. Die Pfade benutzen nur M, H, V, L, C, A und Z.
 */
export function formPfad(form: FormArt, w: number, h: number): string {
  const sx = w / 100;
  const sy = h / 100;
  const teile = FORM_PFADE[form].match(/[A-Za-z]|-?\d*\.?\d+/g) ?? [];
  let befehl = "";
  let n = 0;
  return teile
    .map((t) => {
      if (/[A-Za-z]/.test(t)) {
        befehl = t.toUpperCase();
        n = 0;
        return t;
      }
      const z = Number(t);
      const i = n++;
      let wert = z;
      if (befehl === "H") wert = z * sx;
      else if (befehl === "V") wert = z * sy;
      else if (befehl === "A") {
        const k = i % 7;
        if (k === 0 || k === 5) wert = z * sx;
        else if (k === 1 || k === 6) wert = z * sy;
      } else wert = i % 2 === 0 ? z * sx : z * sy;
      return String(Math.round(wert * 100) / 100);
    })
    .join(" ");
}

function sternPfad(): string {
  const teile: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 50 : 20;
    const winkel = (Math.PI / 5) * i - Math.PI / 2;
    const x = 50 + r * Math.cos(winkel);
    const y = 52 + r * Math.sin(winkel);
    teile.push(`${i === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return teile.join("") + "Z";
}

/* --------------------------- Bilder ---------------------------- */

/** Ausschnitt, der das Feld fuellt, ohne das Bild zu verzerren (wie object-fit: cover). */
export function fuellZuschnitt(natW: number, natH: number, w: number, h: number): Zuschnitt {
  const ziel = w / h;
  const quelle = natW / natH;
  if (quelle > ziel) {
    const breite = natH * ziel;
    return { x: (natW - breite) / 2, y: 0, width: breite, height: natH };
  }
  const hoehe = natW / ziel;
  return { x: 0, y: (natH - hoehe) / 2, width: natW, height: hoehe };
}

/** Bilddateien erkennen — iPads liefern manchmal HEIC oder gar keinen Typ. */
export function istBilddatei(datei: File): boolean {
  return datei.type.startsWith("image/") || /\.(heic|heif|jpe?g|png|webp|gif)$/i.test(datei.name);
}

/**
 * Liest eine Bilddatei und verkleinert sie auf hoechstens 1800 px
 * Kantenlaenge. Grosse iPad-Fotos wuerden sonst den Speicher sprengen.
 *
 * Bewusst ueber ein <img> statt createImageBitmap: So dreht Safari
 * Hochkant-Fotos aus der Kamera richtig herum (EXIF) und kann HEIC lesen.
 */
export async function bildLaden(
  datei: File,
): Promise<{ src: string; natW: number; natH: number } | null> {
  const KANTE = 1800;
  const url = URL.createObjectURL(datei);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const faktor = Math.min(1, KANTE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * faktor));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * faktor));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    // PNG behaelt Transparenz (Sticker, Logos), Fotos werden JPEG.
    const png = datei.type === "image/png" || datei.type === "image/webp" || datei.type === "image/gif";
    const src = png ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.88);
    // Canvas sofort freigeben — Safari auf dem iPad hat wenig Canvas-Speicher.
    canvas.width = 0;
    canvas.height = 0;
    return { src, natW: Math.round(img.naturalWidth * faktor), natH: Math.round(img.naturalHeight * faktor) };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* --------------------------- Collagen -------------------------- */

export type Collage = { id: string; name: string; zellen: [number, number, number, number][] };

/** Zellen in Anteilen (x, y, b, h) der Collage-Flaeche. */
export const COLLAGEN: Collage[] = [
  { id: "2s", name: "2 nebeneinander", zellen: [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]] },
  { id: "2z", name: "2 untereinander", zellen: [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]] },
  {
    id: "3",
    name: "1 groß, 2 klein",
    zellen: [[0, 0, 1, 0.6], [0, 0.6, 0.5, 0.4], [0.5, 0.6, 0.5, 0.4]],
  },
  {
    id: "4",
    name: "2 × 2",
    zellen: [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]],
  },
  {
    id: "5",
    name: "1 groß, 4 klein",
    zellen: [
      [0, 0, 1, 0.55],
      [0, 0.55, 0.5, 0.225],
      [0.5, 0.55, 0.5, 0.225],
      [0, 0.775, 0.5, 0.225],
      [0.5, 0.775, 0.5, 0.225],
    ],
  },
  {
    id: "6",
    name: "2 × 3",
    zellen: [
      [0, 0, 0.5, 1 / 3],
      [0.5, 0, 0.5, 1 / 3],
      [0, 1 / 3, 0.5, 1 / 3],
      [0.5, 1 / 3, 0.5, 1 / 3],
      [0, 2 / 3, 0.5, 1 / 3],
      [0.5, 2 / 3, 0.5, 1 / 3],
    ],
  },
];

/* ------------------------ Entwurfsspeicher --------------------- */

const DB = "lmg-poster";
const STORE = "entwurf";

function oeffnen(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function entwurfLaden(): Promise<PosterDoc | null> {
  try {
    const db = await oeffnen();
    return await new Promise((resolve) => {
      const req = db.transaction(STORE).objectStore(STORE).get("aktuell");
      req.onsuccess = () => resolve((req.result as PosterDoc | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function entwurfSpeichern(doc: PosterDoc): Promise<void> {
  try {
    const db = await oeffnen();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(doc, "aktuell");
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    /* privater Modus o. ae. — der Editor laeuft trotzdem */
  }
}
