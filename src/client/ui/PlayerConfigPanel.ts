// @ts-nocheck

import { compileUiPackToTheme, type UiPackDocument } from "@viper/ui-engine/core";
import {
    HUDConfigEditor,
    createVpBadge,
    createVpButton,
    createVpIcon,
    createVpTabs,
} from '@viper/ui-components'
import { injectConfigPanelStyles } from './configPanelStyles'
import { vanillaTheme } from '@viper/ui-theme-vanilla'
import { getActiveFarmingGroups } from './GameHUD'
import { engineConfigToLegacyHudSettings, legacyHudSettingsToEngineConfig } from './GameHUDBridge'
import { UiPackUploadPanel } from './UiPackUploadPanel'
import { loadStoredUiPacks } from './UiPackStorage'
import { roleInventory } from "./RoleInventory"
import { roleInitialCameraPatch } from "../camera/cameraProfiles";
import { uploadAsset } from '../platform/api'
import { GRAVITY_ORIENTATION_OPTIONS } from '../utils/GravityOrientation'
import { AnimationRegistry } from '../character/models/animations/AnimationSystem'
import { DEFAULT_POLYGON_SKIN_URL } from '../platform/skinPreferences'

export class PlayerConfigPanel {
    constructor(game, manager) {
        this.game = game;
        this.manager = manager;
        this.container = null;
        this.selectedProfileId = 'default';
        this.activeRoleVisualTab = 'sameRole';
    }

    createUI(parentContainer) {
        injectConfigPanelStyles();
        this.container = document.createElement('div');
        this.container.className = 'vp-config-root';

        this.activeTab = 'roles'; // 'roles' or 'spawns'
        parentContainer.appendChild(this.container);
        this.render();
    }


    render() {
        this.container.innerHTML = ""; // Clear for full re-render

        // Unified Header matching GameConfigPanel
        const header = document.createElement('div');
        header.className = 'vp-config-header';
        const title = document.createElement('h3');
        title.className = 'vp-config-title';
        title.textContent = "Configuración de Jugador";
        header.appendChild(title);
        this.container.appendChild(header);

        // Unified Tabs
        const tabBar = document.createElement('div');
        tabBar.className = 'vp-config-tabbar';
        const tabs = createVpTabs({
            activeId: this.activeTab,
            items: [
                { id: 'roles', label: 'Roles de Jugador' },
                { id: 'spawns', label: 'Puntos de Aparición' },
                { id: 'apply', label: 'Test Aplicar' },
            ],
            onChange: (id) => {
                this.activeTab = id;
                this.render();
            },
        });
        tabBar.appendChild(tabs.element);
        this.container.appendChild(tabBar);

        // Content Container
        const content = document.createElement('div');
        content.className = 'vp-config-scroll player-config-scroll';
        content.style.cssText = "flex:1; display:flex; overflow-y:auto; overflow-x:hidden; min-height:0;";
        this.container.appendChild(content);

        if (this.activeTab === 'roles') {
            this.renderRolesTab(content);
        } else if (this.activeTab === 'spawns') {
            this.renderSpawnPanel(content);
        } else if (this.activeTab === 'apply') {
            this.renderApplyTab(content);
        }
    }

    renderRolesTab(parentContainer) {
        // Wrapper for 2-column layout
        parentContainer.className = 'vp-config-scroll player-config-scroll';
        parentContainer.style.display = 'flex';
        parentContainer.style.gap = 'var(--vp-space-4)';
        parentContainer.style.alignItems = 'flex-start'; // Allow items to dictate their own height
        parentContainer.style.overflowY = 'auto'; // Master scroll for the whole tab
        parentContainer.style.paddingRight = '4px'; // Offset for scrollbar

        // Left: Sidebar (Profile List)
        const sidebar = document.createElement('div');
        sidebar.className = 'vp-config-sidebar';

        const sbTitle = document.createElement('h4');
        sbTitle.className = 'vp-config-section-title';
        sbTitle.textContent = "Editor de Roles";
        sidebar.appendChild(sbTitle);

        // Container for list
        this.profileList = document.createElement('div');
        this.profileList.style.cssText = "display: flex; flex-direction: column; gap: 6px;";

        sidebar.appendChild(this.profileList);

        const addBtn = createVpButton({
            label: "Crear Nuevo Rol",
            icon: "add",
            variant: "success",
            size: "sm",
            onClick: () => {
                const newP = this.manager.addProfile();
                this.selectedProfileId = newP.id;
                this.render();
            },
        });
        addBtn.style.cssText = "width:100%;margin-top:6px;";
        sidebar.appendChild(addBtn);

        parentContainer.appendChild(sidebar);

        // Right: Content (Editor)
        this.contentArea = document.createElement('div');
        this.contentArea.className = 'vp-config-pane';
        this.contentArea.style.cssText = "flex: 1; display: flex; flex-direction: column; gap: var(--vp-space-3); min-width: 0;";
        parentContainer.appendChild(this.contentArea);

        this.renderSidebar();
        this.renderContent();
    }

    renderSpawnPanel(parentContainer) {
        parentContainer.className = 'player-config-scroll';
        parentContainer.style.flexDirection = 'column';
        parentContainer.style.padding = '20px';
        parentContainer.style.overflowY = 'auto';

        const title = document.createElement('h2');
        title.className = 'vp-config-section-title';
        title.textContent = "Gestión de Puntos de Aparición";
        title.style.fontSize = "var(--vp-text-lg)";
        parentContainer.appendChild(title);

        // Scan Scene
        const spawns = [];
        if (this.game.sceneManager && this.game.sceneManager.scene) {
            this.game.sceneManager.scene.traverse(child => {
                if (child.userData && child.userData.mapObjectType === 'spawn_point') {
                    spawns.push(child);
                }
            });
        }

        const stats = document.createElement('div');
        stats.style.marginBottom = "20px";
        stats.innerHTML = `<p>Total Puntos de Aparición detectados: <strong style="color:var(--vp-success)">${spawns.length}</strong></p>`;
        parentContainer.appendChild(stats);

        // Group by Team
        const teams = Object.create(null);
        spawns.forEach(s => {
            const t = s.userData.logicProperties?.team;
            if (!t || s.userData.logicProperties?.spawnMode==="portal" || s.userData.logicProperties?.enabled === false) return;
            if (!teams[t]) teams[t] = 0;
            teams[t]++;
        });

        // 1. Global Default
        const globalBox = document.createElement('div');
        globalBox.className = 'vp-card';
        globalBox.style.marginBottom = "16px";
        globalBox.innerHTML = "<h3 class='vp-config-section-title' style='margin-top:0;'>Asignación Global</h3><p style='color:var(--vp-muted);font-size:var(--vp-text-md);margin:0 0 10px;'>Rol por defecto para jugadores sin equipo o si no hay regla específica.</p>";

        const globalRow = document.createElement('div');
        globalRow.style.display = 'flex';
        globalRow.style.gap = '10px';
        globalRow.style.alignItems = 'center';

        const globalSel = this.createProfileSelector(this.manager.assignments.defaultProfileId);
        const globalBtn = createVpButton({
            label: "Aplicar a Todo",
            variant: "secondary",
            size: "sm",
            onClick: () => {
                this.manager.setDefaultProfile(globalSel.value);
                alert("Rol Global Actualizado");
            },
        });

        globalRow.appendChild(globalSel);
        globalRow.appendChild(globalBtn);
        globalBox.appendChild(globalRow);
        parentContainer.appendChild(globalBox);

        // 2. Team Assignments
        const teamSection = document.createElement('div');
        teamSection.innerHTML = "<h3 class='vp-config-section-title'>Asignación por Equipos</h3>";

        Object.keys(teams).sort().forEach(teamId => {
            const teamRow = document.createElement('div');
            teamRow.className = 'vp-config-row';
            teamRow.style.marginBottom = "8px";

            const info = document.createElement('div');
            info.textContent = `Equipo ${teamId} · ${teams[teamId]} puntos de aparición`;

            const actions = document.createElement('div');
            actions.style.display = 'flex';
            actions.style.gap = '10px';

            const currentProfile = this.manager.assignments.teamProfiles?.[teamId] || 'default';
            const sel = this.createProfileSelector(currentProfile);

            const btn = createVpButton({
                label: "Asignar",
                variant: "accent",
                size: "sm",
                onClick: () => {
                    this.manager.setTeamProfile(teamId, sel.value);
                    alert(`Rol asignado al Equipo ${teamId}`);
                },
            });

            actions.appendChild(sel);
            actions.appendChild(btn);

            teamRow.appendChild(info);
            teamRow.appendChild(actions);
            teamSection.appendChild(teamRow);
        });

        if (Object.keys(teams).length === 0) {
            teamSection.innerHTML += "<p class='vp-empty' style='padding:16px;'>No se han detectado equipos (spawns con propiedad team).</p>";
        }

        parentContainer.appendChild(teamSection);
    }

    renderApplyTab(parentContainer) {
        parentContainer.className = 'player-config-scroll';
        parentContainer.style.flexDirection = 'column';
        parentContainer.style.padding = '20px';
        parentContainer.style.overflowY = 'auto';

        const title = document.createElement('h2');
        title.className = 'vp-config-section-title';
        title.textContent = "Aplicar Roles en Tiempo Real";
        title.style.fontSize = "var(--vp-text-lg)";
        parentContainer.appendChild(title);

        const teamHint = document.createElement("p");
        teamHint.style.cssText = "color:#b7cbda;font-size:13px;line-height:1.5;margin:0 0 12px";
        teamHint.textContent = "Asigna el mismo número o nombre a compañeros de equipo antes de Play. Si se deja vacío, se usa el equipo asociado al rol en Puntos de Aparición cuando sea único.";
        parentContainer.appendChild(teamHint);

        const listContainer = document.createElement('div');
        listContainer.style.display = 'flex';
        listContainer.style.flexDirection = 'column';
        listContainer.style.gap = '10px';
        parentContainer.appendChild(listContainer);

        // Gather players
        const players = [];
        if (this.game.networkManager) {
            if (this.game.networkManager.playerId) {
                players.push({
                    id: this.game.networkManager.playerId,
                    name: "Tu (" + (this.game.networkManager.playerName || "Jugador") + ")",
                    isLocal: true
                });
            }
            if (this.game.networkManager.remotePlayers) {
                this.game.networkManager.remotePlayers.forEach((p, id) => {
                    players.push({ id: id, name: p.playerName, isLocal: false });
                });
            }
        }
        if (!this.game.networkManager?.playerId) {
            players.unshift({ id: 'local', name: "Tú (local)", isLocal: true });
        }

        if (players.length === 0) {
            listContainer.innerHTML = "<p class='vp-empty' style='padding:16px;'>No hay jugadores conectados.</p>";
            return;
        }

        players.forEach(player => {
            const row = document.createElement('div');
            row.className = 'vp-config-row';

            const infoBox = document.createElement('div');
            const nameEl = document.createElement('div');
            nameEl.style.cssText = "display:flex;align-items:center;gap:8px;";
            const strong = document.createElement('strong');
            strong.textContent = player.name;
            nameEl.appendChild(strong);
            if (player.isLocal) {
                nameEl.appendChild(createVpBadge({ text: "Local", tone: "success", size: "sm" }));
            }
            infoBox.appendChild(nameEl);

            const actionsBox = document.createElement('div');
            actionsBox.style.display = 'flex';
            actionsBox.style.gap = '10px';
            actionsBox.style.alignItems = 'center';

            // Determine current assignment
            let currentProfileId = this.manager.assignments.defaultProfileId; // fallback
            if (this.manager.assignments.playerProfiles && this.manager.assignments.playerProfiles[player.id]) {
                currentProfileId = this.manager.assignments.playerProfiles[player.id];
            }

            const team = document.createElement("input");
            team.type = "text";
            team.maxLength = 64;
            team.placeholder = "Por rol";
            team.value = this.manager.assignments.playerTeams?.[player.id] ?? "";
            team.style.cssText = "background:#111;color:#fff;border:1px solid #586878;border-radius:4px;padding:7px;width:110px";
            team.setAttribute("aria-label", "Equipo de " + player.name);
            team.disabled = !!this.game.roomDay?.linked;
            team.onchange = () => {
                team.value = team.value.trim();
                this.manager.setPlayerTeam(player.id,team.value);
            };
            const label = document.createElement("label");
            label.style.cssText = "display:flex;align-items:center;gap:6px;font-size:12px";
            label.append("Equipo",team);
            actionsBox.style.flexWrap = "wrap";
            actionsBox.append(label);
            const sel = this.createProfileSelector(currentProfileId);

            const btn = createVpButton({
                label: "Aplicar Rol",
                variant: "accent",
                size: "sm",
                onClick: () => {
                    this.manager.setPlayerProfile(player.id, sel.value);
                    // Si es el jugador local, forzamos aplicar cambios inmediatamente
                    if (player.isLocal) {
                        this.manager.applyConfiguration();
                    }
                    alert(`Rol aplicado a ${player.name}`);
                },
            });

            actionsBox.appendChild(sel);
            actionsBox.appendChild(btn);

            row.appendChild(infoBox);
            row.appendChild(actionsBox);
            listContainer.appendChild(row);
        });
    }

    createProfileSelector(selectedId) {
        const sel = document.createElement('select');
        sel.className = 'vp-select';
        sel.style.cssText = "width:auto;min-width:160px;padding-block:6px;font-size:var(--vp-text-md);";
        this.manager.getProfiles().forEach(p => {
            const opt = document.createElement('option');
            opt.value = p.id;
            opt.textContent = p.name;
            if (p.id === selectedId) opt.selected = true;
            sel.appendChild(opt);
        });
        return sel;
    }

    renderSidebar() {
        this.profileList.innerHTML = "";
        const profiles = this.manager.getProfiles();

        profiles.forEach(p => {
            const item = document.createElement('div');
            const isSelected = p.id === this.selectedProfileId;
            item.className = isSelected ? 'vp-config-role-item is-selected' : 'vp-config-role-item';
            item.style.borderLeftColor = p.teamColor || p.color || "var(--vp-accent)";

            const nameSpan = document.createElement('span');
            nameSpan.textContent = p.name;
            item.appendChild(nameSpan);

            // Delete Btn
            if (p.id !== 'default' && p.id !== 'admin_tester') {
                const delBtn = createVpButton({
                    variant: "danger",
                    size: "xs",
                    icon: "close",
                    title: `Eliminar perfil "${p.name}"`,
                    ariaLabel: `Eliminar perfil ${p.name}`,
                    onClick: (e) => {
                        e.stopPropagation();
                        if (confirm(`¿Eliminar perfil "${p.name}"?`)) {
                            this.manager.removeProfile(p.id);
                            if (this.selectedProfileId === p.id) this.selectedProfileId = 'admin_tester';
                            this.render();
                        }
                    },
                });
                delBtn.style.padding = "0 6px";
                item.appendChild(delBtn);
            }

            item.onclick = () => {
                this.selectedProfileId = p.id;
                this.render();
            };

            this.profileList.appendChild(item);
        });
    }

    renderContent() {
        this.contentArea.innerHTML = "";
        const profile = this.manager.getProfile(this.selectedProfileId);
        if (!profile) return;

        // Header
        const header = document.createElement('div');
        header.className = 'vp-config-header';
        header.style.flexWrap = "wrap";

        const titleInput = document.createElement('input');
        titleInput.className = 'vp-input';
        titleInput.value = profile.name;
        titleInput.style.cssText = "font-family:var(--vp-font-display);font-size:20px;font-weight:700;padding:6px 10px;width:min(320px,100%);";
        titleInput.onchange = (e) => {
            this.manager.updateProfile(profile.id, { name: e.target.value });
            this.renderSidebar(); // Refresh name in list
        };
        header.appendChild(titleInput);
        const teamColorLabel=document.createElement("label");
        teamColorLabel.style.cssText="display:inline-flex;align-items:center;gap:10px;margin:4px 0;color:var(--vp-text);font-family:var(--vp-font-display);font-size:var(--vp-text-md);font-weight:800;";
        const baseColor=document.createElement("input");
        baseColor.type="color";
        baseColor.className="vp-color";
        baseColor.value=profile.teamColor || profile.color || "#13d6ad";
        baseColor.onchange=()=>{this.manager.updateProfile(profile.id,{teamColor:baseColor.value});this.renderSidebar();};
        teamColorLabel.append("Color base del equipo",baseColor);
        header.append(teamColorLabel);
        this.contentArea.appendChild(header);

        // Properties Grid
        const grid = document.createElement('div');
        grid.style.cssText = "display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 20px;";

        // Stats Column
        const statsCol = document.createElement('div');
        statsCol.style.cssText = "display:flex; flex-direction:column; gap:14px;";

        const makeGroup = (parent, titleText, iconName, accentCss) => {
            const group = document.createElement('div');
            group.className = 'vp-config-group';
            group.style.setProperty('--vp-item-accent', accentCss);
            const head = document.createElement('div');
            head.className = 'vp-config-group-head';
            const iconBox = document.createElement('span');
            iconBox.className = 'vp-config-group-icon';
            iconBox.appendChild(createVpIcon(iconName, { size: 15 }));
            head.append(iconBox, titleText);
            group.appendChild(head);
            parent.appendChild(group);
            return group;
        };

        const healthGroup = makeGroup(statsCol, "Vida, Daño y Respawn", "heart", "var(--vp-danger)");
        const moveGroup = makeGroup(statsCol, "Movimiento y Estamina", "bolt", "var(--vp-cyan)");
        const jumpGroup = makeGroup(statsCol, "Salto, Vuelo y Gravedad", "sparkles", "var(--vp-amber)");
        const playerFlagsGroup = makeGroup(statsCol, "HUD e Interacción", "eye", "var(--vp-purple)");

        this.createStatControl(healthGroup, "Vida Total", 'maxHealth', profile, 1, 1000);

        // Walk speed control with validation that runSpeed >= speed and crouchSpeed <= speed
        this.createStatControl(moveGroup, "Velocidad Movimiento", 'speed', profile, 1, 50, (newSpeed) => {
            if (!profile.independentSpeeds) {
                const currentRunSpeed = profile.runSpeed !== undefined ? profile.runSpeed : (profile.speed || 10) * 1.5;
                if (currentRunSpeed < newSpeed) {
                    this.manager.updateProfile(profile.id, { runSpeed: newSpeed });
                }
                const currentCrouchSpeed = profile.crouchSpeed !== undefined ? profile.crouchSpeed : (profile.speed || 10) * 0.5;
                if (currentCrouchSpeed > newSpeed) {
                    this.manager.updateProfile(profile.id, { crouchSpeed: newSpeed });
                }
            }
            this.renderContent(); // Re-render to show matching speeds
        });

        // Crouch speed control with validation that crouchSpeed <= speed
        this.createStatControl(moveGroup, "Velocidad al agacharse", 'crouchSpeed', profile, 0.5, 30, (newCrouchSpeed) => {
            if (!profile.independentSpeeds) {
                const currentSpeed = profile.speed || 10;
                if (newCrouchSpeed > currentSpeed) {
                    this.manager.updateProfile(profile.id, { crouchSpeed: currentSpeed });
                }
            }
            this.renderContent(); // Re-render to enforce constraint
        });

        // Run speed control with validation that runSpeed >= speed
        this.createStatControl(moveGroup, "Velocidad al correr", 'runSpeed', profile, 1, 60, (newRunSpeed) => {
            if (!profile.independentSpeeds) {
                const currentSpeed = profile.speed || 10;
                if (newRunSpeed < currentSpeed) {
                    this.manager.updateProfile(profile.id, { runSpeed: currentSpeed });
                }
            }
            this.renderContent(); // Re-render to enforce constraint
        });

        // Stamina Max control
        this.createStatControl(moveGroup, "Tiempo de correr (Estamina)", 'staminaMax', profile, 1, 30);

        // Run Cooldown Until Full Toggle Checkbox
        const runStaminaRow = document.createElement('div');
        runStaminaRow.className = 'vp-check-row';
        const runStaminaCheck = document.createElement('input');
        runStaminaCheck.type = "checkbox";
        runStaminaCheck.className = 'vp-check';
        runStaminaCheck.id = "run-stamina-full-toggle";
        runStaminaCheck.checked = !!profile.runRequireFullStamina;
        runStaminaCheck.onchange = (e) => {
            this.manager.updateProfile(profile.id, { runRequireFullStamina: e.target.checked });
        };
        const runStaminaLabel = document.createElement('label');
        runStaminaLabel.htmlFor = "run-stamina-full-toggle";
        runStaminaLabel.textContent = "Volver a correr hasta que se llene la barra";
        runStaminaRow.appendChild(runStaminaCheck);
        runStaminaRow.appendChild(runStaminaLabel);
        moveGroup.appendChild(runStaminaRow);

        // Independent Speeds Toggle Checkbox
        const indyRow = document.createElement('div');
        indyRow.className = 'vp-check-row';
        const indyCheck = document.createElement('input');
        indyCheck.type = "checkbox";
        indyCheck.className = 'vp-check';
        indyCheck.id = "independent-speeds-toggle";
        indyCheck.checked = !!profile.independentSpeeds;
        indyCheck.onchange = (e) => {
            this.manager.updateProfile(profile.id, { independentSpeeds: e.target.checked });
            this.renderContent();
        };
        const indyLabel = document.createElement('label');
        indyLabel.htmlFor = "independent-speeds-toggle";
        indyLabel.textContent = "Desvincular Velocidades (Independientes)";
        indyRow.appendChild(indyCheck);
        indyRow.appendChild(indyLabel);
        moveGroup.appendChild(indyRow);

        this.createStatControl(jumpGroup, "Fuerza de Salto", 'jumpForce', profile, 0, 50);
        // Multi-Jump Control (Conditional)
        const multiJumpControl = this.createStatControl(jumpGroup, "Saltos en el Aire", 'maxMultiJumps', profile, 0, 10);

        // Flight Toggle
        const flightContainer = document.createElement('div');
        flightContainer.className = 'vp-check-row';

        const flightCheck = document.createElement('input');
        flightCheck.type = "checkbox";
        flightCheck.className = 'vp-check';
        flightCheck.checked = profile.canFly || false;
        flightCheck.onchange = (e) => {
            // No mutual exclusivity -> Flight and Multi-Jump can coexist
            this.manager.updateProfile(profile.id, { canFly: e.target.checked });
        };

        const flightLabel = document.createElement('label');
        flightLabel.textContent = "Habilitar Vuelo (Doble Salto)";
        flightLabel.onclick = () => flightCheck.click();

        flightContainer.appendChild(flightCheck);
        flightContainer.appendChild(flightLabel);
        jumpGroup.appendChild(flightContainer);

        // Hide HUD Toggle
        const hideHUDContainer = document.createElement('div');
        hideHUDContainer.className = 'vp-check-row';

        const hideHUDCheck = document.createElement('input');
        hideHUDCheck.type = "checkbox";
        hideHUDCheck.className = 'vp-check';
        hideHUDCheck.checked = profile.hideHUD || false;
        hideHUDCheck.onchange = (e) => {
            this.manager.updateProfile(profile.id, { hideHUD: e.target.checked });
        };

        const hideHUDLabel = document.createElement('label');
        hideHUDLabel.textContent = "Ocultar HUD del Jugador";
        hideHUDLabel.onclick = () => hideHUDCheck.click();

        hideHUDContainer.appendChild(hideHUDCheck);
        hideHUDContainer.appendChild(hideHUDLabel);
        playerFlagsGroup.appendChild(hideHUDContainer);

        // Disable Interaction Toggle
        const disableInteractionContainer = document.createElement('div');
        disableInteractionContainer.className = 'vp-check-row';

        const disableInteractionCheck = document.createElement('input');
        disableInteractionCheck.type = "checkbox";
        disableInteractionCheck.className = 'vp-check';
        disableInteractionCheck.checked = profile.disableInteraction || false;
        disableInteractionCheck.onchange = (e) => {
            this.manager.updateProfile(profile.id, { disableInteraction: e.target.checked });
        };

        const disableInteractionLabel = document.createElement('label');
        disableInteractionLabel.textContent = "Deshabilitar Construcción / Interacción";
        disableInteractionLabel.onclick = () => disableInteractionCheck.click();

        disableInteractionContainer.appendChild(disableInteractionCheck);
        disableInteractionContainer.appendChild(disableInteractionLabel);
        playerFlagsGroup.appendChild(disableInteractionContainer);

        // Flash Red on Damage Toggle (Visualizar Daño)
        const flashDamageContainer = document.createElement('div');
        flashDamageContainer.className = 'vp-check-row';

        const flashDamageCheck = document.createElement('input');
        flashDamageCheck.type = "checkbox";
        flashDamageCheck.className = 'vp-check';
        flashDamageCheck.checked = profile.flashOnDamage || false;

        const flashDamageLabel = document.createElement('label');
        flashDamageLabel.textContent = "Visualizar Daño (Parpadear Rojo)";
        flashDamageLabel.onclick = () => flashDamageCheck.click();

        flashDamageContainer.appendChild(flashDamageCheck);
        flashDamageContainer.appendChild(flashDamageLabel);
        healthGroup.appendChild(flashDamageContainer);

        // Opacity container
        const opacitySliderWrap = document.createElement('div');
        opacitySliderWrap.style.display = flashDamageCheck.checked ? "block" : "none";
        opacitySliderWrap.style.marginLeft = "18px";
        this.createStatControl(opacitySliderWrap, "Opacidad de Daño (Rojo)", 'damageFlashIntensity', profile, 0.1, 1.0);
        healthGroup.appendChild(opacitySliderWrap);

        flashDamageCheck.onchange = (e) => {
            const checked = e.target.checked;
            this.manager.updateProfile(profile.id, { flashOnDamage: checked });
            opacitySliderWrap.style.display = checked ? "block" : "none";
        };

        // Respawn Delay Input
        this.createStatControl(healthGroup, "Delay para Reaparecer (s)", 'respawnDelay', profile, 0.1, 10);

        // Explode on Death Toggle
        const explodeDeathContainer = document.createElement('div');
        explodeDeathContainer.className = 'vp-check-row';

        const explodeDeathCheck = document.createElement('input');
        explodeDeathCheck.type = "checkbox";
        explodeDeathCheck.className = 'vp-check';
        explodeDeathCheck.checked = profile.explodeOnDeath || false;
        explodeDeathCheck.onchange = (e) => {
            this.manager.updateProfile(profile.id, { explodeOnDeath: e.target.checked });
        };

        const explodeDeathLabel = document.createElement('label');
        explodeDeathLabel.textContent = "Explotar Cuerpo al Morir";
        explodeDeathLabel.onclick = () => explodeDeathCheck.click();

        explodeDeathContainer.appendChild(explodeDeathCheck);
        explodeDeathContainer.appendChild(explodeDeathLabel);
        healthGroup.appendChild(explodeDeathContainer);

        // Body Parts Duration Input
        this.createStatControl(healthGroup, "Tiempo Duración Partes Suelo (s)", 'bodyPartsDuration', profile, 1, 60);

        const gravityContainer = document.createElement('div');
        gravityContainer.className = 'vp-field';

        const gravityLabel = document.createElement('label');
        gravityLabel.className = 'vp-field-label';
        gravityLabel.textContent = "Orientación de Gravedad";
        gravityContainer.appendChild(gravityLabel);

        const gravitySelect = document.createElement('select');
        gravitySelect.className = 'vp-select';
        GRAVITY_ORIENTATION_OPTIONS.forEach(optInfo => {
            const opt = document.createElement('option');
            opt.value = optInfo.value;
            opt.textContent = optInfo.label;
            if ((profile.gravityOrientation || "down") === optInfo.value) opt.selected = true;
            gravitySelect.appendChild(opt);
        });
        gravitySelect.onchange = (e) => {
            this.manager.updateProfile(profile.id, { gravityOrientation: e.target.value });
        };
        gravityContainer.appendChild(gravitySelect);

        const gravityDurationRow = document.createElement('div');
        gravityDurationRow.style.cssText = "display:flex; align-items:center; justify-content:space-between; gap:10px; margin-top:4px;";
        const gravityDurationLabel = document.createElement('span');
        gravityDurationLabel.className = 'vp-field-hint';
        gravityDurationLabel.textContent = "Giro (s)";
        const gravityDurationInput = document.createElement('input');
        gravityDurationInput.className = 'vp-input';
        gravityDurationInput.type = "number";
        gravityDurationInput.min = "0";
        gravityDurationInput.step = "0.1";
        gravityDurationInput.value = profile.gravityTransitionDuration ?? 0.65;
        gravityDurationInput.style.cssText = "width:96px; padding:6px 10px;";
        gravityDurationInput.onchange = (e) => {
            this.manager.updateProfile(profile.id, { gravityTransitionDuration: Math.max(0, parseFloat(e.target.value) || 0) });
        };
        gravityDurationInput.onkeydown = (e) => e.stopPropagation();
        gravityDurationRow.appendChild(gravityDurationLabel);
        gravityDurationRow.appendChild(gravityDurationInput);
        gravityContainer.appendChild(gravityDurationRow);

        jumpGroup.appendChild(gravityContainer);

        // Respawn Logic
        const respawnContainer = document.createElement('div');
        respawnContainer.className = 'vp-field';
        respawnContainer.innerHTML = "<label class='vp-field-label'>Reapariciones</label>";

        const containerRow = document.createElement('div');
        containerRow.style.display = 'flex';
        containerRow.style.gap = '10px';

        const respawnSel = document.createElement('select');
        respawnSel.className = 'vp-select';
        respawnSel.style.flex = '1';

        const respawnInput = document.createElement('input');
        respawnInput.className = 'vp-input';
        respawnInput.type = "number";
        respawnInput.style.cssText = "width:96px; padding:6px 10px; display:none;";

        const rOpts = [
            { v: -1, t: "Infinitas" },
            { v: 0, t: "Muerte Permanente (0)" },
            { v: 1, t: "1 Vida Extra" },
            { v: 3, t: "3 Vidas" },
            { v: 5, t: "5 Vidas" },
            { v: 'custom', t: "Personalizado..." }
        ];

        let isCustom = true;
        rOpts.forEach(o => {
            const opt = document.createElement('option');
            opt.value = o.v;
            opt.textContent = o.t;
            if (profile.respawns === o.v) {
                opt.selected = true;
                isCustom = false;
            }
            respawnSel.appendChild(opt);
        });

        if (isCustom) {
            respawnSel.value = 'custom';
            respawnInput.style.display = 'block';
            respawnInput.value = profile.respawns;
        }

        respawnSel.onchange = (e) => {
            if (e.target.value === 'custom') {
                respawnInput.style.display = 'block';
                respawnInput.value = profile.respawns > 0 ? profile.respawns : 10;
                respawnInput.focus();
                this.manager.updateProfile(profile.id, { respawns: parseInt(respawnInput.value) });
            } else {
                respawnInput.style.display = 'none';
                this.manager.updateProfile(profile.id, { respawns: parseInt(e.target.value) });
            }
        };

        respawnInput.onchange = (e) => {
            this.manager.updateProfile(profile.id, { respawns: parseInt(e.target.value) });
        };

        const stopProp = (e) => { if (e.key === 'e' || e.key === 'E') e.stopPropagation(); };
        respawnSel.onkeydown = stopProp;
        respawnInput.onkeydown = stopProp;

        containerRow.appendChild(respawnSel);
        containerRow.appendChild(respawnInput);
        respawnContainer.appendChild(containerRow);
        healthGroup.appendChild(respawnContainer);

        grid.appendChild(statsCol);

        // Appearance / Logic Column
        const extraCol = document.createElement('div');
        extraCol.style.cssText = "display:flex; flex-direction:column; gap:14px;";

        const appearanceGroup = makeGroup(extraCol, "Skin y Color de Rol", "palette", "var(--vp-magenta)");

        const skinModeWrap = document.createElement('div');
        skinModeWrap.className = 'vp-field';
        const skinModeLabel = document.createElement('label');
        skinModeLabel.className = 'vp-field-label';
        skinModeLabel.textContent = "Skin para este rol";
        const skinModeSelect = document.createElement('select');
        skinModeSelect.className = 'vp-select';
        [
            { v: "player", t: "Usar skin del jugador" },
            { v: "role", t: "Colocar una skin para este rol" }
        ].forEach(opt => {
            const o = document.createElement('option');
            o.value = opt.v;
            o.textContent = opt.t;
            if ((profile.skinMode || "player") === opt.v) o.selected = true;
            skinModeSelect.appendChild(o);
        });
        skinModeSelect.onchange = (e) => {
            this.manager.updateProfile(profile.id, { skinMode: e.target.value });
            this.render();
        };
        skinModeWrap.appendChild(skinModeLabel);
        skinModeWrap.appendChild(skinModeSelect);
        appearanceGroup.appendChild(skinModeWrap);

        const skinBox = document.createElement('div');
        skinBox.style.cssText = `display:${(profile.skinMode || "player") === "role" ? "flex" : "none"}; gap:12px; align-items:center; margin-bottom:15px;`;

        const skinPreview = document.createElement('div');
        skinPreview.style.cssText = `
            width:68px; height:68px; border:2.5px solid var(--vp-ink); border-radius:var(--vp-radius-sm);
            background:var(--vp-panel-3) center/cover no-repeat;
            box-shadow: 0 3px 0 var(--vp-ink);
            image-rendering: pixelated; flex-shrink:0;
        `;
        if (profile.skinUrl) skinPreview.style.backgroundImage = `url("${profile.skinUrl}")`;

        const skinActions = document.createElement('div');
        skinActions.style.cssText = "display:flex; flex-direction:column; gap:8px; flex:1;";

        const skinInput = document.createElement('input');
        skinInput.type = "file";
        skinInput.accept = "image/png";
        skinInput.style.display = "none";

        const skinUploadBtn = createVpButton({
            label: "Subir Skin 64x64",
            variant: "secondary",
            size: "sm",
            icon: "upload",
            onClick: () => skinInput.click(),
        });

        const clearSkinBtn = createVpButton({
            label: "Usar Skin Base",
            variant: "ghost",
            size: "sm",
            onClick: () => {
                this.manager.updateProfile(profile.id, { skinUrl: DEFAULT_POLYGON_SKIN_URL, skinAssetId: null });
                this.render();
            },
        });

        skinInput.onchange = async (e) => {
            const file = e.target.files[0];
            if (!file) return;

            const originalText = skinUploadBtn.textContent;
            skinUploadBtn.textContent = "Subiendo...";
            skinUploadBtn.disabled = true;
            try {
                const asset = await uploadAsset(file, {
                    kind: "CHARACTER_SKIN",
                    visibility: "UNLISTED",
                    name: file.name,
                    metadata: { source: "player-config-panel" }
                });
                this.manager.updateProfile(profile.id, {
                    skinUrl: asset.fileUrl,
                    skinAssetId: asset.id
                });
                this.render();
            } catch (err) {
                console.error("No se pudo subir la skin", err);
                alert(err instanceof Error ? err.message : "No se pudo subir la skin");
                skinUploadBtn.textContent = originalText;
            } finally {
                skinUploadBtn.disabled = false;
                skinInput.value = "";
            }
        };

        skinActions.appendChild(skinUploadBtn);
        skinActions.appendChild(clearSkinBtn);
        skinActions.appendChild(skinInput);
        skinBox.appendChild(skinPreview);
        skinBox.appendChild(skinActions);
        appearanceGroup.appendChild(skinBox);

        const roleVisual = normalizeRoleVisualConfig(profile.roleVisual, profile.color);
        const activeVisualTab = this.activeRoleVisualTab || "sameRole";
        const visual = roleVisual[activeVisualTab] || roleVisual.sameRole;
        const updateVisual = (patch) => {
            const nextRule = normalizeVisualRule({ ...visual, ...patch }, profile.color);
            this.manager.updateProfile(profile.id, {
                roleVisual: {
                    ...roleVisual,
                    [activeVisualTab]: nextRule
                }
            });
            this.render();
        };

        const visualHeader = document.createElement('h4');
        visualHeader.className = 'vp-config-section-title';
        visualHeader.textContent = "Diferenciador de Rol / Equipo";
        visualHeader.style.marginTop = "6px";
        appearanceGroup.appendChild(visualHeader);

        const visualBox = document.createElement('div');
        visualBox.style.cssText = "display:flex; flex-direction:column; gap:10px;";

        const visualTabs = createVpTabs({
            items: [
                { id: "sameRole", label: "Mismo rol / equipo" },
                { id: "otherRole", label: "Otros roles / equipos" },
            ],
            activeId: activeVisualTab,
            onChange: (id) => {
                this.activeRoleVisualTab = id;
                this.render();
            },
        });
        visualTabs.element.style.cssText = "display:grid; grid-template-columns:1fr 1fr;";
        visualBox.appendChild(visualTabs.element);

        const visualSelect = document.createElement('select');
        visualSelect.className = 'vp-select';
        [
            { v: "none", t: "Sin diferenciacion" },
            { v: "color", t: "Marca de color" },
            { v: "aura", t: "Aura visible" },
            { v: "color_aura", t: "Color + aura" },
            { v: "outline", t: "Borde de jugador" }
        ].forEach(opt => {
            const o = document.createElement('option');
            o.value = opt.v;
            o.textContent = opt.t;
            if (visual.type === opt.v) o.selected = true;
            visualSelect.appendChild(o);
        });
        visualSelect.onchange = (e) => updateVisual({ type: e.target.value });
        visualBox.appendChild(visualSelect);

        const colorRow = document.createElement('div');
        colorRow.style.cssText = "display:flex; gap:10px; align-items:center;";

        const colorPicker = document.createElement('input');
        colorPicker.type = "color";
        colorPicker.className = 'vp-color';
        colorPicker.value = normalizeColorValue(visual.color || profile.color || "#ffffff");
        colorPicker.title = "Color del diferenciador";
        colorPicker.onchange = (e) => updateVisual({
            color: e.target.value,
            type: visual.type === "none" ? "color" : visual.type
        });

        const colorLabel = document.createElement('div');
        colorLabel.className = 'vp-field-hint';
        colorLabel.textContent = activeVisualTab === "sameRole"
            ? "Color que verá tu mismo rol/equipo"
            : "Color que verán otros roles/equipos";

        colorRow.appendChild(colorPicker);
        colorRow.appendChild(colorLabel);
        visualBox.appendChild(colorRow);

        const auraSelect = document.createElement('select');
        auraSelect.className = 'vp-select';
        auraSelect.style.display = ["aura", "color_aura"].includes(visual.type) ? "block" : "none";
        [
            { v: "soft", t: "Aura suave" },
            { v: "pulse", t: "Aura pulsante" },
            { v: "ring", t: "Anillo de equipo" }
        ].forEach(opt => {
            const o = document.createElement('option');
            o.value = opt.v;
            o.textContent = opt.t;
            if (visual.aura === opt.v) o.selected = true;
            auraSelect.appendChild(o);
        });
        auraSelect.onchange = (e) => updateVisual({
            aura: e.target.value,
            type: visual.type === "none" ? "aura" : visual.type
        });
        visualBox.appendChild(auraSelect);

        if (visual.type === "outline") {
            const outlineHint = document.createElement('div');
            outlineHint.className = 'vp-callout vp-callout--accent';
            outlineHint.textContent = "Borde sutil en el contorno del jugador Polygon Skin.";
            visualBox.appendChild(outlineHint);
        }

        appearanceGroup.appendChild(visualBox);

        // --- ANIMATIONS SECTION ---
        const animGroup = makeGroup(extraCol, "Sistemas de Animación", "play", "var(--vp-green)");

        const animContainer = document.createElement('div');
        animContainer.style.cssText = "display:flex; flex-direction:column; gap:10px;";

        // Animation System Selector
        const systemLabel = document.createElement('label');
        systemLabel.className = 'vp-field-label';
        systemLabel.textContent = "Estilo de Animación";
        animContainer.appendChild(systemLabel);

        const systemSelect = document.createElement('select');
        systemSelect.className = 'vp-select';
        
        const systems = AnimationRegistry.list();
        systems.forEach(sys => {
            const o = document.createElement('option');
            o.value = sys.id;
            o.textContent = sys.name;
            if ((profile.animationStyle || 'classic') === sys.id) o.selected = true;
            systemSelect.appendChild(o);
        });

        systemSelect.onchange = (e) => {
            this.manager.updateProfile(profile.id, { animationStyle: e.target.value });
            this.render(); // Re-render to update the list of animations
        };
        animContainer.appendChild(systemSelect);

        const motionInfo = document.createElement("div");
        motionInfo.style.cssText = "background:#112337;border:1px solid #304b68;border-radius:8px;padding:10px;margin:0 0 12px;display:grid;gap:8px;color:#deecff;font-size:12px;line-height:1.45";
        const swordToggle = document.createElement("label");
        swordToggle.style.cssText = "display:flex;align-items:center;gap:7px;cursor:pointer;font-weight:600";
        const automatic = document.createElement("input");
        automatic.type = "checkbox";
        automatic.style.cssText = "accent-color:#71e2cb;margin:0";
        automatic.checked = profile.proceduralSword !== false;
        automatic.onchange = () => {
            this.manager.updateProfile(profile.id, { proceduralSword: automatic.checked });
            this.render();
        };
        swordToggle.append(automatic, "Usar combate procedural al equipar espadas");
        if (profile.animationStyle !== "procedural") motionInfo.appendChild(swordToggle);
        const help = document.createElement("span");
        help.style.color = "#b6cde4";
        help.textContent = profile.animationStyle === "procedural" || automatic.checked
            ? "La mirada sigue la cámara. Mayús derecha para agacharte y mantenla al avanzar para arrastrarte. Salta junto a un obstáculo bajo para recoger las piernas."
            : "La espada conservará las animaciones anteriores.";
        motionInfo.appendChild(help);
        animContainer.appendChild(motionInfo);

        // Limb Bending Selector
        const bendingLabel = document.createElement('label');
        bendingLabel.className = 'vp-field-label';
        bendingLabel.textContent = "Flexibilidad de Extremidades (Brazos/Piernas)";
        animContainer.appendChild(bendingLabel);

        const bendingSelect = document.createElement('select');
        bendingSelect.className = 'vp-select';

        const bendingOptions = [
            { v: 'none', t: "Rígida (Estilo Minecraft)" },
            { v: 'jelly', t: "Gelatina (Dobleces en Curva)" },
            { v: 'joint', t: "Articulada (Codos/Rodillas)" }
        ];

        bendingOptions.forEach(opt => {
            const o = document.createElement('option');
            o.value = opt.v;
            o.textContent = opt.t;
            if ((profile.limbBending || 'none') === opt.v) o.selected = true;
            bendingSelect.appendChild(o);
        });

        bendingSelect.onchange = (e) => {
            this.manager.updateProfile(profile.id, { limbBending: e.target.value });
        };
        animContainer.appendChild(bendingSelect);

        // Jump Animation
        const jumpAnimLabel = document.createElement('label');
        jumpAnimLabel.className = 'vp-field-label';
        jumpAnimLabel.textContent = "Giro / Modificador de Salto (Jump)";
        animContainer.appendChild(jumpAnimLabel);

        const jumpAnimSelect = document.createElement('select');
        jumpAnimSelect.className = 'vp-select';

        const jumpOptions = [
            { v: 'none', t: "Ninguna" },
            { v: 'flip', t: "Salto Mortal (Flip)" }
        ];

        jumpOptions.forEach(opt => {
            const o = document.createElement('option');
            o.value = opt.v;
            o.textContent = opt.t;
            if (profile.jumpAnimationType === opt.v) o.selected = true;
            jumpAnimSelect.appendChild(o);
        });

        if (!profile.jumpAnimationType) {
            jumpAnimSelect.value = 'flip';
        }

        jumpAnimSelect.onchange = (e) => {
            this.manager.updateProfile(profile.id, { jumpAnimationType: e.target.value });
        };
        animContainer.appendChild(jumpAnimSelect);

        // Fall Animation
        const fallAnimLabel = document.createElement('label');
        fallAnimLabel.className = 'vp-field-label';
        fallAnimLabel.textContent = "Giro / Modificador de Caída (Fall)";
        animContainer.appendChild(fallAnimLabel);

        const fallAnimSelect = document.createElement('select');
        fallAnimSelect.className = 'vp-select';

        const fallOptions = [
            { v: 'none', t: "Ninguna" },
            { v: 'flip', t: "Salto Mortal (Flip)" }
        ];

        fallOptions.forEach(opt => {
            const o = document.createElement('option');
            o.value = opt.v;
            o.textContent = opt.t;
            if (profile.fallAnimationType === opt.v) o.selected = true;
            fallAnimSelect.appendChild(o);
        });

        if (!profile.fallAnimationType) {
            fallAnimSelect.value = 'none';
        }

        fallAnimSelect.onchange = (e) => {
            this.manager.updateProfile(profile.id, { fallAnimationType: e.target.value });
        };
        animContainer.appendChild(fallAnimSelect);

        // Display list of existing animations in the active system
        const listLabel = document.createElement('label');
        listLabel.className = 'vp-field-label';
        listLabel.textContent = "Lista de Animaciones Disponibles";
        listLabel.style.marginTop = "4px";
        animContainer.appendChild(listLabel);

        const listWrap = document.createElement('div');
        listWrap.className = 'vp-card';
        listWrap.style.cssText = "background:var(--vp-panel-3); padding:10px 12px; max-height:150px; overflow-y:auto; font-size:var(--vp-text-sm); line-height:1.45;";
        
        const activeSystem = AnimationRegistry.get(profile.animationStyle || 'classic') || AnimationRegistry.get('classic')!;
        const systemAnims = activeSystem.getAnimations();
        systemAnims.forEach(anim => {
            const item = document.createElement('div');
            item.style.marginBottom = "6px";
            item.innerHTML = `<span style="color:var(--vp-accent); font-weight:800;">${anim.name}:</span> <span style="color:var(--vp-muted);">${anim.description}</span>`;
            listWrap.appendChild(item);
        });
        animContainer.appendChild(listWrap);
        animGroup.appendChild(animContainer);

        // --- COLISIÓN Y CÁMARA ---
        const worldGroup = makeGroup(extraCol, "Colisión y Cámara", "users", "var(--vp-indigo)");

        const collisionContainer = document.createElement('div');
        collisionContainer.className = 'vp-field';

        const collisionLabel = document.createElement('label');
        collisionLabel.className = 'vp-field-label';
        collisionLabel.textContent = "Tipo de Colisión";
        collisionContainer.appendChild(collisionLabel);

        const collisionSelect = document.createElement('select');
        collisionSelect.className = 'vp-select';

        const collisionOptions = [
            { v: 'push', t: "Colisión empujar" },
            { v: 'no-push', t: "Colisión sin empujar" },
            { v: 'none', t: "Sin interacción (Atravesar)" }
        ];

        collisionOptions.forEach(opt => {
            const o = document.createElement('option');
            o.value = opt.v;
            o.textContent = opt.t;
            if (profile.playerCollision === opt.v) o.selected = true;
            collisionSelect.appendChild(o);
        });

        if (!profile.playerCollision) {
            collisionSelect.value = 'push'; // Default mapping
        }

        collisionSelect.onchange = (e) => {
            this.manager.updateProfile(profile.id, { playerCollision: e.target.value });
        };

        collisionContainer.appendChild(collisionSelect);
        worldGroup.appendChild(collisionContainer);

        // --- MODO DE CÁMARA POR DEFECTO ---
        const cameraContainer = document.createElement('div');
        cameraContainer.className = 'vp-field';

        const cameraLabel = document.createElement('label');
        cameraLabel.className = 'vp-field-label';
        cameraLabel.textContent = "Modo Predeterminado";
        cameraContainer.appendChild(cameraLabel);

        const cameraSelect = document.createElement('select');
        cameraSelect.className = 'vp-select';

        const cameraOptions = [
            { v: 'third-person-collision', t: "3ra Persona: Choque con Objetos" },
            { v: 'third-person-free', t: "3ra Persona: Libre (Sin límites)" },
            { v: 'first-person', t: "1ra Persona" },
            { v: 'free-fly', t: "Cámara Libre (Espectador)" }
        ];

        cameraOptions.forEach(opt => {
            const o = document.createElement('option');
            o.value = opt.v;
            o.textContent = opt.t;
            if ((profile.cameraMode || 'third-person-collision') === opt.v) o.selected = true;
            cameraSelect.appendChild(o);
        });

        cameraSelect.onchange = (e) => {
            this.manager.updateProfile(profile.id, { cameraMode: e.target.value });
            if (this.manager.assignments.defaultProfileId === profile.id) {
                this.manager.applyConfiguration();
            }
        };

        cameraContainer.appendChild(cameraSelect);
        worldGroup.appendChild(cameraContainer);

        const profileLabel = document.createElement('label');
        profileLabel.textContent = "Cámara del rol";
        profileLabel.style.cssText = "display:block;color:var(--vp-text);margin:8px 0 5px";
        const profileSelect = document.createElement('select');
        profileSelect.className = "vp-select";
        const gameConfig = this.manager.game.constructionMenu?.logicSystem?.gameConfig ?? this.manager.game.logicSystem?.gameConfig ?? this.manager.game.gameConfig ?? {};
        const cameraProfiles = Array.isArray(gameConfig.cameraProfiles) ? gameConfig.cameraProfiles : [];
        const motor = document.createElement('option'); motor.value = ""; motor.textContent = "Motor predeterminado"; profileSelect.appendChild(motor);
        cameraProfiles.forEach(cameraProfile => { const option = document.createElement('option'); option.value = cameraProfile.id; option.textContent = cameraProfile.name; profileSelect.appendChild(option); });
        profileSelect.value = profile.cameraProfileId || "";
        profileSelect.onchange = () => { this.manager.updateProfile(profile.id, roleInitialCameraPatch(profile, profileSelect.value)); };
        profileLabel.appendChild(profileSelect); extraCol.appendChild(profileLabel);

        const vehicleLabel = document.createElement('label'); vehicleLabel.textContent = "Cámara en vehículo"; vehicleLabel.style.cssText = "display:block;color:var(--vp-text);margin:8px 0 5px";
        const vehicleSelect = document.createElement('select'); vehicleSelect.className = "vp-select";
        const vehicleDefault = document.createElement('option'); vehicleDefault.value = ""; vehicleDefault.textContent = "Motor predeterminado"; vehicleSelect.appendChild(vehicleDefault);
        cameraProfiles.filter(cameraProfile => cameraProfile.style === 'third-person' || cameraProfile.style === 'first-person').forEach(cameraProfile => { const option = document.createElement('option'); option.value = cameraProfile.id; option.textContent = cameraProfile.name; vehicleSelect.appendChild(option); });
        vehicleSelect.value = profile.vehicleCameraProfileId || "";
        vehicleSelect.onchange = () => this.manager.updateProfile(profile.id, { vehicleCameraProfileId: vehicleSelect.value });
        vehicleLabel.appendChild(vehicleSelect); extraCol.appendChild(vehicleLabel);
        const allowedLabel = document.createElement('div'); allowedLabel.textContent = "Cámaras que puede elegir (Tab)"; allowedLabel.style.cssText = "color:var(--vp-text);margin:8px 0 5px"; extraCol.appendChild(allowedLabel);
        const allowedIds = Array.isArray(profile.allowedCameraProfileIds) ? profile.allowedCameraProfileIds : [];
        cameraProfiles.forEach(cameraProfile => {
            const row = document.createElement('label'); row.style.cssText = "display:block;color:#ccc;font:12px system-ui;margin:3px 0";
            const checkbox = document.createElement('input'); checkbox.type = "checkbox"; checkbox.className = "vp-check"; checkbox.checked = allowedIds.includes(cameraProfile.id);
            checkbox.onchange = () => { const next = new Set(Array.isArray(profile.allowedCameraProfileIds) ? profile.allowedCameraProfileIds : []); if (checkbox.checked) next.add(cameraProfile.id); else next.delete(cameraProfile.id); this.manager.updateProfile(profile.id, { allowedCameraProfileIds: [...next] }); };
            row.append(checkbox, document.createTextNode(` ${cameraProfile.name}`)); extraCol.appendChild(row);
        });

                // --- HUD DEL ROL ---
        const hudGroup = makeGroup(extraCol, "HUD del Rol", "widget", "var(--vp-cyan)");

        // --- HUD CONFIG BUTTON (unified @viper/ui-components editor) ---
        const engineHudBtn = createVpButton({
            label: "Editar HUD e Inventario",
            icon: "widget",
            variant: "accent",
            size: "sm",
        });
        engineHudBtn.style.cssText = "width:100%;";
        let activeEditor: HUDConfigEditor | null = null;
        const openPackManager = () => {
            const uploader = new UiPackUploadPanel({
                onImport: (pack, applyNow) => {
                    const compiled = compileUiPackToTheme(pack, { baseTheme: vanillaTheme });
                    this.game?.hud?.registerTheme?.(compiled);
                    activeEditor?.registerTheme(compiled);
                    if (applyNow) {
                        const updated = { ...(profile.hudSettings || {}), themeId: pack.id };
                        this.manager.updateProfile(profile.id, { hudSettings: updated });
                        activeEditor?.selectTheme(pack.id);
                        this.game?.hud?.setTheme?.(pack.id);
                    }
                },
                onApply: (pack) => {
                    const compiled = compileUiPackToTheme(pack, { baseTheme: vanillaTheme });
                    this.game?.hud?.registerTheme?.(compiled);
                    activeEditor?.registerTheme(compiled);
                    const updated = { ...(profile.hudSettings || {}), themeId: pack.id };
                    this.manager.updateProfile(profile.id, { hudSettings: updated });
                    activeEditor?.selectTheme(pack.id);
                    this.game?.hud?.setTheme?.(pack.id);
                },
                onDelete: (packId) => {
                    if (profile.hudSettings?.themeId === packId) {
                        const updated = { ...(profile.hudSettings || {}), themeId: 'vanilla' };
                        this.manager.updateProfile(profile.id, { hudSettings: updated });
                        activeEditor?.selectTheme('vanilla');
                        this.game?.hud?.setTheme?.('vanilla');
                    }
                },
            });
            uploader.open('upload');
        };
        engineHudBtn.onclick = () => {
            const bridge = this.game?.hud?.bridge;
            const storedThemes = loadStoredUiPacks().map((p) =>
                compileUiPackToTheme(p, { baseTheme: vanillaTheme }),
            );
            const themes = bridge
                ? bridge.stage.resolver.listThemes()
                : [vanillaTheme, ...storedThemes];
            const editor = new HUDConfigEditor({
                themes,
                onOpenPackManager: openPackManager,
                onSave: (config) => {
                    const updated = engineConfigToLegacyHudSettings(config, profile.hudSettings || {});
                    this.manager.updateProfile(profile.id, { hudSettings: updated });
                    grid.querySelector(".role-inventory")?.replaceWith(roleInventory(this.game, this.manager, this.manager.getProfile(profile.id)));
                    const activeProfile = this.manager.getCurrentProfile?.();
                    if (activeProfile && activeProfile.id === profile.id && this.game?.hud) {
                        this.game.hud.createHUD(updated);
                    }
                    if (config.themeId && this.game?.hud?.isEngineMode?.()) {
                        this.game.hud.setTheme(config.themeId);
                    }
                },
                onClose: () => {
                    if (activeEditor === editor) activeEditor = null;
                },
            });
            activeEditor = editor;
            const activeFarmingGroupIds = this.game
                ? getActiveFarmingGroups(this.game).map((g) => g.groupId)
                : [];
            editor.open(
                legacyHudSettingsToEngineConfig(profile.hudSettings || {}, { activeFarmingGroupIds }),
            );
        };
        hudGroup.appendChild(engineHudBtn);

        const uploadPackBtn = createVpButton({
            label: "Subir / Gestionar Temas UI (UiPack)",
            icon: "package",
            variant: "ghost",
            size: "sm",
            onClick: openPackManager,
        });
        uploadPackBtn.style.cssText = "width:100%;";
        hudGroup.appendChild(uploadPackBtn);


        // --- APLICAR CONFIGURACION ---
        const applyGroup = makeGroup(extraCol, "Aplicar Configuración", "check", "var(--vp-purple)");

        const modeContainer = document.createElement('div');
        modeContainer.innerHTML = "<p style='color:var(--vp-muted);font-size:var(--vp-text-md);margin:0;'>Aplica este rol al jugador local para probarlo en tiempo real.</p>";
        applyGroup.appendChild(modeContainer);

        // Apply Button (Immediate Test)
        const applyBtn = createVpButton({
            label: "Aplicar este Rol al Jugador Local (Test)",
            variant: "primary",
            size: "sm",
            onClick: () => {
                this.manager.assignments.defaultProfileId = profile.id;
                const myId = this.game?.networkManager?.playerId || "local";
                this.manager.setPlayerProfile(myId, profile.id);
                this.manager.applyConfiguration();
                alert(`Rol "${profile.name}" aplicado al jugador.`);
            },
        });
        applyBtn.style.cssText = "width:100%;";
        applyGroup.appendChild(applyBtn);

        grid.appendChild(extraCol);
        if (this.game.inventoryManager) grid.append(roleInventory(this.game,this.manager,profile));
        this.contentArea.appendChild(grid);
    }

    createStatControl(container, label, key, profile, min, max, onChange?: (val: number) => void) {
        const wrap = document.createElement('div');
        wrap.style.marginBottom = "4px";

        const render = () => {
            wrap.innerHTML = "";
            const mode = (profile.statModes && profile.statModes[key]) || 'standard';
            // Set default value if undefined in old profile
            if (profile[key] === undefined) {
                if (key === 'runSpeed') profile[key] = (profile.speed || 10) * 1.5;
                else if (key === 'crouchSpeed') profile[key] = (profile.speed || 10) * 0.5;
                else if (key === 'staminaMax') profile[key] = 5.0;
                else if (key === 'respawnDelay') profile[key] = 2.0;
                else if (key === 'bodyPartsDuration') profile[key] = 5.0;
                else if (key === 'damageFlashIntensity') profile[key] = 0.8;
            }
            const value = profile[key];

            const header = document.createElement('div');
            header.style.display = "flex";
            header.style.justifyContent = "space-between";
            header.style.alignItems = "center";
            header.style.marginBottom = "5px";

            const leftSide = document.createElement('div');
            leftSide.style.display = 'flex';
            leftSide.style.alignItems = 'center';
            leftSide.style.gap = '10px';

            // Toggle Button
            const toggleBtn = document.createElement('button');
            toggleBtn.type = "button";
            toggleBtn.className = "vp-btn vp-btn--icon vp-btn--xs";
            if (mode === 'standard') {
                toggleBtn.appendChild(createVpIcon("settings", { size: 14 }));
            } else {
                toggleBtn.textContent = "∞";
                toggleBtn.style.fontSize = "15px";
                toggleBtn.style.fontWeight = "900";
            }
            toggleBtn.title = mode === 'standard' ? "Modo Estándar (Limitado)" : "Modo Libre (Sin Límite)";
            toggleBtn.onclick = () => {
                const newMode = mode === 'standard' ? 'free' : 'standard';
                if (!profile.statModes) profile.statModes = {};
                profile.statModes[key] = newMode;

                if (newMode === 'standard') {
                    let v = profile[key];
                    if (v > max) v = max;
                    if (v < min) v = min;
                    this.manager.updateProfile(profile.id, { [key]: v });
                    if (onChange) onChange(v);
                } else {
                    this.manager.updateProfile(profile.id, { statModes: profile.statModes });
                }
                render();
            };

            const lbl = document.createElement('label');
            lbl.className = 'vp-field-label';
            lbl.textContent = label;

            leftSide.appendChild(toggleBtn);
            leftSide.appendChild(lbl);
            header.appendChild(leftSide);

            if (mode === 'standard') {
                // Value Display (Editable)
                const valDisp = document.createElement('span');
                valDisp.className = 'vp-badge vp-badge--sm vp-badge--accent';
                valDisp.textContent = value;
                valDisp.style.cursor = "pointer";
                valDisp.title = "Doble click para editar";

                valDisp.ondblclick = () => {
                    const input = document.createElement('input');
                    input.className = 'vp-input';
                    input.type = "number";
                    input.value = value;
                    input.style.cssText = "width:74px; padding:3px 8px; font-size:var(--vp-text-md); text-align:right;";

                    const finish = () => {
                        let n = parseFloat(input.value);
                        if (isNaN(n)) n = value;
                        if (n < min) n = min;
                        if (n > max) n = max;

                        this.manager.updateProfile(profile.id, { [key]: n });
                        if (onChange) onChange(n);
                        render();
                    };

                    input.onblur = finish;
                    input.onkeydown = (e) => {
                        if (e.key === 'e' || e.key === 'E') e.stopPropagation();
                        if (e.key === 'Enter') { e.preventDefault(); finish(); }
                    };

                    header.replaceChild(input, valDisp);
                    input.focus();
                    input.select();
                };

                header.appendChild(valDisp);
                wrap.appendChild(header);

                // Slider
                const range = document.createElement('input');
                range.type = "range";
                range.className = 'vp-range';
                range.min = min;
                range.max = max;
                range.step = (key === 'respawnDelay' || key === 'staminaMax' || key === 'crouchSpeed' || key === 'runSpeed' || key === 'bodyPartsDuration' || key === 'damageFlashIntensity') ? '0.1' : '1';
                range.value = value;
                const syncRangePct = (v: number) => {
                    const span = Math.max(0.0001, Number(max) - Number(min));
                    const pct = Math.max(0, Math.min(100, ((v - Number(min)) / span) * 100));
                    range.style.setProperty('--vp-range-pct', `${pct}%`);
                };
                syncRangePct(Number(value));
                range.oninput = (e) => {
                    const v = parseFloat(e.target.value);
                    valDisp.textContent = v;
                    syncRangePct(v);
                    this.manager.updateProfile(profile.id, { [key]: v });
                    // Apply immediately in-game without re-rendering editor to avoid breaking drag focus
                    this.manager.applyConfiguration();
                };
                range.onchange = (e) => {
                    const v = parseFloat(e.target.value);
                    if (onChange) onChange(v);
                };
                wrap.appendChild(range);

            } else {
                // Free Mode - Input only
                const input = document.createElement('input');
                input.className = 'vp-input';
                input.type = "number";
                input.value = value;
                input.style.cssText = "width:92px; padding:5px 8px; text-align:right; color:var(--vp-success); font-weight:800;";
                input.onchange = (e) => {
                    const v = parseFloat(e.target.value);
                    this.manager.updateProfile(profile.id, { [key]: v });
                    if (onChange) onChange(v);
                };
                input.onkeydown = (e) => { if (e.key === 'e' || e.key === 'E') e.stopPropagation(); };

                header.appendChild(input);
                wrap.appendChild(header);
            }
        };

        render();
        container.appendChild(wrap);
    }
}

function normalizeRoleVisualConfig(value, fallbackColor = "#ffffff") {
    const visual = value && typeof value === "object" ? value : {};
    if (visual.sameRole || visual.otherRole) {
        return {
            sameRole: normalizeVisualRule(visual.sameRole, fallbackColor),
            otherRole: normalizeVisualRule(visual.otherRole, fallbackColor)
        };
    }

    const legacy = normalizeVisualRule(visual, fallbackColor);
    return {
        sameRole: { ...legacy },
        otherRole: { ...legacy }
    };
}

function normalizeVisualRule(value, fallbackColor = "#ffffff") {
    const visual = value && typeof value === "object" ? value : {};
    return {
        type: ["none", "color", "aura", "color_aura", "outline"].includes(visual.type) ? visual.type : "none",
        color: normalizeColorValue(visual.color || fallbackColor || "#ffffff"),
        aura: ["soft", "pulse", "ring"].includes(visual.aura) ? visual.aura : "soft"
    };
}

function normalizeColorValue(value) {
    if (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value)) {
        return value;
    }
    return "#ffffff";
}
