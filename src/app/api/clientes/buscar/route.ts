import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { buscarHashtag, explicarErrorMeta, verCompetidor } from "@/lib/buscar-clientes";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// GET ?hashtag=cafetera   → publicaciones destacadas y recientes del hashtag.
// GET ?competidor=usuario → datos públicos y publicaciones de la competencia.
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });

  const hashtag = req.nextUrl.searchParams.get("hashtag");
  const competidor = req.nextUrl.searchParams.get("competidor");
  try {
    if (hashtag) return NextResponse.json(await buscarHashtag(hashtag));
    if (competidor) return NextResponse.json(await verCompetidor(competidor));
    return NextResponse.json({ error: "Escribí qué buscar." }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: explicarErrorMeta(e) }, { status: 400 });
  }
}
