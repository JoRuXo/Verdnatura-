import { supabase } from "@/integrations/supabase/client";
import { cargarMarca } from "@/exportar/marca";
import { descargar } from "@/exportar/miniaturas";
import {
  COLUMNAS_COCHE,
  deFila,
  esRetrasada,
  eventoDeFila,
  nombreAutorEvento,
  rangoMes,
  resumenHistorial,
  type EstadoLimpieza,
  type Evento,
  type Limpieza,
} from "./modelo";

// Informe mensual de Limpieza (DISENO §13): los datos del mes, ya contados y ordenados,
// y su descarga. El Excel (excel.ts) se carga aparte, solo al pedirlo: ExcelJS pesa mucho.

// ---------------------------------------------------------------------------
// Lectura: todo el mes
// ---------------------------------------------------------------------------

/** Filas por petición. Da igual si Supabase corta antes (su límite son 1.000): se sigue desde donde se quedó. */
const POR_PETICION = 500;

type Respuesta<T> = PromiseLike<{ data: T[] | null; error: unknown; count: number | null }>;

/** Lee todas las filas de una consulta, página a página, y comprueba que no falta ninguna. */
export async function leerTodo<T extends { id: string | number }>(pagina: (desde: number, hasta: number) => Respuesta<T>): Promise<T[]> {
  const filas: T[] = [];
  for (;;) {
    const { data, error, count } = await pagina(filas.length, filas.length + POR_PETICION - 1);
    if (error) throw error;
    filas.push(...(data ?? []));
    if (count != null && filas.length >= count) break;
    if (!data?.length) {
      if (count != null) throw new Error(`Faltan filas: han llegado ${filas.length} de ${count}`);
      break;
    }
  }
  // Si alguien da de alta una limpieza mientras se lee, una fila puede llegar dos veces
  return [...new Map(filas.map((f) => [f.id, f])).values()];
}

export type DatosMes = { limpiezas: Limpieza[]; eventos: Evento[] };

/** Las limpiezas de un mes («AAAA-MM») con sus eventos. Sin las notas del coche: son solo de Gestión. */
export async function leerMes(mes: string): Promise<DatosMes> {
  const { desde: primerDia, hasta: finMes } = rangoMes(mes);
  const [limpiezas, eventos] = await Promise.all([
    leerTodo((desde, hasta) =>
      supabase
        .from("limpiezas")
        .select(`*, coches(${COLUMNAS_COCHE})` as const, { count: "exact" })
        .gte("semana", primerDia)
        .lt("semana", finMes)
        .order("semana", { ascending: true })
        .order("id", { ascending: true })
        .range(desde, hasta),
    ),
    // El evento guarda la semana de su limpieza, que no cambia nunca
    leerTodo((desde, hasta) =>
      supabase
        .from("limpieza_eventos")
        .select("*", { count: "exact" })
        .gte("semana", primerDia)
        .lt("semana", finMes)
        .order("id", { ascending: true })
        .range(desde, hasta),
    ),
  ]);
  return {
    limpiezas: limpiezas.map((f) => deFila({ ...f, limpieza_resultados: null })),
    eventos: eventos.flatMap((f) => eventoDeFila(f) ?? []),
  };
}

// ---------------------------------------------------------------------------
// Preparación
// ---------------------------------------------------------------------------

/** Quién y cuándo (instante ISO, tal como llega de la base de datos). */
export type Firma = { autor: string; fecha: string };

export type FilaDetalle = {
  coche: string;
  /** Martes, «AAAA-MM-DD». */
  semana: string;
  estado: EstadoLimpieza;
  retrasada: boolean;
  limpio: Firma | null;
  reviso: Firma | null;
  comentario: string;
};

/** `tocaban` = aprobadas + enviadas + pendientes + rechazadas. Las retrasadas ya están contadas en su estado. */
export type Cuenta = { tocaban: number; aprobadas: number; enviadas: number; pendientes: number; rechazadas: number; retrasadas: number };

export type InformeMes = {
  /** «AAAA-MM». */
  mes: string;
  fecha: Date;
  /** Quién lo ha pedido. */
  autor: string;
  coches: (Cuenta & { coche: string })[];
  total: Cuenta;
  detalle: FilaDetalle[];
};

const nombreCoche = (l: Limpieza) => (l.coche.activo ? l.coche.nombre : `${l.coche.nombre} (de baja)`);

const contar = (filas: { estado: EstadoLimpieza; retrasada: boolean }[]): Cuenta => {
  const en = (estado: EstadoLimpieza) => filas.filter((f) => f.estado === estado).length;
  return {
    tocaban: filas.length,
    aprobadas: en("aprobada"),
    enviadas: en("enviada"),
    pendientes: en("pendiente"),
    rechazadas: en("rechazada"),
    retrasadas: filas.filter((f) => f.retrasada).length,
  };
};

/** Cuenta y ordena: los coches como en Gestión (los de baja, al final) y el detalle por martes y coche. */
export function prepararInformeMes(mes: string, { limpiezas, eventos }: DatosMes, autor: string, fecha = new Date()): InformeMes {
  const eventosDe = new Map<string, Evento[]>();
  for (const e of eventos) eventosDe.set(e.limpiezaId, [...(eventosDe.get(e.limpiezaId) ?? []), e]);
  const firma = (e: Evento | null): Firma | null => (e ? { autor: nombreAutorEvento(e.autor), fecha: e.fecha } : null);

  const porCoche = (a: Limpieza, b: Limpieza) =>
    Number(!a.coche.activo) - Number(!b.coche.activo) ||
    a.coche.orden - b.coche.orden ||
    a.coche.nombre.localeCompare(b.coche.nombre, "es") ||
    a.cocheId.localeCompare(b.cocheId);
  const filas = [...limpiezas]
    .sort((a, b) => a.semana.localeCompare(b.semana) || porCoche(a, b))
    .map((l) => {
      const r = resumenHistorial(l, eventosDe.get(l.id) ?? []);
      const fila: FilaDetalle = {
        coche: nombreCoche(l),
        semana: l.semana,
        estado: l.estado,
        retrasada: esRetrasada(l, fecha),
        limpio: firma(r.limpio),
        reviso: firma(r.reviso),
        comentario: r.comentario,
      };
      return { l, fila };
    });

  // Por id y no por nombre: dos coches se pueden llamar igual
  const primera = new Map<string, Limpieza>();
  for (const { l } of filas) if (!primera.has(l.cocheId)) primera.set(l.cocheId, l);
  return {
    mes,
    fecha,
    autor,
    coches: [...primera.values()].sort(porCoche).map((c) => ({
      coche: nombreCoche(c),
      ...contar(filas.filter(({ l }) => l.cocheId === c.cocheId).map(({ fila }) => fila)),
    })),
    total: contar(filas.map(({ fila }) => fila)),
    detalle: filas.map(({ fila }) => fila),
  };
}

// ---------------------------------------------------------------------------
// Descarga
// ---------------------------------------------------------------------------

/** «Limpieza Verdnatura 2026-12.xlsx» */
export const nombreFicheroMes = (mes: string) => `Limpieza Verdnatura ${mes}.xlsx`;

/** Prepara el Excel de un mes y lo descarga. Devuelve el nombre del archivo, o null si ese mes no hay limpiezas (no se descarga nada). */
export async function descargarInformeMes(mes: string, autor: string): Promise<string | null> {
  const datos = await leerMes(mes);
  if (!datos.limpiezas.length) return null;
  const [{ crearExcelLimpieza }, marca] = await Promise.all([
    import("./excel"),
    // Sin el logo, el informe sale igual con el nombre escrito
    cargarMarca(false).catch((e) => (console.warn("No se ha podido cargar el logo", e), { logo: undefined })),
  ]);
  const libro = await crearExcelLimpieza(prepararInformeMes(mes, datos, autor), marca.logo);
  const nombre = nombreFicheroMes(mes);
  descargar(new Blob([libro], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), nombre);
  return nombre;
}
