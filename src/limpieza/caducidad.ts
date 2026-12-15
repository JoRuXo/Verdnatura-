import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { BUCKET_FOTOS_LIMPIEZA } from "./fotos";
import { diaEnAmsterdam } from "./modelo";
import { CLAVE_LIMPIEZA } from "./useLimpieza";

// Borrado de las fotos a los 90 días (FICHA §6 y §9, M6). Qué fotos caducan lo decide
// `fotos_caducadas()` en la base de datos; aquí solo se borran del bucket y después se
// vacía su ruta con `vaciar_fotos()`. Solo el jefe, en segundo plano: si algo falla, la
// sección se usa igual y lo que haya quedado vuelve a salir en `fotos_caducadas()` otro día.

/** Fotos por petición. */
export const LOTE_FOTOS = 100;
/** Archivos que se piden como mucho al mirar una carpeta (cada limpieza tiene la suya). */
const TOPE_CARPETA = 1000;

const enLotes = <T,>(cosas: T[], tamano: number) =>
  Array.from({ length: Math.ceil(cosas.length / tamano) }, (_, i) => cosas.slice(i * tamano, (i + 1) * tamano));

const partir = (ruta: string) => {
  const i = ruta.lastIndexOf("/");
  return { carpeta: ruta.slice(0, Math.max(i, 0)), archivo: ruta.slice(i + 1) };
};

/**
 * De las fotos que `remove()` no ha confirmado, cuáles siguen en el bucket. Con la duda
 * (carpeta demasiado llena) se da por hecho que siguen: su ruta no se vacía.
 */
async function lasQueSiguen(rutas: string[]): Promise<Set<string>> {
  const siguen = new Set<string>();
  for (const carpeta of new Set(rutas.map((r) => partir(r).carpeta))) {
    const { data, error } = await supabase.storage.from(BUCKET_FOTOS_LIMPIEZA).list(carpeta, { limit: TOPE_CARPETA });
    if (error) throw error;
    const hay = new Set(data.map((f) => f.name));
    for (const ruta of rutas) {
      const p = partir(ruta);
      if (p.carpeta === carpeta && (hay.has(p.archivo) || data.length >= TOPE_CARPETA)) siguen.add(ruta);
    }
  }
  return siguen;
}

/**
 * Borra un lote del bucket y vacía las rutas de las fotos que ya no están.
 *
 * `remove()` no da error por una ruta que no existe ni por una que la RLS no deja borrar:
 * en los dos casos devuelve solo las que ha borrado. Por eso las que faltan en la
 * respuesta se buscan en su carpeta: si no están (ya las borró otro administrador, u
 * otro día falló `vaciar_fotos()`), se vacía su ruta; si están, no se toca.
 */
async function borrarLote(rutas: string[]) {
  const { data, error } = await supabase.storage.from(BUCKET_FOTOS_LIMPIEZA).remove(rutas);
  if (error) throw error;
  const borradas = new Set(data.map((f) => f.name));
  const dudosas = rutas.filter((r) => !borradas.has(r));
  const siguen = dudosas.length ? await lasQueSiguen(dudosas) : new Set<string>();
  const fuera = rutas.filter((r) => !siguen.has(r));
  let vaciadas = 0;
  if (fuera.length) {
    const r = await supabase.rpc("vaciar_fotos", { rutas: fuera });
    if (r.error) throw r.error;
    vaciadas = r.data ?? 0;
  }
  return { vaciadas, sinBorrar: siguen.size };
}

export type ResultadoCaducidad = {
  /** Resultados cuya ruta se ha vaciado. */
  vaciadas: number;
  /** Fotos que siguen en el bucket: no se han podido borrar y su ruta no se ha tocado. */
  sinBorrar: number;
  /** Lotes (o la lista) que han fallado. */
  fallos: number;
};

/** Borra las fotos caducadas. Nunca lanza: un fallo se apunta en la consola y se sigue con el lote siguiente. */
export async function borrarFotosCaducadas(): Promise<ResultadoCaducidad> {
  const total: ResultadoCaducidad = { vaciadas: 0, sinBorrar: 0, fallos: 0 };
  const fallo = (error: unknown) => {
    total.fallos += 1;
    console.warn("No se han podido borrar algunas fotos caducadas de Limpieza. Se volverá a intentar otro día.", error);
  };
  const vistas = new Set<string>();
  try {
    // La API devuelve como mucho 1.000 filas: se pregunta otra vez hasta que no salga ninguna nueva
    for (;;) {
      const { data, error } = await supabase.rpc("fotos_caducadas");
      if (error) throw error;
      const nuevas = (Array.isArray(data) ? data : []).filter((r) => r && !vistas.has(r));
      if (!nuevas.length) break;
      nuevas.forEach((r) => vistas.add(r));
      for (const lote of enLotes(nuevas, LOTE_FOTOS)) {
        try {
          const r = await borrarLote(lote);
          total.vaciadas += r.vaciadas;
          total.sinBorrar += r.sinBorrar;
        } catch (e) {
          fallo(e);
        }
      }
    }
  } catch (e) {
    fallo(e);
  }
  if (total.sinBorrar) console.warn(`Fotos caducadas de Limpieza que siguen en el bucket porque no se han podido borrar: ${total.sinBorrar}.`);
  return total;
}

/**
 * Al abrir Limpieza el jefe, una vez por sesión (y otra cada día si la app se queda
 * abierta: así se reintenta lo que falló). No devuelve nada: la pantalla no la espera.
 */
export function useBorrarFotosCaducadas(yo: { id: string; rol: string }) {
  const queryClient = useQueryClient();
  useQuery({
    // Fuera de "limpieza", como preparar_semana(): el tiempo real no debe repetirlo
    queryKey: ["limpieza-caducidad", yo.id, diaEnAmsterdam(new Date())],
    enabled: yo.rol === "admin",
    queryFn: async () => {
      const r = await borrarFotosCaducadas();
      if (r.vaciadas) void queryClient.invalidateQueries({ queryKey: CLAVE_LIMPIEZA });
      return r;
    },
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}
