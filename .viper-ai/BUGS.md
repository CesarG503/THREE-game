# Viper Motion 1.1 — limitaciones y riesgos abiertos

## Alto

- **Spatial runtime incompleto:** el renderer normal `MotionCompositionRenderer` para juego/DeathScreen no consume `MotionLayer.spatial`. La preview 3D del Studio funciona, pero juego/DeathScreen no reproducen todavía esa geometría. Repro: abrir `examples/viper-motion/spatial-studio-study.json` en el preview y comparar con reproducción normal.
- **Persistencia real no verificada:** no hay sesión autenticada ni mapa de pruebas autorizado; no se probó respuesta del servidor ni recarga desde PostgreSQL/MinIO. Las pruebas Playwright usan fixture `localStorage` y no prueban persistencia del servidor.
- **Tres alertas high en el audit npm:** `prisma`, `@prisma/config` y `effect` 3.20.0. Persisten con Prisma 7.10.1; npm propone Prisma 6.12.0 como downgrade. No se aplicó downgrade ni override. Rutas y mitigaciones en `SECURITY_AUDIT_2026-12-12.md`.

## Medio

- **Auto-Key para Motion v2 ausente:** el modelo de pistas v2 no guarda tiempos de keyframe. El botón está deshabilitado para v2; Graph Editor solo escribe la curva ease Bézier de la pista seleccionada.
- **Import/export UI sin verificación:** el contrato/schema aceptan Spatial Motion, pero no se hizo roundtrip desde los controles visibles del Studio.
- **Reverse no expuesto:** preview común permite seek, pause, restart y reproducción; el controlador actual no expone reverse.
- **Playwright usa persistencia simulada:** el caso E2E verifica UI, edición, reload y undo contra un fixture local, no backend ni mapas reales.

## Bajo

- **Sin gizmo 3D:** transformación usa sliders y campos numéricos con preview inmediata y reset; la precisión manual funciona, falta manipulación directa.
- **Sin captura GPU real:** se verifican disposal de renderer, malla/material/geometry y `ResizeObserver` con harness WebGL/renderer; no se observó telemetría de memoria GPU de un navegador usuario.
- `fflate` 0.8.4 no tiene versión corregida confirmada en el advisory. No hay import de ZIP/modelos arbitrarios ni descompresión de bytes de usuario en esta iteración; mantener ese flujo deshabilitado hasta imponer límites medidos.

## Actualización de Creative Direction · 12 dic 2026
- Corregida salida espacial estática y liberación de Pointer Lock al morir. Ver evidencia de 3 clics reales en `work/viper-motion-1.2/qa-visible-click-results.json`.
- Pendiente: composición cinematográfica con jerarquía protegida, validación GPU de hardware, muerte causada por gameplay y ataque con arma real. La reproducción capturada a 25 FPS y la medición por WebGL software no permiten afirmar suavidad en el equipo del usuario.

## Vigente tras Professional Creative Engine · 13 dic 2026

- Las secciones 1.1 anteriores sobre Spatial runtime, persistencia real y Auto-Key ausentes son históricas: Spatial ya se reproduce en muerte, PostgreSQL ya se verificó en un mapa QA, y Auto-Key de traslación/Inspector existe.
- Quedan sin verificación la persistencia de `segmentEases` en un mapa autenticado, muerte por gameplay natural, armas reales y medición GPU de hardware. La recarga de curvas de esta iteración usa fixture `localStorage`.
- El cambio de cantidad/distribución espacial reconstruye el renderer; radio, material, dimensiones y transformaciones ya se actualizan en la escena existente. Falta medir recursos y FPS en ediciones prolongadas.
- El Graph Editor representa easing del segmento seleccionado; todavía no ofrece Value Graph de valores reales ni selección multi propiedad. Auto-Key no abarca todos los controles.

## EDD · 13 dic 2026

- Corregida la compresión del preview del editor rápido a 510 px. Pendiente evaluar la galería extensa y la separación entre «Guardar y aplicar» y «Guardar en Plataforma» con creadores humanos.
- La galería muestra 24 plantillas de forma lineal. Las tarjetas previsualizan con hover/foco y aplican al seleccionar; antes no se explicaba el gesto en el encabezado. Ahora está aclarado, pero sigue faltando preview amplio/selección segura y mejor descubrimiento progresivo.
