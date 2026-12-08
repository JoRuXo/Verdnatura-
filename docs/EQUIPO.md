# Equipos del proyecto

La sesión principal de Claude Code dirige a los agentes: reparte, cruza los informes, decide e informa a Alberto.

# Estudio de desarrollo (plugin `estudio`)

15 agentes genéricos para la app: producto, diseño, imagen y textos, ingeniería, calidad y operaciones. Organigrama en `plugins/estudio/README.md`; perfil y backlog en `docs/ESTUDIO.md`.

- `/estudio:auditoria [sección o área]`: auditoría con informe único en `docs/auditorias/`.
- `/estudio:encargo <petición>`: especificación, reparto, implementación, verificación y revisión.

# Equipo del dominio (`.claude/agents/`)

Creado el 2026-12-08 con el visto bueno de Alberto. Los agentes del dominio precargan la skill base `verdnatura-base` y el estudio la carga según `docs/ESTUDIO.md` (`.claude/skills/verdnatura-base/`); cada área tiene su ficha en `docs/<area>/`.

| Agente | Dueño de | Qué hace |
|---|---|---|
| `datos-supabase` | `supabase/migrations/` (solo nuevas), `supabase/functions/`, `supabase/pruebas/`, `src/integrations/supabase/types.ts` | Migraciones, RLS, triggers, buckets y tipos. No aplica ni despliega: lo deja listo para confirmar. |
| `limpieza` | `src/limpieza/`, `docs/limpieza/FICHA.md` | Pantallas y lógica de Limpieza; comprueba cada fase contra `docs/limpieza/FICHA.md` y la mantiene al día. |

Los agentes del estudio ceden a estos dueños lo que caiga en su zona, salvo los pasos que la ficha del área marque como cedidos. Más adelante puede haber un agente `almacen` para `src/nave/` y `src/articulos/`.

# Cierre de cada fase
`revisor` revisa todo el cambio antes de subir; la guardia de privacidad bloquea los commits con datos que no deben ir.
