import { app } from "../vendor/shaderbrew/src/app.js";
if (window.parent !== window) app.quickStart.container.style.display = "none";
const bar = document.createElement("div");
bar.style.cssText = "position:fixed;left:270px;top:0;z-index:10001;display:flex;gap:8px;background:#141a20;padding:5px;color:white";
const apply = document.createElement("button");
apply.textContent = "Aplicar material al objeto";
apply.onclick = () => {
  window.parent.postMessage({type:"shaderbrew-apply", project:{...app.getProjectState(),pbr:{enabled:app.pbrGenerator.enabled,params:app.pbrGenerator.params}}}, location.origin);
};
const close = document.createElement("button");
close.textContent = "Cerrar";
close.onclick = () => window.parent.postMessage({type:"shaderbrew-close"}, location.origin);
const credits = document.createElement("a");
credits.href = "/shaderbrew/credits.html";
credits.target = "_blank";
credits.textContent = "Créditos y licencias";
bar.append(apply, close, credits);
document.body.append(bar);
window.addEventListener("message", event => {
  if (event.origin !== location.origin || event.source !== window.parent) return;
  if (event.data?.type === "shaderbrew-load" && event.data.project) {
    app.applyProject(event.data.project);
    app.pbrGenerator.enabled = !!event.data.project.pbr?.enabled;
    Object.assign(app.pbrGenerator.params, event.data.project.pbr?.params);
  }
});
window.parent.postMessage({type:"shaderbrew-ready"}, location.origin);
