import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import {
  CLAVE_CF,
  CLAVE_FAL,
  CLAVE_GEMINI,
  CLAVE_GROQ,
  CLAVE_POLLINATIONS,
  cuentaCFValida,
} from "@/lib/claves-ia";

// Conectar las IAs una sola vez desde el panel: Cloudflare (gratis, obligatoria),
// las gratis de respaldo (Groq, Gemini, Pollinations) y fal.ai (paga, opcional).
// Las claves nunca se devuelven al navegador.

// Cada prueba devuelve el mensaje de error, o "" si la clave anda.
async function probarListado(url: string, headers: Record<string, string>, nombre: string) {
  const r = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (r.ok) return "";
  if (r.status === 401 || r.status === 403 || r.status === 400) {
    return `${nombre} no aceptó la clave. Copiala de nuevo y pegala completa.`;
  }
  return `${nombre} respondió con un error (${r.status}). Probá de nuevo en un rato.`;
}

const RESPALDOS: Record<string, { clave: string; nombre: string; probar: (k: string) => Promise<string> }> = {
  groq: {
    clave: CLAVE_GROQ,
    nombre: "Groq",
    probar: (k) => probarListado("https://api.groq.com/openai/v1/models", { Authorization: `Bearer ${k}` }, "Groq"),
  },
  gemini: {
    clave: CLAVE_GEMINI,
    nombre: "Gemini",
    probar: (k) =>
      probarListado("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { "x-goog-api-key": k }, "Gemini"),
  },
  pollinations: {
    clave: CLAVE_POLLINATIONS,
    nombre: "Pollinations",
    // La lista de modelos es pública: solo se revisa que sea la clave secreta (sk_).
    probar: async (k) =>
      k.startsWith("sk_") ? "" : "Usá la clave secreta de Pollinations (empieza con sk_), no la pk_.",
  },
};
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });

  const { proveedor, cuenta, token } = await req.json().catch(() => ({}));

  // IA gratis de respaldo: se prueba la clave antes de guardarla.
  const respaldo = RESPALDOS[String(proveedor)];
  if (respaldo) {
    const clave = String(token || "").trim();
    if (clave.length < 20) {
      return NextResponse.json({ error: `Pegá la clave completa de ${respaldo.nombre}.` }, { status: 400 });
    }
    const error = await respaldo.probar(clave).catch(() => `No se pudo hablar con ${respaldo.nombre}. Probá de nuevo.`);
    if (error) return NextResponse.json({ error }, { status: 400 });
    await prisma.integracionRed.upsert({
      where: { clave: respaldo.clave },
      create: { clave: respaldo.clave, nombre: respaldo.nombre, accessToken: clave },
      update: { accessToken: clave },
    });
    return NextResponse.json({ ok: true });
  }

  if (proveedor === "fal") {
    const clave = String(token || "").trim();
    if (clave.length < 20) {
      return NextResponse.json({ error: "Pegá la clave completa de fal.ai." }, { status: 400 });
    }
    await prisma.integracionRed.upsert({
      where: { clave: CLAVE_FAL },
      create: { clave: CLAVE_FAL, nombre: "fal.ai", accessToken: clave },
      update: { accessToken: clave },
    });
    return NextResponse.json({ ok: true });
  }

  const c = String(cuenta || "").trim();
  const t = String(token || "").trim();
  if (!cuentaCFValida(c)) {
    return NextResponse.json(
      {
        error:
          "El Account ID tiene que ser un código de 32 letras y números (sin \"cfk_\"). Lo ves en la dirección de Cloudflare: dash.cloudflare.com/ESE-CÓDIGO/home",
      },
      { status: 400 }
    );
  }
  if (t.length < 20) {
    return NextResponse.json({ error: "Pegá el token completo de Cloudflare." }, { status: 400 });
  }

  // Prueba: pedimos la lista de modelos de Workers AI con esa cuenta y token.
  const r = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${c}/ai/models/search?per_page=1`,
    { headers: { Authorization: `Bearer ${t}` }, cache: "no-store" }
  ).catch(() => null);
  if (!r || !r.ok) {
    const data = r ? await r.json().catch(() => null) : null;
    const msg: string = data?.errors?.[0]?.message || "";
    return NextResponse.json(
      {
        error:
          r && (r.status === 401 || r.status === 403)
            ? "Cloudflare no aceptó el token. Creá uno con la plantilla \"Workers AI\" y pegalo de nuevo."
            : `Cloudflare no reconoció la cuenta${msg ? ` (${msg})` : ""}. Revisá el Account ID.`,
      },
      { status: 400 }
    );
  }

  await prisma.integracionRed.upsert({
    where: { clave: CLAVE_CF },
    create: { clave: CLAVE_CF, nombre: "Cloudflare Workers AI", externalId: c, accessToken: t },
    update: { externalId: c, accessToken: t },
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  const proveedor = req.nextUrl.searchParams.get("proveedor") || "";
  const clave = RESPALDOS[proveedor]?.clave || (proveedor === "fal" ? CLAVE_FAL : CLAVE_CF);
  await prisma.integracionRed.deleteMany({ where: { clave } });
  return NextResponse.json({ ok: true });
}
