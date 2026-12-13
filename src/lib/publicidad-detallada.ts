// "Publicidad detallada": un aviso de venta como el de las plantillas Guapa,
// armado en el navegador en dos medidas: feed (1080x1350) e historia (1080x1920).
//
// Lleva: titular con la marca y los talles, 3 beneficios con íconos, el bloque
// "Elegí la tuya" con los colores, la foto real del producto al costado, un
// recuadro que responde "¿Te parece caro?" y una franja con la frase de cierre,
// el origen (nacional, importado u otro país, si se elige) y la web.
//
// Todo sale de los datos cargados en el producto: no se inventan precios ni
// características. Lo que no está cargado queda vacío y no se dibuja.

import { cargarImagen } from "./video-navegador";
import { rangoTalles } from "./estudio";
import { detallesDeDescripcion } from "./texto-foto";
import {
  COLORES,
  FUENTE,
  PALETAS,
  fotoEn,
  partir,
  recortarFondo,
  redondeado,
  type Beneficio,
  type PaletaId,
} from "./ficha-foto";

export type DatosPublicidad = {
  titular: string; // marca / nombre, ej. "Plantillas Guapa"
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

  return {
    titular: p.nombre.trim(),
    talles: rangoTalles(p.talles),
    beneficios,
    colores: Array.from(new Set(p.colores.map((c) => c.trim()).filter(Boolean))),
    cajaTitulo: "¿Te parece caro?",
    cajaTexto: respuesta.join(" "),
    cierre,
    origen: "",
    web: WEB_TIENDA,
    paleta: "violeta",
  };
}

// ---------------------------------------------------------------------------
// Dibujo
// ---------------------------------------------------------------------------

type Ctx = CanvasRenderingContext2D;
type Paleta = (typeof PALETAS)[number];
type Alinear = "left" | "center";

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

// Escribe un texto en renglones y devuelve dónde terminó. Con dibujar=false solo mide.
function texto(
  ctx: Ctx,
  t: string,
  x: number,
  y: number,
  ancho: number,
  tam: number,
  peso: number,
  color: string,
  max: number,
  alinear: Alinear,
  dibujar: boolean,
  interlineado = 1.18
) {
  ctx.font = `${peso} ${tam}px ${FUENTE}`;
  const todas = partir(ctx, t, ancho);
  const lineas = todas.slice(0, max);
  if (todas.length > max && lineas.length) {
    let u = lineas[max - 1];
    while (u.length > 1 && ctx.measureText(`${u}…`).width > ancho) u = u.slice(0, -1);
    lineas[max - 1] = `${u.trimEnd()}…`;
  }
  if (dibujar) {
    ctx.fillStyle = color;
    ctx.textAlign = alinear;
    const ax = alinear === "center" ? x + ancho / 2 : x;
    lineas.forEach((l, i) => ctx.fillText(l, ax, y + i * tam * interlineado));
    ctx.textAlign = "left";
  }
  return y + lineas.length * tam * interlineado;
}

// Achica la letra hasta que el texto entre en `maxLineas` renglones (y ninguna palabra se salga).
function tamQueEntra(ctx: Ctx, partes: string[], ancho: number, tamMax: number, tamMin: number, maxLineas: number, peso = 900) {
  let tam = tamMax;
  for (; tam > tamMin; tam -= 2) {
    ctx.font = `${peso} ${tam}px ${FUENTE}`;
    const lineas = partes.flatMap((p) => (p ? partir(ctx, p, ancho) : []));
    if (lineas.length <= maxLineas && lineas.every((l) => ctx.measureText(l).width <= ancho)) break;
  }
  return tam;
}

function fondo(ctx: Ctx, W: number, H: number, p: Paleta) {
  const g = ctx.createLinearGradient(0, 0, W * 0.3, H);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(1, p.fondo);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Manchas suaves de color, como en las plantillas.
  ctx.fillStyle = alfa(p.acento, 0.07);
  ctx.beginPath();
  ctx.arc(W * 0.95, H * 0.08, W * 0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = alfa(p.fuerte, 0.05);
  ctx.beginPath();
  ctx.arc(-W * 0.05, H * 0.62, W * 0.3, 0, Math.PI * 2);
  ctx.fill();
}

// Titular en dos colores: la primera mitad en el color fuerte y el resto en el acento.
function titular(ctx: Ctx, t: string, x: number, y: number, ancho: number, tamMax: number, tamMin: number, maxLineas: number, alinear: Alinear, p: Paleta, dibujar = true) {
  const palabras = t.trim().toUpperCase().split(/\s+/).filter(Boolean);
  if (!palabras.length) return y;
  const corte = palabras.length === 1 ? 1 : Math.ceil(palabras.length / 2);
  const a = palabras.slice(0, corte).join(" ");
  const b = palabras.slice(corte).join(" ");
  const tam = tamQueEntra(ctx, [a, b], ancho, tamMax, tamMin, maxLineas);
  y = texto(ctx, a, x, y, ancho, tam, 900, p.fuerte, maxLineas, alinear, dibujar, 1.04);
  if (b) y = texto(ctx, b, x, y, ancho, tam, 900, p.acento, maxLineas, alinear, dibujar, 1.04);
  return y;
}

function textoTalles(t: string) {
  const s = t.trim();
  if (!s) return "";
  return /talle/i.test(s) ? s.toUpperCase() : `TALLES ${s.toUpperCase()}`;
}

// Pastilla de color con texto blanco (los talles). Devuelve dónde terminó.
function pastilla(ctx: Ctx, t: string, x: number, y: number, anchoMax: number, tamMax: number, alinear: Alinear, p: Paleta) {
  const tam = tamQueEntra(ctx, [t], anchoMax - tamMax * 1.6, tamMax, 20, 1, 900);
  ctx.font = `900 ${tam}px ${FUENTE}`;
  const w = Math.min(anchoMax, ctx.measureText(t).width + tam * 1.6);
  const h = tam * 1.9;
  const px = alinear === "center" ? x + (anchoMax - w) / 2 : x;
  ctx.fillStyle = p.acento;
  redondeado(ctx, px, y, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(t, px + w / 2, y + h / 2 + 1);
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  return y + h;
}

// Íconos dibujados (no dependen de emojis): tilde, estrella y corazón.
function icono(ctx: Ctx, tipo: number, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.shadowColor = alfa(color, 0.35);
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 7, 0, Math.PI * 2);
  ctx.stroke();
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
      const rr = i % 2 === 0 ? r * 0.5 : r * 0.21;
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

// Beneficio en fila: ícono a la izquierda, título y detalle a la derecha (feed).
function beneficioFila(ctx: Ctx, b: Beneficio, i: number, x: number, y: number, ancho: number, p: Paleta, dibujar: boolean) {
  const r = 40;
  const tx = x + r * 2 + 22;
  const aw = ancho - (r * 2 + 22);
  let yy = y + (b.titulo.trim() && b.texto.trim() ? 4 : 20);
  if (b.titulo.trim()) yy = texto(ctx, b.titulo.trim().toUpperCase(), tx, yy, aw, 30, 900, p.fuerte, 2, "left", dibujar, 1.1) + 6;
  if (b.texto.trim()) yy = texto(ctx, b.texto.trim(), tx, yy, aw, 25, 500, "#374151", 3, "left", dibujar, 1.25);
  if (dibujar) icono(ctx, i, x + r, y + r, r, i % 2 === 1 ? p.acento : p.fuerte);
  return Math.max(y + r * 2, yy);
}

// Beneficio en columna: ícono arriba y textos centrados (historia).
function beneficioColumna(ctx: Ctx, b: Beneficio, i: number, x: number, y: number, ancho: number, p: Paleta, dibujar: boolean) {
  const r = 46;
  if (dibujar) icono(ctx, i, x + ancho / 2, y + r, r, i % 2 === 1 ? p.acento : p.fuerte);
  let yy = y + r * 2 + 18;
  if (b.titulo.trim()) yy = texto(ctx, b.titulo.trim().toUpperCase(), x, yy, ancho, 28, 900, p.fuerte, 2, "center", dibujar, 1.1) + 6;
  if (b.texto.trim()) yy = texto(ctx, b.texto.trim(), x, yy, ancho, 23, 500, "#374151", 4, "center", dibujar, 1.25);
  return yy;
}

// "Elegí la tuya": una celda por color, con la foto de esa variante o una muestra del color.
function bloqueColores(
  ctx: Ctx,
  colores: string[],
  imgs: (HTMLImageElement | null)[],
  x: number,
  y: number,
  ancho: number,
  celdaMax: number,
  alinear: Alinear,
  p: Paleta,
  dibujar: boolean
) {
  if (!colores.length) return y;
  const maxCeldas = 5;
  const sobran = Math.max(0, colores.length - maxCeldas);
  const lista = sobran ? colores.slice(0, maxCeldas - 1) : colores;
  const n = lista.length + (sobran ? 1 : 0);

  ctx.font = `900 30px ${FUENTE}`;
  const tituloT = "ELEGÍ LA TUYA  →";
  if (dibujar) {
    ctx.fillStyle = p.fuerte;
    ctx.textAlign = alinear;
    ctx.fillText(tituloT, alinear === "center" ? x + ancho / 2 : x, y);
    ctx.textAlign = "left";
  }
  y += 50;

  const gap = 16;
  const celda = Math.min(celdaMax, (ancho - (n - 1) * gap) / n);
  const total = n * celda + (n - 1) * gap;
  const x0 = alinear === "center" ? x + (ancho - total) / 2 : x;
  const conFoto = imgs.some(Boolean);
  const altoMuestra = conFoto ? celda * 1.15 : celda * 0.8;
  let fin = y + altoMuestra;

  for (let i = 0; i < n; i++) {
    const cx = x0 + i * (celda + gap);
    const esMas = sobran > 0 && i === n - 1;
    const nombre = esMas ? `+${sobran + 1} más` : lista[i];
    const img = esMas ? null : imgs[i] || null;
    if (dibujar) {
      if (img) {
        ctx.save();
        ctx.shadowColor = "rgba(0,0,0,0.12)";
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 6;
        ctx.fillStyle = "#fff";
        redondeado(ctx, cx, y, celda, altoMuestra, 16);
        ctx.fill();
        ctx.restore();
        ctx.save();
        redondeado(ctx, cx, y, celda, altoMuestra, 16);
        ctx.clip();
        fotoEn(ctx, img, cx + 8, y + 8, celda - 16, altoMuestra - 16);
        ctx.restore();
      } else {
        const r = Math.min(altoMuestra, celda) * 0.42;
        const hex = esMas ? null : hexDeColor(nombre);
        ctx.save();
        ctx.shadowColor = "rgba(0,0,0,0.15)";
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 5;
        ctx.fillStyle = esMas ? alfa(p.fuerte, 0.08) : hex || "#e5e7eb";
        ctx.beginPath();
        ctx.arc(cx + celda / 2, y + altoMuestra / 2, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = "rgba(0,0,0,0.18)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx + celda / 2, y + altoMuestra / 2, r, 0, Math.PI * 2);
        ctx.stroke();
        if (!hex && !esMas) {
          // Color sin muestra conocida: se escribe la inicial (no se inventa el tono).
          ctx.fillStyle = "#6b7280";
          ctx.font = `900 ${Math.round(r * 0.8)}px ${FUENTE}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(nombre.trim().charAt(0).toUpperCase(), cx + celda / 2, y + altoMuestra / 2);
          ctx.textBaseline = "top";
          ctx.textAlign = "left";
        }
      }
    }
    const yy = texto(ctx, nombre.toUpperCase(), cx - 6, y + altoMuestra + 12, celda + 12, 19, 800, "#1f2937", 2, "center", dibujar, 1.15);
    fin = Math.max(fin, yy);
  }
  return fin;
}

// Recuadro "¿Te parece caro?". Con dibujar=false devuelve solo el alto.
function caja(ctx: Ctx, titulo: string, t: string, x: number, y: number, w: number, tamTexto: number, p: Paleta, dibujar: boolean) {
  const pad = 26;
  const medir = (d: boolean) => {
    let yy = y + pad;
    if (titulo) yy = texto(ctx, titulo, x + pad, yy, w - pad * 2, 32, 900, p.fuerte, 2, "left", d, 1.1) + 12;
    if (t) yy = texto(ctx, t, x + pad, yy, w - pad * 2, tamTexto, 500, "#1f2937", 9, "left", d, 1.32);
    return yy - y + pad - 6;
  };
  const h = medir(false);
  if (!dibujar) return h;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.14)";
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = "rgba(255,255,255,0.97)";
  redondeado(ctx, x, y, w, h, 20);
  ctx.fill();
  ctx.restore();
  ctx.save();
  redondeado(ctx, x, y, w, h, 20);
  ctx.clip();
  ctx.fillStyle = p.acento;
  ctx.fillRect(x, y, 10, h);
  ctx.restore();
  medir(true);
  return h;
}

// Foto real del producto: sin fondo y apoyada, o entera sobre una tarjeta blanca.
function fotoProducto(
  ctx: Ctx,
  foto: { fuente: CanvasImageSource; w: number; h: number; recortada: boolean },
  x: number,
  y: number,
  w: number,
  h: number,
  p: Paleta
) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const R = Math.min(w, h) * 0.5;
  const g = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R);
  g.addColorStop(0, "rgba(255,255,255,0.95)");
  g.addColorStop(1, alfa(p.acento, 0.16));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();

  const margen = foto.recortada ? Math.min(w, h) * 0.06 : 34;
  const esc = Math.min((w - margen * 2) / foto.w, (h - margen * 2) / foto.h);
  const pw = foto.w * esc;
  const ph = foto.h * esc;
  const px = cx - pw / 2;
  const py = foto.recortada ? y + h - margen - ph : cy - ph / 2;

  if (foto.recortada) {
    const base = py + ph;
    ctx.save();
    const s = ctx.createRadialGradient(cx, base, 4, cx, base, pw * 0.55);
    s.addColorStop(0, "rgba(30,20,10,0.35)");
    s.addColorStop(1, "rgba(30,20,10,0)");
    ctx.fillStyle = s;
    ctx.beginPath();
    ctx.ellipse(cx, base, pw * 0.55, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.22)";
    ctx.shadowBlur = 36;
    ctx.shadowOffsetX = 10;
    ctx.shadowOffsetY = 12;
    ctx.filter = "contrast(1.06) saturate(1.08) brightness(1.03)";
    ctx.drawImage(foto.fuente, px, py, pw, ph);
    ctx.restore();
  } else {
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.16)";
    ctx.shadowBlur = 34;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = "#fff";
    redondeado(ctx, px - 14, py - 14, pw + 28, ph + 28, 26);
    ctx.fill();
    ctx.restore();
    ctx.save();
    redondeado(ctx, px, py, pw, ph, 16);
    ctx.clip();
    ctx.filter = "contrast(1.06) saturate(1.08) brightness(1.03)";
    ctx.drawImage(foto.fuente, px, py, pw, ph);
    ctx.restore();
  }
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

// Franja inferior: frase de cierre, "Fabricado en Argentina" y la web.
function altoFranja(d: DatosPublicidad) {
  return 34 + (d.cierre.trim() ? 66 : 0) + (d.origen.trim() || d.web.trim() ? 44 : 0) + 34;
}

function franja(ctx: Ctx, W: number, y0: number, alto: number, d: DatosPublicidad, p: Paleta) {
  ctx.fillStyle = p.fuerte;
  ctx.fillRect(0, y0, W, alto);
  ctx.fillStyle = p.acento;
  ctx.fillRect(0, y0, W, 8);
  let y = y0 + 34;
  const cierre = d.cierre.trim().toUpperCase();
  if (cierre) {
    const tam = tamQueEntra(ctx, [cierre], W - 120, 52, 26, 1);
    ctx.font = `900 ${tam}px ${FUENTE}`;
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.fillText(cierre, W / 2, y + (52 - tam) / 2);
    ctx.textAlign = "left";
    y += 66;
  }
  const web = d.web.trim();
  const fab = d.origen.trim().toUpperCase();
  if (!fab && !web) return;
  // La banderita solo cuando el origen es Argentina.
  const conBandera = /argentin/i.test(fab);
  const tam = 25;
  const sep = "   ·   ";
  ctx.font = `700 ${tam}px ${FUENTE}`;
  const wFab = fab ? (conBandera ? 56 : 0) + ctx.measureText(fab).width : 0;
  const wSep = fab && web ? ctx.measureText(sep).width : 0;
  ctx.font = `800 ${tam}px ${FUENTE}`;
  const wWeb = web ? ctx.measureText(web).width : 0;
  let x = W / 2 - (wFab + wSep + wWeb) / 2;
  if (fab) {
    if (conBandera) {
      bandera(ctx, x, y + 1, 42, 28);
      x += 56;
    }
    ctx.font = `700 ${tam}px ${FUENTE}`;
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
    ctx.font = `800 ${tam}px ${FUENTE}`;
    ctx.fillStyle = "#fff";
    ctx.fillText(web, x, y + 2);
  }
}

type Recursos = {
  foto: { fuente: CanvasImageSource; w: number; h: number; recortada: boolean };
  variantes: (HTMLImageElement | null)[];
};

function nuevoLienzo(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  return { c, ctx };
}

function beneficiosValidos(d: DatosPublicidad) {
  return d.beneficios.filter((b) => b.titulo.trim() || b.texto.trim()).slice(0, 3);
}

// Feed 1080x1350: textos a la izquierda, foto y recuadro a la derecha.
function dibujarFeed(d: DatosPublicidad, r: Recursos, p: Paleta) {
  const { w: W, h: H } = MEDIDAS.feed;
  const { c, ctx } = nuevoLienzo(W, H);
  fondo(ctx, W, H, p);

  const M = 60;
  const izq = 500;
  const hF = altoFranja(d);
  const y0F = H - hF;
  const abajo = y0F - 36;

  // Columna izquierda: titular y talles.
  let y = 64;
  y = titular(ctx, d.titular, M, y, izq, 92, 46, 3, "left", p) + 20;
  const talles = textoTalles(d.talles);
  if (talles) y = pastilla(ctx, talles, M, y, izq, 30, "left", p) + 40;

  // Foto real y, debajo, el recuadro: a la derecha, o a todo el ancho si no
  // hay beneficios ni colores para la columna izquierda.
  const soloFoto = !beneficiosValidos(d).length && !d.colores.length;
  const rx = soloFoto ? M : M + izq + 30;
  const rw = soloFoto ? W - M * 2 : W - rx - 44;
  const cajaT = d.cajaTitulo.trim();
  const cajaX = d.cajaTexto.trim();
  const conCaja = Boolean(cajaX);
  const cw = soloFoto ? Math.min(rw, 560) : rw;
  const cx = soloFoto ? W - M - cw : rx;
  const hCaja = conCaja ? caja(ctx, cajaT, cajaX, cx, 0, cw, 24, p, false) : 0;
  const fotoY = soloFoto ? y - 10 : 56;
  const fotoH = abajo - fotoY - (conCaja ? hCaja + 24 : 0);
  fotoProducto(ctx, r.foto, rx, fotoY, rw, fotoH, p);
  if (conCaja) caja(ctx, cajaT, cajaX, cx, abajo - hCaja, cw, 24, p, true);

  const hCol = d.colores.length ? bloqueColores(ctx, d.colores, r.variantes, M, 0, izq, 130, "left", p, false) : 0;
  const yCol = abajo - hCol;
  const limite = d.colores.length ? yCol - 30 : abajo;

  for (const [i, b] of beneficiosValidos(d).entries()) {
    const fin = beneficioFila(ctx, b, i, M, y, izq, p, false);
    if (fin > limite) break;
    y = beneficioFila(ctx, b, i, M, y, izq, p, true) + 28;
  }
  if (d.colores.length) bloqueColores(ctx, d.colores, r.variantes, M, Math.max(yCol, y), izq, 130, "left", p, true);

  franja(ctx, W, y0F, hF, d, p);
  return c;
}

// Historia 1080x1920: todo apilado y centrado, respetando las zonas que tapa Instagram.
function dibujarHistoria(d: DatosPublicidad, r: Recursos, p: Paleta) {
  const { w: W, h: H } = MEDIDAS.historia;
  const { c, ctx } = nuevoLienzo(W, H);
  fondo(ctx, W, H, p);

  const M = 64;
  const ancho = W - M * 2;
  // La franja ocupa el pie; su texto queda arriba de la zona de "Enviar mensaje".
  const hF = Math.max(altoFranja(d) + 110, 260);
  const y0F = H - hF;

  let y = 170;
  y = titular(ctx, d.titular, M, y, ancho, 112, 54, 3, "center", p) + 22;
  const talles = textoTalles(d.talles);
  if (talles) y = pastilla(ctx, talles, M, y, ancho, 36, "center", p) + 36;

  // De abajo hacia arriba: colores, beneficios y lo que queda para la foto.
  const hCol = d.colores.length ? bloqueColores(ctx, d.colores, r.variantes, M, 0, ancho, 170, "center", p, false) : 0;
  const yCol = y0F - 44 - hCol;
  const bens = beneficiosValidos(d);
  const gap = 24;
  const colW = bens.length ? (ancho - gap * (bens.length - 1)) / bens.length : 0;
  const hBen = bens.length ? Math.max(...bens.map((b, i) => beneficioColumna(ctx, b, i, 0, 0, colW, p, false))) : 0;
  const yBen = (d.colores.length ? yCol - 44 : y0F - 44) - hBen;

  const filaY = y - 10;
  const filaH = (bens.length ? yBen - 30 : d.colores.length ? yCol - 30 : y0F - 44) - filaY;
  const cajaT = d.cajaTitulo.trim();
  const cajaX = d.cajaTexto.trim();
  if (cajaX) {
    const fw = 590;
    const cw = ancho - fw - 10;
    fotoProducto(ctx, r.foto, M - 20, filaY, fw, filaH, p);
    const hCaja = caja(ctx, cajaT, cajaX, M + fw - 10, 0, cw, 24, p, false);
    caja(ctx, cajaT, cajaX, M + fw - 10, filaY + Math.max(0, (filaH - hCaja) * 0.62), cw, 24, p, true);
  } else {
    fotoProducto(ctx, r.foto, M, filaY, ancho, filaH, p);
  }

  bens.forEach((b, i) => beneficioColumna(ctx, b, i, M + i * (colW + gap), yBen, colW, p, true));
  if (d.colores.length) bloqueColores(ctx, d.colores, r.variantes, M, yCol, ancho, 170, "center", p, true);

  franja(ctx, W, y0F, hF, d, p);
  return c;
}

function aBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((ok, mal) =>
    c.toBlob((b) => (b ? ok(b) : mal(new Error("No se pudo armar la publicidad."))), "image/jpeg", 0.92)
  );
}

// Arma el feed y la historia con la foto principal y (opcional) una foto por color.
export async function armarPublicidad(
  d: DatosPublicidad,
  fotoPrincipal: string,
  fotosColores: (string | null)[] = []
): Promise<Record<FormatoPublicidad, Blob>> {
  if (!d.titular.trim()) throw new Error("Falta el titular (marca o nombre del producto).");
  const p = PALETAS.find((x) => x.id === d.paleta) || PALETAS[0];
  const principal = await cargarImagen(fotoPrincipal);
  const variantes = await Promise.all(
    d.colores.map((_, i) => (fotosColores[i] ? cargarImagen(fotosColores[i]!).catch(() => null) : Promise.resolve(null)))
  );
  const recorte = recortarFondo(principal);
  const r: Recursos = {
    foto: recorte
      ? { fuente: recorte, w: recorte.width, h: recorte.height, recortada: true }
      : { fuente: principal, w: principal.naturalWidth, h: principal.naturalHeight, recortada: false },
    variantes,
  };
  const [feed, historia] = await Promise.all([aBlob(dibujarFeed(d, r, p)), aBlob(dibujarHistoria(d, r, p))]);
  return { feed, historia };
}
