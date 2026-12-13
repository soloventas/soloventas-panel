"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Publicacion = {
  id: string;
  caption: string;
  tipo: string;
  imagen: string | null;
  link: string;
  meGusta: number | null;
  comentarios: number | null;
  fecha: string | null;
};

type ResultadoHashtag = { hashtag: string; destacadas: Publicacion[]; recientes: Publicacion[] };

type Competidor = {
  usuario: string;
  nombre: string;
  biografia: string;
  web: string;
  foto: string | null;
  seguidores: number | null;
  siguiendo: number | null;
  cantidadPublicaciones: number | null;
  publicaciones: Publicacion[];
};

type Prospecto = {
  id: string;
  usuario: string;
  origen: string | null;
  nota: string | null;
  estado: "PENDIENTE" | "SEGUIDO" | "DESCARTADO";
  seguidoEn: string | null;
  createdAt: string;
};

type Lista = { lista: Prospecto[]; hoy: number; limite: number };

const numero = (n: number | null) => (n === null ? "—" : n.toLocaleString("es-AR"));

function Boton(props: React.ButtonHTMLAttributes<HTMLButtonElement> & { variante?: "principal" | "suave" }) {
  const { variante = "principal", className = "", ...resto } = props;
  return (
    <button
      type="button"
      {...resto}
      className={`rounded-md text-sm font-semibold px-3 py-2 disabled:opacity-50 ${
        variante === "principal"
          ? "bg-navy text-white hover:opacity-90"
          : "border border-gray-300 bg-white text-navy hover:bg-gray-50"
      } ${className}`}
    />
  );
}

function Entrada(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`rounded-md border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-navy ${
        props.className || ""
      }`}
    />
  );
}

// Tarjeta de una publicación con un campo para anotar a alguien que comentó.
function TarjetaPublicacion({
  p,
  origen,
  onAnotar,
}: {
  p: Publicacion;
  origen: string;
  onAnotar: (usuario: string, origen: string) => Promise<boolean>;
}) {
  const [usuario, setUsuario] = useState("");
  return (
    <div className="rounded-lg border border-gray-200 bg-white overflow-hidden flex flex-col">
      {p.imagen ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.imagen} alt="" className="w-full aspect-square object-cover bg-gray-100" loading="lazy" />
      ) : (
        <div className="w-full aspect-square bg-gray-100 flex items-center justify-center text-xs text-gray-400">
          {p.tipo === "VIDEO" ? "Video" : "Sin vista previa"}
        </div>
      )}
      <div className="p-2 flex flex-col gap-1.5 flex-1">
        <p className="text-xs text-gray-600">
          ❤️ {numero(p.meGusta)} · 💬 {numero(p.comentarios)}
        </p>
        <p className="text-xs text-gray-800 line-clamp-3">{p.caption || "(sin texto)"}</p>
        <a
          href={p.link}
          target="_blank"
          rel="noreferrer"
          className="mt-auto text-xs font-semibold text-violet-700 underline"
        >
          Abrir y ver comentarios ↗
        </a>
        <form
          className="flex gap-1"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await onAnotar(usuario, origen)) setUsuario("");
          }}
        >
          <input
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
            placeholder="@quien comentó"
            className="min-w-0 flex-1 rounded border border-gray-300 px-2 py-1 text-xs"
          />
          <button
            type="submit"
            disabled={!usuario.trim()}
            className="rounded bg-navy text-white text-xs font-semibold px-2 disabled:opacity-50"
          >
            Anotar
          </button>
        </form>
      </div>
    </div>
  );
}

export default function Buscador({ instagram }: { instagram: string | null }) {
  const [modo, setModo] = useState<"hashtag" | "competencia">("hashtag");
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState<string | null>(null);

  // Hashtags
  const [hashtag, setHashtag] = useState("");
  const [producto, setProducto] = useState("");
  const [sugeridos, setSugeridos] = useState<string[]>([]);
  const [resHashtag, setResHashtag] = useState<ResultadoHashtag | null>(null);
  const [verRecientes, setVerRecientes] = useState(false);
  // Hashtag que no se pudo buscar porque Meta todavía no aprobó la app.
  const [sinRevision, setSinRevision] = useState("");
  const [anotarDe, setAnotarDe] = useState("");

  // Competencia
  const [competidor, setCompetidor] = useState("");
  const [resCompetidor, setResCompetidor] = useState<Competidor | null>(null);

  // Lista del día
  const [lista, setLista] = useState<Lista>({ lista: [], hoy: 0, limite: 30 });
  const [nuevo, setNuevo] = useState("");
  const [nota, setNota] = useState("");
  const [avisoLista, setAvisoLista] = useState("");

  useEffect(() => {
    fetch("/api/clientes/prospectos", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setLista(d))
      .catch(() => null);
  }, []);

  async function buscarHashtag(tag: string) {
    const t = tag.trim();
    if (!t) return;
    setHashtag(t.replace(/^#/, ""));
    setError("");
    setCargando("hashtag");
    const r = await fetch(`/api/clientes/buscar?hashtag=${encodeURIComponent(t)}`, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    setCargando(null);
    if (!r.ok) {
      if (d.error === "SIN_REVISION") {
        // Meta todavía no aprobó la búsqueda por hashtag para esta app:
        // se ofrece abrir el hashtag en Instagram y seguir desde ahí.
        setSinRevision(t.replace(/^#/, "").trim());
        setResHashtag(null);
        return;
      }
      setError(d.error || "No se pudo buscar.");
      return;
    }
    setSinRevision("");
    setResHashtag(d);
    setVerRecientes(false);
  }

  async function sugerir() {
    setError("");
    setCargando("sugerir");
    const r = await fetch("/api/clientes/sugerir", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texto: producto }),
    });
    const d = await r.json().catch(() => ({}));
    setCargando(null);
    if (!r.ok) {
      setError(d.error || "La IA no pudo sugerir hashtags.");
      return;
    }
    setSugeridos(d.hashtags || []);
  }

  async function buscarCompetidor() {
    if (!competidor.trim()) return;
    setError("");
    setCargando("competencia");
    const r = await fetch(`/api/clientes/buscar?competidor=${encodeURIComponent(competidor)}`, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    setCargando(null);
    if (!r.ok) {
      setError(d.error || "No se pudo ver esa cuenta.");
      return;
    }
    setResCompetidor(d);
  }

  async function anotar(usuario: string, origen: string, notaTexto = "") {
    setAvisoLista("");
    const r = await fetch("/api/clientes/prospectos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuario, origen, nota: notaTexto }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      setAvisoLista(d.error || "No se pudo anotar.");
      return false;
    }
    setLista(d);
    setAvisoLista(`✓ Anotado. Está en tu lista de abajo.`);
    return true;
  }

  async function cambiar(id: string, estado: Prospecto["estado"]) {
    setAvisoLista("");
    const r = await fetch("/api/clientes/prospectos", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, estado }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      setAvisoLista(d.error || "No se pudo guardar.");
      return;
    }
    setLista(d);
  }

  async function borrar(id: string) {
    const r = await fetch(`/api/clientes/prospectos?id=${id}`, { method: "DELETE" });
    if (r.ok) setLista(await r.json());
  }

  const llegoAlTope = lista.hoy >= lista.limite;
  const pendientes = lista.lista.filter((p) => p.estado === "PENDIENTE");
  const seguidos = lista.lista.filter((p) => p.estado === "SEGUIDO");
  const publicaciones = resHashtag ? (verRecientes ? resHashtag.recientes : resHashtag.destacadas) : [];

  return (
    <div className="flex flex-col gap-5">
      {!instagram && (
        <div className="rounded-md bg-amber-50 border border-amber-300 text-amber-900 text-sm px-4 py-3">
          Para buscar, primero conectá tu Instagram profesional en{" "}
          <Link href="/dashboard/redes" className="underline font-semibold">
            Redes sociales
          </Link>
          .
        </div>
      )}

      {/* Contador del día */}
      <div
        className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
          llegoAlTope ? "border-red-300 bg-red-50" : "border-green-200 bg-green-50/60"
        }`}
      >
        <div>
          <p className="text-sm font-semibold text-navy">
            Hoy seguiste a {lista.hoy} de {lista.limite} personas
          </p>
          <p className="text-xs text-gray-600">
            {llegoAlTope
              ? "Llegaste al tope de hoy. Mañana podés seguir con la lista: así Instagram no te frena la cuenta."
              : "Seguí de a poco y repartido en el día (por ejemplo, 10 a la mañana, 10 a la tarde y 10 a la noche)."}
          </p>
        </div>
        <div className="w-40 h-2 rounded-full bg-white border border-gray-200 overflow-hidden">
          <div
            className={`h-full ${llegoAlTope ? "bg-red-500" : "bg-green-500"}`}
            style={{ width: `${Math.min(100, (lista.hoy / lista.limite) * 100)}%` }}
          />
        </div>
      </div>

      {/* Pestañas */}
      <div className="flex gap-2">
        <Boton variante={modo === "hashtag" ? "principal" : "suave"} onClick={() => setModo("hashtag")}>
          # Buscar por hashtag
        </Boton>
        <Boton variante={modo === "competencia" ? "principal" : "suave"} onClick={() => setModo("competencia")}>
          👀 Mirar a la competencia
        </Boton>
      </div>

      {error && <p className="text-sm text-red-600 rounded-md bg-red-50 px-3 py-2">{error}</p>}

      {modo === "hashtag" && (
        <div className="flex flex-col gap-4">
          <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-4 flex flex-col gap-2">
            <p className="text-sm font-semibold text-navy">✨ La IA te sugiere qué hashtags buscar</p>
            <p className="text-xs text-gray-600">
              Escribí qué vendés y la IA gratis te dice qué hashtags usa la gente que lo quiere comprar.
            </p>
            <div className="flex flex-wrap gap-2">
              <Entrada
                value={producto}
                onChange={(e) => setProducto(e.target.value)}
                placeholder="Ej: cafetera espresso para casa"
                className="flex-1 min-w-[220px]"
                onKeyDown={(e) => e.key === "Enter" && producto.trim() && sugerir()}
              />
              <Boton onClick={sugerir} disabled={!producto.trim() || cargando === "sugerir"}>
                {cargando === "sugerir" ? "Pensando..." : "Sugerir hashtags"}
              </Boton>
            </div>
            {sugeridos.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {sugeridos.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => buscarHashtag(h)}
                    className="rounded-full border border-violet-300 bg-white text-violet-800 text-xs font-semibold px-3 py-1 hover:bg-violet-100"
                  >
                    #{h}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <Entrada
              value={hashtag}
              onChange={(e) => setHashtag(e.target.value)}
              placeholder="#cafetera"
              className="flex-1 min-w-[200px]"
              onKeyDown={(e) => e.key === "Enter" && buscarHashtag(hashtag)}
            />
            <Boton onClick={() => buscarHashtag(hashtag)} disabled={!hashtag.trim() || cargando === "hashtag"}>
              {cargando === "hashtag" ? "Buscando..." : "Buscar"}
            </Boton>
          </div>
          <p className="text-[11px] text-gray-500">
            Instagram deja buscar hasta 30 hashtags distintos cada 7 días. Repetir uno que ya buscaste no
            suma.
          </p>

          {sinRevision && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex flex-col gap-2">
              <p className="text-sm font-semibold text-amber-900">
                Meta todavía no aprobó la búsqueda por hashtag para tu app
              </p>
              <p className="text-xs text-amber-900">
                Mientras tanto: abrí el hashtag en Instagram, entrá a las publicaciones y fijate quién pregunta
                precio o envío. Anotá su usuario acá abajo y queda en tu lista (con el tope de 30 por día).
                La pestaña <b>Mirar a la competencia</b> sí funciona sin esa aprobación.
              </p>
              <div className="flex flex-wrap gap-2 items-center">
                <a
                  href={`https://www.instagram.com/explore/search/keyword/?q=%23${encodeURIComponent(sinRevision)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-md bg-gradient-to-r from-orange-500 via-pink-600 to-purple-700 text-white text-sm font-semibold px-4 py-2"
                >
                  Abrir #{sinRevision} en Instagram ↗
                </a>
                <form
                  className="flex gap-1"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (await anotar(anotarDe, `#${sinRevision}`)) setAnotarDe("");
                  }}
                >
                  <Entrada
                    value={anotarDe}
                    onChange={(e) => setAnotarDe(e.target.value)}
                    placeholder="@quien preguntó"
                    className="w-44"
                  />
                  <Boton type="submit" disabled={!anotarDe.trim()}>
                    Anotar
                  </Boton>
                </form>
              </div>
              {avisoLista && <p className="text-sm text-navy">{avisoLista}</p>}
            </div>
          )}

          {resHashtag && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-navy">#{resHashtag.hashtag}</p>
                <Boton variante={!verRecientes ? "principal" : "suave"} onClick={() => setVerRecientes(false)}>
                  Más populares ({resHashtag.destacadas.length})
                </Boton>
                <Boton variante={verRecientes ? "principal" : "suave"} onClick={() => setVerRecientes(true)}>
                  Más recientes ({resHashtag.recientes.length})
                </Boton>
              </div>
              <p className="text-xs text-gray-600 rounded-md bg-sky-50 border border-sky-200 px-3 py-2">
                💡 Abrí las publicaciones con comentarios y buscá a quien pregunta <b>precio</b>,{" "}
                <b>envío</b>, <b>dónde comprar</b> o <b>¿lo recomiendan?</b>: esa persona quiere comprar.
                Anotá su usuario abajo de la foto.
              </p>
              {publicaciones.length === 0 ? (
                <p className="text-sm text-gray-500">No hay publicaciones para mostrar.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {publicaciones.map((p) => (
                    <TarjetaPublicacion key={p.id} p={p} origen={`#${resHashtag.hashtag}`} onAnotar={anotar} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {modo === "competencia" && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            <Entrada
              value={competidor}
              onChange={(e) => setCompetidor(e.target.value)}
              placeholder="@usuario de la competencia (o el link de su perfil)"
              className="flex-1 min-w-[240px]"
              onKeyDown={(e) => e.key === "Enter" && buscarCompetidor()}
            />
            <Boton onClick={buscarCompetidor} disabled={!competidor.trim() || cargando === "competencia"}>
              {cargando === "competencia" ? "Buscando..." : "Ver cuenta"}
            </Boton>
          </div>
          <p className="text-[11px] text-gray-500">
            Instagram solo muestra cuentas profesionales (empresa o creador) y no deja ver la lista de sus
            seguidores. Lo que sí se puede: ver sus publicaciones que más interés generaron y, ahí, quién
            comenta preguntando por el producto.
          </p>

          {resCompetidor && (
            <div className="flex flex-col gap-3">
              <div className="rounded-xl border border-gray-200 bg-white p-4 flex flex-wrap gap-4 items-center">
                {resCompetidor.foto && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={resCompetidor.foto} alt="" className="w-16 h-16 rounded-full object-cover" />
                )}
                <div className="min-w-0 flex-1">
                  <a
                    href={`https://www.instagram.com/${resCompetidor.usuario}/`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-navy underline"
                  >
                    @{resCompetidor.usuario}
                  </a>{" "}
                  <span className="text-sm text-gray-600">{resCompetidor.nombre}</span>
                  <p className="text-sm text-gray-700">
                    <b>{numero(resCompetidor.seguidores)}</b> seguidores ·{" "}
                    <b>{numero(resCompetidor.cantidadPublicaciones)}</b> publicaciones · sigue a{" "}
                    {numero(resCompetidor.siguiendo)}
                  </p>
                  {resCompetidor.biografia && (
                    <p className="text-xs text-gray-500 whitespace-pre-line">{resCompetidor.biografia}</p>
                  )}
                </div>
              </div>
              <p className="text-xs text-gray-600 rounded-md bg-sky-50 border border-sky-200 px-3 py-2">
                💡 Están ordenadas por las que más comentarios y me gusta tuvieron. Entrá a las primeras y mirá
                quién pregunta <b>precio</b>, <b>stock</b> o <b>envío</b>: esa gente busca justo lo que vos
                vendés. Anotá su usuario abajo de la foto.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {resCompetidor.publicaciones.map((p) => (
                  <TarjetaPublicacion key={p.id} p={p} origen={`@${resCompetidor.usuario}`} onAnotar={anotar} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Lista para seguir */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 flex flex-col gap-3">
        <div>
          <p className="text-sm font-semibold text-navy">Mi lista para seguir ({pendientes.length} pendientes)</p>
          <p className="text-xs text-gray-600">
            Tocá <b>Abrir perfil</b>, seguilo desde Instagram y después marcá <b>Ya lo seguí</b>. El panel
            cuenta cuántos llevás hoy y no te deja pasar de {lista.limite}.
          </p>
        </div>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await anotar(nuevo, "a mano", nota)) {
              setNuevo("");
              setNota("");
            }
          }}
        >
          <Entrada value={nuevo} onChange={(e) => setNuevo(e.target.value)} placeholder="@usuario" className="w-48" />
          <Entrada
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder="Nota (opcional): preguntó precio de la cafetera"
            className="flex-1 min-w-[200px]"
          />
          <Boton type="submit" disabled={!nuevo.trim()}>
            Agregar
          </Boton>
        </form>
        {avisoLista && <p className="text-sm text-navy">{avisoLista}</p>}

        {pendientes.length === 0 ? (
          <p className="text-sm text-gray-500">Todavía no anotaste a nadie.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {pendientes.map((p) => (
              <li key={p.id} className="py-2 flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-gray-900">@{p.usuario}</p>
                  <p className="text-xs text-gray-500">
                    {p.origen ? `Encontrado en ${p.origen}` : ""}
                    {p.nota ? ` · ${p.nota}` : ""}
                  </p>
                </div>
                <a
                  href={`https://www.instagram.com/${p.usuario}/`}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-md border border-violet-300 bg-violet-50 text-violet-800 text-xs font-semibold px-3 py-1.5"
                >
                  Abrir perfil ↗
                </a>
                <button
                  type="button"
                  onClick={() => cambiar(p.id, "SEGUIDO")}
                  disabled={llegoAlTope}
                  title={llegoAlTope ? "Llegaste a 30 hoy" : ""}
                  className="rounded-md bg-green-600 text-white text-xs font-semibold px-3 py-1.5 disabled:opacity-40"
                >
                  ✓ Ya lo seguí
                </button>
                <button
                  type="button"
                  onClick={() => cambiar(p.id, "DESCARTADO")}
                  className="text-xs text-gray-500 underline"
                >
                  Descartar
                </button>
              </li>
            ))}
          </ul>
        )}

        {seguidos.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer text-navy font-semibold">Ya seguidos ({seguidos.length})</summary>
            <ul className="mt-2 flex flex-col gap-1">
              {seguidos.map((p) => (
                <li key={p.id} className="flex items-center gap-2 text-xs text-gray-700">
                  <a href={`https://www.instagram.com/${p.usuario}/`} target="_blank" rel="noreferrer" className="underline">
                    @{p.usuario}
                  </a>
                  <span className="text-gray-400">
                    {p.seguidoEn ? new Date(p.seguidoEn).toLocaleDateString("es-AR") : ""}
                    {p.origen ? ` · ${p.origen}` : ""}
                  </span>
                  <button type="button" onClick={() => borrar(p.id)} className="text-red-500 underline ml-auto">
                    Borrar
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
}
