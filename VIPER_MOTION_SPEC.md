# Viper Motion V1 · especificación para crear composiciones

Viper Motion amplía el Studio de la pantalla de muerte. El modo sencillo sigue usando plantillas y controles visuales. En el inspector global del Studio se abre **Viper Motion · CSS y Anime.js** para editar, validar, importar, exportar y aplicar composiciones. El botón **Restaurar** recupera la última versión aplicada. Aplicar actualiza el mapa en memoria; el creador debe guardar el mapa desde VIPER IO para conservarlo en PostgreSQL.

## JSON compatible

El archivo importado debe contener un único objeto JSON UTF-8. Todos los campos del ejemplo son implementados. `schemaVersion`, `name`, `compatibleTypes`, `durationMs`, `layers` y `timeline` son obligatorios. `css`, `backgroundPreset`, `backgroundScene` y `backgroundTimeline` son opcionales. Para usarlo en la pantalla de muerte, `compatibleTypes` debe incluir `death`. Los tipos adicionales son etiquetas de clasificación; no activan otros runtimes.

```json
{
  "schemaVersion": 1,
  "name": "Mi composición",
  "compatibleTypes": ["death"],
  "durationMs": 1500,
  "backgroundPreset": "bg_3d_vignette",
  "layers": [
    { "id": "death-title", "type": "title", "content": "ELIMINADO", "x": 50, "y": 35, "width": 70, "height": 12 },
    { "id": "respawn", "type": "action_button", "action": "respawn", "content": "REAPARECER", "x": 50, "y": 80, "width": 25, "height": 8 }
  ],
  "timeline": [
    { "target": "death-title", "at": 0, "duration": 700, "properties": { "opacity": [0, 1], "translateY": [-25, 0] }, "ease": "outExpo" }
  ],
  "css": "[data-element-id=\"death-title\"] { color: #f43f5e !important; }"
}
```

`compatibleTypes` admite `death`, `loading`, `transition`, `victory`, `defeat`, `spectator`, `intro` y `countdown`. **Solo `death` se reproduce en esta versión.** Los otros identificadores preparan el formato, sin crear runtimes nuevos. Una composición importada para muerte debe incluir `death`.

Las capas utilizan los tipos del editor: `title`, `subtitle`, `text`, `panel`, `divider`, `image`, `shape`, `badge`, `container`, `progress_bar`, `killfeed`, `effect_overlay`, `killer_info`, `stats`, `remaining_lives`, `respawn_countdown` y `action_button`. Cada capa necesita `id` único (regex `[a-z][a-z0-9_-]{0,63}`) y `type`. `content` admite texto y variables, máximo 500 caracteres. `x`, `y`, `width` y `height` son porcentajes numéricos de 0 a 100. `action` admite `respawn`, `spectate`, `restart` o `lobby`, y se usa en `action_button`. `style` admite solo estas claves: `fontSize`, `fontWeight`, `fontFamily`, `color`, `textAlign`, `textTransform`, `letterSpacing`, `lineHeight`, `backgroundColor`, `borderColor`, `borderWidth`, `borderRadius`, `opacity`, `padding`, `boxShadow`, `textShadow`, `rotation`, `scaleX`, `scaleY`, `gradient`, `filter` y `clipPath`. Cada valor es cadena o número de hasta 200 caracteres, sin `url()`. Las capas se muestran en el Studio; el motor conserva la autoridad de las acciones y del respawn.

Los fondos reconocidos por el importador inicial son `bg_3d_vignette`, `bg_proc_competitivo` y `bg_voxel_cubes`. Los recursos multimedia y campos avanzados del editor nativo siguen guardándose con la configuración del mapa. El JSON V1 de Viper Motion no transporta archivos binarios, URLs de recursos, condiciones, sonidos ni reglas de respawn. Para esos ajustes usa el editor visual existente.

## Escena procedural de cubos

`backgroundScene` configura el fondo existente `bg_voxel_cubes`; exige `backgroundPreset: "bg_voxel_cubes"`. `backgroundTimeline` anima parámetros numéricos de esa escena con Anime.js. Ambos campos se conservan en importación, exportación y guardado del mapa. La galería incluye Eclipse Órbita, Eclipse Túnel, Eclipse Dispersión, Colapso orbital, Túnel cinético y Reconstrucción; sus JSON están en `src/client/ui/studio/presets/`. Comparten el mismo componente de cubos y difieren en configuración y secuencia. El Studio ofrece los parámetros detallados y pistas; Personalización rápida ofrece intensidad, velocidad, profundidad, dispersión, brillo y estilo. Usa **Vista real** para juzgar la secuencia completa.

```json
{
  "backgroundPreset": "bg_voxel_cubes",
  "backgroundScene": {
    "layout": "orbital", "count": 16,
    "colors": ["#f4be8d", "#a85c53", "#fce4b9"],
    "size": 62, "spread": 1.55, "depth": 900, "perspective": 720,
    "positionX": 30, "positionY": 0, "positionZ": -150,
    "formation": 0,
    "speed": 0.8, "intensity": 0.78, "orbit": 0.95,
    "cameraX": -14, "cameraY": 10, "rotation": 0, "glow": 0.75
  },
  "backgroundTimeline": [
    {"property":"formation","at":0,"duration":1500,"from":0,"to":1,"ease":"outExpo"},
    {"property":"rotation","at":350,"duration":2500,"from":-55,"to":0,"ease":"outCubic"},
    {"property":"formation","at":8000,"duration":2500,"from":1,"to":0,"ease":"inCubic"}
  ]
}
```

Este fragmento se inserta dentro de una composición completa con `durationMs` de al menos 10500; no es un archivo importable por sí solo. `backgroundScene` requiere los campos anteriores, salvo `positionZ` y `formation`, que son opcionales para conservar los JSON anteriores (predeterminados: 0 y 1). `layout` admite `orbital`, `tunnel` y `scatter`. `colors` contiene de 1 a 6 colores hexadecimales `#RRGGBB`. Rangos: `count` entero 1–20; `size` 8–100 px; `spread` 0.1–2.5; `depth` 0–1200 px; `perspective` 350–1800 px; `positionX` y `positionY` −50–50 vmin; `positionZ` −900–900 px; `formation` 0–1; `speed` 0–3; `intensity` 0–1; `orbit` 0–2; `cameraX` y `cameraY` −45–45 grados; `rotation` −360–360 grados; `glow` 0–1. `formation: 0` usa una distribución dispersa y `formation: 1` usa `layout`; los valores intermedios interpolan entre ambas. La profundidad sitúa cubos a distintas distancias con perspectiva CSS 3D. Los colores de las caras y su sombreado son propios del fondo y no alteran materiales ni iluminación del mapa.

Cada pista de `backgroundTimeline` tiene `property`, `at`, `duration`, `from`, `to` y opcionalmente `ease`. Se admiten hasta 16 pistas. `property` puede ser cualquier parámetro numérico anterior **excepto** `count`; cada valor debe respetar el rango del parámetro. `at` y `duration` son milisegundos no negativos y su suma no supera `durationMs` (máximo 30 segundos). `ease` usa la misma lista que las pistas de capas. Se pueden programar varias pistas sucesivas para una misma propiedad: Anime.js conserva el valor entre pistas y aplica la siguiente en su tiempo. La primera posición de cada parámetro animado se aplica antes de mostrar la pantalla. Tras las pistas, el movimiento ambiental CSS continúa mientras la pantalla esté abierta; al cerrarla se cancelan las animaciones y se eliminan los nodos. El respawn puede cerrar la pantalla antes del final de `durationMs`; la vista previa permite verla completa.

El fondo utiliza perspectiva y caras CSS 3D con sombreado por cara. No ofrece geometrías distintas del cubo, iluminación física, cámara Three.js, sombras reales ni audio sincronizado. Esas capacidades exigirían un renderizador 3D aislado o una integración controlada con el renderer del juego y una capa de audio específica. No se exponen objetos ni JavaScript de la escena principal a los creadores. La salida sigue bajo el control de la secuencia de muerte y el respawn; `backgroundTimeline` programa formación y transformación durante la entrada.

En el Studio, las pistas del fondo se editan en **Escena 3D · Cubos VIPER** y aparecen como barras en el dope sheet existente. Sus controles permiten cambiar propiedad, inicio, duración, valores inicial/final y curva; se pueden añadir o eliminar pistas en el inspector. **Play**, **Pausa**, rebobinado y desplazamiento por la regla mueven el fondo hasta el tiempo elegido. **Vista real** reproduce la secuencia de capas y fondo en la pantalla completa. El lienzo conserva una aproximación de algunas pistas de capas; para juzgar la composición final usa Vista real.

## CSS y animación

Los selectores admitidos son `[data-element-id="id"]` y `.viper-death-bg` con `-image` o `-overlay` opcional. Se permiten `::before` y `::after`, y `@keyframes` con nombres `vm-*`. El validador añade el prefijo de la pantalla de muerte a cada selector. Para sobrescribir estilos del editor visual se puede usar `!important` dentro de las propiedades autorizadas.

Las propiedades CSS permitidas son `color`, `background`, `background-color`, `background-image`, `font-family`, `font-size`, `font-weight`, `letter-spacing`, `line-height`, `text-align`, `text-transform`, `width`, `height`, `left`, `right`, `top`, `bottom`, `border`, `border-top`, `border-left`, `border-right`, `border-bottom`, `border-color`, `border-radius`, `border-width`, `box-shadow`, `text-shadow`, `opacity`, `transform`, `transform-origin`, `clip-path`, `mask-image`, `filter`, `animation`, `animation-name`, `animation-duration`, `animation-delay`, `animation-timing-function`, `content` y variables `--vm-*`. No se admiten `position`, `z-index`, selectores generales ni `url()`. Se rechazan `@import`, `expression()`, referencias `javascript:` y `data:`, valores `infinite`, selectores fuera de la composición y propiedades no incluidas. El texto se inserta como texto, sin HTML ejecutable. El CSS validado se limita a `#viper-death-screen` y no tiene acceso a la escena Three.js ni al cielo.

Cada pista apunta al ID de una capa mediante `target`. `at` y `duration` son milisegundos no negativos y su suma no puede superar `durationMs`. `properties` es un objeto no vacío con pares `[inicio, fin]` para `opacity` (0–1), `translateX` y `translateY` (−1000 a 1000), `scale` (0–5), `rotate` (−720 a 720), `color` y `backgroundColor` (hex, `rgb()`, `rgba()` o `transparent`). `ease` opcional admite `linear`, `inQuad`, `outQuad`, `inOutQuad`, `inCubic`, `outCubic`, `inOutCubic`, `outExpo` y `outBack`. Anime.js reproduce las pistas validadas y las cancela cuando se cierra la pantalla. Si hay Motion JSON válido, sus pistas tienen prioridad sobre la animación de entrada predeterminada. El CSS con `!important` tiene prioridad visual sobre las propiedades animadas coincidentes; evita animar la misma propiedad en ambos lugares.

La salida y el respawn se configuran en la **secuencia de muerte del editor**, fuera del JSON V1. `exitAnimation` admite `none`, `fade`, `scale_down` y `slide_down`. Tanto el botón como la reaparición automática esperan el final de una salida animada antes de reaparecer. No incluyas una pista de salida en `timeline`: las pistas describen la entrada y la animación de elementos mientras la pantalla está visible.

Variables de texto implementadas: `{killer_name}`, `{killer_weapon}`, `{cause}`, `{details}`, `{remaining_lives}`, `{countdown}`, `{title}`, `{message}`, `{accentColor}`, `{damage_dealt}`, `{damage_taken}`, `{distance}`, `{placement}`, `{time_alive}`, `{role}`, `{game_mode}`, `{score}`, `{victim_name}`, `{killer_clan}`, `{headshot}`, `{kill_count}`, `{match_time}` y `{xp_gained}`. Si la composición declara `death`, la importación rechaza variables desconocidas. Los valores ausentes utilizan los fallbacks del sistema de muerte; las estadísticas desconocidas se muestran como `—`. Estas variables son de muerte; las etiquetas de otros tipos no les dan valores nuevos.

## Límites iniciales

- CSS: 8 KiB, 128 declaraciones, 16 reglas `@keyframes`; valor de declaración de hasta 500 caracteres.
- JSON: 32 KiB.
- Capas: 32; pistas: 64.
- Duración: hasta 30 segundos; cada pista tiene exactamente dos valores por propiedad.
- IDs: letras minúsculas, números, guion y guion bajo; máximo 64 caracteres.

Estos límites contienen el trabajo de parseo y el número de nodos animados. No constituyen una medición de rendimiento para todos los dispositivos; deben revisarse con perfiles reales antes de ampliar el formato.

## Ejemplos

Importa los archivos en [examples/viper-motion](examples/viper-motion): `tactical-override.json`, `digital-collapse.json` y `viper-core.json`. La importación valida antes de aplicar y una entrada inválida conserva la composición anterior.

Las tres secuencias de fondo completas están en `src/client/ui/studio/presets/colapso-orbital.json`, `tunel-cinetico.json` y `reconstruccion.json`. Cada archivo es importable por sí solo. `colapso-orbital` muestra formación, giro, contracción y dispersión; `tunel-cinetico` alterna avances por profundidad y perspectiva; `reconstruccion` ensambla una órbita a partir de dispersión y luego la desintegra. Todos utilizan el mismo fondo y las mismas propiedades autorizadas.

**Importar y exportar:** abre el Studio avanzado, despliega **Viper Motion · CSS y Anime.js** en Ajustes Globales, pulsa **Importar** y elige un `.json` o `.css`. Un `.json` carga sus capas, fondo, CSS y pistas en los campos; **Aplicar** valida y actualiza el editor visual. Un `.css` sustituye solo el borrador CSS hasta pulsar **Aplicar**. Después de editar visualmente una capa o sus fotogramas compatibles, el campo JSON y **Exportar** reflejan los cambios. **Restaurar** descarta el borrador y recupera la última composición aplicada. Para persistirla, guarda el mapa con **Guardar en Plataforma** desde un mapa propio autenticado. La composición queda dentro de `gameConfig.experienceModes[].deathScreen` en la versión JSON del mapa; no se genera video ni archivo de composición en MinIO.

## Composición mínima creada desde cero

Guarda este contenido como `mi-muerte.json`, impórtalo desde **Studio avanzado → Ajustes Globales → Viper Motion → Importar** y pulsa **Aplicar**. Después puedes cambiar el título en Personalización rápida, editar capas en el canvas y usar **Exportar** para obtener el JSON actualizado.

```json
{
  "schemaVersion": 1,
  "name": "Pulso final",
  "compatibleTypes": ["death"],
  "durationMs": 1400,
  "backgroundPreset": "bg_voxel_cubes",
  "layers": [
    {"id":"pulse-title","type":"title","content":"SISTEMA INTERRUMPIDO","x":50,"y":36,"width":72,"height":14,"style":{"fontSize":52,"fontWeight":"800","color":"#ffffff","textAlign":"center"}},
    {"id":"pulse-count","type":"respawn_countdown","content":"REACTIVACIÓN EN {countdown}s","x":50,"y":58,"width":50,"height":8,"style":{"fontSize":18,"color":"#a5f3fc","textAlign":"center"}},
    {"id":"pulse-action","type":"action_button","action":"respawn","content":"VOLVER","x":50,"y":78,"width":24,"height":8,"style":{"fontSize":17,"fontWeight":"800","color":"#06131b","backgroundColor":"#a5f3fc"}}
  ],
  "timeline": [
    {"target":"pulse-title","at":0,"duration":600,"properties":{"opacity":[0,1],"scale":[1.2,1]},"ease":"outExpo"},
    {"target":"pulse-count","at":420,"duration":450,"properties":{"opacity":[0,1]},"ease":"outCubic"},
    {"target":"pulse-action","at":700,"duration":500,"properties":{"opacity":[0,1],"translateY":[22,0]},"ease":"outBack"}
  ],
  "css": "[data-element-id=\"pulse-title\"] { letter-spacing: .12em !important; text-shadow: 0 0 30px #22d3ee !important; }"
}
```

Para pedir una composición a una IA externa, entrega este documento y solicita JSON que pase la validación anterior. No generes JavaScript ni dependencias externas.
