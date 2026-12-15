import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { lazy, Suspense } from "react";
import { Loader2 } from "lucide-react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ProveedorSesion, useSesion, type Rol } from "@/auth/sesion";
import { LimpiezaNoDisponible, PantallaEntrada } from "@/auth/PantallaEntrada";
import { veAlmacen, veLimpieza } from "@/auth/acceso";
import { tablasTiempoReal, useTiempoReal } from "@/lib/tiempoReal";
import { FUNCIONES } from "@/funciones";
import { idiomaDeLaPantalla, tx } from "@/lib/idioma";
import ErrorBoundary from "./components/ErrorBoundary";
import Nave from "./pages/Nave.tsx";
import Articulos from "./pages/Articulos.tsx";
import Historial from "./pages/Historial.tsx";
import Usuarios from "./pages/Usuarios.tsx";

// Las etiquetas QR están en pausa: su página solo se carga si se activan
const CodigosQR = lazy(() => import("./qr/CodigosQR.tsx"));
// Limpieza va en su propio trozo: el almacén no carga su código
const Limpieza = lazy(() => import("./limpieza/PaginaLimpieza.tsx"));

const queryClient = new QueryClient();

/** Escucha los cambios que hacen los demás y refresca lo que haga falta. */
function TiempoReal({ tablas }: { tablas: string[] }) {
  useTiempoReal(tablas);
  return null;
}

const Cargando = () => (
  <div className="flex min-h-dvh items-center justify-center bg-background" role="status">
    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
    <span className="sr-only">{tx(idiomaDeLaPantalla(), "Cargando…", "Loading…")}</span>
  </div>
);

const rutaLimpieza = (
  <Route
    path="/limpieza/*"
    element={
      <Suspense fallback={<Cargando />}>
        <Limpieza />
      </Suspense>
    }
  />
);

/**
 * Rutas según el rol (la interfaz solo oculta; los permisos están en la base de datos).
 * - limpieza: solo Limpieza; cualquier otra ruta lleva a /limpieza. Con el apartado
 *   apagado, un aviso con Salir en lugar de las rutas (sin redirecciones, sin bucle).
 * - admin: el almacén y Limpieza (si está encendida).
 * - equipo: el almacén; /limpieza lleva al inicio.
 */
export function Rutas({ rol }: { rol: Rol }) {
  if (rol === "limpieza") {
    if (!FUNCIONES.limpieza) return <LimpiezaNoDisponible />;
    return (
      <Routes>
        {rutaLimpieza}
        <Route path="*" element={<Navigate to="/limpieza" replace />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route path="/" element={<Nave />} />
      <Route path="/zona/:zonaId" element={<Nave />} />
      <Route path="/articulos" element={<Articulos />} />
      <Route path="/articulos/:articuloId" element={<Articulos />} />
      <Route path="/historial" element={<Historial />} />
      <Route path="/usuarios" element={<Usuarios />} />
      {FUNCIONES.codigosQR && (
        <Route
          path="/qr"
          element={
            <Suspense fallback={null}>
              <CodigosQR />
            </Suspense>
          }
        />
      )}
      {veLimpieza(rol, FUNCIONES.limpieza) && rutaLimpieza}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

/** Sin haber entrado (con un usuario con acceso) solo se ve la pantalla de entrada. */
function Puerta() {
  const sesion = useSesion();
  if (sesion.estado !== "dentro") return <PantallaEntrada />;
  const { rol } = sesion.perfil;
  // Cada rol escucha solo las tablas que puede leer: el empleado de limpieza no
  // se suscribe al almacén, ni el rol equipo a Limpieza
  const tablas = tablasTiempoReal(veAlmacen(rol), veLimpieza(rol, FUNCIONES.limpieza));
  return (
    <>
      {tablas.length > 0 && <TiempoReal tablas={tablas} />}
      <Rutas rol={sesion.perfil.rol} />
    </>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <ProveedorSesion>
      <BrowserRouter>
        <ErrorBoundary>
          <Puerta />
        </ErrorBoundary>
      </BrowserRouter>
      </ProveedorSesion>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
