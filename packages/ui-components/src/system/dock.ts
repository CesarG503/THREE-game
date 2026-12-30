import { createVpIcon, type VpIconName } from "@viper/ui-engine/core";

export interface VpActivityBarItem {
  id: string;
  label: string;
  icon: VpIconName;
  accent?: string;
}

export interface VpActivityBarOptions {
  items: VpActivityBarItem[];
  activeId?: string;
  ariaLabel?: string;
  id?: string;
  onChange: (id: string) => void;
}

export interface VpActivityBarHandle {
  element: HTMLElement;
  setActive: (id: string) => void;
  getActive: () => string;
  getButton: (id: string) => HTMLButtonElement | undefined;
}

/**
 * Reusable vertical icon activity rail (VSCode-style) with accessible tablist
 * semantics, keyboard ArrowUp/ArrowDown navigation, and offline Solar icons.
 */
export function createVpActivityBar(options: VpActivityBarOptions): VpActivityBarHandle {
  const bar = document.createElement("div");
  bar.className = "vp-activity-bar";
  if (options.id) bar.id = options.id;
  bar.setAttribute("role", "tablist");
  bar.setAttribute("aria-orientation", "vertical");
  if (options.ariaLabel) bar.setAttribute("aria-label", options.ariaLabel);

  const buttons = new Map<string, HTMLButtonElement>();
  const orderedIds = options.items.map((item) => item.id);
  let activeId = options.activeId ?? orderedIds[0] ?? "";

  const applyActive = (id: string) => {
    activeId = id;
    buttons.forEach((btn, itemId) => {
      const active = itemId === id;
      btn.classList.toggle("is-active", active);
      btn.dataset.active = String(active);
      btn.setAttribute("aria-selected", String(active));
      btn.tabIndex = active ? 0 : -1;
    });
  };

  options.items.forEach((item, index) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "vp-activity-item";
    btn.title = item.label;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-label", item.label);
    btn.dataset.activityId = item.id;
    if (item.accent) btn.style.setProperty("--vp-item-accent", item.accent);
    btn.appendChild(createVpIcon(item.icon, { size: 20 }));

    btn.addEventListener("click", () => {
      applyActive(item.id);
      options.onChange(item.id);
    });
    btn.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      const nextId = orderedIds[(index + delta + orderedIds.length) % orderedIds.length];
      if (!nextId) return;
      applyActive(nextId);
      buttons.get(nextId)?.focus();
      options.onChange(nextId);
    });

    buttons.set(item.id, btn);
    bar.appendChild(btn);
  });

  applyActive(activeId);

  return {
    element: bar,
    setActive: applyActive,
    getActive: () => activeId,
    getButton: (id: string) => buttons.get(id),
  };
}

export interface VpTreeRowOptions {
  nodeId: string;
  label: string;
  icon: VpIconName;
  depth?: number;
  isGroup?: boolean;
  isCollapsed?: boolean;
  isSelected?: boolean;
  isActive?: boolean;
  accent?: string;
  badgeText?: string;
  badgeTitle?: string;
  draggable?: boolean;
  onToggle?: () => void;
}

export interface VpTreeRowHandle {
  element: HTMLDivElement;
  leading: HTMLDivElement;
  actions: HTMLDivElement;
  labelEl: HTMLSpanElement;
}

/**
 * Reusable hierarchy tree row with depth indentation, optional group disclosure
 * chevron, Solar icon, badge slot, and pure CSS selection/drag-drop state classes.
 */
export function createVpTreeRow(options: VpTreeRowOptions): VpTreeRowHandle {
  const row = document.createElement("div");
  row.className = "vp-tree-row";
  row.setAttribute("data-node-id", options.nodeId);
  row.style.setProperty("--vp-tree-depth", String(Math.max(0, options.depth ?? 0)));
  if (options.accent) row.style.setProperty("--vp-item-accent", options.accent);
  row.classList.toggle("is-selected", !!options.isSelected);
  row.classList.toggle("is-active", !!options.isActive);
  row.classList.toggle("is-group", !!options.isGroup);
  if (options.draggable) row.draggable = true;

  const leading = document.createElement("div");
  leading.className = "vp-tree-leading";

  if (options.isGroup) {
    const foldBtn = document.createElement("button");
    foldBtn.type = "button";
    foldBtn.className = "vp-tree-fold";
    foldBtn.setAttribute("aria-expanded", String(!options.isCollapsed));
    foldBtn.setAttribute("aria-label", options.isCollapsed ? "Expandir grupo" : "Contraer grupo");
    foldBtn.appendChild(createVpIcon(options.isCollapsed ? "arrowRight" : "arrowDown", { size: 12 }));
    foldBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      options.onToggle?.();
    });
    leading.appendChild(foldBtn);
  } else {
    const spacer = document.createElement("span");
    spacer.className = "vp-tree-fold-spacer";
    spacer.setAttribute("aria-hidden", "true");
    leading.appendChild(spacer);
  }

  const iconEl = document.createElement("span");
  iconEl.className = "vp-tree-icon";
  iconEl.setAttribute("aria-hidden", "true");
  iconEl.appendChild(createVpIcon(options.icon, { size: 15 }));
  leading.appendChild(iconEl);

  const labelEl = document.createElement("span");
  labelEl.className = "vp-tree-label";
  labelEl.textContent = options.label;
  leading.appendChild(labelEl);

  if (options.badgeText) {
    const badge = document.createElement("span");
    badge.className = "vp-tree-badge";
    badge.textContent = options.badgeText;
    if (options.badgeTitle) badge.title = options.badgeTitle;
    leading.appendChild(badge);
  }

  const actions = document.createElement("div");
  actions.className = "vp-tree-actions";

  row.append(leading, actions);
  return { element: row, leading, actions, labelEl };
}
