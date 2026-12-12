# Viper Motion 1.1 — estado de trabajo

## Continuación 12 de diciembre

- Anime.js 4.5.0 fijado en `20f0bea`; compatibilidad peer declarada con Three.js `>=0.150.0` (proyecto `0.182.0`). Se revisó tarball oficial; Anime.js no figura en `npm audit --omit=dev`.
- Cache radial y composición de actualizaciones por cuadro en `24062eb`: estado con `WeakMap` por capa, parseo/consulta inicial, referencias agrupadas por índice; transformaciones por instancia vinculada sin recrear SVG. Se dejó de escribir JSON de diagnóstico en cada frame.
- Coreografía por instancia: propiedades declarativas `radialInstanceRotation`, `radialInstanceScale`, `radialInstanceOffset`, pista única con `stagger` reproducible; Reactor muestra onda. E2E Chromium valida deltas distintos entre instancias.
- `setMotionRadialValues()` quedó cacheado por capa (WeakMap) y las claves se agrupan en una actualización del timeline. Benchmark comparable en Chromium: 120 cuadros × 48 nodos `<use>`, algoritmo previo 155 ms / actual 25.7 ms; transforms finales iguales (~6× en esta corrida, no garantía universal).
- Spatial Motion aislado usa `animejs/adapters/three`, un `InstancedMesh` de 24 partes, materiales/luces/cámara propios y el mismo timeline del preview. Botón contextual en Inspector abre el diálogo experimental; seek/pausa/reinicio/cierre y disposal WebGL pasan en Playwright. No modifica escena de juego ni el JSON de composición; sigue siendo un prototipo, no un editor 3D completo.
- Suite Viper: `scripts/viperMotionAudit.test.mjs` 4/4; Playwright 6/6; `npm test` 365/365 tras cambiar dos pruebas de imports `.ts` directos a Vite SSR.
- Al actualizar a Anime.js 4.5.0, el chequeo cliente mostró una incompatibilidad de tipos en `morphTo`; se adaptó a `[probe]` como arreglo `targets`. El typecheck cliente aún informa 175 errores en la base y en HEAD; no apuntan a los archivos cambiados en esta continuación.
- El prototipo Spatial Motion y la medición radial comparativa están implementados. Faltan Auto-Key/Graph Editor explícitos para estas propiedades, import/export UI y validar almacenamiento real del mapa. No afirmar que existe editor 3D completo.

- Rama de trabajo: `Walter` (HEAD inicial de esta iteración: `5731c68`); sin push.
- Punto de recuperación local: `backup/viper-motion-1.1-start-20261212`.
- Respaldo de cambios locales previos: `work/viper-motion-1.1/preexisting-user-work.patch` (solo tracked diff).
- Graphify reconstruido: 5,713 nodos / 14,277 relaciones. Relaciones dominantes: `DeathScreenEditor` → `MotionTimeline` → `ViperMotion` / `MotionCompositionRenderer`; el mismo runner sirve DeathScreen y ScreenExperiencePlayer.
- Anime.js en el punto inicial: 4.3.6. En esta continuación se fijó 4.5.0 en un commit separado y reversible; el runtime sigue usando SVG/DOM y el prototipo de Spatial Motion usa el adaptador Three aislado.
- Estado de pruebas 1.0 de esta sesión: 5 auditorías aisladas pasan y el E2E del flujo Motion Quick Editor pasa. La suite completa reportó 328/330 por imports TS directos en Node 20; editor E2E tiene bloqueos de fixture/Chromium descritos en el cierre QA.
- `main` no se modificó; no se hizo push.
- Cambios locales previos en `src/client/editor/explorer/EditorExplorer.ts`, `src/client/ui/screens/ScreenBasicPanel.ts`, `ScreenCards.ts`, `ScreenPresetEditor.ts` permanecen fuera de este checkpoint.

## Implementación Geometry Lab / Kinetic Reactor

- `MotionLayer.geometry` añade un generador radial enlazado con límites explícitos. Las figuras maestras viven en `<defs>` y se muestran mediante `<use>`; editar la maestra actualiza todas sus instancias.
- El popover Repetir capa ofrece Geometry Lab: cantidad, radio, ángulos, orientación fija/radial/tangencial, escala progresiva, rotación progresiva y desfase.
- `MotionTimeline` acepta las propiedades de pista `radialRadius`, `radialRotation`, `radialOrientation`, `radialScale` y `radialPhase`. Se interpolan con Anime.js; el update solo cambia los transforms de instancias y no reconstruye figuras.
- `examples/viper-motion/kinetic-reactor.json` demuestra ensamblaje, pulsos ambientales, variación radial y desacople mediante el renderer común.
- Playwright: 4/4 pruebas pasan, incluyendo creación/edición del generador en Studio, timeline Anime.js, guardado + recarga, undo después de recargar, renderer del Reactor, línea base histórica y E2E existente. Capturas/manifiesto en `work/viper-motion-1.1/`. La prueba de Studio filtra únicamente errores de WebSocket del shell aislado (no presente en la página de runtime).
- La ejecución de `npm run typecheck` detectó una referencia `orientChk` de esta iteración, ya corregida; el resto del comando falla con errores previos en CameraController, CharacterController, LogicCameraSystem, api.ts y VehicleTronWall.ts. Repetir el typecheck filtrando archivos propios antes del commit.

## Pendiente

- Verificar exportación/importación desde los controles visibles de Studio; JSON runtime y persistencia guardado/recarga ya se probaron.
- Comprobar Auto-Key y Graph Editor explícitamente sobre propiedades radiales.
- Mejorar lineamientos de stagger por instancia: hoy Anime.js coreografía capas radiales y escala/rotación progresiva, pero las pistas no distribuyen aún keyframes distintos entre cada `<use>`.
- No abrir la ruta Three.js hasta que estas pruebas SVG/DOM documenten una limitación concreta.
