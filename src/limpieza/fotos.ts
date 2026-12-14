import { supabase } from "@/integrations/supabase/client";
import { comprimirImagen } from "@/articulos/imagen";
import { ErrorLimpieza } from "./modelo";

// Fotos de Limpieza: bucket privado «fotos-limpieza» (10 MB, jpeg y webp; sin
// política de UPDATE: una foto no se sobrescribe, se sube otra). Mismo patrón
// que las fotos de artículos (src/articulos/modelo.ts): se firman en la
// consulta y se leen con `urlFotoLimpieza` al pintar.

export const BUCKET_FOTOS_LIMPIEZA = "fotos-limpieza";
/** Lo que admite el bucket. */
export const TIPOS_FOTO = ["image/jpeg", "image/webp"];
export const TAMANO_MAXIMO = 10 * 1024 * 1024;

// Enlaces más cortos que los de artículos (una semana): son fotos de trabajo y
// solo hacen falta mientras se mira la ficha. Se vuelven a pedir si les quedan
// menos de 10 minutos.
const VALIDEZ_S = 3600;
const MARGEN_MS = 10 * 60 * 1000;
const firmadas = new Map<string, { url: string; hasta: number }>();

/** Al cerrar sesión no se queda ningún enlace en memoria. */
export const olvidarFotosFirmadas = () => firmadas.clear();

/** Enlace para ver una foto ("" si aún no se ha pedido o no se ha podido firmar). */
export const urlFotoLimpieza = (ruta: string) => firmadas.get(ruta)?.url ?? "";

/**
 * Pide los enlaces de las fotos que aún no lo tienen o están a punto de caducar.
 * `otraVez`: los pide aunque haya uno guardado (una foto que no ha cargado: «Reintentar»).
 */
export async function firmarFotosLimpieza(rutas: string[], { otraVez = false } = {}) {
  const ahora = Date.now();
  const faltan = [...new Set(rutas.filter(Boolean))].filter((r) => otraVez || (firmadas.get(r)?.hasta ?? 0) < ahora + MARGEN_MS);
  for (let i = 0; i < faltan.length; i += 100) {
    const { data, error } = await supabase.storage.from(BUCKET_FOTOS_LIMPIEZA).createSignedUrls(faltan.slice(i, i + 100), VALIDEZ_S);
    if (error) throw error;
    for (const d of data) {
      if (!d.path) continue;
      if (d.signedUrl) firmadas.set(d.path, { url: d.signedUrl, hasta: ahora + VALIDEZ_S * 1000 });
      // Sin enlace nuevo, el de antes no se queda: es el que no ha cargado o está a punto de caducar
      else firmadas.delete(d.path);
    }
  }
}

/**
 * Comprime la foto en el móvil (1600 px, JPEG) y comprueba que el bucket la va a
 * admitir. Si el navegador no sabe abrirla (HEIC en un ordenador),
 * `comprimirImagen` devuelve el original: se para aquí con un error claro.
 */
export async function prepararFoto(archivo: File): Promise<Blob> {
  const datos = await comprimirImagen(archivo);
  if (!TIPOS_FOTO.includes(datos.type)) throw new ErrorLimpieza("formato_foto");
  if (datos.size > TAMANO_MAXIMO) throw new ErrorLimpieza("tamano_foto");
  return datos;
}

/** Cada foto va en la carpeta de su limpieza (la política de subida lo exige) con un nombre nuevo. */
export const rutaFotoNueva = (limpiezaId: string, tipo: string) =>
  `${limpiezaId}/${crypto.randomUUID()}.${tipo === "image/webp" ? "webp" : "jpg"}`;

/** Comprime y sube una foto a la carpeta de la limpieza. Devuelve su ruta. */
export async function subirFotoLimpieza(limpiezaId: string, archivo: File): Promise<string> {
  const datos = await prepararFoto(archivo);
  const ruta = rutaFotoNueva(limpiezaId, datos.type);
  const { error } = await supabase.storage.from(BUCKET_FOTOS_LIMPIEZA).upload(ruta, datos, {
    contentType: datos.type,
    cacheControl: "3600",
    upsert: false,
  });
  if (error) throw error;
  return ruta;
}
