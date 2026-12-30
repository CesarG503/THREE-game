import type {
  MountContext,
  UIComponentDefinition,
  UIComponentInstance,
} from "@viper/ui-engine/core";

export interface MobileActionDef {
  id: string;
  label: string;
  ariaLabel: string;
  kind?: "action" | "editor";
  className?: string;
}

export interface MobileControlsState {
  mode: "play" | "editor" | "spectator";
  paused?: boolean;
  actions?: MobileActionDef[];
}

export interface MobileControlsProps extends Record<string, unknown> {
  showEditorShortcuts: boolean;
}

const DEFAULT_PLAY_ACTIONS: MobileActionDef[] = [
  { id: "interact", label: "Usar", ariaLabel: "Interactuar", className: "viper-touch-interact" },
  { id: "jump", label: "Saltar", ariaLabel: "Saltar", className: "viper-touch-jump" },
  { id: "attack", label: "Atacar", ariaLabel: "Atacar", className: "viper-touch-attack" },
  { id: "aim", label: "Apuntar", ariaLabel: "Apuntar" },
  { id: "crouch", label: "Agachar", ariaLabel: "Agacharse" },
  { id: "reload", label: "Recargar", ariaLabel: "Recargar o rotar" },
  { id: "drop", label: "Soltar", ariaLabel: "Soltar objeto" },
];

const DEFAULT_SPECTATOR_ACTIONS: MobileActionDef[] = [
  { id: "spectator-prev", label: "◀ Jugador", ariaLabel: "Jugador anterior" },
  { id: "spectator-view", label: "Vista", ariaLabel: "Cambiar perspectiva" },
  { id: "spectator-next", label: "Jugador ▶", ariaLabel: "Jugador siguiente" },
  { id: "jump", label: "Subir", ariaLabel: "Subir" },
  { id: "crouch", label: "Bajar", ariaLabel: "Bajar" },
];

function mountMobileControls(
  ctx: MountContext<MobileControlsProps>,
): UIComponentInstance<MobileControlsState, MobileControlsProps> {
  const controls = document.createElement("div");
  controls.className = "viper-touch-controls";
  controls.setAttribute("role", "group");
  controls.setAttribute("aria-label", "Controles táctiles del juego");

  const props: MobileControlsProps = { ...ctx.props };
  const abort = new AbortController();
  const signal = abort.signal;
  let lastX = 0;
  let lastY = 0;

  controls.innerHTML = `
    <div class="viper-touch-look" role="region" aria-label="Desliza para girar la vista"><span>Desliza para mirar</span></div>
    <nav class="viper-touch-topbar" aria-label="Accesos del juego">
      <button type="button" data-menu-action="toggle-menu" aria-label="Mostrar opciones" aria-expanded="false">☰</button>
      <div class="viper-touch-menu" aria-label="Opciones">
        <button type="button" data-menu-action="settings" aria-label="Abrir configuración">⚙ <span>Configuración</span></button>
        <button type="button" data-menu-action="chat" aria-label="Abrir o cerrar chat">▰ <span>Chat</span></button>
        <button type="button" data-menu-action="camera" aria-label="Cambiar vista de cámara">◉ <span>Vista</span></button>
        ${props.showEditorShortcuts ? '<button type="button" data-menu-action="build" aria-label="Abrir herramientas de construcción">＋ <span>Objetos</span></button><button type="button" data-menu-action="hierarchy" aria-label="Abrir jerarquía e inspector">☷ <span>Escena</span></button><button type="button" data-menu-action="save" aria-label="Abrir guardar o cargar">▣ <span>Guardar / Cargar</span></button>' : ""}
      </div>
    </nav>
    <div class="viper-touch-move" role="group" aria-label="Movimiento">
      <button type="button" data-move="forward" aria-label="Avanzar">▲</button>
      <div class="viper-touch-move-row">
        <button type="button" data-move="left" aria-label="Mover a la izquierda">◀</button>
        <button type="button" data-move="backward" aria-label="Retroceder">▼</button>
        <button type="button" data-move="right" aria-label="Mover a la derecha">▶</button>
      </div>
    </div>
    <div class="viper-touch-actions" role="group" aria-label="Acciones"></div>
  `;

  const actionsEl = controls.querySelector<HTMLElement>(".viper-touch-actions");
  const lookEl = controls.querySelector<HTMLElement>(".viper-touch-look");

  const renderActions = (state: MobileControlsState) => {
    controls.classList.toggle("is-spectating", state.mode === "spectator");
    controls.classList.toggle("is-paused", Boolean(state.paused));
    if (!actionsEl) return;

    const list =
      state.actions ??
      (state.mode === "spectator" ? DEFAULT_SPECTATOR_ACTIONS : DEFAULT_PLAY_ACTIONS);
    actionsEl.replaceChildren();
    for (const def of list) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = def.label;
      btn.setAttribute("aria-label", def.ariaLabel);
      if (def.className) btn.className = def.className;
      if (def.kind === "editor") btn.dataset.editorAction = def.id;
      else btn.dataset.action = def.id;
      actionsEl.appendChild(btn);
    }
  };

  if (ctx.mode === "live") {
    controls.addEventListener(
      "pointerdown",
      (event) => {
        const target = (event.target as HTMLElement).closest<HTMLButtonElement>("button");
        if (!target) return;
        if (target.dataset.menuAction || target.dataset.editorAction) return;
        event.preventDefault();
        target.setPointerCapture?.(event.pointerId);
        if (target.dataset.move) {
          ctx.emit?.("virtualInput", { key: target.dataset.move, pressed: true });
        } else if (target.dataset.action) {
          ctx.emit?.("action", { action: target.dataset.action, pressed: true });
        }
      },
      { signal },
    );

    const release = (event: PointerEvent) => {
      const target = (event.target as HTMLElement).closest<HTMLButtonElement>("button");
      if (!target) return;
      if (target.dataset.menuAction || target.dataset.editorAction) return;
      if (target.dataset.move) {
        ctx.emit?.("virtualInput", { key: target.dataset.move, pressed: false });
      } else if (target.dataset.action) {
        ctx.emit?.("action", { action: target.dataset.action, pressed: false });
      }
    };
    controls.addEventListener("pointerup", release, { signal });
    controls.addEventListener("pointercancel", release, { signal });

    controls.addEventListener(
      "click",
      (event) => {
        const target = (event.target as HTMLElement).closest<HTMLButtonElement>("button");
        if (!target) return;
        if (target.dataset.menuAction) {
          if (target.dataset.menuAction === "toggle-menu") {
            const nav = target.closest<HTMLElement>(".viper-touch-topbar");
            const expanded = nav?.classList.toggle("is-open") ?? false;
            target.setAttribute("aria-expanded", String(expanded));
            return;
          }
          const nav = target.closest<HTMLElement>(".viper-touch-topbar");
          nav?.classList.remove("is-open");
          ctx.emit?.("menuAction", { action: target.dataset.menuAction });
          return;
        }
        if (target.dataset.editorAction) {
          ctx.emit?.("editorAction", { action: target.dataset.editorAction });
        }
      },
      { signal },
    );

    lookEl?.addEventListener(
      "pointerdown",
      (event) => {
        event.preventDefault();
        lastX = event.clientX;
        lastY = event.clientY;
        lookEl.setPointerCapture?.(event.pointerId);
      },
      { signal },
    );
    lookEl?.addEventListener(
      "pointermove",
      (event) => {
        if (!lookEl.hasPointerCapture?.(event.pointerId)) return;
        event.preventDefault();
        const dx = event.clientX - lastX;
        const dy = event.clientY - lastY;
        lastX = event.clientX;
        lastY = event.clientY;
        ctx.emit?.("look", { dx, dy });
      },
      { signal },
    );
  }

  renderActions({ mode: "play" });

  return {
    element: controls,
    update: renderActions,
    configure(patch) {
      Object.assign(props, patch);
    },
    setVisible(visible) {
      controls.style.display = visible ? "" : "none";
    },
    destroy() {
      abort.abort();
      controls.remove();
    },
  };
}

export const mobileControlsDefinition: UIComponentDefinition<
  MobileControlsState,
  MobileControlsProps
> = {
  type: "controls.mobile",
  label: "Controles Táctiles",
  category: "controls",
  interactive: true,
  defaultProps: { showEditorShortcuts: false },
  previewState: { mode: "play" },
  mount: mountMobileControls,
};
