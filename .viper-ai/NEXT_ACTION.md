# Siguiente acción · Grand Creative Evolution

- **Rama:** `Walter`; no push. No modificar `main` ni `swing`.
- **Último commit:** `e2b959d` en `Walter` (materiales espaciales animables).
- **Entregado:** jerarquías/pivotes locales con validación acotada; gizmo XY convertido correctamente a espacio local bajo padres rotados/escalados; Auto-Key de posición, rotación y radio desde el Inspector; pistas de color, metalness, roughness, emisión y opacidad en Three.js. Especificación/schema compatibles actualizados.
- **Verificación:** contrato 20/20; E2E Studio espacial 1/1; E2E escena/material 1/1; `vite build` correcto. El E2E de material compara fotogramas y comprueba liberación de recursos. `npm run typecheck` aún informa errores en CameraController, CharacterController, LogicCameraSystem, api.ts y VehicleTronWall, fuera de los archivos modificados aquí.
- **Graphify:** 6,973 nodos, 18,726 relaciones, 254 comunidades. Código reextraído; para nombrar comunidades se necesita una clave Gemini que no está configurada.
- **Siguiente acción inmediata:** terminar Auto-Key en controles compatibles de material y comprobar color por tiempo; después animar iluminación global acotada dentro de Spatial Motion.
- **Después:** coreografía colectiva/individual; «Reconstrucción» y segunda composición; presets/personalización; EDD; WebMCP; persistencia; import/export; runtime de muerte/carga/transición; seguridad, rendimiento y consolidación. Usar `.viper-ai/TAREAS.md` para omitir lo verificado.
- **Preservación:** rama local `Walter`; sin push ni cambios en `main`/`swing`. Mantener mapas QA, borradores y evidencias existentes.
- **Preservación:** no limpiar ni sobrescribir los mapas QA, borradores, archivos de evidencia ni otros cambios ajenos. Mantener los límites del validador.
