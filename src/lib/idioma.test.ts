import { afterEach, describe, expect, it } from "vitest";
import { cambiarIdioma, idiomaElegido, nombreEn, rutaConIdioma, tx } from "./idioma";

afterEach(() => cambiarIdioma("es"));

describe("idioma", () => {
  it("empieza en español y recuerda el elegido en el dispositivo", () => {
    expect(idiomaElegido()).toBe("es");
    cambiarIdioma("en");
    expect(idiomaElegido()).toBe("en");
    expect(localStorage.getItem("verdnatura:idioma")).toBe("en");
  });

  it("solo traduce Limpieza, sin Revisar ni Gestión", () => {
    for (const r of ["/limpieza", "/limpieza/", "/limpieza/ficha/1", "/limpieza/historial"]) expect(rutaConIdioma(r)).toBe(true);
    for (const r of ["/", "/historial", "/limpieza/revisar", "/limpieza/revisar/1", "/limpieza/gestion", "/limpiezas"]) expect(rutaConIdioma(r)).toBe(false);
  });

  it("sin nombre en inglés usa el español", () => {
    expect(nombreEn({ nombre: "Ruedas", nombreEn: "Wheels" }, "en")).toBe("Wheels");
    expect(nombreEn({ nombre: "Ruedas", nombreEn: " " }, "en")).toBe("Ruedas");
    expect(nombreEn({ nombre: "Ruedas", nombreEn: "Wheels" }, "es")).toBe("Ruedas");
    expect(tx("en", "Hecho", "Done")).toBe("Done");
  });
});
