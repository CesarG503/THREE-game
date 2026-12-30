// @ts-nocheck
import { createVpIcon } from "@viper/ui-components";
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

        this.container.innerHTML = `
            <div class="awc-window">
                <div class="awc-header">
                    <button class="awc-back-btn vp-btn vp-btn--icon" aria-label="Volver" id="awc-close-btn"></button>
                    <div class="awc-title">PROPIEDADES DEL ARMA</div>
                </div>

                <div class="awc-body">
                    <!-- SIDEBAR -->
                    <div class="awc-sidebar">
                        <button type="button" class="awc-tab active" data-tab="ALL">
                            <span class="awc-tab-title">GENERAL</span>
                            <span class="awc-tab-subtitle">Todas las propiedades</span>
                        </button>
                        <button type="button" class="awc-tab" data-tab="ESTADÍSTICAS BÁSICAS">
                            <span class="awc-tab-title">ESTADÍSTICAS BÁSICAS</span>
                            <span class="awc-tab-subtitle">Daño y Uso</span>
                        </button>
                        <button type="button" class="awc-tab" data-tab="DISPARO">
                            <span class="awc-tab-title">DISPARO</span>
                            <span class="awc-tab-subtitle">Comportamiento del tiro</span>
                        </button>
                        <button type="button" class="awc-tab" data-tab="PROYECTIL">
                            <span class="awc-tab-title">PROYECTIL</span>
                            <span class="awc-tab-subtitle">VFX, caída, guía y estelas</span>
                        </button>
                        <button type="button" class="awc-tab" data-tab="RETROCESO">
                            <span class="awc-tab-title">RETROCESO</span>
                            <span class="awc-tab-subtitle">Control y patrón</span>
                        </button>
                        <button type="button" class="awc-tab" data-tab="EFECTOS">
                            <span class="awc-tab-title">EFECTOS</span>
                            <span class="awc-tab-subtitle">Humo, impacto y VFX</span>
                        </button>
                        <button type="button" class="awc-tab" data-tab="MOVIMIENTO">
                            <span class="awc-tab-title">MOVIMIENTO</span>
                            <span class="awc-tab-subtitle">Impulso y empuje</span>
                        </button>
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
                                <label style="color:var(--vp-red)">X<input class="vp-input" type="number" step="0.001" data-muzzle-axis="x"></label>
                                <label style="color:var(--vp-green)">Y<input class="vp-input" type="number" step="0.001" data-muzzle-axis="y"></label>
                                <label style="color:var(--vp-cyan)">Z<input class="vp-input" type="number" step="0.001" data-muzzle-axis="z"></label>
                            </div>
                            <div>
                                <button class="vp-btn vp-btn--sm vp-btn--secondary" type="button" id="awc-muzzle-test">Probar disparo</button>
                                <button class="vp-btn vp-btn--sm vp-btn--secondary" type="button" id="awc-muzzle-focus">Acercar</button>
                                <button class="vp-btn vp-btn--sm vp-btn--secondary" type="button" id="awc-muzzle-reset">Restablecer</button>
                            </div>
                        </div>
                        <div class="awc-effect-toggles">
                            <div class="awc-effect-toggles-title">Estelas del arma</div>
                            <div class="awc-toggles-container">
                                <label class="awc-toggle"><input class="vp-check" type="checkbox" data-trail="hasTracer"> Humo</label>
                                <label class="awc-toggle"><input class="vp-check" type="checkbox" data-trail="hasTrajectoryLine"> Trayectoria</label>
                            </div>
                            <div id="awc-sample-hint" style="font-size:12px;color:var(--vp-muted);margin-top:10px;line-height:1.4"></div>
                        </div>
                    </div>

                    <!-- GRAPHS -->
                    <div class="awc-graphs">
                        <!-- TRAYECTORIA -->
                        <div class="awc-graph-card">
                            <div class="awc-graph-header">
                                <span class="awc-graph-title">TRAYECTORIA DE LA BALA</span>
                                <span style="font-size:11px; color:var(--vp-muted);">Gravedad (Caída) <input type="text" id="awc-graph-drop" value="1" readonly class="vp-input" style="width:52px;text-align:center"></span>
                            </div>
                            <div class="awc-graph-area">
                                <div class="awc-curve" id="awc-curve-container"></div>
                            </div>
                            <div class="awc-graph-stats" id="awc-ballistic-stats"></div>
                            <div style="font-size:11px;color:var(--vp-muted);margin-top:10px">Tiro horizontal sin compensación ni obstáculos.</div>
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
                        <button class="vp-btn vp-btn--secondary" id="awc-reset-btn" style="margin-right:10px;">RESTABLECER</button>
                        <button class="vp-btn vp-btn--secondary" id="awc-equip-btn" style="margin-right:10px;">EQUIPAR</button>
                        <button class="vp-btn vp-btn--secondary" id="awc-drop-btn" style="margin-right:10px;">DROPEAR</button>
                    </div>
                    <button class="vp-btn vp-btn--success" id="awc-save-btn">GUARDAR CAMBIOS</button>
                </div>
            </div>
        `;

        this.container.querySelector('#awc-close-btn').append(createVpIcon("arrowLeft"));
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
        const tabIcons = ["settings", "sliders", "target", "bolt", "shield", "sparkles", "arrowRight"];
        tabs.forEach((tab, i) => {
            tab.querySelector(".awc-tab-title").prepend(createVpIcon(tabIcons[i]));
            tab.setAttribute("aria-pressed", String(tab.classList.contains("active")));
            tab.onclick = (e) => {
                tabs.forEach(t => {
                    t.classList.toggle("active", t === tab);
                    t.setAttribute("aria-pressed", String(t === tab));
                });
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

        this.syncPreviewGrid();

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

    syncPreviewGrid() {
        const style = getComputedStyle(this.container.querySelector('#awc-3d-container'));
        const axis = style.getPropertyValue('--vp-grid-axis').trim() || style.getPropertyValue('--vp-accent').trim();
        const line = style.getPropertyValue('--vp-grid-line').trim() || style.getPropertyValue('--vp-muted').trim();
        if (this.previewGrid && this.gridAxis === axis && this.gridLine === line) return;
        this.previewGrid?.removeFromParent();
        this.previewGrid?.dispose();
        const grid = new THREE.GridHelper(5, 20, axis, line);
        grid.position.y = -0.3;
        grid.material.transparent = true;
        grid.material.opacity = 0.6;
        grid.material.depthWrite = false;
        this.scene.add(grid);
        this.previewGrid = grid;
        this.gridAxis = axis;
        this.gridLine = line;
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
                input.className = 'awc-prop-value vp-select';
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
                input.className = 'awc-prop-value ' + (type === 'checkbox' ? 'vp-check' : type === 'color' ? 'vp-color' : 'vp-input');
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
                addBtn.className = 'vp-btn vp-btn--xs vp-btn--accent';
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
                        input.className = 'awc-prop-value vp-select';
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
                            removeBtn.className = 'vp-btn vp-btn--xs vp-btn--danger';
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
                <g fill="var(--vp-muted)" font-size="10"><text x="8" y="142">0 m</text><text x="252" y="142" text-anchor="end">${distance.toFixed(1)} m</text></g>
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
            this.syncPreviewGrid();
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
