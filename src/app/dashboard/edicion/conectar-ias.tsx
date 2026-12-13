"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

// Paso 1 de Edición: conectar las IAs una sola vez y quedan conectadas.
// - Cloudflare (gratis): obligatoria para hacer fotos con IA.
// - fal.ai (paga por uso): opcional, para videos con una persona y fotos premium.
type Proveedor = "cloudflare" | "fal" | "groq" | "gemini" | "pollinations";

export type IAsRespaldo = { groq: boolean; gemini: boolean; pollinations: boolean };

// IA gratis de respaldo: cuando se termina el cupo de una, el panel usa la siguiente.
const RESPALDOS: {
  id: "groq" | "gemini" | "pollinations";
  titulo: string;
  descripcion: string;
  pasos: { texto: string; url: string; resto: string }[];
  placeholder: string;
  entrar: string;
}[] = [
  {
    id: "groq",
    titulo: "Groq",
    descripcion:
      "Respaldo para los textos de la foto detallada: si Cloudflare se queda sin cupo, escribe Groq. Cuenta gratis, sin tarjeta.",
    pasos: [
      { texto: "Creá la cuenta gratis en", url: "https://console.groq.com", resto: "(entrás con Google)." },
      { texto: "Andá a", url: "https://console.groq.com/keys", resto: "→ Create API Key, y copiá la clave (empieza con gsk_)." },
    ],
    placeholder: "Clave de Groq (gsk_...)",
    entrar: "https://console.groq.com",
  },
  {
    id: "gemini",
    titulo: "Gemini (Google)",
    descripcion:
      "Segundo respaldo para los textos: si Cloudflare y Groq se quedan sin cupo, escribe Gemini. Cuenta gratis, sin tarjeta.",
    pasos: [
      { texto: "Entrá con tu cuenta de Google a", url: "https://aistudio.google.com/apikey", resto: "→ Create API key." },
      { texto: "Copiá la clave (empieza con AIza) y pegala acá.", url: "", resto: "" },
    ],
    placeholder: "Clave de Gemini (AIza...)",
    entrar: "https://aistudio.google.com/apikey",
  },
  {
    id: "pollinations",
    titulo: "Pollinations",
    descripcion:
      "Respaldo para las fotos con IA: si Cloudflare se queda sin cupo, la foto la hace Pollinations con el mismo modelo. Cuántas fotos gratis da depende del saldo gratis de tu cuenta (lo ves en su página).",
    pasos: [
      { texto: "Creá la cuenta gratis en", url: "https://enter.pollinations.ai", resto: "(entrás con GitHub o Google)." },
      { texto: "En", url: "https://enter.pollinations.ai/keys", resto: "creá una clave secreta (empieza con sk_) y copiala." },
    ],
    placeholder: "Clave secreta de Pollinations (sk_...)",
    entrar: "https://enter.pollinations.ai",
  },
];

function TarjetaRespaldo({ r, conectada }: { r: (typeof RESPALDOS)[number]; conectada: boolean }) {
  const [clave, setClave] = useState("");
  return (
    <Tarjeta
      proveedor={r.id}
      titulo={r.titulo}
      etiqueta="Gratis · respaldo"
      descripcion={r.descripcion}
      conectada={conectada}
      puedeGuardar={Boolean(clave.trim())}
      datos={{ token: clave }}
      enlaces={[{ texto: "🔑 Entrar a mi cuenta", url: r.entrar }]}
    >
      <ol className="text-xs text-gray-700 list-decimal pl-4 flex flex-col gap-1">
        {r.pasos.map((p) => (
          <li key={p.texto}>
            {p.texto}{" "}
            {p.url && (
              <a href={p.url} target="_blank" rel="noreferrer" className="underline">
                {p.url.replace("https://", "")}
              </a>
            )}{" "}
            {p.resto}
          </li>
        ))}
      </ol>
      <Campo
        value={clave}
        onChange={(e) => setClave(e.target.value)}
        type="password"
        autoComplete="off"
        placeholder={r.placeholder}
      />
    </Tarjeta>
  );
}

function Campo(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm font-mono bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-navy"
    />
  );
}

function Tarjeta({
  proveedor,
  titulo,
  etiqueta,
  descripcion,
  conectada,
  obligatoria,
  children,
  puedeGuardar,
  datos,
  enlaces,
}: {
  proveedor: Proveedor;
  titulo: string;
  etiqueta: string;
  descripcion: string;
  conectada: boolean;
  obligatoria?: boolean;
  children: React.ReactNode;
  puedeGuardar: boolean;
  datos: Record<string, string>;
  // Accesos directos a la cuenta (entrar, cargar saldo, ver gastos).
  enlaces?: { texto: string; url: string }[];
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(!conectada && Boolean(obligatoria));
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  async function guardar() {
    setError("");
    setEnviando(true);
    const r = await fetch("/api/ia/conexiones", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ proveedor, ...datos }),
    });
    const data = await r.json().catch(() => ({}));
    setEnviando(false);
    if (!r.ok) {
      setError(data.error || "No se pudo conectar.");
      return;
    }
    setAbierto(false);
    router.refresh();
  }

  async function desconectar() {
    if (!confirm(`¿Desconectar ${titulo}? Vas a tener que volver a cargar la clave.`)) return;
    await fetch(`/api/ia/conexiones?proveedor=${proveedor}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <div
      className={`rounded-lg border p-3 flex flex-col gap-2 bg-white ${
        conectada ? "border-green-300" : obligatoria ? "border-amber-400" : "border-gray-200"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-navy">
            {conectada ? "✓ " : ""}
            {titulo}{" "}
            <span
              className={`ml-1 text-[11px] font-semibold rounded-full px-2 py-0.5 ${
                obligatoria ? "bg-green-100 text-green-800" : "bg-violet-100 text-violet-800"
              }`}
            >
              {etiqueta}
            </span>
          </p>
          <p className="text-xs text-gray-600 mt-0.5">{descripcion}</p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {conectada ? (
            <>
              <button
                type="button"
                onClick={() => setAbierto((v) => !v)}
                className="text-xs font-semibold text-navy underline"
              >
                {abierto ? "Cerrar" : "Cambiar clave"}
              </button>
              <button type="button" onClick={desconectar} className="text-xs text-red-600 underline">
                Desconectar
              </button>
            </>
          ) : (
            !abierto && (
              <button
                type="button"
                onClick={() => setAbierto(true)}
                className="rounded-md bg-navy text-white text-xs font-semibold px-3 py-1.5 hover:opacity-90"
              >
                Conectar
              </button>
            )
          )}
        </div>
      </div>

      {enlaces && enlaces.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {enlaces.map((e) => (
            <a
              key={e.url}
              href={e.url}
              target="_blank"
              rel="noreferrer"
              className="rounded-md border border-violet-300 bg-violet-50 text-violet-800 text-xs font-semibold px-3 py-1.5 hover:bg-violet-100"
            >
              {e.texto} ↗
            </a>
          ))}
        </div>
      )}

      {abierto && (
        <div className="flex flex-col gap-2">
          {children}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={guardar}
              disabled={enviando || !puedeGuardar}
              className="rounded-md bg-navy text-white text-sm font-semibold px-4 py-2 hover:opacity-90 disabled:opacity-50"
            >
              {enviando ? "Probando la conexión..." : "Guardar conexión"}
            </button>
            <span className="text-[11px] text-gray-500">
              Queda guardada en tu panel y no se muestra a nadie.
            </span>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>
      )}
    </div>
  );
}

export default function ConectarIAs({
  cf,
  fal,
  respaldos = { groq: false, gemini: false, pollinations: false },
}: {
  cf: boolean;
  fal: boolean;
  respaldos?: IAsRespaldo;
}) {
  const [cuenta, setCuenta] = useState("");
  const [token, setToken] = useState("");
  const [claveFal, setClaveFal] = useState("");

  return (
    <div
      className={`rounded-xl border p-4 flex flex-col gap-3 ${
        cf ? "border-green-200 bg-green-50/60" : "border-amber-300 bg-amber-50"
      }`}
    >
      <div>
        <p className="text-sm font-semibold text-navy">Paso 1 · Conectar IAs</p>
        <p className="text-xs text-gray-600">
          Se hace una sola vez y quedan conectadas: después todo se usa desde acá, sin entrar a
          otras páginas.
        </p>
      </div>

      <Tarjeta
        proveedor="cloudflare"
        titulo="Cloudflare Workers AI"
        etiqueta="Gratis · obligatoria"
        descripcion="Hace las fotos con IA (modelos, estilos de publicidad, fondo blanco) y escribe los textos de la foto detallada. Unas 50 fotos gratis por día."
        enlaces={[{ texto: "🔑 Entrar a mi cuenta", url: "https://dash.cloudflare.com/login" }]}
        conectada={cf}
        obligatoria
        puedeGuardar={Boolean(cuenta.trim() && token.trim())}
        datos={{ cuenta, token }}
      >
        <ol className="text-xs text-gray-700 list-decimal pl-4 flex flex-col gap-1">
          <li>
            Entrá a{" "}
            <a href="https://dash.cloudflare.com/sign-up" target="_blank" rel="noreferrer" className="underline">
              Cloudflare
            </a>{" "}
            (cuenta gratis, no pide tarjeta).
          </li>
          <li>
            <b>Account ID</b>: el código largo que aparece en la dirección, después de{" "}
            <code>dash.cloudflare.com/</code>.
          </li>
          <li>
            <b>Token</b>: tu usuario (arriba a la derecha) → My Profile → API Tokens → Create Token →
            plantilla <b>Workers AI</b> → Continue to summary → Create Token.
          </li>
        </ol>
        <Campo
          value={cuenta}
          onChange={(e) => setCuenta(e.target.value)}
          placeholder="Account ID (32 letras y números)"
        />
        <Campo
          value={token}
          onChange={(e) => setToken(e.target.value)}
          type="password"
          autoComplete="off"
          placeholder="Token de Workers AI"
        />
      </Tarjeta>

      <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-3 flex flex-col gap-2">
        <div>
          <p className="text-sm font-semibold text-navy">IA gratis de respaldo (opcional)</p>
          <p className="text-xs text-gray-600">
            Cuando a una IA gratis se le termina el cupo del día, el panel pasa sola a la siguiente:
            textos Cloudflare → Groq → Gemini, y fotos Cloudflare → Pollinations. Cuantas más
            conectes, más difícil es quedarte sin IA gratis. Cada una renueva su cupo todos los días.
          </p>
        </div>
        {RESPALDOS.map((r) => (
          <TarjetaRespaldo key={r.id} r={r} conectada={respaldos[r.id]} />
        ))}
      </div>

      <Tarjeta
        proveedor="fal"
        titulo="fal.ai"
        etiqueta="Paga · opcional"
        descripcion="Para la foto detallada con IA (como Gemini), videos con una persona usando el artículo y fotos premium. Pagás solo lo que generás: una foto detallada económica ronda US$ 0,04 y un video de 5 s, US$ 0,42. Si se te termina el saldo, cargalo con el botón de abajo."
        conectada={fal}
        puedeGuardar={Boolean(claveFal.trim())}
        datos={{ token: claveFal }}
        enlaces={[
          { texto: "🔑 Entrar a mi cuenta", url: "https://fal.ai/login" },
          { texto: "💳 Cargar saldo", url: "https://fal.ai/dashboard/billing" },
          { texto: "📊 Ver cuánto gasté", url: "https://fal.ai/dashboard/usage" },
        ]}
      >
        <ol className="text-xs text-gray-700 list-decimal pl-4 flex flex-col gap-1">
          <li>
            Creá la cuenta en{" "}
            <a href="https://fal.ai" target="_blank" rel="noreferrer" className="underline">
              fal.ai
            </a>{" "}
            y cargá saldo (Billing).
          </li>
          <li>
            Andá a{" "}
            <a href="https://fal.ai/dashboard/keys" target="_blank" rel="noreferrer" className="underline">
              Keys
            </a>{" "}
            → Add key, y copiá la clave.
          </li>
        </ol>
        <Campo
          value={claveFal}
          onChange={(e) => setClaveFal(e.target.value)}
          type="password"
          autoComplete="off"
          placeholder="Clave de fal.ai"
        />
      </Tarjeta>
    </div>
  );
}
