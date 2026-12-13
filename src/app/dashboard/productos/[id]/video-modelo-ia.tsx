"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import type { Media } from "./media-manager";
import { ACCIONES_UGC, ESCENAS, type AccionUgcId, type EscenaId } from "@/lib/estudio";
import { MODELOS_AUTO } from "@/lib/proveedores-ia";
import { publicidadDesdeProducto, type ProductoParaPublicidad } from "@/lib/publicidad-detallada";
import {
  CIERRE_REEL,
  armarReelModelo,
  duracionReel,
  revisarReel,
  type DatosReel,
} from "@/lib/reel-modelo";

const campo =
  "w-full rounded-md border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-navy";

// Solo modelos con precio conocido: así se puede mostrar el costo antes.
const MODELOS = MODELOS_AUTO.filter((m) => m.modo === "VIDEO" && m.costo !== null && m.id.startsWith("kling"));

type Trabajo = {
  id: string;
  tipo: "FOTO" | "VIDEO";
  estado: "PENDIENTE" | "LISTO" | "ERROR";
  error: string | null;
  createdAt: string;
  modelo: string | null;
  media: { id: string; url: string; tipo: string; aprobado: boolean } | null;
};

const pesos = (n: number) => `US$ ${n.toFixed(2).replace(".", ",")}`;

// "Video con modelo IA y publicidad": la IA genera un clip donde una persona
// artificial (no gente real) muestra y usa el producto; el panel le suma la
// apertura con la marca, los beneficios, la foto real, el cierre y la marca de
// agua. Generar el clip cuesta plata: se muestra el costo y se pide confirmación.
export default function VideoModeloIA({
  productoId,
  producto,
  fotos,
  fotosReales,
  onGuardado,
}: {
  productoId: string;
  producto: ProductoParaPublicidad;
  fotos: Media[]; // cualquier foto sirve de partida (mejor una con modelo)
  fotosReales: Media[]; // para la toma del producto real
  onGuardado?: () => void | Promise<void>;
}) {
  const base = useMemo(() => publicidadDesdeProducto(producto), [producto]);
  const inicial: DatosReel = useMemo(
    () => ({
      marca: (producto.marca || "").trim(),
      web: base.web,
      titular: producto.nombre,
      subtitulo: base.talles || base.colores.join(" · "),
      beneficios: [0, 1, 2].map((i) => base.beneficios[i] || { titulo: "", texto: "" }),
      cierre: CIERRE_REEL,
    }),
    [base, producto]
  );
  const [datos, setDatos] = useState<DatosReel>(inicial);

  // Clip de IA
  const [fotoPartida, setFotoPartida] = useState("");
  const [fotoProducto, setFotoProducto] = useState("");
  const [persona, setPersona] = useState<"mujer" | "hombre">("mujer");
  const [accion, setAccion] = useState<AccionUgcId>("auto");
  const [detalle, setDetalle] = useState("");
  const [escena, setEscena] = useState<EscenaId>("ciudad");
  const [modeloId, setModeloId] = useState(MODELOS.find((m) => m.recomendado)?.id || MODELOS[0]?.id || "");
  const [segundos, setSegundos] = useState<5 | 10>(10);
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const [trabajos, setTrabajos] = useState<Trabajo[]>([]);
  const [clipId, setClipId] = useState("");

  const [progreso, setProgreso] = useState<number | null>(null);
  const [resultado, setResultado] = useState<{ blob: Blob; url: string; extension: string; tipo: string } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [guardado, setGuardado] = useState(false);
  const [error, setError] = useState("");

  const modelo = MODELOS.find((m) => m.id === modeloId) || MODELOS[0];
  const costo = modelo?.costo ? modelo.costo * segundos : 0;
  const partida = fotos.find((f) => f.id === fotoPartida) || fotos[0];
  const real = fotosReales.find((f) => f.id === fotoProducto) || fotosReales[0];

  const clips = trabajos.filter(
    (t) => t.tipo === "VIDEO" && t.modelo !== "video-gratis-navegador" && t.estado === "LISTO" && t.media
  );
  const pendientes = trabajos.filter(
    (t) => t.tipo === "VIDEO" && t.modelo !== "video-gratis-navegador" && t.estado === "PENDIENTE"
  );
  const fallidos = trabajos.filter(
    (t) => t.tipo === "VIDEO" && t.modelo !== "video-gratis-navegador" && t.estado === "ERROR"
  );
  const clip = clips.find((t) => t.media!.id === clipId) || clips[0];

  const cargar = useCallback(async () => {
    const r = await fetch(`/api/ia/estudio?productoId=${productoId}`, { cache: "no-store" });
    if (r.ok) setTrabajos(await r.json());
  }, [productoId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Mientras la IA trabaja, consultamos cada 10 segundos.
  const hayPendientes = pendientes.length > 0;
  useEffect(() => {
    if (!hayPendientes) return;
    const id = setInterval(() => void cargar(), 10_000);
    return () => clearInterval(id);
  }, [hayPendientes, cargar]);

  // Cualquier cambio en las opciones del clip vuelve a pedir confirmación.
  useEffect(() => setConfirmando(false), [fotoPartida, persona, accion, detalle, escena, modeloId, segundos]);

  const urlAnterior = useRef<string | null>(null);
  useEffect(() => {
    if (urlAnterior.current && urlAnterior.current !== resultado?.url) URL.revokeObjectURL(urlAnterior.current);
    urlAnterior.current = resultado?.url || null;
  }, [resultado]);

  const poner = (c: Partial<DatosReel>) => {
    setDatos((d) => ({ ...d, ...c }));
    setResultado(null);
    setGuardado(false);
  };

  // Se revisa en el navegador (mide los textos con el canvas).
  const [problemas, setProblemas] = useState<string[]>([]);
  useEffect(() => setProblemas(revisarReel(datos)), [datos]);

  async function generarClip() {
    if (!partida || !modelo) return;
    setError("");
    setEnviando(true);
    try {
      const r = await fetch("/api/ia/estudio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productoId,
          tipo: "VIDEO",
          mediaIds: [partida.id],
          modeloId: modelo.id,
          videoTipo: "ugc",
          persona,
          accion,
          detalle,
          escena,
          duracion: segundos,
          paraReel: true,
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "No se pudo pedir el clip a la IA.");
      setConfirmando(false);
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo pedir el clip a la IA.");
    }
    setEnviando(false);
  }

  async function armar() {
    if (!clip?.media || !real || problemas.length) return;
    setError("");
    setResultado(null);
    setGuardado(false);
    setProgreso(0);
    try {
      const v = await armarReelModelo({ clipUrl: clip.media.url, fotoUrl: real.url, datos, onProgreso: setProgreso });
      setResultado({ blob: v.blob, url: URL.createObjectURL(v.blob), extension: v.extension, tipo: v.tipo });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo armar el video.");
    }
    setProgreso(null);
  }

  async function guardar() {
    if (!resultado) return;
    setError("");
    setGuardando(true);
    try {
      const nombre = `reel-modelo-ia-${Date.now()}.${resultado.extension}`;
      const blob = await upload(`productos/${productoId}/videos/${nombre}`, resultado.blob, {
        access: "public",
        handleUploadUrl: "/api/media/upload",
        clientPayload: JSON.stringify({ productoId, tipo: "VIDEO" }),
        contentType: resultado.tipo,
      });
      const r = await fetch(`/api/productos/${productoId}/media`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: blob.url,
          pathname: blob.pathname,
          tipo: "VIDEO",
          nombre,
          tamano: resultado.blob.size,
          origen: "ORIGINAL",
        }),
      });
      const media = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(media.error || "No se pudo guardar el video.");
      await fetch("/api/ia/gratis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accion: "registrar", productoId, mediaId: media.id }),
      });
      setGuardado(true);
      await onGuardado?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar el video.");
    }
    setGuardando(false);
  }

  const total = Math.round(duracionReel(segundos));

  return (
    <details className="rounded-xl border border-gray-200 bg-white">
      <summary className="cursor-pointer px-4 py-3 text-sm">
        <b className="text-navy">🎬 Video con modelo IA y publicidad</b>
        <span className="block text-xs text-gray-500">
          Reel vertical de unos {total} s: una persona hecha con IA (no gente real) muestra y usa el producto, con la
          marca al abrir, los beneficios escritos encima, marca de agua y cierre con la web.
        </span>
      </summary>

      <div className="flex flex-col gap-5 p-4 pt-0">
        {fotos.length === 0 ? (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Subí al menos una foto del producto (arriba) para armar el video.
          </p>
        ) : (
          <>
            {/* Paso 1: clip con IA */}
            <section className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold text-gray-800">1 · Clip con la modelo IA</h3>

              <div>
                <p className="text-xs font-medium text-gray-700 mb-1.5">
                  Foto de partida (el clip arranca desde esta foto · queda mejor una con modelo y en vertical)
                </p>
                <div className="flex flex-wrap gap-2">
                  {fotos.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFotoPartida(f.id)}
                      className={`h-16 w-16 overflow-hidden rounded-md border-2 ${
                        partida?.id === f.id ? "border-navy" : "border-transparent"
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={f.url} alt={f.nombre || "Foto"} className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="text-xs font-medium text-gray-700">
                  Modelo (persona artificial)
                  <select value={persona} onChange={(e) => setPersona(e.target.value as "mujer" | "hombre")} className={`${campo} mt-1`}>
                    <option value="mujer">Mujer (IA)</option>
                    <option value="hombre">Hombre (IA)</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-gray-700">
                  Qué hace con el producto
                  <select value={accion} onChange={(e) => setAccion(e.target.value as AccionUgcId)} className={`${campo} mt-1`}>
                    {ACCIONES_UGC.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nombre}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-medium text-gray-700">
                  Lugar
                  <select value={escena} onChange={(e) => setEscena(e.target.value as EscenaId)} className={`${campo} mt-1`}>
                    {ESCENAS.filter((e) => e.id !== "personalizada").map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nombre}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-medium text-gray-700">
                  IA y duración del clip
                  <select
                    value={`${modeloId}|${segundos}`}
                    onChange={(e) => {
                      const [id, s] = e.target.value.split("|");
                      setModeloId(id);
                      setSegundos(s === "5" ? 5 : 10);
                    }}
                    className={`${campo} mt-1`}
                  >
                    {MODELOS.flatMap((m) =>
                      ([10, 5] as const).map((s) => (
                        <option key={`${m.id}|${s}`} value={`${m.id}|${s}`}>
                          {m.nombre} · {s} s · ≈ {pesos((m.costo || 0) * s)}
                          {m.recomendado && s === 10 ? " (recomendado)" : ""}
                        </option>
                      ))
                    )}
                  </select>
                </label>
                <label className="text-xs font-medium text-gray-700 sm:col-span-2">
                  Contale qué tiene que pasar (opcional)
                  <input
                    value={detalle}
                    onChange={(e) => setDetalle(e.target.value.slice(0, 300))}
                    className={`${campo} mt-1`}
                    placeholder="Ej.: se hace una colita con la coleta y sonríe a cámara"
                  />
                </label>
              </div>

              {!confirmando ? (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setConfirmando(true)}
                    disabled={!partida || !modelo || enviando}
                    className="rounded-md bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    ✨ Generar clip con IA · ≈ {pesos(costo)}
                  </button>
                  <span className="text-xs text-gray-500">Te pedimos confirmación antes de cobrar.</span>
                </div>
              ) : (
                <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-900">
                  <p className="font-semibold">¿Confirmás el gasto?</p>
                  <p className="mt-1 text-xs">
                    Se genera 1 clip de {segundos} s con {modelo?.nombre}. Costo aproximado: <b>{pesos(costo)}</b>, que
                    se descuenta de tu saldo de fal.ai (aunque el resultado no te guste). Tarda unos minutos. El clip
                    queda guardado en los videos del producto, así podés volver a armar el Reel sin pagar de nuevo.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={generarClip}
                      disabled={enviando}
                      className="rounded-md bg-amber-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {enviando ? "Enviando…" : `Sí, generar (${pesos(costo)})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmando(false)}
                      className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              {pendientes.length > 0 && (
                <p className="rounded-md bg-blue-50 px-3 py-2 text-xs text-blue-800">
                  ⏳ La IA está generando {pendientes.length === 1 ? "un clip" : `${pendientes.length} clips`}. Podés
                  dejar esta página: cuando vuelvas, el clip aparece acá abajo.
                </p>
              )}
              {fallidos.slice(0, 1).map((t) => (
                <p key={t.id} className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
                  El último clip falló: {t.error || "error de la IA"}.
                </p>
              ))}
            </section>

            {/* Paso 2: textos y armado */}
            <section className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold text-gray-800">2 · Textos y armado del Reel (gratis)</h3>

              {clips.length === 0 ? (
                <p className="text-xs text-gray-500">Cuando la IA termine un clip, lo elegís acá.</p>
              ) : (
                <div>
                  <p className="text-xs font-medium text-gray-700 mb-1.5">Clip de IA</p>
                  <div className="flex flex-wrap gap-2">
                    {clips.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setClipId(t.media!.id);
                          setResultado(null);
                          setGuardado(false);
                        }}
                        className={`overflow-hidden rounded-md border-2 ${
                          clip?.id === t.id ? "border-navy" : "border-transparent"
                        }`}
                      >
                        <video src={t.media!.url} muted playsInline className="h-28 w-16 bg-black object-cover" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {fotosReales.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-gray-700 mb-1.5">Foto real del producto (va antes del cierre)</p>
                  <div className="flex flex-wrap gap-2">
                    {fotosReales.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setFotoProducto(f.id);
                          setResultado(null);
                        }}
                        className={`h-16 w-16 overflow-hidden rounded-md border-2 ${
                          real?.id === f.id ? "border-navy" : "border-transparent"
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={f.url} alt={f.nombre || "Foto"} className="h-full w-full object-cover" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="text-xs font-medium text-gray-700">
                  Marca (apertura, marca de agua y cierre)
                  <input value={datos.marca} onChange={(e) => poner({ marca: e.target.value.slice(0, 30) })} className={`${campo} mt-1`} placeholder="Ej.: Tuiti" />
                </label>
                <label className="text-xs font-medium text-gray-700">
                  Web
                  <input value={datos.web} onChange={(e) => poner({ web: e.target.value.slice(0, 40) })} className={`${campo} mt-1`} />
                </label>
                <label className="text-xs font-medium text-gray-700">
                  Nombre del producto
                  <input value={datos.titular} onChange={(e) => poner({ titular: e.target.value.slice(0, 50) })} className={`${campo} mt-1`} />
                </label>
                <label className="text-xs font-medium text-gray-700">
                  Talles o colores (opcional)
                  <input value={datos.subtitulo} onChange={(e) => poner({ subtitulo: e.target.value.slice(0, 40) })} className={`${campo} mt-1`} />
                </label>
              </div>

              <div className="flex flex-col gap-2">
                <p className="text-xs font-medium text-gray-700">Beneficios (aparecen uno por vez sobre el clip)</p>
                {[0, 1, 2].map((i) => {
                  const b = datos.beneficios[i] || { titulo: "", texto: "" };
                  const cambiar = (c: Partial<typeof b>) => {
                    const beneficios = [0, 1, 2].map((j) => datos.beneficios[j] || { titulo: "", texto: "" });
                    beneficios[i] = { ...b, ...c };
                    poner({ beneficios });
                  };
                  return (
                    <div key={i} className="grid grid-cols-1 sm:grid-cols-[1fr_1.4fr] gap-2">
                      <input value={b.titulo} onChange={(e) => cambiar({ titulo: e.target.value.slice(0, 32) })} className={campo} placeholder={`Beneficio ${i + 1} · título`} />
                      <input value={b.texto} onChange={(e) => cambiar({ texto: e.target.value.slice(0, 70) })} className={campo} placeholder="Detalle (opcional)" />
                    </div>
                  );
                })}
              </div>

              <label className="text-xs font-medium text-gray-700">
                Frase de cierre
                <input value={datos.cierre} onChange={(e) => poner({ cierre: e.target.value.slice(0, 50) })} className={`${campo} mt-1`} />
              </label>

              {problemas.length > 0 && (
                <ul className="list-disc rounded-md bg-red-50 py-2 pl-7 pr-3 text-xs text-red-700">
                  {problemas.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={armar}
                  disabled={!clip || !real || problemas.length > 0 || progreso !== null}
                  className="rounded-md bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {progreso !== null ? `Armando… ${progreso}%` : resultado ? "↻ Volver a armar" : "🎬 Armar el Reel"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDatos(inicial);
                    setResultado(null);
                  }}
                  className="text-xs text-gray-600 underline"
                >
                  Volver a los datos del producto
                </button>
              </div>
              {progreso !== null && (
                <p className="text-xs text-gray-500">Se graba en tiempo real: tarda lo que dura el video. No cambies de pestaña.</p>
              )}
              {!real && <p className="text-xs text-amber-700">Subí una foto real del producto para la toma final.</p>}

              {error && <p className="text-sm text-red-600">{error}</p>}

              {resultado && (
                <div className="flex flex-col gap-2">
                  <video src={resultado.url} controls playsInline className="w-56 rounded-md border border-gray-200 bg-black" />
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={guardar}
                      disabled={guardando || guardado}
                      className="rounded-md border border-navy px-4 py-2 text-sm font-semibold text-navy disabled:opacity-50"
                    >
                      {guardado ? "✓ Guardado en los videos" : guardando ? "Guardando…" : "Guardar en los videos del producto"}
                    </button>
                    <a href={resultado.url} download={`reel-modelo-ia.${resultado.extension}`} className="text-sm font-semibold text-navy underline">
                      Descargar
                    </a>
                  </div>
                  <p className="text-[11px] text-gray-500">
                    Sale sin música: sumale un tema al publicarlo en Instagram o TikTok. Revisalo antes de publicar: la
                    IA puede cambiar detalles del producto.
                  </p>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </details>
  );
}
