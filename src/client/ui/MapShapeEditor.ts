// @ts-nocheck
import { createVpButton, createVpModal, createVpTabs } from "@viper/ui-components";
import { normalizeTextureSettings } from "../utils/TextureMapping";
import { listAssets } from "../platform/api";

export class MapShapeEditor {
    constructor(game, constructionMenu) {
        this.game = game;
        this.constructionMenu = constructionMenu;
        this.isVisible = false;
        
        this.zoom = 2; // Pixels per meter
        this.offsetX = 0;
        this.offsetZ = 0;
        this.isDragging = false;
        this.isDrawing = false;
        this.drawMode = true; 
        this.lastMouse = { x: 0, y: 0 };
        
        this.cellSize = 10; // Meters per cell

        this.config = {
            shapeType: "rect",
            mapSizeX: 100,
            mapSizeZ: 100,
            customGrid: [],
            customCellSize: 10,
            groundTexturePath: null,
            groundTextureAssetId: null,
            groundTextureSettings: { fitMode: "auto", tileSize: 5, repeatX: 1, repeatY: 1, offsetX: 0, offsetY: 0, rotation: 0, patternVariation: false },
            groundGroups: [],
            customGridGroups: {},
            customGridShapes: {}
        };

        this.customTextureAssets = [];
        this.activeGroupId = "default";
        this.selectedGroupIdForEditing = "default";
        this.activeCellShape = "full";

        this.selectionBox = null; // { startX, startZ, endX, endZ, mode }
        this.useAreaSelection = false;

        this.initUI();
    }

    initUI() {
        this.observer = new ResizeObserver(() => this.resizeCanvas());
        const mainArea = document.createElement('div');
        mainArea.className = 'map-shape-editor-main';

        // Canvas Area
        const canvasContainer = document.createElement('div');
        canvasContainer.className = 'map-shape-editor-canvas';

        this.canvas = document.createElement('canvas');
        this.ctx = this.canvas.getContext('2d');
        canvasContainer.appendChild(this.canvas);

        // Sidebar
        const sidebar = document.createElement('div');
        sidebar.className = 'map-shape-editor-sidebar';

        this.buildSidebar(sidebar);
        mainArea.append(canvasContainer, sidebar);
        this.container = mainArea;

        this.setupCanvasEvents(canvasContainer);
    }

    buildSidebar(sidebar) {
        this.tabs = createVpTabs({
            items: [
                { id: "floor", label: "Suelo" },
                { id: "walls", label: "Paredes" },
                { id: "ceiling", label: "Techo" },
            ],
            activeId: "floor",
            onChange: id => {
                this.activeTab = id;
                this.syncTabs();
                this.draw();
            },
        });
        sidebar.append(this.tabs.element);
        // Container for Floor Editor
        const floorEditorContent = document.createElement('div');
        this.floorEditorContent = floorEditorContent;
        floorEditorContent.classList.add("mse-stack");

        // Container for Walls Editor
        const wallsEditorContent = document.createElement('div');
        this.wallsEditorContent = wallsEditorContent;
        wallsEditorContent.classList.add("mse-stack");

        // Container for Ceiling Editor
        const ceilingEditorContent = document.createElement('div');
        this.ceilingEditorContent = ceilingEditorContent;
        ceilingEditorContent.classList.add("mse-stack");

        // Shape Type
        const shapeGroup = document.createElement('div');
        shapeGroup.classList.add("mse-stack");
        shapeGroup.innerHTML = `<label>Forma Base</label>`;
        
        const shapeSelect = document.createElement('select');
        shapeSelect.classList.add("vp-select");
        shapeSelect.innerHTML = `
            <option value="rect">Rectángulo Clásico</option>
            <option value="circle">Círculo</option>
            <option value="custom">Forma Personalizada (Pintar)</option>
        `;
        shapeSelect.onchange = (e) => {
            this.config.shapeType = e.target.value;
            this.updateVisibility();
            this.draw();
        };
        this.shapeSelect = shapeSelect;
        shapeGroup.appendChild(shapeSelect);

        // Dimensions Group
        const dimGroup = document.createElement('div');
        this.dimGroup = dimGroup;
        dimGroup.classList.add("mse-stack");
        dimGroup.innerHTML = `<label>Dimensiones Globales</label>`;
        
        const createInput = (label, id) => {
            const row = document.createElement('div');
            row.classList.add("mse-row");
            row.innerHTML = `<span>${label}</span> <input class="vp-input" id="${id}" type="number" step="10" min="10">`;
            return row;
        };

        dimGroup.appendChild(createInput("Ancho (X):", "mse-size-x"));
        dimGroup.appendChild(createInput("Largo (Z):", "mse-size-z"));

        // Instructions for Custom Mode
        const customInfo = document.createElement('div');
        this.customInfo = customInfo;
        customInfo.classList.add("mse-section");
        
        const rowCell = document.createElement('div');
        rowCell.classList.add("mse-row");
        rowCell.innerHTML = `<span>Tamaño de Bloque:</span> <input class="vp-input" id="mse-cell-size" type="number" step="1" min="1" max="100">`;
        customInfo.appendChild(rowCell);

        const rowSel = document.createElement('div');
        rowSel.classList.add("mse-row");
        const checkSel = document.createElement('input');
        checkSel.type = 'checkbox';
        checkSel.className = "vp-check";
        checkSel.id = 'mse-area-select';
        checkSel.onchange = (e) => { this.useAreaSelection = e.target.checked; };
        
        const labelSel = document.createElement('label');
        labelSel.textContent = "Selección por Área (Arrastrar)";
        labelSel.htmlFor = 'mse-area-select';
        
        rowSel.appendChild(labelSel);
        rowSel.appendChild(checkSel);
        customInfo.appendChild(rowSel);

        const instructions = document.createElement('div');
        instructions.innerHTML = `
            <b>Controles:</b><br><br>
            • Click Izquierdo: Pintar<br>
            • Click Derecho: Borrar<br>
            • Rueda del Ratón: Zoom<br>
            • Click Medio + Arrastrar: Mover cámara
        `;
        customInfo.appendChild(instructions);

        // Ground Groups list section (only visible in custom mode)
        const groupsSection = document.createElement('div');
        this.groupsSection = groupsSection;
        groupsSection.classList.add("mse-section");
        
        const groupsHeader = document.createElement('div');
        groupsHeader.classList.add("mse-row");
        groupsHeader.innerHTML = `<label>Grupos de Suelo</label>`;
        
        const addGroupBtn = createVpButton({ variant: "secondary", size: "sm" });
        addGroupBtn.textContent = "+ Añadir";

        addGroupBtn.onclick = () => this.addNewGroundGroup();
        groupsHeader.appendChild(addGroupBtn);
        groupsSection.appendChild(groupsHeader);

        const groupsContainer = document.createElement('div');
        groupsContainer.classList.add("mse-stack");
        this.groupsContainer = groupsContainer;
        groupsSection.appendChild(groupsContainer);
        floorEditorContent.appendChild(groupsSection);

        // Block Shape Selection Section (only visible in custom mode)
        const shapesSection = document.createElement('div');
        this.shapesSection = shapesSection;
        shapesSection.classList.add("mse-section");
        shapesSection.innerHTML = `<label>Forma del Suelo</label>`;

        const shapesGrid = document.createElement('div');
        shapesGrid.classList.add("mse-choices");
        
        const shapes = [
            { id: "full", char: "█", title: "Completo" },
            { id: "nw", char: "◤", title: "Diagonal Sup-Izq" },
            { id: "ne", char: "◥", title: "Diagonal Sup-Der" },
            { id: "se", char: "◢", title: "Diagonal Inf-Der" },
            { id: "sw", char: "◣", title: "Diagonal Inf-Izq" }
        ];

        shapes.forEach((sh) => {
            const btn = createVpButton({ variant: "secondary", size: "sm" });
            btn.type = "button";
            btn.className += " mse-shape-select-btn";
            btn.title = sh.title;
            btn.dataset.shapeId = sh.id;
            btn.textContent = sh.char;

            btn.onclick = () => {
                this.activeCellShape = sh.id;
                this.syncShapeButtons();
            };
            shapesGrid.appendChild(btn);
        });
        shapesSection.appendChild(shapesGrid);
        floorEditorContent.appendChild(shapesSection);

        // Group Properties Panel (Visible for currently selected group)
        const groupPropertiesSection = document.createElement('div');
        this.groupPropertiesSection = groupPropertiesSection;
        groupPropertiesSection.classList.add("mse-section");
        floorEditorContent.appendChild(groupPropertiesSection);

        // Copy Groups Panel (Floor)
        this.createCopyPanel(floorEditorContent, "floor");

        // Walls Advanced Editor controls
        const wallGroupsSection = document.createElement('div');
        this.wallGroupsSection = wallGroupsSection;
        wallGroupsSection.classList.add("mse-section");
        
        const wallGroupsHeader = document.createElement('div');
        wallGroupsHeader.classList.add("mse-row");
        wallGroupsHeader.innerHTML = `<label>Grupos de Pared</label>`;
        
        const addWallGroupBtn = createVpButton({ variant: "secondary", size: "sm" });
        addWallGroupBtn.textContent = "+ Añadir";

        addWallGroupBtn.onclick = () => this.addNewWallGroup();
        wallGroupsHeader.appendChild(addWallGroupBtn);
        wallGroupsSection.appendChild(wallGroupsHeader);

        const wallGroupsContainer = document.createElement('div');
        wallGroupsContainer.classList.add("mse-stack");
        this.wallGroupsContainer = wallGroupsContainer;
        wallGroupsSection.appendChild(wallGroupsContainer);
        wallsEditorContent.appendChild(wallGroupsSection);

        const wallPropertiesSection = document.createElement('div');
        this.wallPropertiesSection = wallPropertiesSection;
        wallPropertiesSection.classList.add("mse-section");
        wallsEditorContent.appendChild(wallPropertiesSection);

        // Copy Groups Panel (Walls)
        this.createCopyPanel(wallsEditorContent, "walls");

        // Ceilings Editor Controls
        const ceilingShapesSection = document.createElement('div');
        this.ceilingShapesSection = ceilingShapesSection;
        ceilingShapesSection.classList.add("mse-section");
        ceilingShapesSection.innerHTML = `<label>Forma del Techo</label>`;

        const ceilingShapesGrid = document.createElement('div');
        ceilingShapesGrid.classList.add("mse-choices");
        
        const ceilingShapesList = [
            { id: "full", char: "█", title: "Completo" },
            { id: "nw", char: "◤", title: "Diagonal Sup-Izq" },
            { id: "ne", char: "◥", title: "Diagonal Sup-Der" },
            { id: "se", char: "◢", title: "Diagonal Inf-Der" },
            { id: "sw", char: "◣", title: "Diagonal Inf-Izq" }
        ];

        ceilingShapesList.forEach((sh) => {
            const btn = createVpButton({ variant: "secondary", size: "sm" });
            btn.type = "button";
            btn.className += " mse-ceiling-shape-select-btn";
            btn.title = sh.title;
            btn.dataset.shapeId = sh.id;
            btn.textContent = sh.char;

            btn.onclick = () => {
                this.activeCeilingShape = sh.id;
                this.syncCeilingShapeButtons();
            };
            ceilingShapesGrid.appendChild(btn);
        });
        ceilingShapesSection.appendChild(ceilingShapesGrid);
        ceilingEditorContent.appendChild(ceilingShapesSection);

        const ceilingGroupsSection = document.createElement('div');
        this.ceilingGroupsSection = ceilingGroupsSection;
        ceilingGroupsSection.classList.add("mse-section");
        
        const ceilingGroupsHeader = document.createElement('div');
        ceilingGroupsHeader.classList.add("mse-row");
        ceilingGroupsHeader.innerHTML = `<label>Grupos de Techo</label>`;
        
        const addCeilingGroupBtn = createVpButton({ variant: "secondary", size: "sm" });
        addCeilingGroupBtn.textContent = "+ Añadir";

        addCeilingGroupBtn.onclick = () => this.addNewCeilingGroup();
        ceilingGroupsHeader.appendChild(addCeilingGroupBtn);
        ceilingGroupsSection.appendChild(ceilingGroupsHeader);

        const ceilingGroupsContainer = document.createElement('div');
        ceilingGroupsContainer.classList.add("mse-stack");
        this.ceilingGroupsContainer = ceilingGroupsContainer;
        ceilingGroupsSection.appendChild(ceilingGroupsContainer);
        ceilingEditorContent.appendChild(ceilingGroupsSection);

        const ceilingPropertiesSection = document.createElement('div');
        this.ceilingPropertiesSection = ceilingPropertiesSection;
        ceilingPropertiesSection.classList.add("mse-section");
        ceilingEditorContent.appendChild(ceilingPropertiesSection);

        // Copy Groups Panel (Ceiling)
        this.createCopyPanel(ceilingEditorContent, "ceiling");

        // Append global sections to sidebar first
        sidebar.appendChild(shapeGroup);
        sidebar.appendChild(dimGroup);
        sidebar.appendChild(customInfo);

        // Append tab editors
        sidebar.appendChild(floorEditorContent);
        sidebar.appendChild(wallsEditorContent);
        sidebar.appendChild(ceilingEditorContent);

    }

    setupCanvasEvents(container) {
        this.themeObserver = new MutationObserver(() => this.draw());

        this.canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            const zoomFactor = 1.1;
            if (e.deltaY < 0) {
                this.zoom *= zoomFactor;
            } else {
                this.zoom /= zoomFactor;
            }
            this.zoom = Math.max(0.5, Math.min(this.zoom, 10));
            this.draw();
        });

        this.canvas.addEventListener('contextmenu', e => e.preventDefault());

        this.canvas.addEventListener('mousedown', (e) => {
            if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
                this.isDragging = true;
                this.lastMouse = { x: e.clientX, y: e.clientY };
            } else if (this.config.shapeType === 'custom') {
                this.drawMode = e.button === 0; // left click = paint, right click = erase
                if (this.useAreaSelection) {
                    const worldCoords = this.getWorldCoords(e);
                    const gridCoords = this.getGridCoords(worldCoords);
                    this.selectionBox = {
                        startX: gridCoords.x, startZ: gridCoords.z,
                        endX: gridCoords.x, endZ: gridCoords.z,
                        mode: this.drawMode
                    };
                } else {
                    this.isDrawing = true;
                    this.handleGridInteraction(e);
                }
            }
        });

        this.canvas.addEventListener('mousemove', (e) => {
            if (this.isDragging) {
                this.offsetX += (e.clientX - this.lastMouse.x);
                this.offsetZ += (e.clientY - this.lastMouse.y);
                this.lastMouse = { x: e.clientX, y: e.clientY };
                this.draw();
            } else if (this.config.shapeType === 'custom') {
                if (this.useAreaSelection && this.selectionBox) {
                    const worldCoords = this.getWorldCoords(e);
                    const gridCoords = this.getGridCoords(worldCoords);
                    this.selectionBox.endX = gridCoords.x;
                    this.selectionBox.endZ = gridCoords.z;
                    this.draw();
                } else if (this.isDrawing) {
                    this.handleGridInteraction(e);
                }
            }
        });

        window.addEventListener('mouseup', () => {
            this.isDragging = false;
            this.isDrawing = false;
            
            if (this.selectionBox) {
                this.applySelectionBox();
                this.selectionBox = null;
                this.draw();
            }
        });
    }

    getWorldCoords(e) {
        const rect = this.canvas.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;
        const worldX = (mouseX - this.canvas.width/2 - this.offsetX) / this.zoom;
        const worldZ = (mouseY - this.canvas.height/2 - this.offsetZ) / this.zoom;
        return { x: worldX, z: worldZ };
    }

    getGridCoords(worldCoords) {
        return {
            x: Math.floor(worldCoords.x / this.config.customCellSize),
            z: Math.floor(worldCoords.z / this.config.customCellSize)
        };
    }

    applySelectionBox() {
        const minX = Math.min(this.selectionBox.startX, this.selectionBox.endX);
        const maxX = Math.max(this.selectionBox.startX, this.selectionBox.endX);
        const minZ = Math.min(this.selectionBox.startZ, this.selectionBox.endZ);
        const maxZ = Math.max(this.selectionBox.startZ, this.selectionBox.endZ);

        if (!this.config.customGridGroups) this.config.customGridGroups = {};
        if (!this.config.customGridShapes) this.config.customGridShapes = {};
        if (!this.config.customGridWallGroups) this.config.customGridWallGroups = {};
        if (!this.config.customGridCeilingGroups) this.config.customGridCeilingGroups = {};
        if (!this.config.customGridCeilingShapes) this.config.customGridCeilingShapes = {};

        if (this.activeTab === "walls") {
            for (let x = minX; x <= maxX; x++) {
                for (let z = minZ; z <= maxZ; z++) {
                    const key = `${x},${z}`;
                    if (this.config.customGrid.includes(key)) {
                        if (this.selectionBox.mode) {
                            this.config.customGridWallGroups[key] = this.activeWallGroupId;
                        } else {
                            delete this.config.customGridWallGroups[key];
                        }
                    }
                }
            }
            return;
        }

        if (this.activeTab === "ceiling") {
            for (let x = minX; x <= maxX; x++) {
                for (let z = minZ; z <= maxZ; z++) {
                    const key = `${x},${z}`;
                    if (this.selectionBox.mode) {
                        this.config.customGridCeilingGroups[key] = this.activeCeilingGroupId;
                        this.config.customGridCeilingShapes[key] = this.activeCeilingShape || "full";
                    } else {
                        delete this.config.customGridCeilingGroups[key];
                        delete this.config.customGridCeilingShapes[key];
                    }
                }
            }
            return;
        }

        for (let x = minX; x <= maxX; x++) {
            for (let z = minZ; z <= maxZ; z++) {
                const key = `${x},${z}`;
                if (this.selectionBox.mode) {
                    if (!this.config.customGrid.includes(key)) {
                        this.config.customGrid.push(key);
                        // Auto-generate ceiling if not already present
                        if (!this.config.customGridCeilingGroups[key]) {
                            this.config.customGridCeilingGroups[key] = "default";
                            this.config.customGridCeilingShapes[key] = "full";
                        }
                    }
                    this.config.customGridGroups[key] = this.activeGroupId;
                    this.config.customGridShapes[key] = this.activeCellShape || "full";
                } else {
                    const idx = this.config.customGrid.indexOf(key);
                    if (idx > -1) {
                        this.config.customGrid.splice(idx, 1);
                    }
                    delete this.config.customGridGroups[key];
                    delete this.config.customGridShapes[key];
                }
            }
        }
    }

    handleGridInteraction(e) {
        const worldCoords = this.getWorldCoords(e);
        const gridCoords = this.getGridCoords(worldCoords);
        const key = `${gridCoords.x},${gridCoords.z}`;
        
        if (!this.config.customGridGroups) this.config.customGridGroups = {};
        if (!this.config.customGridShapes) this.config.customGridShapes = {};
        if (!this.config.customGridWallGroups) this.config.customGridWallGroups = {};
        if (!this.config.customGridCeilingGroups) this.config.customGridCeilingGroups = {};
        if (!this.config.customGridCeilingShapes) this.config.customGridCeilingShapes = {};

        if (this.activeTab === "walls") {
            if (this.config.customGrid.includes(key)) {
                if (this.drawMode) {
                    if (this.config.customGridWallGroups[key] !== this.activeWallGroupId) {
                        this.config.customGridWallGroups[key] = this.activeWallGroupId;
                        this.draw();
                    }
                } else {
                    if (this.config.customGridWallGroups[key]) {
                        delete this.config.customGridWallGroups[key];
                        this.draw();
                    }
                }
            }
            return;
        }

        if (this.activeTab === "ceiling") {
            if (this.drawMode) {
                let changed = false;
                if (this.config.customGridCeilingGroups[key] !== this.activeCeilingGroupId) {
                    this.config.customGridCeilingGroups[key] = this.activeCeilingGroupId;
                    changed = true;
                }
                if (this.config.customGridCeilingShapes[key] !== this.activeCeilingShape) {
                    this.config.customGridCeilingShapes[key] = this.activeCeilingShape;
                    changed = true;
                }
                if (changed) {
                    this.draw();
                }
            } else {
                if (this.config.customGridCeilingGroups[key] || this.config.customGridCeilingShapes[key]) {
                    delete this.config.customGridCeilingGroups[key];
                    delete this.config.customGridCeilingShapes[key];
                    this.draw();
                }
            }
            return;
        }

        if (this.drawMode) {
            let changed = false;
            if (!this.config.customGrid.includes(key)) {
                this.config.customGrid.push(key);
                changed = true;
                // Auto-generate ceiling if not already present
                if (!this.config.customGridCeilingGroups[key]) {
                    this.config.customGridCeilingGroups[key] = "default";
                    this.config.customGridCeilingShapes[key] = "full";
                }
            }
            if (this.config.customGridGroups[key] !== this.activeGroupId) {
                this.config.customGridGroups[key] = this.activeGroupId;
                changed = true;
            }
            if (this.config.customGridShapes[key] !== this.activeCellShape) {
                this.config.customGridShapes[key] = this.activeCellShape;
                changed = true;
            }
            if (changed) {
                this.draw();
            }
        } else {
            const idx = this.config.customGrid.indexOf(key);
            if (idx > -1) {
                this.config.customGrid.splice(idx, 1);
                delete this.config.customGridGroups[key];
                delete this.config.customGridShapes[key];
                this.draw();
            }
        }
    }

    open(tab = "floor") {
        if (this.isVisible) return;
        this.isVisible = true;
        const previousFocus = document.activeElement;
        this.modal = createVpModal({
            title: "Editor de forma del mapa",
            className: "vp-map-shape",
            zIndex: 10000,
            closeOnBackdrop: false,
            content: this.container,
            footer: [
                createVpButton({ label: "Cancelar", variant: "secondary", onClick: () => this.close() }),
                createVpButton({ label: "Aplicar cambios", variant: "success", onClick: () => this.applyAndClose() }),
            ],
            onClose: () => {
                this.isVisible = this.isDrawing = this.isDragging = false;
                this.observer.disconnect();
                this.themeObserver.disconnect();
                this.modal = null;
                previousFocus?.focus();
            },
        });
        this.modal.overlay.id = "map-shape-editor";
        document.body.append(this.modal.overlay);
        this.observer.observe(this.canvas.parentElement);
        this.themeObserver.observe(document.documentElement, { attributeFilter: ["data-vp-system-theme"] });
        this.shapeSelect.focus();
        
        // Sync config from game
        const env = this.game.environmentConfig || {};
        this.config.shapeType = env.shapeType || "rect";
        this.config.mapSizeX = env.mapSizeX || 100;
        this.config.mapSizeZ = env.mapSizeZ || 100;
        this.config.customGrid = [...(env.customGrid || [])];
        this.config.customCellSize = env.customCellSize || 10;
        
        // Sync ground groups
        this.config.groundGroups = (env.groundGroups && env.groundGroups.length > 0) ? JSON.parse(JSON.stringify(env.groundGroups)) : [
            {
                id: "default",
                name: "Suelo 1",
                color: "#FF9800",
                texturePath: env.groundTexturePath || null,
                textureAssetId: env.groundTextureAssetId || null,
                textureSettings: normalizeTextureSettings(env.groundTextureSettings || { tileSize: 5 })
            }
        ];
        
        this.config.customGridGroups = env.customGridGroups ? { ...env.customGridGroups } : {};
        this.config.customGridShapes = env.customGridShapes ? { ...env.customGridShapes } : {};

        // Sync advanced walls
        this.config.invisibleWallsAdvanced = !!env.invisibleWallsAdvanced;
        this.config.customGridWallGroups = env.customGridWallGroups ? { ...env.customGridWallGroups } : {};
        this.config.invisibleWallsGroups = (env.invisibleWallsGroups && env.invisibleWallsGroups.length > 0) ? JSON.parse(JSON.stringify(env.invisibleWallsGroups)) : [
            {
                id: "default",
                name: "Pared 1",
                color: "#FF5722",
                texturePath: null,
                textureAssetId: null,
                textureSettings: normalizeTextureSettings({ tileSize: 5 }),
                height: 10,
                opacity: 1.0,
                transparent: false
            }
        ];

        // Sync ceilings
        this.config.ceilingsEnabled = !!env.ceilingsEnabled;
        this.config.ceilingsAdvanced = !!env.ceilingsAdvanced;
        this.config.ceilingGroups = (env.ceilingGroups && env.ceilingGroups.length > 0) ? JSON.parse(JSON.stringify(env.ceilingGroups)) : [
            {
                id: "default",
                name: "Techo 1",
                color: "#E040FB",
                texturePath: null,
                textureAssetId: null,
                textureSettings: normalizeTextureSettings({ tileSize: 5 })
            }
        ];
        this.config.customGridCeilingGroups = env.customGridCeilingGroups ? { ...env.customGridCeilingGroups } : {};
        this.config.customGridCeilingShapes = env.customGridCeilingShapes ? { ...env.customGridCeilingShapes } : {};

        // Force colors on default groups if missing
        const defaultG = this.config.groundGroups.find(g => g.id === "default");
        if (defaultG && !defaultG.color) defaultG.color = "#FF9800";

        const defaultW = this.config.invisibleWallsGroups.find(w => w.id === "default");
        if (defaultW && !defaultW.color) defaultW.color = "#FF5722";

        const defaultC = this.config.ceilingGroups.find(c => c.id === "default");
        if (defaultC && !defaultC.color) defaultC.color = "#E040FB";

        // Ensure color3D exists for backward compatibility
        this.config.groundGroups.forEach((g: any) => {
            if (!g.color3D) g.color3D = g.color || "#FF9800";
        });
        this.config.invisibleWallsGroups.forEach((w: any) => {
            if (!w.color3D) w.color3D = w.color || "#FF5722";
        });
        this.config.ceilingGroups.forEach((c: any) => {
            if (!c.color3D) c.color3D = c.color || "#E040FB";
        });

        // Backward compatibility: map existing cells
        this.config.customGrid.forEach(key => {
            if (!this.config.customGridGroups[key]) {
                this.config.customGridGroups[key] = "default";
            }
            if (!this.config.customGridShapes[key]) {
                this.config.customGridShapes[key] = "full";
            }
            if (!this.config.customGridWallGroups[key]) {
                this.config.customGridWallGroups[key] = "default";
            }
            if (!this.config.customGridCeilingGroups[key]) {
                this.config.customGridCeilingGroups[key] = "default";
            }
            if (!this.config.customGridCeilingShapes[key]) {
                this.config.customGridCeilingShapes[key] = "full";
            }
        });

        this.activeGroupId = "default";
        this.selectedGroupIdForEditing = "default";
        this.activeCellShape = "full";

        this.activeWallGroupId = "default";
        this.selectedWallGroupIdForEditing = "default";

        this.activeCeilingGroupId = "default";
        this.selectedCeilingGroupIdForEditing = "default";
        this.activeCeilingShape = "full";

        this.activeTab = tab; // floor | walls | ceiling

        // Load custom textures uploaded by player
        this.customTextureAssets = [];
        this.loadCustomTextures();

        this.useAreaSelection = false;
        this.selectionBox = null;

        this.shapeSelect.value = this.config.shapeType;
        document.getElementById("mse-size-x").value = this.config.mapSizeX;
        document.getElementById("mse-size-z").value = this.config.mapSizeZ;
        document.getElementById("mse-cell-size").value = this.config.customCellSize;
        document.getElementById("mse-area-select").checked = this.useAreaSelection;

        // Reset view
        this.zoom = 4;
        this.offsetX = 0;
        this.offsetZ = 0;

        this.updateVisibility();
        this.syncShapeButtons();
        this.syncCeilingShapeButtons();
        this.syncTabs();
        this.resizeCanvas();
    }

    close() {
        this.modal?.close();
    }

    applyAndClose() {
        // Read dims
        this.config.mapSizeX = parseFloat(document.getElementById("mse-size-x").value) || 100;
        this.config.mapSizeZ = parseFloat(document.getElementById("mse-size-z").value) || 100;
        this.config.customCellSize = parseFloat(document.getElementById("mse-cell-size").value) || 10;

        // Ensure at least one grid block if custom
        if (this.config.shapeType === 'custom' && this.config.customGrid.length === 0) {
            this.config.customGrid.push("0,0");
            if (!this.config.customGridGroups) this.config.customGridGroups = {};
            this.config.customGridGroups["0,0"] = "default";
            if (!this.config.customGridShapes) this.config.customGridShapes = {};
            this.config.customGridShapes["0,0"] = "full";
            if (!this.config.customGridWallGroups) this.config.customGridWallGroups = {};
            this.config.customGridWallGroups["0,0"] = "default";
            if (!this.config.customGridCeilingGroups) this.config.customGridCeilingGroups = {};
            this.config.customGridCeilingGroups["0,0"] = "default";
            if (!this.config.customGridCeilingShapes) this.config.customGridCeilingShapes = {};
            this.config.customGridCeilingShapes["0,0"] = "full";
        }

        // Sync default group to root for backward compatibility
        const defaultGroup = this.config.groundGroups.find(g => g.id === "default") || this.config.groundGroups[0];
        if (defaultGroup) {
            this.config.groundTexturePath = defaultGroup.texturePath;
            this.config.groundTextureAssetId = defaultGroup.textureAssetId;
            this.config.groundTextureSettings = normalizeTextureSettings(defaultGroup.textureSettings);
        }

        // Force advanced walls option to true if they edited walls
        if (this.activeTab === "walls") {
            this.config.invisibleWallsAdvanced = true;
            this.config.invisibleWalls = true;
        }
        if (this.activeTab === "ceiling") {
            this.config.ceilingsAdvanced = true;
            this.config.ceilingsEnabled = true;
        }

        const newConfig = {
            shapeType: this.config.shapeType,
            mapSizeX: this.config.mapSizeX,
            mapSizeZ: this.config.mapSizeZ,
            customGrid: this.config.customGrid,
            customCellSize: this.config.customCellSize,
            groundTexturePath: this.config.groundTexturePath,
            groundTextureAssetId: this.config.groundTextureAssetId,
            groundTextureSettings: normalizeTextureSettings(this.config.groundTextureSettings),
            groundGroups: this.config.groundGroups,
            customGridGroups: this.config.customGridGroups,
            customGridShapes: this.config.customGridShapes,
            invisibleWalls: this.config.invisibleWalls ?? (this.game.environmentConfig?.invisibleWalls ?? false),
            invisibleWallsAdvanced: this.config.invisibleWallsAdvanced,
            invisibleWallsGroups: this.config.invisibleWallsGroups,
            customGridWallGroups: this.config.customGridWallGroups,
            ceilingsEnabled: this.config.ceilingsEnabled ?? (this.game.environmentConfig?.ceilingsEnabled ?? false),
            ceilingsAdvanced: this.config.ceilingsAdvanced ?? (this.game.environmentConfig?.ceilingsAdvanced ?? false),
            ceilingGroups: this.config.ceilingGroups,
            customGridCeilingGroups: this.config.customGridCeilingGroups,
            customGridCeilingShapes: this.config.customGridCeilingShapes
        };

        this.game.updateEnvironmentConfig(newConfig);
        
        if (this.game.networkManager && this.game.networkManager.collaborativeMode) {
            const mapJson = this.game.saveMap();
            this.game.networkManager.broadcastMapSync(mapJson);
        }

        // Refresh parent menu if needed
        if (this.constructionMenu.environmentConfigPanel) {
            this.constructionMenu.renderSettings(this.constructionMenu.environmentConfigPanel);
        }

        this.close();
    }

    addNewGroundGroup() {
        const id = "group_" + Date.now();
        const colors = ["#4CAF50", "#2196F3", "#9C27B0", "#E91E63", "#00BCD4", "#8BC34A", "#FFEB3B", "#FF5722", "#E040FB", "#00E676"];
        const color = colors[this.config.groundGroups.length % colors.length];
        const name = "Suelo " + (this.config.groundGroups.length + 1);
        
        const newGroup = {
            id,
            name,
            color,
            color3D: color,
            texturePath: null,
            textureAssetId: null,
            textureSettings: { fitMode: "auto", tileSize: 5, repeatX: 1, repeatY: 1, offsetX: 0, offsetY: 0, rotation: 0, patternVariation: false }
        };

        this.config.groundGroups.push(newGroup);
        this.activeGroupId = id;
        this.selectedGroupIdForEditing = id;

        this.renderGroups();
        this.renderSelectedGroupSettings();
        this.draw();
    }

    deleteGroundGroup(groupId) {
        if (groupId === "default") return;

        this.config.groundGroups = this.config.groundGroups.filter(g => g.id !== groupId);

        // Reassign cells
        if (this.config.customGridGroups) {
            Object.keys(this.config.customGridGroups).forEach((key) => {
                if (this.config.customGridGroups[key] === groupId) {
                    this.config.customGridGroups[key] = "default";
                }
            });
        }

        if (this.activeGroupId === groupId) {
            this.activeGroupId = "default";
        }
        if (this.selectedGroupIdForEditing === groupId) {
            this.selectedGroupIdForEditing = "default";
        }

        this.renderGroups();
        this.renderSelectedGroupSettings();
        this.draw();
    }

    renderGroupList(container, groups, activeId, select, remove) {
        container.replaceChildren();
        for (const group of groups || []) {
            const row = document.createElement("div");
            row.className = "mse-row";
            const choice = createVpButton({
                label: group.name, size: "sm", variant: "secondary", className: "mse-group",
                onClick: () => select(group.id),
            });
            choice.setAttribute("aria-pressed", String(activeId === group.id));
            const swatch = document.createElement("span");
            swatch.className = "mse-swatch";
            swatch.style.backgroundColor = group.color;
            choice.prepend(swatch);
            row.append(choice);
            if (group.id !== "default") {
                row.append(createVpButton({
                    variant: "danger", size: "sm", icon: "close",
                    ariaLabel: `Eliminar grupo ${group.name}`, onClick: () => remove(group.id),
                }));
            }
            container.append(row);
        }
    }

    renderGroups() {
        this.renderGroupList(this.groupsContainer, this.config.groundGroups, this.activeGroupId, id => {
            this.activeGroupId = id;
            this.selectedGroupIdForEditing = id;
            this.renderGroups();
            this.renderSelectedGroupSettings();
        }, id => this.deleteGroundGroup(id));
    }

    renderSelectedGroupSettings() {
        if (!this.groupPropertiesSection) return;
        this.groupPropertiesSection.innerHTML = "";

        const group = this.config.groundGroups.find(g => g.id === this.selectedGroupIdForEditing);
        if (!group) return;

        const sectionTitle = document.createElement('label');
        sectionTitle.classList.add("mse-heading");
        sectionTitle.textContent = this.config.shapeType === 'custom' ? `Propiedades: ${group.name}` : "Suelo predeterminado";
        this.groupPropertiesSection.appendChild(sectionTitle);

        if (this.config.shapeType === 'custom') {
            const nameRow = document.createElement('div');
            nameRow.classList.add("mse-stack");
            nameRow.innerHTML = `<span>Nombre:</span>`;
            
            const nameInput = document.createElement('input');
            nameInput.type = "text";
            nameInput.className = "vp-input";
            nameInput.value = group.name;

            nameInput.oninput = (e) => {
                group.name = e.target.value || "Suelo";
                this.renderGroups();
                sectionTitle.textContent = `Propiedades: ${group.name}`;
            };
            nameRow.appendChild(nameInput);
            this.groupPropertiesSection.appendChild(nameRow);

            const colorRow = document.createElement('div');
            colorRow.classList.add("mse-row");
            colorRow.innerHTML = `<span>Color en Editor:</span>`;
            
            const colorInput = document.createElement('input');
            colorInput.type = "color";
            colorInput.className = "vp-color";
            colorInput.value = group.color || "#FF9800";

            colorInput.oninput = (e) => {
                group.color = e.target.value;
                this.renderGroups();
                this.draw();
            };
            colorRow.appendChild(colorInput);
            this.groupPropertiesSection.appendChild(colorRow);

            const color3DRow = document.createElement('div');
            color3DRow.classList.add("mse-row");
            color3DRow.innerHTML = `<span>Color 3D (suelo):</span>`;
            
            const color3DInput = document.createElement('input');
            color3DInput.type = "color";
            color3DInput.className = "vp-color";
            color3DInput.value = group.color3D || group.color || "#FF9800";

            color3DInput.oninput = (e) => {
                group.color3D = e.target.value;
                this.draw();
            };
            color3DRow.appendChild(color3DInput);
            this.groupPropertiesSection.appendChild(color3DRow);
        }

        const textureSubGroup = document.createElement('div');
        textureSubGroup.classList.add("mse-stack");
        
        const textureHeader = document.createElement('span');
        textureHeader.textContent = "Texturas Predeterminadas";
        textureHeader.classList.add("mse-heading");
        textureSubGroup.appendChild(textureHeader);

        const groundTextureGrid = document.createElement('div');
        groundTextureGrid.classList.add("mse-choices");
        
        const groundTextures = [
            { name: "Ninguna", path: null, color: "#333" },
            { name: "Ladrillo", path: "/assets/textures/obj/brick.png" },
            { name: "Concreto", path: "/assets/textures/obj/concrete.png" },
            { name: "Madera", path: "/assets/textures/obj/wood.png" },
            { name: "Hierro", path: "/assets/textures/obj/hierro.png" }
        ];

        groundTextures.forEach((tex) => {
            const btn = createVpButton({ variant: "secondary", size: "sm" });
            btn.type = "button";
            btn.className += " mse-ground-texture-btn";
            btn.title = tex.name;
            btn.dataset.texturePath = tex.path || "";
            btn.style.backgroundColor = tex.color || "transparent";
            if (tex.path) btn.style.backgroundImage = `url("${tex.path}")`;
            btn.onclick = () => {
                group.texturePath = tex.path;
                group.textureAssetId = null;
                this.syncSelectedGroupTextureButtons(group);
            };
            groundTextureGrid.appendChild(btn);
        });
        textureSubGroup.appendChild(groundTextureGrid);

        const customTextureHeader = document.createElement('span');
        customTextureHeader.textContent = "Tus Texturas Subidas";
        customTextureHeader.classList.add("mse-heading");
        textureSubGroup.appendChild(customTextureHeader);

        const customTextureGrid = document.createElement('div');
        customTextureGrid.classList.add("mse-choices");
        this.customTextureGrid = customTextureGrid;

        const assets = this.customTextureAssets || [];
        if (assets.length === 0) {
            const empty = document.createElement("div");
            empty.textContent = "Sin texturas subidas.";
            empty.classList.add("mse-empty");
            customTextureGrid.appendChild(empty);
        } else {
            assets.forEach((asset) => {
                const btn = createVpButton({ variant: "secondary", size: "sm" });
                btn.className += " mse-ground-texture-btn mse-custom-texture-btn";
                btn.title = asset.name;
                btn.dataset.texturePath = asset.fileUrl || "";
                btn.style.backgroundImage = `url("${asset.fileUrl}")`;
                btn.onclick = () => {
                    group.texturePath = asset.fileUrl;
                    group.textureAssetId = asset.id;
                    this.syncSelectedGroupTextureButtons(group);
                };
                customTextureGrid.appendChild(btn);
            });
        }
        textureSubGroup.appendChild(customTextureGrid);
        this.groupPropertiesSection.appendChild(textureSubGroup);

        const groundModeRow = document.createElement('div');
        groundModeRow.classList.add("mse-row");
        const groundModeLabel = document.createElement('span');
        groundModeLabel.textContent = "Modo";
        groundModeLabel.classList.add("mse-row");
        this.groupFitModeSelect = document.createElement('select');
        this.groupFitModeSelect.classList.add("vp-select");
        this.groupFitModeSelect.innerHTML = `
            <option value="auto">Repetir por tamaño</option>
            <option value="stretch">Estirar por pieza</option>
        `;
        this.groupFitModeSelect.onchange = (e) => this.updateSelectedGroupTextureSetting("fitMode", e.target.value);
        groundModeRow.appendChild(groundModeLabel);
        groundModeRow.appendChild(this.groupFitModeSelect);
        this.groupPropertiesSection.appendChild(groundModeRow);

        const groundSettingsGrid = document.createElement('div');
        groundSettingsGrid.classList.add("mse-settings");
        
        const makeGroundInput = (key, label, step, min = null) => {
            const wrap = document.createElement('label');
            wrap.classList.add("mse-stack");
            const input = document.createElement('input');
            input.type = "number";
            input.className = "vp-input";
            input.step = String(step);
            if (min !== null) input.min = String(min);

            input.onchange = (e) => {
                const value = parseFloat(e.target.value);
                if (!isNaN(value)) this.updateSelectedGroupTextureSetting(key, value);
            };
            wrap.textContent = label;
            wrap.appendChild(input);
            this[`groupTextureInput_${key}`] = input;
            return wrap;
        };

        groundSettingsGrid.appendChild(makeGroundInput("tileSize", "Baldosa", 0.25, 0.1));
        groundSettingsGrid.appendChild(makeGroundInput("repeatX", "Repetir U", 0.25, 0.05));
        groundSettingsGrid.appendChild(makeGroundInput("repeatY", "Repetir V", 0.25, 0.05));
        groundSettingsGrid.appendChild(makeGroundInput("rotation", "Rotación", 5));
        groundSettingsGrid.appendChild(makeGroundInput("offsetX", "Mover U", 0.05));
        groundSettingsGrid.appendChild(makeGroundInput("offsetY", "Mover V", 0.05));
        this.groupPropertiesSection.appendChild(groundSettingsGrid);

        const groundPatternRow = document.createElement('label');
        groundPatternRow.classList.add("mse-row");
        const groundPatternText = document.createElement('span');
        groundPatternText.textContent = "Variar patrón por bloque";
        const groundPatternInput = document.createElement('input');
        groundPatternInput.type = "checkbox";
        groundPatternInput.className = "vp-check";
        groundPatternInput.onchange = (e) => this.updateSelectedGroupTextureSetting("patternVariation", e.target.checked);
        this.groupTextureInput_patternVariation = groundPatternInput;
        groundPatternRow.appendChild(groundPatternText);
        groundPatternRow.appendChild(groundPatternInput);
        this.groupPropertiesSection.appendChild(groundPatternRow);

        this.syncSelectedGroupTextureControls();
    }

    syncSelectedGroupTextureButtons(group) {
        if (!this.container) return;
        const buttons = this.container.querySelectorAll(".mse-ground-texture-btn");
        buttons.forEach((btn) => {
            const path = btn.dataset.texturePath || "";
            const selected = (group.texturePath || "") === path;
            btn.setAttribute("aria-pressed", String(selected));
        });
    }

    syncSelectedGroupTextureControls() {
        const group = this.config.groundGroups.find(g => g.id === this.selectedGroupIdForEditing);
        if (!group) return;

        const settings = normalizeTextureSettings(group.textureSettings || { tileSize: 5 });
        group.textureSettings = settings;

        if (this.groupFitModeSelect) this.groupFitModeSelect.value = settings.fitMode;
        ["tileSize", "repeatX", "repeatY", "offsetX", "offsetY", "rotation"].forEach((key) => {
            const input = this[`groupTextureInput_${key}`];
            if (input) input.value = String(settings[key]);
        });
        if (this.groupTextureInput_patternVariation) {
            this.groupTextureInput_patternVariation.checked = settings.patternVariation;
        }
        this.syncSelectedGroupTextureButtons(group);
    }

    updateSelectedGroupTextureSetting(key, value) {
        const group = this.config.groundGroups.find(g => g.id === this.selectedGroupIdForEditing);
        if (!group) return;

        group.textureSettings = normalizeTextureSettings({
            ...(group.textureSettings || {}),
            [key]: value
        });
        this.syncSelectedGroupTextureControls();
    }

    addNewWallGroup() {
        const id = "wall_group_" + Date.now();
        const colors = ["#FF5722", "#E91E63", "#9C27B0", "#2196F3", "#00BCD4", "#4CAF50", "#FFEB3B", "#FF9800", "#795548", "#607D8B"];
        const color = colors[this.config.invisibleWallsGroups.length % colors.length];
        const name = "Pared " + (this.config.invisibleWallsGroups.length + 1);
        
        const newGroup = {
            id,
            name,
            color,
            color3D: color,
            texturePath: null,
            textureAssetId: null,
            textureSettings: { fitMode: "auto", tileSize: 5, repeatX: 1, repeatY: 1, offsetX: 0, offsetY: 0, rotation: 0, patternVariation: false },
            height: 10,
            opacity: 1.0,
            transparent: false
        };

        this.config.invisibleWallsGroups.push(newGroup);
        this.activeWallGroupId = id;
        this.selectedWallGroupIdForEditing = id;

        this.renderWallGroups();
        this.renderSelectedWallGroupSettings();
        this.draw();
    }

    deleteWallGroup(groupId) {
        if (groupId === "default") return;

        this.config.invisibleWallsGroups = this.config.invisibleWallsGroups.filter(g => g.id !== groupId);

        // Reassign walls
        if (this.config.customGridWallGroups) {
            Object.keys(this.config.customGridWallGroups).forEach((key) => {
                if (this.config.customGridWallGroups[key] === groupId) {
                    this.config.customGridWallGroups[key] = "default";
                }
            });
        }

        if (this.activeWallGroupId === groupId) {
            this.activeWallGroupId = "default";
        }
        if (this.selectedWallGroupIdForEditing === groupId) {
            this.selectedWallGroupIdForEditing = "default";
        }

        this.renderWallGroups();
        this.renderSelectedWallGroupSettings();
        this.draw();
    }

    renderWallGroups() {
        this.renderGroupList(this.wallGroupsContainer, this.config.invisibleWallsGroups, this.activeWallGroupId, id => {
            this.activeWallGroupId = id;
            this.selectedWallGroupIdForEditing = id;
            this.renderWallGroups();
            this.renderSelectedWallGroupSettings();
        }, id => this.deleteWallGroup(id));
    }

    renderSelectedWallGroupSettings() {
        if (!this.wallPropertiesSection) return;
        this.wallPropertiesSection.innerHTML = "";

        const group = this.config.invisibleWallsGroups.find(g => g.id === this.selectedWallGroupIdForEditing);
        if (!group) return;

        const sectionTitle = document.createElement('label');
        sectionTitle.classList.add("mse-heading");
        sectionTitle.textContent = `Propiedades: ${group.name}`;
        this.wallPropertiesSection.appendChild(sectionTitle);

        // Name
        const nameRow = document.createElement('div');
        nameRow.classList.add("mse-stack");
        nameRow.innerHTML = `<span>Nombre:</span>`;
        const nameInput = document.createElement('input');
        nameInput.type = "text";
        nameInput.className = "vp-input";
        nameInput.value = group.name;

        nameInput.oninput = (e) => {
            group.name = e.target.value || "Pared";
            this.renderWallGroups();
            sectionTitle.textContent = `Propiedades: ${group.name}`;
        };
        nameRow.appendChild(nameInput);
        this.wallPropertiesSection.appendChild(nameRow);

        // Color Picker (Editor)
        const colorRow = document.createElement('div');
        colorRow.classList.add("mse-row");
        colorRow.innerHTML = `<span>Color en Editor:</span>`;
        const colorInput = document.createElement('input');
        colorInput.type = "color";
        colorInput.className = "vp-color";
        colorInput.value = group.color || "#FF5722";

        colorInput.oninput = (e) => {
            group.color = e.target.value;
            this.renderWallGroups();
            this.draw();
        };
        colorRow.appendChild(colorInput);
        this.wallPropertiesSection.appendChild(colorRow);

        // Color Picker (3D)
        const color3DRow = document.createElement('div');
        color3DRow.classList.add("mse-row");
        color3DRow.innerHTML = `<span>Color 3D (pared):</span>`;
        const color3DInput = document.createElement('input');
        color3DInput.type = "color";
        color3DInput.className = "vp-color";
        color3DInput.value = group.color3D || group.color || "#FF5722";

        color3DInput.oninput = (e) => {
            group.color3D = e.target.value;
            this.draw();
        };
        color3DRow.appendChild(color3DInput);
        this.wallPropertiesSection.appendChild(color3DRow);

        // Height Input / Slider
        const heightRow = document.createElement('div');
        heightRow.classList.add("mse-stack");
        heightRow.innerHTML = `<div><span>Altura (metros):</span><span id="mse-wall-height-val">${group.height}</span></div>`;
        const heightSlider = document.createElement('input');
        heightSlider.type = "range";
        heightSlider.className = "vp-range";
        heightSlider.min = "1";
        heightSlider.max = "100";
        heightSlider.value = group.height || 10;

        heightSlider.oninput = (e) => {
            const val = parseInt(e.target.value);
            group.height = val;
            document.getElementById("mse-wall-height-val").textContent = String(val);
        };
        heightRow.appendChild(heightSlider);
        this.wallPropertiesSection.appendChild(heightRow);

        // Opacity Slider and Transparent checkbox
        const opacityRow = document.createElement('div');
        opacityRow.classList.add("mse-stack");
        opacityRow.innerHTML = `<div><span>Opacidad (0 a 1):</span><span id="mse-wall-opacity-val">${group.opacity.toFixed(1)}</span></div>`;
        const opacitySlider = document.createElement('input');
        opacitySlider.type = "range";
        opacitySlider.className = "vp-range";
        opacitySlider.min = "0";
        opacitySlider.max = "1";
        opacitySlider.step = "0.1";
        opacitySlider.value = String(group.opacity === undefined ? 1 : group.opacity);

        opacitySlider.oninput = (e) => {
            const val = parseFloat(e.target.value);
            group.opacity = val;
            group.transparent = val < 1.0;
            document.getElementById("mse-wall-opacity-val").textContent = val.toFixed(1);
            transCheck.checked = val === 0;
        };
        opacityRow.appendChild(opacitySlider);
        this.wallPropertiesSection.appendChild(opacityRow);

        const transRow = document.createElement('label');
        transRow.classList.add("mse-row");
        transRow.innerHTML = `<span>Completamente Transparente (Invis.)</span>`;
        const transCheck = document.createElement('input');
        transCheck.type = "checkbox";
        transCheck.className = "vp-check";
        transCheck.checked = group.opacity === 0;
        transCheck.onchange = (e) => {
            const checked = e.target.checked;
            group.opacity = checked ? 0 : 1;
            group.transparent = checked;
            opacitySlider.value = checked ? "0" : "1";
            document.getElementById("mse-wall-opacity-val").textContent = checked ? "0.0" : "1.0";
        };
        transRow.appendChild(transCheck);
        this.wallPropertiesSection.appendChild(transRow);

        // Texture Manager for Walls
        const textureSubGroup = document.createElement('div');
        textureSubGroup.classList.add("mse-stack");
        
        const textureHeader = document.createElement('span');
        textureHeader.textContent = "Texturas Predeterminadas";
        textureHeader.classList.add("mse-heading");
        textureSubGroup.appendChild(textureHeader);

        const groundTextureGrid = document.createElement('div');
        groundTextureGrid.classList.add("mse-choices");
        
        const groundTextures = [
            { name: "Ninguna", path: null, color: "#333" },
            { name: "Ladrillo", path: "/assets/textures/obj/brick.png" },
            { name: "Concreto", path: "/assets/textures/obj/concrete.png" },
            { name: "Madera", path: "/assets/textures/obj/wood.png" },
            { name: "Hierro", path: "/assets/textures/obj/hierro.png" }
        ];

        groundTextures.forEach((tex) => {
            const btn = createVpButton({ variant: "secondary", size: "sm" });
            btn.type = "button";
            btn.className += " mse-wall-texture-btn";
            btn.title = tex.name;
            btn.dataset.texturePath = tex.path || "";
            btn.style.backgroundColor = tex.color || "transparent";
            if (tex.path) btn.style.backgroundImage = `url("${tex.path}")`;
            btn.onclick = () => {
                group.texturePath = tex.path;
                group.textureAssetId = null;
                this.syncSelectedWallGroupTextureButtons(group);
            };
            groundTextureGrid.appendChild(btn);
        });
        textureSubGroup.appendChild(groundTextureGrid);

        const customTextureHeader = document.createElement('span');
        customTextureHeader.textContent = "Tus Texturas Subidas";
        customTextureHeader.classList.add("mse-heading");
        textureSubGroup.appendChild(customTextureHeader);

        const customTextureGrid = document.createElement('div');
        customTextureGrid.classList.add("mse-choices");

        const assets = this.customTextureAssets || [];
        if (assets.length === 0) {
            const empty = document.createElement("div");
            empty.textContent = "Sin texturas subidas.";
            empty.classList.add("mse-empty");
            customTextureGrid.appendChild(empty);
        } else {
            assets.forEach((asset) => {
                const btn = createVpButton({ variant: "secondary", size: "sm" });
                btn.className += " mse-wall-texture-btn mse-wall-custom-texture-btn";
                btn.title = asset.name;
                btn.dataset.texturePath = asset.fileUrl || "";
                btn.style.backgroundImage = `url("${asset.fileUrl}")`;
                btn.onclick = () => {
                    group.texturePath = asset.fileUrl;
                    group.textureAssetId = asset.id;
                    this.syncSelectedWallGroupTextureButtons(group);
                };
                customTextureGrid.appendChild(btn);
            });
        }
        textureSubGroup.appendChild(customTextureGrid);
        this.wallPropertiesSection.appendChild(textureSubGroup);

        // Wall Texture fit settings
        const groundModeRow = document.createElement('div');
        groundModeRow.classList.add("mse-row");
        const groundModeLabel = document.createElement('span');
        groundModeLabel.textContent = "Modo Textura";
        groundModeLabel.classList.add("mse-row");
        this.wallFitModeSelect = document.createElement('select');
        this.wallFitModeSelect.classList.add("vp-select");
        this.wallFitModeSelect.innerHTML = `
            <option value="auto">Repetir por tamaño</option>
            <option value="stretch">Estirar por pieza</option>
        `;
        this.wallFitModeSelect.onchange = (e) => this.updateSelectedWallGroupTextureSetting("fitMode", e.target.value);
        groundModeRow.appendChild(groundModeLabel);
        groundModeRow.appendChild(this.wallFitModeSelect);
        this.wallPropertiesSection.appendChild(groundModeRow);

        const groundSettingsGrid = document.createElement('div');
        groundSettingsGrid.classList.add("mse-settings");
        
        const makeGroundInput = (key, label, step, min = null) => {
            const wrap = document.createElement('label');
            wrap.classList.add("mse-stack");
            const input = document.createElement('input');
            input.type = "number";
            input.className = "vp-input";
            input.step = String(step);
            if (min !== null) input.min = String(min);

            input.onchange = (e) => {
                const value = parseFloat(e.target.value);
                if (!isNaN(value)) this.updateSelectedWallGroupTextureSetting(key, value);
            };
            wrap.textContent = label;
            wrap.appendChild(input);
            this[`wallTextureInput_${key}`] = input;
            return wrap;
        };

        groundSettingsGrid.appendChild(makeGroundInput("tileSize", "Baldosa", 0.25, 0.1));
        groundSettingsGrid.appendChild(makeGroundInput("repeatX", "Repetir U", 0.25, 0.05));
        groundSettingsGrid.appendChild(makeGroundInput("repeatY", "Repetir V", 0.25, 0.05));
        groundSettingsGrid.appendChild(makeGroundInput("rotation", "Rotación", 5));
        groundSettingsGrid.appendChild(makeGroundInput("offsetX", "Mover U", 0.05));
        groundSettingsGrid.appendChild(makeGroundInput("offsetY", "Mover V", 0.05));
        this.wallPropertiesSection.appendChild(groundSettingsGrid);

        const groundPatternRow = document.createElement('label');
        groundPatternRow.classList.add("mse-row");
        const groundPatternText = document.createElement('span');
        groundPatternText.textContent = "Variar patrón por bloque";
        const groundPatternInput = document.createElement('input');
        groundPatternInput.type = "checkbox";
        groundPatternInput.className = "vp-check";
        groundPatternInput.onchange = (e) => this.updateSelectedWallGroupTextureSetting("patternVariation", e.target.checked);
        this.wallTextureInput_patternVariation = groundPatternInput;
        groundPatternRow.appendChild(groundPatternText);
        groundPatternRow.appendChild(groundPatternInput);
        this.wallPropertiesSection.appendChild(groundPatternRow);

        this.syncSelectedWallGroupTextureControls();
    }

    syncSelectedWallGroupTextureButtons(group) {
        if (!this.container) return;
        const buttons = this.container.querySelectorAll(".mse-wall-texture-btn");
        buttons.forEach((btn) => {
            const path = btn.dataset.texturePath || "";
            const selected = (group.texturePath || "") === path;
            btn.setAttribute("aria-pressed", String(selected));
        });
    }

    syncSelectedWallGroupTextureControls() {
        const group = this.config.invisibleWallsGroups.find(g => g.id === this.selectedWallGroupIdForEditing);
        if (!group) return;

        const settings = normalizeTextureSettings(group.textureSettings || { tileSize: 5 });
        group.textureSettings = settings;

        if (this.wallFitModeSelect) this.wallFitModeSelect.value = settings.fitMode;
        ["tileSize", "repeatX", "repeatY", "offsetX", "offsetY", "rotation"].forEach((key) => {
            const input = this[`wallTextureInput_${key}`];
            if (input) input.value = String(settings[key]);
        });
        if (this.wallTextureInput_patternVariation) {
            this.wallTextureInput_patternVariation.checked = settings.patternVariation;
        }
        this.syncSelectedWallGroupTextureButtons(group);
    }

    updateSelectedWallGroupTextureSetting(key, value) {
        const group = this.config.invisibleWallsGroups.find(g => g.id === this.selectedWallGroupIdForEditing);
        if (!group) return;

        group.textureSettings = normalizeTextureSettings({
            ...(group.textureSettings || {}),
            [key]: value
        });
        this.syncSelectedWallGroupTextureControls();
    }

    syncTabs() {
        const isFloor = this.activeTab === "floor";
        const isWalls = this.activeTab === "walls";
        const isCeiling = this.activeTab === "ceiling";
        
        this.tabs.setActive(this.activeTab);

        // Show/hide sections
        this.floorEditorContent.style.display = isFloor ? "flex" : "none";
        this.wallsEditorContent.style.display = isWalls ? "flex" : "none";
        this.ceilingEditorContent.style.display = isCeiling ? "flex" : "none";

        if (isFloor) {
            this.renderGroups();
            this.renderSelectedGroupSettings();
        } else if (isWalls) {
            this.renderWallGroups();
            this.renderSelectedWallGroupSettings();
        } else if (isCeiling) {
            this.renderCeilingGroups();
            this.renderSelectedCeilingGroupSettings();
        }
    }

    async loadCustomTextures() {
        try {
            this.customTextureAssets = await listAssets("mine", "TEXTURE");
        } catch (err) {
            console.warn("No se pudieron cargar tus texturas", err);
            this.customTextureAssets = [];
        }
        this.renderSelectedGroupSettings();
        this.renderSelectedWallGroupSettings();
        this.renderSelectedCeilingGroupSettings();
    }

    hexToRgba(hex, opacity) {
        let c = hex.substring(1);
        if (c.length === 3) {
            c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
        }
        const r = parseInt(c.substring(0, 2), 16);
        const g = parseInt(c.substring(2, 4), 16);
        const b = parseInt(c.substring(4, 6), 16);
        return `rgba(${r}, ${g}, ${b}, ${opacity})`;
    }

    syncToolButtons() {
        if (!this.container) return;
        const paintBtn = this.paintToolBtn;
        const eraseBtn = this.eraseToolBtn;
        if (!paintBtn || !eraseBtn) return;

        const isPaint = this.selectedTool === "paint";
        
        paintBtn.setAttribute("aria-pressed", String(isPaint));
        eraseBtn.setAttribute("aria-pressed", String(!isPaint));
    }

    updateVisibility() {
        const isCustom = this.config.shapeType === 'custom';
        this.dimGroup.style.display = isCustom ? 'none' : 'flex';
        this.customInfo.style.display = isCustom ? 'flex' : 'none';
        this.groupsSection.style.display = isCustom ? 'flex' : 'none';
        this.shapesSection.style.display = isCustom ? 'flex' : 'none';

        if (!isCustom) {
            document.getElementById("mse-size-x").disabled = this.config.shapeType === 'circle';
            if (this.config.shapeType === 'circle') {
                document.getElementById("mse-size-z").disabled = true;
                document.getElementById("mse-size-z").value = document.getElementById("mse-size-x").value;
            } else {
                document.getElementById("mse-size-x").disabled = false;
                document.getElementById("mse-size-z").disabled = false;
            }
            this.selectedGroupIdForEditing = "default";
            this.activeGroupId = "default";
        }

        this.renderGroups();
        this.renderSelectedGroupSettings();
        this.syncShapeButtons();
    }

    resizeCanvas() {
        const rect = this.canvas.parentElement.getBoundingClientRect();
        this.canvas.width = rect.width;
        this.canvas.height = rect.height;
        this.draw();
    }

    draw() {
        if (!this.ctx) return;
        
        const w = this.canvas.width;
        const h = this.canvas.height;
        
        const styles = getComputedStyle(this.canvas);
        const color = name => styles.getPropertyValue("--vp-" + name).trim();
        const tint = (name, percent) => `color-mix(in srgb, ${color(name)} ${percent}%, transparent)`;
        this.ctx.clearRect(0, 0, w, h);

        this.ctx.save();
        this.ctx.translate(w/2 + this.offsetX, h/2 + this.offsetZ);
        this.ctx.scale(this.zoom, this.zoom);

        // Draw Origin Crosshair
        this.ctx.beginPath();
        this.ctx.strokeStyle = tint("muted", 40);
        this.ctx.lineWidth = 2 / this.zoom;
        this.ctx.moveTo(-1000, 0); this.ctx.lineTo(1000, 0);
        this.ctx.moveTo(0, -1000); this.ctx.lineTo(0, 1000);
        this.ctx.stroke();

        // Draw current shape
        if (this.config.shapeType === "rect") {
            const sx = parseFloat(document.getElementById("mse-size-x")?.value || this.config.mapSizeX);
            const sz = parseFloat(document.getElementById("mse-size-z")?.value || this.config.mapSizeZ);
            
            this.ctx.fillStyle = tint("success", 40);
            this.ctx.strokeStyle = color("success");
            this.ctx.lineWidth = 2 / this.zoom;
            this.ctx.fillRect(-sx/2, -sz/2, sx, sz);
            this.ctx.strokeRect(-sx/2, -sz/2, sx, sz);

            // Draw grid lines inside
            this.ctx.strokeStyle = tint("text", 10);
            this.ctx.lineWidth = 1 / this.zoom;
            this.ctx.beginPath();
            for (let x = -sx/2; x <= sx/2; x+=this.config.customCellSize) {
                this.ctx.moveTo(x, -sz/2); this.ctx.lineTo(x, sz/2);
            }
            for (let z = -sz/2; z <= sz/2; z+=this.config.customCellSize) {
                this.ctx.moveTo(-sx/2, z); this.ctx.lineTo(sx/2, z);
            }
            this.ctx.stroke();

        } else if (this.config.shapeType === "circle") {
            let diam = parseFloat(document.getElementById("mse-size-x")?.value || this.config.mapSizeX);
            const inputZ = document.getElementById("mse-size-z");
            if (inputZ && document.activeElement !== inputZ) inputZ.value = diam;
            
            const radius = diam / 2;
            
            this.ctx.fillStyle = tint("accent", 40);
            this.ctx.strokeStyle = color("accent");
            this.ctx.lineWidth = 2 / this.zoom;
            
            this.ctx.beginPath();
            this.ctx.arc(0, 0, radius, 0, Math.PI * 2);
            this.ctx.fill();
            this.ctx.stroke();

        } else if (this.config.shapeType === "custom") {
            const cs = parseFloat(document.getElementById("mse-cell-size")?.value) || this.config.customCellSize || 10;
            this.config.customCellSize = cs; // sync

            // Draw background grid lightly
            const vW = w / this.zoom;
            const vH = h / this.zoom;
            const startX = Math.floor((-vW/2 - this.offsetX/this.zoom) / cs) * cs;
            const startZ = Math.floor((-vH/2 - this.offsetZ/this.zoom) / cs) * cs;
            
            this.ctx.strokeStyle = tint("text", 6);
            this.ctx.lineWidth = 1 / this.zoom;
            this.ctx.beginPath();
            for (let x = startX; x < startX + vW + cs; x += cs) {
                this.ctx.moveTo(x, startZ); this.ctx.lineTo(x, startZ + vH + cs);
            }
            for (let z = startZ; z < startZ + vH + cs; z += cs) {
                this.ctx.moveTo(startX, z); this.ctx.lineTo(startX + vW + cs, z);
            }
            this.ctx.stroke();

            // Draw filled cells
            const customGridGroups = this.config.customGridGroups || {};
            const groundGroups = this.config.groundGroups || [];
            const customGridShapes = this.config.customGridShapes || {};

            this.config.customGrid.forEach(key => {
                const [gx, gz] = key.split(',').map(Number);
                const x = gx * cs;
                const z = gz * cs;

                const groupId = customGridGroups[key] || "default";
                const group = groundGroups.find(g => g.id === groupId) || groundGroups[0] || { color: "#FF9800" };
                const baseColor = group.color || "#FF9800";
                
                const isFaded = this.activeTab === "walls" || this.activeTab === "ceiling";
                this.ctx.fillStyle = this.hexToRgba(baseColor, isFaded ? 0.15 : 0.6);
                this.ctx.strokeStyle = isFaded ? this.hexToRgba(baseColor, 0.25) : baseColor;
                this.ctx.lineWidth = 2 / this.zoom;
                
                const shape = customGridShapes[key] || "full";
                
                if (shape === "full") {
                    this.ctx.fillRect(x, z, cs, cs);
                    this.ctx.strokeRect(x, z, cs, cs);
                } else {
                    this.ctx.beginPath();
                    if (shape === "nw") {
                        this.ctx.moveTo(x, z);
                        this.ctx.lineTo(x, z + cs);
                        this.ctx.lineTo(x + cs, z);
                    } else if (shape === "ne") {
                        this.ctx.moveTo(x, z);
                        this.ctx.lineTo(x + cs, z);
                        this.ctx.lineTo(x + cs, z + cs);
                    } else if (shape === "se") {
                        this.ctx.moveTo(x + cs, z);
                        this.ctx.lineTo(x + cs, z + cs);
                        this.ctx.lineTo(x, z + cs);
                    } else if (shape === "sw") {
                        this.ctx.moveTo(x, z);
                        this.ctx.lineTo(x, z + cs);
                        this.ctx.lineTo(x + cs, z + cs);
                    }
                    this.ctx.closePath();
                    this.ctx.fill();
                    this.ctx.stroke();
                }
            });

            // Draw Ceiling cells if in Ceiling tab
            if (this.activeTab === "ceiling") {
                const customGridCeilingGroups = this.config.customGridCeilingGroups || {};
                const ceilingGroups = this.config.ceilingGroups || [];
                const customGridCeilingShapes = this.config.customGridCeilingShapes || {};

                Object.keys(customGridCeilingGroups).forEach(key => {
                    const [gx, gz] = key.split(',').map(Number);
                    const x = gx * cs;
                    const z = gz * cs;

                    const groupId = customGridCeilingGroups[key];
                    if (!groupId) return;
                    const group = ceilingGroups.find(g => g.id === groupId) || ceilingGroups[0] || { color: "#E040FB" };
                    const baseColor = group.color || "#E040FB";
                    
                    this.ctx.fillStyle = this.hexToRgba(baseColor, 0.6);
                    this.ctx.strokeStyle = baseColor;
                    this.ctx.lineWidth = 2 / this.zoom;
                    
                    const shape = customGridCeilingShapes[key] || "full";
                    
                    if (shape === "full") {
                        this.ctx.fillRect(x, z, cs, cs);
                        this.ctx.strokeRect(x, z, cs, cs);
                    } else {
                        this.ctx.beginPath();
                        if (shape === "nw") {
                            this.ctx.moveTo(x, z);
                            this.ctx.lineTo(x, z + cs);
                            this.ctx.lineTo(x + cs, z);
                        } else if (shape === "ne") {
                            this.ctx.moveTo(x, z);
                            this.ctx.lineTo(x + cs, z);
                            this.ctx.lineTo(x + cs, z + cs);
                        } else if (shape === "se") {
                            this.ctx.moveTo(x + cs, z);
                            this.ctx.lineTo(x + cs, z + cs);
                            this.ctx.lineTo(x, z + cs);
                        } else if (shape === "sw") {
                            this.ctx.moveTo(x, z);
                            this.ctx.lineTo(x, z + cs);
                            this.ctx.lineTo(x + cs, z + cs);
                        }
                        this.ctx.closePath();
                        this.ctx.fill();
                        this.ctx.stroke();
                    }
                });
            }

            // Draw Wall boundaries if in Walls tab
            if (this.activeTab === "walls") {
                const customGridWallGroups = this.config.customGridWallGroups || {};
                const wallGroups = this.config.invisibleWallsGroups || [];
                const customGridSet = new Set(this.config.customGrid);

                const hasNorthFace = (sh) => sh === "full" || sh === "nw" || sh === "ne";
                const hasSouthFace = (sh) => sh === "full" || sh === "se" || sh === "sw";
                const hasWestFace = (sh) => sh === "full" || sh === "nw" || sh === "sw";
                const hasEastFace = (sh) => sh === "full" || sh === "ne" || sh === "se";

                this.config.customGrid.forEach(key => {
                    const [gx, gz] = key.split(',').map(Number);
                    const x = gx * cs;
                    const z = gz * cs;
                    const shape = customGridShapes[key] || "full";
                    const wallGroupId = customGridWallGroups[key] || "default";
                    const wallGroup = wallGroups.find(g => g.id === wallGroupId) || wallGroups[0] || { color: "#FF5722" };
                    const wallColor = wallGroup.color || "#FF5722";

                    this.ctx.strokeStyle = wallColor;
                    this.ctx.lineWidth = 4 / this.zoom;

                    // 1. North face
                    if (hasNorthFace(shape)) {
                        const nKey = `${gx},${gz - 1}`;
                        const nShape = customGridShapes[nKey] || "full";
                        const nExists = customGridSet.has(nKey);
                        if (!nExists || !hasSouthFace(nShape)) {
                            this.ctx.beginPath();
                            this.ctx.moveTo(x, z);
                            this.ctx.lineTo(x + cs, z);
                            this.ctx.stroke();
                        }
                    }

                    // 2. South face
                    if (hasSouthFace(shape)) {
                        const nKey = `${gx},${gz + 1}`;
                        const nShape = customGridShapes[nKey] || "full";
                        const nExists = customGridSet.has(nKey);
                        if (!nExists || !hasNorthFace(nShape)) {
                            this.ctx.beginPath();
                            this.ctx.moveTo(x, z + cs);
                            this.ctx.lineTo(x + cs, z + cs);
                            this.ctx.stroke();
                        }
                    }

                    // 3. West face
                    if (hasWestFace(shape)) {
                        const nKey = `${gx - 1},${gz}`;
                        const nShape = customGridShapes[nKey] || "full";
                        const nExists = customGridSet.has(nKey);
                        if (!nExists || !hasEastFace(nShape)) {
                            this.ctx.beginPath();
                            this.ctx.moveTo(x, z);
                            this.ctx.lineTo(x, z + cs);
                            this.ctx.stroke();
                        }
                    }

                    // 4. East face
                    if (hasEastFace(shape)) {
                        const nKey = `${gx + 1},${gz}`;
                        const nShape = customGridShapes[nKey] || "full";
                        const nExists = customGridSet.has(nKey);
                        if (!nExists || !hasWestFace(nShape)) {
                            this.ctx.beginPath();
                            this.ctx.moveTo(x + cs, z);
                            this.ctx.lineTo(x + cs, z + cs);
                            this.ctx.stroke();
                        }
                    }

                    // 5. Diagonal face
                    if (shape !== "full") {
                        this.ctx.beginPath();
                        if (shape === "nw") {
                            this.ctx.moveTo(x, z + cs);
                            this.ctx.lineTo(x + cs, z);
                        } else if (shape === "ne") {
                            this.ctx.moveTo(x, z);
                            this.ctx.lineTo(x + cs, z + cs);
                        } else if (shape === "se") {
                            this.ctx.moveTo(x + cs, z);
                            this.ctx.lineTo(x, z + cs);
                        } else if (shape === "sw") {
                            this.ctx.moveTo(x, z);
                            this.ctx.lineTo(x + cs, z + cs);
                        }
                        this.ctx.stroke();
                    }
                });
            }

            // Draw Selection Box preview
            if (this.selectionBox) {
                const minX = Math.min(this.selectionBox.startX, this.selectionBox.endX);
                const maxX = Math.max(this.selectionBox.startX, this.selectionBox.endX);
                const minZ = Math.min(this.selectionBox.startZ, this.selectionBox.endZ);
                const maxZ = Math.max(this.selectionBox.startZ, this.selectionBox.endZ);

                const sX = minX * cs;
                const sZ = minZ * cs;
                const sW = (maxX - minX + 1) * cs;
                const sH = (maxZ - minZ + 1) * cs;

                if (this.selectionBox.mode) {
                    this.ctx.fillStyle = tint("success", 50); // Green for build
                    this.ctx.strokeStyle = color("success");
                } else {
                    this.ctx.fillStyle = tint("danger", 50); // Red for erase
                    this.ctx.strokeStyle = color("danger");
                }
                
                this.ctx.fillRect(sX, sZ, sW, sH);
                this.ctx.strokeRect(sX, sZ, sW, sH);
            }
        }

        this.ctx.restore();
    }

    syncShapeButtons() {
        if (!this.container) return;
        const buttons = this.container.querySelectorAll(".mse-shape-select-btn");
        buttons.forEach((btn) => {
            const selected = btn.dataset.shapeId === this.activeCellShape;
            btn.setAttribute("aria-pressed", String(selected));
        });
    }

    addNewCeilingGroup() {
        const id = "ceiling_group_" + Date.now();
        const colors = ["#E040FB", "#00E676", "#FF5722", "#4CAF50", "#2196F3", "#9C27B0", "#E91E63", "#00BCD4", "#8BC34A", "#FFEB3B"];
        const color = colors[this.config.ceilingGroups.length % colors.length];
        const name = "Techo " + (this.config.ceilingGroups.length + 1);
        
        const newGroup = {
            id,
            name,
            color,
            color3D: color,
            texturePath: null,
            textureAssetId: null,
            textureSettings: { fitMode: "auto", tileSize: 5, repeatX: 1, repeatY: 1, offsetX: 0, offsetY: 0, rotation: 0, patternVariation: false }
        };

        this.config.ceilingGroups.push(newGroup);
        this.activeCeilingGroupId = id;
        this.selectedCeilingGroupIdForEditing = id;

        this.renderCeilingGroups();
        this.renderSelectedCeilingGroupSettings();
        this.draw();
    }

    deleteCeilingGroup(groupId) {
        if (groupId === "default") return;

        this.config.ceilingGroups = this.config.ceilingGroups.filter((g: any) => g.id !== groupId);

        // Reassign cells
        if (this.config.customGridCeilingGroups) {
            Object.keys(this.config.customGridCeilingGroups).forEach((key) => {
                if (this.config.customGridCeilingGroups[key] === groupId) {
                    this.config.customGridCeilingGroups[key] = "default";
                }
            });
        }

        if (this.activeCeilingGroupId === groupId) {
            this.activeCeilingGroupId = "default";
        }
        if (this.selectedCeilingGroupIdForEditing === groupId) {
            this.selectedCeilingGroupIdForEditing = "default";
        }

        this.renderCeilingGroups();
        this.renderSelectedCeilingGroupSettings();
        this.draw();
    }

    renderCeilingGroups() {
        this.renderGroupList(this.ceilingGroupsContainer, this.config.ceilingGroups, this.activeCeilingGroupId, id => {
            this.activeCeilingGroupId = id;
            this.selectedCeilingGroupIdForEditing = id;
            this.renderCeilingGroups();
            this.renderSelectedCeilingGroupSettings();
        }, id => this.deleteCeilingGroup(id));
    }

    renderSelectedCeilingGroupSettings() {
        if (!this.ceilingPropertiesSection) return;
        this.ceilingPropertiesSection.innerHTML = "";

        const group = this.config.ceilingGroups.find((g: any) => g.id === this.selectedCeilingGroupIdForEditing);
        if (!group) return;

        const sectionTitle = document.createElement('label');
        sectionTitle.classList.add("mse-heading");
        sectionTitle.textContent = this.config.shapeType === 'custom' ? `Propiedades: ${group.name}` : "Techo predeterminado";
        this.ceilingPropertiesSection.appendChild(sectionTitle);

        if (this.config.shapeType === 'custom') {
            const nameRow = document.createElement('div');
            nameRow.classList.add("mse-stack");
            nameRow.innerHTML = `<span>Nombre:</span>`;
            
            const nameInput = document.createElement('input');
            nameInput.type = "text";
            nameInput.className = "vp-input";
            nameInput.value = group.name;

            nameInput.oninput = (e: any) => {
                group.name = e.target.value || "Techo";
                this.renderCeilingGroups();
                sectionTitle.textContent = `Propiedades: ${group.name}`;
            };
            nameRow.appendChild(nameInput);
            this.ceilingPropertiesSection.appendChild(nameRow);

            const colorRow = document.createElement('div');
            colorRow.classList.add("mse-row");
            colorRow.innerHTML = `<span>Color en Editor:</span>`;
            
            const colorInput = document.createElement('input');
            colorInput.type = "color";
            colorInput.className = "vp-color";
            colorInput.value = group.color || "#E040FB";

            colorInput.oninput = (e: any) => {
                group.color = e.target.value;
                this.renderCeilingGroups();
                this.draw();
            };
            colorRow.appendChild(colorInput);
            this.ceilingPropertiesSection.appendChild(colorRow);

            const color3DRow = document.createElement('div');
            color3DRow.classList.add("mse-row");
            color3DRow.innerHTML = `<span>Color 3D (techo):</span>`;
            
            const color3DInput = document.createElement('input');
            color3DInput.type = "color";
            color3DInput.className = "vp-color";
            color3DInput.value = group.color3D || group.color || "#E040FB";

            color3DInput.oninput = (e: any) => {
                group.color3D = e.target.value;
                this.draw();
            };
            color3DRow.appendChild(color3DInput);
            this.ceilingPropertiesSection.appendChild(color3DRow);
        }

        const textureSubGroup = document.createElement('div');
        textureSubGroup.classList.add("mse-stack");
        
        const textureHeader = document.createElement('span');
        textureHeader.textContent = "Texturas Predeterminadas";
        textureHeader.classList.add("mse-heading");
        textureSubGroup.appendChild(textureHeader);

        const ceilingTextureGrid = document.createElement('div');
        ceilingTextureGrid.classList.add("mse-choices");
        
        const defaultTextures = [
            { name: "Ninguna", path: null, color: "#333" },
            { name: "Ladrillo", path: "/assets/textures/obj/brick.png" },
            { name: "Concreto", path: "/assets/textures/obj/concrete.png" },
            { name: "Madera", path: "/assets/textures/obj/wood.png" },
            { name: "Hierro", path: "/assets/textures/obj/hierro.png" }
        ];

        defaultTextures.forEach((tex) => {
            const btn = createVpButton({ variant: "secondary", size: "sm" });
            btn.type = "button";
            btn.className += " mse-ceiling-texture-btn";
            btn.title = tex.name;
            btn.dataset.texturePath = tex.path || "";
            btn.style.backgroundColor = tex.color || "transparent";
            if (tex.path) btn.style.backgroundImage = `url("${tex.path}")`;
            btn.onclick = () => {
                group.texturePath = tex.path;
                group.textureAssetId = null;
                this.syncSelectedCeilingGroupTextureButtons(group);
            };
            ceilingTextureGrid.appendChild(btn);
        });
        textureSubGroup.appendChild(ceilingTextureGrid);

        const customTextureHeader = document.createElement('span');
        customTextureHeader.textContent = "Tus Texturas Subidas";
        customTextureHeader.classList.add("mse-heading");
        textureSubGroup.appendChild(customTextureHeader);

        const customTextureGrid = document.createElement('div');
        customTextureGrid.classList.add("mse-choices");
        this.ceilingCustomTextureGrid = customTextureGrid;

        const assets = this.customTextureAssets || [];
        if (assets.length === 0) {
            const empty = document.createElement("div");
            empty.textContent = "Sin texturas subidas.";
            empty.classList.add("mse-empty");
            customTextureGrid.appendChild(empty);
        } else {
            assets.forEach((asset: any) => {
                const btn = createVpButton({ variant: "secondary", size: "sm" });
                btn.className += " mse-ceiling-texture-btn mse-ceiling-custom-texture-btn";
                btn.title = asset.name;
                btn.dataset.texturePath = asset.fileUrl || "";
                btn.style.backgroundImage = `url("${asset.fileUrl}")`;
                btn.onclick = () => {
                    group.texturePath = asset.fileUrl;
                    group.textureAssetId = asset.id;
                    this.syncSelectedCeilingGroupTextureButtons(group);
                };
                customTextureGrid.appendChild(btn);
            });
        }
        textureSubGroup.appendChild(customTextureGrid);
        this.ceilingPropertiesSection.appendChild(textureSubGroup);

        const fitModeRow = document.createElement('div');
        fitModeRow.classList.add("mse-row");
        const fitModeLabel = document.createElement('span');
        fitModeLabel.textContent = "Modo Textura";
        fitModeLabel.classList.add("mse-row");
        this.ceilingFitModeSelect = document.createElement('select');
        this.ceilingFitModeSelect.classList.add("vp-select");
        this.ceilingFitModeSelect.innerHTML = `
            <option value="auto">Repetir por tamaño</option>
            <option value="stretch">Estirar por pieza</option>
        `;
        this.ceilingFitModeSelect.onchange = (e: any) => this.updateSelectedCeilingGroupTextureSetting("fitMode", e.target.value);
        fitModeRow.appendChild(fitModeLabel);
        fitModeRow.appendChild(this.ceilingFitModeSelect);
        this.ceilingPropertiesSection.appendChild(fitModeRow);

        const settingsGrid = document.createElement('div');
        settingsGrid.classList.add("mse-settings");
        
        const makeInput = (key: string, label: string, step: number, min: number | null = null) => {
            const wrap = document.createElement('label');
            wrap.classList.add("mse-stack");
            const input = document.createElement('input');
            input.type = "number";
            input.className = "vp-input";
            input.step = String(step);
            if (min !== null) input.min = String(min);

            input.onchange = (e: any) => {
                const value = parseFloat(e.target.value);
                if (!isNaN(value)) this.updateSelectedCeilingGroupTextureSetting(key, value);
            };
            wrap.textContent = label;
            wrap.appendChild(input);
            this[`ceilingTextureInput_${key}`] = input;
            return wrap;
        };

        settingsGrid.appendChild(makeInput("tileSize", "Baldosa", 0.25, 0.1));
        settingsGrid.appendChild(makeInput("repeatX", "Repetir U", 0.25, 0.05));
        settingsGrid.appendChild(makeInput("repeatY", "Repetir V", 0.25, 0.05));
        settingsGrid.appendChild(makeInput("rotation", "Rotación", 5));
        settingsGrid.appendChild(makeInput("offsetX", "Mover U", 0.05));
        settingsGrid.appendChild(makeInput("offsetY", "Mover V", 0.05));
        this.ceilingPropertiesSection.appendChild(settingsGrid);

        const patternRow = document.createElement('label');
        patternRow.classList.add("mse-row");
        const patternText = document.createElement('span');
        patternText.textContent = "Variar patrón por bloque";
        const patternInput = document.createElement('input');
        patternInput.type = "checkbox";
        patternInput.className = "vp-check";
        patternInput.onchange = (e: any) => this.updateSelectedCeilingGroupTextureSetting("patternVariation", e.target.checked);
        this.ceilingTextureInput_patternVariation = patternInput;
        patternRow.appendChild(patternText);
        patternRow.appendChild(patternInput);
        this.ceilingPropertiesSection.appendChild(patternRow);

        this.syncSelectedCeilingGroupTextureControls();
    }

    syncSelectedCeilingGroupTextureButtons(group: any) {
        if (!this.container) return;
        const buttons = this.container.querySelectorAll(".mse-ceiling-texture-btn");
        buttons.forEach((btn: any) => {
            const path = btn.dataset.texturePath || "";
            const selected = (group.texturePath || "") === path;
            btn.setAttribute("aria-pressed", String(selected));
        });
    }

    syncSelectedCeilingGroupTextureControls() {
        const group = this.config.ceilingGroups.find((g: any) => g.id === this.selectedCeilingGroupIdForEditing);
        if (!group) return;

        const settings = normalizeTextureSettings(group.textureSettings || { tileSize: 5 });
        group.textureSettings = settings;

        if (this.ceilingFitModeSelect) this.ceilingFitModeSelect.value = settings.fitMode;
        ["tileSize", "repeatX", "repeatY", "offsetX", "offsetY", "rotation"].forEach((key) => {
            const input = this[`ceilingTextureInput_${key}`];
            if (input) input.value = String(settings[key]);
        });
        if (this.ceilingTextureInput_patternVariation) {
            this.ceilingTextureInput_patternVariation.checked = settings.patternVariation;
        }
        this.syncSelectedCeilingGroupTextureButtons(group);
    }

    updateSelectedCeilingGroupTextureSetting(key: string, value: any) {
        const group = this.config.ceilingGroups.find((g: any) => g.id === this.selectedCeilingGroupIdForEditing);
        if (!group) return;

        group.textureSettings = normalizeTextureSettings({
            ...(group.textureSettings || {}),
            [key]: value
        });
        this.syncSelectedCeilingGroupTextureControls();
    }

    syncCeilingShapeButtons() {
        if (!this.container) return;
        const buttons = this.container.querySelectorAll(".mse-ceiling-shape-select-btn");
        buttons.forEach((btn: any) => {
            const selected = btn.dataset.shapeId === this.activeCeilingShape;
            btn.setAttribute("aria-pressed", String(selected));
        });
    }

    createCopyPanel(parentEl: HTMLElement, currentTab: string) {
        const copySection = document.createElement('div');
        copySection.classList.add("mse-section");
        
        const title = document.createElement('span');
        title.textContent = "Copiar Grupos de:";
        title.classList.add("mse-heading");
        copySection.appendChild(title);

        const btnContainer = document.createElement('div');
        btnContainer.classList.add("mse-row");

        const tabs = [
            { id: "floor", name: "Suelo" },
            { id: "walls", name: "Paredes" },
            { id: "ceiling", name: "Techo" }
        ];

        tabs.forEach((t) => {
            if (t.id === currentTab) return; // don't copy to itself
            
            const btn = createVpButton({ variant: "secondary", size: "sm" });
            btn.type = "button";
            btn.textContent = t.name;

            btn.onclick = () => {
                if (confirm(`¿Copiar todos los grupos de '${t.name}' a esta pestaña?`)) {
                    this.copyGroupsFrom(t.id);
                }
            };
            btnContainer.appendChild(btn);
        });

        copySection.appendChild(btnContainer);

        // Auto-assign groups logically
        const applyLogicBtn = createVpButton({ variant: "secondary", size: "sm" });
        applyLogicBtn.type = "button";
        applyLogicBtn.textContent = "⚡ Mapear Grupos Lógicamente";

        applyLogicBtn.onclick = () => {
            if (confirm("¿Sincronizar automáticamente grupos y formas del techo y paredes según los grupos del suelo?")) {
                this.applyGroupsLogically();
            }
        };
        copySection.appendChild(applyLogicBtn);

        parentEl.appendChild(copySection);
    }

    copyGroupsFrom(sourceTab: string) {
        let sourceGroups: any[] = [];
        if (sourceTab === "floor") {
            sourceGroups = this.config.groundGroups || [];
        } else if (sourceTab === "walls") {
            sourceGroups = this.config.invisibleWallsGroups || [];
        } else if (sourceTab === "ceiling") {
            sourceGroups = this.config.ceilingGroups || [];
        }

        const activeTab = this.activeTab;
        let destGroups: any[] = [];
        if (activeTab === "floor") {
            destGroups = this.config.groundGroups;
        } else if (activeTab === "walls") {
            destGroups = this.config.invisibleWallsGroups;
        } else if (activeTab === "ceiling") {
            destGroups = this.config.ceilingGroups;
        }

        sourceGroups.forEach((src) => {
            const isDefault = src.id === "default";
            const targetName = isDefault ? (src.name + " (Copia)") : src.name;

            const existingDestGroup = destGroups.find(
                (g: any) => g.id === src.id || g.name.toLowerCase() === targetName.toLowerCase()
            );

            if (existingDestGroup) {
                existingDestGroup.color = src.color;
                existingDestGroup.color3D = src.color3D || src.color;
                existingDestGroup.texturePath = src.texturePath;
                existingDestGroup.textureAssetId = src.textureAssetId;
                if (src.textureSettings) {
                    existingDestGroup.textureSettings = JSON.parse(JSON.stringify(src.textureSettings));
                }
                if (src.height !== undefined) existingDestGroup.height = src.height;
                if (src.opacity !== undefined) existingDestGroup.opacity = src.opacity;
                if (src.transparent !== undefined) existingDestGroup.transparent = src.transparent;
            } else {
                const suffix = "_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
                const id = (activeTab === "walls" ? "wall_group_" : (activeTab === "ceiling" ? "ceiling_group_" : "group_")) + suffix;
                
                const copiedGroup = {
                    ...JSON.parse(JSON.stringify(src)),
                    id: id,
                    // Assign sensible defaults if copying to walls
                    height: src.height !== undefined ? src.height : 10,
                    opacity: src.opacity !== undefined ? src.opacity : 1.0,
                    transparent: src.transparent !== undefined ? src.transparent : false
                };

                if (isDefault) {
                    copiedGroup.name = src.name + " (Copia)";
                }

                destGroups.push(copiedGroup);
            }
        });

        if (activeTab === "floor") {
            this.renderGroups();
            this.renderSelectedGroupSettings();
        } else if (activeTab === "walls") {
            this.renderWallGroups();
            this.renderSelectedWallGroupSettings();
        } else if (activeTab === "ceiling") {
            this.renderCeilingGroups();
            this.renderSelectedCeilingGroupSettings();
        }
        this.draw();
    }

    applyGroupsLogically() {
        const customGrid = this.config.customGrid || [];
        const customGridGroups = this.config.customGridGroups || {};
        const customGridShapes = this.config.customGridShapes || {};
        
        const groundGroups = this.config.groundGroups || [];
        const wallGroups = this.config.invisibleWallsGroups || [];
        const ceilingGroups = this.config.ceilingGroups || [];

        let wallMatchedCount = 0;
        let ceilingMatchedCount = 0;

        customGrid.forEach((key) => {
            const floorGroupId = customGridGroups[key] || "default";
            const floorGroup = groundGroups.find((g: any) => g.id === floorGroupId);
            if (!floorGroup) return;

            // 1. Mirror Ceiling group & shape
            const matchingCeiling = ceilingGroups.find((cg: any) => 
                cg.name.toLowerCase() === floorGroup.name.toLowerCase() || 
                cg.name.toLowerCase() === (floorGroup.name.toLowerCase() + " (copia)") ||
                floorGroup.name.toLowerCase() === (cg.name.toLowerCase() + " (copia)")
            ) || ceilingGroups.find((cg: any) => cg.id === "default") || ceilingGroups[0];

            if (matchingCeiling) {
                this.config.customGridCeilingGroups[key] = matchingCeiling.id;
                this.config.customGridCeilingShapes[key] = customGridShapes[key] || "full";
                ceilingMatchedCount++;
            }

            // 2. Wall group matching
            const matchingWall = wallGroups.find((wg: any) => 
                wg.name.toLowerCase() === floorGroup.name.toLowerCase() || 
                wg.name.toLowerCase() === (floorGroup.name.toLowerCase() + " (copia)") ||
                floorGroup.name.toLowerCase() === (wg.name.toLowerCase() + " (copia)")
            ) || wallGroups.find((wg: any) => wg.id === "default") || wallGroups[0];

            if (matchingWall) {
                this.config.customGridWallGroups[key] = matchingWall.id;
                wallMatchedCount++;
            }
        });

        alert(`Sincronización lógica completada:\n• ${ceilingMatchedCount} techos espejados con el suelo (grupos y formas).\n• ${wallMatchedCount} paredes mapeadas al grupo correspondiente.`);
        this.draw();
    }
}
