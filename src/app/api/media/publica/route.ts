import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

// Sirve una foto aprobada de un producto desde el dominio del panel.
// TikTok solo descarga fotos de un dominio verificado por la app, y las fotos
// están guardadas en Vercel Blob; esta ruta hace de puente.
// Solo entrega fotos que estén cargadas y aprobadas en el panel.
// Con ?tipo=video (solo con sesión iniciada) entrega un video del producto,
// para armar el Reel en el navegador si el video no se puede bajar directo.
export async function GET(req: NextRequest) {
  const u = req.nextUrl.searchParams.get("u");
  if (!u) return NextResponse.json({ error: "Falta la foto." }, { status: 400 });
  const esVideo = req.nextUrl.searchParams.get("tipo") === "video";
  if (esVideo && !(await getSession())) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  const media = await prisma.mediaProducto.findFirst({
    where: esVideo ? { url: u, tipo: "VIDEO" } : { url: u, tipo: "FOTO", aprobado: true },
    select: { url: true },
  });
  if (!media) return NextResponse.json({ error: "No encontrada." }, { status: 404 });

  const archivo = await fetch(media.url, { cache: "no-store" });
  if (!archivo.ok || !archivo.body) {
    return NextResponse.json({ error: "No se pudo leer el archivo." }, { status: 502 });
  }
  return new NextResponse(archivo.body, {
    headers: {
      "Content-Type": archivo.headers.get("content-type") || (esVideo ? "video/mp4" : "image/jpeg"),
      "Cache-Control": esVideo ? "private, max-age=600" : "public, max-age=3600",
    },
  });
}
