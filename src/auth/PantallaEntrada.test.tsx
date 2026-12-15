import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
const entrar = vi.hoisted(() => vi.fn());
vi.mock("./sesion", async (original) => ({
  ...(await original<typeof import("./sesion")>()),
  useSesion: () => ({ estado: "fuera", entrar, salir: vi.fn(), reintentar: vi.fn() }),
}));

import { cambiarIdioma } from "@/lib/idioma";
import { PantallaEntrada } from "./PantallaEntrada";

afterEach(() => cambiarIdioma("es"));

describe("pantalla de entrada en dos idiomas", () => {
  it("se cambia a inglés con un toque y los fallos también salen en inglés", async () => {
    entrar.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "invalid_credentials" }));
    const { unmount } = render(<PantallaEntrada />);
    expect(screen.getByRole("heading", { name: "Entrar" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("en");

    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "prueba@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "inventada" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The email or the password is wrong");

    unmount();
    expect(document.documentElement.lang).toBe("es");
  });
});
