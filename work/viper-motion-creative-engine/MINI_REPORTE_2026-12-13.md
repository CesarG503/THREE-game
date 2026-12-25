# VIPER IO · mini reporte de Professional Creative Engine

Rama: `Walter`. Trabajo local; sin push, sin cambios en `main` ni en el mapa personal `swing`.

Commits: `8909c84` (autoría temporal), `d425f87` (operaciones atómicas), `67db471` (curvas por segmento y edición espacial incremental), `9decbfe` (presets de curvas con deshacer independiente).

## Funciona y está probado

- En el Dope Sheet: selección individual y Shift para varios fotogramas de una propiedad, arrastre conjunto atómico, duplicación, navegación, edición exacta, inserción desde timeline, deshacer y recarga del fixture de Studio.
- `segmentEases` da una curva distinta a cada intervalo de una propiedad Motion v2. El Graph Editor edita el intervalo anterior al fotograma seleccionado. Anime.js aplica las curvas en el runtime; `null` conserva la curva de pista. Cliente, servidor y esquema comparten límites.
- El canvas espacial permanece al cambiar radio y material desde el Inspector. La escena actualiza transformaciones y geometría con los recursos existentes si la estructura de instancias no cambia.
- Compilación `npm run build` correcta. Suite `npm test`: **374/374**. Playwright temporal+espacial: **6/6** en Brave headless. La prueba temporal mide opacidad a 250/500/750 ms con dos curvas; la espacial comprueba identidad del mismo canvas tras cambios visibles.
- Frontend: http://127.0.0.1:4178/; API: http://127.0.0.1:8085/api/health. Prisma Client generado. PostgreSQL y MinIO activos.
- La API se reinició después del build para cargar el contrato nuevo; `/api/health` y el frontend respondieron HTTP 200.
- Graphify actualizado: 6,884 nodos, 18,543 relaciones, 242 comunidades.

Capturas: `../viper-motion-1.2/segment-graph-editor.png`, `../viper-motion-1.2/spatial-incremental-editor.png`.

## Falta comprobar o implementar

- Auto-Key en todos los controles, Value Graph, edición multikey entre propiedades, copia/pega, snapping y zoom temporal.
- Cámara creativa persistente, iluminación global independiente del orden de capas, manipulación 3D directa y composición cinematográfica final.
- Cambio de cantidad/distribución espacial sin reconstrucción; métricas comparables de FPS, frame time, memoria y contextos en GPU real.
- Guardado de `segmentEases` en un mapa autenticado, importación/exportación por controles visibles y muerte natural por gameplay con arma real. La recarga de esta iteración fue en fixture `localStorage`; la prueba de muerte invoca `DeathScreen`, no una muerte natural del juego.
- Verificación artística de la composición en partida real. Las capturas actuales prueban controles y runtime técnico, no calidad cinematográfica final.

El detalle vigente y el relevo están en `.viper-ai/ESTADO.md` y `.viper-ai/TAREAS.md`.
