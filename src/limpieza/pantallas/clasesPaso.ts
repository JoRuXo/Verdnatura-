// Tamaños del paso a paso (DISENO §14.5): más grandes que los del resto de la app, pensados
// para usarse sin experiencia previa. Los colores son los del `Button` de siempre.

/** Botón principal: 72 px. Uno por pantalla. */
export const GRANDE = "h-auto min-h-[72px] w-full gap-3 whitespace-normal rounded-[36px] px-6 text-[23px] font-bold leading-tight [&_svg]:size-7";
/** Segundo botón, debajo del principal: 54 px. */
export const SEGUNDO = "h-auto min-h-[54px] w-full whitespace-normal rounded-[27px] border-2 text-lg font-semibold";
/** Atrás y Escuchar: 52 px. */
export const REDONDO =
  "flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full bg-muted transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
export const TITULO = "scroll-mt-40 break-words text-[26px] font-bold leading-tight focus:outline-none";
