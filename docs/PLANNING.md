# Hoja de ruta

## Hecho
- App de stock y almacén: mapa 3D, catálogo, historial, usuarios, informes, copia de seguridad, sección de Informática.
- Kit de agentes instalado (plugin `estudio`, `revisor`, guardia de privacidad).

## Siguiente: apartado «Limpieza de coches eléctricos»
Plan aprobado. Ficha completa, con decisiones, permisos, modelo de datos y criterios de aceptación por fase: [`docs/limpieza/FICHA.md`](limpieza/FICHA.md).

Los martes, el empleado de limpieza limpia los coches eléctricos y lo demuestra con fotos; el jefe (`admin`) aprueba o rechaza con comentario. Misma app y misma base de datos.

| Fase | Qué | Estado |
|---|---|---|
| 1 | Especificación: ficha, hoja de ruta y perfil del estudio | Hecha |
| 2 | Base de datos: rol `limpieza`, tablas, reglas en triggers, RLS, bucket `fotos-limpieza`, semana de los martes | Siguiente |
| 3 | Acceso y navegación: rol en la app, ruta `/limpieza`, el rol `limpieza` solo ve Limpieza | Pendiente |
| 4 | Flujo del empleado en el móvil: Esta semana, ficha del coche, fotos y envío | Pendiente |
| 5 | Revisión del jefe, contador, historial y gestión de coches y puntos | Pendiente |
| 6 | Informe Excel mensual y borrado de fotos a los 90 días | Pendiente |
| 7 | Coches en 3D dentro de Limpieza | Cuando lleguen las fotos |

Datos que se deciden al ver los coches (no bloquean): número y nombres de los coches, puntos de la checklist y qué puntos piden foto. Se cargan desde la pantalla de Gestión.

## Más adelante
- Comprobación de fotos de Limpieza con IA local en el navegador: sin coste y sin enviar fotos a terceros. Propuesta, por confirmar con Alberto: solo avisaría al jefe de una foto dudosa (borrosa, oscura, sin coche) y nunca aprobaría ni rechazaría.
