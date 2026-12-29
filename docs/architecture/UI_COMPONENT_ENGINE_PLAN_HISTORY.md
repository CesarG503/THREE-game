> Archivo histórico del primer ciclo. Las rutas, tareas y estados siguientes son una instantánea anterior. Consultar el [plan vigente](UI_COMPONENT_ENGINE_PLAN.md) antes de trabajar.

# Plan de Arquitectura: Motor de Componentes HUD/UI Intercambiables (`ui-engine`)

> **Propósito de este documento:** servir como guía ejecutable tanto para **personas** (estructura de carpetas, decisiones de diseño y orden de migración) como para **agentes futuros** (estado base del repositorio, contratos exactos, invariantes y fases con criterios de verificación para retomar el trabajo en cualquier punto).

---

## 1. Visión y Objetivo

Extraer el funcionamiento actual del HUD y la UI de partida de `THREE-game` hacia un **motor de componentes headless (`ui-engine`)** con **paquetes de componentes / temas intercambiables (`UIThemePack`)**:

- **`theme-vanilla`**: reproduce los componentes base del juego con un sistema de tokens unificado.
- **Temas alternativos** (`theme-cyber`, `theme-fantasy`, `theme-retro`, etc.): al crear una nueva experiencia o mapa, se puede intercambiar todo el set visual (o solo algunos widgets) sin reescribir lógica de juego, layout, anclajes, restricciones al viewport ni editor.
- **Fallback automático**: si un tema custom solo redefine `meter` y `hotbar`, cualquier otro componente (`gauge.speed`, `raceMinimap`, `prompt`, etc.) cae automáticamente a `theme-vanilla`.

### Por qué NO es solo una librería de componentes
Una librería tradicional exporta botones o barras acopladas a un solo estilo. Aquí el objetivo es un **motor**:
1. El **núcleo (`ui-engine`)** controla ciclo de vida, layout responsivo, capas (`layerOrder`), anclajes padre-hijo (`hudAnchors`), restricciones al viewport (`hudConstraints`), drag & drop del editor y resolución de temas.
2. Los **componentes visuales (`UIThemePack`)** solo implementan cómo se renderiza y anima cada contrato de datos (`mount / update / configure / setVisible / destroy`).
3. El **juego (`THREE-game`)** mantiene únicamente un adaptador delgado (`GameHUDBridge`) que traduce eventos del dominio (vida, velocidad, carrera, pintura, prompts 3D→2D) en datos planos para el motor.

---

> **Actualización de enfoque (2026-12-25):** Dado que los creadores de experiencias **no pueden instalar paquetes npm en el servidor**, **`packages/ui-engine` y `packages/ui-theme-vanilla` permanecen dentro de `THREE-game` como runtime del navegador**. La extensibilidad por experiencia se logra mediante **paquetes declarativos `UiPack` (JSON + HTML/SVG + CSS sanitizado + assets en S3/MinIO)** compilados en cliente al entrar al mapa (sin ejecutar JS arbitrario).

---

## 2. Guía para el humano: ¿dónde ubicar las carpetas?

Tienes dos rutas válidas. La recomendación es **empezar con la Opción A** (monorepo local dentro de este repo) mientras se extrae y estabiliza el motor, y pasar a la **Opción B** (repositorio externo) cuando los contratos estén probados.

### Opción A — Recomendada para empezar: `packages/` dentro de este repo

Crea una carpeta `packages/` en la **raíz de `THREE-game`** (al mismo nivel que `src/`, `server/`, `public/` y `docs/`):

```text
THREE-game/
├── packages/
│   ├── ui-engine/                  # Núcleo headless (sin dependencias del juego)
│   │   ├── package.json            # "@viper/ui-engine"
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── index.ts            # Exportaciones públicas
│   │       ├── types/              # Contratos (UIComponentDefinition, UIThemePack, HUDConfig...)
│   │       ├── tokens/             # CSS variables base unificadas (--vp-*)
│   │       ├── primitives/         # Helpers DOM (dom.ts, iconos, controles base)
│   │       ├── registry/           # ComponentRegistry + ThemeResolver (con fallback)
│   │       ├── layout/             # HUDResponsiveUtils, HUDLayoutSystem, UIPositionSelector
│   │       ├── runtime/            # HUDStage, capa de supresión, FloatingTextLayer
│   │       └── editor/             # HUDConfigEditor genérico (usa propsSchema)
│   │
│   ├── ui-theme-vanilla/           # Tema base oficial (implementa todos los contratos)
│   │   ├── package.json            # "@viper/ui-theme-vanilla"
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── index.ts            # export const vanillaTheme: UIThemePack
│   │       ├── styles/             # CSS encapsulado bajo [data-ui-theme="vanilla"]
│   │       └── components/
│   │           ├── MeterWidget.ts        # health, jump, stamina (bar/hearts/circle/simple)
│   │           ├── HotbarWidget.ts       # inventory / slots (grid o free layout)
│   │           ├── TimerWidget.ts        # neon/minimal/sports
│   │           ├── CounterWidget.ts      # contadores de farmeo / recursos
│   │           ├── PromptWidget.ts       # prompt de item, botón circular SVG, move progress
│   │           ├── FloatingTextWidget.ts # números de daño proyectados 3D→2D
│   │           ├── VehicleGauges.ts      # gauge.speed, gauge.fuel, gauge.durability
│   │           ├── StuntBannerWidget.ts  # acrobacias y puntaje
│   │           ├── RaceWidgets.ts        # notice, direction, standings, position, minimap, laps
│   │           ├── PaintScoreWidget.ts   # territorio / FluidMeter canvas
│   │           └── MobileControls.ts     # joystick + botones táctiles
│   │
│   └── ui-theme-example/           # (Opcional) Tema mínimo para probar swap + fallback
│       ├── package.json
│       └── src/index.ts            # Solo tokens + 1-2 overrides (ej. meter y hotbar)
│
├── src/client/ui/GameHUDBridge.ts  # Único adaptador que conecta THREE-game ↔ ui-engine
├── server/                         # Sin cambios (tsconfig.json sigue aislado en server/)
└── docs/architecture/
    └── UI_COMPONENT_ENGINE_PLAN.md # Este documento
```

**Ventajas de `packages/`:**
- Editas motor y juego en la misma ventana y el mismo commit mientras los contratos maduran.
- El HMR de Vite funciona de inmediato mediante alias o npm workspaces.
- No afecta a `tsconfig.json` del servidor (solo incluye `server/**/*.ts`).

### Configuración mínima para enlazar `packages/` en `THREE-game`
- **`package.json` raíz:** declarar `"workspaces": ["packages/*"]` (solo cuando ya existan los `package.json` internos) **o** empezar con alias directos en Vite/TS si prefieres cero cambios en `npm install`.
- **`vite.config.ts`:** añadir alias para que Vite resuelva los paquetes desde fuente durante desarrollo:
  ```ts
  resolve: {
    alias: {
      '@': clientRoot,
      '@viper/ui-engine': fileURLToPath(new URL('./packages/ui-engine/src', import.meta.url)),
      '@viper/ui-theme-vanilla': fileURLToPath(new URL('./packages/ui-theme-vanilla/src', import.meta.url)),
    }
  }
  ```
- **`tsconfig.client.json`:** añadir `paths` equivalentes y ajustar `include` / quitar o ampliar `rootDir` con cuidado (ver detalle en Fase 1). **No modificar `tsconfig.json`** porque es exclusivo del backend Node.

### Opción B — Paso posterior: repositorio externo

Una vez completada la **Fase 5** y estabilizada la API, puedes mover las carpetas de `packages/` a un repositorio independiente (por ejemplo `viper-ui-engine`):

```text
~/Desarrollo/Js/
├── viper-ui-engine/        # Repositorio externo (con su propio git, build y tests)
│   └── packages/
│       ├── ui-engine/
│       ├── ui-theme-vanilla/
│       └── ui-theme-<otro>/
└── THREE-game/             # Consume @viper/ui-engine y @viper/ui-theme-* como dependencia
```

Opciones para consumirlo desde `THREE-game`:
1. **Paquete npm privado / GitHub Packages** (recomendado para equipos y deploy en Docker).
2. **Dependencia Git versionada** en `package.json` (`"git+https://...#v0.1.0"`).
3. **Git submodule** en `packages/vendor/` si quieres editar ambos repos en paralelo con control de commit exacto.

> **Importante:** no publiques ni muevas a repo externo hasta haber validado al menos **un tema alternativo** (`ui-theme-example`) funcionando en `THREE-game` con fallback a `vanilla`.

---

## 3. Estado base del repositorio (snapshot de partida)

- **Rama verificada:** `aparicio`, merge de `main` (`092a197`) completado limpiamente en commit `150e4ae`.
- **Conflictos pendientes:** ninguno (`0` marcadores).
- **Dependencias clave ya instaladas en `package.json`:**
  - `animejs`: `4.5.0` (mantener esta versión; la usa Viper Motion y los gauges).
  - `dockview-core`: `8.11.1` (disponible si el editor usa paneles acoplables).
  - `three`: `0.182.0`.
  - `vite`: `8.4.2`, `typescript`: `5.9.3`.
  - `react` / `react-dom`: `19.2.0` (instalados, pero el HUD actual es 100% DOM imperativo + CSS + SVG; **no migrar el HUD a React** para evitar overhead por frame).
- **Scripts actuales en `package.json`:** `dev`, `server`, `start`, `build` (`vite build && tsc`), `test` (`node --env-file=.env --test tests/*.test.mjs`), `test:e2e`, `typecheck`.
- **Aislamiento de TypeScript:**
  - `tsconfig.json` → solo `server/**/*.ts`.
  - `tsconfig.client.json` → solo `src/client/**/*.ts` (`rootDir: "./src/client"`).
  - Nota: según `.viper-ai/ESTADO.md`, `npm run typecheck` puede reportar errores preexistentes en módulos ajenos (`CameraController`, `CharacterController`, `LogicCameraSystem`, `api.ts`, `VehicleTronWall`); no bloquear la extracción por ellos, pero **no introducir errores nuevos** en los archivos del motor.

### Inventario actual de HUD/UI y tokens

| Archivo | Líneas aprox. | Acoplamiento / Notas |
|---|---:|---|
| `src/client/ui/GameHUD.ts` | 1,508 | Orquesta salud, salto, estamina, inventario, timer, contadores `fz_*`, vehículos, carrera, pintura y controles móviles. Usa ramas `if/else` y `this.game`. |
| `src/client/ui/HUDConfigPanel.ts` | 2,558 | Editor visual del HUD. Duplica la creación visual de salud/salto/estamina/inventario respecto a `GameHUD`. |
| `src/client/ui/modules/HUDLayoutSystem.ts` | 364 | **0 acoplamiento al juego.** Listo para moverse. |
| `src/client/ui/modules/HUDResponsiveUtils.ts` | 259 | **0 acoplamiento al juego.** Listo para moverse. |
| `src/client/ui/UIPositionSelector.ts` | 118 | **0 acoplamiento al juego.** Listo para moverse. |
| `src/client/ui/modules/VehicleHUD.ts` | 184 | **0 acoplamiento al juego.** Mejor referencia actual de widget compartido entre juego y editor (`VehicleHUDWidget`). |
| `src/client/ui/modules/RaceHUD.ts` | 310 | Buen patrón moderno: `data-hud-id`, `WeakMap` por elemento y container queries (`cqw`/`cqh`). Importa tipos de `checkpoints/`. |
| `src/client/ui/modules/RaceDirectionHUD.ts` | 92 | Buen patrón SVG + variables CSS locales + `WeakMap`. |
| `src/client/paint/PaintHUD.ts` | 98 | Usa `data-hud-id`, `WeakMap`, CSS externo (`PaintHUD.css`) y `FluidMeter` (`<canvas>`). Importa `teamColor` de `server/shared/PaintGrid`. |
| `src/client/ui/FloatingTextManager.ts` | 100 | Solo depende de `THREE.Vector3` y `sceneManager.camera` (fácil desacoplar pasando función projector). |
| `src/client/ui/hudSuppression.ts` | 17 | Supresión global por clase `body.viper-hud-suppressed`, pero con IDs hardcodeados. |
| `src/client/ui/platform/styles.ts` | 867 | Sistema de tokens `--vp-*` (auth/lobby/plataforma). |
| `src/client/ui/viperTheme.ts` | 88 | Sistema de tokens `--viper-*` (muerte/carga + fuentes locales `Rajdhani` e `Inter` en `public/fonts/`). |
| `src/client/ui/studio/StudioTokens.ts` | 87 | Tokens JS de Viper Motion Studio (`StudioTokens`). |
| `src/client/dev/death-lab/studio/ModuleRegistry.ts` | 162 | **Referencia de diseño interna:** registro declarativo de módulos con `id`, `defaultParams`, `paramSchema` y `cleanup`. |

> **Hallazgo clave de cohesión:** `--vp-*`, `--viper-*` y `StudioTokens` se usan ampliamente en plataforma, pantallas de muerte y Viper Motion Studio (`DeathScreenEditor.ts` tiene >900 referencias), pero hay **0 referencias** a estos tokens en `GameHUD.ts`, `HUDConfigPanel.ts`, `VehicleHUD.ts`, `RaceHUD.ts`, `RaceDirectionHUD.ts`, `PaintHUD.ts`, `FloatingTextManager.ts` y `UIPositionSelector.ts`.

### Inconsistencias existentes detectadas (corregir en Fase 0)
1. `ensureStaminaHUDDefaults` está duplicada en 3 archivos: `GameHUD.ts`, `HUDConfigPanel.ts` y `PlayerConfigManager.ts`.
2. `PlayerConfigManager.ts` llama a `ensureVehicleHUDDefaults` y `ensureRaceHUDDefaults`, pero **no llama a `paintDefaults`** (que sí llaman `GameHUD.ts` y `HUDConfigPanel.ts`).
3. `src/client/ui/hudSuppression.ts` solo oculta `#inventory-container`, `#chat-hint`, `#hud-health`, `#hud-stamina` y `#hud-jump`; **no oculta** `paintScore`, `race*`, `vehicle*`, `fz-counter-*` ni controles móviles.
4. En `GameHUD.ts`, `this.updateMobileControls()` se llama antes del `if (profile?.hideHUD) return;`, dejando visibles controles táctiles cuando el rol pide ocultar el HUD.
5. `vehicleStunts` aparece en el editor (`VehicleHUDWidget`) pero en runtime lo monta `VehicleStuntTracker.ts` directamente en `document.body` con ID `#vehicle-stunt-hud` (fuera de `#game-hud-layer`).

---

## 4. Arquitectura técnica y contratos

```mermaid
flowchart TD
    Game["THREE-game (Character, Vehicles, Races, Paint, LogicSystem)"]
    Bridge["GameHUDBridge (Adaptador delgado)"]
    Engine["@viper/ui-engine (Headless Core)"]
    Registry["ThemeResolver + ComponentRegistry"]
    Layout["LayoutEngine (layerOrder, hudAnchors, hudConstraints, responsive)"]
    Editor["HUDConfigEditor (generado desde propsSchema)"]
    Vanilla["@viper/ui-theme-vanilla (fallback garantizado)"]
    Custom["@viper/ui-theme-custom (solo overrides necesarios)"]

    Game -->|"Eventos / snapshots / projector 3D→2D"| Bridge
    Bridge -->|"state + callbacks + themeId"| Engine
    Engine --> Registry
    Engine --> Layout
    Engine --> Editor
    Registry -->|"Resuelve componente"| Custom
    Registry -->|"Fallback si no existe"| Vanilla
    Custom -->|"extends: vanilla"| Vanilla
```

### Los 3 niveles de intercambio soportados
1. **Nivel 1 — Tokens CSS (`tokens`):** cambia paleta, tipografía, bordes, radios, sombras y blur sobre el mismo DOM.
2. **Nivel 2 — Variantes (`props.variant`):** el mismo componente ofrece varios estilos (ej. `bar`, `hearts`, `circle`, `simple`, `neon`, `sports`).
3. **Nivel 3 — Swapping completo de componente (`components[type]`):** reemplaza HTML/SVG/Canvas/animaciones de cualquier widget conservando el mismo estado, layout, anclajes, restricciones y callbacks.

### Contratos TypeScript base (`packages/ui-engine/src/types/`)

```ts
export type PropFieldType =
  | 'boolean' | 'number' | 'string' | 'color' | 'select' | 'range';

export interface PropField {
  key: string;
  label: string;
  type: PropFieldType;
  min?: number;
  max?: number;
  step?: number;
  options?: Array<{ value: string; label: string }>;
  group?: 'style' | 'layout' | 'behavior';
  visibleWhen?: (props: Record<string, unknown>) => boolean;
}

export interface UIComponentInstance<TState = unknown, TProps = Record<string, unknown>> {
  readonly element: HTMLElement;             // Único nodo posicionado por LayoutEngine
  update(state: TState): void;               // Actualizaciones de datos en tiempo real
  configure?(props: Partial<TProps>): void;  // Cambios de configuración desde el editor
  setVisible?(visible: boolean): void;
  destroy(): void;                           // Limpieza obligatoria de listeners, timers y canvas
}

export interface MountContext<TProps = Record<string, unknown>> {
  instanceId: string;                        // ej. "health", "fz_Grupo 1", "raceMinimap"
  props: TProps;
  container: HTMLElement;                    // Para métricas responsive (getViewportMetrics)
  mode: 'live' | 'preview';                  // Mismo renderer en juego y editor
  emit?: (event: string, payload?: unknown) => void; // ej. selectSlot, dropSlot, touchAction
}

export interface UIComponentDefinition<TState = unknown, TProps = Record<string, unknown>> {
  type: string;                              // Contrato semántico: "meter", "hotbar", "gauge.speed"...
  label: string;
  category: 'core' | 'vehicle' | 'race' | 'territory' | 'world' | 'controls';
  defaultProps: TProps;
  defaultSize?: { width: number; height: number };
  defaultLayout?: { pos?: UIPosition; anchor?: HUDAnchor; constraint?: HUDViewportConstraint };
  previewState: TState;                      // Estado de ejemplo para el editor
  propsSchema?: PropField[];                 // Genera controles del editor automáticamente
  suppressible?: boolean;                    // Default true: responde a suppressHud()
  mount(ctx: MountContext<TProps>): UIComponentInstance<TState, TProps>;
}

export interface UIThemePack {
  id: string;                                // "vanilla", "cyber", "medieval"...
  label: string;
  extends?: string;                          // Default: "vanilla"
  /** CSS custom properties (canonical prefix: --vp-*). */
  tokens?: Record<string, string>;           // CSS custom properties (--vp-*)
  styles?: string;                           // CSS encapsulado con [data-ui-theme="<id>"]
  components: Record<string, UIComponentDefinition<any, any>>;
}
```

### Catálogo de tipos semánticos iniciales

| `type` | Instancias actuales en `THREE-game` | `state` plano mínimo | Eventos (`emit`) |
|---|---|---|---|
| `meter` | `health`, `jump`, `stamina` | `{ current: number; max: number; label?: string }` | — |
| `hotbar` | `inventory` | `{ slots: HotbarSlot[]; activeIndex: number }` | `selectSlot`, `dropSlot` |
| `timer` | `timer` | `{ seconds: number; active: boolean }` | — |
| `counter` | `fz_<groupId>` | `{ label: string; iconUrl: string; count: number }` | — |
| `gauge.speed` | `vehicleSpeed` | `{ speed: number; maxSpeed: number; status: string }` | — |
| `gauge.fuel` | `vehicleFuel` | `{ fuel: number; maxFuel: number }` | — |
| `gauge.durability` | `vehicleDurability` | `{ value: number; max: number; enabled: boolean; broken: boolean }` | — |
| `banner.stunt` | `vehicleStunts` | `{ visible, airTime, combo, score, bonusLabel?, totalScore? }` | — |
| `race.notice` | `raceNotice` | `{ title, lines, accent?, position?, fieldSize? }` | — |
| `race.direction` | `raceDirection` | `{ angle, next?, missing?, distance? }` | — |
| `race.standings` | `raceStandings` | `{ racers: RacerEntry[] }` | — |
| `race.position` | `racePosition` | `{ position: number }` | — |
| `race.minimap` | `raceMinimap` | `{ course?: CourseMap; racers: RacerEntry[] }` | — |
| `race.laps` | `raceLaps` | `{ lap: number; goal?: number }` | — |
| `territory.score` | `paintScore` | `{ totalArea: number; rows: PaintRow[]; ownId: string }` | — |
| `prompt.world` | `interaction-prompt`, `button-interaction-prompt`, `move-prompt-container` | `{ screenX, screenY, visible, key?, label?, progress? }` | — |
| `overlay.floatingText` | `FloatingTextManager` | API `spawn(text, screenPosOrWorldPos, color, duration)` | — |
| `controls.mobile` | controles táctiles | `{ mode: 'play' | 'editor' | 'spectator'; actions: ActionDef[] }` | `virtualInput`, `action` |

> **Regla de tipos:** no importar `server/shared/*`, `checkpoints/*` ni `THREE` en los contratos del core (salvo un adaptador opcional `projectWorldPoint(pos) => { x, y, visible }` en `FloatingTextLayer`).

---

## 5. Invariantes y reglas para agentes futuros

Cualquier agente que trabaje en este plan **debe respetar** estas reglas:

1. **Cero `document.getElementById` dentro de componentes.** Cada instancia guarda referencias internas a sus propios nodos. Usar `data-hud-id` y `WeakMap` si se necesita cache por nodo.
2. **Cero referencias a `this.game`, `PlayerConfigManager`, `SceneManager` o `LogicSystem` dentro de `packages/*`.** Toda integración pasa por `src/client/ui/GameHUDBridge.ts`.
3. **Un solo renderer para partida y editor.** Prohibido volver a duplicar markup de preview en `HUDConfigPanel` / `HUDConfigEditor`; usar `definition.mount({ ..., mode: 'preview' })` con `definition.previewState`.
4. **Fallback obligatorio a `vanilla`.** Cambiar de `themeId` nunca debe romper un mapa si al tema nuevo le faltan widgets.
5. **Cleanup real en `destroy()`.** Remover nodos DOM, cancelar `requestAnimationFrame` / `animejs`, limpiar `WeakMap` o `FluidMeter.dispose()`.
6. **Supresión por atributo, no por ID.** Todo widget con `suppressible !== false` lleva `data-hud-suppressible="true"` para que la supresión funcione con cualquier tema o componente futuro.
7. **Tokens CSS unificados.** Usar prefijo **`--vp-*`** en el motor y en `theme-vanilla` (decisión confirmada con el usuario), manteniendo alias de compatibilidad hacia `--viper-*` hasta completar la unificación visual (no romper `DeathScreenEditor`, `AuthScreen` ni `LobbyScreen`).
8. **No tocar `tsconfig.json` del servidor.** Verificar cambios solo contra el build (`npm run build`) y los tests (`tests/*.test.mjs`).
9. **Respetar `animejs 4.5.0`.** Usar la API v4 (`animate(target, params)`), no v3.
10. **No migrar a React el HUD en tiempo real.** Mantener Vanilla DOM + CSS + SVG + Canvas.

---

## 6. Cómo retomar este plan desde cualquier estado (para agentes)

Antes de editar código, ejecuta este chequeo rápido:

```bash
git status --short
ls -d packages/* 2>/dev/null || echo "Sin packages/ aún"
grep -rn 'data-hud-suppressible' src/client/ 2>/dev/null || echo "hudSuppression aún usa IDs fijos"
grep -rn 'paintDefaults' src/client/managers/PlayerConfigManager.ts 2>/dev/null || echo "PlayerConfigManager sin paintDefaults"
```

Con base en lo que encuentres:
- Si no hay `data-hud-suppressible` ni `paintDefaults` en `PlayerConfigManager.ts` → empieza en **Fase 0**.
- Si `packages/ui-engine` no existe → empieza en **Fase 1**.
- Si `packages/ui-engine` existe pero no `packages/ui-theme-vanilla` → continúa en **Fase 2**.
- Si `GameHUD.ts` aún tiene lógica directa de `health/jump/stamina/race/paint` → continúa en **Fase 3**.
- Si `HUDConfigPanel.ts` aún duplica previews → continúa en **Fase 4**.
- Si falta probar intercambio de tema → continúa en **Fase 5**.
- Si todo lo anterior está `[x]` y el usuario pide separar repos → ejecuta **Fase 6**.

Al terminar cada fase, **marca los checkboxes `[x]` en este mismo archivo** y anota brevemente el commit o estado de verificación.

---

## 7. Fases de ejecución

### Fase 0 — Saneamiento rápido en `THREE-game` (sin mover carpetas)
- **Estado:** `[x] Completada (2026-12-25) — falta correr npm install por desfase post-merge de node_modules`
- **Objetivo:** corregir inconsistencias detectadas y preparar el terreno sin cambiar comportamiento visible.
- **Archivos:** `src/client/managers/PlayerConfigManager.ts`, `src/client/ui/GameHUD.ts`, `src/client/ui/HUDConfigPanel.ts`, `src/client/ui/hudSuppression.ts`, `src/client/ui/modules/VehicleHUD.ts`, `src/client/ui/modules/RaceHUD.ts`, `src/client/paint/PaintHUD.ts`, `src/client/vehicles/VehicleStuntTracker.ts`.
- **Pasos:**
  - [x] Exportar `ensureStaminaHUDDefaults` desde un solo sitio (`PlayerConfigManager.ts`) y eliminar las copias en `GameHUD.ts` y `HUDConfigPanel.ts`.
  - [x] Llamar a `paintDefaults(hudSettings)` dentro de `ensureStaminaHUDDefaults` en `PlayerConfigManager.ts` (que además ya encadena `ensureVehicleHUDDefaults` y `ensureRaceHUDDefaults`).
  - [x] Actualizar `src/client/ui/hudSuppression.ts` para ocultar `[data-hud-suppressible="true"]` además de los selectores legacy temporales (compatibilidad hacia atrás).
  - [x] Añadir `data-hud-suppressible="true"` a todos los widgets creados por `GameHUD` (`health`, `jump`, `stamina`, `inventory`, `timer`, `paintScore`, `race*`, `vehicle*`, `fz-counter-*`, controles móviles) y a `#vehicle-stunt-hud`.
  - [x] Mover `this.updateMobileControls()` debajo de la comprobación `if (profile?.hideHUD)` y asegurar que `hideHUD` también oculte los controles móviles (`updateMobileControls(false)`).
- **Verificación:** `tsc -p tsconfig.client.json --noEmit` no reporta ningún error en los archivos modificados; una sola definición de `ensureStaminaHUDDefaults` confirmada. `npm run build` no completó únicamente porque `node_modules` sigue con `animejs 4.3.6` / `vite 8.0.10` (previo al merge; `package.json` pide `animejs 4.5.0` / `vite 8.4.2`) — ejecutar `npm install` para validar `npm run build` completo.

### Fase 1 — Crear `packages/ui-engine` (núcleo headless + tokens base `--vp-*`)
- **Estado:** `[x] Completada (2026-12-25)`
- **Objetivo:** crear el paquete base sin ninguna dependencia de `THREE-game`.
- **Pasos:**
  - [x] Crear `packages/ui-engine/` con `package.json`, `tsconfig.json` (`strict: true`, `noUncheckedIndexedAccess: true`) y estructura de carpetas de la Sección 2.
  - [x] Definir tokens unificados **`--vp-*`** en `packages/ui-engine/src/tokens/index.ts` preservando los `--vp-*` de `platform/styles.ts` y consolidando escalas/tipografías/elevación/motion de `viperTheme.ts` y `StudioTokens.ts`.
  - [x] Incluir hoja de alias de compatibilidad opcional (`includeCompatAliases`) que mapea `--viper-*` → `--vp-*` sin romper vistas existentes.
  - [x] Extraer módulos puros con 0 acoplamiento (dejando intactos los originales hasta Fase 3/4):
    - `HUDResponsiveUtils.ts` → `packages/ui-engine/src/layout/HUDResponsiveUtils.ts`
    - `HUDLayoutSystem.ts` → `packages/ui-engine/src/layout/HUDLayoutSystem.ts`
    - `UIPositionSelector.ts` → `packages/ui-engine/src/layout/UIPositionSelector.ts`
    - `src/client/ui/platform/dom.ts` → `packages/ui-engine/src/primitives/dom.ts`
  - [x] Implementar contratos de Sección 4 en `packages/ui-engine/src/types/index.ts`.
  - [x] Implementar `ComponentRegistry` y `ThemeResolver` en `packages/ui-engine/src/registry/` (resolución: `override` → `activeTheme` → `extends` → `vanilla`).
  - [x] Implementar `HUDStage`, `FloatingTextLayer` y `hudSuppression` en `packages/ui-engine/src/runtime/`.
  - [x] Configurar alias `@viper/ui-engine` en `vite.config.ts` y `tsconfig.client.json` (`tsconfig.json` del servidor sin cambios).
- **Verificación:** `npx tsc -p packages/ui-engine/tsconfig.json --noEmit` pasó en modo estricto; `tsconfig.client.json` no reporta errores en `packages/ui-engine/`; cero imports hacia `src/client/` o `server/`.

### Fase 2 — Crear `packages/ui-theme-vanilla`
- **Estado:** `[x] Completada (2026-12-25)`
- **Objetivo:** extraer los componentes visuales actuales implementando los contratos de `ui-engine` y estilizados con `--vp-*`.
- **Pasos:**
  - [x] Crear `packages/ui-theme-vanilla/` con `package.json`, `tsconfig.json` (`strict: true`, `noUncheckedIndexedAccess: true`) y `vanillaTheme: UIThemePack`.
  - [x] Implementar widgets base (todos usando refs internas o `WeakMap`, container queries donde aplique, cero `document.getElementById`):
    - [x] `meter` (variantes `bar`, `hearts`, `circle`, `simple`, orientación H/V, texto opcional).
    - [x] `hotbar` (grid alineable + `freeLayout` arrastrable/posicionable, emit `selectSlot` / `dropSlot`).
    - [x] `timer` (variantes `style1` neón, `style2` minimal, `style3` deportivo).
    - [x] `counter` (icono + etiqueta + contador + micro-animación al cambiar).
    - [x] `gauge.speed`, `gauge.fuel`, `gauge.durability` (extraídos de `VehicleHUD.ts`, con arco progresivo/glow).
    - [x] `banner.stunt` (unifica preview de `VehicleHUD.ts` y banner en vivo de `VehicleStuntTracker.ts`).
    - [x] `race.notice`, `race.direction`, `race.standings`, `race.position`, `race.minimap`, `race.laps` (tipos locales propios, sin importar `checkpoints/`).
    - [x] `territory.score` (extraídos `PaintScoreWidget.ts` y `FluidMeter.ts`, sin importar `server/shared/PaintGrid`).
    - [x] `prompt.world` (variantes `pill`, `circle`, `progress`).
    - [x] `overlay.floatingText` (renderer screen-space sobreescribible por tema).
    - [x] `controls.mobile` (emit `virtualInput`, `action`, `menuAction`, `editorAction`, `look`).
  - [x] Declarar `propsSchema`, `defaultProps`, `defaultSize`, `defaultLayout` y `previewState` en cada definición.
  - [x] Encapsular estilos bajo `[data-ui-theme="vanilla"]` en `src/styles/vanillaThemeCss.ts` consumiendo `var(--vp-*)`.
  - [x] Configurar alias `@viper/ui-theme-vanilla` en `vite.config.ts` y `tsconfig.client.json`.
- **Verificación:** `npx tsc -p packages/ui-theme-vanilla/tsconfig.json --noEmit` pasó en modo estricto; `tsconfig.client.json` reporta 0 errores en `packages/ui-theme-vanilla/`; cero imports hacia `src/client/` o `server/`.

### Fase 3 — Conectar `THREE-game` mediante `GameHUDBridge`
- **Estado:** `[x] Completada en modo fachada compatible (2026-12-25)`
- **Objetivo:** sustituir la lógica de renderizado manual de `GameHUD.ts` por el runtime del motor sin romper el juego ni los tests existentes.
- **Pasos:**
  - [x] Crear `src/client/ui/GameHUDBridge.ts` (y `src/client/ui/bridgeTypes.ts`) que instancia `HUDStage`, registra `vanillaTheme`, implementa `legacyHudSettingsToEngineConfig()` y mapea:
    - eventos de `character` (`healthChanged`, `staminaChanged`, `jumpChanged`) → `meter`,
    - `InventoryManager` ↔ `hotbar` (`syncInventory` + eventos `selectSlot` / `dropSlot`),
    - `LogicSystem` → `timer` y `counter`,
    - `VehicleSystem` / `VehicleStuntTracker` → `gauge.*` y `banner.stunt`,
    - `CheckpointSystem` → `race.*`,
    - `PaintSystem` → `territory.score` (`hud.updatePaintScore` cuando el modo motor está activo),
    - `FloatingTextLayer` proyectando 3D→2D vía `sceneManager.camera` en el bridge,
    - `InputManager` ↔ `controls.mobile`.
  - [x] Soportar `themeId` en `HUDConfig` (`src/client/types/ui.types.ts`) y valor por defecto `"vanilla"` en `PlayerConfigManager.ts` (`ensureStaminaHUDDefaults`).
  - [x] Mantener `GameHUD` como fachada compatible exponiendo `bridge`, `isEngineMode()`, `enableEngineMode()`, `registerTheme()`, `setTheme()`, `getActiveThemeId()`, `syncInventory()` y `updatePaintScore()`.
  - [ ] Retirar los estilos inline y nodos legacy de `index.html` y las ramas DOM antiguas de `GameHUD.ts` (se completa tras migrar el editor en Fase 4 y validar `npm run build` con `npm install`).
- **Verificación:** `tsc -p tsconfig.client.json --noEmit` reporta **0 errores** en todos los archivos de Fase 3 y en ambos paquetes (`packages/ui-engine`, `packages/ui-theme-vanilla`). El modo legacy sigue funcionando por defecto hasta activar `enableEngineMode(true)` o `setTheme(themeId)` para evitar regresiones mientras se construye la Fase 4.

### Fase 4 — Editor genérico (`HUDConfigEditor`)
- **Estado:** `[x] Completada (2026-12-25) — editor clásico conservado temporalmente hasta validar Fase 5`
- **Objetivo:** reemplazar la lógica duplicada de `HUDConfigPanel.ts` (2,558 líneas) por un editor dirigido por `ThemeResolver` y `propsSchema`.
- **Pasos:**
  - [x] Construir `packages/ui-engine/src/editor/HUDConfigEditor.ts` (y `index.ts`, exportado desde `packages/ui-engine/src/index.ts` y `package.json` `./editor`) reutilizando `HUDLayoutSystem`, `HUDResponsiveUtils`, `UIPositionSelector` y `ThemeResolver`.
  - [x] Generar sidebar (`layerOrder` con drag & drop y visibilidad), vista previa (usando exactamente `mount(..., mode: "preview")` y `previewState`) y panel de propiedades automáticamente desde `definition.propsSchema` (boolean, number, range, string, color, select, `visibleWhen`).
  - [x] Mantener soporte de drag múltiple, marquee, rejilla claro/oscuro, restricciones (`hudConstraints`) con líneas guía y anclajes padre-hijo (`hudAnchors`) con arrastre en grupo.
  - [x] Añadir selector de tema (`themeId`) en la cabecera para previsualizar el swap en caliente manteniendo el mismo layout.
  - [x] Implementar `engineConfigToLegacyHudSettings()` en `GameHUDBridge.ts` y conectar el botón **"Editar HUD (Motor de Componentes)"** en `PlayerConfigPanel.ts` con persistencia y sync de red vía `manager.updateProfile(...)`.
  - [ ] Deprecar/retirar el antiguo `HUDConfigPanel.ts` una vez validada la Fase 5 (swap real de tema).
- **Verificación:** `npx tsc -p packages/ui-engine/tsconfig.json --noEmit` pasó en modo estricto; `tsconfig.client.json` reporta 0 errores en `HUDConfigEditor.ts`, `GameHUDBridge.ts` y `PlayerConfigPanel.ts`; cero imports hacia `src/client/` o `server/`.

### Fase 5 — Validar intercambio real de temática (`ui-theme-example`)
- **Estado:** `[x] Completada (2026-12-25) — verificación visual en navegador pendiente tras npm install`
- **Objetivo:** demostrar que el motor cumple la promesa de intercambiar componentes entre experiencias.
- **Pasos:**
  - [x] Crear `packages/ui-theme-example/` (`minimalAmberTheme`, estética ámbar segmentada distinta).
  - [x] Sobrescribir **solo** `tokens` (`--vp-*`) + `meter` + `hotbar` (con `extends: "vanilla"`).
  - [x] Registrar `minimalAmberTheme` en `GameHUDBridge.ts` y `PlayerConfigPanel.ts`, y añadir alias `@viper/ui-theme-example` en `vite.config.ts` y `tsconfig.client.json`.
  - [x] Añadir suite automatizada `tests/uiComponentEngine.test.mjs` verificando:
    - [x] `meter` y `hotbar` resuelven al tema `minimal-amber`.
    - [x] `gauge.*`, `race.*`, `territory.score`, `timer` y `prompt.world` hacen fallback automático a `vanilla` heredando los nuevos tokens `--vp-*`.
    - [x] `registerOverride` / `clearOverride` y rechazo de temas inexistentes funcionan correctamente.
    - [x] `setActiveTheme("vanilla")` restaura íntegramente definiciones y tokens originales.
- **Verificación:** `npx tsc -p packages/ui-theme-example/tsconfig.json --noEmit` pasó en modo estricto; `node --test tests/uiComponentEngine.test.mjs` pasó **3/3**; `tsconfig.client.json` reporta 0 errores en `packages/ui-*`, `GameHUDBridge.ts` y `PlayerConfigPanel.ts`. Tras ejecutar `npm install`, abrir `PlayerConfigPanel → Editar HUD (Motor de Componentes)` y alternar el selector entre `Vanilla (--vp-*)` y `Minimal Ámbar (Ejemplo)` para validación visual interactiva.

### Fase 6 — Paquetes `UiPack` declarativos por experiencia (pivote UGC)
- **Estado:** `[~] Prototipo completado (2026-12-25) — persistencia BD/S3 e import/export pendientes`
- **Por qué cambió esta fase:** los creadores de mapas/experiencias no instalan librerías npm en el servidor; por ello cada experiencia debe poder configurar un paquete de UI como **datos versionados** (igual que `ScreenPreset`, `Prefab` y `Viper Motion`).
- **Prototipo implementado en `packages/ui-engine/src/pack/`:**
  - [x] `UiPackTypes.ts` — esquema `UiPackDocument` (`schemaVersion: 1`, `id`, `name`, `extends`, `tokens` `--vp-*`, `styles`, `assets`, `componentDefaults`, `templates`, `layout`).
  - [x] `sanitize.ts` — sanitización HTML/SVG (sin `<script>`, `<iframe>`, `on*`, `javascript:`) y sanitización + encapsulado automático de CSS bajo `[data-ui-theme="<id>"]` (preservando `@keyframes` y `@media`).
  - [x] `validateUiPack.ts` — validador puro compartido cliente/servidor (rechaza `schemaVersion` inválido, `id` inseguro, tokens fuera de `--vp-*`, expresiones CSS peligrosas y tamaños excesivos).
  - [x] `compileUiPack.ts` — `compileUiPackToTheme(pack, { baseTheme, resolveAssetUrl })` que compila plantillas con bindings declarativos (`data-bind-text`, `data-bind-src`, `data-bind-alt`, `data-bind-visible`, `data-bind-style`, `data-bind-class`, `data-bind-pulse`) sin `eval()` ni JS arbitrario, con fallback automático a `vanilla`.
  - [x] Paquete de ejemplo 100% JSON: `packages/ui-theme-example/solar-amber.uipack.json` registrado en `GameHUDBridge` (`registerUiPack` / `applyUiPack`) y selectable en `HUDConfigEditor` (**"Solar Ámbar (JSON UiPack)"**).
  - [x] Tests unitarios en `tests/uiPackCompiler.test.mjs` cubriendo validación, sanitización XSS, scoping CSS y condiciones declarativas.
- **Siguientes pasos (producción):**
  - [x] Añadir persistencia versionada privada en Prisma (`UiPack` / `UiPackVersion` con `@@unique([ownerId, slug])`), servicio `server/services/UiPackService.ts`, rutas `/api/ui-packs`, `/api/ui-packs/:id` y `/api/maps/:id/ui-packs` en `ApiServer.ts`, guardia de propiedad `assertUiPacksUsableForMap()` en `MapService.ts` y caché `localStorage` aislada por `userId`. Ver detalle completo en [UI_PACK_SECURITY.md](./UI_PACK_SECURITY.md).
  - [ ] Resolver `assets` mediante `AssetService` (MinIO/S3) pasando `resolveAssetUrl` a `compileUiPackToTheme()`.
  - [ ] Guardar `uiPackId` / `uiPackVersion` en `GameMapVersion` (y override opcional por rol en `PlayerConfigManager`).
  - [x] Importar/exportar packs como `.json` o `.zip` (aprovechando `jszip`, ya instalado en `package.json`) mediante `src/client/ui/UiPackStorage.ts` y el menú visual `src/client/ui/UiPackUploadPanel.ts` (drag & drop, pegado JSON en vivo, descarga de plantilla, validaciones + avisos de sanitización, vista previa de tokens, persistencia local en `localStorage`, accesible desde `PlayerConfigPanel` y desde el botón `📦 Packs` en `HUDConfigEditor`).
  - [ ] (Opcional, solo si algún día hace falta JS de creador) sandbox aislado en `iframe` con `postMessage`, nunca en el DOM principal.

---

## 8. Mapa rápido de destino por archivo

| Archivo actual en `THREE-game` | Destino final | Acción |
|---|---|---|
| `src/client/ui/modules/HUDResponsiveUtils.ts` | `packages/ui-engine/src/layout/` | Mover casi intacto |
| `src/client/ui/modules/HUDLayoutSystem.ts` | `packages/ui-engine/src/layout/` | Mover y tipar en TS |
| `src/client/ui/UIPositionSelector.ts` | `packages/ui-engine/src/layout/` | Mover y aplicar tokens `--vp-*` |
| `src/client/ui/platform/dom.ts` | `packages/ui-engine/src/primitives/` | Mover casi intacto |
| `src/client/ui/viperTheme.ts` + `StudioTokens.ts` + tokens de `platform/styles.ts` | `packages/ui-engine/src/tokens/` | Consolidar en `--vp-*` (+ alias `--viper-*`) |
| `src/client/ui/hudSuppression.ts` | `packages/ui-engine/src/runtime/` | Generalizar con `data-hud-suppressible` |
| `src/client/ui/FloatingTextManager.ts` | `ui-engine/runtime` + `ui-theme-vanilla` | Separar proyección (bridge) de animación/DOM |
| `src/client/ui/modules/VehicleHUD.ts` | `packages/ui-theme-vanilla/src/components/` | Adaptar a `UIComponentDefinition` |
| `src/client/ui/modules/RaceHUD.ts` + `RaceDirectionHUD.ts` | `packages/ui-theme-vanilla/src/components/` | Quitar imports a `checkpoints/` y adaptar a contrato |
| `src/client/paint/PaintHUD.ts` + `FluidMeter.ts` + `PaintHUD.css` | `packages/ui-theme-vanilla/src/components/` | Quitar import a `server/shared/PaintGrid` y adaptar |
| `src/client/vehicles/VehicleStuntTracker.ts` (solo parte DOM) | `packages/ui-theme-vanilla/src/components/` | Extraer `banner.stunt`; la física se queda en `THREE-game` |
| `src/client/ui/GameHUD.ts` | `src/client/ui/GameHUDBridge.ts` + widgets vanilla | Separar adaptador de renderers |
| `src/client/ui/HUDConfigPanel.ts` | `packages/ui-engine/src/editor/` | Reemplazar por editor dirigido por `propsSchema` |
| `src/client/managers/PlayerConfigManager.ts` | Se queda en `THREE-game` | Añade `themeId` y migración de `hudSettings` |
| `src/client/items/InventoryManager.ts` | Se queda en `THREE-game` | Conecta con eventos `selectSlot`/`dropSlot` de `hotbar` |
| `src/client/dev/death-lab/studio/ModuleRegistry.ts` | Se queda en `THREE-game` | Referencia de patrón (`paramSchema` + `cleanup`) |

---

## 9. Registro de progreso (para actualizar en futuras sesiones)

- **2026-12-25:** Plan inicial creado tras completar el merge `150e4ae` en la rama `aparicio`.
- **2026-12-25:** **Fase 0 completada** (`ensureStaminaHUDDefaults` centralizada en `PlayerConfigManager.ts` incluyendo `paintDefaults`, supresión generalizada vía `data-hud-suppressible="true"`, y `updateMobileControls(false)` al activar `profile.hideHUD`). Sin errores TS en archivos tocados. Pendiente ejecutar `npm install` (para actualizar `animejs 4.3.6 → 4.5.0` y `vite 8.0.10 → 8.4.2`) y correr `npm run build`.
- **2026-12-25:** **Fase 1 completada** (`packages/ui-engine` creado en modo TypeScript estricto con prefijo oficial de tokens `--vp-*` + alias de compatibilidad `--viper-*`, `ComponentRegistry`, `ThemeResolver`, `HUDResponsiveUtils`, `HUDLayoutSystem`, `UIPositionSelector`, `dom`, `HUDStage`, `FloatingTextLayer`, `hudSuppression`). Alias `@viper/ui-engine` configurados en `vite.config.ts` y `tsconfig.client.json`; `tsconfig.json` del servidor intacto.
- **2026-12-25:** **Fase 2 completada** (`packages/ui-theme-vanilla` con los 18 componentes bajo `[data-ui-theme="vanilla"]` y tokens `--vp-*`, sin imports hacia `src/client/` ni `server/`). Strict `tsc` y `tsconfig.client.json` sin errores. Alias `@viper/ui-theme-vanilla` configurado en `vite.config.ts` y `tsconfig.client.json`.
- **2026-12-25:** **Fase 3 completada en modo fachada compatible** (`src/client/ui/GameHUDBridge.ts`, `bridgeTypes.ts`, `themeId` en `HUDConfig`/`PlayerConfigManager`, hooks en `InventoryManager` y `PaintSystem`, delegación en `GameHUD`). 0 errores TS en archivos tocados. Queda para después de Fase 4 retirar las ramas DOM legacy y nodos inline de `index.html`.
- **2026-12-25:** **Fase 4 completada** (`packages/ui-engine/src/editor/HUDConfigEditor.ts` dirigido por `propsSchema` + selector de `themeId` en vivo + `engineConfigToLegacyHudSettings()` en `GameHUDBridge.ts` + botón en `PlayerConfigPanel.ts`). Strict `tsc` y `tsconfig.client.json` sin errores. `HUDConfigPanel.ts` se conserva temporalmente hasta validar Fase 5.
- **2026-12-25:** **Fase 5 completada** (`packages/ui-theme-example/` con `minimalAmberTheme` sobrescribiendo solo tokens `--vp-*`, `meter` y `hotbar`, registrado en `GameHUDBridge` y `PlayerConfigPanel`; tests automatizados en `tests/uiComponentEngine.test.mjs` 3/3 verdes). Pendiente solo `npm install` + prueba visual interactiva y, si el usuario lo decide, Fase 6 (extracción a repositorio externo) + limpieza final de `HUDConfigPanel.ts` / nodos legacy.
- **2026-12-25:** **Estandarización CSS-first completada:** añadido `defineVisualComponent()` en `@viper/ui-engine`; reescritos `CounterWidget`, `TimerWidget`, `PromptWidget`, `MeterWidget`, `HotbarWidget`, `StuntBannerWidget` y `FloatingTextWidget` en `packages/ui-theme-vanilla` sin matemática de layout ni timers manuales; documentado en [CREATING_UI_COMPONENTS.md](./CREATING_UI_COMPONENTS.md).
- **2026-12-25:** **Pivote UGC y prototipo `UiPack` completado (Fase 6):** creados `UiPackTypes.ts`, `sanitize.ts`, `validateUiPack.ts` y `compileUiPack.ts` en `packages/ui-engine/src/pack/`; paquete 100% JSON `packages/ui-theme-example/solar-amber.uipack.json` conectado en `GameHUDBridge` (`registerUiPack`/`applyUiPack`) y en `HUDConfigEditor`; añadidos tests en `tests/uiPackCompiler.test.mjs`.
- **2026-12-25:** **Propiedad privada por usuario completada (backend + cliente):** modelos `UiPack`/`UiPackVersion` en Prisma, `server/shared/uiPackRules.ts`, `server/services/UiPackService.ts`, rutas HTTP con ownership estricto, guardia `assertUiPacksUsableForMap` en `MapService`, helpers en `api.ts`, aislamiento por `userId` en `UiPackStorage.ts`, sincronización y etiqueta de privacidad en `UiPackUploadPanel.ts`, tests en `tests/uiPackOwnership.test.mjs` y documentación en [UI_PACK_SECURITY.md](./UI_PACK_SECURITY.md).
