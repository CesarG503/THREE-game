# Viper Motion 1.1 — estado de trabajo

- Rama de trabajo: `Walter` (HEAD inicial de esta iteración: `5731c68`); sin push.
- Punto de recuperación local: `backup/viper-motion-1.1-start-20261212`.
- Respaldo de cambios locales previos: `work/viper-motion-1.1/preexisting-user-work.patch` (solo tracked diff).
- Graphify reconstruido: 5,713 nodos / 14,277 relaciones. Relaciones dominantes: `DeathScreenEditor` → `MotionTimeline` → `ViperMotion` / `MotionCompositionRenderer`; el mismo runner sirve DeathScreen y ScreenExperiencePlayer.
- Anime.js instalado: 4.3.6. Runtime de Viper Motion usa SVG/DOM y Anime.js 4 directo; no usa adaptador Three.
- Estado de pruebas 1.0 de esta sesión: 5 auditorías aisladas pasan y el E2E del flujo Motion Quick Editor pasa. La suite completa reportó 328/330 por imports TS directos en Node 20; editor E2E tiene bloqueos de fixture/Chromium descritos en el cierre QA.
- No se ha actualizado Anime.js ni se ha modificado `main`.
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
