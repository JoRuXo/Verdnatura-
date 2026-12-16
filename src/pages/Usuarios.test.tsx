import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// La lista de usuarios, sin base de datos: qué se puede hacer con la cuenta del creador.
const yo = vi.hoisted(() => ({ id: "u-jefe", propietario: false }));
const persona = (id: string, nombre: string, propietario = false) => ({ id, nombre, email: `${id}@example.com`, rol: "admin" as const, activo: true, propietario, creado: "2026-12-16" });
const PERSONAS = [persona("u-creador", "Persona creadora", true), persona("u-jefe", "Jefe de prueba")];
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/auth/sesion", () => ({ usePerfil: () => ({ ...persona(yo.id, "Quien mira"), propietario: yo.propietario }) }));
vi.mock("@/components/BarraSuperior", () => ({ BarraSuperior: () => null }));
vi.mock("@/usuarios/useUsuarios", async (original) => ({
  ...(await original<typeof import("@/usuarios/useUsuarios")>()),
  useUsuarios: () => ({ data: PERSONAS, isLoading: false, isError: false }),
}));

import Usuarios from "./Usuarios";

const abrir = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <Usuarios />
      </MemoryRouter>
    </QueryClientProvider>,
  );
const filaDe = (nombre: string) => within(screen.getByText(nombre).closest("li")!);

describe("la cuenta del creador en Usuarios", () => {
  beforeEach(() => Object.assign(yo, { id: "u-jefe", propietario: false }));

  it("otro administrador la ve marcada, con su rol y sin opciones; las demás, como siempre", () => {
    abrir();
    const creador = filaDe("Persona creadora");
    expect(creador.getByText("Creador")).toBeInTheDocument();
    expect(creador.getByText("Cuenta protegida: solo la puede cambiar esa persona.")).toBeInTheDocument();
    expect(creador.getAllByText("Administrador").length).toBeGreaterThan(0);
    expect(creador.queryByRole("button")).not.toBeInTheDocument();
    expect(filaDe("Jefe de prueba").getByRole("button", { name: "Opciones de Jefe de prueba" })).toBeInTheDocument();
  });

  it("el creador tiene las opciones de su cuenta y de las demás", () => {
    Object.assign(yo, { id: "u-creador", propietario: true });
    abrir();
    expect(filaDe("Persona creadora").getByRole("button", { name: "Opciones de Persona creadora" })).toBeInTheDocument();
    expect(screen.queryByText(/Cuenta protegida/)).not.toBeInTheDocument();
    expect(filaDe("Jefe de prueba").getByRole("button", { name: "Opciones de Jefe de prueba" })).toBeInTheDocument();
  });
});
