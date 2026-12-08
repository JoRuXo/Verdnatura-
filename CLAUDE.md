# Verdnatura — contexto

Claude lo lee al empezar cada sesión. Corto y al día: lo largo va en `docs/`.

## Quién es el usuario
- Alberto. Responde siempre en español, directo y orientado a la acción.
- Quiere un asistente proactivo: que tome la iniciativa, ordene las recomendaciones en pasos y proponga el siguiente paso concreto.
- Trabaja en Verdnatura (complejo Royal FloraHolland, Aalsmeer). Windows. Prefiere todo muy ordenado, en repos de GitHub.

## El proyecto
- App web interna de Verdnatura para controlar el stock del almacén de la nave de Holanda: mapa 3D de la nave, catálogo de artículos con fotos, historial, usuarios con roles (administrador y equipo) y copia de seguridad. Detalles en `README.md`.
- Stack: React + Vite + TypeScript, Supabase (base de datos, auth, storage) y Vercel.
- Próxima etapa: un apartado nuevo dentro de la misma app y la misma base de datos, «Limpieza» (un empleado limpia coches eléctricos los martes y lo verifica con foto). Ver `docs/PLANNING.md`.

## Confidencialidad (lo más importante)
- Es un proyecto sobre la empresa. Nada de datos confidenciales (clientes, precios de compra y venta, márgenes, proveedores, datos de compañeros, usuarios y contraseñas de sistemas internos) en el código, en lo que se publica ni en servicios externos (búsquedas, IA de imágenes, etc.).
- Los documentos y exportaciones reales van en `privado/` (en `.gitignore`): se leen cuando haga falta, nunca se suben.
- Para pruebas y demos se usan datos de ejemplo inventados.
- La app es interna: solo entra quien tiene usuario (Supabase Auth). Los permisos reales están en la base de datos (RLS), no en la interfaz.

## Lo que no se toca
- `privado/`, `.env.local` y claves de Supabase: no se publican ni se copian a ningún sitio.
- Migraciones ya aplicadas en `supabase/migrations/`: no se editan; se añade una nueva.
- No hacer push ni gastar créditos o dinero sin confirmarlo antes.

## Estructura
- `docs/PLANNING.md`: hoja de ruta única.
- `docs/EQUIPO.md`: los equipos de agentes.
- `docs/ESTUDIO.md`: perfil técnico y backlog para el plugin `estudio`.
- `docs/auditorias/`: informes, con el nombre `AAAA-MM-DD-tema.md`.
- `docs/LEEME-PRIMERO.md`: guía del kit de agentes (origen: proyecto Talisman).

## Skills, conectores y agentes (norma fija)
- Usa siempre todas las skills y conectores que encajen. Si falta una skill que se va a repetir, créala con `skill-creator`. Antes de instalar una de fuera, se enseña autor, instalaciones y auditorías de skills.sh y se lee su `SKILL.md`.
- Estudio de desarrollo de la app: plugin `estudio` (`/estudio:auditoria`, `/estudio:encargo`), perfil en `docs/ESTUDIO.md`.
- Cierra las fases grandes con `revisor`.
- Como máximo 5 agentes a la vez, y nunca dos editando los mismos archivos.
- Lo que gaste créditos o dinero se confirma antes.

## Guardias
- Hook `guardia-privacidad` (`.claude/hooks/`, también en `.githooks/` tras `npm install`): bloquea datos personales, claves y archivos privados antes de cada commit o push. No bloquea hojas de Excel ni CSV (la app genera informes en Excel; los reales se guardan en `privado/`). Si bloquea por un falso positivo, se le explica a Alberto; no se salta.

## Cómo trabajar con él
- Haz los cambios directamente, sin carpetas dispersas. Pregunta antes de tocar lo que dijo que no se toca.
- Sin emojis salvo que él los use.
- Al terminar cada tarea, deja escrito en la memoria el estado, lo pendiente y las trampas.
