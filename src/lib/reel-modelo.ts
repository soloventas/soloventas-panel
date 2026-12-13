// "Video con modelo IA y publicidad": Reel vertical (1080×1920, ~19 s) armado
// en el navegador a partir de un clip hecho con IA (una persona artificial
// mostrando y usando el producto) y la foto real del producto.
//
// Orden del video:
//   1) Apertura: se abre el envase y aparece la marca grande.
//   2) El clip de IA, con los beneficios escritos encima (uno por vez).
//   3) La foto real del producto con su nombre.
//   4) Cierre: "Consultá precio y disponibilidad" + la web.
// Marca de agua con la marca y la web durante todo el video.
//
// Todos los textos los escribe el software con los datos cargados del
// producto: la IA solo genera la imagen en movimiento, sin letras.

import { marcaDeAgua, textoMarca } from "./marca-agua";
import {
  SEGUNDOS_APERTURA,
  caja,
  cargarImagen,
  dibujarApertura,
  suave,
  tipoDeVideo,
  tramo,
  type VideoArmado,
} from "./video-navegador";

export type DatosReel = {
  marca: string; // va en la apertura, la marca de agua y el cierre
  web: string;
  titular: string; // nombre del producto (se muestra con la foto real)
  subtitulo: string; // talles o colores (opcional, solo datos reales)
  beneficios: { titulo: string; texto: string }[]; // hasta 3
  cierre: string; // "Consultá precio y disponibilidad"
};

export const SEGUNDOS_PRODUCTO = 2.6;
export const SEGUNDOS_CIERRE_REEL = 3.4;
export const CIERRE_REEL = "Consultá precio y disponibilidad";

export function duracionReel(segundosClip: number) {
  return SEGUNDOS_APERTURA + segundosClip + SEGUNDOS_PRODUCTO + SEGUNDOS_CIERRE_REEL;
}

const FUENTE = `"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
const W = 1080;
const H = 1920;

// Revisa que los textos entren antes de grabar (así nunca sale cortado).
export function revisarReel(d: DatosReel): string[] {
  const problemas: string[] = [];
  const c = document.createElement("canvas").getContext("2d")!;
  if (!d.marca.trim()) problemas.push("Falta la marca: va en la apertura, la marca de agua y el cierre.");
  if (!d.cierre.trim()) problemas.push("Falta la frase de cierre.");
  if (!d.web.trim()) problemas.push("Falta la web: va en la marca de agua y en el cierre.");
  if (!d.beneficios.some((b) => b.titulo.trim()))
    problemas.push("Cargá al menos un beneficio (se escriben encima del clip).");
  const entra = (texto: string, peso: number, tam: number, ancho: number, renglones: number) => {
    if (!texto.trim()) return true;
    c.font = `${peso} ${tam}px ${FUENTE}`;
    return lineas(c, texto, ancho).length <= renglones && !lineas(c, texto, ancho).some((l) => c.measureText(l).width > ancho);
  };
  d.beneficios.forEach((b, i) => {
    if (!entra(b.titulo.toUpperCase(), 900, 46, W * 0.84 - 190, 2))
      problemas.push(`El título del beneficio ${i + 1} es muy largo: acortalo.`);
    if (!entra(b.texto, 500, 34, W * 0.84 - 190, 2))
      problemas.push(`El detalle del beneficio ${i + 1} es muy largo: acortalo.`);
  });
  if (!entra(d.titular.toUpperCase(), 900, 64, W * 0.86, 2)) problemas.push("El nombre del producto es muy largo: acortalo.");
  if (!entra(d.cierre.toUpperCase(), 900, 70, W * 0.84, 3)) problemas.push("La frase de cierre es muy larga: acortala.");
  return problemas;
}

function lineas(ctx: CanvasRenderingContext2D, texto: string, ancho: number) {
  const palabras = texto.trim().split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let actual = "";
  for (const p of palabras) {
    const prueba = actual ? `${actual} ${p}` : p;
    if (ctx.measureText(prueba).width > ancho && actual) {
      out.push(actual);
      actual = p;
    } else actual = prueba;
  }
  if (actual) out.push(actual);
  return out;
}

// Achica la letra hasta que el texto entre en `renglones` renglones.
function ajustar(
  ctx: CanvasRenderingContext2D,
  texto: string,
  peso: number,
  tam: number,
  ancho: number,
  renglones: number,
  minimo = 26
) {
  let t = tam;
  for (;;) {
    ctx.font = `${peso} ${t}px ${FUENTE}`;
    const ls = lineas(ctx, texto, ancho);
    if ((ls.length <= renglones && ls.every((l) => ctx.measureText(l).width <= ancho)) || t <= minimo)
      return { tam: t, lineas: ls.slice(0, renglones) };
    t -= 2;
  }
}

// Dibuja un cuadro de video o foto llenando la pantalla vertical. Si el
// formato no es vertical, de fondo va la misma imagen desenfocada.
function llenar(ctx: CanvasRenderingContext2D, fuente: CanvasImageSource, iw: number, ih: number, zoom = 1) {
  if (!iw || !ih) return;
  const cubre = Math.max(W / iw, H / ih);
  const entra = Math.min(W / iw, H / ih);
  // Recortamos hasta un 25 % por lado; si hace falta más, se ve entero con fondo.
  const escala = Math.min(cubre, entra * 1.35) * zoom;
  if (escala < cubre) {
    ctx.save();
    ctx.filter = "blur(36px) brightness(0.7)";
    ctx.drawImage(fuente, (W - iw * cubre * 1.1) / 2, (H - ih * cubre * 1.1) / 2, iw * cubre * 1.1, ih * cubre * 1.1);
    ctx.restore();
  }
  ctx.drawImage(fuente, (W - iw * escala) / 2, (H - ih * escala) / 2, iw * escala, ih * escala);
}

// Tarjeta de beneficio: entra desde abajo, se queda y se va con un fundido.
function dibujarBeneficio(
  ctx: CanvasRenderingContext2D,
  b: { titulo: string; texto: string },
  numero: string, // "1/3" ("" si hay uno solo)
  k: number // 0 → 1 durante el tiempo del beneficio
) {
  const entra = tramo(k, 0, 0.12);
  const sale = 1 - tramo(k, 0.9, 1);
  const alfa = Math.min(entra, sale);
  if (alfa <= 0) return;
  const ancho = W * 0.84;
  const x = (W - ancho) / 2;
  const icono = 120;
  const textoAncho = ancho - icono - 70;
  const tit = ajustar(ctx, b.titulo.toUpperCase(), 900, 46, textoAncho, 2);
  const det = b.texto.trim() ? ajustar(ctx, b.texto.trim(), 500, 34, textoAncho, 2) : { tam: 0, lineas: [] };
  const alto = Math.max(icono + 56, 48 + tit.lineas.length * tit.tam * 1.15 + det.lineas.length * det.tam * 1.25 + (det.lineas.length ? 12 : 0));
  const y = H * 0.7 + (1 - entra) * 80;

  ctx.save();
  ctx.globalAlpha = alfa;
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = "rgba(255,255,255,0.96)";
  caja(ctx, x, y, ancho, alto, 34);
  ctx.fill();
  ctx.shadowColor = "transparent";

  // Ícono redondo con el número y un tilde.
  const cx = x + 28 + icono / 2;
  const cy = y + alto / 2;
  const g = ctx.createLinearGradient(cx - icono / 2, cy - icono / 2, cx + icono / 2, cy + icono / 2);
  g.addColorStop(0, "#7c3aed");
  g.addColorStop(1, "#db2777");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, icono / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 12;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const pop = suave(Math.min(1, k / 0.18));
  ctx.beginPath();
  ctx.moveTo(cx - 26, cy + 2);
  ctx.lineTo(cx - 26 + 18 * pop, cy + 2 + 20 * pop);
  if (pop > 0.6) ctx.lineTo(cx - 8 + 38 * ((pop - 0.6) / 0.4), cy + 22 - 44 * ((pop - 0.6) / 0.4));
  ctx.stroke();

  // Textos.
  const tx = x + icono + 56;
  let ty = y + (alto - (tit.lineas.length * tit.tam * 1.15 + det.lineas.length * det.tam * 1.25 + (det.lineas.length ? 12 : 0))) / 2;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#1e1b4b";
  ctx.font = `900 ${tit.tam}px ${FUENTE}`;
  for (const l of tit.lineas) {
    ctx.fillText(l, tx, ty);
    ty += tit.tam * 1.15;
  }
  if (det.lineas.length) {
    ty += 12;
    ctx.fillStyle = "#4b5563";
    ctx.font = `500 ${det.tam}px ${FUENTE}`;
    for (const l of det.lineas) {
      ctx.fillText(l, tx, ty);
      ty += det.tam * 1.25;
    }
  }
  // Numerito "1/3" arriba a la derecha de la tarjeta.
  if (numero) {
    ctx.fillStyle = "#a78bfa";
    ctx.font = `800 28px ${FUENTE}`;
    ctx.textAlign = "right";
    ctx.fillText(numero, x + ancho - 26, y + 18);
  }
  ctx.restore();
}

// Foto real del producto con su nombre (y talles o colores si hay).
function dibujarProducto(ctx: CanvasRenderingContext2D, img: HTMLImageElement, d: DatosReel, k: number) {
  const fondo = ctx.createLinearGradient(0, 0, 0, H);
  fondo.addColorStop(0, "#faf5ff");
  fondo.addColorStop(1, "#ede9fe");
  ctx.fillStyle = fondo;
  ctx.fillRect(0, 0, W, H);

  // Título arriba.
  const tit = ajustar(ctx, d.titular.toUpperCase(), 900, 64, W * 0.86, 2);
  ctx.save();
  ctx.globalAlpha = tramo(k, 0, 0.2);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#1e1b4b";
  ctx.font = `900 ${tit.tam}px ${FUENTE}`;
  let y = H * 0.17;
  for (const l of tit.lineas) {
    ctx.fillText(l, W / 2, y);
    y += tit.tam * 1.1;
  }
  if (d.subtitulo.trim()) {
    const sub = ajustar(ctx, d.subtitulo.trim(), 700, 40, W * 0.8, 1);
    ctx.font = `700 ${sub.tam}px ${FUENTE}`;
    const sw = ctx.measureText(sub.lineas[0] || "").width + 60;
    y += 18;
    ctx.fillStyle = "#7c3aed";
    caja(ctx, (W - sw) / 2, y, sw, sub.tam * 1.8, sub.tam * 0.9);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.textBaseline = "middle";
    ctx.fillText(sub.lineas[0] || "", W / 2, y + sub.tam * 0.9 + 1);
    y += sub.tam * 1.8;
  }
  ctx.restore();

  // Foto: tarjeta blanca grande, con un acercamiento suave.
  const arriba = Math.max(y + 50, H * 0.3);
  const abajo = H * 0.9;
  const maxW = W * 0.86;
  const maxH = abajo - arriba;
  const escala = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight) * (0.96 + 0.06 * k);
  const fw = img.naturalWidth * escala;
  const fh = img.naturalHeight * escala;
  const fx = (W - fw) / 2;
  const fy = arriba + (maxH - fh) / 2;
  ctx.save();
  ctx.globalAlpha = tramo(k, 0.05, 0.3);
  ctx.shadowColor = "rgba(76,29,149,0.3)";
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 20;
  ctx.fillStyle = "#fff";
  caja(ctx, fx - 20, fy - 20, fw + 40, fh + 40, 36);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.save();
  caja(ctx, fx, fy, fw, fh, 24);
  ctx.clip();
  ctx.drawImage(img, fx, fy, fw, fh);
  ctx.restore();
  ctx.restore();
}

// Cierre: marca, "Consultá precio y disponibilidad" y la web.
function dibujarCierreReel(ctx: CanvasRenderingContext2D, d: DatosReel, k: number) {
  const fondo = ctx.createRadialGradient(W / 2, H * 0.45, W * 0.05, W / 2, H * 0.5, H * 0.8);
  fondo.addColorStop(0, "#3b2a6b");
  fondo.addColorStop(1, "#0b0a1a");
  ctx.fillStyle = fondo;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const marca = textoMarca(d.marca);
  const m = ajustar(ctx, marca, 900, 130, W * 0.84, 1, 40);
  ctx.globalAlpha = tramo(k, 0, 0.15);
  ctx.shadowColor = "rgba(255,210,110,0.8)";
  ctx.shadowBlur = 40;
  ctx.fillStyle = "#fff";
  ctx.font = `900 ${m.tam}px ${FUENTE}`;
  ctx.fillText(m.lineas[0] || "", W / 2, H * 0.3);
  ctx.shadowColor = "transparent";

  const c = ajustar(ctx, d.cierre.toUpperCase(), 900, 84, W * 0.84, 3);
  ctx.globalAlpha = tramo(k, 0.08, 0.25);
  ctx.fillStyle = "#fde68a";
  ctx.font = `900 ${c.tam}px ${FUENTE}`;
  const altoC = c.lineas.length * c.tam * 1.12;
  let y = H * 0.48 - altoC / 2 + c.tam * 0.56;
  for (const l of c.lineas) {
    ctx.fillText(l, W / 2, y);
    y += c.tam * 1.12;
  }

  // Web en una píldora que late.
  const web = d.web.trim();
  if (web) {
    const w = ajustar(ctx, web, 800, 54, W * 0.74, 1);
    ctx.font = `800 ${w.tam}px ${FUENTE}`;
    const pw = ctx.measureText(w.lineas[0] || "").width + 90;
    const ph = w.tam * 2;
    const late = 1 + Math.sin(k * Math.PI * 6) * 0.03 * tramo(k, 0.25, 0.35);
    ctx.globalAlpha = tramo(k, 0.2, 0.35);
    ctx.translate(W / 2, H * 0.66);
    ctx.scale(late, late);
    const g = ctx.createLinearGradient(-pw / 2, 0, pw / 2, 0);
    g.addColorStop(0, "#7c3aed");
    g.addColorStop(1, "#db2777");
    ctx.fillStyle = g;
    caja(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillText(w.lineas[0] || "", 0, 2);
  }
  ctx.restore();
}

function cargarVideo(url: string): Promise<HTMLVideoElement> {
  // El clip se baja entero y se usa desde la memoria: así el canvas no queda
  // "contaminado" por venir de otro dominio y se puede grabar.
  const bajar = async (u: string) => {
    const r = await fetch(u, { cache: "no-store" });
    if (!r.ok) throw new Error("No se pudo bajar el clip de IA.");
    return r.blob();
  };
  return bajar(url)
    .catch(() => bajar(`/api/media/publica?tipo=video&u=${encodeURIComponent(url)}`))
    .then(
      (blob) =>
        new Promise<HTMLVideoElement>((ok, mal) => {
          const v = document.createElement("video");
          v.muted = true;
          v.playsInline = true;
          v.preload = "auto";
          v.onloadeddata = () => ok(v);
          v.onerror = () => mal(new Error("No se pudo leer el clip de IA."));
          v.src = URL.createObjectURL(blob);
        })
    );
}

// Arma el Reel en tiempo real (tarda lo mismo que dura el video).
export async function armarReelModelo(o: {
  clipUrl: string;
  fotoUrl: string; // foto real del producto
  datos: DatosReel;
  onProgreso?: (p: number) => void;
}): Promise<VideoArmado> {
  const tipo = tipoDeVideo(false);
  if (!tipo) throw new Error("Este navegador no puede armar videos. Probá con Chrome.");
  const [clip, foto] = await Promise.all([cargarVideo(o.clipUrl), cargarImagen(o.fotoUrl)]);
  const d = o.datos;
  const beneficios = d.beneficios.filter((b) => b.titulo.trim()).slice(0, 3);

  const segClip = Math.min(Number.isFinite(clip.duration) && clip.duration > 0 ? clip.duration : 10, 12);
  const aperturaMs = SEGUNDOS_APERTURA * 1000;
  const clipMs = segClip * 1000;
  const productoMs = SEGUNDOS_PRODUCTO * 1000;
  const total = duracionReel(segClip) * 1000;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const flujo = canvas.captureStream(30);
  const grabador = new MediaRecorder(flujo, { mimeType: tipo, videoBitsPerSecond: 7_000_000 });
  const partes: Blob[] = [];
  grabador.ondataavailable = (e) => e.data.size && partes.push(e.data);
  const terminado = new Promise<void>((ok) => (grabador.onstop = () => ok()));

  const ponerMarca = (intensidad = 1) =>
    marcaDeAgua(ctx, d.marca, { x: 0, y: 0, w: W, h: H }, {
      tam: Math.round(W * 0.032),
      sello: { x: W * 0.05, y: H * 0.075, alinear: "left" },
      web: d.web,
      intensidad,
    });

  let clipArrancado = false;
  const cuadro = (ms: number) => {
    ctx.globalAlpha = 1;
    ctx.filter = "none";
    // 1) Apertura con la marca; al final se funde con el primer cuadro del clip.
    if (ms < aperturaMs) {
      const k = ms / aperturaMs;
      const fundido = tramo(k, 0.86, 1);
      if (fundido > 0) llenar(ctx, clip, clip.videoWidth, clip.videoHeight);
      ctx.globalAlpha = 1 - fundido;
      dibujarApertura(ctx, W, H, k, d.marca);
      ctx.globalAlpha = 1;
      ponerMarca(0.7);
      return;
    }
    // 2) Clip de IA con los beneficios encima.
    const enClip = ms - aperturaMs;
    if (enClip < clipMs) {
      if (!clipArrancado) {
        clipArrancado = true;
        clip.currentTime = 0;
        void clip.play().catch(() => {});
      }
      const zoom = 1 + 0.04 * (enClip / clipMs);
      llenar(ctx, clip, clip.videoWidth, clip.videoHeight, zoom);
      // Degradé abajo para que la tarjeta se lea bien.
      const g = ctx.createLinearGradient(0, H * 0.55, 0, H);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.45)");
      ctx.fillStyle = g;
      ctx.fillRect(0, H * 0.55, W, H * 0.45);
      if (beneficios.length) {
        const inicio = 600; // dejamos ver un momento a la persona antes del primer texto
        const tramoMs = (clipMs - inicio) / beneficios.length;
        const i = Math.floor((enClip - inicio) / tramoMs);
        if (enClip >= inicio && i < beneficios.length) {
          dibujarBeneficio(ctx, beneficios[i], beneficios.length > 1 ? `${i + 1}/${beneficios.length}` : "", (enClip - inicio - i * tramoMs) / tramoMs);
        }
      }
      // Fundido a la foto del producto en el último tramo del clip.
      const resto = clipMs - enClip;
      if (resto < 400) {
        ctx.globalAlpha = 1 - resto / 400;
        dibujarProducto(ctx, foto, d, 0);
        ctx.globalAlpha = 1;
      }
      ponerMarca();
      return;
    }
    if (!clip.paused) clip.pause();
    // 3) Foto real del producto.
    const enProducto = enClip - clipMs;
    if (enProducto < productoMs) {
      dibujarProducto(ctx, foto, d, enProducto / productoMs);
      ponerMarca();
      return;
    }
    // 4) Cierre.
    dibujarCierreReel(ctx, d, (enProducto - productoMs) / (SEGUNDOS_CIERRE_REEL * 1000));
    ponerMarca(0.8);
  };

  cuadro(0);
  grabador.start(250);
  const inicio = performance.now();
  await new Promise<void>((ok) => {
    const paso = () => {
      const ms = performance.now() - inicio;
      if (ms >= total) {
        cuadro(total - 1);
        ok();
        return;
      }
      cuadro(ms);
      o.onProgreso?.(Math.round((ms / total) * 100));
      setTimeout(paso, 1000 / 30);
    };
    paso();
  });
  grabador.stop();
  await terminado;
  clip.pause();
  URL.revokeObjectURL(clip.src);
  flujo.getTracks().forEach((t) => t.stop());
  const base = tipo.split(";")[0];
  return {
    blob: new Blob(partes, { type: base }),
    tipo: base,
    extension: base === "video/mp4" ? "mp4" : "webm",
    conMusica: false,
  };
}
