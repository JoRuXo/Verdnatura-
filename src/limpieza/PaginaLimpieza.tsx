import { Navigate, Route, Routes } from "react-router-dom";
import { BarraSuperior } from "@/components/BarraSuperior";
import { usePerfil } from "@/auth/sesion";
import { useIdioma, useIdiomaDelDocumento } from "@/lib/idioma";
import { usePrepararSemana } from "./useLimpieza";
import { useBorrarFotosCaducadas } from "./caducidad";
import EstaSemana from "./pantallas/EstaSemana";
import FichaCoche from "./pantallas/FichaCoche";
import RevisionCola from "./pantallas/RevisionCola";
import RevisionCoche from "./pantallas/RevisionCoche";
import Gestion from "./pantallas/Gestion";
import Historial from "./pantallas/Historial";
import { Subnavegacion } from "./pantallas/Subnavegacion";

// Entrada del apartado Limpieza (/limpieza/*). Se carga de forma perezosa desde
// App.tsx: el almacén no carga este código. Fase 4: Esta semana y la ficha del
// coche. Fase 5: revisión del jefe, historial (jefe y empleado) y gestión de
// coches y puntos (docs/limpieza/FICHA.md).

const PaginaLimpieza = () => {
  useIdiomaDelDocumento(useIdioma());
  // Al abrir la sección, respaldo del pg_cron: crea las limpiezas de este martes que falten
  usePrepararSemana();
  const { id, rol } = usePerfil();
  // Y, si es el jefe, se borran en segundo plano las fotos de más de 90 días
  useBorrarFotosCaducadas({ id, rol });
  // La revisión es solo del jefe: la interfaz solo oculta; quién aprueba lo decide el trigger limpieza_reglas
  const soloAdmin = (pantalla: React.ReactNode) => (rol === "admin" ? pantalla : <Navigate to="/limpieza" replace />);
  return (
    <div className="min-h-dvh bg-background">
      <BarraSuperior className="sticky top-0" />
      <Subnavegacion />
      <Routes>
        <Route index element={<EstaSemana />} />
        <Route path="ficha/:limpiezaId" element={<FichaCoche />} />
        <Route path="revisar" element={soloAdmin(<RevisionCola />)} />
        <Route path="revisar/:limpiezaId" element={soloAdmin(<RevisionCoche />)} />
        {/* El historial lo ven el jefe y el empleado (limpieza_eventos se lee con en_limpieza()) */}
        <Route path="historial" element={<Historial />} />
        {/* gestion/* : Gestion tiene sus propias subrutas (coches y puntos); comprueba el rol ella misma */}
        <Route path="gestion/*" element={<Gestion />} />
        {/* Cualquier otra dirección: a Esta semana */}
        <Route path="*" element={<Navigate to="/limpieza" replace />} />
      </Routes>
    </div>
  );
};

export default PaginaLimpieza;
