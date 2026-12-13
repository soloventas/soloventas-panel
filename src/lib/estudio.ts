// Estudio IA: arma las instrucciones (prompts) para mejorar fotos y crear
// videos de producto. Se usa en el panel (modo gratis: el usuario copia la
// instrucción en Gemini / AI Studio) y en el servidor (modo automático).
// Los prompts van en inglés porque los modelos responden mejor así.

export type EscenaId =
  | "playa"
  | "ciudad"
  | "cafe"
  | "estudio"
  | "naturaleza"
  | "noche"
  | "personalizada";

export type PersonaId = "mujer" | "hombre" | "ninguna";
export type FormatoId = "1:1" | "4:5" | "9:16";
export type VideoTipoId = "ugc" | "giro" | "persona" | "colores";

// Qué hace la persona en el anuncio UGC.
export type AccionUgcId = "auto" | "ponerse" | "mostrar" | "usar" | "unboxing";
export const ACCIONES_UGC: { id: AccionUgcId; nombre: string; en: string }[] = [
  {
    id: "auto",
    nombre: "Según el artículo (automático)",
    en: "Work out from the product how it is really used in everyday life and show exactly that: for example a hair tie is put into the hair to make a ponytail, a t-shirt is worn and its fit shown, a ball is played with, a bag is carried, an insole is placed inside a shoe",
  },
  {
    id: "ponerse",
    nombre: "Se lo pone / se lo coloca",
    en: "the person puts the product on or places it step by step, so the viewer clearly sees how it is put on",
  },
  {
    id: "mostrar",
    nombre: "Lo muestra puesto",
    en: "the person is already wearing or using the product and shows it off to the camera, turning slightly to show how it looks",
  },
  {
    id: "usar",
    nombre: "Lo usa / juega con él",
    en: "the person actively uses or plays with the product in a natural, fun everyday moment",
  },
  {
    id: "unboxing",
    nombre: "Lo saca del paquete",
    en: "the person takes the product out of its package with excitement, shows it to the camera and then tries it",
  },
];
export type CalidadId = "estandar" | "premium";
export type FotoTipoId = "pack" | "escena" | "catalogo" | "mejorar";
export type TextoPosId = "arriba" | "abajo";

// Texto que el usuario quiere escrito sobre la foto o el video (ej. "OFERTA").
export type TextoImagen = { texto?: string; textoPos?: TextoPosId };

export function limpiarTexto(t?: string) {
  return (t || "").replace(/\s+/g, " ").trim().slice(0, 80);
}

function instruccionTexto(t: TextoImagen, video = false) {
  const texto = limpiarTexto(t.texto);
  // Sin texto pedido: que la IA no escriba nada (las letras le salen con faltas).
  if (!texto)
    return video ? "" : "Do not write any text, letters, words, numbers, captions, logos or watermarks on the image.";
  const donde = t.textoPos === "abajo" ? "bottom" : "top";
  return `Add this exact text, spelled exactly as written (it is in Spanish, keep accents and capitalization): "${texto}". Place it at the ${donde} of the ${video ? "frame, visible during the whole video" : "image"}, in a bold, clean, modern sans-serif font, large and easy to read on a phone, with strong contrast against the background, never covering the product. Do not add any other text.`;
}

// Herramientas de edición de foto. "pack" es la principal: siempre sale el
// producto real + una persona usándolo, para publicarlas juntas.
export const FOTO_TIPOS: {
  id: FotoTipoId;
  nombre: string;
  ayuda: string;
  usaEscena: boolean;
  usaPersona: boolean;
}[] = [
  {
    id: "pack",
    nombre: "Producto real + modelo",
    ayuda: "Salen 2 fotos para carrusel: el producto solo y una persona usándolo en el lugar elegido. Es la que mejor vende.",
    usaEscena: true,
    usaPersona: true,
  },
  {
    id: "escena",
    nombre: "Producto en un lugar",
    ayuda: "El producto solo, ambientado en el lugar que elijas, sin personas.",
    usaEscena: true,
    usaPersona: false,
  },
  {
    id: "catalogo",
    nombre: "Fondo blanco (catálogo / web)",
    ayuda: "Saca el fondo y deja el producto sobre blanco puro, ideal para la tienda online y MercadoLibre.",
    usaEscena: false,
    usaPersona: false,
  },
  {
    id: "mejorar",
    nombre: "Mejorar la foto",
    ayuda: "Misma foto pero con mejor luz, nitidez y colores, sin cambiar el producto ni el encuadre.",
    usaEscena: false,
    usaPersona: false,
  },
];

export const ESCENAS: { id: EscenaId; nombre: string; en: string }[] = [
  {
    id: "playa",
    nombre: "Playa / vacaciones",
    en: "a sunny tropical beach vacation setting with turquoise water, palm trees and warm golden-hour light",
  },
  {
    id: "ciudad",
    nombre: "Ciudad moderna",
    en: "a trendy modern city street with contemporary architecture and stylish storefronts, natural daylight",
  },
  {
    id: "cafe",
    nombre: "Café urbano",
    en: "a cozy modern café terrace with warm ambient light and an urban lifestyle mood",
  },
  {
    id: "estudio",
    nombre: "Estudio minimalista",
    en: "a clean minimalist studio set with a soft neutral background, subtle shadows and premium commercial lighting",
  },
  {
    id: "naturaleza",
    nombre: "Naturaleza",
    en: "a scenic outdoor nature spot, like a mountain viewpoint or a green park, with soft natural light",
  },
  {
    id: "noche",
    nombre: "Noche / rooftop",
    en: "a stylish rooftop at night with city lights softly blurred in the background",
  },
  { id: "personalizada", nombre: "A mi gusto", en: "" },
];

export const PERSONAS: { id: PersonaId; nombre: string }[] = [
  { id: "mujer", nombre: "Modelo mujer (IA)" },
  { id: "hombre", nombre: "Modelo hombre (IA)" },
  { id: "ninguna", nombre: "Solo el producto" },
];

export const FORMATOS: { id: FormatoId; nombre: string }[] = [
  { id: "4:5", nombre: "Feed vertical 4:5" },
  { id: "1:1", nombre: "Cuadrado 1:1" },
  { id: "9:16", nombre: "Historia / Reel 9:16" },
];

export const VIDEO_TIPOS: { id: VideoTipoId; nombre: string; ayuda: string }[] = [
  {
    id: "ugc",
    nombre: "Anuncio UGC (alguien lo usa)",
    ayuda: "Video estilo celular: una persona de IA (no real) se lo pone, lo usa o juega con tu artículo. Vos le contás qué tiene que hacer.",
  },
  {
    id: "giro",
    nombre: "Giro 360°",
    ayuda: "El producto gira sobre sí mismo mostrando todos sus lados.",
  },
  {
    id: "persona",
    nombre: "Persona usándolo",
    ayuda: "Una persona artificial lo muestra a cámara y lo usa. Queda mejor si partís de una foto IA con modelo.",
  },
  {
    id: "colores",
    nombre: "Cambio de color",
    ayuda: "Elegí 2 fotos del producto en distintos colores: el video pasa de uno al otro mientras gira.",
  },
];

// Los modelos y costos del modo automático están en proveedores-ia.ts.

const FIDELIDAD =
  "Use the product exactly as shown in the reference image(s): keep its shape, proportions, colors, materials, textures, logos, printed text and every detail identical. Do not redesign, recolor, resize, add or remove anything on the product.";

function persona(id: PersonaId, escena: string) {
  if (id === "ninguna") return "Show the product on its own as the hero of the shot, with no people.";
  const quien = id === "mujer" ? "adult woman" : "adult man";
  return `The product is worn or held naturally by a photorealistic AI-generated ${quien} (about 25 to 35 years old, not resembling any real or famous person), dressed in a modern casual-chic style that fits ${escena || "the scene"}. The product must be used exactly the way it is really used in everyday life, at its real size, with its real soft or rigid material and texture, in a quantity that looks natural (never stacked, enlarged or turned into a different kind of object).`;
}

function escenaEn(id: EscenaId, personalizada: string) {
  if (id === "personalizada") return personalizada.trim() || "a modern, attractive lifestyle setting";
  return ESCENAS.find((e) => e.id === id)?.en || "";
}

// Estilos de publicidad: se pueden marcar varios y sale una edición por cada uno.
export type EstiloId =
  | "publicidad"
  | "lifestyle"
  | "oferta"
  | "minimalista"
  | "lujo"
  | "pop"
  | "editorial"
  | "flatlay"
  | "detalle"
  | "dividida"
  | "ficha";

export const ESTILOS: { id: EstiloId; nombre: string; en: string }[] = [
  {
    id: "publicidad",
    nombre: "Campaña premium",
    en: "high-end commercial advertising campaign look, bold hero composition, dramatic studio-quality lighting with soft rim light, rich contrast, polished like a magazine ad",
  },
  {
    id: "lifestyle",
    nombre: "Lifestyle natural",
    en: "authentic lifestyle photography, natural candid moment, warm natural light, relatable everyday mood",
  },
  {
    id: "oferta",
    nombre: "Oferta llamativa",
    en: "eye-catching promotional look, vibrant saturated background colors, energetic dynamic composition and bold color blocking that stops the scroll in a social feed",
  },
  {
    id: "minimalista",
    nombre: "Minimalista elegante",
    en: "minimalist elegant aesthetic, lots of clean negative space, soft neutral or pastel tones, refined balanced composition",
  },
  {
    id: "lujo",
    nombre: "Lujo / fondo oscuro",
    en: "luxury dark mood, deep black background, warm golden accent lighting, sophisticated and exclusive feel",
  },
  {
    id: "pop",
    nombre: "Pop juvenil",
    en: "bold Gen Z pop style, playful bright colors, trendy social media aesthetic, fun energetic vibe",
  },
  {
    id: "editorial",
    nombre: "Revista de moda",
    en: "fashion editorial magazine style, artistic framing, cinematic color grading",
  },
  {
    id: "flatlay",
    nombre: "Vista desde arriba",
    en: "top-down flat lay composition, the product arranged neatly with a few complementary props on a styled surface",
  },
  {
    id: "detalle",
    nombre: "Detalle de cerca",
    en: "close-up detail shot that highlights texture, materials and quality, shallow depth of field",
  },
  {
    id: "dividida",
    nombre: "Producto + modelo (dividida)",
    en: "split-screen advertising layout: left half the product package in detail, right half a model using it",
  },
  {
    id: "ficha",
    nombre: "Ficha con beneficios",
    en: "infographic product ad sheet with headline, benefits, color options, sizes and the package in detail",
  },
];

export const MAX_ESTILOS = 3;

export function limpiarEstilos(lista?: unknown): EstiloId[] {
  const ids = Array.isArray(lista) ? lista : [];
  const validos = ESTILOS.map((e) => e.id).filter((id) => ids.includes(id));
  return (validos.length ? validos : ["publicidad"]).slice(0, MAX_ESTILOS) as EstiloId[];
}

function estiloEn(id?: EstiloId) {
  return (
    ESTILOS.find((e) => e.id === id)?.en ||
    "modern, aspirational, high-end lifestyle photography, realistic lighting and shadows, sharp focus on the product, shallow depth of field, vibrant but natural colors"
  );
}

// Datos del catálogo para la ficha publicitaria (no se inventa nada más).
export type DatosFicha = { descripcion?: string | null; colores?: string[]; talles?: string[] };

// "Del 34 al 45" si los talles son números; si no, la lista.
export function rangoTalles(talles: string[] = []) {
  const unicos = Array.from(new Set(talles.map((t) => t.trim()).filter(Boolean)));
  if (!unicos.length) return "";
  const nums = unicos.map(Number);
  if (unicos.length > 2 && nums.every((n) => !isNaN(n))) {
    return `Del ${Math.min(...nums)} al ${Math.max(...nums)}`;
  }
  return unicos.join(" · ");
}

// Arma los datos de la ficha con lo cargado en el catálogo.
export function fichaDe(p: {
  descripcion?: string | null;
  variantes?: { color?: { nombre: string } | null; talle?: { nombre: string } | null }[];
}): DatosFicha {
  const v = p.variantes || [];
  return {
    descripcion: p.descripcion,
    colores: Array.from(new Set(v.map((x) => x.color?.nombre || "").filter(Boolean))),
    talles: Array.from(new Set(v.map((x) => x.talle?.nombre || "").filter(Boolean))),
  };
}

type OpcionesFoto = {
  producto: string;
  ficha?: DatosFicha;
  escena: EscenaId;
  escenaPersonalizada?: string;
  persona: PersonaId;
  formato: FormatoId;
  extra?: string;
  estilo?: EstiloId;
} & TextoImagen;

// Publicidad en dos mitades: a la izquierda el producto (con su envase) bien
// detallado y a la derecha una modelo usándolo en el lugar elegido.
function promptDividida(opciones: OpcionesFoto, escena: string, formato: string) {
  const quien: PersonaId = opciones.persona === "ninguna" ? "mujer" : opciones.persona;
  return [
    "Create a professional split-screen social media advertising image for an online store, divided vertically into two halves on a clean light-gray backdrop.",
    FIDELIDAD,
    `Product: ${opciones.producto}.`,
    "LEFT HALF: a detailed, sharp e-commerce packshot of the product exactly as in the reference, including its package or bag with all its printed text, labels and logos fully legible, front-facing, softly lit, with a subtle shadow so every detail and color is clearly visible.",
    `RIGHT HALF: ${persona(quien, escena)} Scene: ${escena}. Natural, aspirational lifestyle photo with the product clearly visible while in use.`,
    "Both halves share consistent lighting and color palette and read as one polished ad.",
    `Compose it for ${formato}.`,
    instruccionTexto(opciones),
    opciones.extra?.trim() ? `IMPORTANT, the seller asks for this (written in Spanish), follow it closely as long as the product stays identical: ${opciones.extra.trim()}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

// Ficha publicitaria tipo infografía, como la que arma Gemini con una sola foto
// (ejemplo de Uri: Plantillas Guapa). La IA mira la foto, lee el envase, escribe
// ella misma los textos de venta y arma todo el diseño. El vendedor no escribe nada.
function promptFicha(opciones: OpcionesFoto, formato: string) {
  const f = opciones.ficha || {};
  const descripcion = (f.descripcion || "").replace(/\s+/g, " ").trim().slice(0, 500);
  const colores = Array.from(new Set((f.colores || []).filter(Boolean))).slice(0, 4);
  const talles = rangoTalles(f.talles);
  return [
    "Sos un diseñador gráfico experto en publicidad para tiendas online de Argentina. Con la foto del producto que te adjunto, creá UNA imagen publicitaria tipo ficha/infografía de venta, lista para publicar en Instagram, como la que haría una marca profesional.",
    `Producto: ${opciones.producto}.`,
    "Primero mirá bien la foto: identificá qué es el producto, para qué sirve y leé todo lo que dice el envase o la etiqueta (marca, talles, medidas, materiales, características). Usá esa información real para escribir los textos.",
    descripcion ? `Datos del vendedor: ${descripcion}.` : "",
    colores.length ? `Colores o modelos disponibles: ${colores.join(", ")}.` : "",
    talles ? `Talles: ${talles}.` : "",
    opciones.extra?.trim() ? `IMPORTANTE, el vendedor pide esto y tiene prioridad (si pide un texto, escribilo exactamente así): ${opciones.extra.trim()}` : "",
    "DISEÑO (seguí esta estructura):",
    "1) Fondo claro y limpio (crema o gris muy suave) con una superficie de madera abajo, luz de estudio suave.",
    "2) A la DERECHA, grande, ocupando casi toda la altura: el producto en su envase, idéntico a la foto (misma forma, colores, logos y textos impresos, nítido y legible). No lo cambies ni lo tapes.",
    "3) Arriba a la IZQUIERDA: el nombre del producto como título enorme en dos renglones y dos colores tomados del envase (ej.: primera palabra en un color oscuro y la marca en un color vivo), con un pequeño ícono relacionado.",
    "4) Debajo, una cinta de color con una frase corta y pegadiza en mayúsculas sobre el beneficio principal, entre signos de exclamación (ej.: ¡UN TALLE PARA CADA PIE!).",
    "5) Si el envase o los datos muestran talles o medidas, ponelos grandes debajo (ej.: DEL 34 AL 45).",
    "6) Tres beneficios en columna, cada uno con un ícono redondo de color, un título corto en mayúsculas y negrita (ej.: COMODIDAD TODO EL DÍA) y una línea de explicación corta. Basalos en lo que es el producto y en lo que dice el envase (ej.: materiales).",
    "7) Si hay más de un color o modelo, abajo a la izquierda: el texto \"ELEGÍ LA TUYA\" con una flechita y el producto suelto (sin envase) en cada color, con el nombre del color arriba de cada uno.",
    "8) Abajo a la derecha, un recuadro blanco redondeado que responda una objeción de compra: título \"¿Te parece caro?\" y 3 o 4 renglones que expliquen el valor (calidad, duración, comodidad) con tono cercano, y debajo una cinta chica \"¡Estamos para ayudarte!\" con un corazón.",
    "9) Abajo a la izquierda, una franja de color con un llamado a la acción en dos renglones, mayúsculas (ej.: ELEGÍ TU TALLE, / ELEGÍ TU CONFORT).",
    "Usá una paleta de 2 o 3 colores que combine con el envase del producto, tipografía sans-serif moderna y gruesa, buena jerarquía y mucho contraste para leer en el celular.",
    "TEXTOS: todo en español de Argentina (voseo: elegí, comprá, pedí), con ortografía y tildes perfectas; revisá cada palabra antes de escribirla. Frases cortas. No pongas precios ni descuentos, y no inventes datos técnicos, garantías ni certificaciones que no estén en la foto o en los datos del vendedor.",
    `Formato: ${formato}.`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function promptFoto(opciones: OpcionesFoto) {
  const escena = escenaEn(opciones.escena, opciones.escenaPersonalizada || "");
  const formato =
    opciones.formato === "9:16"
      ? "a vertical 9:16 story format"
      : opciones.formato === "1:1"
      ? "a square 1:1 format"
      : "a vertical 4:5 feed format";
  if (opciones.estilo === "dividida") return promptDividida(opciones, escena, formato);
  if (opciones.estilo === "ficha") return promptFicha(opciones, formato);
  return [
    "Create a professional, eye-catching social media advertising photo for an online store that makes people want to buy the product.",
    FIDELIDAD,
    `Product: ${opciones.producto}.`,
    `Scene: ${escena}.`,
    persona(opciones.persona, escena),
    `Style: ${estiloEn(opciones.estilo)}.`,
    `Compose it for ${formato}, keeping the product clearly visible and prominent.`,
    instruccionTexto(opciones),
    opciones.extra?.trim() ? `IMPORTANT, the seller asks for this (written in Spanish), follow it closely as long as the product stays identical: ${opciones.extra.trim()}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function nombreEstilo(id: EstiloId) {
  return ESTILOS.find((e) => e.id === id)?.nombre || id;
}

// Pack para carrusel: el producto real solo, en estudio, y una foto con
// modelo por cada estilo elegido.
export function promptsPackFoto(opciones: OpcionesFoto, estilos: EstiloId[] = ["publicidad"]) {
  const persona: PersonaId = opciones.persona === "ninguna" ? "mujer" : opciones.persona;
  return [
    {
      titulo: "Producto real",
      prompt: promptFoto({
        ...opciones,
        escena: "estudio",
        escenaPersonalizada: "",
        persona: "ninguna",
        estilo: estilos[0],
      }),
    },
    ...estilos.map((estilo) => ({
      titulo: estilo === "ficha" ? nombreEstilo(estilo) : `Con modelo · ${nombreEstilo(estilo)}`,
      prompt: promptFoto({ ...opciones, persona, estilo }),
      conTexto: estilo === "ficha",
    })),
  ];
}

// Arma las instrucciones según la herramienta de foto elegida. En "pack" y
// "escena" sale una foto por cada estilo de publicidad marcado.
export function promptsFotos(
  tipo: FotoTipoId,
  opciones: OpcionesFoto & { estilos?: EstiloId[] }
): { titulo: string; prompt: string; conTexto?: boolean }[] {
  const estilos = limpiarEstilos(opciones.estilos);
  const extra = opciones.extra?.trim() ? `IMPORTANT, the seller asks for this (written in Spanish), follow it closely as long as the product stays identical: ${opciones.extra.trim()}` : "";
  const textoPedido = instruccionTexto(opciones);
  if (tipo === "pack") return promptsPackFoto(opciones, estilos);
  if (tipo === "escena") {
    return estilos.map((estilo) => ({
      titulo: `En el lugar · ${nombreEstilo(estilo)}`,
      prompt: promptFoto({ ...opciones, persona: "ninguna", estilo }),
      conTexto: estilo === "ficha",
    }));
  }
  if (tipo === "catalogo") {
    return [
      {
        titulo: "Fondo blanco",
        prompt: [
          "Turn this into a clean e-commerce catalog photo.",
          FIDELIDAD,
          `Product: ${opciones.producto}.`,
          "Remove the original background completely and place the product centered on a pure white (#FFFFFF) seamless background, with a soft natural shadow under it. Even, bright studio lighting, sharp focus, true-to-life colors.",
          "Square 1:1 composition with some margin around the product.",
          textoPedido,
          extra,
        ]
          .filter(Boolean)
          .join(" "),
      },
    ];
  }
  return [
    {
      titulo: "Foto mejorada",
      prompt: [
        "Enhance this product photo for online sales while keeping the same composition, framing and background.",
        FIDELIDAD,
        `Product: ${opciones.producto}.`,
        "Improve lighting and exposure, increase sharpness and detail, correct white balance, make colors vibrant but true to life, remove dust, noise and small imperfections.",
        textoPedido,
        extra,
      ]
        .filter(Boolean)
        .join(" "),
    },
  ];
}

export function promptVideo(opciones: {
  producto: string;
  tipo: VideoTipoId;
  escena: EscenaId;
  escenaPersonalizada?: string;
  persona: PersonaId;
  extra?: string;
  accion?: AccionUgcId;
  detalle?: string;
  // Clip para "Video con modelo IA y publicidad": sin ninguna letra (los
  // textos los pone el panel encima) y con lugar libre arriba y abajo.
  paraReel?: boolean;
} & TextoImagen) {
  const escena = escenaEn(opciones.escena, opciones.escenaPersonalizada || "");
  const textoPedido = opciones.paraReel
    ? "Vertical 9:16 framing. Do not show any on-screen text, captions, subtitles, letters, numbers, stickers, graphics, added logos or watermarks: the texts are added later. Keep the person and the product in the center of the frame, leaving the top and bottom areas calm and uncluttered."
    : instruccionTexto(opciones, true);
  let base = "";
  if (opciones.tipo === "ugc") {
    const quien = opciones.persona === "hombre" ? "adult man" : "adult woman";
    const accion = ACCIONES_UGC.find((a) => a.id === opciones.accion) || ACCIONES_UGC[0];
    const detalle = (opciones.detalle || "").replace(/\s+/g, " ").trim().slice(0, 400);
    base = [
      `Authentic UGC-style vertical smartphone video for a social media ad (TikTok / Instagram Reels): a photorealistic AI-generated ${quien}, about 20 to 35 years old, clearly not a real or famous person, in ${escena}.`,
      `Action: ${accion.en}.`,
      detalle ? `The seller describes exactly what should happen (in Spanish): "${detalle}". Follow it.` : "",
      "Natural handheld camera, casual and genuine feel like a real customer filming, natural light, the product always clearly visible at its real size and used exactly the way it is used in real life.",
    ]
      .filter(Boolean)
      .join(" ");
  } else if (opciones.tipo === "giro") {
    base = `Smooth 360-degree turntable rotation of the product, which stays centered in frame. Setting: ${escena}. Slow, elegant camera, soft premium lighting, commercial product video.`;
  } else if (opciones.tipo === "colores") {
    base = `Elegant product showcase: the product slowly rotates and smoothly transitions from the color variant in the first image to the color variant in the last image. Setting: ${escena}. Premium lighting, commercial ad style.`;
  } else {
    const quien = opciones.persona === "hombre" ? "adult man" : "adult woman";
    base = `A photorealistic AI-generated ${quien} (not a real person) in ${escena} naturally shows the product to the camera and uses it, highlighting how it looks and how it is used. Smooth cinematic camera movement, modern lifestyle advertising style.`;
  }
  return [
    base,
    `Product: ${opciones.producto}.`,
    "The product must remain exactly identical to the reference image: same shape, colors, logos and details throughout the whole video.",
    textoPedido,
    opciones.extra?.trim() ? `IMPORTANT, the seller asks for this (written in Spanish), follow it closely as long as the product stays identical: ${opciones.extra.trim()}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
