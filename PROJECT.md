# Project: Consolidación Integral de Death Studio sobre THREE-game

## Architecture

El sistema Death Studio se compone de:
1. **Infraestructura de Servicios**:
   - PostgreSQL (puerto host 5433 -> 5432 interno) con base `threejs_game`.
   - Redis (puerto host 6379) para sesiones y pub/sub de juego.
   - MinIO (puertos host 9000/9001) para almacenamiento S3 de assets (`threejs-game-assets`).
   - Servidor Node backend (`src/server/`) en puerto 8085.
   - Cliente Vite frontend (`src/client/`) en puerto 5173.
2. **Death Studio Core & Runtime**:
   - `src/client/ui/DeathScreen.ts`: Runtime de la pantalla de muerte, orquestación de renderizado híbrido (mapa activo + cubos volumétricos u overlays), evaluación de condiciones de activación y ciclo de vida.
   - `src/client/ui/deathScreen/DeathCubeEnvironment.ts`: Entorno Three.js instanciado (`InstancedMesh`) con layouts procedurales, sincronización con cámara de juego y liberación de recursos en GPU/CPU.
   - `src/client/core/SceneManager.ts`: Pipeline de renderizado híbrido (`composition: "hybrid"`) y herencia de iluminación (`AmbientLight`, `DirectionalLight`) y sombras del mapa activo.
   - `src/client/managers/DeathManager.ts`: Máquina de estados de muerte, espectador y reaparición (`respawn`).
3. **Death Studio Editor**:
   - `src/client/ui/DeathScreenEditor.ts`: Editor visual de muerte con lienzo 2D/3D, selector de causas, estados y requerimientos, configuración de tipografía, partículas, fondos, animaciones y panel de recompensas.
   - `src/client/ui/deathScreen/DeathScreenTemplates.ts`: Colección de 9 plantillas profesionales prediseñadas.
4. **Sistema de Recompensas y Claims Reales**:
   - `src/client/types/experienceMode.types.ts`: Definición de tipos, función `resolveDeathScreenRewardRows` (estricta filtración de 7 estadísticas reales del juego y claims en runtime, sin recompensas inventadas) y función de migración `migrateDeathScreenConfig`.
   - Persistencia serializada en formato JSON en `GameMapVersion.data`.
5. **Grafo de Conocimiento & Auditoría**:
   - Graphify CLI (`graphifyy 0.8.37`) en `C:\Users\RYZEN 7\AppData\Roaming\uv\tools\graphifyy\Scripts\graphify.exe`.
   - Knowledge base en `graphify-out/` con grafo interactivo (`graph.html`, `graph.json`, `GRAPH_REPORT.md`).

## Feature Inventory

| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Docker Services Health & Connectivity | Verificación y conexión a PostgreSQL (5433), Redis (6379) y MinIO (9000/9001) sin conflictos | M1 | R2, Survey E3 |
| 2 | Application Servers Readiness | Compilación y validación de scripts de arranque de Vite client y Node server | M1 | R2, Survey E3 |
| 3 | Local Diff Preservation | Preservación estricta de los 14 archivos modificados y 2 rutas untracked locales | M2 | R1, Survey E1 |
| 4 | Map Landscape Inheritance Decoupling | Desacoplar la herencia del paisaje del mapa de la presencia forzada de cubos volumétricos | M2 | R3, Survey E1 |
| 5 | Map Lighting Inheritance & Overrides | Extracción dinámica de luces del mapa activo (`AmbientLight`, `DirectionalLight`) con soporte de overrides | M2 | R3, Survey E1, E2 |
| 6 | DeathScreen Lifecycle & Memory Leak Prevention | Desvincular listener de teclado en `hide()`, asegurar `dispose()` total de texturas, geometrías y animaciones | M2 | R3, Survey E1, E2 |
| 7 | Full Activation Conditions in Editor | Exponer controles UI para `states` (`respawn`, `last_life`, `game_over`, `spectator`) y `requireData` en el editor | M3 | R3, Survey E1 |
| 8 | Rewards Panel Canvas Rendering | Dibujar el panel de recompensas configurado en el canvas 2D del editor para previsualización interactiva | M3 | R3, Survey E1 |
| 9 | Responsive Design & Accessibility | Controles CSS con `clamp()`, soporte móvil y trampa accesible de foco (`Tab`/`Escape`) | M3 | R3, Survey E1 |
| 10 | Real Claims & Stats Reward Binding | Filtrado estricto contra las 7 estadísticas reales (`xpGained`, `score`, etc.) y claims reales en runtime, sin pagos ficticios | M4 | R4, Survey E3 |
| 11 | State Persistence & Backward Compatible Migrations | Carga/guardado en `GameMapVersion.data` con migración transparente para mapas legados sin romper compatibilidad | M4 | R4, Survey E3 |
| 12 | Test Suite Contract Validation (`npm test`) | Ejecución y validación de las 177 pruebas automatizadas existentes asegurando 0 regresiones | M5 | R1, R4, Survey E1, E3 |
| 13 | Graphify Knowledge Graph Update | Ejecución de Graphify local sobre el código resultante actualizando `graphify-out/` | M5 | R5, Survey E2 |
| 14 | Technical Learnings Documentation | Documentación explícita de hallazgos, patrones y lecciones técnicas aprendidas | M5 | R5, Survey E1-E3 |

## Milestones

| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Infraestructura y Conectividad de Servicios | Docker (PostgreSQL 5433, Redis 6379, MinIO 9000/9001), healthchecks y build de Node/Vite | none | DONE |
| M2 | Death Studio Core & Runtime (Paisaje, Luces y Ciclo de Vida) | Desacople de herencia de paisaje, sincronización de iluminación/overrides y limpieza estricta en `hide()` | M1 | DONE |
| M3 | Death Studio Editor (Condiciones, Recompensas y Preview) | Selectores de `states` y `requireData` en editor, preview del panel de recompensas en canvas y accesibilidad | M2 | DONE |
| M4 | Claims Reales y Migraciones de Persistencia | Contrato defensivo y migración en `GameMapVersion.data` (BRECHA DOCUMENTADA: no hay productores de claims en flujo real de `DeathManager`) | M3 | BLOCKED: NO_GAMEPLAY_REWARD_PRODUCERS |
| M5 | Verificación E2E, Actualización de Graphify y Aprendizajes | Validación completa de `npm test`, actualización incremental de `graphify-out/` y registro de aprendizajes | M4 | IN_PROGRESS |

### Auditoría de Brecha Arquitectónica: Productores de Recompensas
- **Hallazgo Real**: El motor de juego actualmente carece de emisores o productores de recompensas/stats en tiempo real dentro del ciclo de muerte de `DeathManager.ts`. La persistencia y el motor de contratos (`resolveDeathScreenRewardRows`) están blindados para no fabricar recompensas y descartar cualquier claim no verificado, pero el juego no cuenta aún con un sistema backend/gameplay integrado de emisión de payouts en partidas activas.
- **Rótulos en Preview/Fullscreen**: Las muestras generadas en el editor 2D y en la previsualización a pantalla completa (`showPreview`) son exclusivamente demostrativas y están explícitamente rotuladas como `[PREVIEW / DEMO]` para no simular pagos legítimos ante los usuarios.
- **Estado de M4**: Se cataloga formalmente como `BLOCKED: NO_GAMEPLAY_REWARD_PRODUCERS` para dejar constancia fidedigna de la brecha sin declarar falsamente un payout integrado.

## Interface Contracts

### SceneManager ↔ DeathScreen
- `SceneManager.setDeathScreenScene(cubeEnv?: DeathCubeEnvironmentConfig | null, isReducedMotion?: boolean, inheritMapLighting?: boolean): void`
- `SceneManager.disposeDeathScreenScene(): void`
- `SceneManager.update()`: Si `deathScene.config.composition === "hybrid"`, sincroniza cámara vía `deathScene.syncToGameCamera(this.camera)`, limpia buffer de profundidad con `renderer.clearDepth()` y superpone escena de muerte manteniendo visible el terreno del mapa activo.

### DeathScreen ↔ ExperienceMode & Map Version Data
- `resolveDeathScreenRewardRows(config: DeathScreenConfig, state: DeathScreenState): DeathRewardRowResolved[]`
  - Filtra estrictamente las claves: `"xpGained" | "score" | "killCount" | "placement" | "timeAlive" | "damageDealt" | "damageTaken"`.
  - Para tipo `"reward"`, busca `claimId` en `state.context.rewards`. Si no se encuentra claim verificado, retorna vacío sin crear recompensas ficticias.
- `migrateDeathScreenConfig(raw: any, mode?: ExperienceMode): DeathScreenConfig`
  - Retorna configuración sanitizada garantizando compatibilidad con mapas legados (`inheritMapLandscape: false`, `inheritMapLighting: true`, `rewards.enabled: false`).

### DeathScreenEditor ↔ DeathScreen Config
- `DeathScreenEditor.state.config.environment`:
  - `inheritMapLandscape: boolean`
  - `inheritMapLighting: boolean`
  - `landscapeOverrides?: { fogColor?: string; fogDensity?: number; vignette?: number; colorGrading?: string }`
- `DeathScreenEditor.state.config.conditions`:
  - `causes: DeathCause[]`
  - `states?: ("respawn" | "last_life" | "game_over" | "spectator")[]`
  - `requireData?: ("killer" | "countdown")[]`

## Code Layout

- `src/client/ui/DeathScreen.ts`: Componente UI de tiempo de ejecución de la pantalla de muerte.
- `src/client/ui/DeathScreenEditor.ts`: Interfaz y lógica del editor de Death Studio.
- `src/client/ui/deathScreen/DeathCubeEnvironment.ts`: Escena Three.js volumétrica de cubos y fondos procedimentales.
- `src/client/ui/deathScreen/DeathScreenTemplates.ts`: Definición de plantillas preconfiguradas.
- `src/client/core/SceneManager.ts`: Gestor central de Three.js, iluminación, sombras y renderizado híbrido.
- `src/client/managers/DeathManager.ts`: Coordinador de la lógica de muerte, espectador y reaparición en cliente.
- `src/client/types/experienceMode.types.ts`: Definiciones de interfaces, migración y resolución de claims/recompensas.
- `tests/deathAndRespawnSystem.test.mjs`: Suite de pruebas unitarias y de integración para muerte, respawn, templates y migraciones.
- `graphify-out/`: Salida y base de conocimiento de Graphify (`graph.json`, `graph.html`, `GRAPH_REPORT.md`).
