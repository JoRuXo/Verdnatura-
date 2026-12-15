import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { aIlustracion, ayudaDe, aZona, DIBUJOS, encuadre, ILUSTRACIONES, ZONAS } from "./catalogo";

describe("ilustraciones de los vehículos", () => {
  it.each(ILUSTRACIONES)("%s: la caja es la del archivo y las zonas caen dentro", (nombre) => {
    const svg = readFileSync(`src/limpieza/ilustraciones/${nombre}.svg`, "utf8");
    const { caja, zonas } = DIBUJOS[nombre];
    expect(svg).toContain(`viewBox="${caja.join(" ")}"`);
    for (const [cx, cy] of Object.values(zonas)) {
      expect(cx).toBeGreaterThan(caja[0]);
      expect(cx).toBeLessThan(caja[0] + caja[2]);
      expect(cy).toBeGreaterThan(caja[1]);
      expect(cy).toBeLessThan(caja[1] + caja[3]);
    }
  });

  it.each(ILUSTRACIONES)("%s: el encuadre deja el círculo entero a la vista", (nombre) => {
    for (const zona of ZONAS) {
      const { caja, circulo } = encuadre(nombre, zona);
      if (!circulo) {
        expect(caja).toEqual(DIBUJOS[nombre].caja);
        continue;
      }
      const [cx, cy, r] = circulo;
      expect(cx - r).toBeGreaterThanOrEqual(caja[0]);
      expect(cx + r).toBeLessThanOrEqual(caja[0] + caja[2]);
      expect(cy - r).toBeGreaterThanOrEqual(caja[1]);
      expect(cy + r).toBeLessThanOrEqual(caja[1] + caja[3]);
    }
  });

  // Si no coinciden, Gestión ofrece algo que la base de datos rechaza (23514) o se queda corta
  it.each([
    ["coches_ilustracion_check", "ilustracion", ILUSTRACIONES],
    ["limpieza_puntos_zona_check", "zona", ZONAS],
  ] as const)("la lista de %s de la migración es la del catálogo", (restriccion, columna, lista) => {
    const sql = readFileSync("supabase/migrations/20261217000000_limpieza_dibujos_e_idioma.sql", "utf8");
    const dentro = new RegExp(`CONSTRAINT ${restriccion} CHECK \\(${columna} IN \\(([^)]*)\\)`).exec(sql)?.[1] ?? "";
    expect([...dentro.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...lista]);
  });

  it("un valor que la app no conoce se queda sin dibujo, sin zona y sin ayuda", () => {
    expect(aIlustracion("avion")).toBeNull();
    expect(aZona(null)).toBeNull();
    expect(ayudaDe(null, "carretilla", "es")).toBe("");
    expect(ayudaDe("plataforma", "tractor-verde", "en")).toBe("Where you stand");
    expect(ayudaDe("plataforma", null, "es")).toBe("La chapa de atrás");
  });
});
