import {
  createVpIcon,
  isVpIconName,
  type VpIconName,
  type VpIconStyle,
  createElement,
} from "@viper/ui-engine/core";
import { injectVpSystemStyles } from "./vpSystemCss";

export type VpButtonVariant =
  | "primary"
  | "accent"
  | "success"
  | "secondary"
  | "tinted"
  | "ghost"
  | "danger"
  | "icon";

export type VpButtonSize = "md" | "sm" | "xs";
export type VpTone = "neutral" | "accent" | "success" | "warning" | "danger" | "muted";

export interface VpButtonOptions {
  label?: string;
  variant?: VpButtonVariant;
  /** Local accent for tinted buttons. Defaults to the enclosing group's accent. */
  accent?: string;
  size?: VpButtonSize;
  /** Accepts a Solar alias (`"package"`, `"close"`, ...), any `prefix:name` Iconify ID, or a Node. */
  icon?: VpIconName | string | Node;
  iconStyle?: VpIconStyle;
  iconSize?: number;
  title?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  onClick?: (event: MouseEvent) => void;
}

export function createVpButton(options: VpButtonOptions): HTMLButtonElement {
  injectVpSystemStyles();
  const variant = options.variant ?? "secondary";
  const classes = ["vp-btn", `vp-btn--${variant}`];
  if (options.size && options.size !== "md") classes.push(`vp-btn--${options.size}`);
  if (options.className) classes.push(options.className);

  const btn = createElement("button", classes.join(" "));
  btn.type = "button";
  if (options.accent) btn.style.setProperty("--vp-item-accent", options.accent);
  if (options.title) btn.title = options.title;
  if (options.ariaLabel) btn.setAttribute("aria-label", options.ariaLabel);
  if (options.disabled) btn.disabled = true;

  if (options.icon) {
    if (typeof options.icon === "string") {
      if (isVpIconName(options.icon) || options.icon.includes(":")) {
        const defaultSize = options.size === "xs" ? 14 : options.size === "sm" ? 15 : 16;
        btn.appendChild(
          createVpIcon(options.icon, {
            size: options.iconSize ?? defaultSize,
            style: options.iconStyle,
          }),
        );
      } else {
        btn.appendChild(createElement("span", undefined, options.icon));
      }
    } else {
      btn.appendChild(options.icon);
    }
  }
  if (options.label !== undefined) {
    btn.appendChild(createElement("span", undefined, options.label));
  }
  if (options.onClick) {
    btn.addEventListener("click", options.onClick);
  }
  return btn;
}

export interface VpBadgeOptions {
  text: string;
  tone?: VpTone;
  size?: "md" | "sm" | "compact";
  icon?: VpIconName;
  accent?: string;
  className?: string;
}

export function createVpBadge(options: VpBadgeOptions): HTMLSpanElement {
  injectVpSystemStyles();
  const classes = ["vp-badge"];
  const tone = options.tone ?? (options.accent ? "accent" : "muted");
  if (tone !== "neutral") classes.push(`vp-badge--${tone}`);
  if (options.size && options.size !== "md") classes.push(`vp-badge--${options.size}`);
  if (options.className) classes.push(options.className);
  const badge = createElement("span", classes.join(" "));
  if (options.accent) badge.style.setProperty("--vp-item-accent", options.accent);
  if (options.icon) {
    badge.append(createVpIcon(options.icon, { size: options.size === "compact" ? 13 : 15 }));
  }
  badge.append(createElement("span", "vp-badge-label", options.text));
  badge.title = options.text;
  return badge;
}

export interface VpCalloutOptions {
  text: string;
  title?: string;
  tone?: Exclude<VpTone, "neutral" | "muted">;
  className?: string;
}

export function createVpCallout(options: VpCalloutOptions): HTMLDivElement {
  injectVpSystemStyles();
  const classes = ["vp-callout"];
  if (options.tone) classes.push(`vp-callout--${options.tone}`);
  if (options.className) classes.push(options.className);

  const box = createElement("div", classes.join(" "));
  if (options.title) {
    box.appendChild(createElement("div", "vp-callout-title", options.title));
  }
  box.appendChild(createElement("div", undefined, options.text));
  return box;
}

export interface VpRadioOptions {
  name: string;
  value: string;
  checked?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  onChange?: (value: string) => void;
}

/** Native grouping and keyboard behavior. Wrap in a label.vp-radio-row for a full-width target. */
export function createVpRadio(options: VpRadioOptions): HTMLInputElement {
  injectVpSystemStyles();
  const radio = createElement("input", "vp-radio");
  radio.type = "radio";
  radio.name = options.name;
  radio.value = options.value;
  radio.checked = !!options.checked;
  radio.disabled = !!options.disabled;
  if (options.ariaLabel) radio.setAttribute("aria-label", options.ariaLabel);
  if (options.onChange) radio.onchange = () => options.onChange?.(radio.value);
  return radio;
}

export interface VpFieldOptions {
  label: string;
  control: HTMLElement;
  hint?: string;
  htmlFor?: string;
  className?: string;
}

export function createVpField(options: VpFieldOptions): HTMLDivElement {
  injectVpSystemStyles();
  const classes = ["vp-field"];
  if (options.className) classes.push(options.className);

  const wrapper = createElement("div", classes.join(" "));
  const labelEl = createElement("label", "vp-field-label", options.label);
  if (options.htmlFor) labelEl.htmlFor = options.htmlFor;
  wrapper.append(labelEl, options.control);

  if (options.hint) {
    wrapper.appendChild(createElement("div", "vp-field-hint", options.hint));
  }
  return wrapper;
}

export interface VpTabItem {
  id: string;
  icon?: VpIconName;
  label: string;
  badge?: string;
}

export interface VpTabsOptions {
  items: VpTabItem[];
  activeId: string;
  onChange: (id: string) => void;
  className?: string;
}

export interface VpTabsHandle {
  element: HTMLDivElement;
  getActive: () => string;
  setActive: (id: string) => void;
}

export function createVpTabs(options: VpTabsOptions): VpTabsHandle {
  injectVpSystemStyles();
  const classes = ["vp-tabs"];
  if (options.className) classes.push(options.className);

  const element = createElement("div", classes.join(" "));
  element.setAttribute("role", "tablist");

  let activeId = options.activeId;
  const buttons = new Map<string, HTMLButtonElement>();

  const sync = () => {
    for (const [id, btn] of buttons) {
      const active = id === activeId;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    }
  };

  for (const item of options.items) {
    const btn = createElement("button", "vp-tab");
    btn.type = "button";
    btn.setAttribute("role", "tab");
    if (item.icon) btn.appendChild(createVpIcon(item.icon));
    btn.appendChild(createElement("span", undefined, item.label));
    if (item.badge !== undefined) {
      btn.appendChild(
        createVpBadge({ text: item.badge, tone: "muted", size: "sm" }),
      );
    }
    btn.addEventListener("click", () => {
      if (activeId === item.id) return;
      activeId = item.id;
      sync();
      options.onChange(item.id);
    });
    buttons.set(item.id, btn);
    element.appendChild(btn);
  }

  sync();

  return {
    element,
    getActive: () => activeId,
    setActive(id: string) {
      activeId = id;
      sync();
    },
  };
}

export interface VpModalOptions {
  title: string;
  /** Optional controls between the title and the close button. */
  headerActions?: Node;
  subtitle?: string;
  width?: string;
  zIndex?: number;
  closeOnBackdrop?: boolean;
  closeOnEsc?: boolean;
  content?: Node | Node[];
  footer?: Node | Node[];
  className?: string;
  onClose?: () => void;
}

export interface VpModalHandle {
  overlay: HTMLDivElement;
  dialog: HTMLDivElement;
  header: HTMLDivElement;
  body: HTMLDivElement;
  footer: HTMLDivElement | null;
  close: () => void;
}

export function createVpModal(options: VpModalOptions): VpModalHandle {
  injectVpSystemStyles();

  const overlay = createElement("div", "vp-overlay");
  if (options.zIndex !== undefined) overlay.style.zIndex = String(options.zIndex);

  const dialogClasses = ["vp-modal"];
  if (options.className) dialogClasses.push(options.className);
  const dialog = createElement("div", dialogClasses.join(" "));
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  if (options.width) dialog.style.width = options.width;

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    if (typeof window !== "undefined") {
      window.removeEventListener("keydown", handleKeyDown);
    }
    overlay.remove();
    options.onClose?.();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") close();
  };

  if (options.closeOnEsc !== false && typeof window !== "undefined") {
    window.addEventListener("keydown", handleKeyDown);
  }

  if (options.closeOnBackdrop !== false) {
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) close();
    });
  }

  const header = createElement("div", "vp-modal-header");
  const titleGroup = createElement("div", "vp-modal-title-group");
  titleGroup.appendChild(createElement("h3", "vp-modal-title", options.title));
  if (options.subtitle) {
    titleGroup.appendChild(createElement("p", "vp-modal-subtitle", options.subtitle));
  }
  const closeBtn = createVpButton({
    variant: "icon",
    icon: "close",
    title: "Cerrar",
    ariaLabel: "Cerrar diálogo",
    onClick: close,
  });
  header.append(titleGroup);
  if (options.headerActions) header.append(options.headerActions);
  header.append(closeBtn);

  const body = createElement("div", "vp-modal-body");
  if (options.content) {
    const nodes = Array.isArray(options.content) ? options.content : [options.content];
    for (const node of nodes) body.appendChild(node);
  }

  let footer: HTMLDivElement | null = null;
  if (options.footer) {
    footer = createElement("div", "vp-modal-footer");
    const nodes = Array.isArray(options.footer) ? options.footer : [options.footer];
    for (const node of nodes) footer.appendChild(node);
  }

  dialog.append(header, body);
  if (footer) dialog.appendChild(footer);
  overlay.appendChild(dialog);

  return { overlay, dialog, header, body, footer, close };
}

export function applyVpConfigGroup(group: HTMLElement, heading: HTMLElement, icon: VpIconName, accent: string) {
    group.classList.add("vp-config-group");
    group.style.setProperty("--vp-item-accent", accent);
    heading.classList.add("vp-config-group-head");
    const badge = document.createElement("span");
    badge.className = "vp-config-group-icon";
    badge.append(createVpIcon(icon));
    heading.prepend(badge);
}

export function syncVpRange(input: HTMLInputElement) {
    const min = Number(input.min || 0);
    const span = Number(input.max || 100) - min;
    input.style.setProperty("--vp-range-pct", (span > 0 ? (input.valueAsNumber - min) * 100 / span : 0) + "%");
}
