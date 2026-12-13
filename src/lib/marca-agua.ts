// Marca de agua con la marca del producto, para videos y avisos.
//
// Son dos capas, para que no se pueda sacar fácil:
// - un sello "© MARCA" bien visible en una esquina;
// - la marca repetida en diagonal, muy tenue, sobre toda la imagen (o sobre la
//   zona indicada). Recortar la esquina no alcanza para quitarla.
// Se ve sobre fondos claros y oscuros (relleno blanco con borde oscuro).

type Zona = { x: number; y: number; w: number; h: number };

const FUENTE = '"Inter", "Helvetica Neue", Arial, sans-serif';

export function textoMarca(marca: string) {
  return marca.trim().replace(/\s+/g, " ").toUpperCase();
}

export function marcaDeAgua(
  ctx: CanvasRenderingContext2D,
  marca: string,
  zona: Zona,
  opciones: {
    tam: number; // tamaño de letra del sello
    sello?: { x: number; y: number; alinear: "left" | "right" } | null;
    intensidad?: number; // 1 = normal
    web?: string; // si viene, va debajo del sello, más chica
  }
) {
  const t = textoMarca(marca);
  if (!t) return;
  const k = opciones.intensidad ?? 1;
  ctx.save();

  // Capa 1: patrón en diagonal, tenue.
  ctx.save();
  ctx.beginPath();
  ctx.rect(zona.x, zona.y, zona.w, zona.h);
  ctx.clip();
  const tamPatron = Math.round(opciones.tam * 1.25);
  ctx.font = `900 ${tamPatron}px ${FUENTE}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const palabra = `${t}  ©`;
  const ancho = ctx.measureText(palabra).width + tamPatron * 3;
  const paso = tamPatron * 4.2;
  const cx = zona.x + zona.w / 2;
  const cy = zona.y + zona.h / 2;
  const radio = Math.hypot(zona.w, zona.h) / 2 + ancho;
  ctx.translate(cx, cy);
  ctx.rotate(-Math.PI / 7);
  ctx.lineWidth = Math.max(1, tamPatron * 0.04);
  ctx.strokeStyle = `rgba(0,0,0,${0.05 * k})`;
  ctx.fillStyle = `rgba(255,255,255,${0.11 * k})`;
  let fila = 0;
  for (let y = -radio; y <= radio; y += paso, fila++) {
    const corrimiento = (fila % 2) * (ancho / 2);
    for (let x = -radio - corrimiento; x <= radio; x += ancho) {
      ctx.strokeText(palabra, x, y);
      ctx.fillText(palabra, x, y);
    }
  }
  ctx.restore();

  // Capa 2: sello visible en una esquina.
  if (opciones.sello) {
    const tam = opciones.tam;
    ctx.font = `800 ${tam}px ${FUENTE}`;
    ctx.textBaseline = "middle";
    const texto = `© ${t}`;
    const w = ctx.measureText(texto).width + tam * 1.3;
    const h = tam * 1.9;
    const x = opciones.sello.alinear === "right" ? opciones.sello.x - w : opciones.sello.x;
    const y = opciones.sello.y;
    ctx.fillStyle = `rgba(0,0,0,${0.38 * k})`;
    ctx.beginPath();
    const r = h / 2;
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${Math.min(1, 0.92 * k)})`;
    ctx.textAlign = "center";
    ctx.fillText(texto, x + w / 2, y + h / 2 + 1);

    const web = (opciones.web || "").trim();
    if (web) {
      const tw = Math.round(tam * 0.78);
      ctx.font = `700 ${tw}px ${FUENTE}`;
      const ww = ctx.measureText(web).width + tw * 1.2;
      const wh = tw * 1.75;
      const wx = opciones.sello.alinear === "right" ? opciones.sello.x - ww : opciones.sello.x;
      const wy = y + h + tam * 0.35;
      const wr = wh / 2;
      ctx.fillStyle = `rgba(0,0,0,${0.32 * k})`;
      ctx.beginPath();
      ctx.moveTo(wx + wr, wy);
      ctx.arcTo(wx + ww, wy, wx + ww, wy + wh, wr);
      ctx.arcTo(wx + ww, wy + wh, wx, wy + wh, wr);
      ctx.arcTo(wx, wy + wh, wx, wy, wr);
      ctx.arcTo(wx, wy, wx + ww, wy, wr);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${Math.min(1, 0.9 * k)})`;
      ctx.fillText(web, wx + ww / 2, wy + wh / 2 + 1);
    }
  }
  ctx.restore();
}
