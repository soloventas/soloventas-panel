import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import LogoutButton from "./logout-button";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      <aside className="w-full md:w-60 shrink-0 bg-navy text-white flex flex-col">
        <div className="px-5 py-6 border-b border-white/10">
          <p className="text-[11px] tracking-wide uppercase text-gold font-bold">
            Solo Ventas IA
          </p>
          <p className="text-sm font-semibold mt-1">Panel del supervisor</p>
        </div>
        <nav className="flex-1 px-3 py-3 md:py-4 flex flex-row flex-wrap md:flex-col gap-1 text-sm">
          <Link
            href="/dashboard"
            className="px-3 py-2 rounded-md hover:bg-white/10"
          >
            Resumen
          </Link>
          <Link
            href="/dashboard/productos"
            className="px-3 py-2 rounded-md hover:bg-white/10"
          >
            Catálogo de productos
          </Link>
          <Link
            href="/dashboard/edicion"
            className="px-3 py-2 rounded-md hover:bg-white/10"
          >
            Edición de foto y video
          </Link>
          <Link
            href="/dashboard/categorias"
            className="px-3 py-2 rounded-md hover:bg-white/10"
          >
            Categorías
          </Link>
          <Link
            href="/dashboard/colores"
            className="px-3 py-2 rounded-md hover:bg-white/10"
          >
            Colores
          </Link>
          <Link
            href="/dashboard/talles"
            className="px-3 py-2 rounded-md hover:bg-white/10"
          >
            Talles
          </Link>
          <Link
            href="/dashboard/redes"
            className="px-3 py-2 rounded-md hover:bg-white/10"
          >
            Redes sociales
          </Link>
          <Link
            href="/dashboard/clientes"
            className="px-3 py-2 rounded-md hover:bg-white/10"
          >
            Buscar clientes
          </Link>
          <Link
            href="/dashboard/listados"
            className="px-3 py-2 rounded-md hover:bg-white/10"
          >
            Listados
          </Link>
        </nav>
        <div className="p-3 border-t border-white/10">
          <p className="px-3 text-xs text-white/50 mb-1">{session.email}</p>
          <LogoutButton />
        </div>
      </aside>
      <main className="flex-1 min-w-0 p-4 md:p-8">{children}</main>
    </div>
  );
}
