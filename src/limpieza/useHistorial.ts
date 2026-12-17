import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { COLUMNAS_COCHE, cocheDeFila, deFila, eventoDeFila, rangoMes, type Coche, type Evento, type FiltrosHistorial, type Limpieza } from "./modelo";

// Datos del historial de Limpieza (/limpieza/historial, DISENO §6). Lo leen el jefe
// y el empleado: `limpiezas`, `coches` y `limpieza_eventos` se leen con en_limpieza().
// Los nombres salen de `limpieza_eventos.autor` (el empleado no lee `perfiles`).
// Todas las claves empiezan por "limpieza": el tiempo real las relee cuando cambian
// limpiezas (y con ellas llega su evento), resultados, coches o puntos.

export const CLAVE_HISTORIAL_LIMPIEZA = ["limpieza", "historial"] as const;

/** Limpiezas por página («Ver más», como el historial del almacén). */
export const POR_PAGINA_HISTORIAL = 30;

export type PaginaHistorial = { limpiezas: Limpieza[]; eventos: Evento[] };

/** Una página de limpiezas del mes (las más recientes primero) con todos sus eventos. */
async function leerPagina(filtros: FiltrosHistorial, desde: number, porPagina: number): Promise<PaginaHistorial> {
  const { desde: primerDia, hasta } = rangoMes(filtros.mes);
  let q = supabase
    .from("limpiezas")
    .select(`*, coches(${COLUMNAS_COCHE})` as const)
    .gte("semana", primerDia)
    .lt("semana", hasta)
    .order("semana", { ascending: false })
    .order("id", { ascending: true })
    .range(desde, desde + porPagina - 1);
  if (filtros.coche) q = q.eq("coche_id", filtros.coche);
  if (filtros.estado) q = q.eq("estado", filtros.estado);
  const { data, error } = await q;
  if (error) throw error;
  const limpiezas = (data ?? []).map((f) => deFila({ ...f, limpieza_resultados: null }));
  if (!limpiezas.length) return { limpiezas, eventos: [] };
  const ev = await supabase
    .from("limpieza_eventos")
    .select("*")
    .in(
      "limpieza_id",
      limpiezas.map((l) => l.id),
    )
    .order("fecha", { ascending: true });
  if (ev.error) throw ev.error;
  return { limpiezas, eventos: (ev.data ?? []).flatMap((f) => eventoDeFila(f) ?? []) };
}

export function useHistorialLimpieza(filtros: FiltrosHistorial, porPagina = POR_PAGINA_HISTORIAL) {
  return useInfiniteQuery({
    queryKey: [...CLAVE_HISTORIAL_LIMPIEZA, "lista", filtros, porPagina],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => leerPagina(filtros, pageParam, porPagina),
    getNextPageParam: (ultima, paginas) => (ultima.limpiezas.length < porPagina ? undefined : paginas.length * porPagina),
    staleTime: 15_000,
  });
}

/** Martes de la limpieza más antigua (para los meses del filtro). null si no hay ninguna. */
export function usePrimeraSemana() {
  return useQuery({
    queryKey: [...CLAVE_HISTORIAL_LIMPIEZA, "primera"],
    queryFn: async () => {
      const { data, error } = await supabase.from("limpiezas").select("semana").order("semana", { ascending: true }).limit(1);
      if (error) throw error;
      return data?.[0]?.semana ?? null;
    },
    staleTime: 60_000,
  });
}

/** Todos los coches, también los dados de baja (salen en el filtro con «(de baja)»). */
export function useCochesHistorial() {
  return useQuery({
    queryKey: [...CLAVE_HISTORIAL_LIMPIEZA, "coches"],
    queryFn: async (): Promise<Coche[]> => {
      const { data, error } = await supabase.from("coches").select(COLUMNAS_COCHE);
      if (error) throw error;
      return (data ?? []).map(cocheDeFila).sort((a, b) => Number(!a.activo) - Number(!b.activo) || a.orden - b.orden || a.nombre.localeCompare(b.nombre, "es"));
    },
    staleTime: 60_000,
  });
}
