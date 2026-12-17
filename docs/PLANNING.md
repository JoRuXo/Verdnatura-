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
| 2 | Base de datos: rol `limpieza`, tablas, reglas en triggers, RLS, bucket `fotos-limpieza`, semana de los martes | Hecha (ver abajo) |
| 3 | Acceso y navegación: rol en la app, ruta `/limpieza`, el rol `limpieza` solo ve Limpieza Código hecho y revisado (2026-12-09), con D7 a D10 en toda la app. Apartado apagado (`FUNCIONES.limpieza = false`) hasta la fase 4. Falta recorrerla en el navegador con cuentas de prueba |
| 4 | Flujo del empleado en el móvil: Esta semana, ficha del coche, fotos y envío | Código hecho y revisado (2026-12-09), con accesibilidad auditada. Apartado apagado. Falta el recorrido en el navegador (4.4) con las cuentas de prueba |
| 5 | Revisión del jefe, contador, historial y gestión de coches y puntos | Código hecho y revisado (2026-12-14), con reasignar (M5). Apartado apagado. Falta el recorrido en el navegador (5.5) con las cuentas de prueba |
| 6 | Informe Excel mensual y borrado de fotos a los 90 días | Código hecho y revisado (2026-12-15). Migración `20261215000000` (fotos de limpiezas sin enviar) ensayada y aplicada en Supabase el 2026-12-15. **Limpieza encendida y publicada el 2026-12-15**, con los 5 vehículos y sus puntos cargados |
| 7 | Coches en 3D dentro de Limpieza | Cuando lleguen las fotos |

Datos que se deciden al ver los coches (no bloquean): número y nombres de los coches, puntos de la checklist y qué puntos piden foto. Se cargan desde la pantalla de Gestión.

### Ronda 2: un chat por fase (decidido por Alberto, 2026-12-16)
Las mejoras 6 a 12 y lo que ha añadido Alberto, en fases pequeñas. Cada fase se hace, se publica y se cierra en su propio chat; el siguiente empieza leyendo esta sección.

| Fase | Qué | Depende de | Estado |
|---|---|---|---|
| R1 | Segundo tractor verde y notas de los coches solo para el jefe (mejora 6) | Nada. Va antes de crear la cuenta real del rol «Limpieza» | Hecha y publicada el 2026-12-16 (commit `b96e317`) |
| R2 | Cuenta del creador: protegida y con todos los permisos | Nada | Hecha y publicada el 2026-12-16 |
| R3 | Orden en una sola operación y tiempo real de coches y puntos (mejoras 8 y 7) | R1: el tiempo real envía la fila entera del coche, notas incluidas | Hecho el 2026-12-17: migración aplicada y app publicada |
| R4 | Móvil: lo que falle en la prueba real, `viewport-fit=cover`, «No hay conexión» en la revisión (12) y fotos en cola (11) | Que Alberto pruebe la app en un móvil | Hecho el 2026-12-18: migración aplicada y app publicada. Falta lo que salga de la prueba en el móvil |
| R5 | Abrir la app sin nada de red (service worker) | R4 | Por empezar |
| R6 | Vehículos en 3D (mejora 9; es la fase 7 de la ficha) | Fotos de la carretilla | Por empezar |
| R7 | Aviso de fotos dudosas con IA local (mejora 10) | Fotos reales, y que Alberto confirme que la quiere | Por empezar |

**Decisiones (2026-12-16)**
- Hay dos tractores verdes iguales: «Tractor verde 1» (el que ya estaba) y «Tractor verde 2», con el mismo dibujo y los mismos puntos.
- Elegir qué puntos piden foto ya existe: Limpieza > Gestión > Puntos de limpieza > «Pide foto». En un punto común, el cambio afecta a todos los vehículos.
- R2, cuenta del creador: una sola cuenta con la marca `propietario` en `perfiles`, puesta desde Supabase (ni el correo ni el id van al repo). Ningún administrador puede quitarle el acceso, cambiarle el rol, borrarla ni ponerle otra contraseña (trigger en `perfiles` y función `usuarios`, que hay que desplegar). Puede aprobar y rechazar sus propias limpiezas: cambian `limpieza_reglas()`, la restricción `limpiezas_nadie_se_revisa`, `esPropia` y `estadoRevision` en `modelo.ts` y el contador. El historial enseña que la limpió y la revisó la misma persona. Los demás administradores siguen sin poder aprobar las suyas, y para todos siguen las reglas que protegen los datos (una aprobada no cambia; no se envía nada incompleto).
- R1, hecho el 2026-12-16: migración `20261218000000_limpieza_notas_jefe.sql` ensayada y aplicada en Supabase (versión `20261216172440`); `get_advisors`, sin avisos nuevos. Cargado el segundo tractor: 6 vehículos y 25 puntos, 45 comprobaciones y 15 fotos cada martes. Con el tractor recién cargado, su limpieza del 15 de diciembre sale «Retrasada» hasta enviarla. Sin probar con una sesión real.
- R2, hecho el 2026-12-16: migración `20261219000000_propietario.sql` ensayada y aplicada en Supabase (versión `20261216190740`), función `usuarios` desplegada (versión 3) y la cuenta marcada; `get_advisors` (seguridad), sin avisos nuevos. 499 pruebas, 139 comprobaciones SQL y recorrido en móvil con datos inventados. La marca solo se pone o se quita desde SQL (instrucciones en la cabecera de la migración). Quien rechazó una limpieza sigue sin poder quedársela al reasignar, tampoco el creador. Límite: quien tenga acceso al panel de Supabase o la clave de servicio puede saltarse la protección. Sin probar con sesión real: que otro administrador no pueda cambiarle la contraseña ni quitarle el acceso.
- R3, hecho el 2026-12-17: migración `20261220000000_limpieza_orden_y_tiempo_real.sql` ensayada y aplicada en Supabase (versión `20261217225051`) antes de publicar la app; `get_advisors` (seguridad), sin avisos nuevos. `guardar_orden()` guarda la lista entera de una vez; `editar_coche()` guarda solo los campos cambiados, así que ya no se pisa lo que otro administrador cambie con la ficha abierta (si los dos cambian el mismo campo, gana el último); `coches` y `limpieza_puntos` entran en tiempo real y `coches_notas` no, a propósito. Un aviso de otro móvil no borra lo que se está escribiendo. 515 pruebas, 113 comprobaciones SQL nuevas en una copia local y recorrido en móvil con datos inventados. Ensayo en Supabase como administrador real: ordenar y editar solo el alias funcionan, sin sesión se niega y un campo no permitido da 22023. Sin probar: dos sesiones reales a la vez y los avisos en cada rol. Sin cubrir: si otro administrador da de baja justo la fila que tiene el foco del teclado, ese foco se pierde. Ojo: cualquier columna que se añada a `coches` o `limpieza_puntos` le llegará también al empleado.
- R4, hecho el 2026-12-18: migración `20261221000000_limpieza_foto_mas_nueva.sql` ensayada y aplicada en Supabase (versión `20261217232940`) antes de publicar la app, que manda `foto_en` en cada foto; `get_advisors` (seguridad), sin avisos nuevos. Cada foto guarda la hora en que se hizo; una foto en cola que llega tarde no pisa otra más nueva ni vuelve a marcar un punto desmarcado después, y el móvil avisa «ya había una más nueva». Una foto en el futuro (reloj adelantado) se guarda con la hora de llegada. Límite: un móvil con el reloj mal puede ganar o perder sin deberlo. En la revisión del jefe y en «Por revisar», sin red, sale «No hay conexión» y carga sola al volver. `viewport-fit=cover` y zonas seguras en toda la app (márgenes laterales en `#root`, diálogos, menús laterales, avisos, mapa y pantallas de Limpieza). 526 pruebas, 76 comprobaciones SQL nuevas en una copia local y recorrido en el navegador con datos inventados. Sin probar: un iPhone de verdad (muesca y barra de inicio, en vertical y en horizontal) y dos móviles con la misma foto. Pendiente de Alberto: lo que salga de su prueba en el móvil, que es parte de esta fase.

### Estado a 2026-12-15: Limpieza publicada
**Hecho.** Fases 1 a 6 cerradas con `revisor`. Limpieza está encendida (`FUNCIONES.limpieza = true`) y publicada en Vercel (commit `2706ad1`). En Supabase están aplicadas las tres migraciones de Limpieza y cargados los 5 vehículos con sus puntos: 38 comprobaciones y 13 fotos cada martes (lista en `privado/lista-coches.md`). Verificado con 379 pruebas y un recorrido de 11 pasos con los cuatro roles en una copia local con las migraciones reales. **No** se ha probado aún con una sesión real ni con la cámara de un móvil.

**Lo que falta, en orden (lo hace Alberto):**
1. Crear la cuenta real del empleado (Usuarios, «Nuevo usuario», rol «Limpieza»). Hasta entonces, un administrador puede limpiar y otro distinto aprobarlo.
2. Cerrar y volver a abrir la app en los móviles donde esté instalada.
3. Primera limpieza real con fotos y su aprobación (la cámara del móvil no se ha probado de verdad).
4. Dar de baja las tres cuentas de prueba (lista en `privado/cuentas-prueba.md`), empezando por la de administrador.
5. Confirmar los nombres de los vehículos, si la caja de uno de ellos se queda encima (cuál, en `privado/lista-coches.md`) y hacer 6 u 8 fotos de la carretilla (a `privado/fotos-coches/`).
6. Decidir si `kit-agentes-claude/` va a `.gitignore` o a `privado/` (hoy no está ignorada: nunca `git add -A`).

Nota: una limpieza pendiente cuyo martes ya pasó sale «Retrasada» y solo desaparece enviándola o dando de baja el coche (no existe «no procede», por decisión de Alberto).

**Mejoras 1 a 5: hechas y publicadas el 2026-12-15 (commits `3162d34` y `942aeaf`).**
- 1. Con la página ya cargada pero sin cobertura para comprobar el usuario: «No hay conexión» con «Volver a probar», sin recargar la página; al volver la red entra solo. También con la sesión caducada (antes salía el formulario de entrada) y con mala cobertura (avisa a los 10 segundos). «Salir» sin red ahora sí cierra la sesión en ese móvil. Límite: si no hay nada de red al abrir en frío, sale el error del navegador, porque la app no guarda una copia para funcionar sin conexión (sería un service worker, mejora aparte). `src/auth/sesion.tsx`, `src/auth/PantallaEntrada.tsx`.
- 2. Del bucket `fotos-limpieza` solo se borran fotos caducadas: migración `20261216000000_limpieza_borrado_fotos.sql` y sus pruebas. Ensayada y aplicada en Supabase el 2026-12-15 (versión `20261215163200`, «limpieza_borrado_fotos»); `get_advisors`, solo el aviso previsto. Desde entonces, una foto subida por error solo se quita antes de los 90 días desde el panel de Supabase.
- 3. «Deshacer» una aprobación vuelve al coche deshecho, desde cualquier pantalla.
- 4. Dentro de `/limpieza` no sale «Nuevo artículo» en la barra ni «Nuevo» en las pestañas del móvil (quedan 4).
- 5. Interruptores «Pide foto» con 44 px de objetivo táctil; se ven igual.

**Limpieza fácil, en español e inglés (decisión de Alberto, 2026-12-15). Código hecho y revisado; publicado en Vercel el 2026-12-15 (commit `aa4d327`).**
- Un dibujo de cada vehículo en la lista, un paso por pantalla con la zona señalada, ayuda corta, «Escuchar», «¿Se ve bien?» tras cada foto, repaso y «¡Listo!». Maqueta aprobada: `docs/limpieza/maqueta-facil.html`. Dibujos: `src/limpieza/ilustraciones/`.
- Idioma en la entrada, en Esta semana y en el menú; se guarda en cada dispositivo (`src/lib/idioma.ts`). El almacén, Revisar, Gestión y el Excel siguen solo en español. Los comentarios del jefe no se traducen.
- En Gestión: nombre en inglés, dibujo del coche y zona del punto.
- Migración `20261217000000_limpieza_dibujos_e_idioma.sql` ensayada y aplicada en Supabase el 2026-12-15 (versión `20261215213726`), y cargados los dibujos, zonas y nombres de los 5 vehículos y sus 22 puntos. `get_advisors`, sin avisos nuevos.
- Falta probarlo en un móvil de verdad (cámara, voz y letra grande) y que alguien que hable inglés lea los textos. El dibujo de la carretilla sale del fondo de otras fotos: repasarlo cuando haya fotos propias.

**Mejoras propuestas que quedan, por importancia:**
| # | Mejora | Por qué | Esfuerzo |
|---|---|---|---|
| 9 | Fase 7: vehículos en 3D dentro de Limpieza | Plan original; faltan fotos de la carretilla | Alto |
| 10 | Comprobación de fotos con IA local (ver «Más adelante») | Ayuda al jefe | Alto |
| 11 | Al volver la red, una foto en cola no debe pisar otra más nueva hecha desde otro móvil | Con una sola persona es raro | Medio |
| 12 | En la revisión del jefe, sin red y sin datos, decir «No hay conexión» en lugar de «no existe» | Ya está hecho en la ficha del empleado | Bajo |

Siguen vigentes las mejoras de toda la app del apartado C de abajo.

### Estado de la fase 2 (2026-12-09)
- Hecho: migración `20261208000000_limpieza.sql`, pruebas `supabase/pruebas/limpieza_rls.sql`, función `usuarios` (rol `limpieza`, rol desconocido rechazado) y tipos. Auditoría de seguridad pasada y corregida (sin hallazgos críticos ni altos).
- Hecho también: diseño de las fases 3 a 5 (`docs/limpieza/DISENO.md`, alineado con el estilo de la app) y textos (`docs/limpieza/TEXTOS.md`, con los códigos de error de la base de datos).
- Ensayo completo en Supabase (migración y pruebas en una transacción que se deshace): todas las reglas pasan. El único fallo era de la propia prueba (T9 cambiaba `limpieza_eventos.id`, que es `GENERATED ALWAYS`) y ya está corregido.
- Aplicada en Supabase el 2026-12-09 (en el registro, versión `20261209112323`, «limpieza»). Comprobado en la base real: las 5 tablas tienen RLS, el cron `preparar-semana-limpieza` existe, el bucket `fotos-limpieza` es privado, `limpiezas` y `limpieza_resultados` están en tiempo real, `anon` no lee nada y `authenticated` no puede ejecutar `preparar_semana_interna()`. Nadie tiene todavía el rol `limpieza`.
- Función `usuarios` desplegada (versión 2, «Verify JWT» apagado como antes).
- `get_advisors`, sin nada nuevo que corregir: los avisos de Limpieza son los previstos en la cabecera de la migración (funciones SECURITY DEFINER para `authenticated`, índices aún sin uso). Nuevo y aceptado: dos políticas SELECT en `perfiles` («Ver perfiles» y «Ver mi perfil»), con un coste mínimo. Ya estaban: `search_path` sin fijar en 4 funciones antiguas, funciones antiguas ejecutables por `anon` y la protección de contraseñas filtradas apagada (va en el apartado C).
- Revisor de cierre: apto con cambios, todos aplicados.

### Lo que falta, en orden

**A. Decisiones de Alberto: tomadas el 2026-12-09, todas según la recomendación**

D7 a D10 se hacen en toda la app, en un cambio aparte. M5 y M6 van en una migración nueva, con su ensayo antes de aplicarla: **hechas y aplicada en Supabase el 2026-12-09 (versión `20261209145810`, «limpieza_reasignar_y_fotos») tras dos ensayos que pasaron completos (pruebas de M5 y M6, y otra vez las de la fase 2)** (`supabase/migrations/20261210000000_limpieza_reasignar_y_fotos.sql`, pruebas `supabase/pruebas/limpieza_m5_m6.sql`; criterios en FICHA §9, «Cambios M5 y M6»).

| # | Decisión | Decidido | Dónde |
|---|---|---|---|
| D1 | En el móvil del administrador, Limpieza ocupa el hueco de Exportar, que pasa al menú ☰ | Sí | DISENO §10 |
| D2 | El empleado conserva «Cambiar mi contraseña» en el menú | Sí | DISENO §10 |
| D3 | Aprobar con «Deshacer» durante 5 segundos (en vez de un diálogo) | Sí | DISENO §10 |
| D4 | El contador solo cuenta las limpiezas que ese jefe puede revisar (no las suyas) | Sí | DISENO §10 |
| D5 | «Marcar como limpio» envía sin diálogo de confirmación | Sí | DISENO §10 |
| D6 | Los coches dados de baja dejan de salir en Esta semana y en el contador | Sí | DISENO §10 |
| D7 | Texto oscuro sobre los botones lima (el blanco no se lee bien: 2,06:1), **en toda la app** | Sí | DISENO §11.9 |
| D8 | Gris del texto secundario un poco más oscuro, **en toda la app** | Sí | DISENO §11.9 |
| D9 | Anillo de foco en lima oscuro, **en toda la app** | Sí | DISENO §11.9 |
| M5 | Si se da de baja la cuenta del autor de una limpieza rechazada, nadie puede reenviarla | Que un administrador pueda reasignarla (migración nueva). Hecho con `reasignar_limpieza()` y aplicado. Falta la pantalla (fase 5) | FICHA §5, §6 y §9, auditoría |
| D10 | Botones de 44 px (`size="lg"`) en Limpieza para usarlos con el dedo en el móvil; el resto de la app usa 40 px | 44 px en toda la app, en un cambio aparte, para no separar estilos | DISENO §11 |
| M6 | Una limpieza rechazada hace más de 90 días pierde también las fotos nuevas que se suban al corregirla | Contar los 90 días desde la última revisión (migración nueva), y nunca borrar una foto antes de 90 días desde que se subió. Hecho y aplicado | Revisión de la fase 2, FICHA §6 y §9 |
| P1 | La IA, cuando llegue, solo avisa y nunca aprueba | Sí | FICHA §3 |
| P2 | «Aprobada» es definitiva | Sí (la base de datos ya lo aplica) | FICHA §3 |

**B. Fases**

| Paso | Qué | Depende de | Quién |
|---|---|---|---|
| 3 | Rol `limpieza` en la app (`Rol`, `aPerfil`, `ROLES`, selector de Usuarios), ruta perezosa `/limpieza`, el rol `limpieza` solo ve Limpieza, entrada en la barra | D1, D2 | `limpieza` + `ingeniero-frontend` |
| 3 bis | Crear las dos cuentas reales (empleado y jefe) | Fase 3 publicada y permiso de Alberto | Alberto |
| 4 | Esta semana, ficha del coche, fotos con la cámara y envío; prueba en el navegador a 375 px y en escritorio | Fase 3, D5, D6 y cuentas de prueba (las pide el director a Alberto) | `limpieza` |
| 5 | Revisión del jefe, contador, historial y gestión de coches y puntos | Fase 4, D3, D4 | `limpieza` |
| Datos | Dar de alta los coches y la checklist desde Gestión | Fase 5 y las fotos de los coches | Alberto |
| 6 | Informe Excel mensual y borrado de fotos a los 90 días | Fase 5 | `limpieza` + `ingeniero-qa` |
| 7 | Cochecitos en 3D dentro de Limpieza | Fotos de los coches | `limpieza` + `director-arte` |
| Publicar | Push a GitHub (despliega en Vercel) al cerrar cada fase | Confirmación de Alberto | Director |

**C. Mejoras de toda la app que salieron al diseñar Limpieza (cambios aparte)**
- La X de cerrar de los diálogos mide 16 px y su texto oculto dice «Close»: a 44 px y «Cerrar» (`ui/dialog.tsx`, `ui/sheet.tsx`).
- Nave, Artículos y Exportar muestran el error técnico tal cual: traducirlo como hará Limpieza.
- Contrastes D7 a D9 y la pastilla «Sin stock» / «Tú» (4,07:1), si Alberto los aprueba.
- Avisos de Supabase anteriores a Limpieza: fijar `search_path` en `nombre_zona`, `ajustar_existencia`, `queda_un_admin` y `latido`; quitar `EXECUTE` a `anon` en `autor_peticion`, `es_admin`, `es_usuario` y las tres `historial_*`. Hay que hacerlo en una migración nueva y comprobar que no se rompe nada.
- Activar la protección de contraseñas filtradas en Supabase Auth. Es un ajuste de seguridad, así que lo decide y lo activa Alberto en el panel.

**D. Deuda menor de la base de datos (para la próxima migración de Limpieza)**
- ~~`semana_de()` no quita `EXECUTE` a `anon`~~: hecho y aplicado en la migración de M5 y M6.
- Con el rol `limpieza`, cualquier cambio en `perfiles` responde «Tiene que quedar al menos un administrador» (lo bloquea, pero el mensaje confunde).
- Los resultados no guardan quién marcó cada punto.

## Más adelante
- Comprobación de fotos de Limpieza con IA local en el navegador: sin coste y sin enviar fotos a terceros. Propuesta, por confirmar con Alberto: solo avisaría al jefe de una foto dudosa (borrosa, oscura, sin coche) y nunca aprobaría ni rechazaría.
