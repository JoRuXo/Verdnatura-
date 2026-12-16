import { ArrowRightLeft, CircleCheck, CircleDashed, CircleX, ClockAlert, Send, UserRound, type LucideIcon } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import { nombreEn, tx, type Idioma } from "@/lib/idioma";
import { aIlustracion, aZona, type Ilustracion, type Zona } from "./ilustraciones/catalogo";
import type { Quien } from "./contador";

// Limpieza de coches eléctricos: filas, estados y reglas puras (docs/limpieza/FICHA.md).
// Las reglas de verdad las garantiza la base de datos (trigger limpieza_reglas y
// RLS); aquí solo se calculan para que la interfaz las refleje antes de preguntar.
// Los textos que ve quien limpia reciben el idioma como último parámetro; por defecto,
// español: así salen Revisar, Gestión y el informe, que no están traducidos.

// ---------------------------------------------------------------------------
// Filas
// ---------------------------------------------------------------------------

export type EstadoLimpieza = "pendiente" | "enviada" | "aprobada" | "rechazada";

/** El estado tal como lo guarda `limpiezas.estado` (la base de datos solo admite estos cuatro). */
export const aEstado = (valor: string): EstadoLimpieza =>
  valor === "enviada" || valor === "aprobada" || valor === "rechazada" ? valor : "pendiente";

export type Coche = {
  id: string;
  nombre: string;
  /** "" = sin traducir: se enseña `nombre` (`nombreEn()` de src/lib/idioma.ts). */
  nombreEn: string;
  /** null = sin dibujo. */
  ilustracion: Ilustracion | null;
  alias: string;
  orden: number;
  activo: boolean;
};

export type Punto = {
  id: string;
  /** null = común a todos los coches. */
  cocheId: string | null;
  nombre: string;
  /** "" = sin traducir. */
  nombreEn: string;
  /** Parte del dibujo que se señala en su paso; null = ninguna. */
  zona: Zona | null;
  pideFoto: boolean;
  orden: number;
  activo: boolean;
  /** Último cambio del punto en Gestión (para `fotoBorrada`). */
  actualizadoEn?: string;
};

/** `creadoEn` y `actualizadoEn` solo vienen de leer la limpieza (los usa `fotoBorrada`); lo recién guardado no los trae. */
export type Resultado = { puntoId: string; hecho: boolean; rutaFoto: string | null; creadoEn?: string; actualizadoEn?: string };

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

/**
 * Columnas de un coche fuera de Gestión. Se piden una a una, nunca `coches(*)`. Las notas
 * no están en `coches`: van en `coches_notas`, que solo lee el administrador, en Gestión.
 */
export const COLUMNAS_COCHE = "id, nombre, nombre_en, ilustracion, alias, orden, activo";
export type FilaCoche = Pick<Tables<"coches">, "id" | "nombre" | "nombre_en" | "ilustracion" | "alias" | "orden" | "activo">;

export const cocheDeFila = (f: FilaCoche): Coche => ({
  id: f.id,
  nombre: f.nombre,
  nombreEn: f.nombre_en ?? "",
  // Un dibujo o una zona que esta versión de la app no conoce: sin dibujo, sin zona
  ilustracion: aIlustracion(f.ilustracion),
  alias: f.alias,
  orden: f.orden,
  activo: f.activo,
});

export const puntoDeFila = (f: Tables<"limpieza_puntos">): Punto => ({
  id: f.id,
  cocheId: f.coche_id,
  nombre: f.nombre,
  nombreEn: f.nombre_en ?? "",
  zona: aZona(f.zona),
  pideFoto: f.pide_foto,
  orden: f.orden,
  activo: f.activo,
  actualizadoEn: f.updated_at,
});

export type FilaLimpieza = Tables<"limpiezas"> & {
  coches: FilaCoche | null;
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
  coche: f.coches ? cocheDeFila(f.coches) : { id: f.coche_id, nombre: "Coche", nombreEn: "Vehicle", ilustracion: null, alias: "", orden: 0, activo: true },
  resultados: (f.limpieza_resultados ?? []).map((r) => ({
    puntoId: r.punto_id,
    hecho: r.hecho,
    rutaFoto: r.ruta_foto,
    creadoEn: r.created_at,
    actualizadoEn: r.updated_at,
  })),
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
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** «8 de diciembre» / «8 December». */
const diaYMes = (f: Date, idioma: Idioma) => tx(idioma, `${f.getUTCDate()} de ${MESES[f.getUTCMonth()]}`, `${f.getUTCDate()} ${MONTHS[f.getUTCMonth()]}`);

/** «martes 8 de diciembre» / «Tuesday 8 December». */
export function fechaLarga(dia: string, idioma: Idioma = "es"): string {
  const f = aFecha(dia);
  return `${tx(idioma, DIAS[f.getUTCDay()], DAYS[f.getUTCDay()])} ${diaYMes(f, idioma)}`;
}

export const conMayuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

/** «hoy a las 10:42» o «el 1 de diciembre a las 17:10» (TEXTOS §0: nunca «ayer»). */
export function cuando(iso: string, ahora: Date = new Date(), idioma: Idioma = "es"): string {
  const instante = new Date(iso);
  const dia = diaEnAmsterdam(instante);
  const hora = horaEnAmsterdam(instante);
  if (dia === diaEnAmsterdam(ahora)) return tx(idioma, `hoy a las ${hora}`, `today at ${hora}`);
  const fecha = diaYMes(aFecha(dia), idioma);
  return tx(idioma, `el ${fecha} a las ${hora}`, `on ${fecha} at ${hora}`);
}

/** «hoy a las 12:05» o «el martes 8 a las 12:05» (banda de aprobada de la ficha). */
export function cuandoConDia(iso: string, ahora: Date = new Date(), idioma: Idioma = "es"): string {
  const instante = new Date(iso);
  const dia = diaEnAmsterdam(instante);
  const hora = horaEnAmsterdam(instante);
  if (dia === diaEnAmsterdam(ahora)) return tx(idioma, `hoy a las ${hora}`, `today at ${hora}`);
  const f = aFecha(dia);
  return tx(idioma, `el ${DIAS[f.getUTCDay()]} ${f.getUTCDate()} a las ${hora}`, `on ${DAYS[f.getUTCDay()]} ${f.getUTCDate()} at ${hora}`);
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

/**
 * Puntos hechos. `cerrada` (enviada o aprobada): se envió con todo completo, así que
 * cuenta lo marcado aunque su foto ya se haya borrado a los 90 días.
 */
export function progreso(puntos: Punto[], resultados: Resultado[], cerrada = false) {
  const r = porPunto(resultados);
  return { hechos: puntos.filter((p) => (cerrada ? !!r.get(p.id)?.hecho : puntoCompleto(p, r.get(p.id)))).length, total: puntos.length };
}

const DIA_MS = 86_400_000;
// Una fecha que falta da NaN, y con NaN toda comparación es falsa: con la duda, no se dice nada
const ms = (iso: string | null | undefined) => Date.parse(iso ?? "");

/**
 * Si un punto hecho tuvo foto y se borró a los 90 días (`vaciar_fotos()`). La base de datos
 * deja la ruta vacía, igual que en un punto que no pedía foto cuando se hizo: se distinguen
 * por las fechas, y solo se dice que se borró cuando es seguro.
 * - Enviada o aprobada: nadie puede tocar sus resultados salvo `vaciar_fotos()`, y nunca
 *   antes de 90 días. Si el resultado cambió después, fue eso.
 * - Pendiente o rechazada: el empleado también los cambia. Pero un punto que pide foto no se
 *   puede marcar sin ella: si al cambiar el resultado ya la pedía (el punto no se ha tocado
 *   desde entonces) y el resultado era de hacía 90 días, la foto se borró. Se deja un día de
 *   margen: el resultado se guarda un poco después de subir la foto.
 */
export function fotoBorrada(l: { estado: EstadoLimpieza; limpiadoEn: string | null }, punto: Punto, r: Resultado | undefined): boolean {
  if (!r?.hecho || r.rutaFoto?.trim()) return false;
  const cambio = ms(r.actualizadoEn);
  if (l.estado === "enviada" || l.estado === "aprobada") return cambio - ms(l.limpiadoEn) >= 90 * DIA_MS;
  return punto.pideFoto && ms(punto.actualizadoEn) <= cambio && cambio - ms(r.creadoEn) >= 89 * DIA_MS;
}

/**
 * En una devuelta, una foto guardada antes de que el jefe la devolviera: sigue valiendo para
 * enviar (puede haber pedido corregir otra cosa), pero no se enseña como recién hecha. La que
 * se acaba de guardar no trae fecha: no es de antes.
 */
export const fotoDeAntes = (l: { estado: EstadoLimpieza; revisadoEn: string | null }, punto: Punto, r: Resultado | undefined) =>
  l.estado === "rechazada" && punto.pideFoto && puntoCompleto(punto, r) && ms(r?.actualizadoEn) < ms(l.revisadoEn);

/** Puntos que faltan para poder enviar, en orden. */
export const puntosQueFaltan = (puntos: Punto[], resultados: Resultado[]) => {
  const r = porPunto(resultados);
  return puntos.filter((p) => !puntoCompleto(p, r.get(p.id)));
};

/** «A», «A y B», «A, B y C». */
export const enLista = (cosas: string[], idioma: Idioma = "es") =>
  cosas.length < 2 ? cosas.join("") : `${cosas.slice(0, -1).join(", ")} ${tx(idioma, "y", "and")} ${cosas[cosas.length - 1]}`;

/** «Falta: la foto de Cristales.» o «Faltan: Volante y la foto de Cristales.» ("" si no falta nada). */
export function textoFalta(faltan: Punto[], idioma: Idioma = "es"): string {
  if (!faltan.length) return "";
  const elementos = faltan.map((p) => {
    const nombre = nombreEn(p, idioma);
    return p.pideFoto ? tx(idioma, `la foto de ${nombre}`, `the photo of ${nombre}`) : nombre;
  });
  return `${tx(idioma, elementos.length === 1 ? "Falta" : "Faltan", "Missing")}: ${enLista(elementos, idioma)}.`;
}

// Paso a paso (DISENO §14): un punto por pantalla y, al final, el repaso

// `hecho` lo decide la pantalla: cuenta también lo que se está guardando.

/**
 * Por dónde se empieza: el primer punto sin hacer. null = el repaso, si no falta ninguno
 * o si el jefe la ha devuelto (primero se lee lo que dice).
 */
export const pasoInicial = (estado: EstadoLimpieza, puntos: Punto[], hecho: (p: Punto) => boolean): string | null =>
  estado === "rechazada" ? null : (puntos.find((p) => !hecho(p))?.id ?? null);

/** El paso que toca después de `actual`: el siguiente sin hacer. null = el repaso. */
export const siguientePaso = (puntos: Punto[], actual: string, hecho: (p: Punto) => boolean): string | null =>
  puntos.slice(puntos.findIndex((p) => p.id === actual) + 1).find((p) => !hecho(p))?.id ?? null;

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
 * Si «He terminado» se puede pulsar y, si no, por qué (el texto va siempre
 * visible encima del botón: no se fía de un `title`).
 */
export function estadoEnvio(
  o: {
    editable: boolean;
    enLinea: boolean;
    guardando: boolean;
    puntos: Punto[];
    resultados: Resultado[];
  },
  idioma: Idioma = "es",
): { puede: boolean; bloqueo: Bloqueo | null; texto: string } {
  if (!o.editable) return { puede: false, bloqueo: "solo-lectura", texto: "" };
  if (!o.enLinea) return { puede: false, bloqueo: "sin-conexion", texto: tx(idioma, "Sin conexión. Podrás enviarlo cuando vuelva la red.", "No connection. You can send it when the network is back.") };
  if (!o.puntos.length) return { puede: false, bloqueo: "sin-puntos", texto: mensaje("sin_puntos", idioma) };
  if (o.guardando) return { puede: false, bloqueo: "guardando", texto: tx(idioma, "Guardando…", "Saving…") };
  const faltan = puntosQueFaltan(o.puntos, o.resultados);
  if (faltan.length) return { puede: false, bloqueo: "incompleta", texto: textoFalta(faltan, idioma) };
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
    /** Enviadas o aprobadas de este martes. */
    limpios: deEstaSemana.filter((l) => l.estado === "enviada" || l.estado === "aprobada").length,
    total: deEstaSemana.length,
  };
}

// ---------------------------------------------------------------------------
// Distintivos de estado (DISENO §11.2): las clases de los distintivos de Usuarios
// ---------------------------------------------------------------------------

/**
 * «tuya»: solo en la cola de revisión, en las que limpió quien mira (DISENO §4.1).
 * «reasignada»: en el historial, en el evento y en la fila de una limpieza reasignada (M5, DISENO §12).
 */
export type Distintivo = EstadoLimpieza | "retrasada" | "tuya" | "reasignada";

export const DISTINTIVOS: Record<Distintivo, { nombre: string; en: string; clase: string; icono: LucideIcon }> = {
  pendiente: { nombre: "Pendiente", en: "Pending", clase: "bg-muted text-foreground", icono: CircleDashed },
  enviada: { nombre: "Enviada", en: "Sent", clase: "bg-marca-tinta text-white dark:bg-white dark:text-marca-tinta", icono: Send },
  aprobada: { nombre: "Aprobada", en: "Approved", clase: "bg-correcto-suave text-correcto-texto", icono: CircleCheck },
  rechazada: { nombre: "Rechazada", en: "Sent back", clase: "bg-peligro-suave text-peligro-texto", icono: CircleX },
  retrasada: { nombre: "Retrasada", en: "Late", clase: "bg-aviso-suave text-aviso-texto", icono: ClockAlert },
  tuya: { nombre: "Tuya", en: "Yours", clase: "bg-muted text-foreground", icono: UserRound },
  // Sin token nuevo: la pastilla neutra de «Pendiente» y «Tuya»; la distingue la palabra y el icono del traslado del historial del almacén
  reasignada: { nombre: "Reasignada", en: "Reassigned", clase: "bg-muted text-foreground", icono: ArrowRightLeft },
};

export const nombreDistintivo = (d: Distintivo, idioma: Idioma = "es") => tx(idioma, DISTINTIVOS[d].nombre, DISTINTIVOS[d].en);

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

/** «Te queda 1» / «Te quedan 3»: los coches que aún puede limpiar quien mira. */
export const textoQuedan = (n: number, idioma: Idioma = "es") => tx(idioma, `Te ${n === 1 ? "queda" : "quedan"} ${n}`, `${n} left`);

/** «3 de 8 hechos» / «3 of 8 done». */
export const textoHechos = (hechos: number, total: number, idioma: Idioma = "es") => tx(idioma, `${hechos} de ${total} hechos`, `${hechos} of ${total} done`);

const retrasado = (idioma: Idioma) => tx(idioma, "Retrasado", "Late");
const martesDe = (l: { semana: string }, idioma: Idioma) => conMayuscula(fechaLarga(l.semana, idioma));

/** Lo que dice la tarjeta de un coche en Esta semana, línea a línea ("" = esa línea no sale). */
export function lineasTarjeta(l: { estado: EstadoLimpieza; semana: string }, hechos: number, total: number, ahora: Date = new Date(), idioma: Idioma = "es") {
  const tarde = esRetrasada(l, ahora);
  return {
    corregir: l.estado === "rechazada" ? tx(idioma, "Hay que corregir", "Needs fixing") : "",
    retrasado: tarde ? retrasado(idioma) : "",
    martes: tarde ? martesDe(l, idioma) : "",
    seguir: l.estado === "pendiente" && hechos > 0 ? tx(idioma, `Seguir: ${hechos} de ${total}`, `Continue: ${hechos} of ${total}`) : "",
    limpio: l.estado === "enviada" || l.estado === "aprobada" ? tx(idioma, "Limpio", "Clean") : "",
  };
}

/** Nombre accesible de la tarjeta (`limpieza.tarjeta.aria`): las mismas palabras que se ven en ella. */
export const nombreFila = (l: Limpieza, hechos: number, total: number, ahora: Date = new Date(), idioma: Idioma = "es") =>
  [nombreEn(l.coche, idioma), ...Object.values(lineasTarjeta(l, hechos, total, ahora, idioma))].filter(Boolean).join(", ");

/** «Martes 8 de diciembre» si la limpieza no es de este martes: distingue dos limpiezas del mismo coche. */
export const otroMartes = (l: { semana: string }, ahora: Date = new Date(), idioma: Idioma = "es") =>
  l.semana === semanaActual(ahora) ? "" : martesDe(l, idioma);

/** «Retrasado · Martes 8 de diciembre», para una por hacer de otro martes. */
export function retrasadoDe(l: { semana: string }, ahora: Date = new Date(), idioma: Idioma = "es") {
  const martes = otroMartes(l, ahora, idioma);
  return martes && `${retrasado(idioma)} · ${martes}`;
}

// ---------------------------------------------------------------------------
// Revisión del jefe (DISENO §4, TEXTOS §5)
// ---------------------------------------------------------------------------

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Fotos que tiene una limpieza: puntos hechos con su foto. */
export const fotosDe = (l: { resultados: Resultado[] }) => l.resultados.filter((r) => r.hecho && !!r.rutaFoto?.trim()).length;

/** La limpió quien mira. */
export const esPropia = (l: { limpiadoPor: string | null }, yo: string) => !!l.limpiadoPor && l.limpiadoPor === yo;

/**
 * La limpió quien mira y la tiene que revisar otro administrador. La cuenta del creador
 * (`propietario`) sí revisa las suyas. Lo decide el trigger; aquí solo se refleja.
 */
export const laRevisaOtro = (l: { limpiadoPor: string | null }, yo: Quien) => !yo.propietario && esPropia(l, yo.id);

const instante = (iso: string | null) => (iso ? Date.parse(iso) : 0);
// La más antigua primero: por martes y, dentro del mismo martes, por la hora de envío
const porEnvio = (a: Limpieza, b: Limpieza) => a.semana.localeCompare(b.semana) || instante(a.limpiadoEn) - instante(b.limpiadoEn) || porCoche(a, b);

/**
 * Cola de revisión (DISENO §4.1): las enviadas, de la más antigua a la más reciente.
 * Las que limpió quien mira van aparte («Las tuyas»), al final, salvo en la cuenta del
 * creador, que también las revisa: en su sitio. `enEspera`: las que se acaban de aprobar
 * y aún se pueden deshacer (D3); ya no salen en la cola.
 */
export function colaRevision(limpiezas: Limpieza[], yo: Quien, enEspera: ReadonlySet<string> = new Set()) {
  const enviadas = limpiezas.filter((l) => l.estado === "enviada" && !enEspera.has(l.id)).sort(porEnvio);
  return { porRevisar: enviadas.filter((l) => !laRevisaOtro(l, yo)), tuyas: enviadas.filter((l) => laRevisaOtro(l, yo)) };
}

/** Posición en la cola para «1 de 3» (null si no está: una de «Las tuyas» o ya revisada). */
export function posicionEnCola(porRevisar: { id: string }[], id: string) {
  const i = porRevisar.findIndex((l) => l.id === id);
  return i < 0 ? null : { n: i + 1, m: porRevisar.length };
}

/** La que toca después de revisar `actual`: la de detrás y, si era la última, la primera que quede. */
export function siguienteEnCola(porRevisar: { id: string }[], actual: string): string | null {
  const i = porRevisar.findIndex((l) => l.id === actual);
  const orden = i < 0 ? porRevisar : [...porRevisar.slice(i + 1), ...porRevisar.slice(0, i)];
  return orden.find((l) => l.id !== actual)?.id ?? null;
}

/** «1 limpieza por revisar» / «3 limpiezas por revisar» (aviso de Esta semana). */
export const textoPorRevisar = (n: number, idioma: Idioma = "es") =>
  tx(idioma, `${plural(n, "limpieza", "limpiezas")} por revisar`, `${plural(n, "cleaning", "cleanings")} to review`);

/** Línea de la fila en la cola: «Enviada hoy a las 10:42 · 3 fotos». */
export function lineaCola(l: Limpieza, ahora: Date = new Date()) {
  const fotos = plural(fotosDe(l), "foto", "fotos");
  return l.limpiadoEn ? `Enviada ${cuando(l.limpiadoEn, ahora)} · ${fotos}` : fotos;
}

/** Nombre accesible de la fila de la cola (`limpieza.revision.tarjeta.aria`). */
export function nombreFilaCola(l: Limpieza, yo: string, ahora: Date = new Date()) {
  const enviada = l.limpiadoEn ? `, enviada ${cuando(l.limpiadoEn, ahora)}` : "";
  return `${l.coche.nombre}, ${fechaLarga(l.semana)}${enviada}, ${plural(fotosDe(l), "foto", "fotos")}${esPropia(l, yo) ? ", tuya" : ""}`;
}

/** Cabecera de la revisión: «Martes 1 de diciembre · Limpió: … · Enviada el 1 de diciembre a las 17:10». */
export function cabeceraRevision(l: Limpieza, autor: string, ahora: Date = new Date()) {
  return [
    conMayuscula(fechaLarga(l.semana)),
    autor.trim() ? `Limpió: ${autor.trim()}` : "",
    l.limpiadoEn ? `Enviada ${cuando(l.limpiadoEn, ahora)}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

const ordenPuntos = (a: Punto, b: Punto) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, "es");

export type FotoRevision = { punto: Punto; ruta: string };

/**
 * Qué se enseña en la revisión de un coche: una foto grande por punto hecho con foto y,
 * debajo, los hechos sin foto. `borradas`: los que la tuvieron y se borró a los 90 días.
 * `puntos` son todos los del coche, también los dados de baja: uno de baja con resultado
 * guardado se sigue viendo (trampa T4).
 */
export function contenidoRevision(l: Pick<Limpieza, "cocheId" | "estado" | "limpiadoEn" | "resultados">, puntos: Punto[]) {
  const r = porPunto(l.resultados);
  const hechos = puntos
    .filter((p) => (p.cocheId == null || p.cocheId === l.cocheId) && r.get(p.id)?.hecho)
    .sort(ordenPuntos);
  const fotos: FotoRevision[] = hechos.flatMap((p) => {
    const ruta = r.get(p.id)?.rutaFoto?.trim();
    return ruta ? [{ punto: p, ruta }] : [];
  });
  const borradas = hechos.filter((p) => fotoBorrada(l, p, r.get(p.id)));
  const sinFoto = hechos.filter((p) => !r.get(p.id)?.rutaFoto?.trim() && !borradas.includes(p));
  return { fotos, borradas, sinFoto };
}

/** Nombre de un punto en la revisión: los dados de baja lo dicen (trampa T4). */
export const nombrePuntoRevision = (p: Punto) => (p.activo ? p.nombre : `${p.nombre} (punto ya no activo)`);

/** «Puntos sin foto, hechos: Asientos y Volante.» ("" si no hay ninguno). */
export const textoSinFoto = (puntos: Punto[]) => (puntos.length ? `Puntos sin foto, hechos: ${enLista(puntos.map(nombrePuntoRevision))}.` : "");

export type BloqueoRevision = "revisada" | "en-espera" | "propia" | "sin-conexion";

/**
 * Si se puede aprobar o rechazar y, si no, por qué (texto siempre visible encima de los
 * botones). Si se puede y la limpió quien mira (solo la cuenta del creador), el texto lo
 * avisa sin bloquear. La base de datos lo vuelve a comprobar todo (trigger limpieza_reglas).
 */
export function estadoRevision(o: {
  l: { estado: EstadoLimpieza; limpiadoPor: string | null };
  yo: Quien;
  enLinea: boolean;
  enEspera: boolean;
}): { puede: boolean; bloqueo: BloqueoRevision | null; texto: string } {
  if (o.enEspera) return { puede: false, bloqueo: "en-espera", texto: "Aprobada. Se guarda en unos segundos." };
  if (o.l.estado !== "enviada") return { puede: false, bloqueo: "revisada", texto: "Esta limpieza ya no está por revisar." };
  if (laRevisaOtro(o.l, o.yo)) return { puede: false, bloqueo: "propia", texto: "La limpiaste tú. La tiene que revisar otro administrador." };
  if (!o.enLinea) return { puede: false, bloqueo: "sin-conexion", texto: "Sin conexión. Podrás revisarla cuando vuelva la red." };
  return { puede: true, bloqueo: null, texto: esPropia(o.l, o.yo.id) ? "La limpiaste tú. Al revisarla, el historial dirá que la limpió y la revisó la misma persona." : "" };
}

/** El comentario de un rechazo vale si tiene algo más que espacios (la base de datos hace `btrim`). */
export const comentarioValido = (texto: string) => texto.trim().length > 0;

// ---------------------------------------------------------------------------
// Historial de Limpieza (DISENO §6, TEXTOS §6)
// ---------------------------------------------------------------------------
// Los nombres de quien limpió y de quien revisó salen de `limpieza_eventos.autor`
// (FICHA §6): así el empleado también los ve, aunque no pueda leer `perfiles`.

export type AccionEvento = "enviada" | "aprobada" | "rechazada" | "reasignada";

const ACCIONES: readonly AccionEvento[] = ["enviada", "aprobada", "rechazada", "reasignada"];

export type Evento = { id: number; limpiezaId: string; accion: AccionEvento; autor: string; comentario: string; fecha: string };

/** Fila de `limpieza_eventos` → evento. Una acción que la app no conoce no se enseña (null). */
export function eventoDeFila(f: Tables<"limpieza_eventos">): Evento | null {
  const accion = ACCIONES.find((a) => a === f.accion);
  if (!accion) return null;
  return { id: f.id, limpiezaId: f.limpieza_id, accion, autor: f.autor ?? "", comentario: f.comentario ?? "", fecha: f.fecha };
}

/** Un evento sin nombre (cuenta sin perfil): el mismo texto que el historial del almacén. */
export const nombreAutorEvento = (autor: string, idioma: Idioma = "es") => autor.trim() || tx(idioma, "Sin nombre", "No name");

/** «hoy, 10:42» o «8 de diciembre, 10:42» (TEXTOS §0 y §6). */
export function fechaYHora(iso: string, ahora: Date = new Date(), idioma: Idioma = "es"): string {
  const instante = new Date(iso);
  const dia = diaEnAmsterdam(instante);
  const hora = horaEnAmsterdam(instante);
  return `${dia === diaEnAmsterdam(ahora) ? tx(idioma, "hoy", "today") : diaYMes(aFecha(dia), idioma)}, ${hora}`;
}

/** Línea de un evento sin la acción (que va en su distintivo): «empleado · 8 de diciembre, 10:42». */
export const lineaEvento = (e: Evento, ahora: Date = new Date(), idioma: Idioma = "es") =>
  `${nombreAutorEvento(e.autor, idioma)} · ${fechaYHora(e.fecha, ahora, idioma)}`;

/** «Enviada · empleado · 8 de diciembre, 10:42» (`limpieza.historial.evento`, para leerlo de una vez). */
export const textoEvento = (e: Evento, ahora: Date = new Date(), idioma: Idioma = "es") => `${nombreDistintivo(e.accion, idioma)} · ${lineaEvento(e, ahora, idioma)}`;

const porFecha = (a: Evento, b: Evento) => Date.parse(a.fecha) - Date.parse(b.fecha) || a.id - b.id;

/**
 * Lo que dice la fila de una limpieza en el historial:
 * - `limpio`: el último envío (quién y cuándo).
 * - `reviso`: la revisión que dio su estado actual (solo si está aprobada o rechazada).
 *   Una rechazada que se volvió a enviar está «sin revisar»: su rechazo queda en los eventos.
 * - `comentario`: el del rechazo, solo si sigue rechazada (lo demás, en los eventos).
 * - `reasignada`: si alguna vez se reasignó (M5).
 * - `eventos`: todos, del más antiguo al más reciente.
 */
export function resumenHistorial(l: { estado: EstadoLimpieza; comentario: string }, eventos: Evento[]) {
  const ordenados = [...eventos].sort(porFecha);
  const ultimo = (acciones: AccionEvento[]) => [...ordenados].reverse().find((e) => acciones.includes(e.accion)) ?? null;
  const revisada = l.estado === "aprobada" || l.estado === "rechazada";
  const reviso = revisada ? ultimo(["aprobada", "rechazada"]) : null;
  const comentario = l.estado === "rechazada" ? (l.comentario.trim() || (reviso?.accion === "rechazada" ? reviso.comentario.trim() : "")) : "";
  return {
    eventos: ordenados,
    limpio: ultimo(["enviada"]),
    reviso,
    sinRevisar: l.estado === "enviada",
    comentario,
    reasignada: ordenados.some((e) => e.accion === "reasignada"),
  };
}

/**
 * La limpió y la revisó la misma persona (solo puede la cuenta del creador). Por id y no por
 * nombre: dos personas pueden llamarse igual. Solo aprobada o rechazada: al volver a enviarla
 * deja de tener revisor.
 */
export const mismaPersona = (l: { estado: EstadoLimpieza; limpiadoPor: string | null; revisadoPor: string | null }) =>
  (l.estado === "aprobada" || l.estado === "rechazada") && !!l.limpiadoPor && l.limpiadoPor === l.revisadoPor;

/** Distintivos de la fila del historial: los de su estado y, si se reasignó, «Reasignada». */
export const distintivosHistorial = (l: { estado: EstadoLimpieza; semana: string }, reasignada: boolean, ahora: Date = new Date()): Distintivo[] => [
  ...distintivosDe(l, ahora),
  ...(reasignada ? (["reasignada"] as const) : []),
];

/** Limpiezas agrupadas por martes (h2 de cada grupo), del más reciente al más antiguo; dentro, por el orden de los coches. */
export function agruparPorMartes(limpiezas: Limpieza[]): { semana: string; limpiezas: Limpieza[] }[] {
  const grupos = new Map<string, Limpieza[]>();
  for (const l of limpiezas) grupos.set(l.semana, [...(grupos.get(l.semana) ?? []), l]);
  return [...grupos.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([semana, ls]) => ({ semana, limpiezas: [...ls].sort(porCoche) }));
}

// Meses del filtro. Una limpieza es del mes de su martes («AAAA-MM»).

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

export const mesDe = (dia: string) => dia.slice(0, 7);
export const mesActual = (ahora: Date = new Date()) => mesDe(diaEnAmsterdam(ahora));

/** Martes del mes: desde el día 1 (incluido) hasta el día 1 del mes siguiente (sin incluir). */
export function rangoMes(mes: string): { desde: string; hasta: string } {
  const [a, m] = mes.split("-").map(Number);
  const siguiente = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
  return { desde: `${mes}-01`, hasta: `${siguiente}-01` };
}

/** «Diciembre 2026» (`limpieza.historial.filtro.mes.valor`). */
export function nombreMes(mes: string, idioma: Idioma = "es"): string {
  const [a, m] = mes.split("-").map(Number);
  return `${tx(idioma, conMayuscula(MESES[m - 1]), MONTHS[m - 1])} ${a}`;
}

/** «diciembre de 2026», dentro de una frase (informe mensual). */
export function mesEnFrase(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return `${MESES[m - 1]} de ${a}`;
}

/**
 * Meses que ofrece el filtro: del actual hacia atrás hasta el de la primera limpieza.
 * Sin limpiezas, solo el actual. `extra`: un mes que llega en la dirección y no está (se añade en su sitio).
 */
export function mesesHistorial(primeraSemana: string | null, ahora: Date = new Date(), extra?: string): string[] {
  const actual = mesActual(ahora);
  const desde = primeraSemana && mesDe(primeraSemana) < actual ? mesDe(primeraSemana) : actual;
  const meses: string[] = [];
  let [a, m] = actual.split("-").map(Number);
  while (meses.length < 600) {
    const mes = `${a}-${String(m).padStart(2, "0")}`;
    meses.push(mes);
    if (mes <= desde) break;
    m -= 1;
    if (m === 0) [a, m] = [a - 1, 12];
  }
  if (extra && MES.test(extra) && !meses.includes(extra)) return [...meses, extra].sort((x, y) => y.localeCompare(x));
  return meses;
}

export type FiltrosHistorial = { coche: string | null; mes: string; estado: EstadoLimpieza | null };

const ESTADOS: readonly EstadoLimpieza[] = ["pendiente", "enviada", "aprobada", "rechazada"];

/** Filtros desde la dirección (`?coche=&mes=&estado=`). Lo que no vale se ignora; sin mes, el mes en curso. */
export function leerFiltros(params: URLSearchParams, ahora: Date = new Date()): FiltrosHistorial {
  const mes = params.get("mes") ?? "";
  const estado = ESTADOS.find((e) => e === params.get("estado")) ?? null;
  // Un id mal escrito daría error en la base de datos (la columna es uuid): se ignora
  const coche = params.get("coche") ?? "";
  return { coche: esUuid(coche) ? coche : null, mes: MES.test(mes) ? mes : mesActual(ahora), estado };
}

/** Filtros → dirección. Los que están como por defecto no se escriben. */
export function aParams(f: FiltrosHistorial, ahora: Date = new Date()): URLSearchParams {
  const p = new URLSearchParams();
  if (f.coche) p.set("coche", f.coche);
  if (f.mes !== mesActual(ahora)) p.set("mes", f.mes);
  if (f.estado) p.set("estado", f.estado);
  return p;
}

/** Si hay algún filtro distinto del de por defecto (para «Quitar filtros»). */
export const hayFiltros = (f: FiltrosHistorial, ahora: Date = new Date()) => !!f.coche || !!f.estado || f.mes !== mesActual(ahora);

/** Chips de estado (TEXTOS §6), en este orden. */
export const CHIPS_ESTADO: { estado: EstadoLimpieza | null; nombre: string; en: string }[] = [
  { estado: null, nombre: "Todos", en: "All" },
  { estado: "pendiente", nombre: "Pendientes", en: "Pending" },
  { estado: "enviada", nombre: "Enviadas", en: "Sent" },
  { estado: "aprobada", nombre: "Aprobadas", en: "Approved" },
  { estado: "rechazada", nombre: "Rechazadas", en: "Sent back" },
];

// ---------------------------------------------------------------------------
// Reasignar una limpieza rechazada (M5, DISENO §12, TEXTOS §14)
// ---------------------------------------------------------------------------
// Lo decide `reasignar_limpieza()` en la base de datos; aquí solo se refleja para
// enseñar el aviso y la lista de personas. El jefe (admin) puede leer `perfiles`
// entero (política «Ver perfiles», con es_usuario()): id, nombre, rol y activo.

export type Persona = { id: string; nombre: string; rol: string; activo: boolean };

/** Puede hacer limpiezas: activa y con rol limpieza o admin. Igual que `persona_en_limpieza()`. */
export const tieneAccesoLimpieza = (p: Persona | undefined) => !!p && p.activo && (p.rol === "admin" || p.rol === "limpieza");

/**
 * Se ofrece «Reasignar»: quien mira es admin, la limpieza está rechazada y quien la hizo
 * ya no tiene acceso (baja, cambio de rol o cuenta borrada: sin perfil). Si la lista de
 * personas aún no se ha leído, no se ofrece.
 */
export function sePuedeReasignar(l: { estado: EstadoLimpieza; limpiadoPor: string | null }, rol: string, personas: Persona[] | undefined) {
  if (rol !== "admin" || l.estado !== "rechazada" || !l.limpiadoPor || !personas) return false;
  return !tieneAccesoLimpieza(personas.find((p) => p.id === l.limpiadoPor));
}

/** A quién se puede reasignar: activa, con rol limpieza o admin, y que no sea quien la rechazó (ni quien la hizo). Por nombre. */
export const candidatosReasignar = (l: { limpiadoPor: string | null; revisadoPor: string | null }, personas: Persona[]) =>
  personas
    .filter((p) => tieneAccesoLimpieza(p) && p.id !== l.revisadoPor && p.id !== l.limpiadoPor)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

const NOMBRE_ROL: Record<string, string> = { admin: "Administrador", limpieza: "Limpieza" };

/** Opción del selector: «Persona (Limpieza)» o, para quien mira, «Persona (tú)». */
export const etiquetaPersona = (p: Persona, yo: string) => `${p.nombre} (${p.id === yo ? "tú" : (NOMBRE_ROL[p.rol] ?? p.rol)})`;

/** Errores de reasignar tras los que la limpieza ya no es la que se veía: se cierra el diálogo y se relee. */
export const reasignarCambioLaLimpieza = (codigo: CodigoError) => codigo === "no_existe" || codigo === "no_rechazada" || codigo === "autor_activo";

// ---------------------------------------------------------------------------
// Errores: la app no enseña nunca el texto de la base de datos (TEXTOS §8)
// ---------------------------------------------------------------------------

export type CodigoError =
  | "sin_permiso"
  | "ya_revisada"
  | "reenviada"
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
  reenviada: "La limpieza se ha vuelto a enviar. Revísala otra vez.",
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

/** Los mismos, en inglés (los del jefe también: así ninguno se queda sin texto). */
const MENSAJES_EN: Record<CodigoError, string> = {
  sin_permiso: "You are not allowed to do this. If you think this is a mistake, talk to the boss.",
  ya_revisada: "Another administrator has already reviewed it. The list is up to date now.",
  reenviada: "This cleaning was sent again. Review it again.",
  no_pendiente: "This cleaning cannot be sent any more. The list is up to date now.",
  no_suya: "Another person did this cleaning. If that person is gone, ask the boss to give it to you.",
  no_existe: "This cleaning no longer exists. The list is up to date now.",
  no_rechazada: "Only a cleaning that was sent back can be reassigned. The list is up to date now.",
  autor_activo: "The person who did this cleaning still has access. That person has to fix it.",
  persona_invalida: "Choose someone with access to Cleaning and an active account.",
  es_revisor: "The person who sent this cleaning back cannot take it. Choose someone else.",
  sin_puntos: "This vehicle has no cleaning steps, so it cannot be sent. Tell the boss.",
  incompleta: "Some steps or photos are missing. Check them and try again.",
  propia: "You cannot approve or send back a cleaning you did yourself. Another administrator has to review it.",
  sin_comentario: "Write what needs fixing before you send it back.",
  cerrada: "This cleaning was already sent or approved. It cannot be changed.",
  foto_invalida: "This photo does not belong to this cleaning. Take it again from here.",
  formato_foto: "This kind of photo does not work. Take it with the phone camera.",
  tamano_foto: "The photo is too big. Take it again with the phone camera.",
  sin_conexion: "No connection. Nothing was saved. Try again when the network is back.",
  desconocido: "Something went wrong. Try again in a moment. If it happens again, tell the boss.",
};

export const mensaje = (codigo: CodigoError, idioma: Idioma = "es") => (idioma === "en" ? MENSAJES_EN : MENSAJES)[codigo];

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

export const mensajeDeError = (error: unknown, idioma: Idioma = "es") => mensaje(codigoDeError(error), idioma);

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
 * rechazada. En la revisión (fase 5): `ya_revisada` si ya no está enviada y
 * `reenviada` si sigue enviada pero no es el envío que se estaba mirando (`vista`).
 */
export function motivoSinPermiso(
  l: { estado: EstadoLimpieza; limpiadoPor: string | null; limpiadoEn?: string | null } | null,
  yo: string,
  donde: "ficha" | "revision",
  vista?: { limpiadoEn: string | null },
): CodigoError {
  if (!l) return "sin_permiso";
  if (donde === "revision") {
    if (l.estado !== "enviada") return "ya_revisada";
    return vista && l.limpiadoEn !== vista.limpiadoEn ? "reenviada" : "sin_permiso";
  }
  if (!esSuya(l, yo)) return "no_suya";
  if (l.estado !== "pendiente" && l.estado !== "rechazada") return "no_pendiente";
  return "sin_permiso";
}
