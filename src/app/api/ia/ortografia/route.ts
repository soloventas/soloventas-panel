import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { esIgnorada } from "@/lib/ortografia";

export const maxDuration = 30;

// Revisa la ortografía de los textos del aviso con LanguageTool (servicio
// gratis, sin clave; límite de unas 20 revisiones por minuto, de sobra para el
// panel). Solo se mandan los textos del aviso, nada del usuario ni del cliente.
const API = "https://api.languagetool.org/v2/check";

type Texto = { campo: string; texto: string };
type Match = {
  message?: string;
  shortMessage?: string;
  offset: number;
  length: number;
  replacements?: { value?: string }[];
  rule?: { issueType?: string; category?: { id?: string } };
};

// LanguageTool no revisa bien las palabras TODO MAYÚSCULAS: se mandan con la
// primera en mayúscula (mismo largo, así las posiciones no cambian).
function paraRevisar(t: string) {
  return t.replace(/[A-Za-zÁÉÍÓÚÑÜáéíóúñü]{4,}/g, (p) => (p === p.toUpperCase() ? p.charAt(0) + p.slice(1).toLowerCase() : p));
}

function comoOriginal(original: string, sugerencia: string) {
  if (original.length > 1 && original === original.toUpperCase()) return sugerencia.toUpperCase();
  return sugerencia;
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });

  const { textos, ignorar } = (await req.json().catch(() => ({}))) as { textos?: Texto[]; ignorar?: string[] };
  const lista = (Array.isArray(textos) ? textos : [])
    .filter((t) => typeof t?.texto === "string" && t.texto.trim())
    .slice(0, 30)
    .map((t) => ({ campo: String(t.campo || "").slice(0, 60), texto: t.texto.slice(0, 400) }));
  if (!lista.length) return NextResponse.json({ faltas: [] });
  // Marcas y nombres propios del producto: no son faltas aunque el diccionario no
  // los conozca (sin importar mayúsculas, tildes ni signos).
  const ign = (Array.isArray(ignorar) ? ignorar : []).map((p) => String(p));

  // Todos los textos en un solo pedido, separados por renglones en blanco.
  let texto = "";
  const tramos: { campo: string; desde: number; hasta: number; original: string }[] = [];
  for (const t of lista) {
    const desde = texto.length;
    texto += paraRevisar(t.texto) + "\n\n";
    tramos.push({ campo: t.campo, desde, hasta: desde + t.texto.length, original: t.texto });
  }

  let matches: Match[] = [];
  try {
    const r = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ text: texto, language: "es", level: "default" }).toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) return NextResponse.json({ error: "El revisor de ortografía no respondió." }, { status: 502 });
    const data = await r.json();
    matches = Array.isArray(data?.matches) ? data.matches : [];
  } catch {
    return NextResponse.json({ error: "El revisor de ortografía no respondió." }, { status: 502 });
  }

  const faltas = matches
    .filter((m) => {
      const tipo = m.rule?.issueType || "";
      const cat = m.rule?.category?.id || "";
      // Solo faltas de ortografía y gramática (no estilo, espacios ni puntuación).
      return tipo === "misspelling" || tipo === "grammar" || cat === "TYPOS" || cat === "GRAMMAR";
    })
    .map((m) => {
      const tramo = tramos.find((t) => m.offset >= t.desde && m.offset < t.hasta);
      if (!tramo) return null;
      const error = tramo.original.slice(m.offset - tramo.desde, m.offset - tramo.desde + m.length);
      if (!error.trim() || esIgnorada(error, ign)) return null;
      const sug = m.replacements?.[0]?.value || "";
      return {
        campo: tramo.campo,
        error,
        sugerencia: sug ? comoOriginal(error, sug) : "",
        mensaje: (m.shortMessage || m.message || "").slice(0, 160),
      };
    })
    .filter(Boolean);

  return NextResponse.json({ faltas });
}
