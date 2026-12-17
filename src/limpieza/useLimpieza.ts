import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { antesDeSalir } from "@/auth/antesDeSalir";
import { firmarFotosLimpieza, olvidarFotosFirmadas, subirFotoLimpieza } from "./fotos";
import { clavePorRevisar, noContar, volverAContar, type Quien } from "./contador";
import { avisoArriba, BOTON_AVISO, DURACION_FALLO_MS } from "./avisos";
import {
  aEstado,
  codigoDeError,
  COLUMNAS_COCHE,
  deFila,
  ErrorLimpieza,
  esUuid,
  MENSAJES,
  motivoSinPermiso,
  puntoDeFila,
  puntosDe,
  quedaPorReintentar,
  reasignarCambioLaLimpieza,
  esPropia,
  esSuya,
  sePuedeEditar,
  sePuedeReasignar,
  semanaActual,
  type CodigoError,
  type Limpieza,
  type Persona,
  type Punto,
  type Resultado,
} from "./modelo";

// Datos de Limpieza. Todas las claves empiezan por "limpieza": el tiempo real
// (src/lib/tiempoReal.ts) las relee todas cuando cambian limpiezas, resultados, coches o puntos.

export const CLAVE_LIMPIEZA = ["limpieza"] as const;
export const claveSemana = (semana: string) => ["limpieza", "semana", semana] as const;
export const claveFicha = (id: string) => ["limpieza", "ficha", id] as const;
export const claveCola = ["limpieza", "cola"] as const;
export const claveRevision = (id: string) => ["limpieza", "revision", id] as const;
// Fuera de "limpieza" a propósito: el tiempo real no debe volver a llamar a preparar_semana()
const clavePreparar = (semana: string) => ["limpieza-preparar", semana] as const;

const SELECCION = `*, coches(${COLUMNAS_COCHE}), limpieza_resultados(*)` as const;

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
// Revisión del jefe (DISENO §4)
// ---------------------------------------------------------------------------

/** Las enviadas, con sus resultados (para contar las fotos). El orden lo pone `colaRevision`. */
async function leerCola(): Promise<Limpieza[]> {
  const { data, error } = await supabase.from("limpiezas").select(SELECCION).eq("estado", "enviada");
  if (error) throw error;
  return (data ?? []).map(deFila);
}

export function useCola() {
  return useQuery({ queryKey: claveCola, queryFn: leerCola, staleTime: 15_000 });
}

export type DatosRevision = { limpieza: Limpieza; puntos: Punto[]; autor: string } | null;

/**
 * Una limpieza para revisar: con todos los puntos de su coche (también los dados de
 * baja, trampa T4), quién la limpió (de `limpieza_eventos.autor`, FICHA §6) y las
 * fotos ya firmadas. null si no existe o no se puede ver.
 */
async function leerRevision(id: string): Promise<DatosRevision> {
  if (!esUuid(id)) return null;
  const { data, error } = await supabase.from("limpiezas").select(SELECCION).eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const limpieza = deFila(data);
  const [puntos, eventos] = await Promise.all([
    supabase.from("limpieza_puntos").select("*").or(`coche_id.is.null,coche_id.eq.${limpieza.cocheId}`),
    supabase
      .from("limpieza_eventos")
      .select("autor")
      .eq("limpieza_id", id)
      .eq("accion", "enviada")
      .order("fecha", { ascending: false })
      .limit(1),
  ]);
  if (puntos.error) throw puntos.error;
  // Sin el nombre de quien limpió, la revisión se ve igual (sin «Limpió: …»)
  if (eventos.error) console.warn("No se ha podido leer quién la limpió", eventos.error);
  // Si no se pueden firmar las fotos, cada hueco lo dice y deja reintentar
  await firmarFotosLimpieza(limpieza.resultados.flatMap((r) => (r.rutaFoto ? [r.rutaFoto] : []))).catch((e) =>
    console.warn("No se han podido pedir las fotos", e),
  );
  return { limpieza, puntos: (puntos.data ?? []).map(puntoDeFila), autor: eventos.data?.[0]?.autor ?? "" };
}

export function useRevision(id: string) {
  return useQuery({ queryKey: claveRevision(id), queryFn: () => leerRevision(id), staleTime: 15_000 });
}

/**
 * Aprobar o rechazar el envío que se estaba mirando: solo si sigue enviada y es el mismo
 * envío (`limpiado_en`, tal como llegó de la base de datos: sin pasar por Date, que
 * perdería los microsegundos). Con 0 filas, `codigoEnRevision` busca el motivo.
 */
export async function revisarLimpieza(
  l: Pick<Limpieza, "id" | "limpiadoEn">,
  cambios: { estado: "aprobada" } | { estado: "rechazada"; comentario: string },
) {
  let q = supabase.from("limpiezas").update(cambios).eq("id", l.id).eq("estado", "enviada");
  if (l.limpiadoEn) q = q.eq("limpiado_en", l.limpiadoEn);
  const { data, error } = await q.select("id");
  if (error) throw error;
  if (!data?.length) throw new ErrorLimpieza("sin_permiso");
}

/**
 * Como `codigoEnFicha`, pero en la revisión: «sin permiso» (o 0 filas) de una que ya no
 * está enviada es `ya_revisada`; si está enviada otra vez, `reenviada`.
 */
async function codigoEnRevision(error: unknown, l: Pick<Limpieza, "id" | "limpiadoEn">, yo: string): Promise<CodigoError> {
  const codigo = codigoDeError(error);
  if (codigo !== "sin_permiso") return codigo;
  const { data, error: e } = await supabase.from("limpiezas").select("estado, limpiado_por, limpiado_en").eq("id", l.id).maybeSingle();
  if (e) return codigo;
  const ahora = data ? { estado: aEstado(data.estado), limpiadoPor: data.limpiado_por, limpiadoEn: data.limpiado_en } : null;
  return motivoSinPermiso(ahora, yo, "revision", l);
}

// Aprobar con «Deshacer» (D3, decidido por Alberto): la escritura se hace al acabar
// la espera, así «aprobada» sigue siendo definitiva. Las aprobaciones en espera viven
// aquí, fuera de las pantallas: el jefe pasa a la siguiente y la anterior se guarda igual.

/** Lo que dura el «Deshacer» del aviso antes de escribir la aprobación (5 segundos, D3; las pruebas lo acortan). */
export const ESPERA_APROBAR = { ms: 5000 };

/**
 * Al aparecer cada revisión, sus botones no hacen caso durante este rato: el segundo
 * toque de un doble clic en «Aprobar» caería en el coche siguiente (las pruebas lo quitan).
 */
export const GUARDA_REVISION = { ms: 600 };

type Espera = {
  temporizador: ReturnType<typeof setTimeout>;
  aviso: string | number;
  escribir: () => Promise<void>;
  /** La escritura, cuando ya ha empezado: desde ahí no se puede deshacer. */
  escritura?: Promise<void>;
};
const enEspera = new Map<string, Espera>();
let idsEnEspera: ReadonlySet<string> = new Set();
const oyentesEspera = new Set<() => void>();
const avisarEspera = () => {
  idsEnEspera = new Set(enEspera.keys());
  oyentesEspera.forEach((f) => f());
  vigilarSalida();
};
const suscribirEspera = (f: () => void) => {
  oyentesEspera.add(f);
  return () => {
    oyentesEspera.delete(f);
  };
};

// Cerrar o recargar la pestaña con una aprobación en espera la puede perder: el navegador avisa
const alSalirConEspera = (e: BeforeUnloadEvent) => {
  e.preventDefault();
  e.returnValue = "";
};
const vigilarSalida = () => {
  if (typeof window === "undefined") return;
  if (enEspera.size) window.addEventListener("beforeunload", alSalirConEspera);
  else window.removeEventListener("beforeunload", alSalirConEspera);
};

/** Ids de las limpiezas aprobadas que aún no se han terminado de escribir. */
export const useAprobacionesEnEspera = () => useSyncExternalStore(suscribirEspera, () => idsEnEspera);

/** Escribe ya las aprobaciones en espera, sin agotar el «Deshacer». Termina cuando están escritas (o han fallado). */
const escribirAprobaciones = () => Promise.all([...enEspera.values()].map((espera) => espera.escribir()));

// Al bloquear el móvil o cambiar de aplicación, el navegador puede parar los temporizadores
// o descartar la página: se escribe en cuanto deja de verse. Y antes de cerrar la sesión,
// porque después ya no hay permiso.
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void escribirAprobaciones();
  });
}
antesDeSalir(escribirAprobaciones);

/** Con la sesión ya cerrada (caducada o desde otra pestaña) no se puede escribir: lo que quede sigue enviado. */
function cancelarAprobaciones() {
  for (const [id, { temporizador, aviso }] of enEspera) {
    clearTimeout(temporizador);
    toast.dismiss(aviso);
    volverAContar(id);
  }
  enEspera.clear();
  avisarEspera();
}

/** Aprobar (con deshacer) y rechazar (con comentario), con los avisos de cada caso (TEXTOS §5 y D3). */
export function useRevisar({ id: yo, propietario }: Quien) {
  const queryClient = useQueryClient();
  return useMemo(() => {
    const clave = clavePorRevisar({ id: yo, propietario });
    const releer = () => queryClient.invalidateQueries({ queryKey: CLAVE_LIMPIEZA });
    const recontar = () => void queryClient.invalidateQueries({ queryKey: clave });

    const deshacer = (l: Limpieza, alDeshacer?: () => void) => {
      const espera = enEspera.get(l.id);
      // Si ya se está escribiendo, es tarde: no se dice que se ha cancelado
      if (!espera || espera.escritura) return;
      clearTimeout(espera.temporizador);
      enEspera.delete(l.id);
      volverAContar(l.id);
      avisarEspera();
      toast(`Aprobación cancelada. ${l.coche.nombre} sigue por revisar.`, avisoArriba());
      recontar();
      alDeshacer?.();
    };

    const guardarAprobacion = async (l: Limpieza) => {
      try {
        await revisarLimpieza(l, { estado: "aprobada" });
      } catch (e) {
        const codigo = await codigoEnRevision(e, l, yo);
        toast.error(`No se ha aprobado ${l.coche.nombre}. ${MENSAJES[codigo]}`, { ...avisoArriba(), duration: DURACION_FALLO_MS });
      }
    };

    const escribir = (l: Limpieza): Promise<void> => {
      const espera = enEspera.get(l.id);
      if (!espera) return Promise.resolve();
      if (espera.escritura) return espera.escritura;
      clearTimeout(espera.temporizador);
      // Ya no se puede deshacer: el aviso se quita aunque el ratón esté encima
      toast.dismiss(espera.aviso);
      espera.escritura = guardarAprobacion(l);
      void espera.escritura.then(async () => {
        volverAContar(l.id);
        // Sigue fuera de la cola hasta que la lista nueva ya no la trae (o la trae otra vez si falló)
        await releer();
        if (enEspera.get(l.id) !== espera) return;
        enEspera.delete(l.id);
        avisarEspera();
      });
      return espera.escritura;
    };

    /**
     * Aprobar: sin diálogo. Sale de la cola al momento y se escribe a los 5 segundos si no se
     * deshace. `alDeshacer` solo se llama si «Deshacer» llega a tiempo de cancelarla.
     */
    const aprobar = (l: Limpieza, alDeshacer?: () => void) => {
      if (enEspera.has(l.id)) return;
      const aviso = toast.success(`${l.coche.nombre} aprobado`, {
        ...avisoArriba(),
        duration: ESPERA_APROBAR.ms,
        action: { label: "Deshacer", onClick: () => deshacer(l, alDeshacer) },
        actionButtonStyle: BOTON_AVISO,
      });
      enEspera.set(l.id, { temporizador: setTimeout(() => void escribir(l), ESPERA_APROBAR.ms), aviso, escribir: () => escribir(l) });
      avisarEspera();
      noContar(l.id);
      queryClient.setQueryData<number>(clave, (n) => (n ? n - 1 : n));
      recontar();
    };

    /** Rechazar con comentario. Si falla, lanza `ErrorLimpieza` con el motivo ya traducido. */
    const rechazar = async (l: Limpieza, comentario: string) => {
      try {
        await revisarLimpieza(l, { estado: "rechazada", comentario: comentario.trim() });
      } catch (e) {
        const codigo = await codigoEnRevision(e, l, yo);
        if (codigo === "ya_revisada" || codigo === "reenviada") void releer();
        throw new ErrorLimpieza(codigo);
      }
      toast.success(esPropia(l, yo) ? `${l.coche.nombre} devuelto. Lo puedes corregir en Esta semana.` : `${l.coche.nombre} devuelto al empleado de limpieza`, avisoArriba());
      // Sale de la cola sin esperar a la relectura: el diálogo no se queda abierto por una red lenta
      queryClient.setQueryData<Limpieza[]>(claveCola, (cola) => cola?.filter((x) => x.id !== l.id));
      void releer();
    };

    return { aprobar, deshacer, rechazar };
  }, [queryClient, yo, propietario]);
}

// ---------------------------------------------------------------------------
// Reasignar una limpieza rechazada (M5, DISENO §12)
// ---------------------------------------------------------------------------

/**
 * Bajo "perfiles": se relee junto con la lista de Usuarios cuando allí se cambia un rol
 * o se quita un acceso. Fuera de "limpieza": el tiempo real de limpiezas no la toca.
 */
export const clavePersonas = ["perfiles", "limpieza"] as const;

/**
 * Personas con su rol y si están activas, para saber si quien hizo una limpieza sigue
 * teniendo acceso y a quién se puede reasignar. Solo el jefe: la política «Ver perfiles»
 * (es_usuario()) le deja leer todos; al empleado, solo el suyo. Sin correo: no hace falta.
 */
export function usePersonas(activo: boolean) {
  return useQuery({
    queryKey: clavePersonas,
    enabled: activo,
    queryFn: async (): Promise<Persona[]> => {
      const { data, error } = await supabase.from("perfiles").select("id, nombre, rol, activo");
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 30_000,
  });
}

/**
 * Si se ofrece «Reasignar» en la ficha: el jefe mira una rechazada que no es suya y
 * quien la hizo ya no está activo o ya no tiene rol limpieza ni admin. Solo entonces
 * se leen las personas (el empleado no pregunta nada).
 */
export function useReasignable(l: Limpieza | undefined, yo: { id: string; rol: string }) {
  const activo = yo.rol === "admin" && !!l && l.estado === "rechazada" && !esSuya(l, yo.id);
  const personas = usePersonas(activo);
  return { reasignable: activo && !!l && sePuedeReasignar(l, yo.rol, personas.data), personas: personas.data ?? [] };
}

/** `reasignar_limpieza()` lo comprueba todo y deja el evento «reasignada» (lo escribe un trigger). */
export async function reasignarLimpieza(limpiezaId: string, persona: string) {
  const { error } = await supabase.rpc("reasignar_limpieza", { p_limpieza: limpiezaId, p_persona: persona });
  if (error) throw error;
}

/** Reasignar con su aviso. Si falla, lanza `ErrorLimpieza` con el motivo ya traducido (TEXTOS §8). */
export function useReasignar() {
  const queryClient = useQueryClient();
  return useCallback(
    async (l: Limpieza, persona: Persona) => {
      try {
        await reasignarLimpieza(l.id, persona.id);
      } catch (e) {
        const codigo = codigoDeError(e);
        // La lista de personas o la limpieza han cambiado desde que se abrió: se releen
        void queryClient.invalidateQueries({ queryKey: clavePersonas });
        if (reasignarCambioLaLimpieza(codigo)) void queryClient.invalidateQueries({ queryKey: CLAVE_LIMPIEZA });
        throw new ErrorLimpieza(codigo);
      }
      toast.success(`${l.coche.nombre} reasignado a ${persona.nombre}`, avisoArriba());
      void queryClient.invalidateQueries({ queryKey: CLAVE_LIMPIEZA });
    },
    [queryClient],
  );
}

// ---------------------------------------------------------------------------
// Escritura
// ---------------------------------------------------------------------------

/** `foto_en`: cuándo se hizo la foto (va siempre con `ruta_foto`). */
export type CambiosResultado = { hecho: boolean; ruta_foto?: string; foto_en?: string };

/**
 * Guarda lo hecho en un punto. Solo manda las columnas que cambian: marcar una
 * casilla no borra la foto. Si la RLS no deja escribir, devuelve 0 filas: se
 * trata como falta de permiso (TEXTOS §8, nota 1).
 * Devuelve la fila tal como ha quedado: si en ese punto ya había una foto más nueva (de otro
 * móvil o de este), la base de datos se queda con esa y con su `hecho`, y la ruta devuelta es otra.
 */
export async function guardarResultado(limpiezaId: string, puntoId: string, cambios: CambiosResultado): Promise<Resultado> {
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

/** «He terminado». La base de datos comprueba todo otra vez (trigger limpieza_reglas). */
export async function enviarLimpieza(id: string) {
  const { data, error } = await supabase.from("limpiezas").update({ estado: "enviada" }).eq("id", id).select("id");
  if (error) throw error;
  if (!data?.length) throw new ErrorLimpieza("sin_permiso");
}

/** Envía y deja al día Esta semana y la ficha, que es lo que se ve justo después (el tiempo real lo confirma). */
export function useEnviar(yo: string) {
  const queryClient = useQueryClient();
  return useCallback(
    async (id: string) => {
      try {
        await enviarLimpieza(id);
      } catch (e) {
        throw new ErrorLimpieza(await codigoEnFicha(e, id, yo));
      }
      const enviada = { estado: "enviada", limpiadoPor: yo, limpiadoEn: new Date().toISOString(), comentario: "" } as const;
      // Una lectura que empezó antes de enviar la volvería a enseñar sin enviar
      await queryClient.cancelQueries({ queryKey: claveFicha(id) });
      queryClient.setQueryData<DatosFicha>(claveFicha(id), (d) => (d ? { ...d, limpieza: { ...d.limpieza, ...enviada } } : d));
      queryClient.setQueryData<DatosSemana>(claveSemana(semanaActual()), (d) =>
        d ? { ...d, limpiezas: d.limpiezas.map((l) => (l.id === id ? { ...l, ...enviada } : l)) } : d,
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
// Un punto se puede repetir sin esperar al guardado anterior («Hacer otra foto» mientras sube
// la primera, quitar una marca recién puesta): manda el último. Cada guardado lleva su turno y
// los de un mismo punto se escriben de uno en uno, así el viejo nunca pisa al nuevo.
let ultimoTurno = 0;
const turnos = new Map<string, number>();
const colas = new Map<string, Promise<unknown>>();
function enCola<T>(clave: string, escribir: () => Promise<T>): Promise<T> {
  const turno = (colas.get(clave) ?? Promise.resolve()).then(escribir);
  colas.set(
    clave,
    turno.catch(() => {}),
  );
  return turno;
}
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
  // Lo que aún estaba subiendo ya no tiene turno: no se guarda ni vuelve a aparecer
  turnos.clear();
  colas.clear();
  cancelarAprobaciones();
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

/**
 * `otraFoto`: la escritura ha ido bien, pero la base de datos se ha quedado con otra foto más
 * nueva del mismo punto, y con su `hecho` (mejora 11). Es lo que se enseña.
 */
type AlTerminar = (ok: boolean, codigo?: CodigoError, otraFoto?: boolean) => void;

/**
 * En el paso a paso el botón grande está siempre en el mismo sitio: al cambiar de pantalla no
 * hace caso durante este rato, o un doble toque en «Hecho» marcaría también el paso siguiente
 * (o enviaría el coche). Las pruebas lo quitan.
 */
export const GUARDA_PASO = { ms: 500 };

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

    /** Da turno a un guardado de un punto. `vigente`: si no ha empezado otro después. */
    const pedirTurno = (puntoId: string) => {
      const clave = `${limpiezaId}/${puntoId}`;
      const turno = ++ultimoTurno;
      turnos.set(clave, turno);
      const vigente = () => turnos.get(clave) === turno;
      /**
       * Escribe en la base de datos y enseña lo que ha quedado guardado (que puede ser otra foto).
       * null: otro guardado lo ha sustituido antes de escribir.
       */
      const guardar = (cambios: CambiosResultado) =>
        enCola(clave, async (): Promise<Resultado | null> => {
          if (!vigente()) return null;
          const r = await guardarResultado(limpiezaId, puntoId, cambios);
          // Se firma la foto que ha quedado, no la enviada: si es otra, es la que se va a ver
          if (cambios.ruta_foto && r.rutaFoto) await firmarFotosLimpieza([r.rutaFoto]).catch((e) => console.warn("No se ha podido pedir la foto", e));
          await guardado(r);
          return r;
        });
      return { vigente, guardar };
    };

    const marcar = (puntoId: string, hecho: boolean, alTerminar?: AlTerminar) => {
      const { vigente, guardar } = pedirTurno(puntoId);
      let intentos = 0;
      const hacer = async () => {
        intentos += 1;
        poner(limpiezaId, puntoId, { tipo: "casilla", hecho, estado: "guardando", intentos });
        try {
          await guardar({ hecho });
          if (!vigente()) return;
          poner(limpiezaId, puntoId, null);
          alTerminar?.(true);
        } catch (e) {
          const codigo = await codigoEnFicha(e, limpiezaId, yo);
          if (!vigente()) return;
          poner(limpiezaId, puntoId, { tipo: "casilla", hecho, estado: "error", codigo, intentos });
          fallo(codigo, intentos);
          alTerminar?.(false, codigo);
        }
      };
      reintentos.set(`${limpiezaId}/${puntoId}`, () => void hacer());
      return hacer();
    };

    /**
     * La foto marca el punto: sube, guarda la ruta, su momento y `hecho` en una sola operación.
     * Si al llegar (por ejemplo, al volver la red) ya hay otra más nueva, la base de datos se queda
     * con ella y con su `hecho` sin dar error (mejora 11): termina bien, avisa con `otraFoto` y se
     * ve lo que ha quedado (si alguien desmarcó el punto después, sigue sin hacer).
     */
    const foto = (puntoId: string, archivo: File, alTerminar?: AlTerminar) => {
      const { vigente, guardar } = pedirTurno(puntoId);
      const vista = URL.createObjectURL(archivo);
      // Cuándo se hizo: al recibir el archivo, no al subirlo ni al reintentar
      const fotoEn = new Date().toISOString();
      let ruta: string | undefined;
      let intentos = 0;
      const hacer = async () => {
        intentos += 1;
        poner(limpiezaId, puntoId, { tipo: "foto", archivo, vista, ruta, estado: "subiendo", intentos });
        try {
          // Si ya se subió y falló al guardar, no se sube otra vez
          ruta ??= await subirFotoLimpieza(limpiezaId, archivo);
          // Si entretanto se ha hecho otra en este móvil, esta no se guarda; si gana la de otro
          // móvil, tampoco. Su archivo se borra solo a los 90 días (fotos_caducadas())
          const r = await guardar({ hecho: true, ruta_foto: ruta, foto_en: fotoEn });
          if (!vigente()) return;
          poner(limpiezaId, puntoId, null);
          // Cualquier ruta distinta de la enviada (también vacía): esta foto no ha quedado
          alTerminar?.(true, undefined, !!r && r.rutaFoto !== ruta);
        } catch (e) {
          const codigo = await codigoEnFicha(e, limpiezaId, yo);
          if (!vigente()) return;
          poner(limpiezaId, puntoId, { tipo: "foto", archivo, vista, ruta, estado: "error", codigo, intentos });
          fallo(codigo, intentos);
          alTerminar?.(false, codigo);
        }
      };
      reintentos.set(`${limpiezaId}/${puntoId}`, () => void hacer());
      return hacer();
    };

    const reintentar = (puntoId: string) => reintentos.get(`${limpiezaId}/${puntoId}`)?.();

    /** «Quedarme con la foto de antes»: se descarta la que no se pudo subir y vale la guardada. */
    const descartarFallo = (puntoId: string) => {
      if (operaciones.get(limpiezaId)?.get(puntoId)?.estado === "error") poner(limpiezaId, puntoId, null);
    };

    /**
     * Al salir de la ficha se olvidan los fallos que no se pueden reintentar (no hay nada que
     * perder). Menos el de una foto con otra guardada debajo: al volver, el paso saldría «Hecho»
     * con la vieja. Ese sigue hasta repetirla o hasta elegir la de antes.
     */
    const olvidarFallosFinales = () => {
      const l = queryClient.getQueryData<DatosFicha>(claveFicha(limpiezaId))?.limpieza;
      const conFoto = new Set(l && sePuedeEditar(l, yo) ? l.resultados.filter((r) => r.hecho && r.rutaFoto?.trim()).map((r) => r.puntoId) : []);
      for (const [puntoId, op] of operaciones.get(limpiezaId) ?? NINGUNA) {
        if (op.estado === "error" && !sePuedeReintentarOp(op) && !(op.tipo === "foto" && conFoto.has(puntoId))) poner(limpiezaId, puntoId, null);
      }
    };

    return { marcar, foto, reintentar, descartarFallo, olvidarFallosFinales };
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
