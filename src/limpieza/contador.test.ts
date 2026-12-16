import { describe, expect, it, vi } from "vitest";

// El contador de la barra: una consulta que solo cuenta (sin filas) y su formato.
const llamadas = vi.hoisted(() => [] as { tabla: string; pasos: unknown[][] }[]);
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (tabla: string) => {
      const llamada = { tabla, pasos: [] as unknown[][] };
      llamadas.push(llamada);
      const b = {
        select: (...a: unknown[]) => (llamada.pasos.push(["select", ...a]), b),
        eq: (...a: unknown[]) => (llamada.pasos.push(["eq", ...a]), b),
        neq: (...a: unknown[]) => (llamada.pasos.push(["neq", ...a]), b),
        not: (...a: unknown[]) => (llamada.pasos.push(["not", ...a]), b),
        then: (ok: (v: unknown) => unknown) => Promise.resolve({ count: 3, data: null, error: null }).then(ok),
      };
      return b;
    },
  },
}));

import { clavePorRevisar, conPorRevisar, contarPorRevisar, noContar, textoContador, volverAContar } from "./contador";

const JEFE = { id: "p-jefe", propietario: false };
const CREADOR = { id: "p-creador", propietario: true };

describe("contador de pendientes de revisar", () => {
  it("cuenta sin traer filas las enviadas que no limpió quien mira (D4)", async () => {
    expect(await contarPorRevisar(JEFE)).toBe(3);
    expect(llamadas).toEqual([
      {
        tabla: "limpiezas",
        pasos: [
          ["select", "id", { count: "exact", head: true }],
          ["eq", "estado", "enviada"],
          ["neq", "limpiado_por", "p-jefe"],
        ],
      },
    ]);
  });

  it("la cuenta del creador cuenta todas las enviadas, también las suyas", async () => {
    expect(await contarPorRevisar(CREADOR)).toBe(3);
    expect(llamadas.at(-1)!.pasos).toEqual([
      ["select", "id", { count: "exact", head: true }],
      ["eq", "estado", "enviada"],
    ]);
  });

  it("las aprobadas que aún se pueden deshacer no se vuelven a contar", async () => {
    noContar("id-1");
    noContar("id-2");
    await contarPorRevisar(JEFE);
    expect(llamadas.at(-1)!.pasos).toContainEqual(["not", "id", "in", "(id-1,id-2)"]);
    volverAContar("id-1");
    volverAContar("id-2");
    await contarPorRevisar(JEFE);
    expect(llamadas.at(-1)!.pasos.some(([paso]) => paso === "not")).toBe(false);
  });

  it("su clave cuelga de «limpieza»: el tiempo real la vuelve a contar al cambiar limpiezas", () => {
    expect(clavePorRevisar(JEFE)[0]).toBe("limpieza");
  });

  it("la misma cuenta con y sin la marca de creador no comparte recuento", () => {
    expect(clavePorRevisar({ ...JEFE, propietario: true })).not.toEqual(clavePorRevisar(JEFE));
  });

  it("hasta 9 y «9+» desde 10; con 0 no se pinta", () => {
    expect(textoContador(0)).toBe("");
    expect(textoContador(3)).toBe("3");
    expect(textoContador(9)).toBe("9");
    expect(textoContador(10)).toBe("9+");
  });

  it("el número va en el nombre accesible: «Limpieza, 3 por revisar»", () => {
    expect(conPorRevisar("Limpieza", 3)).toBe("Limpieza, 3 por revisar");
    expect(conPorRevisar("Limpieza", 0)).toBe("Limpieza");
    expect(conPorRevisar("Review", 3, "en")).toBe("Review, 3 to review");
  });
});
