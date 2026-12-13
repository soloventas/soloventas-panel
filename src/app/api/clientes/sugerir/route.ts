import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { escribirGratis } from "@/lib/texto-gratis";
import { limpiarHashtag } from "@/lib/buscar-clientes";

export const maxDuration = 60;

// La IA gratis (Cloudflare → Groq → Gemini) sugiere hashtags que usa la gente
// que compra ese producto en Argentina.
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  const { texto } = await req.json().catch(() => ({}));
  const producto = String(texto || "").trim().slice(0, 200);
  if (!producto) return NextResponse.json({ error: "Escribí qué vendés, por ejemplo: cafetera espresso." }, { status: 400 });

  const pedido = `Vendo este producto en Argentina por Instagram: "${producto}".
Dame 12 hashtags de Instagram que usan o siguen las personas interesadas en COMPRAR este producto (compradores, fanáticos del tema, gente que pide recomendaciones), no hashtags de vendedores ni genéricos como #love o #instagood.
Mezclá hashtags en español y algunos en inglés muy usados. Sin espacios ni tildes.
Respondé SOLO con los hashtags separados por comas, sin numerar y sin explicación.`;

  try {
    const { respuesta, proveedor } = await escribirGratis(pedido);
    const vistos = new Set<string>();
    const hashtags = respuesta
      .split(/[,\n]+/)
      .map((h) => limpiarHashtag(h.replace(/^[\s\d.\-*)]+/, "")))
      .filter((h) => h.length >= 3 && h.length <= 40 && !vistos.has(h) && Boolean(vistos.add(h)))
      .slice(0, 12);
    if (!hashtags.length) return NextResponse.json({ error: "La IA no devolvió hashtags. Probá de nuevo." }, { status: 502 });
    return NextResponse.json({ hashtags, proveedor });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "La IA gratis no pudo responder." }, { status: 502 });
  }
}
