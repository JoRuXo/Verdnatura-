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

## Privacidad (lo más importante)
- Datos de la empresa y de compañeros son confidenciales. Solo entra quien tiene usuario; las fotos van en un bucket privado.
- Documentos reales en `privado/` (ignorada por git). Pruebas con datos inventados.

## Lo que no se toca
- `privado/`, `.env.local`, migraciones ya aplicadas.

## Tono y textos
- Español, directo, sin emojis. Vocabulario del almacén: zona, carro CC, palet, armario, artículo.

## Agentes locales (dueños de su zona)
| Zona | Agente |
|---|---|
| Revisión antes de subir | `revisor` |

## Skills del proyecto que usa el estudio
- `web-design-guidelines` y `vercel-react-best-practices` (la app es React).

## Normas del proyecto que afectan al estudio
- Subir a `main` solo tras `revisor`. Como máximo 5 agentes a la vez.
- Cambios de base de datos: migración nueva, con RLS usando `es_usuario()` y `es_admin()`.

## Pendiente del estudio
Backlog único, lo mantiene `jefe-producto`. Formato: `- [área] hallazgo · impacto/esfuerzo · origen`.

- (vacío)
