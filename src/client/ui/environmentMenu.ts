import { applyVpConfigGroup as environmentGroup, syncVpRange as syncRange } from "@viper/ui-components";
export { environmentGroup };
import { injectConfigPanelStyles } from "./configPanelStyles";
import "./environmentMenu.css";

export function syncEnvironmentRanges(root: HTMLElement) {
    root.querySelectorAll<HTMLInputElement>("input.vp-range").forEach(syncRange);
}

export function setupEnvironmentMenu(root: HTMLElement) {
    injectConfigPanelStyles();
    root.classList.add("vp-environment");
    root.addEventListener("input", event => {
        if (event.target instanceof HTMLInputElement && event.target.type === "range") syncRange(event.target);
    });
    const group = document.createElement("section");
    const heading = document.createElement("h3");
    heading.textContent = "Construcción y movimiento";
    group.append(heading);
    environmentGroup(group, heading, "widget", "var(--vp-cyan)");
    root.append(group);
    return group;
}
