import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { fechaArgentina, reporteAlDia } from "@/lib/reporte";
import Actualizar from "./actualizar";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DIAS = 30;

type Fila = {
  fecha: string;
  seguidoresIG: number | null;
  seguidoresFB: number | null;
  ganados: number | null;
  perdidos: number | null;
  estimado: boolean; // ganados/perdidos calculados con la diferencia de seguidores
  neto: number | null;
  vistas: number | null;
  alcance: number | null;
  visitasPerfil: number | null;
  seguiste: number;
};

const n = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("es-AR"));
const signo = (v: number | null) => (v === null ? "—" : v > 0 ? `+${n(v)}` : n(v));

function nombreDia(fecha: string) {
  const d = new Date(`${fecha}T12:00:00Z`);
  return d.toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

function Tarjeta({ titulo, valor, detalle, color }: { titulo: string; valor: string; detalle?: string; color?: string }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <p className="text-xs text-gray-500">{titulo}</p>
      <p className={`text-2xl font-semibold ${color || "text-navy"}`}>{valor}</p>
      {detalle && <p className="text-[11px] text-gray-500 mt-0.5">{detalle}</p>}
    </div>
  );
}

export default async function ListadosPage() {
  const hoyReporte = await reporteAlDia();
  const hoy = fechaArgentina();
  const desde = fechaArgentina(new Date(Date.now() - DIAS * 86400000));

  const [reportes, seguidos, instagram] = await Promise.all([
    prisma.reporteDiario.findMany({ where: { fecha: { gte: desde } }, orderBy: { fecha: "asc" } }),
    prisma.prospecto.findMany({
      where: { estado: "SEGUIDO", seguidoEn: { gte: new Date(Date.now() - (DIAS + 1) * 86400000) } },
      select: { seguidoEn: true },
    }),
    prisma.integracionRed.findUnique({ where: { clave: "instagram" }, select: { nombre: true } }),
  ]);

  const seguistePorDia: Record<string, number> = {};
  seguidos.forEach((p) => {
    if (!p.seguidoEn) return;
    const f = fechaArgentina(p.seguidoEn);
    seguistePorDia[f] = (seguistePorDia[f] || 0) + 1;
  });

  const filas: Fila[] = reportes.map((r, i) => {
    const prev = i > 0 ? reportes[i - 1] : null;
    const neto =
      r.seguidoresIG !== null && prev?.seguidoresIG !== null && prev?.seguidoresIG !== undefined
        ? r.seguidoresIG - prev.seguidoresIG
        : null;
    const exacto = r.nuevosIG !== null || r.perdidosIG !== null;
    const vistas =
      r.vistasProductos !== null && prev?.vistasProductos !== null && prev?.vistasProductos !== undefined
        ? Math.max(0, r.vistasProductos - prev.vistasProductos)
        : null;
    return {
      fecha: r.fecha,
      seguidoresIG: r.seguidoresIG,
      seguidoresFB: r.seguidoresFB,
      ganados: exacto ? r.nuevosIG : neto !== null ? Math.max(0, neto) : null,
      perdidos: exacto ? r.perdidosIG : neto !== null ? Math.max(0, -neto) : null,
      estimado: !exacto,
      neto,
      vistas,
      alcance: r.alcanceIG,
      visitasPerfil: r.visitasPerfilIG,
      seguiste: seguistePorDia[r.fecha] || 0,
    };
  });
  const filaHoy = filas.find((f) => f.fecha === hoy) || null;

  // Vistas por producto: hoy (contra ayer) y en total.
  const actual = (hoyReporte?.porProducto || {}) as Record<string, number>;
  const anterior = (reportes.filter((r) => r.fecha < hoy).pop()?.porProducto || null) as Record<string, number> | null;
  const ids = Object.keys(actual);
  const [productos, publicaciones] = ids.length
    ? await Promise.all([
        prisma.producto.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true, codigo: true } }),
        prisma.publicacion.findMany({
          where: { productoId: { in: ids }, red: "INSTAGRAM", estado: "PUBLICADA", permalink: { not: null } },
          orderBy: { publicadaAt: "desc" },
          select: { productoId: true, permalink: true },
        }),
      ])
    : [[], []];
  const ranking = ids
    .map((id) => ({
      id,
      nombre: productos.find((p) => p.id === id)?.nombre || "Producto borrado",
      codigo: productos.find((p) => p.id === id)?.codigo || "",
      link: publicaciones.find((p) => p.productoId === id)?.permalink || null,
      total: actual[id],
      hoy: anterior ? Math.max(0, actual[id] - (anterior[id] || 0)) : null,
    }))
    .sort((a, b) => (b.hoy ?? 0) - (a.hoy ?? 0) || b.total - a.total);

  return (
    <div className="max-w-5xl flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-navy mb-1">Listados</h1>
          <p className="text-sm text-gray-500">
            Reporte de cada día{instagram?.nombre ? ` de ${instagram.nombre}` : ""}: seguidores que se
            sumaron o se fueron y cuánta gente miró tus productos. Se guarda solo todas las noches
            (23:47) y cada vez que entrás acá.
          </p>
          {hoyReporte && (
            <p className="text-[11px] text-gray-400 mt-1">
              Última actualización:{" "}
              {hoyReporte.updatedAt.toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })}
            </p>
          )}
        </div>
        <Actualizar />
      </div>

      {!instagram && (
        <div className="rounded-md bg-amber-50 border border-amber-300 text-amber-900 text-sm px-4 py-3">
          Conectá tu Instagram profesional en{" "}
          <Link href="/dashboard/redes" className="underline font-semibold">
            Redes sociales
          </Link>{" "}
          para ver el reporte.
        </div>
      )}
      {hoyReporte?.errores && (
        <div className="rounded-md bg-amber-50 border border-amber-300 text-amber-900 text-xs px-4 py-3 whitespace-pre-line">
          <b>Algunos datos no se pudieron traer:</b>
          {"\n"}
          {hoyReporte.errores}
          {"\n"}Si dice algo de permisos, volvé a conectar Instagram en Redes sociales y aceptá todos los
          permisos (se agregó el de estadísticas).
        </div>
      )}

      {/* Hoy */}
      <div>
        <p className="text-sm font-semibold text-navy mb-2">Hoy</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Tarjeta
            titulo="Seguidores en Instagram"
            valor={n(filaHoy?.seguidoresIG ?? hoyReporte?.seguidoresIG)}
            detalle={filaHoy?.neto !== null && filaHoy?.neto !== undefined ? `${signo(filaHoy.neto)} desde ayer` : "Mañana ves la diferencia con hoy"}
          />
          <Tarjeta
            titulo="Empezaron a seguirte"
            valor={filaHoy?.ganados !== null && filaHoy?.ganados !== undefined ? `+${n(filaHoy.ganados)}` : "—"}
            color="text-green-700"
            detalle={filaHoy?.estimado ? "Calculado con la diferencia contra ayer" : undefined}
          />
          <Tarjeta
            titulo="Dejaron de seguirte"
            valor={filaHoy?.perdidos !== null && filaHoy?.perdidos !== undefined ? `-${n(filaHoy.perdidos)}` : "—"}
            color="text-red-600"
            detalle={filaHoy?.estimado ? "Calculado con la diferencia contra ayer" : undefined}
          />
          <Tarjeta
            titulo="Vistas de tus productos"
            valor={n(filaHoy?.vistas)}
            detalle={
              filaHoy?.vistas === null || filaHoy?.vistas === undefined
                ? "Se calcula desde el segundo día"
                : "Publicaciones hechas desde el panel"
            }
          />
          <Tarjeta titulo="Cuentas que te vieron (alcance)" valor={n(filaHoy?.alcance ?? hoyReporte?.alcanceIG)} />
          <Tarjeta titulo="Visitas a tu perfil" valor={n(filaHoy?.visitasPerfil ?? hoyReporte?.visitasPerfilIG)} />
          <Tarjeta
            titulo="Personas que seguiste vos"
            valor={`${seguistePorDia[hoy] || 0} / 30`}
            detalle="Desde Buscar clientes"
          />
          <Tarjeta titulo="Seguidores en Facebook" valor={n(hoyReporte?.seguidoresFB)} />
        </div>
      </div>

      {/* Productos más vistos */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 flex flex-col gap-2">
        <p className="text-sm font-semibold text-navy">Productos más vistos</p>
        {ranking.length === 0 ? (
          <p className="text-sm text-gray-500">
            Todavía no hay vistas: aparecen cuando publicás productos en Instagram desde el panel.
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-500 border-b">
                <th className="py-1.5">Producto</th>
                <th className="py-1.5 text-right">Vistas hoy</th>
                <th className="py-1.5 text-right">Vistas en total</th>
                <th className="py-1.5"></th>
              </tr>
            </thead>
            <tbody>
              {ranking.map((p) => (
                <tr key={p.id} className="border-b border-gray-100">
                  <td className="py-1.5">
                    <Link href={`/dashboard/productos/${p.id}`} className="text-navy underline">
                      {p.nombre}
                    </Link>{" "}
                    <span className="text-xs text-gray-400">{p.codigo}</span>
                  </td>
                  <td className="py-1.5 text-right font-semibold">{n(p.hoy)}</td>
                  <td className="py-1.5 text-right">{n(p.total)}</td>
                  <td className="py-1.5 text-right">
                    {p.link && (
                      <a href={p.link} target="_blank" rel="noreferrer" className="text-xs text-violet-700 underline">
                        Ver ↗
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Día por día */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 flex flex-col gap-2 overflow-x-auto">
        <p className="text-sm font-semibold text-navy">Día por día (últimos {DIAS} días)</p>
        {filas.length === 0 ? (
          <p className="text-sm text-gray-500">El primer reporte se guarda hoy; mañana empezás a ver la comparación.</p>
        ) : (
          <table className="w-full text-sm min-w-[720px]">
            <thead>
              <tr className="text-left text-xs text-gray-500 border-b">
                <th className="py-1.5">Día</th>
                <th className="py-1.5 text-right">Seguidores IG</th>
                <th className="py-1.5 text-right">Se sumaron</th>
                <th className="py-1.5 text-right">Se fueron</th>
                <th className="py-1.5 text-right">Neto</th>
                <th className="py-1.5 text-right">Vistas productos</th>
                <th className="py-1.5 text-right">Alcance</th>
                <th className="py-1.5 text-right">Visitas perfil</th>
                <th className="py-1.5 text-right">Seguiste</th>
              </tr>
            </thead>
            <tbody>
              {[...filas].reverse().map((f) => (
                <tr key={f.fecha} className={`border-b border-gray-100 ${f.fecha === hoy ? "bg-sky-50/60" : ""}`}>
                  <td className="py-1.5 capitalize">{f.fecha === hoy ? "Hoy" : nombreDia(f.fecha)}</td>
                  <td className="py-1.5 text-right">{n(f.seguidoresIG)}</td>
                  <td className="py-1.5 text-right text-green-700">
                    {f.ganados === null ? "—" : `+${n(f.ganados)}`}
                    {f.estimado && f.ganados !== null ? "*" : ""}
                  </td>
                  <td className="py-1.5 text-right text-red-600">
                    {f.perdidos === null ? "—" : `-${n(f.perdidos)}`}
                    {f.estimado && f.perdidos !== null ? "*" : ""}
                  </td>
                  <td className={`py-1.5 text-right font-semibold ${(f.neto ?? 0) < 0 ? "text-red-600" : "text-gray-900"}`}>
                    {signo(f.neto)}
                  </td>
                  <td className="py-1.5 text-right">{n(f.vistas)}</td>
                  <td className="py-1.5 text-right">{n(f.alcance)}</td>
                  <td className="py-1.5 text-right">{n(f.visitasPerfil)}</td>
                  <td className="py-1.5 text-right">{f.seguiste}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="text-[11px] text-gray-500">
          * Instagram da el número exacto de quién empezó y dejó de seguirte solo a cuentas con 100
          seguidores o más. Si no lo da, se calcula con la diferencia contra el día anterior (si en un
          día entraron 5 y se fueron 2, se ve +3).
        </p>
      </div>
    </div>
  );
}
