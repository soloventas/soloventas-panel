// IA gratis dentro del panel: Cloudflare Workers AI regala 10.000 "neuronas"
// por día. Con FLUX.2 Klein eso alcanza para decenas de fotos diarias sin pagar.
// Necesita el Account ID y un token "Workers AI" (se cargan en "Conectar IAs").

import type { FormatoId } from "./estudio";
import { CLAVE_POLLINATIONS, claveDe, credencialesCF } from "./claves-ia";
import { esCupo, mensajeSinIA } from "./texto-gratis";

export async function cfConfigurado() {
  return Boolean(await credencialesCF());
}

export type ModeloGratis = {
  id: string;
  nombre: string;
  empresa: string;
  modelo: string; // id en Workers AI
  porDia: string; // cuántas fotos gratis por día, aprox.
  nota: string;
  recomendado?: boolean;
};

export const MODELOS_GRATIS: ModeloGratis[] = [
  {
    id: "flux-klein-4b",
    nombre: "FLUX.2 Klein",
    empresa: "Black Forest Labs · vía Cloudflare",
    modelo: "@cf/black-forest-labs/flux-2-klein-4b",
    porDia: "≈ 50 fotos gratis por día",
    nota: "Rápida y gratis todos los días. Usa tus fotos como referencia del producto.",
    recomendado: true,
  },
  {
    id: "flux-klein-9b",
    nombre: "FLUX.2 Klein 9B",
    empresa: "Black Forest Labs · vía Cloudflare",
    modelo: "@cf/black-forest-labs/flux-2-klein-9b",
    porDia: "≈ 5 fotos gratis por día",
    nota: "Más detalle y mejor fidelidad del producto, pero rinde menos por día.",
  },
];

export function buscarModeloGratis(id?: string) {
  return MODELOS_GRATIS.find((m) => m.id === id) || MODELOS_GRATIS[0];
}

export function medidas(formato: FormatoId) {
  if (formato === "1:1") return { width: 1024, height: 1024 };
  if (formato === "9:16") return { width: 1080, height: 1920 };
  return { width: 1024, height: 1280 };
}

// El filtro de seguridad de Cloudflare a veces frena fotos normales de producto
// (sobre todo con modelo). Reintentamos aclarando que es una foto apta para todos.
const APTA =
  " Family-friendly e-commerce product photo, safe for work. Any person is an adult, fully and modestly dressed in casual everyday clothes, in a natural relaxed pose.";

export async function generarFotoGratis(
  modelo: ModeloGratis,
  prompt: string,
  referencias: Blob[],
  formato: FormatoId
): Promise<{ datos: ArrayBuffer; contentType: string }> {
  for (let intento = 0; intento < 3; intento++) {
    try {
      return await generarUnaVez(modelo, intento === 0 ? prompt : `${prompt}${APTA}`, referencias, formato);
    } catch (e) {
      if (!(e instanceof Error) || e.message !== MARCADA) throw e;
    }
  }
  throw new Error(
    "El filtro de seguridad de la IA gratis frenó esta foto (a veces se equivoca con fotos normales). Probá de nuevo, cambiá el lugar o la modelo, o elegí otra foto de base."
  );
}

const MARCADA = "marcada-por-filtro";

// --- Respaldo: Pollinations ----------------------------------------------------
// Mismo modelo (FLUX.2 Klein) con las fotos del producto como referencia, por la
// API de Pollinations (compatible con OpenAI, /v1/images/edits).
const MODELO_POLLINATIONS = "black-forest-labs/flux.2-klein-4b";

async function fotoPollinations(
  prompt: string,
  referencias: Blob[],
  formato: FormatoId
): Promise<{ datos: ArrayBuffer; contentType: string }> {
  const clave = await claveDe(CLAVE_POLLINATIONS);
  if (!clave) throw Object.assign(new Error("no conectada"), { saltar: true });
  const { width, height } = medidas(formato);
  const form = new FormData();
  form.append("prompt", prompt.length > 2000 ? prompt.slice(0, 1800) + prompt.slice(-200) : prompt);
  form.append("model", MODELO_POLLINATIONS);
  form.append("size", `${width}x${height}`);
  form.append("response_format", "b64_json");
  referencias.slice(0, 4).forEach((r, i) => form.append("image", r, `ref${i}.jpg`));
  const r = await fetch("https://gen.pollinations.ai/v1/images/edits", {
    method: "POST",
    headers: { Authorization: `Bearer ${clave.trim()}` },
    body: form,
    cache: "no-store",
    signal: AbortSignal.timeout(50000),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    const msg: string = data?.error?.message || data?.message || (typeof data?.error === "string" ? data.error : "") || `error ${r.status}`;
    if (r.status === 401 || r.status === 403) {
      throw new Error("la clave no es válida (tiene que empezar con sk_)");
    }
    throw Object.assign(new Error(msg), { cupo: esCupo(r.status, msg) });
  }
  const item = data?.data?.[0];
  if (item?.b64_json) {
    const buf = Buffer.from(String(item.b64_json), "base64");
    return {
      datos: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer,
      contentType: buf[0] === 0x89 ? "image/png" : "image/jpeg",
    };
  }
  if (item?.url) {
    const img = await fetch(String(item.url), { cache: "no-store", signal: AbortSignal.timeout(20000) });
    if (!img.ok) throw new Error("no se pudo bajar la foto");
    return { datos: await img.arrayBuffer(), contentType: img.headers.get("content-type") || "image/jpeg" };
  }
  throw new Error("no devolvió la foto");
}

// Fotos con IA gratis en cadena: Cloudflare y, si se le terminó el cupo o no
// puede, Pollinations. Devuelve también qué IA la hizo.
export async function generarFotoGratisCadena(
  modelo: ModeloGratis,
  prompt: string,
  referencias: Blob[],
  formato: FormatoId
): Promise<{ datos: ArrayBuffer; contentType: string; proveedor: string }> {
  const intentos: { proveedor: string; error?: string; cupo?: boolean }[] = [];
  if (await credencialesCF()) {
    try {
      return { ...(await generarFotoGratis(modelo, prompt, referencias, formato)), proveedor: "Cloudflare" };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "no pudo";
      intentos.push({ proveedor: "Cloudflare", error: msg, cupo: /cupo/i.test(msg) });
    }
  }
  try {
    return { ...(await fotoPollinations(prompt, referencias, formato)), proveedor: "Pollinations" };
  } catch (e) {
    const err = e as Error & { saltar?: boolean; cupo?: boolean };
    if (!err.saltar) intentos.push({ proveedor: "Pollinations", error: err.message, cupo: Boolean(err.cupo) });
  }
  throw new Error(mensajeSinIA(intentos, "fotos"));
}

// Genera una foto con las fotos de base como referencia (cada una < 512 px).
async function generarUnaVez(
  modelo: ModeloGratis,
  prompt: string,
  referencias: Blob[],
  formato: FormatoId
): Promise<{ datos: ArrayBuffer; contentType: string }> {
  const cred = await credencialesCF();
  if (!cred) throw new Error("Falta conectar la IA gratis (Cloudflare) en \"Conectar IAs\".");
  const { width, height } = medidas(formato);
  const form = new FormData();
  form.append("prompt", prompt.length > 2000 ? prompt.slice(0, 1800) + prompt.slice(-200) : prompt);
  form.append("width", String(width));
  form.append("height", String(height));
  referencias.slice(0, 4).forEach((r, i) => form.append(`input_image_${i}`, r, `ref${i}.jpg`));

  const r = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${cred.cuenta.trim()}/ai/run/${modelo.modelo}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${cred.token.trim()}` },
      body: form,
      cache: "no-store",
    }
  );

  const tipo = r.headers.get("content-type") || "";
  if (r.ok && tipo.startsWith("image/")) {
    return { datos: await r.arrayBuffer(), contentType: tipo };
  }
  const data = await r.json().catch(() => null);
  if (!r.ok || !data?.result?.image) {
    const msg: string = data?.errors?.[0]?.message || "";
    if (r.status === 429 || /neuron|limit|quota/i.test(msg)) {
      throw new Error("Se terminó el cupo gratis de hoy. Mañana se renueva, o usá otra IA.");
    }
    if (/flagged/i.test(msg)) throw new Error(MARCADA);
    if (r.status === 401 || r.status === 403) {
      throw new Error("La clave de Cloudflare no es válida. Volvé a conectarla en el Paso 1 · Conectar IAs.");
    }
    throw new Error(msg ? `La IA gratis respondió: ${msg}` : "La IA gratis no pudo generar la foto.");
  }
  const buf = Buffer.from(data.result.image as string, "base64");
  const contentType = buf[0] === 0x89 ? "image/png" : "image/jpeg";
  return {
    datos: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer,
    contentType,
  };
}
