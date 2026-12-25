# Viper Motion · WebMCP

El Studio de Viper Motion se puede manejar desde un agente de IA del navegador mediante **WebMCP**, el estándar
del navegador (`document.modelContext`). No hay servidor MCP remoto: las herramientas viven en la página, con la
sesión de la persona, y solo existen mientras el Studio avanzado está abierto y la persona lo permite.

## Cómo activarlo y probarlo

1. Usa Chrome o Edge reciente con WebMCP:
   - Chrome: abre `chrome://flags/#enable-webmcp-testing`, actívalo y reinicia el navegador.
   - Edge con WebMCP: ábrelo con `--enable-features=WebMCP`.
2. Instala la extensión **Model Context Tool Inspector** para ver y ejecutar las herramientas a mano, o conecta tu agente del navegador.
3. En VIPER IO abre un mapa, Configurar partida, una pantalla (Muerte, Carga o Transición) y el **Studio avanzado**.
4. Pulsa **Agente** en la barra superior y elige un modo:
   - **Desactivado** (por defecto): no se registra ninguna herramienta.
   - **Consulta**: solo herramientas de lectura.
   - **Edición asistida**: el agente edita; borrar siempre pide tu aprobación.
   - **Confirmación**: todo lo que no sea lectura pide tu aprobación en un diálogo del Studio.
5. **Revocar acceso ahora** quita todas las herramientas al instante. Cerrar el Studio, cambiar de ruta o de mapa también las quita. Los modos de edición no se recuerdan: al volver a abrir el Studio el agente empieza desactivado (o en Consulta, si lo elegiste).

Si el navegador no tiene WebMCP, el panel Agente lo indica y el Studio funciona igual.

## Estado de la verificación (14 dic 2026)

Verificado en Edge 159 con `--enable-features=WebMCP` mediante la API real `document.modelContext`: el Studio publica herramientas de solo lectura en Consulta, acepta `viper_add_text` en Edición asistida con la revisión vigente, rechaza revisiones obsoletas y retira las herramientas al revocar acceso. La prueba reproducible es `npx playwright test tests/e2e/webmcpEdgeIntegration.spec.ts`.

No verificado con un agente de IA externo. La prueba ejecuta las herramientas desde la API imperativa del navegador, lo que verifica integración y permisos pero no la selección autónoma de herramientas por un agente. La aprobación interactiva, el cierre de Studio y el cambio de ruta no forman parte de esta prueba automatizada. No se construyó un servidor MCP paralelo.

## Reglas para el agente

- Empieza siempre con `viper_get_context`: devuelve la revisión actual.
- Cada cambio de la composición exige `expectedRevision`. Si la persona cambió algo mientras tanto, la operación se
  rechaza (`stale_revision`) y hay que volver a leer. Sin revisión se rechaza (`missing_revision`).
- Cada resultado devuelve la nueva `revision` para encadenar el siguiente paso.
- Todo pasa por el validador de Viper Motion y por el historial: `viper_undo` deshace el último cambio.
- No existen herramientas para ejecutar código, cambiar reglas de partida, publicar ni leer credenciales.
- `viper_export` devuelve la composición como recurso; guardar y publicar los decide la persona.

## Catálogo de herramientas

Generado desde las definiciones (`describeStudioTools()` en `src/client/ui/studio/webmcp/StudioWebMCP.ts`).
Una prueba comprueba que esta tabla coincide con el código. Los parámetros en negrita son obligatorios.

<!-- catalogo:inicio -->
| Familia | Herramienta | Modo mínimo | Qué hace | Parámetros |
|---|---|---|---|---|
| Contexto | `viper_get_context` | Consulta | Estado del Viper Motion Studio: tipo de pantalla, revisión actual, capas (id, tipo, nombre, posición en %), selección, tiempo, validación y ventanas. Llámala primero. | — |
| Contexto | `viper_get_composition` | Consulta | Composición completa en Motion JSON (schemaVersion 2): capas, timeline y CSS limitado. | — |
| Contexto | `viper_list_effects` | Consulta | Efectos de animación disponibles: id, a qué se aplican (capa, letras, figuras), momentos (enter, ambient, exit) y opciones. | — |
| Contexto | `viper_validate` | Consulta | Valida la composición contra el contrato de Viper Motion y devuelve errores, avisos y presupuesto. | — |
| Código y exportación | `viper_get_layer_code` | Consulta | Código de una capa: su definición («capa») y sus animaciones («animaciones»), en el formato que acepta viper_set_layer_code. | **layerId** |
| Código y exportación | `viper_export` | Consulta | Exporta la composición (Motion JSON) y su CSS para guardarla como recurso reutilizable. No publica nada. | — |
| Composición | `viper_add_text` | Edición asistida | Añade una capa de texto (o título) y la selecciona. Devuelve su id. | **text**, kind, **expectedRevision** |
| Composición | `viper_add_shape` | Edición asistida | Añade una figura (rectangle, circle, pill, triangle, line, hexagon, star, arrow, corner) y la selecciona. | **shape**, **expectedRevision** |
| Composición | `viper_update_layer` | Edición asistida | Cambia posición y tamaño de una capa (x e y son el centro de la capa, en % de la pantalla; width y height en %), texto, color, tamaño de letra (px a 1080p), rotación u opacidad. | **layerId**, x, y, width, height, text, color, fontSize, rotation, opacity, **expectedRevision** |
| Composición | `viper_delete_layer` | Edición (siempre confirma) | Borra una capa y sus animaciones. Siempre pide confirmación a la persona. Se puede deshacer. | **layerId**, **expectedRevision** |
| Composición | `viper_select_layer` | Edición asistida | Selecciona una capa en el Studio (o ninguna con layerId null), para que la persona vea en qué trabajas. | **layerId** |
| Animación | `viper_apply_effect` | Edición asistida | Añade un efecto de la biblioteca a una capa. Usa viper_list_effects para ver ids y opciones. at y duration en milisegundos. | **layerId**, **effect**, phase, at, duration, options, **expectedRevision** |
| Animación | `viper_update_animation` | Edición asistida | Ajusta una animación de una capa por su índice en «animaciones» (ver viper_get_layer_code): at, duration, ease u options. | **layerId**, **index**, at, duration, ease, options, **expectedRevision** |
| Animación | `viper_remove_animation` | Edición asistida | Quita una animación de una capa por su índice en «animaciones». | **layerId**, **index**, **expectedRevision** |
| Código y exportación | `viper_set_layer_code` | Edición asistida | Sustituye el código de una capa ({capa, animaciones}) igual que la ventana Código. Se valida contra el contrato; cada animación solo puede animar esta capa. Datos JSON, nunca JavaScript. | **layerId**, **fragment**, **expectedRevision** |
| Vista previa | `viper_play` | Edición asistida | Reproduce la composición en el lienzo del Studio. | — |
| Vista previa | `viper_pause` | Edición asistida | Pausa la reproducción. | — |
| Vista previa | `viper_seek` | Edición asistida | Lleva el cabezal del timeline a un instante (ms) para revisar un fotograma. | **ms** |
| Historial | `viper_undo` | Edición asistida | Deshace el último cambio (tuyo o de la persona). | **expectedRevision** |
| Historial | `viper_redo` | Edición asistida | Rehace el último cambio deshecho. | **expectedRevision** |
| Espacio de trabajo | `viper_open_window` | Edición asistida | Abre (o enfoca) una ventana del Studio: canvas, tools, inspector, timeline, code o validation. | **window** |
| Espacio de trabajo | `viper_use_workspace` | Edición asistida | Cambia el espacio de trabajo (esencial, profesional, motion, desarrollador, direccion, enfoque, ia). | **workspace** |
<!-- catalogo:fin -->
