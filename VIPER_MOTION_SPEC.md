# Viper Motion v2 · especificación para crear composiciones

Este documento es para una persona o una IA externa que quiera crear una pantalla animada para VIPER IO. Una pantalla puede ser de **muerte**, de **carga** o de **transición** (Entrada y Salida son las dos direcciones de una transición).

Entrega **dos piezas de texto**:
- un **Motion JSON**: la composición declarativa, con capas y pistas;
- un **CSS** opcional y con ámbito, que va dentro del campo `css` del JSON.

Después se pegan en Viper Motion y se siguen editando visualmente en el Studio.

> Seguridad. No se ejecuta nada de lo que envíes:
> - no hay JavaScript, `eval`, funciones, `<script>`, manejadores de eventos, `import`, URLs remotas, `window` ni `document`;
> - el JSON y el CSS se validan antes de aplicarse, y todo lo que no está en las listas de este documento se rechaza;
> - las animaciones se traducen internamente a Anime.js, pero nunca se le pasa tu objeto tal cual.

## 1. Forma de la composición

```jsonc
{
  "schemaVersion": 2,
  "name": "Nombre visible",
  "compatibleTypes": ["loading"],   // "death", "loading" o "transition"
  "durationMs": 6000,                // ninguna pista puede terminar después
  "speed": 1,                        // opcional, 0.25–2
  "intensity": 1,                    // opcional, 0–1.5
  "params": { "accent": { "type": "color", "label": "Acento", "value": "#00d2ff" } },
  "labels": { "golpe": 420 },        // opcional: instantes con nombre
  "layers": [ /* capas, sección 2 */ ],
  "timeline": [ /* pistas, sección 3 */ ],
  "css": ""                          // opcional, sección 5
}
```

- Cada `param` se publica como variable CSS `--vm-<id>`, por ejemplo `var(--vm-accent)`, y el editor lo muestra como un control sencillo.
- Los textos pueden usar las **variables del contexto** entre llaves, como `{map_name}` o `{percent}`. La lista está en el apéndice.

## 2. Capas

Todas las capas tienen:
- `id`: en minúsculas, con números y guiones;
- `type`;
- posición `x` e `y` del centro, y `width` y `height`, todo en % del lienzo de 16:9.

| Tipo | Campos propios |
|---|---|
| Texto (`title`, `subtitle`, `text`, `badge`) | `content` (máx. 500 caracteres; admite variables) y `style` (`fontSize`, `fontWeight`, `fontFamily`, `color`, `letterSpacing`, `textAlign`, `textTransform`…). `split`: `{ "by": "chars" }`, `"words"` o `"lines"` para animar por letras, palabras o líneas. |
| `vector` | `viewBox` `[0, 0, ancho, alto]`, `shapes` (figuras), `gradients` y `patterns`. |
| `spatial` | Objeto 3D declarativo en el mismo lienzo. Requiere `spatial` (configuración de abajo). No lleva `shapes`, `viewBox` ni `geometry`. También se admite `spatial` en un `vector` existente para conservar composiciones anteriores. |
| `shape`, `panel`, `divider`, `image`, `container`, `progress_bar`… | Elementos clásicos; ver el apéndice. |
| `action_button` | Solo muerte, con `action` (`respawn`, `spectate`, `restart`, `lobby`). No se pueden crear acciones nuevas. |

**Figuras de un `vector`:**
- `rect` (`x`, `y`, `width`, `height`, `rx`);
- `circle` (`cx`, `cy`, `r`);
- `ellipse`;
- `line` (`x1`, `y1`, `x2`, `y2`);
- `polyline` y `polygon` (`points: [[x, y], …]`);
- `path` (`d`: solo comandos SVG).

Campos comunes de las figuras: `id`, `fill` (color, `"none"` o `"url(#idDegradado)"`), `stroke`, `strokeWidth`, `opacity`, `strokeLinecap`, `strokeLinejoin` y `dash` (lista de números, para arcos y discontinuos).

El `viewBox` conserva la proporción. Para una barra alta, usa un `viewBox` estrecho, como `[0, 0, 16, 100]`.

**Objeto 3D (`spatial`):** todas las capas espaciales comparten una única escena WebGL. `x` e `y` colocan el objeto en la pantalla; `position` ajusta su posición dentro de la escena. No se serializan objetos Three.js.

```json
{ "id": "orbita", "type": "spatial", "x": 50, "y": 50, "width": 26, "height": 26,
  "spatial": {
    "primitive": "torus", "dimensions": [0.6, 0.15, 0.6],
    "position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1],
    "instances": { "count": 12, "radius": 2, "distribution": "ring", "staggerMs": 24, "seed": 1 },
    "material": "cyan", "lighting": "cool"
  }
}
```

`primitive`: `box`, `sphere`, `torus`, `cylinder`. `material`: `titanium`, `ceramic`, `cyan`, `amber`. `lighting`: `studio`, `cool`, `warm`. `distribution`: `ring`, `helix`, `line`. `dimensions`: tres números de 0.05 a 5; `position`: −20 a 20; `rotation`: grados de −720 a 720; `scale`: 0.01 a 8. Cada capa admite 1–64 instancias; la composición, 256 en total. `radius`: 0–20; `staggerMs`: entero 0–200; `seed`: entero 0–2147483647. Las pistas pueden animar `spatialX`, `spatialY`, `spatialZ`, `spatialRotationX`, `spatialRotationY`, `spatialRotationZ`, `spatialScale`, `spatialRadius`, `spatialInstanceRotation`, `spatialInstanceScale` y `spatialInstanceOffset`.

Una capa espacial también puede declarar `"parent": "id-capa"` y `"pivot": [x, y, z]`. Ambos son opcionales; al omitirlos, las composiciones anteriores conservan su resultado. `parent` debe apuntar a otra capa espacial de la misma composición. Las relaciones forman una jerarquía de transformaciones locales con un máximo de 8 enlaces padre/hijo y sin ciclos. El `position`, `rotation` y `scale` de cada capa se aplican en el espacio local de su padre; la posición de lienzo `x/y` aporta un desplazamiento local al ancla. Transformar una capa padre mueve, rota y escala colectivamente a sus descendientes. `pivot` es el origen local de rotación y escala, en unidades de escena; si se omite, es `[0, 0, 0]`. Las pistas espaciales siguen expresando posición local de la capa y el runtime mantiene ese pivote al animarla. El campo `group` existente solo elige varias capas como destinos de una pista; no crea jerarquía ni altera el espacio de coordenadas.

Ejemplo de jerarquía local compatible:

```json
{
  "id": "satellite",
  "type": "spatial",
  "x": 50, "y": 50, "width": 20, "height": 20,
  "spatial": {
    "primitive": "sphere", "dimensions": [0.35, 0.35, 0.35],
    "position": [2, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1],
    "pivot": [0.5, 0, 0], "parent": "core",
    "instances": { "count": 1, "radius": 0, "distribution": "ring", "staggerMs": 0, "seed": 1 },
    "material": "cyan", "lighting": "cool"
  }
}
```

**Dirección visual de la escena 3D (opcional, Motion v2):** coloca `spatialScene` en la raíz de la composición, no dentro de una capa. La cámara es exclusiva de la escena de Viper Motion; nunca altera la cámara del juego. Si se omite, se usa posición `[0, 3.5, 14]`, objetivo `[0, 0, 0]` y FOV `42`. La iluminación global usa el valor `lighting` de la primera capa espacial solo como compatibilidad con composiciones anteriores. Al definir `spatialScene.lighting`, el resultado deja de depender del orden de las capas.

```json
"spatialScene": {
  "camera": { "position": [0, 2.5, 12], "target": [0, 0, 0], "fov": 48 },
  "lighting": "warm"
}
```

Cada componente de `position` y `target` acepta −30 a 30; la distancia entre ambos debe ser al menos 0.1. `fov` acepta 20–90 grados. `lighting` acepta `studio`, `cool` o `warm`. La cámara y la iluminación global son persistentes y editables en Studio. La cámara admite pistas usando el objetivo reservado `"target": "scene_camera"` y las propiedades `cameraPositionX/Y/Z`, `cameraTargetX/Y/Z` o `cameraFov`. La iluminación admite pistas con el objetivo reservado `"target": "scene_lighting"`; requiere al menos una capa espacial y no puede usarse como id de capa. Sus luces ambiente, principal y de relleno tienen intensidades de 0–4, 0–8 y 0–40. Las posiciones de las luces principal y de relleno aceptan −20 a 20 por eje; los tres colores usan `#rrggbb`. Los controles del Inspector admiten Auto-Key y escriben en el mismo timeline. Ambas pistas aceptan fases, tiempos exactos y curvas. Sin `lightingRig`, se conservan los valores del preset y los valores de escena predeterminados; las composiciones existentes siguen siendo válidas.

```json
{ "target": "scene_camera", "phase": "enter", "at": 0, "duration": 1500,
  "properties": { "cameraPositionX": [1.5, 3] },
  "keyframeTimes": { "cameraPositionX": [0, 1500] }, "ease": "outCubic" }
```

La pista de iluminación anima el equipo de luces aislado de Spatial Motion y no modifica el cielo, la iluminación ni las partículas del mundo del juego:

```json
{
  "spatialScene": {
    "lighting": "cool",
    "lightingRig": {
      "ambientIntensity": 1.2,
      "keyIntensity": 2.8,
      "fillIntensity": 14,
      "keyPosition": [4, 7, 5],
      "fillPosition": [-4, 1, -2],
      "ambientColor": "#82a6cc",
      "keyColor": "#71e9ff",
      "fillColor": "#417aff"
    }
  },
  "timeline": [{
    "target": "scene_lighting",
    "phase": "enter",
    "at": 0,
    "duration": 1200,
    "properties": {
      "sceneKeyIntensity": [2.8, 5.5],
      "sceneKeyPositionX": [4, -3],
      "sceneKeyColor": ["#71e9ff", "#ff7040"]
    },
    "ease": "inOutSine"
  }]
}
```

El objeto `spatial` acepta además `materialOptions`, con todos sus campos opcionales: `color` y `emissive` como `#rrggbb`; `metalness`, `roughness` y `opacity` de 0 a 1; `emissiveIntensity` de 0 a 3. Los campos omitidos toman los valores del material prediseñado elegido. Ejemplo: `"materialOptions": { "color": "#f4d5a1", "metalness": 0.8, "roughness": 0.2, "emissive": "#54240d", "emissiveIntensity": 0.6, "opacity": 0.85 }`. No se admiten shaders ni URLs en estos campos.

Una pista dirigida a una capa espacial puede animar el material compartido por sus instancias: `spatialMaterialColor` con colores literales `#rrggbb`, `spatialMetalness` y `spatialRoughness` de 0 a 1, `spatialEmissiveIntensity` de 0 a 3 y `spatialMaterialOpacity` de 0 a 1. Se editan y temporizan como cualquier propiedad de Motion v2 (curvas por segmento, Auto-Key, fases y reproducción en el timeline). Por ejemplo:

```json
{
  "target": "satellite",
  "phase": "enter",
  "at": 0,
  "duration": 900,
  "properties": {
    "spatialMaterialColor": ["#00d2ff", "#f4d5a1"],
    "spatialMetalness": [0.35, 0.85],
    "spatialRoughness": [0.7, 0.2],
    "spatialEmissiveIntensity": [0.2, 1.4],
    "spatialMaterialOpacity": [1, 0.82]
  },
  "ease": "inOutSine"
}
```

La opacidad actualiza la transparencia del material mientras la pista se reproduce. Se limita a valores numéricos y colores locales; no acepta texturas, shaders ni recursos externos.

Las pistas espaciales `exit` se reproducen en la misma escena WebGL durante el cierre de muerte, carga o transición. La pantalla de muerte traslada esa escena a la presentación visual de salida y libera sus recursos al terminar, mientras el respawn continúa inmediatamente. Si se interrumpe `enter` antes de completarse, la geometría conserva su pose actual y se desvanece sin saltar al primer valor de `exit`. Las pistas `exit` de texto/SVG siguen su secuencia normal.

**Grupos.** Varias capas con el mismo `"group": "nombre"` forman un grupo, y una sola pista puede animarlas todas en cadena (sección 3). En una pista espacial colectiva, `stagger` retrasa cada capa espacial en el orden de la composición (o según `from`, `pattern`, `seed` y los demás campos de escalonado existentes); en cada capa, el escalonado de sus instancias continúa aplicándose individualmente. El Inspector de Studio permite ajustar el intervalo y el origen del escalonado. Los presupuestos existentes de destinos, duración y propiedades siguen limitando la expansión.

## 3. Pistas (`timeline`)

```jsonc
{
  "name": "Opcional, visible en el editor",
  "target": "idDeCapa",            // o "targets": [...], o "group": "nombre"
  "segments": "chars",             // opcional, en capas de texto con split
  "shapes": ["idFigura"],          // opcional, en vectores ("*" = todas)
  "phase": "enter",                // "enter", "ambient" o "exit"
  "at": 0,                         // ms desde el inicio de su fase, o { "label": "golpe", "offset": 0 }
  "duration": 600,
  "properties": { "opacity": [0, 1], "translateY": ["40%", "0%"] },
  "ease": "outCubic",
  "alternate": false,
  "loop": 0,                       // 0–5 repeticiones; no se usa en "ambient", que ya se repite sola
  "stagger": { "each": 40, "from": "center", "pattern": "wave", "grid": "auto", "reversed": false }
}
```

- Cada propiedad es una lista de 2 a 12 valores (fotogramas clave repartidos en la duración).
- En Motion v2, `keyframeTimes` puede dar a cada propiedad sus propios instantes exactos. Ejemplo: una pista con `"duration": 1600`, `"properties": { "opacity": [0, 1, 0.5] }` y `"keyframeTimes": { "opacity": [0, 350, 1600] }` alcanza los valores a 0, 350 y 1600 ms. Los tiempos son enteros, relativos a `at` dentro de la fase, estrictamente crecientes, empiezan en 0 y terminan en `duration`. Cada lista debe tener tantos tiempos como valores. Una propiedad sin `keyframeTimes` conserva el reparto uniforme anterior; las composiciones existentes no se convierten. `speed` afecta a la reproducción de ambos por igual.
- `keyframeTimes` admite propiedades ordinarias, parámetros radiales y propiedades espaciales numéricas. No se admite en `blur`, `brightness`, `draw`, `scramble`, `morph` ni `motionPath` por sus reglas de renderizado propias. En Studio avanzado, Auto-Key crea tiempos exactos para desplazamientos `translateX` y `translateY` al arrastrar en el playhead.
- `segmentEases` es opcional en pistas Motion v2 con `keyframeTimes`. Ejemplo: `"properties":{"opacity":[0,1,0]},"keyframeTimes":{"opacity":[0,500,1000]},"segmentEases":{"opacity":["inQuad",null]}`. El primer valor de la lista de curvas controla 0→500 ms; `null` conserva la curva general `ease` para 500→1000 ms. Cada propiedad tiene exactamente una curva menos que valores. Se admiten los mismos nombres y objetos `MotionEase` que en `ease`. Las pistas anteriores sin `segmentEases` reproducen igual. Anime.js aplica cada curva en el tween de esa propiedad; también funciona en pistas radiales y espaciales. Curvas con overshoot se rechazan en propiedades acotadas como opacidad y radio; siguen disponibles en posiciones y rotaciones autorizadas. `segmentEases` no se combina con `effect`.
- Las unidades permitidas están en el apéndice. `translateX` y `translateY` en `%` se miden respecto al tamaño de la capa, así que se ven igual en el editor y a pantalla completa.
- **Efectos con nombre:** en lugar de `properties`, usa `"effect": "cascada"` con `"options"`. Por ejemplo, Revelar, Reconstruir, Fragmentar, Ola, Flotar, Barrido, Dibujar, Cascada, Orbitar, Pulso, Descifrar o Transformar. El editor los muestra en la «Biblioteca de efectos».
- **Fases:**
  - `enter` se reproduce una vez al aparecer;
  - `ambient` se repite mientras la pantalla está visible;
  - `exit` se reproduce al cerrarse.
- **Reglas de accesibilidad** (el validador las aplica):
  - nada parpadea más de 3 veces por segundo: ciclos de opacidad, color o filtro de 333 ms o más;
  - en `ambient`, la escala no cambia más de 0,5 entre su mínimo y su máximo;
  - en `ambient`, los giros no superan los 180°/s;
  - los botones de acción siguen visibles después de la entrada.
- **Figuras:**
  - `draw` dibuja el trazo (`["0 0", "0 1"]`);
  - `morph` transforma una figura en otra (`{ "to": "idFigura" }`);
  - `motionPath` mueve una figura por un trazado (`{ "shape": "idTrazado" }`).

> Posiciones y círculos. `x` e `y` son el **centro** de la capa en % del ancho y del alto de una pantalla 16:9.
> Un mismo radio en % no es un círculo: para repartir capas en un círculo real, el radio vertical en % debe ser
> 16/9 del horizontal. «Repetir en círculo» del Studio ya lo hace así; «Elipse» conserva el reparto anterior.

## 4. Equivalencias con Anime.js

| Anime.js | Motion JSON |
|---|---|
| `animate(el, { opacity: [0, 1], duration: 600, ease: 'outCubic' })` | `{ "target": "capa", "properties": { "opacity": [0, 1] }, "duration": 600, "ease": "outCubic" }` |
| `stagger(40, { from: 'center' })` | `"stagger": { "each": 40, "from": "center" }` |
| `splitText(el, { chars: true })` + `animate(chars, …)` | capa con `"split": { "by": "chars" }` + pista con `"segments": "chars"` |
| `svg.createDrawable(path)` + `draw: ['0 0', '0 1']` | pista con `"shapes": ["trazo"]` y `"properties": { "draw": ["0 0", "0 1"] }` |
| `svg.morphTo(otraFigura)` | `"properties": { "morph": { "to": "otraFigura" } }` |
| `createTimeline().add(…, 400)` | `"at": 400`, o `"at": { "label": "golpe" }` |
| `loop: true` | fase `"ambient"` |
| `alternate: true` | `"alternate": true` |

El Studio enseña esta equivalencia de solo lectura en la pestaña «Anime.js» del código de cada capa.

## 5. CSS con ámbito

- Solo selectores de capa: `[data-element-id="id"]`, y dentro `.vm-char`, `.vm-word` o `.vm-line`.
- Propiedades: solo las que acepta el validador (color, fondo, tipografía, sombras, `transform-origin`, `perspective`, `mix-blend-mode`…); el resto se rechaza con su motivo.
- `@keyframes` con prefijo `vm-`.
- Sin `@import`, sin `url()` remotas y sin selectores globales.
- Máximo 8 KB.
- Si una regla no es válida, el editor indica cuál.

## 6. Cómo llevarlo al juego y seguir editando

1. Abre en el mapa Config Partida → **Modos y Muerte**, y la tarjeta de la pantalla: Muerte, Carga, Entrada o Salida.
2. **Muerte:** «Personalizar» → Studio → panel derecho, bloque «Viper Motion · CSS y Anime.js» (un campo para el CSS y otro para el JSON).
   **Carga o transición:** en el editor de pantallas, pestaña «Avanzado (Timeline)» → el mismo bloque «Viper Motion · CSS y Anime.js».
3. Si es válido, aparece en la vista previa. Si no, ves la lista de errores con la ruta exacta, como `timeline[2].duration`, y la composición anterior no se toca.
4. Pulsa **Studio avanzado** para seguir editando visualmente: mover capas, la biblioteca de efectos, el timeline, Repetir o el código por capa.
5. Para terminar, «Guardar y aplicar» en carga y transición, o «Guardar» en el Studio de muerte.

## 7. Ejemplo completo y válido (carga)

Validado con el contrato real (`validateMotionComposition`, contexto `loading`): 0 errores.

```json
{
  "schemaVersion": 2,
  "name": "Pulso de carga",
  "compatibleTypes": ["loading"],
  "durationMs": 6000,
  "params": {
    "accent": { "type": "color", "label": "Acento", "value": "#00d2ff" }
  },
  "layers": [
    { "id": "anillo", "type": "vector", "x": 50, "y": 45, "width": 30, "height": 52, "viewBox": [0, 0, 100, 100],
      "shapes": [
        { "id": "aro", "kind": "circle", "cx": 50, "cy": 50, "r": 46, "fill": "none", "stroke": "var(--vm-accent)", "strokeWidth": 1.5, "dash": [60, 14], "strokeLinecap": "round" },
        { "id": "nucleo", "kind": "circle", "cx": 50, "cy": 50, "r": 12, "fill": "var(--vm-accent)" }
      ] },
    { "id": "punto", "type": "vector", "x": 50, "y": 45, "width": 1.4, "height": 2.5, "viewBox": [0, 0, 100, 100], "group": "chispas",
      "shapes": [ { "id": "p", "kind": "circle", "cx": 50, "cy": 50, "r": 45, "fill": "#ffffff" } ] },
    { "id": "punto-2", "type": "vector", "x": 62, "y": 45, "width": 1.4, "height": 2.5, "viewBox": [0, 0, 100, 100], "group": "chispas",
      "shapes": [ { "id": "p", "kind": "circle", "cx": 50, "cy": 50, "r": 45, "fill": "#ffffff" } ] },
    { "id": "porcentaje", "type": "text", "content": "{percent}%", "x": 50, "y": 45, "width": 14, "height": 8 },
    { "id": "titulo", "type": "title", "content": "{map_name}", "x": 50, "y": 86, "width": 70, "height": 10, "split": { "by": "chars" },
      "editable": { "label": "Título" } }
  ],
  "timeline": [
    { "name": "Dibujar aro", "target": "anillo", "shapes": ["aro"], "phase": "enter", "at": 0, "duration": 1000, "properties": { "draw": ["0 0", "0 1"] }, "ease": "inOutSine" },
    { "name": "Giro", "target": "anillo", "phase": "ambient", "at": 0, "duration": 6000, "properties": { "rotate": [0, 360] }, "ease": "linear" },
    { "name": "Chispas en cadena", "group": "chispas", "phase": "enter", "at": 200, "duration": 500, "properties": { "opacity": [0, 1], "scale": [0.4, 1] }, "ease": "outCubic", "stagger": { "each": 70, "from": "center", "pattern": "wave" } },
    { "name": "Título", "effect": "cascada", "target": "titulo", "segments": "chars", "phase": "enter", "at": 300, "duration": 700, "options": { "height": 120, "each": 45 } },
    { "name": "Latido", "target": "anillo", "shapes": ["nucleo"], "phase": "ambient", "at": 0, "duration": 1100, "alternate": true, "properties": { "scale": [0.85, 1.1] }, "ease": "inOutSine" }
  ],
  "css": "[data-element-id=\"porcentaje\"] { letter-spacing: 2px; }"
}
```

## Apéndice generado desde el contrato

_Este apéndice se generó leyendo `server/shared/viperMotionContract.ts`; si hay diferencias, manda el contrato._

### Contextos y variables

- `death`: `{killer_name}`, `{killer_weapon}`, `{cause}`, `{details}`, `{remaining_lives}`, `{countdown}`, `{title}`, `{message}`, `{accentColor}`, `{damage_dealt}`, `{damage_taken}`, `{distance}`, `{placement}`, `{time_alive}`, `{role}`, `{game_mode}`, `{score}`, `{victim_name}`, `{killer_clan}`, `{headshot}`, `{kill_count}`, `{match_time}`, `{xp_gained}`
- `loading`: `{map_name}`, `{mode}`, `{percent}`, `{stage}`, `{progress_label}`
- `transition`: `{map_name}`, `{from_map}`, `{to_map}`, `{mode}`

Capas solo de muerte: `respawn_countdown`, `remaining_lives`, `killer_info`, `killfeed`, `stats`, `action_button`. Acciones de botón (solo muerte): `respawn`, `spectate`, `restart`, `lobby`.

### Tipos de capa

`title`, `subtitle`, `panel`, `divider`, `image`, `respawn_countdown`, `remaining_lives`, `killer_info`, `stats`, `action_button`, `text`, `shape`, `badge`, `container`, `progress_bar`, `killfeed`, `effect_overlay`, `vector`, `spatial`

Capas de texto (admiten `split` y `segments`): `title`, `subtitle`, `text`, `badge`.

### Propiedades animables

| Propiedad | Se aplica a | Valores |
|---|---|---|
| `opacity` | layer, segment, shape | opacidad 0–1 |
| `translateX` | layer, segment, shape | px (±1000), % (±200), cqw/cqh (±200) |
| `translateY` | layer, segment, shape | px (±1000), % (±200), cqw/cqh (±200) |
| `translateZ` | layer, segment | px (±1000) |
| `scale` | layer, segment, shape | 0–5 |
| `scaleX` | layer, segment, shape | −5–5 |
| `scaleY` | layer, segment, shape | −5–5 |
| `rotate` | layer, segment, shape | grados (±720) |
| `rotateX` | layer, segment | grados (±720) |
| `rotateY` | layer, segment | grados (±720) |
| `rotateZ` | layer, segment | grados (±720) |
| `skewX` | layer, segment, shape | grados (±80) |
| `skewY` | layer, segment, shape | grados (±80) |
| `color` | layer, segment | color |
| `backgroundColor` | layer, segment | color |
| `borderColor` | layer, segment | color |
| `letterSpacing` | layer, segment | px (−20–100) |
| `blur` | layer, segment | px (0–16) |
| `brightness` | layer, segment | 0–2.5 |
| `clipPath` | layer, segment | inset(), circle(), ellipse() o polygon() en % |
| `scramble` | segment | 1 (descifrando) → 0 (texto real) |
| `fill` | shape | color |
| `stroke` | shape | color |
| `strokeWidth` | shape | 0–50 |
| `strokeDashoffset` | shape | ±10000 |
| `draw` | shape | "inicio fin" entre 0 y 1, p. ej. "0 1" |
| `morph` | shape | { "to": "idDeFigura" } |
| `motionPath` | shape | { "shape": "idDeTrazado" } |

### Efectos con nombre (`"effect"`)

| Efecto | Nombre visible | Sobre | Fases | Opciones (valor por defecto) |
|---|---|---|---|---|
| `revelar` | Revelar | layer, segment | enter | `direction`="up", `distance`=40, `each`=30, `from`="first" |
| `reconstruir` | Reconstruir | segment, layer, shape | enter | `scatter`=220, `spin`=180, `each`=18, `seed`=7 |
| `fragmentar` | Fragmentar | segment, layer, shape | exit, enter | `scatter`=320, `spin`=240, `each`=12, `seed`=3 |
| `ola` | Ola | segment, layer, shape | ambient | `amplitude`=10, `each`=60 |
| `flotar` | Flotar | layer, segment, shape | ambient | `amplitude`=8, `tilt`=2 |
| `barrido` | Barrido | layer, segment | enter, exit | `direction`="right", `each`=0 |
| `dibujar` | Dibujar | shape | enter, exit | `each`=80, `reverse`=false |
| `cascada` | Cascada | segment, layer, shape | enter | `height`=120, `each`=45 |
| `orbitar` | Orbitar | layer, shape, segment | ambient | `turns`=1, `direction`="cw" |
| `pulso` | Pulso | layer, shape, segment | ambient | `amount`=0.06 |
| `descifrar` | Descifrar | segment | enter | `each`=25 |
| `transformar` | Transformar | shape | enter, ambient, exit | `to`="" |

### Curvas (`"ease"`)

`linear`, `inQuad`, `outQuad`, `inOutQuad`, `outInQuad`, `inCubic`, `outCubic`, `inOutCubic`, `outInCubic`, `inQuart`, `outQuart`, `inOutQuart`, `outInQuart`, `inQuint`, `outQuint`, `inOutQuint`, `outInQuint`, `inSine`, `outSine`, `inOutSine`, `outInSine`, `inExpo`, `outExpo`, `inOutExpo`, `outInExpo`, `inCirc`, `outCirc`, `inOutCirc`, `outInCirc`, `inBack`, `outBack`, `inOutBack`, `outInBack`, `inElastic`, `outElastic`, `inOutElastic`, `outInElastic`, `inBounce`, `outBounce`, `inOutBounce`, `outInBounce`

También estructuradas: `{ "name": "spring", "bounce": -0.5–0.9, "duration": 100–3000 }`, `{ "name": "cubicBezier", "points": [x1, y1, x2, y2] }`, `{ "name": "steps", "count": 1–60 }`. Para curvas por segmento, usa `segmentEases` según el ejemplo anterior; `null` conserva `ease` de la pista.

### Fuentes (`params` de tipo `font`)

`rajdhani`, `inter`, `mono`, `serif`, `display`, `rounded`

### Fondos

`bg_3d_vignette`, `bg_proc_competitivo`, `bg_voxel_cubes`

### Límites

| Límite | Valor |
|---|---|
| `cssBytes` | 8192 |
| `jsonBytes` | 32768 |
| `layers` | 32 |
| `tracks` | 64 |
| `durationMs` | 30000 |
| `depth` | 10 |
| `listLength` | 256 |
| `stringLength` | 2000 |
| `contentLength` | 500 |
| `propertiesPerTrack` | 8 |
| `keyframes` | 12 |
| `targetsPerTrack` | 200 |
| `animatedTargets` | 1500 |
| `segmentsPerLayer` | 160 |
| `segments` | 400 |
| `variableLength` | 32 |
| `shapesPerLayer` | 48 |
| `shapes` | 96 |
| `spatialInstancesPerLayer` | 64 |
| `spatialInstances` | 256 |
| `pathCommands` | 300 |
| `pathChars` | 2000 |
| `polygonPoints` | 64 |
| `morphTracks` | 8 |
| `motionPathTracks` | 8 |
| `gradientsPerLayer` | 8 |
| `gradientStops` | 8 |
| `patternsPerLayer` | 4 |
| `ambientTracks` | 24 |
| `loops` | 5 |
| `params` | 16 |
| `labels` | 16 |
| `effects` | 24 |
| `blurLayers` | 6 |
| `blurPx` | 16 |
| `cssDeclarations` | 128 |
| `cssKeyframes` | 16 |
| `cssIterations` | 5 |
