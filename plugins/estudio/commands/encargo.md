---
description: Encargo al estudio de desarrollo - el jefe de producto lo especifica y reparte, los especialistas lo implementan, se verifica y lo revisa el revisor final antes de subir.
argument-hint: "<qué quieres mejorar o construir>"
---

Encargo para el estudio de desarrollo: $ARGUMENTS

1. Carga la skill `estudio:metodo`. Lee `CLAUDE.md` y `docs/ESTUDIO.md`.
2. Lanza `estudio:jefe-producto` con el encargo: devuelve la especificación, los criterios de aceptación y la tabla de reparto. Si plantea una pregunta que bloquea, házsela al usuario antes de seguir.
3. Ejecuta el reparto en el orden indicado: diseño antes que ingeniería, como máximo 5 agentes a la vez y nunca dos en los mismos archivos. Lo que sea de un agente local del proyecto (ver `ESTUDIO.md`), dáselo a él.
4. Verifica: tipos, pruebas, compilación y la skill `estudio:prueba-navegador` con capturas en escritorio y móvil, contra cada criterio de aceptación.
5. Revisión final con el agente revisor del proyecto si existe (en este, `revisor`); si no, `estudio:auditor-seguridad` y `estudio:ingeniero-qa`.
6. Actualiza el backlog de `docs/ESTUDIO.md`. Subir a la rama principal solo si las normas del proyecto lo permiten.
