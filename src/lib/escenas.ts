// Escenas de estudio para la "Publicidad detallada" / "Foto detallada".
// El fondo ya no es un degradé plano: es una pared con luz y una mesada donde
// el producto se apoya, con sombra de contacto, reflejo y la luz de la escena
// sobre el producto. Todo se dibuja en el navegador (gratis, sin IA).

import type { PaletaId } from "./ficha-foto";

export type EscenaId = "auto" | "cocina" | "oscuro" | "marmol" | "madera" | "claro" | "color";
export type EscenaReal = Exclude<EscenaId, "auto">;

export type Escena = {
  id: EscenaReal;
  nombre: string;
  descripcion: string;
  oscuro: boolean; // textos claros sobre la escena
  pared: [string, string];
  luz: string; // color de la luz detrás del producto
  luzProducto: string; // tinte suave de la luz sobre el producto
  mesa: [string, string] | null; // null = sin mesada (estilo anterior)
  textura: "piedra" | "marmol" | "madera" | "lisa" | null;
  reflejo: number; // 0 = mesada mate
  sombra: number; // fuerza de la sombra de contacto
  vineta: number;
  paleta: PaletaId; // la que mejor combina (se propone, se puede cambiar)
};

export const ESCENAS: Escena[] = [
  {
    id: "cocina",
    nombre: "Mesada oscura · luz cálida",
    descripcion: "Para cafeteras, electrodomésticos y cocina",
    oscuro: true,
    pared: ["#3a2c22", "#120d0a"],
    luz: "rgba(255,176,96,0.42)",
    luzProducto: "rgba(255,170,90,0.10)",
    mesa: ["#34302c", "#0f0d0c"],
    textura: "piedra",
    reflejo: 0.2,
    sombra: 0.65,
    vineta: 0.55,
    paleta: "negro",
  },
  {
    id: "oscuro",
    nombre: "Estudio oscuro",
    descripcion: "Para tecnología, herramientas y productos premium",
    oscuro: true,
    pared: ["#252a35", "#0a0b0f"],
    luz: "rgba(190,210,255,0.30)",
    luzProducto: "rgba(200,215,255,0.06)",
    mesa: ["#20232b", "#08090c"],
    textura: "lisa",
    reflejo: 0.24,
    sombra: 0.6,
    vineta: 0.5,
    paleta: "azul",
  },
  {
    id: "marmol",
    nombre: "Mármol claro",
    descripcion: "Para belleza, perfumes, joyas y relojes",
    oscuro: false,
    pared: ["#faf7f3", "#e6ddd2"],
    luz: "rgba(255,255,255,0.9)",
    luzProducto: "rgba(255,240,220,0.06)",
    mesa: ["#f5f2ee", "#d9d2c9"],
    textura: "marmol",
    reflejo: 0.1,
    sombra: 0.4,
    vineta: 0.12,
    paleta: "violeta",
  },
  {
    id: "madera",
    nombre: "Madera cálida",
    descripcion: "Para deco, hogar, juguetes y regalos",
    oscuro: false,
    pared: ["#f6efe6", "#dccab4"],
    luz: "rgba(255,236,205,0.85)",
    luzProducto: "rgba(255,200,140,0.07)",
    mesa: ["#c9986b", "#8a5a36"],
    textura: "madera",
    reflejo: 0,
    sombra: 0.5,
    vineta: 0.15,
    paleta: "rojo",
  },
  {
    id: "claro",
    nombre: "Estudio claro",
    descripcion: "Para ropa, calzado y productos de uso diario",
    oscuro: false,
    pared: ["#ffffff", "#e8ebef"],
    luz: "rgba(255,255,255,0.95)",
    luzProducto: "rgba(255,255,255,0)",
    mesa: ["#f0f2f5", "#d6dae0"],
    textura: "lisa",
    reflejo: 0.06,
    sombra: 0.38,
    vineta: 0.1,
    paleta: "violeta",
  },
  {
    id: "color",
    nombre: "Color del aviso (como antes)",
    descripcion: "Degradé con los colores del aviso",
    oscuro: false,
    pared: ["#ffffff", "#ffffff"],
    luz: "rgba(255,255,255,0.95)",
    luzProducto: "rgba(255,255,255,0)",
    mesa: null,
    textura: null,
    reflejo: 0,
    sombra: 0.32,
    vineta: 0,
    paleta: "violeta",
  },
];

// Palabras del producto -> escena que mejor lo hace lucir.
const REGLAS: [RegExp, EscenaReal][] = [
  [/cafeter|caf[eé]|espresso|expreso|barista|capuch|licuad|tostador|pava|hervidor|olla|sart[eé]n|cocina|horno|freidora|batidora|procesador|microondas|vajilla|cuchill|taza|jarra|termo|mate\b|molinillo|exprimidor|parrilla|asador/i, "cocina"],
  [/perfum|fragancia|crema|cosm[eé]t|maquilla|s[eé]rum|skin|belleza|joya|reloj|anillo|collar|aros\b|pulsera|shampoo|champ[uú]|jab[oó]n|labial|esmalte/i, "marmol"],
  [/auricular|parlante|celular|cargador|gamer|teclado|mouse|notebook|tablet|smart|led\b|herramienta|taladro|amoladora|linterna|c[aá]mara|consola|drone/i, "oscuro"],
  [/mueble|deco|planta|maceta|vela|juguete|libro|beb[eé]|regalo|cuadro|l[aá]mpara|almohad/i, "madera"],
];

export function elegirEscena(texto: string): EscenaReal {
  for (const [re, id] of REGLAS) if (re.test(texto)) return id;
  return "claro";
}

export function buscarEscena(id: EscenaId, texto: string): Escena {
  const real = id === "auto" ? elegirEscena(texto) : id;
  return ESCENAS.find((e) => e.id === real) || ESCENAS[ESCENAS.length - 2];
}

type Ctx = CanvasRenderingContext2D;

function azar(semilla: number) {
  let s = semilla;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
}

// Pared con la luz principal detrás del producto y viñeta suave.
export function dibujarPared(ctx: Ctx, W: number, H: number, e: Escena, luz: { x: number; y: number; r: number }) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, e.pared[0]);
  g.addColorStop(1, e.pared[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const l = ctx.createRadialGradient(luz.x, luz.y, luz.r * 0.04, luz.x, luz.y, luz.r);
  l.addColorStop(0, e.luz);
  l.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = l;
  ctx.fillRect(0, 0, W, H);
  if (e.vineta > 0) {
    const v = ctx.createRadialGradient(W / 2, H * 0.45, W * 0.3, W / 2, H * 0.45, Math.max(W, H) * 0.85);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, `rgba(0,0,0,${e.vineta})`);
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
  }
}

// Mesada desde yMesa (borde del fondo) hasta abajo, con su textura y el reflejo
// de la luz de la escena.
export function dibujarMesa(ctx: Ctx, W: number, yMesa: number, H: number, e: Escena, luzX: number) {
  if (!e.mesa) return;
  const alto = H - yMesa;
  const g = ctx.createLinearGradient(0, yMesa, 0, H);
  g.addColorStop(0, e.mesa[0]);
  g.addColorStop(1, e.mesa[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, yMesa, W, alto);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, yMesa, W, alto);
  ctx.clip();
  const rnd = azar(11);
  if (e.textura === "piedra") {
    // Granito / piedra pulida: puntitos claros y oscuros.
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * W;
      const y = yMesa + rnd() * alto;
      const claro = rnd() > 0.55;
      ctx.fillStyle = claro ? `rgba(255,240,225,${0.03 + rnd() * 0.07})` : `rgba(0,0,0,${0.08 + rnd() * 0.12})`;
      const s = 0.8 + rnd() * 2.2;
      ctx.fillRect(x, y, s, s * 0.7);
    }
  } else if (e.textura === "marmol") {
    // Vetas grises suaves.
    ctx.filter = "blur(1.2px)";
    for (let i = 0; i < 16; i++) {
      ctx.strokeStyle = `rgba(120,115,110,${0.08 + rnd() * 0.16})`;
      ctx.lineWidth = 0.8 + rnd() * 2.4;
      ctx.beginPath();
      let x = rnd() * W * 1.2 - W * 0.1;
      let y = yMesa + rnd() * alto;
      ctx.moveTo(x, y);
      for (let j = 0; j < 6; j++) {
        const nx = x + (rnd() * 0.35 + 0.1) * W;
        const ny = y + (rnd() - 0.5) * alto * 0.5;
        ctx.quadraticCurveTo((x + nx) / 2 + (rnd() - 0.5) * 80, (y + ny) / 2 + (rnd() - 0.5) * 60, nx, ny);
        x = nx;
        y = ny;
      }
      ctx.stroke();
    }
    ctx.filter = "none";
  } else if (e.textura === "madera") {
    for (let i = 0; i < 60; i++) {
      const y0 = yMesa + rnd() * alto;
      ctx.strokeStyle = `rgba(${rnd() > 0.5 ? "80,45,20" : "255,230,200"},${0.05 + rnd() * 0.1})`;
      ctx.lineWidth = 1 + rnd() * 3;
      ctx.beginPath();
      const amp = 2 + rnd() * 6;
      const fase = rnd() * 10;
      const largo = 90 + rnd() * 40;
      for (let x = 0; x <= W; x += 20) {
        const yy = y0 + Math.sin(x / largo + fase) * amp;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
  }
  // Reflejo de la luz sobre la mesada.
  const brillo = ctx.createRadialGradient(luzX, yMesa + alto * 0.12, 4, luzX, yMesa + alto * 0.12, W * 0.55);
  brillo.addColorStop(0, e.oscuro ? e.luz.replace(/[\d.]+\)$/, "0.22)") : "rgba(255,255,255,0.45)");
  brillo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = brillo;
  ctx.fillRect(0, yMesa, W, alto);
  ctx.restore();

  // Borde trasero de la mesada: sombra contra la pared y filo de luz.
  if (e.id !== "claro") {
    const s = ctx.createLinearGradient(0, yMesa - 16, 0, yMesa);
    s.addColorStop(0, "rgba(0,0,0,0)");
    s.addColorStop(1, `rgba(0,0,0,${e.oscuro ? 0.35 : 0.1})`);
    ctx.fillStyle = s;
    ctx.fillRect(0, yMesa - 16, W, 16);
    ctx.fillStyle = e.oscuro ? "rgba(255,220,180,0.14)" : "rgba(255,255,255,0.55)";
    ctx.fillRect(0, yMesa, W, 2);
  }
}

// Sombra de contacto (cerca y nítida) + sombra amplia (lejos y suave).
export function sombraDeContacto(ctx: Ctx, cx: number, base: number, ancho: number, e: Escena) {
  ctx.save();
  const amplia = ctx.createRadialGradient(cx, base, 4, cx, base, ancho * 0.75);
  amplia.addColorStop(0, `rgba(0,0,0,${e.sombra * 0.55})`);
  amplia.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = amplia;
  ctx.beginPath();
  ctx.ellipse(cx, base, ancho * 0.75, Math.max(20, ancho * 0.07), 0, 0, Math.PI * 2);
  ctx.fill();
  const cerca = ctx.createRadialGradient(cx, base, 2, cx, base, ancho * 0.48);
  cerca.addColorStop(0, `rgba(0,0,0,${e.sombra})`);
  cerca.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = cerca;
  ctx.beginPath();
  ctx.ellipse(cx, base, ancho * 0.48, Math.max(8, ancho * 0.025), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Reflejo del producto en la mesada (espejado, tenue y que se desvanece).
export function reflejo(ctx: Ctx, fuente: CanvasImageSource, x: number, base: number, w: number, h: number, e: Escena) {
  if (e.reflejo <= 0) return;
  const alto = Math.round(h * 0.32);
  const t = document.createElement("canvas");
  t.width = Math.max(1, Math.round(w));
  t.height = Math.max(1, alto);
  const tc = t.getContext("2d")!;
  tc.save();
  tc.scale(1, -1);
  tc.drawImage(fuente, 0, -h, w, h);
  tc.restore();
  tc.globalCompositeOperation = "destination-in";
  const g = tc.createLinearGradient(0, 0, 0, alto);
  g.addColorStop(0, "rgba(0,0,0,1)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  tc.fillStyle = g;
  tc.fillRect(0, 0, t.width, alto);
  ctx.save();
  ctx.globalAlpha = e.reflejo;
  ctx.filter = "blur(1.5px)";
  ctx.drawImage(t, x, base);
  ctx.restore();
}

// La luz de la escena sobre el producto: un tinte cálido/frío muy suave del lado
// de la luz, solo sobre el producto (no toca el fondo).
export function iluminarProducto(fuente: HTMLCanvasElement, e: Escena) {
  if (/,\s*0\)$/.test(e.luzProducto)) return fuente;
  const c = document.createElement("canvas");
  c.width = fuente.width;
  c.height = fuente.height;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(fuente, 0, 0);
  ctx.globalCompositeOperation = "source-atop";
  const g = ctx.createLinearGradient(0, 0, c.width, c.height);
  g.addColorStop(0, e.luzProducto);
  g.addColorStop(0.6, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0.08)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}
