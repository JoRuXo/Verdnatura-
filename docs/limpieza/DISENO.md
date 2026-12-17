# Limpieza: flujos y pantallas (fases 3 a 5)

Paso D.1 de `docs/limpieza/FICHA.md`. Lo escribe `disenador-ux` el 2026-12-08. Aquí van la estructura, los flujos y los estados de cada pantalla; los textos definitivos los cierra `redactor-ux` en `docs/limpieza/TEXTOS.md` (D.2) y el aspecto visual `disenador-ui` en la sección 11 de este archivo (D.3). Los textos de los esquemas y las tablas son los de TEXTOS; si alguno no coincide, manda TEXTOS. Los esquemas solo dicen qué va y en qué orden: el aspecto de cada pieza es el de la sección 11, y si algo no coincide, manda la 11.

Revisado por `disenador-ux` el 2026-12-09 para que encaje con la sección 11 (Limpieza es un apartado más de Verdnatura, con las piezas que ya existen) y con la decisión del director sobre la foto grande (4.2).

Datos de ejemplo inventados: Coche 1 a Coche 5; puntos Asientos, Cristales, Volante, Suelo y Ruedas; martes 8 de diciembre de 2026 (semana en curso) y martes 1 de diciembre (semana pasada). Personas: «empleado de limpieza» y «jefe».

Las decisiones marcadas **[Alberto]** necesitan su visto bueno antes de la fase 3; están todas juntas en la sección 10.

---

## 0. Principios del apartado

1. **Una acción principal por pantalla.** Esta semana: abrir el siguiente coche. Ficha: «Marcar como limpio». Revisión: «Aprobar». Gestión: «Añadir».
2. **Lo que hay que hacer, primero.** Las listas se ordenan por urgencia (rechazadas y retrasadas arriba), no por nombre.
3. **Cada toque se guarda al momento.** En la ficha del coche no hay botón «Guardar»: marcar un punto o hacer una foto se guarda solo. Motivo: en Android, al abrir la cámara el navegador puede descartar la página por falta de memoria y recargarla al volver; si lo hecho ya está en la base de datos y la ficha tiene su propia dirección, no se pierde nada. Además ahorra un paso y elimina el olvido de guardar.
4. **Se sabe siempre dónde se está.** Título de pantalla visible, apartado marcado en la barra, subnavegación de Limpieza marcada y enlace «Volver» con el nombre del destino en las pantallas de detalle.
5. **Un apartado más de Verdnatura.** Misma tipografía, mismos componentes y mismo estilo que el resto de la app: todo sale de `src/components/ui/` y de los patrones de `Usuarios.tsx`, `Historial.tsx`, `FichaArticulo.tsx` y la ventana de zona (`Paneles.tsx`). Ni fuentes, ni tokens, ni componentes nuevos (tabla de la sección 8 y equivalencias de la 11.1).
6. **No sacar al usuario de la app.** Nada se abre en otra pestaña del navegador (la única salida es la cámara del móvil al hacer una foto, y vuelve sola). Lo que necesita más espacio, como la foto grande, se abre en un `Dialog` de la propia app.

---

## 1. Navegación

### 1.1 Mapa de rutas (propuesta para `arquitecto-frontend`, paso 3.1)

```
/limpieza                         Esta semana              admin, limpieza
/limpieza/ficha/:limpiezaId       Ficha del coche          admin, limpieza
/limpieza/revisar                 Cola de revisión         admin
/limpieza/revisar/:limpiezaId     Revisión de un coche     admin
/limpieza/historial               Historial de Limpieza    admin, limpieza
/limpieza/gestion                 Gestión (coches)         admin
/limpieza/gestion/puntos          Gestión (puntos)         admin
```

La ficha y la revisión tienen dirección propia (no son solo un estado de la página) para que el botón atrás del móvil funcione, se puedan recargar sin perder el sitio y sobrevivan a la recarga tras usar la cámara.

### 1.2 Quién entra dónde

```
Entrar
  |
  +-- rol equipo ----------> almacén como hoy. /limpieza* -> redirige a /
  |
  +-- rol admin -----------> almacén como hoy + «Limpieza» en barra y pestañas
  |                           (con contador de pendientes de revisar)
  |
  +-- rol limpieza
        |
        +-- FUNCIONES.limpieza = true  -> /limpieza (Esta semana)
        |                                 cualquier otra ruta -> /limpieza
        |
        +-- FUNCIONES.limpieza = false -> pantalla «Limpieza no está disponible»
                                          con Salir (sin redirecciones: se pinta
                                          directamente en lugar de las rutas)
```

Con el interruptor apagado, `admin` y `equipo` no ven Limpieza en ningún menú y `/limpieza*` redirige a `/`.

### 1.3 Rol `limpieza`: qué ve

```
+-----------------------------------------------+
| [logo]                                  [ ≡ ] |   barra: sin apartados del almacén,
+-----------------------------------------------+   sin «Nuevo artículo» ni «Exportar»
| Limpieza                                      |
| [ Esta semana ][ Historial ]                  |   subnavegación de Limpieza (1.6)
|                                               |
| ...contenido...                               |
+-----------------------------------------------+
```

- El logo lleva a `/limpieza` y su nombre accesible pasa a ser «Verdnatura, Limpieza» (hoy dice «Verdnatura, mapa de la nave»).
- Menú ☰: nombre, correo y rol; «Cambiar mi contraseña» **[Alberto]**; instalar; tema; estado de conexión; Salir. Nada de Usuarios, copia ni QR.
- No hay fila de pestañas móvil del almacén: el empleado solo tiene la subnavegación de Limpieza, que ya está a mano debajo del título.

### 1.4 Pantalla «Limpieza no está disponible» (rol `limpieza`, interruptor apagado)

Reutiliza el `Marco` de `src/auth/PantallaEntrada.tsx` (hoy no se exporta: hay que exportarlo o sacarlo a un componente) y el mismo bloque que «Tu usuario no tiene acceso».

```
+-------------------------------+
| [banda oscura con la marca]   |
+-------------------------------+
| Limpieza no está disponible   |   h1
| Ahora mismo esta parte de la  |
| app está apagada. Si crees    |
| que es un error, habla con    |
| el jefe.                      |
|                               |
| [        Salir           ]    |   Button outline lg, ancho completo
+-------------------------------+
```

- Se pinta en lugar de `<Routes>` para ese rol: no hay `Navigate`, así que no puede haber bucle.
- Foco inicial en el h1. Salir es el único control.

### 1.5 Encaje de «Limpieza» para `admin` en `BarraSuperior.tsx`

**Escritorio (`sm` y más):** un `Enlace` más en `APARTADOS`, entre Historial y Exportar.

```
[logo]  Mapa  Artículos  Historial  Limpieza (3)  Exportar        [+ Nuevo artículo] [≡]
                                    ^^^^^^^^ raya lima si la ruta empieza por /limpieza
```

- `apartadoDe()` devuelve `"limpieza"` para cualquier ruta `/limpieza*`.
- El contador va en línea detrás de la etiqueta; entre `sm` y `md`, donde solo se ve el icono, va detrás del icono (aspecto y posición en 11.3). Nombre accesible del enlace: «Limpieza, 3 por revisar». Sin contador cuando es 0.
- **Sospecha a comprobar en 3.3:** entre 768 y 1023 px se ven las etiquetas de cinco enlaces más el logo, el botón de nuevo y el menú; puede no caber. Si desborda, las etiquetas pasan de `md:inline` a `lg:inline`. Se mide con `estudio:prueba-navegador` a 768 px.

**Móvil (rejilla de 5): propuesta concreta.** Para `admin`, la quinta pestaña pasa de «Exportar» a «Limpieza», y «Exportar» se mueve al menú ☰ (solo en el móvil). Para `equipo` la rejilla no cambia.

```
Hoy (todos):
| Mapa | Artículos | (+) Nuevo | Historial | Exportar |

Propuesta, admin:
| Mapa | Artículos | (+) Nuevo | Historial | Limpieza(3) |
   ≡ menú: ... Exportar (solo móvil, sm:hidden) ...

Propuesta, equipo (sin cambios):
| Mapa | Artículos | (+) Nuevo | Historial | Exportar |
```

Por qué esta opción:
1. **Las pestañas son lugares; Exportar es una acción.** «Exportar» abre un diálogo y no cambia de pantalla: es la única pestaña que nunca se marca como activa. Limpieza sí es un lugar con varias pantallas. Cambiar una por otra hace la rejilla coherente (heurística 4 de Nielsen, consistencia).
2. **Frecuencia.** El jefe revisa Limpieza cada semana y necesita ver el contador sin abrir nada; exportar es ocasional y en el menú queda a dos toques.
3. **Se conserva el botón central.** Con 6 columnas desaparece el centro y «Nuevo», la acción principal del almacén, deja de estar en medio; además cada pestaña bajaría a unos 62 px de ancho con etiquetas de 11 px muy justas.
4. **Cero cambios para `equipo`.** Quien no usa Limpieza no nota nada.
5. **Coste mínimo.** `BarraSuperior` ya pasa opciones propias al menú por `children` de `MenuGeneral`: basta un `DropdownMenuItem` «Exportar» con `sm:hidden` que abra el mismo `DialogoExportar`.

**Dentro de `/limpieza` (2026-12-15):** «Nuevo artículo» no sale, porque es del almacén y despista: ni el botón de la barra ni la pestaña «Nuevo», así que en el móvil quedan 4 columnas (Mapa, Artículos, Historial, Limpieza). En el resto de la app no cambia nada.

Alternativas descartadas: 6 columnas (ver punto 3); quitar «Historial» de la rejilla (es un lugar y se usa más que exportar); poner Limpieza solo en el menú ☰ (el contador quedaría escondido y el jefe no sabría que tiene trabajo).

**[Alberto]** Confirmar que «Exportar» se va al menú en el móvil del administrador.

### 1.6 Subnavegación dentro de Limpieza

Un mismo componente para los dos roles, con las entradas filtradas por rol. Son enlaces (`<nav>` con `aria-current="page"`), no `Tabs` de Radix, porque cada entrada es una ruta.

```
admin:     [ Esta semana ][ Revisar 3 ][ Historial ][ Gestión ]
limpieza:  [ Esta semana ][ Historial ]
```

- Altura mínima 44 px, todo el ancho en el móvil (rejilla de 2 o 4 columnas). Es el `Enlace` de `BarraSuperior.tsx` repetido en una fila, con la misma raya del apartado activo (11.5).
- A 375 px, cuatro columnas dejan unos 94 px por entrada (375 / 4). Las etiquetas son las de TEXTOS; «Esta semana» tiene 11 caracteres y, si no cabe en una línea, va en dos sin acortarla (TEXTOS, sección 13, nota 2). Se mide a 375 px en la fase 3.
- Se oculta en las pantallas de detalle (ficha y revisión de un coche), que llevan «Volver» en su lugar.

---

## 2. Esta semana (`/limpieza`)

> Desde el 2026-12-15 el aspecto y los textos de esta pantalla son los de la sección 14.1. De aquí siguen valiendo el orden, los grupos (2.1), las acciones (2.2) y los estados (2.3).

**Objetivo:** que el empleado sepa en un vistazo qué coche le toca y entre en él con un toque. Para el jefe, además, cuánto falta y cuántos hay por revisar.

**Al entrar:** se llama a `preparar_semana()` (respaldo del pg_cron) y después se leen las limpiezas. La llamada no bloquea la lista si las filas ya existen.

### 2.1 Jerarquía

1. Título y resumen: «Martes 8 de diciembre» · «2 de 5 coches limpios».
2. (Solo admin, si hay) aviso enlazado: «3 limpiezas por revisar → Ir a revisar».
3. **Por hacer**, en este orden: rechazadas (cualquier semana), retrasadas (pendientes de martes anteriores, de la más antigua a la más reciente), pendientes de este martes (por `coches.orden`).
4. **Enviadas**, esperando revisión.
5. **Aprobadas** de este martes (plegadas con `Collapsible` si hay más de 3).

```
+-----------------------------------------------+
| Limpieza                                      |
| [ Esta semana ][ Historial ]                  |
|                                               |
| Martes 8 de diciembre                         |  h1
| 2 de 5 coches limpios       [=====-----]      |  Progress
|                                               |
| Por hacer                                     |  h2 de grupo
| +-------------------------------------------+ |  una lista con filas
| | (o) Coche 3 [Rechazada]                 > | |  fila = un enlace
| |     «Los cristales siguen sucios»         | |  comentario del jefe, 2 líneas
| |     5 de 5 hechos · Corregir              | |
| |-------------------------------------------| |
| | (o) Coche 2 [Retrasada]                 > | |
| |     Martes 1 de diciembre                 | |  solo si no es este martes
| |     1 de 5 hechos                         | |
| |-------------------------------------------| |
| | (o) Coche 4 [Pendiente]                 > | |
| |     0 de 5 hechos                         | |
| +-------------------------------------------+ |
|                                               |
| Enviadas                                      |
| | (o) Coche 1 [Enviada]                   > | |
| |     Enviada hoy a las 10:42               | |
|                                               |
| Aprobadas                                     |
| | (o) Coche 5 [Aprobada]                  > | |
+-----------------------------------------------+
```

- Lo que este documento y las claves de TEXTOS llaman «tarjeta» es la fila de coche de 11.4: una lista `ul.divide-y` por grupo, como Usuarios, con el círculo del coche, el nombre y los distintivos en línea.
- Cada fila es un único enlace a la ficha (objetivo táctil de toda la fila, mínimo 64 px de alto). Nombre accesible: «Coche 2, retrasada, martes 1 de diciembre, 1 de 5 hechos».
- «Retrasada» es un distintivo visual calculado y solo va en pendientes y rechazadas (FICHA §4). Una pendiente retrasada lleva solo «Retrasada», en lugar de «Pendiente»; una rechazada de una semana pasada lleva los dos, primero «Rechazada» y después «Retrasada» (11.2). Una enviada nunca lleva «Retrasada»: su fecha ya dice el día.
- Las limpiezas `pendiente` o `rechazada` de coches dados de baja no salen aquí (se ven en el historial). Ver la trampa T3.

### 2.2 Acciones

| Acción | Quién | Resultado |
|---|---|---|
| Tocar una fila de coche | los dos | Abre la ficha del coche |
| «Ir a revisar» en el aviso | admin | Va a `/limpieza/revisar` |
| «Añadir coche» (solo en el estado vacío) | admin | Va a `/limpieza/gestion` con el diálogo de alta abierto |

### 2.3 Estados

| Estado | Qué se ve |
|---|---|
| Cargando | `Loader2` centrado con `role="status"` y nombre «Cargando», como en `Usuarios.tsx` (11.1). Sin `Skeleton` en las listas: en Limpieza solo se usa en los huecos de foto (11.6). |
| Vacío: no hay coches | Recuadro discontinuo como en `Historial.tsx`. Título «Todavía no hay coches». Empleado: «Los da de alta el jefe.» (`limpieza.semana.vacio.texto.empleado`). Admin: «Da de alta los coches para empezar a limpiar.» con botón principal «Añadir coche» (`limpieza.semana.vacio.*`). |
| Vacío: todo hecho | Arriba, en lugar de «Por hacer»: «Todo limpio esta semana» con el resumen; enviadas y aprobadas debajo. Sin botón (no hay nada más que hacer). |
| Error al cargar | Aviso `role="alert"` con tokens `peligro`: qué pasó («No se ha podido cargar la semana») y botón «Volver a probar» (relanza la consulta, no recarga la página). |
| Error de `preparar_semana()` con filas ya creadas | No se muestra: la lista sirve igual. Solo se registra en consola. |
| Error de `preparar_semana()` sin filas de este martes y con coches activos | Aviso `aviso`: «No se han preparado los coches de esta semana» con «Volver a probar». |
| Sin conexión | Banda `aviso` a todo el ancho bajo la cabecera (11.5): «Sin conexión. Lo que ves puede no estar al día.». La lista en caché sigue visible. |
| Tiempo real | Si el jefe rechaza o aprueba mientras se mira la lista, la fila cambia de grupo sin recargar. Se anuncia por la región `aria-live="polite"` de la pantalla: «Coche 3 rechazada». |

---

## 3. Ficha del coche (`/limpieza/ficha/:limpiezaId`)

> Desde el 2026-12-15, si la limpieza se puede editar, la ficha es el paso a paso de la sección 14. La lista de 3.1 queda para la solo lectura (enviada, aprobada, de otra persona), con el dibujo del coche arriba y sin barra inferior. Siguen valiendo 3.4 y 3.5.

**Objetivo:** completar todos los puntos de un coche con el mínimo de toques y enviarlo. Una sola acción principal: «Marcar como limpio».

### 3.1 Jerarquía

1. «‹ Esta semana» (volver) y título: «Coche 3» con su semana y distintivo de estado.
2. Banda de estado si no es `pendiente` (rechazada con comentario, enviada, aprobada, solo lectura).
3. Progreso: «3 de 5 hechos».
4. Lista de puntos, en orden (comunes y propios mezclados por `orden`).
5. Barra inferior fija: qué falta y «Marcar como limpio».

```
+-----------------------------------------------+
| ‹ Esta semana                                 |  enlace, 44 px
| Coche 3                          [Rechazada]  |  h1
| Martes 8 de diciembre                         |
| +-------------------------------------------+ |
| | El jefe la ha devuelto                    | |  banda peligro, role="note"
| | «Los cristales siguen sucios»             | |
| | Corrige lo que indica y vuelve a enviarla.| |
| +-------------------------------------------+ |
| 3 de 5 hechos            [======----]         |  Progress
|                                               |
| +-------------------------------------------+ |  una lista con filas (11.4)
| | [x] Asientos                              | |  punto sin foto: toda la fila
| |-------------------------------------------| |  es la casilla (min 56 px)
| | [ ] Volante                               | |
| |-------------------------------------------| |
| | Cristales            [ (cam) Hacer foto ] | |  punto con foto, sin hacer;
| | Pide foto                                 | |  Button outline lg, 44 px
| |-------------------------------------------| |
| | [miniatura] Suelo    [ Repetir foto ]     | |  punto con foto, hecho;
| |                                           | |  miniatura h-16, abre la foto
| |-------------------------------------------| |
| | [mini] Ruedas                             | |  subiendo
| | (spinner) Subiendo foto…                  | |
| +-------------------------------------------+ |
|                                               |
+===============================================+
| Falta: Volante, foto de Cristales             |  aria-describedby del botón
| [        Marcar como limpio          ]        |  Button lg, ancho completo,
+===============================================+  zona segura inferior
```

### 3.2 Comportamiento de cada punto

| Tipo de punto | Control | Al tocar |
|---|---|---|
| Sin foto | Fila completa con `Checkbox` dentro de un `label` (la casilla de `ui/checkbox` mide 16 px: el objetivo táctil es la fila, mínimo 56 px) | Marca o desmarca y guarda al momento (`limpieza_resultados.hecho`). |
| Con foto, sin hacer | Botón «Hacer foto» con `input type="file" accept="image/*" capture="environment"` oculto | Abre la cámara trasera. Al volver: miniatura local inmediata, compresión con `comprimirImagen`, subida al bucket y guardado de `ruta_foto` y `hecho = true` en una sola operación. La foto marca el punto: no hay casilla aparte. |
| Con foto, hecho | Miniatura (es un `button`: abre la foto grande en el mismo `Dialog` de la revisión, 4.2, con una sola foto y sin flechas) y botón «Repetir foto» | Sube una foto nueva y cambia `ruta_foto`. La anterior no se puede borrar desde este rol (ver T2). |

Estados de un punto con foto: sin hacer → subiendo → hecho; o subiendo → error («No se ha subido. Reintentar», con la foto aún en memoria para reintentar sin repetirla). Si `comprimirImagen` devuelve un archivo que no es jpeg ni webp (HEIC en un ordenador), error claro: «Este formato de foto no vale. Hazla con la cámara del móvil.» (texto final de `redactor-ux`).

### 3.3 «Marcar como limpio»

- Desactivado mientras falte algo o haya guardados en curso. Encima, siempre visible y enlazado con `aria-describedby`: «Falta: Volante, foto de Cristales» o «Guardando…». No se fía de un `title` (no se ve en el móvil y los botones desactivados no lo muestran).
- Al tocar: «Enviando…» en el propio botón. Sin diálogo de confirmación: es reversible en la práctica (si algo está mal, el jefe la devuelve) y ahorra un paso en cada coche.
- Éxito: toast «Coche 3 enviado al jefe» y vuelta a Esta semana con el foco en la siguiente fila de «Por hacer» (o en el título si no queda ninguna).
- Error de la base de datos: aviso `role="alert"` encima del botón con el motivo traducido (lista en la sección 9); lo hecho se queda tal cual.

### 3.4 Estados de la ficha

| Estado | Qué se ve |
|---|---|
| Cargando | `Loader2` centrado; la cabecera con «‹ Esta semana» ya visible para poder volver. |
| No existe o sin permiso | «Esta limpieza no existe o no la puedes ver» con «Volver a Esta semana». |
| Error al cargar | Aviso `peligro` con «Volver a probar». |
| Pendiente (suya) | Editable, como en el esquema. |
| Rechazada (suya) | Editable, con la banda del comentario arriba. Los puntos conservan lo hecho: solo se corrige lo que diga el jefe. |
| Enviada | Solo lectura. Banda neutra (`bg-muted/40`, 11.5): «Enviada hoy a las 10:42. Esperando revisión del jefe.». Sin barra inferior. |
| Aprobada | Solo lectura. Banda `correcto` (11.5): «Aprobada por el jefe el martes 8 a las 12:05.». |
| No es suya (otro la envió y se la devolvieron) | Solo lectura con la banda neutra (`Lock`, 11.5): «La limpió otra persona. No puedes cambiarla desde aquí.» (`limpieza.ficha.banda.ajena`). |
| Foto borrada (fase 6) | En lugar de la miniatura: «Foto borrada a los 90 días». Si se puede corregir, además «Hazla otra vez.» y el botón «Hacer foto». Cuándo se dice, en 13.2. |
| Error de guardado de un punto | El punto vuelve a su estado anterior y muestra «No se ha guardado. Reintentar». Mensaje en la región `aria-live`. |
| Sin conexión | Banda `aviso`: «Sin conexión. Lo que marques se guarda cuando vuelva; no cierres la app.». Los toques se encolan en memoria y se reintentan al volver la red (evento `online`). «Marcar como limpio» desactivado con «Sin conexión». |
| Cambio en tiempo real (el jefe rechaza mientras está abierta) | La banda aparece sin recargar y se anuncia por `aria-live`. |

### 3.5 Aviso al salir con cambios sin guardar

Como todo se guarda al momento, «sin guardar» significa: un guardado o una foto en curso, o uno que ha fallado.

- **Volver dentro de la app** («‹ Esta semana», subnavegación, barra): `AlertDialog` «¿Salir sin guardar?» con «Seguir editando» (por defecto, con el foco) y «Salir sin guardar», los mismos textos que en Nave (`limpieza.salir.*` de TEXTOS).
- **Cerrar o recargar la pestaña:** `beforeunload`, como ya hace `Nave.tsx`.
- **Botón atrás del navegador o del móvil:** ver trampa T1. La medida de fondo es que la subida y el guardado de cada punto vivan en `useLimpieza.ts` (fuera del componente), así un cambio de ruta no corta una operación que ya ha empezado.

---

## 4. Cola de revisión del jefe (`/limpieza/revisar`)

**Objetivo:** revisar todas las limpiezas enviadas, de la más antigua a la más reciente, sin volver a la lista entre una y otra.

### 4.1 Lista

```
+-----------------------------------------------+
| Limpieza                                      |
| [ Esta semana ][ Revisar 3 ][ Historial ][ Gestión ]
|                                               |
| Por revisar (3)                               |  h1
| +-------------------------------------------+ |
| | (o) Coche 2 · martes 1 de diciembre     > | |  más antigua primero
| |     Enviada el 1 de diciembre a las 17:10 | |  (sin «Retrasada»: es enviada)
| |     · 3 fotos                             | |
| |-------------------------------------------| |
| | (o) Coche 1 · martes 8 de diciembre     > | |
| |     Enviada hoy a las 10:42 · 3 fotos     | |
| +-------------------------------------------+ |
|                                               |
| Las tuyas                                     |  h2 de grupo, al final
| Las revisa otro administrador.                |
| | (o) Coche 4 · martes 8 de diciembre     > | |
| |     [Tuya]                                | |
+-----------------------------------------------+
```

- Filas de coche de 11.4, como en Esta semana. En la cola todas son enviadas, así que no llevan distintivo de estado ni «Retrasada» (FICHA §4 y 11.2): el orden y la fecha del martes ya dicen cuál es la más antigua. Solo las que limpió quien mira llevan el distintivo «Tuya».
- Las limpiezas que limpió el propio jefe van en un grupo aparte al final para no cortar el ritmo; se pueden abrir, pero con los botones desactivados (4.2). La cuenta del creador no tiene ese grupo (4.4).
- Lista y revisión son pantallas distintas en todos los tamaños, dentro del mismo ancho de página que el resto de la app (`max-w-3xl`, 11.1). No hay maestro-detalle: la app no tiene ese patrón y, como tras aprobar o rechazar se pasa solo a la siguiente (4.2), el jefe no necesita volver a la lista entre una y otra.

### 4.2 Revisión de un coche (`/limpieza/revisar/:limpiezaId`)

```
+-----------------------------------------------+
| ‹ Por revisar                       1 de 3    |
| Coche 2                          [Enviada]    |  h1 (limpieza.revision.coche.titulo)
| Martes 1 de diciembre · Limpió: empleado de   |
| limpieza · Enviada el 1 de diciembre a las    |
| 17:10                                         |
|                                               |
| Cristales                                     |  h2 de grupo por punto con foto
| +-------------------------------------------+ |
| |                                           | |  foto 4:3 a todo el ancho,
| |            [ foto grande ]                | |  una columna (11.6)
| |                                           | |  toque -> Dialog con la foto
| +-------------------------------------------+ |
| Suelo                                         |
| | [ foto grande ]                           | |
| Ruedas                                        |
| | [ foto grande ]                           | |
|                                               |
| Sin foto: Asientos (hecho), Volante (hecho)   |
+===============================================+
| [  Rechazar  ]   [        Aprobar          ]  |  barra fija, 44 px,
+===============================================+  zona segura inferior
```

- **Foto grande (decisión del director, 2026-12-09):** la foto **no** abre el original en una pestaña del navegador, porque eso saca al jefe de la app. Se abre dentro de la app, en el `ui/dialog` que ya existe, con la forma de la ventana de zona (`Paneles.tsx:202-300`). Sin `ui/carousel`, sin deslizar y sin zoom propio. Aspecto exacto en 11.6.

```
+---------------------------------------------+
| Cristales                               [x] |  DialogTitle visible: el punto
| Foto 1 de 3                                 |  DialogDescription (solo si hay
|---------------------------------------------|  más de una foto)
|                                             |
|          [ foto con object-contain ]        |  fondo blanco, foto entera,
|                                             |  alto máximo 70dvh
|---------------------------------------------|
| [ < ]                                 [ > ] |  Button outline, 44 px
+---------------------------------------------+
```

  1. El jefe toca una foto de la página (todo el hueco es un `button`).
  2. Se abre el `Dialog` con esa foto, el nombre del punto como título y, si hay más de una foto, «Foto 1 de 3».
  3. «Foto anterior» y «Foto siguiente» (`Button variant="outline"` con `ChevronLeft` y `ChevronRight`) pasan de una foto a otra en el mismo diálogo, en el orden de la página; las flechas ← y → del teclado hacen lo mismo. En la primera foto «Foto anterior» está desactivado y en la última, «Foto siguiente»: no da la vuelta, así el jefe sabe que ha llegado al final.
  4. Se cierra con la X de los diálogos de la app, con Escape o tocando fuera. El foco vuelve a la foto que lo abrió.
  - Con una sola foto (o desde la miniatura de la ficha, 3.2): el mismo diálogo, sin «Foto n de m» y sin pie de flechas.
  - Si hace falta ver un detalle, el zoom con dos dedos del propio móvil sigue funcionando: el `viewport` de `index.html` no lo bloquea.
  - Cargando: `ui/skeleton` con la forma del hueco. Error: el hueco de foto que no carga, con «Reintentar» (4.3).
  - `alt` de cada foto: «Cristales, Coche 2, martes 1 de diciembre».
- **Aprobar:** acción principal. Tras aprobar, toast «Coche 2 aprobado» y paso automático a la siguiente («1 de 2»: cuenta las que quedan); si era la última, vuelta a la lista con el estado vacío. Sobre la confirmación, ver decisión **[Alberto]** D3.
- **Rechazar:** abre un `Dialog`:

```
+---------------------------------------------+
| Rechazar la limpieza de Coche 2         [x] |
| El empleado verá este comentario y podrá    |
| corregirla.                                 |
|                                             |
| Qué hay que corregir                        |  Label
| [ Textarea, autofocus                     ] |
| [                                         ] |
|                                             |
|            [ Cancelar ]  [ Rechazar ]       |  Rechazar: destructive,
+---------------------------------------------+  desactivado con texto vacío
```

  - «Rechazar» desactivado mientras el comentario esté vacío (sin contar espacios), con la ayuda «Escribe qué hay que corregir» visible.
  - Si se cierra con Escape o Cancelar, el texto escrito se conserva mientras siga abierta esa revisión (no se pierde un comentario a medias).
  - Tras rechazar: toast «Coche 2 devuelto al empleado de limpieza» y paso a la siguiente.
- **La limpió el propio jefe:** los dos botones desactivados y, encima, siempre visible: «La limpiaste tú. La tiene que revisar otro administrador.» (enlazado con `aria-describedby`). Excepción: la cuenta del creador (4.4).

### 4.3 Estados de la revisión

| Estado | Qué se ve |
|---|---|
| Cargando | Lista: `Loader2` centrado, como en Usuarios. Detalle: cada hueco de foto con `ui/skeleton` en `aspect-[4/3]` para que no salte la página (11.6). |
| Vacío | «No hay nada por revisar» con «Ver Esta semana» (enlace secundario). Si solo quedan las suyas: «Solo quedan limpiezas tuyas. Las revisa otro administrador.» |
| Error al cargar | Aviso `peligro` con «Volver a probar», solo si no hay datos. Si falla una relectura, se sigue viendo lo que había. |
| Sin red y sin nada en memoria (R4, mejora 12) | Ni «no existe» ni «No hay nada por revisar» ni «No se ha podido cargar»: no se sabe. Aviso `peligro` «No hay conexión y no se puede abrir la revisión (la lista). Vuelve a probar cuando vuelva la red.» con «Volver a probar», sin botones de revisar. Al volver la red carga sola y el foco pasa al título nuevo. Igual que la ficha del empleado (14.2). |
| Foto que no carga | Hueco con «No se ha podido cargar la foto.» y «Reintentar» (el enlace firmado puede caducar: se vuelve a firmar). Mientras llega el enlace nuevo, «Cargando…», sin montar la imagen. Igual dentro del diálogo de la foto grande y, en la ficha, en la miniatura (sin quitar «Repetir foto»). |
| Recién abierta | Durante 600 ms, «Aprobar» y «Rechazar» no hacen caso (un doble clic no aprueba el coche siguiente). No se desactivan: ni parpadean ni pierden el foco. |
| Aprobada, en espera | Aviso «Coche 2 aprobado» con «Deshacer» (5 segundos, 44 px). Se escribe al acabar, al ocultarse la página o al cerrar sesión; desde ahí ya no se puede deshacer. |
| Al pulsar «Deshacer» | Se vuelve a ese coche, con el foco en su título, esté donde esté el jefe (el coche siguiente, la cola o el almacén). Desde otra revisión se sustituye en el historial del navegador; desde otra pantalla, «atrás» lleva a donde se estaba. Si ya no se puede deshacer, no se mueve. Con un diálogo abierto el aviso no se puede pulsar: tocar fuera cierra el diálogo. Un comentario de rechazo a medias en el coche siguiente sí se pierde al deshacer, como al salir de esa revisión: son, como mucho, los 5 segundos de la espera. |
| Otro admin la revisó antes | Aviso «Otro administrador ya la ha revisado. La lista se ha actualizado.», se refresca la cola y se pasa a la siguiente. |
| Se ha vuelto a enviar mientras se miraba | No se guarda nada. Aviso «No se ha aprobado Coche 2. La limpieza se ha vuelto a enviar. Revísala otra vez.» (o «No se ha rechazado…»), y se relee. Al rechazar se queda en ese coche y el comentario se conserva. |
| Error al aprobar | Ya se está en la siguiente: aviso «No se ha aprobado Coche 2. {motivo}» durante 10 segundos, y el coche vuelve a la cola. |
| Guardando un rechazo | El diálogo no se cierra (ni con Escape ni con Cancelar) hasta que termina. |
| Error al rechazar | `role="alert"` dentro del diálogo; el comentario no se pierde. Si ya se ha salido de la revisión, aviso «No se ha rechazado Coche 2. {motivo}» durante 10 segundos. |
| Dónde salen los avisos | Arriba, bajo la cabecera, para no tapar la barra fija. También en la ficha del coche. Los del resto de la app no cambian. |
| Sin conexión | Banda `aviso`; Aprobar y Rechazar desactivados con «Sin conexión». |
| Tiempo real | Una limpieza nueva enviada entra en la lista sin recargar y el contador sube. |

### 4.4 La cuenta del creador (R2)

Una sola cuenta (`propietario` en `perfiles`) revisa también lo que limpió ella. Para los demás administradores no cambia nada.
- **Cola:** las suyas van en su orden normal, con «Tuya» en la fila y «, tuya» en el nombre accesible. Cuentan en el título, en la posición y en «siguiente».
- **Revisión de una suya:** en el mismo sitio que los demás motivos, encima de los botones: «La limpiaste tú. Al revisarla, el historial dirá que la limpió y la revisó la misma persona.». Los botones siguen activos y lo llevan en `aria-describedby`. Sin conexión o en espera, ese sitio lo ocupa su motivo: solo hay un texto a la vez.
- **Rechazar una suya:** la descripción del diálogo y el aviso no hablan del empleado: la corrige la misma persona.
- **Después de limpiar:** el repaso, «¡Listo!» y la ficha enviada dicen que ya la puede revisar, en lugar de avisar al jefe.

---

## 5. Contador de pendientes

- **Qué cuenta:** limpiezas `enviada` que el jefe **puede** revisar (no limpiadas por él). Así, si el único `admin` limpia un coche, no se queda con un contador que nunca baja. La cuenta del creador puede revisar todas, así que cuenta todas. **[Alberto]** D4.
- **Dónde:** en «Limpieza» de la barra de escritorio, en la pestaña «Limpieza» de la rejilla móvil y en «Revisar» de la subnavegación, con la pastilla en tinta del rol de administrador (11.3). En el aviso de Esta semana no hay pastilla: el número va en el texto («3 limpiezas por revisar»). Solo para `admin`.
- **Formato:** número; «9+» a partir de 10. Oculto cuando es 0 (sin «0»).
- **Tiempo real:** se recalcula con `RELEER` cuando cambia `limpiezas`. Las aprobadas que aún se pueden deshacer no se cuentan.
- **Accesibilidad:** el número forma parte del nombre accesible del enlace («Limpieza, 3 por revisar»). Sin `aria-live` en la barra: anunciar cada cambio en todas las pantallas del almacén sería ruido.

---

## 6. Historial de Limpieza (`/limpieza/historial`)

**Objetivo:** responder «¿se limpió el Coche 2 el martes 1 y quién lo revisó?». Lo ven el jefe y el empleado.

```
+-----------------------------------------------+
| Historial de Limpieza                         |  h1
| [ Todos los coches  v ] [ Diciembre 2026  v ] |  Select + Select
| [Todo] [Aprobada] [Rechazada] [Enviada] [Pendiente]   chips de estado
|                                               |
| Martes 8 de diciembre                         |  h2 por cada martes
| +-------------------------------------------+ |  (limpieza.historial.grupo)
| | Coche 1                       [Aprobada]  | |
| | Limpió: empleado de limpieza · 10:42      | |
| | Revisó: jefe · 12:05                    v | |  Collapsible
| |   - Enviada  8 dic 10:42  empleado        | |  eventos (limpieza_eventos)
| |   - Aprobada 8 dic 12:05  jefe            | |
| +-------------------------------------------+ |
| | Coche 3                      [Rechazada]  | |
| | «Los cristales siguen sucios»             | |
| | ...                                       | |
| +-------------------------------------------+ |
|                                               |
|                 [ Ver más ]                   |
+-----------------------------------------------+
```

- **Filtros:** coche (`Select`, incluye los dados de baja con la marca «de baja»), mes (`Select`, por defecto el mes en curso) y estado (chips como los de `Historial.tsx`). Los filtros se guardan en la dirección (`?coche=&mes=&estado=`) para que el botón atrás desde una ficha los conserve.
- **Fila:** una por limpieza (coche y martes), con estado, quién limpió, quién revisó y el último comentario; se despliega para ver todos los eventos. «Ver la limpieza» abre la ficha en solo lectura (con fotos si no han caducado).
- **La misma persona:** si la limpió y la revisó la misma (solo puede la cuenta del creador), una línea más bajo «Revisó», en el color del texto y con peso medio: «La limpió y la revisó la misma persona». Se mira por id, no por nombre, y solo si está aprobada o rechazada.
- **Paginación:** «Ver más», como el historial del almacén.
- **Informe en Excel:** solo el jefe, debajo de los filtros (sección 13).

| Estado | Qué se ve |
|---|---|
| Cargando | `Loader2` centrado, como en el resto de Limpieza (11.1). «Ver más» lleva su propio `Loader2` mientras carga. |
| Vacío sin filtros | «Todavía no hay limpiezas en el historial.» |
| Vacío con filtros | «No hay limpiezas que coincidan con los filtros.» con «Quitar filtros». |
| Error | Aviso `peligro` con «Volver a probar». |
| Sin conexión | Banda `aviso`; lo ya cargado sigue visible. |

---

## 7. Gestión de coches y puntos (`/limpieza/gestion`, solo admin)

**Objetivo:** cargar y mantener los coches reales y la checklist sin tocar código.

Dos vistas con enlaces de segundo nivel (no `Tabs` de Radix, porque son rutas): «Coches» y «Puntos de limpieza». Acción principal de cada vista: «Añadir coche» o «Añadir punto».

### 7.1 Coches

```
+-----------------------------------------------+
| Gestión de Limpieza                           |  h1
| [ Coches ][ Puntos de limpieza ]              |
|                             [ + Añadir coche ]|  Button lg
| +-------------------------------------------+ |
| | Coche 1   «C-01»            [^][v] [...]  | |  subir/bajar: botones 44 px
| | Coche 2                     [^][v] [...]  | |  ... = DropdownMenu
| | Coche 3                     [^][v] [...]  | |     Editar / Dar de baja
| +-------------------------------------------+ |
| De baja                                       |  h2 de grupo; fila atenuada
| | Coche 6                            [...]  | |  como «Sin acceso» de Usuarios
|                                               |     ... = Volver a dar de alta
+-----------------------------------------------+
```

- **Alta y edición:** `Dialog` como `DialogoPersona` de `Usuarios.tsx`: nombre (obligatorio), alias (opcional, inventado o interno; nunca matrículas reales en datos de prueba), notas. Errores con el mismo `Aviso`.
- **Orden:** botones «Subir» y «Bajar» (accesibles con teclado y lector), no arrastrar. Nombre accesible: «Subir Coche 2».
- **Dar de baja:** `AlertDialog` como «Quitar acceso»: «¿Dar de baja Coche 2? Deja de salir en las semanas siguientes. Su historial se conserva.» Si tiene limpiezas sin enviar, de cualquier martes, se avisa: «Tiene 2 limpiezas sin enviar, que dejan de salir en Esta semana.» (ver T3).

### 7.2 Puntos de limpieza

```
+-----------------------------------------------+
| [ Coches ][ Puntos de limpieza ]              |
| [ Comunes a todos los coches  v ]   [ + Añadir punto ]
| +-------------------------------------------+ |
| | Asientos             Pide foto [ off ]  ..| |  Switch, 44 px de objetivo
| | Cristales            Pide foto [ on  ]  ..| |
| | Suelo                Pide foto [ on  ]  ..| |
| +-------------------------------------------+ |
+-----------------------------------------------+
```

- `Select` para elegir qué lista se edita: «Comunes a todos los coches» o un coche concreto (sus puntos propios; debajo, en gris y sin editar, los comunes que también le tocan, para que se vea la checklist completa de ese coche).
- **Alta y edición:** `Dialog` con nombre, «¿Pide foto?» (`Switch`) y a qué se aplica (todos o un coche).
- Cambiar «Pide foto» con el `Switch` se guarda al momento, con toast de confirmación.
- Mismo patrón de orden y baja que los coches.
- Aviso fijo en la vista: «Los cambios cuentan para las limpiezas que aún no se han enviado.» (una limpieza pendiente pasa a exigir un punto nuevo; las enviadas no cambian).

### 7.3 Estados de Gestión

| Estado | Qué se ve |
|---|---|
| Cargando | `Loader2` centrado. |
| Vacío (sin coches) | «Todavía no hay coches.» con botón principal «Añadir el primer coche». |
| Vacío (sin puntos) | «Este coche no tiene puntos propios. Le tocan los comunes.» o, en comunes, «Todavía no hay puntos. Sin puntos, los coches no se pueden marcar como limpios.» con «Añadir punto». |
| Error al cargar | Aviso `peligro` con «Volver a probar». |
| Error al guardar | `Aviso` dentro del diálogo; el formulario no se cierra ni se vacía. |
| Sin conexión | Banda `aviso`; botones de añadir, editar y orden desactivados. |
| Rol no admin | Redirige a `/limpieza`, como `Usuarios.tsx` hace con `/`. |

---

## 8. Requisitos transversales de móvil y accesibilidad

Aplican a todas las pantallas anteriores (criterios de la fase 4 de la ficha).

| Requisito | Cómo se cumple | Dónde ojo |
|---|---|---|
| Objetivos táctiles de 44 px | Acciones principales con botones de 44 px: `Button size="lg"` (h-11) solo en Limpieza o 44 px en toda la app, según decida Alberto (D10). Botones de icono con `h-11 w-11`. Casillas: toda la fila es la etiqueta. | `Button` por defecto mide 40 px (`h-10`) y `size="icon"` también: **no** sirven tal cual (11.7). La X de cierre de `Dialog` y `Sheet` es de 16 px y su texto oculto está en inglés («Close»): propuesta para toda la app en 11.8. |
| Zonas seguras | Barras inferiores fijas con `padding-bottom: max(env(safe-area-inset-bottom), 12px)` (16 px en el paso a paso y en «¡Listo!»). Desde la R4, `index.html` lleva `viewport-fit=cover` y `env(safe-area-inset-*)` vale de verdad en el iPhone. Lo resuelve así (`pantallas/zonasSeguras.ts`): las páginas sin pie fijo acaban con `pb-[max(env(safe-area-inset-bottom),1.25rem)]` (`FINAL_SEGURO`, en lugar de `pb-5`); los diálogos con formulario, `ALTO_DIALOGO` (5 % de aire arriba y abajo, o la zona segura si es mayor) en lugar de `max-h-[90dvh]`; el visor de fotos, `TAMANO_VISOR` (ancho sin la muesca en horizontal y alto sin la barra de inicio); y los avisos de arriba (`avisos.ts`) restan la zona segura de arriba si Sonner la usa. Los lados de la página los aparta `body` (`src/index.css`); lo `fixed` lleva su propio `pl`/`pr`, como el pie fijo. | La cabecera (`BarraSuperior`) no es de Limpieza: su zona segura de arriba la pone quien la lleva. Se comprueba en un iPhone de verdad, en vertical y en horizontal. |
| `aria-live` | Una región `polite` por pantalla para guardados, subidas, progreso y cambios en tiempo real. Errores con `role="alert"`. | No anunciar el contador global. Agrupar anuncios (un mensaje por acción, no uno por re-render). |
| Escape y foco | Diálogos con `Dialog` y `AlertDialog` de Radix: Escape cierra y el foco vuelve al botón que los abrió. Al cambiar de ruta, el foco va al h1 (`tabIndex={-1}`). Al volver de una ficha, el foco vuelve a la fila de ese coche (id en el `state` de la navegación). Al cerrar la foto grande, el foco vuelve a la foto que la abrió, aunque se haya pasado a otra con las flechas. | Un `Dialog` abierto desde un `DropdownMenuItem` puede no devolver bien el foco (pasa ya en Usuarios): abrirlo tras cerrar el menú. |
| Aviso al salir con cambios sin guardar | Sección 3.5. | Trampa T1. |
| Foco visible y contraste AA | Anillo `ring` actual. Distintivos de estado con texto, no solo color (11.2). | Contrastes medidos en 11.2 y 11.9; D7 a D9 son para toda la app o no se aplican. |
| Nombres accesibles | Botones de foto con el punto: «Hacer foto de Cristales», «Repetir foto de Suelo». Casillas con el nombre del punto. Miniaturas con `alt`. | `redactor-ux`. |
| Movimiento reducido | Paso automático entre revisiones y despliegues sin animación si `prefers-reduced-motion`. | |
| Sin conexión | `navigator.onLine` y eventos `online`/`offline` (el indicador de `useConexionTiempoReal` mide el canal de tiempo real, no la red). | La app no tiene service worker: si se abre sin red no carga. Fuera de alcance; solo se cubre perder la red con la app ya abierta. |
| Barra inferior fija sin tapar el foco | En la ficha y en la revisión, el contenedor que hace scroll lleva `scroll-padding-bottom` del alto de la barra (por ejemplo `scroll-pb-36`, junto al `pb-32` de 11.5). Así, al tabular o al saltar a un error, el elemento con foco no queda debajo de la barra (WCAG 2.2, 2.4.11). | Si el scroll es el del documento, la clase va en `html` mientras esa pantalla está abierta. Se comprueba tabulando hasta el último punto a 375 px. |
| Fechas y horas (fase 4) | Formatear siempre con `Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Amsterdam', … })`. `semana` (tipo `date`) es una fecha de calendario: se parte en año, mes y día y no se pasa por UTC (**nada** de `new Date('2026-12-08')`, que en el navegador puede caer en el lunes). «Hoy» y «retrasada» se calculan en `Europe/Amsterdam`, igual que la migración (`(now() AT TIME ZONE 'Europe/Amsterdam')::date`, `20261208000000_limpieza.sql:599`). | Tests en `src/limpieza/modelo.ts` con un martes cerca de medianoche y con el cambio de hora. Formato de los textos («hoy a las 10:42», fecha en lugar de «ayer»): TEXTOS §0. |

### Componentes que se reutilizan (sin crear nuevos)

Las clases exactas de cada pieza están en 11.1.

| Necesidad | Componente existente |
|---|---|
| Listas de coches y de puntos | `ul.divide-y overflow-hidden rounded-xl border` con las filas de `Usuarios.tsx` (11.4). Sin `Card` ni tarjetas sueltas |
| Progreso | `ui/progress` |
| Casillas | `ui/checkbox` dentro de `label` |
| Distintivos de estado | `span` con las clases de `RolYEstado` de `Usuarios.tsx` (11.2). Sin `ui/badge`: ninguna pantalla lo usa |
| Diálogos | `ui/dialog`, `ui/alert-dialog` |
| Comentario de rechazo | `ui/textarea` + `ui/label` |
| Foto grande | `ui/dialog` con la forma de la ventana de zona (`Paneles.tsx`) y `Button variant="outline"` para anterior y siguiente (4.2 y 11.6). Sin `ui/carousel` y sin zoom propio |
| Filtros | `ui/select` y chips de `Historial.tsx` |
| Eventos desplegables | `ui/collapsible` |
| Interruptor «Pide foto» | `ui/switch` |
| Menú de cada fila | `ui/dropdown-menu` |
| Carga | `Loader2` en listas y pantallas, como Usuarios; `ui/skeleton` solo en los huecos de foto |
| Avisos | `Aviso` de `Usuarios.tsx` (conviene sacarlo a un componente común) y `toast` de `sonner` |
| Pantalla de aviso a pantalla completa | `Marco` de `PantallaEntrada.tsx` |
| Subnavegación de Limpieza | El `Enlace` de `BarraSuperior.tsx` repetido en una fila (11.5) |
| Contador | La pastilla en tinta del rol de administrador de `Usuarios.tsx` (11.3) |

No hace falta ninguna pieza nueva del sistema de diseño: ni fuentes, ni tokens, ni componentes de `ui/`. La subnavegación y el contador se montan con piezas que ya existen.

### Trampas para quien implemente

- **T1. Botón atrás sin `useBlocker`.** La app usa `BrowserRouter` (React Router 6.30); `useBlocker` solo funciona con un router de datos (`createBrowserRouter`). Opciones: (a) mover a `createBrowserRouter` en la fase 3 (decide `arquitecto-frontend`) o (b) no bloquear el atrás y confiar en que las operaciones en curso viven en `useLimpieza.ts` y terminan solas. Recomiendo (b) en la fase 4 y valorar (a) si se ve que hace falta.
- **T2. Fotos huérfanas. Resuelta en la fase 2** (`supabase/migrations/20261208000000_limpieza.sql:646-705`). «Repetir foto» sigue dejando la anterior en el bucket, pero la política «Subir fotos de limpieza» exige que la ruta empiece por la carpeta `<limpieza_id>/` y `fotos_caducadas()` devuelve todos los objetos de esa carpeta, también las fotos repetidas que ya no apunta ninguna fila. Para la app: subir siempre a `<limpieza_id>/…`; si no, la subida falla.
- **T3. Coche dado de baja con limpieza sin enviar.** `preparar_semana()` deja de crear filas, pero la de este martes sigue `pendiente` y, pasado el martes, saldría como «retrasada» para siempre. Propuesta: Esta semana y el contador ignoran limpiezas de coches inactivos; el historial las sigue mostrando.
- **T4. Puntos cambiados con limpiezas abiertas.** La completitud se calcula con los puntos activos en el momento de enviar. Un punto dado de baja con resultado guardado se sigue mostrando en la revisión, marcado «punto ya no activo».
- **T5. «Suya» incluye `limpiado_por` vacío.** Antes del primer envío, cualquier `admin` puede marcar puntos de una limpieza que está haciendo el empleado. No es un fallo de permisos, pero la ficha debe reflejar los cambios ajenos en tiempo real para que no se pisen.
- **T6. Logo y menú para el rol `limpieza`.** `MenuGeneral` usa `ROLES[perfil.rol]`: sin el texto de `limpieza` en `ROLES` (fase 3), el menú se rompe al abrirlo.

---

## 9. Para `redactor-ux` y `disenador-ui`

### Para `redactor-ux` (D.2, `docs/limpieza/TEXTOS.md`)

**Navegación**
- Nombre del apartado en barra y pestaña («Limpieza») y nombre accesible con contador («Limpieza, N por revisar»).
- Entradas de la subnavegación (4 columnas de unos 94 px a 375 px; resuelto en TEXTOS, sección 13, nota 2): Esta semana, Revisar, Historial, Gestión; y las de Gestión: Coches, Puntos de limpieza.
- «Exportar» como opción del menú ☰ en el móvil.
- Nombre accesible del logo para el rol `limpieza`.
- Texto de `ROLES.limpieza` (nombre y qué puede hacer) para Usuarios y el menú.
- Pantalla «Limpieza no está disponible»: título, explicación y Salir.

**Esta semana**
- Título con fecha del martes, resumen «N de M coches limpios», cabeceras de grupo (Por hacer, Enviadas, Aprobadas), aviso del jefe «N por revisar».
- Línea de cada fila de coche («tarjeta» en las claves): progreso «N de M hechos», fecha de semana pasada, «Enviada hoy a las 10:42», llamada en rechazadas («Corregir»), nombre accesible completo de la fila.
- Estados: cargando, sin coches (empleado y admin), todo limpio, error al cargar, semana sin preparar, sin conexión, anuncios en tiempo real.

**Ficha del coche**
- Volver, banda de rechazo (introducción y llamada a corregir), banda de enviada, banda de aprobada, banda de solo lectura (no es suya), «pide foto».
- Botones: «Hacer foto de X», «Repetir foto de X», «Reintentar», «Marcar como limpio», «Enviando…».
- Línea de «Falta: …» (con plural y con mezcla de casillas y fotos), «Guardando…», «Sin conexión».
- Estados de foto: subiendo, no se ha subido, formato no válido, foto borrada a los 90 días.
- Toast de envío y anuncios de `aria-live` (guardado, foto guardada, error).
- Diálogo de salida con cambios sin guardar (título, texto, Seguir editando, Salir sin guardar).
- Errores de la base de datos traducidos: falta un punto o una foto; la limpieza ya no está pendiente ni rechazada; no es tuya; sin permiso; foto demasiado grande (más de 10 MB) o de tipo no admitido; sin conexión; error desconocido.

**Revisión**
- Título de la cola, grupo «las tuyas», contador «1 de 3», línea de quién limpió y cuándo.
- Botones Aprobar y Rechazar; texto de desactivado «La limpiaste tú…»; toasts de aprobado y devuelto; texto de «Deshacer» si se elige la opción D3-b.
- Diálogo de rechazo: título, descripción, etiqueta, ayuda de campo vacío, Cancelar, Rechazar.
- `alt` de las fotos grandes; nombre accesible del botón de cada foto («Ampliar la foto de X»); en el diálogo de la foto grande, el título (el punto), la posición («Foto 1 de 3») y los nombres accesibles de «Foto anterior» y «Foto siguiente». Sin textos de zoom ni de carrusel (4.2).
- Estados: vacío, solo quedan las tuyas, foto que no carga, otro administrador ya la revisó, sin conexión.
- Errores traducidos: revisar la propia; ya no está enviada; rechazar sin comentario.

**Historial**
- Título, filtros (todos los coches, meses, chips de estado), «de baja», «Limpió», «Revisó», nombres de acciones de evento (Enviada, Aprobada, Rechazada), «Ver la limpieza», «Ver más», «Quitar filtros», estados vacío con y sin filtros, error.

**Gestión**
- Títulos de vistas, «Añadir coche», «Añadir punto», campos del diálogo (nombre, alias, notas, pide foto, a qué se aplica), «Subir/Bajar X», «Editar», «Dar de baja», «Volver a dar de alta», confirmación de baja (con el caso de limpieza abierta), aviso «Los cambios cuentan para…», estados vacíos, toasts de guardado, errores de validación.

**Comunes**
- Texto oculto en inglés «Close» de `Dialog` y `Sheet` → «Cerrar» (afecta a toda la app; ver 11.8).

### Para `disenador-ui` (D.3, sección propia en este archivo)

Atendido en la sección 11 (revisada el 2026-12-09). Esta lista es el encargo original; donde no coincida con la 11, manda la 11: distintivos con las clases de Usuarios y no con `Badge`, enviada en tinta y sin color nuevo, filas de lista y no tarjetas, y foto grande en un `Dialog` sin carrusel.

- **Distintivos de estado** para pendiente, enviada, aprobada, rechazada y «retrasada» (solo con pendiente o rechazada, nunca con enviada). Claro y oscuro, contraste AA, con texto siempre (no solo color).
- **Contador:** distintivo con número sobre el icono de la barra (visible también sin etiqueta entre `sm` y `md`), sobre la pestaña móvil y en la subnavegación; formato «9+».
- **Subnavegación de Limpieza:** estilo de los enlaces de 2 y 4 columnas, estado activo coherente con la raya lima de la barra o con los chips del historial.
- **Fila de coche** de Esta semana y de la cola: jerarquía nombre, distintivo, progreso y comentario de rechazo.
- **Fila de punto** de la ficha: casilla de fila completa, punto con foto (sin hacer, subiendo, error, hecho con miniatura), «pide foto».
- **Barra inferior fija** (ficha y revisión) con zona segura y la línea de «Falta».
- **Bandas de estado** de la ficha (rechazada con comentario, enviada, aprobada, solo lectura).
- **Foto grande** de la revisión (relación 4:3, fondo, hueco de carga) y el **diálogo** donde se abre en grande, con el `Dialog` de la app (4.2).
- **Banda de sin conexión**, común a todas las pantallas de Limpieza.
- Botón de cierre de `Dialog` y `Sheet` a 44 px (afecta a toda la app; propuesta en 11.8).

---

## 10. Decisiones de Alberto

**Decidido el 2026-12-09:** se aceptan todas las propuestas de esta tabla y las de 11.9 (D7 a D9). D7 a D10 se hacen en toda la app, en un cambio aparte de Limpieza.

| # | Decisión | Propuesta (aceptada) | Alternativa (descartada) |
|---|---|---|---|
| D1 | Móvil del administrador: Limpieza en la rejilla de 5 | Limpieza sustituye a Exportar; Exportar pasa al menú ☰ (solo móvil). `equipo` no cambia. | Rejilla de 6 columnas. |
| D2 | Menú ☰ del empleado | Tema, instalar, Salir **y «Cambiar mi contraseña»** (la ficha dice solo tema, instalar y salir). | Quitar también cambiar contraseña: tendría que pedírsela al jefe. |
| D3 | Confirmar al aprobar (aprobar es definitivo, propuesta aún por confirmar en la ficha) | (b) Aprobar sin diálogo y con «Deshacer» 5 segundos en el toast: la escritura se hace al acabar ese tiempo. | (a) Diálogo de confirmación en cada aprobación (un toque más por coche). (c) Sin confirmación ni deshacer. |
| D4 | Qué cuenta el contador | Solo las enviadas que ese jefe puede revisar (no las suyas). | Todas las enviadas. |
| D5 | Enviar sin confirmación | «Marcar como limpio» envía directamente; si algo está mal, el jefe la devuelve. | Diálogo «¿Enviar Coche 3 al jefe?». |
| D6 | Coches dados de baja con limpieza sin enviar (T3) | Dejan de salir en Esta semana y en el contador; quedan en el historial. | Siguen saliendo con la marca «de baja» hasta que alguien los envíe. |
| D10 | Botones de 44 px (criterio de la fase 4; 11.7) | (b) 44 px en toda la app, en un cambio aparte de Limpieza, para que ningún apartado tenga botones de otra altura. | (a) `Button size="lg"` (44 px) solo en Limpieza: más rápido, pero Limpieza mediría distinto que el resto. |

---

## 11. Aspecto visual (disenador-ui)

Paso D.3. Lo escribió `disenador-ui` el 2026-12-08 y lo revisó el 2026-12-09, a petición de Alberto: **Limpieza es un apartado más de Verdnatura**, con la misma tipografía, los mismos componentes y el mismo estilo. Todo lo que hay aquí sale de lo que ya existe en `src/index.css`, `tailwind.config.ts`, `src/components/ui/`, `BarraSuperior.tsx`, `MenuGeneral.tsx` y las pantallas de Artículos, Nave, Historial, Usuarios y Exportar. Cada pieza dice de dónde se copia. No hay fuentes, tamaños, tokens ni componentes nuevos; las tres excepciones (11.3, 11.7 y 11.8) van justificadas. Es especificación: no cambia código. Los textos son los de `docs/limpieza/TEXTOS.md`.

Contrastes calculados con la fórmula de WCAG 2.1 sobre los valores HSL de `src/index.css` (texto: 4,5:1 como mínimo).

### 11.1 Elemento de Limpieza → equivalente que ya existe

**Tipografía.** Poppins, la única familia (`tailwind.config.ts`), con el `letter-spacing: 0.015em` del `body`. Limpieza usa solo los tamaños y pesos que ya usan esas pantallas:

| Tamaño | Dónde se usa hoy | En Limpieza |
|---|---|---|
| `text-2xl font-bold` | h1 de Artículos, Historial y Usuarios | h1 de cada pantalla |
| tamaño base `font-medium` | nombre en la fila de Usuarios | nombre del coche y del punto |
| `text-sm` | subtítulos, avisos, líneas secundarias, botones, chips | lo mismo |
| `text-sm font-semibold text-muted-foreground` | h2 «Sin acceso» de Usuarios | cabeceras de grupo |
| `text-xs font-semibold` | distintivos de rol y «Sin acceso» de Usuarios | distintivos de estado |
| `text-[11px] font-semibold` | pastilla «Tú» de Usuarios, rol del menú, pestañas móviles | contador |
| `text-[13px] font-semibold tracking-[0.06em]` | enlaces de la barra | subnavegación de Limpieza |

**Piezas:**

| Elemento de Limpieza | Equivalente en la app | Clases |
|---|---|---|
| Página | Usuarios:443, Historial:53 | `BarraSuperior className="sticky top-0"` + `main.mx-auto max-w-3xl space-y-5 px-4 py-5 sm:py-6` |
| Título de página | Artículos:88, Historial:54, Usuarios:446 | `h1.text-2xl font-bold` |
| Subtítulo | Artículos:89, Usuarios:447 | `p.text-sm text-muted-foreground`, junto al h1 dentro de `div.space-y-1` |
| Título con acción («Añadir coche», «Añadir punto») | Usuarios:444-452 | `div.flex flex-wrap items-end justify-between gap-3` + `Button className="gap-2"` con icono `h-4 w-4` |
| Cabecera de grupo (Por hacer, Enviadas, Aprobadas, Las tuyas, De baja) | Usuarios:473-476 | `section.space-y-2` + `h2.text-sm font-semibold text-muted-foreground` |
| Lista (coches, cola, gestión, puntos) | Usuarios:471 | `ul.divide-y overflow-hidden rounded-xl border` |
| Fila de coche (lo que D.1 llama «tarjeta») | fila de Usuarios:329-345 | ver 11.4 |
| Fila de punto de la ficha | la misma fila de Usuarios | ver 11.4 |
| Fila de coche de baja (Gestión) | fila «Sin acceso» de Usuarios:329 | `bg-muted/40` y nombre en `text-muted-foreground`, dentro del grupo «De baja» |
| Eventos del historial de Limpieza | `ListaHistorial` | `ol.divide-y rounded-lg border bg-card` con filas `px-3 py-2.5 text-sm`. Sin círculo: el distintivo ya lleva el icono y la palabra (12.4). En el móvil la lista y los botones ocupan toda la fila, también bajo el círculo del coche (`col-span-2 sm:col-span-1 sm:col-start-2`) |
| Filtros del historial | Chip de Artículos:18, chips de Historial:85 | `rounded-full border px-3 py-1 text-sm`; activo `border-primary bg-primary text-primary-foreground`; inactivo `bg-card hover:bg-accent`. Se ven de 30 px, pero el objetivo mide 44 px con `relative after:absolute after:inset-x-0 after:-inset-y-2`, y van en `gap-x-2 gap-y-4` para que los objetivos no se pisen. Los dos `Select` van como en el Historial, en `flex flex-col gap-2 sm:flex-row`; «Coche», «Mes» y «Estado» son etiquetas ocultas (`sr-only`), porque el valor elegido ya lo dice |
| Botón principal | `ui/button` por defecto | `Button` (lima), a 44 px según D10 (11.7) |
| Botón secundario | Cancelar de Usuarios:229 | `Button variant="outline"` |
| Botón de icono (menú «...», Subir, Bajar) | Usuarios:349 | `Button variant="ghost" size="icon"` tal cual: mide 44 px desde D10 (11.7). Sin `h-9 w-9` como Usuarios |
| Menú de cada fila | Usuarios:347-367 | `DropdownMenu`, `DropdownMenuItem className="gap-2"` con icono `h-4 w-4`; «Dar de baja» en `text-peligro-texto focus:text-peligro-texto`, como «Quitar acceso» |
| Distintivo de estado | rol y «Sin acceso» de Usuarios:378-393 | ver 11.2 |
| Aviso de error | `Aviso` de Usuarios:44 | `p role="alert"` `rounded-lg border border-peligro-borde bg-peligro-suave px-3 py-2 text-sm text-peligro-texto` |
| Aviso con acción («N limpiezas por revisar») | aviso «sin ubicar» de Artículos:95 | ver 11.5 |
| Bandas de estado de la ficha | aviso de Artículos:95 y caja de Usuarios:104 | ver 11.5 |
| Banda de sin conexión | fila «Sin ubicar» de Paneles:364 | ver 11.5 |
| Diálogo (rechazar, alta y edición de coche y punto) | `DialogoPersona` de Usuarios, `DialogoExportar` | `DialogContent className="max-w-md"`, `DialogHeader`, `DialogTitle`, `DialogDescription`, `Label` y campo, `Aviso` y `DialogFooter` con Cancelar (`outline`) y la acción |
| Confirmación (dar de baja, salir sin guardar) | «Quitar acceso» de Usuarios:485 | `AlertDialog` tal cual |
| Estado vacío | Artículos:142, Historial:111 | `div.rounded-xl border border-dashed p-8 text-center text-muted-foreground` + icono `mx-auto mb-2 h-8 w-8` (`Car` en Esta semana y Gestión, `ClipboardCheck` en la cola, `History` en el historial) y, si hay acción, el botón debajo |
| Cargando | Usuarios:463 | `div.flex justify-center py-10` + `Loader2 h-5 w-5 animate-spin text-muted-foreground` |
| «Ver más» | Historial:117 | `Button variant="outline"` centrado, con `Loader2 h-4 w-4 animate-spin` mientras carga |
| Pie de acciones | FichaArticulo:540, Paneles:289 | `flex gap-2 border-t px-5 py-3`, fijo abajo (11.5) |
| Foto grande | foto principal de FichaArticulo:255 | ver 11.6 |
| Diálogo de la foto grande | ventana de zona, Paneles:202-300 | ver 11.6 |
| Miniatura | miniaturas de FichaArticulo:270 | `h-16 w-16 overflow-hidden rounded-md border bg-white` + `img.h-full w-full object-contain` con `width={64} height={64}` (reserva el hueco y no salta la fila) |
| Hueco sin foto (borrada, no carga) | hueco «Haz o sube una foto» de FichaArticulo:262 | `rounded-lg border-2 border-dashed text-muted-foreground`, icono `h-8 w-8` y `text-sm` |
| Progreso | `ui/progress` | tal cual |
| Casilla | `ui/checkbox` | tal cual (`h-4 w-4`); el objetivo táctil es la fila |
| Interruptor «Pide foto» | `ui/switch` | Se ve tal cual (24 px de alto), con objetivo de 44 × 44 px (`OBJETIVO_44` en `GestionPuntos.tsx`, un `after` como el de los chips de 11.1). En la fila, dentro de un `label` de 44 px con su texto |
| Avisos breves | `sonner` | tal cual |

### 11.2 Distintivos de estado

Mismo patrón que los distintivos de Usuarios (`RolYEstado`, Usuarios:378-393): `span` con `inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold` e icono `h-3 w-3` (como `ShieldCheck` en el rol de administrador). Sin borde, como todos los distintivos de la app. **No se usa `ui/badge`:** ninguna pantalla lo usa y sus variantes (lima con texto blanco, `div`, anillo de foco) no se parecen a los distintivos que se ven en la app.

| Estado (texto de TEXTOS) | Clases, copiadas de | Contraste claro | Contraste oscuro | Icono lucide-react |
|---|---|---|---|---|
| Pendiente | `bg-muted text-foreground` (rol «Equipo», Usuarios:383) | 16,38:1 | 15,05:1 | `CircleDashed` |
| Enviada | `bg-marca-tinta text-white dark:bg-white dark:text-marca-tinta` (rol «Administrador», Usuarios:383) | 17,49:1 | 17,49:1 | `Send` |
| Aprobada | `bg-correcto-suave text-correcto-texto` («Con stock», `src/articulos/modelo.ts:75`) | 4,63:1 | 9,96:1 | `CircleCheck` |
| Rechazada | `bg-peligro-suave text-peligro-texto` («Sin acceso», Usuarios:392; «Bajo mínimo») | 7,61:1 | 10,20:1 | `CircleX` |
| Retrasada | `bg-aviso-suave text-aviso-texto` (chip «Sin ubicar», Artículos:30) | 8,89:1 | 12,94:1 | `ClockAlert` |
| Tuya (cola de revisión) | igual que Pendiente | 16,38:1 | 15,05:1 | `UserRound` |
| Reasignada (historial, M5; añadida por `limpieza` en el paso 5.3, ver §12.3) | igual que Pendiente: sin token nuevo | 16,38:1 | 15,05:1 | `ArrowRightLeft` (el de los traslados del historial del almacén) |

- **Enviada en tinta.** Es el único estilo de distintivo que ya existe y no es ni neutro ni de alerta, y en la app ya significa «administrador». Una enviada está esperando al administrador: no hace falta un color nuevo.
- **El estado nunca va solo en color:** siempre lleva la palabra. El icono va además, con `aria-hidden`, como `ShieldCheck`. El estado se lee en el nombre accesible de la fila (`limpieza.tarjeta.aria`).
- **«Retrasada» solo en pendientes y rechazadas**, nunca en enviadas (FICHA §4 y TEXTOS §13, nota 1). Si salen dos, el orden es «Rechazada» y después «Retrasada».
- El error de subida de una foto usa `CircleAlert`, no `CircleX`, para no confundirlo con «Rechazada».
- El mapa vive en `src/limpieza/modelo.ts` con la forma de `ESTADOS` de artículos: `{ nombre, clase, icono }` por estado.

### 11.3 Contador de pendientes de revisar

Hoy no hay contador en la app. Lo más parecido, el número dentro de los chips de Artículos (`<span className="opacity-70">`), no sirve: entre `sm` y `md` la barra solo enseña el icono, y en la pestaña móvil no cabe texto al lado. Por eso se reutiliza la pastilla en tinta del rol de administrador (el contador solo lo ve el administrador):

`rounded-full bg-marca-tinta px-1.5 py-0.5 text-[11px] font-semibold leading-none tabular-nums text-white dark:bg-white dark:text-marca-tinta` (17,49:1).

| Dónde | Posición |
|---|---|
| Barra de escritorio, `Enlace` «Limpieza» | En línea, detrás de la etiqueta (el `gap-2` ya existe): icono, «Limpieza», pastilla. Entre `sm` y `md`, icono y pastilla |
| Pestaña móvil «Limpieza» | Sobre el círculo del icono: el `span` del círculo pasa a `relative` y la pastilla va `absolute -right-2 -top-1`. Es la única posición nueva y se justifica porque la columna mide unos 75 px y no cabe nada al lado de la etiqueta |
| Subnavegación «Revisar» | En línea, detrás de la palabra |
| Aviso de Esta semana | Sin pastilla: el número va en el texto («3 limpiezas por revisar») |

- Formato: hasta 9 y «9+» desde 10 (`limpieza.contador`). Con 0 no se pinta.
- Accesibilidad: la pastilla lleva `aria-hidden="true"` y el número va en el nombre del enlace (`limpieza.nav.apartado.aria`: «Limpieza, 3 por revisar»). Sin `aria-live` (§5).

### 11.4 Filas: coche y punto

**Fila de coche** (Esta semana, cola de revisión), igual que la de Usuarios:329-345. Toda la fila es un enlace:

```
| (o)  Coche 3  [x Rechazada] [reloj Retrasada]          > |   círculo h-10, nombre font-medium y distintivos en línea
|      «Los cristales siguen sucios»                       |   solo en rechazadas
|      5 de 5 hechos · Corregir                            |   text-sm text-muted-foreground
```

- `li > Link` con `flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring`. El anillo va hacia dentro porque la lista tiene `overflow-hidden`; el fondo al pasar el ratón es el de los chips y los botones `outline`.
- Círculo: `flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground` con `Car h-4 w-4` (avatar de Usuarios con el gris del icono de `ListaHistorial`).
- Nombre y distintivos: `p.flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium`, exactamente como el nombre y «Tú» de Usuarios:340.
- Comentario de rechazo: `text-sm text-peligro-texto line-clamp-2`, entre comillas angulares.
- Línea secundaria: `text-sm text-muted-foreground`.
- A la derecha, `ChevronRight h-4 w-4 shrink-0 text-muted-foreground`.
- Alto: 64 px como mínimo (12 + 40 + 12), lo que pide D.1.

**Fila de punto** (ficha), en la misma lista de Usuarios, con `li.flex flex-wrap items-center gap-3 px-4 py-3`:

| Fila | Aspecto |
|---|---|
| Sin foto | `li > label` y el `label` ocupa todo el ancho y el alto de la fila (`flex w-full items-center gap-3`, con el `px-4 py-3` pasado del `li` al `label`). Un `li` no puede ser un `label`: el `ul` solo admite `li` como hijos. A la izquierda, un hueco `h-8 w-8` con la `Checkbox` centrada; nombre `font-medium`. Alto: 56 px. Hecho: la casilla marcada; el nombre no se tacha |
| Con foto, sin hacer | Nombre y debajo «Pide foto» (`text-sm text-muted-foreground`). `Button variant="outline" size="lg"` con `Camera` a la derecha; si no cabe a 375 px, baja a otra línea a todo el ancho (`basis-full sm:basis-auto`) |
| Subiendo | Miniatura local (11.1) con `opacity-60`, `Loader2 h-4 w-4 animate-spin` y «Subiendo foto…» en `text-sm text-muted-foreground` |
| Error al subir | `CircleAlert h-4 w-4` y el texto en `text-sm text-peligro-texto`; `Button variant="outline" size="lg"` «Reintentar» |
| Hecho | Miniatura de FichaArticulo (`h-16 w-16`, abre la foto) en lugar del hueco de la casilla, y `Button variant="outline" size="lg"` «Repetir foto» |
| Foto borrada (fase 6) | Hueco `h-16 w-16 rounded-md border-2 border-dashed` con `ImageOff h-4 w-4` y el texto de TEXTOS. Un punto hecho sin foto que no se sabe si la tuvo: sin hueco, solo «Hecho, sin foto» (13.2) |

### 11.5 Avisos, bandas, pie fijo y subnavegación

**Aviso «N limpiezas por revisar»** (solo administrador, Esta semana): la estructura del aviso «sin ubicar» de Artículos:95, como `Link` y en neutro, porque no es un problema: `flex w-full items-center gap-3 rounded-xl border bg-muted/40 p-3 text-left text-sm`, `ClipboardCheck h-4 w-4 shrink-0`, texto `flex-1` y «Ir a revisar» (`limpieza.semana.aviso_revisar.boton`) en `font-semibold underline-offset-2 hover:underline`.

**Bandas de la ficha:** la misma estructura en un `div` (`role="note"` en la de rechazo): `flex items-start gap-3 rounded-xl border p-3 text-sm` con el icono `h-4 w-4 shrink-0 mt-0.5`.

| Banda | Colores (de dónde) | Icono |
|---|---|---|
| Rechazada | `border-peligro-borde bg-peligro-suave text-peligro-texto` (`Aviso`); el comentario en `font-semibold` | `CircleX` |
| Enviada | `bg-muted/40` (caja de Usuarios:104; TEXTOS la pide neutra) | `Send` |
| Aprobada | `border-correcto-borde bg-correcto-suave text-correcto-texto` (tokens existentes) | `CircleCheck` |
| Solo lectura (no es suya) | `bg-muted/40` | `Lock` |

**Banda de sin conexión** (todas las pantallas de Limpieza): la fila «Sin ubicar» de Paneles:364, a todo el ancho bajo la cabecera, `flex items-center gap-2.5 border-b border-aviso-borde bg-aviso-suave px-4 py-2 text-sm text-aviso-texto` con `WifiOff h-4 w-4 shrink-0`.

**Pie fijo** (ficha y revisión): el pie de FichaArticulo:540 (`flex gap-2 border-t px-5 py-3`) fijado abajo, con `fixed inset-x-0 bottom-0 z-20 bg-card pb-[max(env(safe-area-inset-bottom),12px)]` y el contenido dentro de `mx-auto w-full max-w-3xl px-4` (y no `px-5`: así los botones quedan alineados con las fotos y las listas de la página, que usa `px-4`). La página lleva `pb-32` para que la última fila no quede tapada, y el contenedor que hace scroll lleva `scroll-pb-36` para que la barra tampoco tape el elemento con foco al tabular (§8).
- Ficha: encima del botón, la línea «Falta: …» en `text-sm text-muted-foreground`; debajo, `Button size="lg" className="w-full"`.
- Revisión: «Rechazar» `Button variant="outline" size="lg" className="flex-1"` y «Aprobar» `Button size="lg" className="flex-[2]"`. El rojo relleno (`destructive`) se queda para el botón final del diálogo de rechazo, como en las confirmaciones de Usuarios.
- Con `viewport-fit=cover` (R4), `env(safe-area-inset-bottom)` es la barra de inicio del iPhone; donde vale 0, el `max(…, 12px)` deja el margen (§8).

**Subnavegación de Limpieza:** es el `Enlace` de `BarraSuperior.tsx` repetido en una fila. `nav.grid grid-cols-2|4 border-b`; cada enlace `relative flex h-11 items-center justify-center gap-2 font-semibold`:
- Activo: `text-foreground` y la raya de la barra, `absolute inset-x-2.5 bottom-0 h-[3px] rounded-t-full bg-marca-lima-oscuro dark:bg-primary`.
- Inactivo: `text-marca-gris hover:text-foreground dark:text-muted-foreground dark:hover:text-foreground`.
- Tamaño de letra: desde `sm`, el de la barra (`text-[13px] tracking-[0.06em]`); por debajo de `sm`, el de las pestañas móviles (`text-[11px] tracking-[0.02em]`), porque a 375 px cada una de las 4 columnas mide unos 94 px y «Esta semana» (11 caracteres) a 13 px no cabe. Si tampoco cabe a 11 px, va en dos líneas sin acortarla (TEXTOS, sección 13, nota 2). Se comprueba a 375 px en la fase 3.

### 11.6 Foto grande en la revisión

- Es la foto principal de la ficha de artículo (FichaArticulo:255): `div.overflow-hidden rounded-lg border bg-white` con `img.aspect-[4/3] w-full object-contain`. Con `object-contain` el jefe ve la foto entera, sin recortes. El fondo blanco es el mismo que el de las fotos de artículos, también en oscuro.
- Una columna, al ancho del contenido (`max-w-3xl`, unos 740 px en escritorio y todo el ancho en el móvil). Encima de cada foto, el nombre del punto como h2 de grupo (`text-sm font-semibold text-muted-foreground`). Lleva `width={1600} height={1200}`, `decoding="async"` y `loading="lazy"` salvo la primera.
- **La foto es un `button`** (todo el hueco), con `cursor-zoom-in` y el anillo de foco de los botones (`focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`). Sin icono encima. Nombre accesible: `limpieza.foto.ampliar`.
- **Al tocarla se abre dentro de la app** (decisión del director, 2026-12-09: no se abre el original en otra pestaña porque saca al usuario de la app). Es el `Dialog` de `ui/dialog` con la forma de la ventana de zona (Paneles:202-300), sin carrusel y sin zoom propio:
  - `DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1rem)] max-w-3xl flex-col gap-0 overflow-hidden rounded-xl p-0 sm:max-h-[88dvh] [&>button:last-child]:right-3 [&>button:last-child]:top-3"`: las clases de Paneles:205-206 con el ancho de las páginas de Limpieza (`max-w-3xl`) en lugar de `max-w-4xl`.
  - Cabecera, la de Paneles:218: `header.border-b px-5 pb-3 pt-4`. Dentro, `DialogTitle` **visible** con el nombre del punto, en `text-xl font-semibold` y con `pr-8` para no chocar con la X (Paneles:219; `pr-14` si se aplica 11.8). Debajo, si hay más de una foto, `DialogDescription` con «Foto 1 de 3» en `mt-0.5 text-xs text-muted-foreground` (la línea de datos de Paneles:233). Con una sola foto, `aria-describedby={undefined}` en `DialogContent`.
  - Foto: `div.flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-white` + `img.max-h-[70dvh] w-full object-contain`. Con `object-contain` se ve entera y, sin el marco 4:3 de la página, una foto vertical del móvil gana alto. Fondo blanco, como en la página y en las fotos de artículos, también en oscuro. Se comprueba con `estudio:prueba-navegador` a 375 px, con el móvil en horizontal (que el pie no quede tapado) y en escritorio.
  - Pie, el de Paneles:289: `footer.flex items-center justify-between gap-2 border-t px-5 py-3` con dos `Button variant="outline" size="icon" className="h-11 w-11"`: `ChevronLeft h-4 w-4` («Foto anterior») y `ChevronRight h-4 w-4` («Foto siguiente»). Desactivados en la primera y en la última foto. Las flechas ← y → del teclado hacen lo mismo (un `onKeyDown` en `DialogContent`). Con una sola foto no hay pie.
  - Cierre: la X de los diálogos de la app (la de `ui/dialog`, con el tamaño de 11.8 si se aplica), Escape o tocar fuera. El foco vuelve a la foto que lo abrió.
  - Lo mismo abre la miniatura de la ficha (11.4), con una sola foto.
  - Ampliar más: el zoom con dos dedos del móvil sigue funcionando (el `viewport` de `index.html:5` no lo bloquea). No se añade zoom propio.
- Cargando: `ui/skeleton` con `className="aspect-[4/3] w-full rounded-lg"`, para que la página no salte. Dentro del diálogo, el mismo `ui/skeleton` en el hueco de la foto.
- Error de carga o foto borrada: el hueco de FichaArticulo:262 (`aspect-[4/3] rounded-lg border-2 border-dashed text-muted-foreground`) con `ImageOff h-8 w-8` y el texto. Si es un error, debajo `Button variant="outline" size="lg"` «Reintentar». Igual dentro del diálogo.
- Textos: `limpieza.revision.foto.alt` (alt), `limpieza.foto.ampliar` (botón de la foto en la revisión y de la miniatura en la ficha), `limpieza.revision.visor.anterior` y `.siguiente` (flechas) y `comun.cerrar.aria` (X).

### 11.7 Tamaños

- **Botones de 44 px: aplicado en toda la app (D10, 2026-12-09).** En `src/components/ui/button.tsx`, `size="default"` pasa de `h-10` a `h-11` y `size="icon"` de `h-10 w-10` a `h-11 w-11`. `lg` sigue en `h-11 px-8` (mismo alto, más relleno) y `sm` sigue en `h-9`. `AlertDialogAction` y `AlertDialogCancel` usan `buttonVariants()`, así que también miden 44. Limpieza usa el `Button` por defecto: donde este documento dice `size="lg"`, vale el tamaño por defecto (los dos miden 44 px; `lg` solo añade relleno lateral).
- **Botones de icono:** `size="icon"` tal cual (44 px). Ya no hace falta `className="h-11 w-11"`.
- **Quedan más pequeños** porque la pantalla fija la altura a mano (no se tocan pantalla por pantalla; van al backlog): `BarraSuperior.tsx` («Nuevo artículo» `h-10`, menú ☰ `h-9 sm:h-10`), `MenuGeneral.tsx` (`h-10 w-10`), los botones flotantes del mapa en `Nave.tsx` (`h-9 sm:h-10`), `BarraEdicion.tsx` y `PanelEdicion.tsx` (`h-9`, `h-8` y `size="sm"`), `FichaArticulo.tsx` (`size="sm"`, `h-9`, `h-7`), `ArmarioEditable.tsx` (`h-7`), `ControlesArticulo.tsx` (`h-9`, o `h-11` en grande), `Paneles.tsx` (`h-8`), `DetalleArticulo.tsx` (`h-7`), `Usuarios.tsx` (menú «...» `h-9`) y `CodigosQR.tsx` (`size="sm"`).
- **Filas:** 64 px la de coche y 56 px la de punto sin foto (11.4); las de Gestión con `Switch`, `py-3` como en Usuarios.
- **Espaciado:** solo medidas que ya usan esas pantallas. `gap-1` (icono del distintivo), `gap-x-2 gap-y-0.5` (nombre y distintivos), `gap-2` (pie y filtros), `gap-3` (fila y aviso), `px-4 py-3` (fila), `p-3` (aviso y banda), `space-y-2` (grupo), `space-y-5` (página) y `p-8` (estado vacío).

### 11.8 Botón de cierre de `Dialog` y `Sheet` (hallazgo 7 de D.1)

**Aplicado en toda la app el 2026-12-09** (apartado C de `docs/PLANNING.md`, ligado a D10).

| | Antes | Ahora |
|---|---|---|
| Objetivo de la X | 16 × 16 px, sin relleno, `right-4 top-4` | 44 × 44 px (`h-11 w-11`), `right-2 top-2`, icono `h-4 w-4` centrado |
| Forma | `rounded-sm opacity-70`; en el diálogo, `data-[state=open]:bg-accent` la pintaba siempre con fondo gris | La de los botones de icono: `rounded-full text-muted-foreground`, fondo `accent` y texto `foreground` al pasar el ratón |
| Foco | `focus:ring-2` (también al hacer clic) | `focus-visible:ring-2 ring-ring ring-offset-2` (solo con teclado, en lima oscuro por D9) |
| Texto oculto | «Close» | «Cerrar» (`comun.cerrar.aria`); el icono lleva `aria-hidden` |

- Las clases viven en un solo sitio, `src/components/ui/cerrar.ts` (`cerrarClase`), que usan `dialog.tsx` y `sheet.tsx`.
- **Sigue siendo el último `button` hijo:** `Buscador.tsx:135` la oculta con `[&>button:last-child]:hidden` y `Paneles.tsx:206` la recoloca con `[&>button:last-child]:right-3 top-3`.
- Hueco para la X en las cabeceras:
  - `DialogHeader` y `SheetHeader`: `px-10` en el móvil (título centrado) y `sm:pl-0 sm:pr-10` desde `sm`. Con el `p-6` del diálogo, el título acaba a 64 px del borde y la X ocupa de 8 a 52 px: 12 px de aire (medido a 375 px y a 1024 px).
  - `FichaArticulo.tsx:199`: `pl-5 pr-14` (y `sm:pl-5 sm:pr-14`, para ganar al `sm:pl-0` del componente). Título a 56 px del borde; la X, de 8 a 52.
  - Ventana de zona, `Paneles.tsx:219`: la fila del título pasa de `pr-8` a `pr-14`.
- `DialogFooter` y `SheetFooter` llevan ahora `gap-2` en el móvil (`sm:gap-0` desde `sm`): con los botones de 44 px apilados se tocaban. `DialogoExportar` ya lo hacía a mano; Contraseña y Usuarios lo heredan.
- Para el visor de fotos de Limpieza (11.6) vale lo mismo que en la ventana de zona: con `[&>button:last-child]:right-3 top-3`, el título lleva `pr-14`.
- Comprobado en el navegador integrado con un diálogo y un panel lateral de prueba montados en memoria (sin entrar con ninguna cuenta). Los diálogos reales de Usuarios, Exportar, Contraseña, la ventana de zona y la ficha de artículo necesitan sesión: quedan por ver con una cuenta de prueba.

### 11.9 Contraste: decisiones de Alberto, aplicadas

Alberto aprobó D7, D8 y D9 el 2026-12-09 y se aplicaron el mismo día en `src/index.css`, para toda la app. El lima de marca (`86 54% 51%`), Poppins y los radios no cambian.

**Norma:** D7, D8 y D9 son tokens globales: se aplican a toda la app por igual. **Nunca solo en Limpieza.** Limpieza usa los tokens tal como están.

**Tokens, antes y después:**

| # | Token | Claro: antes → ahora | Oscuro: antes → ahora |
|---|---|---|---|
| D7 | `--primary-foreground` | `0 0% 100%` → `0 0% 10%` (tinta) | `0 0% 100%` → `0 0% 10%` |
| D7 | `--success-foreground` y `--sidebar-primary-foreground` (también van sobre lima) | `0 0% 100%` → `0 0% 10%` | `0 0% 100%` → `0 0% 10%` |
| D8 | `--muted-foreground` | `221 8% 49%` → `221 8% 43%` | `221 8% 66%`, sin cambio: ya pasa AA en todas las superficies oscuras |
| D9 | `--ring` y `--sidebar-ring` | `86 54% 51%` → `86 62% 30%` (el `--marca-lima-oscuro` de claro) | `86 54% 51%`, sin cambio: el lima ya contrasta con el fondo oscuro |

**Contrastes finales** (fórmula de WCAG 2.1, calculados sobre los HSL y comprobados en el navegador con los colores calculados por la página; texto 4,5:1 como mínimo, anillo de foco 3:1):

| Par | Claro: antes → ahora | Oscuro: antes → ahora | Dónde se nota |
|---|---|---|---|
| Texto de los botones lima, chips activos y casillas marcadas (`primary-foreground` sobre `primary`) | 2,05 → **8,49** | 2,05 → **8,49** | Todos los botones principales («Entrar», «Exportar», «Marcar como limpio», «Aprobar») |
| Lo mismo al pasar el ratón (`primary/90`) | 1,90 → **9,18** | 2,47 → **7,04** | Botones principales |
| `muted-foreground` sobre `background` y `card` | 4,36 → **5,42** | 7,66 y 7,12 (sin cambio) | Subtítulos y líneas secundarias |
| `muted-foreground` sobre `muted` | 4,07 → **5,06** | 6,59 (sin cambio) | Pastillas «Sin stock» de artículos y «Tú» de Usuarios |
| `muted-foreground` sobre `secondary` y `accent` (fila al pasar el ratón) | 3,82 → **4,74** | 5,95 (sin cambio) | Texto secundario en filas resaltadas |
| `muted-foreground` sobre `muted/40` y `muted/30` | → **5,28** y **5,33** | | Avisos neutros y caja de detalle de la zona |
| Anillo de foco (`ring`) sobre `background` | 2,05 → **4,92** | 9,14 (sin cambio) | Foco con teclado en toda la app |
| Anillo de foco sobre `muted` | → **4,59** | | Foco dentro de cajas grises |
| Cifra de los chips de Artículos (`opacity-70` → `opacity-80`) sobre lima | 1,67 (blanco) → **5,70** | → **5,70** | Chip «Todos» activo |
| La misma cifra sobre `peligro-suave` y `aviso-suave` | 4,09 y 4,12 → **5,13** y **5,28** | 5,60 y 7,04 → **6,91** y **8,74** | Chips «Bajo mínimo» y «Sin ubicar» |
| `correcto-texto` sobre `correcto-suave` | 4,63 (sin cambio) | 9,96 (sin cambio) | Pasa, pero sin margen: no aclarar ninguno de los dos |

Notas:
- El anillo lima oscuro junto a un botón lima da 2,40:1 entre los dos colores, pero el anillo va separado del botón por `ring-offset-2` (2 px del color del fondo), así que lo que cuenta es el anillo contra el fondo: 4,92:1.
- El bocadillo de lo que hay en cada zona (`src/nave/DibujoContenido.tsx`) no enseñaba ningún foco: el anillo estaba en un `span` con `focus-visible`, que nunca recibe el foco. Ahora el botón lleva `group` y el bocadillo `ring-ring group-focus-visible:ring-2`.
- **Aplicado (2026-12-09):** la raya lima del apartado activo de la barra pasa a `bg-marca-lima-oscuro dark:bg-primary` (`BarraSuperior.tsx`), 4,92:1 en claro y 8,49:1 en oscuro (como objeto gráfico pide 3:1).
- `--marca-azulado` (`221 8% 49%`) se queda como está: es el color de la web de la marca y solo lo usa `CodigosQR.tsx` (apagado), sobre blanco, con 4,36:1.

### 11.10 Qué se ha quitado o cambiado respecto a la versión del 2026-12-08

| Antes | Ahora | Motivo |
|---|---|---|
| Token nuevo `info` (azul) para «enviada» | Quitado. Enviada usa la pastilla en tinta del rol de administrador; su banda es neutra (`bg-muted/40`) | Lo existente basta y TEXTOS ya pedía la banda neutra |
| Variantes nuevas de `ui/badge` y pasar `Badge` a `span` | Quitado. Distintivos con las clases de `RolYEstado` de Usuarios | La app no usa `Badge`; sus distintivos son `span` |
| Borde en los distintivos | Quitado | Ningún distintivo de la app lleva borde |
| Pendiente `bg-secondary text-secondary-foreground` | `bg-muted text-foreground` | Es la pastilla del rol «Equipo» |
| Distintivo «De baja» | Quitado | Gestión usa el grupo «De baja» y la fila atenuada, como «Sin acceso» en Usuarios |
| Tamaño nuevo `icon-lg` en `buttonVariants` | Quitado: `size="icon"` + `className="h-11 w-11"` | Usuarios ya ajusta el tamaño así |
| Franja de color de 4 px en cada tarjeta | Quitada | No existe en la app; el estado ya lo dice el distintivo |
| Tarjetas sueltas (`grid gap-3`, `rounded-xl border bg-card p-4`) | Fila de lista de Usuarios (`ul.divide-y`, `px-4 py-3`, círculo `h-10`) | Patrón de lista existente |
| Nombre del coche `text-base font-semibold` y distintivos a la derecha | `font-medium` con los distintivos en línea, como el nombre y «Tú» | Igual que Usuarios |
| Contador lima con número en tinta, anillo y siempre superpuesto | Pastilla en tinta del rol de administrador; en línea en escritorio y la subnavegación; superpuesta solo en la pestaña móvil | Reutiliza un estilo existente; superponer solo donde no cabe |
| Raya de la subnavegación en `marca-lima-oscuro` | La misma raya y las mismas clases que el `Enlace` de la barra (`bg-marca-lima-oscuro dark:bg-primary`) | No crear una segunda raya; el contraste de la raya ya está resuelto para toda la app |
| Bandas `rounded-xl p-4` con icono de 20 px; enviada en azul | `rounded-xl p-3` con icono `h-4 w-4`, como el aviso de Artículos; enviada neutra | Mismo aviso que Artículos |
| Pie fijo `bg-card/95 backdrop-blur pt-3` | Pie de FichaArticulo (`border-t px-5 py-3`) con `bg-card` | Pie existente |
| Rechazar en `outline` con borde y texto rojos | `outline` normal; el rojo, en el botón final del diálogo | Igual que las confirmaciones de Usuarios |
| Visor a pantalla completa con `Dialog` + `Carousel`, zoom propio y flechas de 44 px | `Dialog` de la app con la forma de la ventana de zona: foto con `object-contain`, título del punto, X de los diálogos y flechas con `Button variant="outline"`. Sin carrusel, sin deslizar y sin zoom propio (11.6) | Decisión del director (2026-12-09). La versión intermedia de esta sección abría el original en una pestaña del navegador; se descarta porque saca al usuario de la app |
| Foto en `bg-muted rounded-xl`, 2 columnas en escritorio, círculo con `Maximize2` | Foto principal de FichaArticulo (`rounded-lg border bg-white`), una columna, sin círculo | Mismo marco que las fotos de artículos |
| Hueco de carga `bg-muted animate-pulse` | `ui/skeleton` | Componente existente |
| Miniatura de 72 px con `object-cover` | 64 px (`h-16 w-16`) con `object-contain` y fondo blanco | Miniatura de FichaArticulo |
| Casilla agrandada a `h-5 w-5` | `ui/checkbox` tal cual | La fila ya es el objetivo táctil |
| Escala de espaciado propia (con `space-y-8` y relleno `p-4`) | Medidas de Usuarios, Historial y Artículos (11.7) | Sin medidas nuevas |
| X del diálogo con icono de 20 px | Icono `h-4 w-4` | Iconos de botón de la app |
| D8 con la alternativa «usar `text-marca-gris` solo en Limpieza» | Quitada. D7 a D9 son para toda la app o no se aplican | Petición de Alberto |

**Acabado de las pantallas del jefe (paso 5.4, 2026-12-14):**

| Antes | Ahora | Motivo |
|---|---|---|
| Región `aria-live` como primer hijo de `main` | Detrás del primer bloque visible (título o «volver»), siempre montada y dentro de `main` | `space-y-5` contaba la región oculta y bajaba el título 20 px respecto a Usuarios e Historial |
| Chips de estado de 44 px | Aspecto de 30 px con objetivo de 44 px (11.1) | Parecían botones principales |
| Etiquetas visibles en los filtros del historial | Ocultas, con el mismo texto (11.1) | Igual que el historial del almacén |
| «Ver eventos» y «Ver la limpieza» apilados en el móvil | En una línea, repartiendo el ancho (`flex-auto px-2 sm:flex-none sm:px-4`) | Cada fila medía unos 50 px de más |
| «Añadir coche» a la derecha en el móvil | A la izquierda en el móvil y a la derecha desde `sm` (`flex sm:justify-end`) | Como «Añadir punto» y Usuarios |
| Pie fijo `px-5` | `px-4` (11.5) | Alineado con el contenido |
| Enlaces «Coches» y «Puntos de limpieza» sin transición | `transition-colors` | Como el resto de la navegación |

**Desajustes con las secciones 0 a 10:** resueltos por `disenador-ux` el 2026-12-09.
- §4.2 y la tabla de §8 pedían un visor con `ui/dialog` + `ui/carousel`. Ahora la foto grande se abre en el `Dialog` de la app, sin carrusel ni zoom propio (4.2 y 11.6).
- La tabla de §8 pedía «`ui/badge` (variantes nuevas de color)». Ahora los distintivos van con las clases de Usuarios (11.2).
- §2.3 dejaba opcional el `Skeleton` en las listas. Ahora las listas cargan con `Loader2`, como Usuarios; `Skeleton` solo en los huecos de foto (2.3, 4.3 y §8).
- §4.1 pintaba «Retrasada» en una enviada. Quitado: la cola no lleva distintivo de estado (4.1).
- Los esquemas de §2, §4, §6 y §7 escribían las cabeceras de grupo en mayúsculas. Ahora van como se pintan, en minúsculas normales.
- §4.1 proponía maestro-detalle en `lg`, que no cabe en `max-w-3xl` ni existe en la app. Quitado: lista y revisión son pantallas distintas en todos los tamaños.
- Los esquemas de §2, §3 y §4 dibujaban tarjetas sueltas, la miniatura de 72 px y fotos a dos columnas. Ahora dibujan las filas de lista (11.4), la miniatura `h-16` y una columna.

---

## 12. Reasignar una limpieza rechazada (M5) y «Reasignada» en el historial

Lo escribe el agente `limpieza` en el paso 5.3 (2026-12-09), a falta de un diseño de `disenador-ux`. Es lo mínimo, hecho con piezas que ya existen (§3, §4 y §11). Lo revisa `disenador-ui` en el paso 5.4. Textos en TEXTOS §14.

**Regla (la decide la base de datos):** `reasignar_limpieza(p_limpieza, p_persona)` de `20261210000000_limpieza_reasignar_y_fotos.sql`. Solo el jefe, solo una limpieza `rechazada`, solo si quien la hizo ya no está activo o ya no tiene rol `limpieza` ni `admin`, y a una persona activa con uno de esos dos roles que no sea quien la rechazó. Cambia solo `limpiado_por` y un trigger deja el evento `reasignada` con el comentario «Reasignada de X a Y». La interfaz solo orienta: si algo ha cambiado, la base de datos lo vuelve a comprobar y la app traduce su HINT (TEXTOS §8).

### 12.1 Dónde aparece: la ficha del coche

No hay pantalla propia. El jefe llega a la limpieza como siempre: desde Esta semana (las rechazadas salen arriba en «Por hacer») o desde el historial («Ver la limpieza»).

```
+-----------------------------------------------+
| ‹ Esta semana                                 |
| Coche 2               [Rechazada] [Retrasada] |
| Martes 1 de diciembre                         |
| +-------------------------------------------+ |
| | El jefe la ha devuelto                    | |  banda de rechazo (como siempre)
| | «Los cristales siguen sucios»             | |
| +-------------------------------------------+ |
| +-------------------------------------------+ |
| | (x) Quien hizo esta limpieza ya no tiene  | |  aviso, tokens `aviso`
| |     acceso a Limpieza. Reasígnala para    | |  (en lugar de la banda «La limpió
| |     que otra persona la corrija y la      | |  otra persona»)
| |     vuelva a enviar.     [ Reasignar ]    | |
| +-------------------------------------------+ |
| 3 de 5 hechos            [======----]         |
| ...puntos en solo lectura...                  |
+-----------------------------------------------+
```

- **Cuándo sale:** quien mira es `admin`, la limpieza está `rechazada`, no es suya (`limpiado_por` es otra persona) y quien la hizo no tiene acceso. En los demás casos, la ficha queda como estaba (banda «La limpió otra persona», `Lock`).
- **Cómo sabe la app que el autor no tiene acceso:** el jefe puede leer `perfiles` entero (política «Ver perfiles», con `es_usuario()`, que incluye al `admin`), así que la app lee `id`, `nombre`, `rol` y `activo` (sin el correo) y aplica la misma regla que `persona_en_limpieza()`: sin acceso si no tiene perfil (cuenta borrada), si está inactivo o si su rol no es `limpieza` ni `admin`. Solo pregunta cuando se cumplen las otras tres condiciones; el empleado nunca lee `perfiles` (además, la RLS solo le deja ver el suyo). Mientras no se ha leído la lista, se ve la banda de siempre.
- **Aspecto:** el aviso con acción de Artículos (`flex flex-wrap items-center gap-3 rounded-xl border border-aviso-borde bg-aviso-suave p-3 text-sm text-aviso-texto`), con `UserRoundX h-4 w-4` y `Button variant="outline"` «Reasignar» (44 px). En el móvil el botón baja a su propia línea a todo el ancho (`basis-full sm:basis-auto`), como «Hacer foto» (§11.4). Es `aviso` y no la banda neutra porque pide una acción al jefe: si nadie la reasigna, esa limpieza no se puede corregir nunca.

### 12.2 Diálogo «Reasignar la limpieza de Coche 2»

El `Dialog` de rechazar (§4.2), con el `Select` de «Se aplica a» de Gestión (§7.2).

```
+---------------------------------------------+
| Reasignar la limpieza de Coche 2        [x] |
| Quien la hizo ya no tiene acceso a          |
| Limpieza. La persona que elijas podrá       |
| corregirla y volver a enviarla.             |
|                                             |
| Reasignar a                                 |  Label
| [ Elige a una persona                  v ]  |  Select h-11, foco inicial
| No sale quien la rechazó: no puede          |  ayuda, aria-describedby
| quedársela.                                 |
|                                             |
| Las fotos de los puntos revisados hace más  |  nota fija, text-sm muted
| de 90 días pueden haberse borrado. Si falta |
| alguna, habrá que repetirla.                |
|                                             |
|            [ Cancelar ]  [ Reasignar ]      |  Reasignar: Button principal
+---------------------------------------------+
```

- **Lista de personas:** activas con rol `limpieza` o `admin`, sin quien la rechazó ni quien la hizo, por nombre. Cada opción con su rol entre paréntesis («Empleado de prueba (Limpieza)», «Jefe (Administrador)»); quien mira, con «(tú)»: el jefe se la puede quedar si no la rechazó él.
- **«Reasignar»:** principal (lima), no destructivo: no borra nada. `disabled` mientras no se ha elegido a nadie (el foco está en el selector, no en el botón); mientras guarda, `aria-disabled` con `Loader2`, para no perder el foco. Mientras guarda, el diálogo no se cierra.
- **Fotos de 90 días (M6):** las fotos caducan a los 90 días de la última revisión. Si la limpieza se rechazó hace más de 90 días, sus fotos pueden haberse borrado y la persona nueva verá «Falta: la foto de …» en la ficha. Por eso la nota va siempre, en texto neutro: avisa sin asustar.
- **Sin nadie a quien dársela:** en lugar del selector, aviso `aviso` con el texto de TEXTOS §14 y solo «Cancelar».
- **Éxito:** toast «Coche 2 reasignado a Empleado de prueba», se cierra el diálogo y se relee la ficha. El aviso desaparece (quien la tiene ahora sí tiene acceso), así que el foco va al h1 de la ficha. Si el jefe se la ha quedado, la ficha pasa a ser editable.
- **Errores:**
  - `persona_invalida`, `es_revisor`, `sin_permiso`, `sin_conexion`, `desconocido`: el diálogo sigue abierto con `Aviso` `role="alert"` «No se ha reasignado. {motivo}» y se relee la lista de personas (puede que alguien haya cambiado de rol).
  - `no_existe`, `no_rechazada`, `autor_activo`: la limpieza ya no es la que se veía. Se cierra el diálogo, toast de error «No se ha reasignado. {motivo}», se relee la ficha y el foco va al h1.
- **Escape, Cancelar o la X:** cierra y el foco vuelve a «Reasignar». Lo elegido no se guarda: al abrir otra vez, el selector empieza vacío.

### 12.3 «Reasignada» en el historial

- **Evento:** el evento `reasignada` sale en la lista de eventos de su fila (§6) con el distintivo «Reasignada» y, debajo, su comentario tal cual lo escribe la base de datos («Reasignada de X a Y»), sin comillas: no lo ha escrito nadie a mano. Los comentarios de rechazo sí van entre comillas angulares.
- **Fila:** una limpieza que se ha reasignado alguna vez lleva también el distintivo «Reasignada», detrás de los de su estado («Rechazada», «Retrasada», «Reasignada»), para que se vea sin desplegar los eventos.
- **Distintivo:** no había ninguno para «Reasignada» en §11.2. Se usa la pastilla neutra de «Pendiente» y «Tuya» (`bg-muted text-foreground`, 16,38:1 en claro y 15,05:1 en oscuro), sin token nuevo, con el icono `ArrowRightLeft` (el de los traslados del historial del almacén). No es ni un aviso ni un error: es un hecho. La distinguen la palabra y el icono (el estado nunca va solo en color).
- **«Revisó»:** una reasignación no es una revisión. «Revisó: …» sigue siendo el último rechazo o aprobación.

### 12.4 Decisiones revisadas en 5.4 (2026-12-14)

- **Comentario del historial: aceptada.** En la fila solo se enseña mientras la limpieza sigue rechazada (es el motivo de que esté así). Si se volvió a enviar o se aprobó, el comentario antiguo sigue en sus eventos. DISENO §6 decía «el último comentario» sin más; enseñarlo en una aprobada confundía.
- **Chips de estado de 44 px: cambiada.** Se ven como los del historial del almacén (30 px) y conservan 44 px de objetivo táctil (11.1).
- **Eventos sin círculo de icono: aceptada.** El distintivo ya lleva el icono y la palabra; el círculo repetiría el icono y quitaría ancho en el móvil.
- **«Reasignada» con la pastilla neutra: aceptada.** Reutiliza un estilo que existe, con contraste AA en claro y en oscuro, y es un hecho, no un aviso (12.3).
- **Aviso de reasignar (12.1):** el icono va arriba, junto a la primera línea (`mt-0.5 self-start`), como en las demás bandas; «Reasignar» lleva `text-foreground` para no heredar el color del aviso.

---

## 13. Informe mensual en Excel y fotos borradas (fase 6)

Lo escribe el agente `limpieza` en la fase 6 (2026-12-15), a falta de un diseño de `disenador-ux`. Es lo mínimo, con piezas que ya existen. Textos en TEXTOS §15.

### 13.1 Dónde aparece: el historial, solo el jefe

```
| Historial de Limpieza                         |
| [ Todos los coches  v ] [ Diciembre 2026  v ] |
| (Todos) (Pendientes) (Enviadas) ...           |
| +-------------------------------------------+ |
| | [x] Informe de diciembre de 2026          | |  h2; el mes del filtro
| |     Todos los coches y estados del mes,   | |  ayuda, aria-describedby
| |     aunque filtres la lista.              | |
| |     [          Descargar Excel          ] | |  a la derecha desde `sm`
| +-------------------------------------------+ |
| Martes 8 de diciembre                         |
```

- **Qué mes se descarga:** el del filtro «Mes». El filtro siempre tiene uno (por defecto, el mes en curso), y el título lo dice con todas las letras. No hay otro selector de mes.
- **Todo el mes:** los filtros de coche y de estado recortan la lista, no el informe, y tampoco lo recorta «Ver más». Lo dice la ayuda, siempre visible.
- **Aspecto:** la caja neutra del aviso «N limpiezas por revisar» (11.5), `rounded-xl border bg-muted/40 p-3 text-sm`, con `FileSpreadsheet h-4 w-4` (el icono de Excel de Exportar) y `Button variant="outline"` de 44 px. En el móvil el botón baja a su propia línea a todo el ancho (`basis-full sm:basis-auto`), como «Reasignar» (12.1).

| Estado | Qué se ve |
|---|---|
| Preparando | Botón con `Loader2` y «Preparando…», `aria-disabled` (no pierde el foco). Se anuncia el mes en `role="status"`; si mientras tanto se elige otro mes, ese texto se ve. |
| Descargado | Toast «Informe descargado» con el nombre del archivo. |
| Mes sin limpiezas | Texto neutro debajo de la caja. No se descarga ningún archivo. Se quita al elegir otro mes. |
| Error | Aviso `peligro` con `role="alert"` debajo de la caja. El mismo botón vuelve a probar. Si ya se ha salido de la pantalla, toast. |
| Sin conexión | Botón desactivado; el motivo sustituye a la ayuda. |

**El archivo** (`Limpieza Verdnatura 2026-12.xlsx`) tiene el aspecto del Excel del almacén (`src/exportar/estiloExcel.ts`): banda negra con el logo, Poppins, tarjetas, tablas y hojas listas para imprimir en A4.
- **Resumen:** siete tarjetas (coches, tocaban, aprobadas, enviadas, pendientes, rechazadas, retrasadas) y una tabla con lo mismo por coche y una fila «Total». Tocaban es la suma de los cuatro estados. Las retrasadas no se suman aparte: ya están contadas como pendientes o rechazadas, y una nota al pie lo explica.
- **Detalle:** una fila por limpieza, por martes y coche: coche, martes, estado, retrasada, limpió, enviada el, revisó, revisada el y comentario, con filtros. Los nombres y el comentario siguen las reglas del historial (12.4): el comentario solo sale mientras sigue rechazada.
- Los coches dados de baja salen con «(de baja)», al final. Sin fotos y sin las notas del coche.

### 13.2 Foto borrada a los 90 días

`vaciar_fotos()` deja el punto hecho y sin ruta, igual que un punto que no pedía foto cuando se hizo. La app solo dice que se borró cuando es seguro (`fotoBorrada` en `modelo.ts`):
- **Enviada o aprobada:** nadie puede cambiar sus resultados salvo ese borrado. Si el resultado cambió 90 días o más después de enviarla, la foto se borró.
- **Pendiente o rechazada:** el punto pide foto, no se ha tocado en Gestión desde que cambió el resultado, y el resultado era de hacía 90 días. Si el jefe ha editado o movido el punto después, no se puede saber.

| Caso | Ficha, solo lectura | Ficha, para corregir | Revisión |
|---|---|---|---|
| Se borró | Hueco con `ImageOff` y «Foto borrada a los 90 días» | Lo mismo con «Hazla otra vez.», el botón «Hacer foto» y «Falta: la foto de …» en el pie | Hueco 4:3 (11.6) con el nombre del punto, detrás de las fotos que quedan |
| No se sabe, o no pedía foto | «Hecho, sin foto», sin hueco | «Pide foto» y «Hacer foto», como uno sin hacer | En la línea «Puntos sin foto, hechos: …» |
| No ha cargado | «No se ha podido cargar la foto.» y «Reintentar» | Igual, con «Repetir foto» | Igual (4.3) |

En una enviada o aprobada, la barra de progreso cuenta lo marcado aunque su foto ya no esté: se envió completa.

---

## 14. Modo fácil: paso a paso y dos idiomas (2026-12-15)

Decisión de Alberto: está pensada para usarse sin experiencia previa y lee el paso en voz alta. Manda la maqueta `docs/limpieza/maqueta-facil.html`; aquí va lo que ella no dice.

### 14.1 Esta semana
- Arriba, `SelectorIdioma` (Español / English). Después, «¿Cuál vas a limpiar?» y «Te quedan N». Sin fecha ni barra de progreso.
- Tarjeta (toda es un enlace, mínimo 104 px): dibujo, nombre y, si toca, «Hay que corregir» con el comentario, «Retrasado» con su martes, «Seguir: 3 de 8» (pasos hechos) o «Limpio» en verde.
- El nombre accesible de la tarjeta lleva las mismas palabras que se ven: «Coche 3, Hay que corregir», «Coche 1, Limpio» (`lineasTarjeta` da los dos).
- «Te quedan N» cuenta solo las que puede hacer quien mira. Una devuelta a otra persona sale en la lista, pero no cuenta.

### 14.2 Un paso
- Atrás, nombre del coche, «Escuchar» (solo si el navegador sabe hablar), una raya por paso con «3 de 8» escrito al lado, nombre del punto, línea de ayuda de su zona, dibujo señalando la zona y un botón grande: «Hecho» o «Hacer foto».
- La raya del paso que se ve es más alta y del color del texto (17:1 sobre el fondo, en claro y en oscuro). Con el lima daba 2,1:1 en claro.
- Si la limpieza es de otro martes, bajo el nombre del coche sale «Retrasado · Martes 8 de diciembre», en los pasos y en el repaso: el mismo coche puede estar dos veces.
- La foto empieza a subir al hacerla. «¿Se ve bien?» la enseña desde el móvil, y «Sí, vale» sigue sin esperar. Si no se puede guardar (formato, tamaño o 3 intentos), no hay «Sí, vale»: queda «Hacer otra foto» y, si había otra guardada, «Quedarme con la foto de antes», que la enseña y deja seguir.
- La foto más nueva gana (R4, mejora 11): cada foto lleva el momento en que se hizo (`foto_en`, al recibir el archivo). Si al guardarla (por ejemplo, al volver la red) el punto ya tiene una más nueva, de otro móvil o de este, la base de datos se queda con esa y con su «hecho», sin dar error: una foto vieja en cola no vuelve a marcar un punto que alguien desmarcó después. Para el empleado no es un fallo: se enseña lo que ha quedado y sale una vez, arriba, el aviso «Foto de {punto}: ya había una más nueva y se ha quedado esa.» (también lo anuncia el lector de pantalla), en lugar de «Foto de {punto} guardada». Si lo que ha quedado está hecho, el paso sale «Hecho» con esa foto; si no, sale «Falta», sin foto y con «Hacer foto», y no deja enviar.
- Un paso ya hecho dice «Ya está hecho», con «Seguir» y «Hacer otra foto» o «Quitar la marca».
- Después de cada paso se va al siguiente **sin hacer**; si detrás no queda ninguno, al repaso.
- «Atrás»: al paso anterior; desde el primero, a la lista (o al historial). Un paso abierto desde el repaso vuelve al repaso. Si se entró directamente en el repaso, sale.
- Al cambiar de pantalla, los botones, también «Atrás», no hacen caso durante medio segundo (`GUARDA_PASO`): un doble toque marcaría el paso siguiente o saldría de la ficha.
- «Escuchar» mientras habla: calla, espera un instante y empieza otra vez. En algún Android, hablar justo después de callar lo deja mudo.
- Sin red y sin nada en memoria, dice que no hay conexión, con «Volver a probar». No dice que la limpieza no existe.
- El botón atrás del teléfono sale de la ficha. No se pierde nada: al volver se entra en el primer paso que falta.

### 14.3 Repaso
- Todos los pasos con su estado, cada uno pulsable (mínimo 64 px), y el botón fijo abajo. Si la han devuelto, el comentario del jefe va lo primero.
- Si falta algo, el botón es «Hacer lo que falta» y lleva al primero que falta: no se enseña un botón apagado. «He terminado» solo sale con todo hecho, y se apaga (con su motivo encima) sin red o mientras se guarda.
- Una foto nueva que no se ha podido subir cuenta como que falta, aunque siga guardada la anterior: si no, se enviaría la vieja. Si ya no se puede reintentar, sigue faltando aunque se salga de la ficha, hasta repetirla o elegir «Quedarme con la foto de antes».
- En una devuelta, una foto guardada antes de la devolución sale como «Foto de antes», sin el verde de «Hecho» (`fotoDeAntes`: `updated_at` del resultado anterior a `revisado_en`). Vale para enviar: el jefe puede haber pedido corregir otra cosa. Cubre también que el móvil recargue la página al abrir la cámara.

### 14.4 Terminado
- Pantalla verde «¡Listo!», con los mismos colores en claro y en oscuro. Sustituye al aviso «enviado al jefe». Dice qué coche va después («Después: Coche 2») y, si es de otro martes, «Retrasado · Martes 8 de diciembre». Si el terminado era de otro martes, también su fecha. «Ir al siguiente» abre el siguiente coche por hacer; si no queda ninguno, «Ver todos».

### 14.5 Tamaños y color
- Botón principal 72 px, segundo 54 px, redondos 52 px (`pantallas/clasesPaso.ts`). Título 26 px, ayuda 17 px.
- Los dibujos llevan siempre fondo claro: los vehículos son oscuros y en modo oscuro no se verían.
