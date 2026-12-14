// Lo que hay que terminar antes de cerrar la sesión (después ya no hay permiso para
// guardar). Cada apartado se apunta aquí al cargarse: así la sesión no importa nada de
// Limpieza y su código sigue fuera del trozo inicial.

const tareas = new Set<() => Promise<unknown>>();

/** Apunta una tarea. Devuelve cómo quitarla. */
export function antesDeSalir(tarea: () => Promise<unknown>) {
  tareas.add(tarea);
  return () => {
    tareas.delete(tarea);
  };
}

/** Como mucho se espera esto: sin red, «Salir» no se queda bloqueado. */
export const TOPE_SALIR_MS = 2000;

/** Espera a que terminen las tareas apuntadas, con tope. Nunca falla. */
export async function terminarAntesDeSalir(tope = TOPE_SALIR_MS) {
  if (!tareas.size) return;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.allSettled([...tareas].map(async (tarea) => tarea())),
    new Promise((listo) => {
      reloj = setTimeout(listo, tope);
    }),
  ]);
  clearTimeout(reloj);
}
