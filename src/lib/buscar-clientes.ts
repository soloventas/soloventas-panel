// "Buscar clientes": búsquedas oficiales de Instagram (API de Meta).
// - Hashtags: publicaciones destacadas y recientes de un hashtag. Meta permite
//   buscar hasta 30 hashtags distintos cada 7 días por cuenta.
// - Competencia: datos públicos y últimas publicaciones de una cuenta
//   profesional (empresa o creador).
// Meta no deja ver la lista de seguidores de otras cuentas ni seguir gente por
// la API: eso lo hace el supervisor a mano, con el tope diario del panel.

import { ErrorMeta, graphGet, obtenerIntegracion } from "./meta";

export const LIMITE_DIARIO = 30;

export type PublicacionIG = {
  id: string;
  caption: string;
  tipo: string;
  imagen: string | null;
  link: string;
  meGusta: number | null;
  comentarios: number | null;
  fecha: string | null;
  usuario?: string | null;
};

type MediaGraph = {
  id: string;
  caption?: string;
  media_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  like_count?: number;
  comments_count?: number;
  timestamp?: string;
  username?: string;
  children?: { data?: { media_url?: string }[] };
};

function aPublicacion(m: MediaGraph): PublicacionIG {
  return {
    id: m.id,
    caption: (m.caption || "").slice(0, 400),
    tipo: m.media_type || "",
    imagen: m.media_type === "VIDEO" ? m.thumbnail_url || null : m.media_url || m.children?.data?.[0]?.media_url || null,
    link: m.permalink || "",
    meGusta: typeof m.like_count === "number" ? m.like_count : null,
    comentarios: typeof m.comments_count === "number" ? m.comments_count : null,
    fecha: m.timestamp || null,
    usuario: m.username || null,
  };
}

export async function cuentaInstagram() {
  const ig = await obtenerIntegracion("instagram");
  if (!ig?.externalId || !ig.accessToken) {
    throw new ErrorMeta(
      "Falta conectar Instagram. Andá a Redes sociales → Instagram → Conectar (tiene que ser una cuenta profesional vinculada a tu página de Facebook)."
    );
  }
  return { id: ig.externalId, token: ig.accessToken };
}

// Traduce los errores de Meta a algo entendible.
export function explicarErrorMeta(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  if (/30 unique hashtags|hashtag.*limit|limit.*hashtag/i.test(msg)) {
    return "Instagram permite buscar hasta 30 hashtags distintos cada 7 días. Ya llegaste al tope: repetí hashtags que ya buscaste o esperá unos días.";
  }
  if (/Public Content Access/i.test(msg)) {
    return "SIN_REVISION";
  }
  if (/permission|permiso|Public Content|not authorized|\(#10\)|\(#200\)|OAuthException/i.test(msg)) {
    return `Instagram no dio permiso para esta búsqueda. Volvé a conectar Instagram en Redes sociales y aceptá todos los permisos. Si sigue igual, tu app de Meta necesita la función "Instagram Public Content Access". Detalle: ${msg}`;
  }
  if (/business_discovery|Cannot find User|cannot be found|no se encontr/i.test(msg)) {
    return "No se encontró esa cuenta, o no es una cuenta profesional (empresa o creador). Instagram solo muestra datos de cuentas profesionales.";
  }
  return msg;
}

export function limpiarHashtag(q: string) {
  return q
    .trim()
    .replace(/^#/, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "");
}

export function limpiarUsuario(u: string) {
  return u
    .trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
    .replace(/^@/, "")
    .replace(/[/?#].*$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9._]/g, "");
}

const CAMPOS_HASHTAG = "id,caption,media_type,media_url,permalink,like_count,comments_count,timestamp,children{media_url}";

export async function buscarHashtag(texto: string) {
  const tag = limpiarHashtag(texto);
  if (!tag) throw new ErrorMeta("Escribí un hashtag, por ejemplo: cafetera");
  const { id, token } = await cuentaInstagram();
  const busqueda = await graphGet("ig_hashtag_search", { user_id: id, q: tag, access_token: token });
  const hashtagId: string | undefined = busqueda?.data?.[0]?.id;
  if (!hashtagId) throw new ErrorMeta(`Instagram no tiene publicaciones con #${tag}.`);
  const [top, recientes] = await Promise.all([
    graphGet(`${hashtagId}/top_media`, { user_id: id, fields: CAMPOS_HASHTAG, limit: 30, access_token: token }),
    graphGet(`${hashtagId}/recent_media`, { user_id: id, fields: CAMPOS_HASHTAG, limit: 30, access_token: token }).catch(
      () => ({ data: [] })
    ),
  ]);
  return {
    hashtag: tag,
    destacadas: ((top?.data || []) as MediaGraph[]).map(aPublicacion),
    recientes: ((recientes?.data || []) as MediaGraph[]).map(aPublicacion),
  };
}

export async function verCompetidor(texto: string) {
  const usuario = limpiarUsuario(texto);
  if (!usuario) throw new ErrorMeta("Escribí el usuario de Instagram de la competencia, por ejemplo: @tiendacafe");
  const { id, token } = await cuentaInstagram();
  const campos = `business_discovery.username(${usuario}){username,name,biography,website,profile_picture_url,followers_count,follows_count,media_count,media.limit(25){id,caption,media_type,media_url,thumbnail_url,permalink,like_count,comments_count,timestamp,children{media_url}}}`;
  const data = await graphGet(id, { fields: campos, access_token: token });
  const b = data?.business_discovery;
  if (!b) throw new ErrorMeta("No se encontró esa cuenta.");
  const publicaciones = ((b.media?.data || []) as MediaGraph[]).map(aPublicacion);
  // Las que más interés generaron primero (comentarios pesan más: es gente que pregunta).
  publicaciones.sort((a, c) => (c.comentarios || 0) * 3 + (c.meGusta || 0) - ((a.comentarios || 0) * 3 + (a.meGusta || 0)));
  return {
    usuario: b.username as string,
    nombre: (b.name as string) || "",
    biografia: (b.biography as string) || "",
    web: (b.website as string) || "",
    foto: (b.profile_picture_url as string) || null,
    seguidores: typeof b.followers_count === "number" ? b.followers_count : null,
    siguiendo: typeof b.follows_count === "number" ? b.follows_count : null,
    cantidadPublicaciones: typeof b.media_count === "number" ? b.media_count : null,
    publicaciones,
  };
}

// Comienzo del día de hoy en Argentina (UTC-3, sin horario de verano).
export function inicioDeHoy() {
  const ahora = Date.now() - 3 * 3600 * 1000;
  const dia = Math.floor(ahora / 86400000) * 86400000;
  return new Date(dia + 3 * 3600 * 1000);
}
