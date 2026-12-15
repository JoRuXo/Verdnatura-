import { useEffect, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";

// Idioma de lo que ve quien limpia: la entrada y las pantallas de Limpieza, en español o en
// inglés. El almacén y las pantallas del jefe (Revisar y Gestión) están solo en español.
// Se guarda en el dispositivo: cada móvil, el suyo. Los textos van junto a su uso con
// `tx(idioma, "Hecho", "Done")`; las funciones puras reciben el idioma y por defecto es español.

export type Idioma = "es" | "en";

export const IDIOMAS: { id: Idioma; nombre: string; voz: string }[] = [
  { id: "es", nombre: "Español", voz: "es-ES" },
  { id: "en", nombre: "English", voz: "en-GB" },
];

const CLAVE = "verdnatura:idioma";
const oyentes = new Set<() => void>();
// Si el navegador no deja guardar (modo privado), el idioma dura lo que la app abierta
let enMemoria: Idioma | null = null;

export function idiomaElegido(): Idioma {
  if (enMemoria) return enMemoria;
  try {
    return localStorage.getItem(CLAVE) === "en" ? "en" : "es";
  } catch {
    return "es";
  }
}

export function cambiarIdioma(idioma: Idioma) {
  enMemoria = idioma;
  try {
    localStorage.setItem(CLAVE, idioma);
  } catch {
    // Sin almacenamiento: queda en memoria
  }
  oyentes.forEach((f) => f());
}

const suscribir = (f: () => void) => {
  oyentes.add(f);
  return () => void oyentes.delete(f);
};

/** Pantallas que están en los dos idiomas: Limpieza, menos Revisar y Gestión. */
export const rutaConIdioma = (ruta: string) => /^\/limpieza(\/|$)/.test(ruta) && !/^\/limpieza\/(revisar|gestion)(\/|$)/.test(ruta);

/** El idioma elegido, sin mirar la pantalla (la entrada, que no tiene ruta propia). */
export const useIdiomaElegido = (): Idioma => useSyncExternalStore(suscribir, idiomaElegido, () => "es");

/** El idioma de la pantalla abierta: el elegido donde hay traducción y español en el resto. */
export function useIdioma(): Idioma {
  const elegido = useIdiomaElegido();
  return rutaConIdioma(useLocation().pathname) ? elegido : "es";
}

/** Lo mismo sin hook, para piezas que pueden pintarse fuera del enrutador (diálogos, pantalla de error). */
export const idiomaDeLaPantalla = (): Idioma => (rutaConIdioma(window.location.pathname) ? idiomaElegido() : "es");

/** Pone `<html lang>`, para que el lector de pantalla pronuncie bien; al salir, español. */
export function useIdiomaDelDocumento(idioma: Idioma) {
  useEffect(() => {
    document.documentElement.lang = idioma;
    return () => {
      document.documentElement.lang = "es";
    };
  }, [idioma]);
}

export const tx = (idioma: Idioma, es: string, en: string) => (idioma === "en" ? en : es);

/** Nombre de un coche o de un punto: en inglés si lo tiene escrito y, si no, el español. */
export const nombreEn = (cosa: { nombre: string; nombreEn?: string }, idioma: Idioma) =>
  (idioma === "en" && cosa.nombreEn?.trim()) || cosa.nombre;
