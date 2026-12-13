"use client";

import { useCallback, useMemo, useState } from "react";
import MediaManager, { type Media } from "./media-manager";
import PublicidadDetallada from "./publicidad-detallada";
import VideoModeloIA from "./video-modelo-ia";
import type { ProductoParaPublicidad } from "@/lib/publicidad-detallada";

// Fotos del producto + "Publicidad detallada": lo recién subido aparece enseguida
// para armar el aviso, y el aviso guardado aparece en las fotos.
export default function MediosProducto({
  productoId,
  inicial,
  datosPublicidad,
}: {
  productoId: string;
  inicial: Media[];
  datosPublicidad: ProductoParaPublicidad;
}) {
  const [base, setBase] = useState<Media[]>(inicial);
  const [version, setVersion] = useState(0);
  const [media, setMedia] = useState<Media[]>(inicial);

  const recargar = useCallback(async () => {
    const r = await fetch(`/api/productos/${productoId}/media`, { cache: "no-store" });
    if (!r.ok) return;
    const data: Media[] = await r.json();
    setBase(data);
    setMedia(data);
    setVersion((v) => v + 1);
  }, [productoId]);

  // Para el aviso se usan solo fotos reales (no lo generado por IA).
  const fotosReales = useMemo(
    () => media.filter((m) => m.tipo === "FOTO" && m.aprobado !== false && m.origen !== "IA"),
    [media]
  );
  // Para arrancar el clip de IA sirve cualquier foto (mejor una con modelo).
  const todasLasFotos = useMemo(() => media.filter((m) => m.tipo === "FOTO"), [media]);

  return (
    <div className="flex flex-col gap-4">
      <MediaManager key={version} productoId={productoId} inicial={base} onCambio={setMedia} conIA={false} />
      <PublicidadDetallada
        productoId={productoId}
        producto={datosPublicidad}
        fotos={fotosReales}
        onGuardadas={recargar}
      />
      <VideoModeloIA
        productoId={productoId}
        producto={datosPublicidad}
        fotos={todasLasFotos}
        fotosReales={fotosReales}
        onGuardado={recargar}
      />
    </div>
  );
}
