"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function Actualizar() {
  const router = useRouter();
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={cargando}
        onClick={async () => {
          setCargando(true);
          setError("");
          const r = await fetch("/api/reporte", { method: "POST" });
          const d = await r.json().catch(() => ({}));
          setCargando(false);
          if (!r.ok) setError(d.error || "No se pudo actualizar.");
          router.refresh();
        }}
        className="rounded-md bg-navy text-white text-sm font-semibold px-4 py-2 hover:opacity-90 disabled:opacity-50"
      >
        {cargando ? "Consultando Instagram..." : "↻ Actualizar ahora"}
      </button>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
