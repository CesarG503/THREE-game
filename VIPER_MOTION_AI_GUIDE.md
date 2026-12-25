# Viper Motion · guía para inteligencias artificiales

Esta guía es para una IA que ayuda a un creador a diseñar pantallas en Viper Motion, ya sea manejando el Studio como lo haría una persona o preparando una composición para importar. No hace falta leer el código del juego.

- El formato de las composiciones (capas, pistas, efectos, límites) está en **`VIPER_MOTION_SPEC.md`**.
- Para saber qué tiene abierto el creador, pídele que use **«Copiar contexto para IA»** y que te pegue el resultado.

## 1. Qué es

Viper Motion es el Studio de VIPER IO para crear pantallas animadas:

- **Muerte**: aparece cuando el jugador cae.
- **Carga**: aparece mientras se descarga y construye un mapa.
- **Transición**: Entrada y Salida entre pantallas o mapas.

Cada pantalla es una **composición** declarativa formada por capas (texto, figuras, vectores, botones…) y una línea de tiempo con pistas (`enter`, `ambient`, `exit`). No contiene código ejecutable. Todo lo que entra se valida, y lo que no cumple el contrato se rechaza con un mensaje que dice qué corregir.

## 2. Cómo se organiza el Studio

| Zona | Nombre accesible | Para qué sirve |
|---|---|---|
| Barra superior | botones «Volver», «Diseñar», «Animar», «Código», «Probar», «Previsualizar», «Paleta de comandos (Ctrl+K)», «⋯», «Guardar» | Cambiar de espacio de trabajo, previsualizar y guardar |
| Panel izquierdo | pestañas «Inicio», «Experiencia», «Fases», «Diseño», «Fondos», «Animar», «Capas», «Avanzado» | Añadir elementos, fondos, plantillas y la lista de capas |
| Lienzo | cada capa lleva `data-element-id="<id>"` | Seleccionar, mover y redimensionar con el ratón |
| Inspector (derecha) | secciones del elemento seleccionado y «Viper Motion · CSS y Anime.js» | Propiedades de la selección; pegar o editar el Motion JSON y el CSS completos |
| Línea de tiempo (abajo, en modo avanzado) | «Play», «Auto-Key», «Dope Sheet», «Graph Editor», «+ Animación» | Pistas por capa, tiempo y curvas |

En el Studio avanzado a pantalla completa estas zonas son **ventanas acoplables**: Lienzo, Herramientas, Inspector, Línea de tiempo, Código y Validación. Se pueden mover, cerrar, flotar o maximizar desde el botón «Ventanas», y hay 7 espacios de trabajo (Esencial, Profesional, Motion Design, Desarrollador, Dirección artística, Enfoque, IA y creación asistida) más los que guarde el creador. «Recuperar ventanas» devuelve cualquier ventana perdida. La ventana Código sigue a la capa seleccionada.

**Si tu navegador tiene WebMCP, no automatices clics:** usa las herramientas `viper_*` que el Studio registra cuando el creador activa «Agente». Están descritas en `docs/viper-motion/WEBMCP.md`.

**No te guíes por posiciones en pantalla.** El creador puede reorganizar los paneles. Busca las herramientas por su **nombre accesible** (`aria-label`, rol y texto) o, mejor todavía, por la **paleta de comandos**.

## 3. La paleta de comandos: la forma más fiable de actuar

1. Pulsa **Ctrl+K**, o el botón «Paleta de comandos (Ctrl+K)».
2. Escribe lo que quieres hacer en lenguaje natural: «añadir círculo», «código», «deshacer». La búsqueda ignora acentos.
3. Pulsa **Enter**.

Cada fila tiene `role="option"` y `data-command-id`. Si un comando no está disponible, la fila aparece atenuada (`aria-disabled="true"`) y explica el motivo, por ejemplo «Selecciona una capa primero».

| Id | Qué hace |
|---|---|
| `layer.addTitle`, `layer.addText` | Añadir título o texto |
| `layer.addSquare`, `layer.addCircle`, `layer.addStar`, `layer.addHexagon` | Añadir una figura |
| `layer.addButton` | Añadir un botón (solo en Muerte) |
| `layer.duplicate`, `layer.delete` | Duplicar la capa o eliminar la selección (Ctrl+Z recupera lo eliminado; WebMCP conserva su confirmación) |
| `layer.repeat` | Repetir la capa en círculo, rejilla o línea |
| `effect.open` | Abrir la biblioteca de efectos de la capa seleccionada |
| `preview.play`, `preview.pause`, `preview.full` | Reproducir, pausar y previsualizar a pantalla completa |
| `code.layer` | Abrir el código de la capa seleccionada (Motion JSON y su equivalente en Anime.js) |
| `code.copyComposition` | Copiar la composición completa |
| `ai.copyContext` | Copiar el contexto para la IA |
| `history.undo`, `history.redo` | Deshacer y rehacer (también Ctrl+Z y Ctrl+Y) |
| `workspace.design`, `workspace.animate`, `workspace.code`, `workspace.test` | Cambiar de espacio de trabajo |
| `workspace.resetLayout` | Restablecer la distribución |
| `window.toggleLayers`, `window.toggleInspector`, `window.toggleTimeline` | Mostrar u ocultar los paneles |
| `window.focusCanvas`, `window.backgrounds`, `window.layersTab` | Dejar solo el lienzo, o abrir las pestañas Fondos o Capas |
| `file.save` | Guardar en el mapa (en Muerte; en Carga y Transición se usa «Guardar y aplicar» del editor de pantallas) |

La lista viva siempre es la de la paleta. Si algo de esta tabla no aparece allí, manda la paleta.

## 4. Flujos habituales

**Crear una composición desde cero**
1. Añade capas con la paleta (`layer.addTitle`, `layer.addCircle`…) o desde la pestaña «Diseño».
2. Selecciona una capa haciendo clic en ella en el lienzo o en la lista de capas.
3. Ajusta sus propiedades en el inspector.

**Animar una capa**
1. Con la capa seleccionada, ejecuta `effect.open`.
2. Elige una fase: «Entrada», «En pantalla» o «Salida».
3. Pasa el ratón por las tarjetas para previsualizar y haz clic para aplicar.
4. Usa «+ Combinar otro efecto» para encadenar varios.
5. Para ajustar el tiempo y las curvas, trabaja en la línea de tiempo.

**Coreografía**
- `layer.repeat` crea copias en círculo, rejilla o línea.
- «Animar en cadena» las anima con un escalonado (`stagger`).
- En una capa vectorial radial, `radialInstanceRotation`, `radialInstanceScale` y `radialInstanceOffset` animan cada copia sin separar su figura maestra. Añade un `stagger` a la pista para crear ondas; se guarda una sola pista y el motor limita el generador a 64 copias.

Ejemplo declarativo:

```json
{
  "target": "reactor-outer",
  "at": 0,
  "duration": 1200,
  "properties": { "radialInstanceRotation": [0, 180, 0], "radialInstanceOffset": [0, 4, 0] },
  "ease": "inOutSine",
  "stagger": { "each": 30, "from": "center", "pattern": "wave", "wave": { "amplitude": 360, "frequency": 1.5 }, "seed": 17 }
}
```

**Mover sin perder la animación**
- Con la reproducción en pausa en un instante t, arrastra la capa:
  - con **Auto-Key** apagado cambia la posición base;
  - con **Auto-Key** encendido en Motion v2 crea un fotograma clave de `translateX`/`translateY` en t. En el Inspector de una pista, editar un valor con Auto-Key inserta o actualiza ese valor en el cursor. Las propiedades compatibles pueden recibir tiempos exactos mediante `keyframeTimes` en el código de la pista.
  - selecciona un fotograma interior y abre Graph Editor para ajustar la curva del segmento anterior. El JSON guarda esas curvas en `segmentEases`: `{ "opacity": ["inQuad", null] }` para tres valores; `null` usa la curva general de la pista. La lista de curvas tiene una entrada menos que la lista de valores.

**Código contextual**
1. Selecciona la capa y ejecuta `code.layer`.
2. Edita su fragmento (`capa` y `animaciones`).
3. Pulsa «Validar» o «Aplicar».

Si el fragmento no es válido, la composición anterior se mantiene y el error dice qué cambiar. El código de una capa solo puede animar esa capa.

**Importar una composición completa**
1. Abre en el inspector «Viper Motion · CSS y Anime.js».
2. Pega el JSON en «Motion JSON» y, si lo hay, el CSS en «CSS personalizado».
3. Pulsa «Aplicar».

**Validar, guardar y probar**
- Las validaciones aparecen al aplicar.
- «Guardar» guarda en el mapa.
- «Previsualizar» muestra la pantalla real.
- «Probar» deja el lienzo solo; se sale con Esc.

## 5. Qué necesita autorización del creador

Pide siempre confirmación al creador antes de:

- **guardar en un mapa**, sobre todo en uno personal;
- **eliminar capas o pistas**;
- **sustituir una composición entera** al pegar un JSON nuevo;
- **publicar** cualquier cosa.

Deshacer (Ctrl+Z) revierte la mayoría de los cambios dentro del Studio, pero un guardado crea una versión nueva del mapa.

## 6. Límites que no se pueden saltar

- No hay JavaScript, `eval`, scripts, manejadores de eventos ni peticiones de red dentro de una composición.
- El CSS va limitado a la composición, sin selectores globales.
- Una composición no puede cambiar las reglas de la partida, el respawn, el inventario, la puntuación ni los jugadores.
- Accesibilidad:
  - nada parpadea más de 3 veces por segundo;
  - en `ambient` la escala no cambia más de 0,5;
  - en `ambient` los giros no superan los 180°/s;
  - los botones de acción siguen visibles.
- Si el validador rechaza algo, corrige lo que dice el mensaje. No intentes rodearlo.
