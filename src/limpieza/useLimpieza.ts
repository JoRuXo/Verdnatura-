import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { firmarFotosLimpieza, olvidarFotosFirmadas, subirFotoLimpieza } from "./fotos";
import {
  aEstado,
  codigoDeError,
  deFila,
  ErrorLimpieza,
  esUuid,
  motivoSinPermiso,
  puntoDeFila,
  puntosDe,
  quedaPorReintentar,
  semanaActual,
  type CodigoError,
  type Limpieza,
  type Punto,
  type Resultado,
} from "./modelo";

// Datos de Limpieza. Todas las claves empiezan por "limpieza": el tiempo real
// (src/lib/tiempoReal.ts) las relee todas cuando cambian limpiezas o resultados.

export const CLAVE_LIMPIEZA = ["limpieza"] as const;
export const claveSemana = (semana: string) => ["limpieza", "semana", semana] as const;
export const claveFicha = (id: string) => ["limpieza", "ficha", id] as const;
// Fuera de "limpieza" a propósito: el tiempo real no debe volver a llamar a preparar_semana()
const clavePreparar = (semana: string) => ["limpieza-preparar", semana] as const;

const SELECCION = "*, coches(*), limpieza_resultados(*)";

// ---------------------------------------------------------------------------
// Lectura
// ---------------------------------------------------------------------------

export type DatosSemana = { semana: string; limpiezas: Limpieza[]; puntos: Punto[]; cochesActivos: number };

/** Limpiezas de este martes y las pendientes o rechazadas de cualquier semana, con los puntos activos. */
async function leerSemana(semana: string): Promise<DatosSemana> {
  const [limpiezas, puntos, coches] = await Promise.all([
    supabase.from("limpiezas").select(SELECCION).or(`semana.eq.${semana},estado.in.(pendiente,rechazada)`),
    supabase.from("limpieza_puntos").select("*").eq("activo", true),
    supabase.from("coches").select("id", { count: "exact", head: true }).eq("activo", true),
  ]);
  if (limpiezas.error) throw limpiezas.error;
  if (puntos.error) throw puntos.error;
  if (coches.error) throw coches.error;
  return {
    semana,
    limpiezas: (limpiezas.data ?? []).map(deFila),
    puntos: (puntos.data ?? []).map(puntoDeFila),
    cochesActivos: coches.count ?? 0,
  };
}

/** Esta semana: se vuelve a leer al cambiar de martes (la clave lleva la semana). */
export function useSemana() {
  const semana = semanaActual();
  return useQuery({ queryKey: claveSemana(semana), queryFn: () => leerSemana(semana), staleTime: 15_000 });
}

/**
 * Al abrir Limpieza se llama a preparar_semana() (respaldo del pg_cron de los
 * martes): crea las limpiezas de este martes que falten. No bloquea nada; si
 * falla, solo se apunta en la consola (Esta semana avisa si además no hay filas).
 */
export function usePrepararSemana() {
  const queryClient = useQueryClient();
  const semana = semanaActual();
  const consulta = useQuery({
    queryKey: clavePreparar(semana),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("preparar_semana");
      if (error) throw error;
      if (data > 0) await queryClient.invalidateQueries({ queryKey: ["limpieza", "semana"] });
      return data;
    },
    staleTime: Infinity,
    retry: 1,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  useEffect(() => {
    if (consulta.error) console.warn("No se ha podido preparar la semana de Limpieza", consulta.error);
  }, [consulta.error]);
  return consulta;
}

export type DatosFicha = { limpieza: Limpieza; puntos: Punto[] } | null;

/** Una limpieza con su coche, sus resultados y sus puntos (null si no existe o no se puede ver). */
async function leerFicha(id: string): Promise<DatosFicha> {
  if (!esUuid(id)) return null;
  const { data, error } = await supabase.from("limpiezas").select(SELECCION).eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const limpieza = deFila(data);
  const puntos = await supabase
    .from("limpieza_puntos")
    .select("*")
    .eq("activo", true)
    .or(`coche_id.is.null,coche_id.eq.${limpieza.cocheId}`);
  if (puntos.error) throw puntos.error;
  // Si no se pueden firmar las fotos, la ficha se ve igual (sin miniaturas)
  await firmarFotosLimpieza(limpieza.resultados.flatMap((r) => (r.rutaFoto ? [r.rutaFoto] : []))).catch((e) =>
    console.warn("No se han podido pedir las fotos", e),
  );
  return { limpieza, puntos: puntosDe(limpieza.cocheId, (puntos.data ?? []).map(puntoDeFila)) };
}

export function useFicha(id: string) {
  return useQuery({ queryKey: claveFicha(id), queryFn: () => leerFicha(id), staleTime: 15_000 });
}

// ---------------------------------------------------------------------------
// Escritura
// ---------------------------------------------------------------------------

/**
 * Guarda lo hecho en un punto. Solo manda las columnas que cambian: marcar una
 * casilla no borra la foto. Si la RLS no deja escribir, devuelve 0 filas: se
 * trata como falta de permiso (TEXTOS §8, nota 1).
 */
export async function guardarResultado(limpiezaId: string, puntoId: string, cambios: { hecho: boolean; ruta_foto?: string }): Promise<Resultado> {
  const { data, error } = await supabase
    .from("limpieza_resultados")
    .upsert({ limpieza_id: limpiezaId, punto_id: puntoId, ...cambios }, { onConflict: "limpieza_id,punto_id" })
    .select("punto_id, hecho, ruta_foto");
  if (error) throw error;
  if (!data?.length) throw new ErrorLimpieza("sin_permiso");
  return { puntoId: data[0].punto_id, hecho: data[0].hecho, rutaFoto: data[0].ruta_foto };
}

/**
 * Código de un fallo al tocar una limpieza desde la ficha. Si la base de datos
 * solo dice «sin permiso» (RLS, 403 de Storage o 0 filas), se vuelve a leer la
 * limpieza para dar el motivo de verdad: de otra persona o ya enviada.
 */
async function codigoEnFicha(error: unknown, limpiezaId: string, yo: string): Promise<CodigoError> {
  const codigo = codigoDeError(error);
  if (codigo !== "sin_permiso") return codigo;
  const { data, error: e } = await supabase.from("limpiezas").select("estado, limpiado_por").eq("id", limpiezaId).maybeSingle();
  if (e) return codigo;
  return motivoSinPermiso(data ? { estado: aEstado(data.estado), limpiadoPor: data.limpiado_por } : null, yo, "ficha");
}

/** «Marcar como limpio». La base de datos comprueba todo otra vez (trigger limpieza_reglas). */
export async function enviarLimpieza(id: string) {
  const { data, error } = await supabase.from("limpiezas").update({ estado: "enviada" }).eq("id", id).select("id");
  if (error) throw error;
  if (!data?.length) throw new ErrorLimpieza("sin_permiso");
}

/** Envía y deja la lista de Esta semana al día antes de volver a ella (el tiempo real la confirma). */
export function useEnviar(yo: string) {
  const queryClient = useQueryClient();
  return useCallback(
    async (id: string) => {
      try {
        await enviarLimpieza(id);
      } catch (e) {
        throw new ErrorLimpieza(await codigoEnFicha(e, id, yo));
      }
      const ahora = new Date().toISOString();
      queryClient.setQueryData<DatosSemana>(claveSemana(semanaActual()), (d) =>
        d ? { ...d, limpiezas: d.limpiezas.map((l) => (l.id === id ? { ...l, estado: "enviada", limpiadoEn: ahora, comentario: "" } : l)) } : d,
      );
      void queryClient.invalidateQueries({ queryKey: CLAVE_LIMPIEZA });
    },
    [queryClient, yo],
  );
}

// ---------------------------------------------------------------------------
// Guardados en curso (DISENO §3.5 y trampa T1)
// ---------------------------------------------------------------------------
// Viven aquí, fuera de los componentes: si el empleado sale de la ficha (o el
// móvil recarga la página al volver de la cámara), lo que ya había empezado
// termina igual. Si falla por falta de red, se reintenta solo al volver.

/** `intentos`: cuántas veces se ha intentado guardar (para no reintentar sin fin un fallo desconocido). */
export type Operacion =
  | { tipo: "casilla"; hecho: boolean; estado: "guardando" | "error"; codigo?: CodigoError; intentos: number }
  | { tipo: "foto"; archivo: File; vista: string; ruta?: string; estado: "subiendo" | "error"; codigo?: CodigoError; intentos: number };

/** Un guardado fallido que todavía se puede reintentar (sin red, o un fallo pasajero con intentos de sobra). */
export const sePuedeReintentarOp = (op: Operacion) => op.estado === "error" && quedaPorReintentar(op.codigo, op.intentos);

type Operaciones = ReadonlyMap<string, Operacion>;
const NINGUNA: Operaciones = new Map();
const operaciones = new Map<string, Operaciones>();
const reintentos = new Map<string, () => void>();
const oyentes = new Set<() => void>();

const suscribir = (f: () => void) => {
  oyentes.add(f);
  return () => {
    oyentes.delete(f);
  };
};

const soltarVista = (op: Operacion | undefined) => {
  if (op?.tipo === "foto") URL.revokeObjectURL?.(op.vista);
};

function poner(limpiezaId: string, puntoId: string, op: Operacion | null) {
  const nuevas = new Map(operaciones.get(limpiezaId) ?? NINGUNA);
  const antes = nuevas.get(puntoId);
  if (antes?.tipo === "foto" && (op?.tipo !== "foto" || op.vista !== antes.vista)) soltarVista(antes);
  if (op) nuevas.set(puntoId, op);
  else {
    nuevas.delete(puntoId);
    reintentos.delete(`${limpiezaId}/${puntoId}`);
  }
  operaciones.set(limpiezaId, nuevas);
  oyentes.forEach((f) => f());
}

/** Lo que se perdería al salir: algo guardándose o un fallo que se puede reintentar. */
export const hayCambiosSinGuardar = (ops: Operaciones) =>
  [...ops.values()].some((op) => op.estado === "guardando" || op.estado === "subiendo" || sePuedeReintentarOp(op));

export const hayGuardadosEnCurso = (ops: Operaciones) => [...ops.values()].some((op) => op.estado === "guardando" || op.estado === "subiendo");

/**
 * Al cerrar sesión se olvida todo lo de esta persona: guardados pendientes,
 * reintentos, vistas previas de fotos y enlaces firmados. (La caché de consultas
 * ya la vacía `ProveedorSesion`.)
 */
export function vaciarLimpiezaLocal() {
  for (const ops of operaciones.values()) for (const op of ops.values()) soltarVista(op);
  operaciones.clear();
  reintentos.clear();
  olvidarFotosFirmadas();
  oyentes.forEach((f) => f());
}

supabase.auth?.onAuthStateChange?.((evento) => {
  if (evento === "SIGNED_OUT") vaciarLimpiezaLocal();
});

// Solo se reintenta solo lo que falló por falta de red, al volver la red
if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    for (const [clave, reintentar] of [...reintentos]) {
      const [limpiezaId, puntoId] = clave.split("/");
      const op = operaciones.get(limpiezaId)?.get(puntoId);
      if (op?.estado === "error" && op.codigo === "sin_conexion") reintentar();
    }
  });
}

type AlTerminar = (ok: boolean, codigo?: CodigoError) => void;

/** Guardados de una ficha: marcar un punto, subir su foto y reintentar. */
export function useOperaciones(limpiezaId: string, yo: string) {
  const queryClient = useQueryClient();
  const ops = useSyncExternalStore(suscribir, () => operaciones.get(limpiezaId) ?? NINGUNA);

  const acciones = useMemo(() => {
    // Una lectura de la ficha que empezó antes de guardar traería lo de antes y pisaría
    // lo guardado: se cancela, se pone lo guardado y se vuelve a leer
    const guardado = async (r: Resultado) => {
      await queryClient.cancelQueries({ queryKey: claveFicha(limpiezaId) });
      queryClient.setQueryData<DatosFicha>(claveFicha(limpiezaId), (d) =>
        d ? { ...d, limpieza: { ...d.limpieza, resultados: [...d.limpieza.resultados.filter((x) => x.puntoId !== r.puntoId), r] } } : d,
      );
      void queryClient.invalidateQueries({ queryKey: claveFicha(limpiezaId) });
      void queryClient.invalidateQueries({ queryKey: ["limpieza", "semana"] });
    };
    // Si la base de datos lo rechaza (ya enviada, de otra persona, sin permiso…), se
    // relee la ficha para que salga la banda que toque
    const fallo = (codigo: CodigoError, intentos: number) => {
      if (!quedaPorReintentar(codigo, intentos)) void queryClient.invalidateQueries({ queryKey: claveFicha(limpiezaId) });
    };

    const marcar = (puntoId: string, hecho: boolean, alTerminar?: AlTerminar) => {
      let intentos = 0;
      const hacer = async () => {
        intentos += 1;
        poner(limpiezaId, puntoId, { tipo: "casilla", hecho, estado: "guardando", intentos });
        try {
          await guardado(await guardarResultado(limpiezaId, puntoId, { hecho }));
          poner(limpiezaId, puntoId, null);
          alTerminar?.(true);
        } catch (e) {
          const codigo = await codigoEnFicha(e, limpiezaId, yo);
          poner(limpiezaId, puntoId, { tipo: "casilla", hecho, estado: "error", codigo, intentos });
          fallo(codigo, intentos);
          alTerminar?.(false, codigo);
        }
      };
      reintentos.set(`${limpiezaId}/${puntoId}`, () => void hacer());
      return hacer();
    };

    /** La foto marca el punto: sube, guarda la ruta y `hecho` en una sola operación. */
    const foto = (puntoId: string, archivo: File, alTerminar?: AlTerminar) => {
      const vista = URL.createObjectURL(archivo);
      let ruta: string | undefined;
      let intentos = 0;
      const hacer = async () => {
        intentos += 1;
        poner(limpiezaId, puntoId, { tipo: "foto", archivo, vista, ruta, estado: "subiendo", intentos });
        try {
          // Si ya se subió y falló al guardar, no se sube otra vez
          ruta ??= await subirFotoLimpieza(limpiezaId, archivo);
          const r = await guardarResultado(limpiezaId, puntoId, { hecho: true, ruta_foto: ruta });
          await firmarFotosLimpieza([ruta]).catch((e) => console.warn("No se ha podido pedir la foto", e));
          await guardado(r);
          poner(limpiezaId, puntoId, null);
          alTerminar?.(true);
        } catch (e) {
          const codigo = await codigoEnFicha(e, limpiezaId, yo);
          poner(limpiezaId, puntoId, { tipo: "foto", archivo, vista, ruta, estado: "error", codigo, intentos });
          fallo(codigo, intentos);
          alTerminar?.(false, codigo);
        }
      };
      reintentos.set(`${limpiezaId}/${puntoId}`, () => void hacer());
      return hacer();
    };

    const reintentar = (puntoId: string) => reintentos.get(`${limpiezaId}/${puntoId}`)?.();

    /** Al salir de la ficha se olvidan los fallos que no se pueden reintentar (no hay nada que perder). */
    const olvidarFallosFinales = () => {
      for (const [puntoId, op] of operaciones.get(limpiezaId) ?? NINGUNA) {
        if (op.estado === "error" && !sePuedeReintentarOp(op)) poner(limpiezaId, puntoId, null);
      }
    };

    return { marcar, foto, reintentar, olvidarFallosFinales };
  }, [queryClient, limpiezaId, yo]);

  return { ops, ...acciones };
}

// ---------------------------------------------------------------------------
// Red
// ---------------------------------------------------------------------------

const suscribirRed = (f: () => void) => {
  window.addEventListener("online", f);
  window.addEventListener("offline", f);
  return () => {
    window.removeEventListener("online", f);
    window.removeEventListener("offline", f);
  };
};

/**
 * Si el dispositivo tiene red. No es lo mismo que el indicador de tiempo real
 * (que mide el canal de avisos): aquí importa si se puede guardar.
 */
export const useEnLinea = () =>
  useSyncExternalStore(
    suscribirRed,
    () => navigator.onLine,
    () => true,
  );
