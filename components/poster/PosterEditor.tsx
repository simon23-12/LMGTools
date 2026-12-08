"use client";

import { useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { KonvaEventObject, Node as KNode } from "konva/lib/Node";
import type { Stage as KStage } from "konva/lib/Stage";
import type { Line as KLine } from "konva/lib/shapes/Line";
import type { Image as KImageNode } from "konva/lib/shapes/Image";
import type { Transformer as KTransformer } from "konva/lib/shapes/Transformer";
import {
  Image as KImage,
  Layer,
  Line,
  Path,
  Rect,
  Stage,
  Text as KText,
  Transformer,
} from "react-konva";
import { Icon } from "@/components/Icons";
import { Button, Segmented } from "@/components/ui";
import {
  COLLAGEN,
  FARBEN,
  FORMATE,
  FORM_NAMEN,
  FORM_PFADE,
  HINTERGRUENDE,
  LEERES_POSTER,
  VERLAEUFE,
  bildLaden,
  entwurfLaden,
  entwurfSpeichern,
  formPfad,
  fuellZuschnitt,
  istBilddatei,
  istDunkel,
  neueId,
  type BildEl,
  type Collage,
  type Element,
  type FormArt,
  type FormatId,
  type PosterDoc,
  type StrichEl,
  type TextEl,
} from "@/lib/poster";
import { SCHRIFTEN, schriftFamilie, schriftenLaden } from "@/lib/poster-fonts";

/* ---------------------------------------------------------------
   Poster-Editor — Bilder, Collagen, Text, Formen, Malen.
   Ein Konva-Canvas in fester logischer Groesse (A4 = 1200 × 1697),
   der nur fuer die Anzeige skaliert wird. Export rechnet hoch.
----------------------------------------------------------------- */

type Werkzeug = "auswahl" | "stift" | "radierer";
type Popover = "text" | "form" | "emoji" | "collage" | "export" | null;
type Ergebnis = { blob: Blob; name: string; vorschau: string; art: "png" | "a4" | "a3" };

const EMOJIS = [
  "⭐", "❤️", "🔥", "✅", "❌", "❗", "❓", "💡",
  "📌", "🎉", "🌍", "🌱", "☀️", "🌧️", "⚡", "📚",
  "✏️", "🔬", "🎵", "⚽", "🎨", "🏆", "👍", "😀",
];

const STIFT_BREITEN = [4, 8, 16, 32];

/* ------------------------- Verlauf ----------------------------- */

type Zustand = {
  doc: PosterDoc;
  zurueck: PosterDoc[];
  vor: PosterDoc[];
  schluessel: string | null;
  zeit: number;
};

type Aktion =
  | { typ: "laden"; doc: PosterDoc }
  | { typ: "setzen"; aendern: (d: PosterDoc) => PosterDoc; schluessel?: string; jetzt: number }
  | { typ: "zurueck" }
  | { typ: "vor" };

const MAX_VERLAUF = 60;

/**
 * Jede Aenderung landet im Verlauf. Gleichartige Aenderungen kurz
 * hintereinander (Tippen, Regler ziehen) werden zu einem Schritt
 * zusammengefasst — sonst braeuchte "Zurück" hundert Klicks.
 */
function reducer(z: Zustand, a: Aktion): Zustand {
  switch (a.typ) {
    case "laden":
      return { doc: a.doc, zurueck: [], vor: [], schluessel: null, zeit: 0 };
    case "setzen": {
      const neu = a.aendern(z.doc);
      if (neu === z.doc) return z;
      const zusammen =
        a.schluessel !== undefined && a.schluessel === z.schluessel && a.jetzt - z.zeit < 1500;
      return {
        doc: neu,
        zurueck: zusammen ? z.zurueck : [...z.zurueck.slice(-(MAX_VERLAUF - 1)), z.doc],
        vor: [],
        schluessel: a.schluessel ?? null,
        zeit: a.jetzt,
      };
    }
    case "zurueck": {
      if (z.zurueck.length === 0) return z;
      return {
        doc: z.zurueck[z.zurueck.length - 1],
        zurueck: z.zurueck.slice(0, -1),
        vor: [z.doc, ...z.vor],
        schluessel: null,
        zeit: 0,
      };
    }
    case "vor": {
      if (z.vor.length === 0) return z;
      return {
        doc: z.vor[0],
        zurueck: [...z.zurueck, z.doc],
        vor: z.vor.slice(1),
        schluessel: null,
        zeit: 0,
      };
    }
  }
}

function elementeSetzen(
  f: (els: Element[]) => Element[],
  schluessel?: string,
): Aktion {
  return {
    typ: "setzen",
    aendern: (d) => ({ ...d, elemente: f(d.elemente) }),
    schluessel,
    jetzt: Date.now(),
  };
}

function elementAendern(id: string, patch: Partial<Element>, schluessel?: string): Aktion {
  return elementeSetzen(
    (els) => els.map((e) => (e.id === id ? ({ ...e, ...patch } as Element) : e)),
    schluessel,
  );
}

/* ------------------------- Bilder ------------------------------ */

const bildCache = new Map<string, HTMLImageElement>();

function useBild(src: string): HTMLImageElement | null {
  const [, neuZeichnen] = useState(0);
  useEffect(() => {
    if (bildCache.has(src)) return;
    const img = new window.Image();
    img.onload = () => {
      bildCache.set(src, img);
      neuZeichnen((n) => n + 1);
    };
    img.src = src;
  }, [src]);
  return bildCache.get(src) ?? null;
}

type KnotenProps = {
  name: string;
  draggable: boolean;
  listening: boolean;
  onPointerDown: (e: KonvaEventObject<PointerEvent>) => void;
  onDragStart: (e: KonvaEventObject<DragEvent>) => void;
  onDragEnd: (e: KonvaEventObject<DragEvent>) => void;
  onTransformStart: () => void;
  onTransform: (e: KonvaEventObject<Event>) => void;
  onTransformEnd: (e: KonvaEventObject<Event>) => void;
};

function BildKnoten({ el, props }: { el: BildEl; props: KnotenProps }) {
  const img = useBild(el.src);
  const rahmen = el.rahmen === "weiss" ? "#ffffff" : el.rahmen === "schwarz" ? "#121a2e" : undefined;
  const gemeinsam = {
    id: el.id,
    x: el.x,
    y: el.y,
    width: el.w,
    height: el.h,
    rotation: el.rotation,
    cornerRadius: el.ecken,
    stroke: rahmen,
    strokeWidth: rahmen ? Math.max(8, Math.min(el.w, el.h) * 0.035) : 0,
    shadowEnabled: el.schatten,
    shadowColor: "#121a2e",
    shadowBlur: 36,
    shadowOpacity: 0.3,
    shadowOffsetY: 14,
    ...props,
  };
  if (!img) return <Rect {...gemeinsam} fill="#dfe4ec" />;
  return (
    <KImage {...gemeinsam} image={img} crop={fuellZuschnitt(el.natW, el.natH, el.w, el.h)} />
  );
}

/* ------------------------- Editor ------------------------------ */

export default function PosterEditor() {
  const [zustand, dispatch] = useReducer(reducer, {
    doc: LEERES_POSTER,
    zurueck: [],
    vor: [],
    schluessel: null,
    zeit: 0,
  });
  const doc = zustand.doc;
  const F = FORMATE[doc.format];

  const [geladen, setGeladen] = useState(false);
  const [schriftVersion, setSchriftVersion] = useState(0);
  const [auswahl, setAuswahl] = useState<string | null>(null);
  const [werkzeug, setWerkzeug] = useState<Werkzeug>("auswahl");
  const [stift, setStift] = useState({ farbe: "#2c5aa0", breite: 8, marker: false });
  const [popover, setPopover] = useState<Popover>(null);
  const [exportLaeuft, setExportLaeuft] = useState(false);
  const [flaeche, setFlaeche] = useState({ w: 0, h: 0 });
  /** null = Poster eingepasst; sonst Zoom (1 = eingepasst) und Verschiebung in px */
  const [ansicht, setAnsicht] = useState<{ zoom: number; x: number; y: number } | null>(null);
  const [ergebnis, setErgebnis] = useState<Ergebnis | null>(null);
  // Finger statt Maus: groessere Anfasser. Der Editor laeuft nur im Browser.
  const [grob] = useState(() => window.matchMedia("(pointer: coarse)").matches);

  const flaecheRef = useRef<HTMLDivElement>(null);
  const pinchAktiv = useRef(false);
  const pencilGesehen = useRef(false);
  const stageRef = useRef<KStage>(null);
  const trRef = useRef<KTransformer>(null);
  const liveRef = useRef<KLine>(null);
  const zeichnet = useRef<number[] | null>(null);
  const radiert = useRef(false);
  const bildInput = useRef<HTMLInputElement>(null);
  const collageInput = useRef<HTMLInputElement>(null);
  const collageWahl = useRef<Collage | null>(null);
  const textFeld = useRef<HTMLTextAreaElement>(null);

  const gewaehlt = doc.elemente.find((e) => e.id === auswahl) ?? null;
  const hgFarbe = doc.hintergrund.verlauf ? doc.hintergrund.verlauf[0] : doc.hintergrund.farbe;
  const textFarbe = istDunkel(hgFarbe) ? "#ffffff" : "#121a2e";

  /* Entwurf laden, Schriften vorladen */
  useEffect(() => {
    let aktiv = true;
    void entwurfLaden().then((d) => {
      if (!aktiv) return;
      if (d) dispatch({ typ: "laden", doc: d });
      setGeladen(true);
    });
    void schriftenLaden().then(() => {
      if (aktiv) setSchriftVersion((v) => v + 1);
    });
    return () => {
      aktiv = false;
    };
  }, []);

  /* Entwurf sichern — leicht verzoegert, damit Tippen nicht staendig schreibt */
  useEffect(() => {
    if (!geladen) return;
    const t = window.setTimeout(() => void entwurfSpeichern(doc), 700);
    return () => window.clearTimeout(t);
  }, [doc, geladen]);

  /* Groesse der Arbeitsflaeche */
  useEffect(() => {
    const el = flaecheRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setFlaeche({ w: e.contentRect.width, h: e.contentRect.height }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const massstab =
    flaeche.w > 0 ? Math.max(0.05, Math.min((flaeche.w - 40) / F.w, (flaeche.h - 40) / F.h)) : 0;
  const sicht = ansicht
    ? { s: massstab * ansicht.zoom, x: ansicht.x, y: ansicht.y }
    : { s: massstab, x: (flaeche.w - F.w * massstab) / 2, y: (flaeche.h - F.h * massstab) / 2 };

  /* Zwei Finger: zoomen und verschieben. Laeuft direkt auf dem Stage,
     ohne React — erst am Ende der Geste wird die Ansicht gemerkt. */
  const massstabRef = useRef(massstab);
  useEffect(() => {
    massstabRef.current = massstab;
  });
  useEffect(() => {
    const el = flaecheRef.current;
    if (!el) return;
    let start: { dist: number; cx: number; cy: number; s: number; x: number; y: number } | null = null;

    const punkt = (t: Touch) => {
      const r = el.getBoundingClientRect();
      return { x: t.clientX - r.left, y: t.clientY - r.top };
    };

    function beginnen(e: TouchEvent) {
      const stage = stageRef.current;
      if (e.touches.length !== 2 || !stage) return;
      e.preventDefault();
      pinchAktiv.current = true;
      // Was der erste Finger angefangen hat, wird verworfen.
      zeichnet.current = null;
      radiert.current = false;
      liveRef.current?.visible(false);
      trRef.current?.stopTransform();
      stage.find(".element").forEach((n) => {
        if (n.isDragging()) n.stopDrag();
      });
      const a = punkt(e.touches[0]);
      const b = punkt(e.touches[1]);
      start = {
        dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        cx: (a.x + b.x) / 2,
        cy: (a.y + b.y) / 2,
        s: stage.scaleX(),
        x: stage.x(),
        y: stage.y(),
      };
    }

    function bewegen(e: TouchEvent) {
      const stage = stageRef.current;
      if (!start || e.touches.length !== 2 || !stage) return;
      e.preventDefault();
      const a = punkt(e.touches[0]);
      const b = punkt(e.touches[1]);
      const fit = massstabRef.current;
      const s = Math.min(fit * 6, Math.max(fit * 0.6, (start.s * Math.hypot(a.x - b.x, a.y - b.y)) / start.dist));
      const lx = (start.cx - start.x) / start.s;
      const ly = (start.cy - start.y) / start.s;
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      stage.scale({ x: s, y: s });
      stage.position({ x: cx - lx * s, y: cy - ly * s });
      stage.batchDraw();
    }

    function beenden(e: TouchEvent) {
      if (e.touches.length > 0 && start) return;
      const stage = stageRef.current;
      if (start && stage) {
        setAnsicht({ zoom: stage.scaleX() / massstabRef.current, x: stage.x(), y: stage.y() });
      }
      start = null;
      if (e.touches.length === 0) pinchAktiv.current = false;
    }

    // Safari: die eigene Seiten-Zoomgeste auf der Arbeitsflaeche abschalten.
    const blockieren = (e: Event) => e.preventDefault();

    el.addEventListener("touchstart", beginnen, { passive: false });
    el.addEventListener("touchmove", bewegen, { passive: false });
    el.addEventListener("touchend", beenden);
    el.addEventListener("touchcancel", beenden);
    el.addEventListener("gesturestart", blockieren);
    el.addEventListener("gesturechange", blockieren);
    return () => {
      el.removeEventListener("touchstart", beginnen);
      el.removeEventListener("touchmove", bewegen);
      el.removeEventListener("touchend", beenden);
      el.removeEventListener("touchcancel", beenden);
      el.removeEventListener("gesturestart", blockieren);
      el.removeEventListener("gesturechange", blockieren);
    };
  }, []);

  /* Trackpad am Mac: Zwei-Finger-Zoom kommt als Mausrad mit Ctrl */
  function rad(e: KonvaEventObject<WheelEvent>) {
    const stage = stageRef.current;
    if (!stage) return;
    e.evt.preventDefault();
    const s = stage.scaleX();
    if (e.evt.ctrlKey || e.evt.metaKey) {
      const p = stage.getPointerPosition() ?? { x: flaeche.w / 2, y: flaeche.h / 2 };
      const neu = Math.min(massstab * 6, Math.max(massstab * 0.6, s * Math.exp(-e.evt.deltaY * 0.01)));
      const lx = (p.x - stage.x()) / s;
      const ly = (p.y - stage.y()) / s;
      setAnsicht({ zoom: neu / massstab, x: p.x - lx * neu, y: p.y - ly * neu });
    } else if (ansicht) {
      setAnsicht({ ...ansicht, x: ansicht.x - e.evt.deltaX, y: ansicht.y - e.evt.deltaY });
    }
  }

  /* Transformer an das gewaehlte Element haengen */
  useEffect(() => {
    const tr = trRef.current;
    const stage = stageRef.current;
    if (!tr || !stage) return;
    const node = auswahl && werkzeug === "auswahl" ? stage.findOne("#" + auswahl) : undefined;
    tr.nodes(node ? [node] : []);
    tr.getLayer()?.batchDraw();
  }, [auswahl, doc, werkzeug, schriftVersion, massstab]);

  /* ---------------------- Hinzufuegen -------------------------- */

  function hinzufuegen(neue: Element[]) {
    if (neue.length === 0) return;
    dispatch(elementeSetzen((els) => [...els, ...neue]));
    setAuswahl(neue[neue.length - 1].id);
    setWerkzeug("auswahl");
    setPopover(null);
  }

  function textHinzufuegen(art: "titel" | "text") {
    const titel = art === "titel";
    const w = F.w * (titel ? 0.86 : 0.62);
    const el: TextEl = {
      typ: "text",
      id: neueId(),
      x: (F.w - w) / 2,
      y: titel ? F.h * 0.07 : F.h * 0.45,
      rotation: 0,
      w,
      text: titel ? "ÜBERSCHRIFT" : "Hier steht dein Text.",
      schrift: titel ? "bebas" : "inter",
      groesse: titel ? 180 : 52,
      farbe: textFarbe,
      fett: false,
      kursiv: false,
      ausrichtung: titel ? "center" : "left",
      kontur: false,
    };
    // Synchron rendern und noch im Tipp fokussieren — nur dann klappt
    // auf dem iPad die Bildschirmtastatur auf.
    flushSync(() => hinzufuegen([el]));
    textFeld.current?.focus();
    textFeld.current?.select();
  }

  function emojiHinzufuegen(zeichen: string) {
    const w = 240;
    hinzufuegen([
      {
        typ: "text",
        id: neueId(),
        x: (F.w - w) / 2,
        y: F.h / 2 - 100,
        rotation: 0,
        w,
        text: zeichen,
        schrift: "inter",
        groesse: 170,
        farbe: "#121a2e",
        fett: false,
        kursiv: false,
        ausrichtung: "center",
        kontur: false,
      },
    ]);
  }

  function formHinzufuegen(form: FormArt) {
    const w = form === "pfeil" ? 380 : form === "blase" ? 460 : 320;
    const h = form === "pfeil" ? 240 : form === "blase" ? 340 : 320;
    hinzufuegen([
      {
        typ: "form",
        id: neueId(),
        form,
        x: (F.w - w) / 2,
        y: (F.h - h) / 2,
        rotation: 0,
        w,
        h,
        fuellung: form === "blase" ? "#ffffff" : form === "herz" ? "#c23f36" : "#e9942c",
        linie: form === "blase" ? "#121a2e" : "",
        linienBreite: form === "blase" ? 6 : 0,
      },
    ]);
  }

  async function bilderHinzufuegen(dateien: Iterable<File>) {
    const liste = [...dateien].filter(istBilddatei).slice(0, 12);
    // Nacheinander statt parallel: zwoelf Kamerafotos gleichzeitig
    // dekodiert sprengen den Speicher eines aelteren iPads.
    const bilder = [];
    for (const d of liste) {
      const b = await bildLaden(d);
      if (b) bilder.push(b);
    }
    if (liste.length > 0 && bilder.length === 0) {
      window.alert("Dieses Bild konnte nicht geöffnet werden. Versuch es mit einem JPG oder PNG.");
    }
    hinzufuegen(
      bilder.map((b, i) => {
        const f = Math.min((F.w * 0.6) / b.natW, (F.h * 0.45) / b.natH);
        const w = b.natW * f;
        const h = b.natH * f;
        return {
          typ: "bild",
          id: neueId(),
          x: (F.w - w) / 2 + i * 40,
          y: (F.h - h) / 2 + i * 40,
          rotation: 0,
          w,
          h,
          ...b,
          ecken: 0,
          rahmen: "ohne",
          schatten: false,
        } satisfies BildEl;
      }),
    );
  }

  async function collageFuellen(c: Collage, dateien: Iterable<File>) {
    const liste = [...dateien].filter(istBilddatei).slice(0, c.zellen.length);
    const bilder = [];
    for (const d of liste) {
      const b = await bildLaden(d);
      if (b) bilder.push(b);
    }
    const rand = 60;
    const luecke = 20;
    const oben = F.h * (doc.format === "quer" ? 0.22 : 0.2);
    const fw = F.w - 2 * rand;
    const fh = F.h - oben - rand;
    hinzufuegen(
      bilder.map((b, i) => {
        const [zx, zy, zb, zh] = c.zellen[i];
        return {
          typ: "bild",
          id: neueId(),
          x: rand + zx * fw + luecke / 2,
          y: oben + zy * fh + luecke / 2,
          rotation: 0,
          w: zb * fw - luecke,
          h: zh * fh - luecke,
          ...b,
          ecken: 12,
          rahmen: "ohne",
          schatten: false,
        } satisfies BildEl;
      }),
    );
  }

  /* Bilder auch per Einfuegen (Cmd+V) */
  const bilderRef = useRef(bilderHinzufuegen);
  useEffect(() => {
    bilderRef.current = bilderHinzufuegen;
  });
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      const dateien = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
      if (dateien.length === 0) return;
      e.preventDefault();
      void bilderRef.current(dateien);
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  /* ---------------------- Bearbeiten --------------------------- */

  function loeschen(id: string) {
    dispatch(elementeSetzen((els) => els.filter((e) => e.id !== id)));
    setAuswahl(null);
  }

  function duplizieren(id: string) {
    const el = doc.elemente.find((e) => e.id === id);
    if (!el) return;
    const kopie = { ...el, id: neueId(), x: el.x + 40, y: el.y + 40 } as Element;
    hinzufuegen([kopie]);
  }

  function ebene(id: string, richtung: "vorne" | "hinten") {
    dispatch(
      elementeSetzen((els) => {
        const el = els.find((e) => e.id === id);
        if (!el) return els;
        const rest = els.filter((e) => e.id !== id);
        return richtung === "vorne" ? [...rest, el] : [el, ...rest];
      }),
    );
  }

  /* Tastatur: Loeschen, Zurueck, Verschieben */
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const mod = e.metaKey || e.ctrlKey;
      const taste = e.key.toLowerCase();
      if (mod && taste === "z") {
        e.preventDefault();
        dispatch({ typ: e.shiftKey ? "vor" : "zurueck" });
      } else if (mod && taste === "y") {
        e.preventDefault();
        dispatch({ typ: "vor" });
      } else if (e.key === "Escape") {
        setAuswahl(null);
        setPopover(null);
      } else if (auswahl && (e.key === "Delete" || e.key === "Backspace")) {
        e.preventDefault();
        dispatch(elementeSetzen((els) => els.filter((el) => el.id !== auswahl)));
        setAuswahl(null);
      } else if (auswahl && e.key.startsWith("Arrow")) {
        e.preventDefault();
        const schritt = e.shiftKey ? 20 : 2;
        const dx = e.key === "ArrowLeft" ? -schritt : e.key === "ArrowRight" ? schritt : 0;
        const dy = e.key === "ArrowUp" ? -schritt : e.key === "ArrowDown" ? schritt : 0;
        dispatch(
          elementeSetzen(
            (els) => els.map((el) => (el.id === auswahl ? { ...el, x: el.x + dx, y: el.y + dy } : el)),
            "pfeiltasten",
          ),
        );
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [auswahl]);

  /* ---------------------- Malen & Radieren --------------------- */

  function radieren(stage: KStage) {
    const pos = stage.getPointerPosition();
    if (!pos) return;
    const treffer = stage.getIntersection(pos);
    const id = treffer?.id();
    if (!id) return;
    if (doc.elemente.find((e) => e.id === id)?.typ !== "strich") return;
    dispatch(elementeSetzen((els) => els.filter((e) => e.id !== id), "radieren"));
  }

  function stageDown(e: KonvaEventObject<PointerEvent>) {
    const stage = e.target.getStage();
    if (!stage || pinchAktiv.current || e.evt.isPrimary === false) return;
    if (werkzeug === "stift") {
      // Sobald ein Apple Pencil malt, malen Finger und Handballen nicht mehr.
      if (e.evt.pointerType === "pen") pencilGesehen.current = true;
      else if (e.evt.pointerType === "touch" && pencilGesehen.current) return;
      const p = stage.getRelativePointerPosition();
      const l = liveRef.current;
      if (!p || !l) return;
      zeichnet.current = [p.x, p.y, p.x + 0.1, p.y];
      l.points(zeichnet.current);
      l.stroke(stift.farbe);
      l.strokeWidth(stift.breite);
      l.opacity(stift.marker ? 0.4 : 1);
      l.visible(true);
      l.getLayer()?.batchDraw();
      return;
    }
    if (werkzeug === "radierer") {
      radiert.current = true;
      radieren(stage);
      return;
    }
    if (e.target === stage || e.target.name() === "hintergrund") {
      setAuswahl(null);
      setPopover(null);
    }
  }

  function stageMove(e: KonvaEventObject<PointerEvent>) {
    const stage = e.target.getStage();
    if (!stage || pinchAktiv.current || e.evt.isPrimary === false) return;
    if (zeichnet.current) {
      const p = stage.getRelativePointerPosition();
      if (!p) return;
      zeichnet.current.push(p.x, p.y);
      liveRef.current?.points(zeichnet.current);
      liveRef.current?.getLayer()?.batchDraw();
    } else if (radiert.current) {
      radieren(stage);
    }
  }

  function stageUp(e: KonvaEventObject<PointerEvent>) {
    if (e.evt.isPrimary === false) return;
    radiert.current = false;
    const punkte = zeichnet.current;
    zeichnet.current = null;
    if (!punkte) return;
    liveRef.current?.visible(false);
    liveRef.current?.getLayer()?.batchDraw();
    const strich: StrichEl = {
      typ: "strich",
      id: neueId(),
      x: 0,
      y: 0,
      rotation: 0,
      punkte,
      farbe: stift.farbe,
      breite: stift.breite,
      marker: stift.marker,
      scaleX: 1,
      scaleY: 1,
    };
    dispatch(elementeSetzen((els) => [...els, strich]));
  }

  /* ---------------------- Transformieren ----------------------- */

  function transformLive(el: Element, node: KNode) {
    if (el.typ === "text") {
      const anker = trRef.current?.getActiveAnchor();
      if (anker === "middle-left" || anker === "middle-right") {
        node.width(Math.max(40, node.width() * node.scaleX()));
        node.scaleX(1);
      }
    } else if (el.typ === "bild") {
      // Seitenanker schneiden zu statt zu verzerren.
      const img = node as KImageNode;
      const w = Math.max(20, img.width() * img.scaleX());
      const h = Math.max(20, img.height() * img.scaleY());
      img.scaleX(1);
      img.scaleY(1);
      img.width(w);
      img.height(h);
      img.crop(fuellZuschnitt(el.natW, el.natH, w, h));
    }
  }

  function transformEnde(el: Element, node: KNode) {
    const sx = node.scaleX();
    const sy = node.scaleY();
    const basis = { x: node.x(), y: node.y(), rotation: node.rotation() };
    switch (el.typ) {
      case "text":
        node.scaleX(1);
        node.scaleY(1);
        dispatch(
          elementAendern(el.id, {
            ...basis,
            w: Math.max(40, node.width() * sx),
            groesse: Math.max(8, Math.round(el.groesse * sy)),
          }),
        );
        break;
      case "bild":
        node.scaleX(1);
        node.scaleY(1);
        dispatch(
          elementAendern(el.id, {
            ...basis,
            w: Math.max(20, node.width() * sx),
            h: Math.max(20, node.height() * sy),
          }),
        );
        break;
      case "form":
        node.scaleX(1);
        node.scaleY(1);
        dispatch(elementAendern(el.id, { ...basis, w: Math.max(16, el.w * sx), h: Math.max(16, el.h * sy) }));
        break;
      case "strich":
        dispatch(elementAendern(el.id, { ...basis, scaleX: sx, scaleY: sy }));
        break;
    }
  }

  function knotenProps(el: Element): KnotenProps {
    return {
      name: "element",
      draggable: werkzeug === "auswahl",
      listening: werkzeug !== "stift",
      onPointerDown: (e) => {
        // Der zweite Finger einer Zoomgeste waehlt nichts aus.
        if (werkzeug === "auswahl" && e.evt.isPrimary !== false && !pinchAktiv.current) setAuswahl(el.id);
      },
      onDragStart: (e) => {
        if (pinchAktiv.current) e.target.stopDrag();
      },
      onDragEnd: (e) => {
        const node = e.target;
        if (pinchAktiv.current) {
          // Von der Zoomgeste abgebrochen — Element bleibt, wo es war.
          node.position({ x: el.x, y: el.y });
          return;
        }
        if (node.x() === el.x && node.y() === el.y) return;
        dispatch(elementAendern(el.id, { x: node.x(), y: node.y() }));
      },
      onTransformStart: () => {
        if (pinchAktiv.current) trRef.current?.stopTransform();
      },
      onTransform: (e) => transformLive(el, e.target),
      onTransformEnd: (e) => transformEnde(el, e.target),
    };
  }

  function knoten(el: Element) {
    const props = knotenProps(el);
    switch (el.typ) {
      case "bild":
        return <BildKnoten key={el.id} el={el} props={props} />;
      case "text": {
        const stil = el.fett && el.kursiv ? "italic bold" : el.fett ? "bold" : el.kursiv ? "italic" : "normal";
        return (
          <KText
            key={`${el.id}-${schriftVersion}`}
            id={el.id}
            x={el.x}
            y={el.y}
            rotation={el.rotation}
            width={el.w}
            text={el.text}
            fontFamily={schriftFamilie(el.schrift)}
            fontSize={el.groesse}
            fontStyle={stil}
            fill={el.farbe}
            align={el.ausrichtung}
            lineHeight={1.15}
            stroke={el.kontur ? (istDunkel(el.farbe) ? "#ffffff" : "#121a2e") : undefined}
            strokeWidth={el.kontur ? Math.max(2, el.groesse * 0.09) : 0}
            fillAfterStrokeEnabled
            lineJoin="round"
            onDblClick={() => textFeld.current?.focus()}
            onDblTap={() => textFeld.current?.focus()}
            {...props}
          />
        );
      }
      case "form":
        return (
          <Path
            key={el.id}
            id={el.id}
            x={el.x}
            y={el.y}
            rotation={el.rotation}
            data={formPfad(el.form, el.w, el.h)}
            fill={el.fuellung || undefined}
            stroke={el.linie || undefined}
            strokeWidth={el.linie ? el.linienBreite : 0}
            lineJoin="round"
            // Auch eine reine Randform soll sich im Inneren antippen lassen.
            hitFunc={(ctx, shape) => {
              ctx.beginPath();
              ctx.rect(0, 0, el.w, el.h);
              ctx.closePath();
              ctx.fillStrokeShape(shape);
            }}
            {...props}
          />
        );
      case "strich":
        return (
          <Line
            key={el.id}
            id={el.id}
            x={el.x}
            y={el.y}
            rotation={el.rotation}
            scaleX={el.scaleX}
            scaleY={el.scaleY}
            points={el.punkte}
            stroke={el.farbe}
            strokeWidth={el.breite}
            opacity={el.marker ? 0.4 : 1}
            lineCap="round"
            lineJoin="round"
            tension={0.3}
            // Mit dem Finger treffbar: mindestens ~30 px auf dem Bildschirm
            hitStrokeWidth={Math.max(el.breite, 30 / Math.max(0.01, sicht.s * Math.max(el.scaleX, el.scaleY)))}
            {...props}
          />
        );
    }
  }

  /* ---------------------- Export ------------------------------- */

  function dateiname(): string {
    const text = doc.elemente.find((e): e is TextEl => e.typ === "text" && /\w/.test(e.text));
    const roh = text?.text.split("\n")[0].trim().slice(0, 40) ?? "";
    const sauber = roh
      .replace(/[^\p{L}\p{N} _-]/gu, "")
      .trim()
      .replace(/\s+/g, "-")
      .toLowerCase();
    return sauber || "poster";
  }

  async function exportieren(art: "png" | "a4" | "a3") {
    const stage = stageRef.current;
    if (!stage || exportLaeuft) return;
    setExportLaeuft(true);
    setPopover(null);
    setAuswahl(null);
    trRef.current?.nodes([]);
    // Kurz auf Massstab 1 stellen und synchron rendern: So kommt immer das
    // ganze Poster heraus, egal wie weit gerade hineingezoomt ist.
    const vorher = { s: stage.scaleX(), x: stage.x(), y: stage.y() };
    let canvas: HTMLCanvasElement;
    // Faktor auf die logische Groesse: A4 → 2400 × 3394 px (≈ 290 dpi).
    // A3 bleibt mit 3000 × 4243 unter der Canvas-Grenze von iPad-Safari.
    const faktor = art === "a3" ? 2.5 : 2;
    try {
      stage.scale({ x: 1, y: 1 });
      stage.position({ x: 0, y: 0 });
      canvas = stage.toCanvas({ x: 0, y: 0, width: F.w, height: F.h, pixelRatio: faktor });
    } finally {
      stage.scale({ x: vorher.s, y: vorher.s });
      stage.position({ x: vorher.x, y: vorher.y });
      stage.batchDraw();
    }
    try {
      const name = dateiname();
      if (art === "png") {
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
        if (!blob) throw new Error("leer");
        setErgebnis({ blob, name: `${name}.png`, vorschau: URL.createObjectURL(blob), art });
      } else {
        const { jsPDF } = await import("jspdf");
        const bild = canvas.toDataURL("image/jpeg", 0.92);
        const kurz = art === "a3" ? 297 : 210;
        const lang = art === "a3" ? 420 : 297;
        const [pw, ph] =
          doc.format === "hoch" ? [kurz, lang] : doc.format === "quer" ? [lang, kurz] : [kurz, kurz];
        const pdf = new jsPDF({
          orientation: pw > ph ? "landscape" : "portrait",
          unit: "mm",
          format: [pw, ph],
        });
        pdf.addImage(bild, "JPEG", 0, 0, pw, ph);
        const blob = pdf.output("blob");
        setErgebnis({ blob, name: `${name}.pdf`, vorschau: bild, art });
      }
    } catch {
      window.alert("Der Export hat nicht geklappt. Versuch es noch einmal.");
    } finally {
      // Grosse Canvas sofort freigeben — Safari auf dem iPad hat wenig davon.
      canvas.width = 0;
      canvas.height = 0;
      setExportLaeuft(false);
    }
  }

  function ergebnisSchliessen() {
    if (ergebnis?.vorschau.startsWith("blob:")) URL.revokeObjectURL(ergebnis.vorschau);
    setErgebnis(null);
  }

  /* ---------------------- Anzeige ------------------------------ */

  const hinweis =
    werkzeug === "stift"
      ? "Stift: direkt auf dem Poster malen"
      : werkzeug === "radierer"
        ? "Radierer: über gemalte Striche wischen"
        : gewaehlt
          ? "Ziehen zum Verschieben, Ecken zum Vergrößern und Drehen"
          : "Tippe ein Element an, um es zu bearbeiten";

  const trAnker =
    gewaehlt?.typ === "strich"
      ? ["top-left", "top-right", "bottom-left", "bottom-right"]
      : gewaehlt?.typ === "text"
        ? ["top-left", "top-right", "bottom-left", "bottom-right", "middle-left", "middle-right"]
        : undefined;

  return (
    <div className="relative flex h-[calc(100vh-4rem)] min-h-[520px] touch-manipulation overscroll-none supports-[height:100dvh]:h-[calc(100dvh-4rem)]">
      {/* Werkzeugleiste */}
      <nav className="z-20 flex select-none w-[76px] shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-line bg-surface py-3">
        <Werkzeugknopf icon="cursor" label="Auswahl" aktiv={werkzeug === "auswahl"} onClick={() => { setWerkzeug("auswahl"); setPopover(null); }} />
        <Werkzeugknopf icon="pen" label="Stift" aktiv={werkzeug === "stift"} onClick={() => { setWerkzeug("stift"); setAuswahl(null); setPopover(null); }} />
        <Werkzeugknopf icon="eraser" label="Radierer" aktiv={werkzeug === "radierer"} onClick={() => { setWerkzeug("radierer"); setAuswahl(null); setPopover(null); }} />
        <div className="my-1.5 h-px w-10 bg-line" />
        <Werkzeugknopf icon="type" label="Text" aktiv={popover === "text"} onClick={() => setPopover(popover === "text" ? null : "text")} />
        <Werkzeugknopf icon="image" label="Bild" onClick={() => { setPopover(null); bildInput.current?.click(); }} />
        <Werkzeugknopf icon="collage" label="Collage" aktiv={popover === "collage"} onClick={() => setPopover(popover === "collage" ? null : "collage")} />
        <Werkzeugknopf icon="shapes" label="Formen" aktiv={popover === "form"} onClick={() => setPopover(popover === "form" ? null : "form")} />
        <Werkzeugknopf icon="smile" label="Emoji" aktiv={popover === "emoji"} onClick={() => setPopover(popover === "emoji" ? null : "emoji")} />
      </nav>

      <input
        ref={bildInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) void bilderHinzufuegen(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={collageInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const c = collageWahl.current;
          if (e.target.files && c) void collageFuellen(c, e.target.files);
          e.target.value = "";
        }}
      />

      {/* Ausklapper neben der Leiste */}
      {popover && popover !== "export" ? (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setPopover(null)} />
          <div className="absolute top-3 left-[84px] z-30 w-[300px] rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-lg)]">
            {popover === "text" ? (
              <div className="grid gap-2">
                <button type="button" onClick={() => textHinzufuegen("titel")} className="rounded-xl border border-line px-4 py-3 text-left transition hover:bg-surface-2">
                  <span className="block text-3xl leading-none" style={{ fontFamily: schriftFamilie("bebas") }}>ÜBERSCHRIFT</span>
                  <span className="text-sm text-muted">Groß, für den Titel</span>
                </button>
                <button type="button" onClick={() => textHinzufuegen("text")} className="rounded-xl border border-line px-4 py-3 text-left transition hover:bg-surface-2">
                  <span className="block text-lg">Fließtext</span>
                  <span className="text-sm text-muted">Für Erklärungen und Stichpunkte</span>
                </button>
              </div>
            ) : null}

            {popover === "collage" ? (
              <div>
                <p className="mb-3 text-sm text-muted">Raster wählen, dann die Bilder dazu aussuchen.</p>
                <div className="grid grid-cols-3 gap-2">
                  {COLLAGEN.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      title={c.name}
                      aria-label={c.name}
                      onClick={() => {
                        collageWahl.current = c;
                        setPopover(null);
                        collageInput.current?.click();
                      }}
                      className="relative aspect-[1/1.2] rounded-lg border border-line bg-surface-2 transition hover:border-[var(--accent)]"
                    >
                      {c.zellen.map(([x, y, b, h], i) => (
                        <span
                          key={i}
                          className="absolute rounded-[3px]"
                          style={{
                            left: `${8 + x * 84}%`,
                            top: `${8 + y * 84}%`,
                            width: `calc(${b * 84}% - 3px)`,
                            height: `calc(${h * 84}% - 3px)`,
                            background: "color-mix(in srgb, var(--accent) 45%, transparent)",
                          }}
                        />
                      ))}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {popover === "form" ? (
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(FORM_PFADE) as FormArt[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => formHinzufuegen(f)}
                    className="flex flex-col items-center gap-1 rounded-xl border border-line p-2.5 text-xs text-muted transition hover:bg-surface-2 hover:text-ink"
                  >
                    <svg viewBox="-4 -4 108 108" className="size-10" aria-hidden="true">
                      <path d={FORM_PFADE[f]} fill="var(--accent)" />
                    </svg>
                    {FORM_NAMEN[f]}
                  </button>
                ))}
              </div>
            ) : null}

            {popover === "emoji" ? (
              <div className="grid grid-cols-6 gap-1">
                {EMOJIS.map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => emojiHinzufuegen(z)}
                    className="grid aspect-square place-items-center rounded-lg text-2xl transition hover:bg-surface-2"
                  >
                    {z}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col md:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {/* Leiste ueber dem Poster */}
          <div className="relative z-10 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface px-3">
            <button type="button" onClick={() => dispatch({ typ: "zurueck" })} disabled={zustand.zurueck.length === 0} title="Rückgängig (Cmd+Z)" aria-label="Rückgängig" className="grid size-10 place-items-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-30">
              <Icon name="undo" size={20} />
            </button>
            <button type="button" onClick={() => dispatch({ typ: "vor" })} disabled={zustand.vor.length === 0} title="Wiederholen" aria-label="Wiederholen" className="grid size-10 place-items-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-30">
              <Icon name="redo" size={20} />
            </button>
            <p className="ml-2 hidden min-w-0 flex-1 truncate text-sm text-muted sm:block">{hinweis}</p>
            <div className="ml-auto flex items-center gap-2">
              {ansicht ? (
                <Button variant="outline" size="sm" onClick={() => setAnsicht(null)}>
                  Einpassen
                </Button>
              ) : null}
              <Button variant="primary" icon="download" onClick={() => setPopover(popover === "export" ? null : "export")} disabled={exportLaeuft}>
                {exportLaeuft ? "Exportiere …" : "Speichern"}
              </Button>
            </div>
            {popover === "export" ? (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setPopover(null)} />
                <div className="absolute top-[60px] right-3 z-30 grid w-64 gap-1.5 rounded-2xl border border-line bg-surface p-3 shadow-[var(--shadow-lg)]">
                  <ExportKnopf titel="Bild (PNG)" text="Zum Hochladen und Teilen" onClick={() => void exportieren("png")} />
                  <ExportKnopf titel="PDF in A4" text="Zum Drucken" onClick={() => void exportieren("a4")} />
                  <ExportKnopf titel="PDF in A3" text="Großer Druck, höhere Auflösung" onClick={() => void exportieren("a3")} />
                </div>
              </>
            ) : null}
          </div>

          {/* Arbeitsflaeche */}
          <div
            ref={flaecheRef}
            className="relative min-h-0 flex-1 touch-none overflow-hidden bg-[var(--bg-grain)] select-none [-webkit-touch-callout:none]"
            style={{ cursor: werkzeug === "stift" ? "crosshair" : werkzeug === "radierer" ? "cell" : "default" }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void bilderHinzufuegen(e.dataTransfer.files);
            }}
          >
            {massstab > 0 ? (
              <Stage
                ref={stageRef}
                width={flaeche.w}
                height={flaeche.h}
                scaleX={sicht.s}
                scaleY={sicht.s}
                x={sicht.x}
                y={sicht.y}
                onPointerDown={stageDown}
                onPointerMove={stageMove}
                onPointerUp={stageUp}
                onPointerLeave={stageUp}
                onWheel={rad}
              >
                {/* Papier mit Schatten — liegt ausserhalb des Zuschnitts */}
                <Layer listening={false}>
                  <Rect
                    width={F.w}
                    height={F.h}
                    fill="#ffffff"
                    shadowColor="#000000"
                    shadowBlur={30}
                    shadowOpacity={0.25}
                    shadowOffsetY={8}
                  />
                </Layer>
                {/* Alles, was ueber den Rand ragt, wird abgeschnitten — wie im Export */}
                <Layer clipX={0} clipY={0} clipWidth={F.w} clipHeight={F.h}>
                  <Rect
                    name="hintergrund"
                    width={F.w}
                    height={F.h}
                    fill={doc.hintergrund.verlauf ? undefined : doc.hintergrund.farbe}
                    fillLinearGradientStartPoint={{ x: 0, y: 0 }}
                    fillLinearGradientEndPoint={{ x: F.w * 0.3, y: F.h }}
                    fillLinearGradientColorStops={
                      doc.hintergrund.verlauf
                        ? [0, doc.hintergrund.verlauf[0], 1, doc.hintergrund.verlauf[1]]
                        : undefined
                    }
                  />
                  {doc.elemente.map(knoten)}
                </Layer>
                {/* Eigene Ebene fuer den Strich im Entstehen: nur sie wird
                    beim Malen neu gezeichnet, nicht alle Fotos darunter. */}
                <Layer listening={false} clipX={0} clipY={0} clipWidth={F.w} clipHeight={F.h}>
                  <Line ref={liveRef} visible={false} lineCap="round" lineJoin="round" tension={0.3} />
                </Layer>
                <Layer>
                  <Transformer
                    ref={trRef}
                    rotationSnaps={[0, 90, 180, 270]}
                    rotationSnapTolerance={6}
                    flipEnabled={false}
                    anchorSize={grob ? 24 : 14}
                    anchorCornerRadius={grob ? 12 : 7}
                    anchorStrokeWidth={grob ? 2 : 1}
                    anchorStroke="#2c5aa0"
                    borderStroke="#2c5aa0"
                    borderStrokeWidth={grob ? 2 : 1}
                    rotateAnchorOffset={grob ? 44 : 36}
                    padding={grob ? 8 : 4}
                    enabledAnchors={trAnker}
                    boundBoxFunc={(alt, neu) =>
                      Math.abs(neu.width) < 16 || Math.abs(neu.height) < 16 ? alt : neu
                    }
                  />
                </Layer>
              </Stage>
            ) : null}

            {geladen && doc.elemente.length === 0 ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center px-4">
                <p className="rounded-full bg-surface/90 px-4 py-2 text-center text-sm text-muted shadow-[var(--shadow-md)]">
                  Links Text, Bilder oder eine Collage einfügen — oder mit dem Stift losmalen.
                </p>
              </div>
            ) : null}
          </div>
        </div>

        {/* Eigenschaften */}
        <aside className="max-h-[42%] shrink-0 overflow-y-auto border-t border-line bg-surface md:max-h-none md:w-72 md:border-t-0 md:border-l">
          <div className="grid gap-5 p-4 sm:grid-cols-2 md:block md:space-y-5">
            {gewaehlt?.typ === "text" ? (
              <>
                <Abschnitt titel="Text">
                  <textarea
                    ref={textFeld}
                    value={gewaehlt.text}
                    rows={3}
                    onChange={(e) => dispatch(elementAendern(gewaehlt.id, { text: e.target.value }, `${gewaehlt.id}:text`))}
                    className="w-full resize-y rounded-xl border border-line bg-surface-2 px-3 py-2 text-base text-ink outline-none focus:border-[var(--accent)]"
                  />
                </Abschnitt>
                <Abschnitt titel="Schrift">
                  <div className="grid grid-cols-2 gap-1.5">
                    {SCHRIFTEN.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => dispatch(elementAendern(gewaehlt.id, { schrift: s.id }))}
                        className={`truncate rounded-lg border px-2 py-2 text-[0.95rem] transition ${
                          gewaehlt.schrift === s.id ? "border-[var(--accent)] bg-surface-2" : "border-line hover:bg-surface-2"
                        }`}
                        style={{ fontFamily: s.familie }}
                      >
                        {s.name}
                      </button>
                    ))}
                  </div>
                </Abschnitt>
                <Abschnitt titel={`Größe · ${gewaehlt.groesse}`}>
                  <Regler wert={gewaehlt.groesse} min={16} max={420} onChange={(v) => dispatch(elementAendern(gewaehlt.id, { groesse: v }, `${gewaehlt.id}:groesse`))} />
                </Abschnitt>
                <Abschnitt titel="Farbe">
                  <Farbwahl wert={gewaehlt.farbe} onChange={(v) => dispatch(elementAendern(gewaehlt.id, { farbe: v }, `${gewaehlt.id}:farbe`))} />
                </Abschnitt>
                <Abschnitt titel="Stil">
                  <div className="flex flex-wrap gap-1.5">
                    <Schalter an={gewaehlt.fett} onClick={() => dispatch(elementAendern(gewaehlt.id, { fett: !gewaehlt.fett }))}>
                      <b>Fett</b>
                    </Schalter>
                    <Schalter an={gewaehlt.kursiv} onClick={() => dispatch(elementAendern(gewaehlt.id, { kursiv: !gewaehlt.kursiv }))}>
                      <i>Kursiv</i>
                    </Schalter>
                    <Schalter an={gewaehlt.kontur} onClick={() => dispatch(elementAendern(gewaehlt.id, { kontur: !gewaehlt.kontur }))}>
                      Kontur
                    </Schalter>
                  </div>
                  <div className="mt-2">
                    <Segmented
                      size="sm"
                      value={gewaehlt.ausrichtung}
                      onChange={(v) => dispatch(elementAendern(gewaehlt.id, { ausrichtung: v }))}
                      options={[
                        { value: "left", label: "Links" },
                        { value: "center", label: "Mitte" },
                        { value: "right", label: "Rechts" },
                      ]}
                    />
                  </div>
                </Abschnitt>
              </>
            ) : null}

            {gewaehlt?.typ === "bild" ? (
              <>
                <Abschnitt titel="Rahmen">
                  <Segmented
                    size="sm"
                    value={gewaehlt.rahmen}
                    onChange={(v) => dispatch(elementAendern(gewaehlt.id, { rahmen: v }))}
                    options={[
                      { value: "ohne", label: "Ohne" },
                      { value: "weiss", label: "Weiß" },
                      { value: "schwarz", label: "Schwarz" },
                    ]}
                  />
                </Abschnitt>
                <Abschnitt titel="Runde Ecken">
                  <Regler wert={gewaehlt.ecken} min={0} max={Math.round(Math.min(gewaehlt.w, gewaehlt.h) / 2)} onChange={(v) => dispatch(elementAendern(gewaehlt.id, { ecken: v }, `${gewaehlt.id}:ecken`))} />
                </Abschnitt>
                <Abschnitt titel="Effekt">
                  <Schalter an={gewaehlt.schatten} onClick={() => dispatch(elementAendern(gewaehlt.id, { schatten: !gewaehlt.schatten }))}>
                    Schatten
                  </Schalter>
                </Abschnitt>
                <p className="text-sm leading-relaxed text-muted">
                  Tipp: Mit den Anfassern an den Seiten schneidest du das Bild zu, ohne es zu verzerren.
                </p>
              </>
            ) : null}

            {gewaehlt?.typ === "form" ? (
              <>
                <Abschnitt titel="Füllung">
                  <Farbwahl wert={gewaehlt.fuellung} keine onChange={(v) => dispatch(elementAendern(gewaehlt.id, { fuellung: v }, `${gewaehlt.id}:fuellung`))} />
                </Abschnitt>
                <Abschnitt titel="Rand">
                  <Farbwahl
                    wert={gewaehlt.linie}
                    keine
                    onChange={(v) =>
                      dispatch(
                        elementAendern(
                          gewaehlt.id,
                          { linie: v, linienBreite: v && gewaehlt.linienBreite === 0 ? 6 : gewaehlt.linienBreite },
                          `${gewaehlt.id}:linie`,
                        ),
                      )
                    }
                  />
                  {gewaehlt.linie ? (
                    <div className="mt-3">
                      <Regler wert={gewaehlt.linienBreite} min={1} max={30} onChange={(v) => dispatch(elementAendern(gewaehlt.id, { linienBreite: v }, `${gewaehlt.id}:breite`))} />
                    </div>
                  ) : null}
                </Abschnitt>
              </>
            ) : null}

            {gewaehlt?.typ === "strich" ? (
              <>
                <Abschnitt titel="Farbe">
                  <Farbwahl wert={gewaehlt.farbe} onChange={(v) => dispatch(elementAendern(gewaehlt.id, { farbe: v }, `${gewaehlt.id}:farbe`))} />
                </Abschnitt>
                <Abschnitt titel={`Strichstärke · ${gewaehlt.breite}`}>
                  <Regler wert={gewaehlt.breite} min={2} max={80} onChange={(v) => dispatch(elementAendern(gewaehlt.id, { breite: v }, `${gewaehlt.id}:breite`))} />
                </Abschnitt>
              </>
            ) : null}

            {gewaehlt ? (
              <Abschnitt titel="Anordnen">
                <div className="grid grid-cols-2 gap-1.5">
                  <Button size="sm" variant="outline" icon="front" onClick={() => ebene(gewaehlt.id, "vorne")}>Nach vorne</Button>
                  <Button size="sm" variant="outline" icon="behind" onClick={() => ebene(gewaehlt.id, "hinten")}>Nach hinten</Button>
                  <Button size="sm" variant="outline" icon="copy" onClick={() => duplizieren(gewaehlt.id)}>Kopie</Button>
                  <Button size="sm" variant="danger" icon="trash" onClick={() => loeschen(gewaehlt.id)}>Löschen</Button>
                </div>
              </Abschnitt>
            ) : null}

            {!gewaehlt && werkzeug === "stift" ? (
              <>
                <Abschnitt titel="Stiftfarbe">
                  <Farbwahl wert={stift.farbe} onChange={(v) => setStift((s) => ({ ...s, farbe: v }))} />
                </Abschnitt>
                <Abschnitt titel="Strichstärke">
                  <div className="flex gap-1.5">
                    {STIFT_BREITEN.map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setStift((s) => ({ ...s, breite: b }))}
                        aria-label={`Strichstärke ${b}`}
                        className={`grid size-11 place-items-center rounded-lg border transition ${
                          stift.breite === b ? "border-[var(--accent)] bg-surface-2" : "border-line"
                        }`}
                      >
                        <span className="rounded-full bg-ink" style={{ width: 3 + b / 2, height: 3 + b / 2 }} />
                      </button>
                    ))}
                  </div>
                </Abschnitt>
                <Abschnitt titel="Art">
                  <Segmented
                    size="sm"
                    value={stift.marker ? "marker" : "stift"}
                    onChange={(v) =>
                      setStift((s) => ({ ...s, marker: v === "marker", breite: v === "marker" ? Math.max(s.breite, 32) : s.breite }))
                    }
                    options={[
                      { value: "stift", label: "Stift" },
                      { value: "marker", label: "Textmarker" },
                    ]}
                  />
                </Abschnitt>
              </>
            ) : null}

            {!gewaehlt && werkzeug === "radierer" ? (
              <p className="text-sm leading-relaxed text-muted">
                Wische über gemalte Striche, um sie zu löschen. Bilder und Texte löschst du mit der Auswahl.
              </p>
            ) : null}

            {!gewaehlt && werkzeug === "auswahl" ? (
              <>
                <Abschnitt titel="Format">
                  <Segmented<FormatId>
                    size="sm"
                    value={doc.format}
                    onChange={(v) => {
                      dispatch({ typ: "setzen", aendern: (d) => ({ ...d, format: v }), jetzt: Date.now() });
                      setAnsicht(null);
                    }}
                    options={(Object.keys(FORMATE) as FormatId[]).map((f) => ({ value: f, label: FORMATE[f].name }))}
                  />
                </Abschnitt>
                <Abschnitt titel="Hintergrund">
                  <div className="flex flex-wrap gap-1.5">
                    {HINTERGRUENDE.map((h) => (
                      <Farbfeld
                        key={h}
                        farbe={h}
                        aktiv={!doc.hintergrund.verlauf && doc.hintergrund.farbe === h}
                        onClick={() => dispatch({ typ: "setzen", aendern: (d) => ({ ...d, hintergrund: { farbe: h, verlauf: null } }), jetzt: Date.now() })}
                      />
                    ))}
                    {VERLAEUFE.map((v) => (
                      <Farbfeld
                        key={v.join()}
                        farbe={`linear-gradient(160deg, ${v[0]}, ${v[1]})`}
                        aktiv={doc.hintergrund.verlauf?.join() === v.join()}
                        onClick={() => dispatch({ typ: "setzen", aendern: (d) => ({ ...d, hintergrund: { farbe: v[0], verlauf: v } }), jetzt: Date.now() })}
                      />
                    ))}
                  </div>
                  <label className="mt-2 flex items-center gap-2 text-sm text-muted">
                    <input
                      type="color"
                      value={doc.hintergrund.farbe}
                      onChange={(e) => {
                        const farbe = e.target.value;
                        dispatch({ typ: "setzen", aendern: (d) => ({ ...d, hintergrund: { farbe, verlauf: null } }), schluessel: "hg", jetzt: Date.now() });
                      }}
                      className="size-9 cursor-pointer rounded-lg border border-line bg-transparent"
                    />
                    Eigene Farbe
                  </label>
                </Abschnitt>
                <Abschnitt titel="Poster">
                  <Button
                    size="sm"
                    variant="danger"
                    icon="trash"
                    disabled={doc.elemente.length === 0}
                    onClick={() => {
                      if (!window.confirm("Alles löschen und neu anfangen? (Mit Rückgängig kommst du zurück.)")) return;
                      dispatch({ typ: "setzen", aendern: (d) => ({ ...LEERES_POSTER, format: d.format }), jetzt: Date.now() });
                      setAuswahl(null);
                    }}
                  >
                    Neu anfangen
                  </Button>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    Dein Entwurf bleibt automatisch auf diesem Gerät gespeichert.
                  </p>
                </Abschnitt>
              </>
            ) : null}
          </div>
        </aside>
      </div>

      {ergebnis ? <ErgebnisDialog ergebnis={ergebnis} onClose={ergebnisSchliessen} /> : null}
    </div>
  );
}

/* ------------------------- Bausteine --------------------------- */

function Werkzeugknopf({
  icon,
  label,
  aktiv = false,
  onClick,
}: {
  icon: string;
  label: string;
  aktiv?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={aktiv}
      className={`flex w-[64px] flex-col items-center gap-1 rounded-xl py-2 text-[0.7rem] font-medium transition ${
        aktiv ? "" : "text-muted hover:bg-surface-2 hover:text-ink"
      }`}
      style={
        aktiv
          ? { background: "color-mix(in srgb, var(--accent) 14%, transparent)", color: "var(--accent)" }
          : undefined
      }
    >
      <Icon name={icon} size={22} />
      {label}
    </button>
  );
}

function ExportKnopf({ titel, text, onClick }: { titel: string; text: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-xl px-3 py-2.5 text-left transition hover:bg-surface-2">
      <span className="block font-medium">{titel}</span>
      <span className="text-sm text-muted">{text}</span>
    </button>
  );
}

function Abschnitt({ titel, children }: { titel: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-[0.75rem] font-semibold tracking-wide text-muted uppercase">{titel}</h3>
      {children}
    </section>
  );
}

function Regler({
  wert,
  min,
  max,
  onChange,
}: {
  wert: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <input
      type="range"
      min={min}
      max={max}
      value={wert}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-[var(--accent)]"
    />
  );
}

function Schalter({ an, onClick, children }: { an: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={an}
      onClick={onClick}
      className={`h-9 rounded-lg border px-3 text-sm transition ${
        an ? "border-transparent text-white" : "border-line text-ink hover:bg-surface-2"
      }`}
      style={an ? { background: "var(--accent)" } : undefined}
    >
      {children}
    </button>
  );
}

function Farbfeld({ farbe, aktiv, onClick }: { farbe: string; aktiv: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={farbe}
      className={`size-10 shrink-0 rounded-lg border transition ${
        aktiv ? "border-[var(--accent)] ring-2 ring-[var(--accent)]" : "border-line"
      }`}
      style={{ background: farbe }}
    />
  );
}

function Farbwahl({
  wert,
  onChange,
  keine = false,
}: {
  wert: string;
  onChange: (v: string) => void;
  keine?: boolean;
}) {
  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {keine ? (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label="Keine Farbe"
            title="Keine"
            className={`relative size-10 shrink-0 overflow-hidden rounded-lg border bg-surface transition ${
              wert === "" ? "border-[var(--accent)] ring-2 ring-[var(--accent)]" : "border-line"
            }`}
          >
            <span className="absolute top-1/2 left-1/2 h-[2px] w-[140%] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-[var(--alert)]" />
          </button>
        ) : null}
        {FARBEN.map((f) => (
          <Farbfeld key={f} farbe={f} aktiv={wert.toLowerCase() === f} onClick={() => onChange(f)} />
        ))}
        <input
          type="color"
          value={wert || "#000000"}
          onChange={(e) => onChange(e.target.value)}
          title="Eigene Farbe"
          aria-label="Eigene Farbe"
          className="size-10 shrink-0 cursor-pointer rounded-lg border border-line bg-transparent"
        />
      </div>
    </div>
  );
}

/* Nach dem Export: Teilen-Menue des iPads (In Fotos sichern, AirDrop,
   Dateien, andere Apps) — oder klassisch herunterladen. Das Teilen
   braucht einen frischen Tipp, deshalb ein eigener Schritt. */
function ErgebnisDialog({ ergebnis, onClose }: { ergebnis: Ergebnis; onClose: () => void }) {
  const [datei] = useState(
    () => new File([ergebnis.blob], ergebnis.name, { type: ergebnis.blob.type || "application/octet-stream" }),
  );
  const [teilbar] = useState(() => {
    try {
      return typeof navigator.canShare === "function" && navigator.canShare({ files: [datei] });
    } catch {
      return false;
    }
  });

  function herunterladen() {
    const url = URL.createObjectURL(ergebnis.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = ergebnis.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  async function teilen() {
    try {
      await navigator.share({ files: [datei] });
    } catch (e) {
      // Abbrechen im Teilen-Menue ist kein Fehler.
      if ((e as Error).name !== "AbortError") herunterladen();
    }
  }

  const pdf = ergebnis.art !== "png";
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="grid w-full max-w-sm gap-4 rounded-2xl bg-surface p-5 shadow-[var(--shadow-lg)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold">Fertig!</h2>
            <p className="text-sm text-muted">
              {ergebnis.name} · {(ergebnis.blob.size / 1024 / 1024).toFixed(1)} MB
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className="grid size-10 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink"
          >
            <Icon name="x" size={20} />
          </button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- lokale Vorschau, kein Optimieren noetig */}
        <img
          src={ergebnis.vorschau}
          alt="Vorschau des Posters"
          className="mx-auto max-h-[45vh] w-auto rounded-lg border border-line object-contain"
        />
        {teilbar ? (
          <Button variant="primary" size="lg" icon="upload" onClick={() => void teilen()}>
            {pdf ? "Teilen oder in Dateien sichern" : "Teilen oder in Fotos sichern"}
          </Button>
        ) : null}
        <Button variant={teilbar ? "outline" : "primary"} icon="download" onClick={herunterladen}>
          Herunterladen
        </Button>
      </div>
    </div>
  );
}
