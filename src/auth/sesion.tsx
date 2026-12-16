import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { tx, type Idioma } from "@/lib/idioma";
import { supabase } from "@/integrations/supabase/client";
import { aRol, type Rol } from "./acceso";
import { terminarAntesDeSalir } from "./antesDeSalir";

// Quién ha entrado en la app. Cada persona tiene su usuario (correo y
// contraseña de Supabase Auth) y un perfil con su nombre, que es el que apunta
// el historial, y su rol: «admin», «equipo» o «limpieza» (solo ve Limpieza).

export type { Rol };

export type Perfil = {
  id: string;
  nombre: string;
  email: string;
  rol: Rol;
  activo: boolean;
  /** La cuenta del creador de la app: una sola, siempre administrador y protegida en la base de datos. */
  propietario: boolean;
};

export type EstadoSesion =
  | { estado: "cargando" }
  | { estado: "fuera" }
  /** Ha entrado, pero su usuario no tiene perfil o se le ha quitado el acceso. */
  | { estado: "sin-acceso"; email: string }
  /** Hay una sesión guardada, pero no se ha podido comprobar. `red`: es por la conexión, no por un fallo del servicio. */
  | { estado: "sin-comprobar"; red: boolean }
  | { estado: "dentro"; perfil: Perfil };

type Contexto = EstadoSesion & {
  entrar: (email: string, password: string) => Promise<void>;
  salir: () => Promise<void>;
  /** Vuelve a comprobar la sesión guardada, sin recargar la página (sin red, la página no volvería a cargar). */
  reintentar: () => Promise<void>;
};

const ContextoSesion = createContext<Contexto | null>(null);

const aPerfil = (f: { id: string; nombre: string; email: string; rol: string; activo: boolean; propietario: boolean }): Perfil => ({
  ...f,
  rol: aRol(f.rol),
});

async function leerPerfil(sesion: Session): Promise<EstadoSesion> {
  const { data, error } = await supabase.from("perfiles").select("id, nombre, email, rol, activo, propietario").eq("id", sesion.user.id).maybeSingle();
  if (error) throw error;
  if (!data || !data.activo) return { estado: "sin-acceso", email: sesion.user.email ?? "" };
  return { estado: "dentro", perfil: aPerfil(data) };
}

const esFalloDeRed = (error: unknown) => {
  const texto = (error as { message?: string } | null)?.message ?? String(error ?? "");
  return !navigator.onLine || /fetch|network|load failed|timeout/i.test(texto);
};

/**
 * Dónde guarda Supabase la sesión en el navegador (el nombre que pone por defecto). Solo la
 * quita al salir o si ya no vale, nunca por falta de red.
 */
export const CLAVE_SESION = `sb-${(import.meta.env.VITE_SUPABASE_URL ?? "").replace(/^https?:\/\//, "").split(/[.:/]/)[0]}-auth-token`;

function haySesionGuardada() {
  try {
    return localStorage.getItem(CLAVE_SESION) !== null;
  } catch {
    return false;
  }
}

function olvidarSesion() {
  try {
    localStorage.removeItem(CLAVE_SESION);
  } catch {
    // Sin almacenamiento no hay nada guardado
  }
}

/**
 * Lo que se espera a saber quién es antes de enseñar «No hay conexión»: con mala
 * cobertura, Supabase insiste hasta un minuto. Si la respuesta llega después, se
 * entra igual. `reintento` es el tope de «Volver a probar»: algo más que la pausa más
 * larga de Supabase entre intentos (13 s), para no decir que sigue sin red si ya ha
 * vuelto. `salir`: lo que se espera al servidor al cerrar la sesión. Mutable solo para
 * las pruebas.
 */
export const ESPERA_SESION = { ms: 10_000, reintento: 15_000, salir: 5_000 };

/** Mensaje claro para cada fallo al entrar. */
export function mensajeEntrada(error: unknown, idioma: Idioma = "es") {
  const texto = error instanceof Error ? error.message : String(error ?? "");
  const codigo = (error as { code?: string } | null)?.code ?? "";
  if (codigo === "invalid_credentials" || /invalid login credentials/i.test(texto))
    return tx(idioma, "El correo o la contraseña no son correctos. Revísalos y vuelve a probar.", "The email or the password is wrong. Check them and try again.");
  if (codigo === "user_banned" || /banned/i.test(texto))
    return tx(idioma, "Este usuario ya no tiene acceso. Si crees que es un error, habla con un administrador.", "This user no longer has access. If you think this is a mistake, talk to your boss.");
  if (codigo === "over_request_rate_limit" || /rate limit|too many/i.test(texto))
    return tx(idioma, "Demasiados intentos seguidos. Espera un minuto y vuelve a probar.", "Too many tries. Wait one minute and try again.");
  if (/fetch|network|failed to/i.test(texto))
    return tx(idioma, "No hay conexión. Comprueba que tienes internet y vuelve a probar.", "No connection. Check your internet and try again.");
  return tx(idioma, "No se ha podido entrar. Vuelve a probar en un momento.", "Could not sign in. Try again in a moment.");
}

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [estado, setEstado] = useState<EstadoSesion>({ estado: "cargando" });
  const comprobar = useRef<() => Promise<void>>(async () => {});
  const cerrar = useRef<() => void>(() => {});

  useEffect(() => {
    let vigente = true;
    let ultimoUsuario: string | null = null;
    // Cada lectura del perfil lleva su turno: solo vale la última
    let turno = 0;
    let lectura: Promise<void> = Promise.resolve();

    const sinComprobar = (red: boolean) => {
      ultimoUsuario = null;
      setEstado({ estado: "sin-comprobar", red });
    };

    const leer = async (sesion: Session) => {
      const mio = ++turno;
      try {
        const e = await leerPerfil(sesion);
        if (vigente && mio === turno) setEstado(e);
      } catch (error) {
        if (!vigente || mio !== turno) return;
        // No se sabe si tiene acceso: no se le dice que no lo tiene. Si ya estaba dentro
        // (dos comprobaciones a la vez), sigue dentro
        ultimoUsuario = null;
        const red = esFalloDeRed(error);
        setEstado((e) => (e.estado === "dentro" && e.perfil.id === sesion.user.id ? e : { estado: "sin-comprobar", red }));
      }
    };

    /** Termina cuando ya se sabe quién es (o que no se ha podido saber). */
    const aplicar = async (sesion: Session | null) => {
      if (!sesion) {
        ultimoUsuario = null;
        turno++;
        queryClient.clear();
        setEstado({ estado: "fuera" });
        return;
      }
      // Al renovar la sesión del mismo usuario no hace falta releer el perfil
      if (sesion.user.id !== ultimoUsuario) {
        ultimoUsuario = sesion.user.id;
        lectura = leer(sesion);
      }
      await lectura;
    };
    cerrar.current = () => {
      olvidarSesion();
      void aplicar(null);
    };

    comprobar.current = async () => {
      ultimoUsuario = null;
      let tope = 0;
      const intento = (async () => {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (vigente) await aplicar(data.session);
      })().catch((error) => {
        if (vigente) setEstado((e) => (e.estado === "sin-comprobar" ? { ...e, red: esFalloDeRed(error) } : e));
      });
      await Promise.race([intento, new Promise<void>((listo) => (tope = window.setTimeout(listo, ESPERA_SESION.reintento)))]);
      window.clearTimeout(tope);
    };

    // Supabase pide no llamar a la base de datos dentro del aviso: se hace justo después
    const { data } = supabase.auth.onAuthStateChange((evento, sesion) => {
      window.setTimeout(() => {
        if (!vigente) return;
        // Al abrir sin red con la sesión caducada (dura una hora) avisa de que no hay sesión,
        // pero sigue guardada: no hay que volver a entrar, solo esperar a tener conexión
        if (evento === "INITIAL_SESSION" && !sesion && haySesionGuardada()) sinComprobar(true);
        else void aplicar(sesion);
      }, 0);
    });

    // Sin red, se dice enseguida; con mala cobertura, pasado un tiempo prudente
    const siSigueCargando = () => {
      if (haySesionGuardada()) setEstado((e) => (e.estado === "cargando" ? { estado: "sin-comprobar", red: true } : e));
    };
    if (!navigator.onLine) siSigueCargando();
    const espera = window.setTimeout(siSigueCargando, ESPERA_SESION.ms);
    return () => {
      vigente = false;
      window.clearTimeout(espera);
      data.subscription.unsubscribe();
    };
  }, [queryClient]);

  const entrar = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (error) throw error;
  }, []);

  const salir = useCallback(async () => {
    // Lo que esté a medio guardar (p. ej. una aprobación de Limpieza), con un tope de tiempo
    await terminarAntesDeSalir();
    // Sin red, Supabase no cierra la sesión: se olvida en este dispositivo, para que al volver
    // la conexión no entre sola la persona anterior
    let tope = 0;
    const cerrada = await Promise.race([
      supabase.auth.signOut().then(
        ({ error }) => !error,
        () => false,
      ),
      new Promise<boolean>((listo) => (tope = window.setTimeout(() => listo(false), ESPERA_SESION.salir))),
    ]);
    window.clearTimeout(tope);
    if (!cerrada) cerrar.current();
  }, []);

  const reintentar = useCallback(() => comprobar.current(), []);

  // Al volver la conexión se entra solo, sin tocar nada
  const pendiente = estado.estado === "sin-comprobar";
  useEffect(() => {
    if (!pendiente) return;
    const alVolver = () => void reintentar();
    window.addEventListener("online", alVolver);
    return () => window.removeEventListener("online", alVolver);
  }, [pendiente, reintentar]);

  const valor = useMemo<Contexto>(() => ({ ...estado, entrar, salir, reintentar }), [estado, entrar, salir, reintentar]);
  return <ContextoSesion.Provider value={valor}>{children}</ContextoSesion.Provider>;
}

export function useSesion() {
  const c = useContext(ContextoSesion);
  if (!c) throw new Error("useSesion fuera de ProveedorSesion");
  return c;
}

/** El perfil de quien ha entrado (solo dentro de la app, ya con acceso). */
export function usePerfil(): Perfil {
  const s = useSesion();
  if (s.estado !== "dentro") throw new Error("usePerfil sin haber entrado");
  return s.perfil;
}

export const useEsAdmin = () => usePerfil().rol === "admin";
