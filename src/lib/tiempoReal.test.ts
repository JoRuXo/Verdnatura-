import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { tablasTiempoReal } from "./tiempoReal";

// Cada rol escucha solo las tablas que puede leer (la RLS de tiempo real también lo filtra).
describe("tablas de tiempo real por rol", () => {
  it("administrador con Limpieza: almacén y Limpieza", () => {
    expect(tablasTiempoReal(true, true)).toEqual(["articulos", "existencias", "elementos_mapa", "historial", "limpiezas", "limpieza_resultados", "coches", "limpieza_puntos"]);
  });

  it("equipo (o Limpieza apagada): solo el almacén", () => {
    expect(tablasTiempoReal(true, false)).toEqual(["articulos", "existencias", "elementos_mapa", "historial"]);
  });

  it("empleado de limpieza: solo Limpieza, nada del almacén", () => {
    expect(tablasTiempoReal(false, true)).toEqual(["limpiezas", "limpieza_resultados", "coches", "limpieza_puntos"]);
  });

  it("empleado de limpieza con el apartado apagado: nada", () => {
    expect(tablasTiempoReal(false, false)).toEqual([]);
  });
});
