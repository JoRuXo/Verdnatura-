# Equipos del proyecto

La sesión principal de Claude Code dirige a los agentes: reparte, cruza los informes, decide e informa a Alberto.

# Estudio de desarrollo (plugin `estudio`)

15 agentes genéricos para la app: producto, diseño, imagen y textos, ingeniería, calidad y operaciones. Organigrama en `plugins/estudio/README.md`; perfil y backlog en `docs/ESTUDIO.md`.

- `/estudio:auditoria [sección o área]`: auditoría con informe único en `docs/auditorias/`.
- `/estudio:encargo <petición>`: especificación, reparto, implementación, verificación y revisión.

# Equipo del dominio (`.claude/agents/`)

Todavía sin crear. Cuando se defina el trabajo de Limpieza (y otras áreas de Verdnatura) se propondrá un equipo con su skill base `verdnatura-base` y una ficha por área en `docs/<area>/`.

# Cierre de cada fase
`revisor` revisa todo el cambio antes de subir; la guardia de privacidad bloquea los commits con datos que no deben ir.
