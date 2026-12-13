"use client";

import { useEffect, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import {
  MAX_FOTOS,
  MAX_VIDEOS,
  TIPOS_FOTO,
  TIPOS_VIDEO,
  tipoDeArchivo,
  mimeDeArchivo,
  maximoPorTipo,
  bytesMaximosPorTipo,
  type TipoMedia,
} from "@/lib/media";

export type Media = {
  id: string;
  tipo: TipoMedia;
  url: string;
  nombre: string | null;
  origen?: "ORIGINAL" | "IA";
  aprobado?: boolean;
};

type Subida = {
  clave: string;
  nombre: string;
  tipo: TipoMedia | null;
  porcentaje: number;
  estado: "esperando" | "subiendo" | "listo" | "error";
  error?: string;
};

function mb(bytes: number) {
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

// Instagram solo acepta fotos JPG de hasta 8 MB. Si la foto es PNG/WEBP o
// pesa más de 8 MB, la convertimos a JPG (máx. 2400 px) antes de subirla.
const LIMITE_JPG_INSTAGRAM = 8 * 1024 * 1024;

async function prepararFoto(archivo: File): Promise<File> {
  if (archivo.type === "image/jpeg" && archivo.size <= LIMITE_JPG_INSTAGRAM) return archivo;
  try {
    const imagen = await createImageBitmap(archivo);
    const escala = Math.min(1, 2400 / Math.max(imagen.width, imagen.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(imagen.width * escala);
    canvas.height = Math.round(imagen.height * escala);
    const ctx = canvas.getContext("2d");
    if (!ctx) return archivo;
    ctx.fillStyle = "#ffffff"; // fondo blanco para PNG con transparencia
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(imagen, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.9));
    if (!blob) return archivo;
    const nombre = archivo.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], nombre, { type: "image/jpeg" });
  } catch {
    return archivo;
  }
}

// ¿La foto ya viene sin fondo (PNG/WEBP con transparencia, por ejemplo hecha
// con "Quitar fondo" de Paint)? Se mira si la mayor parte del borde es transparente.
async function tieneFondoTransparente(archivo: File) {
  if (archivo.type !== "image/png" && archivo.type !== "image/webp") return false;
  try {
    const img = await createImageBitmap(archivo);
    const escala = Math.min(1, 400 / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * escala));
    const h = Math.max(1, Math.round(img.height * escala));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return false;
    ctx.drawImage(img, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    let transparentes = 0;
    let total = 0;
    const mirar = (x: number, y: number) => {
      total++;
      if (d[(y * w + x) * 4 + 3] < 16) transparentes++;
    };
    for (let x = 0; x < w; x++) {
      mirar(x, 0);
      mirar(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      mirar(0, y);
      mirar(w - 1, y);
    }
    return transparentes / total > 0.6;
  } catch {
    return false;
  }
}

function nombreSeguro(nombre: string) {
  return nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .slice(-80);
}

export default function MediaManager({
  productoId,
  inicial,
  onCambio,
  conIA = true,
}: {
  productoId: string;
  inicial: Media[];
  onCambio?: (media: Media[]) => void;
  // En el Catálogo se cargan solo fotos reales: sin la opción de IA.
  conIA?: boolean;
}) {
  const [media, setMedia] = useState<Media[]>(inicial);

  useEffect(() => {
    onCambio?.(media);
  }, [media, onCambio]);
  const [subidas, setSubidas] = useState<Subida[]>([]);
  const [arrastrando, setArrastrando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [esIA, setEsIA] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const fotos = media.filter((m) => m.tipo === "FOTO");
  const videos = media.filter((m) => m.tipo === "VIDEO");

  function actualizarSubida(clave: string, cambios: Partial<Subida>) {
    setSubidas((prev) => prev.map((s) => (s.clave === clave ? { ...s, ...cambios } : s)));
  }

  async function procesarArchivos(lista: FileList | File[]) {
    const archivos = Array.from(lista);
    if (archivos.length === 0) return;

    // Cuántos lugares quedan de cada tipo, contando los que ya están.
    const libres: Record<TipoMedia, number> = {
      FOTO: MAX_FOTOS - fotos.length,
      VIDEO: MAX_VIDEOS - videos.length,
    };

    const nuevas: Subida[] = [];
    const aSubir: { archivo: File; tipo: TipoMedia; clave: string }[] = [];

    for (const archivo of archivos) {
      const clave = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const tipo = tipoDeArchivo(mimeDeArchivo(archivo));
      const base: Subida = { clave, nombre: archivo.name, tipo, porcentaje: 0, estado: "esperando" };

      if (!tipo) {
        nuevas.push({
          ...base,
          estado: "error",
          error: "Formato no admitido. Fotos: JPG, PNG o WEBP. Videos: MP4, MOV o WEBM.",
        });
        continue;
      }
      if (archivo.size > bytesMaximosPorTipo(tipo)) {
        nuevas.push({
          ...base,
          estado: "error",
          error: `Pesa ${mb(archivo.size)}. El máximo es ${mb(bytesMaximosPorTipo(tipo))} por ${
            tipo === "FOTO" ? "foto" : "video"
          }.`,
        });
        continue;
      }
      if (libres[tipo] <= 0) {
        nuevas.push({
          ...base,
          estado: "error",
          error:
            tipo === "FOTO"
              ? `Ya llegaste al máximo de ${MAX_FOTOS} fotos.`
              : `Ya llegaste al máximo de ${MAX_VIDEOS} videos.`,
        });
        continue;
      }
      libres[tipo] -= 1;
      nuevas.push(base);
      aSubir.push({ archivo, tipo, clave });
    }

    setSubidas((prev) => [...nuevas, ...prev.filter((s) => s.estado !== "listo")]);
    if (aSubir.length === 0) return;

    setOcupado(true);
    // De a una, para respetar los límites y no saturar la conexión.
    for (const { archivo: original, tipo, clave } of aSubir) {
      actualizarSubida(clave, { estado: "subiendo" });
      try {
        const archivo = tipo === "FOTO" ? await prepararFoto(original) : original;
        const blob = await upload(
          `productos/${productoId}/${tipo === "FOTO" ? "fotos" : "videos"}/${nombreSeguro(archivo.name)}`,
          archivo,
          {
            access: "public",
            handleUploadUrl: "/api/media/upload",
            clientPayload: JSON.stringify({ productoId, tipo }),
            contentType: mimeDeArchivo(archivo),
            multipart: archivo.size > 8 * 1024 * 1024,
            onUploadProgress: ({ percentage }) =>
              actualizarSubida(clave, { porcentaje: Math.round(percentage) }),
          }
        );

        const res = await fetch(`/api/productos/${productoId}/media`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: blob.url,
            pathname: blob.pathname,
            tipo,
            nombre: archivo.name,
            tamano: archivo.size,
            origen: esIA ? "IA" : "ORIGINAL",
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "No se pudo guardar el archivo.");

        // Foto ya sin fondo: además del JPG (que pide Instagram) se guarda la
        // copia transparente original, para que los avisos usen ese recorte tal
        // cual, gratis y sin pasar por la IA paga.
        if (tipo === "FOTO" && (data as Media)?.id && (await tieneFondoTransparente(original))) {
          try {
            await upload(`productos/${productoId}/foto-pro/${(data as Media).id}-sinfondo.png`, original, {
              access: "public",
              handleUploadUrl: "/api/media/upload",
              clientPayload: JSON.stringify({ productoId, tipo }),
              contentType: original.type,
              multipart: original.size > 8 * 1024 * 1024,
            });
          } catch {
            // Si no se pudo guardar la copia, el aviso usa la edición con IA como siempre.
          }
        }

        setMedia((prev) => [...prev, data as Media]);
        actualizarSubida(clave, { estado: "listo", porcentaje: 100 });
      } catch (e) {
        actualizarSubida(clave, {
          estado: "error",
          error: e instanceof Error ? e.message : "No se pudo subir el archivo.",
        });
      }
    }
    setOcupado(false);
  }

  async function eliminar(m: Media) {
    if (!confirm(`¿Eliminar ${m.tipo === "FOTO" ? "esta foto" : "este video"}?`)) return;
    const res = await fetch(`/api/productos/${productoId}/media/${m.id}`, { method: "DELETE" });
    if (res.ok) {
      setMedia((prev) => prev.filter((x) => x.id !== m.id));
    } else {
      alert("No se pudo eliminar. Probá de nuevo.");
    }
  }

  async function aprobar(m: Media) {
    const res = await fetch(`/api/productos/${productoId}/media/${m.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accion: "aprobar" }),
    });
    if (res.ok) {
      setMedia((prev) => prev.map((x) => (x.id === m.id ? { ...x, aprobado: true } : x)));
    } else {
      alert("No se pudo aprobar. Probá de nuevo.");
    }
  }

  async function hacerPortada(m: Media) {
    const res = await fetch(`/api/productos/${productoId}/media/${m.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accion: "portada" }),
    });
    if (res.ok) {
      setMedia((prev) => [m, ...prev.filter((x) => x.id !== m.id)]);
    }
  }

  const lleno = fotos.length >= MAX_FOTOS && videos.length >= MAX_VIDEOS;
  // La portada es la primera foto aprobada (lo pendiente de IA no cuenta).
  const portadaId = fotos.find((f) => f.aprobado !== false)?.id;
  const pendientes = media.filter((m) => m.aprobado === false).length;

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 flex flex-col gap-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wide text-gold">Fotos y videos</p>
        <p className="text-xs text-gray-500">
          {fotos.length}/{MAX_FOTOS} fotos · {videos.length}/{MAX_VIDEOS} videos
        </p>
      </div>

      {/* Zona para soltar o elegir archivos */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setArrastrando(true);
        }}
        onDragLeave={() => setArrastrando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastrando(false);
          if (!lleno) procesarArchivos(e.dataTransfer.files);
        }}
        className={`rounded-lg border-2 border-dashed px-4 py-6 text-center transition ${
          arrastrando ? "border-navy bg-navy/5" : "border-gray-300 bg-gray-50"
        } ${lleno ? "opacity-60" : ""}`}
      >
        <p className="text-sm text-gray-700">
          {lleno
            ? "Llegaste al máximo de fotos y videos para este producto."
            : "Arrastrá fotos y videos acá (también un Reel que ya tengas hecho), o"}
        </p>
        {!lleno && (
          <button
            type="button"
            disabled={ocupado}
            onClick={() => inputRef.current?.click()}
            className="mt-2 rounded-md bg-navy text-white text-sm font-semibold px-4 py-2 hover:opacity-90 disabled:opacity-60"
          >
            {ocupado ? "Subiendo..." : "Elegir fotos o videos"}
          </button>
        )}
        <p className="text-xs text-gray-400 mt-2">
          Fotos JPG, PNG o WEBP hasta 15 MB · Videos MP4, MOV o WEBM hasta 100 MB
        </p>
        {!lleno && conIA && (
          <label className="mt-3 inline-flex items-center gap-2 text-xs text-gray-700">
            <input type="checkbox" checked={esIA} onChange={(e) => setEsIA(e.target.checked)} />
            Son fotos o videos generados con IA (quedan pendientes hasta que los apruebes)
          </label>
        )}
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={[...TIPOS_FOTO, ...TIPOS_VIDEO, ".mp4", ".mov", ".m4v", ".webm", ".jpg", ".jpeg", ".png", ".webp"].join(",")}
          className="hidden"
          onChange={(e) => {
            if (e.target.files) procesarArchivos(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {/* Estado de las subidas */}
      {subidas.length > 0 && (
        <ul className="flex flex-col gap-2">
          {subidas.map((s) => (
            <li key={s.clave} className="text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="truncate text-gray-700">{s.nombre}</span>
                <span
                  className={`shrink-0 text-xs font-medium ${
                    s.estado === "error"
                      ? "text-red-600"
                      : s.estado === "listo"
                      ? "text-green-700"
                      : "text-gray-500"
                  }`}
                >
                  {s.estado === "error"
                    ? "No se subió"
                    : s.estado === "listo"
                    ? "Listo"
                    : s.estado === "subiendo"
                    ? `${s.porcentaje}%`
                    : "En espera"}
                </span>
              </div>
              {(s.estado === "subiendo" || s.estado === "esperando") && (
                <div className="mt-1 h-1.5 rounded bg-gray-100 overflow-hidden">
                  <div
                    className="h-full bg-navy transition-all"
                    style={{ width: `${s.porcentaje}%` }}
                  />
                </div>
              )}
              {s.error && <p className="text-xs text-red-600 mt-0.5">{s.error}</p>}
            </li>
          ))}
        </ul>
      )}

      {pendientes > 0 && (
        <div className="rounded-md bg-violet-50 text-violet-900 text-sm px-4 py-3">
          Tenés {pendientes} {pendientes === 1 ? "archivo generado" : "archivos generados"} con IA
          pendiente{pendientes === 1 ? "" : "s"} de revisión. Fijate que el producto se vea igual
          al real (forma, color, logo) y tocá <b>Aprobar</b> o <b>Eliminar</b>. Solo lo aprobado se
          puede publicar.
        </div>
      )}

      {/* Fotos */}
      <div>
        <p className="text-sm font-medium mb-2">
          Fotos <span className="text-gray-400 font-normal">({fotos.length}/{MAX_FOTOS})</span>
        </p>
        {fotos.length === 0 ? (
          <p className="text-sm text-gray-400">Todavía no hay fotos.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {fotos.map((m) => (
              <div key={m.id} className="group relative rounded-lg overflow-hidden border border-gray-200 bg-gray-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={m.url}
                  alt={m.nombre ?? "Foto del producto"}
                  loading="lazy"
                  className="w-full aspect-square object-cover"
                />
                <div className="absolute top-1.5 left-1.5 flex flex-wrap gap-1">
                  {m.id === portadaId && (
                    <span className="text-[10px] font-bold uppercase tracking-wide bg-gold text-white px-1.5 py-0.5 rounded">
                      Portada
                    </span>
                  )}
                  {m.origen === "IA" && (
                    <span className="text-[10px] font-bold uppercase tracking-wide bg-violet-600 text-white px-1.5 py-0.5 rounded">
                      IA
                    </span>
                  )}
                  {m.aprobado === false && (
                    <span className="text-[10px] font-bold uppercase tracking-wide bg-amber-500 text-white px-1.5 py-0.5 rounded">
                      Pendiente
                    </span>
                  )}
                </div>
                <div className="flex text-xs border-t border-gray-200 bg-white">
                  {m.aprobado === false && (
                    <button
                      type="button"
                      onClick={() => aprobar(m)}
                      className="flex-1 py-1.5 text-green-700 font-semibold hover:bg-green-50"
                    >
                      Aprobar
                    </button>
                  )}
                  {m.aprobado !== false && m.id !== portadaId && (
                    <button
                      type="button"
                      onClick={() => hacerPortada(m)}
                      className="flex-1 py-1.5 text-navy hover:bg-gray-50"
                    >
                      Portada
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => eliminar(m)}
                    className="flex-1 py-1.5 text-red-600 hover:bg-red-50"
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Videos */}
      <div>
        <p className="text-sm font-medium mb-2">
          Videos <span className="text-gray-400 font-normal">({videos.length}/{MAX_VIDEOS})</span>
        </p>
        {videos.length === 0 ? (
          <p className="text-sm text-gray-400">Todavía no hay videos.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {videos.map((m) => (
              <div key={m.id} className="rounded-lg overflow-hidden border border-gray-200 bg-black">
                <video
                  src={m.url}
                  controls
                  preload="metadata"
                  playsInline
                  className="w-full aspect-video object-contain bg-black"
                />
                <div className="flex items-center justify-between gap-2 px-2 py-1.5 bg-white text-xs">
                  <span className="truncate text-gray-600">
                    {m.origen === "IA" && (
                      <span className="mr-1 text-[10px] font-bold uppercase bg-violet-600 text-white px-1.5 py-0.5 rounded">
                        IA
                      </span>
                    )}
                    {m.aprobado === false && (
                      <span className="mr-1 text-[10px] font-bold uppercase bg-amber-500 text-white px-1.5 py-0.5 rounded">
                        Pendiente
                      </span>
                    )}
                    {m.nombre ?? "Video"}
                  </span>
                  {m.aprobado === false && (
                    <button
                      type="button"
                      onClick={() => aprobar(m)}
                      className="shrink-0 text-green-700 font-semibold hover:underline"
                    >
                      Aprobar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => eliminar(m)}
                    className="shrink-0 text-red-600 hover:underline"
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
