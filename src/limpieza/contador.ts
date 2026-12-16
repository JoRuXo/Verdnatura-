import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { tx, type Idioma } from "@/lib/idioma";

// Contador de limpiezas por revisar (DISENO §5 y §11.3). Lo usa la barra de toda
// la app, así que este archivo va en el trozo inicial: no importa nada más de
// Limpieza (ni modelo.ts ni las pantallas), solo una consulta pequeña.

/** Quien mira. La cuenta del creador (`propietario`) también puede revisar lo que limpió ella. */
export type Quien = { id: string; propietario: boolean };

/**
 * Empieza por "limpieza": el tiempo real (RELEER de limpiezas) lo vuelve a contar solo.
 * Lleva `propietario`: con él se cuentan otras limpiezas, y los dos recuentos no se mezclan.
 */
export const clavePorRevisar = (yo: Quien) => ["limpieza", "por-revisar", yo.id, yo.propietario] as const;

// Aprobadas que aún no se han escrito (D3: se pueden deshacer). En la base de datos siguen
// enviadas: si el contador se vuelve a leer en ese rato, no se cuentan.
const sinContar = new Set<string>();
export const noContar = (id: string) => void sinContar.add(id);
export const volverAContar = (id: string) => void sinContar.delete(id);

/**
 * Cuántas limpiezas puede revisar esta persona (D4): las enviadas que no limpió
 * ella; la cuenta del creador, todas las enviadas. Las mismas que `porRevisar` en
 * `colaRevision` (modelo.ts). Solo cuenta (`head`): no trae ninguna fila.
 */
export async function contarPorRevisar(yo: Quien): Promise<number> {
  let consulta = supabase.from("limpiezas").select("id", { count: "exact", head: true }).eq("estado", "enviada");
  if (!yo.propietario) consulta = consulta.neq("limpiado_por", yo.id);
  if (sinContar.size) consulta = consulta.not("id", "in", `(${[...sinContar].join(",")})`);
  const { count, error } = await consulta;
  if (error) throw error;
  return count ?? 0;
}

/** `activo`: solo el administrador con Limpieza encendida; para los demás no se pregunta nada. */
export function usePorRevisar(yo: Quien, activo: boolean) {
  const consulta = useQuery({
    queryKey: clavePorRevisar(yo),
    queryFn: () => contarPorRevisar(yo),
    enabled: activo,
    staleTime: 15_000,
  });
  return activo ? (consulta.data ?? 0) : 0;
}

/** «3» o «9+» a partir de 10 (`limpieza.contador`). Con 0 no se pinta (""). */
export const textoContador = (n: number) => (n <= 0 ? "" : n > 9 ? "9+" : String(n));

/** Nombre accesible con el número: «Limpieza, 3 por revisar» (sin contador, solo el nombre). */
export const conPorRevisar = (nombre: string, n: number, idioma: Idioma = "es") => (n > 0 ? `${nombre}, ${n} ${tx(idioma, "por revisar", "to review")}` : nombre);

/** Pastilla del contador: la del rol de administrador de Usuarios (DISENO §11.3). Oculta a lectores: el número va en el nombre. */
export const CLASE_CONTADOR =
  "rounded-full bg-marca-tinta px-1.5 py-0.5 text-[11px] font-semibold leading-none tabular-nums text-white dark:bg-white dark:text-marca-tinta";
