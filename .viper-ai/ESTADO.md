# Viper Motion — registro histórico y estado vigente al final · 13 dic 2026

## Rama y límites de trabajo

- Rama `Walter`, sin push y sin modificar `main`.
- Commits existentes en esta rama: `20f0bea` Anime.js 4.5.0; `24062eb` actualización radial; `e554f8e` lock de `fflate`; `e8426ce` coreografía radial y preview espacial.
- Archivos personales del usuario intactos: `src/client/editor/explorer/EditorExplorer.ts`, `src/client/ui/screens/ScreenBasicPanel.ts`, `ScreenCards.ts`, `ScreenPresetEditor.ts`.
- Scripts QA preexistentes intactos: `scripts/e2e/viperMotion.spec.ts`, `scripts/viper-headless-playtest.mjs`, `scripts/viperEngineAudit.test.mjs`.
- Graphify del proyecto: 5,713 nodos / 14,277 relaciones. Ruta central: `DeathScreenEditor` → `MotionTimeline` → `ViperMotion` / `MotionCompositionRenderer`; el runner común también sirve a ScreenExperiencePlayer.

## Versiones y arquitectura

- Anime.js 4.5.0, Three.js 0.182.0. Anime.js usa su adaptador oficial `animejs/adapters/three`.
- Motion v2 conserva datos declarativos JSON, validados en cliente/servidor; no serializa instancias de Three.js ni expone objetos de juego.
- Límites espaciales: box/sphere/torus/cylinder; hasta 64 instancias por capa y 256 en total; transforms y medidas numéricas acotadas; distribuciones ring/helix/line; listas cerradas de material e iluminación.
- Spatial Studio reutiliza el Inspector, timeline común, comando contextual y command palette. Incluye preview WebGL aislado, cámara creativa, seek/play/pause/restart, sliders y precisión numérica; fallback si WebGL no inicia y cleanup al cerrar.
- Ejemplo editable: `examples/viper-motion/spatial-studio-study.json`.
- Studio captura la configuración espacial en Motion v2. El renderer normal de juego/DeathScreen todavía ignora `layer.spatial`: la geometría se ve en el preview aislado, no en reproducción normal.

## QA ejecutado

- `npm test`: 367/367 pasan. Durante la corrida hubo advertencias repetidas de puertos WebSocket de pruebas ocupados; no causaron fallos.
- Playwright `scripts/e2e/geometryLab.spec.ts`: 6/6 pasan en corrida aislada (Geometry Lab, Reactor SVG, coreografía, preview espacial, cambios de parámetros y capturas históricas). El E2E del Studio guarda/recarga en `localStorage` de fixture; no representa persistencia real de servidor.
- E2E de Studio prueba creación 3D, edición de esfera/instancias, preview, restart, guardar/recargar fixture y undo. Capturas y salidas bajo `work/viper-motion-1.1/`; `spatial-studio-editor.png` y `spatial-studio-preview.png` muestran el Studio real con fixture QA.
- Bench Chromium, misma carga: 120 actualizaciones × 48 instancias, radial previo 156.1 ms y cacheado 28.1 ms; resultado de una corrida, no garantía de frame rate universal.
- Three usa un `InstancedMesh` por capa. Tests cubren seek, pause, restart, updates de parámetros y disposal; no hay método reverse en el controlador actual.
- `npm run build` termina correctamente: Vite compila y `tsc` de build pasa; Vite avisa que hay chunks >500 kB e import dinámico inefectivo de ScreenExperiencePlayer. `npm run typecheck` falla con 175 errores preexistentes en CameraController, CharacterController, LogicCameraSystem, `api.ts` y VehicleTronWall. Ningún error está en los archivos Spatial/contract/command añadidos. No se corrigieron módulos ajenos.
- Auditoría npm posterior a actualizaciones puntuales: 3 high, 0 critical/moderate/low tanto completa como `--omit=dev`: Prisma 7.10.1, `@prisma/config` y `effect` 3.20.0. No se bajó Prisma de major ni se aplicaron overrides. El detalle y GHSAs están en `SECURITY_AUDIT_2026-12-12.md`.
- `fflate` 0.8.4 no se declara corregido oficialmente para GHSA-3xf2-c6c2-98qc; no se añadió importación de archivos o descompresión arbitraria. Ver detalle en auditoría.

## Bloqueos / límites abiertos

- Sin sesión de navegador autenticada ni mapa de prueba autorizado disponible. PostgreSQL/MinIO y guardado/recarga de un mapa real no se probaron; no se tocaron mapas personales.
- Import/export por UI con composición espacial no se verificó.
- Motion v2 no cuenta con timestamps de keyframe ni Auto-Key; el control se deshabilita explícitamente. Graph Editor actual permite editar ease Bézier de pista v2, con historial, pero no crea keyframes espaciales.
- No hay gizmo 3D reutilizable ni controles numéricos arrastrables.
- Spatial Motion no se reproduce todavía en la escena normal del juego/DeathScreen; revisar antes de considerar release.
- La cámara espacial es cámara de preview solamente; no modifica cámara, renderer, scene ni controles de juego.

## Avance 1.2 · 12 dic 2026
Commit local e407462 (Walter): objeto espacial independiente, escena compartida en Studio/preview/muerte, contrato/esquema/documentación. Tres E2E del renderer/editor/DeathScreen pasan. No se ha verificado aún persistencia de mapa autenticado ni muerte real del juego; la API local rechazó la contraseña facilitada. No afirmar One Runtime completo ni Auto-Key.
Actualización QA: mapa privado con cuenta temporal local: PostgreSQL conservó 2 capas espaciales y la edición en versión 2. En juego, DeathManager reprodujo 3 muertes consecutivas y respawn; escena espacial: 1 canvas durante muerte, 0 después. HUD/cielo conservados, W/Espacio/ataque recibidos, movimiento 9.792 m, cámara no pausada. Video y métricas en work/viper-motion-1.2/. La cuenta Walter sigue pendiente por rechazo de login API.
Salida visual: commit 6dea58b captura el último fotograma WebGL antes de ocultar la pantalla, y lo conserva en el snapshot de salida sin demorar el respawn. E2E 3/3 y build OK; captura qa-spatial-exit.png. La geometría queda fija durante exit (no anima pistas espaciales de salida). Graphify regenerado: 6814 nodos, 18883 aristas.

## Modelo temporal exacto · 12 dic 2026
- Motion v2 acepta `keyframeTimes` por propiedad, con offsets enteros estrictamente crecientes desde 0 hasta `track.duration`. El validador compartido servidor/cliente, esquema y especificación coinciden. Las pistas antiguas conservan su distribución temporal.
- MotionTimeline/Anime.js aplica esos offsets a DOM/SVG, radial y espacial. Studio Auto-Key v2 crea offsets exactos para translateX/translateY; Dope Sheet los dibuja y permite hacer seek. Graph Editor sigue trabajando con ease de pista; curvas por segmento y Auto-Key para otras propiedades aún pendientes.
- QA: suite 369/369 antes de añadir un test de fragmento; test de fragmento 9/9; E2E combinado temporal+espacial 5/5; build OK. Persistencia autenticada: cuenta QA local y mapa privado `cmxl8mn4u0002f8vk2lo7p3qo`, versión 1 [0,350,1600] y versión 2 [0,475,1600] recuperadas de PostgreSQL; lectura anónima 403. MinIO no aplica porque la composición no usa assets. Evidencia local `work/viper-motion-1.2/timed-persistence-qa.json` (sin credenciales).
- No se publicaron cambios. Proyecto disponible con API en 8085 y Vite en 4178. Prisma Client generado; `prisma migrate status` informa que la base no está gestionada por Prisma Migrate (situación existente); no se ejecutó migración destructiva.

## Creative Direction / rigidez de muerte · 12 dic 2026
- Usuario observó que la animación de muerte se detenía y saltaba como si se forzara a finalizar. Revisión del video QA anterior confirmó composición técnica rígida y salida espacial congelada en PNG. La salida ahora traslada la escena WebGL viva al snapshot; pistas espaciales `exit` se reproducen y se liberan al terminar. Si `enter` se interrumpe, conserva pose y desvanece sin saltar al primer valor de `exit`.
- Un recorrido con clic real detectó bloqueo del puntero aún activo en muertes consecutivas. `DeathManager.presentDeath` libera Pointer Lock antes de mostrar acciones. Las capas informativas no interceptan clics; el snapshot de salida es completamente no interactivo.
- QA: 3 muertes reales de DeathManager y 3 clics físicos de Reaparecer en mapa QA privado `cmxl9urm90013f8vkek2hzuoo`. Personaje vivo, HUD visible, cielo idéntico, movimiento 8.044 m, entradas de salto/ataque restauradas, cámara sin pausa. Canvas espacial eliminado tras cada salida. Suite 370/370 antes de añadir test de Pointer Lock; test DeathManager 75/75; E2E espacial 3/3; build OK. Video y JSON `work/viper-motion-1.2/videos/qa-three-visible-respawns-spatial-exit.webm`, `qa-visible-click-results.json`. En Brave headless WebGL software: 48/43/50 FPS antes/durante/después en una muestra corta; no prueba GPU física ni ausencia de fuga de memoria GPU.
- La composición `spatial-studio-study` sigue siendo una demostración técnica, no una plantilla cinematográfica final. Persisten solapamientos visuales con información funcional. Armas reales y muerte por gameplay no verificadas en este mapa vacío. Sin push.
- Limpieza QA: se verificaron y eliminaron solo 8 mapas privados fallidos `Codex Game QA` y sus 8 cuentas desechables sin otros mapas; se conservó el mapa de evidencia exitoso.
- Graphify actualizado tras la corrección: 6,860 nodos / 18,960 relaciones. Build final y E2E temporal+espacial 5/5 pasan.

## Professional Motion Authoring · avance 13 dic 2026

- Se revisó Graphify y el código posterior a `ed74401`. La ruta de edición continúa en `DeathScreenEditor` → `MotionTimeline` → `ViperMotion`/`MotionCompositionRenderer`; no se creó un timeline ni un renderer paralelo.
- `updateCanvas` conserva la escena y el mismo canvas WebGL al seleccionar otra capa si no cambia la configuración espacial. Al editar configuración espacial todavía reconstruye la escena: falta medir y resolver cambios continuos de radio, material y parámetros.
- El Dope Sheet muestra keyframes de cada propiedad con tiempo relativo a la pista y tiempo global en tooltip. Permite seleccionarlos y arrastrar los interiores. El Inspector permite editar valor y tiempo exacto, insertar en el cursor y eliminar el seleccionado. Auto-Key desde el Inspector inserta o actualiza la propiedad editada en el cursor para pistas compatibles. Todas las mutaciones pasan por `applyMotionEdit`, validación compartida e historial. Los tiempos antiguos uniformes se muestran sin migración de lectura.
- QA en Brave headless: E2E temporal 2/2, incluido clic en marcador, cambio a 475 ms, guardado/recarga de fixture, arrastre y deshacer. E2E espacial 3/3, incluida conservación del nodo canvas al seleccionar. `npm test` 371/371 y build con `vite build && tsc` correctos. Captura `work/viper-motion-1.2/timed-authoring-studio.png`. El guardado/recarga de esta nueva edición fue en fixture `localStorage`, no en mapa autenticado. No se repitió muerte real tras estos cambios de editor.
- La iteración solicitada no está cerrada: faltan edición múltiple, duplicación, navegación, curvas por segmento, Auto-Key en todos los controles, cámara creativa, iluminación global, consolidación espacial y composición cinematográfica. El Graph Editor sigue con ease por pista. Sin push ni cambios en `main`.

## Professional Creative Engine · punto de control 13 dic 2026

- Rama `Walter`, después de `4ff4213`: `8909c84` incorpora selección múltiple con Shift para keyframes de una propiedad, arrastre atómico, duplicación y navegación desde Inspector, inserción desde timeline. `d425f87` prueba colisiones y alineación tiempo/valor. `67db471` contiene curvas por segmento y edición espacial incremental. Los arrastres sobreviven a la reconstrucción visual del timeline durante la interacción.
- Motion v2 incorpora `segmentEases` opcional por propiedad con una curva por intervalo; `null` hereda `ease` de la pista. Validador compartido y esquema conservan compatibilidad. Se rechaza overshoot en propiedades acotadas y se permite en posiciones/rotaciones autorizadas. MotionTimeline delega curvas de tweens a Anime.js 4.5.0, incluidas pistas radiales y espaciales. Graph Editor edita el segmento anterior al keyframe seleccionado; el editor de código conserva las curvas.
- La escena espacial del lienzo actualiza radio, material, geometría, transformaciones y luces sin recrear el renderer si capas, cantidad y distribución permanecen iguales. Cambios estructurales aún reconstruyen la escena. Inspector actualiza canvas en tiempo real y al guardar. No se midieron FPS/GPU de hardware.
- QA: `npm test` 374/374, Playwright temporal+espacial 6/6 en Brave headless, build Vite+tsc correcto. Pruebas incluyen valores reales de opacidad a 250/500/750 ms con curvas distintas, edición gráfica y recarga en fixture, arrastre múltiple/deshacer, cambio visible de radio/material y misma identidad del canvas. Capturas: `work/viper-motion-1.2/segment-graph-editor.png` y `spatial-incremental-editor.png`.
- Graphify regenerado tras los cambios estructurales: 6,884 nodos, 18,543 relaciones y 242 comunidades. Frontend 4178 y API 8085 activos al cerrar el punto de control.
- Persistencia nueva en mapa autenticado, muerte por gameplay natural, cámara creativa, iluminación de composición, Auto-Key completo, Value Graph y resultados cinematográficos siguen pendientes. No se hizo push ni se tocó `main` o `swing`.

## EDD · primer ciclo UX · 13 dic 2026

- Recorrido visible en mapa autenticado `viper-motion-eclipse-demo`: la personalización rápida a 510 px tenía preview casi ilegible. El layout adaptable ahora muestra preview horizontal y controles desplazables. Detalle comparativo en `EXPERIENCIA_USUARIO.md`.
- Texto, acento y velocidad se modificaron mediante controles visibles, se guardaron en Plataforma como v4 y permanecieron tras recargar. `npm test` 374/374 y `npm run build` correctos. Faltan los otros recorridos EDD y prueba humana.

## Grand Creative Evolution · punto de recuperación

- Retomada en `Walter` desde `e18738a`. Graphify confirmó los nodos centrales DeathScreenEditor y MotionTimeline; frontend 4178 y API 8085 siguen activos.
- Ciclo de galería: 24 tarjetas; al enfocar/hover se reproduce una vista animada, al seleccionar se aplica. Se aclaró ese comportamiento en el subtítulo y las etiquetas accesibles. La prueba visible confirmó el preview y que cerrar sin seleccionar deja `Eclipse — Pulso Cero` activa.
- `npm run build` correcto; `npm test` 374/374. Persisten avisos de puertos de WebSocket de prueba ocupados y warnings de chunks Vite grandes. No hay cambio de runtime ni en el mapa QA.
- Iteración general incompleta. Pendientes: previsualización amplia, completar recorrido profesional y desafío creativo, segunda composición, muerte real, persistencia/import-export en servidor, verificación rendimiento/seguridad integral y pruebas humanas.
