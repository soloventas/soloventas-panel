import { prisma } from "@/lib/prisma";
import Buscador from "./buscador";

export const dynamic = "force-dynamic";

// Buscar clientes: encontrar en Instagram gente interesada en lo que vendés
// (por hashtag o mirando a la competencia) y seguirla a mano, sin pasarse de 30
// por día.
export default async function ClientesPage() {
  const ig = await prisma.integracionRed.findUnique({
    where: { clave: "instagram" },
    select: { nombre: true },
  });
  return (
    <div className="max-w-5xl flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold text-navy mb-1">Buscar clientes</h1>
        <p className="text-sm text-gray-500">
          Encontrá en Instagram personas interesadas en lo que vendés: por hashtag o mirando las
          publicaciones de tu competencia. Vos elegís a quién seguir desde el celular y lo anotás
          acá; el panel te frena en <b>30 por día</b> para que Instagram no te bloquee la cuenta.
        </p>
      </div>
      <Buscador instagram={ig?.nombre ?? null} />
    </div>
  );
}
