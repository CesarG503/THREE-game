// @ts-nocheck

import { createVpButton, createVpIcon, createVpTabs } from "@viper/ui-components"
import { injectConfigPanelStyles } from "./configPanelStyles"
import { UIPositionSelector } from "./UIPositionSelector"
import { ExperienceModeEditor } from "./ExperienceModeEditor"
import { normalizeExperienceModesConfig } from "../types/experienceMode.types"

export class GameConfigPanel {
    constructor(game, logicSystem) {
        this.game = game
        this.logicSystem = logicSystem
        this.container = null
        this.positionSelector = new UIPositionSelector()

        // Register itself for callbacks
        this.logicSystem.configPanel = this

        // Ensure LogicSystem has Config Data
        if (!this.logicSystem.gameConfig) {
            this.logicSystem.gameConfig = {
                sequences: [], // [{ type: 'emit_signal', signal: 'start' }, { type: 'time', duration: 10 }]
                serverSettings: {
                    matchName: "Mi Partida",
                    maxPlayers: 10,
                    lobbyMode: false,
                    allowLateJoin: true,
                    defaultSpawn: "auto",
                    globalGravity: 9.8
                }
            }
        } else if (!this.logicSystem.gameConfig.serverSettings) {
             this.logicSystem.gameConfig.serverSettings = {
                matchName: "Mi Partida",
                maxPlayers: 10,
                lobbyMode: false,
                allowLateJoin: true,
                defaultSpawn: "auto",
                globalGravity: 9.8
             }
        }

        const normalizedModes = normalizeExperienceModesConfig(this.logicSystem.gameConfig);
        this.logicSystem.gameConfig.experienceModes = normalizedModes.modes;
        this.logicSystem.gameConfig.activeExperienceModeId = normalizedModes.activeModeId;
        this.experienceModeEditor = new ExperienceModeEditor(this.game, this);
    }

    syncConfig() {
        if (this.game && this.game.networkManager && typeof this.game.networkManager.sendGameConfigUpdate === 'function') {
            this.game.networkManager.sendGameConfigUpdate(this.logicSystem.gameConfig)
        }
    }

    getReadablePosition(pos) {
        if (!pos) return "Top Center"
        switch (pos) {
            case 'top-left': return "↖ Arriba Izq"
            case 'top-center': return "⬆ Arriba Centro"
            case 'top-right': return "↗ Arriba Der"
            case 'middle-left': return "⬅ Medio Izq"
            case 'center': return "● Centro"
            case 'middle-right': return "➡ Medio Der"
            case 'bottom-left': return "↙ Abajo Izq"
            case 'bottom-center': return "⬇ Abajo Centro"
            case 'bottom-right': return "↘ Abajo Der"
            default: return pos
        }
    }
    createUI(parentContainer) {
        injectConfigPanelStyles()
        this.container = document.createElement('div')
        this.container.className = 'vp-config-root'

        // Header
        const header = document.createElement('div')
        header.className = 'vp-config-header'

        const title = document.createElement('h3')
        title.className = 'vp-config-title'
        title.textContent = "Configuración de Partida"
        header.appendChild(title)

        // Clear Button
        const clearBtn = createVpButton({
            label: "Limpiar Todo",
            icon: "delete",
            variant: "danger",
            size: "xs",
            onClick: () => {
                if (confirm("¿Borrar toda la configuración de la partida?")) {
                    this.logicSystem.gameConfig.sequences = []
                    this.syncConfig()
                    this.render()
                }
            }
        })
        header.appendChild(clearBtn)
        this.container.appendChild(header)

        // Tabs bar (unified `.vp-tabs` + right-aligned Emote Studio shortcut)
        const tabBar = document.createElement('div')
        tabBar.className = 'vp-config-tabbar'

        const switchTab = (id) => {
            this.contentSequences.style.display = id === 'sequences' ? "flex" : "none"
            this.contentServerSettings.style.display = id === 'server' ? "flex" : "none"
            this.contentModes.style.display = id === 'modes' ? "flex" : "none"
            this.container.classList.toggle("vp-config-modes-open", id === "modes")
            if (id === 'server') this.renderServerSettings()
            if (id === 'modes') this.renderExperienceModes()
        }

        const tabs = createVpTabs({
            activeId: 'sequences',
            items: [
                { id: 'sequences', label: 'Secuencias Lógicas' },
                { id: 'server', label: 'Ajustes de Servidor' },
                { id: 'modes', label: 'Modos y Muerte' },
            ],
            onChange: switchTab,
        })
        tabBar.appendChild(tabs.element)

        // Emote studio: full-screen editor for this map's emotes and dances (loaded on first use).
        const tabEmotes = createVpButton({
            label: "Emotes",
            icon: "sparkles",
            variant: "accent",
            size: "xs",
            title: "Crea bailes y emotes para este mapa",
            onClick: () => {
                import('./emotes/EmoteStudio')
                    .then(({ openEmoteStudio }) => openEmoteStudio(this.game))
                    .catch((err) => console.error('[EmoteStudio] Error al abrir el estudio de emotes:', err))
            },
        })
        tabEmotes.style.background = "var(--vp-accent-muted)"
        tabEmotes.style.color = "var(--vp-accent)"
        tabEmotes.style.borderColor = "var(--vp-accent-border)"
        tabEmotes.style.boxShadow = "none"
        tabBar.appendChild(tabEmotes)
        this.container.appendChild(tabBar)

        // Content Containers
        this.contentSequences = document.createElement('div')
        this.contentSequences.style.cssText = "display: flex; flex-direction: column; gap: var(--vp-space-2); flex: 1; min-height: 0;"

        this.contentServerSettings = document.createElement('div')
        this.contentServerSettings.className = 'vp-config-pane vp-config-scroll'
        this.contentServerSettings.style.display = "none"

        this.contentModes = document.createElement('div')
        this.contentModes.className = 'vp-config-scroll'
        this.contentModes.style.cssText = "display: none; flex-direction: column; gap: var(--vp-space-2); flex: 1; min-height: 0; overflow-y: auto;"

        this.container.appendChild(this.contentSequences)
        this.container.appendChild(this.contentServerSettings)
        this.container.appendChild(this.contentModes)

        // Toolbar (Add Blocks)
        const toolbar = document.createElement('div')
        toolbar.className = "vp-config-block-actions"

        this.createAddBtn(toolbar, "Señal", "bolt", "var(--vp-success)", () => this.addBlock('emit_signal'))
        this.createAddBtn(toolbar, "Tiempo", "clock", "var(--vp-indigo)", () => this.addBlock('time_wait'))
        // Loop and End are still useful structure blocks
        this.createAddBtn(toolbar, "Fin Partida", "flag", "var(--vp-danger)", () => this.addBlock('end_game'))
        this.createAddBtn(toolbar, "Trampa Mortal", "warning", "var(--vp-magenta)", () => this.addBlock('kill_player'))
        this.createAddBtn(toolbar, "Checkpoint", "mapPin", "var(--vp-cyan)", () => this.addBlock('checkpoint'))
        this.createAddBtn(toolbar, "Loop (Reiniciar)", "restart", "var(--vp-purple)", () => this.addBlock('loop_game'))

        this.contentSequences.appendChild(toolbar)

        // Simulation Controls
        this.createSimulationControls(this.contentSequences)

        // Sequence List Area
        this.sequenceList = document.createElement('div')
        this.sequenceList.className = "vp-config-pane vp-config-scroll game-config-scroll"
        this.sequenceList.style.gap = "6px"
        this.contentSequences.appendChild(this.sequenceList)

        parentContainer.appendChild(this.container)
        this.render()

        // Build the Server Settings UI initially
        this.buildServerSettingsUI()
    }

    buildServerSettingsUI() {
        this.serverSettingsControls = {}
        const container = this.contentServerSettings
        const settings = this.logicSystem.gameConfig.serverSettings

        const makeGroup = (titleText, iconName, accentCss) => {
            const group = document.createElement('div')
            group.className = 'vp-config-group'
            group.style.setProperty('--vp-item-accent', accentCss)
            const head = document.createElement('div')
            head.className = 'vp-config-group-head'
            const iconBox = document.createElement('span')
            iconBox.className = 'vp-config-group-icon'
            iconBox.appendChild(createVpIcon(iconName, { size: 15 }))
            head.append(iconBox, titleText)
            group.appendChild(head)
            container.appendChild(group)
            return group
        }

        const statsGroup = makeGroup("Estadísticas del Mapa", "layers", "var(--vp-green)")
        const matchGroup = makeGroup("Identidad y Sala", "users", "var(--vp-cyan)")
        const spawnGroup = makeGroup("Aparición y Física", "mapPin", "var(--vp-amber)")

        // Live Stats Panel (Auto-Updating)
        this.statsPanel = document.createElement('div')
        this.statsPanel.style.cssText = "display:flex; flex-wrap:wrap; gap:10px; font-size:var(--vp-text-md); color:var(--vp-text);"
        statsGroup.appendChild(this.statsPanel)

        // Auto-update stats every 1s if visible
        setInterval(() => {
            if (this.contentServerSettings && this.contentServerSettings.style.display !== "none") {
                this.renderServerSettings()
            }
        }, 1000)

        // Settings Fields
        this.createSettingInput(matchGroup, settings, 'matchName', "Nombre de la Partida", "text")
        this.renderMaxPlayersConfig(matchGroup, settings)
        this.createSettingInput(matchGroup, settings, 'lobbyMode', "Modo Sala (Esperar que se llene)", "boolean")
        this.createSettingInput(matchGroup, settings, 'allowLateJoin', "Permitir unión iniciada la partida (Late Join)", "boolean")
        
        // Default Spawn Custom Logic
        this.renderDefaultSpawnConfig(spawnGroup, settings)
        this.createSettingInput(spawnGroup, settings, 'globalGravity', "Gravedad Global", "number", { step: 0.1 })
    }

    renderDefaultSpawnConfig(container, settings) {
        const row = document.createElement('div')
        row.className = 'vp-config-row'
        row.style.cssText = "flex-direction: column; align-items: stretch; gap: 10px;"

        const topRow = document.createElement('div')
        topRow.style.cssText = "display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px;"

        const label = document.createElement('label')
        label.className = 'vp-field-label'
        label.textContent = "Punto de Aparición Default (si no hay Spawns)"
        label.style.flex = "1 1 200px"

        const modeSelect = document.createElement('select')
        modeSelect.className = 'vp-select'
        modeSelect.style.cssText = "flex: 0 1 280px; min-width: 190px;"
        
        const modes = [
            { id: "auto", text: "Automático en cualquier parte del suelo" },
            { id: "origen", text: "Origen 0,0,0 (El Centro)" },
            { id: "personalizado", text: "Punto de Spawn Personalizado" }
        ]

        if (!settings.defaultSpawn || settings.defaultSpawn === "cielo") {
             settings.defaultSpawn = "auto"
        }

        modes.forEach(m => {
            const opt = document.createElement('option')
            opt.value = m.id
            opt.textContent = m.text
            if (settings.defaultSpawn === m.id) opt.selected = true
            modeSelect.appendChild(opt)
        })

        topRow.appendChild(label)
        topRow.appendChild(modeSelect)
        row.appendChild(topRow)

        // Custom config button (only for personalizado)
        const customContainer = document.createElement('div')
        customContainer.style.cssText = "display: flex; justify-content: center; align-items: center; padding-top: 8px; border-top: 2px dashed color-mix(in srgb, var(--vp-item-accent) 45%, transparent);"
        
        const spawnBtn = createVpButton({
            label: "Colocar Objeto Spawnpoint Default",
            icon: "add",
            variant: "accent",
            size: "sm",
        })
        spawnBtn.style.cssText = "width: 100%; background: var(--vp-item-accent); color: var(--vp-ink);"
        
        spawnBtn.onclick = () => {
            if (this.game && this.game.sceneManager && this.game.constructionMenu && this.game.constructionMenu.logicItems) {
                const spawnItemTemplate = this.game.constructionMenu.logicItems.find(i => i.type === 'spawn_point')
                if (spawnItemTemplate) {
                    try {
                        let clonePos;
                        if (this.game.character && this.game.character.getPosition) {
                            clonePos = this.game.character.getPosition().clone()
                            clonePos.y += 0.05 // Adjust above ground slightly
                        } else if (this.game.cameraController && this.game.cameraController.camera) {
                            clonePos = this.game.cameraController.camera.position.clone()
                            clonePos.y = Math.max(0.05, clonePos.y - 1.5) // Approximate feet
                        } else {
                            clonePos = { x: 0, y: 0.05, z: 0 } 
                        }

                        // Temporarily mark the template so the spawned object gets flag
                        const originalLogic = { ...(spawnItemTemplate.logicProperties || {}) }
                        if (!spawnItemTemplate.logicProperties) spawnItemTemplate.logicProperties = {}
                        spawnItemTemplate.logicProperties.isDefault = true

                        spawnItemTemplate.spawnObject(
                            this.game.sceneManager.scene,
                            this.game.sceneManager.world,
                            clonePos,
                            0
                        )

                        // Restore template to not affect other spawn placements
                        spawnItemTemplate.logicProperties = originalLogic

                        this.syncConfig()
                        this.renderServerSettings()
                        alert("Punto de Aparición Personalizado colocado con éxito a tus pies.\n\nCierra este panel (tecla E) y podrás seleccionarlo físicamente en el mapa para moverlo.")
                    } catch(e) {
                        console.error("Error creating spawn:", e)
                        alert("Hubo un error al colocar el Punto de Aparición.")
                    }
                } else {
                    alert("Error: No se encontró la plantilla de Spawn en la librería.")
                }
            }
        }
        
        customContainer.appendChild(spawnBtn)
        row.appendChild(customContainer)
        container.appendChild(row)

        const deleteDefaultSpawnObj = () => {
            if (!this.game || !this.game.sceneManager || !this.logicSystem) return
            const existings = this.logicSystem.scanScene(this.game.sceneManager.scene)
                .filter(o => o.userData.mapObjectType === 'spawn_point' && o.userData.logicProperties && o.userData.logicProperties.isDefault)
            
            existings.forEach(obj => {
                this.game.sceneManager.scene.remove(obj)
                obj.traverse(child => {
                    if (child.geometry) child.geometry.dispose()
                    if (child.material) {
                        if (Array.isArray(child.material)) child.material.forEach(m => m.dispose())
                        else child.material.dispose()
                    }
                })
                if (obj.userData.rigidBody) {
                    this.game.sceneManager.world.removeRigidBody(obj.userData.rigidBody)
                }
            })

            if (existings.length > 0) {
                this.syncConfig()
                this.renderServerSettings() // Update stats summary
            }
        }

        const updateUI = () => {
             customContainer.style.display = (settings.defaultSpawn === "personalizado") ? "flex" : "none"
        }

        modeSelect.onchange = (e) => {
            // Delete if changing AWAY from personalizado
            if (settings.defaultSpawn === "personalizado" && e.target.value !== "personalizado") {
                deleteDefaultSpawnObj()
            }
            settings.defaultSpawn = e.target.value
            this.syncConfig()
            updateUI()
        }

        updateUI() // Init
    }

    renderMaxPlayersConfig(container, settings) {
        const row = document.createElement('div')
        row.className = 'vp-config-row'
        row.style.cssText = "flex-direction: column; align-items: stretch; gap: 10px;"

        const topRow = document.createElement('div')
        topRow.style.cssText = "display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px;"

        const label = document.createElement('label')
        label.className = 'vp-field-label'
        label.textContent = "Límite de Jugadores"
        label.style.flex = "1 1 180px"

        const modeSelect = document.createElement('select')
        modeSelect.className = 'vp-select'
        modeSelect.style.cssText = "flex: 0 1 220px; min-width: 160px;"
        
        const modes = [
            { id: "unlimited", text: "Sin límite" },
            { id: "manual", text: "Manual" },
            { id: "spawnpoints", text: "Según Spawnpoints" }
        ]

        if (!settings.maxPlayersMode) settings.maxPlayersMode = "unlimited"
        if (!settings.maxPlayersManualValue) settings.maxPlayersManualValue = 10

        modes.forEach(m => {
            const opt = document.createElement('option')
            opt.value = m.id
            opt.textContent = m.text
            if (settings.maxPlayersMode === m.id) opt.selected = true
            modeSelect.appendChild(opt)
        })

        topRow.appendChild(label)
        topRow.appendChild(modeSelect)
        row.appendChild(topRow)

        // Options sub-container for manual mode
        const manualContainer = document.createElement('div')
        manualContainer.style.cssText = "display: flex; justify-content: space-between; align-items: center; padding-top: 8px; border-top: 2px dashed color-mix(in srgb, var(--vp-item-accent) 45%, transparent);"
        
        const manualLabel = document.createElement('label')
        manualLabel.className = 'vp-field-hint'
        manualLabel.textContent = "Cantidad Máxima:"
        
        const manualInput = document.createElement('input')
        manualInput.className = 'vp-input'
        manualInput.type = "number"
        manualInput.min = 1
        manualInput.value = settings.maxPlayersManualValue
        manualInput.style.cssText = "width: 90px; padding: 6px 10px; text-align: center;"
        
        manualContainer.appendChild(manualLabel)
        manualContainer.appendChild(manualInput)
        
        row.appendChild(manualContainer)
        container.appendChild(row)

        const updateUI = () => {
            if (settings.maxPlayersMode === "manual") {
                manualContainer.style.display = "flex"
                settings.maxPlayers = settings.maxPlayersManualValue // sync
            } else if (settings.maxPlayersMode === "unlimited") {
                manualContainer.style.display = "none"
                settings.maxPlayers = 0 // represents unlimited
            } else if (settings.maxPlayersMode === "spawnpoints") {
                manualContainer.style.display = "none"
                settings.maxPlayers = "auto_spawns" // token to specify server behavior
            }
        }

        modeSelect.onchange = (e) => {
            settings.maxPlayersMode = e.target.value
            this.syncConfig()
            updateUI()
        }

        manualInput.onchange = (e) => {
            const val = parseInt(e.target.value) || 1
            settings.maxPlayersManualValue = val
            if (settings.maxPlayersMode === "manual") {
                settings.maxPlayers = val
            }
            this.syncConfig()
        }

        updateUI() // Initialize visibility
    }

    createSettingInput(container, settingsObj, key, labelText, type, extraOptions = {}) {
        const row = document.createElement('div')
        row.className = type === 'boolean' ? 'vp-check-row' : 'vp-config-row'
        if (type !== 'boolean') {
            row.style.cssText = "flex-wrap: wrap; gap: 10px;"
        }

        const inputId = `vp-game-setting-${key}`
        const label = document.createElement('label')
        label.className = 'vp-field-label'
        label.htmlFor = inputId
        label.textContent = labelText
        label.style.flex = "1 1 180px"

        let input
        if (type === 'boolean') {
            input = document.createElement('input')
            input.id = inputId
            input.type = "checkbox"
            input.className = 'vp-check'
            input.checked = settingsObj[key]
            input.onchange = (e) => { settingsObj[key] = e.target.checked; this.syncConfig() }
            row.appendChild(input)
            row.appendChild(label)
        } else if (type === 'select') {
            input = document.createElement('select')
            input.id = inputId
            input.className = 'vp-select'
            input.style.cssText = "flex: 0 1 200px; min-width: 140px;"
            extraOptions.forEach(opt => {
                const optEl = document.createElement('option')
                optEl.value = opt
                optEl.textContent = opt.charAt(0).toUpperCase() + opt.slice(1)
                if (settingsObj[key] === opt) optEl.selected = true
                input.appendChild(optEl)
            })
            input.onchange = (e) => { settingsObj[key] = e.target.value; this.syncConfig() }
            row.appendChild(label)
            row.appendChild(input)
        } else {
            input = document.createElement('input')
            input.id = inputId
            input.type = type
            input.className = 'vp-input'
            input.value = settingsObj[key]
            input.style.cssText = type === 'number' ? "width: 120px; padding: 6px 10px; text-align: center;" : "flex: 0 1 240px; min-width: 160px; padding: 7px 10px;"
            if (extraOptions.min !== undefined) input.min = extraOptions.min
            if (extraOptions.max !== undefined) input.max = extraOptions.max
            if (extraOptions.step !== undefined) input.step = extraOptions.step
            
            input.onchange = (e) => {
                if (type === 'number') {
                    settingsObj[key] = parseFloat(e.target.value) || 0
                } else {
                    settingsObj[key] = e.target.value
                }
                this.syncConfig()
            }
            row.appendChild(label)
            row.appendChild(input)
        }

        container.appendChild(row)
        this.serverSettingsControls[key] = input
    }

    renderExperienceModes() {
        if (this.contentModes && this.experienceModeEditor) {
            this.experienceModeEditor.render(this.contentModes);
        }
    }

    renderServerSettings() {
        if (!this.statsPanel) return
        
        let spawnCount = 0
        let interactiveCount = 0
        let totalSpawnCapacity = 0
        
        if (this.game && this.game.sceneManager && this.game.sceneManager.scene) {
            const objs = this.logicSystem.scanScene(this.game.sceneManager.scene)
            objs.forEach(obj => {
                if (obj.userData.mapObjectType === 'spawn_point') {
                    spawnCount++
                    const cap = (obj.userData.logicProperties && obj.userData.logicProperties.capacity) || 1
                    totalSpawnCapacity += cap
                }
                else interactiveCount++
            })
        }

        this.statsPanel.innerHTML = `
            <span class="vp-badge vp-badge--success">Spawns: ${spawnCount} (cap. ${totalSpawnCapacity})</span>
            <span class="vp-badge vp-badge--warning">Objetos inteligentes: ${interactiveCount}</span>
        `
    }

    createSimulationControls(container) {
        const simCtn = document.createElement('div')
        simCtn.className = 'vp-config-simbar'

        const label = document.createElement('span')
        label.textContent = "Simulación:"
        label.style.cssText = "font-size: var(--vp-text-sm); color: var(--vp-muted); margin-right: 4px; font-weight: 700;"
        simCtn.appendChild(label)

        // Helper
        const createCtrlBtn = (iconName, title, color, onClick) => {
            const btn = createVpButton({
                icon: iconName,
                variant: "icon",
                size: "xs",
                title,
                ariaLabel: title,
                onClick,
            })
            btn.style.color = color
            simCtn.appendChild(btn)
            return btn
        }

        this.playBtn = createCtrlBtn("play", "Iniciar Simulación", "var(--vp-success)", () => this.logicSystem.playConfig())
        this.pauseBtn = createCtrlBtn("pause", "Pausar", "var(--vp-warning)", () => this.logicSystem.pauseConfig())
        const stopBtn = createCtrlBtn("stop", "Detener / Reiniciar", "var(--vp-danger)", () => this.logicSystem.stopConfig())

        // Separator
        const sep = document.createElement('div')
        sep.style.cssText = "width: 1px; height: 20px; background: var(--vp-border-strong); margin: 0 4px;"
        simCtn.appendChild(sep)

        createCtrlBtn("prev", "Bloque Anterior", "var(--vp-text)", () => this.logicSystem.stepConfig(-1))
        createCtrlBtn("next", "Bloque Siguiente", "var(--vp-text)", () => this.logicSystem.stepConfig(1))

        // Time Display
        const timeContainer = document.createElement('div')
        timeContainer.style.cssText = "margin-left: auto; display: flex; align-items: center; gap: 5px;"

        timeContainer.appendChild(createVpIcon("clock", { size: 14, color: "var(--vp-accent)" }))

        this.timeDisplay = document.createElement('span')
        this.timeDisplay.className = 'vp-config-time'
        this.timeDisplay.textContent = "00:00"
        timeContainer.appendChild(this.timeDisplay)

        simCtn.appendChild(timeContainer)

        container.appendChild(simCtn)
    }

    updatePlayState(isPlaying, isPaused) {
        if (!this.playBtn || !this.pauseBtn) return

        if (isPlaying && !isPaused) {
            this.playBtn.style.background = "var(--vp-success-bg)"
            this.playBtn.style.borderColor = "var(--vp-success)"
            this.playBtn.dataset.active = "true"
            this.pauseBtn.style.background = ""
            this.pauseBtn.style.borderColor = ""
            this.pauseBtn.dataset.active = "false"
        } else if (isPaused) {
            this.playBtn.style.background = ""
            this.playBtn.style.borderColor = ""
            this.playBtn.dataset.active = "false"
            this.pauseBtn.style.background = "var(--vp-warning-bg)"
            this.pauseBtn.style.borderColor = "var(--vp-warning)"
            this.pauseBtn.dataset.active = "true"
        } else {
            // Stopped
            this.playBtn.style.background = ""
            this.playBtn.style.borderColor = ""
            this.playBtn.dataset.active = "false"
            this.pauseBtn.style.background = ""
            this.pauseBtn.style.borderColor = ""
            this.pauseBtn.dataset.active = "false"
        }
    }

    updateTotalTime(seconds) {
        if (!this.timeDisplay) return
        const m = Math.floor(seconds / 60)
        const s = Math.floor(seconds % 60)
        this.timeDisplay.textContent = `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
    }

    highlightBlock(index) {
        if (!this.sequenceList) return
        const children = Array.from(this.sequenceList.children)
        const shouldScroll = this.lastHighlightedIndex !== index && this.container && this.container.offsetParent !== null
        let activeChild = null

        children.forEach((child, idx) => {
            if (idx === index) {
                child.classList.add('active-logic-block')
                activeChild = child
            } else {
                child.classList.remove('active-logic-block')
            }
        })

        if (shouldScroll && activeChild) {
            const targetTop = activeChild.offsetTop - (this.sequenceList.clientHeight / 2) + (activeChild.clientHeight / 2)
            this.sequenceList.scrollTo({
                top: Math.max(0, targetTop),
                behavior: 'smooth'
            })
        }

        this.lastHighlightedIndex = index
    }

    createAddBtn(container, text, iconName, color, onClick) {
        container.appendChild(createVpButton({
            label: text,
            icon: iconName,
            variant: "tinted",
            accent: color,
            size: "sm",
            onClick,
        }))
    }

    addBlock(type) {
        const block = { type: type }
        // Init Defaults
        const generateUUID = () => (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); });
        block.uuid = generateUUID()
        if (type === 'kill_player') {
            block.message = "Eliminado por trampa";
        } else if (type === 'checkpoint') {
            block.name = "Checkpoint";
        }
        if (type === 'emit_signal') {
            block.signalName = "game_event"
        } else if (type === 'time_wait') {
            block.duration = 5.0
            block.showTimer = false
            block.timerStyle = 'style1'
            block.timerPosition = 'top-center'
            block.signalStart = "inicio"
            block.signalEnd = "final"
            block.intervalSignals = []
        }

        this.logicSystem.gameConfig.sequences.push(block)
        this.syncConfig()
        this.render()
    }

    render() {
        if (this.contentModes && this.contentModes.style.display !== "none") {
            this.renderExperienceModes();
        }
        if (this.contentServerSettings && this.contentServerSettings.style.display !== "none") {
            this.renderServerSettings();
        }
        if (!this.sequenceList) return;
        this.sequenceList.innerHTML = ""
        const seq = this.logicSystem.gameConfig.sequences

        if (seq.length === 0) {
            this.sequenceList.innerHTML = "<div class='vp-empty' style='text-align:center; padding:24px;'>No hay bloques de lógica. Agrega uno arriba.</div>"
            return
        }

        seq.forEach((block, idx) => {
            const item = document.createElement('div')
            item.className = 'game-config-block vp-accent-tinted'
            let blockAccent = "var(--vp-muted)"
            if (block.type === 'start_signal' || block.type === 'emit_signal') blockAccent = "var(--vp-success)"
            if (block.type === 'time_wait') blockAccent = "var(--vp-indigo)"
            if (block.type === 'end_game') blockAccent = "var(--vp-danger)"
            if (block.type === 'kill_player') blockAccent = "var(--vp-magenta)"
            if (block.type === 'checkpoint') blockAccent = "var(--vp-cyan)"
            if (block.type === 'loop_game') blockAccent = "var(--vp-purple)"
            item.style.setProperty('--vp-item-accent', blockAccent)
            item.style.cssText += `
                padding: 10px 12px; border-radius: var(--vp-radius-md);
                display: flex; align-items: center; gap: 12px; position: relative;
                border-left: 6px solid var(--vp-item-accent);
            `

            // Index
            const idxSpan = document.createElement('span')
            idxSpan.className = 'vp-badge vp-badge--sm vp-badge--accent'
            idxSpan.textContent = `#${idx + 1}`
            item.appendChild(idxSpan)

            // Content based on Type
            const content = document.createElement('div')
            content.style.flex = "1"
            content.style.display = "flex"
            content.style.alignItems = "center"
            content.style.gap = "10px"

            // Unified Signal Handler
            if (block.type === 'start_signal' || block.type === 'emit_signal') {
                content.innerHTML = `<strong>Señal:</strong> `
                const input = this.createTextInput(block.signalName, (val) => block.signalName = val)
                content.appendChild(input)

            } else if (block.type === 'time_wait') {
                content.style.flexDirection = "column"
                content.style.alignItems = "flex-start"

                // --- Row 1: Time Inputs ---
                const timeRow = document.createElement('div')
                timeRow.style.display = "flex"
                timeRow.style.alignItems = "center"
                timeRow.style.gap = "5px"
                timeRow.innerHTML = `<strong>Duración:</strong> `

                // Duration Decomposition
                const totalSeconds = block.duration || 0
                const h = Math.floor(totalSeconds / 3600)
                const m = Math.floor((totalSeconds % 3600) / 60)
                const s = Math.floor(totalSeconds % 60)

                const updateDuration = (newH, newM, newS) => {
                    block.duration = (newH * 3600) + (newM * 60) + newS
                }

                // Helper for Labeled Input
                const createLabeledInput = (val, cb, label) => {
                    const wrapper = document.createElement('div')
                    wrapper.style.display = "flex"
                    wrapper.style.flexDirection = "column"
                    wrapper.style.alignItems = "center"

                    const input = this.createNumberInput(val, cb, "", 40)

                    const lbl = document.createElement('span')
                    lbl.textContent = label
                    lbl.style.fontSize = "10px"
                    lbl.style.fontWeight = "700"
                    lbl.style.color = "var(--vp-muted)"

                    wrapper.appendChild(input)
                    wrapper.appendChild(lbl)
                    return wrapper
                }

                // H Input
                timeRow.appendChild(createLabeledInput(h, (val) => updateDuration(val, m, s), "Hora"))
                timeRow.appendChild(document.createTextNode(':'))

                // M Input
                timeRow.appendChild(createLabeledInput(m, (val) => updateDuration(h, val, s), "Minuto"))
                timeRow.appendChild(document.createTextNode(':'))

                // S Input
                timeRow.appendChild(createLabeledInput(s, (val) => updateDuration(h, m, val), "Segundo"))

                content.appendChild(timeRow)

                // --- Signal Config Button ---
                const signalBtn = createVpButton({
                    label: "Editar Señales",
                    icon: "bolt",
                    variant: "secondary",
                    size: "xs",
                    onClick: () => this.openSignalConfig(block),
                })
                signalBtn.style.cssText = "margin-top: 6px; width: 100%;"

                content.appendChild(signalBtn)

                // --- Row 2: HUD Options ---
                const optionsRow = document.createElement('div')
                optionsRow.style.cssText = "display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 6px;"

                // Checkbox
                const chkLabel = document.createElement('label')
                chkLabel.className = 'vp-check-row'
                chkLabel.style.cssText = "padding: 5px 10px; font-size: var(--vp-text-sm);"

                const chk = document.createElement('input')
                chk.type = "checkbox"
                chk.className = 'vp-check'
                chk.style.cssText = "width: 18px; height: 18px;"
                chk.checked = block.showTimer || false
                chk.onchange = (e) => {
                    block.showTimer = e.target.checked
                    this.syncConfig()
                    this.render() // Re-render to show/hide style select potentially
                }
                chkLabel.appendChild(chk)
                chkLabel.appendChild(document.createTextNode("Mostrar en Juego"))
                optionsRow.appendChild(chkLabel)

                // Style Select (Only if checked)
                if (block.showTimer) {
                    const selLabel = document.createElement('label')
                    selLabel.style.cssText = "display: flex; align-items: center; gap: 6px; font-size: var(--vp-text-sm); font-weight: 700; color: var(--vp-text);"

                    selLabel.appendChild(document.createTextNode("Estilo:"))

                    const sel = document.createElement('select')
                    sel.className = 'vp-select'
                    sel.style.cssText = "width: auto; min-width: 138px; padding: 4px 32px 4px 10px; font-size: var(--vp-text-sm);"

                    const styles = [
                        { id: 'style1', name: 'Digital Neon' },
                        { id: 'style2', name: 'Minimalista' },
                        { id: 'style3', name: 'Caja Deportiva' }
                    ]

                    styles.forEach(st => {
                        const opt = document.createElement('option')
                        opt.value = st.id
                        opt.textContent = st.name
                        if (block.timerStyle === st.id) opt.selected = true
                        sel.appendChild(opt)
                    })

                    sel.onchange = (e) => { block.timerStyle = e.target.value; this.syncConfig(); }
                    selLabel.appendChild(sel)
                    optionsRow.appendChild(selLabel)

                    // Position Button
                    const posBtn = createVpButton({
                        label: `Posición: ${this.getReadablePosition(block.timerPosition)}`,
                        icon: "mapPin",
                        variant: "ghost",
                        size: "xs",
                        onClick: () => {
                            this.positionSelector.open(block.timerPosition, (newPos) => {
                                block.timerPosition = newPos
                                this.syncConfig()
                                this.render()
                            })
                        },
                    })
                    optionsRow.appendChild(posBtn)
                }

                content.appendChild(optionsRow)

            } else if (block.type === 'kill_player') {
                content.innerHTML = "<strong>Eliminar Jugador (Trampa/Lógica):</strong> ";
                const input = this.createTextInput(block.message || "Eliminado por trampa", (val) => { block.message = val; this.syncConfig(); });
                content.appendChild(input);
            } else if (block.type === 'checkpoint') {
                content.innerHTML = "<strong>Guardar Checkpoint en Posición Actual</strong>";
            } else if (block.type === 'end_game') {
                content.innerHTML = `<strong>Fin de Partida</strong>`
            } else if (block.type === 'loop_game') {
                content.innerHTML = `<strong>Reiniciar Secuencia (Loop)</strong>`
            }

            item.appendChild(content)

            // Actions (Move/Delete)
            const actions = document.createElement('div')
            actions.style.display = "flex"
            actions.style.gap = "5px"

            // Up
            if (idx > 0) {
                const upBtn = document.createElement('button')
                upBtn.textContent = "▲"
                upBtn.onclick = () => {
                    [seq[idx], seq[idx - 1]] = [seq[idx - 1], seq[idx]]
                    this.syncConfig()
                    this.render()
                }
                this.styleActionBtn(upBtn)
                actions.appendChild(upBtn)
            }

            // Down
            if (idx < seq.length - 1) {
                const downBtn = document.createElement('button')
                downBtn.textContent = "▼"
                downBtn.onclick = () => {
                    [seq[idx], seq[idx + 1]] = [seq[idx + 1], seq[idx]]
                    this.syncConfig()
                    this.render()
                }
                this.styleActionBtn(downBtn)
                actions.appendChild(downBtn)
            }

            // Delete
            const delBtn = document.createElement('button')
            delBtn.textContent = "✕"
            delBtn.onclick = () => {
                seq.splice(idx, 1)
                this.syncConfig()
                this.render()
            }
            this.styleActionBtn(delBtn, true)
            actions.appendChild(delBtn)

            item.appendChild(actions)
            this.sequenceList.appendChild(item)
        })
    }

    styleActionBtn(btn, isDelete = false) {
        btn.type = 'button'
        btn.className = isDelete ? 'vp-btn vp-btn--danger vp-btn--xs' : 'vp-btn vp-btn--ghost vp-btn--xs'
        btn.style.padding = "0 8px"
    }

    createTextInput(val, onChange) {
        const input = document.createElement('input')
        input.type = 'text'
        input.className = 'vp-input'
        input.value = val
        input.style.cssText = "padding: 4px 8px; width: 130px; font-size: var(--vp-text-md);"
        input.onchange = (e) => { onChange(e.target.value); this.syncConfig(); }
        return input
    }

    createNumberInput(val, onChange, placeholder, width = 64) {
        const input = document.createElement('input')
        input.type = 'number'
        input.className = 'vp-input'
        input.value = val
        input.min = 0
        input.placeholder = placeholder
        input.style.cssText = `padding: 4px 6px; width: ${width}px; text-align: center; font-size: var(--vp-text-md);`
        input.onchange = (e) => { onChange(parseFloat(e.target.value) || 0); this.syncConfig(); }
        return input
    }

    createTimeInputGroup(initialTime, onChange) {
        const container = document.createElement('div')
        container.style.cssText = "display: flex; align-items: center; gap: 2px;"

        // Decompose Time
        let h = Math.floor(initialTime / 3600)
        let m = Math.floor((initialTime % 3600) / 60)
        let s = Math.floor(initialTime % 60)

        const updateTime = () => {
            const total = (h * 3600) + (m * 60) + s
            onChange(total)
        }

        const createInput = (val, setVal, placeholder) => {
            const inp = document.createElement('input')
            inp.className = 'vp-input'
            inp.type = 'number'
            inp.value = val
            inp.min = 0
            inp.placeholder = placeholder
            inp.style.cssText = "width: 48px; text-align: center; padding: 4px; font-size: var(--vp-text-sm);"
            inp.onchange = (e) => {
                setVal(parseFloat(e.target.value) || 0)
                updateTime()
                this.syncConfig()
            }
            return inp
        }

        container.appendChild(createInput(h, (v) => h = v, "H"))
        container.appendChild(document.createTextNode(":"))
        container.appendChild(createInput(m, (v) => m = v, "M"))
        container.appendChild(document.createTextNode(":"))
        container.appendChild(createInput(s, (v) => s = v, "S"))

        return container
    }

    openSignalConfig(block, onSelectCallback = null) {
        const isSelectionMode = !!onSelectCallback
        // UI Overlay
        const overlay = document.createElement('div')
        overlay.className = 'vp-overlay'
        overlay.style.zIndex = '6000'

        const panel = document.createElement('div')
        panel.className = 'vp-modal'
        panel.style.cssText = "width: min(700px, 100%); max-height: 82vh; padding: 20px; gap: 14px;"
        overlay.appendChild(panel)

        // Header & Info
        const header = document.createElement('div')
        header.className = 'vp-config-header'

        const title = document.createElement('h3')
        title.className = 'vp-config-title'
        title.textContent = isSelectionMode ? "Bloque de secuencias de la partida" : "Editor de Señales Cronológico"

        // Duration Info
        const totalSeconds = block.duration || 0
        const h = Math.floor(totalSeconds / 3600)
        const m = Math.floor((totalSeconds % 3600) / 60)
        const s = Math.floor(totalSeconds % 60)
        const durationInfo = document.createElement('div')
        durationInfo.innerHTML = `<span style="color:var(--vp-muted); font-size:var(--vp-text-sm);">Duración:</span> <span class="vp-badge vp-badge--sm vp-badge--accent" style="font-family:var(--vp-font-mono);">${h}h ${m}m ${s}s</span>`

        header.appendChild(title)
        header.appendChild(durationInfo)
        panel.appendChild(header)


        // --- Signal Timeline Container ---
        const timeline = document.createElement('div')
        timeline.className = "vp-config-pane game-config-scroll"
        timeline.style.cssText += "gap: 10px;"

        // Helper: Signal Action Button (Select or Edit)
        const createActionBtn = (signalName) => {
            if (!isSelectionMode) return null
            const btn = createVpButton({
                icon: "check",
                variant: "accent",
                size: "xs",
                title: "Seleccionar esta señal",
                onClick: () => {
                    onSelectCallback(signalName)
                    document.body.removeChild(overlay)
                },
            })
            btn.style.background = "var(--vp-success)"
            return btn
        }

        // 1. Start Signal (Fixed Top)
        const rowStart = document.createElement('div')
        rowStart.className = 'vp-accent-tinted'
        rowStart.style.setProperty('--vp-item-accent', 'var(--vp-success)')
        rowStart.style.cssText += "padding: 10px 12px; border-radius: var(--vp-radius); border-left: 6px solid var(--vp-success); display: flex; align-items: center; gap: 10px;"

        rowStart.innerHTML = `<span class="vp-badge vp-badge--sm vp-badge--success">T: 0s</span>`
        const lblStart = document.createElement('span')
        lblStart.textContent = "INICIO DEL BLOQUE"
        lblStart.style.cssText = "flex:1; color: var(--vp-muted); font-size: var(--vp-text-sm); font-weight: 700;"

        const inputStart = this.createTextInput(block.signalStart || "", (val) => block.signalStart = val)
        inputStart.placeholder = "Nombre señal inicio..."
        inputStart.style.width = "200px"

        rowStart.appendChild(lblStart)
        rowStart.appendChild(inputStart)

        if (isSelectionMode) {
            const sigName = block.signalStart || "inicio"
            rowStart.appendChild(createActionBtn(sigName))
        }

        timeline.appendChild(rowStart)

        // 2. Intervals Section (Dynamic)
        const renderIntervals = () => {
            // Sort intervals by time
            if (!block.intervalSignals) block.intervalSignals = []
            block.intervalSignals.sort((a, b) => a.time - b.time)

            // Remove old interval rows (keep start/end fixed, complicated loop, better to rebuild timeline middle)
            // Strategy: Clear timeline content EXCEPT start/end is tricky? 
            // Better Strategy: Re-render the whole inner timeline content.

            // Re-render helper
            timeline.innerHTML = ""
            timeline.appendChild(rowStart) // Re-attach Start

            block.intervalSignals.forEach((intSig, idx) => {
                const row = document.createElement('div')

                // Validation
                const isOutOfRange = intSig.time > (block.duration || 0)
                const accentVar = isOutOfRange ? "var(--vp-warning)" : "var(--vp-indigo)"

                row.className = 'vp-accent-tinted'
                row.style.setProperty('--vp-item-accent', accentVar)
                row.style.cssText += `padding: 8px 10px; border-radius: var(--vp-radius); border-left: 6px solid ${accentVar}; display: flex; flex-wrap: wrap; align-items: center; gap: 10px;`

                // Time Group
                const timeGroup = this.createTimeInputGroup(intSig.time, (newTime) => {
                    if (isSelectionMode) return; // No edit
                    intSig.time = newTime
                    renderIntervals()
                })
                // Disable inputs manually if selection mode
                if (isSelectionMode) {
                    Array.from(timeGroup.querySelectorAll('input')).forEach(i => i.disabled = true)
                }

                // Mode Selector
                const modeSel = document.createElement('select')
                modeSel.className = 'vp-select'
                modeSel.style.cssText = `font-size: var(--vp-text-sm); width: 175px; padding: 5px 32px 5px 10px; color: ${isOutOfRange ? 'var(--vp-warning)' : 'var(--vp-text)'};`
                const modes = ["Activar al transcurrir", "Activar en el momento"]
                modes.forEach(m => {
                    const opt = document.createElement('option')
                    opt.value = m
                    opt.textContent = m
                    if (intSig.mode === m) opt.selected = true
                    modeSel.appendChild(opt)
                })
                modeSel.onchange = (e) => { intSig.mode = e.target.value; this.syncConfig(); }
                if (isSelectionMode) modeSel.disabled = true;

                // Signal Name
                const sIn = this.createTextInput(intSig.signal, (v) => intSig.signal = v)
                sIn.placeholder = "Nombre señal..."
                sIn.style.flex = "1"
                if (isOutOfRange) sIn.style.color = "var(--vp-warning)"
                if (isSelectionMode) sIn.disabled = true;

                // Delete
                const del = createVpButton({
                    icon: "delete",
                    variant: "danger",
                    size: "xs",
                    title: "Eliminar señal",
                    onClick: () => {
                        block.intervalSignals.splice(idx, 1)
                        this.syncConfig()
                        renderIntervals()
                    },
                })
                if (isSelectionMode) del.style.display = "none"

                // Range Warning Icon
                if (isOutOfRange) {
                    const warn = createVpIcon("warning", { size: 16, color: "var(--vp-warning)", title: "Fuera del rango de duración" })
                    row.appendChild(warn)
                }

                row.appendChild(timeGroup)
                row.appendChild(modeSel)
                row.appendChild(sIn)
                if (!isSelectionMode) row.appendChild(del)

                if (isSelectionMode && intSig.signal) {
                    row.appendChild(createActionBtn(intSig.signal))
                }

                timeline.appendChild(row)
            })

            if (!isSelectionMode) {
                timeline.appendChild(createAddButtonRow())
            }
            timeline.appendChild(rowEnd) // Re-attach End
        }

        // Add Button Row
        const createAddButtonRow = () => {
            const row = document.createElement('div')
            row.style.padding = "4px 0"
            const btn = createVpButton({
                label: "Agregar Señal Intermedia",
                icon: "add",
                variant: "secondary",
                size: "sm",
                onClick: () => {
                    block.intervalSignals.push({ time: Math.floor((block.duration || 0) / 2), signal: "signal_event", mode: "Activar al transcurrir" })
                    this.syncConfig()
                    renderIntervals()
                },
            })
            btn.style.width = "100%"
            row.appendChild(btn)
            return row
        }

        // 3. End Signal (Fixed Bottom)
        const rowEnd = document.createElement('div')
        rowEnd.className = 'vp-accent-tinted'
        rowEnd.style.setProperty('--vp-item-accent', 'var(--vp-danger)')
        rowEnd.style.cssText += "padding: 10px 12px; border-radius: var(--vp-radius); border-left: 6px solid var(--vp-danger); display: flex; align-items: center; gap: 10px;"

        rowEnd.innerHTML = `<span class="vp-badge vp-badge--sm vp-badge--danger">T: FIN</span>`
        const lblEnd = document.createElement('span')
        lblEnd.textContent = "FINAL DEL BLOQUE"
        lblEnd.style.cssText = "flex:1; color: var(--vp-muted); font-size: var(--vp-text-sm); font-weight: 700;"

        const inputEnd = this.createTextInput(block.signalEnd || "", (val) => block.signalEnd = val)
        inputEnd.placeholder = "Nombre señal final..."
        inputEnd.style.width = "200px"
        if (isSelectionMode) inputEnd.disabled = true;

        rowEnd.appendChild(lblEnd)
        rowEnd.appendChild(inputEnd)

        if (isSelectionMode) {
            const sigName = block.signalEnd || "final"
            rowEnd.appendChild(createActionBtn(sigName))
        }

        // Initial Render
        renderIntervals()
        panel.appendChild(timeline)

        // Footer
        const footer = document.createElement('div')
        footer.style.cssText = "display: flex; justify-content: flex-end;"
        const closeBtn = createVpButton({
            label: isSelectionMode ? "Cancelar / Cerrar" : "Guardar y Cerrar",
            icon: isSelectionMode ? "close" : "check",
            variant: "primary",
            onClick: () => {
                document.body.removeChild(overlay)
                if (!isSelectionMode) this.render()
            },
        })
        footer.appendChild(closeBtn)
        panel.appendChild(footer)

        document.body.appendChild(overlay)
    }
}
