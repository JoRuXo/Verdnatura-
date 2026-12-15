// Interruptores de funciones: se encienden o se apagan sin tocar el resto del código.
export const FUNCIONES: Record<"codigosQR" | "limpieza", boolean> = {
  /** Etiquetas con código QR para pegar en cada zona de la nave: al escanearlas se abre esa zona. En pausa. */
  codigosQR: false,
  /**
   * Apartado Limpieza de coches eléctricos (docs/limpieza/FICHA.md).
   * true: lo ven los administradores y el rol limpieza. false: no sale en ningún menú, /limpieza
   * lleva al inicio y el empleado de limpieza ve «Limpieza no está disponible».
   * Encendido el 2026-12-15, tras el recorrido completo en una copia local con las migraciones reales.
   */
  limpieza: true,
};
