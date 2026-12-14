import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Al pulsar «Salir» se termina lo pendiente antes de cerrar la sesión, con un tope de tiempo.
const signOut = vi.hoisted(() => vi.fn(async () => ({ error: null })));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { signOut, onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } },
}));

import { antesDeSalir, terminarAntesDeSalir } from "./antesDeSalir";
import { ProveedorSesion, useSesion } from "./sesion";

const quitar: (() => void)[] = [];
beforeEach(() => signOut.mockClear());
afterEach(() => quitar.splice(0).forEach((f) => f()));

function Salir() {
  const { salir } = useSesion();
  return <button onClick={() => void salir()}>Salir</button>;
}

describe("antes de salir", () => {
  it("«Salir» espera a lo pendiente y después cierra la sesión", async () => {
    let terminar = () => {};
    quitar.push(antesDeSalir(() => new Promise<void>((r) => (terminar = r))));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ProveedorSesion>
          <Salir />
        </ProveedorSesion>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Salir" }));
    await Promise.resolve();
    expect(signOut).not.toHaveBeenCalled();
    terminar();
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
  });

  it("no se queda bloqueado: si algo no termina (sin red), sigue al llegar al tope", async () => {
    quitar.push(antesDeSalir(() => new Promise(() => {})));
    const antes = Date.now();
    await terminarAntesDeSalir(50);
    expect(Date.now() - antes).toBeLessThan(1000);
  });

  it("un fallo de una tarea no impide salir", async () => {
    quitar.push(
      antesDeSalir(() => {
        throw new Error("fallo");
      }),
      antesDeSalir(() => Promise.reject(new Error("otro fallo"))),
    );
    await expect(terminarAntesDeSalir()).resolves.toBeUndefined();
  });
});
