// Qué ve cada rol en la app. Es solo la interfaz: los permisos reales están en
// la base de datos (es_usuario() para el almacén, en_limpieza() para Limpieza).
// Va fuera de src/limpieza/ para que el código de Limpieza no entre en el trozo
// inicial del almacén.

export type Rol = "admin" | "equipo" | "limpieza";

/**
 * El rol tal como lo guarda `perfiles.rol`. Cualquier valor desconocido se trata
 * como «equipo», como hasta ahora (la base de datos solo admite los tres).
 * Ojo: «limpieza» se conserva tal cual; si se perdiera, al editar el nombre de
 * un empleado de limpieza se le guardaría «equipo» y vería el almacén.
 */
export const aRol = (valor: string): Rol => (valor === "admin" ? "admin" : valor === "limpieza" ? "limpieza" : "equipo");

/** Stock, mapa, artículos e historial del almacén: todos menos el empleado de limpieza. */
export const veAlmacen = (rol: Rol) => rol !== "limpieza";

/** El apartado Limpieza, si está encendido: el jefe (admin) y el empleado de limpieza. Nunca «equipo». */
export const veLimpieza = (rol: Rol, encendida: boolean) => encendida && (rol === "admin" || rol === "limpieza");

/** Página de inicio de cada rol (logo y redirecciones). */
export const inicioDe = (rol: Rol) => (rol === "limpieza" ? "/limpieza" : "/");

export type IdApartado = "mapa" | "articulos" | "historial" | "limpieza";

/** Enlaces de la barra en el ordenador, en orden. Exportar va aparte (es una acción, no un lugar). */
export function apartadosDe(rol: Rol, limpiezaEncendida: boolean): IdApartado[] {
  if (!veAlmacen(rol)) return [];
  const almacen: IdApartado[] = ["mapa", "articulos", "historial"];
  return veLimpieza(rol, limpiezaEncendida) ? [...almacen, "limpieza"] : almacen;
}

export type IdPestana = "mapa" | "articulos" | "nuevo" | "historial" | "limpieza" | "exportar";

/**
 * Rejilla de 5 pestañas del móvil. Decisión D1 de Alberto (2026-12-09): para el
 * administrador, Limpieza ocupa el hueco de Exportar, que pasa al menú ☰. El rol
 * «equipo» no cambia. El empleado de limpieza no tiene rejilla.
 */
export function pestanasDe(rol: Rol, limpiezaEncendida: boolean): IdPestana[] {
  if (!veAlmacen(rol)) return [];
  return ["mapa", "articulos", "nuevo", "historial", veLimpieza(rol, limpiezaEncendida) ? "limpieza" : "exportar"];
}

/** Exportar va en el menú ☰ del móvil cuando su pestaña la ocupa Limpieza (D1). */
export const exportarEnMenuMovil = (rol: Rol, limpiezaEncendida: boolean) =>
  !pestanasDe(rol, limpiezaEncendida).includes("exportar") && veAlmacen(rol);

/** Apartado de la barra que corresponde a una ruta (ninguno en Usuarios o QR). */
export const apartadoDe = (ruta: string): IdApartado | null =>
  ruta.startsWith("/articulos")
    ? "articulos"
    : ruta.startsWith("/historial")
      ? "historial"
      : ruta === "/limpieza" || ruta.startsWith("/limpieza/")
        ? "limpieza"
        : ruta === "/" || ruta.startsWith("/zona")
          ? "mapa"
          : null;
