// Reporte diario ("Listados"): seguidores ganados y perdidos, alcance, visitas
// al perfil y vistas de las publicaciones de productos hechas desde el panel.
// Se guarda una foto por día; los totales acumulados se comparan con el día
// anterior para saber cuánto cambió.

import { prisma } from "./prisma";
import { graphGet, obtenerIntegracion } from "./meta";

// Fecha de hoy en Argentina (UTC-3, sin horario de verano), "AAAA-MM-DD".
export function fechaArgentina(d = new Date()) {
  return new Date(d.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);
}

function inicioDelDia(fecha: string) {
  return new Date(`${fecha}T03:00:00.000Z`);
}

type Valor = { value?: number; total_value?: { value?: number } };

function valorDe(data: unknown): number | null {
  const fila = (data as { data?: { values?: Valor[]; total_value?: { value?: number } }[] })?.data?.[0];
  if (!fila) return null;
  if (typeof fila.total_value?.value === "number") return fila.total_value.value;
  const v = fila.values?.[fila.values.length - 1]?.value;
  return typeof v === "number" ? v : null;
}

// Vistas de una publicación de Instagram (Meta cambió el nombre de la métrica
// con los años: se prueba "views" y, si no existe, las anteriores).
async function vistasPublicacionIG(id: string, token: string) {
  for (const metric of ["views", "impressions", "reach"]) {
    try {
      const v = valorDe(await graphGet(`${id}/insights`, { metric, access_token: token }));
      if (v !== null) return v;
    } catch {
      // probar la siguiente
    }
  }
  return null;
}

async function enTandas<T, R>(items: T[], tam: number, fn: (x: T) => Promise<R>) {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += tam) {
    out.push(...(await Promise.all(items.slice(i, i + tam).map(fn))));
  }
  return out;
}

// Toma la foto de hoy y la guarda (si ya había una de hoy, la actualiza).
export async function tomarReporte() {
  const fecha = fechaArgentina();
  const desde = Math.floor(inicioDelDia(fecha).getTime() / 1000);
  const hasta = Math.floor(Date.now() / 1000);
  const errores: string[] = [];
  const datos: {
    seguidoresIG?: number | null;
    seguidoresFB?: number | null;
    nuevosIG?: number | null;
    perdidosIG?: number | null;
    alcanceIG?: number | null;
    visitasPerfilIG?: number | null;
    vistasProductos?: number | null;
    porProducto?: Record<string, number>;
  } = {};

  const [ig, fb] = await Promise.all([obtenerIntegracion("instagram"), obtenerIntegracion("facebook")]);

  if (ig?.externalId) {
    const token = ig.accessToken;
    try {
      const c = await graphGet(ig.externalId, { fields: "followers_count", access_token: token });
      datos.seguidoresIG = typeof c.followers_count === "number" ? c.followers_count : null;
    } catch (e) {
      errores.push(`Seguidores de Instagram: ${(e as Error).message}`);
    }

    const metrica = async (metric: string, extra: Record<string, string> = {}) =>
      graphGet(`${ig.externalId}/insights`, {
        metric,
        period: "day",
        metric_type: "total_value",
        since: desde,
        until: hasta,
        access_token: token,
        ...extra,
      });

    try {
      datos.alcanceIG = valorDe(await metrica("reach"));
    } catch (e) {
      errores.push(`Alcance: ${(e as Error).message}`);
    }
    try {
      datos.visitasPerfilIG = valorDe(await metrica("profile_views"));
    } catch {
      // No todas las cuentas tienen esta métrica: se deja vacía sin avisar.
    }
    try {
      const r = await metrica("follows_and_unfollows", { breakdown: "follow_type" });
      const resultados: { dimension_values?: string[]; value?: number }[] =
        r?.data?.[0]?.total_value?.breakdowns?.[0]?.results || [];
      const de = (tipo: string) => resultados.find((x) => x.dimension_values?.[0] === tipo)?.value ?? 0;
      datos.nuevosIG = de("FOLLOWER");
      datos.perdidosIG = de("NON_FOLLOWER");
    } catch {
      // Instagram solo da este dato a cuentas con 100 seguidores o más: se
      // calcula después con la diferencia de seguidores contra ayer.
    }

    // Vistas de las publicaciones de productos hechas desde el panel.
    const publicaciones = await prisma.publicacion.findMany({
      where: {
        red: "INSTAGRAM",
        estado: "PUBLICADA",
        externalId: { not: null },
        publicadaAt: { gte: new Date(Date.now() - 120 * 86400000) },
      },
      select: { externalId: true, productoId: true },
      orderBy: { publicadaAt: "desc" },
      take: 60,
    });
    if (publicaciones.length) {
      const vistas = await enTandas(publicaciones, 8, (p) => vistasPublicacionIG(p.externalId!, token));
      const porProducto: Record<string, number> = {};
      let total = 0;
      let alguna = false;
      publicaciones.forEach((p, i) => {
        const v = vistas[i];
        if (v === null) return;
        alguna = true;
        total += v;
        porProducto[p.productoId] = (porProducto[p.productoId] || 0) + v;
      });
      if (alguna) {
        datos.vistasProductos = total;
        datos.porProducto = porProducto;
      } else {
        errores.push(
          "Vistas de las publicaciones: Instagram no las devolvió. Volvé a conectar Instagram en Redes sociales y aceptá el permiso de estadísticas."
        );
      }
    }
  } else {
    errores.push("Instagram no está conectado.");
  }

  if (fb?.externalId) {
    try {
      const c = await graphGet(fb.externalId, { fields: "followers_count,fan_count", access_token: fb.accessToken });
      datos.seguidoresFB =
        typeof c.followers_count === "number" ? c.followers_count : typeof c.fan_count === "number" ? c.fan_count : null;
    } catch (e) {
      errores.push(`Seguidores de Facebook: ${(e as Error).message}`);
    }
  }

  const guardar = { ...datos, porProducto: datos.porProducto ?? undefined, errores: errores.join("\n") || null };
  return prisma.reporteDiario.upsert({
    where: { fecha },
    create: { fecha, ...guardar },
    update: guardar,
  });
}

// Si la foto de hoy no existe o tiene más de una hora, se actualiza.
export async function reporteAlDia() {
  const hoy = await prisma.reporteDiario.findUnique({ where: { fecha: fechaArgentina() } });
  if (hoy && Date.now() - hoy.updatedAt.getTime() < 3600 * 1000) return hoy;
  try {
    return await tomarReporte();
  } catch {
    return hoy;
  }
}
