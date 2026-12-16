---
name: verdnatura-base
description: Contexto base de la app interna de Verdnatura (stock de la nave de Holanda y apartado Limpieza) - privacidad, vocabulario, roles y RLS de Supabase, patrones de código que se reutilizan y lista de cierre de fase. Cárgala siempre antes de tocar código, migraciones, documentos o pantallas de este proyecto, y antes de proponer cambios de datos, permisos, fotos, historial, informes o 3D, aunque la tarea parezca pequeña.
---

# Verdnatura: base del proyecto

App web interna para controlar el stock del almacén de la nave de Holanda (mapa 3D, catálogo con fotos, historial, usuarios, copias) y el apartado **Limpieza de coches eléctricos**, en construcción desde diciembre de 2026 (fases en `docs/PLANNING.md`). Stack: React 18 + Vite + TypeScript, Tailwind y Radix, TanStack Query, three.js con `@react-three/fiber`, Supabase (base de datos con RLS, Auth, Storage, funciones) y Vercel.

Lee también `CLAUDE.md` y `docs/ESTUDIO.md`. Para Limpieza, el contrato es `docs/limpieza/FICHA.md`.

## 1. Privacidad, lo primero
Es un proyecto sobre una empresa real. Lo que se filtra no se puede recoger.
- Nada de clientes, precios, márgenes, proveedores, datos de compañeros, matrículas reales ni credenciales en el código, en commits, en búsquedas web ni en servicios externos (IA de imágenes incluida).
- Documentos, exportaciones y fotos reales van en `privado/` (ignorada por git). Se leen si hace falta; nunca se suben.
- Pruebas y demos con datos inventados. Personas como «empleado de limpieza» o «jefe», no por su nombre.
- `.env.local` y claves de Supabase no se copian a ningún sitio.
- El hook `guardia-privacidad` bloquea commits con datos sensibles. Si da un falso positivo, se le explica a Alberto; no se salta.

## 2. Vocabulario
- **Almacén:** nave, zona, elemento del mapa, estantería, armario, balda, carro CC, palet, artículo, existencia.
- **Limpieza:** coche (los cochecitos eléctricos de la empresa), punto de limpieza (cada línea de la checklist; puede pedir foto), semana (siempre el martes, calculado en `Europe/Amsterdam`), estados `pendiente` → `enviada` → `aprobada` o `rechazada` (estado propio con comentario: el empleado corrige y vuelve a enviar desde ahí), «retrasada» (estado visual: pendiente o rechazada con su martes ya pasado).
- Textos en español, directos, sin emojis.

## 3. Roles y permisos (la seguridad real está en la base de datos)
- `perfiles.rol`: `admin`, `equipo` y, tras la fase 2 de Limpieza, `limpieza`.
- `es_admin()`: activo y `admin`. El jefe que aprueba limpiezas es `admin`.
- `es_usuario()`: tras la fase 2, activo y `admin` o `equipo`. **Trampa:** el rol `limpieza` queda fuera a propósito, así no ve stock, mapa, historial del almacén ni fotos de artículos. Por eso la fase 2 crea la política «Ver mi perfil» (`id = auth.uid()`): sin ella el empleado no podría iniciar sesión, porque hoy `perfiles` solo se lee con «Ver perfiles» (`es_usuario()`).
- `en_limpieza()`: activo y `admin` o `limpieza`. El rol `equipo` no ve nada de Limpieza.
- Nadie aprueba su propia limpieza, salvo la cuenta del creador (`perfiles.propietario`, una sola, siempre `admin`); lo decide un trigger (`limpieza_reglas()`), no la interfaz. Esa cuenta está protegida por el trigger `proteger_propietario`: solo se toca desde SQL, como explica `20261219000000_propietario.sql`.
- La interfaz solo oculta; cualquier permiso nuevo se escribe en RLS o en un trigger.
- **Trampa:** hoy el rol `limpieza` no existe en estos cinco sitios: el tipo `Rol` y `aPerfil` (`src/auth/sesion.tsx`), la lectura de `useUsuarios()` y los textos `ROLES` (`src/usuarios/useUsuarios.ts`), la lista `ROLES` de `supabase/functions/usuarios` (al crear usuario) y el `CHECK` de `perfiles.rol`. Lo más grave: `editarPerfil` guarda el rol junto con el nombre, así que editar el nombre de un usuario `limpieza` con la app actual lo convertiría en `equipo` y le daría el almacén. No asignes el rol `limpieza` a nadie hasta que la fase 3 esté publicada.
- No se crean cuentas ni se añaden personas sin permiso de Alberto.

## 4. Patrones que se reutilizan
Antes de escribir algo nuevo, busca si ya existe:

| Necesidad | Dónde está |
|---|---|
| Comprimir una foto antes de subirla | `comprimirImagen` en `src/articulos/imagen.ts` (1600 px, JPEG). Si el navegador no puede abrir el archivo (por ejemplo HEIC en escritorio) devuelve el original: comprueba `blob.type` antes de subir a un bucket que solo acepta jpeg/webp y muestra un error claro |
| Bucket privado con enlaces firmados | `firmarFotos` y `urlFoto` en `src/articulos/modelo.ts` (firmar en la `queryFn`, leer con `urlFoto` en JSX) |
| Leer datos | `useQuery` con clave constante (`src/articulos/useArticulos.ts`) y mapeador `deFila` (`src/articulos/modelo.ts`); guardados como funciones `async` exportadas |
| Tiempo real | `RELEER` en `src/lib/tiempoReal.ts` (no se exporta: se edita ahí) + añadir la tabla a la publicación `supabase_realtime` en una migración |
| Historial | Solo por triggers `SECURITY DEFINER` con `autor_peticion()`. El almacén usa `historial`; Limpieza usa su tabla `limpieza_eventos` |
| Interruptor de una función | `FUNCIONES` en `src/funciones.ts`, ruta perezosa en `src/App.tsx` (como `/qr`) |
| Navegación | `APARTADOS` y rejilla móvil de 5 en `src/components/BarraSuperior.tsx`; menú en `MenuGeneral.tsx` |
| Excel | ExcelJS en `src/exportar/excel.ts`; estilos comunes a extraer a `src/exportar/estiloExcel.ts` |
| 3D | Piezas procedurales (`Caja[]` + `Instancias`) en `src/nave/geometria.ts` y `piezas.tsx`; ejemplo completo con test en `src/nave/armario.ts`. No hay modelos GLB |
| Pruebas | Vitest, lógica pura, nombres en español; Supabase se simula con `vi.mock("@/integrations/supabase/client", ...)` |

## 5. Base de datos
- Las migraciones aplicadas (`supabase/migrations/`) no se editan nunca: se añade una nueva `AAAAMMDDhhmmss_tema.sql`.
- Patrón de política: una por operación, `TO authenticated`, con la función de rol que toque.
- Los tipos están en `src/integrations/supabase/types.ts` y se mantienen a mano (o con `generate_typescript_types` del conector de Supabase).
- La copia nocturna `hacer_copia()` (pg_cron) debe incluir cualquier tabla nueva, conservando sus claves actuales.
- Aplicar migraciones, ejecutar cualquier SQL contra el proyecto real (también pruebas con `ROLLBACK`) y desplegar funciones se confirma antes con Alberto. Después, `get_advisors` sin ningún ERROR ni WARN de seguridad nuevo.

## 6. Cierre de cada fase
1. `npm test`, `npm run lint` y `npm run build` sin errores.
2. Lo visible se comprueba con `estudio:prueba-navegador` (móvil y escritorio, modo oscuro).
3. Revisión con el agente `revisor`; se corrige lo que señale.
4. Commit en `main` con mensaje en español. **Sin push** hasta que Alberto lo confirme.
5. Se actualiza `docs/PLANNING.md` (y la ficha del área) y se apunta en la memoria el estado, lo pendiente y las trampas.

Como máximo 5 agentes a la vez y nunca dos editando los mismos archivos. Lo que gaste dinero o créditos se confirma antes.
