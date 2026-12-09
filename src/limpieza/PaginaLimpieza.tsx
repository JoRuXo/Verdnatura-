import { Navigate, Route, Routes } from "react-router-dom";
import { BarraSuperior } from "@/components/BarraSuperior";
import { usePrepararSemana } from "./useLimpieza";
import EstaSemana from "./pantallas/EstaSemana";
import FichaCoche from "./pantallas/FichaCoche";

// Entrada del apartado Limpieza (/limpieza/*). Se carga de forma perezosa desde
// App.tsx: el almacén no carga este código. Fase 4: Esta semana y la ficha del
// coche. Revisión, historial y gestión llegan en la fase 5 (docs/limpieza/FICHA.md).

const PaginaLimpieza = () => {
  // Al abrir la sección, respaldo del pg_cron: crea las limpiezas de este martes que falten
  usePrepararSemana();
  return (
    <div className="min-h-dvh bg-background">
      <BarraSuperior className="sticky top-0" />
      <Routes>
        <Route index element={<EstaSemana />} />
        <Route path="ficha/:limpiezaId" element={<FichaCoche />} />
        {/* Pantallas que aún no existen: a Esta semana */}
        <Route path="*" element={<Navigate to="/limpieza" replace />} />
      </Routes>
    </div>
  );
};

export default PaginaLimpieza;
