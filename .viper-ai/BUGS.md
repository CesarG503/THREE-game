# Viper Motion 1.1 — riesgos abiertos

- No existe `.viper-ai/` previo ni logs de sesión previos en este checkout; se inicia este registro.
- Sin golden visual/temporal histórica, la migración Anime.js no puede declararse compatible.
- El modelo Motion v2 contiene capas/pistas y helper de repetición, pero no un generador procedural paramétrico enlazado a una pieza maestra.
- No hay runtime Viper Motion Three.js; el player construye DOM/SVG. Spatial Motion debe esperar a que radial y el Reactor prueben una necesidad que SVG no cubra.
- La instalación actual 4.3.6 no incluye la API de adaptador Three incorporada a partir de Anime.js 4.5.
- Pendiente: `stagger` de MotionTimeline distribuye retrasos de objetivos/capas, pero una pista dirigida a una capa radial no distribuye keyframes diferentes entre instancias `<use>`.
- Pendiente: probar los controles visibles de import/export y Auto-Key/Graph Editor para propiedades radiales. Guardar, recargar y deshacer una edición en Studio ya pasan en Playwright.
- `npm run typecheck` sigue fallando por errores existentes en CameraController, CharacterController, LogicCameraSystem, `api.ts` y VehicleTronWall; el único error de esta iteración (`orientChk`) se corrigió.
- El harness aislado de Studio genera errores repetidos del WebSocket global ausente (`reading 'send'`); están filtrados en el test de Studio. El test dedicado del renderer de runtime no los produce.
