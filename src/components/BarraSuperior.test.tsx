import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { Rol } from "@/auth/acceso";

// La barra y el menú ☰ según el rol, sin base de datos.
const sesion = vi.hoisted(() => ({ rol: "admin" as Rol, propietario: false }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/tiempoReal", () => ({ useConexionTiempoReal: () => "conectado" }));
vi.mock("@/lib/instalar", () => ({ useInstalacion: () => ({ puede: true, instalar: async () => true }) }));
vi.mock("@/auth/sesion", () => ({
  usePerfil: () => ({ id: "p-1", nombre: "Persona de prueba", email: "prueba@example.com", rol: sesion.rol, activo: true, propietario: sesion.propietario }),
  useSesion: () => ({ salir: vi.fn() }),
}));
// Exportar lee artículos y mapa: aquí solo se mira si se monta
vi.mock("@/exportar/DialogoExportar", () => ({ DialogoExportar: () => <p>Diálogo de exportar montado</p> }));
// El contador de Limpieza sin base de datos: se mira con qué se pregunta y cómo se pinta
const contador = vi.hoisted(() => ({ n: 0, llamadas: [] as [{ id: string; propietario: boolean }, boolean][] }));
vi.mock("@/limpieza/contador", async (original) => ({
  ...(await original<typeof import("@/limpieza/contador")>()),
  usePorRevisar: ({ id, propietario }: { id: string; propietario: boolean }, activo: boolean) => {
    contador.llamadas.push([{ id, propietario }, activo]);
    return activo ? contador.n : 0;
  },
}));

import { BarraSuperior } from "./BarraSuperior";
import { FUNCIONES } from "@/funciones";
import { cambiarIdioma } from "@/lib/idioma";

beforeAll(() => {
  // El menú de Radix mide su tamaño; jsdom no trae ResizeObserver
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

// Las pruebas parten del apartado Limpieza encendido (en el código está apagado hasta la fase 4)
const encendida = FUNCIONES.limpieza;
beforeEach(() => {
  FUNCIONES.limpieza = true;
  contador.n = 0;
  contador.llamadas = [];
  sesion.propietario = false;
});
afterEach(() => {
  cambiarIdioma("es");
  FUNCIONES.limpieza = encendida;
});

function abrir(rol: Rol, ruta = "/") {
  sesion.rol = rol;
  return render(
    <MemoryRouter initialEntries={[ruta]}>
      <BarraSuperior />
    </MemoryRouter>,
  );
}

const navegaciones = () => screen.queryAllByRole("navigation", { name: "Apartados" });
const textos = (elementos: Iterable<Element>) => Array.from(elementos, (e) => e.textContent?.trim());
const nombres = (nav: HTMLElement) => textos(nav.querySelectorAll("a, button"));

/** Abre el menú ☰ y devuelve el texto de sus opciones (también las de tema). */
function opcionesDelMenu() {
  fireEvent.keyDown(screen.getByRole("button", { name: "Menú" }), { key: "Enter" });
  return textos(screen.getByRole("menu").querySelectorAll('[role^="menuitem"]'));
}

describe("administrador", () => {
  it("ve Limpieza en la barra del ordenador sin perder ningún apartado", () => {
    abrir("admin");
    const [escritorio] = navegaciones();
    expect(nombres(escritorio)).toEqual(["Mapa", "Artículos", "Historial", "Limpieza", "Exportar"]);
    expect(within(escritorio).getByRole("link", { name: "Limpieza" })).toHaveAttribute("href", "/limpieza");
  });

  it("en el móvil, Limpieza ocupa el hueco de Exportar (D1) y Exportar pasa al menú", () => {
    abrir("admin");
    const [, movil] = navegaciones();
    expect(nombres(movil)).toEqual(["Mapa", "Artículos", "Nuevo", "Historial", "Limpieza"]);
    expect(opcionesDelMenu()).toContain("Exportar");
    // Solo en el móvil: en el ordenador Exportar sigue en la barra
    expect(screen.getByRole("menuitem", { name: "Exportar" })).toHaveClass("sm:hidden");
  });

  it("marca Limpieza como apartado abierto dentro de Limpieza", () => {
    abrir("admin", "/limpieza/ficha/abc");
    for (const nav of navegaciones()) expect(within(nav).getByRole("link", { name: "Limpieza" })).toHaveAttribute("aria-current", "page");
  });

  it.each(["/limpieza", "/limpieza/revisar/abc"])("en %s no sale «Nuevo artículo», ni en la barra ni en el móvil", (ruta) => {
    abrir("admin", ruta);
    expect(screen.queryByTitle("Nuevo artículo")).not.toBeInTheDocument();
    const [, movil] = navegaciones();
    expect(nombres(movil)).toEqual(["Mapa", "Artículos", "Historial", "Limpieza"]);
    expect(movil).toHaveClass("grid-cols-4");
  });

  it("fuera de Limpieza «Nuevo artículo» sigue en su sitio", () => {
    abrir("admin", "/articulos");
    expect(screen.getByTitle("Nuevo artículo")).toBeInTheDocument();
    expect(navegaciones()[1]).toHaveClass("grid-cols-5");
  });
});

describe("equipo", () => {
  it("no ve Limpieza en ningún sitio y su rejilla no cambia", () => {
    abrir("equipo");
    const [escritorio, movil] = navegaciones();
    expect(nombres(escritorio)).toEqual(["Mapa", "Artículos", "Historial", "Exportar"]);
    expect(nombres(movil)).toEqual(["Mapa", "Artículos", "Nuevo", "Historial", "Exportar"]);
    expect(opcionesDelMenu()).not.toContain("Exportar");
    expect(screen.queryByText("Limpieza")).not.toBeInTheDocument();
  });
});

describe("empleado de limpieza", () => {
  it("no ve apartados del almacén, ni Nuevo artículo, ni Exportar", () => {
    abrir("limpieza", "/limpieza");
    expect(navegaciones()).toHaveLength(0);
    expect(screen.queryByTitle("Nuevo artículo")).not.toBeInTheDocument();
    expect(screen.queryByText("Diálogo de exportar montado")).not.toBeInTheDocument();
  });

  it("el logo le lleva a Limpieza", () => {
    abrir("limpieza", "/limpieza");
    expect(screen.getByRole("link", { name: "Verdnatura, Limpieza" })).toHaveAttribute("href", "/limpieza");
  });

  it("su menú solo tiene contraseña, instalar, idioma, tema y salir (D2)", () => {
    abrir("limpieza", "/limpieza");
    expect(opcionesDelMenu()).toEqual([
      "Cambiar mi contraseña",
      "Instalar en este dispositivo",
      "Español",
      "English",
      "Claro",
      "Oscuro",
      "Como el dispositivo",
      "Salir",
    ]);
  });

  it("en inglés, el menú sale en inglés", () => {
    cambiarIdioma("en");
    abrir("limpieza", "/limpieza");
    fireEvent.keyDown(screen.getByRole("button", { name: "Menu" }), { key: "Enter" });
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.getByRole("menuitemradio", { name: "English" })).toBeChecked();
  });

  it("el almacén sigue en español aunque el dispositivo esté en inglés, y no ofrece idioma", () => {
    cambiarIdioma("en");
    abrir("admin", "/articulos");
    const opciones = opcionesDelMenu();
    expect(opciones).toContain("Salir");
    expect(opciones).not.toContain("English");
  });
});

describe("contador de pendientes de revisar (DISENO §5 y §11.3)", () => {
  it("el administrador lo ve en Limpieza, en la barra y en la pestaña del móvil, con el número en el nombre", () => {
    contador.n = 3;
    abrir("admin");
    const [escritorio, movil] = navegaciones();
    for (const nav of [escritorio, movil]) {
      const enlace = within(nav).getByRole("link", { name: "Limpieza, 3 por revisar" });
      expect(enlace).toHaveAttribute("href", "/limpieza");
      // La pastilla no se lee dos veces: el número ya va en el nombre del enlace
      expect(within(enlace).getByText("3")).toHaveAttribute("aria-hidden", "true");
    }
    expect(contador.llamadas).toContainEqual([{ id: "p-1", propietario: false }, true]);
  });

  it("para la cuenta del creador pregunta como creador (cuenta también las suyas)", () => {
    sesion.propietario = true;
    abrir("admin");
    expect(contador.llamadas).toContainEqual([{ id: "p-1", propietario: true }, true]);
  });

  it("desde 10 pone «9+»", () => {
    contador.n = 12;
    abrir("admin");
    const [escritorio] = navegaciones();
    expect(within(escritorio).getByRole("link", { name: "Limpieza, 12 por revisar" })).toHaveTextContent("9+");
  });

  it("con 0 no se pinta", () => {
    abrir("admin");
    const [escritorio] = navegaciones();
    expect(within(escritorio).getByRole("link", { name: "Limpieza" }).textContent).toBe("Limpieza");
  });

  it.each([
    ["equipo", "/"],
    ["limpieza", "/limpieza"],
  ] as [Rol, string][])("%s no pregunta nada", (rol, ruta) => {
    contador.n = 3;
    abrir(rol, ruta);
    expect(contador.llamadas.every(([, activo]) => !activo)).toBe(true);
    expect(screen.queryByText("3")).not.toBeInTheDocument();
  });

  it("con Limpieza apagada, tampoco el administrador", () => {
    FUNCIONES.limpieza = false;
    contador.n = 3;
    abrir("admin");
    expect(contador.llamadas.every(([, activo]) => !activo)).toBe(true);
  });
});
