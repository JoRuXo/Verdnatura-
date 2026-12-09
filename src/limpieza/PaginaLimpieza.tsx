import { Navigate, Route, Routes } from "react-router-dom";
import { Car } from "lucide-react";
import { BarraSuperior } from "@/components/BarraSuperior";
import { usePerfil } from "@/auth/sesion";

// Entrada del apartado Limpieza (/limpieza/*). Se carga de forma perezosa desde
// App.tsx. Fase 3: solo el título y el estado vacío; Esta semana, la ficha del
// coche y el resto de pantallas llegan en las fases 4 y 5 (docs/limpieza/FICHA.md).

/** Esta semana, de momento solo con el estado vacío (textos de docs/limpieza/TEXTOS.md, sección 3). */
function EstaSemana() {
  const { rol } = usePerfil();
  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-5 sm:py-6">
      <h1 className="text-2xl font-bold">Limpieza</h1>
      <div className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
        <Car aria-hidden className="mx-auto mb-2 h-8 w-8" />
        <p className="font-medium">Todavía no hay coches</p>
        <p className="text-sm">{rol === "admin" ? "Da de alta los coches para empezar a limpiar." : "Los da de alta el jefe."}</p>
      </div>
    </main>
  );
}

const PaginaLimpieza = () => (
  <div className="min-h-dvh bg-background">
    <BarraSuperior className="sticky top-0" />
    <Routes>
      <Route index element={<EstaSemana />} />
      {/* Pantallas que aún no existen: a Esta semana */}
      <Route path="*" element={<Navigate to="/limpieza" replace />} />
    </Routes>
  </div>
);

export default PaginaLimpieza;
