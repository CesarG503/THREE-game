// @ts-nocheck

import { profileFlow, saveProfileFlow } from "../platform/profileFlow"
import { profileLabel } from "../platform/matchProfiles"
import { ServerSettings } from "./ServerSettings"
import { MatchFlowEditor } from "./MatchFlowEditor"
import { formatTimeOfDayHHMM } from "../platform/timelineDefaults"
import { intervalOffset } from "../platform/dayCycle"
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
                    globalGravity: 50
                }
            }
        } else if (!this.logicSystem.gameConfig.serverSettings) {
             this.logicSystem.gameConfig.serverSettings = {
                matchName: "Mi Partida",
                maxPlayers: 10,
                lobbyMode: false,
                allowLateJoin: true,
                defaultSpawn: "auto",
                globalGravity: 50
             }
        }

        const normalizedModes = normalizeExperienceModesConfig(this.logicSystem.gameConfig);
        this.logicSystem.gameConfig.experienceModes = normalizedModes.modes;
        this.logicSystem.gameConfig.activeExperienceModeId = normalizedModes.activeModeId;
        this.experienceModeEditor = new ExperienceModeEditor(this.game, this);
    }

    get editingProfile() {
        const config=this.logicSystem.gameConfig
        if(!this.profileId || this.game.roomMaps?.stage!=="game" || this.game.gameMode!=="editor") return
        return config.serverSettings?.matchProfiles?.find(p=>p.id===this.profileId)
    }

    // Keep a stable source for selection, drag and undo. Remote edits and
    // switching profiles replace the underlying arrays and invalidate it.
    get variantFlow() {
        const profile=this.editingProfile
        if(!profile) return
        const parent=this.logicSystem.gameConfig.sequences
        const seats=JSON.stringify(profile.slots?.map(s=>[s.capacity,s.team]))
        const cached=this.flowCache
        if(cached?.profile!==profile || cached.parent!==parent || cached.local!==profile.sequences || cached.edits!==profile.flowEdits || cached.seats!==seats) {
            this.flowCache={profile,parent,seats,local:profile.sequences,edits:profile.flowEdits,flow:profileFlow(parent,profile)}
        }
        return this.flowCache.flow
    }

    get sequenceConfig() {
        const profile=this.editingProfile
        return profile ? {...profile,sequences:this.variantFlow.blocks} : this.logicSystem.gameConfig
    }

    saveSequences(blocks) {
        const config=this.logicSystem.gameConfig
        const profile=this.editingProfile
        if(profile) saveProfileFlow(config.sequences ?? [],profile,blocks)
        else {
            // Separate old snapshots while their original parent still exists.
            if(this.game.roomMaps?.stage==="game") for(const p of config.serverSettings?.matchProfiles ?? []) {
                if(!p.flowEdits && !p.preset && p.sequences?.length)
                    saveProfileFlow(config.sequences ?? [],p,profileFlow(config.sequences,p).blocks)
            }
            config.sequences=structuredClone(blocks)
        }
        return this.sequenceConfig.sequences
    }

    editProfile(id, fromGroup=this.fromSpawnGroup) {
        if(this.game.roomDay?.linked) return
        this.fromSpawnGroup=fromGroup
        this.game.roomMaps.edit("game")
        this.profileId=id
        this.tabSeq.click()
        this.render()
        this.flowEditor.fit()
    }

    refreshProfiles(){
        if(!this.profileBar) return
        const lobby=this.game.roomMaps?.stage==="lobby"
        const list=this.logicSystem.gameConfig.serverSettings?.matchProfiles??[]
        if(lobby || !list.some(p=>p.id===this.profileId)) this.profileId=""
        this.backToLobby.textContent=this.fromSpawnGroup?"Volver al grupo":"Volver al lobby"
        this.profileBar.hidden=lobby || !list.length
        this.profileChoice.replaceChildren(new Option("Mapa principal",""))
        for(const p of list)this.profileChoice.add(new Option(profileLabel(this.logicSystem.gameConfig.serverSettings,p),p.id))
        this.profileChoice.value=this.profileId
        this.clearBtn.textContent=this.editingProfile?"Limpiar variante":"Limpiar Todo"
        this.profileChoice.disabled=this.backToLobby.disabled=!!this.logicSystem.configRuntime.hasStarted
    }

    syncConfig() {
        if (this.game && this.game.networkManager && typeof this.game.networkManager.sendGameConfigUpdate === 'function') {
            this.game.networkManager.sendGameConfigUpdate(this.logicSystem.gameConfig)
        }
    }

    createUI(parentContainer) {
        this.container = document.createElement('div')
        this.container.style.cssText = `
            width: 100%; height: 100%;
            display: flex; flex-direction: column; gap: 10px;
            position: relative;
        `

        // Inject Styles for Scrollbar
        const style = document.createElement('style')
        style.innerHTML = `
            .game-config-scroll::-webkit-scrollbar { width: 8px; }
            .game-config-scroll::-webkit-scrollbar-track { background: #111; border-radius: 4px; }
            .game-config-scroll::-webkit-scrollbar-thumb { background: #444; border-radius: 4px; }
            .game-config-scroll::-webkit-scrollbar-thumb:hover { background: #666; }
            .active-logic-block { 
                border: 2px solid #00FFFF !important; 
                box-shadow: 0 0 10px rgba(0, 255, 255, 0.5);
                transition: all 0.2s;
            }
        `
        this.container.appendChild(style)

        // Header
        const header = document.createElement('div')
        header.style.cssText = "display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #444; padding-bottom: 10px;"

        const title = document.createElement('h3')
        this.title=title
        title.textContent = "Configuración de Partida"
        title.style.margin = "0"
        header.appendChild(title)

        // Clear Button
        const clearBtn = this.clearBtn = document.createElement('button')
        clearBtn.textContent = "Limpiar Todo"
        clearBtn.style.cssText = "background: #622; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer;"
        clearBtn.onclick = () => {
            const profile=this.editingProfile
            const prompt=profile ? "¿Quitar los bloques propios, los cambios locales y el ciclo de "+profile.name+"? Se conservará la secuencia del mapa principal." :
                "¿Borrar las secuencias y el ciclo de la partida actual?"
            if (confirm(prompt)) {
                if (this.logicSystem.configRuntime.hasStarted) this.logicSystem.stopConfig()
                if(profile) {
                    profile.sequences=[]
                    profile.flowEdits={patches:[]}
                } else this.saveSequences([])
                delete (profile ?? this.logicSystem.gameConfig).environmentCycle
                this.syncConfig()
                this.render()
            }
        }
        header.appendChild(clearBtn)
        this.container.appendChild(header)

        // Tabs
        const tabContainer = document.createElement('div')
        tabContainer.style.cssText = "display: flex; gap: 20px; border-bottom: 2px solid #444; margin-bottom: 10px; padding-bottom: 5px; margin-top: 5px;"
        
        const tabSeq = this.tabSeq = document.createElement('button')
        tabSeq.textContent = "Secuencias Lógicas"
        tabSeq.style.cssText = "background: none; border: none; color: white; font-weight: bold; font-size: 16px; cursor: pointer; border-bottom: 2px solid white; padding: 5px;"
        
        const tabServer = this.tabServer = document.createElement('button')
        tabServer.textContent = "Ajustes de Servidor"
        tabServer.style.cssText = "background: none; border: none; color: #888; font-size: 16px; cursor: pointer; padding: 5px;"

        const tabModes = document.createElement('button')
        tabModes.textContent = "Modos y Muerte"
        tabModes.style.cssText = "background: none; border: none; color: #888; font-size: 16px; cursor: pointer; padding: 5px;"
        
        tabContainer.appendChild(tabSeq)
        tabContainer.appendChild(tabServer)
        tabContainer.appendChild(tabModes)

        // Emote studio: full-screen editor for this map's emotes and dances (loaded on first use).
        const tabEmotes = document.createElement('button')
        tabEmotes.textContent = "Emotes ✨"
        tabEmotes.title = "Crea bailes y emotes para este mapa"
        tabEmotes.style.cssText = "background: none; border: none; color: #888; font-size: 16px; cursor: pointer; padding: 5px;"
        tabEmotes.onclick = () => {
            import('./emotes/EmoteStudio')
                .then(({ openEmoteStudio }) => openEmoteStudio(this.game))
                .catch((err) => console.error('[EmoteStudio] Error al abrir el estudio de emotes:', err))
        }
        tabContainer.appendChild(tabEmotes)
        this.container.appendChild(tabContainer)

        // Content Containers
        this.contentSequences = document.createElement('div')
        this.contentSequences.className = "match-config"
        this.contentSequences.style.cssText = "display: flex; flex-direction: column; gap: 10px; flex: 1; min-height: 0;"

        this.contentServerSettings = document.createElement('div')
        this.contentServerSettings.style.cssText = "display: none; flex-direction: column; gap: 15px; flex: 1; overflow-y: auto; padding: 10px; background: #1a1a1a; border-radius: 8px; border: 1px solid #333;"

        this.contentModes = document.createElement('div')
        this.contentModes.style.cssText = "display: none; flex-direction: column; gap: 10px; flex: 1; min-height: 0; overflow-y: auto;"
        
        this.container.appendChild(this.contentSequences)
        this.container.appendChild(this.contentServerSettings)
        this.container.appendChild(this.contentModes)

        // Tab Switching Logic
        tabSeq.onclick = () => {
            tabSeq.style.color = "white"; tabSeq.style.fontWeight = "bold"; tabSeq.style.borderBottom = "2px solid white";
            tabServer.style.color = "#888"; tabServer.style.fontWeight = "normal"; tabServer.style.borderBottom = "none";
            tabModes.style.color = "#888"; tabModes.style.fontWeight = "normal"; tabModes.style.borderBottom = "none";
            this.contentSequences.style.display = "flex";
            this.contentServerSettings.style.display = "none";
            this.contentModes.style.display = "none";
        }
        tabServer.onclick = () => {
            tabServer.style.color = "white"; tabServer.style.fontWeight = "bold"; tabServer.style.borderBottom = "2px solid white";
            tabSeq.style.color = "#888"; tabSeq.style.fontWeight = "normal"; tabSeq.style.borderBottom = "none";
            tabModes.style.color = "#888"; tabModes.style.fontWeight = "normal"; tabModes.style.borderBottom = "none";
            this.contentSequences.style.display = "none";
            this.contentServerSettings.style.display = "flex";
            this.contentModes.style.display = "none";
            this.renderServerSettings();
        }
        tabModes.onclick = () => {
            tabModes.style.color = "white"; tabModes.style.fontWeight = "bold"; tabModes.style.borderBottom = "2px solid white";
            tabSeq.style.color = "#888"; tabSeq.style.fontWeight = "normal"; tabSeq.style.borderBottom = "none";
            tabServer.style.color = "#888"; tabServer.style.fontWeight = "normal"; tabServer.style.borderBottom = "none";
            this.contentSequences.style.display = "none";
            this.contentServerSettings.style.display = "none";
            this.contentModes.style.display = "flex";
            this.renderExperienceModes();
        }

        const bar=this.profileBar=document.createElement("div")
        bar.className="rs-flow-profile"
        const choice=this.profileChoice=document.createElement("select")
        choice.setAttribute("aria-label","Secuencias de la configuración")
        choice.onchange=()=>this.editProfile(choice.value)
        const back=this.backToLobby=document.createElement("button")
        back.textContent="Volver al lobby"
        back.onclick=()=>{
            const group=this.fromSpawnGroup
            this.fromSpawnGroup=false
            if(!group)this.game.roomMaps.edit("lobby")
            tabServer.click()
            if(group)return
            this.contentServerSettings.querySelector("details[open]")?.scrollIntoView({block:"nearest"})
        }
        bar.append("Secuencias de",choice,back)
        this.contentSequences.append(bar)
        const controls = document.createElement("div")
        controls.className = "match-controls"
        this.contentSequences.append(controls)
        this.createSimulationControls(controls)
        this.flowEditor = new MatchFlowEditor(this)
        this.contentSequences.append(this.flowEditor.element)
        parentContainer.appendChild(this.container)
        this.render()
        
        this.serverPanel = new ServerSettings(this)
    }

    renderExperienceModes() {
        if (this.contentModes && this.experienceModeEditor) {
            this.experienceModeEditor.render(this.contentModes);
        }
    }

    renderServerSettings() {
        this.serverPanel?.render()
    }

    createSimulationControls(container) {
        const simCtn = document.createElement('div')
        simCtn.style.cssText = "display: flex; gap: 5px; background: #222; padding: 8px; border-radius: 6px; align-items: center; border: 1px solid #444;"

        const label = document.createElement('span')
        label.textContent = "Simulación:"
        label.style.cssText = "font-size: 11px; color: #aaa; margin-right: 5px;"
        simCtn.appendChild(label)

        // Helper
        const createCtrlBtn = (icon, title, color, onClick) => {
            const btn = document.createElement('button')
            btn.innerHTML = icon
            btn.title = title
            btn.style.cssText = `
                background: #333; color: ${color}; border: 1px solid #555; 
                width: 30px; height: 30px; border-radius: 4px; cursor: pointer;
                display: flex; align-items: center; justify-content: center; font-size: 14px;
            `
            btn.onclick = onClick
            btn.onmouseenter = () => { if (btn.dataset.active !== "true") btn.style.background = "#444" }
            btn.onmouseleave = () => { if (btn.dataset.active !== "true") btn.style.background = "#333" }
            simCtn.appendChild(btn)
            return btn
        }

        this.playBtn = createCtrlBtn("▶", "Iniciar Simulación", "#0f0", () => this.logicSystem.playConfig())
        this.pauseBtn = createCtrlBtn("⏸", "Pausar", "#fa0", () => this.logicSystem.pauseConfig())
        const stopBtn = createCtrlBtn("⏹", "Detener / Reiniciar", "#f44", () => this.logicSystem.stopConfig())

        // Separator
        const sep = document.createElement('div')
        sep.style.cssText = "width: 1px; height: 20px; background: #555; margin: 0 5px;"
        simCtn.appendChild(sep)

        createCtrlBtn("⏮", "Ver paso anterior del recorrido", "#fff", () => this.flowEditor?.browse(-1))
        createCtrlBtn("⏭", "Ver paso siguiente del recorrido", "#fff", () => this.flowEditor?.browse(1))

        // Time Display
        const timeContainer = document.createElement('div')
        timeContainer.style.cssText = "margin-left: auto; display: flex; align-items: center; gap: 5px;"

        const timeIcon = document.createElement('span')
        timeIcon.textContent = "⏱"
        timeIcon.style.fontSize = "12px"
        timeContainer.appendChild(timeIcon)

        this.timeDisplay = document.createElement('span')
        this.timeDisplay.textContent = "00:00"
        this.timeDisplay.style.cssText = "font-family: monospace; font-size: 14px; color: #0ff;"
        timeContainer.appendChild(this.timeDisplay)

        simCtn.appendChild(timeContainer)

        container.appendChild(simCtn)
        const link = document.createElement("div")
        link.className = "day-link"
        const check = this.cycleCheck = document.createElement("input")
        check.type = "checkbox"
        const cycleLabel = document.createElement("label")
        cycleLabel.append(check, "Sincronizar ciclo del entorno")
        const hour = this.cycleHour = document.createElement("input")
        hour.type = "time"
        hour.required = true
        const hourLabel = document.createElement("label")
        hourLabel.append("Hora inicial", hour)
        const live = this.cycleLive = document.createElement("output")
        link.append(cycleLabel, hourLabel, live)
        container.append(link)
        check.onchange = hour.onchange = () => {
            const [h, m] = (hour.value || "00:00").split(":").map(Number)
            const target=this.editingProfile ?? this.logicSystem.gameConfig
            target.environmentCycle = { enabled: check.checked, startHour: h + m / 60 }
            this.refreshCycleLink()
            if (!this.sequenceConfig.sequences.length) this.render()
            this.syncConfig()
        }
    }

    refreshCycleLink() {
        if (!this.cycleCheck) return
        const link = this.sequenceConfig.environmentCycle
        const running = this.logicSystem.configRuntime.hasStarted
        this.cycleCheck.checked = !!link?.enabled
        this.cycleCheck.disabled = running
        this.cycleHour.disabled = running || !link?.enabled
        this.cycleHour.value = formatTimeOfDayHHMM(link?.startHour ?? 0)
        this.updateCycleClock()
    }

    updateCycleClock() {
        if (!this.cycleLive) return
        const env = this.game.environmentConfig
        const cycle = this.game.dayCycle
        const profile = env?.dayNightProfiles?.find(p => p.id === env.activeTimelineProfileId)
        const status = cycle?.linked ? `Día ${cycle.day + 1} · ${profile?.name} · ${formatTimeOfDayHHMM(env.timeOfDay)}` : ""
        if (this.cycleLive.textContent !== status) this.cycleLive.textContent = status
    }

    updatePlayState(isPlaying, isPaused) {
        this.refreshProfiles()
        this.refreshCycleLink()
        this.flowEditor?.render()
        if (!this.playBtn || !this.pauseBtn) return

        if (isPlaying && !isPaused) {
            this.playBtn.style.background = "#050" // Active Green
            this.playBtn.dataset.active = "true"
            this.pauseBtn.style.background = "#333"
            this.pauseBtn.dataset.active = "false"
        } else if (isPaused) {
            this.playBtn.style.background = "#333"
            this.playBtn.dataset.active = "false"
            this.pauseBtn.style.background = "#530" // Active Orange
            this.pauseBtn.dataset.active = "true"
        } else {
            // Stopped
            this.playBtn.style.background = "#333"
            this.playBtn.dataset.active = "false"
            this.pauseBtn.style.background = "#333"
            this.pauseBtn.dataset.active = "false"
        }
    }

    updateTotalTime(seconds) {
        this.updateCycleClock()
        if (!this.timeDisplay) return
        const m = Math.floor(seconds / 60)
        const s = Math.floor(seconds % 60)
        this.timeDisplay.textContent = `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
    }

    highlightBlock() {
        this.flowEditor?.progress()
    }

    addBlock(type) {
        this.flowEditor?.add(type)
    }

    render() {
        this.refreshProfiles()
        if (this.title) this.title.textContent = this.game.roomMaps?.stage==="lobby" ? "Configuración de Partida · Lobby" : "Configuración de Partida"
        this.refreshCycleLink()
        if (this.contentModes && this.contentModes.style.display !== "none") this.renderExperienceModes()
        if (this.contentServerSettings && this.contentServerSettings.style.display !== "none") this.renderServerSettings()
        this.flowEditor?.render()
    }

    createTextInput(val, onChange, sync = true) {
        const input = document.createElement('input')
        input.type = 'text'
        input.value = val
        input.style.cssText = "background: #222; border: 1px solid #555; color: white; padding: 2px 5px; width: 120px;"
        input.onchange = (e) => { onChange(e.target.value); if (sync) this.syncConfig(); }
        return input
    }

    createNumberInput(val, onChange, placeholder, width = 60) {
        const input = document.createElement('input')
        input.type = 'number'
        input.value = val
        input.min = 0
        input.placeholder = placeholder
        input.style.cssText = `background: #222; border: 1px solid #555; color: white; padding: 2px 5px; width: ${width}px; text-align: center;`
        input.onchange = (e) => { onChange(parseFloat(e.target.value) || 0); this.syncConfig(); }
        return input
    }

    createTimeInputGroup(initialTime, onChange, sync = true) {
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
            inp.type = 'number'
            inp.value = val
            inp.min = 0
            inp.placeholder = placeholder
            inp.style.cssText = "background: #222; border: 1px solid #555; color: white; width: 40px; text-align: center; padding: 2px;"
            inp.onchange = (e) => {
                setVal(Math.max(0, Math.floor(Number(e.target.value) || 0)))
                updateTime()
                if (sync) this.syncConfig()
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

    openSignalConfig(block, onSelectCallback = null, onSaveState = null, isDay = !!onSaveState) {
        const sync = () => { if (!onSaveState) this.syncConfig() }
        const isSelectionMode = !!onSelectCallback
        // UI Overlay
        const overlay = document.createElement('div')
        overlay.style.cssText = `
            position: fixed; top: 0; left: 0; width: 100%; height: 100%;
            background: rgba(0, 0, 0, 0.85); z-index: 100005;
            display: flex; align-items: center; justify-content: center;
        `

        const panel = document.createElement('div')
        panel.style.cssText = `
            background: #222; border: 1px solid #444; border-radius: 12px;
            width: min(700px, 90vw); box-sizing: border-box; max-height: 80vh; padding: 25px; display: flex; flex-direction: column; gap: 15px;
            box-shadow: 0 0 40px rgba(0,0,0,0.6); font-family: sans-serif;
        `
        overlay.appendChild(panel)

        // Header & Info
        const header = document.createElement('div')
        header.style.cssText = "display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #555; padding-bottom: 10px;"

        const title = document.createElement('h3')
        title.textContent = isSelectionMode ? "Bloque de secuencias de la partida" : "Editor de Señales Cronológico"
        title.style.margin = "0"
        title.style.color = "#fff"

        // Duration Info
        const totalSeconds = block.duration || 0
        const h = Math.floor(totalSeconds / 3600)
        const m = Math.floor((totalSeconds % 3600) / 60)
        const s = Math.floor(totalSeconds % 60)
        const durationInfo = document.createElement('div')
        durationInfo.innerHTML = `<span style="color:#aaa;">Duración del Bloque:</span> <span style="color:#0ff; font-family:monospace; font-size:14px;">${h}h ${m}m ${s}s</span>`

        if (isDay) {
            durationInfo.textContent = `${block.label} · ${formatTimeOfDayHHMM(block.time)} · ${h}h ${m}m`
            durationInfo.style.cssText = "font-size:13px;color:#79e0da"
        }
        header.appendChild(title)
        header.appendChild(durationInfo)
        panel.appendChild(header)
        if (isDay) {
            const note = document.createElement("small")
            note.style.color = "#b6cbd4"
            note.textContent = "Usa horas, minutos y segundos del entorno. Elige el tiempo desde el inicio del estado o una hora del día. Las señales fuera del intervalo se omiten."
            panel.append(note)
        }


        // --- Signal Timeline Container ---
        const timeline = document.createElement('div')
        timeline.className = "game-config-scroll"
        timeline.style.cssText = `
            flex: 1; overflow-y: auto; background: #181818; 
            border: 1px solid #333; border-radius: 8px; padding: 10px;
            display: flex; flex-direction: column; gap: 10px;
        `

        // Helper: Signal Action Button (Select or Edit)
        const createActionBtn = (signalName) => {
            if (!isSelectionMode) return null
            const btn = document.createElement('button')
            btn.innerHTML = "✔"
            btn.title = "Seleccionar esta señal"
            btn.style.cssText = "background: #2a2; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; font-weight: bold;"
            btn.onclick = () => {
                onSelectCallback(signalName)
                document.body.removeChild(overlay)
            }
            return btn
        }

        // 1. Start Signal (Fixed Top)
        const rowStart = document.createElement('div')
        rowStart.style.cssText = "background: #113311; padding: 10px; border-radius: 6px; border-left: 4px solid #0f0; display: flex; align-items: center; gap: 10px;"

        rowStart.innerHTML = `<strong style="color:#0f0; width: 60px;">T: 0s</strong>`
        const lblStart = document.createElement('span')
        lblStart.textContent = isDay ? "INICIO DEL ESTADO" : "INICIO DEL BLOQUE"
        lblStart.style.cssText = "flex:1; color: #888; font-size: 12px; font-style: italic;"

        const inputStart = this.createTextInput(block.signalStart || "", (val) => block.signalStart = val, !onSaveState)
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
            const offset = item => isDay ? intervalOffset(item, block.time) : item.time
            block.intervalSignals.sort((a, b) => offset(a) - offset(b))

            // Remove old interval rows (keep start/end fixed, complicated loop, better to rebuild timeline middle)
            // Strategy: Clear timeline content EXCEPT start/end is tricky? 
            // Better Strategy: Re-render the whole inner timeline content.

            // Re-render helper
            timeline.innerHTML = ""
            timeline.appendChild(rowStart) // Re-attach Start

            block.intervalSignals.forEach((intSig, idx) => {
                const row = document.createElement('div')

                // Validation
                const isOutOfRange = offset(intSig) > (block.duration || 0)
                const borderColor = isOutOfRange ? "#cc0" : "#aaa"
                const bgColor = isOutOfRange ? "#332" : "#2a2a2a"

                row.style.cssText = `background: ${bgColor}; padding: 8px; border-radius: 6px; border-left: 4px solid ${borderColor}; display: flex; align-items: center; gap: 10px;`

                // Time Group
                const timeGroup = this.createTimeInputGroup(intSig.time, (newTime) => {
                    if (isSelectionMode) return; // No edit
                    intSig.time = newTime
                    renderIntervals()
                }, !onSaveState)
                // Disable inputs manually if selection mode
                if (isSelectionMode) {
                    Array.from(timeGroup.querySelectorAll('input')).forEach(i => i.disabled = true)
                }

                // Mode Selector
                const modeSel = document.createElement('select')
                modeSel.style.cssText = `background: #222; color: ${isOutOfRange ? '#cc0' : '#ddd'}; border: 1px solid #555; font-size: 11px; width: 130px;`
                const modes = ["Activar al transcurrir", "Activar en el momento"]
                modes.forEach(m => {
                    const opt = document.createElement('option')
                    opt.value = m
                    opt.textContent = m
                    if (intSig.mode === m) opt.selected = true
                    modeSel.appendChild(opt)
                })
                modeSel.onchange = (e) => { intSig.mode = e.target.value; sync(); if (onSaveState) renderIntervals(); }
                if (isSelectionMode) modeSel.disabled = true;

                // Signal Name
                const sIn = this.createTextInput(intSig.signal, (v) => intSig.signal = v, !onSaveState)
                sIn.placeholder = "Nombre señal..."
                sIn.style.flex = "1"
                if (isOutOfRange) sIn.style.color = "#cc0"
                if (isSelectionMode) sIn.disabled = true;

                // Delete
                const del = document.createElement('button')
                del.textContent = "🗑"
                del.style.cssText = "background: #422; color: #fcc; border: none; padding: 5px; border-radius: 4px; cursor: pointer;"
                del.onclick = () => {
                    block.intervalSignals.splice(idx, 1)
                    sync()
                    renderIntervals()
                }
                if (isSelectionMode) del.style.display = "none"

                // Range Warning Icon
                if (isOutOfRange) {
                    const warn = document.createElement('span')
                    warn.textContent = "⚠"
                    warn.title = "Fuera del rango de duración"
                    warn.style.cssText = "color: #cc0; cursor: help; font-size:14px;"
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
            row.style.textAlign = "center"
            row.style.padding = "10px"
            const btn = document.createElement('button')
            btn.innerHTML = "+ Agregar Señal Intermedia"
            btn.style.cssText = "background: #333; color: white; border: 1px dashed #666; width: 100%; padding: 8px; cursor: pointer;"
            btn.onmouseenter = () => btn.style.background = "#444"
            btn.onmouseleave = () => btn.style.background = "#333"
            btn.onclick = () => {
                block.intervalSignals.push({ time: Math.floor((block.duration || 0) / 2), signal: "signal_event", mode: "Activar al transcurrir" })
                sync()
                renderIntervals()
            }
            row.appendChild(btn)
            return row
        }

        // 3. End Signal (Fixed Bottom)
        const rowEnd = document.createElement('div')
        rowEnd.style.cssText = "background: #331111; padding: 10px; border-radius: 6px; border-left: 4px solid #f44; display: flex; align-items: center; gap: 10px;"

        rowEnd.innerHTML = `<strong style="color:#f44; width: 60px;">T: FIN</strong>`
        const lblEnd = document.createElement('span')
        lblEnd.textContent = isDay ? "FINAL DEL ESTADO" : "FINAL DEL BLOQUE"
        lblEnd.style.cssText = "flex:1; color: #888; font-size: 12px; font-style: italic;"

        const inputEnd = this.createTextInput(block.signalEnd || "", (val) => block.signalEnd = val, !onSaveState)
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
        footer.style.textAlign = "right"
        const closeBtn = document.createElement('button')
        // Changes text if selecting or editing
        closeBtn.textContent = isSelectionMode ? "Cancelar / Cerrar" : "Guardar y Cerrar"
        closeBtn.style.cssText = "background: #44f; color: white; border: none; padding: 10px 20px; font-size: 14px; border-radius: 4px; cursor: pointer;"
        closeBtn.onclick = () => {
            document.body.removeChild(overlay)
            if (onSaveState) onSaveState(block)
            else if (!isSelectionMode) this.render()
        }
        if (onSaveState) {
            const cancel = document.createElement("button")
            cancel.textContent = "Cancelar"
            cancel.style.cssText = "padding:10px 16px;margin-right:10px;color:white;background:#444;border:0;border-radius:4px;cursor:pointer"
            cancel.onclick = () => overlay.remove()
            footer.append(cancel)
        }
        footer.appendChild(closeBtn)
        panel.appendChild(footer)

        document.body.appendChild(overlay)
    }
}
