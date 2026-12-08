import {
  Bebas_Neue,
  Caveat,
  Fredoka,
  Inter,
  Lora,
  Outfit,
  Pacifico,
  Permanent_Marker,
  Special_Elite,
} from "next/font/google";

/* Schriften fuer den Poster-Editor. Alle stehen unter der Open Font
   License und werden von next/font selbst ausgeliefert — kein Aufruf
   bei Google aus dem Klassenzimmer. preload: false, damit nur die
   Poster-Seite sie laedt, und erst wenn sie gebraucht werden. */

const inter = Inter({ subsets: ["latin"], preload: false });
const outfit = Outfit({ subsets: ["latin"], preload: false });
const lora = Lora({ subsets: ["latin"], preload: false });
const bebas = Bebas_Neue({ subsets: ["latin"], weight: "400", preload: false });
const fredoka = Fredoka({ subsets: ["latin"], preload: false });
const caveat = Caveat({ subsets: ["latin"], preload: false });
const marker = Permanent_Marker({ subsets: ["latin"], weight: "400", preload: false });
const pacifico = Pacifico({ subsets: ["latin"], weight: "400", preload: false });
const elite = Special_Elite({ subsets: ["latin"], weight: "400", preload: false });

export type Schrift = { id: string; name: string; familie: string };

export const SCHRIFTEN: Schrift[] = [
  { id: "inter", name: "Schlicht", familie: inter.style.fontFamily },
  { id: "outfit", name: "Modern", familie: outfit.style.fontFamily },
  { id: "bebas", name: "PLAKAT", familie: bebas.style.fontFamily },
  { id: "lora", name: "Buch", familie: lora.style.fontFamily },
  { id: "fredoka", name: "Rund", familie: fredoka.style.fontFamily },
  { id: "caveat", name: "Handschrift", familie: caveat.style.fontFamily },
  { id: "marker", name: "Edding", familie: marker.style.fontFamily },
  { id: "pacifico", name: "Schwung", familie: pacifico.style.fontFamily },
  { id: "elite", name: "Schreibmaschine", familie: elite.style.fontFamily },
];

export function schriftFamilie(id: string): string {
  return (SCHRIFTEN.find((s) => s.id === id) ?? SCHRIFTEN[0]).familie;
}

/** Laedt alle Schriftschnitte, bevor der Canvas sie braucht. */
export async function schriftenLaden(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  await Promise.all(
    SCHRIFTEN.flatMap((s) =>
      ["400", "700", "italic 400", "italic 700"].map((schnitt) =>
        document.fonts.load(`${schnitt} 40px ${s.familie}`).catch(() => []),
      ),
    ),
  );
}
