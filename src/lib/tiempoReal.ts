import { useEffect, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// Cambios en tiempo real: cuando alguien toca algo desde otro móvil u
// ordenador, Supabase avisa y se vuelven a leer los datos afectados.

/** Tabla de la base de datos → datos de la app que hay que releer. */
const RELEER: Record<string, string[]> = {
  articulos: ["articulos"],
  existencias: ["articulos"],
  elementos_mapa: ["elementos_mapa"],
  historial: ["historial"],
  // Limpieza: todas sus consultas cuelgan de la clave "limpieza" (src/limpieza/useLimpieza.ts)
  limpiezas: ["limpieza"],
  limpieza_resultados: ["limpieza"],
  // Las notas de los coches no se escuchan (solo las lee el administrador): al cambiarlas,
  // editar_coche() toca también la fila de `coches`, y con eso llega el aviso
  coches: ["limpieza"],
  limpieza_puntos: ["limpieza"],
};

const TABLAS_ALMACEN = ["articulos", "existencias", "elementos_mapa", "historial"];
const TABLAS_LIMPIEZA = ["limpiezas", "limpieza_resultados", "coches", "limpieza_puntos"];

/**
 * Tablas que escucha cada persona: solo las que puede leer. Así el empleado de
 * limpieza no se suscribe al almacén y el rol equipo no se suscribe a Limpieza.
 */
export const tablasTiempoReal = (almacen: boolean, limpieza: boolean) => [
  ...(almacen ? TABLAS_ALMACEN : []),
  ...(limpieza ? TABLAS_LIMPIEZA : []),
];

type Conexion = "conectando" | "conectado" | "sin-conexion";
let conexion: Conexion = "conectando";
const oyentes = new Set<() => void>();
const ponerConexion = (c: Conexion) => {
  conexion = c;
  oyentes.forEach((f) => f());
};

/** Si los cambios de los demás están llegando al momento. */
export function useConexionTiempoReal() {
  return useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => {
        oyentes.delete(f);
      };
    },
    () => conexion,
  );
}

export function useTiempoReal(tablas: string[]) {
  const queryClient = useQueryClient();
  // La lista cambia de referencia en cada render: el canal depende de su contenido
  const clave = tablas.join(",");

  useEffect(() => {
    const escuchadas = clave ? clave.split(",") : [];
    if (!escuchadas.length) return;
    const pendientes = new Set<string>();
    let espera: number | undefined;
    // Una ráfaga de cambios (p. ej. guardar el mapa) se junta en una sola lectura
    const releer = (tabla: string) => {
      RELEER[tabla]?.forEach((c) => pendientes.add(c));
      window.clearTimeout(espera);
      espera = window.setTimeout(() => {
        pendientes.forEach((c) => void queryClient.invalidateQueries({ queryKey: [c] }));
        pendientes.clear();
      }, 300);
    };

    // Un nombre por combinación de tablas: si cambian (p. ej. se enciende Limpieza), no se
    // reutiliza el canal anterior mientras se está cerrando
    let canal = supabase.channel(`cambios-verdnatura:${clave}`);
    for (const tabla of escuchadas) {
      canal = canal.on("postgres_changes", { event: "*", schema: "public", table: tabla }, () => releer(tabla));
    }
    canal.subscribe((estado) => {
      if (estado === "SUBSCRIBED") {
        // Al volver la conexión puede haberse perdido algún aviso: se relee todo
        if (conexion === "sin-conexion") escuchadas.forEach(releer);
        ponerConexion("conectado");
      } else if (estado === "CHANNEL_ERROR" || estado === "TIMED_OUT" || estado === "CLOSED") {
        ponerConexion("sin-conexion");
      }
    });

    return () => {
      window.clearTimeout(espera);
      void supabase.removeChannel(canal);
    };
  }, [queryClient, clave]);
}
