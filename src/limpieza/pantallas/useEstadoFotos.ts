import { useEffect, useRef, useState } from "react";
import { firmarFotosLimpieza, urlFotoLimpieza } from "../fotos";

/**
 * - `cargando`: hay enlace y la imagen está montada, pero aún no ha llegado.
 * - `pidiendo`: se ha pulsado «Reintentar» y se espera un enlace nuevo. La imagen no se
 *   monta: con el enlace viejo volvería a fallar y taparía el resultado del nuevo.
 */
export type EstadoFoto = "cargando" | "cargada" | "error" | "pidiendo";

/** Carga, error y «Reintentar» de las fotos de una pantalla (el enlace firmado puede caducar). Lo comparten la ficha y la revisión. */
export function useEstadoFotos() {
  const [estados, setEstados] = useState<Record<string, EstadoFoto>>({});
  const poner = (ruta: string, e: EstadoFoto) => setEstados((previo) => (previo[ruta] === e ? previo : { ...previo, [ruta]: e }));
  const estadoDe = (ruta: string): EstadoFoto => {
    if (estados[ruta] === "pidiendo") return "pidiendo";
    return urlFotoLimpieza(ruta) ? (estados[ruta] ?? "cargando") : "error";
  };
  const reintentar = async (ruta: string) => {
    if (estados[ruta] === "pidiendo") return;
    poner(ruta, "pidiendo");
    try {
      await firmarFotosLimpieza([ruta], { otraVez: true });
      poner(ruta, "cargando");
    } catch (e) {
      console.warn("No se ha podido pedir la foto", e);
      poner(ruta, "error");
    }
  };
  return { estadoDe, poner, reintentar };
}

export type Fotos = ReturnType<typeof useEstadoFotos>;

/**
 * Tras «Reintentar», ese botón desaparece y la foto ocupa su sitio: si el foco estaba en
 * él, pasa a la foto (si no, se perdería). Con el foco en otro sitio no se toca.
 */
export function useFocoEnFoto<T extends HTMLElement = HTMLButtonElement>(estado: EstadoFoto | null) {
  const boton = useRef<T>(null);
  const antes = useRef(estado);
  useEffect(() => {
    const venia = antes.current;
    antes.current = estado;
    if (venia === "pidiendo" && estado === "cargando" && document.activeElement === document.body) boton.current?.focus();
  }, [estado]);
  return boton;
}
