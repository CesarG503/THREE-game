# Viper Motion — tareas vigentes · 13 dic 2026

## Implementado y verificado

- Motion v2, `keyframeTimes` por propiedad, Anime.js 4.5.0, Three.js 0.182.0, adaptador oficial, MotionTimeline y Spatial Motion en Studio y pantalla de muerte.
- Persistencia PostgreSQL de composición temporal y espacial en mapa QA privado, y tres muertes consecutivas con respawn en mapa QA. MinIO no aplicaba a esas composiciones sin assets.
- Salida espacial viva y liberación de Pointer Lock al presentar la pantalla de muerte (commit `ed74401`).
- Selección y arrastre temporal de keyframes interiores, edición numérica de tiempo y valor, inserción y eliminación desde el Inspector, historial y recarga en fixture del Studio. El timeline representa también las pistas de tiempos uniformes antiguas sin migrarlas al leerlas.
- El canvas espacial se conserva al seleccionar capas si la configuración espacial está intacta. Prueba E2E verifica identidad del nodo.

## P0 pendiente

1. Completar duplicación, edición múltiple y navegación entre keyframes con controles visibles.
2. Extender Auto-Key desde Inspector y arrastre de posición al resto de controles del lienzo, geometría radial y espacial, manteniendo una operación compartida y validación atómica.
3. Curvas independientes por propiedad y segmento, con representación temporal y límites de interpolación seguros. El Graph Editor actual sigue editando ease de pista.
4. Medir reconstrucciones WebGL durante cambios de radio, materiales, parámetros y redimensionamiento; actualizar instancias y recursos sin recrear renderer cuando sea viable.
5. Recorrido de usuario de importación/exportación y reproducción de cambios temporales en muerte real.

## P1 / P2 pendiente

- Consolidar responsabilidades entre `SpatialMotionPrototype` y `SpatialCompositionScene` sin alterar el runtime existente.
- Definir cámara creativa persistente separada de edición y gameplay; iluminación de composición que no dependa de la primera capa.
- Integrar selección y manipulación directa de objetos espaciales con historial y Auto-Key.
- Crear y evaluar una composición cinematográfica editable cuando la autoría temporal y espacial esté lista.
- Verificar armas reales y muerte por gameplay en un mapa QA adecuado; el mapa de pruebas anterior solo verificó invocaciones del DeathManager y recuperación tras respawn.

No hay autorización de push ni de cambios en `main`. No sobrescribir mapas personales.
