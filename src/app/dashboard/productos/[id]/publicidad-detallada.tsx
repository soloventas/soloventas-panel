"use client";

import { useEffect, useMemo, useState } from "react";
import type { Media } from "./media-manager";
import { PALETAS } from "@/lib/ficha-foto";
import { ESCENAS, elegirEscena } from "@/lib/escenas";
import { textoDeFalta, type Falta } from "@/lib/ortografia";
import {
  COSTO_ESCALADO,
  COSTO_RECORTE,
  LADO_ESCALADO,
  consultarCostoFotoPro,
  costoFotoPro,
  dolares,
  prepararFotoPro,
} from "@/lib/foto-pro";
import {
  MEDIDAS,
  ORIGENES,
  armarPublicidad,
  publicidadDesdeProducto,
  revisarColores,
  type DatosPublicidad,
  type FormatoPublicidad,
  type ProductoParaPublicidad,
} from "@/lib/publicidad-detallada";

const campo =
  "w-full rounded-md border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-navy";

type Resultado = Record<FormatoPublicidad, { blob: Blob; url: string }> & {
  problemas: string[];
  avisos: string[];
  sugerencias: Falta[];
  cobrado: number; // US$ que costó la edición con IA en este armado (0 = ya estaba hecha)
  conIA: boolean;
  sinFondo: boolean; // se usó la foto que subiste ya sin fondo
};

// Clave de una sugerencia para poder ignorarla (el mismo texto en el mismo campo).
const claveFalta = (f: Falta) => `${f.campo}|${f.error.toLowerCase()}`;

// "Publicidad detallada": aviso de venta (feed + historia) armado con los datos
// cargados del producto y la foto real. Sin IA: no se inventa precio ni
// características, y no se guarda si algún texto no entra o algún color no
// tiene bien emparejada su foto.
export default function PublicidadDetallada({
  productoId,
  producto,
  fotos,
  onGuardadas,
}: {
  productoId: string;
  producto: ProductoParaPublicidad;
  fotos: Media[];
  onGuardadas?: () => void | Promise<void>;
}) {
  const inicial = useMemo(() => publicidadDesdeProducto(producto), [producto]);
  const [datos, setDatos] = useState<DatosPublicidad>(inicial);
  const [fotoId, setFotoId] = useState<string>("");
  // Foto opcional para cada color (mismo orden que datos.colores).
  const [fotosColor, setFotosColor] = useState<Record<string, string>>({});
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [armando, setArmando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [guardadas, setGuardadas] = useState(false);
  const [error, setError] = useState("");
  const [otroOrigen, setOtroOrigen] = useState(false);
  // Sugerencias de ortografía que el usuario decidió ignorar (no vuelven a aparecer).
  const [ignoradas, setIgnoradas] = useState<Falta[]>([]);
  const sugerencias = (resultado?.sugerencias || []).filter(
    (f) => !ignoradas.some((i) => claveFalta(i) === claveFalta(f))
  );

  const principal = fotos.find((f) => f.id === fotoId) || fotos[0];
  // Lado mayor de la foto principal, para mostrar el costo de la IA antes de armar.
  const [lado, setLado] = useState(0);
  // Costo real del próximo armado (0 si la foto ya vino sin fondo o ya se editó).
  const [costo, setCosto] = useState<{ costo: number; sinFondo: boolean } | null>(null);
  const urlPrincipal = principal?.url || "";
  const idPrincipal = principal?.id || "";
  useEffect(() => {
    if (!urlPrincipal) return;
    let vivo = true;
    setLado(0);
    setCosto(null);
    const img = new Image();
    img.onload = async () => {
      if (!vivo) return;
      const l = Math.max(img.naturalWidth, img.naturalHeight);
      setLado(l);
      const c = await consultarCostoFotoPro(productoId, idPrincipal, l);
      if (vivo) setCosto(c);
    };
    img.src = urlPrincipal;
    return () => {
      vivo = false;
    };
  }, [urlPrincipal, idPrincipal, productoId, resultado]);
  // Cualquier cambio deja vieja la vista previa: hay que volver a armarla
  // (así nunca se guarda algo distinto de lo que se ve en los controles).
  const poner = (c: Partial<DatosPublicidad>) => {
    setDatos((d) => ({ ...d, ...c }));
    setResultado(null);
    setGuardadas(false);
  };

  // Control de colores en vivo: o todos con su foto o ninguno, y sin fotos repetidas.
  const problemasColores = revisarColores(
    datos.colores,
    datos.colores.map((c) => fotosColor[c] || null)
  );

  // Libera las vistas previas viejas.
  useEffect(
    () => () => {
      if (resultado) {
        URL.revokeObjectURL(resultado.feed.url);
        URL.revokeObjectURL(resultado.historia.url);
      }
    },
    [resultado]
  );

  const faltantes: string[] = [];
  if (!datos.beneficios.some((b) => b.titulo.trim() || b.texto.trim()))
    faltantes.push("No hay beneficios: cargalos en la descripción del producto (uno por renglón) o escribilos acá.");
  if (datos.cajaTitulo.trim() && !datos.cajaTexto.trim())
    faltantes.push("El recuadro “¿Te parece caro?” no tiene respuesta cargada, así que no va a aparecer.");

  async function crear() {
    if (!principal) return;
    setError("");
    setArmando(true);
    try {
      // Edición profesional con IA de la foto principal (recorte + escalado).
      const pro = await prepararFotoPro(productoId, principal.id, principal.url);
      const piezas = await armarPublicidad(
        datos,
        principal.url,
        datos.colores.map((c) => {
          const id = fotosColor[c];
          return id ? fotos.find((f) => f.id === id)?.url || null : null;
        }),
        // El nombre y la marca del producto, y lo que ya ignoraste, no se marcan.
        {
          ignorar: [producto.nombre, producto.marca || "", ...ignoradas.map((f) => f.error)],
          recorteIA: pro.lienzo,
        }
      );
      setResultado({
        feed: { blob: piezas.feed, url: URL.createObjectURL(piezas.feed) },
        historia: { blob: piezas.historia, url: URL.createObjectURL(piezas.historia) },
        // Calidad siempre al 100%: sin la edición con IA no se guarda (se ve la
        // vista previa con el recorte gratis, pero hay que resolver la IA).
        problemas: pro.aviso ? [pro.aviso, ...piezas.problemas] : piezas.problemas,
        avisos: piezas.avisos,
        sugerencias: piezas.sugerencias,
        cobrado: pro.cobrado,
        conIA: Boolean(pro.lienzo),
        sinFondo: pro.sinFondo,
      });
      setGuardadas(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo armar la publicidad.");
    }
    setArmando(false);
  }

  async function guardar() {
    if (!resultado || resultado.problemas.length) return;
    setError("");
    setGuardando(true);
    try {
      for (const formato of ["feed", "historia"] as FormatoPublicidad[]) {
        const form = new FormData();
        form.append("datos", JSON.stringify({ accion: "collage", productoId, modelo: `publicidad-${formato}` }));
        form.append("foto", resultado[formato].blob, `publicidad-${formato}.jpg`);
        const r = await fetch("/api/ia/gratis", { method: "POST", body: form });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || "No se pudo guardar la publicidad.");
      }
      setGuardadas(true);
      await onGuardadas?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar la publicidad.");
    }
    setGuardando(false);
  }

  return (
    <details open={fotos.length > 0} className="rounded-xl border border-gray-200 bg-white">
      <summary className="cursor-pointer px-4 py-3 text-sm">
        <b className="text-navy">📣 Publicidad detallada</b>
        <span className="block text-xs text-gray-500">
          Aviso de venta para feed (1080×1350) e historia (1080×1920), armado solo con los datos que cargaste.
        </span>
      </summary>

      <div className="flex flex-col gap-4 p-4 pt-0">
        {fotos.length === 0 ? (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Subí al menos una foto real del producto (arriba) para armar la publicidad.
          </p>
        ) : (
          <>
            <p className="text-xs text-gray-500">
              Los textos vienen del producto: nombre, talles y colores de las variantes, la descripción (cada
              renglón es un beneficio) y el descuento por cantidad u oferta. No lleva precio. Revisá que todo sea
              cierto: lo que dejes acá aparece tal cual.
            </p>

            <div>
              <p className="text-xs font-medium text-gray-700 mb-1.5">
                Foto principal (la protagonista: va grande y centrada · mejor sobre fondo blanco o liso y de al
                menos 1000 px de lado)
              </p>
              <div className="flex flex-wrap gap-2">
                {fotos.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setFotoId(f.id);
                      setResultado(null);
                      setGuardadas(false);
                    }}
                    className={`h-16 w-16 overflow-hidden rounded-md border-2 ${
                      principal?.id === f.id ? "border-navy" : "border-transparent"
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
                Titular (marca)
                <input value={datos.titular} onChange={(e) => poner({ titular: e.target.value.slice(0, 60) })} className={`${campo} mt-1`} />
              </label>
              <label className="text-xs font-medium text-gray-700">
                Talles
                <input value={datos.talles} onChange={(e) => poner({ talles: e.target.value.slice(0, 30) })} className={`${campo} mt-1`} placeholder="Sin talles cargados" />
              </label>
              <label className="text-xs font-medium text-gray-700 sm:col-span-2">
                Frase destacada (opcional)
                <input value={datos.frase} onChange={(e) => poner({ frase: e.target.value.slice(0, 50) })} className={`${campo} mt-1`} placeholder="Ej.: ¡Un talle para cada pie!" />
              </label>
            </div>

            <div className="flex flex-col gap-2">
              <p className="text-xs font-medium text-gray-700">Beneficios (hasta 3, con ícono)</p>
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
                    <input value={b.texto} onChange={(e) => cambiar({ texto: e.target.value.slice(0, 90) })} className={campo} placeholder="Detalle (opcional)" />
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col gap-2">
              <p className="text-xs font-medium text-gray-700">“Elegí la tuya” · colores de las variantes</p>
              {datos.colores.length === 0 ? (
                <p className="text-xs text-gray-500">El producto no tiene colores cargados: este bloque no aparece.</p>
              ) : (
                <>
                  <p className="text-[11px] text-gray-500">
                    Para mostrar miniaturas, elegí la foto de <b>cada</b> color (una distinta para cada uno). Si no,
                    dejalos todos en “Muestra de color”.
                  </p>
                  {datos.colores.map((c) => {
                    const elegida = fotos.find((f) => f.id === fotosColor[c]);
                    return (
                      <div key={c} className="flex items-center gap-2">
                        <span className="w-28 truncate text-sm text-gray-800">{c}</span>
                        <select
                          value={fotosColor[c] || ""}
                          onChange={(e) => {
                            setFotosColor((m) => ({ ...m, [c]: e.target.value }));
                            setResultado(null);
                            setGuardadas(false);
                          }}
                          className={`${campo} sm:w-64`}
                        >
                          <option value="">Muestra de color</option>
                          {fotos.map((f, i) => (
                            <option key={f.id} value={f.id}>
                              Foto {i + 1}
                              {f.nombre ? ` · ${f.nombre}` : ""}
                            </option>
                          ))}
                        </select>
                        {elegida && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={elegida.url} alt={c} className="h-10 w-10 rounded border border-gray-200 object-cover" />
                        )}
                      </div>
                    );
                  })}
                  {problemasColores.length > 0 && (
                    <ul className="list-disc rounded-md bg-red-50 py-2 pl-7 pr-3 text-xs text-red-700">
                      {problemasColores.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[1fr_2fr] gap-2">
              <label className="text-xs font-medium text-gray-700">
                Recuadro · pregunta
                <input value={datos.cajaTitulo} onChange={(e) => poner({ cajaTitulo: e.target.value.slice(0, 40) })} className={`${campo} mt-1`} />
              </label>
              <label className="text-xs font-medium text-gray-700">
                Recuadro · respuesta
                <textarea value={datos.cajaTexto} onChange={(e) => poner({ cajaTexto: e.target.value.slice(0, 240) })} rows={2} className={`${campo} mt-1`} placeholder="Ej.: descuento por cantidad, oferta… (solo datos reales)" />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="text-xs font-medium text-gray-700">
                Frase de cierre (franja de abajo)
                <input value={datos.cierre} onChange={(e) => poner({ cierre: e.target.value.slice(0, 50) })} className={`${campo} mt-1`} />
              </label>
              <label className="text-xs font-medium text-gray-700">
                Web
                <input value={datos.web} onChange={(e) => poner({ web: e.target.value.slice(0, 40) })} className={`${campo} mt-1`} />
              </label>
              <label className="text-xs font-medium text-gray-700 sm:col-span-2">
                © Marca de agua sobre la foto
                <input
                  value={datos.marcaAgua}
                  onChange={(e) => poner({ marcaAgua: e.target.value.slice(0, 40) })}
                  className={`${campo} mt-1`}
                  placeholder="La marca del producto, ej.: Tuiti · vacío = sin marca de agua"
                />
                <span className="block text-[11px] font-normal text-gray-500 mt-0.5">
                  Va un sello “© MARCA” y la marca repetida, muy suave, en diagonal sobre la foto, para que
                  nadie use el aviso como propio. Viene de la marca cargada en el producto.
                </span>
              </label>
            </div>

            <div className="flex flex-col gap-1.5">
              <p className="text-xs font-medium text-gray-700">Origen del producto (va en la franja de abajo)</p>
              <div className="flex flex-wrap gap-2">
                {ORIGENES.map((o) => {
                  const activo =
                    o.id === "otro" ? otroOrigen : !otroOrigen && datos.origen === o.id;
                  return (
                    <button
                      key={o.id || "ninguno"}
                      type="button"
                      onClick={() => {
                        if (o.id === "otro") {
                          setOtroOrigen(true);
                          poner({ origen: "Fabricado en " });
                        } else {
                          setOtroOrigen(false);
                          poner({ origen: o.id });
                        }
                      }}
                      className={`rounded-full border px-3 py-1.5 text-xs ${
                        activo ? "border-navy bg-navy/5 font-semibold" : "border-gray-300 bg-white"
                      }`}
                    >
                      {o.nombre}
                    </button>
                  );
                })}
              </div>
              {otroOrigen && (
                <input
                  value={datos.origen}
                  onChange={(e) => poner({ origen: e.target.value.slice(0, 40) })}
                  className={campo}
                  placeholder="Ej.: Fabricado en Brasil"
                />
              )}
              <p className="text-[11px] text-gray-500">
                Elegí solo si lo sabés. Con “No mostrar” la franja lleva únicamente la web.
              </p>
            </div>

            <div>
              <p className="text-xs font-medium text-gray-700 mb-1.5">Escena de fondo (luz, mesada y sombra)</p>
              <div className="flex flex-wrap gap-2">
                {ESCENAS.map((e) => {
                  const sugerida = e.id === elegirEscena(`${producto.nombre} ${producto.descripcion || ""}`);
                  return (
                    <button
                      key={e.id}
                      type="button"
                      title={e.descripcion}
                      onClick={() => poner({ escena: e.id, paleta: e.paleta })}
                      className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs ${
                        datos.escena === e.id ? "border-navy bg-navy/5 font-semibold" : "border-gray-300 bg-white"
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-black/10"
                        style={{ background: e.mesa ? `linear-gradient(${e.pared[0]}, ${e.mesa[1]})` : "#f6f1ee" }}
                      />
                      {e.nombre}
                      {sugerida && <span className="text-[10px] text-gray-500">· sugerida</span>}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-gray-500 mt-1">
                Al cambiar la escena se proponen los colores del aviso que mejor combinan (los podés cambiar abajo).
              </p>
            </div>

            <div>
              <p className="text-xs font-medium text-gray-700 mb-1.5">Colores del aviso</p>
              <div className="flex flex-wrap gap-2">
                {PALETAS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => poner({ paleta: p.id })}
                    className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs ${
                      datos.paleta === p.id ? "border-navy bg-navy/5 font-semibold" : "border-gray-300 bg-white"
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full" style={{ background: p.fuerte }} />
                    <span className="w-3 h-3 rounded-full" style={{ background: p.acento }} />
                    {p.nombre}
                  </button>
                ))}
              </div>
            </div>

            {faltantes.length > 0 && (
              <ul className="list-disc rounded-md bg-amber-50 py-2 pl-7 pr-3 text-xs text-amber-800">
                {faltantes.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            )}

            <div className="rounded-md border border-navy/20 bg-navy/5 px-3 py-2 text-xs text-gray-700">
              <p className="font-semibold text-navy">✨ Edición profesional con IA (fal.ai) · siempre activa</p>
              <p className="mt-0.5">
                Recorte de estudio con Bria RMBG 2.0 ({dolares(COSTO_RECORTE)}) y, si la foto mide menos de{" "}
                {LADO_ESCALADO} px, escalado con Recraft Crisp ({dolares(COSTO_ESCALADO)}). La IA no cambia el
                producto: solo lo separa del fondo y le da nitidez.
              </p>
              <p className="mt-0.5 font-semibold">
                {costo?.sinFondo
                  ? "Costo de este aviso: gratis · esta foto ya vino sin fondo, se usa tal cual (sin IA paga)."
                  : costo
                  ? costo.costo > 0
                    ? `Costo de este aviso: ${dolares(costo.costo)} (solo esta vez con esta foto; después queda guardada y es gratis).`
                    : "Costo de este aviso: gratis · la edición con IA de esta foto ya está hecha."
                  : lado
                  ? `Costo de este aviso: hasta ${dolares(costoFotoPro(lado))} la primera vez con esta foto (mide ${lado} px); los siguientes, gratis.`
                  : `Costo de este aviso: hasta ${dolares(COSTO_RECORTE + COSTO_ESCALADO)} la primera vez con esta foto; los siguientes, gratis.`}
              </p>
              <p className="mt-0.5 text-[11px] text-gray-500">
                Sin saldo en fal.ai: agrandá la foto con Upscayl, sacale el fondo con “Quitar fondo” de Paint, guardala
                como PNG y subila arriba. El panel la usa tal cual, gratis.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={crear}
                disabled={armando || !datos.titular.trim()}
                className="rounded-md bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                {armando ? "Armando…" : resultado ? "↻ Volver a armar" : "📣 Crear publicidad detallada"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDatos(inicial);
                  setFotosColor({});
                  setOtroOrigen(false);
                  setResultado(null);
                }}
                className="text-xs text-gray-600 underline"
              >
                Volver a los datos del producto
              </button>
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}

            {resultado && (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-3 items-start">
                  {(["feed", "historia"] as FormatoPublicidad[]).map((f) => (
                    <figure key={f} className="flex flex-col gap-1.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={resultado[f].url} alt={MEDIDAS[f].nombre} className="w-full rounded-md border border-gray-200" />
                      <figcaption className="flex items-center justify-between text-xs text-gray-600">
                        {MEDIDAS[f].nombre}
                        {resultado.problemas.length === 0 && (
                          <a href={resultado[f].url} download={`publicidad-${f}.jpg`} className="font-semibold text-navy underline">
                            Descargar
                          </a>
                        )}
                      </figcaption>
                    </figure>
                  ))}
                </div>
                {resultado.problemas.length > 0 ? (
                  <div className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
                    <p className="font-semibold mb-1">Antes de guardar, corregí esto y volvé a armarla:</p>
                    <ul className="list-disc pl-5">
                      {resultado.problemas.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-xs text-green-700">
                    ✓ Revisado: los textos entran completos y cada color coincide con su foto.
                  </p>
                )}
                {resultado.conIA && (
                  <p className="text-xs text-gray-600">
                    {resultado.sinFondo
                      ? "✨ Se usó tu foto sin fondo, tal cual: sin costo."
                      : resultado.cobrado > 0
                      ? `✨ Foto editada con IA · se cobraron ${dolares(resultado.cobrado)} en fal.ai (queda guardada: la próxima vez es gratis).`
                      : "✨ Foto editada con IA · ya estaba hecha: sin costo."}
                  </p>
                )}
                {sugerencias.length > 0 && (
                  <div className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">
                        Sugerencias de ortografía (podés corregirlas arriba y volver a armar, o ignorarlas y guardar así):
                      </p>
                      <button
                        type="button"
                        onClick={() => setIgnoradas((l) => [...l, ...sugerencias])}
                        className="underline"
                      >
                        Ignorar todas
                      </button>
                    </div>
                    <ul className="flex flex-col gap-1">
                      {sugerencias.map((f) => (
                        <li key={claveFalta(f)} className="flex items-start justify-between gap-3">
                          <span>{textoDeFalta(f)}</span>
                          <button
                            type="button"
                            onClick={() => setIgnoradas((l) => [...l, f])}
                            className="shrink-0 rounded border border-amber-300 bg-white px-2 py-0.5 text-[11px]"
                          >
                            Ignorar
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {resultado.avisos.length > 0 && (
                  <ul className="list-disc rounded-md bg-amber-50 py-2 pl-7 pr-3 text-xs text-amber-800">
                    {resultado.avisos.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={guardar}
                    disabled={guardando || guardadas || resultado.problemas.length > 0}
                    className="rounded-md border border-navy px-4 py-2 text-sm font-semibold text-navy disabled:opacity-50"
                  >
                    {guardadas ? "✓ Guardadas en las fotos" : guardando ? "Guardando…" : "Guardar las dos en las fotos del producto"}
                  </button>
                  {guardadas && (
                    <span className="text-xs text-gray-500">Quedan pendientes de aprobación junto a las fotos.</span>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </details>
  );
}
