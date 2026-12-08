# Hoja de ruta

## Hecho
- App de stock y almacén: mapa 3D, catálogo, historial, usuarios, informes, copia de seguridad, sección de Informática.
- Kit de agentes instalado (plugin `estudio`, `revisor`, guardia de privacidad).

## Siguiente: apartado «Limpieza de coches eléctricos»
Idea inicial: un empleado limpia los martes unos coches eléctricos de la empresa y lo verifica con una foto. Se integra en la misma app y la misma base de datos Supabase.

Propuesta de encaje (por aprobar):
- Ruta `/limpieza`, código en `src/limpieza/`, interruptor en `src/funciones.ts`.
- Migración nueva con coches y registros de limpieza (fecha, coche, empleado, foto, estado), RLS con `es_usuario()` y `es_admin()`.
- Fotos en un bucket privado nuevo, reutilizando `comprimirImagen`.
- Flujo: el empleado marca limpio y sube foto; un encargado aprueba o rechaza.
- Comprobación con IA: solo si es viable sin coste y sin enviar fotos a terceros; si no, revisión humana.

Preguntas abiertas: número de coches, quién limpia y quién aprueba, checklist por zonas, avisos.
