import { beforeEach, describe, expect, it, vi } from "vitest";

// La base de datos se simula: solo se mira qué se le manda
const llamadas = vi.hoisted(() => ({ update: vi.fn(), eq: vi.fn(), error: null as { message: string; hint?: string } | null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      update: (cambios: unknown) => {
        llamadas.update(cambios);
        return { eq: (...args: unknown[]) => (llamadas.eq(...args), Promise.resolve({ error: llamadas.error })) };
      },
    }),
  },
}));

import { ROLES, aUsuario, editarPerfil, estaProtegida, generarContrasena } from "./useUsuarios";

describe("contraseña provisional", () => {
  it("es fácil de dictar: cuatro letras, cuatro cifras y cuatro letras", () => {
    for (let i = 0; i < 50; i++) expect(generarContrasena()).toMatch(/^[a-z]{4}-[2-9]{4}-[a-z]{4}$/);
  });

  it("no usa letras que se confunden con cifras", () => {
    for (let i = 0; i < 50; i++) expect(generarContrasena()).not.toMatch(/[ilo01]/);
  });

  it("sale distinta cada vez", () => {
    expect(new Set(Array.from({ length: 20 }, generarContrasena)).size).toBe(20);
  });
});

describe("roles", () => {
  it("hay tres roles, cada uno con su nombre y su texto", () => {
    expect(Object.keys(ROLES)).toEqual(["admin", "equipo", "limpieza"]);
    expect(ROLES.limpieza).toEqual({ nombre: "Limpieza", texto: "Solo ve el apartado Limpieza de coches." });
  });
});

describe("editar un usuario de limpieza", () => {
  const fila = { id: "u-1", nombre: "Empleado de limpieza", email: "limpieza@example.com", rol: "limpieza", activo: true, propietario: false, creado: "2026-12-09" };

  beforeEach(() => {
    llamadas.update.mockClear();
    llamadas.eq.mockClear();
  });

  it("al leer la lista conserva el rol limpieza", () => {
    expect(aUsuario(fila).rol).toBe("limpieza");
  });

  it("al cambiarle el nombre se guarda con su rol, no como equipo", async () => {
    const u = aUsuario(fila);
    await editarPerfil(u.id, { nombre: "  Empleado   de limpieza 2 ", rol: u.rol });
    expect(llamadas.update).toHaveBeenCalledWith({ nombre: "Empleado de limpieza 2", rol: "limpieza" });
    expect(llamadas.eq).toHaveBeenCalledWith("id", "u-1");
  });
});

describe("la cuenta del creador", () => {
  it("está protegida para todos menos para esa persona", () => {
    expect(estaProtegida({ id: "u-creador", propietario: true }, "u-jefe")).toBe(true);
    expect(estaProtegida({ id: "u-creador", propietario: true }, "u-creador")).toBe(false);
    expect(estaProtegida({ id: "u-otra", propietario: false }, "u-jefe")).toBe(false);
  });

  it("si la base de datos rechaza el cambio, se dice por qué", async () => {
    llamadas.error = { message: "La cuenta del creador está protegida", hint: "propietario" };
    await expect(editarPerfil("u-creador", { nombre: "Otro nombre", rol: "equipo" })).rejects.toThrow("solo esa persona puede cambiarla");
    llamadas.error = { message: "Tiene que quedar al menos un administrador" };
    await expect(editarPerfil("u-jefe", { nombre: "Jefe", rol: "equipo" })).rejects.toThrow("Tiene que quedar al menos un administrador.");
    llamadas.error = null;
  });
});
