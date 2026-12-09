import { describe, expect, it } from "vitest";
import { apartadoDe, apartadosDe, aRol, exportarEnMenuMovil, inicioDe, pestanasDe, veAlmacen, veLimpieza } from "./acceso";

describe("rol guardado en perfiles", () => {
  it("conserva admin, equipo y limpieza", () => {
    expect(aRol("admin")).toBe("admin");
    expect(aRol("equipo")).toBe("equipo");
    expect(aRol("limpieza")).toBe("limpieza");
  });

  it("trata cualquier otro valor como equipo, como hasta ahora", () => {
    expect(aRol("")).toBe("equipo");
    expect(aRol("Limpieza")).toBe("equipo");
  });
});

describe("qué ve cada rol", () => {
  it("el almacén lo ven admin y equipo, no el empleado de limpieza", () => {
    expect(veAlmacen("admin")).toBe(true);
    expect(veAlmacen("equipo")).toBe(true);
    expect(veAlmacen("limpieza")).toBe(false);
  });

  it("Limpieza la ven admin y limpieza, nunca equipo", () => {
    expect(veLimpieza("admin", true)).toBe(true);
    expect(veLimpieza("limpieza", true)).toBe(true);
    expect(veLimpieza("equipo", true)).toBe(false);
  });

  it("con el interruptor apagado no la ve nadie", () => {
    expect(veLimpieza("admin", false)).toBe(false);
    expect(veLimpieza("limpieza", false)).toBe(false);
    expect(veLimpieza("equipo", false)).toBe(false);
  });

  it("el empleado de limpieza empieza en /limpieza y los demás en el mapa", () => {
    expect(inicioDe("limpieza")).toBe("/limpieza");
    expect(inicioDe("admin")).toBe("/");
    expect(inicioDe("equipo")).toBe("/");
  });
});

describe("barra del ordenador", () => {
  it("admin ve Limpieza detrás de los apartados del almacén, sin perder ninguno", () => {
    expect(apartadosDe("admin", true)).toEqual(["mapa", "articulos", "historial", "limpieza"]);
  });

  it("equipo no ve Limpieza", () => {
    expect(apartadosDe("equipo", true)).toEqual(["mapa", "articulos", "historial"]);
  });

  it("el empleado de limpieza no tiene apartados", () => {
    expect(apartadosDe("limpieza", true)).toEqual([]);
  });

  it("apagada, Limpieza no sale en la barra", () => {
    expect(apartadosDe("admin", false)).toEqual(["mapa", "articulos", "historial"]);
  });
});

describe("rejilla de 5 del móvil (D1)", () => {
  it("admin: Limpieza ocupa el hueco de Exportar y Exportar pasa al menú", () => {
    expect(pestanasDe("admin", true)).toEqual(["mapa", "articulos", "nuevo", "historial", "limpieza"]);
    expect(exportarEnMenuMovil("admin", true)).toBe(true);
  });

  it("equipo: la rejilla no cambia y Exportar no va al menú", () => {
    expect(pestanasDe("equipo", true)).toEqual(["mapa", "articulos", "nuevo", "historial", "exportar"]);
    expect(exportarEnMenuMovil("equipo", true)).toBe(false);
  });

  it("admin con Limpieza apagada: la rejilla de siempre", () => {
    expect(pestanasDe("admin", false)).toEqual(["mapa", "articulos", "nuevo", "historial", "exportar"]);
    expect(exportarEnMenuMovil("admin", false)).toBe(false);
  });

  it("siempre son 5 pestañas para quien ve el almacén", () => {
    for (const rol of ["admin", "equipo"] as const) for (const on of [true, false]) expect(pestanasDe(rol, on)).toHaveLength(5);
  });

  it("el empleado de limpieza no tiene rejilla ni Exportar", () => {
    expect(pestanasDe("limpieza", true)).toEqual([]);
    expect(exportarEnMenuMovil("limpieza", true)).toBe(false);
  });
});

describe("apartado marcado según la ruta", () => {
  it("marca Limpieza en cualquier ruta de Limpieza", () => {
    expect(apartadoDe("/limpieza")).toBe("limpieza");
    expect(apartadoDe("/limpieza/ficha/abc")).toBe("limpieza");
  });

  it("no confunde otras rutas que empiezan igual", () => {
    expect(apartadoDe("/limpiezas")).toBeNull();
  });

  it("mantiene los apartados del almacén", () => {
    expect(apartadoDe("/")).toBe("mapa");
    expect(apartadoDe("/zona/1")).toBe("mapa");
    expect(apartadoDe("/articulos/nuevo")).toBe("articulos");
    expect(apartadoDe("/historial")).toBe("historial");
    expect(apartadoDe("/usuarios")).toBeNull();
  });
});
