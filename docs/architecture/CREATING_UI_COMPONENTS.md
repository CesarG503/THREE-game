# Guía para crear componentes y temas para el sistema y el HUD

> [Guía de relevo para agentes](UI_COMPONENT_ENGINE_PLAN_HANDOFF.md) · Responsabilidades, ejemplos, migración por fases y pruebas de intercambio.

## Elegir el ámbito

- Botón, modal, radio, badge o editor reutilizable → `@viper/ui-components`. El comportamiento, la accesibilidad y los eventos pertenecen al componente. Usa clases estables y variantes semánticas.
- Colores, bordes, movimiento y presentación global → `@viper/ui-theme-vanilla` u otro tema del servicio. Consulta el [contrato visual](VP_DESIGN_SYSTEM_PLAN.md).
- Widget de partida → `@viper/ui-hud`. Registra su definición en `hudComponents`. La vista previa y la partida usan la misma definición. El CSS específico de Vanilla vive en `styles/vanillaThemeCss.ts`.
- Tema de mapa → `UIThemePack` o [UiPack declarativo](UI_PACK_SECURITY.md). Su alcance es el HUD.

Ejemplo de controles compartidos

```ts
import { createVpBadge, createVpRadio } from "@viper/ui-components";

const status = createVpBadge({ text: "Listo", tone: "success", size: "compact", icon: "check" });
const option = createVpRadio({ name: "quality", value: "high", ariaLabel: "Alta" });
```

La aplicación instala el tema antes de montar pantallas. En una página de prueba aislada instala también el tema. El resto de la guía se centra en widgets HUD.

---

## 1. Regla de oro: separa estilo, motor y datos

| Capa | Qué va aquí | Qué NO va aquí |
|---|---|---|
| **CSS del tema** (`[data-ui-theme="..."]`) | Colores (`var(--vp-*)`), fuentes, espaciados, bordes, escalado responsivo (`clamp()`, `em`, `vmin`, `cqw`/`cqh`) y animaciones (`transition`, `@keyframes`). | Lógica de juego o timers. |
| **Componente (`.ts`)** | Plantilla HTML mínima + `render()` que mapea `state` y `props` al DOM (textos, iconos, clases, variables CSS como `--vp-pct`). | `scaleHUDValue`, `fitLength`, `window.setTimeout` para animaciones, `document.getElementById`, imports a `src/client/` o `server/`. |
| **Motor (`@viper/ui-engine/core`)** | Posicionamiento, capas (`layerOrder`), anclajes (`hudAnchors`), restricciones al viewport, `configure()`, `setVisible()`, `destroy()`, drag & drop. | Estilos concretos de un juego o tema. |
| **Bridge del juego (`GameHUDBridge.ts`)** | Escuchar eventos de Three.js / personaje / física y llamar `stage.updateInstance(id, estadoPlano)`. | Renderizado DOM. |

### ¿Cuándo SÍ se justifica matemática en JS?
El componente puede calcular datos derivados y normalizar su estado. Para geometría visual usa CSS siempre que sea suficiente. Ejemplos de gráficos procedurales que necesitan cálculo en JavaScript
- Física de fluido en `<canvas>` (`FluidMeter.ts`).
- Geometría de aguja/arco SVG en diales (`VehicleGauges.ts`).
- Rotación angular continua por frame (flecha de `race.direction`).

Para **contadores, barras, inventarios, temporizadores, avisos, prompts y texto flotante**, todo se resuelve con **CSS + `defineVisualComponent()`**.

---

## 2. Crear un componente en 3 pasos con `defineVisualComponent`

### Paso 1 — Define las clases en el CSS de tu tema
Usa tokens **`--vp-*`** y limita los estilos del HUD al tema activo y sus descendientes. Este ejemplo corresponde a un pack de confianza incluido por el proyecto. Los archivos de creador siguen la [ruta declarativa](UI_PACK_SECURITY.md).

```css
@keyframes miPop {
  0%   { transform: scale(1); }
  50%  { transform: scale(1.18); }
  100% { transform: scale(1); }
}

:where([data-ui-theme="mi-tema"], [data-ui-themes~="mi-tema"]) .mi-counter {
  display: flex;
  align-items: center;
  gap: var(--vp-space-2);
  padding: clamp(5px, 1vmin, 8px) clamp(9px, 2vmin, 16px);
  font-size: clamp(14px, 2.2vmin, 20px);
  background: var(--vp-panel);
  border: 1px solid var(--vp-border);
  border-radius: var(--vp-radius-lg);
  color: var(--vp-accent);
}
:where([data-ui-theme="mi-tema"], [data-ui-themes~="mi-tema"]) .mi-counter img {
  width: 1.2em;
  height: 1.2em;
  object-fit: contain;
}
:where([data-ui-theme="mi-tema"], [data-ui-themes~="mi-tema"]) .mi-counter.is-pulse {
  animation: miPop 180ms var(--vp-ease);
}
```

### Paso 2 — Crea el componente `.ts` usando `defineVisualComponent`
`defineVisualComponent` gestiona automáticamente `defaultProps`, re-render al llamar `configure()`, `setVisible()`, `destroy()`, cache de `data-ref` y el helper `pulse()`:

```ts
import { defineVisualComponent } from "@viper/ui-engine/core";

export interface CounterState {
  label?: string;
  iconUrl: string;
  count: number;
}

export interface CounterProps extends Record<string, unknown> {
  showLabel: boolean;
}

export const counterDefinition = defineVisualComponent<CounterState, CounterProps>({
  type: "counter",              // Contrato semántico (ej. "meter", "hotbar", "counter")
  label: "Contador de Recurso", // Nombre visible en el editor
  category: "core",
  className: "mi-counter",
  hideMode: "display",
  template: `
    <img data-ref="icon" alt="" />
    <span data-ref="label"></span>
    <strong data-ref="value"></strong>
  `,
  defaultProps: { showLabel: false },
  previewState: { label: "Fuego", iconUrl: "/assets/textures/fuego.png", count: 42 },
  propsSchema: [
    { key: "showLabel", label: "Mostrar etiqueta", type: "boolean", group: "style" },
  ],
  render({ state, props, ref, pulse, mode }) {
    const icon = ref<HTMLImageElement>("icon");
    if (icon && state.iconUrl && icon.getAttribute("src") !== state.iconUrl) icon.src = state.iconUrl;

    const label = ref("label");
    if (label) {
      label.textContent = state.label ?? "";
      label.style.display = props.showLabel ? "" : "none";
    }

    const value = ref("value");
    if (value && value.textContent !== String(state.count)) {
      value.textContent = String(state.count);
      if (mode === "live") pulse(); // Reproduce @keyframes sin setTimeout
    }
  },
});
```

### Paso 3 — Inclúyelo en tu `UIThemePack`
```ts
import type { UIThemePack } from "@viper/ui-engine/core";
import { counterDefinition } from "./CounterWidget";
import { MI_TEMA_CSS } from "./styles";

export const miTema: UIThemePack = {
  id: "mi-tema",
  label: "Mi Tema",
  extends: "vanilla",           // Hereda automáticamente todo lo que no sobrescribas
  tokens: {
    "--vp-accent": "#f59e0b",
    "--vp-radius": "2px",
  },
  styles: MI_TEMA_CSS,
  components: {
    counter: counterDefinition, // Solo reemplazas lo que quieras cambiar
  },
};
```

Un `UIThemePack` modifica únicamente el HUD. Los cambios de identidad del servicio se registran mediante `SystemTheme` desde código de confianza.

## 3. Ejemplos de referencia en el repositorio

- **Componentes declarativos estándar (cero matemática):**
  - [CounterWidget.ts](../../packages/ui-hud/src/components/CounterWidget.ts) — `defineVisualComponent` + `pulse()` + CSS `clamp()`.
  - [TimerWidget.ts](../../packages/ui-hud/src/components/TimerWidget.ts) — variantes por clase CSS (`.vp-timer--style1/2/3`).
  - [PromptWidget.ts](../../packages/ui-hud/src/components/PromptWidget.ts) — anillo SVG animado solo con CSS (`--vp-progress`).
  - [MeterWidget.ts](../../packages/ui-hud/src/components/MeterWidget.ts) — 4 variantes (`bar`, `circle`, `hearts`, `simple`) con `--vp-pct` y `--vp-ratio`.
  - [HotbarWidget.ts](../../packages/ui-hud/src/components/HotbarWidget.ts) — CSS grid + `freeLayout` + eventos `emit("selectSlot" / "dropSlot")`.
  - [FloatingTextWidget.ts](../../packages/ui-hud/src/components/FloatingTextWidget.ts) — limpieza en `animationend` (sin timers).
- **Excepciones procedurales válidas:**
  - [VehicleGauges.ts](../../packages/ui-hud/src/components/VehicleGauges.ts) — dial SVG con aguja y arco progresivo.
  - [FluidMeter.ts](../../packages/ui-hud/src/components/FluidMeter.ts) — simulación de fluido en `<canvas>`.
- **Tema de ejemplo mínimo con fallback:**
  - [Registro de Vanilla](../../packages/ui-theme-vanilla/src/index.ts) y [resolución de herencia](../../packages/ui-engine/src/registry/ThemeResolver.ts).

---

## 4. Checklist antes de dar por listo un componente

- [ ] No usa `document.getElementById` ni selectores globales fuera de `el`.
- [ ] No importa nada de `src/client/` ni de `server/`.
- [ ] Los colores, fuentes, bordes y radios salen de `var(--vp-*)`.
- [ ] Los tamaños/animaciones están en CSS (`clamp()`, `em`, `cqw`/`cqh`, `@keyframes`).
- [ ] Define `previewState` realista y `propsSchema` solo con las opciones que el diseñador necesita tocar.
- [ ] Pasa `tsc` estricto en su paquete (`npx tsc -p packages/<tu-tema>/tsconfig.json --noEmit`).
