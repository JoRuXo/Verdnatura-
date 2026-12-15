import { Link, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import { usePerfil } from "@/auth/sesion";
import { tx, useIdioma } from "@/lib/idioma";
import { CLASE_CONTADOR, conPorRevisar, textoContador, usePorRevisar } from "../contador";

// Subnavegación de Limpieza (DISENO §1.6 y §11.5): el `Enlace` de la barra repetido
// en una fila, con la misma raya del apartado abierto. Son rutas, no pestañas de Radix.
// Revisar y Gestión, solo para el administrador; Esta semana e Historial, para los dos.

type Entrada = { nombre: string; en: string; a: string; activa: (ruta: string) => boolean; soloAdmin?: boolean; contador?: boolean };

const ENTRADAS: Entrada[] = [
  { nombre: "Esta semana", en: "This week", a: "/limpieza", activa: (r) => r === "/limpieza" || r === "/limpieza/" },
  { nombre: "Revisar", en: "Review", a: "/limpieza/revisar", activa: (r) => r.startsWith("/limpieza/revisar"), soloAdmin: true, contador: true },
  { nombre: "Historial", en: "History", a: "/limpieza/historial", activa: (r) => r.startsWith("/limpieza/historial") },
  { nombre: "Gestión", en: "Manage", a: "/limpieza/gestion", activa: (r) => r.startsWith("/limpieza/gestion"), soloAdmin: true },
];

/** Pantallas de detalle (ficha y revisión de un coche): llevan «Volver» en lugar de la subnavegación. */
const esDetalle = (ruta: string) => /^\/limpieza\/(ficha|revisar)\/[^/]+\/?$/.test(ruta);

export function Subnavegacion() {
  const { pathname } = useLocation();
  const idioma = useIdioma();
  const { id, rol } = usePerfil();
  const admin = rol === "admin";
  const porRevisar = usePorRevisar(id, admin);
  const entradas = ENTRADAS.filter((e) => admin || !e.soloAdmin);

  if (esDetalle(pathname)) return null;
  return (
    <div className="border-b bg-card">
      <nav aria-label={tx(idioma, "Secciones de Limpieza", "Cleaning sections")} className={cn("mx-auto grid max-w-3xl sm:px-4", entradas.length === 4 ? "grid-cols-4" : "grid-cols-2")}>
        {entradas.map((e) => {
          const activa = e.activa(pathname);
          const n = e.contador ? porRevisar : 0;
          const nombre = tx(idioma, e.nombre, e.en);
          return (
            <Link
              key={e.a}
              to={e.a}
              aria-current={activa ? "page" : undefined}
              aria-label={e.contador ? conPorRevisar(nombre, n, idioma) : undefined}
              className={cn(
                "relative flex min-h-11 items-center justify-center gap-1.5 px-1 py-1 text-center text-[11px] font-semibold leading-tight tracking-[0.02em] transition-colors sm:gap-2 sm:text-[13px] sm:tracking-[0.06em]",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                activa ? "text-foreground" : "text-marca-gris hover:text-foreground dark:text-muted-foreground dark:hover:text-foreground",
              )}
            >
              <span>{nombre}</span>
              {n > 0 && (
                <span aria-hidden="true" className={CLASE_CONTADOR}>
                  {textoContador(n)}
                </span>
              )}
              {activa && <span aria-hidden="true" className="absolute inset-x-2.5 bottom-0 h-[3px] rounded-t-full bg-marca-lima-oscuro dark:bg-primary" />}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
