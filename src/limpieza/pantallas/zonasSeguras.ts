// Zonas seguras del móvil (R4). Con `viewport-fit=cover` en index.html la página llega hasta
// los bordes del iPhone y `env(safe-area-inset-*)` deja de valer 0: la barra de inicio abajo y,
// en horizontal, la muesca a un lado. Los lados de la página los aparta `body` (src/index.css);
// lo fijo (`fixed`) va aparte, porque se coloca respecto a la pantalla y no a `body`.
// Las barras fijas de abajo ya lo llevan: usePieFijo.ts, PasoAPaso.tsx y Listo.tsx.
// Clases enteras, para que Tailwind las encuentre. Diseño en DISENO §8 («Zonas seguras»).

/** Final de una página sin pie fijo: lo último no queda bajo la barra de inicio. Como `py-5 sm:py-6` donde no la hay. */
export const FINAL_SEGURO = "pb-[max(env(safe-area-inset-bottom),1.25rem)] sm:pb-[max(env(safe-area-inset-bottom),1.5rem)]";

/**
 * Alto máximo de un diálogo con formulario (centrado): al menos un 5 % de aire arriba y abajo,
 * o la zona segura si es mayor (en horizontal, la barra de inicio). Sustituye a `max-h-[90dvh]`.
 */
export const ALTO_DIALOGO = "max-h-[calc(100dvh-2*max(5dvh,env(safe-area-inset-top),env(safe-area-inset-bottom)))]";

/**
 * Tamaño del visor de fotos (casi toda la pantalla): no se mete bajo la muesca en horizontal
 * ni bajo la barra de inicio. Sustituye a `w-[calc(100vw-1rem)] max-h-[92dvh] sm:max-h-[88dvh]`.
 */
export const TAMANO_VISOR =
  "w-[calc(100vw-1rem-env(safe-area-inset-left)-env(safe-area-inset-right))] max-h-[calc(100dvh-2*max(4dvh,env(safe-area-inset-top),env(safe-area-inset-bottom)))] sm:max-h-[calc(100dvh-2*max(6dvh,env(safe-area-inset-top),env(safe-area-inset-bottom)))]";
