import {
    applyVpConfigGroup, createVpBadge, createVpButton, createVpModal, type VpIconName,
} from "@viper/ui-components";
import type { Game } from "../Game";
import { savePlatformMapForRoom } from "../platform/mapRuntime";

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = "") {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
}

function section(title: string, icon: VpIconName, accent: string) {
    const group = document.createElement("section");
    const heading = element("h3", "", title);
    applyVpConfigGroup(group, heading, icon, accent);
    group.append(heading);
    return group;
}

function message() {
    const node = element("div", "vp-map-message");
    node.setAttribute("role", "status");
    return {
        node,
        show(text: string, tone = "muted") {
            node.dataset.tone = tone;
            node.textContent = text;
        },
        error(error: unknown) {
            this.show(error instanceof Error ? error.message : String(error), "danger");
        },
    };
}

function parseMap(raw: string): { objects: unknown[] } {
    const data = JSON.parse(raw);
    if (!Array.isArray(data?.objects)) throw new Error("El mapa debe incluir una lista de objetos (objects).");
    return data;
}

function highlight(raw: string) {
    const escaped = raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return escaped.replace(/("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g, match => {
        const kind = match.startsWith('"') ? (match.endsWith(":") ? "key" : "string")
            : match === "null" ? "null" : /true|false/.test(match) ? "boolean" : "number";
        return '<span class="vp-json-' + kind + '">' + match + '</span>';
    });
}

function mapViewer(game: Game) {
    const panel = section("Mapa JSON", "code", "var(--vp-cyan)");
    panel.classList.add("vp-map-viewer");
    const feedback = message();
    const edit = element("input", "vp-check");
    edit.type = "checkbox";
    const toggle = element("label", "vp-check-row");
    toggle.append(edit, "Edición manual");
    panel.querySelector("h3")!.append(toggle);

    const editor = element("div", "vp-map-editor");
    const numbers = element("div", "vp-map-lines");
    numbers.setAttribute("aria-hidden", "true");
    const preview = element("pre", "vp-map-code");
    preview.tabIndex = 0;
    const input = element("textarea", "vp-map-code");
    input.setAttribute("aria-label", "Editar JSON del mapa");
    input.wrap = "off";
    input.spellcheck = false;
    input.hidden = true;
    editor.append(numbers, preview, input);
    const draw = (raw: string) => {
        preview.innerHTML = highlight(raw);
        numbers.textContent = raw.split("\n").map((_, i) => i + 1).join("\n");
    };
    input.oninput = () => draw(input.value);
    for (const event of ["keyup", "keydown", "keypress"]) input.addEventListener(event, e => e.stopPropagation());
    input.onscroll = () => {
        if (!edit.checked) return;
        numbers.scrollTop = preview.scrollTop = input.scrollTop;
        preview.scrollLeft = input.scrollLeft;
    };
    preview.onscroll = () => {
        if (!edit.checked) numbers.scrollTop = preview.scrollTop;
    };

    const filters = element("fieldset", "vp-map-filters");
    filters.append(element("legend", "", "Mostrar en la vista previa"));
    const omitted = new Set<string>();
    let snapshot = "";
    function refresh(force = false) {
        if (edit.checked) return;
        try {
            const data = { ...game.saveMap() };
            for (const key of omitted) delete data[key];
            // Ignore the changing timestamp between polls, but redraw on filter changes.
            const next = JSON.stringify({ ...data, timestamp: undefined });
            if (!force && next === snapshot) return;
            snapshot = next;
            const raw = JSON.stringify(data, null, 2);
            const limit = 200_000;
            edit.disabled = raw.length > limit;
            toggle.title = edit.disabled ? "Filtra objetos o descarga el mapa para editarlo completo." : "";
            draw(edit.disabled ? raw.slice(0, limit) + "\n… Vista parcial. La descarga incluye todo el mapa." : raw);
        } catch (error) { feedback.error(error); }
    }
    for (const [key, title] of Object.entries({
        gameVersion: "Versión", timestamp: "Fecha y hora", objects: "Objetos 3D",
        gameConfig: "Partida", playerConfig: "Jugador",
    })) {
        const option = element("label", "vp-check-row");
        const check = element("input", "vp-check");
        check.type = "checkbox";
        check.checked = true;
        check.onchange = () => {
            if (check.checked) omitted.delete(key);
            else omitted.add(key);
            refresh(true);
        };
        option.append(check, title);
        filters.append(option);
    }

    function load(data: { objects: unknown[] }) {
        game.loadMap(data);
        if (game.networkManager?.collaborativeMode) game.networkManager.broadcastMapSync(data);
    }
    const apply = createVpButton({ label: "Aplicar cambios", icon: "check", variant: "success", size: "sm" });
    const cancel = createVpButton({ label: "Cancelar", icon: "close", size: "sm" });
    const actions = element("div", "vp-map-actions");
    actions.append(cancel, apply);
    const clear = element("div", "vp-map-clear");
    const select = element("select", "vp-select");
    select.setAttribute("aria-label", "Sección para borrar");
    for (const [key, label] of Object.entries({
        objects: "Objetos 3D", gameConfig: "Configuración de partida",
        playerConfig: "Configuración del jugador", all: "Todo el mapa",
    })) select.add(new Option(label, key));
    const remove = createVpButton({ label: "Borrar", icon: "delete", variant: "danger", size: "sm" });
    remove.onclick = () => {
        const key = select.value;
        const back = createVpButton({ label: "Cancelar", size: "sm" });
        const accept = createVpButton({ label: "Borrar", icon: "delete", variant: "danger", size: "sm" });
        const modal = createVpModal({
            title: "¿Borrar esta sección?", width: "410px",
            content: document.createTextNode("Se borrará el contenido de «" + select.selectedOptions[0].text + "». Esta acción no se puede deshacer."),
            footer: [back, accept], onClose: () => remove.focus(),
        });
        back.onclick = modal.close;
        accept.onclick = () => {
            modal.close();
            try {
                const data = game.saveMap();
                if (key === "all" || key === "objects") data.objects = [];
                if (key === "all" || key === "gameConfig") data.gameConfig = null;
                if (key === "all" || key === "playerConfig") data.playerConfig = null;
                load(data);
                refresh(true);
                feedback.show("Mapa actualizado.", "success");
            } catch (error) { feedback.error(error); }
        };
        document.body.append(modal.overlay);
        back.focus();
    };
    clear.append(select, remove);
    function setEditing(active: boolean) {
        let raw = "";
        if (active) {
            try { raw = JSON.stringify(game.saveMap(), null, 2); }
            catch (error) {
                edit.checked = false;
                feedback.error(error);
                return;
            }
        }
        edit.checked = active;
        editor.classList.toggle("is-editing", active);
        input.hidden = actions.hidden = !active;
        filters.hidden = clear.hidden = active;
        preview.tabIndex = active ? -1 : 0;
        preview.setAttribute("aria-hidden", String(active));
        feedback.show(active ? "Editas el mapa completo, incluidas las secciones ocultas." : "");
        if (active) {
            input.value = raw;
            draw(input.value);
            input.focus({ preventScroll: true });
            input.scrollTop = preview.scrollTop;
            input.scrollLeft = preview.scrollLeft;
        } else {
            refresh(true);
            edit.focus();
        }
    }
    actions.hidden = true;
    edit.onchange = () => setEditing(edit.checked);
    cancel.onclick = () => setEditing(false);
    apply.onclick = () => {
        try {
            load(parseMap(input.value));
            setEditing(false);
            feedback.show("Cambios aplicados al mapa.", "success");
        } catch (error) { feedback.error(error); }
    };
    panel.append(editor, feedback.node, actions, filters, clear);
    return { panel, refresh, isEditing: () => edit.checked };
}

export function mountMapSaveLoad(container: HTMLElement, game: Game) {
    container.className = "vp-map-files";
    const viewer = mapViewer(game);
    const tools = element("div", "vp-map-tools");
    const save = section("Guardar mapa", "download", "var(--vp-green)");
    const status = message();
    status.show(game.roomId ? "Mapa activo · " + game.roomId : "Abre un mapa de la biblioteca para guardar en la plataforma.");
    const download = createVpButton({ label: "Descargar JSON", icon: "download", variant: "tinted", size: "sm" });
    download.onclick = () => {
        try {
            const blob = new Blob([JSON.stringify(game.saveMap(), null, 2)], { type: "application/json" });
            const link = document.createElement("a");
            link.href = URL.createObjectURL(blob);
            link.download = "mi_mapa.json";
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            status.show("Descarga iniciada.", "success");
        } catch (error) { status.error(error); }
    };
    const platform = createVpButton({ label: "Guardar en plataforma", icon: "clouds", variant: "success", size: "sm" });
    platform.onclick = async () => {
        platform.disabled = true;
        status.show("Guardando versión…", "warning");
        try {
            const saved = await savePlatformMapForRoom(game.roomId, game.saveMap());
            game.activePlatformMap = saved;
            status.show(`Versión ${saved.version} guardada · ${saved.objectCount} ${saved.objectCount === 1 ? "objeto" : "objetos"}`, "success");
        } catch (error) { status.error(error); }
        finally { platform.disabled = false; }
    };
    save.append(platform, download, status.node);

    const load = section("Cargar mapa", "folder", "var(--vp-amber)");
    const file = element("input", "vp-map-file");
    file.type = "file";
    file.accept = ".json";
    file.setAttribute("aria-label", "Archivo JSON del mapa");
    const result = message();
    const open = createVpButton({ label: "Cargar mapa", icon: "upload", variant: "accent", size: "sm", disabled: true });
    file.onchange = () => {
        open.disabled = !file.files?.length;
        result.show("");
    };
    open.onclick = async () => {
        const selected = file.files?.[0];
        if (!selected) return;
        if (viewer.isEditing()) return result.show("Aplica o cancela la edición manual antes de cargar.", "warning");
        open.disabled = file.disabled = true;
        try {
            const data = parseMap(await selected.text());
            if (viewer.isEditing()) return result.show("Carga cancelada por edición manual.", "warning");
            game.loadMap(data);
            viewer.refresh(true);
            result.show("Mapa cargado.", "success");
        } catch (error) { result.error(error); }
        finally { open.disabled = file.disabled = false; }
    };
    load.append(file, open, result.node);

    const collab = section("Edición colaborativa", "users", "var(--vp-purple)");
    const link = element("input", "vp-input");
    link.type = "text";
    link.readOnly = true;
    link.setAttribute("aria-label", "Enlace de colaboración");
    link.onfocus = () => link.select();
    const copy = createVpButton({ label: "Copiar enlace", icon: "copy", variant: "tinted", size: "sm" });
    const notice = message();
    copy.onclick = async () => {
        try {
            await navigator.clipboard.writeText(link.value);
            notice.show("Enlace copiado.", "success");
        } catch {
            link.select();
            notice.show(document.execCommand("copy") ? "Enlace copiado." : "Copia el enlace seleccionado.");
        }
    };
    const sharing = element("div", "vp-map-sharing");
    sharing.append(link, copy, notice.node);
    let active = Boolean(game.networkManager?.collaborativeMode);
    const toggle = element("div", "vp-map-actions");
    function renderCollaboration() {
        const action = createVpButton({
            label: active ? "Cerrar sesión colaborativa" : "Abrir sesión colaborativa",
            icon: active ? "close" : "users", size: "sm", variant: active ? "danger" : "tinted",
        });
        action.onclick = () => {
            active = !active;
            if (game.networkManager) game.networkManager.collaborativeMode = active;
            renderCollaboration();
            toggle.querySelector("button")?.focus();
        };
        toggle.replaceChildren(createVpBadge({
            size: "compact", tone: active ? "success" : "muted", text: active ? "Activa" : "Inactiva",
        }), action);
        sharing.hidden = !active;
        notice.show("");
        if (active) link.value = window.location.origin + "/editor/#" + (game.roomId || "");
    }
    renderCollaboration();
    collab.append(toggle, sharing);
    tools.append(save, load, collab);
    container.replaceChildren(tools, viewer.panel);
    return viewer.refresh;
}
