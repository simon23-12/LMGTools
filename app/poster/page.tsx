"use client";

import dynamic from "next/dynamic";
import { ToolShell } from "@/components/ToolShell";

/* Konva braucht window — der Editor laeuft nur im Browser und kommt
   als eigenes Paket, damit die anderen Werkzeuge nicht mitladen. */
const PosterEditor = dynamic(() => import("@/components/poster/PosterEditor"), {
  ssr: false,
  loading: () => (
    <div className="grid h-[calc(100dvh-4rem)] place-items-center text-muted">Poster wird geladen …</div>
  ),
});

export default function PosterPage() {
  return (
    <ToolShell slug="poster" bleed>
      <PosterEditor />
    </ToolShell>
  );
}
