import { CircleCheck, CircleDashed, CircleX, ClockAlert, Send, type LucideIcon } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";

// Limpieza de coches eléctricos: filas, estados y reglas puras (docs/limpieza/FICHA.md).
// Las reglas de verdad las garantiza la base de datos (trigger limpieza_reglas y
// RLS); aquí solo se calculan para que la interfaz las refleje antes de preguntar.

// ---------------------------------------------------------------------------
// Filas
// ---------------------------------------------------------------------------

export type EstadoLimpieza = "pendiente" | "enviada" | "aprobada" | "rechazada";

/** El estado tal como lo guarda `limpiezas.estado` (la base de datos solo admite estos cuatro). */
export const aEstado = (valor: string): EstadoLimpieza =>
  valor === "enviada" || valor === "aprobada" || valor === "rechazada" ? valor : "pendiente";

export type Coche = { id: string; nombre: string; alias: string; orden: number; activo: boolean };

export type Punto = {
  id: string;
  /** null = común a todos los coches. */
  cocheId: string | null;
  nombre: string;
  pideFoto: boolean;
  orden: number;
  activo: boolean;
};

export type Resultado = { puntoId: string; hecho: boolean; rutaFoto: string | null };

export type Limpieza = {
  id: string;
  cocheId: string;
  /** Martes de la semana, «AAAA-MM-DD» (fecha de calendario: no se pasa por UTC). */
  semana: string;
  estado: EstadoLimpieza;
  limpiadoPor: string | null;
  limpiadoEn: string | null;
  revisadoPor: string | null;
  revisadoEn: string | null;
  comentario: string;
  coche: Coche;
  resultados: Resultado[];
};

export const cocheDeFila = (f: Tables<"coches">): Coche => ({ id: f.id, nombre: f.nombre, alias: f.alias, orden: f.orden, activo: f.activo });

export const puntoDeFila = (f: Tables<"limpieza_puntos">): Punto => ({
  id: f.id,
  cocheId: f.coche_id,
  nombre: f.nombre,
  pideFoto: f.pide_foto,
  orden: f.orden,
  activo: f.activo,
});

export type FilaLimpieza = Tables<"limpiezas"> & {
  coches: Tables<"coches"> | null;
  limpieza_resultados: Tables<"limpieza_resultados">[] | null;
};

export const deFila = (f: FilaLimpieza): Limpieza => ({
  id: f.id,
  cocheId: f.coche_id,
  semana: f.semana,
  estado: aEstado(f.estado),
  limpiadoPor: f.limpiado_por,
  limpiadoEn: f.limpiado_en,
  revisadoPor: f.revisado_por,
  revisadoEn: f.revisado_en,
  comentario: f.comentario ?? "",
  coche: f.coches ? cocheDeFila(f.coches) : { id: f.coche_id, nombre: "Coche", alias: "", orden: 0, activo: true },
  resultados: (f.limpieza_resultados ?? []).map((r) => ({ puntoId: r.punto_id, hecho: r.hecho, rutaFoto: r.ruta_foto })),
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Una dirección con un id mal escrito no llega a la base de datos: «no existe». */
export const esUuid = (texto: string) => UUID.test(texto);

// ---------------------------------------------------------------------------
// Fechas: siempre en hora de Ámsterdam, como la base de datos
// ---------------------------------------------------------------------------

const ZONA = "Europe/Amsterdam";

const partes = (instante: Date, opciones: Intl.DateTimeFormatOptions) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: ZONA, ...opciones }).formatToParts(instante).map((p) => [p.type, p.value]),
  ) as Record<string, string>;

/** Día de calendario en Ámsterdam («AAAA-MM-DD») de un instante. */
export function diaEnAmsterdam(instante: Date): string {
  const p = partes(instante, { year: "numeric", month: "2-digit", day: "2-digit" });
  return `${p.year}-${p.month}-${p.day}`;
}

/** Hora en Ámsterdam, en 24 h («10:42»). */
export function horaEnAmsterdam(instante: Date): string {
  const p = partes(instante, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return `${p.hour}:${p.minute}`;
}

// Una fecha de calendario se trata como medianoche UTC solo para contar días:
// así no la mueve la zona horaria del navegador.
const aFecha = (dia: string) => {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d));
};
const aDia = (f: Date) => f.toISOString().slice(0, 10);

/** Martes de la semana (lunes a domingo) en la que cae un día. Igual que `semana_de()` de la base de datos. */
export function semanaDe(dia: string): string {
  const f = aFecha(dia);
  const diaIso = f.getUTCDay() || 7; // lunes 1 … domingo 7
  f.setUTCDate(f.getUTCDate() - (diaIso - 2));
  return aDia(f);
}

/** Martes de la semana en curso, en hora de Ámsterdam. */
export const semanaActual = (ahora: Date = new Date()) => semanaDe(diaEnAmsterdam(ahora));

/**
 * «Retrasada» (FICHA §4): marca visual, no un estado. Una limpieza pendiente o
 * rechazada cuyo martes ya ha pasado: hoy, en Ámsterdam, es posterior a su martes.
 */
export const esRetrasada = (l: { estado: EstadoLimpieza; semana: string }, ahora: Date = new Date()) =>
  (l.estado === "pendiente" || l.estado === "rechazada") && diaEnAmsterdam(ahora) > l.semana;

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** «martes 8 de diciembre». */
export function fechaLarga(dia: string): string {
  const f = aFecha(dia);
  return `${DIAS[f.getUTCDay()]} ${f.getUTCDate()} de ${MESES[f.getUTCMonth()]}`;
}

export const conMayuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

/** «hoy a las 10:42» o «el 1 de diciembre a las 17:10» (TEXTOS §0: nunca «ayer»). */
export function cuando(iso: string, ahora: Date = new Date()): string {
  const instante = new Date(iso);
  const dia = diaEnAmsterdam(instante);
  const hora = horaEnAmsterdam(instante);
  if (dia === diaEnAmsterdam(ahora)) return `hoy a las ${hora}`;
  const f = aFecha(dia);
  return `el ${f.getUTCDate()} de ${MESES[f.getUTCMonth()]} a las ${hora}`;
}

/** «hoy a las 12:05» o «el martes 8 a las 12:05» (banda de aprobada de la ficha). */
export function cuandoConDia(iso: string, ahora: Date = new Date()): string {
  const instante = new Date(iso);
  const dia = diaEnAmsterdam(instante);
  const hora = horaEnAmsterdam(instante);
  if (dia === diaEnAmsterdam(ahora)) return `hoy a las ${hora}`;
  const f = aFecha(dia);
  return `el ${DIAS[f.getUTCDay()]} ${f.getUTCDate()} a las ${hora}`;
}

// ---------------------------------------------------------------------------
// Puntos, progreso y qué falta
// ---------------------------------------------------------------------------

/** Puntos activos que tocan a un coche (comunes y propios), en orden. */
export const puntosDe = (cocheId: string, puntos: Punto[]) =>
  puntos
    .filter((p) => p.activo && (p.cocheId == null || p.cocheId === cocheId))
    .sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, "es"));

/** Un punto está hecho si está marcado y, si pide foto, tiene su foto. */
export const puntoCompleto = (p: Punto, r: Resultado | undefined) => !!r && r.hecho && (!p.pideFoto || !!r.rutaFoto?.trim());

const porPunto = (resultados: Resultado[]) => new Map(resultados.map((r) => [r.puntoId, r]));

export function progreso(puntos: Punto[], resultados: Resultado[]) {
  const r = porPunto(resultados);
  return { hechos: puntos.filter((p) => puntoCompleto(p, r.get(p.id))).length, total: puntos.length };
}

/** Puntos que faltan para poder enviar, en orden. */
export const puntosQueFaltan = (puntos: Punto[], resultados: Resultado[]) => {
  const r = porPunto(resultados);
  return puntos.filter((p) => !puntoCompleto(p, r.get(p.id)));
};

/** «A», «A y B», «A, B y C». */
export const enLista = (cosas: string[]) => (cosas.length < 2 ? cosas.join("") : `${cosas.slice(0, -1).join(", ")} y ${cosas[cosas.length - 1]}`);

/** «Falta: la foto de Cristales.» o «Faltan: Volante y la foto de Cristales.» ("" si no falta nada). */
export function textoFalta(faltan: Punto[]): string {
  if (!faltan.length) return "";
  const elementos = faltan.map((p) => (p.pideFoto ? `la foto de ${p.nombre}` : p.nombre));
  return elementos.length === 1 ? `Falta: ${elementos[0]}.` : `Faltan: ${enLista(elementos)}.`;
}

// ---------------------------------------------------------------------------
// Quién puede tocar qué y cuándo se puede enviar
// ---------------------------------------------------------------------------

/** «Suya» (FICHA §5): nadie la ha enviado todavía o la envió quien mira. */
export const esSuya = (l: { limpiadoPor: string | null }, yo: string) => !l.limpiadoPor || l.limpiadoPor === yo;

/** Se puede marcar, hacer fotos y enviar: pendiente o rechazada, y suya. */
export const sePuedeEditar = (l: { estado: EstadoLimpieza; limpiadoPor: string | null }, yo: string) =>
  (l.estado === "pendiente" || l.estado === "rechazada") && esSuya(l, yo);

export type Bloqueo = "solo-lectura" | "sin-conexion" | "sin-puntos" | "guardando" | "incompleta";

/**
 * Si «Marcar como limpio» se puede pulsar y, si no, por qué (el texto va siempre
 * visible encima del botón: no se fía de un `title`).
 */
export function estadoEnvio(o: {
  editable: boolean;
  enLinea: boolean;
  guardando: boolean;
  puntos: Punto[];
  resultados: Resultado[];
}): { puede: boolean; bloqueo: Bloqueo | null; texto: string } {
  if (!o.editable) return { puede: false, bloqueo: "solo-lectura", texto: "" };
  if (!o.enLinea) return { puede: false, bloqueo: "sin-conexion", texto: "Sin conexión. Podrás enviarlo cuando vuelva la red." };
  if (!o.puntos.length) return { puede: false, bloqueo: "sin-puntos", texto: MENSAJES.sin_puntos };
  if (o.guardando) return { puede: false, bloqueo: "guardando", texto: "Guardando…" };
  const faltan = puntosQueFaltan(o.puntos, o.resultados);
  if (faltan.length) return { puede: false, bloqueo: "incompleta", texto: textoFalta(faltan) };
  return { puede: true, bloqueo: null, texto: "" };
}

// ---------------------------------------------------------------------------
// Esta semana: qué sale y en qué orden
// ---------------------------------------------------------------------------

const porCoche = (a: Limpieza, b: Limpieza) => a.coche.orden - b.coche.orden || a.coche.nombre.localeCompare(b.coche.nombre, "es");
const porSemanaYCoche = (a: Limpieza, b: Limpieza) => a.semana.localeCompare(b.semana) || porCoche(a, b);

/**
 * Reparte las limpiezas en los grupos de Esta semana (DISENO §2.1):
 * - Por hacer: rechazadas (de cualquier semana), luego pendientes, las más antiguas primero.
 * - Enviadas y aprobadas: solo las de este martes.
 * Las pendientes o rechazadas de coches dados de baja no salen (D6): siguen en el historial.
 */
export function agruparSemana(limpiezas: Limpieza[], ahora: Date = new Date()) {
  const semana = semanaActual(ahora);
  const abiertas = (l: Limpieza) => l.estado === "pendiente" || l.estado === "rechazada";
  const visibles = limpiezas.filter((l) => (abiertas(l) ? l.coche.activo && l.semana <= semana : l.semana === semana));
  const deEstaSemana = visibles.filter((l) => l.semana === semana);
  return {
    semana,
    porHacer: [
      ...visibles.filter((l) => l.estado === "rechazada").sort(porSemanaYCoche),
      ...visibles.filter((l) => l.estado === "pendiente").sort(porSemanaYCoche),
    ],
    enviadas: deEstaSemana.filter((l) => l.estado === "enviada").sort(porCoche),
    aprobadas: deEstaSemana.filter((l) => l.estado === "aprobada").sort(porCoche),
    /** Para «2 de 5 coches limpios»: enviadas o aprobadas de este martes. */
    limpios: deEstaSemana.filter((l) => l.estado === "enviada" || l.estado === "aprobada").length,
    total: deEstaSemana.length,
  };
}

// ---------------------------------------------------------------------------
// Distintivos de estado (DISENO §11.2): las clases de los distintivos de Usuarios
// ---------------------------------------------------------------------------

export type Distintivo = EstadoLimpieza | "retrasada";

export const DISTINTIVOS: Record<Distintivo, { nombre: string; clase: string; icono: LucideIcon }> = {
  pendiente: { nombre: "Pendiente", clase: "bg-muted text-foreground", icono: CircleDashed },
  enviada: { nombre: "Enviada", clase: "bg-marca-tinta text-white dark:bg-white dark:text-marca-tinta", icono: Send },
  aprobada: { nombre: "Aprobada", clase: "bg-correcto-suave text-correcto-texto", icono: CircleCheck },
  rechazada: { nombre: "Rechazada", clase: "bg-peligro-suave text-peligro-texto", icono: CircleX },
  retrasada: { nombre: "Retrasada", clase: "bg-aviso-suave text-aviso-texto", icono: ClockAlert },
};

/**
 * Una pendiente retrasada lleva solo «Retrasada»; una rechazada retrasada, «Rechazada» y
 * después «Retrasada». Enviadas y aprobadas nunca llevan «Retrasada».
 */
export function distintivosDe(l: { estado: EstadoLimpieza; semana: string }, ahora: Date = new Date()): Distintivo[] {
  const tarde = esRetrasada(l, ahora);
  if (l.estado === "pendiente") return [tarde ? "retrasada" : "pendiente"];
  if (l.estado === "rechazada") return tarde ? ["rechazada", "retrasada"] : ["rechazada"];
  return [l.estado];
}

/** Nombre accesible de la fila de un coche (`limpieza.tarjeta.aria`): la fecha solo si no es de esta semana. */
export function nombreFila(l: Limpieza, hechos: number, total: number, ahora: Date = new Date()) {
  const estados = distintivosDe(l, ahora).map((d) => DISTINTIVOS[d].nombre.toLowerCase()).join(", ");
  const fecha = l.semana === semanaActual(ahora) ? "" : `, ${fechaLarga(l.semana)}`;
  return `${l.coche.nombre}, ${estados}${fecha}, ${hechos} de ${total} hechos`;
}

// ---------------------------------------------------------------------------
// Errores: la app no enseña nunca el texto de la base de datos (TEXTOS §8)
// ---------------------------------------------------------------------------

export type CodigoError =
  | "sin_permiso"
  | "ya_revisada"
  | "no_pendiente"
  | "no_suya"
  | "no_existe"
  | "no_rechazada"
  | "autor_activo"
  | "persona_invalida"
  | "es_revisor"
  | "sin_puntos"
  | "incompleta"
  | "propia"
  | "sin_comentario"
  | "cerrada"
  | "foto_invalida"
  | "formato_foto"
  | "tamano_foto"
  | "sin_conexion"
  | "desconocido";

export const MENSAJES: Record<CodigoError, string> = {
  sin_permiso: "No tienes permiso para hacer esto. Si crees que es un error, habla con el jefe.",
  ya_revisada: "Otro administrador ya la ha revisado. La lista se ha actualizado.",
  no_pendiente: "Esta limpieza ya no se puede enviar. La lista se ha actualizado.",
  no_suya: "Esta limpieza la ha hecho otra persona. Si esa persona ya no está, pide al jefe que te la reasigne.",
  no_existe: "Esta limpieza ya no existe. La lista se ha actualizado.",
  no_rechazada: "Solo se puede reasignar una limpieza rechazada. La lista se ha actualizado.",
  autor_activo: "Quien hizo esta limpieza sigue teniendo acceso. Tiene que corregirla esa persona.",
  persona_invalida: "Elige a alguien con acceso a Limpieza y con la cuenta activa.",
  es_revisor: "Quien rechazó esta limpieza no puede quedársela. Elige a otra persona.",
  sin_puntos: "Este coche no tiene puntos de limpieza activos y no se puede enviar. Avisa al jefe.",
  incompleta: "Faltan puntos o fotos por completar. Revísalos y vuelve a intentarlo.",
  propia: "No puedes aprobar ni rechazar una limpieza que hiciste tú. La tiene que revisar otro administrador.",
  sin_comentario: "Escribe qué hay que corregir para poder rechazarla.",
  cerrada: "Esta limpieza ya está enviada o aprobada y no admite cambios.",
  foto_invalida: "Esta foto no corresponde a esta limpieza. Vuelve a hacerla desde la ficha del coche.",
  formato_foto: "Este formato de foto no vale. Hazla con la cámara del móvil.",
  tamano_foto: "La foto es demasiado grande. Vuelve a hacerla con la cámara del móvil.",
  sin_conexion: "Sin conexión. No se ha guardado nada. Vuelve a intentarlo cuando vuelva la red.",
  desconocido: "Algo no ha funcionado. Vuelve a probar en un momento. Si vuelve a pasar, avisa al jefe.",
};

/** Error que detecta la propia app (foto no válida, cambio que la RLS deja en 0 filas…). */
export class ErrorLimpieza extends Error {
  readonly codigo: CodigoError;
  constructor(codigo: CodigoError) {
    super(MENSAJES[codigo]);
    this.name = "ErrorLimpieza";
    this.codigo = codigo;
  }
}

const esCodigo = (texto: unknown): texto is CodigoError => typeof texto === "string" && texto in MENSAJES;

/**
 * Código de un fallo: primero el HINT de la base de datos; si no hay, el SQLSTATE
 * (42501 de la RLS, 23514 de las restricciones), el código HTTP de Storage o la red.
 */
export function codigoDeError(error: unknown): CodigoError {
  if (error instanceof ErrorLimpieza) return error.codigo;
  const e = (error ?? {}) as { hint?: unknown; code?: unknown; message?: unknown; status?: unknown; statusCode?: unknown };
  if (esCodigo(e.hint)) return e.hint;
  const mensaje = typeof e.message === "string" ? e.message : "";
  if (e.code === "42501") return "sin_permiso";
  if (e.code === "23514") {
    if (mensaje.includes("limpiezas_rechazo_con_comentario")) return "sin_comentario";
    if (mensaje.includes("limpiezas_nadie_se_revisa")) return "propia";
    return "desconocido";
  }
  // Storage manda el código HTTP en `status` y, a veces, otro distinto en `statusCode`
  // (por ejemplo 400 con «413»): se miran los dos por separado
  const status = Number(e.status ?? NaN);
  const statusCode = Number(e.statusCode ?? NaN);
  const http = (n: number) => status === n || statusCode === n;
  if (http(403) || /row-level security/i.test(mensaje)) return "sin_permiso";
  if (http(415) || /mime type/i.test(mensaje)) return "formato_foto";
  if (http(413) || /maximum allowed size|payload too large/i.test(mensaje)) return "tamano_foto";
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "sin_conexion";
  if (/failed to fetch|networkerror|network request failed|load failed/i.test(mensaje)) return "sin_conexion";
  return "desconocido";
}

export const mensajeDeError = (error: unknown) => MENSAJES[codigoDeError(error)];

/** Fallos que merece la pena reintentar con lo mismo (la red o algo pasajero). */
export const sePuedeReintentar = (codigo: CodigoError) => codigo === "sin_conexion" || codigo === "desconocido";

/** Intentos de un guardado que falla con «desconocido» antes de darlo por perdido (no se queda en «Reintentar» para siempre). */
export const MAXIMO_INTENTOS = 3;

/** Si un guardado fallido aún se puede reintentar: sin red, siempre; si es otra cosa pasajera, hasta MAXIMO_INTENTOS. */
export const quedaPorReintentar = (codigo: CodigoError | undefined, intentos: number) =>
  codigo === "sin_conexion" || (codigo === "desconocido" && intentos < MAXIMO_INTENTOS);

/**
 * La RLS no dice por qué niega algo (42501, 403 de Storage o 0 filas): se vuelve a
 * leer la limpieza y se elige el motivo (TEXTOS §8, nota 1). En la ficha:
 * `no_suya` si la hizo otra persona y `no_pendiente` si ya no está pendiente ni
 * rechazada. En la revisión (fase 5): `ya_revisada` si ya no está enviada.
 */
export function motivoSinPermiso(
  l: { estado: EstadoLimpieza; limpiadoPor: string | null } | null,
  yo: string,
  donde: "ficha" | "revision",
): CodigoError {
  if (!l) return "sin_permiso";
  if (donde === "revision") return l.estado !== "enviada" ? "ya_revisada" : "sin_permiso";
  if (!esSuya(l, yo)) return "no_suya";
  if (l.estado !== "pendiente" && l.estado !== "rechazada") return "no_pendiente";
  return "sin_permiso";
}
