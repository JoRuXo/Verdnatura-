# Textos de Limpieza

Paso D.2 de `docs/limpieza/FICHA.md`. Lo escribe `redactor-ux` el 2026-12-08, a partir de `docs/limpieza/DISENO.md` (sección 9). Son los textos de las fases 3 a 5. Los que dependen de D1 a D6 (sección 11) cambian solo si Alberto elige la alternativa.

Datos de ejemplo inventados: Coche 1 a Coche 5, punto «Volante», martes 8 de diciembre de 2026. Personas: «empleado de limpieza» y «jefe». Ningún nombre real.

Cómo leer las tablas: **Clave** es el identificador sugerido para el código (`limpieza.<pantalla>.<texto>`). Las variables van entre llaves: `{n}`, `{coche}`, `{punto}`, `{fecha}`, `{hora}`.

---

## 0. Reglas de estilo

- Español de España, tuteo (como el resto de la app: «Vuelve a probar», «Escribe»). Frases cortas. Sin emojis ni signos de exclamación, salvo «¡Listo!» y «¡Todo limpio!» (sección 16).
- Botones con verbo y objeto: «Añadir coche», «Marcar como limpio», «Rechazar». Nunca «Aceptar», «OK» ni «Sí / No».
- Errores: qué ha pasado y qué hacer ahora. Sin culpar a nadie.
- Dos verbos distintos para dos cosas distintas:
  - **Volver a probar**: una lista o una pantalla no ha cargado.
  - **Reintentar**: una acción concreta (subir una foto, guardar un punto) ha fallado.
- Números con cifra («5 coches», «3 fotos»). Plurales: «1 coche / 2 coches», «1 foto / 3 fotos», «1 limpieza por revisar / 3 limpiezas por revisar».
- Horas en 24 h («10:42»). Fechas completas en las listas: «martes 8 de diciembre». Hoy se escribe «hoy», nunca «ayer» ni «mañana».
- Puntos suspensivos con el carácter «…», como en «Cargando…». No se usan en botones, salvo en el estado de carga de un botón («Enviando…»).
- Personas: «empleado de limpieza», «jefe», «otro administrador». Nunca nombres. Un nombre que venga de la base de datos (autor de un evento) se muestra tal cual sale; el texto alrededor no lo nombra.

---

## 1. Glosario

Estos términos se usan igual en toda la app de Limpieza. La columna «Evita» recoge lo que no debe aparecer en la interfaz.

| Término | Úsalo para | Evita |
|---|---|---|
| Limpieza | El apartado, con mayúscula inicial | «Limpiezas» como nombre del apartado |
| coche | Cada coche eléctrico que se limpia | vehículo, cochecito, auto |
| punto | Un elemento de la checklist | ítem, tarea, check, checklist (solo en el diseño, no en la app) |
| pide foto | Punto que exige foto para marcarse | requiere foto, con foto obligatoria |
| semana | El martes de la semana | jornada, turno |
| limpieza | La tarea de un coche en una semana | ficha (la ficha es la pantalla) |
| Marcar como limpio | Acción del empleado para enviar | Enviar, si no es la alternativa D5 |
| Enviada | Limpia y esperando revisión | entregada, subida |
| Pendiente | Sin enviar | por hacer (solo como cabecera de grupo «Por hacer») |
| Aprobar / Aprobada | Decisión del jefe | validar, dar el visto bueno, OK |
| Rechazar / Rechazada | Devolver con comentario | denegar, no aprobar |
| Retrasada | Marca visual de una pendiente o rechazada de un martes pasado | atrasada, caducada |
| Revisar / Por revisar | Acción y cola del jefe | validar |
| hecho | Un punto completado | OK, marcado, listo |
| Foto | Imagen de un punto | imagen, fotografía |
| jefe | El administrador de Limpieza, en textos dirigidos al empleado y en la revisión | Administrador (ese es el nombre del rol en Usuarios) |
| empleado de limpieza | Quien tiene el rol `limpieza` | operario, limpiador |

Nota de vocabulario: la app de almacén llama «Administrador» al rol `admin` en Usuarios y en el menú. Limpieza dice «jefe» en sus textos. Se mantienen los dos: el nombre del rol no cambia (ver sección 13, nota 6).

---

## 2. Navegación y apartados comunes

| Clave | Texto | Dónde aparece | Nota |
|---|---|---|---|
| `limpieza.nav.apartado` | Limpieza | Barra de escritorio, pestaña móvil, menú | Mismo nombre en todas partes. |
| `limpieza.nav.apartado.aria` | Limpieza, {n} por revisar | Nombre accesible del enlace, cuando n es mayor que 0 | Sin contador: «Limpieza». Sin `aria-live` en la barra (DISENO §5). |
| `limpieza.contador` | {n} / 9+ | Distintivo sobre el icono, la pestaña y «Revisar» | Oculto con 0. A partir de 10, «9+». |
| `limpieza.sub.semana` | Esta semana | Subnavegación de Limpieza | Nombre fijo de la ficha. Ver sección 13, nota 2. |
| `limpieza.sub.revisar` | Revisar | Subnavegación, solo admin | Con contador visible: «Revisar 3». Nombre accesible: «Revisar, 3 por revisar». |
| `limpieza.sub.historial` | Historial | Subnavegación (admin y limpieza) | |
| `limpieza.sub.gestion` | Gestión | Subnavegación, solo admin | |
| `limpieza.sub.aria` | Secciones de Limpieza | `aria-label` de la `nav` de subnavegación | |
| `limpieza.gestion.coches` | Coches | Segunda navegación de Gestión | |
| `limpieza.gestion.puntos` | Puntos de limpieza | Segunda navegación de Gestión | |
| `limpieza.logo.aria` | Verdnatura, Limpieza | `aria-label` del logo, rol `limpieza` | El admin conserva «Verdnatura, mapa de la nave». |
| `limpieza.menu.exportar` | Exportar | Menú ☰ en móvil, solo admin | Solo si se acepta D1. |
| `menu.contrasena` | Cambiar mi contraseña | Menú ☰ (ya existe) | Se muestra también al rol `limpieza` (D2). |
| `rol.limpieza.nombre` | Limpieza | `ROLES` en `src/usuarios/useUsuarios.ts`; pastilla del menú; selector de Usuarios | Texto del rol, no del apartado. |
| `rol.limpieza.texto` | Solo ve el apartado Limpieza de coches. | `ROLES.limpieza.texto`, pantalla Usuarios | Mismo formato que «Cuenta stock y crea o edita artículos.». |
| `limpieza.apagada.titulo` | Limpieza no está disponible | Pantalla de interruptor apagado (rol `limpieza`) | h1, foco inicial. |
| `limpieza.apagada.texto` | Este apartado está apagado ahora mismo. Si crees que es un error, habla con el jefe. | Idem | |
| `limpieza.apagada.salir` | Salir | Idem | Único control. |
| `comun.cargando` | Cargando… | Estado de carga, con `role="status"` | Igual que «Cargando…» en Artículos e Historial. |
| `comun.volver_a_probar` | Volver a probar | Error al cargar una lista o pantalla | |
| `comun.reintentar` | Reintentar | Error de una acción concreta (foto, punto, aprobación) | |
| `comun.cancelar` | Cancelar | Diálogos | Igual que en el resto de la app. |
| `comun.sin_conexion.banda` | Sin conexión. Lo que ves puede no estar al día. | Banda fija bajo la cabecera | En la ficha, ver `limpieza.ficha.sin_conexion`. |
| `comun.sin_conexion.boton` | Sin conexión | Botón desactivado por falta de red | |
| `comun.cerrar.aria` | Cerrar | Botón X de `Dialog` y `Sheet` | Hoy dice «Close» en inglés (ver sección 12). |

---

## 3. Esta semana (`/limpieza`)

> Desde el 2026-12-15 el título, el resumen y los textos de las tarjetas son los de la sección 16.

| Clave | Texto | Dónde | Nota |
|---|---|---|---|
| `limpieza.semana.titulo` | Martes 8 de diciembre | h1 | Fecha del martes en curso. |
| `limpieza.semana.resumen` | {n} de {m} coches limpios | Bajo el título, con barra de progreso | Pasa a «0 de 5 coches limpios» si no hay ninguno. `aria-label` de la barra: el mismo texto. |
| `limpieza.semana.aviso_revisar` | {n} limpiezas por revisar | Aviso enlazado, solo admin | Singular: «1 limpieza por revisar». |
| `limpieza.semana.aviso_revisar.boton` | Ir a revisar | Botón del aviso | Va a `/limpieza/revisar`. |
| `limpieza.semana.grupo.por_hacer` | Por hacer | h2 | |
| `limpieza.semana.grupo.enviadas` | Enviadas | h2 | |
| `limpieza.semana.grupo.aprobadas` | Aprobadas | h2 | |
| `limpieza.semana.aprobadas.ver` | Ver aprobadas ({n}) | Colapsable, si hay más de 3 | |
| `limpieza.semana.aprobadas.ocultar` | Ocultar aprobadas | Colapsable abierto | |
| `limpieza.tarjeta.progreso` | {n} de {m} hechos | Tarjeta de coche | |
| `limpieza.tarjeta.corregir` | Corregir | Tarjeta rechazada | Llamada a la acción, sin verbo de más. |
| `limpieza.tarjeta.enviada` | Enviada hoy a las 10:42 | Tarjeta enviada | Si es de otro día: «Enviada el 1 de diciembre a las 17:10». |
| `limpieza.tarjeta.aprobada` | Aprobada hoy a las 12:05 | Tarjeta aprobada | Mismo formato que enviada. |
| `limpieza.tarjeta.semana_pasada` | Martes 1 de diciembre | Tarjeta de una semana anterior | Solo si la semana no es la actual. |
| `limpieza.tarjeta.aria` | {coche} y, separadas por comas, las líneas que se ven en la tarjeta (sección 16) | Nombre accesible del enlace de la tarjeta | Ejemplo: «Coche 2, Retrasado, Martes 1 de diciembre, Seguir: 1 de 5». Una sin empezar, solo «Coche 4». |
| `limpieza.distintivo.pendiente` | Pendiente | Distintivo | |
| `limpieza.distintivo.enviada` | Enviada | Distintivo | Pastilla en tinta del rol administrador, sin token nuevo (DISENO §11.2; sección 13, nota 9). |
| `limpieza.distintivo.aprobada` | Aprobada | Distintivo | |
| `limpieza.distintivo.rechazada` | Rechazada | Distintivo | |
| `limpieza.distintivo.retrasada` | Retrasada | Distintivo visual | Solo en pendientes o rechazadas de un martes pasado (ver sección 13, nota 1). |
| `limpieza.semana.vacio.titulo` | Todavía no hay coches | Estado vacío, sin coches | |
| `limpieza.semana.vacio.texto.empleado` | Los da de alta el jefe. | Estado vacío, empleado | |
| `limpieza.semana.vacio.texto.admin` | Da de alta los coches para empezar a limpiar. | Estado vacío, admin | |
| `limpieza.semana.vacio.boton` | Añadir coche | Botón, solo admin | Va a Gestión con el diálogo de alta abierto. |
| `limpieza.semana.todo_limpio.titulo` | Todo limpio esta semana | Estado vacío, todo hecho | Sustituye a «Por hacer». |
| `limpieza.semana.todo_limpio.texto` | No queda nada por hacer. Lo enviado se revisa cuando el jefe pueda. | Idem | Sin botón. |
| `limpieza.semana.error.cargar` | No se ha podido cargar la semana. Vuelve a probar. | Aviso `role="alert"` | Botón «Volver a probar». |
| `limpieza.semana.error.preparar` | No se han preparado los coches de esta semana. Vuelve a probar. | Aviso `aviso` | Solo si no hay filas de este martes. Con filas, no se muestra nada. |
| `limpieza.semana.anuncio.cambio` | {coche}: {estado} | Región `aria-live="polite"` | Ejemplo: «Coche 3: rechazada». |

---

## 4. Ficha del coche (`/limpieza/ficha/:limpiezaId`)

> Desde el 2026-12-15 esta tabla vale para la ficha en solo lectura, los fallos y los avisos. Los textos del paso a paso están en la sección 16.

| Clave | Texto | Dónde | Nota |
|---|---|---|---|
| `limpieza.ficha.volver` | ‹ Esta semana | Enlace superior | `aria-label`: «Volver a Esta semana». |
| `limpieza.ficha.titulo` | Coche 3 | h1 | |
| `limpieza.ficha.subtitulo` | Martes 8 de diciembre | Bajo el título | |
| `limpieza.ficha.banda.rechazada.titulo` | El jefe la ha devuelto | Banda `role="note"`, peligro | |
| `limpieza.ficha.banda.rechazada.comentario` | «{comentario}» | Banda, texto del jefe | Se muestra tal cual lo escribió. |
| `limpieza.ficha.banda.rechazada.ayuda` | Corrige lo que indica y vuelve a enviarla. | Banda | Los puntos ya hechos se conservan. |
| `limpieza.ficha.banda.enviada` | Enviada hoy a las 10:42. Esperando revisión del jefe. | Banda neutra `bg-muted/40` (DISENO §11.5), solo lectura | Sin token nuevo (sección 13, nota 9). |
| `limpieza.ficha.banda.aprobada` | Aprobada por el jefe el martes 8 a las 12:05. | Banda `correcto`, solo lectura | |
| `limpieza.ficha.banda.ajena` | La limpió otra persona. No puedes cambiarla desde aquí. | Banda, solo lectura | Caso de quien mira una limpieza que no es suya. |
| `limpieza.ficha.progreso` | {n} de {m} hechos | Sobre la barra de progreso | |
| `limpieza.punto.pide_foto` | Pide foto | Etiqueta bajo el nombre del punto | |
| `limpieza.punto.hacer_foto` | Hacer foto | Botón con icono de cámara | `aria-label`: «Hacer foto de {punto}». |
| `limpieza.punto.repetir_foto` | Repetir foto | Botón, punto ya hecho con foto | `aria-label`: «Repetir foto de {punto}». |
| `limpieza.punto.subiendo` | Subiendo foto… | Estado del punto | |
| `limpieza.punto.error_foto` | No se ha subido la foto. | Estado del punto, `role="alert"` | Botón «Reintentar» con `aria-label` «Reintentar la foto de {punto}». La foto queda en memoria. |
| `limpieza.punto.error_guardar` | No se ha guardado. Vuelve a probar. | Estado del punto tras un fallo de casilla | Botón «Reintentar». El punto vuelve a su estado anterior. |
| `limpieza.punto.foto_borrada` | Foto borrada a los 90 días | Bajo el punto en la ficha y hueco de la foto en la revisión (fase 6) | Sin botón. Solo si es seguro que se borró (DISENO §13.2). |
| `limpieza.punto.foto_borrada.repetir` | Foto borrada a los 90 días. Hazla otra vez. | Bajo el punto, si la limpieza se puede corregir | Con «Hacer foto» al lado y «Falta: la foto de {punto}.» en el pie. |
| `limpieza.punto.sin_foto` | Hecho, sin foto | Bajo el punto, en solo lectura | Hoy pide foto, pero no la pedía cuando se hizo o no se puede saber. |
| `limpieza.punto.anuncio.hecho` | {punto}, hecho | Región `aria-live` al marcar | Y «{punto}, sin hacer» al desmarcar. |
| `limpieza.punto.anuncio.foto` | Foto de {punto} guardada | Región `aria-live` | |
| `limpieza.punto.miniatura.alt` | Foto de {punto} | `alt` de la miniatura en la ficha | La miniatura es un botón que abre la foto con `limpieza.foto.ampliar`. |
| `limpieza.ficha.enviar` | Marcar como limpio | Botón principal, barra inferior | `Button` `lg`, ancho completo. |
| `limpieza.ficha.enviar.enviando` | Enviando… | Texto del botón durante el envío | Es un estado de carga del botón: lleva puntos suspensivos. Sí se usan aquí, a diferencia de los demás botones. |
| `limpieza.ficha.falta.una` | Falta: {elemento}. | Línea sobre el botón, `aria-describedby` | Ejemplo: «Falta: la foto de Cristales.». |
| `limpieza.ficha.falta.varias` | Faltan: {lista}. | Idem | Ejemplo: «Faltan: Volante y la foto de Cristales.». |
| `limpieza.ficha.falta.elemento.punto` | {punto} | Elemento de la lista | Punto sin foto. |
| `limpieza.ficha.falta.elemento.foto` | la foto de {punto} | Elemento de la lista | Punto con foto pendiente. |
| `limpieza.ficha.guardando` | Guardando… | Línea sobre el botón | Desactiva el botón mientras haya un guardado en curso. |
| `limpieza.ficha.sin_conexion` | Sin conexión. Podrás enviarlo cuando vuelva la red. | Línea sobre el botón | Botón: «Sin conexión» (`comun.sin_conexion.boton`). |
| `limpieza.ficha.enviada.toast` | {coche} enviado al jefe | Toast de éxito | Luego se vuelve a Esta semana con el foco en la siguiente tarjeta. |
| `limpieza.ficha.enviar.error` | Mensaje de la tabla de errores (sección 6) | Aviso `role="alert"` encima del botón | Lo hecho se queda tal cual. |
| `limpieza.ficha.no_existe` | Esta limpieza no existe o no la puedes ver. | Estado de error | Botón «Volver a Esta semana». |
| `limpieza.ficha.error.cargar` | No se ha podido cargar el coche. Vuelve a probar. | Estado de error | Botón «Volver a probar». |
| `limpieza.ficha.sin_conexion.banda` | Sin conexión. Lo que marques se guarda cuando vuelva la red. No cierres la app. | Banda `aviso` | |
| `limpieza.ficha.tiempo_real.devuelta` | El jefe ha devuelto {coche}. Mira el comentario. | Región `aria-live` | Cuando el jefe rechaza con la ficha abierta. |

---

## 5. Cola de revisión del jefe (`/limpieza/revisar`)

### 5.1 Lista

| Clave | Texto | Dónde | Nota |
|---|---|---|---|
| `limpieza.revision.titulo` | Por revisar ({n}) | h1 | Con n = 0, ver estado vacío. |
| `limpieza.revision.grupo.tuyas` | Las tuyas | h2 del grupo al final | |
| `limpieza.revision.grupo.tuyas.ayuda` | Las revisa otro administrador. | Bajo el h2 | |
| `limpieza.revision.tarjeta` | {coche} · martes {fecha} | Título de la tarjeta | Ejemplo: «Coche 2 · martes 1 de diciembre». |
| `limpieza.revision.tarjeta.linea` | Enviada hoy a las 10:42 · {n} fotos | Línea bajo el título | «1 foto» en singular. |
| `limpieza.revision.tarjeta.tuya` | Tuya | Distintivo en las que limpió quien mira | Ver sección 13, nota 1: sin «Retrasada» en las enviadas. |
| `limpieza.revision.tarjeta.aria` | {coche}, martes {fecha}, enviada {cuando}, {n} fotos | Nombre accesible del enlace | |
| `limpieza.revision.vacio.titulo` | No hay nada por revisar | Estado vacío | |
| `limpieza.revision.vacio.texto` | Cuando alguien envíe una limpieza, aparecerá aquí. | Estado vacío | |
| `limpieza.revision.vacio.enlace` | Ver Esta semana | Enlace secundario | |
| `limpieza.revision.vacio.solo_tuyas` | Solo quedan limpiezas tuyas. Las revisa otro administrador. | Estado vacío con grupo «Las tuyas» | |
| `limpieza.revision.error.cargar` | No se ha podido cargar la revisión. Vuelve a probar. | Estado de error | Botón «Volver a probar». |
| `limpieza.revision.anuncio.nueva` | {coche} enviado. Ya está en la lista. | Región `aria-live` | Cuando llega una limpieza en tiempo real. |

### 5.2 Revisión de un coche (`/limpieza/revisar/:limpiezaId`)

| Clave | Texto | Dónde | Nota |
|---|---|---|---|
| `limpieza.revision.volver` | ‹ Por revisar | Enlace superior | `aria-label`: «Volver a Por revisar». |
| `limpieza.revision.contador` | {n} de {m} | Arriba a la derecha | Ejemplo: «1 de 3». |
| `limpieza.revision.coche.titulo` | Coche 2 | h1 | |
| `limpieza.revision.cabecera` | Martes 1 de diciembre · Limpió: empleado de limpieza · Enviada el 1 de diciembre a las 17:10 | Bajo el título | En móvil, en dos líneas. |
| `limpieza.revision.punto.titulo` | Cristales | h2 por cada punto con foto | Solo el nombre del punto. |
| `limpieza.revision.sin_foto` | Puntos sin foto, hechos: {lista}. | Bajo las fotos | Ejemplo: «Puntos sin foto, hechos: Asientos y Volante.». Sin línea si no hay ninguno. |
| `limpieza.revision.aprobar` | Aprobar | Botón principal, barra inferior | |
| `limpieza.revision.rechazar` | Rechazar | Botón `outline` normal, barra inferior | El destructivo es solo `limpieza.rechazo.confirmar`, en el diálogo. |
| `limpieza.revision.tuya.aviso` | La limpiaste tú. La tiene que revisar otro administrador. | Encima de la barra, `aria-describedby` | Los dos botones quedan desactivados. La cuenta del creador ve otro texto (sección 17). |
| `limpieza.revision.espera` | Aprobada. Se guarda en unos segundos. | Encima de la barra | Si se vuelve a un coche aprobado que aún se puede deshacer. |
| `limpieza.revision.revisada` | Esta limpieza ya no está por revisar. | Banda neutra, sin barra | Al abrir una ya aprobada o rechazada. |
| `limpieza.revision.sin_conexion` | Sin conexión. Podrás revisarla cuando vuelva la red. | Encima de la barra | Botón: «Sin conexión» (`comun.sin_conexion.boton`). |
| `limpieza.revision.punto.baja` | {punto} (punto ya no activo) | Título de la foto y línea de puntos sin foto | Punto dado de baja con resultado guardado. |
| `limpieza.revision.toast.aprobada` | {coche} aprobado | Toast tras aprobar, con «Deshacer» | Decisión D3 (sección 11). |
| `limpieza.revision.toast.rechazada` | {coche} devuelto al empleado de limpieza | Toast tras rechazar | |
| `limpieza.revision.error.aprobar` | No se ha aprobado {coche}. {motivo} | Toast, 10 segundos | `{motivo}` es el mensaje de la sección 8. Ya se está en el coche siguiente. |
| `limpieza.revision.error.rechazar` | No se ha rechazado. {motivo} | `role="alert"` dentro del diálogo | El comentario no se pierde. |
| `limpieza.revision.error.rechazar.fuera` | No se ha rechazado {coche}. {motivo} | Toast, 10 segundos | Si ya se ha salido de la revisión o la limpieza se ha vuelto a enviar. |
| `limpieza.revision.foto.error` | No se ha podido cargar la foto. | Hueco de foto en la revisión y miniatura de la ficha | Botón «Reintentar» (`aria-label`: «Reintentar la foto de {punto}»). Mientras, «Cargando…». |
| `limpieza.revision.foto.alt` | {punto}, {coche}, martes {fecha} | `alt` de la foto en la página y en el diálogo | Ejemplo: «Cristales, Coche 2, martes 1 de diciembre». |
| `limpieza.foto.ampliar` | Ampliar la foto de {punto} | `aria-label` del hueco de foto en la revisión y del botón de la miniatura en la ficha | Abre la foto en `ui/dialog`. Compartida por las dos pantallas. |
| `limpieza.revision.visor.titulo` | {punto} | Título visible del `ui/dialog` de la foto | Reutiliza `limpieza.revision.punto.titulo` (mismo texto). |
| `limpieza.revision.visor.posicion` | Foto {n} de {m} | `DialogDescription` del diálogo | Solo si hay más de una foto. Ejemplo: «Foto 2 de 3». |
| `limpieza.revision.visor.anterior` | Foto anterior | `aria-label` de los `Button outline` del pie del diálogo de la foto | El texto no cambia. |
| `limpieza.revision.visor.siguiente` | Foto siguiente | `aria-label` de los `Button outline` del pie del diálogo de la foto | El texto no cambia. |
| `limpieza.revision.visor.cerrar` | Cerrar | X normal de `ui/dialog` | Misma clave que `comun.cerrar.aria`. Al cerrar, el foco vuelve a la foto que lo abrió. |
| `limpieza.revision.anuncio.revisada` | {coche} ya revisado por otro administrador | Región `aria-live` | Cuando otro admin la revisa mientras está abierta. |

### 5.3 Diálogo de rechazo

| Clave | Texto | Dónde | Nota |
|---|---|---|---|
| `limpieza.rechazo.titulo` | Rechazar la limpieza de {coche} | Título del `Dialog` | |
| `limpieza.rechazo.descripcion` | El empleado verá este comentario y podrá corregir la limpieza y volver a enviarla. | Descripción | |
| `limpieza.rechazo.etiqueta` | Qué hay que corregir | `Label` del `Textarea` | |
| `limpieza.rechazo.placeholder` | Por ejemplo: los cristales de la puerta siguen sucios. | Placeholder del `Textarea` | El placeholder no sustituye a la etiqueta. |
| `limpieza.rechazo.ayuda` | Escribe qué hay que corregir para poder rechazarla. | Bajo el campo, visible mientras esté vacío | `aria-describedby` del campo. |
| `limpieza.rechazo.cancelar` | Cancelar | Botón | `comun.cancelar`. |
| `limpieza.rechazo.confirmar` | Rechazar | Botón destructivo | Desactivado con el texto vacío (sin contar espacios). |

---

## 6. Historial de Limpieza (`/limpieza/historial`)

| Clave | Texto | Dónde | Nota |
|---|---|---|---|
| `limpieza.historial.titulo` | Historial de Limpieza | h1 | |
| `limpieza.historial.filtro.coche` | Coche | Nombre accesible del `Select` | Oculta: no se ve en pantalla. |
| `limpieza.historial.filtro.coche.todos` | Todos los coches | Primera opción | |
| `limpieza.historial.filtro.coche.baja` | {coche} (de baja) | Opción de un coche dado de baja | |
| `limpieza.historial.filtro.mes` | Mes | Nombre accesible del `Select` | Oculta: no se ve en pantalla. Por defecto, el mes en curso. |
| `limpieza.historial.filtro.mes.valor` | Diciembre 2026 | Opción de mes | Formato «{mes} {año}». |
| `limpieza.historial.filtro.estado` | Estado | Etiqueta del grupo de chips | |
| `limpieza.historial.chip.todos` | Todos | Chip | |
| `limpieza.historial.chip.pendientes` | Pendientes | Chip | |
| `limpieza.historial.chip.enviadas` | Enviadas | Chip | |
| `limpieza.historial.chip.aprobadas` | Aprobadas | Chip | |
| `limpieza.historial.chip.rechazadas` | Rechazadas | Chip | |
| `limpieza.historial.grupo` | Martes {fecha} | h2, uno por cada martes | Ejemplo: «Martes 8 de diciembre». |
| `limpieza.historial.fila.limpio` | Limpió: {autor} · {fecha}, {hora} | Línea de la fila | `{autor}` viene de `limpieza_eventos.autor`. Ejemplo: «Limpió: empleado de limpieza · 8 de diciembre, 10:42». |
| `limpieza.historial.fila.reviso` | Revisó: {autor} · {fecha}, {hora} | Línea de la fila | |
| `limpieza.historial.fila.misma_persona` | La limpió y la revisó la misma persona | Línea bajo «Revisó» | En inglés: «Cleaned and reviewed by the same person». Solo aprobada o rechazada. |
| `limpieza.historial.fila.sin_revisar` | Sin revisar | Línea de la fila | Cuando sigue enviada. |
| `limpieza.historial.fila.comentario` | «{comentario}» | Último comentario, si lo hay | |
| `limpieza.historial.eventos.ver` | Ver eventos | Colapsable de la fila | `aria-label`: «Ver eventos de {coche}». Cambiado en el paso 5.3 (antes «Ver los eventos de {coche}») para que el nombre accesible empiece por el texto visible (WCAG 2.5.3). |
| `limpieza.historial.eventos.ocultar` | Ocultar eventos | Colapsable abierto | `aria-label`: «Ocultar eventos de {coche}». |
| `limpieza.historial.evento` | {accion} · {autor} · {fecha}, {hora} | Línea de cada evento | `{accion}` es Enviada, Aprobada, Rechazada o, desde M5, Reasignada; va en su distintivo (DISENO §12.3). Hoy: «hoy, 10:42». Debajo, el comentario: el de un rechazo entre comillas angulares; el de una reasignación («Reasignada de {persona} a {persona}», lo escribe la base de datos), tal cual. |
| `limpieza.distintivo.reasignada` | Reasignada | Distintivo del evento y de la fila de una limpieza reasignada | Pastilla neutra, sin token nuevo (DISENO §11.2 y §12.3). |
| `limpieza.historial.autor.vacio` | Sin nombre | En lugar de `{autor}` si el evento no lo trae | Mismo texto que el historial del almacén. |
| `limpieza.historial.anuncio` | {n} limpiezas / 1 limpieza | Región `aria-live` al cambiar un filtro | Si hay más páginas: «30 limpiezas o más». Sin resultados: `limpieza.historial.vacio.filtros`. |
| `limpieza.historial.ver_limpieza` | Ver la limpieza | Enlace de la fila | `aria-label`: «Ver la limpieza de {coche}, martes {fecha}». Abre la ficha en solo lectura. |
| `limpieza.historial.ver_mas` | Ver más | Botón de paginación | Como en el historial del almacén. |
| `limpieza.historial.vacio` | Todavía no hay limpiezas en el historial. | Estado vacío sin filtros | |
| `limpieza.historial.vacio.filtros` | No hay limpiezas que coincidan con los filtros. | Estado vacío con filtros | |
| `limpieza.historial.vacio.quitar` | Quitar filtros | Botón del estado vacío | |
| `limpieza.historial.error` | No se ha podido cargar el historial. Vuelve a probar. | Estado de error | Botón «Volver a probar». |

---

## 7. Gestión de coches y puntos (`/limpieza/gestion`, solo admin)

| Clave | Texto | Dónde | Nota |
|---|---|---|---|
| `limpieza.gestion.titulo` | Gestión de Limpieza | h1 | Ver sección 13, nota 3. |
| `limpieza.gestion.coches.anadir` | Añadir coche | Botón principal de la vista Coches | |
| `limpieza.gestion.coches.de_baja` | De baja | h2 del grupo | |
| `limpieza.gestion.coches.opciones` | Opciones de {coche} | `aria-label` del botón de la fila | |
| `limpieza.gestion.coches.menu.editar` | Editar | Opción del menú de la fila | |
| `limpieza.gestion.coches.menu.baja` | Dar de baja | Opción del menú | |
| `limpieza.gestion.coches.menu.alta` | Volver a dar de alta | Opción del menú de un coche de baja | |
| `limpieza.gestion.coches.subir` | Subir | Botón con icono | `aria-label`: «Subir {coche}». |
| `limpieza.gestion.coches.bajar` | Bajar | Botón con icono | `aria-label`: «Bajar {coche}». |
| `limpieza.gestion.coches.dialogo.nuevo` | Añadir coche | Título del diálogo de alta | |
| `limpieza.gestion.coches.dialogo.editar` | Editar {coche} | Título del diálogo de edición | |
| `limpieza.gestion.coches.campo.nombre` | Nombre | `Label` | Ayuda: «Así aparece en las listas.». |
| `limpieza.gestion.coches.campo.alias` | Alias (opcional) | `Label` | Ayuda: «Un nombre interno corto. No escribas matrículas reales.». |
| `limpieza.gestion.coches.campo.notas` | Notas (opcional) | `Label` | |
| `limpieza.gestion.coches.guardar.nuevo` | Añadir coche | Botón del diálogo de alta | |
| `limpieza.gestion.coches.guardar.editar` | Guardar cambios | Botón del diálogo de edición | |
| `limpieza.gestion.coches.error.nombre` | Escribe el nombre del coche. | Error de validación bajo el campo | |
| `limpieza.gestion.coches.error.guardar` | No se ha podido guardar. Revisa los datos y vuelve a probar. | `Aviso` dentro del diálogo | El diálogo no se cierra ni se vacía. |
| `limpieza.gestion.coches.baja.titulo` | ¿Dar de baja {coche}? | Título del `AlertDialog` | |
| `limpieza.gestion.coches.baja.texto` | Deja de salir en las semanas siguientes. Su historial se conserva. | Descripción | |
| `limpieza.gestion.coches.baja.texto.abierta` | Tiene {n} limpiezas sin enviar, que dejan de salir en Esta semana. | Añadido solo si hay limpiezas sin enviar, de cualquier martes | Singular: «Tiene 1 limpieza sin enviar, que deja de salir en Esta semana.». Ver D6. |
| `limpieza.gestion.coches.baja.confirmar` | Dar de baja | Botón del `AlertDialog` | |
| `limpieza.gestion.coches.baja.cancelar` | Cancelar | Botón | |
| `limpieza.gestion.coches.toast.anadido` | {coche} añadido | Toast | |
| `limpieza.gestion.toast.editado` | Cambios guardados | Toast al editar un coche o un punto | |
| `limpieza.gestion.coches.toast.baja` | {coche} dado de baja | Toast | |
| `limpieza.gestion.coches.toast.alta` | {coche} vuelve a salir en Esta semana | Toast | |
| `limpieza.gestion.coches.vacio.titulo` | Todavía no hay coches. | Estado vacío | |
| `limpieza.gestion.coches.vacio.boton` | Añadir el primer coche | Botón del estado vacío | |
| `limpieza.gestion.puntos.selector` | Qué puntos ver | `Label` del `Select` | |
| `limpieza.gestion.puntos.selector.comunes` | Comunes a todos los coches | Opción | |
| `limpieza.gestion.puntos.selector.propios` | Propios de {coche} | Opción por coche | |
| `limpieza.gestion.puntos.anadir` | Añadir punto | Botón principal | |
| `limpieza.gestion.puntos.heredados` | Estos puntos también le tocan: | Lista gris, bajo los propios de un coche | Sin editar aquí. |
| `limpieza.gestion.puntos.dialogo.nuevo` | Añadir punto | Título | |
| `limpieza.gestion.puntos.dialogo.editar` | Editar punto | Título | |
| `limpieza.gestion.puntos.campo.nombre` | Nombre del punto | `Label` | |
| `limpieza.gestion.puntos.campo.foto` | Pide foto | `Label` del `Switch` | |
| `limpieza.gestion.puntos.campo.foto.ayuda` | El empleado tiene que hacer una foto para marcar este punto. | Ayuda del `Switch` | |
| `limpieza.gestion.puntos.campo.aplica` | Se aplica a | `Label` del `Select` | Opciones: «Todos los coches» y «{coche}». |
| `limpieza.gestion.puntos.campo.aplica.todos` | Todos los coches | Opción | |
| `limpieza.gestion.puntos.guardar.nuevo` | Añadir punto | Botón del diálogo | |
| `limpieza.gestion.puntos.guardar.editar` | Guardar cambios | Botón del diálogo | |
| `limpieza.gestion.puntos.error.nombre` | Escribe el nombre del punto. | Error de validación | |
| `limpieza.gestion.puntos.campo.aplica.vacio` | Elige un coche | `placeholder` del `Select` | Solo si el coche elegido se ha dado de baja con el diálogo abierto (R3). |
| `limpieza.gestion.puntos.error.aplica` | Ese coche ya está de baja. Elige otro. | Error de validación, bajo «Se aplica a» | No se guarda y lo escrito se conserva (R3). |
| `limpieza.gestion.puntos.aplica.fijo` | Para cambiarlo, da de baja este punto y añade otro. | Bajo «Se aplica a», al editar | A qué coche se aplica no se cambia. |
| `limpieza.gestion.puntos.baja.titulo` | ¿Dar de baja {punto}? | Título del `AlertDialog` | |
| `limpieza.gestion.puntos.baja.texto` | Deja de pedirse en las limpiezas que aún no se han enviado. Lo ya hecho se conserva. | Descripción | |
| `limpieza.gestion.puntos.toast.baja` | {punto} dado de baja | Toast | |
| `limpieza.gestion.puntos.toast.alta` | {punto} vuelve a la lista | Toast | |
| `limpieza.gestion.puntos.foto.si` | {punto} pide foto | Toast al activar el `Switch` | |
| `limpieza.gestion.puntos.foto.no` | {punto} ya no pide foto | Toast al desactivarlo | |
| `limpieza.gestion.puntos.aviso` | Los cambios afectan a las limpiezas que aún no se han enviado. Las enviadas no cambian. | Aviso fijo en la vista | |
| `limpieza.gestion.puntos.vacio.propios` | Este coche no tiene puntos propios. Le tocan los comunes. | Estado vacío en «Propios de» | |
| `limpieza.gestion.puntos.vacio.comunes` | Todavía no hay puntos. Sin puntos, los coches no se pueden marcar como limpios. | Estado vacío en «Comunes» | |
| `limpieza.gestion.puntos.vacio.boton` | Añadir punto | Botón del estado vacío | |
| `limpieza.gestion.error.cargar` | No se han podido cargar los coches. Vuelve a probar. | Estado de error | |

---

## 8. Errores de la base de datos y de la conexión

Estos son los mensajes que la app muestra cuando algo falla al guardar. **La app no muestra nunca el texto que devuelve la base de datos ni el de Storage**: los traduce con esta tabla. La base de datos envía el código en `error.hint` (lo lee supabase-js); si no hay hint, la app decide por el SQLSTATE (nota 4 de abajo). La lista de códigos de la base de datos está fijada por la auditoría de seguridad. Todos los mensajes se pueden leer solos, sin prefijo.

| Código | Origen | Cuándo ocurre | Texto que se muestra |
|---|---|---|---|
| `sin_permiso` | hint | Una negativa de permisos que la base de datos señala con código (también los 42501 de RLS, nota 3) | No tienes permiso para hacer esto. Si crees que es un error, habla con el jefe. |
| `ya_revisada` | hint | Otro administrador ya ha aprobado o rechazado la limpieza | Otro administrador ya la ha revisado. La lista se ha actualizado. |
| `reenviada` | cliente | Aprobar o rechazar un envío que ya no es el último: la limpieza se ha vuelto a enviar (0 filas y sigue enviada) | La limpieza se ha vuelto a enviar. Revísala otra vez. |
| `no_pendiente` | hint | Enviar o corregir una limpieza que ya no está pendiente ni rechazada | Esta limpieza ya no se puede enviar. La lista se ha actualizado. |
| `no_suya` | hint | Tocar una limpieza que hizo otra persona | Esta limpieza la ha hecho otra persona. Si esa persona ya no está, pide al jefe que te la reasigne. |
| `no_existe` | hint | Reasignar una limpieza que ya no existe (solo `reasignar_limpieza`) | Esta limpieza ya no existe. La lista se ha actualizado. |
| `no_rechazada` | hint | Reasignar una limpieza que no está rechazada | Solo se puede reasignar una limpieza rechazada. La lista se ha actualizado. |
| `autor_activo` | hint | Reasignar una limpieza cuyo autor sigue con acceso a Limpieza | Quien hizo esta limpieza sigue teniendo acceso. Tiene que corregirla esa persona. |
| `persona_invalida` | hint | Reasignarla a alguien sin la cuenta activa o sin rol de Limpieza ni de administrador | Elige a alguien con acceso a Limpieza y con la cuenta activa. |
| `es_revisor` | hint | Reasignarla a quien la rechazó | Quien rechazó esta limpieza no puede quedársela. Elige a otra persona. |
| `sin_puntos` | hint | Enviar un coche que no tiene puntos de limpieza activos | Este coche no tiene puntos de limpieza activos y no se puede enviar. Avisa al jefe. |
| `incompleta` | hint | Enviar con algún punto sin marcar, o con una foto que pide el punto y falta en el almacenamiento | Faltan puntos o fotos por completar. Revísalos y vuelve a intentarlo. |
| `propia` | hint | El jefe intenta aprobar o rechazar una limpieza que él mismo hizo | No puedes aprobar ni rechazar una limpieza que hiciste tú. La tiene que revisar otro administrador. |
| `sin_comentario` | hint | Rechazar sin escribir el comentario | Escribe qué hay que corregir para poder rechazarla. |
| `cerrada` | hint | Cambiar resultados o fotos de una limpieza ya enviada o aprobada | Esta limpieza ya está enviada o aprobada y no admite cambios. |
| `foto_invalida` | hint | La foto no pertenece a esta limpieza | Esta foto no corresponde a esta limpieza. Vuelve a hacerla desde la ficha del coche. |
| `formato_foto` | Storage (sin hint) | El tipo de foto no está admitido (no jpeg ni webp, por ejemplo HEIC en un ordenador). Storage responde 415 | Este formato de foto no vale. Hazla con la cámara del móvil. |
| `tamano_foto` | Storage (sin hint) | La foto supera el límite del bucket (10 MB). Storage responde 413 | La foto es demasiado grande. Vuelve a hacerla con la cámara del móvil. |
| `sin_conexion` | cliente | La petición no llega al servidor | Sin conexión. No se ha guardado nada. Vuelve a intentarlo cuando vuelva la red. |
| `desconocido` | cualquiera | Cualquier otro fallo, o un SQLSTATE sin traducción | Algo no ha funcionado. Vuelve a probar en un momento. Si vuelve a pasar, avisa al jefe. |

Uso: en la ficha, el mensaje aparece sobre el botón «Marcar como limpio» con el prefijo visible «No se ha enviado.» solo si cabe; si no, va solo. En la revisión, con «No se ha aprobado.» o «No se ha rechazado.». Lo hecho no se pierde en ningún caso.

**Lo que la base de datos no puede señalar** (la app lo resuelve en el cliente):

1. **Un cambio que la RLS deja en 0 filas no da error.** La app pide `.select()` después de cada escritura y, si vuelve vacío, trata el caso así: en la ficha y en la revisión, `no_suya` si la limpieza no es de quien la toca; `ya_revisada` si ya no está enviada porque otro la revisó y `reenviada` si sigue enviada pero con otra hora de envío. En la lista de Esta semana, un vacío se trata como «ya no se puede enviar» (`no_pendiente`) y se refresca.
2. **`formato_foto` y `tamano_foto` no vienen de `error.hint`.** Llegan del servicio de Storage, con el código 415 (tipo no admitido) o 413 (tamaño). La app los traduce a su texto por el código HTTP.
3. **Las violaciones de RLS llegan como 42501** y se traducen siempre a `sin_permiso`. No hace falta un hint para ellas.
4. **Sin hint, manda el SQLSTATE.** Si la base de datos no envía hint, la app mira el código de error: 23514 con la restricción `limpiezas_rechazo_con_comentario` es `sin_comentario`; 23514 con `limpiezas_nadie_se_revisa` es `propia`. Cualquier otro caso, `desconocido`.

---

## 9. Confirmaciones, avisos de cambios y diálogos

| Clave | Texto | Dónde | Nota |
|---|---|---|---|
| `limpieza.salir.titulo` | ¿Salir sin guardar? | `AlertDialog` al salir de la ficha con un guardado en curso o fallido | Mismo texto que en la cabecera de Nave. |
| `limpieza.salir.texto` | Hay algo que todavía no se ha guardado. Si sales ahora, se puede perder. | Descripción | |
| `limpieza.salir.seguir` | Seguir editando | Botón por defecto, con el foco | Mismo texto que en Nave. |
| `limpieza.salir.confirmar` | Salir sin guardar | Botón de salida | |
| `limpieza.salir.beforeunload` | (sin texto propio) | Al cerrar o recargar la pestaña | El navegador muestra su propio aviso. No se personaliza. |
| `limpieza.baja.*` | Ver sección 7 | Baja de un coche | Confirmación con «Dar de baja». |
| `limpieza.rechazo.*` | Ver sección 5.3 | Rechazo con comentario | Es el único diálogo que pide texto antes de actuar. |
| Aprobar | Ver decisión D3 | Sección 11 | |
| Enviar | Ver decisión D5 | Sección 11 | |

No hay confirmación para borrar fotos: se hace de forma automática a los 90 días (fase 6) y no se pide nada al jefe.

---

## 10. Atributos accesibles, `title` y `alt`

| Dónde | Texto | Atributo | Nota |
|---|---|---|---|
| Enlace de la barra y pestaña | Limpieza, {n} por revisar | Nombre accesible | Sin contador: «Limpieza». |
| Distintivo del contador | {n} o 9+ | Oculto a lectores (`aria-hidden`) | El número va en el nombre del enlace. |
| Subnavegación | Secciones de Limpieza | `aria-label` de `nav` | `aria-current="page"` en la activa. |
| Logo (rol `limpieza`) | Verdnatura, Limpieza | `aria-label` | |
| Tarjeta de coche | Ver `limpieza.tarjeta.aria` | Nombre del enlace | Toda la tarjeta es el enlace. |
| Casilla de un punto | El nombre del punto (visible) | `label` asociada | No hace falta texto extra. |
| Botón de foto | Hacer foto de {punto} / Repetir foto de {punto} | `aria-label` | |
| Miniatura de foto en la ficha | Foto de {punto} | `alt` | |
| Foto grande de la revisión | {punto}, {coche}, martes {fecha} | `alt` | |
| Diálogo de la foto | Foto anterior / Foto siguiente | `aria-label` de los `Button outline` del pie del diálogo | |
| Línea «Falta» | Vinculada al botón | `aria-describedby` | No usar `title`: no se ve en el móvil. |
| Botón «Marcar como limpio» desactivado | Su motivo va en la línea de «Falta» | `aria-describedby` | |
| Menú de un coche (Gestión) | Opciones de {coche} | `aria-label` del botón | |
| Subir y bajar | Subir {coche} / Bajar {coche} | `aria-label` | |
| Cerrar un diálogo | Cerrar | `aria-label` o texto oculto | Sustituye al «Close» de `ui/dialog` y `ui/sheet`. |
| Icono de carga | Cargando… | Texto oculto con `role="status"` | |
| Enlace «Volver» | Volver a {destino} | `aria-label` | Visible: «‹ {destino}». |

Regla de `title`: solo en los botones de icono que no tienen texto visible, y sin decir nada que no diga el `aria-label`.

---

## 11. Decisiones D1 a D6 (pendientes de Alberto)

Para cada una: el texto de la propuesta recomendada y la alternativa. Marcado con **[Recomendada]** y **[Alternativa]**.

### D1. Móvil del administrador: Limpieza en la rejilla de 5

- **[Recomendada]** Pestaña «Limpieza» en lugar de «Exportar». «Exportar» pasa al menú ☰ solo en móvil.
  - Pestaña: «Limpieza» (`limpieza.nav.apartado`), con su contador.
  - Menú ☰ en móvil: «Exportar» (`limpieza.menu.exportar` sirve de modelo; la clave real es `menu.exportar`).
- **[Alternativa]** Rejilla de 6 columnas. El texto no cambia: pestaña «Limpieza» y «Exportar» en la barra. Solo cambia el número de pestañas.

### D2. Menú ☰ del empleado

- **[Recomendada]** Se muestra «Cambiar mi contraseña» (`menu.contrasena`), además de tema, instalar y salir.
- **[Alternativa]** Se quita la opción. El texto que lo sustituye, en la ayuda del menú o en la pantalla de acceso:
  - «Si olvidas la contraseña, pide al jefe que te ponga una nueva.»

### D3. Aprobar sin confirmación

- **[Recomendada]** Aprobar sin diálogo, con deshacer durante 5 segundos. La escritura se hace al acabar ese tiempo, así que «aprobada» sigue siendo definitiva.
  - Toast: «{coche} aprobado» con el botón «Deshacer».
  - Si se deshace: toast «Aprobación cancelada. {coche} sigue por revisar.».
- **[Alternativa A]** Diálogo antes de aprobar.
  - Título: ¿Aprobar la limpieza de {coche}?
  - Descripción: Una vez aprobada, no se puede deshacer.
  - Botones: Cancelar / Aprobar.
- **[Alternativa C]** Sin confirmación ni deshacer. Solo el toast «{coche} aprobado».

### D4. Qué cuenta el contador

- **[Recomendada]** Solo las enviadas que este jefe puede revisar. El texto no cambia: «Limpieza, {n} por revisar».
- **[Alternativa]** Todas las enviadas. El mismo texto, con el número que incluya también las suyas.

### D5. Enviar sin confirmación

- **[Recomendada]** «Marcar como limpio» envía directamente. Toast: «{coche} enviado al jefe».
- **[Alternativa]** Diálogo antes de enviar.
  - Título: ¿Enviar {coche} al jefe?
  - Descripción: Lo revisará el jefe. Si algo está mal, lo devolverá con un comentario.
  - Botones: Cancelar / Enviar al jefe.

### D6. Coches dados de baja con una limpieza sin enviar

- **[Recomendada]** Dejan de salir en Esta semana y en el contador. Quedan en el historial con la marca «de baja». Texto del diálogo de baja: ver `limpieza.gestion.coches.baja.texto.abierta`.
- **[Alternativa]** Siguen saliendo, con la marca «De baja», hasta que alguien las envíe.
  - Texto del diálogo de baja: «La limpieza de este martes sigue en Esta semana hasta que se envíe.».
  - Distintivo en la tarjeta: «De baja».

---

## 12. Textos fuera de Limpieza que afectan a Limpieza

Estos son cambios de otros apartados que Limpieza necesita. No se tocan en este documento.

| Texto | Dónde | Cambio propuesto | Quién |
|---|---|---|---|
| «Close» (texto oculto) | `src/components/ui/dialog.tsx`, `src/components/ui/sheet.tsx` | «Cerrar» | `ingeniero-frontend` (fase 3) |
| `ROLES` | `src/usuarios/useUsuarios.ts` | Añadir `limpieza` (ver `rol.limpieza.*`) | `ingeniero-frontend` (paso 3.2) |
| Aviso de error con `err.message` | Varios apartados (Nave, Artículos, Exportar) | Limpieza no copia ese patrón; usa la tabla de la sección 8 | Todos los agentes de Limpieza |

---

## 13. Notas de consistencia y pendiente antes de la fase 3

Diferencias entre `DISENO.md` y `FICHA.md` que se han resuelto aquí, y que conviene confirmar:

1. **«Retrasada» en enviadas.** `DISENO.md` §4.1 marca «Retrasada» en una enviada del martes 1. La FICHA (§4) la define solo para pendientes o rechazadas. Aquí se sigue la FICHA: las enviadas no llevan «Retrasada» (la fecha ya dice el día). Confirmada por `disenador-ux`: ninguna enviada lleva «Retrasada».
2. **«Esta semana» en la subnavegación.** Son 11 caracteres; `DISENO.md` pedía unos 10. Se mantiene el nombre de la FICHA. Si no cabe en una línea a 375 px, se admiten dos líneas; no se acorta.
3. **Hora de envío.** `DISENO.md` escribía «Enviada hoy 10:42» (§2.1) y «Enviada hoy a las 10:42» (§3.4). Unificado: «Enviada hoy a las 10:42», también en las listas. «Ayer» se sustituye por la fecha.
4. **Título de Gestión.** `DISENO.md` usa «Gestión». Se propone «Gestión de Limpieza», igual que «Historial de Limpieza», para que el h1 diga de qué apartado es.
5. **Reintentar y volver a probar.** Se usan dos verbos distintos (sección 0). `DISENO.md` mezclaba «Reintentar» y «Volver a probar» en la misma pantalla.
6. **«Jefe» y «Administrador».** Limpieza habla del «jefe». La app de almacén llama «Administrador» al rol en Usuarios y en el menú. Se mantiene el nombre del rol. Si Alberto prefiere «Jefe» también en el menú, es un cambio de `ROLES`, no de Limpieza.
7. **Códigos de error.** Fijados por la auditoría de seguridad y aplicados en la sección 8. Cada `RAISE EXCEPTION` lleva un mensaje en español y un código estable en `HINT` (llega como `error.hint` en supabase-js). La app traduce el código y no muestra el mensaje de la base de datos. Los nuevos son `sin_puntos` y `foto_invalida`. Con M5 (reasignar una rechazada, 2026-12-09) se añaden `no_existe`, `no_rechazada`, `autor_activo`, `persona_invalida` y `es_revisor`. Hecho en el paso 5.3: el botón «Reasignar», el selector de persona y la etiqueta «Reasignada» del historial (sección 14 y DISENO §12).
8. **Aprobar y la FICHA.** La FICHA dice que «aprobada» es definitiva (propuesta). Con D3 recomendada (deshacer de 5 segundos), eso se cumple solo si la escritura se hace al acabar ese tiempo. Confirmar en D3.
9. **Color de «Enviada».** Sin token nuevo. El distintivo «Enviada» va en la pastilla en tinta del rol administrador (DISENO §11.2) y la banda de la ficha es neutra, `bg-muted/40` (DISENO §11.5). El texto no cambia en ningún sitio.

Pendiente antes de la fase 3:

- Alberto decide D1 a D6 (sección 11). Si no responde, se implementan las recomendadas.
- Quien implemente cambia el «Close» de `ui/dialog` y `ui/sheet` por «Cerrar» (sección 12).

---

## 14. Reasignar una limpieza rechazada (M5)

Añadida por el agente `limpieza` en el paso 5.3 (2026-12-09). Diseño en `docs/limpieza/DISENO.md` §12. Los errores de `reasignar_limpieza()` ya estaban en la sección 8 (`no_existe`, `no_rechazada`, `autor_activo`, `persona_invalida`, `es_revisor` y `sin_permiso`). Datos de ejemplo inventados.

| Clave | Texto | Dónde | Nota |
|---|---|---|---|
| `limpieza.reasignar.aviso` | Quien hizo esta limpieza ya no tiene acceso a Limpieza. Reasígnala para que otra persona la corrija y la vuelva a enviar. | Aviso `aviso` de la ficha, solo el jefe | Sustituye a `limpieza.ficha.banda.ajena` cuando se puede reasignar. |
| `limpieza.reasignar.boton` | Reasignar | Botón del aviso | `aria-label`: «Reasignar la limpieza de {coche}». |
| `limpieza.reasignar.titulo` | Reasignar la limpieza de {coche} | Título del `Dialog` | |
| `limpieza.reasignar.descripcion` | Quien la hizo ya no tiene acceso a Limpieza. La persona que elijas podrá corregirla y volver a enviarla. | Descripción | |
| `limpieza.reasignar.etiqueta` | Reasignar a | `Label` del `Select` | |
| `limpieza.reasignar.placeholder` | Elige a una persona | Texto del `Select` vacío | |
| `limpieza.reasignar.opcion` | {persona} ({rol}) | Opción del `Select` | `{rol}` es «Limpieza» o «Administrador», los nombres de `ROLES`. Quien mira: «{persona} (tú)». |
| `limpieza.reasignar.ayuda` | No sale quien la rechazó: no puede quedársela. | Bajo el `Select`, `aria-describedby` | |
| `limpieza.reasignar.fotos` | Las fotos de los puntos revisados hace más de 90 días pueden haberse borrado. Si falta alguna, habrá que repetirla. | Nota fija del diálogo | Texto neutro (M6: las fotos caducan a los 90 días de la última revisión). |
| `limpieza.reasignar.nadie` | No hay nadie a quien reasignarla. Hace falta otra persona con la cuenta activa y el rol Limpieza o Administrador. Se da de alta en Usuarios. | Aviso `aviso` en lugar del `Select` | Solo queda «Cancelar». |
| `limpieza.reasignar.cancelar` | Cancelar | Botón | `comun.cancelar`. |
| `limpieza.reasignar.confirmar` | Reasignar | Botón principal | Desactivado hasta elegir a alguien; «Reasignar» con `Loader2` mientras guarda. |
| `limpieza.reasignar.toast` | {coche} reasignado a {persona} | Toast de éxito | Ejemplo: «Coche 2 reasignado a Empleado de prueba». |
| `limpieza.reasignar.error` | No se ha reasignado. {motivo} | `Aviso` `role="alert"` dentro del diálogo, o toast de error si la limpieza ha cambiado (`no_existe`, `no_rechazada`, `autor_activo`) | `{motivo}`: el texto de la sección 8. |

---

## 15. Informe mensual en Excel (fase 6)

Lo escribe el agente `limpieza` en la fase 6 (2026-12-15). Diseño en DISENO §13. Solo lo ve el jefe.

### 15.1 En el historial

| Clave | Texto | Dónde | Nota |
|---|---|---|---|
| `limpieza.informe.titulo` | Informe de {mes} de {año} | h2 de la caja, debajo de los filtros | El mes del filtro, en minúscula: «Informe de diciembre de 2026». |
| `limpieza.informe.ayuda` | Todos los coches y estados del mes, aunque filtres la lista. | Bajo el título, `aria-describedby` del botón | Siempre visible. |
| `limpieza.informe.descargar` | Descargar Excel | Botón | |
| `limpieza.informe.preparando` | Preparando… | El botón mientras se prepara | Estado de carga: lleva puntos suspensivos. |
| `limpieza.informe.preparando.anuncio` | Preparando el informe de {mes} de {año}… | Región `role="status"` | Se ve si entretanto se elige otro mes. |
| `limpieza.informe.toast` | Informe descargado | Toast de éxito | Debajo, el nombre del archivo. |
| `limpieza.informe.vacio` | No hay limpiezas en {mes} de {año}. No se ha descargado nada. | Región `role="status"`, bajo la caja | Texto neutro: no es un error. |
| `limpieza.informe.error` | No se ha podido preparar el informe de {mes} de {año}. Vuelve a probar. | Aviso `role="alert"`, bajo la caja | Nunca el texto de la base de datos. |
| `limpieza.informe.sin_conexion` | Sin conexión. Podrás descargarlo cuando vuelva la red. | En lugar de la ayuda | Botón desactivado. |

### 15.2 En el archivo

| Dónde | Texto |
|---|---|
| Nombre | Limpieza Verdnatura {año}-{mes}.xlsx |
| Título de las hojas «Resumen» y «Detalle» | Limpieza de coches / Cada limpieza |
| Bajo el título | {Mes} de {año} · hecho el {día} de {año} a las {hora} · por {persona} |
| Tarjetas | COCHES (con limpiezas), TOCABAN (en el mes), APROBADAS (de {n}), ENVIADAS (por revisar), PENDIENTES (sin enviar), RECHAZADAS (por corregir), RETRASADAS (martes pasado) |
| Tabla «Por coche» | Coche, Tocaban, Aprobadas, Enviadas, Pendientes, Rechazadas, Retrasadas; última fila, Total |
| Notas | Tocaban: las limpiezas del mes, una por coche y martes. Son la suma de aprobadas, enviadas (por revisar), pendientes y rechazadas. / Retrasadas: las pendientes o rechazadas cuyo martes ya ha pasado. Ya están contadas en su estado. |
| Tabla de «Detalle» | Coche, Martes, Estado, Retrasada (Sí / No), Limpió, Enviada el, Revisó, Revisada el, Comentario. Sin dato: «—» |
| Pie de las hojas impresas | Verdnatura · Limpieza de coches |

---

## 16. Modo fácil y dos idiomas (2026-12-15)

De la maqueta `docs/limpieza/maqueta-facil.html`. Los textos van en el código junto a su uso, `tx(idioma, "Hecho", "Done")`. En inglés: coche es «vehicle»; punto, «step»; limpieza, «cleaning»; jefe, «boss»; rechazada, «sent back». Los nombres de coches y puntos salen de `nombre_en` y, si está vacío, en español. Las líneas de ayuda por zona están en `src/limpieza/ilustraciones/catalogo.ts` y los errores, en `MENSAJES` y `MENSAJES_EN` de `modelo.ts`.

| Dónde | Español | Inglés |
|---|---|---|
| Esta semana, título | ¿Cuál vas a limpiar? / ¡Todo limpio! / No te queda nada por hacer | Which one will you clean? / All clean! / Nothing left for you to do |
| Esta semana, resumen | Te quedan {n} / Te queda 1 / No queda nada por hacer | {n} left / 1 left / Nothing left to do |
| Tarjeta | Seguir: {n} de {m} / Limpio / Hay que corregir / Retrasado | Continue: {n} of {m} / Clean / Needs fixing / Late |
| Paso, botones | Hecho / Hacer foto / Seguir / Hacer otra foto / Quitar la marca | Done / Take photo / Continue / Take another photo / Remove the tick |
| Paso, estado | Ya está hecho / Foto de antes / Subiendo foto… / {a} de {b} (a la vista) / Paso {a} de {b} (lector de pantalla) | Already done / Old photo / Uploading photo… / {a} of {b} / Step {a} of {b} |
| Paso, foto que no se puede guardar | Hacer otra foto / Quedarme con la foto de antes | Take another photo / Keep the old photo |
| Barra | Atrás / Escuchar / Retrasado · Martes {fecha} (solo si es de otro martes) | Back / Listen / Late · Tuesday {fecha} |
| Ficha sin red ni datos | No hay conexión y no se puede abrir el coche. Vuelve a probar cuando vuelva la red. / Volver a probar | No connection, so the vehicle cannot be opened. Try again when the network is back. / Try again |
| Foto recién hecha | ¿Se ve bien? / Que salga entero y no esté borroso / Sí, vale | Does it look good? / All of it, and not blurry / Yes, good |
| Repaso, completo | Ya está todo / Avisa al jefe de que has terminado | All finished / Tell the boss you have finished |
| Repaso, falta algo | Falta algo / Faltan: {lista}. / Hacer lo que falta | Something is missing / Missing: {lista}. / Do what is missing |
| Repaso, devuelta | El jefe la ha devuelto / Hay que corregir / Toca lo que tengas que repetir | The boss sent it back / Needs fixing / Tap what you need to do again |
| Repaso, cada paso | Hecho / Foto de antes / Falta / Guardando… | Done / Old photo / Missing / Saving… |
| Envío | He terminado / Enviando… | I have finished / Sending… |
| Terminado | ¡Listo! / El jefe ya lo puede mirar / Después: {coche} / Ir al siguiente / Ver todos | Done! / The boss can check it now / Next: {coche} / Go to the next one / See all |
| Distintivos | Pendiente, Enviada, Aprobada, Rechazada, Retrasada, Reasignada | Pending, Sent, Approved, Sent back, Late, Reassigned |

Gestión (solo en español): «Nombre en inglés (opcional)», con la ayuda «Lo ve quien usa la app en inglés. Si lo dejas vacío, sale el nombre en español.»; «Dibujo» (o «Sin dibujo»); «Zona del dibujo (opcional)» (o «Sin zona»), con la ayuda «Parte del coche que se señala en este paso. Si su dibujo no la tiene, sale el coche entero.»

---

## 17. Cuenta del creador (R2)

Solo los ve esa cuenta. Sustituyen al texto normal cuando este no sería verdad para ella.

| Dónde | Español | Inglés |
|---|---|---|
| Revisión de una suya, encima de los botones | La limpiaste tú. Al revisarla, el historial dirá que la limpió y la revisó la misma persona. | (solo en español) |
| Diálogo de rechazo de una suya, descripción | Verás este comentario al abrir el coche, y podrás corregir la limpieza y volver a enviarla. | (solo en español) |
| Aviso tras rechazar una suya | {coche} devuelto. Lo puedes corregir en Esta semana. | (solo en español) |
| Repaso, completo | Termina y ya la podrás revisar | Finish, and then you can review it |
| Terminado | Ya lo puedes revisar | You can review it now |
| Ficha de una enviada | Enviada {cuando}. Ya la puedes revisar. | Sent {cuando}. You can review it now. |
| Ficha y repaso de una que devolvió quien mira | La devolviste tú | You sent it back |
| Repaso, coche sin puntos: título | Faltan los puntos | No cleaning steps |
| Repaso, coche sin puntos: texto | Este coche no tiene puntos de limpieza activos. Añádelos en Gestión. | This vehicle has no active cleaning steps. Add them in Gestión. |

---

## 18. Ronda 2, fase 4: móvil (R4)

Textos nuevos de las mejoras 11 y 12. La revisión y su lista solo están en español (sección 16).

| Dónde | Español | Inglés |
|---|---|---|
| Aviso arriba (y región `polite` de Sonner), una vez, cuando una foto llega tarde y la base de datos se queda con otra más nueva del mismo punto (mejora 11). No se dice de dónde viene: puede ser de otro móvil o del mismo. Sustituye a «Foto de {punto} guardada»; no es un error: se ve lo que ha quedado | Foto de {punto}: ya había una más nueva y se ha quedado esa. | Photo of {punto}: a newer one was already saved, so we kept it. |
| Revisión de un coche sin red ni datos (mejora 12). Título «Revisión del coche» y botón «Volver a probar» | No hay conexión y no se puede abrir la revisión. Vuelve a probar cuando vuelva la red. | (solo en español) |
| Lista «Por revisar» sin red ni datos (mejora 12). Botón «Volver a probar» | No hay conexión y no se puede abrir la lista. Vuelve a probar cuando vuelva la red. | (solo en español) |

Ejemplo: «Foto de Cristales: ya había una más nueva y se ha quedado esa.». Con el mismo patrón que la ficha sin red (sección 16): se dice qué pasa y qué hacer, sin decir que no existe ni culpar a nadie.
