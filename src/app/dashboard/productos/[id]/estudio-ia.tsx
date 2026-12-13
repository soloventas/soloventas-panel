"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Media } from "./media-manager";
import {
  ESCENAS,
  ESTILOS,
  MAX_ESTILOS,
  type EstiloId,
  FOTO_TIPOS,
  FORMATOS,
  PERSONAS,
  VIDEO_TIPOS,
  ACCIONES_UGC,
  type AccionUgcId,
  promptVideo,
  promptsFotos,
  type EscenaId,
  type FotoTipoId,
  type FormatoId,
  type PersonaId,
  type TextoPosId,
  type VideoTipoId,
  rangoTalles,
} from "@/lib/estudio";
import Navegacion from "@/app/dashboard/edicion/navegacion";
import { upload } from "@vercel/blob/client";
import FichaForm from "./ficha-form";
import { type DatosFichaFoto } from "@/lib/ficha-foto";
import { armarPublicidad, publicidadDesdeFicha, separarColores } from "@/lib/publicidad-detallada";
import { elegirEscena } from "@/lib/escenas";
import { textoDeFalta } from "@/lib/ortografia";
import { COSTO_ESCALADO, COSTO_RECORTE, LADO_ESCALADO, dolares, prepararFotoPro } from "@/lib/foto-pro";
import { armarCollage, detallesDeDescripcion, hayTexto, ponerTextoEnFoto, type TextoFoto } from "@/lib/texto-foto";
import { MODELOS_GRATIS } from "@/lib/cloudflare-ia";
import {
  achicarFoto,
  armarVideo,
  duracionVideo,
  ESTILOS_TEXTO,
  STICKERS,
  TRANSICIONES,
  type EstiloTexto,
  type PosSticker,
  type PosTexto,
  type TextoVideo,
  type Transicion,
  type VideoArmado,
} from "@/lib/video-navegador";
import {
  buscarModelo,
  costoTexto,
  MODELOS_AUTO,
  herramientasPara,
  modelosPara,
} from "@/lib/proveedores-ia";

type Modo = "FOTO" | "VIDEO";

type Trabajo = {
  id: string;
  tipo: Modo;
  estado: "PENDIENTE" | "LISTO" | "ERROR";
  error: string | null;
  createdAt: string;
  modelo?: string;
  media: { id: string; url: string; tipo: Modo; aprobado: boolean } | null;
};

// Nombre amigable de la IA que hizo cada resultado.
function nombreDeIA(modelo?: string) {
  if (!modelo) return "IA";
  if (modelo === "video-gratis-navegador") return "Video con tus fotos";
  if (modelo === "collage-navegador") return "Collage en tu panel";
  if (modelo === "ficha-navegador") return "Foto detallada";
  if (modelo === "gemini-detallada") return "Foto detallada · Gemini";
  if (modelo === "gemini-web") return "Gemini";
  if (modelo === "publicidad-feed") return "Publicidad detallada · feed";
  if (modelo === "publicidad-historia") return "Publicidad detallada · historia";
  return (
    MODELOS_GRATIS.find((m) => m.modelo === modelo)?.nombre ||
    MODELOS_AUTO.find((m) => m.endpoint === modelo)?.nombre ||
    "IA"
  );
}

// Qué se puede hacer: cada tarea define si es foto o video y qué variante.
type Tarea = {
  id: string;
  modo: Modo;
  fotoTipo?: FotoTipoId;
  videoTipo?: VideoTipoId;
  icono: string;
  nombre: string;
  ayuda: string;
  recomendada?: boolean;
  // Video gratis armado en el panel con tus fotos (sin IA de video).
  panelVideo?: boolean;
  // Collage gratis: junta tus fotos reales en una sola imagen (sin IA).
  collage?: boolean;
  // Foto detallada: ficha con título, talles, beneficios y colores (sin IA).
  detallada?: boolean;
};

const ICONOS_FOTO: Record<FotoTipoId, string> = {
  pack: "👩‍🦰",
  escena: "🏝️",
  catalogo: "⬜",
  mejorar: "✨",
};
const ICONOS_VIDEO: Record<VideoTipoId, string> = {
  ugc: "🤳",
  giro: "🔄",
  persona: "🎬",
  colores: "🎨",
};

const TAREAS: Tarea[] = [
  ...FOTO_TIPOS.map((f) => ({
    id: `foto-${f.id}`,
    modo: "FOTO" as Modo,
    fotoTipo: f.id,
    icono: ICONOS_FOTO[f.id],
    nombre: f.nombre,
    ayuda: f.ayuda,
    recomendada: f.id === "pack",
  })),
  {
    id: "foto-detallada",
    modo: "FOTO" as Modo,
    fotoTipo: "mejorar" as FotoTipoId,
    icono: "📋",
    nombre: "Foto detallada",
    ayuda: "Mandás la foto del producto y la IA arma sola un folleto de venta (como Gemini): título, talles, beneficios con íconos, colores y cuadro de venta. También la puede armar el panel gratis.",
    detallada: true,
  },
  {
    id: "foto-collage",
    modo: "FOTO" as Modo,
    fotoTipo: "mejorar" as FotoTipoId,
    icono: "🧩",
    nombre: "Juntar fotos en una",
    ayuda: "Gratis: pone tus fotos reales juntas en una sola imagen (hasta 4), con el título y los detalles escritos sin faltas. Ideal para mostrar el producto desde varios lados.",
    collage: true,
  },
  {
    id: "video-fotos",
    modo: "VIDEO" as Modo,
    videoTipo: "giro" as VideoTipoId,
    icono: "🎞️",
    nombre: "Video con tus fotos",
    ayuda: "Gratis: arma un video vertical con tus fotos reales, con movimiento suave, transiciones y tu texto.",
    panelVideo: true,
  },
  // Videos con IA de video: necesitan una IA paga conectada (opcional).
  ...VIDEO_TIPOS.map((v) => ({
    id: `video-${v.id}`,
    modo: "VIDEO" as Modo,
    videoTipo: v.id,
    icono: ICONOS_VIDEO[v.id],
    nombre: `Video: ${v.nombre} · paga`,
    ayuda: v.ayuda,
  })),
];

// En el paso 3 se pueden marcar hasta 10 fotos (el video con tus fotos usa
// todas; las ediciones con IA usan las primeras 4).
const MAX_FOTOS_BASE = 10;
const MAX_FOTOS_IA = 4;

// La IA elegida: gratis dentro del panel, una web gratis o un modelo pago.
type EleccionIA = { clase: "panel" | "gratis" | "paga"; id: string };

// Video gratis hecho en el navegador con las fotos reales del producto.
const VIDEO_PANEL = {
  id: "video-fotos",
  nombre: "Video con tus fotos",
  empresa: "Hecho en tu panel",
  detalle: "Gratis y sin límite. Movimiento suave, transiciones y tu texto, con las fotos reales.",
};

function limpiarEspacios(t: string) {
  return t.replace(/\s+/g, " ").trim();
}

function Chip({
  activo,
  onClick,
  children,
}: {
  activo: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1.5 text-xs border transition ${
        activo
          ? "bg-navy text-white border-navy"
          : "bg-white text-gray-700 border-gray-300 hover:border-navy"
      }`}
    >
      {children}
    </button>
  );
}

// Lo que se le pide a la IA en la foto detallada: lo escrito + los datos reales.
function extraDetallada(extra: string, detalles: string) {
  const datos = detalles
    .split("\n")
    .map((d) => d.trim())
    .filter(Boolean);
  return [extra.trim(), datos.length ? `Datos reales del producto para usar en los textos: ${datos.join("; ")}` : ""]
    .filter(Boolean)
    .join(". ");
}

function TarjetaIA({
  activa,
  onClick,
  nombre,
  empresa,
  detalle,
  etiqueta,
  recomendada,
  apagada,
}: {
  activa: boolean;
  onClick: () => void;
  nombre: string;
  empresa: string;
  detalle: string;
  etiqueta: string;
  recomendada?: boolean;
  apagada?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left rounded-lg border-2 p-2.5 transition flex flex-col gap-0.5 ${
        activa ? "border-navy bg-navy/5" : "border-gray-200 hover:border-gray-400 bg-white"
      } ${apagada && !activa ? "opacity-60" : ""}`}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-gray-900">
          {recomendada && "⭐ "}
          {nombre}
        </span>
        <span className="text-[10px] font-semibold rounded-full px-2 py-0.5 bg-gray-100 text-gray-700 whitespace-nowrap">
          {etiqueta}
        </span>
      </span>
      <span className="text-[11px] text-gray-500">{empresa}</span>
      <span className="text-[11px] text-gray-600 leading-snug">{detalle}</span>
    </button>
  );
}

export default function EstudioIA({
  productoId,
  producto,
  marca: marcaProducto = "",
  descripcion = "",
  catalogo = { colores: [], talles: [] },
  fotos,
  falActivo,
  cfActivo = false,
  paso,
  irA,
  onNuevos,
  onPublicar,
  onTextoPublicacion,
}: {
  productoId: string;
  producto: string;
  // Marca cargada en el producto (apertura del video y marca de agua).
  marca?: string;
  // Descripción del catálogo, para sugerir los detalles que van escritos en la foto.
  descripcion?: string;
  // Colores y talles cargados en el catálogo (para la foto detallada).
  catalogo?: { colores: string[]; talles: string[] };
  fotos: Media[];
  falActivo: boolean;
  cfActivo?: boolean;
  // Paso de Edición que se muestra (3 a 8) y cómo pasar a otro.
  paso: number;
  irA: (paso: number) => void;
  onNuevos: () => void | Promise<void>;
  // Lleva lo elegido al publicador (ya aprobado) para elegir redes y publicar.
  onPublicar?: (ids: string[], tipo: Modo) => void;
  // Lo que se pidió para el texto de la publicación (lo usa el paso 8).
  onTextoPublicacion?: (texto: string) => void;
}) {
  const [tareaId, setTareaId] = useState(TAREAS[0].id);
  const [seleccion, setSeleccion] = useState<string[]>([]);
  const [escena, setEscena] = useState<EscenaId>("playa");
  const [escenaPersonalizada, setEscenaPersonalizada] = useState("");
  const [persona, setPersona] = useState<PersonaId>("mujer");
  const [formato, setFormato] = useState<FormatoId>("4:5");
  const [duracion, setDuracion] = useState<5 | 10>(5);
  // Por defecto, siempre una gratis: primero la que funciona dentro del panel.
  const [ia, setIa] = useState<Record<Modo, EleccionIA>>(() => ({
    FOTO: { clase: "panel", id: MODELOS_GRATIS[0].id },
    VIDEO: { clase: "panel", id: VIDEO_PANEL.id },
  }));
  const [progreso, setProgreso] = useState<number | null>(null);
  // Videos armados que todavía no se guardaron: se juntan para comparar.
  const [borradores, setBorradores] = useState<(VideoArmado & { url: string; clave: number })[]>([]);
  // Resultados elegidos para publicar juntos (se pueden mezclar de distintas IA).
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [verTodas, setVerTodas] = useState(false);
  const [extra, setExtra] = useState("");
  // Con varias fotos marcadas: cada una se edita por separado y, si querés,
  // después se juntan las editadas en una sola imagen (collage).
  const [porSeparado, setPorSeparado] = useState(false);
  // Foto detallada: gratis en Gemini (la pegás vos), con IA paga dentro del panel
  // (Nano Banana Pro, la misma de Gemini) o armada por el panel con diseño fijo.
  const [modoDetallada, setModoDetallada] = useState<"gemini" | "ia" | "panel">("panel");
  const [subiendo, setSubiendo] = useState(false);
  // La IA paga de la foto detallada: la económica o la mejor (Pro).
  const [iaDetallada] = useState<"nano-banana" | "nano-banana-pro">("nano-banana");
  const [textoPublicacion, setTextoPublicacion] = useState("");
  const [avance, setAvance] = useState<string | null>(null);
  // Detalles escritos sobre la foto por el panel (uno por renglón).
  const [detallesTexto, setDetallesTexto] = useState("");
  // Textos de la foto detallada: arrancan con los datos del catálogo.
  const [ficha, setFicha] = useState<DatosFichaFoto>(() => ({
    titulo: producto,
    frase: "",
    talles: rangoTalles(catalogo.talles),
    beneficios: detallesDeDescripcion(descripcion, 3).map((d) => ({ titulo: d, texto: "" })),
    colores: catalogo.colores.join(", "),
    cajaTitulo: "",
    cajaTexto: "",
    cta: "Consultanos ahora",
    paleta: "violeta",
  }));
  // Foto de cada color en la foto detallada (color -> id de la foto), elegida a mano.
  const [fotosColorFicha, setFotosColorFicha] = useState<Record<string, string>>({});
  // Página web de donde traer los detalles (por ejemplo, la del fabricante).
  const [paginaWeb, setPaginaWeb] = useState("");
  const [leyendoPagina, setLeyendoPagina] = useState(false);
  // Textos de la foto detallada escritos por la IA gratis (para qué foto ya se hicieron).
  const [textosDe, setTextosDe] = useState<string | null>(null);
  const [escribiendo, setEscribiendo] = useState(false);
  // Trabajos de la IA paga que esperan que les escribamos el texto al terminar.
  const textoPendiente = useRef<Map<string, TextoFoto>>(new Map());
  // Anuncio UGC: qué hace la persona y la descripción del vendedor.
  const [accion, setAccion] = useState<AccionUgcId>("auto");
  const [detalle, setDetalle] = useState("");
  const [texto, setTexto] = useState("");
  const [textoPos, setTextoPos] = useState<TextoPosId>("arriba");
  // Editor del video con tus fotos (estilo CapCut, todo en el navegador).
  const [segFoto, setSegFoto] = useState(3);
  const [transicion, setTransicion] = useState<Transicion>("fundido");
  const [movimiento, setMovimiento] = useState(true);
  const [estiloTexto, setEstiloTexto] = useState<EstiloTexto>("pop");
  const [texto2, setTexto2] = useState("");
  const [texto2Pos, setTexto2Pos] = useState<PosTexto>("abajo");
  const [sticker, setSticker] = useState<string | null>(null);
  const [stickerPos, setStickerPos] = useState<PosSticker>("arriba-der");
  const [musica, setMusica] = useState<File | null>(null);
  const [volumen, setVolumen] = useState(0.8);
  const [cierre, setCierre] = useState(true);
  // Marca del producto en el video: apertura (se abre el envase y aparece la
  // marca) y marca de agua. Arrancan prendidas si el producto tiene marca cargada.
  const [marcaVideo, setMarcaVideo] = useState(marcaProducto);
  const [apertura, setApertura] = useState(Boolean(marcaProducto.trim()));
  const [conMarcaDeAgua, setConMarcaDeAgua] = useState(Boolean(marcaProducto.trim()));
  const hayMarca = Boolean(marcaVideo.trim());
  // Estilos de publicidad marcados: sale una edición por cada uno.
  const [estilos, setEstilos] = useState<EstiloId[]>(["publicidad"]);
  const [copiado, setCopiado] = useState<number | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  // Qué IA de respaldo hizo las fotos cuando Cloudflare no tenía cupo (informativo).
  const [respaldo, setRespaldo] = useState("");
  const [trabajos, setTrabajos] = useState<Trabajo[]>([]);
  const listosAntes = useRef<Set<string>>(new Set());
  const inicializado = useRef(false);

  // Los videos con IA (pagos) aparecen solo si conectaste una IA paga.
  const tareas = TAREAS.filter((t) => t.modo === "FOTO" || t.panelVideo || falActivo);
  const tarea = tareas.find((t) => t.id === tareaId) || tareas[0];
  const modo = tarea.modo;
  const fotoTipo: FotoTipoId = tarea.fotoTipo || "pack";
  const videoTipo: VideoTipoId = tarea.videoTipo || "giro";
  const herramientaFoto = FOTO_TIPOS.find((f) => f.id === fotoTipo)!;
  const esDetallada = Boolean(tarea.detallada);
  const detalladaConIA = esDetallada && modoDetallada === "ia";
  const detalladaGemini = esDetallada && modoDetallada === "gemini";
  // Las dos que hace una IA a partir de la foto (folleto tipo Gemini).
  const fichaIA = detalladaConIA || detalladaGemini;
  // Hechas por el panel, sin IA: el collage y la foto detallada armada por el panel.
  const esCollage = Boolean(tarea.collage) || (esDetallada && modoDetallada === "panel");
  const usaEscena = esCollage || esDetallada ? false : modo === "VIDEO" ? !tarea.panelVideo : herramientaFoto.usaEscena;
  const usaPersona = esCollage || esDetallada
    ? false
    : modo === "FOTO"
    ? herramientaFoto.usaPersona
    : videoTipo === "persona" || videoTipo === "ugc";
  // El video con tus fotos no puede crear una persona: el UGC va con una IA de video.
  const esUgc = modo === "VIDEO" && videoTipo === "ugc";
  const panelVideo = Boolean(tarea.panelVideo);

  // Por defecto usamos la primera foto como base.
  useEffect(() => {
    setSeleccion((prev) => {
      const validas = prev.filter((id) => fotos.some((f) => f.id === id)).slice(0, MAX_FOTOS_BASE);
      if (validas.length > 0) return validas;
      return fotos[0] ? [fotos[0].id] : [];
    });
  }, [fotos]);

  const prompts = useMemo(() => {
    if (fichaIA) {
      return promptsFotos("escena", {
        producto,
        escena: "estudio",
        escenaPersonalizada: "",
        persona: "ninguna",
        formato,
        extra: extraDetallada(extra, detallesTexto),
        texto: "",
        textoPos,
        estilos: ["ficha"],
      }).map((p) => ({ ...p, titulo: "Foto detallada con IA" }));
    }
    if (modo === "FOTO") {
      return promptsFotos(fotoTipo, {
        producto,
        escena,
        escenaPersonalizada,
        persona,
        formato,
        extra,
        texto,
        textoPos,
        estilos,
      });
    }
    return [
      {
        titulo: "Video",
        prompt: promptVideo({
          producto,
          tipo: videoTipo,
          escena,
          escenaPersonalizada,
          persona,
          extra,
          texto,
          textoPos,
          accion,
          detalle,
        }),
      },
    ];
  }, [modo, fotoTipo, producto, escena, escenaPersonalizada, persona, formato, videoTipo, extra, texto, textoPos, estilos, accion, detalle, fichaIA, detallesTexto]);

  const herramientas = herramientasPara(modo);
  const modelos = modelosPara(modo);
  const eleccion = ia[modo];
  const herramienta = herramientas.find((h) => h.id === eleccion.id) || herramientas[0];
  // Para no llenar la pantalla: se ven las primeras y la elegida; el resto con "Ver todas".
  const VISIBLES = 4;
  const herramientasVisibles = verTodas
    ? herramientas
    : herramientas.filter((h, i) => i < VISIBLES || (eleccion.clase === "gratis" && h.id === herramienta.id));
  const modelo = detalladaConIA
    ? buscarModelo("FOTO", iaDetallada)
    : buscarModelo(modo, eleccion.clase === "paga" ? eleccion.id : undefined);
  const modeloGratis = MODELOS_GRATIS.find((m) => m.id === eleccion.id) || MODELOS_GRATIS[0];
  const textoFoto: TextoFoto = {
    titulo: limpiarEspacios(texto),
    pos: textoPos === "abajo" ? "abajo" : "arriba",
    detalles: detallesTexto.split("\n").map(limpiarEspacios).filter(Boolean),
  };
  // Las fotos que de verdad se usan con la tarea elegida.
  const usadas = panelVideo ? seleccion : seleccion.slice(0, MAX_FOTOS_IA);
  // Grupos de fotos que se mandan a la IA: cada foto sola, o todas juntas.
  const separar = modo === "FOTO" && !esCollage && !esDetallada && usadas.length > 1;
  const juntarDespues = separar && !porSeparado;
  const grupos = separar ? usadas.map((id) => [id]) : [usadas];
  const nombrePanel = modo === "VIDEO" ? VIDEO_PANEL.nombre : modeloGratis.nombre;
  const cantidadFotos = esCollage
    ? 1
    : modo === "FOTO"
    ? prompts.length * grupos.length + (juntarDespues ? 1 : 0)
    : 0;
  const costo = costoTexto(modelo, modo, duracion, cantidadFotos);

  const seleccionadas = usadas
    .map((id) => fotos.find((f) => f.id === id))
    .filter((f): f is Media => Boolean(f));

  // El video con tus fotos se hace en el panel; los otros videos, con la IA paga.
  useEffect(() => {
    if (modo !== "VIDEO") return;
    if (panelVideo && ia.VIDEO.clase !== "panel") {
      setIa((prev) => ({ ...prev, VIDEO: { clase: "panel", id: VIDEO_PANEL.id } }));
    } else if (!panelVideo && ia.VIDEO.clase !== "paga") {
      setIa((prev) => ({ ...prev, VIDEO: { clase: "paga", id: modelosPara("VIDEO")[0].id } }));
    }
  }, [modo, panelVideo, ia.VIDEO.clase]);

  // Escribe el texto sobre una foto hecha por la IA y la reemplaza. Devuelve la URL nueva.
  async function ponerTexto(mediaId: string, url: string, tf: TextoFoto) {
    try {
      const foto = await ponerTextoEnFoto(url, tf);
      const form = new FormData();
      form.append("datos", JSON.stringify({ accion: "texto", productoId, mediaId }));
      form.append("foto", foto, "foto.jpg");
      const r = await fetch("/api/ia/gratis", { method: "POST", body: form });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error);
      return data.url as string;
    } catch {
      setError("La foto salió bien, pero no se pudo escribir el texto encima. Probá de nuevo.");
      return null;
    }
  }

  async function escribirTexto(mediaIds: string[], tf: TextoFoto) {
    if (mediaIds.length === 0) return;
    const r = await fetch(`/api/ia/estudio?productoId=${productoId}`, { cache: "no-store" });
    if (!r.ok) return;
    const lista: Trabajo[] = await r.json();
    for (const id of mediaIds) {
      const m = lista.find((t) => t.media?.id === id)?.media;
      if (m) await ponerTexto(m.id, m.url, tf);
    }
  }

  async function traerDePagina() {
    if (!paginaWeb.trim()) return;
    setError("");
    setLeyendoPagina(true);
    const r = await fetch("/api/ia/pagina", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: paginaWeb.trim(), producto }),
    });
    const data = await r.json().catch(() => ({}));
    setLeyendoPagina(false);
    if (!r.ok) {
      setError(data.error || "No se pudo leer la página.");
      return;
    }
    setDetallesTexto((data.detalles as string[]).join("\n"));
    if (esDetallada) {
      setFicha((f) => ({
        ...f,
        beneficios: (data.detalles as string[]).slice(0, 4).map((d) => ({ titulo: d, texto: "" })),
      }));
    }
  }

  function elegirIA(e: EleccionIA) {
    setIa((prev) => ({ ...prev, [modo]: e }));
  }

  const cargarTrabajos = useCallback(async () => {
    const r = await fetch(`/api/ia/estudio?productoId=${productoId}`, { cache: "no-store" });
    if (!r.ok) return;
    const data: Trabajo[] = await r.json();
    // Las fotos de la IA paga que terminaron y llevan texto: se lo escribimos.
    const conTexto = data.filter(
      (t) => t.estado === "LISTO" && t.media && textoPendiente.current.has(t.id)
    );
    for (const t of conTexto) {
      const tf = textoPendiente.current.get(t.id)!;
      textoPendiente.current.delete(t.id);
      const nueva = await ponerTexto(t.media!.id, t.media!.url, tf);
      if (nueva) t.media = { ...t.media!, url: nueva };
    }
    setTrabajos(data);
    // Si algo terminó desde la última consulta, recargamos las fotos/videos.
    const listos = data.filter((t) => t.estado === "LISTO").map((t) => t.id);
    const nuevos = listos.some((id) => !listosAntes.current.has(id));
    listos.forEach((id) => listosAntes.current.add(id));
    if (nuevos && inicializado.current) onNuevos();
    inicializado.current = true;
  }, [productoId, onNuevos]);

  useEffect(() => {
    cargarTrabajos();
  }, [cargarTrabajos]);

  const hayPendientes = trabajos.some((t) => t.estado === "PENDIENTE");
  useEffect(() => {
    if (!hayPendientes) return;
    const t = setInterval(cargarTrabajos, 6000);
    return () => clearInterval(t);
  }, [hayPendientes, cargarTrabajos]);

  function alternar(id: string) {
    setSeleccion((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length >= MAX_FOTOS_BASE
        ? [...prev.slice(1), id]
        : [...prev, id]
    );
  }

  // Baja la foto del producto a la compu para adjuntarla en Gemini.
  async function descargarFoto(url: string) {
    try {
      const r = await fetch(url);
      const b = await r.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      a.download = `${producto.replace(/[^\w\s-]/g, "").trim() || "producto"}.jpg`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch {
      window.open(url, "_blank");
    }
  }

  async function copiar(i: number) {
    try {
      await navigator.clipboard.writeText(prompts[i].prompt);
      setCopiado(i);
      setTimeout(() => setCopiado(null), 2500);
    } catch {
      setError("No se pudo copiar. Seleccioná el texto y copialo a mano.");
    }
  }

  const problemaOpciones = (() => {
    if (esDetallada && !fichaIA && !cfActivo && !ficha.titulo.trim()) return "Escribí el título de la foto detallada.";
    if (esCollage && !esDetallada && seleccion.length < 2)
      return "Para juntar fotos marcá al menos 2 en el paso 3.";
    if (modo === "VIDEO" && videoTipo === "colores" && seleccion.length < 2)
      return "Para el cambio de color marcá 2 fotos en distintos colores (paso 3).";
    if (usaEscena && escena === "personalizada" && !escenaPersonalizada.trim())
      return "Describí el lugar que querés.";
    return null;
  })();
  const problema = seleccion.length === 0 ? "Elegí al menos una foto de base (paso 3)." : problemaOpciones;
  const problemaIA = (() => {
    if (detalladaGemini) return null;
    if (detalladaConIA)
      return falActivo ? null : "Para la foto detallada con IA conectá fal.ai en el paso 1 · Conectar IAs.";
    if (esCollage) return null;
    if (ia[modo].clase === "panel" && modo === "FOTO" && !cfActivo)
      return "Para usar la IA gratis conectala en el paso 1 · Conectar IAs.";
    if (ia[modo].clase === "paga" && !falActivo)
      return "Para usar esta IA conectá fal.ai en el paso 1 · Conectar IAs.";
    return null;
  })();
  // Desde cuándo se pidió la última edición, para mostrar lo nuevo en el paso 7.
  const [desde, setDesde] = useState<number | null>(null);

  async function generar() {
    if (problema) return;
    const que = detalladaConIA
      ? "1 foto detallada"
      : modo === "FOTO"
        ? cantidadFotos > 1
          ? `${cantidadFotos} fotos (${prompts.map((p) => p.titulo.toLowerCase()).join(", ")}${
              separar ? `, para cada una de las ${grupos.length} fotos` : ""
            })`
          : `1 foto (${herramientaFoto.nombre.toLowerCase()})`
        : `un video de ${duracion} segundos`;
    if (!confirm(`¿Generar ${que} con ${modelo.nombre}? Costo: ${costo}.`)) return;
    setError("");
    setEnviando(true);
    setDesde(Date.now());
    const lotes = modo === "FOTO" ? grupos : [usadas];
    for (let i = 0; i < lotes.length; i++) {
    if (lotes.length > 1) setAvance(`Foto ${i + 1} de ${lotes.length}...`);
    const r = await fetch("/api/ia/estudio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productoId,
        tipo: modo,
        mediaIds: lotes[i],
        modeloId: modelo.id,
        // La foto detallada con IA: folleto de venta hecho por la IA con la foto real.
        fotoTipo: detalladaConIA ? "escena" : fotoTipo,
        escena: detalladaConIA ? "estudio" : escena,
        escenaPersonalizada: detalladaConIA ? "" : escenaPersonalizada,
        persona: detalladaConIA ? "ninguna" : persona,
        formato,
        videoTipo,
        duracion,
        extra: detalladaConIA ? extraDetallada(extra, detallesTexto) : extra,
        accion,
        detalle,
        // En las fotos el texto lo escribe el panel después (la IA escribe con faltas).
        texto: modo === "FOTO" ? "" : texto,
        textoPos,
        estilos: detalladaConIA ? ["ficha"] : estilos,
      }),
    });
    const data = await r.json().catch(() => ({}));
    if (r.ok && modo === "FOTO" && !detalladaConIA && hayTexto(textoFoto) && Array.isArray(data)) {
      (data as { id: string }[]).forEach((t) => textoPendiente.current.set(t.id, textoFoto));
    }
    if (!r.ok) {
      setEnviando(false);
      setAvance(null);
      setError(data.error || "No se pudo enviar a la IA.");
      if (i > 0) await cargarTrabajos();
      return;
    }
    }
    setEnviando(false);
    setAvance(null);
    await cargarTrabajos();
    irA(7);
  }

  // Fotos con la IA gratis del panel (FLUX.2 Klein en Cloudflare).
  async function generarGratis() {
    if (problema) return;
    setError("");
    setEnviando(true);
    setDesde(Date.now());
    let hechas = 0;
    // Para juntar después: la primera foto editada de cada foto de base.
    const paraJuntar: string[] = [];
    try {
      for (let i = 0; i < grupos.length; i++) {
      if (grupos.length > 1) setAvance(`Editando foto ${i + 1} de ${grupos.length}...`);
      const form = new FormData();
      form.append(
        "datos",
        JSON.stringify({
          productoId,
          modeloId: modeloGratis.id,
          fotoTipo,
          escena,
          escenaPersonalizada,
          persona,
          formato,
          extra,
          texto: "",
          textoPos,
          estilos,
        })
      );
      const fotosGrupo = grupos[i]
        .map((id) => fotos.find((f) => f.id === id))
        .filter((f): f is Media => Boolean(f));
      const refs = await Promise.all(fotosGrupo.map((f) => achicarFoto(f.url)));
      refs.forEach((b, j) => form.append(`ref_${j}`, b, `ref${j}.jpg`));
      const r = await fetch("/api/ia/gratis", { method: "POST", body: form });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "La IA gratis no pudo generar la foto.");
      hechas++;
      const ids = ((data.trabajos || []) as { mediaId: string | null }[])
        .map((t) => t.mediaId)
        .filter((id): id is string => Boolean(id));
      if (juntarDespues) {
        if (ids[0]) paraJuntar.push(ids[0]);
      } else if (hayTexto(textoFoto)) {
        await escribirTexto(ids, textoFoto);
      }
      if (data.respaldo) setRespaldo(data.respaldo);
      if (data.aviso) throw new Error(data.aviso);
      }
      if (juntarDespues && paraJuntar.length > 1) {
        setAvance("Juntando las fotos editadas...");
        const r = await fetch(`/api/ia/estudio?productoId=${productoId}`, { cache: "no-store" });
        const lista: Trabajo[] = r.ok ? await r.json() : [];
        const urls = paraJuntar
          .map((id) => lista.find((t) => t.media?.id === id)?.media?.url)
          .filter((u): u is string => Boolean(u));
        await guardarCollage(urls);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "La IA gratis no pudo generar la foto.");
    }
    setAvance(null);
    if (hechas > 0) {
      await cargarTrabajos();
      await onNuevos();
      irA(7);
    }
    setEnviando(false);
  }

  // Collage gratis: junta las fotos reales en una, con el texto escrito por el panel.
  async function guardarCollage(urls: string[]) {
    let foto = await armarCollage(urls, formato);
    if (hayTexto(textoFoto)) {
      const temporal = URL.createObjectURL(foto);
      foto = await ponerTextoEnFoto(temporal, textoFoto);
      URL.revokeObjectURL(temporal);
    }
    const form = new FormData();
    form.append("datos", JSON.stringify({ accion: "collage", productoId }));
    form.append("foto", foto, "collage.jpg");
    const r = await fetch("/api/ia/gratis", { method: "POST", body: form });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || "No se pudo guardar el collage.");
  }

  // La IA gratis mira la foto del producto y escribe los textos de la ficha.
  async function escribirTextosFicha(): Promise<DatosFichaFoto | null> {
    const foto = seleccionadas[0];
    if (!foto) return null;
    setEscribiendo(true);
    setError("");
    try {
      const r = await fetch("/api/ia/textos-ficha", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productoId, mediaId: foto.id, extra: extraDetallada(extra, detallesTexto) }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "La IA gratis no pudo escribir los textos.");
      const nueva: DatosFichaFoto = {
        ...ficha,
        ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined && v !== "")),
        beneficios: Array.isArray(data.beneficios) && data.beneficios.length ? data.beneficios : ficha.beneficios,
      };
      setFicha(nueva);
      setTextosDe(foto.id);
      return nueva;
    } catch (e) {
      setError(e instanceof Error ? e.message : "La IA gratis no pudo escribir los textos.");
      return null;
    } finally {
      setEscribiendo(false);
    }
  }

  async function armarCollageGratis() {
    if (problema) return;
    setError("");
    setEnviando(true);
    setDesde(Date.now());
    try {
      if (esDetallada) {
        // Si la IA todavía no escribió los textos para esta foto, los escribe ahora.
        let datos = ficha;
        if (cfActivo && textosDe !== seleccionadas[0]?.id) datos = (await escribirTextosFicha()) || ficha;
        if (!datos.titulo.trim()) throw new Error("Escribí el título de la foto detallada.");
        // El panel dibuja el aviso con la foto real (la IA solo propone textos).
        // Cada color lleva la foto que se le eligió, nunca una por orden.
        const colores = separarColores(datos.colores);
        // Edición profesional con IA de la foto (recorte Bria + escalado Recraft).
        // Calidad siempre al 100%: si la IA no puede, no se guarda.
        const pro = await prepararFotoPro(productoId, seleccionadas[0].id, seleccionadas[0].url);
        if (pro.aviso) throw new Error(pro.aviso);
        const piezas = await armarPublicidad(
          // La escena de estudio sale de lo que es el producto (nombre y descripción).
          { ...publicidadDesdeFicha(datos, marcaProducto), escena: elegirEscena(`${producto} ${descripcion} ${datos.titulo}`) },
          seleccionadas[0].url,
          colores.map((c) => seleccionadas.find((f) => f.id === fotosColorFicha[c])?.url || null),
          { ignorar: [producto, marcaProducto], recorteIA: pro.lienzo }
        );
        if (piezas.problemas.length) {
          throw new Error(`Antes de guardar, corregí esto: ${piezas.problemas.join(" ")}`);
        }
        // Foto algo chica, ortografía sin revisar o sugerencias de ortografía: se
        // muestran y vos decidís si guardar así (no bloquean).
        const avisos = [
          ...piezas.avisos,
          ...(piezas.sugerencias.length
            ? [`Sugerencias de ortografía (podés ignorarlas):\n${piezas.sugerencias.map((f) => `• ${textoDeFalta(f)}`).join("\n")}`]
            : []),
        ];
        if (avisos.length && !window.confirm(`${avisos.join("\n\n")}\n\n¿Guardar la foto detallada así?`)) {
          throw new Error("No se guardó: corregí los textos y volvé a crearla.");
        }
        for (const formato of ["feed", "historia"] as const) {
          const form = new FormData();
          form.append("datos", JSON.stringify({ accion: "collage", productoId, modelo: `publicidad-${formato}` }));
          form.append("foto", piezas[formato], `foto-detallada-${formato}.jpg`);
          const r = await fetch("/api/ia/gratis", { method: "POST", body: form });
          const data = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(data.error || "No se pudo guardar la foto detallada.");
        }
      } else {
        await guardarCollage(seleccionadas.map((f) => f.url));
      }
      await cargarTrabajos();
      await onNuevos();
      irA(7);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo armar el collage.");
    }
    setEnviando(false);
  }

  // Video gratis: se arma en el navegador y se muestra antes de guardarlo.
  async function armarVideoGratis() {
    if (problema) return;
    setError("");
    setProgreso(0);
    setDesde(Date.now());
    try {
      const textos: TextoVideo[] = [
        { texto: texto.trim(), pos: textoPos, estilo: estiloTexto },
        { texto: texto2.trim(), pos: texto2Pos, estilo: estiloTexto },
      ].filter((t) => t.texto);
      const v = await armarVideo({
        urls: seleccionadas.map((f) => f.url),
        segundosPorFoto: segFoto,
        transicion,
        movimiento,
        textos,
        sticker: sticker ? { id: sticker, pos: stickerPos } : null,
        musica: musica ? { archivo: musica, volumen } : null,
        cierre,
        marca: marcaVideo,
        apertura: apertura && hayMarca,
        marcaDeAgua: conMarcaDeAgua && hayMarca,
        onProgreso: setProgreso,
      });
      setBorradores((prev) => [{ ...v, url: URL.createObjectURL(v.blob), clave: Date.now() }, ...prev]);
      irA(7);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo armar el video.");
    }
    setProgreso(null);
  }

  function quitarBorrador(clave: number) {
    setBorradores((prev) => {
      const b = prev.find((x) => x.clave === clave);
      if (b) URL.revokeObjectURL(b.url);
      return prev.filter((x) => x.clave !== clave);
    });
  }

  async function guardarVideo(videoListo: (typeof borradores)[number]) {
    setError("");
    setEnviando(true);
    try {
      const nombre = `video-${Date.now()}.${videoListo.extension}`;
      const blob = await upload(`productos/${productoId}/videos/${nombre}`, videoListo.blob, {
        access: "public",
        handleUploadUrl: "/api/media/upload",
        clientPayload: JSON.stringify({ productoId, tipo: "VIDEO" }),
        contentType: videoListo.tipo,
      });
      const r = await fetch(`/api/productos/${productoId}/media`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: blob.url,
          pathname: blob.pathname,
          tipo: "VIDEO",
          nombre,
          tamano: videoListo.blob.size,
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
      quitarBorrador(videoListo.clave);
      await cargarTrabajos();
      await onNuevos();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar el video.");
    }
    setEnviando(false);
  }

  const [ocupado, setOcupado] = useState<string | null>(null);

  // Aprueba lo que hizo la IA y lo lleva a "Publicar en redes".
  async function usarResultados(lista: NonNullable<Trabajo["media"]>[]) {
    setError("");
    setOcupado(lista[0].id);
    for (const m of lista) {
      if (m.aprobado) continue;
      const r = await fetch(`/api/productos/${productoId}/media/${m.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accion: "aprobar" }),
      });
      if (!r.ok) {
        setOcupado(null);
        setError("No se pudo aprobar. Probá de nuevo.");
        return;
      }
    }
    await cargarTrabajos();
    await onNuevos();
    setOcupado(null);
    onPublicar?.(
      lista.map((m) => m.id),
      lista[0].tipo
    );
  }

  function alternarElegida(id: string) {
    setElegidas((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function actualizar() {
    setOcupado("actualizar");
    await cargarTrabajos();
    await onNuevos();
    setOcupado(null);
  }

  // "Más como esta": 2 versiones nuevas con el mismo estilo que un resultado.
  async function masComoEsta(t: Trabajo) {
    if (!t.media) return;
    setError("");
    setOcupado(`variar-${t.id}`);
    try {
      const form = new FormData();
      form.append(
        "datos",
        JSON.stringify({ productoId, modeloId: modeloGratis.id, variarDe: t.id, formato })
      );
      const urls = [t.media.url, ...seleccionadas.map((f) => f.url)].slice(0, 4);
      const refs = await Promise.all(urls.map((u) => achicarFoto(u)));
      refs.forEach((b, i) => form.append(`ref_${i}`, b, `ref${i}.jpg`));
      const r = await fetch("/api/ia/gratis", { method: "POST", body: form });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "La IA gratis no pudo generar más opciones.");
      if (data.respaldo) setRespaldo(data.respaldo);
      if (data.aviso) setError(data.aviso);
      await cargarTrabajos();
      await onNuevos();
    } catch (e) {
      setError(e instanceof Error ? e.message : "La IA gratis no pudo generar más opciones.");
    }
    setOcupado(null);
  }

  async function descartar(m: NonNullable<Trabajo["media"]>) {
    if (!confirm("¿Descartar este resultado? Se borra del producto.")) return;
    setOcupado(m.id);
    await fetch(`/api/productos/${productoId}/media/${m.id}`, { method: "DELETE" });
    setElegidas((prev) => prev.filter((x) => x !== m.id));
    await cargarTrabajos();
    onNuevos();
    setOcupado(null);
  }

  // Todas las versiones listas, de la más nueva a la más vieja. No se borra
  // ninguna hasta que el usuario la descarte.
  const resultados = trabajos.filter((t) => t.estado === "LISTO" && t.media);
  const mediasElegidas = elegidas
    .map((id) => resultados.find((t) => t.media?.id === id)?.media)
    .filter((m): m is NonNullable<Trabajo["media"]> => Boolean(m));
  const mezclaTipos = new Set(mediasElegidas.map((m) => m.tipo)).size > 1;
  const variosVideos = mediasElegidas.filter((m) => m.tipo === "VIDEO").length > 1;
  const otrosTrabajos = trabajos.filter((t) => !(t.estado === "LISTO" && t.media));

  // Lo último que se hizo (paso 7). Margen de 1 minuto por si el reloj del servidor difiere.
  const nuevos = desde
    ? resultados.filter((t) => new Date(t.createdAt).getTime() >= desde - 60_000)
    : [];
  const ultimos = nuevos.length > 0 ? nuevos : resultados.slice(0, 6);

  // Paso 8: repetir la misma edición con las mismas opciones.
  // Sube la foto que hiciste en Gemini (u otra web gratis) y la deja en los resultados.
  async function subirResultadoWeb(archivos: FileList | null) {
    if (!archivos || archivos.length === 0) return;
    setError("");
    setSubiendo(true);
    setDesde(Date.now());
    try {
      const ids: string[] = [];
      for (const archivo of Array.from(archivos).slice(0, 4)) {
        const temporal = URL.createObjectURL(archivo);
        const foto = await achicarFoto(temporal, 2048);
        URL.revokeObjectURL(temporal);
        const form = new FormData();
        form.append(
          "datos",
          JSON.stringify({ accion: "collage", productoId, modelo: esDetallada ? "gemini-detallada" : "gemini-web" })
        );
        form.append("foto", foto, "gemini.jpg");
        const r = await fetch("/api/ia/gratis", { method: "POST", body: form });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || "No se pudo subir la foto.");
        if (data.mediaId) ids.push(data.mediaId);
      }
      // En las fotos comunes, el texto lo escribe el panel sin faltas.
      if (!esDetallada && hayTexto(textoFoto)) await escribirTexto(ids, textoFoto);
      await cargarTrabajos();
      await onNuevos();
      irA(7);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo subir la foto.");
    }
    setSubiendo(false);
  }

  const cajaSubirResultado = (
    <label className="flex flex-col gap-1.5 rounded-md border-2 border-dashed border-green-400 bg-white p-3 cursor-pointer hover:bg-green-50">
      <span className="text-sm font-semibold text-green-900">
        {subiendo ? "Subiendo..." : "📥 Subí acá la foto que te hizo Gemini"}
      </span>
      <span className="text-xs text-green-900/80">
        Queda en Resultados y desde el paso 8 la publicás en tus redes.
      </span>
      <input
        type="file"
        accept="image/*"
        multiple
        disabled={subiendo}
        onChange={(e) => {
          subirResultadoWeb(e.target.files);
          e.target.value = "";
        }}
        className="text-xs"
      />
    </label>
  );

  // Al llegar al paso 6 con la foto detallada gratis, la IA escribe los textos sola.
  useEffect(() => {
    if (paso === 6 && esDetallada && modoDetallada === "panel" && cfActivo && !escribiendo && seleccionadas[0] && textosDe !== seleccionadas[0].id) {
      escribirTextosFicha();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paso, esDetallada, modoDetallada, cfActivo, seleccionadas[0]?.id]);

  function hacerDeNuevo() {
    if (detalladaGemini || (eleccion.clase === "gratis" && !esDetallada)) return irA(6);
    if (detalladaConIA) return generar();
    if (esCollage) return armarCollageGratis();
    if (eleccion.clase === "paga") return generar();
    if (modo === "VIDEO") return armarVideoGratis();
    return generarGratis();
  }

  if (paso < 3 || paso > 8) return null;

  if (fotos.length === 0 && paso !== 8) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-gray-600">
          Este producto todavía no tiene fotos. Subí al menos una foto real del producto (arriba, en
          “Subir o cambiar fotos”) para poder editarla.
        </p>
        <Navegacion onAtras={() => irA(paso === 3 ? 2 : 3)} />
      </div>
    );
  }


  const pasos = herramienta.pasos[modo];

  return (
    <div className="flex flex-col gap-6">
      {/* Paso 3 · Fotos */}
      {paso === 3 && (
        <>
          <p className="text-sm font-semibold text-navy">
            Fotos marcadas: {seleccion.length} de {fotos.length} · podés marcar hasta {MAX_FOTOS_BASE}
          </p>
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
            {fotos.map((f) => {
              const pos = seleccion.indexOf(f.id);
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => alternar(f.id)}
                  className={`relative rounded-lg overflow-hidden border-2 ${
                    pos >= 0 ? "border-navy" : "border-transparent opacity-60 hover:opacity-100"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.url} alt="" className="w-full aspect-square object-cover" />
                  {pos >= 0 && (
                    <span className="absolute top-1 left-1 w-5 h-5 rounded-full bg-navy text-white text-[11px] font-bold flex items-center justify-center">
                      {pos + 1}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-gray-500">
            El número indica el orden. En un video, la foto 1 es el inicio.
          </p>
          <Navegacion
            onAtras={() => irA(2)}
            onSiguiente={() => irA(4)}
            deshabilitado={seleccion.length === 0}
            aviso={seleccion.length === 0 ? "Marcá al menos una foto." : null}
          />
        </>
      )}

      {/* Paso 4 · Qué hacer y modelo */}
      {paso === 4 && (
        <>
          {(["FOTO", "VIDEO"] as Modo[]).map((grupo) => (
          <div key={grupo} className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-navy">
            {grupo === "FOTO" ? "📷 Fotos · ¿qué querés hacer?" : "🎬 Videos · ¿qué querés hacer?"}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {tareas.filter((t) => t.modo === grupo).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTareaId(t.id)}
                className={`text-left rounded-lg border-2 p-2.5 transition ${
                  tarea.id === t.id ? "border-navy bg-navy/5" : "border-gray-200 hover:border-gray-400"
                }`}
              >
                <span className="text-lg leading-none">{t.icono}</span>
                <span className="block text-sm font-semibold text-gray-900 mt-1">
                  {t.recomendada && "⭐ "}
                  {t.nombre}
                </span>
              </button>
            ))}
          </div>
          </div>
          ))}
          <p className="text-xs text-gray-500">{tarea.ayuda}</p>
          {modo === "FOTO" && !esCollage && Math.min(seleccion.length, MAX_FOTOS_IA) > 1 && (
            <div>
              <p className="text-xs font-medium text-gray-700 mb-1.5">
                Marcaste {Math.min(seleccion.length, MAX_FOTOS_IA)} fotos · ¿cómo las usa la IA?
              </p>
              <div className="flex flex-wrap gap-2">
                <Chip activo={!porSeparado} onClick={() => setPorSeparado(false)}>
                  Editarlas y juntarlas en una sola imagen
                </Chip>
                <Chip activo={porSeparado} onClick={() => setPorSeparado(true)}>
                  Una foto editada por cada una
                </Chip>
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {porSeparado
                  ? `Sale una edición por cada foto: en total ${cantidadFotos} fotos nuevas.`
                  : "La IA edita cada foto y después el panel las junta en una sola imagen, con el título y los detalles. También te quedan las editadas sueltas."}
                {eleccion.clase === "paga" &&
                  !porSeparado &&
                  " Con la IA paga las fotos se juntan después: elegí 🧩 Juntar fotos en una con las editadas."}
              </p>
            </div>
          )}
          {!panelVideo && seleccion.length > 4 && (
            <p className="text-xs text-amber-700">
              Esta edición usa hasta 4 fotos: se toman las primeras 4 que marcaste.
            </p>
          )}
          {usaPersona && (
            <div>
              <p className="text-xs font-medium text-gray-700 mb-1.5">Modelo · ¿quién aparece?</p>
              <div className="flex flex-wrap gap-2">
                {PERSONAS.filter((p) => p.id !== "ninguna").map((p) => (
                  <Chip key={p.id} activo={persona === p.id} onClick={() => setPersona(p.id)}>
                    {p.nombre}
                  </Chip>
                ))}
              </div>
              <p className="text-xs text-gray-500 mt-1.5">
                Siempre son personas adultas creadas por IA, que no existen.
              </p>
            </div>
          )}

          {usaEscena && (
            <div>
              <p className="text-xs font-medium text-gray-700 mb-1.5">Lugar / ambiente</p>
              <div className="flex flex-wrap gap-2">
                {ESCENAS.map((e) => (
                  <Chip key={e.id} activo={escena === e.id} onClick={() => setEscena(e.id)}>
                    {e.nombre}
                  </Chip>
                ))}
              </div>
              {escena === "personalizada" && (
                <input
                  value={escenaPersonalizada}
                  onChange={(e) => setEscenaPersonalizada(e.target.value)}
                  placeholder="Describilo (podés escribir en español): ej. un festival de música al aire libre"
                  className="mt-2 w-full rounded-md border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-navy"
                />
              )}
            </div>
          )}

          <div>
            <p className="text-xs font-medium text-gray-700 mb-1.5">
              {modo === "FOTO" ? "Formato" : panelVideo ? "Segundos por foto" : "Duración"}
            </p>
            <div className="flex flex-wrap gap-2">
              {panelVideo
                ? [2, 3, 4, 5].map((d) => (
                    <Chip key={d} activo={segFoto === d} onClick={() => setSegFoto(d)}>
                      {d} s
                    </Chip>
                  ))
                : modo === "FOTO"
                ? FORMATOS.map((f) => (
                    <Chip key={f.id} activo={formato === f.id} onClick={() => setFormato(f.id)}>
                      {f.nombre}
                    </Chip>
                  ))
                : [5, 10].map((d) => (
                    <Chip key={d} activo={duracion === d} onClick={() => setDuracion(d as 5 | 10)}>
                      {d} segundos
                    </Chip>
                  ))}
            </div>
            {panelVideo && (
              <p className="text-xs text-gray-500 mt-1">
                El video dura{" "}
                {duracionVideo({ urls: seleccionadas.map((f) => f.url), segundosPorFoto: segFoto, cierre, apertura: apertura && hayMarca })}{" "}
                segundos con {seleccionadas.length} foto{seleccionadas.length === 1 ? "" : "s"}
                {apertura && hayMarca ? ", la apertura con la marca" : ""}
                {cierre ? " y la placa final" : ""}.
              </p>
            )}
          </div>

          {modo === "FOTO" && (fotoTipo === "pack" || fotoTipo === "escena") && (
            <div>
              <p className="text-xs font-medium text-gray-700 mb-1.5">
                Estilo de publicidad · marcá hasta {MAX_ESTILOS} y sale una foto por cada uno
              </p>
              <div className="flex flex-wrap gap-2">
                {ESTILOS.filter((e) => e.id !== "ficha").map((e) => {
                  const activo = estilos.includes(e.id);
                  return (
                    <Chip
                      key={e.id}
                      activo={activo}
                      onClick={() =>
                        setEstilos((prev) =>
                          activo
                            ? prev.length > 1
                              ? prev.filter((x) => x !== e.id)
                              : prev
                            : prev.length >= MAX_ESTILOS
                            ? [...prev.slice(1), e.id]
                            : [...prev, e.id]
                        )
                      }
                    >
                      {activo ? "✓ " : ""}
                      {e.nombre}
                    </Chip>
                  );
                })}
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {fotoTipo === "pack"
                  ? `Salen ${cantidadFotos} fotos: el producto real solo y una con modelo por cada estilo.`
                  : `Salen ${cantidadFotos} foto${cantidadFotos === 1 ? "" : "s"}, una por estilo.`}
              </p>
            </div>
          )}

          <Navegacion
            onAtras={() => irA(3)}
            onSiguiente={() => irA(5)}
            deshabilitado={Boolean(problemaOpciones)}
            aviso={problemaOpciones}
          />
        </>
      )}

      {/* Paso 5 · IA */}
      {paso === 5 && esDetallada && (
        <>
          <div className="grid grid-cols-1 gap-2">
            <TarjetaIA
              activa={modoDetallada === "panel"}
              onClick={() => setModoDetallada("panel")}
              nombre="Gratis en tu página"
              empresa="IA gratis (Cloudflare) + tu panel"
              detalle="Todo acá con un clic: la IA gratis mira la foto y escribe los textos, y el panel arma la ficha con tu foto real, sin faltas."
              etiqueta="Gratis"
              recomendada
              apagada={!cfActivo}
            />
          </div>
          {/* Las opciones donde la IA dibujaba el folleto entero (Gemini / Nano Banana)
              se sacaron: inventaban letras y cambiaban el producto. El aviso siempre lo
              dibuja el panel con la foto real; la IA, como mucho, propone los textos. */}
          <p className="text-[11px] text-gray-500">
            El aviso siempre lo arma tu panel con la foto real del producto y textos sin faltas: la IA nunca
            dibuja el producto ni las letras. Sale en feed (1080×1350) e historia (1080×1920).
          </p>
          <Navegacion
            onAtras={() => irA(4)}
            onSiguiente={() => irA(6)}
            deshabilitado={Boolean(problemaIA)}
            aviso={problemaIA}
          />
        </>
      )}
      {paso === 5 && esCollage && !esDetallada && (
        <>
          <div className="rounded-lg border-2 border-navy bg-navy/5 p-3">
            <p className="text-sm font-semibold text-gray-900">⭐ Lo arma tu panel · Gratis</p>
            <p className="text-xs text-gray-600 mt-0.5">
              {esDetallada
                ? "La foto detallada no usa IA: el panel arma la ficha con tu foto real y escribe todos los textos sin faltas."
                : `Para juntar fotos no hace falta IA: el panel pone tus ${Math.min(seleccion.length, MAX_FOTOS_IA)} fotos reales en una sola imagen, sin cambiarlas, y escribe el texto sin faltas.`}
            </p>
          </div>
          <Navegacion onAtras={() => irA(4)} onSiguiente={() => irA(6)} />
        </>
      )}
      {paso === 5 && !esCollage && !esDetallada && (
        <>
          {(modo === "FOTO" || panelVideo) && (
            <div>
              <p className="text-xs font-medium text-gray-700 mb-1.5">
                ⭐ Gratis dentro de tu panel
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {modo === "VIDEO" ? (
                  <TarjetaIA
                    activa={eleccion.clase === "panel"}
                    onClick={() => elegirIA({ clase: "panel", id: VIDEO_PANEL.id })}
                    nombre={VIDEO_PANEL.nombre}
                    empresa={VIDEO_PANEL.empresa}
                    detalle={VIDEO_PANEL.detalle}
                    etiqueta="Gratis"
                    recomendada
                  />
                ) : (
                  <>
                    {MODELOS_GRATIS.map((m) => (
                      <TarjetaIA
                        key={m.id}
                        activa={eleccion.clase === "panel" && modeloGratis.id === m.id}
                        onClick={() => elegirIA({ clase: "panel", id: m.id })}
                        nombre={m.nombre}
                        empresa={m.empresa}
                        detalle={`${m.nota} ${m.porDia}.`}
                        etiqueta="Gratis"
                        recomendada={m.recomendado}
                        apagada={!cfActivo}
                      />
                    ))}
                    <TarjetaIA
                      activa={eleccion.clase === "gratis" && eleccion.id === "gemini"}
                      onClick={() => elegirIA({ clase: "gratis", id: "gemini" })}
                      nombre="Gemini (en su página)"
                      empresa="Google"
                      detalle="Gratis con tu cuenta de Google: copiás la instrucción, la pegás en Gemini y subís acá el resultado."
                      etiqueta="Gratis"
                    />
                  </>
                )}
              </div>
              {modo === "FOTO" && !cfActivo && (
                <p className="text-[11px] text-amber-700 mt-1.5">
                  Para usarlas conectá la IA gratis en el Paso 1 · Conectar IAs.
                </p>
              )}
            </div>
          )}
          {falActivo && (modo === "FOTO" || !panelVideo) ? (
            <div>
              <p className="text-xs font-medium text-gray-700 mb-1.5">
                Paga · la hace el panel solo, con un clic
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {modelos.map((m) => (
                  <TarjetaIA
                    key={m.id}
                    activa={eleccion.clase === "paga" && modelo.id === m.id}
                    onClick={() => elegirIA({ clase: "paga", id: m.id })}
                    nombre={m.nombre}
                    empresa={m.empresa}
                    detalle={m.nota}
                    etiqueta={costoTexto(m, modo, duracion, cantidadFotos)}
                    recomendada={false}
                  />
                ))}
              </div>
            </div>
          ) : (
            !falActivo && (
              <p className="text-[11px] text-gray-500">
                ¿Querés videos con una persona usando el artículo? Son con IA paga: conectala (opcional)
                en el Paso 1 · Conectar IAs.
              </p>
            )
          )}
          <Navegacion
            onAtras={() => irA(4)}
            onSiguiente={() => irA(6)}
            deshabilitado={Boolean(problemaIA)}
            aviso={problemaIA}
          />
        </>
      )}

      {/* Paso 6 · Observaciones y hacerlo */}
      {paso === 6 && (
        <>
          {esUgc && (
            <div className="flex flex-col gap-2">
              <p className="text-xs font-medium text-gray-700">¿Qué hace la persona con tu artículo?</p>
              <div className="flex flex-wrap gap-2">
                {ACCIONES_UGC.map((a) => (
                  <Chip key={a.id} activo={accion === a.id} onClick={() => setAccion(a.id)}>
                    {a.nombre}
                  </Chip>
                ))}
              </div>
              <textarea
                value={detalle}
                onChange={(e) => setDetalle(e.target.value.slice(0, 400))}
                rows={3}
                placeholder="Contale a la IA qué querés ver, en tus palabras. Ej.: una chica se arma una colita alta con la colita de pelo y sonríe a cámara · un chico juega con la pelota en la plaza · se pone la remera y muestra cómo le queda"
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-navy"
              />
              <p className="text-xs text-gray-500">
                Para que salga mejor elegí como base una foto donde el artículo se vea claro.
              </p>
            </div>
          )}

          {fichaIA && (
            <div className="flex flex-col gap-3">
              <p className="text-xs text-gray-600">
                La IA lee lo que dice el envase de tu foto y lo que tenés cargado en el catálogo. Si querés,
                sumale datos reales acá: lo que escribas lo respeta.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={paginaWeb}
                  onChange={(e) => setPaginaWeb(e.target.value)}
                  placeholder="Traer datos de una página web, ej.: www.evubarista.com.ar"
                  className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-navy"
                />
                <button
                  type="button"
                  onClick={traerDePagina}
                  disabled={!paginaWeb.trim() || leyendoPagina}
                  className="shrink-0 rounded-md border border-navy text-navy text-sm font-semibold px-3 py-2 hover:bg-navy/5 disabled:opacity-50"
                >
                  {leyendoPagina ? "Leyendo la página..." : "🌐 Traer detalles"}
                </button>
              </div>
              <div>
                <p className="text-xs font-medium text-gray-700 mb-1.5">
                  Datos reales del producto (opcional · uno por renglón)
                </p>
                <textarea
                  value={detallesTexto}
                  onChange={(e) => setDetallesTexto(e.target.value.slice(0, 600))}
                  rows={4}
                  placeholder={"Ej.:\nTalles del 34 al 45\nMaterial piqué o toalla\nColores negro y blanco"}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-navy"
                />
              </div>
              <div>
                <p className="text-xs font-medium text-gray-700 mb-1.5">
                  ¿Cómo la querés? (opcional)
                </p>
                <textarea
                  value={extra}
                  onChange={(e) => setExtra(e.target.value.slice(0, 400))}
                  rows={3}
                  placeholder="Ej.: tonos violeta, que diga ¡Un talle para cada pie!, la frase de abajo: Elegí tu talle, elegí tu confort"
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-navy"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Si en el resultado ves un dato que no es real o una palabra mal escrita, corregilo acá y
                  volvé a hacerla.
                </p>
              </div>
            </div>
          )}
          {esDetallada && !fichaIA && (
            <>
              <div className="rounded-lg border border-navy/30 bg-navy/5 p-3 flex flex-col gap-2">
                <p className="text-sm font-semibold text-navy">
                  {escribiendo
                    ? "✨ La IA está mirando la foto y escribiendo los textos..."
                    : textosDe
                    ? "✨ La IA escribió los textos. Revisalos abajo y tocá Crear foto detallada."
                    : "✨ La IA gratis escribe los textos sola mirando la foto."}
                </p>
                <input
                  value={extra}
                  onChange={(e) => setExtra(e.target.value.slice(0, 400))}
                  placeholder="Opcional: algún dato más, ej.: talles del 34 al 45, material piqué o toalla"
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-navy"
                />
                <button
                  type="button"
                  onClick={escribirTextosFicha}
                  disabled={escribiendo || !cfActivo}
                  className="self-start rounded-md border border-navy text-navy text-sm font-semibold px-3 py-1.5 hover:bg-white disabled:opacity-50"
                >
                  {escribiendo ? "Escribiendo..." : textosDe ? "↻ Escribir otros textos" : "✨ Escribir los textos"}
                </button>
                {!cfActivo && (
                  <p className="text-[11px] text-amber-700">Conectá la IA gratis en el Paso 1 para que escriba los textos.</p>
                )}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={paginaWeb}
                  onChange={(e) => setPaginaWeb(e.target.value)}
                  placeholder="Traer beneficios de una página web, ej.: www.evubarista.com.ar"
                  className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-navy"
                />
                <button
                  type="button"
                  onClick={traerDePagina}
                  disabled={!paginaWeb.trim() || leyendoPagina}
                  className="shrink-0 rounded-md border border-navy text-navy text-sm font-semibold px-3 py-2 hover:bg-navy/5 disabled:opacity-50"
                >
                  {leyendoPagina ? "Leyendo la página..." : "🌐 Traer detalles"}
                </button>
              </div>
              <FichaForm
                datos={ficha}
                onCambio={setFicha}
                fotos={seleccionadas}
                fotosColor={fotosColorFicha}
                onFotosColor={setFotosColorFicha}
              />
            </>
          )}
          {!esDetallada && (
            <>
            <div>
              <p className="text-xs font-medium text-gray-700 mb-1.5">
                Texto escrito {modo === "FOTO" ? "sobre la foto" : "en el video"} (opcional)
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={texto}
                  onChange={(e) => setTexto(e.target.value.slice(0, 80))}
                  placeholder="Ej.: NUEVO INGRESO · Consultá precio"
                  className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-navy"
                />
                <div className="flex gap-2">
                  <Chip activo={textoPos === "arriba"} onClick={() => setTextoPos("arriba")}>
                    Arriba
                  </Chip>
                  <Chip activo={textoPos === "abajo"} onClick={() => setTextoPos("abajo")}>
                    Abajo
                  </Chip>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 mt-1.5">
                {[producto, "Nuevo ingreso", "Consultá precio", "www.soloventas.com.ar"].map((t) => (
                  <Chip key={t} activo={texto === t} onClick={() => setTexto(texto === t ? "" : t)}>
                    {t}
                  </Chip>
                ))}
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {panelVideo
                  ? "Aparece animado sobre las fotos, con la animación que elijas abajo."
                  : modo === "FOTO"
                  ? "Lo escribe el panel arriba de la foto, letra por letra como lo pusiste: sin faltas de ortografía."
                  : "La IA de video lo escribe en el video."}{" "}
                Dejalo vacío si no querés texto.
              </p>
            </div>

            {modo === "FOTO" && (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <p className="text-xs font-medium text-gray-700">
                    Detalles del producto escritos en la foto (opcional · uno por renglón)
                  </p>
                  {descripcion.trim() && (
                    <button
                      type="button"
                      onClick={() => setDetallesTexto(detallesDeDescripcion(descripcion).join("\n"))}
                      className="text-xs font-semibold text-navy underline"
                    >
                      Usar la descripción del catálogo
                    </button>
                  )}
                </div>
                <div className="flex flex-col sm:flex-row gap-2 mb-2">
                  <input
                    value={paginaWeb}
                    onChange={(e) => setPaginaWeb(e.target.value)}
                    placeholder="Traer de una página web, ej.: www.evubarista.com.ar"
                    className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-navy"
                  />
                  <button
                    type="button"
                    onClick={traerDePagina}
                    disabled={!paginaWeb.trim() || leyendoPagina}
                    className="shrink-0 rounded-md border border-navy text-navy text-sm font-semibold px-3 py-2 hover:bg-navy/5 disabled:opacity-50"
                  >
                    {leyendoPagina ? "Leyendo la página..." : "🌐 Traer detalles"}
                  </button>
                </div>
                <textarea
                  value={detallesTexto}
                  onChange={(e) => setDetallesTexto(e.target.value.slice(0, 600))}
                  rows={4}
                  placeholder={"Ej.:\nMolinillo de café incorporado\nPrepara espresso, capuchino y latte\nPanel táctil fácil de usar"}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-navy"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Aparecen abajo de la foto con un ✔ cada uno. Los escribe el panel tal cual, así que
                  revisá que estén bien escritos.
                </p>
              </div>
            )}

            <div>
              <p className="text-xs font-medium text-gray-700 mb-1.5">
                ¿Qué querés que cambie en la foto? (opcional)
              </p>
              <textarea
                value={extra}
                onChange={(e) => setExtra(e.target.value.slice(0, 400))}
                rows={3}
                placeholder="Escribí lo que la IA tiene que hacer en la imagen. Ej.: fondo de playa al atardecer, tonos pastel, que se vea bien el logo, la modelo sonriendo"
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-navy"
              />
            </div>
            </>
          )}

          <div>
            <p className="text-xs font-medium text-gray-700 mb-1.5">
              Descripción y detalles para la publicación (opcional)
            </p>
            <textarea
              value={textoPublicacion}
              onChange={(e) => {
                const v = e.target.value.slice(0, 400);
                setTextoPublicacion(v);
                onTextoPublicacion?.(v);
              }}
              rows={2}
              placeholder="Ej.: describí el producto, que es ideal para regalar, enfocalo en revendedores"
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-navy"
            />
            <p className="text-xs text-gray-500 mt-1">
              Esto no va en la foto: lo usa la IA de textos en el paso 8 para escribir la publicación.
            </p>
          </div>
          {panelVideo && (
            <div className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
              <p className="text-sm font-semibold text-navy">🎬 Edición del video</p>
              <div>
                <p className="text-xs font-medium text-gray-700 mb-1.5">Transición entre fotos</p>
                <div className="flex flex-wrap gap-2">
                  {TRANSICIONES.map((t) => (
                    <Chip key={t.id} activo={transicion === t.id} onClick={() => setTransicion(t.id)}>
                      {t.nombre}
                    </Chip>
                  ))}
                  <Chip activo={movimiento} onClick={() => setMovimiento((v) => !v)}>
                    {movimiento ? "✓ " : ""}Movimiento suave
                  </Chip>
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-gray-700 mb-1.5">Animación del texto</p>
                <div className="flex flex-wrap gap-2">
                  {ESTILOS_TEXTO.map((t) => (
                    <Chip key={t.id} activo={estiloTexto === t.id} onClick={() => setEstiloTexto(t.id)}>
                      {t.nombre}
                    </Chip>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-gray-700 mb-1.5">Segundo texto (opcional)</p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={texto2}
                    onChange={(e) => setTexto2(e.target.value.slice(0, 80))}
                    placeholder="Ej.: Consultanos ahora"
                    className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-navy"
                  />
                  <div className="flex gap-2">
                    {(["arriba", "centro", "abajo"] as PosTexto[]).map((p) => (
                      <Chip key={p} activo={texto2Pos === p} onClick={() => setTexto2Pos(p)}>
                        {p[0].toUpperCase() + p.slice(1)}
                      </Chip>
                    ))}
                  </div>
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-gray-700 mb-1.5">Sticker</p>
                <div className="flex flex-wrap gap-2">
                  <Chip activo={sticker === null} onClick={() => setSticker(null)}>
                    Sin sticker
                  </Chip>
                  {STICKERS.map((st) => (
                    <Chip key={st.id} activo={sticker === st.id} onClick={() => setSticker(st.id)}>
                      {st.texto}
                    </Chip>
                  ))}
                </div>
                {sticker && (
                  <div className="flex flex-wrap gap-2 mt-1.5">
                    {(
                      [
                        ["arriba-izq", "↖ Arriba izq."],
                        ["arriba-der", "↗ Arriba der."],
                        ["abajo-izq", "↙ Abajo izq."],
                        ["abajo-der", "↘ Abajo der."],
                      ] as [PosSticker, string][]
                    ).map(([p, n]) => (
                      <Chip key={p} activo={stickerPos === p} onClick={() => setStickerPos(p)}>
                        {n}
                      </Chip>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <p className="text-xs font-medium text-gray-700 mb-1.5">Música de fondo (opcional)</p>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy cursor-pointer hover:bg-gray-100">
                    {musica ? "Cambiar canción" : "🎵 Elegir canción"}
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => setMusica(e.target.files?.[0] || null)}
                    />
                  </label>
                  {musica && (
                    <>
                      <span className="text-xs text-gray-700 truncate max-w-[12rem]">{musica.name}</span>
                      <label className="flex items-center gap-2 text-xs text-gray-700">
                        Volumen
                        <input
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.1}
                          value={volumen}
                          onChange={(e) => setVolumen(Number(e.target.value))}
                        />
                      </label>
                      <button type="button" onClick={() => setMusica(null)} className="text-xs text-red-600 underline">
                        Quitar
                      </button>
                    </>
                  )}
                </div>
                <p className="text-[11px] text-gray-500 mt-1">
                  Usá música que tengas derecho a usar (por ejemplo, de la biblioteca de audio libre de
                  YouTube). Al publicar en Instagram o TikTok también podés sumar un sonido de la app.
                </p>
              </div>
              <div className="flex flex-col gap-2 rounded-lg border border-gray-200 bg-white p-3">
                <p className="text-xs font-medium text-gray-700">Marca del producto</p>
                <input
                  value={marcaVideo}
                  onChange={(e) => setMarcaVideo(e.target.value.slice(0, 40))}
                  placeholder="Ej.: Tuiti (cargala en el producto para que venga sola)"
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-navy"
                />
                <div className="flex flex-wrap gap-2">
                  <Chip activo={apertura && hayMarca} onClick={() => setApertura((v) => !v)}>
                    {apertura && hayMarca ? "✓ " : ""}📦 Apertura: se abre el envase y aparece la marca
                  </Chip>
                  <Chip activo={conMarcaDeAgua && hayMarca} onClick={() => setConMarcaDeAgua((v) => !v)}>
                    {conMarcaDeAgua && hayMarca ? "✓ " : ""}© Marca de agua en todo el video
                  </Chip>
                </div>
                <p className="text-[11px] text-gray-500">
                  {hayMarca
                    ? "La marca de agua lleva un sello “© MARCA” arriba a la izquierda y la marca repetida, muy suave, en diagonal: recortar una esquina no alcanza para sacarla."
                    : "Escribí la marca para sumar la apertura y la marca de agua."}
                </p>
              </div>
              <Chip activo={cierre} onClick={() => setCierre((v) => !v)}>
                {cierre ? "✓ " : ""}Placa final con tu marca (SOLO VENTAS · web · Consultanos ahora)
              </Chip>
            </div>
          )}


          {problema && <p className="text-sm text-amber-700">{problema}</p>}

          {/* 5. Hacerlo */}
          {detalladaGemini ? (
            <div className="rounded-lg border border-green-200 bg-green-50/60 p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-green-900">Hacela gratis en Gemini</p>
                <a
                  href="https://gemini.google.com/app"
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-md bg-green-700 text-white text-xs font-semibold px-3 py-1.5 hover:opacity-90"
                >
                  Abrir Gemini ↗
                </a>
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => seleccionadas[0] && descargarFoto(seleccionadas[0].url)}
                  className="self-start rounded-md bg-white border border-green-700 text-green-800 text-sm font-semibold px-3 py-2 hover:bg-green-100"
                >
                  1 · ⬇️ Descargar la foto del producto
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await copiar(0);
                    window.open("https://gemini.google.com/app", "_blank");
                  }}
                  disabled={Boolean(problema)}
                  className="self-start rounded-md bg-green-700 text-white text-sm font-semibold px-3 py-2 hover:opacity-90 disabled:opacity-50"
                >
                  {copiado === 0 ? "✓ Instrucción copiada · Gemini abierto" : "2 · 📋 Copiar instrucción y abrir Gemini"}
                </button>
                <p className="text-sm text-green-950">
                  3 · En Gemini tocá <b>+</b>, adjuntá la foto que bajaste, pegá la instrucción
                  (Ctrl+V) y enviá. Después descargá la imagen que te hace.
                </p>
                <p className="text-xs text-green-900/80">
                  Si sale una palabra mal escrita, pedile en el mismo chat: &quot;corregí la palabra ...&quot;.
                </p>
              </div>
              <p className="text-sm text-green-950">4 · Subila acá:</p>
              {cajaSubirResultado}
            </div>
          ) : detalladaConIA ? (
            <div className="rounded-lg border border-green-200 bg-green-50/60 p-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={generar}
                disabled={Boolean(problema) || Boolean(problemaIA) || enviando}
                className="rounded-md bg-green-700 text-white text-sm font-semibold px-4 py-2 hover:opacity-90 disabled:opacity-50"
              >
                {enviando
                  ? "Enviando a la IA..."
                  : resultados.length > 0
                  ? "↻ Crear otra foto detallada con IA"
                  : "📋 Crear foto detallada con IA"}
              </button>
              <span className="text-xs text-green-900">
                {modelo.nombre} · {costo} · tarda alrededor de un minuto
              </span>
            </div>
          ) : esCollage ? (
            <div className="rounded-lg border border-green-200 bg-green-50/60 p-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={armarCollageGratis}
                disabled={Boolean(problema) || enviando || escribiendo}
                className="rounded-md bg-green-700 text-white text-sm font-semibold px-4 py-2 hover:opacity-90 disabled:opacity-50"
              >
                {enviando
                  ? "Armando..."
                  : esDetallada
                  ? escribiendo
                    ? "Escribiendo los textos..."
                    : resultados.length > 0
                    ? "↻ Armar otra foto detallada"
                    : "📋 Crear foto detallada"
                  : resultados.length > 0
                  ? "↻ Armar otro collage"
                  : "🧩 Juntar las fotos"}
              </button>
              <span className="text-xs text-green-900">
                {esDetallada
                  ? `Edición profesional con IA (fal.ai): recorte ${dolares(COSTO_RECORTE)} + escalado ${dolares(COSTO_ESCALADO)} si la foto mide menos de ${LADO_ESCALADO} px · se cobra solo la primera vez con cada foto · gratis si subiste la foto ya sin fondo (PNG) · tarda unos segundos`
                  : "Gratis · tarda unos segundos"}
              </span>
            </div>
          ) : eleccion.clase === "panel" ? (
            <div className="rounded-lg border border-green-200 bg-green-50/60 p-4 flex flex-col gap-3">
              <p className="text-sm font-semibold text-green-900">
                Hacelo gratis acá mismo con {nombrePanel}
              </p>
              {modo === "FOTO" ? (
                cfActivo ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={generarGratis}
                      disabled={Boolean(problema) || enviando}
                      className="rounded-md bg-green-700 text-white text-sm font-semibold px-4 py-2 hover:opacity-90 disabled:opacity-50"
                    >
                      {enviando
                        ? avance || "Generando..."
                        : `${resultados.length > 0 ? "↻ Otra versión: " : ""}${
                            cantidadFotos > 1 ? `Generar ${cantidadFotos} fotos gratis` : "Generar foto gratis"
                          }`}
                    </button>
                    <span className="text-xs text-green-900">
                      Gratis · {modeloGratis.porDia} · tarda unos segundos
                    </span>
                  </div>
                ) : (
                  <p className="text-sm text-green-900">
                    Falta conectar la IA gratis: hacelo en el <b>Paso 1 · Conectar IAs</b> (es
                    una sola vez).
                  </p>
                )
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={armarVideoGratis}
                      disabled={Boolean(problema) || progreso !== null || enviando}
                      className="rounded-md bg-green-700 text-white text-sm font-semibold px-4 py-2 hover:opacity-90 disabled:opacity-50"
                    >
                      {progreso !== null
                        ? `Armando video... ${progreso}%`
                        : borradores.length > 0
                        ? "Armar otra versión"
                        : "Armar video gratis"}
                    </button>
                    <span className="text-xs text-green-900">
                      Gratis ·{" "}
                      {duracionVideo({ urls: seleccionadas.map((f) => f.url), segundosPorFoto: segFoto, cierre, apertura: apertura && hayMarca })}{" "}
                      segundos{musica ? " con música" : ""}, vertical para
                      Reels y TikTok · dejá esta pestaña abierta mientras se arma
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : eleccion.clase === "gratis" ? (
            <div className="rounded-lg border border-green-200 bg-green-50/60 p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-green-900">
                  Hacelo gratis con {herramienta.nombre}
                </p>
                <a
                  href={herramienta.url}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-md bg-green-700 text-white text-xs font-semibold px-3 py-1.5 hover:opacity-90"
                >
                  Abrir {herramienta.nombre} ↗
                </a>
              </div>
              <ol className="text-sm text-green-950 list-decimal pl-5 flex flex-col gap-1">
                <li>
                  Guardá la foto de base:{" "}
                  {seleccionadas.map((f, i) => (
                    <a key={f.id} href={f.url} target="_blank" rel="noreferrer" className="underline mr-2">
                      abrir foto {i + 1}
                    </a>
                  ))}
                  (clic derecho → Guardar imagen).
                </li>
                <li>
                  Copiá la instrucción de abajo y abrí {herramienta.nombre}. {pasos}
                  {cantidadFotos > 1 && " Para cada foto, pegá su instrucción (1, 2, 3...)."}
                </li>
                <li>
                  {modo === "FOTO" ? (
                    <>Descargá el resultado y subilo en el recuadro de abajo.</>
                  ) : (
                    <>
                      Descargá el resultado y subilo en el paso 3, en <b>Subir o cambiar fotos y videos</b>.
                    </>
                  )}
                  {cantidadFotos > 1 && " Para publicarlas juntas elegí “Carrusel” en Publicar en redes."}
                </li>
              </ol>
              {prompts.map((p, i) => (
                <div key={p.titulo} className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-green-900">
                      {prompts.length > 1 ? `Instrucción ${i + 1} · ` : ""}
                      {p.titulo}
                    </p>
                    <button
                      type="button"
                      onClick={() => copiar(i)}
                      disabled={Boolean(problema)}
                      className="rounded-md bg-white border border-green-700 text-green-800 text-xs font-semibold px-3 py-1.5 hover:bg-green-100 disabled:opacity-50"
                    >
                      {copiado === i ? "✓ Copiada" : `Copiar instrucción${prompts.length > 1 ? ` ${i + 1}` : ""}`}
                    </button>
                  </div>
                  <textarea
                    readOnly
                    value={p.prompt}
                    rows={3}
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-full rounded-md border border-green-200 bg-white px-3 py-2 text-xs text-gray-700 font-mono"
                  />
                </div>
              ))}
              <p className="text-xs text-green-900/80">
                La instrucción va en inglés porque las IA la entienden mejor. Si el resultado cambia el
                producto, pedile en el mismo chat: &quot;keep the product exactly as in the original
                photo&quot;.
              </p>
              {modo === "FOTO" && cajaSubirResultado}
            </div>
          ) : (
            <div className="rounded-lg border border-violet-200 bg-violet-50/60 p-4 flex flex-col gap-3">
              <p className="text-sm font-semibold text-violet-900">
                Hacelo automático con {modelo.nombre}
              </p>
              {falActivo ? (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={generar}
                    disabled={Boolean(problema) || enviando}
                    className="rounded-md bg-violet-700 text-white text-sm font-semibold px-4 py-2 hover:opacity-90 disabled:opacity-50"
                  >
                    {enviando
                      ? avance || "Enviando..."
                      : `${resultados.length > 0 ? "↻ Otra versión: " : ""}${
                          modo === "FOTO" ? (cantidadFotos > 1 ? `Generar ${cantidadFotos} fotos` : "Generar foto") : "Generar video"
                        }`}
                  </button>
                  <span className="text-xs text-violet-900">
                    Costo: {costo}
                    {modo === "VIDEO" ? " · tarda 1 a 5 minutos" : " · tarda unos segundos"}
                  </span>
                </div>
              ) : (
                <p className="text-sm text-violet-900">
                  Para usarla, conectá fal.ai en el <b>Paso 1 · Conectar IAs</b> (opcional, pago
                  por uso).
                </p>
              )}
            </div>
          )}
          {respaldo && (
            <p className="text-sm rounded-md border border-sky-200 bg-sky-50 text-sky-800 px-3 py-2">
              ℹ️ {respaldo}
            </p>
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Navegacion
            onAtras={() => irA(5)}
            onSiguiente={resultados.length > 0 || borradores.length > 0 ? () => irA(7) : undefined}
            siguiente="Ver resultados anteriores →"
          />
        </>
      )}

      {/* Paso 7 · Resultado */}
      {paso === 7 && (
        <>
            {borradores.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {borradores.map((b, i) => (
                  <div key={b.clave} className="flex flex-col gap-1.5">
                    <video
                      src={b.url}
                      controls
                      muted={!b.conMusica}
                      playsInline
                      autoPlay={i === 0 && !b.conMusica}
                      className="w-full rounded-md bg-black"
                    />
                    <button
                      type="button"
                      onClick={() => guardarVideo(b)}
                      disabled={enviando}
                      className="rounded-md bg-navy text-white text-xs font-semibold px-3 py-1.5 hover:opacity-90 disabled:opacity-50"
                    >
                      {enviando ? "Guardando..." : "Me gusta, guardarlo"}
                    </button>
                    <button
                      type="button"
                      onClick={() => quitarBorrador(b.clave)}
                      className="text-xs text-red-600 underline"
                    >
                      Quitar
                    </button>
                    {b.extension === "webm" && (
                      <span className="text-[11px] text-amber-700">
                        Salió en WebM: para Instagram armalo desde Chrome actualizado (MP4).
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          {ultimos.length > 0 ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-semibold text-navy">
                {nuevos.length > 0 ? "Lo que acabás de hacer" : "Tus últimas versiones"}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {ultimos.map((t) => (
                  <div key={t.media!.id} className="flex flex-col gap-1">
                    {t.media!.tipo === "FOTO" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={t.media!.url} alt="" className="w-full aspect-[4/5] rounded-md object-cover bg-gray-50" />
                    ) : (
                      <video src={t.media!.url} muted playsInline controls className="w-full aspect-[4/5] rounded-md bg-black object-cover" />
                    )}
                    <p className="text-[11px] text-gray-600">
                      <b>{nombreDeIA(t.modelo)}</b> ·{" "}
                      {new Date(t.createdAt).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            borradores.length === 0 &&
            !hayPendientes && (
              <p className="text-sm text-gray-600">
                Todavía no hay resultados. Volvé al paso 6 y tocá el botón para hacer la edición.
              </p>
            )
          )}
          {otrosTrabajos.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <p className="text-xs font-semibold text-gray-700">Pedidos a la IA</p>
              <ul className="flex flex-col gap-1.5">
                {otrosTrabajos.map((t) => (
                  <li key={t.id} className="text-sm flex flex-wrap items-center gap-x-3">
                    <span className="font-medium">{t.tipo === "FOTO" ? "Foto" : "Video"}</span>
                    <span className="text-xs text-gray-500">
                      {new Date(t.createdAt).toLocaleString("es-AR", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </span>
                    {t.estado === "PENDIENTE" && (
                      <span className="text-xs font-semibold text-amber-600">Generando...</span>
                    )}
                    {t.estado === "LISTO" && (
                      <span className="text-xs text-gray-500">Listo (el archivo ya no está)</span>
                    )}
                    {t.estado === "ERROR" && (
                      <span className="text-xs text-red-600">No se pudo: {t.error}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {hayPendientes && (
            <p className="text-sm text-amber-700">
              La IA está trabajando. Esta pantalla se actualiza sola cuando termina.
            </p>
          )}
          {respaldo && (
            <p className="text-sm rounded-md border border-sky-200 bg-sky-50 text-sky-800 px-3 py-2">
              ℹ️ {respaldo}
            </p>
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Navegacion
            onAtras={() => irA(6)}
            onSiguiente={() => irA(8)}
            siguiente="Revisar y publicar →"
            deshabilitado={resultados.length === 0}
            aviso={
              resultados.length === 0 && borradores.length > 0
                ? "Si te gusta el video, tocá “Me gusta, guardarlo” para seguir."
                : null
            }
          />
        </>
      )}

      {/* Paso 8 · Revisar y publicar */}
      {paso === 8 && (
        <>
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 flex flex-col gap-2">
            <p className="text-sm font-semibold text-navy">¿No te convenció?</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={hacerDeNuevo}
                disabled={Boolean(problema) || enviando || progreso !== null || eleccion.clase === "gratis"}
                className="rounded-md bg-navy text-white text-xs font-semibold px-3 py-1.5 hover:opacity-90 disabled:opacity-50"
              >
                {enviando || progreso !== null ? avance || "Haciendo..." : "↻ Hacerlo de nuevo igual"}
              </button>
              <button
                type="button"
                onClick={() => irA(4)}
                className="rounded-md border border-gray-300 bg-white text-gray-700 text-xs font-semibold px-3 py-1.5 hover:border-navy"
              >
                Cambiar qué hacer o modelo
              </button>
              <button
                type="button"
                onClick={() => irA(5)}
                className="rounded-md border border-gray-300 bg-white text-gray-700 text-xs font-semibold px-3 py-1.5 hover:border-navy"
              >
                Cambiar IA
              </button>
              <button
                type="button"
                onClick={() => irA(6)}
                className="rounded-md border border-gray-300 bg-white text-gray-700 text-xs font-semibold px-3 py-1.5 hover:border-navy"
              >
                Cambiar observaciones o textos
              </button>
            </div>
          </div>
            {borradores.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {borradores.map((b, i) => (
                  <div key={b.clave} className="flex flex-col gap-1.5">
                    <video
                      src={b.url}
                      controls
                      muted={!b.conMusica}
                      playsInline
                      autoPlay={i === 0 && !b.conMusica}
                      className="w-full rounded-md bg-black"
                    />
                    <button
                      type="button"
                      onClick={() => guardarVideo(b)}
                      disabled={enviando}
                      className="rounded-md bg-navy text-white text-xs font-semibold px-3 py-1.5 hover:opacity-90 disabled:opacity-50"
                    >
                      {enviando ? "Guardando..." : "Me gusta, guardarlo"}
                    </button>
                    <button
                      type="button"
                      onClick={() => quitarBorrador(b.clave)}
                      className="text-xs text-red-600 underline"
                    >
                      Quitar
                    </button>
                    {b.extension === "webm" && (
                      <span className="text-[11px] text-amber-700">
                        Salió en WebM: para Instagram armalo desde Chrome actualizado (MP4).
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          {resultados.length > 0 && (
            <div className="flex flex-col gap-3 border-t border-gray-100 pt-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-navy">
                    Así quedó · {resultados.length} versión{resultados.length === 1 ? "" : "es"}
                  </p>
                  <p className="text-xs text-gray-500">
                    Tocá &quot;Más opciones como esta&quot; en la que te guste, o probá otras IA o estilos
                    arriba: cada versión nueva se suma acá y no se borra nada hasta que vos la descartes. Marcá las que te gusten (de cualquier IA) y publicalas
                    juntas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={actualizar}
                  disabled={ocupado !== null}
                  className="rounded-md border border-gray-300 text-gray-700 text-xs font-semibold px-3 py-1.5 hover:border-navy disabled:opacity-50"
                >
                  {ocupado === "actualizar" ? "Actualizando..." : "↻ Actualizar"}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {resultados.map((t) => {
                  const m = t.media!;
                  const pos = elegidas.indexOf(m.id);
                  return (
                    <div
                      key={m.id}
                      className={`rounded-lg border-2 p-1.5 flex flex-col gap-1.5 ${
                        pos >= 0 ? "border-navy bg-navy/5" : "border-gray-200"
                      }`}
                    >
                      <button type="button" onClick={() => alternarElegida(m.id)} className="relative block">
                        {m.tipo === "FOTO" ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={m.url} alt="" className="w-full aspect-[4/5] rounded-md object-cover bg-gray-50" />
                        ) : (
                          <video
                            src={m.url}
                            muted
                            playsInline
                            controls
                            className="w-full aspect-[4/5] rounded-md bg-black object-cover"
                          />
                        )}
                        <span
                          className={`absolute top-1.5 left-1.5 min-w-6 h-6 px-1 rounded-full text-[11px] font-bold flex items-center justify-center border-2 ${
                            pos >= 0 ? "bg-navy text-white border-white" : "bg-white/90 text-gray-500 border-gray-300"
                          }`}
                        >
                          {pos >= 0 ? pos + 1 : ""}
                        </span>
                      </button>
                      <p className="text-[11px] text-gray-600 leading-tight">
                        <b>{nombreDeIA(t.modelo)}</b> ·{" "}
                        {new Date(t.createdAt).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}
                        {m.aprobado && <span className="text-green-700"> · ✓ aprobada</span>}
                      </p>
                      {m.tipo === "FOTO" && cfActivo && (
                        <button
                          type="button"
                          onClick={() => masComoEsta(t)}
                          disabled={ocupado !== null || enviando}
                          className="rounded-md border border-green-600 text-green-800 bg-green-50 text-xs font-semibold px-2 py-1 hover:bg-green-100 disabled:opacity-50"
                        >
                          {ocupado === `variar-${t.id}` ? "Buscando opciones..." : "↻ Más opciones como esta"}
                        </button>
                      )}
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => usarResultados([m])}
                          disabled={ocupado !== null}
                          className="text-xs font-semibold text-navy underline disabled:opacity-50"
                        >
                          {ocupado === m.id ? "Preparando..." : "Publicar sola"}
                        </button>
                        <button
                          type="button"
                          onClick={() => descartar(m)}
                          disabled={ocupado !== null}
                          className="text-xs text-red-600 underline disabled:opacity-50"
                        >
                          Descartar
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {elegidas.length > 0 && (
                <div className="sticky bottom-2 rounded-lg bg-navy text-white p-3 flex flex-wrap items-center justify-between gap-2 shadow-lg">
                  <span className="text-sm">
                    {elegidas.length} elegida{elegidas.length === 1 ? "" : "s"}
                    {mezclaTipos && " · no se pueden mezclar fotos y videos"}
                    {variosVideos && " · elegí un solo video"}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setElegidas([])}
                      className="text-xs underline text-white/80"
                    >
                      Limpiar
                    </button>
                    <button
                      type="button"
                      onClick={() => usarResultados(mediasElegidas)}
                      disabled={ocupado !== null || mezclaTipos || variosVideos}
                      className="rounded-md bg-gold text-white text-sm font-semibold px-4 py-2 hover:opacity-90 disabled:opacity-50"
                    >
                      {ocupado && ocupado !== "actualizar" && !ocupado.startsWith("variar-")
                        ? "Preparando..."
                        : elegidas.length > 1
                        ? `Publicar las ${elegidas.length} juntas (carrusel)`
                        : "Publicar"}
                    </button>
                  </div>
                </div>
              )}
              <p className="text-[11px] text-gray-500">
                En el paso de publicar también podés sumar al carrusel las fotos originales del producto.
              </p>
            </div>
          )}
          {resultados.length === 0 && (
            <p className="text-sm text-gray-600">
              Todavía no hay resultados para publicar. Igual podés publicar las fotos originales
              abajo.
            </p>
          )}
          {respaldo && (
            <p className="text-sm rounded-md border border-sky-200 bg-sky-50 text-sky-800 px-3 py-2">
              ℹ️ {respaldo}
            </p>
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
          <p className="text-xs text-gray-500">
            Instagram, Facebook y TikTok pueden mostrar la etiqueta &quot;Hecho con IA&quot; en estas
            publicaciones. Es normal: indica que la imagen fue creada con IA.
          </p>
        </>
      )}
    </div>
  );
}
