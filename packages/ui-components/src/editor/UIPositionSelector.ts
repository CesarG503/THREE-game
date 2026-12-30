import {
  createVpIcon,
  type UIPresetPosition,
} from "@viper/ui-engine/core";
import { createVpButton, createVpModal, type VpModalHandle } from "../system/index";

const PRESET_POSITIONS: ReadonlyArray<[UIPresetPosition, string, number]> = [
  ["top-left", "Arriba a la izquierda", -45],
  ["top-center", "Arriba al centro", 0],
  ["top-right", "Arriba a la derecha", 45],
  ["middle-left", "Centro izquierda", -90],
  ["center", "Centro", 0],
  ["middle-right", "Centro derecha", 90],
  ["bottom-left", "Abajo a la izquierda", -135],
  ["bottom-center", "Abajo al centro", 180],
  ["bottom-right", "Abajo a la derecha", 135],
];

export class UIPositionSelector {
  private modal: VpModalHandle | null = null;
  private onSelectCallback: ((pos: UIPresetPosition) => void) | null = null;

  open(
    currentPosition: UIPresetPosition | undefined,
    onSelect: (pos: UIPresetPosition) => void,
  ): void {
    this.close();
    this.onSelectCallback = onSelect;
    const previous = document.activeElement;
    const grid = document.createElement("div");
    grid.style.cssText = `
      display:grid; grid-template-columns:repeat(3,minmax(0,1fr));
      grid-auto-rows:clamp(44px,12dvh,88px); gap:var(--vp-space-3);
    `;
    for (const [id, label, angle] of PRESET_POSITIONS) {
      const selected = currentPosition === id;
      const icon = createVpIcon(id === "center" ? "target" : "arrowUp", { size: 24 });
      icon.style.rotate = angle + "deg";
      const cell = createVpButton({
        icon, title: label, ariaLabel: label, variant: selected ? "accent" : "secondary",
        onClick: () => this.selectPosition(id),
      });
      cell.style.height = "100%";
      cell.setAttribute("aria-pressed", String(selected));
      grid.appendChild(cell);
    }

    this.modal = createVpModal({
      title: "Posición rápida",
      subtitle: "Elige una zona de la pantalla para colocar el elemento.",
      width: "min(480px, 100%)",
      zIndex: 5000,
      content: grid,
      footer: createVpButton({ label: "Cancelar", variant: "ghost", onClick: () => this.close() }),
      onClose: () => {
        this.modal = null;
        this.onSelectCallback = null;
        if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
      },
    });
    document.body.appendChild(this.modal.overlay);
    (grid.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ?? grid.querySelector("button"))?.focus();
  }

  selectPosition(id: UIPresetPosition): void {
    const callback = this.onSelectCallback;
    this.close();
    callback?.(id);
  }

  close(): void {
    this.modal?.close();
  }
}
