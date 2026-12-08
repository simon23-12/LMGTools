export type ToolCategory = "Zeit" | "Klasse" | "Beamer" | "Organisation";

export type Tool = {
  slug: string;
  name: string;
  tagline: string;
  category: ToolCategory;
  accent: string;
  icon: string;
};

/**
 * Zentrale Registry aller Tools. Die Startseite, die Suche und die
 * Favoritenleiste lesen ausschliesslich hier.
 */
export const TOOLS: Tool[] = [
  {
    slug: "timer",
    name: "Timer",
    tagline: "Countdown, Stoppuhr, Intervall",
    category: "Zeit",
    accent: "var(--a-blue)",
    icon: "timer",
  },
  {
    slug: "stundenuhr",
    name: "Stundenuhr",
    tagline: "Wie lange dauert die Stunde noch?",
    category: "Zeit",
    accent: "var(--a-blue)",
    icon: "clock",
  },
  {
    slug: "stationen",
    name: "Stationenlauf",
    tagline: "Rotation mit Gong",
    category: "Zeit",
    accent: "var(--a-teal)",
    icon: "rotate",
  },
  {
    slug: "ampel",
    name: "Lautstärke-Ampel",
    tagline: "Hört mit und zeigt Grün, Gelb, Rot",
    category: "Klasse",
    accent: "var(--a-green)",
    icon: "traffic",
  },
  {
    slug: "phasen",
    name: "Arbeitsphase",
    tagline: "Einzel-, Partner- oder Gruppenarbeit",
    category: "Klasse",
    accent: "var(--a-orange)",
    icon: "phases",
  },
  {
    slug: "gruppen",
    name: "Gruppen",
    tagline: "Einteilen — mit Regeln und Rollen",
    category: "Klasse",
    accent: "var(--a-orange)",
    icon: "groups",
  },
  {
    slug: "mingle",
    name: "Mingle",
    tagline: "Neue Gesprächspartner im Minutentakt",
    category: "Klasse",
    accent: "var(--a-pink)",
    icon: "mingle",
  },
  {
    slug: "vocab-battle",
    name: "Vocab Battle",
    tagline: "Zwei Partner, getrennte Wortlisten, eine Uhr",
    category: "Klasse",
    accent: "var(--a-red)",
    icon: "swords",
  },
  {
    slug: "zufall",
    name: "Wer ist dran?",
    tagline: "Namen ziehen, ohne Wiederholung",
    category: "Klasse",
    accent: "var(--a-violet)",
    icon: "dice",
  },
  {
    slug: "anzeige",
    name: "Großanzeige",
    tagline: "Ein Satz, die ganze Wand",
    category: "Beamer",
    accent: "var(--a-blue)",
    icon: "display",
  },
  {
    slug: "tafel",
    name: "Tafel",
    tagline: "Zeichnen, abdecken, aufdecken",
    category: "Beamer",
    accent: "var(--a-violet)",
    icon: "board",
  },
  {
    slug: "blaetter",
    name: "Arbeitsblätter",
    tagline: "Bis zu sechs Blätter per QR-Code aufs iPad",
    category: "Beamer",
    accent: "var(--a-teal)",
    icon: "qr",
  },
  {
    slug: "qr-link",
    name: "Link als QR-Code",
    tagline: "Adresse eintippen, an die Wand, scannen",
    category: "Beamer",
    accent: "var(--a-blue)",
    icon: "link",
  },
  {
    slug: "galerie",
    name: "Galerie",
    tagline: "Bis zu 32 Plätze, die Klasse legt Bilder und PDFs ab",
    category: "Beamer",
    accent: "var(--a-pink)",
    icon: "grid",
  },
  {
    slug: "poster",
    name: "Poster",
    tagline: "Bilder, Collage, Text und Malen — als PNG oder PDF",
    category: "Klasse",
    accent: "var(--a-orange)",
    icon: "poster",
  },
  {
    slug: "sitzplan",
    name: "Sitzplan",
    tagline: "Ziehen, ablegen, auslosen",
    category: "Organisation",
    accent: "var(--a-teal)",
    icon: "seats",
  },
  {
    slug: "dienste",
    name: "Dienste",
    tagline: "Tafel, Austeilen, Lüften — rotiert",
    category: "Organisation",
    accent: "var(--a-teal)",
    icon: "broom",
  },
  {
    slug: "noten",
    name: "Notenschlüssel",
    tagline: "Punkte zu Note, NRW-Oberstufe",
    category: "Organisation",
    accent: "var(--a-slate)",
    icon: "grades",
  },
  {
    slug: "klassen",
    name: "Klassen",
    tagline: "Listen anlegen — bleibt auf diesem Gerät",
    category: "Organisation",
    accent: "var(--a-slate)",
    icon: "people",
  },
];

export const CATEGORY_ORDER: ToolCategory[] = [
  "Zeit",
  "Klasse",
  "Beamer",
  "Organisation",
];

export const CATEGORY_BLURB: Record<ToolCategory, string> = {
  Zeit: "Alles, was tickt",
  Klasse: "Wer, mit wem, wie laut",
  Beamer: "Für die Wand",
  Organisation: "Der Rest des Alltags",
};

export function toolBySlug(slug: string): Tool | undefined {
  return TOOLS.find((t) => t.slug === slug);
}

export type ExternalLink = {
  url: string;
  name: string;
  tagline: string;
  accent: string;
  icon: string;
};

/**
 * Eigene Web-Anwendungen ausserhalb dieser Seite. Sie liegen auf
 * fremden Servern und oeffnen deshalb bewusst in einem neuen Tab.
 */
export const LINKS: ExternalLink[] = [
  {
    url: "https://youtube-worksheet.vercel.app/",
    name: "YouTube-Arbeitsblatt",
    tagline: "Aus einem Video wird ein Arbeitsblatt",
    accent: "var(--a-red)",
    icon: "display",
  },
  {
    url: "https://ewhgen3.vercel.app/",
    name: "Erwartungshorizont",
    tagline: "Bewertungsraster zu einer Klausur",
    accent: "var(--a-violet)",
    icon: "grades",
  },
  {
    url: "https://examcollection.vercel.app/",
    name: "Klausursammlung",
    tagline: "Klausuren ablegen und wiederfinden",
    accent: "var(--a-blue)",
    icon: "board",
  },
  {
    url: "https://lmgvocab.vercel.app/",
    name: "Vokabeltrainer",
    tagline: "Vokabeln üben, Klasse für Klasse",
    accent: "var(--a-teal)",
    icon: "people",
  },
  {
    url: "https://lmgcode.vercel.app/",
    name: "LMG Code",
    tagline: "Programmieren im Browser",
    accent: "var(--a-orange)",
    icon: "grid",
  },
];
