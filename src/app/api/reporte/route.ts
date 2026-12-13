import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { tomarReporte } from "@/lib/reporte";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET: lo llama Vercel todas las noches (vercel.json → crons) para guardar el
// reporte del día aunque nadie abra el panel. Vercel manda
// "Authorization: Bearer <CRON_SECRET>".
export async function GET(req: NextRequest) {
  const secreto = process.env.CRON_SECRET;
  const autorizado = secreto && req.headers.get("authorization") === `Bearer ${secreto}`;
  if (!autorizado && !(await getSession())) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }
  const r = await tomarReporte();
  return NextResponse.json({ ok: true, fecha: r.fecha });
}

// POST: botón "Actualizar ahora" de Listados.
export async function POST() {
  if (!(await getSession())) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  try {
    const r = await tomarReporte();
    return NextResponse.json({ ok: true, fecha: r.fecha, errores: r.errores });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se pudo actualizar." }, { status: 500 });
  }
}
