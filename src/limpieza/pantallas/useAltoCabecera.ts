import { useEffect, useState } from "react";

/**
 * Alto de la cabecera de la app (`BarraSuperior`, fija arriba). Cambia según el rol
 * (el administrador lleva en el móvil la fila de pestañas) y el ancho, así que se mide.
 */
export function useAltoCabecera() {
  const [alto, setAlto] = useState(0);
  useEffect(() => {
    const cabecera = document.querySelector("header");
    if (!cabecera) return;
    const medir = () => setAlto(Math.round(cabecera.getBoundingClientRect().height));
    medir();
    if (typeof ResizeObserver === "undefined") return;
    const observador = new ResizeObserver(medir);
    observador.observe(cabecera);
    return () => observador.disconnect();
  }, []);
  return alto;
}
