// @ts-nocheck
import { MuzzleEditor } from "./MuzzleEditor";
import { ShotPreview } from "./ShotPreview";
import { impactResources } from "../weapons/ShotVfx";
import { teamColor } from "../../../server/shared/PaintGrid";
import { liquidControls } from "./LiquidControls";
import { blastControls, effectScale } from "./BlastControls";
import { shotControls } from "./ShotControls";
import { displacement, dropScale, flightLife, flightSpeed, recoilKick } from "../weapons/Ballistics";
import { shotStyle } from "../../../server/shared/shotStyle";

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { serializeItemForNetwork } from "../items/ItemNetworkSerializer";

export class AdvancedWeaponConfigPanel {
    constructor(game, constructionMenu = null) {
        this.game = game;
        this.constructionMenu = constructionMenu;
        this.container = null;
        this.weapon = null;
        this.init();
    }

    init() {
        this.container = document.createElement('div');
        this.container.id = 'advanced-weapon-config-panel';

        // Estilos CSS para el panel
        const style = document.createElement('style');
        style.textContent = `
            #advanced-weapon-config-panel {
                position: fixed;
                top: 0;
                left: 0;
                width: 100vw;
                height: 100vh;
                background: rgba(0, 0, 0, 0.85);
                z-index: 9999;
                display: none;
                align-items: center;
                justify-content: center;
                font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
                color: #e0e0e0;
                backdrop-filter: blur(5px);
            }
            .awc-window {
                width: 95vw;
                max-width: 1600px;
                height: 90vh;
                background: rgba(20, 20, 20, 0.85);
                border-radius: 12px;
                display: flex;
                flex-direction: column;
                overflow: hidden;
                box-shadow: 0 20px 50px rgba(0,0,0,0.5);
                border: 1px solid #444;
                backdrop-filter: blur(10px);
            }
            .awc-header {
                height: 60px;
                background: rgba(0, 0, 0, 0.6);
                display: flex;
                align-items: center;
                padding: 0 20px;
                border-bottom: 1px solid #444;
            }
            .awc-back-btn {
                background: none;
                border: none;
                color: #fff;
                font-size: 20px;
                cursor: pointer;
                margin-right: 15px;
                display: flex;
                align-items: center;
                transition: color 0.2s;
            }
            .awc-back-btn:hover {
                color: #58a6ff;
            }
            .awc-title {
                font-size: 16px;
                font-weight: 600;
                letter-spacing: 1px;
                text-transform: uppercase;
            }
            .awc-body {
                display: flex;
                flex: 1;
                overflow: hidden;
            }
            /* SIDEBAR TABS */
            .awc-sidebar {
                width: 180px;
                background: rgba(0, 0, 0, 0.5);
                border-right: 1px solid #444;
                display: flex;
                flex-direction: column;
                padding: 10px 0;
            }
            .awc-tab {
                padding: 12px 20px;
                display: flex;
                flex-direction: column;
                cursor: pointer;
                border-left: 3px solid transparent;
                transition: all 0.2s;
            }
            .awc-tab.active {
                background: rgba(255, 255, 255, 0.1);
                border-left-color: #58a6ff;
            }
            .awc-tab:hover:not(.active) {
                background: rgba(255, 255, 255, 0.05);
            }
            .awc-tab-title {
                font-size: 13px;
                font-weight: 600;
                color: #c9d1d9;
                margin-bottom: 4px;
                pointer-events: none;
            }
            .awc-tab-subtitle {
                font-size: 11px;
                color: #8b949e;
                pointer-events: none;
            }

            /* PROPERTIES COLUMN */
            .awc-properties {
                width: 320px;
                background: rgba(0, 0, 0, 0.3);
                border-right: 1px solid #444;
                overflow-y: auto;
                padding: 20px;
            }
            .awc-properties::-webkit-scrollbar { width: 8px; }
            .awc-properties::-webkit-scrollbar-thumb { background: #444; border-radius: 4px; }
            .awc-section-title {
                font-size: 12px;
                font-weight: bold;
                color: #8b949e;
                margin-bottom: 15px;
                text-transform: uppercase;
                letter-spacing: 0.5px;
            }
            .awc-prop-row {
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 12px;
                font-size: 13px;
            }
            .awc-prop-label {
                color: #c9d1d9;
            }
            .awc-prop-value {
                background: rgba(0, 0, 0, 0.6);
                border: 1px solid #555;
                padding: 4px 8px;
                border-radius: 4px;
                color: #fff;
                width: 120px;
                text-align: left;
                outline: none;
            }
            select.awc-prop-value {
                appearance: none;
                cursor: pointer;
            }
            .awc-prop-value[type="checkbox"] {
                width: auto;
                accent-color: #58a6ff;
                cursor: pointer;
            }

            /* MAIN PREVIEW COLUMN */
            .awc-preview-col {
                min-width: 260px;
                box-sizing: border-box;
                overflow-y: auto;
                flex: 1;
                display: flex;
                flex-direction: column;
                background: transparent;
                padding: 20px;
            }
            .awc-preview-tabs {
                display: flex;
                margin-bottom: 15px;
                border-bottom: 1px solid #444;
            }
            .awc-preview-tab {
                border:0; background:none;
                padding: 10px 5px;
                flex:1; font-size: 11px;
                font-weight: 600;
                color: #8b949e;
                cursor: pointer;
                border-bottom: 2px solid transparent;
            }
            .awc-preview-tab.active {
                color: #58a6ff;
                border-bottom-color: #58a6ff;
            }
            .awc-calibrating .awc-graphs { display:none; }
            #awc-muzzle-tools { margin-top:10px; font-size:12px; }
            #awc-muzzle-tools > div { display:flex; gap:6px; margin:7px 0; }
            #awc-muzzle-tools label { flex:1; min-width:0; font-weight:600; }
            #awc-muzzle-tools input, #awc-muzzle-tools button {
                border:1px solid #ffffff29; border-radius:5px; color:#edf6ff;
                padding:6px 4px; background:#1a2430; font-size:12px;
            }
            #awc-muzzle-tools input { width:100%; box-sizing:border-box; margin-top:4px; }
            #awc-muzzle-tools button { flex:1; cursor:pointer; }
            #awc-muzzle-tools #awc-muzzle-test { background:#1261a8; flex:1.6; font-weight:600; }
            #awc-muzzle-tools button:hover { border-color:#58a6ff; }
            .awc-3d-view canvas { position:absolute; inset:0; }
            .awc-3d-view {
                flex: 1;
                background: rgba(0, 0, 0, 0.4);
                border: 1px solid #444;
                border-radius: 8px;
                display: flex;
                align-items: center;
                justify-content: center;
                position: relative;
                overflow: hidden;
                min-height: 205px;
            }
            .awc-3d-placeholder {
                color: #8b949e;
                font-size: 14px;
            }
            .awc-effect-toggles {
                margin-top: 15px;
                background: rgba(0, 0, 0, 0.4);
                padding: 15px;
                border-radius: 8px;
                border: 1px solid #444;
            }
            .awc-effect-toggles-title {
                font-size: 12px;
                color: #8b949e;
                margin-bottom: 10px;
                text-transform: uppercase;
            }
            .awc-toggles-container {
                display: flex;
                gap: 15px;
                flex-wrap: wrap;
            }
            .awc-toggle {
                display: flex;
                align-items: center;
                font-size: 12px;
                color: #c9d1d9;
                cursor: pointer;
            }
            .awc-toggle input {
                margin-right: 8px;
                accent-color: #58a6ff;
            }
            /* GRAPHS COLUMN */
            .awc-graphs {
                width: 350px;
                background: rgba(0, 0, 0, 0.5);
                border-left: 1px solid #444;
                padding: 20px;
                overflow-y: auto;
            }
            .awc-graph-card {
                background: rgba(0, 0, 0, 0.4);
                border: 1px solid #444;
                border-radius: 8px;
                padding: 15px;
                margin-bottom: 20px;
            }
            .awc-graph-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 10px;
            }
            .awc-graph-title {
                font-size: 12px;
                font-weight: bold;
                color: #c9d1d9;
                text-transform: uppercase;
            }
            .awc-graph-area {
                height: 150px;
                border-left: 1px solid #444;
                border-bottom: 1px solid #444;
                position: relative;
                margin-bottom: 15px;
            }
            /* Trajectory curve */
            .awc-curve {
                position: absolute;
                top: 0; left: 0;
                width: 100%; height: 100%;
            }
            .awc-curve svg {
                width: 100%; height: 100%;
                overflow: visible;
            }
            .awc-graph-stats {
                display: flex;
                justify-content: space-between;
                font-size: 11px;
                color: #8b949e;
                text-align: center;
            }
            .awc-graph-stats div span {
                display: block;
                color: #c9d1d9;
                font-size: 13px;
                font-weight: 600;
                margin-top: 2px;
            }

            /* ADDITIONAL INFO */
            .awc-info-list {
                list-style: none;
                padding: 0;
                margin: 0;
            }
            .awc-info-list li {
                display: flex;
                justify-content: space-between;
                font-size: 12px;
                margin-bottom: 8px;
            }
            .awc-info-list li span:first-child { color: #8b949e; }
            .awc-info-list li span:last-child { color: #c9d1d9; font-weight: 500; }

            /* FOOTER */
            .awc-footer {
                height: 60px;
                background: rgba(0, 0, 0, 0.6);
                border-top: 1px solid #444;
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 0 20px;
            }
            .awc-btn {
                background: rgba(0, 0, 0, 0.4);
                border: 1px solid #555;
                color: #c9d1d9;
                padding: 8px 16px;
                border-radius: 6px;
                cursor: pointer;
                font-size: 13px;
                font-weight: 600;
                transition: all 0.2s;
            }
            .awc-btn:hover { background: #21262d; }
            .awc-btn-primary {
                background: #238636;
                border: 1px solid rgba(240,246,252,0.1);
                color: #fff;
            }
            .awc-btn-primary:hover { background: #2ea043; }
        `;
        document.head.appendChild(style);

        this.container.innerHTML = `
            <div class="awc-window">
                <div class="awc-header">
                    <button class="awc-back-btn" id="awc-close-btn">&larr;</button>
                    <div class="awc-title">PROPIEDADES DEL ARMA</div>
                </div>

                <div class="awc-body">
                    <!-- SIDEBAR -->
                    <div class="awc-sidebar">
                        <div class="awc-tab active" data-tab="ALL">
                            <div class="awc-tab-title">GENERAL</div>
                            <div class="awc-tab-subtitle">Todas las propiedades</div>
                        </div>
                        <div class="awc-tab" data-tab="ESTADÍSTICAS BÁSICAS">
                            <div class="awc-tab-title">ESTADÍSTICAS BÁSICAS</div>
                            <div class="awc-tab-subtitle">Daño y Uso</div>
                        </div>
                        <div class="awc-tab" data-tab="DISPARO">
                            <div class="awc-tab-title">DISPARO</div>
                            <div class="awc-tab-subtitle">Comportamiento del tiro</div>
                        </div>
                        <div class="awc-tab" data-tab="PROYECTIL">
                            <div class="awc-tab-title">PROYECTIL</div>
                            <div class="awc-tab-subtitle">VFX, caída, guía y estelas</div>
                        </div>
                        <div class="awc-tab" data-tab="RETROCESO">
                            <div class="awc-tab-title">RETROCESO</div>
                            <div class="awc-tab-subtitle">Control y patrón</div>
                        </div>
                        <div class="awc-tab" data-tab="EFECTOS">
                            <div class="awc-tab-title">EFECTOS</div>
                            <div class="awc-tab-subtitle">Humo, impacto y VFX</div>
                        </div>
                        <div class="awc-tab" data-tab="MOVIMIENTO">
                            <div class="awc-tab-title">MOVIMIENTO</div>
                            <div class="awc-tab-subtitle">Impulso y empuje</div>
                        </div>
                    </div>

                    <!-- PROPERTIES -->
                    <div class="awc-properties" id="awc-properties-container">
                        <!-- Generado dinámicamente -->
                    </div>

                    <!-- PREVIEW -->
                    <div class="awc-preview-col">
                        <div class="awc-preview-tabs">
                            <button type="button" class="awc-preview-tab active" id="awc-model-tab">ARMA 3D</button>
                            <button type="button" class="awc-preview-tab" id="awc-muzzle-tab">CAÑÓN</button>
                            <button type="button" class="awc-preview-tab" id="awc-shot-tab">ESTELAS</button>
                        </div>

                        <div class="awc-3d-view" id="awc-3d-container">
                            <div class="awc-3d-placeholder">Canvas 3D de Previsualización</div>
                        </div>

                        <div id="awc-muzzle-tools" hidden>
                            Salida de bala, humo y destello (m)
                            <div>
                                <label style="color:#ff7777">X<input type="number" step="0.001" data-muzzle-axis="x"></label>
                                <label style="color:#8bd860">Y<input type="number" step="0.001" data-muzzle-axis="y"></label>
                                <label style="color:#70afff">Z<input type="number" step="0.001" data-muzzle-axis="z"></label>
                            </div>
                            <div>
                                <button type="button" id="awc-muzzle-test">Probar disparo</button>
                                <button type="button" id="awc-muzzle-focus">Acercar</button>
                                <button type="button" id="awc-muzzle-reset">Restablecer</button>
                            </div>
                        </div>
                        <div class="awc-effect-toggles">
                            <div class="awc-effect-toggles-title">Estelas del arma</div>
                            <div class="awc-toggles-container">
                                <label class="awc-toggle"><input type="checkbox" data-trail="hasTracer"> Humo</label>
                                <label class="awc-toggle"><input type="checkbox" data-trail="hasTrajectoryLine"> Trayectoria</label>
                            </div>
                            <div id="awc-sample-hint" style="font-size:12px;color:#a5b3c5;margin-top:10px;line-height:1.4"></div>
                        </div>
                    </div>

                    <!-- GRAPHS -->
                    <div class="awc-graphs">
                        <!-- TRAYECTORIA -->
                        <div class="awc-graph-card">
                            <div class="awc-graph-header">
                                <span class="awc-graph-title">TRAYECTORIA DE LA BALA</span>
                                <span style="font-size:11px; color:#8b949e;">Gravedad (Caída) <input type="text" id="awc-graph-drop" value="1" readonly style="width:30px; background:rgba(0,0,0,0.5); border:1px solid #444; color:#fff; text-align:center; margin-left:5px;"></span>
                            </div>
                            <div class="awc-graph-area">
                                <div class="awc-curve" id="awc-curve-container"></div>
                            </div>
                            <div class="awc-graph-stats" id="awc-ballistic-stats"></div>
                            <div style="font-size:11px;color:#a5b3c5;margin-top:10px">Tiro horizontal sin compensación ni obstáculos.</div>
                        </div>

                        <div class="awc-graph-card">
                            <div class="awc-graph-title" style="margin-bottom:12px">Distancia · tiempo · altura</div>
                            <ul class="awc-info-list" id="awc-drop-table"></ul>
                        </div>
                        <div class="awc-graph-card">
                            <div class="awc-graph-title" style="margin-bottom:12px" id="awc-info-type"></div>
                            <ul class="awc-info-list">
                                <li><span>Retroceso vertical</span><span id="awc-kick"></span></li>
                                <li><span>Desvío lateral por disparo</span><span id="awc-yaw"></span></li>
                                <li><span>Intervalo de disparo</span><span id="awc-interval"></span></li>
                                <li><span>Daño base</span><span id="awc-damage"></span></li>
                            </ul>
                        </div>
                    </div>
                </div>

                <div class="awc-footer">
                    <div>
                        <button class="awc-btn" id="awc-reset-btn" style="margin-right:10px;">RESTABLECER</button>
                        <button class="awc-btn" id="awc-equip-btn" style="margin-right:10px;">EQUIPAR</button>
                        <button class="awc-btn" id="awc-drop-btn" style="margin-right:10px;">DROPEAR</button>
                    </div>
                    <button class="awc-btn awc-btn-primary" id="awc-save-btn">GUARDAR CAMBIOS</button>
                </div>
            </div>
        `;

        document.body.appendChild(this.container);

        // Bind events
        this.container.querySelector('#awc-close-btn').onclick = () => this.hide();
        this.container.querySelector('#awc-save-btn').onclick = () => {
            // Already synced on input change, just close
            this.syncToOriginalMenu();
            this.hide();
        };

        this.container.querySelector('#awc-reset-btn').onclick = () => {
            if (this.weapon && this.weapon.originalConfig) {
                const draft = new this.weapon.constructor(this.weapon.originalConfig);
                this.weapon = draft;
                this.populateProperties();
                this.drawTrajectory();
                this.init3DPreview();
                const cm = this.getConstructionMenu();
                if (cm) {
                    cm.currentDraftItem = draft;
                    cm.selectItem(draft);
                }
            }
        };

        this.container.querySelector('#awc-equip-btn').onclick = () => {
            if (this.game && this.game.inventoryManager) {
                const newWeapon = this.weapon.clone();
                this.game.inventoryManager.addItem(newWeapon);
            }
        };

        this.container.querySelector('#awc-drop-btn').onclick = () => {
            if (this.game && this.game.itemDropManager && this.game.character) {
                const newWeapon = this.weapon.clone();

                const pos = this.game.character.getPosition().clone();
                const dir = new THREE.Vector3();
                if (this.game.sceneManager && this.game.sceneManager.camera) {
                    this.game.sceneManager.camera.getWorldDirection(dir);
                } else if (this.game.cameraController && this.game.cameraController.camera) {
                    this.game.cameraController.camera.getWorldDirection(dir);
                }
                pos.add(dir.clone().multiplyScalar(1.5));
                pos.y += 1.5;

                const dropped = this.game.itemDropManager.dropItem(newWeapon, pos, dir);
                if (!dropped) return;

                if (this.game.networkManager && this.game.networkManager.isConnected) {
                    this.game.networkManager.sendPlayerAction("dropItem", {
                        dropId: dropped.dropId,
                        itemData: serializeItemForNetwork(newWeapon),
                        position: { x: pos.x, y: pos.y, z: pos.z },
                        direction: { x: dir.x, y: dir.y, z: dir.z },
                        torque: dropped.torque
                    });
                }
            }
        };

        this.container.querySelector('#awc-model-tab').onclick = () => this.setShotPreview(false);
        this.container.querySelector('#awc-muzzle-tab').onclick = () => this.setShotPreview(false, true);
        this.container.querySelector('#awc-shot-tab').onclick = () => this.setShotPreview(true);
        this.container.querySelectorAll('[data-trail]').forEach(input => {
            input.onchange = () => {
                const key = input.dataset.trail;
                this.weapon[key] = input.checked;
                const control = this.container.querySelector('[data-key="' + key + '"]');
                if (control) control.checked = input.checked;
                this.syncToOriginalMenu(key, input.checked);
                if (!this.editingMuzzle) this.setShotPreview(true);
                this.drawTrajectory();
            };
        });

        const tabs = this.container.querySelectorAll('.awc-tab');
        tabs.forEach(tab => {
            tab.onclick = (e) => {
                tabs.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                this.currentTab = tab.dataset.tab;
                this.populateProperties();
            };
        });

        this.currentTab = 'ALL';
    }

    init3DPreview() {
        const container = this.container.querySelector('#awc-3d-container');
        if (!container) return;

        if (this.renderer) {
            if (this.weapon) this.loadModelPreview();
            return;
        }

        // Limpiar el placeholder
        container.innerHTML = '';

        this.scene = new THREE.Scene();

        // Iluminación
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
        this.scene.add(ambientLight);
        const dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
        dirLight.position.set(5, 10, 5);
        this.scene.add(dirLight);

        // Grid base
        const grid = new THREE.GridHelper(5, 20, 0x58a6ff, 0x444444);
        grid.position.y = -0.3;
        this.scene.add(grid);

        this.camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.001, 1000);
        this.camera.position.set(2, 1, 2);

        this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
        this.renderer.setSize(container.clientWidth, container.clientHeight);
        this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
        container.appendChild(this.renderer.domElement);

        this.previewGroup = new THREE.Group();
        this.scene.add(this.previewGroup);

        // Resize Observer para que el canvas se adapte si cambia el tamaño
        this.resizeObserver = new ResizeObserver(entries => {
            for (let entry of entries) {
                const w = entry.contentRect.width;
                const h = entry.contentRect.height;
                if (w > 0 && h > 0) {
                    this.renderer.setSize(w, h);
                    this.camera.aspect = w / h;
                    this.camera.updateProjectionMatrix();
                }
            }
        });
        this.resizeObserver.observe(container);

        this.loader = new GLTFLoader();
        this.currentPreviewModel = null;
        this.isDragging = false;

        this.targetRotation = { x: 0, y: 0 };
        this.currentRotation = { x: 0, y: 0 };
        this.previousMousePosition = { x: 0, y: 0 };

        const animate = () => {
            if (this.container.style.display !== 'none') {
                // Rotación suave del modelo si no lo están agarrando
                this.muzzleEditor?.update();
                if (this.currentPreviewModel && !this.editingMuzzle) {
                    if (!this.isDragging) {
                        this.targetRotation.y -= 0.005;
                    }

                    this.currentRotation.x += (this.targetRotation.x - this.currentRotation.x) * 0.1;
                    this.currentRotation.y += (this.targetRotation.y - this.currentRotation.y) * 0.1;

                    this.previewGroup.rotation.x = this.currentRotation.x;
                    this.previewGroup.rotation.y = this.currentRotation.y;
                }

                if (this.previewingShot) {
                    this.shotPreview.render(this.renderer, this.weapon, this.camera.aspect, this.game?.world?.gravity?.y ?? -20, this.game?.playerConfigManager?.getCurrentProfile());
                } else {
                    this.renderer.render(this.scene, this.camera);
                }
            }
            this.animationFrameId = requestAnimationFrame(animate);
        };

        // Controles manuales para rotar o mover (pan) el arma
        this.renderer.domElement.addEventListener('mousedown', (e) => {
            if (this.editingMuzzle) return;
            this.isDragging = true;
            this.previousMousePosition = { x: e.clientX, y: e.clientY };
        });

        this.renderer.domElement.addEventListener('mousemove', (e) => {
            if (this.isDragging && this.currentPreviewModel) {
                const deltaX = e.clientX - this.previousMousePosition.x;
                const deltaY = e.clientY - this.previousMousePosition.y;

                if (e.shiftKey) {
                    // Pan (Mover arma)
                    const panSpeed = this.baseZoomZ ? this.baseZoomZ * 0.002 : 0.005;
                    let newX = this.previewGroup.position.x + deltaX * panSpeed;
                    let newY = this.previewGroup.position.y - deltaY * panSpeed;

                    // Limitar el paneo para que no se pierda el arma
                    const maxPan = this.baseZoomZ ? this.baseZoomZ * 0.8 : 2.0;
                    this.previewGroup.position.x = Math.max(-maxPan, Math.min(maxPan, newX));
                    this.previewGroup.position.y = Math.max(-maxPan, Math.min(maxPan, newY));
                } else {
                    // Rotar
                    this.targetRotation.y += deltaX * 0.01;
                    this.targetRotation.x += deltaY * 0.01;

                    // Limitar rotación arriba/abajo
                    this.targetRotation.x = Math.max(-Math.PI / 2.5, Math.min(Math.PI / 2.5, this.targetRotation.x));
                }

                this.previousMousePosition = { x: e.clientX, y: e.clientY };
            }
        });

        window.addEventListener('mouseup', () => {
            this.isDragging = false;
        });

        // Zoom con Shift + rueda del ratón
        this.renderer.domElement.addEventListener('wheel', (e) => {
            if (this.editingMuzzle || !e.shiftKey) return; // Requerir shift para no interferir con el scroll de la página/menú
            e.preventDefault();
            if (!this.baseZoomDist) return;

            const zoomSpeed = this.baseZoomDist * 0.05;

            // Obtener la distancia actual de la cámara al centro (0,0,0)
            let dist = this.camera.position.length();

            // En Mac, presionar Shift + Rueda convierte el scroll vertical (deltaY) en horizontal (deltaX)
            const delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
            if (delta === 0) return;

            // Modificar la distancia
            if (delta > 0) {
                dist += zoomSpeed; // Alejar
            } else {
                dist -= zoomSpeed; // Acercar
            }

            // Límite: minZ permite acercarse, maxZ es el punto inicial (no se puede alejar más de ahí)
            const minZ = this.baseZoomDist * 0.3;
            const maxZ = this.baseZoomDist;

            dist = Math.max(minZ, Math.min(maxZ, dist));

            // Aplicar la nueva distancia manteniendo el ángulo
            this.camera.position.setLength(dist);
            this.camera.lookAt(0, 0, 0);
        }, { passive: false });

        this.animatePreview = animate;
        animate();

        if (this.weapon) {
            this.loadModelPreview();
        }
    }

    loadModelPreview() {
        if (!this.weapon || !this.scene) return;

        this.closeMuzzle();
        const requested = this.weapon;
        const loadId = this.loadId = (this.loadId ?? 0) + 1;
        this.container.querySelector('#awc-muzzle-tab').disabled = true;
        // Remover modelo anterior si existe
        if (this.currentPreviewModel) {
            this.previewGroup.remove(this.currentPreviewModel);
            this.currentPreviewModel = null;
        }

        const setupModel = (modelNode) => {
            if (requested !== this.weapon || this.loadId !== loadId) return;
            this.container.querySelector('#awc-muzzle-tab').disabled = !this.weapon.shotStyle;
            this.currentPreviewModel = SkeletonUtils.clone(modelNode);

            // La escala ya viene ajustada si tomamos el modelo procesado de GunItem
            // pero nos aseguramos de quitar cualquier rotación de inventario.
            this.currentPreviewModel.rotation.set(0, 0, 0);
            this.currentPreviewModel.position.set(0, 0, 0);
            this.currentPreviewModel.updateMatrixWorld(true);

            // Centrar modelo basado en su geometría
            const box = new THREE.Box3().setFromObject(this.currentPreviewModel);
            const center = box.getCenter(new THREE.Vector3());
            this.currentPreviewModel.position.x -= center.x;
            this.currentPreviewModel.position.y -= center.y;
            this.currentPreviewModel.position.z -= center.z;

            this.previewGroup.add(this.currentPreviewModel);

            // Restablecer posiciones y rotaciones interactuables
            this.targetRotation = { x: 0, y: 0 };
            this.currentRotation = { x: 0, y: 0 };
            this.previewGroup.rotation.set(0, 0, 0);
            this.previewGroup.position.set(0, 0, 0);

            // Ajustar cámara basado en el tamaño (posición cómoda original)
            const size = box.getSize(new THREE.Vector3());
            const maxDim = Math.max(size.x, size.y, size.z);

            // Posición inicial
            this.camera.position.set(maxDim * 0.8, maxDim * 0.4, maxDim * 1.2);
            this.camera.lookAt(0, 0, 0);

            // Guardar esta distancia inicial como el límite de alejamiento (maxZ)
            this.baseZoomDist = this.camera.position.length();
            if (this.editingMuzzle) this.setShotPreview(false, true);
        };

        // En lugar de cargar el raw GLTF (que no tiene los materiales custom de colores),
        // tomamos directamente el modelo cargado y pintado que GunItem ya procesó.
        if (this.weapon.model) {
            setupModel(this.weapon.model);
        } else if (this.weapon.modelPath) {
            // Fallback en caso de que por alguna razón no se haya instanciado
            this.loader.load(this.weapon.modelPath, (gltf) => {
                const scale = this.weapon.modelScale !== undefined ? this.weapon.modelScale : 1;
                gltf.scene.scale.set(scale, scale, scale);
                setupModel(gltf.scene);
            });
        }
    }

    updateShotStats() {
        const kick = recoilKick(this.weapon.recoil ?? 5);
        const set = (id, text) => { this.container.querySelector('#awc-' + id).textContent = text; };
        set('info-type', this.weapon.name);
        set('kick', THREE.MathUtils.radToDeg(kick.pitch).toFixed(2) + '°');
        set('yaw', '±' + THREE.MathUtils.radToDeg(kick.yawLimit).toFixed(2) + '°');
        set('interval', Number((this.weapon.fireInterval ?? this.weapon.cooldown ?? 0.5).toFixed(3)) + ' s');
        set('damage', this.weapon.damage ?? 10);
    }

    populateProperties() {
        if (!this.weapon) return;

        const propContainer = this.container.querySelector('#awc-properties-container');
        propContainer.innerHTML = '';

        let currentSectionEl = null;

        const createSection = (title) => {
            if (this.currentTab !== 'ALL' && this.currentTab !== title) return false;

            const sec = document.createElement('div');
            sec.className = 'awc-section-title';
            sec.textContent = title;
            propContainer.appendChild(sec);
            currentSectionEl = sec;
            return true;
        };

        const createInput = (label, type, value, key) => {
            if (!currentSectionEl) return; // Skip if section is filtered out

            const row = document.createElement('div');
            row.className = 'awc-prop-row';

            const lbl = document.createElement('span');
            lbl.className = 'awc-prop-label';
            lbl.textContent = label;

            let input;
            if (type === 'select' || Array.isArray(type)) {
                input = document.createElement('select');
                input.className = 'awc-prop-value';
                const options = Array.isArray(type) ? type : ['Opción 1', 'Opción 2'];
                options.forEach(opt => {
                    const o = document.createElement('option');
                    if (typeof opt === 'object' && opt !== null) {
                        o.value = opt.value;
                        o.textContent = opt.text;
                    } else {
                        o.value = opt;
                        o.textContent = opt;
                    }
                    input.appendChild(o);
                });
                input.value = value;
            } else {
                input = document.createElement('input');
                input.type = type;
                input.className = 'awc-prop-value';
                if (type === 'number') input.step = 'any';
                if (type === 'checkbox') input.checked = value;
                else input.value = value;
            }

            input.dataset.key = key;

            const syncInputValue = (e) => {
                let newVal = e.target.type === 'checkbox' ? e.target.checked :
                    e.target.type === 'number' ? parseFloat(e.target.value) : e.target.value;
                if (e.target.type === 'number' && !Number.isFinite(newVal)) return;
                this.weapon[key] = newVal;
                this.syncToOriginalMenu(key, newVal);
                if (['recoil', 'damage', 'cooldown'].includes(key)) this.updateShotStats();
                if (['bulletDrop', 'shotSpeed', 'projectileType', 'hasTracer', 'hasTrajectoryLine'].includes(key)) this.drawTrajectory();
            };

            // Instantly sync value while typing and after select/checkbox changes.
            input.addEventListener('input', syncInputValue);
            input.addEventListener('change', syncInputValue);

            row.appendChild(lbl);
            row.appendChild(input);
            propContainer.appendChild(row);
        };

        // ESTADÍSTICAS BÁSICAS
        if (createSection('ESTADÍSTICAS BÁSICAS')) {
            createInput('Daño', 'number', this.weapon.damage !== undefined ? this.weapon.damage : 15, 'damage');
            createInput('Tiempo de Recarga (s)', 'number', this.weapon.cooldown !== undefined ? this.weapon.cooldown : 0.2, 'cooldown');
            createInput('Mano Equipada', [
                { value: 'right', text: 'Derecha' },
                { value: 'left', text: 'Izquierda' }
            ], this.weapon.equippedHand || 'right', 'equippedHand');
            createInput('Nivel de Mira (Scope)', [
                { value: 1, text: 'Ninguno (1x)' },
                { value: 2, text: 'Mira Corta (x2)' },
                { value: 4, text: 'Mira Media (x4)' },
                { value: 5, text: 'Mira Media-Alta (x5)' },
                { value: 8, text: 'Mira Larga (x8)' },
                { value: 10, text: 'Mira Francotirador (x10)' },
                { value: 16, text: 'Mira Avanzada (x16)' }
            ], this.weapon.maxScope !== undefined ? this.weapon.maxScope : 1, 'maxScope');
        }

        // DISPARO
        if (createSection('DISPARO')) {
            createInput('Modo de Disparo', [
                { value: 'hybrid', text: 'Híbrido' },
                { value: 'recenter', text: 'Auto-Centrado' },
                { value: 'manual', text: 'Manual' }
            ], this.weapon.recoilMode || 'hybrid', 'recoilMode');
            createInput('Automático', 'checkbox', this.weapon.isAuto !== undefined ? this.weapon.isAuto : false, 'isAuto');
            createInput('Velocidad de Disparo', 'number', this.weapon.shotSpeed !== undefined ? this.weapon.shotSpeed : 50, 'shotSpeed');
        }

        // PROYECTIL
        if (createSection('PROYECTIL')) {
            createInput('Tipo de Proyectil', [
                { value: 'bullet', text: 'Bala' },
                { value: 'ball', text: 'Pelota' },
                { value: 'liquid', text: 'Líquido' }
            ], this.weapon.projectileType || 'bullet', 'projectileType');
            createInput('Gravedad (Caída)', 'number', this.weapon.bulletDrop !== undefined ? this.weapon.bulletDrop : 1, 'bulletDrop');
            createInput('Estela de Humo', 'checkbox', this.weapon.hasTracer !== undefined ? this.weapon.hasTracer : false, 'hasTracer');
            createInput('Línea de trayectoria', 'checkbox', this.weapon.hasTrajectoryLine !== undefined ? this.weapon.hasTrajectoryLine : false, 'hasTrajectoryLine');
            createInput('Rebote al chocar', 'checkbox', !!this.weapon.rebote, 'rebote');
            if (this.weapon.shotStyle) {
                const blast = blastControls(this.weapon);
                const liquid = liquidControls(this.weapon, () => this.drawTrajectory(), this.game?.playerConfigManager?.getCurrentProfile());
                propContainer.append(liquid.card, blast.card);
                liquid.card.addEventListener("bouncechange", blast.refresh);
                propContainer.querySelector('[data-key="projectileType"]').addEventListener('change', liquid.refresh);
                propContainer.querySelector('[data-key="rebote"]').addEventListener('change', liquid.refresh);
                propContainer.querySelector('[data-key="rebote"]').addEventListener('change', blast.refresh);
            }
            if (this.weapon.shotStyle) propContainer.append(shotControls(this.weapon, true, key => {
                this.drawTrajectory();
                if (['flashVfx', 'flightVfx', 'flashScale', 'flightScale'].includes(key)) this.muzzleEditor?.fire();
            }));
        }

        // EFECTOS
        if (createSection('EFECTOS')) {
            const createVFXSelects = (label, options, key) => {
                if (!currentSectionEl) return;

                const row = document.createElement('div');
                row.className = 'awc-prop-row';
                row.style.flexDirection = 'column';
                row.style.alignItems = 'flex-start';
                row.style.gap = '5px';

                const header = document.createElement('div');
                header.style.display = 'flex';
                header.style.justifyContent = 'space-between';
                header.style.width = '100%';

                const lbl = document.createElement('span');
                lbl.className = 'awc-prop-label';
                lbl.textContent = label + ' (Máx 3)';
                header.appendChild(lbl);

                const addBtn = document.createElement('button');
                addBtn.textContent = '+';
                addBtn.className = 'awc-btn';
                addBtn.style.padding = '2px 8px';
                addBtn.style.fontSize = '12px';
                header.appendChild(addBtn);

                row.appendChild(header);

                let currentVals = (this.weapon[key] || "Ninguno").split(',').map(s => s.trim());
                if (currentVals.length === 0 || (currentVals.length === 1 && currentVals[0] === "")) {
                    currentVals = ["Ninguno"];
                }

                const container = document.createElement('div');
                container.style.display = 'flex';
                container.style.flexDirection = 'column';
                container.style.gap = '5px';
                container.style.width = '100%';
                row.appendChild(container);

                const selectedEffects = () => currentVals.filter(v => v && v !== 'Ninguno').join(',') || 'Ninguno';
                const renderSelects = () => {
                    container.innerHTML = '';
                    addBtn.style.display = currentVals.length < 3 ? 'block' : 'none';

                    currentVals.forEach((val, idx) => {
                        const wrapper = document.createElement('div');
                        wrapper.style.display = 'flex';
                        wrapper.style.gap = '5px';
                        wrapper.style.width = '100%';

                        const input = document.createElement('select');
                        input.className = 'awc-prop-value';
                        input.style.flex = '1';

                        options.forEach(opt => {
                            const o = document.createElement('option');
                            if (typeof opt === 'object' && opt !== null) {
                                o.value = opt.value;
                                o.textContent = opt.text;
                            } else {
                                o.value = opt;
                                o.textContent = opt;
                            }
                            input.appendChild(o);
                        });

                        input.value = val || "Ninguno";

                        input.addEventListener('change', () => {
                            currentVals[idx] = input.value;
                            const newVal = selectedEffects();
                            this.weapon[key] = newVal;
                            this.syncToOriginalMenu(key, newVal);
                        });
                        wrapper.appendChild(input);

                        if (currentVals.length > 1) {
                            const removeBtn = document.createElement('button');
                            removeBtn.textContent = 'x';
                            removeBtn.className = 'awc-btn';
                            removeBtn.style.padding = '2px 8px';
                            removeBtn.style.background = 'rgba(218, 54, 51, 0.6)';
                            removeBtn.style.border = '1px solid #da3633';
                            removeBtn.onclick = () => {
                                currentVals.splice(idx, 1);
                                const newVal = selectedEffects();
                                this.weapon[key] = newVal;
                                this.syncToOriginalMenu(key, newVal);
                                renderSelects();
                            };
                            wrapper.appendChild(removeBtn);
                        }

                        container.appendChild(wrapper);
                    });
                };

                addBtn.onclick = () => {
                    if (currentVals.length < 3) {
                        currentVals.push("Ninguno");
                        const newVal = selectedEffects();
                        this.weapon[key] = newVal;
                        this.syncToOriginalMenu(key, newVal);
                        renderSelects();
                    }
                };

                renderSelects();
                propContainer.appendChild(row);
            };

            createInput('Impacto (Humo)', 'checkbox', this.weapon.hasImpactEffect !== undefined ? this.weapon.hasImpactEffect : false, 'hasImpactEffect');
            const vfxOptions = ['Ninguno', 'Bubble Explosion', 'Cartoon Bang', 'Cartoon Blue Flamethrower', 'Dollar Bill Shower', 'Cartoon Lightning Ball', 'Cartoon Blood Splash', 'Cartoon Fireball Explosion', 'Cartoon Purple Lightning', 'Explosión de Gas Azul'];
            createVFXSelects('Estela Especial VFX', vfxOptions, 'customTracerVFX');
            if (this.weapon.shotStyle) propContainer.append(effectScale(this.weapon, 'tracerScale', 'Escala de estela'));
            const impactOptions = [...vfxOptions, ...impactResources.keys()];
            createVFXSelects('Efecto de Impacto VFX', impactOptions, 'customImpactVFX');
            if (this.weapon.shotStyle) propContainer.append(effectScale(this.weapon, 'impactScale', 'Escala de impacto'));
            createInput('Permanecer para siempre', 'checkbox', this.weapon.tracerStayForever !== undefined ? this.weapon.tracerStayForever : false, 'tracerStayForever');
            createInput('Eliminar al Colisionar', 'checkbox', this.weapon.tracerDestroyOnCollision !== undefined ? this.weapon.tracerDestroyOnCollision : false, 'tracerDestroyOnCollision');
            createInput('Efecto VFX al Colisionar', impactOptions, this.weapon.tracerCollisionVFX || 'Ninguno', 'tracerCollisionVFX');
            if (this.weapon.shotStyle) propContainer.append(effectScale(this.weapon, 'collisionScale', 'Escala de colisión'));
        }

        // RETROCESO
        if (createSection('RETROCESO')) {
            createInput('Retroceso', 'number', this.weapon.recoil !== undefined ? this.weapon.recoil : 4, 'recoil');
        }

        // MOVIMIENTO
        if (createSection('MOVIMIENTO')) {
            createInput('Habilitar Salto Cohete', 'checkbox', this.weapon.hasPlayerImpulseUp !== undefined ? this.weapon.hasPlayerImpulseUp : false, 'hasPlayerImpulseUp');
            createInput('Fuerza Salto Cohete', 'number', this.weapon.playerImpulseUpForce !== undefined ? this.weapon.playerImpulseUpForce : 15, 'playerImpulseUpForce');
            createInput('Reducción en el Aire (%)', 'number', this.weapon.playerImpulseUpAirReduction !== undefined ? this.weapon.playerImpulseUpAirReduction : 50, 'playerImpulseUpAirReduction');
            createInput('Habilitar Empuje Atrás (Frente)', 'checkbox', this.weapon.hasPlayerImpulseBack !== undefined ? this.weapon.hasPlayerImpulseBack : false, 'hasPlayerImpulseBack');
            createInput('Fuerza Empuje Atrás', 'number', this.weapon.playerImpulseBackForce !== undefined ? this.weapon.playerImpulseBackForce : 5, 'playerImpulseBackForce');
        }

        currentSectionEl = null; // reset
    }

    getConstructionMenu() {
        return this.constructionMenu || this.game?.constructionMenu || this.game?.uiManager?.constructionMenu || null;
    }

    syncToOriginalMenu(key = null, value = undefined) {
        const cm = this.getConstructionMenu();
        if (!cm) return;
        if (this.weapon) cm.currentDraftItem = this.weapon;

        const map = {
            'damage': cm.damageInput, 'cooldown': cm.cooldownInput,
            'equippedHand': cm.handSelect, 'maxScope': cm.maxScopeSelect,
            'recoilMode': cm.recoilModeSelect,
            'isAuto': cm.autoInput, 'projectileType': cm.projectileTypeSelect,
            'shotSpeed': cm.speedInput, 'bulletDrop': cm.dropInput,
            'hasTracer': cm.tracerInput, 'hasTrajectoryLine': cm.trajectoryInput,
            'rebote': cm.reboteInput, 'hasImpactEffect': cm.impactInput,
            'customTracerVFX': cm.customTracerSelect, 'customImpactVFX': cm.customImpactSelect,
            'recoil': cm.recoilInput, 'tracerDestroyOnCollision': cm.tracerDestroyInput,
            'tracerCollisionVFX': cm.tracerCollisionSelect,
            'hasPlayerImpulseUp': cm.playerImpulseUpInput, 'playerImpulseUpForce': cm.playerImpulseUpForceInput,
            'playerImpulseUpAirReduction': cm.playerImpulseUpAirRedInput,
            'hasPlayerImpulseBack': cm.playerImpulseBackInput, 'playerImpulseBackForce': cm.playerImpulseBackForceInput
        };

        const syncOne = (prop) => {
            const input = map[prop];
            if (!input) return;
            const nextValue = prop === key && value !== undefined ? value : this.weapon?.[prop];
            if (input.type === 'checkbox') input.checked = Boolean(nextValue);
            else input.value = nextValue !== undefined ? nextValue : '';
        };

        if (key) syncOne(key);
        else Object.keys(map).forEach(syncOne);
    }

    closeMuzzle() {
        if (!this.muzzleEditor) return;
        this.muzzleEditor.dispose();
        this.muzzleEditor = null;
        this.camera.position.copy(this.savedView.position);
        this.camera.quaternion.copy(this.savedView.rotation);
        this.previewGroup.position.copy(this.savedView.pan);
    }

    setShotPreview(active, editMuzzle = false) {
        this.closeMuzzle();
        this.isDragging = false;
        this.editingMuzzle = editMuzzle && !!this.currentPreviewModel;
        this.container.classList.toggle('awc-calibrating', this.editingMuzzle);
        this.container.querySelector('#awc-muzzle-tools').hidden = !this.editingMuzzle;
        this.container.querySelector('#awc-muzzle-tab').classList.toggle('active', this.editingMuzzle);
        if (this.editingMuzzle) {
            this.savedView = { position: this.camera.position.clone(), rotation: this.camera.quaternion.clone(),
                pan: this.previewGroup.position.clone() };
            this.previewGroup.position.set(0, 0, 0);
            this.previewGroup.rotation.set(0, 0, 0);
            this.previewGroup.updateMatrixWorld(true);
            this.syncTrailPreview();
            this.resizePreview();
            this.muzzleEditor = new MuzzleEditor(this.scene, this.camera, this.renderer.domElement,
                this.currentPreviewModel, this.weapon, this.container.querySelector('#awc-muzzle-tools'));
        }
        this.previewingShot = active && !!this.weapon?.shotStyle;
        if (this.previewingShot) {
            this.shotPreview ??= new ShotPreview();
            this.shotPreview.reset();
        }
        this.container.querySelector('#awc-shot-tab').classList.toggle('active', this.previewingShot);
        this.container.querySelector('#awc-model-tab').classList.toggle('active', !this.previewingShot && !this.editingMuzzle);
        this.syncTrailPreview();
    }

    syncTrailPreview() {
        this.container.querySelectorAll('[data-trail]').forEach(input => input.checked = !!this.weapon[input.dataset.trail]);
        const enabled = this.weapon.projectileType === 'liquid' || this.weapon.hasTracer || this.weapon.hasTrajectoryLine ||
            (this.weapon.projectileType === 'bullet' && (this.weapon.shotStyle?.flashVfx !== 'none' || this.weapon.shotStyle?.flightVfx !== 'none'));
        this.container.querySelector('#awc-sample-hint').textContent = this.editingMuzzle
            ? 'Arrastra los ejes para mover la salida. Gira el modelo desde el fondo y usa la rueda para acercarte. Prueba en cámara lenta sin gastar munición.'
            : !this.previewingShot ? 'Ajusta la salida en Cañón o prueba la trayectoria en Estelas.'
            : enabled ? 'Vista lateral a escala ilustrativa. Ajusta el color y el movimiento en Proyectil.'
                      : 'Elige un VFX para la bala o activa la trayectoria o el humo.';
    }

    drawTrajectory() {
        this.syncTrailPreview();
        this.updateShotStats();
        this.shotPreview?.reset();
        const dropInput = this.container.querySelector('#awc-graph-drop');
        const curveContainer = this.container.querySelector('#awc-curve-container');
        if (!curveContainer) return;

        const drop = dropScale(this.weapon.bulletDrop ?? 1);
        if (dropInput) dropInput.value = drop;
        const speed = flightSpeed(this.weapon.projectileType || 'bullet', this.weapon.shotSpeed ?? 50);
        const gravity = new THREE.Vector3().copy(this.game?.world?.gravity ?? { x: 0, y: -20, z: 0 }).multiplyScalar(drop);
        const velocity = new THREE.Vector3(speed, 0, 0);
        const out = new THREE.Vector3();
        const duration = speed > 0 ? Math.min(flightLife, 200 / speed) : flightLife;
        const distance = speed * duration;
        const height = displacement(out, velocity, gravity, duration).y;
        const style = shotStyle(this.weapon.shotStyle);
        if (this.weapon.projectileType === 'liquid') style.lineColor = this.weapon.liquid.useRoleColor ? teamColor(this.game?.playerConfigManager?.getCurrentProfile()) : this.weapon.liquid.color;
        this.container.querySelector('#awc-drop-table').innerHTML = [10, 25, 50, 100, 200].map(m => {
            const t = m / speed;
            const time = t <= flightLife ? t.toFixed(2) + ' s' : '—';
            const y = t <= flightLife ? displacement(out, velocity, gravity, t).y.toFixed(2) + ' m' : '—';
            return `<li><span>${m} m</span><span>${time}</span><span>${y}</span></li>`;
        }).join('');
        const points = [];
        for (let i = 0; i <= 40; i++) {
            const t = duration * i / 40;
            const y = displacement(out, velocity, gravity, t).y;
            points.push(`${8 + (speed ? 244 * i / 40 : 0)},${(height > 0 ? 117 : 15) - y * 102 / Math.max(1, Math.abs(height))}`);
        }
        curveContainer.innerHTML = `
            <svg viewBox="0 0 260 150" preserveAspectRatio="none">
                <path d="M8 15H252 M8 66H252 M8 117H252 M130 15V117" stroke="#ffffff25" stroke-dasharray="3 3"/>
                ${this.weapon.hasTracer ? `<polyline points="${points.join(' ')}" fill="none" stroke="${style.smokeColor}" stroke-width="${4 + 16 * style.smokeWidth}" opacity="${style.smokeOpacity}"/>` : ''}
                <polyline points="${points.join(' ')}" fill="none" stroke="${style.lineColor}" stroke-width="${1.5 + style.lineWidth*6}" />
                <g fill="#a5b3c5" font-size="10"><text x="8" y="142">0 m</text><text x="252" y="142" text-anchor="end">${distance.toFixed(1)} m</text></g>
            </svg>`;
        this.container.querySelector('#awc-ballistic-stats').innerHTML = `
            <div>Velocidad<br><span>${speed.toFixed(1)} m/s</span></div>
            <div>Tiempo<br><span>${duration.toFixed(2)} s</span></div>
            <div>Altura final<br><span>${height.toFixed(2)} m</span></div>`;
    }

    // Removed saveProperties since we instantly sync

    show(weaponDraft) {
        this.weapon = weaponDraft;
        this.setShotPreview(false);
        this.container.style.display = 'flex';
        this.game?.updateEditorInteractionMode?.();

        this.populateProperties();
        this.drawTrajectory();

        if (!this.scene) {
            this.init3DPreview();
        } else {
            this.loadModelPreview();
            this.resizePreview();
            if (!this.animationFrameId) this.animatePreview();
        }
    }

    hide() {
        this.closeMuzzle();
        this.editingMuzzle = false;
        cancelAnimationFrame(this.animationFrameId);
        this.animationFrameId = null;
        this.getConstructionMenu()?.refreshShotControls?.();
        this.container.style.display = 'none';
        this.game?.updateEditorInteractionMode?.();
    }

    resizePreview() {
        const container = this.container.querySelector('#awc-3d-container');
        if (!container || !this.renderer || !this.camera) return;
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (w > 0 && h > 0) {
            this.renderer.setSize(w, h);
            this.camera.aspect = w / h;
            this.camera.updateProjectionMatrix();
        }
    }
}
