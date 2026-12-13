import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { LIMITE_DIARIO, inicioDeHoy, limpiarUsuario } from "@/lib/buscar-clientes";

export const dynamic = "force-dynamic";

async function estado() {
  const [lista, hoy] = await Promise.all([
    prisma.prospecto.findMany({ orderBy: { createdAt: "desc" }, take: 300 }),
    prisma.prospecto.count({ where: { estado: "SEGUIDO", seguidoEn: { gte: inicioDeHoy() } } }),
  ]);
  return { lista, hoy, limite: LIMITE_DIARIO };
}

// Lista de personas para seguir a mano, con el contador de hoy.
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  return NextResponse.json(await estado());
}

// Agregar a la lista: { usuario, origen?, nota? }
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  const { usuario, origen, nota } = await req.json().catch(() => ({}));
  const u = limpiarUsuario(String(usuario || ""));
  if (!u) return NextResponse.json({ error: "Escribí el usuario de Instagram (por ejemplo @juanperez)." }, { status: 400 });
  const ya = await prisma.prospecto.findUnique({ where: { usuario: u } });
  if (ya) {
    return NextResponse.json(
      { error: `@${u} ya está en tu lista (${ya.estado === "SEGUIDO" ? "ya lo seguiste" : ya.estado === "DESCARTADO" ? "descartado" : "pendiente"}).` },
      { status: 400 }
    );
  }
  await prisma.prospecto.create({
    data: {
      usuario: u,
      origen: origen ? String(origen).slice(0, 120) : null,
      nota: nota ? String(nota).slice(0, 300) : null,
    },
  });
  return NextResponse.json(await estado(), { status: 201 });
}

// Cambiar estado: { id, estado: "SEGUIDO" | "DESCARTADO" | "PENDIENTE" }
export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  const { id, estado: nuevo } = await req.json().catch(() => ({}));
  if (!id || !["SEGUIDO", "DESCARTADO", "PENDIENTE"].includes(nuevo)) {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }
  if (nuevo === "SEGUIDO") {
    const hoy = await prisma.prospecto.count({ where: { estado: "SEGUIDO", seguidoEn: { gte: inicioDeHoy() } } });
    if (hoy >= LIMITE_DIARIO) {
      return NextResponse.json(
        {
          error: `Ya seguiste a ${LIMITE_DIARIO} personas hoy. Pará hasta mañana: seguir más rápido hace que Instagram te frene la cuenta.`,
        },
        { status: 400 }
      );
    }
  }
  await prisma.prospecto.update({
    where: { id },
    data: { estado: nuevo, seguidoEn: nuevo === "SEGUIDO" ? new Date() : null },
  });
  return NextResponse.json(await estado());
}

export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  await prisma.prospecto.deleteMany({ where: { id } });
  return NextResponse.json(await estado());
}
