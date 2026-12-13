// "Publicidad detallada": aviso de venta armado en el navegador, en dos medidas:
// feed (1080x1350) e historia (1080x1920).
//
// El producto es el protagonista: la foto REAL ocupa más de la mitad del aviso,
// centrada y grande (sin fondo y con sombra suave si la foto es de fondo blanco;
// si no, sobre un fondo hecho con la misma foto desenfocada, sin zonas vacías).
// Alrededor: titular con la marca, talles y frase destacada, 3 beneficios con
// íconos, "Elegí la tuya" con cada color y su foto, el recuadro "¿Te parece caro?"
// y una franja con la frase de cierre, el origen y la web.
//
// Todo el texto lo escribe el software con los datos cargados: la IA nunca dibuja
// el aviso ni el producto, no hay precios y no se inventan características.
// Los textos nunca se cortan: se achican o pasan de renglón, y si aun así no
// entran, el aviso vuelve con "problemas" para corregir antes de guardarlo.

import { cargarImagen } from "./video-navegador";
import { marcaDeAgua } from "./marca-agua";
import { rangoTalles } from "./estudio";
import { detallesDeDescripcion } from "./texto-foto";
import {
  buscarEscena,
  dibujarMesa,
  dibujarPared,
  elegirEscena,
  iluminarProducto,
  reflejo,
  sombraDeContacto,
  type Escena,
  type EscenaId,
} from "./escenas";
import { escalarNitido, revisarResolucion, type CalidadFoto } from "./escalado";
import { revisarOrtografia, type Falta, type TextoARevisar } from "./ortografia";
import {
  COLORES,
  FUENTE,
  PALETAS,
  fotoEn,
  partir,
  recortarFondo,
  redondeado,
  type Beneficio,
  type DatosFichaFoto,
  type PaletaId,
} from "./ficha-foto";

export type DatosPublicidad = {
  titular: string; // marca / nombre, ej. "Plantillas Guapa"
  frase: string; // destacado opcional, ej. "¡Un talle para cada pie!"
  talles: string; // ej. "Del 34 al 45"
  beneficios: Beneficio[]; // hasta 3
  colores: string[]; // nombres de los colores cargados
  cajaTitulo: string; // ej. "¿Te parece caro?"
  cajaTexto: string; // la respuesta, con datos reales (descuentos, oferta, descripción)
  cierre: string; // frase de la franja de abajo
  // Origen que se muestra en la franja: "Fabricado en Argentina", "Producto importado",
  // "Fabricado en Brasil"... Vacío = no se muestra (no se inventa).
  origen: string;
  web: string;
  paleta: PaletaId;
  // Escena de estudio del fondo (mesada, luz y sombra). "auto" = según el producto.
  escena: EscenaId;
  // Marca de agua sobre la foto (la marca del producto). Vacío = sin marca de agua.
  marcaAgua: string;
};

export type FormatoPublicidad = "feed" | "historia";

export const MEDIDAS: Record<FormatoPublicidad, { w: number; h: number; nombre: string }> = {
  feed: { w: 1080, h: 1350, nombre: "Feed 1080×1350" },
  historia: { w: 1080, h: 1920, nombre: "Historia 1080×1920" },
};

// Web de la empresa. Para usar el panel en otras empresas se cambia con la
// variable NEXT_PUBLIC_WEB_TIENDA en Vercel (sin tocar el código).
export const WEB_TIENDA = process.env.NEXT_PUBLIC_WEB_TIENDA || "www.soloventas.com.ar";

export const ORIGENES = [
  { id: "", nombre: "No mostrar" },
  { id: "Fabricado en Argentina", nombre: "Fabricado en Argentina" },
  { id: "Producto importado", nombre: "Importado" },
  { id: "otro", nombre: "Otro país…" },
] as const;

// ---------------------------------------------------------------------------
// Datos: solo lo cargado en el producto
// ---------------------------------------------------------------------------

export type ProductoParaPublicidad = {
  nombre: string;
  marca?: string | null;
  descripcion?: string | null;
  colores: string[];
  talles: string[];
  enOferta?: boolean;
  descuentoCantidadMinima?: number | null;
  descuentoPorcentaje?: number | null;
};

function numero(n: number) {
  return Number.isInteger(n) ? String(n) : n.toLocaleString("es-AR", { maximumFractionDigits: 2 });
}

// Un renglón de la descripción pasa a beneficio: "Título: detalle" se separa;
// si es corto va como título; si es largo, como detalle (sin cortarlo ni cambiarlo).
function aBeneficio(linea: string): Beneficio {
  const dos = linea.match(/^([^:]{2,32}):\s*(.+)$/);
  if (dos) return { titulo: dos[1].trim(), texto: dos[2].trim() };
  if (linea.length <= 32) return { titulo: linea, texto: "" };
  return { titulo: "", texto: linea };
}

export function publicidadDesdeProducto(p: ProductoParaPublicidad): DatosPublicidad {
  const lineas = detallesDeDescripcion(p.descripcion || "", 8);
  const beneficios = lineas.slice(0, 3).map(aBeneficio);

  // La respuesta a "¿Te parece caro?" solo con datos reales del producto.
  const respuesta: string[] = [];
  const min = p.descuentoCantidadMinima ?? 0;
  const pct = p.descuentoPorcentaje ?? 0;
  if (min > 0 && pct > 0) {
    respuesta.push(`Llevando ${numero(min)} o más, tenés ${numero(pct)}% de descuento.`);
  }
  if (p.enOferta) respuesta.push("Ahora está en oferta.");
  if (!respuesta.length && lineas.length > 3) {
    respuesta.push(...lineas.slice(3, 5).map((l) => (/[.!?]$/.test(l) ? l : `${l}.`)));
  }

  const conTalle = p.talles.length > 0;
  const conColor = p.colores.length > 0;
  const cierre =
    conTalle && conColor
      ? "Elegí tu talle, elegí tu color"
      : conTalle
      ? "Elegí tu talle"
      : conColor
      ? "Elegí tu color favorito"
      : "Pedilo hoy";

  // La escena y sus colores se eligen por lo que es el producto (una cafetera va
  // en una mesada oscura con luz cálida; la ropa, en un estudio claro).
  const escena = buscarEscena(elegirEscena(`${p.nombre} ${p.descripcion || ""}`), "");
  return {
    titular: p.nombre.trim(),
    frase: "",
    talles: rangoTalles(p.talles),
    beneficios,
    colores: Array.from(new Set(p.colores.map((c) => c.trim()).filter(Boolean))),
    cajaTitulo: "¿Te parece caro?",
    cajaTexto: respuesta.join(" "),
    cierre,
    origen: "",
    web: WEB_TIENDA,
    paleta: escena.paleta,
    escena: escena.id,
    marcaAgua: (p.marca || "").trim(),
  };
}

// La "Foto detallada" de Edición usa este mismo diseño: se pasan sus textos.
export function separarColores(colores: string) {
  return Array.from(new Set(colores.split(/,|·|\//).map((x) => x.trim()).filter(Boolean)));
}

export function publicidadDesdeFicha(f: DatosFichaFoto, marcaAgua = ""): DatosPublicidad {
  return {
    titular: f.titulo,
    frase: f.frase,
    talles: f.talles,
    beneficios: f.beneficios.slice(0, 3),
    colores: separarColores(f.colores),
    cajaTitulo: f.cajaTitulo,
    cajaTexto: f.cajaTexto,
    cierre: f.cta,
    origen: "",
    web: WEB_TIENDA,
    paleta: f.paleta,
    escena: elegirEscena([f.titulo, f.frase, ...f.beneficios.map((b) => `${b.titulo} ${b.texto}`)].join(" ")),
    marcaAgua: marcaAgua.trim(),
  };
}

// Textos del aviso que se revisan antes de armarlo (con el nombre de cada campo).
export function textosParaRevisar(d: DatosPublicidad): TextoARevisar[] {
  return [
    { campo: "Titular", texto: d.titular },
    { campo: "Frase destacada", texto: d.frase },
    { campo: "Talles", texto: d.talles },
    ...d.beneficios.flatMap((b, i) => [
      { campo: `Beneficio ${i + 1} · título`, texto: b.titulo },
      { campo: `Beneficio ${i + 1} · detalle`, texto: b.texto },
    ]),
    { campo: "Recuadro · pregunta", texto: d.cajaTitulo },
    { campo: "Recuadro · respuesta", texto: d.cajaTexto },
    { campo: "Frase de cierre", texto: d.cierre },
    { campo: "Origen", texto: d.origen },
  ].filter((t) => t.texto.trim());
}

// Control de "Elegí la tuya": o todos los colores llevan su foto o ninguno, y
// una foto no puede estar en dos colores (así la etiqueta siempre coincide).
export function revisarColores(colores: string[], fotos: (string | null | undefined)[]) {
  const problemas: string[] = [];
  const con = colores.filter((_, i) => fotos[i]);
  if (con.length && con.length < colores.length) {
    const faltan = colores.filter((_, i) => !fotos[i]);
    problemas.push(
      `Falta elegir la foto de ${faltan.map((c) => `“${c}”`).join(", ")} (o dejá todos los colores con muestra de color).`
    );
  }
  const vistos = new Map<string, string>();
  colores.forEach((c, i) => {
    const f = fotos[i];
    if (!f) return;
    const otro = vistos.get(f);
    if (otro) problemas.push(`La misma foto está en “${otro}” y en “${c}”: cada color tiene que llevar su propia foto.`);
    else vistos.set(f, c);
  });
  return problemas;
}

// ---------------------------------------------------------------------------
// Dibujo
// ---------------------------------------------------------------------------

type Ctx = CanvasRenderingContext2D;
type Paleta = (typeof PALETAS)[number];
type Rect = { x: number; y: number; w: number; h: number };
type Foto = { fuente: CanvasImageSource; w: number; h: number; recortada: boolean };

function alfa(hex: string, a: number) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/(.)/g, "$1$1") : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function sinTildes(t: string) {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

function hexDeColor(nombre: string) {
  const n = nombre.toLowerCase().trim();
  if (COLORES[n]) return COLORES[n];
  const s = sinTildes(n);
  for (const [k, v] of Object.entries(COLORES)) if (sinTildes(k) === s) return v;
  const primera = s.split(/\s+/)[0];
  for (const [k, v] of Object.entries(COLORES)) if (sinTildes(k) === primera) return v;
  return null;
}

function seTocan(a: Rect, b: Rect, margen = 14) {
  return a.x < b.x + b.w + margen && b.x < a.x + a.w + margen && a.y < b.y + b.h + margen && b.y < a.y + a.h + margen;
}

// --- Texto que nunca se corta ----------------------------------------------

type Ajuste = { tam: number; lineas: string[]; entra: boolean; peso: number };

// Busca el tamaño más grande con el que el texto entra en `maxLineas` renglones
// del ancho dado. Si ni con el mínimo entra, devuelve entra=false (y todos los
// renglones: nunca se corta en silencio).
function ajustar(ctx: Ctx, t: string, ancho: number, tamMax: number, tamMin: number, maxLineas: number, peso: number): Ajuste {
  for (let tam = tamMax; tam >= tamMin; tam -= 2) {
    ctx.font = `${peso} ${tam}px ${FUENTE}`;
    const lineas = partir(ctx, t, ancho);
    if (lineas.length <= maxLineas && lineas.every((l) => ctx.measureText(l).width <= ancho)) {
      return { tam, lineas, entra: true, peso };
    }
  }
  ctx.font = `${peso} ${tamMin}px ${FUENTE}`;
  return { tam: tamMin, lineas: partir(ctx, t, ancho), entra: false, peso };
}

function altoDe(a: Ajuste, interlineado: number) {
  return a.lineas.length * a.tam * interlineado;
}

function escribir(ctx: Ctx, a: Ajuste, x: number, y: number, ancho: number, color: string, alinear: "left" | "center", interlineado: number) {
  ctx.font = `${a.peso} ${a.tam}px ${FUENTE}`;
  ctx.fillStyle = color;
  ctx.textAlign = alinear;
  const ax = alinear === "center" ? x + ancho / 2 : x;
  a.lineas.forEach((l, i) => ctx.fillText(l, ax, y + i * a.tam * interlineado));
  ctx.textAlign = "left";
  return y + altoDe(a, interlineado);
}

// --- Fondo, íconos y piezas -------------------------------------------------

function fondo(ctx: Ctx, W: number, H: number, p: Paleta) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(1, p.fondo);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = alfa(p.acento, 0.06);
  ctx.beginPath();
  ctx.arc(W * 1.02, H * 0.05, W * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = alfa(p.fuerte, 0.04);
  ctx.beginPath();
  ctx.arc(-W * 0.06, H * 0.2, W * 0.26, 0, Math.PI * 2);
  ctx.fill();
}

// Íconos dibujados (no dependen de emojis): tilde, estrella y corazón.
function icono(ctx: Ctx, tipo: number, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.shadowColor = alfa(color, 0.35);
  ctx.shadowBlur = r * 0.45;
  ctx.shadowOffsetY = r * 0.15;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#fff";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = r * 0.17;
  ctx.beginPath();
  if (tipo % 3 === 0) {
    ctx.moveTo(cx - r * 0.38, cy + r * 0.02);
    ctx.lineTo(cx - r * 0.1, cy + r * 0.3);
    ctx.lineTo(cx + r * 0.4, cy - r * 0.28);
    ctx.stroke();
  } else if (tipo % 3 === 1) {
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 === 0 ? r * 0.52 : r * 0.22;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const px = cx + Math.cos(a) * rr;
      const py = cy + Math.sin(a) * rr + r * 0.03;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else {
    const s = r * 0.5;
    const y0 = cy + s * 0.15;
    ctx.moveTo(cx, y0 + s * 0.7);
    ctx.bezierCurveTo(cx - s * 1.35, y0 - s * 0.15, cx - s * 0.65, y0 - s * 1.15, cx, y0 - s * 0.45);
    ctx.bezierCurveTo(cx + s * 0.65, y0 - s * 1.15, cx + s * 1.35, y0 - s * 0.15, cx, y0 + s * 0.7);
    ctx.fill();
  }
  ctx.restore();
}

function tarjeta(ctx: Ctx, r: Rect, radio: number, color = "rgba(255,255,255,0.96)") {
  ctx.save();
  ctx.shadowColor = "rgba(15,10,30,0.18)";
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = color;
  redondeado(ctx, r.x, r.y, r.w, r.h, radio);
  ctx.fill();
  ctx.restore();
}

// Banderita argentina dibujada (celeste, blanco, celeste y el sol).
function bandera(ctx: Ctx, x: number, y: number, w: number, h: number) {
  ctx.save();
  redondeado(ctx, x, y, w, h, 4);
  ctx.clip();
  ctx.fillStyle = "#74ACDF";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "#fff";
  ctx.fillRect(x, y + h / 3, w, h / 3);
  ctx.fillStyle = "#F6B40E";
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, h / 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// --- Medidas de cada formato -------------------------------------------------

type Formato = {
  W: number;
  H: number;
  M: number;
  arriba: number; // donde empieza el titular (la historia respeta la zona que tapa Instagram)
  titular: [number, number]; // tamaño máximo y mínimo
  chip: number;
  e: number; // escala de las piezas
  beneficios: "fila" | "columna";
  bajoFranja: number; // espacio libre debajo de los textos de la franja
};

const FORMATOS: Record<FormatoPublicidad, Formato> = {
  feed: { W: 1080, H: 1350, M: 56, arriba: 44, titular: [86, 44], chip: 28, e: 1, beneficios: "fila", bajoFranja: 26 },
  historia: { W: 1080, H: 1920, M: 64, arriba: 150, titular: [94, 48], chip: 32, e: 1.2, beneficios: "columna", bajoFranja: 120 },
};

// --- Pieza: titular en dos colores -------------------------------------------

function titular(ctx: Ctx, t: string, f: Formato, p0: Paleta, y: number, problemas: string[], oscuro = false) {
  // Sobre una escena oscura, la primera parte del titular va en blanco.
  const p = oscuro ? { ...p0, fuerte: "#ffffff" } : p0;
  const palabras = t.trim().toUpperCase().split(/\s+/).filter(Boolean);
  if (!palabras.length) return y;
  const corte = palabras.length === 1 ? 1 : Math.ceil(palabras.length / 2);
  const partes = [palabras.slice(0, corte).join(" "), palabras.slice(corte).join(" ")].filter(Boolean);
  const ancho = f.W - f.M * 2;
  // Primero en 2 renglones; si no entra, se permite un 3º; si tampoco, se avisa.
  for (const maxLineas of [2, 3]) {
    for (let tam = f.titular[0]; tam >= f.titular[1]; tam -= 2) {
      ctx.font = `900 ${tam}px ${FUENTE}`;
      const lineas = partes.map((x) => partir(ctx, x, ancho));
      const total = lineas.reduce((s, l) => s + l.length, 0);
      if (total <= maxLineas && lineas.flat().every((l) => ctx.measureText(l).width <= ancho)) {
        let yy = y;
        lineas.forEach((ls, i) => {
          yy = escribir(ctx, { tam, lineas: ls, entra: true, peso: 900 }, f.M, yy, ancho, i === 0 ? p.fuerte : p.acento, "center", 1.02);
        });
        return yy;
      }
    }
  }
  // No se corta ni se bloquea: va completo con la letra más chica.
  problemas.push("El titular es largo: quedó con letra más chica (si querés que se vea más grande, acortalo).");
  let yy = y;
  partes.forEach((x, i) => {
    yy = escribir(ctx, ajustar(ctx, x, ancho, f.titular[1], f.titular[1], 9, 900), f.M, yy, ancho, i === 0 ? p.fuerte : p.acento, "center", 1.02);
  });
  return yy;
}

// --- Pieza: talles y frase destacada en "chips" -------------------------------

function chips(ctx: Ctx, d: DatosPublicidad, f: Formato, p: Paleta, y: number, problemas: string[], oscuro = false) {
  const ancho = f.W - f.M * 2;
  const items: { t: string; fondo: string; nombre: string }[] = [];
  const talles = d.talles.trim();
  if (talles) items.push({ t: /talle/i.test(talles) ? talles.toUpperCase() : `TALLES ${talles.toUpperCase()}`, fondo: p.acento, nombre: "Los talles" });
  if (d.frase.trim()) items.push({ t: d.frase.trim().toUpperCase(), fondo: oscuro ? "rgba(255,255,255,0.16)" : p.fuerte, nombre: "La frase destacada" });
  if (!items.length) return y;

  const padX = f.chip * 0.8;
  const padY = f.chip * 0.42;
  const medir = (anchoMax: number) =>
    items.map((it) => {
      const a = ajustar(ctx, it.t, anchoMax - padX * 2, f.chip, Math.round(f.chip * 0.7), 2, 900);
      ctx.font = `900 ${a.tam}px ${FUENTE}`;
      const w = Math.max(...a.lineas.map((l) => ctx.measureText(l).width)) + padX * 2;
      return { ...it, a, w, h: altoDe(a, 1.12) + padY * 2 };
    });

  // En una fila si entran los dos en un renglón; si no, uno debajo del otro.
  let fila = medir((ancho - 16) / items.length);
  const enFila = fila.every((c) => c.a.entra && c.a.lineas.length === 1) && fila.reduce((s, c) => s + c.w, 0) + 16 * (fila.length - 1) <= ancho;
  if (!enFila) fila = medir(ancho);
  fila.forEach((c) => {
    if (!c.a.entra) problemas.push(`${c.nombre} es muy larga y no entra: acortala.`);
  });

  const dibujar = (c: (typeof fila)[number], x: number, yy: number) => {
    ctx.fillStyle = c.fondo;
    redondeado(ctx, x, yy, c.w, c.h, Math.min(c.h / 2, 30));
    ctx.fill();
    escribir(ctx, c.a, x + padX, yy + padY + c.a.tam * 0.04, c.w - padX * 2, "#fff", "center", 1.12);
  };
  if (enFila) {
    const total = fila.reduce((s, c) => s + c.w, 0) + 16 * (fila.length - 1);
    const h = Math.max(...fila.map((c) => c.h));
    let x = f.W / 2 - total / 2;
    fila.forEach((c) => {
      dibujar(c, x, y + (h - c.h) / 2);
      x += c.w + 16;
    });
    return y + h;
  }
  let yy = y;
  fila.forEach((c, i) => {
    dibujar(c, f.W / 2 - c.w / 2, yy);
    yy += c.h + (i < fila.length - 1 ? 12 : 0);
  });
  return yy;
}

// --- Pieza: beneficios ----------------------------------------------------------

function beneficiosValidos(d: DatosPublicidad) {
  return d.beneficios.filter((b) => b.titulo.trim() || b.texto.trim()).slice(0, 3);
}

function beneficios(ctx: Ctx, d: DatosPublicidad, f: Formato, p: Paleta, y: number, dibujar: boolean, problemas: string[], oscuro = false) {
  const colorTitulo = oscuro ? "#ffffff" : p.fuerte;
  const colorDetalle = oscuro ? "rgba(255,255,255,0.82)" : "#374151";
  const bens = beneficiosValidos(d);
  if (!bens.length) return 0;
  const gap = 22;
  const ancho = f.W - f.M * 2;
  const colW = (ancho - gap * (bens.length - 1)) / bens.length;
  let alto = 0;
  bens.forEach((b, i) => {
    const x = f.M + i * (colW + gap);
    const fila = f.beneficios === "fila";
    const r = fila ? 30 : 36;
    const tx = fila ? x + r * 2 + 14 : x;
    const tw = fila ? colW - r * 2 - 14 : colW;
    const alinear = fila ? "left" : "center";
    const tit = b.titulo.trim() ? ajustar(ctx, b.titulo.trim().toUpperCase(), tw, fila ? 25 : 28, fila ? 17 : 20, 2, 900) : null;
    const det = b.texto.trim() ? ajustar(ctx, b.texto.trim(), tw, fila ? 20 : 22, fila ? 15 : 17, 3, 500) : null;
    if ((tit && !tit.entra) || (det && !det.entra)) problemas.push(`El beneficio ${i + 1} es muy largo y no entra: acortalo.`);
    const altoTextos = (tit ? altoDe(tit, 1.08) : 0) + (tit && det ? 6 : 0) + (det ? altoDe(det, 1.22) : 0);
    const altoCol = fila ? Math.max(r * 2, altoTextos) : r * 2 + 12 + altoTextos;
    alto = Math.max(alto, altoCol);
    if (!dibujar) return;
    let ty = fila ? y + Math.max(0, (r * 2 - altoTextos) / 2) : y + r * 2 + 12;
    const colorIcono = oscuro || i % 2 === 1 ? p.acento : p.fuerte;
    if (fila) icono(ctx, i, x + r, y + r, r, colorIcono);
    else icono(ctx, i, x + colW / 2, y + r, r, colorIcono);
    if (tit) ty = escribir(ctx, tit, tx, ty, tw, colorTitulo, alinear, 1.08) + (det ? 6 : 0);
    if (det) escribir(ctx, det, tx, ty, tw, colorDetalle, alinear, 1.22);
  });
  return alto;
}

// --- Pieza: franja de abajo --------------------------------------------------------

function franja(ctx: Ctx, d: DatosPublicidad, f: Formato, p: Paleta, dibujar: boolean, problemas: string[]) {
  const ancho = f.W - f.M * 2;
  const cierre = d.cierre.trim().toUpperCase();
  let aCierre: Ajuste | null = null;
  if (cierre) {
    aCierre = ajustar(ctx, cierre, ancho, Math.round(50 * f.e), 30, 1, 900);
    if (!aCierre.entra) aCierre = ajustar(ctx, cierre, ancho, 40, 26, 2, 900);
    if (!aCierre.entra) problemas.push("La frase de cierre es muy larga y no entra: acortala.");
  }
  const web = d.web.trim();
  const fab = d.origen.trim().toUpperCase();
  const tamPie = Math.round(24 * f.e);
  const altoPie = fab || web ? tamPie * 1.5 : 0;
  const alto = 34 + (aCierre ? altoDe(aCierre, 1.1) + 12 : 0) + altoPie + f.bajoFranja;
  if (!dibujar) return alto;

  const y0 = f.H - alto;
  ctx.fillStyle = p.fuerte;
  ctx.fillRect(0, y0, f.W, alto);
  ctx.fillStyle = p.acento;
  ctx.fillRect(0, y0, f.W, 8);
  let y = y0 + 34;
  if (aCierre) y = escribir(ctx, aCierre, f.M, y, ancho, "#fff", "center", 1.1) + 12;
  if (!altoPie) return alto;

  // Origen (con banderita si es Argentina) · web, en un renglón centrado.
  const conBandera = /argentin/i.test(fab);
  const sep = "   ·   ";
  const bw = tamPie * 1.7;
  ctx.font = `700 ${tamPie}px ${FUENTE}`;
  const wFab = fab ? (conBandera ? bw + 12 : 0) + ctx.measureText(fab).width : 0;
  const wSep = fab && web ? ctx.measureText(sep).width : 0;
  ctx.font = `800 ${tamPie}px ${FUENTE}`;
  const wWeb = web ? ctx.measureText(web).width : 0;
  let x = f.W / 2 - (wFab + wSep + wWeb) / 2;
  if (fab) {
    if (conBandera) {
      bandera(ctx, x, y + 2, bw, tamPie * 1.12);
      x += bw + 12;
    }
    ctx.font = `700 ${tamPie}px ${FUENTE}`;
    ctx.fillStyle = "#fff";
    ctx.fillText(fab, x, y + 2);
    x += ctx.measureText(fab).width;
  }
  if (wSep) {
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.fillText(sep, x, y + 2);
    x += wSep;
  }
  if (web) {
    ctx.font = `800 ${tamPie}px ${FUENTE}`;
    ctx.fillStyle = "#fff";
    ctx.fillText(web, x, y + 2);
  }
  return alto;
}

// --- Etiquetas sobre la foto: "¿Te parece caro?" y "Elegí la tuya" ------------------

type Etiqueta = { w: number; h: number; dibujar: (x: number, y: number) => void };

function etiquetaCaja(ctx: Ctx, d: DatosPublicidad, f: Formato, p: Paleta, problemas: string[]): Etiqueta | null {
  const texto = d.cajaTexto.trim();
  if (!texto) return null;
  const titulo = d.cajaTitulo.trim();
  const w = Math.round(330 * f.e);
  const pad = Math.round(22 * f.e);
  const tw = w - pad * 2 - 8;
  const aT = titulo ? ajustar(ctx, titulo, tw, Math.round(30 * f.e), Math.round(22 * f.e), 2, 900) : null;
  const aX = ajustar(ctx, texto, tw, Math.round(22 * f.e), Math.round(16 * f.e), 6, 500);
  if ((aT && !aT.entra) || !aX.entra) problemas.push("La respuesta de “¿Te parece caro?” es muy larga y no entra: acortala.");
  const h = pad * 2 + (aT ? altoDe(aT, 1.08) + 10 : 0) + altoDe(aX, 1.3);
  return {
    w,
    h,
    dibujar: (x, y) => {
      tarjeta(ctx, { x, y, w, h }, 22);
      ctx.save();
      redondeado(ctx, x, y, w, h, 22);
      ctx.clip();
      ctx.fillStyle = p.acento;
      ctx.fillRect(x, y, 8, h);
      ctx.restore();
      let yy = y + pad;
      if (aT) yy = escribir(ctx, aT, x + pad + 8, yy, tw, p.fuerte, "left", 1.08) + 10;
      escribir(ctx, aX, x + pad + 8, yy, tw, "#1f2937", "left", 1.3);
    },
  };
}

function etiquetaColores(ctx: Ctx, d: DatosPublicidad, imgs: (HTMLImageElement | null)[], f: Formato, p: Paleta): Etiqueta | null {
  const colores = d.colores;
  if (!colores.length) return null;
  // Las miniaturas solo si TODOS los colores tienen su foto (si no, muestras de color),
  // para que cada etiqueta siempre coincida con lo que se ve.
  const conFotos = imgs.length >= colores.length && colores.every((_, i) => imgs[i]);
  const max = 5;
  const sobran = Math.max(0, colores.length - max);
  const lista = sobran ? colores.slice(0, max - 1) : colores;
  const n = lista.length + (sobran ? 1 : 0);
  const celda = Math.round((conFotos ? 84 : 66) * f.e);
  const gap = Math.round(14 * f.e);
  const pad = Math.round(18 * f.e);
  const tamTit = Math.round(20 * f.e);
  const tamEt = Math.round(15 * f.e);
  ctx.font = `900 ${tamTit}px ${FUENTE}`;
  const titulo = "ELEGÍ LA TUYA";
  const anchoCeldas = n * celda + (n - 1) * gap;
  const w = Math.max(ctx.measureText(titulo).width, anchoCeldas) + pad * 2;
  const etiquetas = Array.from({ length: n }, (_, i) =>
    ajustar(ctx, (sobran && i === n - 1 ? `+${sobran + 1} más` : lista[i]).toUpperCase(), celda + gap - 4, tamEt, Math.round(11 * f.e), 2, 800)
  );
  const altoEt = Math.max(...etiquetas.map((a) => altoDe(a, 1.12)));
  const h = pad + tamTit + 12 + celda + 8 + altoEt + pad;
  return {
    w,
    h,
    dibujar: (x, y) => {
      tarjeta(ctx, { x, y, w, h }, 22);
      ctx.font = `900 ${tamTit}px ${FUENTE}`;
      ctx.fillStyle = p.fuerte;
      ctx.textAlign = "center";
      ctx.fillText(titulo, x + w / 2, y + pad);
      ctx.textAlign = "left";
      const x0 = x + (w - anchoCeldas) / 2;
      const yc = y + pad + tamTit + 12;
      for (let i = 0; i < n; i++) {
        const cx = x0 + i * (celda + gap);
        const esMas = sobran > 0 && i === n - 1;
        const img = !esMas && conFotos ? imgs[i] : null;
        if (img) {
          ctx.save();
          ctx.fillStyle = "#fff";
          ctx.strokeStyle = alfa(p.fuerte, 0.15);
          ctx.lineWidth = 2;
          redondeado(ctx, cx, yc, celda, celda, 14);
          ctx.fill();
          ctx.stroke();
          redondeado(ctx, cx, yc, celda, celda, 14);
          ctx.clip();
          fotoEn(ctx, img, cx + 5, yc + 5, celda - 10, celda - 10);
          ctx.restore();
        } else {
          const hex = esMas ? null : hexDeColor(lista[i]);
          const r = celda / 2 - 3;
          ctx.save();
          ctx.shadowColor = "rgba(0,0,0,0.18)";
          ctx.shadowBlur = 8;
          ctx.shadowOffsetY = 3;
          ctx.fillStyle = esMas ? alfa(p.fuerte, 0.08) : hex || "#e5e7eb";
          ctx.beginPath();
          ctx.arc(cx + celda / 2, yc + celda / 2, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          ctx.strokeStyle = "rgba(0,0,0,0.15)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx + celda / 2, yc + celda / 2, r, 0, Math.PI * 2);
          ctx.stroke();
          if (!hex && !esMas) {
            // Color sin muestra conocida: la inicial, sin inventar el tono.
            ctx.fillStyle = "#6b7280";
            ctx.font = `900 ${Math.round(r * 0.8)}px ${FUENTE}`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(lista[i].trim().charAt(0).toUpperCase(), cx + celda / 2, yc + celda / 2);
            ctx.textBaseline = "top";
            ctx.textAlign = "left";
          }
        }
        escribir(ctx, etiquetas[i], cx - gap / 2 + 2, yc + celda + 8, celda + gap - 4, "#1f2937", "center", 1.12);
      }
    },
  };
}

// --- Pieza principal: el producto ------------------------------------------------------

// Lugar del producto: lo más grande posible dentro de la zona, sin taparse con las
// etiquetas (se corre un poco o se achica apenas; nunca menos del 78%).
function colocarProducto(iw: number, ih: number, zona: Rect, evitar: Rect[], abajo: boolean): Rect {
  const fit = Math.min(zona.w / iw, zona.h / ih);
  for (const s of [1, 0.95, 0.9, 0.85, 0.8, 0.78]) {
    const w = iw * fit * s;
    const h = ih * fit * s;
    for (const paso of [0, -1, 1, -2, 2, -3, 3]) {
      const x = Math.min(zona.x + zona.w - w, Math.max(zona.x, zona.x + (zona.w - w) / 2 + paso * 45));
      const y = abajo ? zona.y + zona.h - h : zona.y + (zona.h - h) / 2;
      const r = { x, y, w, h };
      if (!evitar.some((e) => seTocan(r, e))) return r;
    }
  }
  const w = iw * fit;
  const h = ih * fit;
  return { x: zona.x + (zona.w - w) / 2, y: abajo ? zona.y + zona.h - h : zona.y + (zona.h - h) / 2, w, h };
}

const BORDE_TARJETA = 10;

// Dónde va el producto dentro de su zona (se calcula antes de dibujar el fondo,
// así la luz de la escena y la mesada quedan justo detrás y debajo de él).
function lugarProducto(foto: Foto, zona: Rect, f: Formato, evitar: Rect[]): Rect {
  if (foto.recortada) {
    const area = { x: f.M, y: zona.y + 24, w: f.W - f.M * 2, h: zona.h - 54 };
    return colocarProducto(foto.w, foto.h, area, evitar, true);
  }
  const area = { x: f.M, y: zona.y + 28, w: f.W - f.M * 2, h: zona.h - 56 };
  return colocarProducto(foto.w + BORDE_TARJETA * 2, foto.h + BORDE_TARJETA * 2, area, evitar, false);
}

// Cuántas veces se agranda la foto en el aviso (para la mejora y el aviso de resolución).
function factorDeAgrandado(foto: Foto, r: Rect) {
  const w = foto.recortada ? r.w : r.w - BORDE_TARJETA * 2;
  return w / foto.w;
}

function heroe(ctx: Ctx, foto: Foto, original: HTMLImageElement, zona: Rect, r: Rect, p: Paleta, e: Escena) {
  if (foto.recortada) {
    if (e.id === "color") {
      // Estilo anterior: luz blanca con un toque del color del aviso.
      const cx = zona.x + zona.w / 2;
      const cy = zona.y + zona.h * 0.52;
      const R = Math.max(zona.w, zona.h) * 0.62;
      const g = ctx.createRadialGradient(cx, cy, R * 0.05, cx, cy, R);
      g.addColorStop(0, "rgba(255,255,255,0.95)");
      g.addColorStop(0.55, alfa(p.acento, 0.1));
      g.addColorStop(1, alfa(p.acento, 0));
      ctx.fillStyle = g;
      ctx.fillRect(zona.x, zona.y, zona.w, zona.h);
    }
    // Foto mejorada (si es chica se agranda con nitidez) y con la luz de la escena.
    const nitida = escalarNitido(foto.fuente, foto.w, foto.h, r.w, r.h);
    const fuente = iluminarProducto(nitida as HTMLCanvasElement, e);
    const base = r.y + r.h;
    sombraDeContacto(ctx, r.x + r.w / 2, base, r.w, e);
    reflejo(ctx, fuente, r.x, base, r.w, r.h, e);
    ctx.save();
    ctx.shadowColor = `rgba(0,0,0,${e.oscuro ? 0.45 : 0.18})`;
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 8;
    ctx.filter = "contrast(1.05) saturate(1.08) brightness(1.03)";
    ctx.drawImage(fuente, r.x, r.y, r.w, r.h);
    ctx.restore();
    return;
  }

  // Foto con fondo propio: la misma foto, ampliada y desenfocada, llena toda la
  // zona (sin espacios vacíos) y encima va la foto entera, nítida, con sombra.
  ctx.save();
  ctx.beginPath();
  ctx.rect(zona.x, zona.y, zona.w, zona.h);
  ctx.clip();
  const esc = Math.max(zona.w / original.naturalWidth, zona.h / original.naturalHeight) * 1.15;
  const bw = original.naturalWidth * esc;
  const bh = original.naturalHeight * esc;
  ctx.filter = "blur(34px) saturate(1.15) brightness(1.04)";
  ctx.drawImage(original, zona.x + (zona.w - bw) / 2, zona.y + (zona.h - bh) / 2, bw, bh);
  ctx.filter = "none";
  ctx.fillStyle = e.oscuro ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.22)";
  ctx.fillRect(zona.x, zona.y, zona.w, zona.h);
  ctx.restore();

  const borde = BORDE_TARJETA;
  const iw = r.w - borde * 2;
  const ih = r.h - borde * 2;
  const nitida = escalarNitido(foto.fuente, foto.w, foto.h, iw, ih);
  tarjeta(ctx, r, 26, "#ffffff");
  ctx.save();
  redondeado(ctx, r.x + borde, r.y + borde, iw, ih, 18);
  ctx.clip();
  ctx.filter = "contrast(1.05) saturate(1.08) brightness(1.03)";
  ctx.drawImage(nitida, r.x + borde, r.y + borde, iw, ih);
  ctx.restore();
}

// --- Armado de cada formato -----------------------------------------------------------

function nuevoLienzo(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  return { c, ctx };
}

function dibujarAviso(
  formato: FormatoPublicidad,
  d: DatosPublicidad,
  foto: Foto,
  original: HTMLImageElement,
  imgs: (HTMLImageElement | null)[],
  p: Paleta,
  e: Escena,
  problemas: string[],
  // Avisos que no bloquean: el titular (lo escribís como quieras) y el tamaño del producto.
  avisos: string[]
) {
  const f = FORMATOS[formato];
  const { c, ctx } = nuevoLienzo(f.W, f.H);
  const oscuro = e.oscuro;
  const conChips = Boolean(d.talles.trim() || d.frase.trim());

  // Primero se mide lo de arriba (titular y chips) en un lienzo aparte, para
  // saber dónde va el producto antes de pintar la escena.
  const borrador = nuevoLienzo(1, 1).ctx;
  let y = titular(borrador, d.titular, f, p, f.arriba, [], oscuro);
  if (conChips) y = chips(borrador, d, f, p, y + Math.round(16 * f.e), [], oscuro);

  // Abajo: franja y beneficios (primero se miden; lo que queda es del producto).
  const altoFranja = franja(ctx, d, f, p, false, []);
  const yFranja = f.H - altoFranja;
  const altoBen = beneficios(ctx, d, f, p, 0, false, []);
  const gap = Math.round(22 * f.e);
  const yBen = yFranja - gap - altoBen;
  const zona: Rect = { x: 0, y: y + gap * 0.6, w: f.W, h: (altoBen ? yBen - gap : yFranja) - (y + gap * 0.6) };

  // Etiquetas sobre la zona del producto: precio-valor arriba a la derecha y
  // colores abajo a la izquierda.
  const caja = etiquetaCaja(ctx, d, f, p, problemas);
  const cols = etiquetaColores(ctx, d, imgs, f, p);
  const margen = Math.round(18 * f.e);
  const rCaja = caja ? { x: f.W - f.M - caja.w, y: zona.y + margen, w: caja.w, h: caja.h } : null;
  const rCols = cols ? { x: f.M, y: zona.y + zona.h - cols.h - margen, w: cols.w, h: cols.h } : null;

  const r = lugarProducto(foto, zona, f, [rCaja, rCols].filter(Boolean) as Rect[]);

  // Escena: pared con la luz detrás del producto y la mesada donde se apoya.
  if (e.id === "color") fondo(ctx, f.W, f.H, p);
  else dibujarPared(ctx, f.W, f.H, e, { x: r.x + r.w / 2, y: r.y + r.h * 0.4, r: Math.max(r.w, r.h) * 0.95 });
  if (foto.recortada && e.mesa) {
    dibujarMesa(ctx, f.W, r.y + r.h - Math.max(36, r.h * 0.12), f.H, e, r.x + r.w / 2);
  }

  // Arriba: titular y chips (ahora sí, sobre la escena).
  const yTitular = titular(ctx, d.titular, f, p, f.arriba, avisos, oscuro);
  if (conChips) chips(ctx, d, f, p, yTitular + Math.round(16 * f.e), problemas, oscuro);

  heroe(ctx, foto, original, zona, r, p, e);
  // Marca de agua sobre la foto (debajo de las etiquetas, que quedan limpias):
  // la marca repetida tenue en diagonal y el sello "© MARCA" abajo a la derecha.
  if (d.marcaAgua.trim()) {
    const tam = Math.round(24 * f.e);
    marcaDeAgua(ctx, d.marcaAgua, zona, {
      tam,
      sello: { x: f.W - f.M, y: zona.y + zona.h - tam * 1.9 - margen, alinear: "right" },
    });
  }
  if (caja && rCaja) caja.dibujar(rCaja.x, rCaja.y);
  if (cols && rCols) cols.dibujar(rCols.x, rCols.y);

  if (altoBen) beneficios(ctx, d, f, p, yBen, true, problemas, oscuro);
  franja(ctx, d, f, p, true, problemas);

  // El producto tiene que dominar: su zona ocupa (casi) la mitad del aviso o más.
  if (zona.h * zona.w < f.W * f.H * 0.46) {
    avisos.push("Hay demasiado texto y el producto queda chico: acortá el titular, los beneficios o la frase.");
  }
  return { lienzo: c, factor: factorDeAgrandado(foto, r) };
}

function aBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((ok, mal) =>
    c.toBlob((b) => (b ? ok(b) : mal(new Error("No se pudo armar la publicidad."))), "image/jpeg", 0.93)
  );
}

export type ResultadoPublicidad = Record<FormatoPublicidad, Blob> & {
  // Lo que hay que corregir antes de guardar (textos que no entran, colores sin
  // su foto, foto demasiado chica). La ortografía NO está acá: ver `sugerencias`.
  problemas: string[];
  // Avisos que no impiden guardar (foto algo chica, ortografía sin revisar).
  avisos: string[];
  // Sugerencias de ortografía: se muestran, pero no impiden guardar (el texto
  // final lo decide el usuario, también el del titular y la marca).
  sugerencias: Falta[];
  // Escena usada (útil cuando se eligió "auto").
  escena: Escena;
};

// Arma el feed y la historia con la foto principal y (opcional) la foto de cada
// color, en el mismo orden que d.colores. `ignorar`: marcas y nombres propios
// que la revisión de ortografía no tiene que marcar.
export async function armarPublicidad(
  d: DatosPublicidad,
  fotoPrincipal: string,
  fotosColores: (string | null)[] = [],
  // recorteIA: el producto ya recortado y escalado con IA (lib/foto-pro.ts). Si
  // no viene, se usa el recorte gratis del navegador.
  opciones: { ignorar?: string[]; recorteIA?: HTMLCanvasElement | null } = {}
): Promise<ResultadoPublicidad> {
  if (!d.titular.trim()) throw new Error("Falta el titular (marca o nombre del producto).");
  const p = PALETAS.find((x) => x.id === d.paleta) || PALETAS[0];
  const e = buscarEscena(d.escena || "auto", [d.titular, d.frase, ...d.beneficios.map((b) => `${b.titulo} ${b.texto}`)].join(" "));
  const avisos: string[] = [];

  // 1. Ortografía, antes de armar: cada posible falta con su corrección sugerida.
  // Son sugerencias: no impiden guardar.
  const ignorar = [d.marcaAgua, ...(opciones.ignorar || [])].filter(Boolean);
  const ortografia = revisarOrtografia(textosParaRevisar(d), ignorar);

  const problemas = revisarColores(d.colores, fotosColores);
  const original = await cargarImagen(fotoPrincipal);
  const imgs = await Promise.all(
    d.colores.map((_, i) => (fotosColores[i] ? cargarImagen(fotosColores[i]!).catch(() => null) : Promise.resolve(null)))
  );
  if (d.colores.some((_, i) => fotosColores[i] && !imgs[i])) problemas.push("No se pudo cargar la foto de algún color: elegila de nuevo.");
  const recorte = opciones.recorteIA || recortarFondo(original);
  const foto: Foto = recorte
    ? { fuente: recorte, w: recorte.width, h: recorte.height, recortada: true }
    : { fuente: original, w: original.naturalWidth, h: original.naturalHeight, recortada: false };

  const feed = dibujarAviso("feed", d, foto, original, imgs, p, e, problemas, avisos);
  const historia = dibujarAviso("historia", d, foto, original, imgs, p, e, problemas, avisos);

  // 2. Resolución: si la foto es chica se mejoró al dibujarla; acá se avisa.
  // El factor se mide sobre la foto que se dibuja: si se escaló con IA, ya
  // tiene más resolución y el aviso solo salta si aun así queda chica.
  const calidad: CalidadFoto = {
    ancho: original.naturalWidth,
    alto: original.naturalHeight,
    factor: Math.max(feed.factor, historia.factor),
  };
  const [problemaFoto, avisoFoto] = revisarResolucion(calidad);
  if (problemaFoto) problemas.unshift(problemaFoto);
  if (avisoFoto) avisos.push(avisoFoto);

  const revision = await ortografia;
  if (!revision.ok) avisos.push("No se pudo revisar la ortografía (el revisor no respondió): leé los textos con atención antes de guardar.");

  const [bf, bh] = await Promise.all([aBlob(feed.lienzo), aBlob(historia.lienzo)]);
  return {
    feed: bf,
    historia: bh,
    problemas: Array.from(new Set(problemas)),
    avisos: Array.from(new Set(avisos)),
    sugerencias: revision.faltas,
    escena: e,
  };
}
