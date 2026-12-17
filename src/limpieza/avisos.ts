import type { ExternalToast } from "sonner";

// Dónde salen los avisos de Limpieza. Por defecto (abajo) tapan la barra fija de la ficha
// y de la revisión: salen arriba, bajo la cabecera. Se pide aviso por aviso: los del
// resto de la app no cambian de sitio.

/**
 * Lo que Sonner ya separa del borde de arriba (en el móvil, hasta 600 px de ancho, y en el
 * ordenador), o la zona segura de arriba si es mayor (`src/components/ui/sonner.tsx`).
 */
const SEPARACION = { movil: 16, ordenador: 32 };
const AIRE = 8;

/** Lo que vale `env(safe-area-inset-top)` (0 fuera del iPhone, o sin `viewport-fit=cover`). */
function zonaSeguraArriba() {
  const sonda = document.createElement("div");
  sonda.dataset.zonaSegura = "arriba";
  sonda.style.cssText = "position:fixed;top:0;left:0;width:0;visibility:hidden;pointer-events:none;height:env(safe-area-inset-top)";
  document.body.appendChild(sonda);
  const alto = sonda.getBoundingClientRect().height;
  sonda.remove();
  return alto;
}

export function avisoArriba(): ExternalToast {
  const cabecera = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
  const separacion = Math.max(window.innerWidth <= 600 ? SEPARACION.movil : SEPARACION.ordenador, zonaSeguraArriba());
  return { position: "top-center", style: { marginTop: Math.max(0, Math.round(cabecera) + AIRE - separacion) } };
}

/** Botón de un aviso («Deshacer»): 44 px, como el `Button` de la app (el de Sonner mide 24). */
export const BOTON_AVISO: React.CSSProperties = {
  height: 44,
  minWidth: 44,
  paddingInline: 16,
  borderRadius: 9999,
  fontSize: 14,
  fontWeight: 600,
  background: "hsl(var(--primary))",
  color: "hsl(var(--primary-foreground))",
};

/** Un fallo que sale cuando ya se está en otra pantalla: más tiempo para leerlo. */
export const DURACION_FALLO_MS = 10_000;
