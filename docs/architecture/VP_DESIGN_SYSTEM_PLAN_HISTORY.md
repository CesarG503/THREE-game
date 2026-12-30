> Archivo histórico del primer ciclo. Las rutas, tareas y estados siguientes son una instantánea anterior. Consultar el [plan vigente](VP_DESIGN_SYSTEM_PLAN.md) antes de trabajar.

# Plan de Arquitectura: Sistema de Diseño `--vp-*` Unificado

> **Propósito de este documento:** servir como guía ejecutable tanto para **personas** como para **agentes futuros** para convertir `--vp-*` en el **estilo y librería de primitivas UI reciclables de todo el sistema** (Plataforma, Studio, overlays, modales, pantallas y HUD vanilla), manteniendo los `UiPack` de usuario estrictamente aislados al **HUD in-game**.

---

## 1. Decisión de Arquitectura (Separación de Responsabilidades)

| Capa | Quién la define | Dónde aplica | Mecanismo |
| :--- | :--- | :--- | :--- |
| **`UiPack` de experiencia** | Creadores de mapas (JSON/HTML/CSS) | **Solo HUD in-game** (`HUDStage`) | Acotado por `[data-ui-theme="<id>"]` / `[data-ui-themes~="<id>"]`; nunca toca Plataforma ni Studio |
| **Sistema de Diseño `--vp-*`** | Plataforma (`THREE-game` / `@viper/ui-engine`) | **Todo el sistema**: Plataforma, Studio, Dockview, modales, overlays, pantallas de muerte/carga, `AuthScreen`, `LobbyScreen`, `EmoteWheel`, HUD vanilla | Tokens globales `:root { --vp-* }` + hoja de estilos `.vp-*` + primitivas DOM reciclables |

**Regla de oro:** ningún `UiPack` de usuario puede alterar colores, tipografía, bordes ni layout del Studio, la plataforma, los modales ni los overlays del sistema. Todo componente interno del proyecto consume únicamente `--vp-*` y reutiliza las clases/primitivas `.vp-*`.

Documentos relacionados:
- [UI_COMPONENT_ENGINE_PLAN.md](UI_COMPONENT_ENGINE_PLAN.md) — motor headless de HUD y compilador de `UiPack` (Fases 0–6).
- [UI_PACK_SECURITY.md](UI_PACK_SECURITY.md) — propiedad privada por `ownerId`, validaciones y límites de `UiPack`.
- [CREATING_UI_COMPONENTS.md](CREATING_UI_COMPONENTS.md) — estándar CSS-first para widgets HUD con `defineVisualComponent`.

---

## 2. Estado Actual del Repositorio (Base verificada)

### Fuentes de tokens duplicadas hoy
| Archivo | Importadores | Problema actual |
| :--- | :--- | :--- |
| `packages/ui-engine/src/tokens/index.ts` (`VP_VANILLA_TOKENS`) | Motor HUD y `UiPack`s | **Ya es la fuente más completa**, pero faltan algunos tokens de `StudioTokens` (bordes intermedios, fondos semánticos, escala de texto `xs..title`, `accentHover`) |
| `src/client/ui/platform/styles.ts` (`injectPlatformStyles`) | **2** (`AuthScreen.ts`, `LobbyScreen.ts`) | Redefine su propio `:root { --vp-* }` (subconjunto) |
| `src/client/ui/studio/StudioTokens.ts` (`StudioTokens`) | **17** archivos de Studio / Editores | Exporta hex fijos en JS en lugar de `var(--vp-*)` |
| `src/client/ui/viperTheme.ts` (`ensureViperTheme`) | **4** (`ScreenExperiencePlayer.ts`, `EmoteStudio.ts`, `EmoteWheel.ts`, `DeathScreen.ts`) | Redefine su propio `:root { --viper-* }` (además de `@font-face` de Rajdhani/Inter y clases `.viper-*`) |
| `src/client/ui/studio/dock/studioDockTheme.css` | Dockview del Studio | Hardcodea variables `--dv-*` a hex (`#0f1217`, `#161a22`, `#1c222d`, `#00d2ff`, `#f1f5f9`) en vez de `var(--vp-*)` |

### Helpers DOM duplicados hoy
| Archivo | Importadores | Problema actual |
| :--- | :--- | :--- |
| `src/client/ui/platform/dom.ts` | **2** (`LobbyScreen.ts`, `SolarVisualTimelineEditor.ts`) | Duplicado exacto de `packages/ui-engine/src/primitives/dom.ts` |

### Inventario de clases `.vp-*` que YA existen en `platform/styles.ts` (evitar colisiones)
Ya existen **75 clases `.vp-*`**, entre ellas:
- **Layout/Shell:** `.vp-shell`, `.vp-sidebar`, `.vp-rail`, `.vp-topbar`, `.vp-main`, `.vp-content`, `.vp-hero`, `.vp-card-grid`
- **Contenedores/Texto:** `.vp-panel`, `.vp-panel-title`, `.vp-section-title`, `.vp-label`, `.vp-muted`, `.vp-empty`, `.vp-badge`, `.vp-badge-row`, `.vp-status-pill`, `.vp-toast`
- **Botones:** `.vp-primary-btn`, `.vp-secondary-btn`, `.vp-ghost-btn`, `.vp-danger-btn`, `.vp-icon-btn`, `.vp-nav-btn`
- **Formularios:** `.vp-form`, `.vp-fieldset`, `.vp-input`, `.vp-textarea`, `.vp-search`, `.vp-toggle-row`

> **Importante para Fase B:** reutilizar y extender estas clases existentes (no inventar nombres paralelos incompatibles como `.vp-btn` que dupliquen `.vp-primary-btn` / `.vp-secondary-btn`, o si se agrega `.vp-btn`, mantener alias claros).

### Estado de los consumidores de `StudioTokens` (17 archivos)
`ExperienceModeEditor.ts`, `DeathScreenEditor.ts`, `studio/dock/studioDockTheme.css`, `studio/MotionCodePanel.ts`, `screens/ScreenPresetEditor.ts`, `screens/ScreenCards.ts`, `deathEditor/TrackTimeline.ts`, `deathEditor/LandscapePicker.ts`, `deathEditor/ProPanel.ts`, `screens/ScreenBasicPanel.ts`, `studio/StudioBackgroundManager.ts`, `deathEditor/PhaseList.ts`, `deathEditor/BasicPanel.ts`, `deathEditor/ParamInspector.ts`, `screens/MotionQuickEditor.ts`, `studio/StudioGraphEditor.ts`, `studio/StudioCommandPalette.ts`.

---

## 3. Tokens a consolidar en `VP_VANILLA_TOKENS` (Fase A)

Agregar a `packages/ui-engine/src/tokens/index.ts` (manteniendo todos los `--vp-*` actuales intactos):

| Token nuevo | Valor base | Origen |
| :--- | :--- | :--- |
| `--vp-border-subtle` | `#1c222d` | `StudioTokens.colors.borderSubtle` |
| `--vp-border-normal` | `#283141` | `StudioTokens.colors.borderNormal` |
| `--vp-border-hover` | `#3d495d` | `StudioTokens.colors.borderStrong` |
| `--vp-accent-hover` | `#38bdf8` | `StudioTokens.colors.accentHover` |
| `--vp-success-bg` | `rgba(0, 211, 138, 0.12)` | `StudioTokens.colors.successBg` (alineado a `--vp-success`) |
| `--vp-warning-bg` | `rgba(245, 158, 11, 0.12)` | `StudioTokens.colors.warningBg` |
| `--vp-danger-bg` | `rgba(255, 65, 93, 0.12)` | `StudioTokens.colors.dangerBg` (alineado a `--vp-danger`) |
| `--vp-text-xs` | `10px` | `StudioTokens.typography.sizeXs` |
| `--vp-text-sm` | `11px` | `StudioTokens.typography.sizeSm` |
| `--vp-text-md` | `12px` | `StudioTokens.typography.sizeMd` |
| `--vp-text-lg` | `13px` | `StudioTokens.typography.sizeLg` |
| `--vp-text-xl` | `15px` | `StudioTokens.typography.sizeXl` |
| `--vp-text-title` | `18px` | `StudioTokens.typography.sizeTitle` |
| `--vp-shadow-accent` | `0 0 12px color-mix(in srgb, var(--vp-accent) 30%, transparent)` | `StudioTokens.shadows.accentGlow` |

> **Nota sobre compatibilidad:** los alias `--viper-*` en `VP_COMPAT_ALIASES_CSS` ya cubren `viperTheme.ts`. En `StudioTokens.ts` **no** cambiamos nombres de propiedades JS — solo sus valores pasan a `var(--vp-*)` — así los 17 consumidores adoptan `--vp-*` sin editar ninguno.

> **Advertencia verificada (7 concatenaciones hex en JS):** los siguientes usos concatenan sufijos de opacidad hex y **deben migrarse a `color-mix(in srgb, var(--vp-*) XX%, transparent)`** (o a los tokens `--vp-*-border`) al convertir `StudioTokens.ts` a `var(--vp-*)`:
> - `src/client/ui/screens/ScreenPresetEditor.ts`: líneas `572` (`warning` + `55`), `703` (`success` + `88`), `736` (`danger` + `66`), `1009` (`warning` + `44`), `1120` (`warning` + `66`).
> - `src/client/ui/screens/ScreenBasicPanel.ts`: líneas `361` (`danger` + `66`), `755` (`danger` + `66`).

---

## 4. Invariantes Obligatorias

1. **Prefijo canónico único:** `--vp-*` para todo token nuevo del sistema (no crear `--ui-*` ni nuevos `--viper-*`).
2. **Aislamiento de `UiPack`:** nunca aplicar `applyThemeTokens()` de un `UiPack` de usuario sobre `:root` / `document.documentElement`; los tokens de usuario solo se aplican al contenedor de `HUDStage` (y al preview de `HUDConfigEditor`).
3. **`packages/ui-engine` sin imports hacia `src/client/` ni `server/`** y compatible con `strict: true`, `noUncheckedIndexedAccess: true`, `verbatimModuleSyntax: true`.
4. **Cero colores hex duplicados en `platform/styles.ts`, `viperTheme.ts` o `studioDockTheme.css`** una vez terminada la Fase A (solo `VP_VANILLA_TOKENS` define la paleta base; los `@font-face` y la estructura de layout se quedan en sus archivos).
5. **Reconstruir grafo tras editar código:** ejecutar `graphify update .` al final de cada fase.

---

## 5. Checklist de Fases

### Fase A — Unificación de Tokens y Primitivas Base *(completada)*
- [x] Verificar con `rg` si algún consumidor de `StudioTokens` concatena hex (ej. `` `${StudioTokens.colors.*}44` ``) o los usa en Canvas/WebGL (corregidas las 7 concatenaciones en `ScreenPresetEditor.ts` y `ScreenBasicPanel.ts` usando `color-mix(...)`).
- [x] Agregar los tokens faltantes de la Sección 3 en [packages/ui-engine/src/tokens/index.ts](file:///home/mixgyt/Desarrollo/Js/THREE-game/packages/ui-engine/src/tokens/index.ts).
- [x] Actualizar [src/client/ui/platform/styles.ts](file:///home/mixgyt/Desarrollo/Js/THREE-game/src/client/ui/platform/styles.ts):
  - Eliminar el bloque `:root { --vp-... }` duplicado.
  - Llamar a `injectBaseTokens()` de `@viper/ui-engine` dentro de `injectPlatformStyles()`.
- [x] Actualizar [src/client/ui/studio/StudioTokens.ts](file:///home/mixgyt/Desarrollo/Js/THREE-game/src/client/ui/studio/StudioTokens.ts):
  - Llamar a `injectBaseTokens()` (seguro en entornos sin `document`).
  - Reemplazar los valores string de `colors`, `spacing`, `radii`, `typography`, `shadows` por `var(--vp-*)`.
- [x] Actualizar [src/client/ui/studio/dock/studioDockTheme.css](file:///home/mixgyt/Desarrollo/Js/THREE-game/src/client/ui/studio/dock/studioDockTheme.css):
  - Mapear las variables `--dv-*` y `focus-visible` a `var(--vp-*)` con fallback seguro.
- [x] Actualizar [src/client/ui/viperTheme.ts](file:///home/mixgyt/Desarrollo/Js/THREE-game/src/client/ui/viperTheme.ts):
  - Eliminar el bloque `:root { --viper-... }` duplicado.
  - Llamar a `injectBaseTokens({ includeCompatAliases: true })` dentro de `ensureViperTheme()`, conservando `@font-face` y las clases `.viper-*`.
- [x] Actualizar [src/client/ui/platform/dom.ts](file:///home/mixgyt/Desarrollo/Js/THREE-game/src/client/ui/platform/dom.ts):
  - Re-exportar los 7 helpers desde `@viper/ui-engine` (compatibles con los alias actuales de `vite.config.ts` y `tsconfig.client.json`).
- [x] Agregar prueba de regresión (`tests/vpDesignTokens.test.mjs`).
- [x] Verificar con:
  - `npx tsc -p packages/ui-engine/tsconfig.json --noEmit` (más `ui-theme-vanilla` y `ui-theme-example`) — OK
  - `node --test tests/vpDesignTokens.test.mjs tests/uiComponentEngine.test.mjs tests/uiPackCompiler.test.mjs tests/uiPackOwnership.test.mjs` — 22/22 OK
  - `npm run build` — OK (`✓ built in 357ms`)
  - `graphify update .` — OK

### Fase B — Kit de Estilos y Primitivas Reciclables `.vp-*` *(completada)*
- [x] Crear `packages/ui-engine/src/system/` (exportado en `packages/ui-engine/package.json` como `./system` y re-exportado desde `packages/ui-engine/src/index.ts` para consumo directo vía `@viper/ui-engine`):
  - [vpSystemCss.ts](file:///home/mixgyt/Desarrollo/Js/THREE-game/packages/ui-engine/src/system/vpSystemCss.ts): hoja CSS global (`injectVpSystemStyles()`) con componentes reutilizables respetando los nombres existentes de `platform/styles.ts`:
    - **Contenedores / Overlays / Modales:** `.vp-surface`, `.vp-panel`, `.vp-panel-title`, `.vp-card`, `.vp-divider`, `.vp-empty`, `.vp-toast`, `.vp-overlay`, `.vp-modal`, `.vp-modal-header`, `.vp-modal-title`, `.vp-modal-subtitle`, `.vp-modal-body`, `.vp-modal-footer`.
    - **Controles:** `.vp-btn` (`--primary`, `--accent`, `--secondary`, `--ghost`, `--danger`, `--icon`, `--sm`, `--xs`) + aliases existentes (`.vp-primary-btn`, `.vp-secondary-btn`, `.vp-danger-btn`, `.vp-ghost-btn`, `.vp-icon-btn`), `.vp-field`, `.vp-field-label`, `.vp-field-hint`, `.vp-input`, `.vp-textarea`, `.vp-select`, `.vp-range`, `.vp-toggle-row`.
    - **Navegación y feedback:** `.vp-tabs` / `.vp-tab`, `.vp-badge` (`.dark`, `--sm`, `--accent`, `--success`, `--warning`, `--danger`, `--muted`), `.vp-callout` (`--accent`, `--success`, `--warning`, `--danger`).
  - [components.ts](file:///home/mixgyt/Desarrollo/Js/THREE-game/packages/ui-engine/src/system/components.ts): fábricas DOM tipadas y ligeras (`createVpButton`, `createVpBadge`, `createVpCallout`, `createVpField`, `createVpTabs`, `createVpModal`).
- [x] Deduplicar [src/client/ui/platform/styles.ts](file:///home/mixgyt/Desarrollo/Js/THREE-game/src/client/ui/platform/styles.ts) (`injectVpSystemStyles()`, -120 líneas de CSS repetido).
- [x] Catálogo rápido documentado abajo (Sección 5.1).

#### 5.1 Catálogo Rápido (`import { ... } from "@viper/ui-engine"`)
| Primitiva | Uso | Notas |
| :--- | :--- | :--- |
| `injectVpSystemStyles()` | Inyecta tokens `--vp-*` y hoja global `.vp-*` una sola vez | Seguro en Node/tests sin `document.head` |
| `createVpButton(opts)` | Botones `primary` / `accent` / `secondary` / `ghost` / `danger` / `icon`, tamaños `md` / `sm` / `xs` | Focus ring `--vp-border-focus`, estado `:disabled` |
| `createVpBadge(opts)` | Etiquetas/estados (`accent`, `success`, `warning`, `danger`, `muted`, `neutral`, `size: "sm"`) | Compatible con `.vp-badge.dark` |
| `createVpCallout(opts)` | Avisos, errores y banners informativos con título opcional | Tonos `accent`, `success`, `warning`, `danger` |
| `createVpField(opts)` | Etiqueta + control (`input`/`select`/`textarea`) + pista opcional | Layout vertical uniforme |
| `createVpTabs(opts)` | Barra de pestañas con `role="tablist"`, badges opcionales y `setActive()`/`getActive()` | Estado activo `.is-active` |
| `createVpModal(opts)` | Overlay + diálogo modal con cierre idempotente (`Esc`, backdrop y botón `✕`) | Limpia listener de teclado en `close()` |
| `createVpIcon(name, opts)` | Iconos Solar offline (`bold`, `bold-duotone`, `linear`) por alias tipado | `setVpIconStyle(style)` actualiza todos los iconos no fijados en vivo |
| `createVpItemCard(opts)` | Tarjeta/botón tintado automáticamente por `color` (`--vp-item-accent`) | Soporta imagen o icono Solar, `selected`, swatch, `draggable` y teclado |
| `resolveVpAccentColor(c)` / `applyVpItemAccent(el, c)` | Normaliza colores `0xRRGGBB` / CSS y aplica `--vp-item-accent` a cualquier elemento | Reutilizable con `.vp-accent-tinted` o `.vp-item-card` |

### Fase C — Adopción Gradual en Modales, Overlays y Studio *(en curso)*
Orden sugerido (de menor riesgo a mayor superficie):
1. [x] `src/client/ui/UiPackUploadPanel.ts` — migrado a `createVpModal`, `createVpTabs`, `createVpButton`, `createVpBadge`, `createVpCallout`, `.vp-card`, `.vp-empty` y `.vp-textarea`.
2. [x] `packages/ui-engine/src/editor/HUDConfigEditor.ts` — chrome migrado a `injectVpSystemStyles()`, `.vp-modal`, `.vp-modal-header`, `.vp-modal-title`, `.vp-modal-footer`, `.vp-select` y `createVpButton` (manteniendo `previewArea` aislado).
3. [x] `src/client/ui/PlayerConfigPanel.ts` y `src/client/ui/GameConfigPanel.ts` — unificados sobre [configPanelStyles.ts](file:///home/mixgyt/Desarrollo/Js/THREE-game/src/client/ui/configPanelStyles.ts), `createVpTabs`, `createVpButton`, `createVpBadge`, `.vp-card`, `.vp-config-row`, `.vp-config-sidebar`, `.vp-input`, `.vp-select` y `.vp-modal` (además se limpiaron las referencias implícitas a `ui-theme-example` / `minimal-amber` / `solar-amber`, dejando solo `vanilla` integrado).
4. [ ] Overlays de experiencia (`EmoteWheel.ts`, `ConstructionMenu.ts`) y paneles de Studio conforme se editen.

---

## 6. Instrucción de Arranque Rápido para un Agente Futuro

Si el usuario pide **"empieza la Fase A"** (o continuar este plan):
1. Revisa el estado de las casillas en la Sección 5.
2. Verifica con `rg -n "StudioTokens\." src/client/` cualquier uso que manipule hex en JS/Canvas antes de editar `StudioTokens.ts`.
3. Ejecuta las tareas de la **Fase A** en orden, corre las 4 verificaciones listadas al final de la Fase A, marca los checkboxes `[x]` en este documento y actualiza el grafo con `graphify update .`.
