# Viper Motion — tareas vigentes · 13 dic 2026

## Implementado y verificado

- Motion v2, `keyframeTimes` por propiedad, Anime.js 4.5.0, Three.js 0.182.0, adaptador oficial, MotionTimeline y Spatial Motion en Studio y pantalla de muerte.
- Persistencia PostgreSQL de composición temporal y espacial en mapa QA privado, y tres muertes consecutivas con respawn en mapa QA. MinIO no aplicaba a esas composiciones sin assets.
- Salida espacial viva y liberación de Pointer Lock al presentar la pantalla de muerte (commit `ed74401`).
- Selección y arrastre temporal de keyframes interiores, edición numérica de tiempo y valor, inserción y eliminación desde el Inspector, historial y recarga en fixture del Studio. El timeline representa también las pistas de tiempos uniformes antiguas sin migrarlas al leerlas.
- El canvas espacial se conserva al seleccionar capas si la configuración espacial está intacta. Prueba E2E verifica identidad del nodo.

## P0 pendiente

1. Extender la selección múltiple más allá de una propiedad: copiar/pegar, área, snapping, zoom temporal y cambios exactos de grupo con semántica clara.
2. Extender Auto-Key desde Inspector y arrastre de posición al resto de controles del lienzo, geometría radial y espacial, manteniendo una operación compartida y validación atómica.
3. Completar Value Graph con valores reales, ajuste numérico por segmento y presets de interpolación discretos. Curvas por segmento ya funcionan en Graph Editor y runtime.
4. Medir FPS, frame time y recursos WebGL en cambios continuos; actualizar cantidad/distribución sin recrear renderer cuando sea seguro. Radio y material ya conservan canvas.
5. Recorrido de usuario de importación/exportación y reproducción de curvas nuevas en una muerte por gameplay real y mapa autenticado.

## P1 / P2 pendiente

- Consolidar responsabilidades entre `SpatialMotionPrototype` y `SpatialCompositionScene` sin alterar el runtime existente.
- Definir cámara creativa persistente separada de edición y gameplay; iluminación de composición que no dependa de la primera capa.
- Integrar selección y manipulación directa de objetos espaciales con historial y Auto-Key.
- Crear y evaluar una composición cinematográfica editable cuando la autoría temporal y espacial esté lista.
- Verificar armas reales y muerte por gameplay en un mapa QA adecuado; el mapa de pruebas anterior solo verificó invocaciones del DeathManager y recuperación tras respawn.

No hay autorización de push ni de cambios en `main`. No sobrescribir mapas personales.

## EDD · siguiente ciclo

- Medir Golden Paths A, C y D en condiciones equivalentes y completar «Reconstrucción» desde los controles visibles; contrastar con una segunda composición.
- Verificar `segmentEases` en guardado autenticado, muerte por gameplay, respawn y rendimiento antes de declarar cerrada la iteración.
- Crear una inspección amplia de plantillas que preserve la composición hasta que el creador aplique explícitamente; estudiar autoría profesional y crear dos composiciones diferentes usando la UI.
