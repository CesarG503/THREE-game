# Viper Motion 1.1 — próximos pasos

1. [x] Verificar Walter local/remoto, crear punto de recuperación y actualizar Graphify.
2. [x] Auditar capacidades Anime.js expuestas y riesgos de actualización.
3. [x] Crear captura y manifiesto visual/temporal de `viper-core`, `digital-collapse` y `tactical-override`.
4. [x] Probar Reactor Cinético con Studio y renderer de runtime SVG.
5. [x] Implementar distribución radial enlazada y presupuesto de instancias.
6. [x] Animar radio, rotación, orientación, escala y fase por `MotionTimeline`/Anime.js.
7. [~] Guardado/recarga, undo, validator y renderer probados; quedan import/export visible y Auto-Key/Graph Editor explícitos.
8. [x] Guardar notas de relevo en `.viper-ai/`. No publicar ni hacer push.

## Continuación Viper Motion 1.1

1. [x] Verificar release/paquete Anime.js 4.5.0, peer deps Three.js y auditoría de Anime.js.
2. [x] Crear respaldo pre migración y commit de dependencia aislado.
3. [x] Corregir tipado `morphTo` para la firma 4.5.0.
4. [x] Reducir búsquedas/JSON/layout por frame en `setMotionRadialValues`; agrupar claves por actualización de timeline.
5. [x] Añadir keyframes por instancia radial compactos con onda `stagger` seedable y mantener el mismo `MotionTimeline`.
6. [x] Verificar contrato, Reactor y flujo E2E tras los cambios.
7. [x] Medir costo antes/después en Chromium con la misma composición (155 ms vs 25.7 ms; transforms iguales).
8. [x] Crear prototipo Spatial Motion aislado con `animejs/adapters/three`; preview real, seek/restart/cierre, materiales, luces, InstancedMesh y disposal probados.
9. [~] Botón contextual abre el prototipo desde el Inspector; quedan import/export, Auto-Key y Graph Editor explícitos para propiedades por instancia.
10. [x] Comparar typecheck/tests de base 82b6e21 y HEAD; tests de HEAD 365/365 y typecheck sigue con 175 errores de base, no originados en los archivos de esta continuación.
