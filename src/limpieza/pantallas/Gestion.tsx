import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { usePerfil } from "@/auth/sesion";
import { useEnLinea } from "../useLimpieza";
import { useGestion } from "../useGestion";
import { AvisoError, BandaSinConexion, Cargando } from "./comunes";
import { ESPACIO_DURO } from "./anuncios";
import { SubEnlace } from "./GestionComunes";
import { GestionCoches } from "./GestionCoches";
import { GestionPuntos } from "./GestionPuntos";
import { FINAL_SEGURO } from "./zonasSeguras";

// Gestión de Limpieza (/limpieza/gestion y /limpieza/gestion/puntos), solo admin.
// Diseño en docs/limpieza/DISENO.md §7 y §11; textos en TEXTOS.md §7.
// Con ?alta=coche se abre directamente el alta de coche (botón de Esta semana).
// La base de datos ya impide a los demás roles cambiar coches y puntos (RLS con
// es_admin()); aquí, además, no se les enseña la pantalla.
// Se monta con una ruta que admita la subruta: <Route path="gestion/*" …>.

const PUNTOS = /\/puntos\/?$/;

function PantallaGestion() {
  const location = useLocation();
  const vista = PUNTOS.test(location.pathname) ? "puntos" : "coches";
  const base = location.pathname.replace(PUNTOS, "").replace(/\/+$/, "");
  const gestion = useGestion();
  const enLinea = useEnLinea();
  const h1 = useRef<HTMLHeadingElement>(null);
  const [anuncio, setAnuncio] = useState("");

  // Si el texto se repite (subir dos veces lo mismo), un espacio duro hace que se anuncie otra vez
  const anunciar = useCallback((texto: string) => setAnuncio((previo) => (previo === texto ? texto + ESPACIO_DURO : texto)), []);

  // Al llegar desde otra pantalla o al pasar de Coches a Puntos, el foco va al título.
  // Solo cambia con la ruta: quitar ?alta=coche no debe sacar el foco del diálogo.
  const llegada = useRef(location.key);
  const primeraVez = useRef(true);
  useEffect(() => {
    const inicio = primeraVez.current;
    primeraVez.current = false;
    if (inicio && llegada.current === "default") return;
    h1.current?.focus();
  }, [vista]);

  let contenido: React.ReactNode;
  if (gestion.isLoading) {
    contenido = <Cargando />;
  } else if (!gestion.data) {
    contenido = (
      <AvisoError accion="Volver a probar" onAccion={() => void gestion.refetch()}>
        No se han podido cargar los coches. Vuelve a probar.
      </AvisoError>
    );
  } else if (vista === "puntos") {
    contenido = <GestionPuntos datos={gestion.data} enLinea={enLinea} anunciar={anunciar} />;
  } else {
    contenido = <GestionCoches datos={gestion.data} enLinea={enLinea} anunciar={anunciar} />;
  }

  return (
    <>
      <BandaSinConexion visible={!enLinea}>Sin conexión. Lo que ves puede no estar al día.</BandaSinConexion>
      <main className={`mx-auto max-w-3xl space-y-5 px-4 pt-5 sm:pt-6 ${FINAL_SEGURO}`}>
        <h1 id="gestion-titulo" ref={h1} tabIndex={-1} className="text-2xl font-bold focus:outline-none">
          Gestión de Limpieza
        </h1>
        {/* Detrás del primer bloque: delante, `space-y-5` le pondría 20 px de más por arriba */}
        <p aria-live="polite" className="sr-only">
          {anuncio}
        </p>
        <nav aria-labelledby="gestion-titulo" className="grid grid-cols-2 border-b">
          <SubEnlace to={base} activo={vista === "coches"}>
            Coches
          </SubEnlace>
          <SubEnlace to={`${base}/puntos`} activo={vista === "puntos"}>
            Puntos de limpieza
          </SubEnlace>
        </nav>
        {contenido}
      </main>
    </>
  );
}

/** Gestión de coches y puntos. Quien no es administrador vuelve a Esta semana (como Usuarios hace con /). */
const Gestion = () => {
  const { rol } = usePerfil();
  if (rol !== "admin") return <Navigate to="/limpieza" replace />;
  return <PantallaGestion />;
};

export default Gestion;
