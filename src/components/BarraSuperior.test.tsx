import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { Rol } from "@/auth/acceso";

// La barra y el menú ☰ según el rol, sin base de datos.
const sesion = vi.hoisted(() => ({ rol: "admin" as Rol }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/tiempoReal", () => ({ useConexionTiempoReal: () => "conectado" }));
vi.mock("@/lib/instalar", () => ({ useInstalacion: () => ({ puede: true, instalar: async () => true }) }));
vi.mock("@/auth/sesion", () => ({
  usePerfil: () => ({ id: "p-1", nombre: "Persona de prueba", email: "prueba@example.com", rol: sesion.rol, activo: true }),
  useSesion: () => ({ salir: vi.fn() }),
}));
// Exportar lee artículos y mapa: aquí solo se mira si se monta
vi.mock("@/exportar/DialogoExportar", () => ({ DialogoExportar: () => <p>Diálogo de exportar montado</p> }));

import { BarraSuperior } from "./BarraSuperior";
import { FUNCIONES } from "@/funciones";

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
});
afterEach(() => {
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

  it("su menú solo tiene contraseña, instalar, tema y salir (D2)", () => {
    abrir("limpieza", "/limpieza");
    expect(opcionesDelMenu()).toEqual([
      "Cambiar mi contraseña",
      "Instalar en este dispositivo",
      "Claro",
      "Oscuro",
      "Como el dispositivo",
      "Salir",
    ]);
  });
});
