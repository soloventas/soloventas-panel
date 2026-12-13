// Textos con IA gratis, en cadena: si a una se le terminó el cupo (o falla),
// se usa la siguiente. Orden: Cloudflare → Groq → Gemini.
// Cada una mira la foto del producto si puede; si no, escribe solo con los datos.

import { CLAVE_GEMINI, CLAVE_GROQ, claveDe, credencialesCF } from "./claves-ia";

const MODELO_CF = "@cf/meta/llama-4-scout-17b-16e-instruct";

type Intento = { proveedor: string; respuesta?: string; error?: string; cupo?: boolean };

// ¿El error es porque se terminó el cupo gratis?
export function esCupo(status: number, mensaje: string) {
  return status === 429 || status === 402 || /neuron|limit|quota|exhaust|rate|balance|insufficient|credit/i.test(mensaje);
}

// Cuándo se renueva el cupo gratis de cada IA (para avisar al usuario).
export const RENUEVA: Record<string, string> = {
  Cloudflare: "todos los días a las 21:00 (hora de Argentina)",
  Groq: "todos los días",
  Gemini: "todos los días a la medianoche de EE. UU. (Pacífico), a eso de las 5:00 de Argentina",
  Pollinations: "según el saldo de tu cuenta en enter.pollinations.ai",
};

function separarDataUri(uri: string) {
  const m = uri.match(/^data:([^;]+);base64,(.+)$/);
  return m ? { mime: m[1], datos: m[2] } : null;
}

async function conCloudflare(pedido: string, imagen: string): Promise<string> {
  const cred = await credencialesCF();
  if (!cred) throw Object.assign(new Error("no conectada"), { saltar: true });
  const contenido: unknown = imagen
    ? [
        { type: "text", text: pedido },
        { type: "image_url", image_url: { url: imagen } },
      ]
    : pedido;
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cred.cuenta.trim()}/ai/run/${MODELO_CF}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cred.token.trim()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: contenido }], max_tokens: 900, temperature: 0.4 }),
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    const msg: string = data?.errors?.[0]?.message || `error ${r.status}`;
    throw Object.assign(new Error(msg), { cupo: esCupo(r.status, msg) });
  }
  const res = data?.result?.response;
  return typeof res === "string" ? res : JSON.stringify(res ?? "");
}

// --- Groq (compatible con OpenAI) -------------------------------------------

let modelosGroq: { vision: string | null; texto: string | null } | null = null;

async function elegirModeloGroq(clave: string) {
  if (modelosGroq) return modelosGroq;
  const r = await fetch("https://api.groq.com/openai/v1/models", {
    headers: { Authorization: `Bearer ${clave}` },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    const msg: string = data?.error?.message || `error ${r.status}`;
    throw Object.assign(new Error(msg), { cupo: esCupo(r.status, msg) });
  }
  const ids: string[] = (Array.isArray(data?.data) ? data.data : [])
    .map((m: { id?: string }) => String(m?.id || ""))
    .filter((id: string) => id && !/whisper|tts|guard|embed|orpheus|compound|playai|safeguard/i.test(id));
  // Modelos que miran fotos (los nombres cambian: se busca por familia).
  const vision = ids.find((id) => /llama-4|scout|maverick|vision|vl\b|qwen3\.6/i.test(id)) || null;
  const texto =
    ids.find((id) => /gpt-oss-120b/i.test(id)) ||
    ids.find((id) => /llama-3\.3-70b/i.test(id)) ||
    ids.find((id) => /qwen|llama|gpt-oss|kimi/i.test(id)) ||
    ids[0] ||
    null;
  modelosGroq = { vision, texto };
  return modelosGroq;
}

async function conGroq(pedido: string, imagen: string): Promise<string> {
  const clave = await claveDe(CLAVE_GROQ);
  if (!clave) throw Object.assign(new Error("no conectada"), { saltar: true });
  const modelos = await elegirModeloGroq(clave);
  const pedir = async (modelo: string, conFoto: boolean) => {
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: modelo,
        messages: [
          {
            role: "user",
            content: conFoto
              ? [
                  { type: "text", text: pedido },
                  { type: "image_url", image_url: { url: imagen } },
                ]
              : pedido,
          },
        ],
        max_tokens: 900,
        temperature: 0.4,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
    const data = await r.json().catch(() => null);
    if (!r.ok) {
      const msg: string = data?.error?.message || `error ${r.status}`;
      throw Object.assign(new Error(msg), { cupo: esCupo(r.status, msg), status: r.status });
    }
    return String(data?.choices?.[0]?.message?.content || "");
  };
  if (imagen && modelos.vision) {
    try {
      return await pedir(modelos.vision, true);
    } catch (e) {
      if ((e as { cupo?: boolean }).cupo) throw e;
      // El modelo con foto no anduvo: se prueba solo con los datos.
    }
  }
  if (!modelos.texto) throw new Error("Groq no tiene modelos de texto disponibles.");
  return pedir(modelos.texto, false);
}

// --- Gemini (Google AI Studio) -----------------------------------------------

let modeloGemini: string | null = null;

async function elegirModeloGemini(clave: string) {
  if (modeloGemini) return modeloGemini;
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", {
    headers: { "x-goog-api-key": clave },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    const msg: string = data?.error?.message || `error ${r.status}`;
    throw Object.assign(new Error(msg), { cupo: esCupo(r.status, msg) });
  }
  const modelos: { name: string; metodos: string[] }[] = (Array.isArray(data?.models) ? data.models : []).map(
    (m: { name?: string; supportedGenerationMethods?: string[] }) => ({
      name: String(m?.name || ""),
      metodos: m?.supportedGenerationMethods || [],
    })
  );
  const aptos = modelos.filter(
    (m) =>
      m.metodos.includes("generateContent") &&
      /flash/i.test(m.name) &&
      !/image|tts|live|audio|embedding|exp|thinking/i.test(m.name)
  );
  // Primero los estables (sin "preview"), los más nuevos primero.
  aptos.sort((a, b) => Number(/preview/i.test(a.name)) - Number(/preview/i.test(b.name)) || b.name.localeCompare(a.name));
  modeloGemini = aptos[0]?.name || null;
  if (!modeloGemini) throw new Error("Gemini no tiene modelos de texto disponibles.");
  return modeloGemini;
}

async function conGemini(pedido: string, imagen: string): Promise<string> {
  const clave = await claveDe(CLAVE_GEMINI);
  if (!clave) throw Object.assign(new Error("no conectada"), { saltar: true });
  const modelo = await elegirModeloGemini(clave);
  const foto = imagen ? separarDataUri(imagen) : null;
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/${modelo}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": clave, "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          parts: [{ text: pedido }, ...(foto ? [{ inline_data: { mime_type: foto.mime, data: foto.datos } }] : [])],
        },
      ],
      generationConfig: { temperature: 0.4, maxOutputTokens: 1200 },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    const msg: string = data?.error?.message || `error ${r.status}`;
    throw Object.assign(new Error(msg), { cupo: esCupo(r.status, msg) });
  }
  const partes = data?.candidates?.[0]?.content?.parts;
  return Array.isArray(partes) ? partes.map((p: { text?: string }) => p?.text || "").join("") : "";
}

// Escribe con la primera IA gratis que responda. Si ninguna puede, el error
// dice qué pasó con cada una y cuándo se renueva su cupo.
export async function escribirGratis(pedido: string, imagen = ""): Promise<{ respuesta: string; proveedor: string }> {
  const cadena: [string, (p: string, i: string) => Promise<string>][] = [
    ["Cloudflare", conCloudflare],
    ["Groq", conGroq],
    ["Gemini", conGemini],
  ];
  const intentos: Intento[] = [];
  for (const [proveedor, fn] of cadena) {
    try {
      const respuesta = await fn(pedido, imagen);
      if (respuesta.trim()) return { respuesta, proveedor };
      intentos.push({ proveedor, error: "respuesta vacía" });
    } catch (e) {
      const err = e as Error & { saltar?: boolean; cupo?: boolean };
      if (err.saltar) continue; // no conectada
      intentos.push({ proveedor, error: err.message, cupo: Boolean(err.cupo) });
    }
  }
  throw new Error(mensajeSinIA(intentos, "textos"));
}

export function mensajeSinIA(intentos: Intento[], que: "textos" | "fotos") {
  if (!intentos.length) {
    return que === "textos"
      ? "No hay ninguna IA gratis conectada para escribir los textos. Conectá Cloudflare, Groq o Gemini en Edición · paso 1 · Conectar IAs."
      : "No hay ninguna IA gratis conectada para hacer fotos. Conectá Cloudflare o Pollinations en Edición · paso 1 · Conectar IAs.";
  }
  const partes = intentos.map((i) =>
    i.cupo
      ? `${i.proveedor}: se terminó el cupo gratis (se renueva ${RENUEVA[i.proveedor] || "pronto"})`
      : `${i.proveedor}: ${i.error}`
  );
  const todasSinCupo = intentos.every((i) => i.cupo);
  return `${todasSinCupo ? "Se terminó el cupo gratis de todas las IA conectadas." : "Ninguna IA gratis pudo responder."} ${partes.join(" · ")}.${
    todasSinCupo ? " Podés conectar otra en Edición · paso 1 · Conectar IAs para seguir hoy." : ""
  }`;
}
