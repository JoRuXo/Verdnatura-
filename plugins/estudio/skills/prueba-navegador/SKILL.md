---
name: prueba-navegador
description: Guion para recorrer y comprobar una sección de una app web en el navegador integrado de Claude Code, en escritorio y en móvil, con modo oscuro, consola, red y capturas como prueba. Úsalo siempre que haya que verificar un cambio visible, auditar una pantalla, reproducir un fallo de interfaz o dar pruebas de que algo funciona, aunque solo se diga "compruébalo" o "mira cómo queda".
---

# Prueba en el navegador

Un cambio de interfaz no está hecho hasta que se ve funcionando. Este guion da siempre las mismas comprobaciones para que nada dependa de acordarse.

## Preparación
1. Arranca el servidor de desarrollo con `preview_start` y el nombre de `.claude/launch.json` (el nombre está en `docs/ESTUDIO.md`). No lo arranques con Bash: el navegador integrado necesita conocerlo.
2. Navega a la ruta de la sección. Si depende de datos privados, inyéctalos en memoria según diga `ESTUDIO.md`; nunca los guardes ni los subas.

## Recorrido (escritorio)
1. `read_console_messages` con `onlyErrors`: la consola tiene que estar limpia; anota cualquier aviso nuevo.
2. `read_page` para estructura y textos (más fiable y barato que una captura para leer).
3. Haz la tarea principal de la sección con `computer` o `form_input`, paso a paso, y vuelve a leer la página tras cada acción.
4. Estados: vacío, cargando, error y éxito, si se pueden provocar.
5. Teclado: Tab por los controles, foco visible, Escape en diálogos.
6. `read_network_requests` si hay carga de datos o recursos pesados: fallos y tamaños.

## Móvil
1. `resize_window` con `preset: "mobile"` y recarga (algunas comprobaciones de dispositivo se hacen al cargar).
2. Repite la tarea principal. Mira: zonas seguras, barra inferior, nada tapado, sin desplazamiento horizontal (`document.documentElement.scrollWidth > innerWidth` con `javascript_tool`), objetivos táctiles de 44 px.

## Modo oscuro
`resize_window` con `colorScheme: "dark"`; revisa contraste y elementos que desaparecen sobre el fondo.

## Pruebas para el informe
- Captura (`computer` con `action: "screenshot"`) del estado final en escritorio y en móvil; si hay un fallo, captura del fallo.
- Al terminar, deja la ventana en `preset: "desktop"`.

## Qué devolver
Lista corta: qué se probó, qué pasó (bien o mal, con la prueba) y errores de consola. Si todo está bien, dilo sin rodeos.
