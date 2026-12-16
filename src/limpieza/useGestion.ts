import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { cocheDeFila, codigoDeError, ErrorLimpieza, MENSAJES, puntoDeFila, semanaActual, type Coche, type FilaCoche, type Punto } from "./modelo";

// Datos de Gestión (solo admin): coches y puntos de la lista de limpieza.
// Archivo propio de la fase 5 (paso 5.2): no toca modelo.ts ni useLimpieza.ts.
// La clave empieza por "limpieza": el tiempo real (src/lib/tiempoReal.ts) la relee
// junto con el resto de Limpieza. Las reglas de verdad están en la base de datos:
// solo es_admin() puede crear o cambiar coches y puntos, y no hay política de
// borrado (dar de baja es activo = false; el historial se conserva).

export const CLAVE_GESTION = ["limpieza", "gestion"] as const;
const claveGestion = (semana: string) => [...CLAVE_GESTION, semana] as const;

// ---------------------------------------------------------------------------
// Filas
// ---------------------------------------------------------------------------

/** El coche con sus notas (el `Coche` de modelo.ts no las lleva: no se ven fuera de Gestión). */
export type CocheGestion = Coche & { notas: string };

/** Las notas vienen de su propia tabla, `coches_notas`, que solo lee y escribe el administrador. */
const cocheGestionDeFila = (f: FilaCoche, notas: string): CocheGestion => ({ ...cocheDeFila(f), notas });

export type DatosGestion = {
  coches: CocheGestion[];
  puntos: Punto[];
  /** Limpiezas sin enviar (pendientes o rechazadas, de cualquier martes) de cada coche: la baja avisa (D6). */
  limpiezasAbiertas: ReadonlyMap<string, number>;
};

// ---------------------------------------------------------------------------
// Orden (lógica pura)
// ---------------------------------------------------------------------------

/** Por `orden` y, a igual orden, por nombre: igual que `puntosDe` de modelo.ts. */
export const porOrden = (a: { orden: number; nombre: string }, b: { orden: number; nombre: string }) =>
  a.orden - b.orden || a.nombre.localeCompare(b.nombre, "es");

/** La lista con `id` un puesto más arriba (-1) o más abajo (+1). Si no se puede, la misma lista. */
export function mover<T extends { id: string }>(lista: T[], id: string, paso: -1 | 1): T[] {
  const i = lista.findIndex((x) => x.id === id);
  const j = i + paso;
  if (i < 0 || j < 0 || j >= lista.length) return lista;
  const nueva = [...lista];
  [nueva[i], nueva[j]] = [nueva[j], nueva[i]];
  return nueva;
}

/**
 * Valores de `orden` para una lista ya colocada como se quiere. Reutiliza los
 * valores que tenía (así no se mezcla con otras listas: los puntos comunes y los
 * de un coche se ordenan juntos en la ficha) y quita los repetidos. Devuelve solo
 * lo que cambia: al subir o bajar uno, normalmente dos filas.
 */
export function cambiosDeOrden(lista: { id: string; orden: number }[]): { id: string; orden: number }[] {
  const valores = lista.map((x) => x.orden).sort((a, b) => a - b);
  for (let i = 1; i < valores.length; i++) if (valores[i] <= valores[i - 1]) valores[i] = valores[i - 1] + 1;
  return lista.flatMap((x, i) => (x.orden === valores[i] ? [] : [{ id: x.id, orden: valores[i] }]));
}

/** La lista con esos valores de `orden` puestos y colocada (para verlo al momento y para deshacerlo si falla). */
export function conOrden<T extends { id: string; orden: number; nombre: string }>(lista: T[], cambios: { id: string; orden: number }[]): T[] {
  const ordenes = new Map(cambios.map((x) => [x.id, x.orden]));
  return lista.map((x) => ({ ...x, orden: ordenes.get(x.id) ?? x.orden })).sort(porOrden);
}

/** El `orden` que tienen ahora las filas que van a cambiar: lo que se restaura si no se guarda. */
export const ordenActual = (lista: { id: string; orden: number }[], cambios: { id: string }[]) =>
  lista.filter((x) => cambios.some((c) => c.id === x.id)).map(({ id, orden }) => ({ id, orden }));

/** Orden para lo que se añade o vuelve de la baja: al final. */
export const siguienteOrden = (lista: { orden: number }[]) => (lista.length ? Math.max(...lista.map((x) => x.orden)) + 1 : 0);

// ---------------------------------------------------------------------------
// Lectura
// ---------------------------------------------------------------------------

async function leerGestion(): Promise<DatosGestion> {
  const [coches, notas, puntos, abiertas] = await Promise.all([
    supabase.from("coches").select("*"),
    supabase.from("coches_notas").select("coche_id, notas"),
    supabase.from("limpieza_puntos").select("*"),
    supabase.from("limpiezas").select("coche_id").in("estado", ["pendiente", "rechazada"]),
  ]);
  if (coches.error) throw coches.error;
  // Sin las notas no se enseña nada: saldrían vacías y, al escribir una, se perderían las de verdad sin haberlas visto
  if (notas.error) throw notas.error;
  if (puntos.error) throw puntos.error;
  if (abiertas.error) throw abiertas.error;
  const notasDe = new Map((notas.data ?? []).map((n) => [n.coche_id, n.notas]));
  const limpiezasAbiertas = new Map<string, number>();
  for (const { coche_id } of abiertas.data ?? []) limpiezasAbiertas.set(coche_id, (limpiezasAbiertas.get(coche_id) ?? 0) + 1);
  return {
    // Un coche sin fila en coches_notas es un coche sin notas
    coches: (coches.data ?? []).map((f) => cocheGestionDeFila(f, notasDe.get(f.id) ?? "")).sort(porOrden),
    puntos: (puntos.data ?? []).map(puntoDeFila).sort(porOrden),
    limpiezasAbiertas,
  };
}

/** Todos los coches (también los de baja) y todos los puntos. La clave lleva la semana, como Esta semana. */
export function useGestion() {
  const semana = semanaActual();
  return useQuery({ queryKey: claveGestion(semana), queryFn: leerGestion, staleTime: 15_000 });
}

/**
 * Para después de guardar: `poner` cambia lo que se ve al momento (subir, bajar,
 * «Pide foto») y `releer` vuelve a leer todo Limpieza, también Esta semana, que
 * enseña el nombre y si el coche está de baja.
 */
export function useCacheGestion() {
  const queryClient = useQueryClient();
  return useMemo(() => {
    const clave = () => claveGestion(semanaActual());
    return {
      poner: async (cambio: (d: DatosGestion) => DatosGestion) => {
        await queryClient.cancelQueries({ queryKey: clave() });
        queryClient.setQueryData<DatosGestion>(clave(), (d) => (d ? cambio(d) : d));
      },
      releer: () => queryClient.invalidateQueries({ queryKey: ["limpieza"] }),
    };
  }, [queryClient]);
}

// ---------------------------------------------------------------------------
// Escritura
// ---------------------------------------------------------------------------

/**
 * Una escritura que la RLS deja en 0 filas no da error (TEXTOS §8, nota 1): se
 * pide la fila de vuelta y, si no llega, es falta de permiso.
 */
function primera<T>(r: { data: T[] | null; error: unknown }): T {
  if (r.error) throw r.error;
  if (!r.data?.length) throw new ErrorLimpieza("sin_permiso");
  return r.data[0];
}

export type DatosCoche = Pick<CocheGestion, "nombre" | "nombreEn" | "ilustracion" | "alias" | "notas">;

const sinEspacios = (d: DatosCoche): DatosCoche => ({
  nombre: d.nombre.trim(),
  nombreEn: d.nombreEn.trim(),
  ilustracion: d.ilustracion,
  alias: d.alias.trim(),
  notas: d.notas.trim(),
});

/**
 * guardar_coche() guarda el coche y sus notas en una sola operación: o todo o nada.
 * `id` null es un alta. Solo devuelve el id, así que lo que se enseña es lo enviado.
 * Sin dibujo es null: la base de datos no admite "". Con las notas, null es no tocarlas y "" es vaciarlas.
 */
async function guardarCoche(id: string | null, d: Omit<DatosCoche, "notas"> & { notas: string | null }, orden?: number): Promise<string> {
  const { data, error } = await supabase.rpc("guardar_coche", {
    p_id: id,
    p_nombre: d.nombre,
    p_nombre_en: d.nombreEn,
    p_ilustracion: d.ilustracion,
    p_alias: d.alias,
    p_notas: d.notas,
    p_orden: orden,
  });
  if (error) throw error;
  return data;
}

export async function crearCoche(d: DatosCoche, orden: number): Promise<CocheGestion> {
  const datos = sinEspacios(d);
  return { ...datos, id: await guardarCoche(null, datos, orden), orden, activo: true };
}

/**
 * Al editar no cambian ni el orden ni si está de baja: se quedan los del coche que se tenía.
 * Las notas solo se mandan si han cambiado respecto a `coche`, el que se abrió: así no se
 * pisan las que otro administrador haya guardado entre medias.
 */
export async function editarCoche(coche: CocheGestion, d: DatosCoche): Promise<CocheGestion> {
  const datos = sinEspacios(d);
  const mismasNotas = datos.notas === coche.notas.trim();
  await guardarCoche(coche.id, { ...datos, notas: mismasNotas ? null : datos.notas });
  return { ...coche, ...datos, notas: mismasNotas ? coche.notas : datos.notas };
}

/** Dar de baja (activo = false) o volver a dar de alta. No se borra nada: el historial y las notas se conservan. */
export async function cambiarActivoCoche(coche: CocheGestion, activo: boolean, orden?: number): Promise<CocheGestion> {
  const cambios = orden === undefined ? { activo } : { activo, orden };
  return cocheGestionDeFila(primera(await supabase.from("coches").update(cambios).eq("id", coche.id).select("*")), coche.notas);
}

export type DatosPunto = Pick<Punto, "nombre" | "nombreEn" | "zona" | "pideFoto">;

// Sin zona es null: la base de datos no admite ""
const filaPunto = (d: DatosPunto) => ({ nombre: d.nombre.trim(), nombre_en: d.nombreEn.trim(), zona: d.zona, pide_foto: d.pideFoto });

/** `cocheId` null: común a todos los coches. */
export async function crearPunto(d: DatosPunto, cocheId: string | null, orden: number): Promise<Punto> {
  const fila = { ...filaPunto(d), coche_id: cocheId, orden };
  return puntoDeFila(primera(await supabase.from("limpieza_puntos").insert(fila).select("*")));
}

/**
 * Cambia los nombres, la zona y si pide foto. A qué coche se aplica no se cambia: los
 * resultados ya guardados de ese punto son de los coches a los que se aplicaba.
 */
export async function editarPunto(id: string, d: DatosPunto): Promise<Punto> {
  return puntoDeFila(primera(await supabase.from("limpieza_puntos").update(filaPunto(d)).eq("id", id).select("*")));
}

export async function cambiarPideFoto(id: string, pideFoto: boolean): Promise<Punto> {
  return puntoDeFila(primera(await supabase.from("limpieza_puntos").update({ pide_foto: pideFoto }).eq("id", id).select("*")));
}

export async function cambiarActivoPunto(id: string, activo: boolean, orden?: number): Promise<Punto> {
  const cambios = orden === undefined ? { activo } : { activo, orden };
  return puntoDeFila(primera(await supabase.from("limpieza_puntos").update(cambios).eq("id", id).select("*")));
}

/**
 * Guarda el orden nuevo de una lista (solo las filas que cambian). Espera a que terminen
 * todas aunque alguna falle: así, al releer después, se ve lo que ha quedado de verdad.
 */
export async function guardarOrden(tabla: "coches" | "limpieza_puntos", cambios: { id: string; orden: number }[]) {
  const guardadas = await Promise.allSettled(
    cambios.map(async ({ id, orden }) =>
      tabla === "coches"
        ? primera(await supabase.from("coches").update({ orden }).eq("id", id).select("id"))
        : primera(await supabase.from("limpieza_puntos").update({ orden }).eq("id", id).select("id")),
    ),
  );
  const fallo = guardadas.find((g) => g.status === "rejected");
  if (fallo) throw fallo.reason;
}

/**
 * Tras dar de alta un coche (nuevo o de vuelta), se crea su limpieza de este
 * martes con preparar_semana(), para que salga ya en Esta semana. Si falla no
 * pasa nada: la crean el pg_cron del martes o la próxima vez que se abra Limpieza.
 */
export async function prepararSemanaTrasAlta() {
  const { error } = await supabase.rpc("preparar_semana");
  if (error) console.warn("No se ha podido preparar la semana de Limpieza", error);
}

// ---------------------------------------------------------------------------
// Ayudas de pantalla
// ---------------------------------------------------------------------------

/**
 * Pide llevar el foco a un elemento después de pintar (tras subir, bajar o cerrar
 * un diálogo, la fila puede haber cambiado de sitio y el navegador le quita el
 * foco). Se busca por selector; si no está, el segundo.
 */
export function useEnfocar() {
  const [pedido, setPedido] = useState<{ selector: string; otro?: string } | null>(null);
  useEffect(() => {
    if (!pedido) return;
    const el =
      document.querySelector<HTMLElement>(pedido.selector) ?? (pedido.otro ? document.querySelector<HTMLElement>(pedido.otro) : null);
    el?.focus();
    setPedido(null);
  }, [pedido]);
  return useCallback((selector: string, otro?: string) => setPedido({ selector, otro }), []);
}

/** Con algo escrito sin guardar o un guardado en curso, cerrar o recargar la pestaña avisa. */
export function useAvisoAlSalir(activo: boolean) {
  useEffect(() => {
    if (!activo) return;
    const avisar = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [activo]);
}

/**
 * Mensaje de un fallo al guardar en Gestión (TEXTOS §7 y §8): nunca el texto de la
 * base de datos. Sin red o sin permiso, su mensaje; si no, el de Gestión.
 */
export function mensajeGestion(error: unknown): string {
  const codigo = codigoDeError(error);
  if (codigo === "sin_conexion" || codigo === "sin_permiso") return MENSAJES[codigo];
  return "No se ha podido guardar. Revisa los datos y vuelve a probar.";
}
