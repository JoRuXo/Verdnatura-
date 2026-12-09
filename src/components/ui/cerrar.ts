/**
 * X de cerrar de `Dialog` y `Sheet`: la forma de los botones de icono de la app
 * (redonda, fondo `accent` al pasar el ratón) con un objetivo de 44 px (D10).
 * Las cabeceras dejan sitio con `pr-10` (`px-10` en el móvil, donde el título va centrado).
 */
export const cerrarClase =
  "absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground ring-offset-background transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none";
