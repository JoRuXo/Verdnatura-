# Ficha del área: Limpieza de coches eléctricos

Fuente de verdad del apartado «Limpieza». Plan aprobado por Alberto el 2026-12-08. Cualquier cambio de alcance se apunta aquí antes de tocar código.

## 1. Objetivo
Los martes, el empleado de limpieza limpia los coches eléctricos de la empresa y lo demuestra con fotos desde el móvil. El jefe revisa las fotos y aprueba o rechaza. Todo va dentro de la app actual y en la misma base de datos Supabase, sin avisos externos y sin coste añadido.

**Para quién:** el empleado de limpieza (usa el móvil, solo ve Limpieza) y el jefe (rol `admin`, revisa desde el ordenador o el móvil).

**Cómo se sabe que funciona:** cada martes hay una fila por coche activo; ninguna limpieza llega a «enviada» sin todos los puntos y fotos; el jefe puede sacar el informe mensual en Excel sin pedir nada a nadie.

## 2. Decisiones de Alberto (cerradas)
- Empleado: una sola persona, con un rol nuevo `limpieza`. Solo ve la sección Limpieza.
- Jefe: cuenta con rol `admin`. Nunca aprueba una limpieza que haya hecho él, salvo la cuenta del creador (más abajo).
- Calendario: siempre los martes. No existe el estado «no procede».
- Rechazo: la limpieza vuelve a estar pendiente de rehacer, con un comentario obligatorio.
- Avisos: ninguno externo. Solo un contador dentro de la app.
- Informe Excel mensual. Las fotos se borran a los 90 días.
- IA: más adelante (ver `docs/PLANNING.md`). De momento, solo revisión humana.
- 3D: los coches se modelan solo dentro de Limpieza, a partir de las fotos que trae Alberto.
- Coches, checklist y fotos por punto se deciden al ver los coches: son **datos editables**, no código.
- Ninguna cuenta (real ni de prueba) se crea sin permiso de Alberto.
- Modo fácil y dos idiomas (2026-12-15): la pantalla del empleado está pensada para usarse sin experiencia previa, en español o en inglés, y lee el paso en voz alta. Un punto por pantalla, con el dibujo del coche y un solo botón grande. Manda la maqueta `docs/limpieza/maqueta-facil.html`. Lo que es solo del jefe (Revisar, Gestión, informe) sigue en español.
- Notas del coche (2026-12-16): solo las lee y las cambia el jefe, también en la base de datos.
- Cuenta del creador (2026-12-16, fase R2 de `docs/PLANNING.md`; aplicada): una sola cuenta protegida (`propietario` en `perfiles`), siempre `admin`, que además aprueba y rechaza sus propias limpiezas. El historial dice cuándo la limpió y la revisó la misma persona. Los demás administradores siguen sin poder revisar las suyas.

## 3. Fuera de alcance (esta versión)
- Avisos por correo, push o mensajería: solo contador en la app.
- Aprobación automática o con IA. *Decidido por Alberto (2026-12-09):* la IA, cuando llegue, solo avisará de foto dudosa y nunca aprobará.
- Otros días distintos del martes, turnos o varios empleados con reparto de coches.
- Deshacer una aprobación. *Decidido por Alberto (2026-12-09):* «aprobada» es definitiva.
- Fotos en el informe Excel: el informe lleva datos, no imágenes.
- El rol `equipo` no participa en Limpieza.

## 4. Glosario
| Término | Qué significa |
|---|---|
| Coche | Cada coche eléctrico que se limpia. Tabla `coches`. Se da de alta, se edita y se da de baja (no se borra). |
| Punto de limpieza | Un elemento de la checklist («asientos», «cristales»...). Tabla `limpieza_puntos`. Puede ser común a todos los coches (`coche_id` vacío) o propio de uno. Si `pide_foto`, exige foto. |
| Semana | El martes de la semana (lunes a domingo) en hora de Ámsterdam. Es la clave de cada limpieza: un coche, una semana. |
| Limpieza | La tarea de un coche en una semana. Tabla `limpiezas`. |
| Resultado | Lo hecho en un punto de una limpieza: marcado y, si hace falta, su foto. Tabla `limpieza_resultados`. |
| Estado `pendiente` | Creada y sin enviar. |
| Estado `enviada` | El empleado la marcó como limpia con todo completo. Espera revisión. |
| Estado `aprobada` | El jefe la dio por buena. Definitiva (decidido por Alberto el 2026-12-09). |
| Estado `rechazada` | El jefe la devolvió con comentario. Se puede corregir y volver a enviar. |
| «Retrasada» | No es un estado guardado: es una marca visual. Una limpieza `pendiente` o `rechazada` cuya semana ya ha pasado (hoy, en hora de Ámsterdam, es posterior a su martes). |

## 5. Roles y permisos
Los permisos reales están en la base de datos (RLS y triggers). La interfaz solo los refleja.

| Acción | `admin` (jefe) | `limpieza` (empleado) | `equipo` |
|---|---|---|---|
| Ver stock, mapa, artículos, historial del almacén | Sí | No | Sí |
| Ver la sección Limpieza | Sí | Sí (es lo único que ve) | No |
| Ver coches (sin sus notas), puntos y limpiezas | Sí | Sí | No |
| Ver y cambiar las notas de los coches (`coches_notas`), desde la migración `20261218000000` | Sí | No | No |
| Ver el historial de Limpieza (`limpieza_eventos`) | Sí | Sí | No |
| Dar de alta, editar y dar de baja coches y puntos (el alta de un coche, con `guardar_coche()`; su edición, con `editar_coche()`, y el orden, con `guardar_orden()`, desde la migración `20261220000000`) | Sí | No | No |
| Crear o borrar limpiezas | No (solo `preparar_semana()`) | No (solo `preparar_semana()`) | No |
| Marcar puntos y subir fotos | Sí, solo en las suyas y mientras esté pendiente o rechazada | Sí, solo en las suyas y mientras esté pendiente o rechazada | No |
| Cambiar resultados o fotos de una limpieza enviada o aprobada | No | No | No |
| Enviar («Marcar como limpio») | Sí, solo en las suyas y con todo completo | Sí, solo en las suyas y con todo completo | No |
| Aprobar o rechazar | Sí, salvo las que limpió él. La cuenta del creador, también las suyas | No | No |
| Reasignar una limpieza `rechazada` cuyo autor ya no tiene acceso (baja o cambio de rol), con `reasignar_limpieza()` | Sí, a una persona activa con rol `limpieza` o `admin` que no sea quien la rechazó | No | No |
| Borrar fotos caducadas (bucket y `vaciar_fotos()`). Las vigentes no las borra nadie desde la app: lo impide la política del bucket desde la migración `20261216000000` | Sí | No | No |
| Informe Excel de Limpieza | Sí | No | No |
| Gestionar usuarios y asignar el rol `limpieza` | Sí (tras publicar la fase 3) | No | No |

«Suya» significa `limpiado_por` vacío o igual a quien hace la petición (`limpiado_por IS NULL OR limpiado_por = auth.uid()`).

Si hay un solo `admin` y es él quien limpia, su limpieza se queda en `enviada` hasta que otro `admin` la revise. Es lo esperado: nadie se aprueba a sí mismo. La única excepción es la cuenta del creador (`propietario`), que sí revisa las suyas.

## 6. Modelo de datos (resumen)
Detalle en la migración de la fase 2. Una sola migración nueva; las aplicadas no se tocan.

- **Roles:** `perfiles.rol` admite `limpieza`. `es_usuario()` pasa a ser «activo y rol `admin` o `equipo`» (así `limpieza` queda fuera del almacén sin tocar políticas). Nueva `en_limpieza()`: activo y rol `admin` o `limpieza`. Nueva política «Ver mi perfil» (`id = auth.uid()`).
- **`coches`:** id, nombre, `nombre_en` (nombre en inglés; vacío = sale el español), `ilustracion` (qué dibujo le toca; null = ninguno), alias, orden, activo. Sin notas: están en `coches_notas`.
- **`coches_notas`:** coche_id (clave, una fila por coche), notas (hasta 1000 caracteres). Solo la lee y la escribe `es_admin()`; sin política de borrado. Un coche sin fila es un coche sin notas. No está en tiempo real, a propósito: `editar_coche()` toca siempre la fila de `coches`, y con eso llega el aviso. Si la app no puede leerla, Gestión no carga: nunca enseña notas vacías por un error.
- **`guardar_coche(p_id, p_nombre, p_nombre_en, p_ilustracion, p_alias, p_notas, p_orden)`:** `SECURITY INVOKER`, solo para `admin`. Crea (`p_id` null) o edita un coche y sus notas en una sola operación: o se guarda todo o nada. Devuelve solo el id. Al editar no toca `orden` ni `activo`. `p_notas` null = no tocar las notas; `''` = vaciarlas. Desde la R3, la app solo la usa para el alta. Errores: `sin_permiso` si no es `admin` o el coche no existe, y los de las restricciones (23514, 23502).
- **`editar_coche(p_id, p_cambios)`** (R3, migración `20261220000000`, aplicada el 2026-12-17): solo para `admin`. Guarda solo los campos que vienen en `p_cambios` (`nombre`, `nombre_en`, `ilustracion`, `alias`, `notas`; `ilustracion` null = sin dibujo, `notas` `''` = vaciarlas), todo o nada. La app manda solo lo que ha cambiado respecto al coche que se abrió: si dos administradores cambian campos distintos, se quedan los dos; si cambian el mismo, gana el último. Error: `sin_permiso`.
- **`guardar_orden(p_tabla, p_ids)`** (R3, la misma migración): solo para `admin`. `p_tabla` es `coches` o `limpieza_puntos`, y `p_ids`, la lista entera ya colocada. Reparte en el servidor los valores de `orden` que ya tenían esas filas, con la misma regla que `cambiosDeOrden()`. Todo o nada. Error: `sin_permiso`, también si falta alguna fila.
- `coches_notas`, `guardar_coche()` y `coches` sin notas llegaron con `20261218000000_limpieza_notas_jefe.sql`, aplicada el 2026-12-16 (versión remota `20261216172440`). Una app abierta desde antes y sin recargar no puede crear ni editar coches.
- **`limpieza_puntos`:** id, coche_id (vacío = común), nombre, `nombre_en`, `zona` (parte del dibujo que se señala; null = ninguna), pide_foto, orden, activo.
- Las claves de `ilustracion` y `zona` son las de `src/limpieza/ilustraciones/catalogo.ts` y las limita un `CHECK`: añadir una pide también una migración. Estos cuatro campos llegan con `20261217000000_limpieza_dibujos_e_idioma.sql`, que se aplica **antes** de publicar la app que los pide.
- **`limpiezas`:** id, coche_id, semana (`date`, siempre martes), estado, limpiado_por, limpiado_en, revisado_por, revisado_en, comentario. Único por (coche_id, semana). Ningún rol inserta ni borra desde la app: solo `preparar_semana()`. `limpiado_por`, `limpiado_en`, `revisado_por` y `revisado_en` los pone la base de datos.
- **`limpieza_resultados`:** limpieza_id, punto_id, hecho, ruta_foto. Clave (limpieza_id, punto_id). La base de datos rechaza cualquier cambio (alta, edición o borrado, de cualquier rol, `admin` incluido) si la limpieza está `enviada` o `aprobada`.
- **Reglas en un trigger `BEFORE UPDATE` de `limpiezas`:** envío solo desde pendiente o rechazada, solo en las suyas y con todo completo; revisión solo desde enviada, nunca por quien limpió (salvo la cuenta del creador); rechazo con comentario.
- **`preparar_semana()`:** `SECURITY DEFINER`, comprueba `en_limpieza()` dentro y no tiene `EXECUTE` para `anon`. Llama a `preparar_semana_interna()`, que crea las filas del martes de la semana para los coches activos, sin duplicar, y que ningún rol de la app puede ejecutar. pg_cron llama a la interna los martes; la app llama a `preparar_semana()` de respaldo al abrir la sección.
- **Bucket privado `fotos-limpieza`:** 10 MB, jpeg y webp. Fotos con enlace firmado, como `fotos-articulos`. Sin política de `UPDATE`: una foto no se sobrescribe, se sube otra.
- **`fotos_caducadas()`** (desde la migración `20261215000000`, también las de pendientes cuyo martes fue hace más de 90 días y los objetos que no son de ninguna limpieza)**:** rutas de fotos de limpiezas `aprobada` o `rechazada` cuya última revisión (`revisado_en`) tiene más de 90 días, y solo fotos subidas hace más de 90 días (`storage.objects.created_at`): una foto nunca se borra antes de 90 días desde que se subió. Las `enviada` sin revisar se conservan. Solo para `admin`. (Hasta M6 contaba desde `limpiado_en`.)
- **`vaciar_fotos(rutas)`:** `SECURITY DEFINER`, solo para `admin`. Vacía `ruta_foto` de esas rutas después de que la app las borre del bucket, con las mismas condiciones que `fotos_caducadas()`. Es la única vía para tocar resultados de una limpieza cerrada.
- **`reasignar_limpieza(limpieza, persona)`** (M5): `SECURITY DEFINER`, solo para `admin`. Pasa una limpieza `rechazada` a otra persona cuando quien la hizo ya no está activo o ya no tiene rol `admin` ni `limpieza`. Solo cambia `limpiado_por` y deja el evento `reasignada`.
- **Historial: tabla propia `limpieza_eventos`:** id, limpieza_id, coche_nombre, semana, accion (`enviada`, `aprobada`, `rechazada` y, desde M5, `reasignada`), autor (con `autor_peticion()`), comentario, fecha. La escribe solo un trigger `SECURITY DEFINER`; se lee con `en_limpieza()`. La tabla `historial` y su política no se tocan, así el rol `equipo` no ve nada de Limpieza. El nombre de quien limpió y de quien revisó sale de `limpieza_eventos.autor`, y así el empleado también lo ve.
- **Tiempo real:** `limpiezas` y `limpieza_resultados`; con la migración `20261220000000`, también `coches` y `limpieza_puntos`. `coches_notas`, no.
- **Copia nocturna:** `hacer_copia()` conserva sus claves actuales y añade `coches`, `limpieza_puntos`, `limpiezas`, `limpieza_resultados` y `limpieza_eventos` (sin las fotos). Desde `20261218000000`, también `coches_notas`.

## 7. Flujo
1. Martes (o al abrir la sección): `preparar_semana()` crea una limpieza `pendiente` por coche activo.
2. El empleado entra con su cuenta y cae directamente en Limpieza > «Esta semana».
3. Abre un coche y hace los puntos de uno en uno: «Hecho» o «Hacer foto». Las fotos se comprimen en el móvil y suben mientras sigue.
4. Al final, el repaso. Con todo completo, «He terminado» (antes «Marcar como limpio») pasa la limpieza a `enviada` y lleva al siguiente coche.
5. El jefe ve el contador de pendientes de revisar, abre la cola, mira las fotos grandes y aprueba, o rechaza con comentario. Si la limpió él mismo, la tiene que revisar otro `admin`, salvo que sea la cuenta del creador: entonces la revisa él y el historial lo dice.
6. Si se rechaza, el empleado ve el comentario, corrige y vuelve a enviar.
7. Cada mes, el jefe saca el Excel. A los 90 días las fotos se borran; los datos se quedan.

## 8. Datos editables, no bloqueantes
Se deciden al ver los coches. Ninguno bloquea las fases 2 a 6: se cargan desde la pantalla de Gestión (fase 5) o, antes, con datos de ejemplo inventados.

| Dato | Dónde vive | Quién lo decide |
|---|---|---|
| Número y nombres de los coches | Tabla `coches` | Alberto, al ver los coches |
| Puntos de la checklist (comunes y por coche) | Tabla `limpieza_puntos` | Alberto |
| Qué puntos piden foto | `limpieza_puntos.pide_foto` | Alberto |
| Modelo 3D de cada coche | `src/limpieza/coche3d.ts` (solo geometría) | Fase 7, a partir de fotos que se guardan en `privado/` |

## 9. Criterios de aceptación por fase
Todas las fases cierran igual: `npm test`, `npm run lint` y `npm run build` en verde, `revisor` sin bloqueos, commit en `main` y sin push hasta que Alberto lo confirme. Lo que cueste dinero, despliegue o toque el proyecto real de Supabase se confirma antes.

### Fase 2. Base de datos
- [ ] Existe una única migración nueva `supabase/migrations/<AAAAMMDD>000000_limpieza.sql`, posterior a las aplicadas, y ninguna migración anterior cambia.
- [ ] `perfiles.rol` admite `admin`, `equipo` y `limpieza`, y rechaza cualquier otro valor.
- [ ] Dado un usuario con rol `limpieza`, cuando consulta `articulos`, `existencias`, `elementos_mapa`, `historial` o el bucket `fotos-articulos`, entonces no obtiene filas ni puede escribir.
- [ ] Dado un usuario con rol `limpieza`, cuando consulta `perfiles`, entonces solo ve su propio perfil.
- [ ] Dado un usuario con rol `equipo`, cuando consulta `coches`, `limpieza_puntos`, `limpiezas`, `limpieza_resultados`, `limpieza_eventos` o `fotos-limpieza`, entonces no obtiene filas.
- [ ] Dado un usuario con rol `equipo`, cuando consulta `historial` o `limpieza_eventos`, entonces no obtiene filas de Limpieza.
- [ ] La tabla `limpiezas` rechaza una semana que no sea martes y un segundo registro del mismo coche en la misma semana.
- [ ] Ningún rol puede insertar ni borrar en `limpiezas` desde la app; solo `preparar_semana()` crea filas.
- [ ] Dada una limpieza `pendiente` con algún punto activo sin marcar o sin la foto obligatoria, cuando se intenta pasar a `enviada`, entonces la base de datos lo rechaza con un mensaje claro.
- [ ] Dada una limpieza completa, cuando el empleado la envía, entonces pasa a `enviada` y `limpiado_por` y `limpiado_en` los pone la base de datos, no el cliente.
- [ ] Al aprobar o rechazar, `revisado_por` y `revisado_en` los pone la base de datos, no el cliente.
- [ ] El rol `limpieza` no puede pasar una limpieza a `aprobada` ni a `rechazada`, ni tocar las que no son suyas («suya» = `limpiado_por IS NULL OR limpiado_por = auth.uid()`).
- [ ] Dada una limpieza `enviada` o `aprobada`, cuando cualquier rol (`admin` incluido) intenta insertar, cambiar o borrar en `limpieza_resultados`, entonces la base de datos lo rechaza.
- [ ] Dado un jefe que limpió una limpieza, cuando intenta aprobarla o rechazarla, entonces la base de datos lo rechaza.
- [ ] Rechazar sin comentario falla. Rechazar con comentario deja la limpieza `rechazada` y el empleado puede volver a enviarla.
- [ ] Una limpieza `aprobada` no cambia de estado.
- [ ] `preparar_semana()` es `SECURITY DEFINER`, comprueba `en_limpieza()` dentro y `anon` no puede ejecutarla.
- [ ] Llamar a `preparar_semana()` dos veces seguidas no duplica filas, y solo crea filas para coches activos. La semana se calcula en hora de Ámsterdam.
- [ ] Hay un trabajo de pg_cron programado para los martes que llama a `preparar_semana_interna()`.
- [ ] `limpieza_eventos` guarda una fila al enviar, aprobar y rechazar (con el comentario y el autor de `autor_peticion()`). Solo la escribe el trigger; ningún rol inserta, cambia ni borra desde la app. Se lee con `en_limpieza()`.
- [ ] La tabla `historial`, su CHECK y su política quedan como están.
- [ ] El bucket `fotos-limpieza` es privado, admite hasta 10 MB y solo jpeg y webp. Lee `en_limpieza()`, sube `limpieza` o `admin`, borra solo `admin` (y solo fotos caducadas, desde la migración `20261216000000`) y no tiene política de `UPDATE`.
- [ ] `fotos_caducadas()` solo responde al `admin` y devuelve solo rutas de limpiezas `aprobada` o `rechazada` cuyo `limpiado_en` tiene más de 90 días. Las `enviada` sin revisar no salen. (M6 cambia el cálculo: ver «Cambios M5 y M6».)
- [ ] `vaciar_fotos(rutas)` es `SECURITY DEFINER`, solo responde al `admin` y solo vacía `ruta_foto` de las rutas que devolvería `fotos_caducadas()`.
- [ ] `limpiezas` y `limpieza_resultados` están en la publicación de tiempo real.
- [ ] La copia nocturna (`hacer_copia()`) conserva todas sus claves actuales y añade `coches`, `limpieza_puntos`, `limpiezas`, `limpieza_resultados` y `limpieza_eventos` (sin las fotos).
- [ ] `supabase/functions/usuarios` admite el rol `limpieza`. El despliegue se hace solo con confirmación.
- [ ] `src/integrations/supabase/types.ts` recoge las tablas y funciones nuevas, y `npm run build` compila.
- [ ] Pruebas SQL de RLS dentro de una transacción con `ROLLBACK`, simulando cada rol, con los casos de arriba. Se ejecutan contra el proyecto real solo con confirmación.
- [ ] Tras aplicar la migración (con confirmación), `get_advisors` no muestra ningún ERROR ni WARN de seguridad nuevo.

Nota: no se crea ninguna cuenta con el rol `limpieza` ni se asigna ese rol a nadie hasta que la fase 3 esté publicada. Antes, la app no sabría qué mostrarle.

### Cambios M5 y M6 (decididos por Alberto el 2026-12-09)
Estado: **hechos y aplicada en Supabase el 2026-12-09 (versión `20261209145810`, «limpieza_reasignar_y_fotos») tras dos ensayos que pasaron completos (pruebas de M5 y M6, y otra vez las de la fase 2)**. Migración `supabase/migrations/20261210000000_limpieza_reasignar_y_fotos.sql`; pruebas `supabase/pruebas/limpieza_m5_m6.sql`, que se ejecutan después de las dos migraciones de Limpieza. La migración redefine el trigger `limpieza_reglas()` sin el TODO M5 (la migración de la fase 2 ya está aplicada y no se edita).

M5. Reasignar una limpieza rechazada:
- [ ] Solo un `admin` activo llama a `reasignar_limpieza()`; `anon` no tiene `EXECUTE` y los demás roles reciben `sin_permiso`.
- [ ] Solo se reasigna una limpieza `rechazada` (`no_rechazada`; si no existe, `no_existe`).
- [ ] Solo si quien la hizo ya no está activo o ya no tiene rol `admin` ni `limpieza` (`autor_activo`).
- [ ] La persona nueva tiene que estar activa con rol `limpieza` o `admin` (`persona_invalida`) y no puede ser quien la rechazó (`es_revisor`).
- [ ] Solo cambia `limpiado_por`: estado, fecha de limpieza, revisor, fecha de revisión y comentario se quedan.
- [ ] Cambiar `limpiado_por` a mano sigue prohibido, también con la marca de transacción puesta a mano (`sin_permiso`).
- [ ] Tras reasignar, la persona nueva puede corregir, subir fotos y reenviar; la antigua no, aunque vuelva a estar activa (`no_suya`).
- [ ] Queda un evento `reasignada` en `limpieza_eventos`, con el autor de `autor_peticion()` y de quién a quién.

M6. Fotos a los 90 días:
- [ ] `fotos_caducadas()`, `vaciar_fotos()` y la vía de la marca del trigger de resultados cuentan los 90 días desde la última revisión (`revisado_en`), con las mismas condiciones en las tres.
- [ ] Una foto nunca se borra antes de 90 días desde que se subió: la foto nueva de una rechazada antigua no sale en `fotos_caducadas()` ni se vacía.
- [ ] Una foto caducada de verdad sí sale y se vacía, y el resultado conserva `hecho`.

Deuda D cerrada en la misma migración: `semana_de()` ya no la ejecuta `anon`.

### Fase 3. Acceso y navegación
Código hecho el 2026-12-09 (agente `limpieza`). Falta para cerrarla: recorrido con `estudio:prueba-navegador` (375 px, 768 px, 1024 px y escritorio, modo oscuro), `revisor` y commit.
- [x] `Rol` es `"admin" | "equipo" | "limpieza"` y la pantalla Usuarios permite asignar `limpieza`, con su texto explicativo. *Prueba:* `src/auth/acceso.ts` (`Rol`, `aRol`), `ROLES.limpieza` en `src/usuarios/useUsuarios.ts`; test «hay tres roles, cada uno con su nombre y su texto» (`useUsuarios.test.ts`).
- [x] Editar el nombre de un usuario con rol `limpieza` conserva su rol. *Prueba:* `aRol` en `aPerfil` y en `useUsuarios()`; tests «al leer la lista conserva el rol limpieza» y «al cambiarle el nombre se guarda con su rol, no como equipo» (`useUsuarios.test.ts`) y «rol guardado en perfiles» (`acceso.test.ts`).
- [x] `FUNCIONES.limpieza` enciende o apaga el apartado. Apagado, no aparece en ningún menú y `/limpieza` redirige al inicio. *Prueba:* tests «apagada, Limpieza no sale en la barra» y «admin con Limpieza apagada: la rejilla de siempre» (`acceso.test.ts`) y «con Limpieza apagada, /limpieza le lleva al inicio» (`App.test.tsx`).
- [x] Con el interruptor apagado, el rol `limpieza` ve «Limpieza no está disponible» con un botón Salir, sin bucle de redirecciones. *Prueba:* `LimpiezaNoDisponible` en `src/auth/PantallaEntrada.tsx` se pinta en lugar de las rutas; test «con el apartado apagado ve el aviso con Salir y no se le redirige» (`App.test.tsx`, también comprueba el foco en el h1).
- [x] Dado un usuario `limpieza`, cuando entra, entonces cae en `/limpieza`; cualquier otra ruta le redirige ahí; el menú solo muestra tema, instalar y salir, y además «Cambiar mi contraseña» (decisión D2 de Alberto, 2026-12-09). *Prueba:* tests «cae en /limpieza al entrar» y «%s le lleva a /limpieza» con 7 rutas (`App.test.tsx`); «su menú solo tiene contraseña, instalar, tema y salir (D2)» (`BarraSuperior.test.tsx`).
- [x] Dado un `admin`, entonces ve «Limpieza» en la barra de escritorio y en la navegación móvil, sin perder ningún apartado actual. Según D1, en el móvil ocupa el hueco de Exportar y Exportar pasa al menú ☰. *Prueba:* tests «ve Limpieza en la barra del ordenador sin perder ningún apartado» y «en el móvil, Limpieza ocupa el hueco de Exportar (D1) y Exportar pasa al menú» (`BarraSuperior.test.tsx`). Con cinco enlaces (solo el administrador), las etiquetas de la barra salen desde `lg` en lugar de `md` y el relleno ancho espera a `xl` (DISENO §1.5): calculado con las métricas de Poppins, a 768 px desbordaría unos 73 px y a 1024 px unos 19 px. Pendiente de confirmar con `estudio:prueba-navegador` a 768 y 1024 px.
- [x] Dado un usuario `equipo`, entonces no ve «Limpieza» y `/limpieza` le redirige al inicio. *Prueba:* test «no ve Limpieza en ningún sitio y su rejilla no cambia» (`BarraSuperior.test.tsx`) y «%s le lleva al inicio» (`App.test.tsx`).
- [x] La ruta de Limpieza se carga de forma perezosa: el código de Limpieza no entra en el trozo inicial del almacén. *Prueba:* `npm run build` genera `PaginaLimpieza-*.js` aparte; el texto de la página no está en `index-*.js`, que solo tiene `import("./PaginaLimpieza-….js")`. La lógica de acceso que necesita la barra vive en `src/auth/acceso.ts`, fuera de `src/limpieza/`.

### Fase 4. Flujo del empleado (móvil primero)
Código de los pasos 4.1 y 4.2 hecho el 2026-12-09 (agente `limpieza`). Accesibilidad (4.3) y hallazgos de `revisor` (apto con cambios) aplicados el mismo día. `FUNCIONES.limpieza` seguía en `false` al escribir esto (encendida y publicada desde el 2026-12-15) hasta el recorrido; las pruebas lo encienden o montan la página directamente. Falta para cerrarla: 4.4 (recorrido en el navegador). Después, commit.

Pendiente anotado de la revisión: al pulsar «Salir» en el menú ☰ con un guardado en curso no se avisa (haría falta tocar `MenuGeneral.tsx`, fuera de Limpieza). Al cerrar sesión, la app sí olvida los guardados en curso, las vistas previas y los enlaces de las fotos (`vaciarLimpiezaLocal` en `useLimpieza.ts`).
- [x] Código en `src/limpieza/`: `modelo.ts` (filas, estados, reglas puras), `useLimpieza.ts`, `fotos.ts` y las pantallas. `modelo.ts` tiene tests de: cálculo del martes de la semana, «retrasada», y cuándo se puede enviar. *Prueba:* `src/limpieza/modelo.test.ts` (37 tests: «el martes de la semana», con medianoche y los dos cambios de hora; «“retrasada”»; «cuándo se puede enviar»; errores traducidos). Pantallas en `src/limpieza/pantallas/` (`EstaSemana.tsx`, `FichaCoche.tsx`, `comunes.tsx`), montadas desde `PaginaLimpieza.tsx`, que llama a `preparar_semana()` al abrir la sección.
- [x] «Esta semana» muestra los coches del martes en curso y las limpiezas retrasadas de semanas anteriores, cada una con su estado; las rechazadas muestran el comentario. *Prueba:* test «al abrir la sección llama a preparar_semana() y ordena por urgencia» (`pantallas.test.tsx`) y «Esta semana» en `modelo.test.ts` (orden, D6, resumen, nombre accesible de la fila).
- [x] Estados vacío, de carga y de error con texto claro (por ejemplo, sin coches dados de alta). *Prueba:* tests «sin coches: estado vacío con el texto del empleado», «sin coches, el administrador ve su propio texto», «todo enviado: “Todo limpio esta semana”» y «si no carga, lo dice y deja volver a probar»; en la ficha, «una dirección que no existe lo dice y deja volver». Carga con `Loader2` y `role="status"`.
- [x] La ficha del coche muestra sus puntos (comunes y propios, en orden). Los que piden foto abren la cámara trasera en el móvil (`capture="environment"`) y comprimen antes de subir. *Prueba:* tests «enseña los puntos en orden; el de foto abre la cámara trasera» y «marca, hace la foto (comprimida, en la carpeta de su limpieza) y envía». La compresión es `comprimirImagen` en `prepararFoto` (`fotos.ts`), que además para con un error claro lo que el bucket no admite (test «una foto que el bucket no admite (HEIC)…»).
- [x] «Marcar como limpio» está desactivado hasta que todo está completo, y explica qué falta. *Prueba:* test «“Marcar como limpio” está desactivado y explica qué falta» (texto visible enlazado con `aria-describedby`) y «cuándo se puede enviar» en `modelo.test.ts`.
- [x] Si la base de datos rechaza el envío, se muestra su motivo y no se pierde lo hecho. *Prueba:* test «si la base de datos rechaza el envío, enseña su motivo y no pierde lo hecho» (HINT traducido con TEXTOS §8, sin enseñar el texto de la base de datos) y «errores traducidos (TEXTOS §8)» en `modelo.test.ts`.
- [x] Una limpieza enviada o aprobada se ve en solo lectura. *Prueba:* tests «enviada: solo lectura…», «aprobada: solo lectura con su banda» y «de otra persona: solo lectura con su aviso».
- [ ] Recorrido completo con `estudio:prueba-navegador` en 375 px y en escritorio, con modo oscuro, sin errores en consola. Pendiente (paso 4.4, lo hace el director).
- [ ] Accesibilidad: objetivos táctiles de al menos 44 px, foco visible, nombres accesibles en botones de foto y casillas, contraste AA, errores anunciados con `aria-live`, respeto de las zonas seguras del móvil, y diálogos que se cierran con Escape y devuelven el foco al elemento que los abrió. *Hecho en código, falta comprobarlo en el navegador (pasos 4.3 y 4.4):* botones de 44 px (`Button` por defecto y `lg`), filas de 64 px y casillas de fila completa de 56 px; anillo `ring` en filas, miniaturas y enlace de volver; nombres «Hacer foto de…», «Repetir foto de…», «Ampliar la foto de…» y casillas con el nombre del punto; región `aria-live="polite"` por pantalla y errores con `role="alert"`; pie fijo con `pb-[max(env(safe-area-inset-bottom),12px)]` y `scroll-pb-36`; tests «la foto grande se abre en un diálogo, se cierra con Escape y devuelve el foco» y «con un guardado en curso, salir avisa; Escape sigue editando y devuelve el foco». Contraste: solo tokens y distintivos medidos en DISENO §11.2. Falta `viewport-fit=cover` en `index.html` (ver DISENO §8): sin él, `env(safe-area-inset-bottom)` vale 0 y queda el margen de 12 px.
- [x] Si el empleado sale de la ficha con cambios sin guardar, se le avisa antes. *Prueba:* test «con un guardado en curso, salir avisa…». Cubre cualquier enlace de la app (también el logo) y `beforeunload`; el botón atrás del móvil no se bloquea (trampa T1, opción b): los guardados viven en `useLimpieza.ts` y terminan aunque se salga.

### Fase 5. Revisión del jefe, historial y gestión
Paso 5.1 (cola de revisión, contador, subnavegación y el pendiente de la fase 4), paso 5.2 (gestión, segunda instancia de `limpieza`) y paso 5.3 (historial, reasignar de M5 y «Reasignada») hechos el 2026-12-09 (agente `limpieza`), y acabado visual (5.4, `disenador-ui`), sin commit. `revisor`: apto con cambios; sus hallazgos están aplicados el 2026-12-14. Falta comprobarlo en el navegador con sesión (5.5) y el commit; `FUNCIONES.limpieza` seguía en `false` al escribir esto (encendida y publicada desde el 2026-12-15).

Aplicado tras `revisor` (2026-12-14), cada cosa con su prueba en `pantallas.test.tsx`, `gestion.test.tsx`, `historial.test.tsx`, `contador.test.ts`, `modelo.test.ts` o `src/auth/antesDeSalir.test.tsx`:
- Aprobar: «Deshacer» vuelve al coche deshecho desde cualquier pantalla (2026-12-15) y no actúa si la escritura ya ha empezado; un doble clic no aprueba el coche siguiente (los botones no hacen caso durante 600 ms, `GUARDA_REVISION`); la aprobación en espera se escribe al ocultarse la página y antes de cerrar sesión (`src/auth/antesDeSalir.ts`, con un tope de 2 segundos).
- Aprobar y rechazar solo valen para el envío que se estaba mirando (`estado` y `limpiado_en` en el `UPDATE`); si se ha vuelto a enviar, se avisa (`reenviada`).
- Los avisos de la revisión y de la ficha salen arriba, bajo la cabecera (`avisos.ts`), y «Deshacer» mide 44 px.
- Las notas del coche solo se piden en Gestión (`COLUMNAS_COCHE`). Desde `20261218000000` tampoco deja leerlas la base de datos (ver fase 6).
- Gestión: si falla un cambio de orden o de «Pide foto», se restaura lo que había; los interruptores «Pide foto» tienen 44 px de objetivo táctil (2026-12-15); la baja de un coche cuenta las limpiezas sin enviar de cualquier martes.
- [x] Cola de revisión con las limpiezas `enviada`, de la más antigua a la más reciente, con fotos a tamaño grande. *Prueba:* `colaRevision` en `modelo.ts` (tests «cola de revisión (DISENO §4.1)» y «revisión de un coche (DISENO §4.2)» en `modelo.test.ts`, también los puntos dados de baja de la trampa T4) y, en `pantallas.test.tsx`, «las enviadas, de la más antigua a la más reciente; las del propio jefe, aparte con «Tuya»», «enseña quién la limpió, su posición, las fotos grandes y los puntos sin foto» y «la foto grande se abre en el visor…» (flechas del teclado y foco de vuelta). Pantallas `pantallas/RevisionCola.tsx` y `pantallas/RevisionCoche.tsx`; solo para `admin` (el empleado vuelve a `/limpieza`, test «el empleado de limpieza no entra»).
- [x] Aprobar y Rechazar funcionan; Rechazar no se puede confirmar sin comentario. *Prueba:* tests «Aprobar no pregunta: pasa a la siguiente y escribe al acabar el «Deshacer» (D3)», ««Deshacer» cancela la aprobación…», «Rechazar pide el comentario; Escape lo conserva y devuelve el foco…», «si la base de datos rechaza el rechazo, enseña su motivo traducido…» y «si otro administrador se ha adelantado…» (`pantallas.test.tsx`); `comentarioValido` en `modelo.test.ts`. Aprobar sigue D3 tal como lo aceptó Alberto: sin diálogo y con «Deshacer» 5 segundos; la escritura se hace al acabar, así «aprobada» sigue siendo definitiva (`useRevisar` en `useLimpieza.ts`).
- [x] Si la limpió el propio jefe, los botones aparecen desactivados con una explicación. *Prueba:* test «si la limpió el propio jefe, los botones salen desactivados y se explica por qué» (texto visible enlazado con `aria-describedby`) y `estadoRevision` en `modelo.test.ts`. Lo impide de verdad el trigger `limpieza_reglas` (código `propia`).
- [x] El contador de pendientes de revisar aparece en la barra solo para `admin` y se actualiza en tiempo real. *Prueba:* `src/limpieza/contador.test.ts` (consulta `head` que solo cuenta las `enviada` que no limpió quien mira, D4; clave bajo «limpieza»; «9+») y, en `BarraSuperior.test.tsx`, «contador de pendientes de revisar (DISENO §5 y §11.3)» (barra, pestaña móvil, nombre accesible, `equipo`, `limpieza` y apagado no preguntan). Tiempo real: la clave `["limpieza", "por-revisar", id]` la relee `RELEER` de `limpiezas` en `src/lib/tiempoReal.ts`. El trozo inicial solo lleva `contador.ts` (comprobado en `npm run build`: los textos de las pantallas solo están en `PaginaLimpieza-*.js`).
- [x] Historial de Limpieza filtrable por coche y por semana (o mes), con estado, quién limpió, quién revisó y comentario. Los nombres salen de `limpieza_eventos.autor`, así el empleado también los ve. *Prueba:* `src/limpieza/pantallas/historial.test.tsx` («el empleado lo ve: por martes, con estado, quién limpió y revisó (de los eventos) y el comentario», que además comprueba que el empleado no lee `perfiles`; «filtra por coche, por estado y por mes, y guarda los filtros en la dirección»; ««Ver eventos» despliega cada evento con su distintivo…»; estados vacío, error y «Ver más»; «Ver la limpieza» con vuelta y foco) y, en `modelo.test.ts`, «historial de Limpieza (DISENO §6)» (`resumenHistorial`, meses, filtros, fechas en Ámsterdam). Pantalla `pantallas/Historial.tsx`, datos en `useHistorial.ts`, ruta `/limpieza/historial` para `admin` y `limpieza`. Filtro por mes (DISENO §6), con un grupo por martes.
- [x] Gestión (solo `admin`): alta, edición, orden y baja de coches y de puntos, incluido si piden foto. Dar de baja no borra el historial. *Prueba:* `src/limpieza/pantallas/gestion.test.tsx` (paso 5.2): «acceso», «coches» (alta, edición, «subir y bajar…», «dar de baja pide confirmación… y no borra: pone activo = false», «volver a dar de alta…») y «puntos de limpieza» (««Pide foto» se guarda al momento…», «añadir un punto propio…», «dar de baja un punto y volver a darlo de alta: nunca se borra»). Un coche dado de baja sigue en el historial: test «el empleado lo ve…» de `historial.test.tsx`.
- [x] Con esta pantalla se cargan los coches y puntos reales sin tocar código. *Prueba:* `src/limpieza/pantallas/gestion.test.tsx` (alta de coches y de puntos comunes y propios, con «Pide foto», desde la pantalla; ruta `/limpieza/gestion/*` conectada en `PaginaLimpieza.tsx`). Cargar los reales lo hace Alberto cuando vea los coches.
- [x] M5 en la interfaz (pendiente desde la fase 3): «Reasignar» en la ficha de una rechazada cuyo autor ya no tiene acceso, solo para `admin`, con el diálogo para elegir a la persona y el aviso de las fotos de más de 90 días; y «Reasignada» en el historial (evento y fila). Diseño en DISENO §12; textos en TEXTOS §14. *Prueba:* `historial.test.tsx`, «reasignar una rechazada (M5)» (7 tests: aviso, lista sin quien la rechazó ni personas sin acceso, llamada a `reasignar_limpieza()`, foco, Escape, errores `es_revisor` y `no_rechazada`, sin candidatos, autor con acceso y empleado) y «reasignar una rechazada (M5)» de `modelo.test.ts` (`tieneAccesoLimpieza`, igual que `persona_en_limpieza()`; `sePuedeReasignar`; `candidatosReasignar`). Las reglas las sigue garantizando `reasignar_limpieza()`.
- [x] Pendiente de la fase 4: en Esta semana, el botón «Añadir coche» del estado vacío (solo `admin`, lleva a Gestión con el alta abierta) y el aviso «N limpiezas por revisar → Ir a revisar». No se pusieron en la fase 4 porque sus pantallas aún no existían. *Prueba:* tests «ve «N limpiezas por revisar → Ir a revisar»…» y «sin coches, el jefe tiene «Añadir coche», que lleva a Gestión con el alta abierta (`/limpieza/gestion?alta=coche`)…» (`pantallas.test.tsx`).

### Fase 6. Informe y mantenimiento
Pasos 6.1 a 6.3 hechos el 2026-12-15 (agente `limpieza`; el director le cedió 6.1 y 6.3), sin commit. Diseño en DISENO §13 y textos en TEXTOS §15. Falta `revisor` (6.4), el recorrido en el navegador con sesión y la migración de las fotos huérfanas (`datos-supabase`). `FUNCIONES.limpieza` seguía en `false` al escribir esto (encendida y publicada desde el 2026-12-15).
- [x] Las ayudas de estilo de `src/exportar/excel.ts` pasan a `src/exportar/estiloExcel.ts` con título y subtítulo como parámetros, y los tests actuales de exportar siguen en verde. *Prueba:* `src/exportar/exportar.test.ts` sin cambios; y cuatro libros del almacén con datos inventados (40 artículos con fotos y logo, sin logo, uno sin stock y catálogo vacío), generados antes y después con la misma fecha: todas las partes del archivo son iguales byte a byte.
- [x] `crearExcelLimpieza(informe)` genera las hojas Resumen y Detalle (coche, martes, estado, quién limpió, quién revisó, comentario), con test. *Prueba:* `src/limpieza/excel.test.ts` (recuentos por coche y en total, retrasadas, fechas de Excel iguales con el ordenador en cuatro zonas horarias, hora de Ámsterdam en invierno y en verano, textos que parecen fórmulas o llevan caracteres no válidos) y «trae todo el mes…» de `historial.test.tsx`. Los datos del mes los lee y los cuenta `src/limpieza/informe.ts` (`leerMes`, por páginas y comprobando el total; `prepararInformeMes`; `descargarInformeMes(mes)`). ExcelJS solo se carga al pedir el informe: en `npm run build` no está ni en `index-*.js` ni en `PaginaLimpieza-*.js`, que solo tiene el `import()`.
- [x] Botón del informe en Limpieza, solo para `admin`. *Prueba:* `historial.test.tsx`, «informe mensual en Excel (DISENO §13)» (7 tests: el empleado no lo ve, mes en curso por defecto, otro mes, filtros, mes sin limpiezas, error y sin conexión). Componente `pantallas/InformeMensual.tsx`, en el historial.
- [x] Cuando el jefe abre Limpieza, la app pide `fotos_caducadas()`, borra esas fotos del bucket y después llama a `vaciar_fotos(rutas)`. Un fallo no impide usar la sección. Las limpiezas `enviada` sin revisar conservan sus fotos. Hay prueba de esa lógica. *Prueba:* `src/limpieza/caducidad.test.ts` (12 tests: lotes, fallos, rutas que Storage no borra sin dar error, dos administradores a la vez, una vez por sesión y reintento otro día). Que las `enviada` se conservan lo decide `fotos_caducadas()` (`supabase/pruebas/limpieza_m5_m6.sql`); la app solo borra lo que devuelve.
- [x] Fotos huérfanas de limpiezas que nunca se envían (por ejemplo, una `pendiente` de un coche dado de baja): `fotos_caducadas()` solo mira limpiezas `aprobada` o `rechazada`, así que nunca las recoge. Hace falta una migración nueva (de `datos-supabase`) que decida cuándo caducan.
  Preparada el 2026-12-15, SIN APLICAR: `supabase/migrations/20261215000000_limpieza_fotos_sin_enviar.sql` (una pendiente caduca 90 días después de su martes; un objeto que no es de ninguna limpieza, 90 días después de subirse; la regla vive en `foto_limpieza_caduca()` y `fotos_caducadas()` pasa a `SECURITY DEFINER`). Pruebas en `supabase/pruebas/limpieza_fotos_sin_enviar.sql`: pasan en un Postgres local (PGlite); ensayada en Supabase (pasa, con ROLLBACK) y aplicada el 2026-12-15 con el visto bueno de Alberto (versión remota «limpieza_fotos_sin_enviar»).
- [x] Una limpieza con fotos ya borradas se sigue viendo, con el aviso «Foto borrada a los 90 días». *Prueba:* `fotoBorrada` en `modelo.ts` (tests «foto borrada a los 90 días» y «una foto borrada a los 90 días va aparte…» de `modelo.test.ts`) y, en `pantallas.test.tsx`, «aprobada con la foto ya borrada…», «aprobada con un punto que no pedía foto cuando se hizo: no dice que se borró», «rechazada antigua con la foto borrada: dice que falta y deja hacerla otra vez» y «una ya aprobada con las fotos borradas a los 90 días se sigue viendo y lo dice». Solo se afirma cuando es seguro (DISENO §13.2).
- [x] Las notas del coche son solo del jefe también en la base de datos (decidido por Alberto el 2026-12-16). **Hecho, aplicado en Supabase y publicado el 2026-12-16:** `supabase/migrations/20261218000000_limpieza_notas_jefe.sql` (`coches_notas` y `guardar_coche()`, sección 6); pruebas SQL en `supabase/pruebas/limpieza_notas_jefe.sql`. *Prueba de la app:* `gestion.test.tsx` (el alta llama a `guardar_coche()` y la edición, desde la R3, a `editar_coche()`, con sus datos; «las notas salen de coches_notas…», «si solo falla la lectura de las notas, falla la carga entera…», «dar de baja y volver a dar de alta conserva las notas…» y «al editar, si …, lo dice en español…») y, en `pantallas.test.tsx` e `historial.test.tsx`, la comprobación tras cada prueba de que no se pide `coches_notas`. Revisado con `revisor`.
- [x] El orden de coches o puntos se guarda en una sola operación, con `guardar_orden()`: si falla, no cambia nada. Hecho en la R3 (ver «Ronda 2, fase 3»); migración aplicada y app publicada el 2026-12-17.

### Modo fácil y dos idiomas (2026-12-15)
Código hecho el 2026-12-15 (agente `limpieza`), sin commit. Diseño en DISENO §14 y textos en TEXTOS §16. Sustituye a la lista de puntos de la fase 4 cuando la limpieza se puede editar; las reglas de la fase 4 siguen y sus pruebas se han adaptado. Falta: aplicar la migración `20261217000000`, `revisor` y probarlo en un móvil de verdad (cámara y voz).
- [x] Esta semana: selector Español / English, «¿Cuál vas a limpiar?», «Te quedan N» y tarjetas con el dibujo y un estado sencillo. *Prueba:* «Esta semana» en `pantallas.test.tsx`.
- [x] Un punto por pantalla: se entra en el primero sin completar (devuelta o completa, en el repaso). «Hecho» y «Sí, vale» avanzan sin esperar a la red. *Prueba:* «ficha del coche, paso a paso» en `pantallas.test.tsx` y «paso a paso: por dónde se empieza…» en `modelo.test.ts`.
- [x] Repetir una foto mientras sube la anterior guarda siempre la última. *Prueba:* ««Hacer otra foto» mientras sube la primera…».
- [x] Un doble toque no marca también el paso siguiente, ni envía el coche, ni sale de la ficha. *Prueba:* «un doble toque en «Hecho»…», «un doble toque en «Atrás»…» y «con algo sin guardar, el segundo toque…».
- [x] Una foto vieja no pasa por nueva: en una devuelta sale como «Foto de antes» y, si la nueva no se puede guardar, el paso sigue faltando aunque se salga, hasta repetirla o elegir la de antes. *Prueba:* «foto de antes de la devolución» (`modelo.test.ts`), las tres «devuelta: …foto…», «también se puede elegir la de antes…» y «tras 3 intentos fallidos…» (`pantallas.test.tsx`).
- [x] Dos limpiezas del mismo coche se distinguen por su martes en los pasos, en el repaso y en «¡Listo!». *Prueba:* «el mismo coche de dos martes» (`modelo.test.ts`) y «una limpieza de otro martes lo dice…».
- [x] Sin red y sin datos, la ficha no dice que la limpieza no existe. *Prueba:* «sin red y sin nada en memoria…».
- [x] Las listas de dibujos y zonas de la migración son las de `catalogo.ts`. *Prueba:* «la lista de … de la migración es la del catálogo» (`catalogo.test.ts`).
- [x] El repaso dice qué falta y lleva a ello; no se envía si falta algo o si una foto nueva no se ha podido subir. *Prueba:* «si falta algo, el repaso dice qué…» y «una foto que no se sube sale en el repaso…».
- [x] Todo lo que ve el empleado está en los dos idiomas; sin nombre en inglés sale el español. Revisar, Gestión y el informe, solo en español. *Prueba:* «en inglés: …» (`pantallas.test.tsx`, `historial.test.tsx`), «textos en inglés» (`modelo.test.ts`) y «Revisar y Gestión siguen en español…».
- [x] Gestión guarda el nombre en inglés, el dibujo (con vista previa) y la zona; sin dibujo o sin zona, null. *Prueba:* «nombre en inglés y dibujo…» y «nombre en inglés y zona del dibujo…» en `gestion.test.tsx`.
- [ ] Recorrido en un móvil de verdad: cámara, «Escuchar» en los dos idiomas y letra grande del sistema.

### Cuenta del creador (R2, 2026-12-16)
Hecho el 2026-12-16. La regla de la base de datos (`limpieza_reglas()`, sin la restricción `limpiezas_nadie_se_revisa`) está en la migración `20261219000000_propietario.sql`, aplicada en Supabase (versión `20261216190740`); sus pruebas, en `supabase/pruebas/propietario.sql`. Diseño en DISENO §4.4 y textos en TEXTOS §17.
- [x] Cola: para el creador, las suyas van en su orden normal, con «Tuya», posición y siguiente, sin el grupo «Las tuyas». *Prueba:* «la cuenta del creador: las suyas, en su orden normal…» (`modelo.test.ts`) y «la cuenta del creador: las suyas van en su sitio…» (`pantallas.test.tsx`).
- [x] Revisión de una suya: se avisa sin bloquear; aprobar, rechazar y «Deshacer» funcionan; sin red o en espera manda ese motivo. *Prueba:* «la cuenta del creador revisa las suyas…» (`modelo.test.ts`) y el grupo «la cuenta del creador, con una que limpió ella» (`pantallas.test.tsx`).
- [x] Contador, subnavegación y aviso de Esta semana: cuentan todas las enviadas, con una clave propia. *Prueba:* «la cuenta del creador cuenta todas las enviadas…» y «la misma cuenta con y sin la marca…» (`contador.test.ts`) y «para la cuenta del creador pregunta como creador…» (`BarraSuperior.test.tsx`).
- [x] Historial, en los dos idiomas y para los dos roles: «La limpió y la revisó la misma persona», por id y solo si está aprobada o rechazada. *Prueba:* «la limpió y la revisó la misma persona…» (`modelo.test.ts`) y «si la limpió y la revisó la misma persona…» (`historial.test.tsx`). El Excel no cambia: «Limpió» y «Revisó» ya salen en columnas aparte.
- [x] Al creador no se le dice que avise al jefe ni que lo espere. *Prueba:* «la cuenta del creador no tiene que avisar al jefe…» y «enviada: solo lectura…» (`pantallas.test.tsx`).
- [x] Los demás administradores siguen igual: las suyas, aparte, con los botones desactivados y sin contar. *Prueba:* «si la limpió el propio jefe, los botones salen desactivados…» y «las enviadas, de la más antigua a la más reciente…» (`pantallas.test.tsx`).
- [x] Reasignar no cambia: quien rechazó una limpieza no se la puede quedar (`es_revisor`), tampoco el creador. *Prueba:* «candidatos: activos con rol limpieza o admin, sin quien la rechazó…» (`modelo.test.ts`).
- [x] La base de datos lo permite solo a la cuenta del creador, y los demás `admin` reciben `propia`.

### Ronda 2, fase 3: orden y tiempo real (R3, 2026-12-17)
Código hecho y revisado (`revisor`) el 2026-12-17. La migración `20261220000000_limpieza_orden_y_tiempo_real.sql` (agente `datos-supabase`) se ensayó y aplicó en Supabase el 2026-12-17 (versión remota `20261217225051`), antes de publicar la app, porque la app la necesita: sin ella no se puede ordenar ni editar un coche, y puede fallar el tiempo real entero, también el del almacén (todas las tablas van en un solo canal). Falta probarlo con dos sesiones reales. Pruebas en `gestion.test.tsx` salvo que se diga otra cosa.
- [x] Subir o bajar manda la lista entera en una sola llamada; si falla, no cambia nada y se ve el orden de antes. *Prueba:* «subir y bajar: cambian el orden, mandan la lista entera…», «subir un punto manda la lista entera…», «si falla el orden no cambia nada…» y «si no se guarda el orden y tampoco se puede releer…».
- [x] `coches` y `limpieza_puntos` se escuchan en tiempo real, solo con los roles que ven Limpieza. *Prueba:* `src/lib/tiempoReal.test.ts`.
- [x] Editar un coche o un punto guarda solo lo que ha cambiado y no vuelve a enseñar lo viejo de otro administrador; sin cambios, no se escribe. Igual con «Pide foto», las bajas y las altas. *Prueba:* «con la ficha abierta, un aviso no cambia lo escrito…», «al editar un punto no se pisa…», «sin cambiar nada…», «editar un punto sin cambiar nada…», «si «Pide foto» falla, solo vuelve atrás el interruptor…» y «dar de baja no vuelve a enseñar…».
- [x] Un aviso no borra ni cambia lo que se está escribiendo. Si dan de baja el coche elegido en el alta de un punto, no se guarda, se dice y se elige otro sin perder nada. Es una ayuda de la pantalla, no una regla de la base de datos. *Prueba:* «con la ficha abierta…» y «si dan de baja el coche elegido en un alta…» (con y sin el aviso recibido).
- [x] Un aviso a mitad de ordenar o de «Pide foto» no deja datos viejos al acabar ni quita el foco; al terminar siempre se relee. *Prueba:* «un aviso de otro administrador a mitad de bajar…», «al terminar de ordenar siempre se relee…» y «un aviso a mitad de «Pide foto»…».
- [x] Si el jefe añade, quita u ordena puntos mientras el empleado está en un paso, no se pierde el paso ni lo marcado; si quita ese punto, va al repaso. *Prueba:* «el jefe cambia los puntos mientras el empleado está en un paso» (4 pruebas, `pantallas.test.tsx`). Ya funcionaba: solo se han añadido las pruebas.
- [ ] Probado con dos sesiones reales a la vez, con la migración aplicada.

### Ronda 2, fase 4: móvil (R4, 2026-12-18)
Código hecho el 2026-12-18 y revisado (`revisor`, sus hallazgos corregidos); migración `20261221000000_limpieza_foto_mas_nueva.sql` ensayada y aplicada en Supabase el 2026-12-18 (versión remota `20261217232940`) y app publicada. A la vez, `datos-supabase` preparó la migración de `foto_en` y un ingeniero móvil pone `viewport-fit=cover` en `index.html` y las zonas seguras de las piezas comunes (`src/components`, `src/index.css`). Diseño en DISENO §8, §4.3 y §14.2; textos en TEXTOS §18. Pruebas en `pantallas.test.tsx` salvo que se diga otra cosa.
- [x] Mejora 11, `foto_en`: cada foto lleva el momento en que se hizo, anotado al recibir el archivo (no al subirlo ni al reintentar), y se manda junto con `ruta_foto`. *Prueba:* «foto_en es el momento de la foto: se manda con la ruta y no cambia al reintentar» (el momento queda entre antes y después de hacer la foto, y el reintento manda el mismo; la foto no se vuelve a subir).
- [x] Mejora 11, la foto más nueva gana: si al guardar ya hay una más nueva (de otro móvil o de este), la base de datos se queda con esa y con su `hecho`, sin dar error: una foto vieja en cola no vuelve a marcar un punto que alguien desmarcó después (decisión del director tras `revisor`). La app lo da por bueno, enseña lo que ha quedado (la caché se pone con la fila devuelta y se firma esa foto) y avisa una sola vez, en español o en inglés, «Foto de {punto}: ya había una más nueva y se ha quedado esa.», en lugar de «Foto de {punto} guardada». Si lo que ha quedado está desmarcado, el paso sale «Falta», sin foto, y no deja enviar. *Prueba:* «una foto más vieja que llega tarde no se guarda: termina bien, avisa una vez y enseña la que ha quedado» (es y en), «si la más nueva está desmarcada, la vieja no vuelve a marcar el punto…» y «si la suya es la más nueva, se guarda como siempre y no avisa». La regla es de la base de datos; la simulada de las pruebas la imita (contrato de la R4: si un UPDATE cambia `ruta_foto` con una `foto_en` anterior o nula, se conservan la ruta, la `foto_en` y el `hecho` de antes; un reloj adelantado se recorta a «ahora»).
- [x] La migración de `foto_en` (de `datos-supabase`) aplicada en Supabase **antes** de publicar la app (2026-12-18; ensayo en Supabase: la vieja no pisa ni vuelve a marcar, la nueva gana, el reloj adelantado se recorta, la app publicada pisa como antes y una enviada sigue cerrada): la app nueva manda `foto_en` en cada foto y, sin la columna, no se podría guardar ninguna. No hay compatibilidad hacia atrás a propósito (lo decide el director).
- [x] Mejora 12: en la revisión de un coche, sin red y sin nada en memoria, dice «No hay conexión» con «Volver a probar», no que la limpieza no existe, y no enseña los botones de revisar. Al volver la red carga sola y el foco pasa al título del coche. Lo mismo en la lista «Por revisar», que antes decía «No se ha podido cargar»; si se venía de una revisión, al cargar tras «Volver a probar» el foco vuelve a la fila de ese coche (o al título), no se pierde. Reutiliza lo de la ficha del empleado, ahora en `AvisoSinRed` (`pantallas/comunes.tsx`). *Prueba:* «sin red y sin nada en memoria no dice que no existe: dice «No hay conexión» y carga sola al volver la red», «sin red y sin datos, «Volver a probar» carga aunque el navegador no avise…», «una que de verdad no existe lo sigue diciendo» y, en la cola, «sin red y sin nada en memoria: «No hay conexión», ni lista vacía ni error…» y «al volver de una revisión sin red: tras «Volver a probar», el foco va a la fila de ese coche…». La de la ficha sigue pasando («sin red y sin nada en memoria…»).
- [x] Zonas seguras con `viewport-fit=cover`, en todo `src/limpieza` (`pantallas/zonasSeguras.ts`): el final de las páginas sin pie fijo (Esta semana, ficha en solo lectura, revisión sin barra, lista, historial y gestión), los diálogos con formulario (rechazo, reasignar, coche y punto), el visor de fotos de la ficha y de la revisión (ancho sin la muesca en horizontal y alto sin la barra de inicio) y los avisos de arriba (`avisos.ts`). Los pies fijos ya la tenían: `usePieFijo.ts` (también los lados), el paso a paso y «¡Listo!» (en su caja de dentro). La cabecera no se ha tocado. *Prueba:* «el aviso con «Deshacer» sale arriba, bajo la cabecera… (con la zona segura de un iPhone)» y las clases compiladas con `npx tailwindcss --content src/limpieza/pantallas/zonasSeguras.ts` (CSS válido: `calc(100dvh - 2 * max(5dvh,env(safe-area-inset-top),env(safe-area-inset-bottom)))`, etc.). Los lados del resto de la página dependen del `padding` de `body` que pone el ingeniero móvil en `src/index.css`, y la posición de los avisos, de su `mobileOffset` en `src/components/ui/sonner.tsx`.
- [x] Pasan `npx vitest run src/limpieza` (337 pruebas, 1 omitida), `npx tsc --noEmit -p tsconfig.app.json` y `npx eslint src/limpieza`.
- [ ] En un iPhone de verdad, en vertical y en horizontal: nada bajo la muesca ni bajo la barra de inicio; y una foto hecha sin red que llega tarde frente a otra hecha después en otro móvil.

### Fase 7. Coches en 3D (cuando lleguen las fotos)
- [ ] `src/limpieza/coche3d.ts`: modelo procedural con el estilo de `src/nave/armario.ts` (funciones puras y test), con ruedas.
- [ ] Visor ligero y perezoso en la ficha del coche, con los puntos de la checklist marcados sobre el modelo.
- [ ] Medido con `estudio:medir-rendimiento`: three.js no se carga en la lista de coches, solo al abrir el visor.
- [ ] Las fotos reales de los coches están en `privado/`; en el repositorio solo entra la geometría.

## 10. Reparto del estudio por fase
Normas: diseño antes que ingeniería; como máximo 5 agentes a la vez; nunca dos en los mismos archivos; `revisor` cierra cada fase. El diseño de las fases 3 a 5 se puede adelantar durante la fase 2 porque no toca código.

### Fase 2. Base de datos
| Paso | Agente | Tarea | Archivos o sección | Depende de | En paralelo con |
|---|---|---|---|---|---|
| 2.1 | `datos-supabase` | Escribir la migración completa según la sección 6 y los criterios de la fase 2 | `supabase/migrations/<AAAAMMDD>000000_limpieza.sql` | Fase 1 | 2.3, D.1 |
| 2.2 | `datos-supabase` | Añadir `limpieza` a `ROLES` de la función (sin desplegar) | `supabase/functions/usuarios/index.ts` | 2.1 | 2.3, D.1 |
| 2.3 | `ingeniero-qa` (cedido por `datos-supabase` para que las pruebas sean independientes) | Pruebas SQL de RLS y reglas con `ROLLBACK`, un caso por criterio | `supabase/pruebas/limpieza_rls.sql` | Fase 1 (contrato de la sección 6) | 2.1, 2.2, D.1 |
| 2.4 | `datos-supabase` | Tipos de las tablas y funciones nuevas | `src/integrations/supabase/types.ts` | 2.1 | 2.5 |
| 2.5 | `auditor-seguridad` | Auditar RLS, triggers, `SECURITY DEFINER`, bucket y el cambio de `es_usuario()` (solo lee) | migración, pruebas | 2.1, 2.3 | 2.4 |
| 2.6 | director | Con confirmación de Alberto: aplicar migración, ejecutar pruebas, `get_advisors`, desplegar la función | Supabase | 2.4, 2.5 | ninguno |
| 2.7 | `revisor` | Revisión final de la fase | todo el cambio | 2.6 | ninguno |

### Diseño adelantado (durante la fase 2)
| Paso | Agente | Tarea | Archivos o sección | Depende de | En paralelo con |
|---|---|---|---|---|---|
| D.1 | `disenador-ux` | Flujos y pantallas de fases 3 a 5: navegación del rol `limpieza`, encaje de Limpieza en la rejilla móvil de 5, Esta semana, ficha del coche, cola de revisión, gestión; estados vacío, carga y error | `docs/limpieza/DISENO.md` | Fase 1 | 2.1, 2.2, 2.3 |
| D.2 | `redactor-ux` | Textos de botones, estados, errores de la base de datos traducidos y confirmaciones | `docs/limpieza/TEXTOS.md` | D.1 | 2.4, 2.5 |
| D.3 | `disenador-ui` | Distintivos de estado (incluida «retrasada»), contador y foto grande, con los tokens actuales y modo oscuro | `docs/limpieza/DISENO.md` (sección propia, tras D.1) | D.1 | D.2 |

### Fase 3. Acceso y navegación
| Paso | Agente | Tarea | Archivos o sección | Depende de | En paralelo con |
|---|---|---|---|---|---|
| 3.1 | `arquitecto-frontend` | Rutas perezosas `/limpieza/*`, `Puerta` por rol y `FUNCIONES.limpieza` | `src/App.tsx`, `src/funciones.ts` | Fase 2, D.1 | 3.2 |
| 3.2 | `ingeniero-frontend` | `Rol`, `aPerfil`, textos de `ROLES` y selector de rol | `src/auth/sesion.tsx`, `src/usuarios/useUsuarios.ts`, `src/pages/Usuarios.tsx` | Fase 2 | 3.1 |
| 3.3 | `ingeniero-frontend` | Limpieza en la barra y el menú según D.1 | `src/components/BarraSuperior.tsx`, `src/components/MenuGeneral.tsx` | 3.1, 3.2 | ninguno |
| 3.4 | `revisor` | Revisión de la fase | todo el cambio | 3.3 | ninguno |

### Fase 4. Flujo del empleado
| Paso | Agente | Tarea | Archivos o sección | Depende de | En paralelo con |
|---|---|---|---|---|---|
| 4.1 | `limpieza` | `modelo.ts` con tests, `useLimpieza.ts`, `fotos.ts` | `src/limpieza/modelo.ts`, `modelo.test.ts`, `useLimpieza.ts`, `fotos.ts` | Fase 3, D.1-D.3 | ninguno |
| 4.2 | `limpieza` | Pantallas Esta semana y ficha del coche | `src/limpieza/pantallas/` | 4.1 | ninguno |
| 4.3 | `especialista-accesibilidad` (cedido por `limpieza`) | Auditar y corregir accesibilidad de las pantallas | `src/limpieza/pantallas/` (tras 4.2) | 4.2 | 4.4 (solo lee) |
| 4.4 | `ingeniero-qa` | Recorrido con `estudio:prueba-navegador` en 375 px y escritorio, modo oscuro | sin archivos | 4.2 | 4.3 |
| 4.5 | `revisor` | Revisión de la fase | todo el cambio | 4.3, 4.4 | ninguno |

### Fase 5. Revisión del jefe, historial y gestión
| Paso | Agente | Tarea | Archivos o sección | Depende de | En paralelo con |
|---|---|---|---|---|---|
| 5.1 | `limpieza` | Cola de revisión y contador (dueño de `modelo.ts` y `useLimpieza.ts` en esta fase) | `src/limpieza/pantallas/Revision*.tsx`, `src/limpieza/modelo.ts`, `src/limpieza/useLimpieza.ts`, `src/components/BarraSuperior.tsx` | Fase 4 | 5.2 |
| 5.2 | `limpieza` (segunda instancia) | Gestión de coches y puntos, con sus datos en un archivo propio (no toca `modelo.ts` ni `useLimpieza.ts`) | `src/limpieza/pantallas/Gestion*.tsx`, `src/limpieza/useGestion.ts` | Fase 4 | 5.1 |
| 5.3 | `limpieza` | Historial de Limpieza con filtros | `src/limpieza/pantallas/Historial*.tsx` | 5.1 | ninguno |
| 5.4 | `disenador-ui` (cedido por `limpieza`) | Acabado visual de las tres pantallas | las de 5.1 a 5.3, tras ellas | 5.3 | ninguno |
| 5.5 | `ingeniero-qa` + `revisor` | Recorrido del jefe en escritorio y móvil; revisión | sin archivos | 5.4 | ninguno |

### Fase 6. Informe y mantenimiento
| Paso | Agente | Tarea | Archivos o sección | Depende de | En paralelo con |
|---|---|---|---|---|---|
| 6.1 | `ingeniero-frontend` | Sacar estilos a `estiloExcel.ts` sin romper tests | `src/exportar/excel.ts`, `src/exportar/estiloExcel.ts` | Fase 5 | 6.3 |
| 6.2 | `limpieza` | `crearExcelLimpieza(mes)` y botón | `src/limpieza/excel.ts`, pantalla de Limpieza | 6.1 | ninguno |
| 6.3 | `ingeniero-qa` (cedido por `limpieza`) | Lógica y prueba del borrado de fotos de 90 días | `src/limpieza/caducidad.ts` y su test | Fase 5 | 6.1 |
| 6.4 | `revisor` | Revisión de la fase | todo el cambio | 6.2, 6.3 | ninguno |

### Fase 7. Coches en 3D
| Paso | Agente | Tarea | Archivos o sección | Depende de | En paralelo con |
|---|---|---|---|---|---|
| 7.1 | `director-arte` | Proporciones, colores y puntos de referencia a partir de las fotos de `privado/`, sin sacarlas | `docs/limpieza/COCHE3D.md` | Fotos de Alberto | ninguno |
| 7.2 | `limpieza` | `coche3d.ts` con test y visor perezoso | `src/limpieza/coche3d.ts`, `coche3d.test.ts`, visor | 7.1 | ninguno |
| 7.3 | `ingeniero-rendimiento-web` | Medir con `estudio:medir-rendimiento` y ajustar la carga | sin archivos o el visor tras 7.2 | 7.2 | ninguno |
| 7.4 | `revisor` | Revisión de la fase | todo el cambio | 7.3 | ninguno |

## 11. Equipo del dominio
Creado el 2026-12-08 con el visto bueno de Alberto: `.claude/agents/datos-supabase.md`, `.claude/agents/limpieza.md` y `.claude/skills/verdnatura-base/SKILL.md`. En el reparto de la sección 10 ya figuran como dueños de su zona.

**Agentes locales en `.claude/agents/`**
- `datos-supabase`: dueño de `supabase/migrations/`, `supabase/functions/`, `supabase/pruebas/` (salvo el paso 2.3, cedido a `ingeniero-qa`) y `src/integrations/supabase/types.ts`. Escribe migraciones nuevas con los patrones de la casa: RLS con `es_usuario()`, `es_admin()` y `en_limpieza()`, historial por trigger `SECURITY DEFINER` y buckets privados. Nunca edita migraciones aplicadas ni aplica o despliega sin confirmación. Se queda los pasos 2.1, 2.2 y 2.4.
- `limpieza`: dueño de `src/limpieza/` y de esta ficha (los documentos de diseño, textos y 3D son de los agentes de diseño del estudio). Conoce las reglas del área (estados, martes, 90 días, nadie se aprueba a sí mismo salvo la cuenta del creador), comprueba cada fase contra sus criterios y mantiene la ficha al día.

**Skill `verdnatura-base` (`.claude/skills/verdnatura-base/SKILL.md`)**, que precargan esos agentes y el estudio carga según `docs/ESTUDIO.md`:
- Contexto de la app sin datos confidenciales y la norma de privacidad: `privado/`, datos inventados, nada a servicios externos.
- Vocabulario del almacén y de Limpieza.
- Roles y funciones de RLS, con la trampa de que `es_usuario()` no incluye `limpieza` tras la fase 2.
- Patrones que se reutilizan: `comprimirImagen`, `firmarFotos` y `urlFoto`, `useQuery` con `deFila`, `RELEER` en tiempo real, historial por triggers, estilos de Excel y piezas 3D procedurales.
- Nombres de las migraciones y lista de cierre de fase: test, lint, build, `revisor`, commit sin push y memoria.
