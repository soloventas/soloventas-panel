import { prisma } from "./prisma";

// Claves de las IA que se usan dentro del panel. Se cargan una sola vez desde
// "Conectar IAs" (quedan guardadas en la base) o, si no, desde Vercel.
// - Cloudflare (fotos gratis): externalId = Account ID, accessToken = token.
// - fal.ai (videos y fotos pagas por uso): accessToken = clave.

export const CLAVE_CF = "ia-cloudflare";
export const CLAVE_FAL = "ia-fal";

export async function credencialesCF(): Promise<{ cuenta: string; token: string } | null> {
  const fila = await prisma.integracionRed
    .findUnique({ where: { clave: CLAVE_CF }, select: { externalId: true, accessToken: true } })
    .catch(() => null);
  const cuenta = fila?.externalId || process.env.CF_ACCOUNT_ID || "";
  const token = fila?.accessToken || process.env.CF_API_TOKEN || "";
  return cuenta && token ? { cuenta, token } : null;
}

export async function claveFal(): Promise<string | null> {
  const fila = await prisma.integracionRed
    .findUnique({ where: { clave: CLAVE_FAL }, select: { accessToken: true } })
    .catch(() => null);
  return fila?.accessToken || process.env.FAL_KEY || null;
}

// IA gratis de respaldo: cuando se termina el cupo de una, el panel usa la
// siguiente. Cada una guarda solo su clave (accessToken).
// - Groq (textos): console.groq.com · Gemini (textos): aistudio.google.com
// - Pollinations (fotos): enter.pollinations.ai
export const CLAVE_GROQ = "ia-groq";
export const CLAVE_GEMINI = "ia-gemini";
export const CLAVE_POLLINATIONS = "ia-pollinations";

const ENV: Record<string, string | undefined> = {
  [CLAVE_GROQ]: process.env.GROQ_API_KEY,
  [CLAVE_GEMINI]: process.env.GEMINI_API_KEY,
  [CLAVE_POLLINATIONS]: process.env.POLLINATIONS_KEY,
};

export async function claveDe(clave: string): Promise<string | null> {
  const fila = await prisma.integracionRed
    .findUnique({ where: { clave }, select: { accessToken: true } })
    .catch(() => null);
  return fila?.accessToken || ENV[clave] || null;
}

// Qué IA gratis están conectadas.
export async function iasGratis() {
  const [cloudflare, groq, gemini, pollinations] = await Promise.all([
    credencialesCF().then(Boolean),
    claveDe(CLAVE_GROQ).then(Boolean),
    claveDe(CLAVE_GEMINI).then(Boolean),
    claveDe(CLAVE_POLLINATIONS).then(Boolean),
  ]);
  return {
    cloudflare,
    groq,
    gemini,
    pollinations,
    // Hay alguna para fotos / para textos.
    fotos: cloudflare || pollinations,
    textos: cloudflare || groq || gemini,
  };
}

// El Account ID de Cloudflare son 32 letras y números (0-9, a-f).
export function cuentaCFValida(cuenta: string) {
  return /^[0-9a-f]{32}$/i.test(cuenta.trim());
}
