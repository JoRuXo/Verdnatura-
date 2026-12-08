---
description: Auditoría de la app por el estudio de desarrollo (toda la app, una sección o un área como rendimiento o accesibilidad), con un informe único priorizado.
argument-hint: "[sección o área, vacío = toda la app]"
---

Dirige una auditoría del estudio de desarrollo sobre: $ARGUMENTS (si está vacío, toda la app).

1. Carga la skill `estudio:metodo`. Lee `CLAUDE.md` y `docs/ESTUDIO.md`, incluido el backlog "Pendiente del estudio".
2. Lanza el agente `estudio:jefe-producto` para que decida qué agentes del estudio entran y en qué orden. Para una auditoría completa, como referencia: `disenador-ux`, `disenador-ui`, `especialista-accesibilidad`, `ingeniero-rendimiento-web`, `ingeniero-movil-pwa` en la primera tanda, y `redactor-ux`, `director-arte`, `arquitecto-frontend`, `auditor-seguridad`, `ingeniero-qa` en la segunda.
3. Lanza los agentes del reparto, como máximo 5 a la vez. Pídeles solo auditar: sin cambiar archivos.
4. Cruza los informes: quita duplicados, resuelve contradicciones y ordena por impacto alto y esfuerzo bajo.
5. Guarda el informe en `docs/auditorias/AAAA-MM-DD-<tema>.md` (fecha de hoy) y añade al backlog de `docs/ESTUDIO.md` los puntos nuevos.
6. Termina con los 5 primeros puntos y una pregunta concreta: cuáles se implementan ahora (`/estudio:encargo`).
