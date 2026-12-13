import { NextRequest, NextResponse } from "next/server";
import { list, put } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { ejecutarFal, falConfigurado } from "@/lib/fal";
import { COSTO_ESCALADO, COSTO_RECORTE, LADO_ESCALADO } from "@/lib/foto-pro";

export const maxDuration = 120;

// Edición profesional de una foto del producto con IA (ver lib/foto-pro.ts):
// recorte con Bria RMBG 2.0 y, si la foto es chica, escalado con Recraft Crisp.
// El resultado se guarda en Vercel Blob con un nombre fijo por foto: si ya
// existe se devuelve sin volver a pagar.
const RECORTE = "fal-ai/bria/background/remove";
const ESCALADO = "fal-ai/recraft/upscale/crisp";

async function guardada(prefijo: string) {
  const { blobs } = await list({ prefix: `${prefijo}-`, limit: 10 });
  const recorte = blobs.find((b) => b.pathname.endsWith("-recorte.png"))?.url || null;
  const nitida = blobs.find((b) => b.pathname.endsWith("-nitida.png"))?.url || null;
  // Copia transparente que subió el usuario (foto ya sin fondo, con sufijo al azar).
  const sinFondo = blobs.find((b) => b.pathname.includes("-sinfondo"))?.url || null;
  return { recorte, nitida, sinFondo };
}

async function bajar(url: string) {
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error("No se pudo bajar la foto editada por la IA.");
  return r.arrayBuffer();
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });

  const { productoId, mediaId, lado, consulta } = (await req.json().catch(() => ({}))) as {
    productoId?: string;
    mediaId?: string;
    lado?: number;
    // true = solo decir cuánto costaría (no llama a la IA ni cobra nada).
    consulta?: boolean;
  };
  if (!productoId || !mediaId) return NextResponse.json({ error: "Falta la foto." }, { status: 400 });
  const media = await prisma.mediaProducto.findFirst({
    where: { id: mediaId, productoId, tipo: "FOTO" },
    select: { id: true, url: true },
  });
  if (!media) return NextResponse.json({ error: "No encontré la foto." }, { status: 404 });

  const prefijo = `productos/${productoId}/foto-pro/${media.id}`;
  const conEscalado = typeof lado === "number" && lado > 0 && lado < LADO_ESCALADO;

  const antes = await guardada(prefijo).catch(() => ({ recorte: null, nitida: null, sinFondo: null }));
  if (consulta) {
    const costo = antes.sinFondo
      ? 0
      : (antes.recorte ? 0 : COSTO_RECORTE) + (conEscalado && !antes.nitida ? COSTO_ESCALADO : 0);
    return NextResponse.json({ costo, sinFondo: Boolean(antes.sinFondo) });
  }
  // Foto que el usuario ya subió sin fondo: se usa tal cual, gratis, sin IA.
  if (antes.sinFondo) {
    return NextResponse.json({ recorte: antes.sinFondo, nitida: null, sinFondo: true, cobrado: 0 });
  }
  // Ya hecha antes: gratis.
  if (antes.recorte && (antes.nitida || !conEscalado)) {
    return NextResponse.json({ recorte: antes.recorte, nitida: antes.nitida, cobrado: 0 });
  }

  if (!(await falConfigurado())) {
    return NextResponse.json(
      { error: "Para la edición profesional con IA conectá fal.ai en Edición · paso 1 · Conectar IAs." },
      { status: 400 }
    );
  }

  // La foto va a fal.ai dentro del pedido (no hace falta que sea pública).
  let imagen: string;
  try {
    const r = await fetch(media.url, { cache: "no-store", signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error();
    const buf = Buffer.from(await r.arrayBuffer());
    imagen = `data:${r.headers.get("content-type") || "image/jpeg"};base64,${buf.toString("base64")}`;
  } catch {
    return NextResponse.json({ error: "No se pudo leer la foto del producto." }, { status: 502 });
  }

  try {
    // Recorte y escalado en paralelo, sobre la foto original.
    const [urlRecorte, urlNitida] = await Promise.all([
      antes.recorte ? Promise.resolve(null) : ejecutarFal(RECORTE, { image_url: imagen }),
      conEscalado && !antes.nitida ? ejecutarFal(ESCALADO, { image_url: imagen }) : Promise.resolve(null),
    ]);
    let cobrado = 0;
    let recorte = antes.recorte;
    let nitida = antes.nitida;
    if (urlRecorte) {
      cobrado += COSTO_RECORTE;
      const b = await put(`${prefijo}-recorte.png`, await bajar(urlRecorte), {
        access: "public",
        addRandomSuffix: false,
        contentType: "image/png",
      });
      recorte = b.url;
    }
    if (urlNitida) {
      cobrado += COSTO_ESCALADO;
      const b = await put(`${prefijo}-nitida.png`, await bajar(urlNitida), {
        access: "public",
        addRandomSuffix: false,
        contentType: "image/png",
      });
      nitida = b.url;
    }
    return NextResponse.json({ recorte, nitida, cobrado });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "La IA no pudo editar la foto." },
      { status: 502 }
    );
  }
}
