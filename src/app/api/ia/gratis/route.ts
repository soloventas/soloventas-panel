import { NextRequest, NextResponse } from "next/server";
import { del, put } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { maximoPorTipo } from "@/lib/media";
import { buscarModeloGratis, generarFotoGratisCadena } from "@/lib/cloudflare-ia";
import { iasGratis } from "@/lib/claves-ia";
import {
  promptsFotos,
  limpiarEstilos,
  limpiarTexto,
  fichaDe,
  type EscenaId,
  type FormatoId,
  type FotoTipoId,
  type PersonaId,
  type TextoPosId,
} from "@/lib/estudio";

// 120 s: si Cloudflare no tiene cupo, se prueba con Pollinations.
export const maxDuration = 120;

const SELECCION = { id: true, tipo: true, estado: true, error: true, createdAt: true, mediaId: true };

async function siguienteOrden(productoId: string, tipo: "FOTO" | "VIDEO") {
  const ultimo = await prisma.mediaProducto.findFirst({
    where: { productoId, tipo },
    orderBy: { orden: "desc" },
    select: { orden: true },
  });
  return ultimo ? ultimo.orden + 1 : 0;
}

// IA gratis dentro del panel.
// - multipart (datos + ref_0..ref_3): genera fotos con FLUX.2 Klein (Cloudflare).
// - JSON { accion: "registrar", productoId, mediaId }: anota un video armado en
//   el navegador para que aparezca en "Así quedó".
// - multipart (datos { accion: "texto", productoId, mediaId } + foto): reemplaza
//   un resultado de la IA por la misma foto con el texto escrito por el panel.
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });

  if ((req.headers.get("content-type") || "").includes("application/json")) {
    const { accion, productoId, mediaId } = await req.json().catch(() => ({}));
    if (accion !== "registrar" || !productoId || !mediaId) {
      return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
    }
    const media = await prisma.mediaProducto.findFirst({
      where: { id: mediaId, productoId },
      select: { id: true, tipo: true },
    });
    if (!media) return NextResponse.json({ error: "No se encontró el archivo." }, { status: 404 });
    const trabajo = await prisma.trabajoIA.create({
      data: {
        productoId,
        tipo: media.tipo,
        modelo: "video-gratis-navegador",
        prompt: "Video armado con las fotos del producto",
        statusUrl: "",
        responseUrl: "",
        estado: "LISTO",
        mediaId: media.id,
      },
      select: SELECCION,
    });
    return NextResponse.json(trabajo, { status: 201 });
  }

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  const datos = JSON.parse(String(form.get("datos") || "{}"));

  if (datos.accion === "texto") {
    const foto = form.get("foto");
    if (!datos.productoId || !datos.mediaId || !foto || typeof foto === "string") {
      return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
    }
    const media = await prisma.mediaProducto.findFirst({
      where: { id: datos.mediaId, productoId: datos.productoId, tipo: "FOTO", origen: "IA" },
      select: { id: true, url: true },
    });
    if (!media) return NextResponse.json({ error: "No se encontró la foto." }, { status: 404 });
    const blob = await put(`productos/${datos.productoId}/fotos/ia-texto.jpg`, foto, {
      access: "public",
      addRandomSuffix: true,
      contentType: "image/jpeg",
    });
    await prisma.mediaProducto.update({
      where: { id: media.id },
      data: { url: blob.url, pathname: blob.pathname, tamano: foto.size, nombre: "IA foto con texto.jpg" },
    });
    await del(media.url).catch(() => null);
    return NextResponse.json({ id: media.id, url: blob.url });
  }

  // Collage armado en el navegador con las fotos reales: se guarda como resultado.
  if (datos.accion === "collage") {
    const foto = form.get("foto");
    if (!datos.productoId || !foto || typeof foto === "string") {
      return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
    }
    const existentes = await prisma.mediaProducto.count({
      where: { productoId: datos.productoId, tipo: "FOTO" },
    });
    if (existentes >= maximoPorTipo("FOTO")) {
      return NextResponse.json(
        { error: `No hay lugar para más fotos (máximo ${maximoPorTipo("FOTO")}). Descartá alguna en el paso 8 para seguir.` },
        { status: 400 }
      );
    }
    const blob = await put(`productos/${datos.productoId}/fotos/collage.jpg`, foto, {
      access: "public",
      addRandomSuffix: true,
      contentType: "image/jpeg",
    });
    const media = await prisma.mediaProducto.create({
      data: {
        productoId: datos.productoId,
        tipo: "FOTO",
        url: blob.url,
        pathname: blob.pathname,
        nombre:
          datos.modelo === "publicidad-feed"
            ? "Publicidad detallada (feed).jpg"
            : datos.modelo === "publicidad-historia"
            ? "Publicidad detallada (historia).jpg"
            : datos.modelo === "ficha-navegador" || datos.modelo === "gemini-detallada"
            ? "Foto detallada.jpg"
            : datos.modelo === "gemini-web"
            ? "Foto de Gemini.jpg"
            : "Collage.jpg",
        tamano: foto.size,
        orden: await siguienteOrden(datos.productoId, "FOTO"),
        origen: "IA",
        aprobado: false,
      },
    });
    const trabajo = await prisma.trabajoIA.create({
      data: {
        productoId: datos.productoId,
        tipo: "FOTO",
        modelo: ["ficha-navegador", "gemini-detallada", "gemini-web", "publicidad-feed", "publicidad-historia"].includes(
          datos.modelo
        )
          ? datos.modelo
          : "collage-navegador",
        prompt:
          datos.modelo === "publicidad-feed" || datos.modelo === "publicidad-historia"
            ? "Publicidad detallada armada en el panel con los datos del producto"
            : datos.modelo === "ficha-navegador"
            ? "Foto detallada armada en el panel"
            : datos.modelo === "gemini-detallada"
            ? "Foto detallada hecha en Gemini"
            : datos.modelo === "gemini-web"
            ? "Foto hecha en Gemini"
            : "Collage con las fotos del producto",
        statusUrl: "",
        responseUrl: "",
        estado: "LISTO",
        mediaId: media.id,
      },
      select: SELECCION,
    });
    return NextResponse.json(trabajo, { status: 201 });
  }

  if (!(await iasGratis()).fotos) {
    return NextResponse.json(
      { error: "Falta conectar una IA gratis para fotos (Cloudflare o Pollinations) en Edición · paso 1 · Conectar IAs." },
      { status: 400 }
    );
  }

  const body = datos as {
    productoId?: string;
    modeloId?: string;
    fotoTipo?: FotoTipoId;
    escena?: EscenaId;
    escenaPersonalizada?: string;
    persona?: PersonaId;
    formato?: FormatoId;
    extra?: string;
    texto?: string;
    textoPos?: TextoPosId;
    estilos?: string[];
    // "Más como esta": nuevas versiones a partir de un resultado anterior.
    variarDe?: string;
  };
  const { productoId } = body;
  if (!productoId) return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });

  const referencias: Blob[] = [];
  for (let i = 0; i < 4; i++) {
    const f = form.get(`ref_${i}`);
    if (f && typeof f !== "string") referencias.push(f);
  }
  if (referencias.length === 0) {
    return NextResponse.json({ error: "Elegí al menos una foto de base." }, { status: 400 });
  }

  const producto = await prisma.producto.findUnique({
    where: { id: productoId },
    select: {
      id: true,
      nombre: true,
      descripcion: true,
      variantes: { select: { color: { select: { nombre: true } }, talle: { select: { nombre: true } } } },
    },
  });
  if (!producto) return NextResponse.json({ error: "Producto no encontrado." }, { status: 404 });

  // Variaciones de un resultado: mismo pedido, otra composición. El resultado
  // viene como primera referencia y las fotos reales del producto después.
  let base: { prompt: string } | null = null;
  if (body.variarDe) {
    base = await prisma.trabajoIA.findFirst({
      where: { id: body.variarDe, productoId, tipo: "FOTO" },
      select: { prompt: true },
    });
    if (!base) return NextResponse.json({ error: "No se encontró esa versión." }, { status: 404 });
  }

  const fotoTipo: FotoTipoId =
    body.fotoTipo === "escena" || body.fotoTipo === "catalogo" || body.fotoTipo === "mejorar"
      ? body.fotoTipo
      : "pack";
  const formato: FormatoId = body.formato === "1:1" || body.formato === "9:16" ? body.formato : "4:5";
  const prompts = base
    ? [1, 2].map(() => ({
        titulo: "Más como esta",
        prompt: `Create a fresh alternative version of the first reference image: keep the same advertising style, mood and color palette, but change the composition, camera angle, pose and layout so it looks like a new option. The product must stay identical to the real product photos. ${base!.prompt}`,
      }))
    : promptsFotos(fotoTipo, {
    producto: producto.nombre,
    ficha: fichaDe(producto),
    escena: body.escena || "estudio",
    escenaPersonalizada: body.escenaPersonalizada,
    persona: body.persona || "ninguna",
    formato,
    extra: body.extra,
    texto: limpiarTexto(body.texto),
    textoPos: body.textoPos === "abajo" ? "abajo" : "arriba",
    estilos: limpiarEstilos(body.estilos),
  });

  const existentes = await prisma.mediaProducto.count({ where: { productoId, tipo: "FOTO" } });
  if (existentes + prompts.length > maximoPorTipo("FOTO")) {
    return NextResponse.json(
      { error: "No hay lugar para más fotos (máximo 20). Descartá alguna en el paso 8 para generar más." },
      { status: 400 }
    );
  }

  const modelo = buscarModeloGratis(body.modeloId);
  const trabajos = [];
  // IA de respaldo que se usó (si Cloudflare no tenía cupo), para informar.
  const respaldos = new Set<string>();
  for (const p of prompts) {
    try {
      const { datos, contentType, proveedor } = await generarFotoGratisCadena(modelo, p.prompt, referencias, formato);
      if (proveedor !== "Cloudflare") respaldos.add(proveedor);
      const extension = contentType === "image/png" ? "png" : "jpg";
      const blob = await put(`productos/${productoId}/fotos/ia-gratis.${extension}`, datos, {
        access: "public",
        addRandomSuffix: true,
        contentType,
      });
      const media = await prisma.mediaProducto.create({
        data: {
          productoId,
          tipo: "FOTO",
          url: blob.url,
          pathname: blob.pathname,
          nombre: `IA foto.${extension}`,
          tamano: datos.byteLength,
          orden: await siguienteOrden(productoId, "FOTO"),
          origen: "IA",
          aprobado: false,
        },
      });
      trabajos.push(
        await prisma.trabajoIA.create({
          data: {
            productoId,
            tipo: "FOTO",
            modelo: proveedor === "Cloudflare" ? modelo.modelo : `${proveedor.toLowerCase()}/flux.2-klein-4b`,
            // En las variaciones guardamos el pedido original para poder seguir variando.
            prompt: base ? base.prompt : p.prompt,
            statusUrl: "",
            responseUrl: "",
            estado: "LISTO",
            mediaId: media.id,
          },
          select: SELECCION,
        })
      );
    } catch (e) {
      // Si ya salió alguna, la devolvemos igual y avisamos del resto.
      const mensaje = e instanceof Error ? e.message : "La IA gratis no pudo generar la foto.";
      if (trabajos.length === 0) return NextResponse.json({ error: mensaje }, { status: 400 });
      return NextResponse.json({ trabajos, aviso: mensaje }, { status: 201 });
    }
  }
  if (respaldos.size) {
    return NextResponse.json(
      {
        trabajos,
        // Informativo (no es un error): "aviso" corta el armado en el navegador.
        respaldo: `Cloudflare no tenía cupo gratis, así que ${trabajos.length === 1 ? "la foto la hizo" : "las fotos las hizo"} ${Array.from(respaldos).join(" y ")}.`,
      },
      { status: 201 }
    );
  }
  return NextResponse.json({ trabajos }, { status: 201 });
}
