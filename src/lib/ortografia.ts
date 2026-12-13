// Revisión de ortografía de los textos del aviso, antes de dibujarlo.
// - En el servidor: LanguageTool (servicio gratis, sin clave) revisa faltas y
//   concordancia en español.
// - Acá mismo: una regla propia para "15 NIVEL" -> "15 NIVELES" (número + sustantivo
//   en singular), que funciona aunque LanguageTool no responda.
// Son sugerencias con la corrección propuesta: se muestran, pero no impiden
// guardar. El usuario puede ignorarlas y dejar el texto como quiera.

export type TextoARevisar = { campo: string; texto: string };
export type Falta = { campo: string; error: string; sugerencia: string; mensaje: string };

// Palabras después de un número que no llevan plural (unidades, preposiciones...).
const NO_PLURAL = new Set(
  [
    "para", "sobre", "entre", "desde", "hasta", "cada", "como", "contra", "según", "segun", "durante", "mediante",
    "tras", "más", "mas", "menos", "watt", "volt", "bar", "rpm", "pack", "en", "por", "con", "sin", "del",
  ].map((p) => p.toLowerCase())
);

// Palabras sueltas de un texto, en minúscula y sin tildes ("EVU BARISTA®" ->
// ["evu", "barista"]). Sirve para comparar sin importar mayúsculas, tildes ni signos.
export function palabras(t: string) {
  return t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9ñ]+/)
    .filter(Boolean);
}

// ¿La falta es una marca o una palabra del nombre del producto? Entonces no se
// marca nunca, aparezca donde aparezca y esté escrita como esté.
export function esIgnorada(error: string, ignorar: string[]) {
  const ign = new Set(ignorar.flatMap(palabras));
  const ps = palabras(error);
  return ps.length > 0 && ps.some((p) => ign.has(p));
}

function plural(p: string) {
  const mayus = p === p.toUpperCase();
  const l = p.toLowerCase();
  let r: string;
  if (/z$/.test(l)) r = l.slice(0, -1) + "ces";
  else if (/[aeiouáéó]$/.test(l)) r = l + "s";
  else if (/[íú]$/.test(l)) r = l + "es";
  else if (/ón$/.test(l)) r = l.slice(0, -2) + "ones";
  else if (/én$/.test(l)) r = l.slice(0, -2) + "enes";
  else if (/án$/.test(l)) r = l.slice(0, -2) + "anes";
  else r = l + "es";
  return mayus ? r.toUpperCase() : r;
}

// Regla propia: "15 nivel", "3 velocidad", "2 modo" -> plural.
export function faltasDeNumero(textos: TextoARevisar[], ignorar: string[] = []): Falta[] {
  const ign = new Set(ignorar.flatMap(palabras));
  const faltas: Falta[] = [];
  // Palabra completa (con tildes): no se usa \b porque no reconoce letras acentuadas.
  const re = /(^|[^\d.,])(\d+)\s+([A-Za-zÁÉÍÓÚÑÜáéíóúñü]{3,})(?![A-Za-zÁÉÍÓÚÑÜáéíóúñü])/g;
  for (const t of textos) {
    let m: RegExpExecArray | null;
    re.lastIndex = 0;
    while ((m = re.exec(t.texto))) {
      const n = Number(m[2]);
      const palabra = m[3];
      const l = palabra.toLowerCase();
      if (n < 2 || /s$/i.test(palabra) || NO_PLURAL.has(l) || palabras(palabra).some((p) => ign.has(p))) continue;
      faltas.push({
        campo: t.campo,
        error: `${m[2]} ${palabra}`,
        sugerencia: `${m[2]} ${plural(palabra)}`,
        mensaje: "Después de un número mayor que 1 va el plural.",
      });
    }
  }
  return faltas;
}

// Llama al panel (que consulta LanguageTool) y suma la regla propia.
// Si el servicio no responde, devuelve ok=false (se avisa que no se pudo revisar).
export async function revisarOrtografia(
  textos: TextoARevisar[],
  ignorar: string[] = []
): Promise<{ faltas: Falta[]; ok: boolean }> {
  const utiles = textos.filter((t) => t.texto.trim());
  const propias = faltasDeNumero(utiles, ignorar);
  let externas: Falta[] = [];
  let ok = true;
  try {
    const r = await fetch("/api/ia/ortografia", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ textos: utiles, ignorar }),
    });
    const data = await r.json().catch(() => null);
    if (!r.ok || !Array.isArray(data?.faltas)) ok = false;
    else externas = data.faltas;
  } catch {
    ok = false;
  }
  // Sin repetir la misma falta (la regla propia y LanguageTool pueden coincidir)
  // y nunca la marca ni las palabras del nombre del producto (se filtra también
  // acá, por si el servidor no lo hizo).
  const vistas = new Set<string>();
  const faltas = [...externas, ...propias].filter((f) => {
    if (esIgnorada(f.error, ignorar)) return false;
    const k = `${f.campo}|${f.error.toLowerCase()}`;
    if (vistas.has(k)) return false;
    vistas.add(k);
    return true;
  });
  return { faltas, ok };
}

export function textoDeFalta(f: Falta) {
  const sug = f.sugerencia ? ` → ¿“${f.sugerencia}”?` : "";
  return `Ortografía (${f.campo}): “${f.error}”${sug} ${f.mensaje}`.trim();
}
