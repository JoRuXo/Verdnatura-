# Kit de agentes y skills para un proyecto nuevo

Este kit se sacó del proyecto Talisman (08-12-2026). Lleva todo lo que allí funciona y que sirve en cualquier proyecto: cómo están pensados los agentes, el estudio de desarrollo completo, las skills, las guardias de privacidad y las plantillas para crear lo nuevo. Copia el contenido de esta carpeta a la raíz de tu proyecto y abre allí Claude Code con el mensaje de `PRIMER-MENSAJE.md`.

---

## 1. Qué hay en la carpeta

```
LEEME-PRIMERO.md            esta guía (puedes moverla a docs/ cuando acabes)
PRIMER-MENSAJE.md           el mensaje para pegar en la primera sesión de Claude Code
.claude/
  settings.json             activa el plugin estudio y la guardia de privacidad
  hooks/guardia-privacidad.mjs   bloquea datos privados antes de commit y push (ajústala)
  agents/revisor.md         revisor independiente antes de subir (solo lee)
  skills/
    vercel-react-best-practices/   rendimiento de React (de Vercel, auditada)
    web-design-guidelines/         revisión de interfaz con hallazgos archivo:línea (de Vercel)
.claude-plugin/marketplace.json    registra la carpeta plugins/ como "tienda" local
plugins/estudio/            estudio de desarrollo: 15 agentes, 4 skills y 2 comandos
.githooks/                  la misma guardia de privacidad para los commits hechos a mano
skills-lock.json            origen y versión de las skills de Vercel (para actualizarlas)
docs/auditorias/            aquí van los informes
plantillas/
  CLAUDE.md                 contexto del proyecto (cópialo a la raíz y rellénalo)
  ESTUDIO.md                perfil técnico para el estudio (a docs/)
  EQUIPO.md                 organigrama de los equipos (a docs/)
  agente-coordinador.md     plantilla del "jefe" del equipo del dominio
  agente-oficio.md          plantilla de cada especialista
  skill-base/SKILL.md       plantilla de la skill común del equipo del dominio
```

## 2. El concepto: cómo están montados los agentes

En Talisman hay **dos equipos** y una **sesión principal** que los dirige:

1. **El equipo del dominio** (en Talisman, el taller del coche: 18 especialistas). Saben del tema del proyecto, no de programar.
2. **El estudio de desarrollo** (plugin `estudio`: 15 agentes). Saben hacer la app: diseño, código, pruebas, seguridad y despliegue. Es genérico y se reutiliza tal cual.
3. **La sesión principal** (la conversación con Claude). Reparte, lanza varios agentes a la vez, cruza sus informes, decide y te lo cuenta. Cierra cada fase con `revisor`.

### Las ideas que hacen que funcione

- **Oficio literal.** Cada agente es un puesto real y concreto ("mecánico de frenos", "recambista", "gestor administrativo"), no "experto en todo". Así Claude sabe a quién llamar y el agente no se dispersa.
- **El conocimiento vive en una ficha, no en el agente.** Cada especialista es dueño de un archivo en `docs/<area>/` con lo que se sabe de su área (datos, estado, problemas típicos, mejoras, lo que falta por confirmar y fuentes). El agente lo lee antes de responder y lo actualiza al aprender algo. Así no se pierde nada entre conversaciones y cualquier sesión lo encuentra.
- **Una skill base común.** Todos los especialistas cargan la misma skill (`talisman-coche` en Talisman): datos base del dominio, tabla "quién lleva qué", plantilla de ficha, orden de fuentes y reglas. Se escribe una vez y no se repite en cada agente.
- **Un coordinador.** El `jefe-taller` es la puerta de entrada: cualquier problema que toque varias áreas va primero a él, que dice qué áreas mira y a quién va cada parte.
- **Confianza de cada dato.** Todo dato se marca como confirmado, probable o sin confirmar, con su fuente y lo que lo confirmaría. Nada inventado.
- **Formato de entrega fijo.** Todos entregan igual (tabla de hallazgos con dónde, impacto, esfuerzo y cómo verificarlo), así la sesión principal cruza informes sin releerlos.
- **Revisor independiente.** `revisor` solo puede leer (sus herramientas están limitadas) y revisa todo antes de subir: privacidad, errores, móvil y textos.
- **Reglas de reparto.** Como mucho 5 agentes a la vez; nunca dos editando los mismos archivos; auditar antes que implementar; diseño antes que ingeniería.
- **Guardias fijas.** Lo que no puede fallar (datos privados en el repositorio) no se deja a la buena voluntad del modelo: un hook lo bloquea siempre.

### Cómo es un agente por dentro

Un agente es un archivo `.md` en `.claude/agents/` con una cabecera YAML y unas instrucciones:

```markdown
---
name: comprador-subasta            # cómo se llama (minúsculas y guiones)
description: "Comprador de subasta de Verdnatura. Úsalo para ..."   # cuándo usarlo: lo lee Claude para decidir
model: inherit                     # inherit = el de la sesión; sonnet o haiku para tareas baratas
skills:
  - verdnatura-base                # skills que se cargan solas al arrancar
# tools: Read, Grep, Glob, Bash    # solo si quieres limitarlo (revisores)
---

Eres el comprador de subasta de ... (instrucciones: su ficha, lo suyo, con quién se coordina, qué entrega)
```

- La `description` es lo más importante: Claude decide a quién llamar leyéndola. Pon las palabras que usarías al pedir algo.
- Pon la `description` entre comillas dobles si lleva dos puntos (`:`); si no, el YAML falla.
- Las plantillas `plantillas/agente-coordinador.md` y `plantillas/agente-oficio.md` ya traen la estructura de Talisman.

### Cómo es una skill por dentro

Una skill es una carpeta con un `SKILL.md` (cabecera con `name` y `description`, y el contenido), y si hace falta `scripts/` (código que se ejecuta) y `references/` (documentos largos que se leen solo cuando hacen falta). Claude carga la skill cuando la `description` encaja con lo que se está haciendo. Hay tres sitios:

| Dónde | Para qué |
|---|---|
| `.claude/skills/<nombre>/` | Solo para este proyecto (la skill base del dominio, por ejemplo). |
| `plugins/estudio/skills/<nombre>/` | Genéricas, que sirven en cualquier app. |
| `~/.claude/skills/` (global) | Las tuyas para todos los proyectos (como `find-skills`). |

### El plugin `estudio`

Un plugin es un paquete de agentes, skills y comandos que se activa con una línea. El estudio trae:

| Departamento | Agentes (`estudio:<nombre>`) |
|---|---|
| Dirección | `jefe-producto` (especifica y reparte), `arquitecto-frontend` |
| Diseño | `disenador-ux`, `disenador-ui`, `disenador-motion` |
| Imagen y textos | `director-arte`, `redactor-ux` |
| Ingeniería | `ingeniero-frontend`, `ingeniero-rendimiento-web`, `ingeniero-movil-pwa` |
| Calidad | `especialista-accesibilidad`, `ingeniero-qa`, `auditor-seguridad` |
| Operaciones | `ingeniero-despliegue`, `analista-uso` |

- Skills: `estudio:metodo` (método común), `estudio:prueba-navegador`, `estudio:medir-rendimiento`, `estudio:optimizar-imagenes`.
- Comandos: `/estudio:auditoria [área]` (auditoría con informe único en `docs/auditorias/`) y `/estudio:encargo <petición>` (especifica, reparte, implementa, verifica y revisa).
- Lo propio de cada proyecto va en `docs/ESTUDIO.md`: stack, comandos, mapa del código, privacidad, lo que no se toca, agentes locales y el backlog.

Con esta carpeta copiada, `.claude/settings.json` y `.claude-plugin/marketplace.json` ya lo activan en el proyecto (la primera vez Claude Code puede pedirte que confíes en la carpeta o que instales el plugin: acepta `estudio@alberto-plugins`). Si no aparece, en una terminal dentro del proyecto:

```powershell
claude plugin install estudio@alberto-plugins --scope project
```

## 3. Las skills que ya tienes y cómo usarlas

### Ya instaladas en tu Claude (valen en cualquier proyecto, sin copiar nada)
- **Documentos:** `docx` (Word), `xlsx` (Excel), `pdf`, `pptx` (PowerPoint), `docs` (documentos para compartir). Muy útiles en una empresa: informes, listados, hojas de pedidos.
- **Crear y buscar skills:** `skill-creator` (crear o mejorar skills con pruebas) y `find-skills` (buscar en skills.sh).
- **Investigación:** `deep-research` (informes con varias fuentes).
- **Diseño e interfaz:** `frontend-design`, `dataviz` (gráficas), y los plugins `design` (accesibilidad, crítica de diseño, textos) y `figma`.
- **Ingeniería:** plugin `engineering` (revisión de código, depuración, arquitectura, pruebas, documentación, checklist de despliegue, deuda técnica).
- **Producto y negocio:** plugins `product-management` (especificaciones, roadmap, sprints), `productivity` (tareas y memoria) y `marketing`.
- **Conectores:** Context7 (documentación de librerías al día), Firecrawl (investigar con fuente), Vercel, Supabase, GitHub, Google Drive, Gmail y Calendar, Figma, Higgsfield (imágenes y vídeo: gasta créditos, confirmar antes).

### Copiadas en esta carpeta
- `vercel-react-best-practices` y `web-design-guidelines`, de Vercel. Si el proyecto nuevo no es React, la primera sobra: bórrala de `.claude/skills/` y de `skills-lock.json`.

### Crear las que falten
Pídeselo a Claude así: "crea con `skill-creator` una skill para <tarea que se repite>". Criterio de Talisman:
- Se crea cuando la tarea **se va a repetir** y tiene pasos, datos o scripts que no quieres redescubrir cada vez.
- La primera skill del proyecto nuevo debe ser la **skill base del dominio** (`<proyecto>-base`), con la plantilla `plantillas/skill-base/SKILL.md`.
- Después, skills de procesos concretos. Ideas para una empresa de flores: leer y normalizar listados de la subasta o del sistema interno, calcular márgenes o precios por tallo y por caja, preparar el informe semanal, comprobar requisitos de exportación de un país, revisar fotos de producto.

### Buscarlas en skills.sh (el directorio de skills de Vercel)
skills.sh es el directorio público de skills que vimos. Se busca y se instala con su herramienta `npx skills`:

```powershell
npx skills find <tema>
```

```powershell
npx skills add <dueño/repositorio> --skill <nombre> -a claude-code --copy
```

Las reglas que seguimos en Talisman antes de instalar algo:
1. Mirar en skills.sh el autor, las instalaciones y las tres auditorías (Gen, Socket y Snyk). Si alguna da "Fail", no se instala.
2. Leer su `SKILL.md` entero antes de instalarla.
3. Solo fuentes oficiales o muy usadas; en el proyecto y con `--copy` (queda una copia fija en `.claude/skills/` y su origen en `skills-lock.json`).
4. Revisar las actualizaciones una vez al mes:

```powershell
npx skills check
```

```powershell
npx skills update
```

También puedes pedírselo a Claude: "busca con `find-skills` una skill para <tema> y enséñame autor, instalaciones y auditorías antes de instalarla".

## 4. Privacidad: lo primero en un proyecto de empresa

- **Carpeta `privado/`** para documentos y exportaciones reales. Añádela a `.gitignore` antes del primer commit:

```gitignore
privado/
.env
.env.*
!.env.example
node_modules/
dist/
```

- **La guardia** (`.claude/hooks/guardia-privacidad.mjs`) bloquea antes de cada commit o push: DNI, NIE o BSN, IBAN, teléfonos, correos, claves, archivos de `privado/`, `.env` y hojas de Excel o CSV. Ajusta las tres listas de "CONFIGURACIÓN" del principio (por ejemplo, quita los Excel si vas a subir datos de ejemplo, o añade nombres de clientes que nunca deben aparecer).
- Para que también cubra los commits hechos a mano, añade esto a `package.json` y ejecuta `npm install`:

```json
"scripts": { "prepare": "git config core.hooksPath .githooks || exit 0" }
```

- Repositorio privado en GitHub. Si la app es pública, nada confidencial en el código ni en lo que se publica: datos de ejemplo.
- Nada de datos de la empresa en búsquedas externas, servicios de IA de imágenes ni conectores de terceros sin preguntarte antes. Revisa también la política de la empresa sobre el uso de IA con datos internos.

## 5. Cómo empezar, paso a paso

1. Crea la carpeta del proyecto (o usa la que tengas) y conviértela en repositorio de GitHub privado.
2. Copia **todo** el contenido de esta carpeta a la raíz del proyecto (incluidas las carpetas que empiezan por punto: `.claude`, `.claude-plugin` y `.githooks`). Si el proyecto ya tiene `.claude/`, se mezclan sin pisar nada que no se llame igual.
3. Añade lo de `.gitignore` y, si hay `package.json`, el script `prepare` (sección 4).
4. Abre Claude Code en la carpeta y pega el contenido de `PRIMER-MENSAJE.md`, rellenando las tres líneas del principio.
5. Claude te hará unas preguntas, creará `CLAUDE.md`, `docs/`, la skill base y el equipo del dominio, y lo subirá.
6. Desde ahí: "`/estudio:encargo` <lo que quieras construir>" para la app, o "pregúntale a `<jefe>` ..." para el dominio.

## 6. Equipo del dominio: propuesta para una empresa de flores

Es un punto de partida; Claude lo ajustará con lo que le cuentes en la primera sesión. Cada uno con su ficha en `docs/<area>/`:

| Oficio | Agente | Lleva |
|---|---|---|
| Jefe de operaciones | `jefe-operaciones` | Coordinación, diagnóstico de problemas que cruzan áreas, plan general |
| Experto en producto floral | `experto-producto` | Variedades, calidades, grados, vida en florero, temporadas, códigos VBN |
| Comprador de subasta | `comprador-subasta` | Royal FloraHolland, reloj y compra directa, precios de mercado, proveedores |
| Jefe de almacén | `jefe-almacen` | Recepción, ubicaciones, preparación de pedidos, carros CC, frío |
| Logística y transporte | `logistica` | Rutas, camiones, plazos, embalajes, cadena de frío |
| Comercial y clientes | `comercial` | Pedidos, catálogo, ofertas, atención al cliente |
| Calidad y fitosanitario | `calidad` | Controles de calidad, plagas, certificados fitosanitarios y de exportación |
| Analista de datos | `analista-datos` | Informes, Excel, márgenes, ventas, previsiones |
| Normativa y aduanas | `normativa` | Requisitos por país, aduanas y documentación de exportación |
| Documentalista | `documentalista` | Datos con fuente, glosario y coherencia entre fichas |

Y siempre, además: `revisor` (ya incluido) y, si se hace una app, el estudio entero.
