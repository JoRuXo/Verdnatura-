import { useEffect, useRef, useState } from "react";

/**
 * Barra de acciones fija abajo (ficha y revisión, DISENO §11.5) sin tapar nada: mide su
 * alto y lo deja de hueco al final de la página y como margen de scroll, así el
 * elemento con foco no queda debajo al tabular (§8).
 */
export function usePieFijo(visible: boolean) {
  const pie = useRef<HTMLDivElement>(null);
  const [alto, setAlto] = useState(0);
  useEffect(() => {
    const el = pie.current;
    if (!visible || !el || typeof ResizeObserver === "undefined") {
      setAlto(0);
      return;
    }
    const medir = () => setAlto(Math.ceil(el.getBoundingClientRect().height));
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, [visible]);
  useEffect(() => {
    if (!visible) return;
    const html = document.documentElement;
    html.classList.add("scroll-pb-36");
    if (alto > 0) html.style.scrollPaddingBottom = `${alto + 16}px`;
    return () => {
      html.classList.remove("scroll-pb-36");
      html.style.scrollPaddingBottom = "";
    };
  }, [alto, visible]);
  return {
    pie,
    /** Clases y estilo del `main`: 8 rem de hueco hasta medir la barra (también en `sm:`, que pisaría el `pb`). */
    claseMain: visible ? "pb-[var(--alto-pie,8rem)] sm:pb-[var(--alto-pie,8rem)]" : "",
    estiloMain: visible && alto > 0 ? ({ "--alto-pie": `${alto + 24}px` } as React.CSSProperties) : undefined,
    clasePie:
      "fixed inset-x-0 bottom-0 z-20 border-t bg-card pb-[max(env(safe-area-inset-bottom),12px)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]",
  };
}
