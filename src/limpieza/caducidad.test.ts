import { createElement, type ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Borrado de fotos a los 90 días, con un bucket y una base de datos simulados. El bucket
// responde como Storage de verdad: `remove()` solo devuelve lo que ha borrado, sin error
// por una ruta que no existe ni por una que la RLS no deja borrar.

const bd = vi.hoisted(() => ({
  /** Lo que devuelve fotos_caducadas(): rutas guardadas en resultados y objetos sueltos del bucket. */
  resultados: [] as string[],
  bucket: new Set<string>(),
  /** Fotos que la RLS no deja borrar. */
  protegidas: new Set<string>(),
  /** Filas por respuesta de la API. */
  tope: 1000,
  errorCaducadas: null as unknown,
  errorRemove: null as null | ((rutas: string[]) => unknown),
  errorList: null as unknown,
  errorVaciar: null as unknown,
  /** Lo que pasa entre que se pide la lista y se borra (otro administrador). */
  antesDeBorrar: null as null | (() => void),
  rpc: [] as string[],
  lotes: [] as string[][],
  vaciadas: [] as string[],
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: async (nombre: string, args?: { rutas: string[] }) => {
      bd.rpc.push(nombre);
      if (nombre === "fotos_caducadas") {
        if (bd.errorCaducadas) return { data: null, error: bd.errorCaducadas };
        return { data: [...new Set([...bd.resultados, ...bd.bucket])].slice(0, bd.tope), error: null };
      }
      if (bd.errorVaciar) return { data: null, error: bd.errorVaciar };
      const antes = bd.resultados.length;
      bd.vaciadas.push(...args!.rutas);
      bd.resultados = bd.resultados.filter((r) => !args!.rutas.includes(r));
      return { data: antes - bd.resultados.length, error: null };
    },
    storage: {
      from: (nombre: string) => ({
        remove: async (rutas: string[]) => {
          expect(nombre).toBe("fotos-limpieza");
          bd.lotes.push(rutas);
          bd.antesDeBorrar?.();
          const error = bd.errorRemove?.(rutas);
          if (error) return { data: null, error };
          const borradas = rutas.filter((r) => bd.bucket.has(r) && !bd.protegidas.has(r));
          borradas.forEach((r) => bd.bucket.delete(r));
          return { data: borradas.map((name) => ({ name })), error: null };
        },
        list: async (carpeta: string) => {
          if (bd.errorList) return { data: null, error: bd.errorList };
          const dentro = [...bd.bucket].filter((r) => r.startsWith(carpeta ? `${carpeta}/` : "") && !r.slice(carpeta ? carpeta.length + 1 : 0).includes("/"));
          return { data: dentro.map((r) => ({ name: r.slice(carpeta ? carpeta.length + 1 : 0) })), error: null };
        },
      }),
    },
  },
}));

import { borrarFotosCaducadas, LOTE_FOTOS, useBorrarFotosCaducadas } from "./caducidad";

const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});

beforeEach(() => {
  Object.assign(bd, {
    resultados: [],
    bucket: new Set(),
    protegidas: new Set(),
    tope: 1000,
    errorCaducadas: null,
    errorRemove: null,
    errorList: null,
    errorVaciar: null,
    antesDeBorrar: null,
    rpc: [],
    lotes: [],
    vaciadas: [],
  });
  aviso.mockClear();
});
afterEach(() => vi.useRealTimers());

/** Fotos guardadas en resultados y en el bucket. */
const conFotos = (...rutas: string[]) => {
  bd.resultados = [...rutas];
  bd.bucket = new Set(rutas);
};

describe("borrar las fotos caducadas", () => {
  it("las borra del bucket y después vacía sus rutas", async () => {
    conFotos("l-1/a.jpg", "l-1/b.jpg", "l-2/c.jpg");
    // Una foto repetida que ya no apunta ningún resultado también se borra
    bd.bucket.add("l-2/repetida.jpg");
    expect(await borrarFotosCaducadas()).toEqual({ vaciadas: 3, sinBorrar: 0, fallos: 0 });
    expect(bd.bucket.size).toBe(0);
    expect(bd.resultados).toEqual([]);
    expect(aviso).not.toHaveBeenCalled();
  });

  it("sin nada que borrar, solo pregunta", async () => {
    expect(await borrarFotosCaducadas()).toEqual({ vaciadas: 0, sinBorrar: 0, fallos: 0 });
    expect(bd.rpc).toEqual(["fotos_caducadas"]);
    expect(bd.lotes).toEqual([]);
  });

  it("no vacía la ruta de una foto que la RLS no ha dejado borrar, aunque Storage no dé error", async () => {
    conFotos("l-1/a.jpg", "l-1/b.jpg");
    bd.protegidas.add("l-1/b.jpg");
    expect(await borrarFotosCaducadas()).toEqual({ vaciadas: 1, sinBorrar: 1, fallos: 0 });
    expect(bd.vaciadas).toEqual(["l-1/a.jpg"]);
    expect(bd.resultados).toEqual(["l-1/b.jpg"]);
  });

  it("si la foto ya no estaba en el bucket, sí vacía su ruta (otro día falló vaciar_fotos)", async () => {
    bd.resultados = ["l-1/a.jpg", "sin-carpeta.jpg"];
    expect(await borrarFotosCaducadas()).toEqual({ vaciadas: 2, sinBorrar: 0, fallos: 0 });
    expect(bd.resultados).toEqual([]);
  });

  it("si no se puede saber si la foto sigue, no se vacía ninguna ruta de ese lote", async () => {
    conFotos("l-1/a.jpg", "l-1/b.jpg");
    bd.protegidas.add("l-1/b.jpg");
    bd.errorList = new Error("sin red");
    expect(await borrarFotosCaducadas()).toMatchObject({ vaciadas: 0, fallos: 1 });
    expect(bd.vaciadas).toEqual([]);
    // Otro día, con red: la que se borró sale otra vez y se vacía; la otra se conserva
    bd.errorList = null;
    expect(await borrarFotosCaducadas()).toMatchObject({ vaciadas: 1, sinBorrar: 1, fallos: 0 });
    expect(bd.resultados).toEqual(["l-1/b.jpg"]);
  });

  it("en lotes; si uno falla, no vacía sus rutas y sigue con los demás", async () => {
    const rutas = Array.from({ length: LOTE_FOTOS * 2 + 50 }, (_, i) => `l-${i % 7}/${i}.jpg`);
    conFotos(...rutas);
    bd.errorRemove = (lote) => (lote.includes(rutas[LOTE_FOTOS]) ? new Error("503") : null);
    expect(await borrarFotosCaducadas()).toEqual({ vaciadas: LOTE_FOTOS + 50, sinBorrar: 0, fallos: 1 });
    expect(bd.lotes.map((l) => l.length)).toEqual([LOTE_FOTOS, LOTE_FOTOS, 50]);
    expect(bd.resultados).toEqual(rutas.slice(LOTE_FOTOS, LOTE_FOTOS * 2));
    expect(aviso).toHaveBeenCalled();
  });

  it("si la API corta la lista, sigue preguntando hasta acabar; y no se queda dando vueltas con las que fallan", async () => {
    const rutas = Array.from({ length: 25 }, (_, i) => `l-1/${i}.jpg`);
    conFotos(...rutas);
    bd.tope = 10;
    bd.protegidas.add("l-1/0.jpg");
    expect(await borrarFotosCaducadas()).toEqual({ vaciadas: 24, sinBorrar: 1, fallos: 0 });
    expect(bd.resultados).toEqual(["l-1/0.jpg"]);
  });

  it("si falla la lista o vaciar_fotos(), no lanza: se apunta en la consola", async () => {
    conFotos("l-1/a.jpg");
    bd.errorVaciar = { message: "fallo" };
    expect(await borrarFotosCaducadas()).toEqual({ vaciadas: 0, sinBorrar: 0, fallos: 1 });
    bd.errorCaducadas = { hint: "sin_permiso" };
    expect(await borrarFotosCaducadas()).toEqual({ vaciadas: 0, sinBorrar: 0, fallos: 1 });
    expect(aviso).toHaveBeenCalledTimes(2);
  });

  it("dos administradores a la vez: el segundo no encuentra nada y no falla", async () => {
    conFotos("l-1/a.jpg", "l-1/b.jpg");
    // El otro las borra y las vacía justo antes
    bd.antesDeBorrar = () => {
      bd.bucket.clear();
      bd.resultados = [];
    };
    expect(await borrarFotosCaducadas()).toEqual({ vaciadas: 0, sinBorrar: 0, fallos: 0 });
    // Y los dos de verdad en paralelo
    bd.antesDeBorrar = null;
    conFotos("l-2/a.jpg", "l-2/b.jpg");
    const [uno, otro] = await Promise.all([borrarFotosCaducadas(), borrarFotosCaducadas()]);
    expect(uno.fallos + otro.fallos).toBe(0);
    expect(uno.vaciadas + otro.vaciadas).toBe(2);
    expect(bd.resultados).toEqual([]);
  });
});

describe("cuándo se hace", () => {
  const montar = (cliente: QueryClient, rol: string) =>
    renderHook(() => useBorrarFotosCaducadas({ id: "p-jefe", rol }), {
      wrapper: ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: cliente }, children),
    });
  const preguntas = () => bd.rpc.filter((n) => n === "fotos_caducadas").length;

  it("solo el jefe, y una vez por sesión aunque vuelva a entrar en Limpieza", async () => {
    const cliente = new QueryClient();
    montar(cliente, "limpieza");
    await act(async () => {});
    expect(preguntas()).toBe(0);

    const primera = montar(cliente, "admin");
    await waitFor(() => expect(preguntas()).toBe(1));
    primera.unmount();
    montar(cliente, "admin");
    await act(async () => {});
    expect(preguntas()).toBe(1);
  });

  it("si falla, no se repite en el momento: se reintenta otro día", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-14T10:00:00Z") });
    const cliente = new QueryClient();
    bd.errorCaducadas = new Error("sin red");
    montar(cliente, "admin").unmount();
    await waitFor(() => expect(aviso).toHaveBeenCalledTimes(1));
    montar(cliente, "admin").unmount();
    await act(async () => {});
    expect(preguntas()).toBe(1);

    vi.setSystemTime(new Date("2026-12-15T08:00:00Z"));
    montar(cliente, "admin");
    await waitFor(() => expect(preguntas()).toBe(2));
  });

  it("al vaciar alguna, relee Limpieza para que salga «Foto borrada a los 90 días»", async () => {
    conFotos("l-1/a.jpg");
    const cliente = new QueryClient();
    const releer = vi.spyOn(cliente, "invalidateQueries");
    montar(cliente, "admin");
    await waitFor(() => expect(releer).toHaveBeenCalledWith({ queryKey: ["limpieza"] }));
  });
});
