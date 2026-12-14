# Grand Creative Evolution · tablero de cierre

Rama de trabajo: `Walter`. Sin publicación remota. Este tablero distingue código terminado de pruebas realizadas en el juego.

Actualizado 14 dic 2026. Graphify reconstruido sobre el checkout actual: 6,963 nodos, 18,713 relaciones, 240 comunidades. La cámara creativa ya es persistente y animable; ver mapa QA `cmxnfrd5n00022gvk1dshpxba`. ZIP de este corte: `VIPER_MOTION_GRAND_CREATIVE_2026-12-14.zip`.

### Protección de encuadre · verificación adicional

La interpolación puede hacer coincidir cámara y objetivo aunque los dos extremos sean válidos. `SpatialCompositionScene` conserva la última dirección válida y aplica una distancia de 0.1 unidades en el frame degenerado. E2E Edge 1/1 recorre seek al inicio, cruce exacto y final; build Vite+tsc correcto. Esto estabiliza el renderer, sin cambiar la cámara del juego. Graphify se actualizará tras este ajuste.

| Entrega | Estado | Evidencia / siguiente condición de cierre |
|---|---|---|
| A · sistema temporal | En curso | Copia/pegado de valor y curva entre propiedades, Value Graph seleccionable y cambio proporcional de duración implementados. En mapa autenticado `cmxmrywgg001resvku5a8mnig`, tiempos `[0,534,1800]`, valores `[0,0.8,0.7]`, curvas, 2 pistas, fases, referencias y duraciones permanecieron idénticos tras guardar y recargar. Muerte, CTA y respawn correctos. Falta ampliar Auto-Key en el lienzo, revisión de operaciones temporales entre propiedades y prueba de carga creativa prolongada. |
| B · manipulación espacial | Núcleo funcional verificado | Dos mallas seleccionables mediante clic real; desplazamiento X/Y, rotación Y y escala uniforme desde controles visibles en el lienzo; encuadre proyectado, Inspector, historial y Auto-Key en 800/1000/1200 ms. Cantidad y distribución de instancias actualizan solo la malla afectada; el renderer se conserva y los recursos se liberan. Mapa autenticado `cmxnehakq000cw4vkxqo16kxp`: datos espaciales idénticos tras guardar/recargar, muerte con WebGL y respawn. Pendientes: pivotes y movimientos colectivos, integrados con C. |
| C · cámara, luz y materiales | En curso | Cámara persistente (posición, objetivo y FOV), animada mediante el timeline común y Auto-Key; iluminación global independiente del orden de capas y materiales editables. Mapa autenticado `cmxnfrd5n00022gvk1dshpxba`: pista `scene_camera` y valores estáticos idénticos tras guardar/recargar, muerte WebGL y respawn con HUD/cámara de juego activos. Frames 0/1500 ms confirman cambio de encuadre en runtime. Pendientes: relaciones de pivote/grupo y coreografía creativa D. |
| D · composiciones | Pendiente | Dos composiciones originales, JSON, reproducción y evidencias. |
| E · experiencia y WebMCP | Pendiente | Recorrido de principiante y experto; verificar operaciones de agente. |
| F · runtime y cierre | Pendiente | Muertes consecutivas, respawn, entorno, rendimiento, seguridad, capturas y videos. |

Referencias previas: `ESTADO_GRAN_EVOLUCION_2026-12-13.md`, `qa-studio-persistence-results.json`, `timed-persistence-qa.json`. Ninguna entrega se marca cerrada sin su evidencia de interfaz, persistencia y reproducción.

## Evidencia de la entrega temporal

- `qa-temporal-auth-results.json`: PostgreSQL, edición desde Studio, recarga y muerte en juego; MinIO no intervino porque el mapa no contiene assets.
- `qa-temporal-auth-studio.png` y `qa-temporal-auth-death.png`: capturas del mapa QA.
- `qa-value-graph.png`: gráfico de valores y selección de fotogramas en Studio.
- `tests/e2e/motionTemporalAuthoring.spec.ts`: copia/pegado entre propiedades, colisión sin sobrescritura, undo/redo, Value Graph, retiming y recarga. Edge 1/1.
- `npm run build`: correcto. La revisión de tipos del cliente aún informa errores previos de cámara, personaje y otros módulos; ningún diagnóstico corresponde a los archivos temporales modificados.

## Evidencia espacial

- `qa-spatial-auth-results.json`, `qa-spatial-auth-studio.png`, `qa-spatial-auth-death.png`: guardado autenticado, recarga, muerte y respawn con dos objetos y Auto-Key espacial. MinIO no intervino porque la composición no utilizó assets.
- `qa-spatial-direct-selection.png`: captura del control espacial tras la prueba de interfaz.
- `tests/e2e/spatialCanvasSelection.spec.ts`: selección de ambas mallas, posición, rotación, escala, Inspector, undo/redo, Auto-Key, encuadre, actualización localizada y liberación de recursos. Edge 1/1.
- El primer intento de guardado devolvió 400 por pérdida de metadatos espaciales en `syncMotionLayersFromElements`. Tras la corrección, el mismo recorrido pasó. Los mapas QA fallidos se conservaron.

## Evidencia de dirección cinematográfica

- `qa-cinematic-auth-results.json`, `qa-cinematic-auth-studio.png`, `qa-cinematic-auth-death.png`: iluminación global warm, cámara `[1.5, 3.5, 14]` hacia `[0, 0.5, 0]`, FOV 55, metal 0.8 y opacidad 0.72 conservados tras guardar y recargar; muerte real y respawn sin errores de página. No hubo assets para MinIO.
- La primera repetición devolvió 400 porque el API aún ejecutaba el contrato anterior. Se reinició el servidor con el build actualizado y la prueba completa pasó; el mapa de esa ejecución fallida se conservó.
- `tests/e2e/spatialCanvasSelection.spec.ts`: edición de escena/material, validación compartida y conservación del mismo renderer. Edge 1/1. `scripts/e2e/spatialComposition.spec.ts`: escena híbrida, editor incremental y ciclo de muerte/salida, 3/3.
- `VIPER_MOTION_SPEC.md` y `docs/viper-motion/motion.schema.json` describen el formato de cámara, pista, iluminación y material; iluminación y parámetros de material aún son estáticos.
- `tests/e2e/cinematicCameraPlayback.spec.ts`, `qa-camera-frame-0.png`, `qa-camera-frame-1500.png`: el runtime mueve posición y FOV de la cámara creativa mediante la pista común y libera el canvas al cerrar. Edge 1/1.
- `qa-cinematic-auth-results.json` ahora incluye `cameraPositionX: [1.5, 3]` con tiempos `[0, 1500]` después de guardar y recargar. El servidor actualizado aceptó la misma regla que el cliente.
