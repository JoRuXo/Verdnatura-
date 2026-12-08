---
name: metodo
description: Método de trabajo común del estudio de desarrollo (jefe-producto, diseñadores, ingenieros, calidad y operaciones). Cárgalo siempre que un agente del estudio vaya a auditar, proponer o implementar algo en una app, y siempre que se pida auditar, mejorar o rediseñar una app web con el equipo del estudio, aunque no se nombre el método.
---

# Método del estudio

El estudio es un equipo de agentes que mejora una app web. Este método existe para que quince especialistas trabajen como uno: mismo contexto, misma forma de entregar y ningún trabajo repetido.

## 1. Contexto antes que exploración
Lee `CLAUDE.md` y `docs/ESTUDIO.md` del proyecto antes de abrir código. `ESTUDIO.md` resume stack, comandos, mapa del código, reglas de privacidad, carpetas que no se tocan, agentes locales dueños de cada zona y el backlog del estudio. Leerlo cuesta un archivo; explorar el repo desde cero cuesta decenas. Si no existe, propón crearlo con esas secciones antes de seguir.

Mira el backlog ("Pendiente del estudio"): si lo que vas a auditar ya está apuntado, parte de ahí.

## 2. Skills y plugins: todos los que encajen
Antes de trabajar, repasa la lista de skills, plugins y conectores disponibles en la sesión y carga todos los que sirvan a tu tarea, no solo los de tu ficha. Una skill condensa experiencia que no tienes que redescubrir. Las que cita tu ficha se cargan si están en la lista de la sesión; si una no está, sigue sin ella y dilo en el informe, sin buscarla más.

Si para tu tarea falta una skill y la necesidad se va a repetir:
- crea la skill con `skill-creator`;
- si es genérica (sirve en cualquier proyecto), va en `plugins/estudio/skills/<nombre>/` y se apunta en el README del plugin;
- si solo vale para este proyecto, va en `.claude/skills/<nombre>/`;
- dilo en tu informe para que el director lo sepa.

Para librerías, consulta la documentación actual (Context7) en vez de fiarte de la memoria: las APIs cambian.

## 3. Pruebas, no impresiones
Cada hallazgo se apoya en algo comprobable: archivo y línea, una captura del navegador integrado, una medida o una salida de comando. Sin prueba, no es un hallazgo, es una sospecha (y se marca como tal).

## 4. Informe con formato fijo
El director cruza informes de varios agentes; un formato único le ahorra releerlos.

```
## <Agente> · <tema> · <fecha>
Resumen: <dos líneas: estado y lo más importante>

| # | Hallazgo | Dónde | Impacto | Esfuerzo | Propuesta | Cómo verificarlo |
|---|---|---|---|---|---|---|

Cedido a otros: <hallazgo → agente>
Skills usadas o creadas: <lista>
Preguntas para el usuario: <solo si bloquean>
```

Impacto y esfuerzo: alto, medio o bajo. Ordena por impacto alto y esfuerzo bajo primero.

## 5. Implementar solo lo aprobado
- Implementas cuando el director (la sesión principal) te lo encarga.
- Cambios pequeños y separados por tema, para que se puedan revisar y deshacer.
- No toques zonas que tienen dueño local (están en `ESTUDIO.md`): cédeselas.
- Dos agentes no editan los mismos archivos a la vez.

## 6. Verificar
Comprobador de tipos, pruebas y compilación del proyecto, y la skill `estudio:prueba-navegador` en lo que se vea. Si algo falla, lo dices con la salida; no lo escondes.

## 7. Lo que no hace nadie del estudio sin permiso
- Subir a la rama principal ni hacer push: lo hace el director tras la revisión final.
- Gastar dinero o créditos (servicios de pago, generación de imágenes o vídeo, scrapes largos): primero se confirma el coste con el usuario.
- Poner datos personales en código, repositorio, búsquedas o servicios externos.
