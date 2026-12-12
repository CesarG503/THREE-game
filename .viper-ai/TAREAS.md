# Viper Motion 1.1 — relevo

## Hecho en esta iteración

- [x] Confirmar Anime.js 4.5.0, Three.js 0.182.0 y adaptador Three oficial.
- [x] Integrar Spatial Motion declarativo en el contrato v2 y JSON Schema; límites en cliente/servidor.
- [x] Crear controles de geometría en el Inspector existente y apertura contextual/command palette.
- [x] Preview Three.js con cámara aislada, transporte MotionTimeline, materiales/luces/listas cerradas y cleanup.
- [x] Agregar caso editable `examples/viper-motion/spatial-studio-study.json` y capturas E2E.
- [x] Corregir pérdida del campo `spatial` al sincronizar las capas desde Studio; E2E cubre la regresión y recarga de fixture.
- [x] `npm test`: 367/367. Playwright Geometry Lab: 6/6. Typecheck: 175 errores previos en módulos ajenos.
- [x] Auditoría de dependencias comparada con baseline y revisión específica de `fflate`; quedan 3 high Prisma.
- [x] Preservar archivos personales del usuario y QA scripts preexistentes; no push/no main.

## Próximos pasos prioritarios

1. Integrar `layer.spatial` en renderer normal de DeathScreen/juego con fallback WebGL y resource ownership compartido.
2. Diseñar Auto-Key v2/keyframe model sin duplicar timeline; completar selección, scrub, key creation, Graph Editor, undo y save.
3. Verificar import/export JSON espacial desde controles visibles.
4. Ejecutar creación/guardado/cierre/reload/edición en mapa de prueba autorizado con sesión de usuario y demostrar respuesta real de API/DB; no tocar mapas personales.
5. Volver a auditar Prisma cuando exista actualización compatible de Prisma 7 que quite `effect` advisories; mantener los tres high identificados mientras tanto.
6. Evaluar gizmos y reverse solo después de cerrar runtime, persistencia y Auto-Key.
