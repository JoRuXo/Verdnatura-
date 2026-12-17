import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Abrir la app sin cobertura: «No hay conexión», nunca «Tu usuario no tiene acceso».
const falso = vi.hoisted(() => ({
  avisar: (_evento: string, _sesion: unknown) => {},
  perfil: vi.fn(),
  getSession: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: (f: typeof falso.avisar) => {
        falso.avisar = f;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
      getSession: falso.getSession,
      signOut: falso.signOut,
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: falso.perfil }) }) }),
  },
}));

import { PantallaEntrada } from "./PantallaEntrada";
import { CLAVE_SESION, ESPERA_SESION, ProveedorSesion, useSesion } from "./sesion";

const SESION = { user: { id: "p-1", email: "prueba@example.com" } };
const PERFIL = { data: { id: "p-1", nombre: "Persona de prueba", email: "prueba@example.com", rol: "admin", activo: true, propietario: false }, error: null };
const SIN_RED = { data: null, error: { message: "TypeError: Failed to fetch", code: "" } };

function Puerta() {
  const s = useSesion();
  if (s.estado !== "dentro") return <PantallaEntrada />;
  return (
    <>
      <p>Dentro: {s.perfil.nombre}</p>
      <button onClick={() => void s.salir()}>Salir</button>
    </>
  );
}
const abrir = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProveedorSesion>
        <Puerta />
      </ProveedorSesion>
    </QueryClientProvider>,
  );
const avisar = (evento: string, sesion: unknown) => act(async () => falso.avisar(evento, sesion));
const sinConexion = () => screen.findByRole("heading", { name: "No hay conexión" });
const probar = () => fireEvent.click(screen.getByRole("button", { name: "Volver a probar" }));

const espera = { ...ESPERA_SESION };
beforeEach(() => {
  falso.perfil.mockReset().mockResolvedValue(PERFIL);
  falso.getSession.mockReset().mockResolvedValue({ data: { session: SESION }, error: null });
  localStorage.setItem(CLAVE_SESION, "{}");
});
afterEach(() => {
  Object.assign(ESPERA_SESION, espera);
  localStorage.removeItem(CLAVE_SESION);
  vi.restoreAllMocks();
});

describe("abrir la app sin conexión", () => {
  it("si no se puede leer el perfil, dice «No hay conexión» y «Volver a probar» entra", async () => {
    falso.perfil.mockResolvedValueOnce(SIN_RED);
    abrir();
    await avisar("INITIAL_SESSION", SESION);
    // El foco llega en un efecto, un instante después de pintarse el título
    const titulo = await sinConexion();
    await waitFor(() => expect(titulo).toHaveFocus());
    expect(screen.queryByText("Tu usuario no tiene acceso")).not.toBeInTheDocument();
    probar();
    expect(await screen.findByText("Dentro: Persona de prueba")).toBeInTheDocument();
  });

  it("con la sesión caducada y guardada tampoco pide entrar otra vez", async () => {
    abrir();
    await avisar("INITIAL_SESSION", null);
    await sinConexion();
    expect(screen.queryByLabelText("Correo")).not.toBeInTheDocument();
    probar();
    expect(await screen.findByText("Dentro: Persona de prueba")).toBeInTheDocument();
  });

  it("si sigue sin haber red, lo dice y deja volver a probar", async () => {
    falso.getSession.mockResolvedValue({ data: { session: null }, error: new Error("Failed to fetch") });
    abrir();
    await avisar("INITIAL_SESSION", null);
    await sinConexion();
    probar();
    expect(await screen.findByText("Sigue sin haber conexión.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Volver a probar" })).not.toHaveAttribute("aria-disabled");
  });

  it("al volver la conexión entra solo", async () => {
    abrir();
    await avisar("INITIAL_SESSION", null);
    await sinConexion();
    act(() => void window.dispatchEvent(new Event("online")));
    expect(await screen.findByText("Dentro: Persona de prueba")).toBeInTheDocument();
  });

  it("sin red lo dice al momento, sin esperar a Supabase", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    abrir();
    expect(screen.getByRole("heading", { name: "No hay conexión" })).toBeInTheDocument();
  });

  it("con mala cobertura avisa pasado un tiempo y, si la respuesta llega tarde, entra", async () => {
    ESPERA_SESION.ms = 20;
    let llegar = (_: unknown) => {};
    falso.perfil.mockReturnValueOnce(new Promise((r) => (llegar = r)));
    abrir();
    await avisar("INITIAL_SESSION", SESION);
    await sinConexion();
    await act(async () => llegar(PERFIL));
    expect(await screen.findByText("Dentro: Persona de prueba")).toBeInTheDocument();
  });

  it("si el intento se queda colgado, el botón vuelve al llegar al tope", async () => {
    abrir();
    await avisar("INITIAL_SESSION", null);
    await sinConexion();
    ESPERA_SESION.reintento = 20;
    falso.getSession.mockReturnValue(new Promise(() => {}));
    probar();
    expect(screen.getByRole("button", { name: "Probando…" })).toHaveAttribute("aria-disabled", "true");
    expect(await screen.findByText("Sigue sin haber conexión.")).toBeInTheDocument();
  });
});

describe("dos comprobaciones a la vez", () => {
  it("si ya se está entrando, «Volver a probar» espera y no dice que sigue sin haber conexión", async () => {
    abrir();
    await avisar("INITIAL_SESSION", null);
    await sinConexion();
    let llegar = (_: unknown) => {};
    falso.perfil.mockReturnValue(new Promise((r) => (llegar = r)));
    await act(async () => void window.dispatchEvent(new Event("online")));
    await avisar("TOKEN_REFRESHED", SESION);
    probar();
    await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect(screen.queryByText("Sigue sin haber conexión.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Probando…" })).toBeInTheDocument();
    await act(async () => llegar(PERFIL));
    expect(await screen.findByText("Dentro: Persona de prueba")).toBeInTheDocument();
  });

  it("quien ya está dentro no se queda fuera si falla la segunda", async () => {
    abrir();
    await avisar("INITIAL_SESSION", null);
    await sinConexion();
    let fallar = (_: unknown) => {};
    falso.perfil.mockResolvedValueOnce(PERFIL).mockReturnValueOnce(new Promise((r) => (fallar = r)));
    const online = () => void window.dispatchEvent(new Event("online"));
    await act(async () => (online(), online()));
    await act(async () => fallar(SIN_RED));
    expect(await screen.findByText("Dentro: Persona de prueba")).toBeInTheDocument();
  });
});

describe("salir", () => {
  const entrar = async () => {
    abrir();
    await avisar("INITIAL_SESSION", SESION);
    await screen.findByText("Dentro: Persona de prueba");
  };

  it.each([
    ["falla", () => Promise.resolve({ error: new Error("Failed to fetch") })],
    ["no contesta", () => new Promise(() => {})],
  ])("sin red (el servidor %s) también sale y olvida la sesión guardada", async (_caso, respuesta) => {
    ESPERA_SESION.salir = 20;
    falso.signOut.mockImplementation(respuesta);
    await entrar();
    fireEvent.click(screen.getByRole("button", { name: "Salir" }));
    expect(await screen.findByLabelText("Correo")).toBeInTheDocument();
    expect(localStorage.getItem(CLAVE_SESION)).toBeNull();
  });

  it("«No hay conexión» deja salir cuando ya se ha vuelto a probar sin éxito", async () => {
    falso.signOut.mockResolvedValue({ error: new Error("Failed to fetch") });
    falso.getSession.mockResolvedValue({ data: { session: null }, error: new Error("Failed to fetch") });
    abrir();
    await avisar("INITIAL_SESSION", null);
    await sinConexion();
    expect(screen.queryByRole("button", { name: "Salir" })).not.toBeInTheDocument();
    probar();
    fireEvent.click(await screen.findByRole("button", { name: "Salir" }));
    expect(await screen.findByLabelText("Correo")).toBeInTheDocument();
  });
});

describe("lo demás no cambia", () => {
  it("sin sesión guardada, la pantalla de entrada", async () => {
    localStorage.removeItem(CLAVE_SESION);
    abrir();
    await avisar("INITIAL_SESSION", null);
    expect(await screen.findByLabelText("Correo")).toBeInTheDocument();
  });

  it("al salir, la pantalla de entrada", async () => {
    abrir();
    await avisar("INITIAL_SESSION", SESION);
    await screen.findByText("Dentro: Persona de prueba");
    await avisar("SIGNED_OUT", null);
    expect(await screen.findByLabelText("Correo")).toBeInTheDocument();
  });

  it.each([
    ["sin perfil", null],
    ["de baja", { ...PERFIL.data, activo: false }],
  ])("un usuario %s sigue viendo «Tu usuario no tiene acceso»", async (_caso, data) => {
    falso.perfil.mockResolvedValue({ data, error: null });
    abrir();
    await avisar("INITIAL_SESSION", SESION);
    expect(await screen.findByRole("heading", { name: "Tu usuario no tiene acceso" })).toBeInTheDocument();
  });

  it("un fallo del servicio no se achaca a la conexión", async () => {
    falso.perfil.mockResolvedValue({ data: null, error: { message: "permission denied", code: "42501" } });
    abrir();
    await avisar("INITIAL_SESSION", SESION);
    expect(await screen.findByRole("heading", { name: "No se ha podido abrir la app" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Volver a probar" })).toBeInTheDocument());
  });
});
