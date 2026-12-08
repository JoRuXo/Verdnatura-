# Perfil del proyecto para el estudio

Lo leen los 15 agentes del plugin `estudio` antes de tocar nada. Mantenlo corto y al día.

## Stack
- React 18 + Vite + TypeScript, Tailwind y componentes Radix (shadcn), React Router, TanStack Query.
- Mapa 3D de la nave con three.js (`@react-three/fiber`, `drei`).
- Supabase: base de datos con RLS, Auth, Storage (bucket privado `fotos-articulos`, enlaces firmados) y la función `usuarios`.
- Despliegue en Vercel; cron diario `api/mantenimiento.js` para que Supabase no se pause.
- Pruebas con Vitest.

## Comandos
| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo (puerto 8080). En el navegador integrado: `preview_start` con el nombre `dev` de `.claude/launch.json`. |
| `npm test` | Pruebas (Vitest). |
| `npm run lint` | ESLint. |
| `npm run build` | Compilación de producción en `dist/`. |

## Mapa del código
- `src/pages/`: Nave, Articulos, Historial, Usuarios.
- `src/nave/`: mapa 3D y zonas. `src/articulos/`: catálogo, fotos (`imagen.ts` comprime a 1600 px JPEG).
- `src/auth/`: sesión y pantalla de entrada. `src/usuarios/`: gestión de usuarios.
- `src/historial/`, `src/exportar/` (Excel y PDF), `src/buscador/`, `src/qr/` (apagado, ver `src/funciones.ts`).
- `src/lib/`, `src/hooks/`, `src/components/ui/`: utilidades y componentes comunes.
- `src/integrations/supabase/`: cliente y tipos. `supabase/migrations/`: esquema; `supabase/functions/usuarios`.
- `src/limpieza/` (previsto, ficha en `docs/limpieza/FICHA.md`): `modelo.ts` (estados y reglas puras, con test), `useLimpieza.ts`, `fotos.ts` (bucket privado `fotos-limpieza`, enlaces firmados), pantallas (Esta semana, ficha del coche, revisión, historial, gestión) y `coche3d.ts`. Ruta perezosa `/limpieza/*`.
- Roles: `admin` y `equipo`; tras la fase 2, también `limpieza`, que solo ve Limpieza. Tras la fase 2, `es_usuario()` = almacén (`admin` y `equipo`) y `en_limpieza()` = Limpieza (`admin` y `limpieza`).

## Privacidad (lo más importante)
- Datos de la empresa y de compañeros son confidenciales. Solo entra quien tiene usuario; las fotos van en un bucket privado.
- Documentos reales en `privado/` (ignorada por git). Pruebas con datos inventados.

## Lo que no se toca
- `privado/`, `.env.local`, migraciones ya aplicadas.

## Tono y textos
- Español, directo, sin emojis. Vocabulario del almacén: zona, carro CC, palet, armario, artículo.
- Vocabulario de Limpieza: coche, punto de limpieza, semana (siempre el martes), «Esta semana», «Marcar como limpio». Estados: pendiente, enviada, aprobada, rechazada; «retrasada» es solo una marca visual. Personas: «empleado de limpieza» y «jefe», nunca nombres reales.

## Agentes locales (dueños de su zona)
| Zona | Agente |
|---|---|
| Revisión antes de subir | `revisor` |
| Base de datos: `supabase/migrations/` (solo nuevas), `supabase/functions/`, `supabase/pruebas/`, `src/integrations/supabase/types.ts` | `datos-supabase` |
| Limpieza: `src/limpieza/` y `docs/limpieza/FICHA.md` | `limpieza` |

## Skills del proyecto que usa el estudio
- `verdnatura-base`: contexto, privacidad, roles y RLS, patrones que se reutilizan y cierre de fase. Cárgala antes de tocar nada del proyecto.
- `web-design-guidelines` y `vercel-react-best-practices` (la app es React).

## Normas del proyecto que afectan al estudio
- Subir a `main` solo tras `revisor`. Como máximo 5 agentes a la vez.
- Cambios de base de datos: migración nueva, con RLS usando `es_usuario()` y `es_admin()`, y tras la fase 2 también `en_limpieza()` para todo lo de Limpieza.

## Pendiente del estudio
Backlog único, lo mantiene `jefe-producto`. Formato: `- [área] hallazgo · impacto/esfuerzo · origen`.

- [base de datos] Limpieza fase 2: rol `limpieza`, tablas, reglas en trigger, RLS, `limpieza_eventos`, bucket `fotos-limpieza`, `preparar_semana()`, `vaciar_fotos()` y copia nocturna · alto/medio · docs/limpieza/FICHA.md
- [diseño] Limpieza: flujos, pantallas y textos de las fases 3 a 5 (se adelanta durante la fase 2) · alto/medio · docs/limpieza/FICHA.md
- [navegación] Limpieza fase 3: rol en la app, ruta perezosa `/limpieza/*`, `Puerta` por rol, barra y menú · alto/bajo · docs/limpieza/FICHA.md
- [interfaz] Limpieza fase 4: Esta semana y ficha del coche en el móvil, fotos y envío · alto/medio · docs/limpieza/FICHA.md
- [interfaz] Limpieza fase 5: revisión del jefe, contador, historial y gestión de coches y puntos · alto/medio · docs/limpieza/FICHA.md
- [informes] Limpieza fase 6: `estiloExcel.ts`, Excel mensual y borrado de fotos a los 90 días · medio/bajo · docs/limpieza/FICHA.md
- [3D] Limpieza fase 7: coches procedurales y visor perezoso, cuando lleguen las fotos · bajo/medio · docs/limpieza/FICHA.md
