import { useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Car, FileDown, History, Map as IconoMapa, Package, Plus, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { tx, useIdioma } from "@/lib/idioma";
import { Logo } from "@/components/Logo";
import { MenuGeneral } from "@/components/MenuGeneral";
import { DialogoExportar } from "@/exportar/DialogoExportar";
import { usePerfil } from "@/auth/sesion";
import { apartadoDe, apartadosDe, exportarEnMenuMovil, inicioDe, pestanasDe, veAlmacen, type IdApartado } from "@/auth/acceso";
import { FUNCIONES } from "@/funciones";
// Solo el contador (una consulta pequeña): no arrastra las pantallas de Limpieza al almacén
import { CLASE_CONTADOR, conPorRevisar, textoContador, usePorRevisar } from "@/limpieza/contador";

type Apartado = { id: IdApartado; nombre: string; icono: LucideIcon; a: string };

const APARTADOS: Record<IdApartado, Apartado> = {
  mapa: { id: "mapa", nombre: "Mapa", icono: IconoMapa, a: "/" },
  articulos: { id: "articulos", nombre: "Artículos", icono: Package, a: "/articulos" },
  historial: { id: "historial", nombre: "Historial", icono: History, a: "/historial" },
  limpieza: { id: "limpieza", nombre: "Limpieza", icono: Car, a: "/limpieza" },
};

/**
 * Enlace de la barra en ordenador: como el menú de verdnatura.es, con raya lima debajo del apartado abierto.
 * `apretado`: con cinco enlaces (administrador con Limpieza) no caben las etiquetas entre 768 y 1023 px,
 * así que salen desde `lg` y el relleno ancho espera a `xl`.
 */
function Enlace({ activo, apretado, contador = 0, icono: Icono, children, ...props }: { activo?: boolean; apretado?: boolean; contador?: number; icono: LucideIcon; children: ReactNode } & (
  | { a: string; onClick?: never }
  | { a?: never; onClick: () => void }
)) {
  const clase = cn(
    "relative flex h-full items-center gap-2 px-2.5 text-[13px] font-semibold tracking-[0.06em] transition-colors",
    apretado ? "xl:px-3.5" : "lg:px-3.5",
    activo ? "text-foreground" : "text-marca-gris hover:text-foreground dark:text-muted-foreground dark:hover:text-foreground",
  );
  const contenido = (
    <>
      <Icono className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className={cn("hidden", apretado ? "lg:inline" : "md:inline")}>{children}</span>
      {/* Detrás de la etiqueta y, donde solo se ve el icono, detrás del icono (DISENO §11.3) */}
      {contador > 0 && (
        <span aria-hidden="true" className={CLASE_CONTADOR}>
          {textoContador(contador)}
        </span>
      )}
      {activo && (
        <span className={cn("absolute inset-x-2.5 bottom-0 h-[3px] rounded-t-full bg-marca-lima-oscuro dark:bg-primary", apretado ? "xl:inset-x-3.5" : "lg:inset-x-3.5")} />
      )}
    </>
  );
  return props.a ? (
    <Link to={props.a} aria-current={activo ? "page" : undefined} aria-label={conPorRevisar(String(children), contador)} title={String(children)} className={clase}>
      {contenido}
    </Link>
  ) : (
    <button type="button" onClick={props.onClick} aria-label={String(children)} title={String(children)} className={clase}>
      {contenido}
    </button>
  );
}

/** Pestaña de la fila de apartados en el móvil: icono con su nombre debajo. */
function Pestana({ activo, icono: Icono, nombre, destacada, contador = 0, a, onClick }: {
  activo?: boolean;
  icono: LucideIcon;
  nombre: string;
  destacada?: boolean;
  contador?: number;
  a?: string;
  onClick?: () => void;
}) {
  const contenido = (
    <>
      <span
        className={cn(
          "relative flex h-7 w-7 items-center justify-center rounded-full transition-colors",
          destacada ? "bg-primary text-primary-foreground" : activo ? "bg-primary/15 text-marca-lima-oscuro" : "",
        )}
      >
        <Icono className="h-[18px] w-[18px]" />
        {/* Sobre el círculo del icono: en la columna no cabe al lado de la etiqueta (DISENO §11.3) */}
        {contador > 0 && (
          <span aria-hidden="true" className={cn(CLASE_CONTADOR, "absolute -right-2 -top-1")}>
            {textoContador(contador)}
          </span>
        )}
      </span>
      <span className={cn("text-[11px] font-semibold tracking-[0.02em]", activo ? "text-foreground" : "text-muted-foreground")}>{nombre}</span>
    </>
  );
  const clase = "flex flex-col items-center justify-center gap-0.5 py-1.5";
  return a ? (
    <Link to={a} aria-current={activo ? "page" : undefined} aria-label={contador > 0 ? conPorRevisar(nombre, contador) : undefined} className={clase}>
      {contenido}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={clase}>
      {contenido}
    </button>
  );
}

/**
 * Barra de arriba, igual en todas las páginas: logo, los apartados de la app
 * (Mapa, Artículos, Historial, Limpieza para el administrador, Exportar) y el
 * botón de «Nuevo artículo» (menos dentro de Limpieza). En el móvil, los apartados van en una fila de
 * pestañas debajo del logo. El empleado de limpieza solo ve el logo y el menú.
 * `menu`: opciones propias de la página para el menú ☰.
 */
export function BarraSuperior({ menu, className }: { menu?: ReactNode; className?: string }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const idioma = useIdioma();
  const yo = usePerfil();
  const { rol } = yo;
  const [exportando, setExportando] = useState(false);
  const actual = apartadoDe(pathname);
  const nuevo = () => navigate("/articulos/nuevo");
  const almacen = veAlmacen(rol);
  const apartados = apartadosDe(rol, FUNCIONES.limpieza).map((id) => APARTADOS[id]);
  const apretado = apartados.length > 3;
  // «Nuevo artículo» es del almacén: dentro de Limpieza no sale, ni en la barra ni en las pestañas del móvil
  const conNuevo = almacen && actual !== "limpieza";
  const pestanas = pestanasDe(rol, FUNCIONES.limpieza).filter((p) => p !== "nuevo" || conNuevo);
  const exportarEnMenu = exportarEnMenuMovil(rol, FUNCIONES.limpieza);
  // Limpiezas por revisar: solo el administrador con Limpieza encendida (D4: las que puede revisar).
  // Se vuelve a contar en tiempo real cuando cambia la tabla limpiezas (RELEER de src/lib/tiempoReal.ts)
  const porRevisar = usePorRevisar(yo, rol === "admin" && FUNCIONES.limpieza);

  return (
    <>
      <header className={cn("z-30 border-b bg-card/95 shadow-sm backdrop-blur", className)}>
        <div className="flex h-14 items-center gap-3 px-3 sm:h-16 sm:gap-2 sm:px-5 lg:gap-4">
          <Link
            to={inicioDe(rol)}
            aria-label={almacen ? "Verdnatura, mapa de la nave" : tx(idioma, "Verdnatura, Limpieza", "Verdnatura, Cleaning")}
            className="mr-1 shrink-0 sm:mr-3"
          >
            <Logo className="h-5 sm:h-6" />
          </Link>

          {almacen && (
            <nav className="hidden h-full items-stretch sm:flex" aria-label="Apartados">
              {apartados.map((a) => (
                <Enlace key={a.id} a={a.a} icono={a.icono} activo={actual === a.id} apretado={apretado} contador={a.id === "limpieza" ? porRevisar : 0}>
                  {a.nombre}
                </Enlace>
              ))}
              <Enlace icono={FileDown} onClick={() => setExportando(true)} apretado={apretado}>
                Exportar
              </Enlace>
            </nav>
          )}

          <span className="flex-1" />
          {conNuevo && (
            <Button onClick={nuevo} className="hidden h-10 gap-1.5 px-3 sm:inline-flex lg:px-5" title="Nuevo artículo">
              <Plus className="h-4 w-4" />
              <span className="hidden lg:inline">Nuevo artículo</span>
            </Button>
          )}
          <MenuGeneral className="h-11 w-11 shrink-0">
            {menu}
            {exportarEnMenu && (
              <DropdownMenuItem onSelect={() => setExportando(true)} className="gap-2 sm:hidden">
                <FileDown className="h-4 w-4" /> Exportar
              </DropdownMenuItem>
            )}
          </MenuGeneral>
        </div>

        {almacen && (
          <nav className={cn("grid border-t sm:hidden", conNuevo ? "grid-cols-5" : "grid-cols-4")} aria-label="Apartados">
            {pestanas.map((p) =>
              p === "nuevo" ? (
                <Pestana key={p} onClick={nuevo} icono={Plus} nombre="Nuevo" destacada />
              ) : p === "exportar" ? (
                <Pestana key={p} onClick={() => setExportando(true)} icono={FileDown} nombre="Exportar" />
              ) : (
                <Pestana
                  key={p}
                  a={APARTADOS[p].a}
                  icono={APARTADOS[p].icono}
                  nombre={APARTADOS[p].nombre}
                  contador={p === "limpieza" ? porRevisar : 0}
                  activo={actual === p && !(p === "articulos" && pathname === "/articulos/nuevo")}
                />
              ),
            )}
          </nav>
        )}
      </header>
      {/* Exportar lee artículos y mapa: el empleado de limpieza no lo monta */}
      {almacen && <DialogoExportar abierto={exportando} onCerrar={() => setExportando(false)} />}
    </>
  );
}
