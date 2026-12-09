import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import type { Rol } from "@/auth/acceso";

// Rutas según el rol, sin base de datos ni páginas reales: cada página es un rótulo.
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/tiempoReal", () => ({ useTiempoReal: () => {} }));
vi.mock("@/auth/sesion", () => ({
  useSesion: () => ({ salir: vi.fn() }),
  ProveedorSesion: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("./pages/Nave.tsx", () => ({ default: () => <p>Página del mapa</p> }));
vi.mock("./pages/Articulos.tsx", () => ({ default: () => <p>Página de artículos</p> }));
vi.mock("./pages/Historial.tsx", () => ({ default: () => <p>Página del historial</p> }));
vi.mock("./pages/Usuarios.tsx", () => ({ default: () => <p>Página de usuarios</p> }));
vi.mock("./limpieza/PaginaLimpieza.tsx", () => ({ default: () => <p>Página de Limpieza</p> }));

import { Rutas } from "./App";
import { FUNCIONES } from "./funciones";

function Donde() {
  return <output data-testid="ruta">{useLocation().pathname}</output>;
}

const abrir = (rol: Rol, ruta: string) =>
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <Rutas rol={rol} />
      <Donde />
    </MemoryRouter>,
  );

// Las pruebas parten del apartado encendido; las que lo apagan lo dicen
const encendida = FUNCIONES.limpieza;
beforeEach(() => {
  FUNCIONES.limpieza = true;
});
afterEach(() => {
  FUNCIONES.limpieza = encendida;
});

describe("empleado de limpieza", () => {
  it("cae en /limpieza al entrar", async () => {
    abrir("limpieza", "/");
    expect(await screen.findByText("Página de Limpieza")).toBeInTheDocument();
    expect(screen.getByTestId("ruta")).toHaveTextContent(/^\/limpieza$/);
  });

  it.each(["/articulos", "/articulos/nuevo", "/historial", "/usuarios", "/zona/1", "/qr", "/cualquier-cosa"])(
    "%s le lleva a /limpieza",
    async (ruta) => {
      abrir("limpieza", ruta);
      expect(await screen.findByText("Página de Limpieza")).toBeInTheDocument();
      expect(screen.getByTestId("ruta")).toHaveTextContent(/^\/limpieza$/);
      expect(screen.queryByText(/Página (del mapa|de artículos|del historial|de usuarios)/)).not.toBeInTheDocument();
    },
  );

  it("con el apartado apagado ve el aviso con Salir y no se le redirige", () => {
    FUNCIONES.limpieza = false;
    abrir("limpieza", "/articulos");
    expect(screen.getByRole("heading", { name: "Limpieza no está disponible" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Salir" })).toBeInTheDocument();
    expect(screen.getByTestId("ruta")).toHaveTextContent(/^\/articulos$/);
    expect(screen.queryByText(/Página/)).not.toBeInTheDocument();
  });
});

describe("administrador", () => {
  it("entra en Limpieza", async () => {
    abrir("admin", "/limpieza");
    expect(await screen.findByText("Página de Limpieza")).toBeInTheDocument();
  });

  it("conserva el almacén", () => {
    abrir("admin", "/articulos");
    expect(screen.getByText("Página de artículos")).toBeInTheDocument();
  });

  it("con Limpieza apagada, /limpieza le lleva al inicio", () => {
    FUNCIONES.limpieza = false;
    abrir("admin", "/limpieza");
    expect(screen.getByText("Página del mapa")).toBeInTheDocument();
    expect(screen.getByTestId("ruta")).toHaveTextContent(/^\/$/);
  });
});

describe("equipo", () => {
  it.each(["/limpieza", "/limpieza/ficha/abc"])("%s le lleva al inicio", (ruta) => {
    abrir("equipo", ruta);
    expect(screen.getByText("Página del mapa")).toBeInTheDocument();
    expect(screen.getByTestId("ruta")).toHaveTextContent(/^\/$/);
    expect(screen.queryByText("Página de Limpieza")).not.toBeInTheDocument();
  });
});
