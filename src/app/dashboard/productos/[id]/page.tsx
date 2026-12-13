import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import EditarProductoForm from "./editar-form";
import Link from "next/link";
import MediosProducto from "./medios-producto";
import { iaConfigurada } from "@/lib/ia";

export default async function EditarProductoPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { nuevo?: string };
}) {
  const producto = await prisma.producto.findUnique({
    where: { id: params.id },
    include: {
      variantes: { include: { color: true, talle: true } },
      categoria: true,
    },
  });

  if (!producto) notFound();

  const [media, cuentas] = await Promise.all([
    prisma.mediaProducto.findMany({
      where: { productoId: producto.id },
      orderBy: [{ orden: "asc" }, { createdAt: "asc" }],
      select: { id: true, tipo: true, url: true, nombre: true, origen: true, aprobado: true },
    }),
    // Redes conectadas, para publicar desde acá mismo.
    prisma.integracionRed.findMany({
      where: { clave: { in: ["instagram", "facebook", "tiktok"] } },
      select: { clave: true, nombre: true },
    }),
  ]);
  const redes = {
    instagram: cuentas.find((c) => c.clave === "instagram")?.nombre ?? null,
    facebook: cuentas.find((c) => c.clave === "facebook")?.nombre ?? null,
    tiktok: cuentas.find((c) => c.clave === "tiktok")?.nombre ?? null,
  };

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-semibold text-navy mb-1">
        {producto.nombre}
      </h1>
      <p className="text-sm text-gray-500 mb-6 font-mono">{producto.codigo}</p>

      {searchParams.nuevo && (
        <div className="mb-5 rounded-md bg-green-50 text-green-800 text-sm px-4 py-3">
          Producto creado. Ahora cargale sus fotos (más abajo).
        </div>
      )}

      <EditarProductoForm
        producto={{
          id: producto.id,
          codigo: producto.codigo,
          nombre: producto.nombre,
          marca: producto.marca ?? "",
          descripcion: producto.descripcion ?? "",
          categoriaId: producto.categoriaId ?? "",
          proveedor: producto.proveedor ?? "",
          precioCosto: producto.precioCosto ? String(producto.precioCosto) : "",
          gananciaPorcentaje: producto.gananciaPorcentaje
            ? String(producto.gananciaPorcentaje)
            : "",
          precio: Number(producto.precio),
          moneda: producto.moneda,
          admiteColor: producto.admiteColor,
          admiteTalle: producto.admiteTalle,
          stock: producto.stock ?? 0,
          compraMinima: String(producto.compraMinima),
          descuentoCantidadMinima:
            producto.descuentoCantidadMinima != null
              ? String(producto.descuentoCantidadMinima)
              : "",
          descuentoPorcentaje: producto.descuentoPorcentaje
            ? String(producto.descuentoPorcentaje)
            : "",
          visibleSinRegistrarse: producto.visibleSinRegistrarse,
          enOferta: producto.enOferta,
          esNuevo: producto.esNuevo,
          activo: producto.activo,
        }}
        variantes={producto.variantes.map((v) => ({
          colorId: v.colorId ?? "",
          talleId: v.talleId ?? "",
          stock: v.stock,
        }))}
      />

      <div className="mt-6">
        <MediosProducto
          productoId={producto.id}
          inicial={media}
          redes={redes}
          iaActiva={iaConfigurada()}
          datosPublicidad={{
            nombre: producto.nombre,
            marca: producto.marca,
            descripcion: producto.descripcion,
            colores: Array.from(
              new Set(producto.variantes.map((v) => v.color?.nombre || "").filter(Boolean))
            ),
            talles: Array.from(
              new Set(producto.variantes.map((v) => v.talle?.nombre || "").filter(Boolean))
            ),
            enOferta: producto.enOferta,
            descuentoCantidadMinima: producto.descuentoCantidadMinima,
            descuentoPorcentaje: producto.descuentoPorcentaje
              ? Number(producto.descuentoPorcentaje)
              : null,
          }}
        />
      </div>

      <Link
        href={`/dashboard/edicion?producto=${producto.id}`}
        className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm hover:border-navy"
      >
        <span>
          <b className="text-navy">Edición de foto y video</b>
          <span className="block text-xs text-gray-500">
            Mejorar fotos con IA, hacer videos y publicar en redes.
          </span>
        </span>
        <span className="text-navy">→</span>
      </Link>
    </div>
  );
}
