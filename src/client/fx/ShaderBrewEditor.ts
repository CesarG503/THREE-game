import "@viper/ui-theme-vanilla/install";
import { createVpButton, injectVpSystemStyles } from "@viper/ui-components";
import { systemThemes, type SystemTheme } from "@viper/ui-engine/core";
import { app } from "../vendor/shaderbrew/src/app.js";

injectVpSystemStyles();
if (window.parent !== window) app.quickStart.container.style.display = "none";

const bar = document.createElement("div");
bar.className = "vp-panel";
bar.style.cssText = [
  "position:fixed",
  "left:270px",
  "top:6px",
  "z-index:10001",
  "display:flex",
  "align-items:center",
  "gap:8px",
  "padding:6px 10px",
  "border-radius:var(--vp-radius)",
  "color:var(--vp-text)",
  "font-family:var(--vp-font)",
].join(";");

const apply = createVpButton({
  label: "Aplicar material al objeto",
  variant: "primary",
  size: "sm",
  icon: "check",
  onClick: () => {
    window.parent.postMessage(
      {
        type: "shaderbrew-apply",
        project: {
          ...app.getProjectState(),
          pbr: { enabled: app.pbrGenerator.enabled, params: app.pbrGenerator.params },
        },
      },
      location.origin,
    );
  },
});

const close = createVpButton({
  label: "Cerrar",
  variant: "secondary",
  size: "sm",
  icon: "close",
  onClick: () => window.parent.postMessage({ type: "shaderbrew-close" }, location.origin),
});

const credits = document.createElement("a");
credits.href = "/shaderbrew/credits.html";
credits.target = "_blank";
credits.rel = "noopener noreferrer";
credits.textContent = "Créditos y licencias";
credits.style.cssText = [
  "color:var(--vp-accent)",
  "font-family:var(--vp-font-display)",
  "font-size:12.5px",
  "font-weight:600",
  "padding:0 6px",
  "text-decoration:underline",
  "text-underline-offset:3px",
  "white-space:nowrap",
].join(";");

bar.append(apply, close, credits);
document.body.append(bar);

function applyParentTheme(theme: SystemTheme) {
  if (!theme || typeof theme.id !== "string") return;
  try {
    systemThemes.activate(theme.id);
    return;
  } catch {
    // Not registered yet inside this isolated iframe document.
  }
  try {
    const flat: SystemTheme = {
      schemaVersion: theme.schemaVersion,
      id: theme.id,
      name: theme.name,
      version: theme.version,
      tokens: theme.tokens,
      styles: theme.styles,
    };
    systemThemes.register(flat);
    systemThemes.activate(flat.id);
  } catch {
    // Keep the last valid mounted theme on malformed payload.
  }
}

window.addEventListener("message", (event) => {
  if (event.origin !== location.origin || event.source !== window.parent) return;
  if (event.data?.type === "shaderbrew-theme" && event.data.theme) {
    applyParentTheme(event.data.theme as SystemTheme);
    return;
  }
  if (event.data?.type === "shaderbrew-load" && event.data.project) {
    app.applyProject(event.data.project);
    app.pbrGenerator.enabled = !!event.data.project.pbr?.enabled;
    Object.assign(app.pbrGenerator.params, event.data.project.pbr?.params);
  }
});

window.parent.postMessage({ type: "shaderbrew-ready" }, location.origin);
