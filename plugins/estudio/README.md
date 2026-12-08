# Plugin `estudio`

Equipo de desarrollo para apps web en Claude Code: 15 agentes especialistas, un método común, skills de medición y dos comandos. Es genérico: lo que es de cada proyecto va en el `docs/ESTUDIO.md` de ese proyecto.

## Organigrama

| Departamento | Agente | Se ocupa de | Modelo |
|---|---|---|---|
| Dirección | `jefe-producto` | Especificación, criterios de aceptación, reparto y backlog | el de la sesión |
| Dirección | `arquitecto-frontend` | Componentes, estado, rutas, deuda técnica, refactors | el de la sesión |
| Diseño | `disenador-ux` | Flujos, navegación, jerarquía, estados | el de la sesión |
| Diseño | `disenador-ui` | Sistema de diseño, tokens, componentes, detalle | el de la sesión |
| Diseño | `disenador-motion` | Transiciones, microinteracciones, movimiento reducido | el de la sesión |
| Imagen y contenido | `director-arte` | Fotos, iconos, renders, formatos y pesos | sonnet |
| Imagen y contenido | `redactor-ux` | Textos de interfaz y tono | haiku |
| Ingeniería | `ingeniero-frontend` | Implementa pantallas y componentes con pruebas | sonnet |
| Ingeniería | `ingeniero-rendimiento-web` | Bundle, 3D, FPS, Web Vitals | sonnet |
| Ingeniería | `ingeniero-movil-pwa` | Móvil, offline, service worker, instalación | sonnet |
| Calidad | `especialista-accesibilidad` | WCAG 2.1 AA | sonnet |
| Calidad | `ingeniero-qa` | Estrategia de pruebas, regresión, reproducción de fallos | sonnet |
| Calidad | `auditor-seguridad` | Fugas de datos, dependencias, cabeceras | sonnet |
| Operaciones | `ingeniero-despliegue` | Vercel, CI, comprobaciones antes de subir | haiku |
| Operaciones | `analista-uso` | Analítica sin datos personales, métricas reales | haiku |

Se invocan como `estudio:<agente>`.

## Comandos
- `/estudio:auditoria [sección o área]`: auditoría con reparto del jefe de producto, como mucho 5 agentes a la vez, informe único en `docs/auditorias/`.
- `/estudio:encargo <petición>`: especificación, reparto, implementación, verificación y revisión final.

## Skills
| Skill | Para qué |
|---|---|
| `estudio:metodo` | Flujo común, formato de informe, skills obligatorias y creación de las que falten |
| `estudio:prueba-navegador` | Recorrido en el navegador integrado: escritorio, móvil, oscuro, consola y capturas |
| `estudio:medir-rendimiento` | Bundle (`scripts/bundle-report.mjs`), carga, FPS, memoria y Web Vitals |
| `estudio:optimizar-imagenes` | Inventario (`scripts/image-inventory.mjs`), presupuesto, AVIF/WebP y `srcset` |

Cada agente carga además todas las skills, plugins y conectores de la sesión que encajen con su tarea. Si falta una skill que se va a repetir, la crea con `skill-creator`: aquí si es genérica (y se apunta en esta tabla), en `.claude/skills/` del proyecto si solo vale para ese proyecto.

## Usarlo en otro proyecto
1. Añadir el marketplace (una vez por máquina): `claude plugin marketplace add <ruta-a-este-proyecto>` o, en el `.claude/settings.json` del otro proyecto, `extraKnownMarketplaces` con esa ruta absoluta.
2. Activarlo: `claude plugin install estudio@alberto-plugins --scope project`.
3. Crear el `docs/ESTUDIO.md` del proyecto con estas secciones: stack, comandos, mapa del código, privacidad, lo que no se toca, agentes locales dueños de cada zona y "Pendiente del estudio". La plantilla está en `plantillas/ESTUDIO.md`.

## Cambios
- 0.1.0 (30-11-2026): primera versión.
