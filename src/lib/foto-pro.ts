// Edición profesional de la foto del producto con IA (fal.ai), para los avisos:
// - Recorte: Bria RMBG 2.0 (fal-ai/bria/background/remove). Separa el producto
//   del fondo con calidad de estudio, incluso vidrio y plástico transparente.
// - Escalado: Recraft Crisp Upscale (fal-ai/recraft/upscale/crisp). Agranda la
//   foto recuperando nitidez real. Solo si la foto es chica (< LADO_ESCALADO).
// La IA no dibuja ni cambia el producto: el color sale de la foto (escalada) y
// el recorte solo decide qué es producto y qué es fondo.
// Se cobra UNA vez por foto: el resultado queda guardado y los próximos avisos
// con esa foto lo reutilizan gratis.

import { cargarImagen } from "./video-navegador";

// Precios de fal.ai (consultados el 13/12/2026 en fal.ai/models).
export const COSTO_RECORTE = 0.018;
export const COSTO_ESCALADO = 0.004;
// Fotos con el lado mayor por debajo de esto se escalan con IA.
export const LADO_ESCALADO = 2000;

export function costoFotoPro(lado: number) {
  return COSTO_RECORTE + (lado < LADO_ESCALADO ? COSTO_ESCALADO : 0);
}

export function dolares(n: number) {
  return `US$ ${n.toLocaleString("es-AR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })}`;
}

export type FotoPro = {
  recorte: string; // PNG con transparencia (Bria, o la que subió el usuario ya sin fondo)
  nitida: string | null; // foto escalada (Recraft), si hizo falta
  sinFondo?: boolean; // true = el usuario subió la foto ya sin fondo (gratis, sin IA)
  cobrado: number; // US$ que se cobraron ahora (0 si ya estaba guardada)
};

// Foto que ya viene sin fondo (por ejemplo, "Quitar fondo" de Paint): se usa
// tal cual, a resolución completa, con el contorno limpio:
// - el color del fondo viejo se mide en los píxeles casi transparentes del
//   borde y se le quita a los semitransparentes (sin halo blanco);
// - el borde se ajusta apenas (los píxeles casi invisibles se van);
// - se recorta al tamaño justo del producto.
async function limpiarSinFondo(url: string): Promise<HTMLCanvasElement> {
  const img = await cargarImagen(url);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const datos = ctx.getImageData(0, 0, w, h);
  const px = datos.data;
  const N = w * h;

  // Color del fondo viejo: mediana de los píxeles muy transparentes con color.
  const rs: number[] = [], gs: number[] = [], bs: number[] = [];
  for (let k = 0; k < N; k += 3) {
    const a = px[k * 4 + 3];
    if (a > 10 && a < 110) {
      rs.push(px[k * 4]);
      gs.push(px[k * 4 + 1]);
      bs.push(px[k * 4 + 2]);
    }
  }
  const med = (a: number[]) => a.slice().sort((p, q) => p - q)[a.length >> 1];
  const B = rs.length > 30 ? [med(rs), med(gs), med(bs)] : null;

  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let k = 0; k < N; k++) {
    let a = px[k * 4 + 3] / 255;
    if (a > 0 && a < 1) {
      if (B) {
        const aa = Math.max(a, 0.08);
        for (let j = 0; j < 3; j++) {
          px[k * 4 + j] = Math.min(255, Math.max(0, (px[k * 4 + j] - (1 - aa) * B[j]) / aa));
        }
      }
      a = Math.min(1, Math.max(0, (a - 0.1) / 0.9));
      px[k * 4 + 3] = Math.round(a * 255);
    }
    if (px[k * 4 + 3] > 8) {
      const x = k % w;
      const y = (k / w) | 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) throw new Error("La foto sin fondo está vacía.");
  ctx.putImageData(datos, 0, 0);
  const salida = document.createElement("canvas");
  salida.width = maxX - minX + 1;
  salida.height = maxY - minY + 1;
  salida.getContext("2d")!.drawImage(c, minX, minY, salida.width, salida.height, 0, 0, salida.width, salida.height);
  return salida;
}

// Cuánto costaría el próximo aviso con esta foto (sin cobrar nada): 0 si la
// foto ya vino sin fondo o si la edición con IA ya estaba hecha.
export async function consultarCostoFotoPro(
  productoId: string,
  mediaId: string,
  lado: number
): Promise<{ costo: number; sinFondo: boolean } | null> {
  try {
    const r = await fetch("/api/ia/foto-pro", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productoId, mediaId, lado, consulta: true }),
    });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

// Pide al panel la edición con IA de una foto del producto (o la guardada).
export async function pedirFotoPro(productoId: string, mediaId: string, lado: number): Promise<FotoPro> {
  const r = await fetch("/api/ia/foto-pro", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productoId, mediaId, lado }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "No se pudo hacer la edición profesional con IA.");
  return data as FotoPro;
}

// Todo junto, para armar un aviso: mide la foto, pide la edición con IA (o la
// guardada) y compone el producto. Si la IA falla, devuelve lienzo=null y un
// aviso claro (el aviso se arma con el recorte gratis, nunca en silencio).
export async function prepararFotoPro(
  productoId: string,
  mediaId: string,
  url: string
): Promise<{ lienzo: HTMLCanvasElement | null; cobrado: number; aviso: string | null; sinFondo: boolean }> {
  try {
    const img = await cargarImagen(url);
    const lado = Math.max(img.naturalWidth, img.naturalHeight);
    const f = await pedirFotoPro(productoId, mediaId, lado);
    if (f.sinFondo) return { lienzo: await limpiarSinFondo(f.recorte), cobrado: 0, aviso: null, sinFondo: true };
    return { lienzo: await componerFotoPro(f, img), cobrado: f.cobrado, aviso: null, sinFondo: false };
  } catch (e) {
    const motivo = e instanceof Error ? e.message : "error desconocido";
    return {
      sinFondo: false,
      lienzo: null,
      cobrado: 0,
      aviso: `No se pudo hacer la edición profesional con IA: ${motivo} La vista previa usa el recorte automático, de menor calidad, y por eso no se guarda. Opción gratis: agrandá la foto con Upscayl, sacale el fondo con "Quitar fondo" de Paint, guardala como PNG y subila al producto; el panel la usa tal cual, sin costo.`,
    };
  }
}

// Arma el producto recortado: los colores de la foto nítida (escalada con IA)
// o, si no hizo falta escalar, de la foto original a resolución completa, con
// la silueta exacta de Bria. Quita el color del fondo en el contorno (sin filo
// blanco) y recorta al tamaño justo del producto.
export async function componerFotoPro(f: FotoPro, original: HTMLImageElement): Promise<HTMLCanvasElement> {
  const recorte = await cargarImagen(f.recorte);
  const color = f.nitida ? await cargarImagen(f.nitida).catch(() => original) : original;
  const w = color.naturalWidth;
  const h = color.naturalHeight;

  // Silueta de Bria llevada al tamaño de la foto nítida (con suavizado).
  const m = document.createElement("canvas");
  m.width = w;
  m.height = h;
  const mctx = m.getContext("2d", { willReadFrequently: true })!;
  mctx.imageSmoothingQuality = "high";
  mctx.drawImage(recorte, 0, 0, w, h);
  const alfa = mctx.getImageData(0, 0, w, h).data;

  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(color, 0, 0);
  const datos = ctx.getImageData(0, 0, w, h);
  const px = datos.data;

  // Color del fondo original: mediana de los píxeles del borde de la foto
  // (solo hace falta si los colores vienen de la foto con fondo).
  let B = [255, 255, 255];
  if (color !== recorte) {
    const rs: number[] = [], gs: number[] = [], bs: number[] = [];
    const muestra = (k: number) => {
      rs.push(px[k * 4]);
      gs.push(px[k * 4 + 1]);
      bs.push(px[k * 4 + 2]);
    };
    for (let x = 0; x < w; x += 3) {
      muestra(x);
      muestra((h - 1) * w + x);
    }
    for (let y = 0; y < h; y += 3) {
      muestra(y * w);
      muestra(y * w + w - 1);
    }
    const med = (a: number[]) => a.slice().sort((p, q) => p - q)[a.length >> 1];
    B = [med(rs), med(gs), med(bs)];
  }

  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let k = 0; k < w * h; k++) {
    const a = alfa[k * 4 + 3] / 255;
    if (color !== recorte && a > 0 && a < 1) {
      const aa = Math.max(a, 0.08);
      for (let j = 0; j < 3; j++) {
        px[k * 4 + j] = Math.min(255, Math.max(0, (px[k * 4 + j] - (1 - aa) * B[j]) / aa));
      }
    }
    px[k * 4 + 3] = color !== recorte ? alfa[k * 4 + 3] : px[k * 4 + 3];
    if (px[k * 4 + 3] > 8) {
      const x = k % w;
      const y = (k / w) | 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) throw new Error("La IA no encontró el producto en la foto.");
  ctx.putImageData(datos, 0, 0);
  const salida = document.createElement("canvas");
  salida.width = maxX - minX + 1;
  salida.height = maxY - minY + 1;
  salida.getContext("2d")!.drawImage(c, minX, minY, salida.width, salida.height, 0, 0, salida.width, salida.height);
  return salida;
}
