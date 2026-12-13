// Mejora de resolución gratis, en el navegador: cuando la foto es más chica que
// el lugar donde va en el aviso, se agranda de a pasos (x2 como máximo cada vez,
// con el mejor suavizado del navegador) y después se le aplica una máscara de
// enfoque para recuperar nitidez. No inventa detalle como un escalado con IA,
// pero evita los serruchos y la imagen "lavada" de un agrandado directo.

export type CalidadFoto = {
  ancho: number;
  alto: number;
  factor: number; // cuántas veces se agranda la foto en el aviso
};

// Foto con menos de este lado mayor = demasiado chica para un aviso.
export const LADO_MINIMO = 1000;

function lienzo(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

// Máscara de enfoque (unsharp mask) sobre los colores; respeta la transparencia.
function enfocar(c: HTMLCanvasElement, cantidad: number) {
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const borroso = lienzo(c.width, c.height);
  const bctx = borroso.getContext("2d", { willReadFrequently: true })!;
  bctx.filter = "blur(1.2px)";
  bctx.drawImage(c, 0, 0);
  if (bctx.filter !== "blur(1.2px)") return; // navegador sin filtros: se deja como está
  const a = ctx.getImageData(0, 0, c.width, c.height);
  const b = bctx.getImageData(0, 0, c.width, c.height).data;
  const d = a.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    for (let j = 0; j < 3; j++) {
      const v = d[i + j] + cantidad * (d[i + j] - b[i + j]);
      d[i + j] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }
  ctx.putImageData(a, 0, 0);
}

// Devuelve la foto lista para dibujarse a ancho x alto. Si ya alcanza la
// resolución, la devuelve tal cual.
export function escalarNitido(fuente: CanvasImageSource, sw: number, sh: number, ancho: number, alto: number): CanvasImageSource {
  if (ancho <= sw * 1.05 && alto <= sh * 1.05) return fuente;
  let actual: CanvasImageSource = fuente;
  let w = sw;
  let h = sh;
  while (w < ancho * 0.999) {
    const nw = Math.min(ancho, w * 2);
    const nh = (nw / w) * h;
    const c = lienzo(nw, nh);
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(actual, 0, 0, c.width, c.height);
    actual = c;
    w = nw;
    h = nh;
  }
  if (actual === fuente) return fuente;
  const factor = ancho / sw;
  try {
    enfocar(actual as HTMLCanvasElement, Math.min(0.9, 0.35 + (factor - 1) * 0.25));
  } catch {
    // Foto que el navegador no deja leer (CORS): queda agrandada, sin enfoque extra.
  }
  return actual;
}

// Avisos para el usuario según cuánto hay que agrandar la foto.
// Devuelve [problema que impide guardar | null, aviso | null].
export function revisarResolucion(c: CalidadFoto): [string | null, string | null] {
  const medida = `${c.ancho}×${c.alto} px`;
  const x = c.factor.toLocaleString("es-AR", { maximumFractionDigits: 1 });
  if (c.factor > 3) {
    return [
      `La foto principal es demasiado chica (${medida}): en el aviso habría que agrandarla ${x} veces y se vería pixelada. Subí una foto de al menos ${LADO_MINIMO} px de lado.`,
      null,
    ];
  }
  if (c.factor > 1.3) {
    return [
      null,
      `La foto principal es chica (${medida}) y en el aviso se agranda ${x} veces. El panel la mejoró, pero se va a ver más nítida con una foto de al menos ${LADO_MINIMO} px de lado.`,
    ];
  }
  return [null, null];
}
