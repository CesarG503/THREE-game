# Guía de relevo para la migración de UI y los temas intercambiables

Empieza aquí si vas a migrar una pantalla, crear un control, ampliar Vanilla o integrar otro tema. El objetivo es que el administrador pueda cambiar la identidad del servicio sin editar las pantallas, alterar datos del mapa ni perder el trabajo abierto. El creador de una experiencia conserva el control de su HUD.

**Integración de main en aparicio (2026-12-29).** Se mantiene el gestor global con Vanilla Toon y el editor HUD por rol. Los menús ya unificados siguen usando las primitivas compartidas. El editor de partida incorpora Cámaras, el grafo de secuencias y los perfiles de servidor. La biblioteca admite miniaturas, recientes y versiones. El inventario inicial copia objetos de la barra del motor y admite hasta diez ranuras.

El tema del servicio agrupa también los estilos de plataforma, descubrimiento, creadores, social, entorno, biomas, cámaras, ciclos, portales, grupos y ajustes de aparición, áreas aleatorias, secuencias e inventario inicial. Al revisar las nuevas superficies, los paneles de armas (`SwordPanel`, `SkillSlots`, `VortexSettings`, `RiftPanel`) ya usan `combatPanelsCss.ts`; solo quedan estilos locales en combate en vivo y temporizadores. Conserva los colores de datos del mapa y comprueba cada flujo antes de dar por cerrada su revisión visual.

| Para trabajar en… | Lectura |
| --- | --- |
| Una tarea nueva | [Inicio y diagnóstico](#inicio-y-diagnóstico) · [Responsabilidades](#responsabilidades) |
| Un menú existente | [Migrar una pantalla](#migrar-una-pantalla) · [Catálogo](#catálogo-de-controles) |
| Una variante o una fábrica | [Crear componentes](#crear-componentes) |
| El tema del servicio | [Integrar otro tema](#integrar-otro-tema) · [Publicación](#publicación-administrativa-pendiente) |
| Widgets, editor o paquetes de usuario | [HUD y experiencias](#hud-y-experiencias) |
| Evolución futura | [Hoja de ruta futura](#hoja-de-ruta-futura-post-migración) · [Pruebas](#pruebas-y-criterios-de-aceptación) · [Entrega](#entrega-al-siguiente-agente) |

El [plan de arquitectura](UI_COMPONENT_ENGINE_PLAN.md) registra el avance por fase. El [plan visual](VP_DESIGN_SYSTEM_PLAN.md) recoge las decisiones de diseño. La [guía de componentes](CREATING_UI_COMPONENTS.md) profundiza en el HUD. [Seguridad de UiPacks](UI_PACK_SECURITY.md) define el límite de confianza. Los documentos que terminan en `_HISTORY.md` describen etapas anteriores.

## Inicio y diagnóstico

1. Lee `AGENTS.md` y la guía local `.agents/skills/graphify/SKILL.md`. Consulta el grafo antes de buscar en el código. Si falta `graphify-out/graph.json`, ejecuta `graphify update .` desde la raíz. Para UI usa también `.agents/skills/vp-ui-system/SKILL.md` y para HUD `.agents/skills/vp-hud-design/SKILL.md`.
2. Sigue el recorrido desde la entrada que abre el usuario hasta el último generador de DOM. Incluye los paneles que aparecen al seleccionar un objeto, al cambiar una opción o al abrir un modal.
3. Contrasta las rutas con los imports actuales. Puede haber símbolos duplicados en `public/js` y rutas históricas en el grafo. Resuelve las lagunas leyendo los archivos concretos. Revisa `git status --short` antes de editar y conserva los cambios en curso.
4. Reproduce el estado inicial y anota qué debe sobrevivir al cambio de tema. Define antes de editar cómo comprobarlo.

Consultas útiles desde la raíz. Cambia los símbolos según la tarea.

```sh
graphify query "GameConfigPanel createAddBtn createVpButton" --budget 600
graphify outline src/client/ui/ConstructionMenu.ts
graphify callers createVpButton
graphify query "GameHUDBridge HUDStage ThemeResolver" --budget 700
graphify tests ThemeManager
```

Ejemplos de recorridos reales

- Config. Partida → [GameConfigPanel.createAddBtn](../../src/client/ui/GameConfigPanel.ts) → [createVpButton](../../packages/ui-components/src/system/components.ts) → [reglas de botones](../../packages/ui-theme-vanilla/src/styles/systemCss.ts). La cuadrícula se define en [configPanelCss.ts](../../packages/ui-theme-vanilla/src/styles/configPanelCss.ts).
- Lógica interactiva → [ConstructionMenu](../../src/client/ui/ConstructionMenu.ts) crea el árbol → [LogicSystem.renderPanel](../../src/client/managers/LogicSystem.ts) delega en [editores especializados](../../src/client/ui/logic_items/) → [logicCss.ts](../../packages/ui-theme-vanilla/src/styles/logicCss.ts). Prueba una selección y un cambio de propiedad que vuelva a crear los campos.
- Guardar / Cargar → [MapSaveLoad](../../src/client/ui/MapSaveLoad.ts) compone controles y llama a [GameEditor](../../src/client/core/GameEditor.ts) y [mapRuntime](../../src/client/platform/mapRuntime.ts). [mapSaveLoadCss.ts](../../packages/ui-theme-vanilla/src/styles/mapSaveLoadCss.ts) presenta el JSON. Filtrar la vista conserva el mapa completo para editar y guardar.

## Responsabilidades

Decide según lo que tendría que cambiar al sustituir Vanilla. Una acción puede atravesar varias capas. Separa sus partes antes de elegir archivos.

| Pregunta | Propietario | Ejemplo y límite |
| --- | --- | --- |
| ¿Define un contrato general, resuelve temas, valida packs o administra montaje y layout del HUD? | [@viper/ui-engine/core](../../packages/ui-engine/src/core.ts) | Registro, ciclo de vida, resolución de temas y utilidades DOM. Evita dependencias del juego, de las fábricas y de la paleta. |
| ¿Es un control que podría aparecer en dos pantallas con datos distintos? | [@viper/ui-components](../../packages/ui-components/src/index.ts) | DOM, etiquetas, teclado, estados, callbacks, selector de posición y editor HUD. Expone clases y propiedades estables. |
| ¿Es un indicador o control de partida con estado, esquema y vista previa? | [@viper/ui-hud](../../packages/ui-hud/src/index.ts) | Definición, cálculo funcional, eventos y muestra de editor. Recibe estado plano del cliente. |
| ¿Determina cómo se ve algo? | [@viper/ui-theme-vanilla](../../packages/ui-theme-vanilla/src/system.ts) o el tema alternativo | Paleta, tipografía, geometría visual, fondos, bordes, iconografía visual, sombras, animación y adaptación por ancho. |
| ¿Conoce la sala, el mapa, el inventario, las entidades o una petición de red? | [Cliente](../../src/client/ui/) y sus servicios | El cliente selecciona el contenido, ordena acciones, conecta eventos, conserva el estado de la pantalla y limpia sus recursos. |
| ¿Es una decisión de autorización, propiedad o publicación? | Servidor | Comprobar permisos y validar datos de entrada. Ocultar un botón solo cambia la presentación. |
| ¿Es personalización del creador o del jugador? | Modelo y almacenamiento de ese ámbito | Color de material, escala de objeto, posición del HUD y opciones de un mapa deben sobrevivir al cambio de tema. |

### Reglas para casos mixtos

- **Color.** El control comunica peligro, éxito, selección o un acento. El tema elige su representación. El valor de una luz, la pintura de un equipo o un color escogido por el creador son datos. Distingue ese valor del borde que lo rodea.
- **Tamaño.** Un porcentaje de energía, una coordenada de anclaje o el tamaño de un canvas ligado a la cámara son funcionales. El radio, el espaciado, la altura visual y el número de columnas a cada ancho corresponden al CSS. Las restricciones de posición del HUD pertenecen al motor.
- **Estado.** La aplicación determina si se puede guardar. El componente refleja `disabled` y emite la acción. Vanilla decide el aspecto deshabilitado. Para selección persistente usa la semántica apropiada, por ejemplo `aria-pressed` en un botón conmutable.
- **Contenido renderizado fuera de CSS.** Un canvas o material de Three.js necesita leer los tokens resueltos de su contenedor, convertirlos a un formato compatible y repintar. [AdvancedWeaponConfigPanel.syncPreviewGrid](../../src/client/ui/AdvancedWeaponConfigPanel.ts) muestra cómo sincronizar al abrir. Un cambio con el panel abierto requiere sincronización adicional. El gestor actual no emite una suscripción de cambio.
- **Compatibilidad.** Los paquetes nuevos importan `@viper/ui-engine/core`. La [entrada histórica](../../packages/ui-engine/src/index.ts) reexporta componentes e instala Vanilla. Usarla dentro de los paquetes puede crear ciclos o activar un tema por accidente. [tokens/core.ts](../../packages/ui-engine/src/tokens/core.ts) conserva alias `--viper-*` para la transición. Usa `--vp-*` en trabajo nuevo.

## Dos recorridos de tema

| | Servicio | Experiencia |
| --- | --- | --- |
| Contrato | `SystemTheme` de confianza | `UIThemePack` en memoria. Archivos de creador en formato `UiPackDocument` |
| Vanilla | [vanillaSystemTheme](../../packages/ui-theme-vanilla/src/system.ts) | [vanillaTheme](../../packages/ui-theme-vanilla/src/index.ts) |
| Gestor | [ThemeManager](../../packages/ui-engine/src/themes/ThemeManager.ts) y su instancia `systemThemes` | [ThemeResolver](../../packages/ui-engine/src/registry/ThemeResolver.ts) dentro de [HUDStage](../../packages/ui-engine/src/runtime/HUDStage.ts) |
| Aplicación | `document.documentElement.dataset.vpSystemTheme` y una hoja `#vp-system-styles` | `data-ui-theme` y `data-ui-themes` en el stage y en la previsualización |
| Persistencia | Pendiente de publicación por el servicio | Mantener la compatibilidad con `hudSettings.themeId`, las instancias, roles y mapas existentes |

El HUD base hereda los tokens globales por CSS. Un pack puede sobrescribirlos localmente. El stage limpia sus anteriores sobrescrituras al cambiar de pack. Copiar el diccionario completo de Vanilla al stage impediría heredar los cambios globales. Los dos registros usan el ID `vanilla` con propósitos independientes. Cambiar el servicio no debe llamar a `stage.setTheme()` ni guardar el mapa.

### Arranque del tema del servicio

**Configuración actual.** `SERVICE_THEME` vale `vanilla`. Para cambiarlo a `minimal`, edita [serviceTheme.ts](../../src/client/serviceTheme.ts). En producción vuelve a compilar y despliega juntos el HTML y los módulos del cliente. El servidor todavía no selecciona el tema por petición.

Antes, el HTML consultaba `localStorage["vp.systemTheme"]` y el cliente guardaba allí el tema después de activarlo. Si la clave conservaba otro tema, los indicadores de carga podían cambiar de aspecto durante el arranque. Se eliminaron la lectura y la escritura. Las claves antiguas se ignoran y no hace falta borrarlas.

1. [Vite](../../vite.config.ts) sustituye `__SERVICE_THEME__` en [index.html](../../index.html). El atributo `data-vp-system-theme` permite aplicar desde el primer render los estilos de `#loading` y `#viper-route-loading`.
2. [main.ts](../../src/client/main.ts) importa primero [themeBootstrap.ts](../../src/client/themeBootstrap.ts). Este registra Vanilla antes de Minimal porque Minimal hereda de Vanilla. Activa el mismo `SERVICE_THEME` sin leer el atributo del DOM.
3. `ThemeManager` monta los tokens y estilos en `#vp-system-styles`. `injectVpSystemStyles()` asegura el montaje del tema activo. En una página aislada importa el instalador antes de crear controles.

**Alcance de DevTools.** El cliente incluye ambos temas. Quien tenga acceso a la instancia de `systemThemes` puede activar localmente el otro tema. También puede editar el CSS de su pestaña. Estos cambios no publican una configuración ni afectan a otros usuarios. Distribuir solo el tema elegido y sus dependencias es una opción futura. Minimal necesita la base de Vanilla.

**Verificación realizada.** Pasaron `npm run typecheck` y `node --test tests/uiComponentEngine.test.mjs`. En una comprobación con Vite se verificó por separado para Vanilla y Minimal que el atributo del HTML transformado coincide con el tema activado por el módulo. Falta observar el primer render en navegador.

**Prueba manual pendiente para cada tema**

- Guarda en `vp.systemTheme` el ID del tema contrario desde DevTools. Desactiva la caché y simula una red lenta.
- Recarga la portada y abre directamente `/play/<id>` y `/editor/<id>` con una experiencia válida. Comprueba que ningún indicador muestra el tema contrario antes de aparecer la pantalla.
- Comprueba que la clave permanece intacta y que existe una sola hoja `#vp-system-styles`. Repite sin la clave y restaura la configuración original al terminar.

## Migrar una pantalla

1. **Delimita el flujo.** Identifica quién construye el contenedor, quién refresca cada sección y qué ocurre al cerrar y reabrir. Haz un inventario de estados vacío, cargando, éxito, error, deshabilitado y dinámico.
2. **Clasifica los estilos encontrados.** Busca paletas, HTML con estilos, `style.cssText`, hojas inyectadas y eventos `mouseover` en las rutas detectadas. Clasifica cada coincidencia como dato, comportamiento, layout funcional o presentación. Documenta los casos que deben conservarse.
3. **Reutiliza el catálogo.** Sustituye controles locales por fábricas o elementos nativos con las clases públicas. Conserva nombres de campos, claves serializadas, callbacks, límites y comportamiento de teclado. Si un color solo distingue un grupo usa acento local.
4. **Extrae la presentación.** Coloca reglas generales en [systemCss.ts](../../packages/ui-theme-vanilla/src/styles/systemCss.ts). Para una pantalla grande crea un módulo en [styles/](../../packages/ui-theme-vanilla/src/styles/) con una constante CSS, impórtala y añádela al arreglo de [system.ts](../../packages/ui-theme-vanilla/src/system.ts). Limita los selectores con una clase propia. Un archivo sin incluir en la composición no llega al navegador.
5. **Conserva la interacción.** Mantén nodos y foco al cambiar el tema. Evita duplicar timers y listeners al reabrir. Limpia observadores y recursos al desmontar. Restaura desplazamiento y selección tras refrescar. Si el control cambia de texto, conserva su icono. Evita que `style.cssText` sobrescriba acentos definidos por la fábrica.
6. **Comprueba superficies secundarias.** Incluye menús desplegables, diálogos añadidos a `body`, formularios condicionales, vista previa, controles en móviles y paneles desplazables. Un diálogo fuera del panel pierde el acento local salvo que se lo pases.
7. **Retira duplicados y registra el corte.** Elimina reglas y handlers visuales obsoletos. Mantén adaptadores mientras tengan consumidores. Apunta en el plan qué flujos comprobaste y cuáles quedan fuera.

### Invariantes CSS y errores ya resueltos

- **Fugas de `platform/styles.ts`:** al montar Auth/Lobby se inyecta una hoja global. Los selectores de shell (`.vp-panel`, `.vp-icon`, `.vp-nav-icon`, `.vp-brand-icon`, `.vp-activity-list`, `.vp-rank-list`, `.vp-activity-item`, `.vp-rank-item`) deben ir acotados bajo `.vp-shell` para no romper Emotes ni el Explorador (`H`).
- **Cascada de `.vp-btn--icon` en `systemCss.ts`:** `.vp-btn--icon` debe declararse **antes** de las variantes semánticas (para que `--danger`, `--secondary`, etc. conserven color/borde; el hover ámbar aplica solo sin otra variante), y `.vp-btn--icon.vp-btn--sm` (`34×34`) / `.vp-btn--icon.vp-btn--xs` (`28×28`) con `padding: 0` deben declararse **después** de `.vp-btn--sm` / `.vp-btn--xs`.
- **Acento indefinido (`--vp-item-accent`):** `.vp-config-group-icon` y `.vp-btn--tinted` mezclan/usan `--vp-item-accent`; define siempre la variable en el contenedor o un fallback CSS (p. ej. `var(--vp-cyan)`) para que no quede transparente.
- **Botones de acción con icono + texto:** evita `flex: 1 1 0; min-width: 0;` en filas de botones como `"Insertar"`. Usa `flex-wrap: wrap; flex: 1 1 auto; min-width: max-content; white-space: nowrap;` y `flex: 0 0 auto` en botones de solo icono.
- **Especificidad frente a `[hidden]`:** si `.vp-config-group` declara `display: flex`, una clase `.pane { display: none; }` con la misma especificidad puede perder por orden. Usa `#panel .pane, #panel .pane[hidden] { display: none; }` y `#panel .pane.is-active:not([hidden]) { display: flex; }`.
- **Gradientes múltiples en JS:** usa `style.background` (no `style.backgroundImage`) cuando un dato incluya posición/tamaño shorthand como `repeating-conic-gradient(...) 50% / 12px 12px`.
- **Hotbar (`vanillaThemeCss.ts`):** `.vp-hotbar-slot-num` y `.vp-hotbar-slot-count` deben mantener `z-index: 2` por encima de `.vp-hotbar-slot-icon` y `.vp-hotbar-slot-label` (`position: relative; z-index: 1`).
- **`.vp-dock-glass`:** se conserva en `systemCss.ts` aunque `EditorExplorer` usa hoy el estilo Toon sólido, para que temas futuros puedan heredar el dock de cristal sin duplicarlo.

## Catálogo de controles

Consulta las firmas exportadas en [system/index.ts](../../packages/ui-components/src/system/index.ts) y su [implementación](../../packages/ui-components/src/system/components.ts). Los ejemplos de esta guía usan las rutas públicas.

| Necesidad | API o clase | Criterio de consistencia |
| --- | --- | --- |
| Acción | `createVpButton`, tamaños `md`, `sm`, `xs` | `primary` o `accent` para destacar, `secondary` para acciones normales, `success` para confirmación positiva y `danger` para destrucción. |
| Acción discreta | `ghost`, `tinted`, `icon` | `ghost` reduce el peso visual. `tinted` distingue acciones por acento. `icon` necesita `ariaLabel`. El hover pertenece al botón completo. |
| Estado o ayuda | `createVpBadge`, `createVpCallout` | Etiqueta breve, tono semántico y texto comprensible sin depender del color. |
| Campo | `createVpField`, `.vp-input`, `.vp-textarea`, `.vp-select`, `.vp-color` | Asigna un ID único y pásalo a `htmlFor`. Deja espacio a la flecha y al control numérico. Usa `min-width: 0` en hijos flexibles. |
| Elección | `.vp-check` en `label.vp-check-row`, `createVpRadio` en `label.vp-radio-row` | Radios del mismo grupo comparten `name`. Usa un nombre distinto en cada instancia independiente. Evita invertir el valor dos veces al pulsar la etiqueta. |
| Deslizador | `.vp-range` y `syncVpRange(input)` | Sincroniza después de asignar mínimo, máximo y valor, en `input` y tras restaurar o cambiar el valor por código. |
| Sección | `applyVpConfigGroup`, `createVpTabs` | Aplica el grupo una vez y añade el encabezado al DOM. Monta `tabs.element` y conecta la vista al ID activo. Cada pestaña admite un alias Solar opcional en `icon`. El tema controla el color, la opacidad y el relieve. |
| Tarjeta | `createVpItemCard`, `applyVpItemAccent` | Usa el acento del ítem o contexto. Comprueba el contraste con texto e iconos. |
| Diálogo | `createVpModal` | Monta `overlay`, establece foco inicial, gestiona navegación y devuelve foco en `onClose`. Usa `close()` para retirar el listener de Escape. |
| Dock / Actividad / Árbol | `createVpActivityBar`, `createVpTreeRow` (`system/dock.ts`) | Barra vertical `role="tablist"` con navegación `ArrowUp`/`ArrowDown` y filas de jerarquía con indentación `--vp-tree-depth`, chevron accesible y clases de drag-drop (`.is-drop-*`). Acompañados de `.vp-resizer-v`, `.vp-dropzone` y `.vp-dock-glass` (base opcional de cristal). |
| Iconos | `createVpIcon` y `VpIconName` | Elige un alias del [subconjunto Solar](../../packages/ui-engine/src/icons/solarSubset.ts) (`90` alias × `3` estilos = `270` iconos offline). Comprueba el icono offline. Un icono decorativo no sustituye la etiqueta accesible. |
| Iconos sobre un lienzo 2D | `drawVpCanvasIcon(ctx, alias, x, y, tamaño, tono)` de `@viper/ui-engine/core` | Usa coordenadas del centro y tono `light` o `dark`. Registra una vez el evento `vp-icons-change` en el lienzo para redibujar cuando se cargue el icono local o cambie el estilo global. |

Los accesos flotantes, las herramientas, la cámara libre, las barras de prefabs y Observer usan el tema del servicio mediante `editorOverlayCss.ts`. Observer oculta `#vp-hud-stage` solo en pantalla completa y conserva el seguimiento al cambiar de tema.

Actors Studio usa `actorStudioCss.ts` para el espacio de trabajo y `actorPanelCss.ts` para el inspector compartido con el editor. Los controles de `actorUi.ts` usan los componentes de servicio e iconos Solar. Los márgenes que reserva `StudioView.insets()` para la cámara se comparten con el CSS mediante `--st-top`, `--st-left`, `--st-right` y `--st-bottom`. Los diálogos en partida y placas de nombre (`ActorTalkView.ts`, `ActorNameplates.ts`) consumen `actorTalkCss.ts` con tokens `--vp-*`. Al probar otro tema, comprueba que se conserven herramienta, selección, texto y foco.

La lista vigente de los 42 módulos de estilo del servicio está en [system.ts](../../packages/ui-theme-vanilla/src/system.ts) (incluidos `objectInspectorCss.ts` para las propiedades de objeto dentro del panel `H` y `combatPanelsCss.ts` para Defensa astral y RIFT). El CSS base del HUD se mantiene separado en `vanillaThemeCss.ts`.

### Ejemplo de composición en una pantalla

```ts
import { applyVpConfigGroup, createVpButton, createVpField, syncVpRange } from "@viper/ui-components";

export function buildAudioGroup(id: string, initial: number, onVolume: (value: number) => void) {
  const group = document.createElement("section");
  const heading = document.createElement("h3");
  heading.textContent = "Audio";
  applyVpConfigGroup(group, heading, "sliders", "var(--vp-accent)");
  const volume = document.createElement("input");
  volume.id = id;
  volume.className = "vp-range";
  volume.type = "range";
  volume.min = "0";
  volume.max = "100";
  volume.value = String(initial);
  syncVpRange(volume);
  volume.oninput = () => {
    syncVpRange(volume);
    onVolume(volume.valueAsNumber);
  };
  const reset = createVpButton({
    variant: "tinted", label: "Restablecer", icon: "refresh", size: "sm",
    onClick: () => {
      volume.value = String(initial);
      volume.dispatchEvent(new Event("input", { bubbles: true }));
    },
  });
  group.append(heading, createVpField({ label: "Volumen", control: volume, htmlFor: id }), reset);
  return group;
}
```

El llamador aporta un ID único y decide cómo persistir el valor. El control de rango transmite un porcentaje y Vanilla dibuja la pista. El botón hereda el acento del grupo.

## Crear componentes

### Elegir entre CSS, variante y fábrica

- **Mismo DOM y mismo comportamiento, cambia solo la apariencia de un tema.** Ajusta tokens o selectores de ese tema. Por ejemplo, cambia el radio del botón en un tema derivado.
- **Misma interacción con una intención visual reutilizable.** Añade una variante pública. Sigue el caso `tinted` en `VpButtonVariant`, `VpButtonOptions` y `.vp-btn--tinted`. El parámetro `accent` asigna `--vp-item-accent` y Vanilla decide la mezcla, el borde y los estados. El valor de respaldo es `--vp-accent`. El ancho de las acciones de partida pertenece a la cuadrícula del menú.
- **Nuevo comportamiento reutilizable.** Añade una fábrica en `packages/ui-components/src/system/`, exporta la función y sus tipos en `system/index.ts` y añade su presentación en el tema. `src/index.ts` reexporta el catálogo. Un tema derivado puede heredar las reglas. Un tema independiente debe cubrir el mismo contrato.
- **Composición que conoce la partida.** Déjala en el cliente y extrae las piezas comunes cuando tengan una interfaz clara. Evita condicionales como `if (tema === "vanilla")` dentro de las pantallas.

### Ejemplo de fábrica nueva

Ejemplo didáctico de un botón conmutable. No existe aún en el catálogo. El contrato son la etiqueta estable, el estado nativo de deshabilitado, `aria-pressed`, un evento de usuario y una actualización programática silenciosa.

```ts
// packages/ui-components/src/system/toggle.ts
import { createVpButton } from "./components";

export interface VpToggleOptions {
  label: string;
  pressed: boolean;
  disabled?: boolean;
  onChange: (pressed: boolean) => void;
}

export function createVpToggle(options: VpToggleOptions) {
  const element = createVpButton({
    label: options.label, variant: "tinted", className: "vp-toggle",
    disabled: options.disabled,
  });
  function setPressed(value: boolean) {
    element.setAttribute("aria-pressed", String(value));
  }
  setPressed(options.pressed);
  element.onclick = () => {
    const next = element.getAttribute("aria-pressed") !== "true";
    setPressed(next);
    options.onChange(next);
  };
  return { element, setPressed };
}
```

Añade `export { createVpToggle, type VpToggleOptions } from "./toggle";` en el índice del sistema. Incluye en Vanilla reglas como estas, conservando foco, hover y deshabilitado de la base. El indicador de selección refuerza la diferencia de color.

```css
.vp-toggle[aria-pressed="true"] {
  border-color: var(--vp-item-accent, var(--vp-accent));
}
.vp-toggle[aria-pressed="true"]::after {
  content: "";
  width: .55em;
  height: .55em;
  border-radius: 50%;
  background: currentColor;
}
```

Prueba clic, Espacio, Enter, deshabilitado y restauración mediante `setPressed`. Una interacción emite una sola vez. Cambiar el tema conserva el mismo nodo, el foco y `aria-pressed`. Si el componente escucha eventos externos, devuelve además un método de limpieza.

### Contrato de tokens

Prioriza un token semántico ya existente en [tokens.ts](../../packages/ui-theme-vanilla/src/tokens.ts). Usa los de superficie para fondos, `--vp-text` y `--vp-muted` para contenido, y los de intención para comunicar estados. Reserva los primitivos de color para diferencias deliberadas de categoría.

Si una decisión debe variar independientemente, define su nombre, ámbito, formato, valor por defecto y consumidor. Por ejemplo, `--vp-grid-axis` resuelve al acento del visor 3D. Las variables de estado como `--vp-range-pct` las escribe el control. Para transparencia usa `color-mix()` en lugar de concatenar dígitos a `var(...)`. Verifica el resultado en los estados normal, hover, activo, foco visible, seleccionado y deshabilitado. Respeta las preferencias de movimiento reducido.

## Integrar otro tema

### Tema derivado para desarrollo

Para experimentar, usa un módulo de confianza ejecutado una vez al arrancar una página de prueba. El ID de prueba es local. El siguiente ejemplo devuelve una función que comprueba ida y vuelta con un input ya montado. Se usa el color de fondo computado para detectar si otra regla bloquea el cambio.

```ts
import "@viper/ui-theme-vanilla/install";
import { systemThemes, type SystemTheme } from "@viper/ui-engine/core";

const probe: SystemTheme = {
  schemaVersion: 1,
  id: "prueba-ui",
  name: "Prueba de intercambio",
  version: "1.0.0",
  extends: "vanilla",
  tokens: { "--vp-accent": "#a2e6c2", "--vp-test-radius": "3px" },
  styles: ".vp-input { border-radius: var(--vp-test-radius); background: var(--vp-accent); }",
};
systemThemes.register(probe);

export function verifySwitch(field: HTMLInputElement) {
  const original = systemThemes.current!.id;
  field.focus();
  const value = field.value;
  const before = getComputedStyle(field).backgroundColor;
  function verifyState(id: string) {
    if (document.documentElement.dataset.vpSystemTheme !== id ||
        document.querySelectorAll("#vp-system-styles").length !== 1 ||
        document.activeElement !== field || !field.isConnected || field.value !== value) {
      throw new Error("Se perdió estado o se duplicó el tema");
    }
  }
  try {
    systemThemes.activate(probe.id);
    verifyState(probe.id);
    if (getComputedStyle(field).backgroundColor === before) throw new Error("El tema no alcanzó el campo");
  } finally {
    systemThemes.activate(original);
  }
  verifyState(original);
  if (getComputedStyle(field).backgroundColor !== before ||
      getComputedStyle(document.documentElement).getPropertyValue("--vp-test-radius")) {
    throw new Error("Quedaron estilos del tema temporal");
  }
}
```

Ejecuta sobre un `input.vp-input` visible, habilitado y con texto, desde Vanilla. Desactiva las transiciones en el entorno de prueba si comparas valores computados de inmediato. Si la herramienta recarga el módulo, parte de una página limpia para evitar registrar dos veces el mismo ID.

### Contrato real y decisiones de integración

1. Un `SystemTheme` declara `schemaVersion: 1`, `id`, `name`, `version`, `tokens`, `styles` y, opcionalmente, `extends`. El ID cumple `^[a-z][a-z0-9-]*$`. El gestor rechaza duplicados y exige registrar primero el padre. El registro se indexa por ID. Cambiar solo `version` no permite registrar otra entrada con ese ID en el mismo gestor.
2. Los tokens deben usar `--vp-*`. El gestor exige valores de texto no vacíos sin llaves ni punto y coma. Una vez resuelta la herencia se requieren como mínimo `--vp-bg`, `--vp-text`, `--vp-panel`, `--vp-accent` y `--vp-font`. Es un mínimo técnico. Un tema raíz independiente necesita el catálogo completo de tokens y estilos consumidos.
3. El hijo sobrescribe tokens y añade sus estilos después del CSS padre. Revisa especificidad, estilos inline y variables declaradas en grupos locales si un cambio no se refleja. La activación sustituye el contenido de una sola hoja global. Las hojas de UiPack tienen su propio ciclo.
4. Para un segundo paquete de producción sigue el patrón de [system.ts](../../packages/ui-theme-vanilla/src/system.ts). Si introduces un alias, actualiza [tsconfig.ui-paths.json](../../tsconfig.ui-paths.json), [vite.config.ts](../../vite.config.ts) y la configuración del paquete siguiendo los paquetes vecinos. Registra el tema en el punto de composición del cliente. Un tema derivado de Vanilla necesita que Vanilla esté registrada antes.
5. Elige un tema derivado si comparte la mayor parte de la estructura. Usa una raíz independiente para comprobar de verdad que el contrato cubre todas las superficies. Prueba login, lobby, Studio, menús, HUD y móvil. Actualiza los consumidores que pintan fuera del DOM al activar y revertir.
6. El gestor admite CSS confiable y tokens. El intercambio automático de fuentes, proveedores de iconos y definiciones de widgets sigue siendo trabajo pendiente. La selección global no sustituye por sí sola el CSS del pack HUD Vanilla. Prueba primero herencia de tokens y documenta cada excepción.

## HUD y experiencias

1. Identifica si el cambio afecta a los controles del editor, al widget en vivo o a datos guardados. Las herramientas del editor son UI del servicio. Solo la zona de previsualización recibe el tema de la experiencia.
2. Para un widget base revisa [CounterWidget](../../packages/ui-hud/src/components/CounterWidget.ts) y [defineVisualComponent](../../packages/ui-engine/src/primitives/defineVisualComponent.ts). Define `type`, estado, propiedades, valores iniciales, esquema de edición, vista previa y eventos. Registra la definición en `hudComponents`. Conserva los IDs existentes y comprueba la conversión en ambos sentidos de los ajustes anteriores.
3. El cliente conecta los eventos a [GameHUD](../../src/client/ui/GameHUD.ts) y [GameHUDBridge](../../src/client/ui/GameHUDBridge.ts). Revisa la creación de instancias, posición inicial, visibilidad, escala, interacción y persistencia. Registrar un tipo no crea por sí solo una instancia en el mapa.
4. Los estilos del HUD Vanilla viven en [vanillaThemeCss.ts](../../packages/ui-theme-vanilla/src/styles/vanillaThemeCss.ts). Para que un hijo parcial reciba estilos de la base, usa un selector como el siguiente. Prefija los nombres de animación para evitar colisiones.

   ```css
   :where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"]) .vp-mi-widget {
     color: var(--vp-text);
     background: var(--vp-panel);
   }
   ```

5. Para archivos de creador sigue [UiPackTypes](../../packages/ui-engine/src/pack/UiPackTypes.ts), [validateUiPack](../../packages/ui-engine/src/pack/validateUiPack.ts) y [compileUiPackToTheme](../../packages/ui-engine/src/pack/compileUiPack.ts). Respeta sanitización y comprobación de propiedad en el servidor. Un archivo de creador es declarativo, sin JavaScript. Una definición TypeScript de confianza en `UIThemePack` es un mecanismo diferente.
6. Compara la resolución en [HUDStage](../../packages/ui-engine/src/runtime/HUDStage.ts) y [HUDConfigEditor](../../packages/ui-components/src/editor/HUDConfigEditor.ts). Prueba Vanilla, un pack parcial y un mapa anterior. Al cambiar el servicio, un token explícito del pack debe mantenerse y un token heredado debe seguir al servicio. Al retirar el pack deben desaparecer las sobrescrituras locales.

## Hoja de ruta futura (post-migración)

La migración de las UIs actuales está **cerrada**. Usa el [plan vigente](UI_COMPONENT_ENGINE_PLAN.md) cuando entren nuevas pantallas que deban unificarse o cuando se prioricen las siguientes extensiones opcionales:

| Fase | Primer recorrido | Criterio para cerrar |
| --- | --- | --- |
| D.2 · Futuras UIs / opcionales | `HUD_EDITOR_CSS`, `settingsPanelCss.ts`, `editorExplorerCss.ts`, `objectInspectorCss.ts` y `chatCss.ts` ya están en `ui-theme-vanilla`. Solo queda aplicar el estándar a nuevas UIs y, si se editan, limpiar estilos locales de [UIPositionSelector.ts](../../packages/ui-components/src/editor/UIPositionSelector.ts) y [environmentMenu.css](../../src/client/ui/environmentMenu.css). | Cada superficie toma su presentación del tema. Quedan identificados y justificados los datos y medidas funcionales inline. El editor y su previsualización mantienen ámbitos separados. |
| F · Iconos | [Registro Solar](../../packages/ui-engine/src/icons/index.ts), alias y [generador](../../scripts/sync-solar-icons.mjs). | Dos proveedores resuelven los mismos alias offline. Se conservan los estilos fijados explícitamente y se actualizan los iconos ya montados. |
| G · Experiencias | [ThemeResolver](../../packages/ui-engine/src/registry/ThemeResolver.ts), bridge, editor y [UiPackStorage](../../src/client/ui/UiPackStorage.ts). | Los widgets heredados y sustituidos coinciden en edición y partida. Se conservan ajustes, compatibilidad y propiedad. |
| H · Segundo tema | Validar el tema Minimal ya integrado y la transición Vanilla → Minimal → Vanilla. | Cambian controles, tipografía, iconos y HUD base sin bifurcar pantallas. Regresar a Vanilla deja un solo tema activo y conserva el estado. |
| I · Servicio | Diseñar la publicación descrita abajo, con carga inicial y reversión. | El servidor decide la versión autorizada. Sesiones distintas ven lo publicado y un usuario sin permisos no puede cambiarlo. |
| J · Adopción | Nuevas UIs por venir y retiro opcional de rutas legacy `public/js/` / [viperTheme.ts](../../src/client/ui/viperTheme.ts). | Migración comprobada por flujo. Retirar una ruta histórica solo tras comprobar consumidores y compilación. |

**Cuándo retomar trabajo.** Cada nueva pantalla debe nacer directamente con `@viper/ui-components`, `createVpIcon` y un módulo en `packages/ui-theme-vanilla/src/styles/`. Si se desea evolucionar la plataforma de temas, el siguiente paso de mayor valor es **H** (validar el arranque y el intercambio en vivo con Minimal) y luego **I** (publicación administrativa en servidor).

### Publicación administrativa pendiente

Propuesta de integración para I. No existen todavía las operaciones administrativas descritas aquí.

- Publica una referencia a un tema y una versión permitidos por el servicio. Resuelve esa referencia contra módulos instalados y revisados. Evita ejecutar CSS o código recibido de un usuario. La validación estructural de `ThemeManager` no es un sanitizador.
- Exige autorización administrativa en el servidor. Separa la lectura pública necesaria antes del login de las operaciones de publicar y revertir. Define revisión de concurrencia, autor, fecha e historial.
- Define cómo resolver una revisión que aún no está disponible en un cliente. Conserva la última versión válida o vuelve a Vanilla al arrancar. Decide si una actualización requiere recarga o si existe un mecanismo de distribución en vivo.
- Prueba dos administradores concurrentes, un usuario sin permisos, sesión anónima, otro navegador, arranque sin red, tema desconocido y reversión. Ningún cambio de servicio debe reescribir mapas, roles ni preferencias individuales.

## Pruebas y criterios de aceptación

Ejecuta desde la raíz con las dependencias del proyecto instaladas. Toma una línea base antes del cambio cuando haya diagnósticos previos. Para pruebas locales evita sobrescribir los artefactos que esté usando otra sesión.

```sh
for pkg in ui-engine ui-components ui-hud ui-theme-vanilla; do
  node node_modules/typescript/bin/tsc -p "packages/$pkg" --noEmit || exit 1
done
node --test tests/systemThemes.test.mjs tests/vpDesignTokens.test.mjs tests/uiComponentEngine.test.mjs tests/uiPackCompiler.test.mjs tests/uiPackOwnership.test.mjs tests/hudPersistenceWheel.test.mjs
node node_modules/typescript/bin/tsc -p tsconfig.client.json --noEmit
npm run build
```

`npm run build` ejecuta Vite y TypeScript con la configuración raíz. El chequeo completo del cliente es independiente. Si falla, compara los diagnósticos antes y después y registra los que afectan a tu cambio. Para comprobar solo el frontend usa `node node_modules/vite/bin/vite.js build --outDir "$(mktemp -d)"`. Añade pruebas específicas del flujo modificado. Las pruebas de contrato no demuestran el resultado visual.

| Caso | Evidencia que debe quedar |
| --- | --- |
| Control reutilizable | Una acción por clic o teclado, foco perceptible, etiqueta accesible, estado deshabilitado, hover sin efectos dobles y texto largo legible. |
| Tema del servicio | Vanilla → prueba → Vanilla con el menú abierto. Mismo nodo, valor, scroll, pestaña y selección. Un único `#vp-system-styles`. Un ID desconocido deja el tema previo. |
| HUD y pack parcial | Prueba en vivo y previsualización. Comprueba tokens explícitos, herencia, posición y visibilidad al entrar, salir y volver a cargar. |
| Tamaños | Escritorio, panel estrecho dentro de escritorio y móvil. Verifica ancho útil, flex y grid, flechas, spinners y recorte de textos. Prueba el desplazamiento hasta los extremos sin cambiar la rueda del inventario. |
| Persistencia | Guarda un ajuste de HUD en datos de prueba, cierra y abre otra ventana del mismo perfil. Confirma el ajuste y comprueba que el cambio de tema por sí solo no escribe datos. |
| Ciclo de vida | Abre y cierra varias veces. Comprueba listeners, overlays, intervalos, observadores y recursos gráficos. El cambio de tema no duplica acciones. |

### Diagnóstico rápido

| Síntoma | Inspección inicial |
| --- | --- |
| Control sin estilos | Revisa instalación, clase real, inclusión en `system.ts`, estilos computados y si el nodo salió del contenedor. |
| Cambia el botón, pero no el HUD | Comprueba tokens inline de la instancia y del pack, herencia en el stage y selectores de `vanillaThemeCss.ts`. |
| Un pack tiñe el menú | Busca escritura en `:root`, selectores sin ámbito o atributos de experiencia en el contenedor equivocado. |
| El acento se pierde o todo se ve igual | Comprueba `--vp-item-accent` heredado, `style.cssText`, reglas más específicas y valores fijos leídos al montar. |
| Solo falla tras volver a abrir | Inspecciona creación repetida, referencias a nodos desconectados, cachés, observadores de iconos, timers y listeners. |
| El CSS cambia, pero el canvas conserva el color | Comprueba cuándo se leen los tokens, cuándo se redibuja y si el material anterior se libera al sustituirlo. |

## Entrega al siguiente agente

Actualiza el plan de fases y el catálogo si añadiste API pública. Registra las excepciones y enlaza capturas o pruebas reproducibles. Tras modificar código ejecuta `graphify update .` según `AGENTS.md`. Verifica el resultado con una consulta del símbolo tocado. Revisa `git diff --check` y `git status --short`, incluidos archivos nuevos.

Plantilla para el relevo

```text
Fase y flujo comprobado
Recorrido de archivos y símbolos confirmado con Graphify
Responsabilidad de cada cambio y contrato público añadido
Qué queda en el cliente y por qué
Tema base, tema alternativo y pack usados
Pruebas ejecutadas, tamaños y resultado
Diagnósticos previos, regresiones y aspectos sin comprobar
Trabajo pendiente y siguiente prueba que demostraría el cierre
```
