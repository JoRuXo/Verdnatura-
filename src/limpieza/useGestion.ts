import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { cocheDeFila, codigoDeError, ErrorLimpieza, MENSAJES, puntoDeFila, semanaActual, type Coche, type FilaCoche, type Punto } from "./modelo";

// Datos de Gestión (solo admin): coches y puntos de la lista de limpieza.
// Archivo propio de la fase 5 (paso 5.2): no toca modelo.ts ni useLimpieza.ts.
// La clave empieza por "limpieza": el tiempo real (src/lib/tiempoReal.ts) la relee
// junto con el resto de Limpieza cuando cambian limpiezas, resultados, coches o puntos.
// Un cambio de notas también avisa: editar_coche() toca la fila del coche. Las reglas de verdad están en la base de datos:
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
 * lo que cambia: al subir o bajar uno, normalmente dos filas. Es para verlo al
 * momento: al guardar, guardar_orden() hace el mismo reparto en el servidor.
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

/**
 * Cambia solo esos campos de una fila, sobre lo que haya ahora en la caché. Nunca se pone la
 * fila entera que se tenía: otro administrador puede haber cambiado el resto entre medias.
 */
export const conCambios = <T extends { id: string; orden: number; nombre: string }>(lista: T[], id: string, cambios: Partial<T>): T[] =>
  lista.map((x) => (x.id === id ? { ...x, ...cambios } : x)).sort(porOrden);

/** Añade lo recién creado, salvo que una relectura lo haya traído ya. */
export const conNuevo = <T extends { id: string; orden: number; nombre: string }>(lista: T[], nuevo: T): T[] =>
  lista.some((x) => x.id === nuevo.id) ? lista : [...lista, nuevo].sort(porOrden);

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

/** Los campos de `ahora` que no son los de `antes`, lo que se abrió. */
const loQueCambia = <T extends object>(antes: T, ahora: T): Partial<T> =>
  Object.fromEntries(Object.entries(ahora).filter(([campo, valor]) => valor !== antes[campo as keyof T])) as Partial<T>;

/**
 * guardar_coche() crea el coche y sus notas en una sola operación: o todo o nada. Solo
 * devuelve el id, así que lo que se enseña es lo enviado. Sin dibujo es null: no admite "".
 */
export async function crearCoche(d: DatosCoche, orden: number): Promise<CocheGestion> {
  const datos = sinEspacios(d);
  const { data, error } = await supabase.rpc("guardar_coche", {
    p_id: null,
    p_nombre: datos.nombre,
    p_nombre_en: datos.nombreEn,
    p_ilustracion: datos.ilustracion,
    p_alias: datos.alias,
    p_notas: datos.notas,
    p_orden: orden,
  });
  if (error) throw error;
  return { ...datos, id: data, orden, activo: true };
}

/**
 * Guarda solo los campos que han cambiado respecto a `coche`, el que se abrió, y los devuelve:
 * así no se pisa lo que otro administrador haya cambiado entre medias. Si los dos cambian el
 * mismo campo, gana el último. Sin cambios no se escribe nada.
 */
export async function editarCoche(coche: CocheGestion, d: DatosCoche): Promise<Partial<DatosCoche>> {
  const cambios = loQueCambia(sinEspacios(coche), sinEspacios(d));
  if (!Object.keys(cambios).length) return cambios;
  const { error } = await supabase.rpc("editar_coche", {
    p_id: coche.id,
    // Lo que no cambia queda undefined y no viaja; "" en las notas es vaciarlas y null, sin dibujo
    p_cambios: { nombre: cambios.nombre, nombre_en: cambios.nombreEn, ilustracion: cambios.ilustracion, alias: cambios.alias, notas: cambios.notas },
  });
  if (error) throw error;
  return cambios;
}

type CambioActivo = { activo: boolean; orden?: number };

/**
 * Dar de baja (activo = false) o volver a dar de alta. No se borra nada: el historial y las
 * notas se conservan. Devuelve lo que ha cambiado.
 */
export async function cambiarActivoCoche(id: string, activo: boolean, orden?: number): Promise<CambioActivo> {
  const cambios = orden === undefined ? { activo } : { activo, orden };
  primera(await supabase.from("coches").update(cambios).eq("id", id).select("id"));
  return cambios;
}

/** Si el coche sigue de alta, preguntado a la base de datos: la pantalla puede no estar al día. */
export async function cocheSigueDeAlta(id: string): Promise<boolean> {
  const { data, error } = await supabase.from("coches").select("id").eq("id", id).eq("activo", true);
  if (error) throw error;
  return data.length > 0;
}

export type DatosPunto = Pick<Punto, "nombre" | "nombreEn" | "zona" | "pideFoto">;

// Sin zona es null: la base de datos no admite ""
const puntoSinEspacios = (d: DatosPunto): DatosPunto => ({ nombre: d.nombre.trim(), nombreEn: d.nombreEn.trim(), zona: d.zona, pideFoto: d.pideFoto });

/** `cocheId` null: común a todos los coches. */
export async function crearPunto(d: DatosPunto, cocheId: string | null, orden: number): Promise<Punto> {
  const { nombre, nombreEn, zona, pideFoto } = puntoSinEspacios(d);
  const fila = { nombre, nombre_en: nombreEn, zona, pide_foto: pideFoto, coche_id: cocheId, orden };
  return puntoDeFila(primera(await supabase.from("limpieza_puntos").insert(fila).select("*")));
}

/**
 * Cambia los nombres, la zona y si pide foto: como en `editarCoche`, solo lo que ha cambiado
 * respecto a `punto`, el que se abrió. A qué coche se aplica no se cambia: los resultados ya
 * guardados de ese punto son de los coches a los que se aplicaba.
 */
export async function editarPunto(punto: Punto, d: DatosPunto): Promise<Partial<DatosPunto>> {
  const cambios = loQueCambia(puntoSinEspacios(punto), puntoSinEspacios(d));
  if (!Object.keys(cambios).length) return cambios;
  const fila = { nombre: cambios.nombre, nombre_en: cambios.nombreEn, zona: cambios.zona, pide_foto: cambios.pideFoto };
  primera(await supabase.from("limpieza_puntos").update(fila).eq("id", punto.id).select("id"));
  return cambios;
}

export async function cambiarPideFoto(id: string, pideFoto: boolean) {
  primera(await supabase.from("limpieza_puntos").update({ pide_foto: pideFoto }).eq("id", id).select("id"));
}

export async function cambiarActivoPunto(id: string, activo: boolean, orden?: number): Promise<CambioActivo> {
  const cambios = orden === undefined ? { activo } : { activo, orden };
  primera(await supabase.from("limpieza_puntos").update(cambios).eq("id", id).select("id"));
  return cambios;
}

/**
 * Guarda el orden de una lista en una sola operación: o todo o nada. `ids` es la lista
 * entera, ya colocada; guardar_orden() reparte los valores como `cambiosDeOrden`.
 */
export async function guardarOrden(tabla: "coches" | "limpieza_puntos", ids: string[]) {
  const { error } = await supabase.rpc("guardar_orden", { p_tabla: tabla, p_ids: ids });
  if (error) throw error;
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
