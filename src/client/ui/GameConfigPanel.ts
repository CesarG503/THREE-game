// @ts-nocheck

import { createVpBadge, createVpButton, createVpIcon, createVpTabs, injectVpSystemStyles, syncVpRange } from "@viper/ui-components"
import { injectConfigPanelStyles } from "./configPanelStyles"
import { profileFlow, saveProfileFlow } from "../platform/profileFlow"
import { profileLabel } from "../platform/matchProfiles"
import { ServerSettings } from "./ServerSettings"
import { MatchFlowEditor } from "./MatchFlowEditor"
import { formatTimeOfDayHHMM } from "../platform/timelineDefaults"
import { intervalOffset } from "../platform/dayCycle"
import { UIPositionSelector } from "./UIPositionSelector"
import { ExperienceModeEditor } from "./ExperienceModeEditor"
import { normalizeExperienceModesConfig } from "../types/experienceMode.types"
import { roleCameraCleanup, createCameraProfile, deleteCameraProfile, duplicateCameraProfile, findAnchorCamera, normalizeCameraProfiles, renameCameraProfile } from "../camera/cameraProfiles"
import { CAMERA_PRESETS, createProfileFromPreset, createStandardCameraProfile, matchCameraPreset } from "../camera/cameraPresets"
import { renderCameraRoles } from "./camera/CameraRoles"
import { resolveRoleCamera } from "../camera/cameraProfiles"
import { CameraPreviewStage } from "../camera/CameraPreviewStage"
import { roleInitialCameraPatch } from "../camera/cameraProfiles"
import { cameraConfigSnapshot, cameraProfileUsage, describeActiveCamera } from "../camera/cameraState"
import { savePlatformMapForRoom } from "../platform/mapRuntime"
import { createCameraTimeSequenceEditor } from "./camera/CameraTimeSequenceEditor"

export class GameConfigPanel {
    constructor(game, logicSystem) {
        this.game = game
        this.logicSystem = logicSystem
        this.container = null
        this.positionSelector = new UIPositionSelector()
        this.cameraPresetDraftId = null
        this.cameraPresetDraft = null
        this.cameraStudioView = "gallery"
        this.cameraStudioRoot = null
        this.cameraThumbGeneration = 0
        this.cameraThumbHost = null

        // Register itself for callbacks
        this.logicSystem.configPanel = this

        // Ensure LogicSystem has Config Data
        if (!this.logicSystem.gameConfig) {
            this.logicSystem.gameConfig = {
                sequences: [], // [{ type: 'emit_signal', signal: 'start' }, { type: 'time', duration: 10 }]
                cameraProfiles: [createStandardCameraProfile()],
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
        this.updateCameraStatus?.()
    }

    isTestingCamera() {
        return Boolean(this.testingCameraProfileId || this.testingCameraPresetId || this.simulatingRoleId)
    }

    /** Camera fields a map save persists, as they are now vs. what the server last confirmed. */
    cameraUnsaved() {
        const saved = this.game.cameraSavedSnapshot
        if (typeof saved !== "string") return false
        return cameraConfigSnapshot(this.logicSystem.gameConfig, this.game.playerConfigManager?.profiles) !== saved
    }

    /** Listens once for what really changes the view or the server copy, to keep the panel honest. */
    ensureCameraListeners() {
        if (this.cameraListeners) return
        this.cameraListeners = true
        window.addEventListener("viper:camera-resolved", () => {
            // A re-resolution while testing comes from the game (death, role, vehicle, sequence...): the test is over.
            if (this.isTestingCamera() && !this.stoppingCameraTest) {
                this.testingCameraProfileId = null; this.testingCameraPresetId = null; this.simulatingRoleId = null
                this.hideCameraTestBar()
                this.cameraNotice = "La prueba terminó: el juego volvió a resolver tu cámara."
            }
            this.updateCameraStatus()
        })
        window.addEventListener("viper:map-saved", (event: any) => {
            const data = event?.detail?.data
            if (!data || event.detail.roomId !== this.game.roomId) return
            this.game.cameraSavedSnapshot = cameraConfigSnapshot(data.gameConfig, data.playerConfig?.profiles)
            this.cameraNotice = `Guardado en el servidor${event.detail.version ? ` (versión ${event.detail.version})` : ""}.`
            this.updateCameraStatus()
        })
    }

    /** Status block: what is active and why, and whether camera changes are saved. */
    updateCameraStatus() {
        const host = this.cameraStatusHost
        if (!host || !host.isConnected) return
        const manager = this.game.playerConfigManager
        const profiles = normalizeCameraProfiles(this.logicSystem.gameConfig.cameraProfiles)
        const testingName = this.testingCameraPresetId ? (CAMERA_PRESETS.find(p => p.id === this.testingCameraPresetId)?.name ?? "cámara") : this.testingCameraProfileId ? (profiles.find(p => p.id === this.testingCameraProfileId)?.name ?? "cámara") : this.simulatingRoleId ? `rol ${manager?.getProfile?.(this.simulatingRoleId)?.name ?? ""} (simulado)` : null
        const logic = this.game.logicCameraSystem
        const active = host.querySelector("[data-camera-active]")
        if (active) { active.textContent = describeActiveCamera({ profiles, resolution: manager?.lastCameraResolution ?? null, testingName, viewingLogicCamera: !!logic?.isViewingLogicCamera, gameplayLogicCamera: !!logic?.activeGameplayCamera, roleName: manager?.getCurrentProfile?.()?.name ?? null }); active.dataset.state = testingName ? "preview" : this.game.cameraController?.activeProfileId ? "active" : "idle" }
        const save = host.querySelector("[data-camera-save-state]") as HTMLElement | null
        const unsaved = this.cameraUnsaved()
        if (save) { save.textContent = typeof this.game.cameraSavedSnapshot !== "string" ? "Sin conexión de mapa" : unsaved ? "Cambios sin guardar" : "Guardado en servidor"; save.dataset.state = unsaved ? "unsaved" : "saved"; save.className = `vp-badge vp-badge--compact camera-chip ${unsaved ? "vp-badge--warning" : "vp-badge--success"}` }
        const target = host.querySelector<HTMLSelectElement>("[data-camera-target-role]")
        const assign = host.querySelector<HTMLButtonElement>("[data-camera-assign]")
        const vehicleAssign = host.querySelector<HTMLButtonElement>("[data-camera-assign-vehicle]")
        const targetSummary = host.querySelector<HTMLElement>("[data-camera-target-summary]")
        if (target && assign && targetSummary) {
            const currentRole = manager?.getCurrentProfile()
            const roles = manager?.profiles ?? []
            const role = roles.find(item => item.id === this.cameraTargetRoleId) ?? currentRole ?? roles[0]
            const choices = roles.map(item => new Option(item.id === currentRole?.id ? `${item.name} (tu rol)` : item.name, item.id))
            if (!choices.length) choices.push(new Option("Sin roles disponibles", ""))
            if (choices.length !== target.options.length ||
                choices.some((option, index) => option.value !== target.options[index]?.value || option.text !== target.options[index]?.text)) {
                target.replaceChildren(...choices)
            }
            target.value = role?.id ?? ""
            target.disabled = !roles.length
            const initial = role && resolveRoleCamera({ profiles, roleProfile: role }).profile
            const vehicle = profiles.find(profile => profile.id === role?.vehicleCameraProfileId)
            targetSummary.textContent = role
                ? `Al empezar: ${initial?.name ?? "Cámara del motor"}${vehicle ? ` · En vehículo: ${vehicle.name}` : ""}`
                : "Crea un rol en Config Partida para asignarle una cámara."
            const alreadyAssigned = Boolean(host.dataset.cameraProfile) && initial?.id === host.dataset.cameraProfile
            assign.disabled = !role || alreadyAssigned
            ;(assign.lastElementChild || assign).textContent = alreadyAssigned ? "Ya es la cámara inicial" : "Usar como cámara inicial"
            if (vehicleAssign) {
                const style = host.dataset.cameraStyle
                const compatible = style === "third-person" || style === "first-person"
                const assignedVehicle = Boolean(host.dataset.cameraProfile) && role?.vehicleCameraProfileId === host.dataset.cameraProfile
                vehicleAssign.disabled = !role || !compatible || assignedVehicle
                ;(vehicleAssign.lastElementChild || vehicleAssign).textContent = assignedVehicle ? "Ya es la cámara de vehículo" : "Usar al conducir"
                vehicleAssign.title = compatible ? "Asignar esta cámara para cuando el rol monte un vehículo" : "Vehículos requieren primera o tercera persona"
            }
        }
        const assigned = host.querySelector("[data-camera-assignment]")
        if (assigned) { const profile = profiles.find(p => p.id === host.dataset.cameraProfile); const uses = profile ? cameraProfileUsage(profile.id, manager?.profiles) : []; assigned.textContent = uses.length ? `Asignado a: ${[...new Set(uses.map(u => u.role))].join(", ")}` : "Sin asignar" }
        host.querySelectorAll("[data-camera-save-action]").forEach((el: any) => { el.disabled = !unsaved || !this.game.roomId })
        const notice = host.querySelector("[data-camera-notice]")
        if (notice) notice.textContent = this.cameraNotice ?? ""
        document.querySelectorAll("[data-camera-usage]").forEach((el: any) => {
            const id = el.dataset.cameraUsage
            const uses = cameraProfileUsage(id, manager?.profiles)
            const isActive = !testingName && this.game.cameraController?.activeProfileId === id && manager?.lastCameraResolution?.profileId === id
            el.textContent = (isActive ? "● Activa ahora · " : "") + (uses.length ? `Asignada a: ${uses.map(u => `${u.role} (${u.how})`).join(", ")}` : "Sin asignar: no se usa en partida hasta asignarla a un rol")
        })
    }

    renderCameraStatus(container) {
        injectVpSystemStyles()
        const box = document.createElement("div")
        box.className = "vp-card camera-inline-status"
        box.dataset.cameraStatus = ""
        const active = document.createElement("strong"); active.dataset.cameraActive = ""
        const row = document.createElement("div"); row.className = "camera-inline-status-row"
        const save = document.createElement("span"); save.className = "vp-badge vp-badge--compact camera-chip"; save.dataset.cameraSaveState = ""
        const saveBtn = createVpButton({ label: "Guardar en el mapa", icon: "save", variant: "primary", size: "xs" })
        saveBtn.dataset.cameraSaveAction = "save"
        saveBtn.onclick = async () => {
            saveBtn.disabled = true; this.cameraNotice = "Guardando…"; this.updateCameraStatus()
            try { await savePlatformMapForRoom(this.game.roomId, this.game.saveMap()) } // the map-saved event confirms it
            catch (err) { this.cameraNotice = `No se pudo guardar: ${err instanceof Error ? err.message : "error"}`; this.updateCameraStatus() }
        }
        const discard = createVpButton({ label: "Descartar cambios", icon: "undo", variant: "secondary", size: "xs" })
        discard.dataset.cameraSaveAction = "discard"
        discard.onclick = () => { if (confirm("¿Volver a las cámaras guardadas en el servidor?")) this.discardCameraChanges() }
        row.append(save, saveBtn, discard)
        const notice = document.createElement("small"); notice.className = "vp-field-hint"; notice.dataset.cameraNotice = ""
        box.append(active, row, notice)
        container.appendChild(box)
        this.cameraStatusHost = box
    }

    /** Restores camera profiles and role camera fields from the last server-confirmed save. */
    discardCameraChanges() {
        const saved = this.game.cameraSavedSnapshot
        if (typeof saved !== "string") return
        const { profiles, roleCams } = JSON.parse(saved)
        this.stopCameraTest()
        this.logicSystem.gameConfig.cameraProfiles = profiles
        const manager = this.game.playerConfigManager
        for (const [id, cameraProfileId, allowedCameraProfileIds, vehicleCameraProfileId] of roleCams) {
            if (manager?.getProfile?.(id)) manager.updateProfile(id, { cameraProfileId, allowedCameraProfileIds, vehicleCameraProfileId })
        }
        this.syncConfig()
        manager?.refreshRoleCamera?.()
        this.cameraNotice = "Cambios descartados."
        this.renderCameraProfiles()
    }

    assignInitialCamera(profile, roleId) {
        const manager = this.game.playerConfigManager
        const role = manager?.getProfile(roleId)
        if (!role) return false
        if (manager.getCurrentProfile()?.id === roleId) manager.selectedCameraProfileId = null
        manager.updateProfile(roleId, roleInitialCameraPatch(role, profile.id))
        this.cameraNotice = `«${profile.name}» es la cámara inicial de ${role.name}. Guarda el mapa para conservarla.`
        this.updateCameraStatus()
        return true
    }

    applyPresetToRole(preset, draft, profiles, roleId, vehicle = false) {
        const profile = createProfileFromPreset(preset.id, profiles, draft)
        if (!profile) return
        this.createStudioProfile(profile, profiles)
        this.stopCameraTest()
        if (vehicle) this.assignVehicleCamera(profile, roleId)
        else this.assignInitialCamera(profile, roleId)
        this.renderCameraProfiles()
    }

    assignVehicleCamera(profile, roleId) {
        const manager = this.game.playerConfigManager
        const role = manager?.getProfile(roleId)
        if (!role || !["third-person", "first-person"].includes(profile.style)) return false
        manager.updateProfile(roleId, { vehicleCameraProfileId: profile.id })
        this.cameraNotice = `«${profile.name}» se usará al conducir con ${role.name}. Guarda el mapa para conservarla.`
        this.updateCameraStatus()
        return true
    }

    createStudioProfile(profile, profiles) {
        profiles.push(profile)
        this.logicSystem.gameConfig.cameraProfiles = profiles
        this.cameraPresetDraftId = null
        this.cameraPresetDraft = null
        this.selectedCameraProfileId = profile.id
        this.syncConfig()
    }

    /** A live edit reaches the view when that profile is the one in control (or under test). */
    applyEditedProfile(profile) {
        const controller = this.game.cameraController
        if (!controller) return
        if (this.testingCameraProfileId === profile.id || (!this.isTestingCamera() && controller.activeProfileId === profile.id)) controller.applyProfile(profile, { immediate: true })
    }

    stopCameraTest() {
        if (!this.testingCameraProfileId && !this.testingCameraPresetId && !this.simulatingRoleId) return
        this.testingCameraProfileId = null
        this.testingCameraPresetId = null
        this.simulatingRoleId = null
        this.hideCameraTestBar()
        // Re-resolve from the player's CURRENT role (never a snapshot); without a role, back to engine defaults.
        const manager = this.game.playerConfigManager
        this.stoppingCameraTest = true
        try { if (manager?.refreshRoleCamera) manager.refreshRoleCamera(); else this.game.cameraController?.applyProfile(null) }
        finally { this.stoppingCameraTest = false }
        this.updateCameraStatus()
    }

    renderCameraProfiles() { this.renderCameraStudio() }

    cameraPreviewRuntimePose() {
        const game = this.game
        const character = game.character
        if (!game.activePlatformMap?.currentVersion?.data || !character?.getPosition || !character?.getRotation) return null
        const mountedVehicle = game.vehicleSystem?.mounted ?? null
        const characterRoot = character.currentType === "glb" ? character.glbModel?.model
            : character.currentType === "polygon" ? character.polygonModel?.model
                : character.polygonModelSkin?.model
        return {
            position: character.getPosition(),
            heading: character.getRotation(),
            gravity: character.getGravityQuaternion?.() ?? character.getGravityUpVector?.() ?? null,
            character,
            // The live CameraController follows the rider position while mounted.
            // Exclude the whole vehicle from camera obstruction tests so its own
            // chassis cannot pull the preview camera into the rider.
            subjectRoot: mountedVehicle ?? characterRoot ?? null,
            mapName: game.activePlatformMap.name,
        }
    }

    renderCameraStudio() {
        injectVpSystemStyles()
        const container = this.contentCameras
        container.innerHTML = ""
        this.cameraThumbGeneration++
        this.cameraThumbHost?.remove(); this.cameraThumbHost = null
        this.revokeCameraThumbnailUrls(this.cameraStudioRoot)
        this.cameraStudioRoot?.remove(); this.cameraStudioRoot = null
        const profiles = normalizeCameraProfiles(this.logicSystem.gameConfig.cameraProfiles)
        this.logicSystem.gameConfig.cameraProfiles = profiles
        const mapCameras = () => this.game.logicCameraSystem?.getLogicCameras?.() ?? []
        const anchorFor = (profile: any) => profile?.style === "fixed"
            ? findAnchorCamera(mapCameras(), profile.anchorCameraId)
            : null
        this.onCameraPreviewSelect ??= (preset, host, draft) => {
            const renderer = this.game.sceneManager?.renderer
            if (!renderer || !host) return
            this.game.cameraPreviewStage ??= new CameraPreviewStage(renderer)
            const character = this.game.character
            const stage: CameraPreviewStage = this.game.cameraPreviewStage
            stage.setSubjectAppearance(character?.currentType === "glb" ? character.glbModel : null, character?.polygonModelSkin?.skinUrl)
            stage.setRuntimeCameraContext(this.game.sceneManager?.scene ?? null, anchorFor(draft), this.game.logicCameraSystem ?? null, () => this.cameraPreviewRuntimePose())
            stage.start(host, draft, preset.demo)
        }
        this.onCameraPreviewDraft ??= draft => {
            const stage: CameraPreviewStage | undefined = this.game.cameraPreviewStage
            stage?.setRuntimeCameraContext(this.game.sceneManager?.scene ?? null, anchorFor(draft), this.game.logicCameraSystem ?? null, () => this.cameraPreviewRuntimePose())
            stage?.setProfile(draft)
        }
        this.onCameraPreviewClose ??= () => this.game.cameraPreviewStage?.stop()
        this.onCameraPreviewClose()
        this.ensureCameraListeners()
        const draftPreset = this.cameraPresetDraftId ? CAMERA_PRESETS.find(item => item.id === this.cameraPresetDraftId) : null
        const chosen = draftPreset ? null : (this.selectedCameraProfileId ? profiles.find(p => p.id === this.selectedCameraProfileId) : profiles[0])
        const presetFor = p => matchCameraPreset(p) ?? CAMERA_PRESETS.find(x => x.profile.style === p?.style) ?? CAMERA_PRESETS[0]
        let selected = chosen ?? null
        let preset = draftPreset ?? presetFor(selected)

        const studio=document.createElement("div");studio.className="vp-surface camera-detail"
        if (this.cameraStudioView !== "detail") { this.renderCameraGallery(container, profiles); return }
        const overlay=document.createElement("div");overlay.className="camera-studio-overlay";this.cameraStudioRoot=overlay
        const topbar=document.createElement("header");topbar.className="camera-studio-topbar"
        const back=createVpButton({ label: "‹ Todas las cámaras", variant: "secondary", size: "sm", className: "camera-back", onClick: () => { this.closeCameraStudioPreview(); this.cameraStudioView = "gallery"; this.renderCameraStudio() } })
        const brand=document.createElement("div");brand.className="camera-studio-brand"
        const brandIcon=document.createElement("span");brandIcon.className="camera-brand-icon";brandIcon.append(createVpIcon("camera",{size:18}))
        const brandText=document.createElement("div");brandText.className="camera-brand-text"
        const brandTitle=document.createElement("h1");brandTitle.textContent="Camera Studio"
        const brandCopy=document.createElement("p");brandCopy.textContent="Ajusta el encuadre y comprueba el resultado antes de guardarlo."
        brandText.append(brandTitle,brandCopy);brand.append(brandIcon,brandText)
        const closeStudio=createVpButton({ label: "Cerrar", icon: "close", variant: "secondary", size: "sm", onClick: () => this.exitCameraStudio() })
        topbar.append(back,brand,closeStudio);studio.appendChild(topbar)
        const stage = document.createElement("section")
        stage.className = "camera-stage"
        const heading = document.createElement("div")
        heading.className = "camera-stage-header"
        const title = document.createElement("strong")
        title.textContent = selected?.name ?? preset.name
        const subtitle = createVpBadge({
            text: selected ? "Perfil editable" : "Plantilla · borrador",
            tone: selected ? "accent" : "warning",
            size: "compact",
            className: "camera-muted",
        })
        heading.append(title, subtitle)

        const host = document.createElement("div")
        host.className = "camera-stage-host"
        host.dataset.cameraPreviewHost = ""
        const transport = document.createElement("div")
        transport.className = "camera-transport"
        stage.append(heading, host, transport)
        studio.append(stage)

        const preview = selected ?? this.cameraPresetDraft ?? createProfileFromPreset(preset.id, profiles) ?? preset.profile
        this.cameraPresetDraft = selected ? null : preview
        const hasAnchor = profile => profile.style !== "fixed" ||
            findAnchorCamera(this.game.logicCameraSystem?.getLogicCameras?.() ?? [], profile.anchorCameraId)
        const action = (text, onClick, opts = {}) => createVpButton({
            label: text,
            onClick,
            variant: opts.variant ?? "secondary",
            size: opts.size ?? "sm",
            icon: opts.icon,
            accent: opts.accent,
        })
        const actions = document.createElement("div")
        actions.className = "camera-stage-actions"
        actions.append(action("Probar en mi mapa", () => {
            const candidate = selected ? { ...selected } : preview
            if (!hasAnchor(candidate)) {
                this.cameraNotice = "Elige una cámara del mapa para probar este encuadre."
                this.updateCameraStatus()
                return
            }
            overlay.remove()
            this.cameraStudioRoot = null
            this.stopCameraTest()
            if (selected && candidate.style !== "fixed") {
                this.testingCameraProfileId = selected.id
                this.applyEditedProfile(candidate)
            } else {
                this.testingCameraPresetId = preset.id
                this.applyCameraPreviewDraft(candidate)
            }
            this.showCameraTestBar(preset, candidate, profiles)
        }, { variant: "tinted", accent: "var(--vp-cyan)", icon: "play" }))
        actions.append(action("Configurar secuencia de carrera", () => {
            this.closeCameraStudioPreview()
            this.cameraStudioView = "gallery"
            this.renderCameraStudio()
            this.cameraStudioRoot?.querySelector(".camera-time-sequence")?.scrollIntoView({ block: "start", behavior: "smooth" })
        }, { icon: "clock" }))
        const assignment = document.createElement("div")
        assignment.className = "camera-assignment-controls"
        const roleLabel = document.createElement("label")
        roleLabel.className = "camera-role-select-wrap"
        const roleCaption = document.createElement("span")
        roleCaption.className = "vp-field-label"
        roleCaption.textContent = "Rol del jugador"
        const roleSelect = document.createElement("select")
        roleSelect.className = "vp-select"
        roleSelect.dataset.cameraTargetRole = ""
        roleLabel.append(roleCaption, roleSelect)
        const initialCamera = document.createElement("small")
        initialCamera.className = "vp-field-hint"
        initialCamera.dataset.cameraTargetSummary = ""
        initialCamera.setAttribute("aria-live", "polite")
        const assign = action("Usar como cámara inicial", () => {
            if (!hasAnchor(preview)) {
                this.cameraNotice = "Elige una cámara del mapa antes de asignarla."
                this.updateCameraStatus()
                return
            }
            this.cameraTargetRoleId = roleSelect.value
            if (selected) {
                this.assignInitialCamera(selected, roleSelect.value)
                this.renderCameraRoleSection(roleHost, profiles)
            } else {
                this.applyPresetToRole(preset, preview, profiles, roleSelect.value)
            }
        }, { variant: "primary", icon: "checkCircle" })
        assign.dataset.cameraAssign = ""
        const assignVehicle = action("Usar al conducir", () => {
            this.cameraTargetRoleId = roleSelect.value
            if (selected) { this.assignVehicleCamera(selected, roleSelect.value); this.renderCameraRoleSection(roleHost, profiles) }
            else this.applyPresetToRole(preset, preview, profiles, roleSelect.value, true)
        }, { variant: "tinted", accent: "var(--vp-purple)", icon: "flag" })
        assignVehicle.dataset.cameraAssignVehicle = ""
        roleSelect.onchange = () => {
            this.cameraTargetRoleId = roleSelect.value
            this.updateCameraStatus()
        }
        const assignmentHint = document.createElement("small")
        assignmentHint.className = "vp-field-hint camera-assignment-hint"
        assignmentHint.textContent = "Afecta a todos los jugadores del rol. Un vehículo o una secuencia puede cambiar su cámara en partida."
        assignment.append(roleLabel, assign, assignVehicle, initialCamera, assignmentHint)
        if (!selected) actions.append(action("Crear perfil sin asignar", () => {
            const profile = createProfileFromPreset(preset.id, profiles, preview)
            if (!profile) return
            this.createStudioProfile(profile, profiles)
            this.renderCameraStudio()
        }, { icon: "add" }))
        actions.append(assignment)
        const inspector=document.createElement("aside");inspector.className="vp-card camera-inspector"
        const ih=document.createElement("strong");ih.className="camera-inspector-head"
        const ihIcon=document.createElement("span");ihIcon.className="camera-brand-icon camera-brand-icon--sm";ihIcon.append(createVpIcon("sliders",{size:14}))
        ih.append(ihIcon,document.createTextNode("Inspector"))
        inspector.appendChild(ih)
        const profileName=document.createElement("input");profileName.className="vp-input";profileName.type="text";profileName.maxLength=64;profileName.value=selected?.name??preview.name??preset.name;profileName.placeholder="Nombre del perfil";profileName.setAttribute("aria-label","Nombre del perfil de cámara");profileName.onchange=()=>{if(selected){this.logicSystem.gameConfig.cameraProfiles=renameCameraProfile(profiles,selected.id,profileName.value);this.syncConfig();this.renderCameraStudio()}else{preview.name=profileName.value.trim().slice(0,64)||preset.name;this.cameraPresetDraft=preview;title.textContent=preview.name}};inspector.appendChild(profileName)
        if(preset.needs==="map-camera"){const cameraLabel=document.createElement("label");cameraLabel.className="vp-field camera-help";const cap=document.createElement("span");cap.className="vp-field-label";cap.textContent="Cámara del mapa para el encuadre";const cameraSelect=document.createElement("select");cameraSelect.className="vp-select";cameraSelect.setAttribute("aria-label","Cámara del mapa para el encuadre");const empty=document.createElement("option");empty.value="";empty.textContent="Elige una cámara del mapa";cameraSelect.appendChild(empty);for(const anchor of this.game.logicCameraSystem?.getLogicCameras?.()??[]){const id=anchor.userData?.uuid;if(!id)continue;const option=document.createElement("option");option.value=id;option.textContent=anchor.name??id;cameraSelect.appendChild(option)}cameraSelect.value=preview.anchorCameraId??"";cameraSelect.onchange=()=>{preview.anchorCameraId=cameraSelect.value;if(selected)this.syncConfig();this.onCameraPreviewDraft?.(preview);this.updateCameraStatus()};cameraLabel.append(cap,cameraSelect);inspector.appendChild(cameraLabel)}
        let depth="essential";const depthBar=document.createElement("div");depthBar.className="vp-tabs camera-depth";([["essential","Esencial"],["creative","Creativo"],["professional","Profesional"]] as const).forEach(([key,text])=>{const b=document.createElement("button");b.type="button";const active=key===depth;b.className="vp-tab"+(active?" is-active":"");b.textContent=text;b.setAttribute("aria-pressed",String(active));b.onclick=()=>{depth=key;depthBar.querySelectorAll("button").forEach(x=>{const on=x===b;x.setAttribute("aria-pressed",String(on));x.classList.toggle("is-active",on)});inspector.querySelectorAll<HTMLElement>("[data-depth]").forEach(x=>x.hidden=(x.dataset.depth==="creative"&&depth==="essential")||(x.dataset.depth==="professional"&&depth!=="professional"))};depthBar.appendChild(b)});inspector.appendChild(depthBar)
        const groups:any=[["Encuadre",[["distance","Distancia","m",1.5,20,.1,"essential"],["height","Altura","m",.5,10,.1,"essential"],["shoulder","Desplazamiento lateral","m",-10,10,.1,"creative"],["fov","Campo de visión","°",30,120,1,"essential"]]],["Movimiento y seguimiento",[["smoothing","Suavizado","",0,1,.01,"essential"],["anticipationSeconds","Anticipación","s",0,1,.02,"essential"],["transitionSeconds","Transición","s",0,5,.1,"creative"],["recenterDelaySeconds","Retraso","s",0,10,.1,"creative"],["recenterSpeed","Velocidad","rad/s",.2,12,.1,"creative"]]],["Orientación",[["yawLock","Ángulo fijo","°",-180,180,1,"creative"],["pitchMin","Inclinación mínima","°",-90,90,1,"creative"],["pitchMax","Inclinación máxima","°",-90,90,1,"creative"],["recenterDeadZoneDeg","Zona muerta","°",0,30,1,"creative"]]],["Obstáculos",[["collisionMinDistance","Distancia mínima","m",.3,6,.1,"creative"],["collisionMaxRise","Elevación máxima","m",0,8,.1,"creative"],["collisionRecoverSpeed","Recuperación","m/s",.5,20,.5,"creative"]]],["Efectos",[["speedFov","Apertura con velocidad","°",0,30,1,"creative"]]]]
        for(const [name,fields] of groups){const d=document.createElement("details");d.className="vp-card camera-group";d.open=name==="Encuadre";const sum=document.createElement("summary");sum.textContent=name;d.appendChild(sum);const controls=document.createElement("div");controls.className="camera-controls";const unsupported=preview?.style==="fixed"||((preview?.style==="first-person"||preview?.style==="top-down")&&(name==="Orientación"||name==="Obstáculos"));for(const [key,label,unit,min,max,step,level] of fields){if(key==="anticipationSeconds"&&preview?.style!=="third-person")continue;const row=document.createElement("label");row.className="camera-control";row.dataset.depth=level;const caption=document.createElement("span");caption.className="vp-field-label";caption.textContent=label;caption.title=key==="anticipationSeconds"?"Inclina el punto de mira hacia la dirección de avance para dejar espacio a la ruta.":`Ajusta ${label.toLowerCase()} de la cámara.`;const range=document.createElement("input");range.className="vp-range";range.type="range";range.min=min;range.max=max;range.step=step;range.disabled=!!unsupported;const num=document.createElement("input");num.className="vp-input";num.type="number";num.min=min;num.max=max;num.step=step;num.disabled=!!unsupported;const val=()=>key.startsWith("pitch")?Number(preview[key]??0)*180/Math.PI:Number(preview[key]??({recenterDelaySeconds:1.5,recenterSpeed:3,recenterDeadZoneDeg:4,collisionMinDistance:1.5,collisionMaxRise:3,collisionRecoverSpeed:6}[key]??0));range.value=String(val());num.value=range.value;syncVpRange(range);const update=()=>{let n=Math.min(max,Math.max(min,Number(num.value)||0));num.value=range.value=String(n);syncVpRange(range);preview[key]=key.startsWith("pitch")?n*Math.PI/180:n;this.onCameraPreviewDraft?.(preview);if(selected)this.applyEditedProfile(preview)};range.oninput=()=>{num.value=range.value;update()};range.onchange=()=>{update();if(selected)this.syncConfig();this.updateCameraStatus()};num.onchange=()=>{update();if(selected)this.syncConfig();this.updateCameraStatus()};row.append(caption,range,num);if(unit){const u=document.createElement("small");u.className="camera-unit";u.textContent=unit;row.appendChild(u)}controls.appendChild(row)}if(unsupported){const note=document.createElement("p");note.className="vp-field-hint camera-help";note.textContent=`Este estilo (${preview?.style}) no usa los controles de ${name.toLowerCase()}.`;controls.appendChild(note)}d.appendChild(controls);inspector.appendChild(d)}
        const roles=document.createElement("details");roles.className="vp-card camera-group";roles.dataset.depth="professional";const rs=document.createElement("summary");rs.textContent="Cámaras por rol · Tab y vehículo";roles.appendChild(rs);const roleHost=document.createElement("div");roleHost.className="camera-controls";roles.appendChild(roleHost);this.renderCameraRoleSection(roleHost,profiles);inspector.appendChild(roles)
        inspector.querySelectorAll<HTMLElement>("[data-depth]").forEach(el=>el.hidden=el.dataset.depth!=="essential")
        const profileActions=document.createElement("div");profileActions.className="camera-profile-actions";if(selected){const duplicate=action("Duplicar",()=>{this.logicSystem.gameConfig.cameraProfiles=duplicateCameraProfile(profiles,selected!.id);this.syncConfig();this.renderCameraStudio()},{icon:"copy",size:"xs"});const remove=action("Eliminar",()=>{const result=deleteCameraProfile(profiles,selected!.id,this.game.playerConfigManager?.profiles);this.logicSystem.gameConfig.cameraProfiles=result.profiles;const manager=this.game.playerConfigManager;for(const role of manager?.profiles??[]){const patch=roleCameraCleanup(role,selected!.id);if(Object.keys(patch).length)manager.updateProfile(role.id,patch)}this.selectedCameraProfileId=null;this.syncConfig();this.renderCameraStudio()},{variant:"danger",icon:"delete",size:"xs"});profileActions.append(duplicate,remove)}inspector.appendChild(profileActions);studio.appendChild(inspector)
        const status=document.createElement("div");status.className="camera-status";status.dataset.cameraStatus="";status.dataset.cameraProfile=selected?.id??"";status.dataset.cameraStyle=preview?.style??"";const active=document.createElement("span");active.className="vp-badge dark vp-badge--compact camera-chip";active.dataset.cameraActive="";const assigned=document.createElement("span");assigned.className="vp-badge dark vp-badge--compact camera-chip";assigned.dataset.cameraAssignment="";const saved=document.createElement("span");saved.className="vp-badge vp-badge--compact camera-chip";saved.dataset.cameraSaveState="";const save=action("Guardar mapa",async()=>{try{await savePlatformMapForRoom(this.game.roomId,this.game.saveMap())}catch(err){this.cameraNotice=`No se pudo guardar: ${err instanceof Error?err.message:"error"}`;this.updateCameraStatus()}},{variant:"primary",icon:"save"});save.dataset.cameraSaveAction="save";const discard=action("Recargar guardado",()=>this.discardCameraChanges(),{icon:"undo"});discard.title="Restaura perfiles y asignaciones de cámara desde el último guardado del mapa.";discard.dataset.cameraSaveAction="discard";const reset=action("Restablecer",()=>{if(selected){Object.assign(selected,preset.profile);this.syncConfig()}else this.cameraPresetDraft=createProfileFromPreset(preset.id,profiles);this.renderCameraStudio()},{icon:"refresh"});const notice=document.createElement("small");notice.className="vp-field-hint";notice.dataset.cameraNotice="";notice.setAttribute("role","status");const mapActions=document.createElement("div");mapActions.className="camera-map-actions";mapActions.append(reset,discard,save);status.append(actions,active,assigned,saved,notice,mapActions);studio.appendChild(status);overlay.appendChild(studio);document.body.appendChild(overlay);this.cameraStudioRoot=overlay;this.cameraStatusHost=status;requestAnimationFrame(()=>{if(overlay.isConnected){this.onCameraPreviewSelect?.(preset,host,preview);const controls=host.querySelector("[data-camera-preview-overlay]");if(controls)transport.append(controls)}});this.updateCameraStatus()
    }

    closeCameraStudioPreview() {
        this.cameraThumbGeneration++
        this.game.cameraPreviewStage?.stop()
        this.cameraThumbHost?.remove()
        this.cameraThumbHost = null
        this.cameraStudioRoot?.remove()
        this.cameraStudioRoot = null
        this.cameraStatusHost = null
        this.onCameraPreviewClose?.()
    }

    exitCameraStudio() {
        injectVpSystemStyles()
        this.closeCameraStudioPreview()
        const container = this.contentCameras
        if (!container) return
        container.replaceChildren()
        const exit = document.createElement("section")
        exit.className = "camera-exit-wrap"
        const content = document.createElement("div")
        content.className = "vp-card camera-exit-card"
        const icon = document.createElement("span")
        icon.className = "camera-brand-icon"
        icon.append(createVpIcon("camera", { size: 22 }))
        const heading = document.createElement("h2")
        heading.textContent = "Camera Studio"
        const desc = document.createElement("p")
        desc.className = "vp-field-hint"
        desc.textContent = "Abre la galería para explorar plantillas y perfiles."
        const reopen = createVpButton({
            label: "Abrir galería de cámaras",
            icon: "camera",
            variant: "primary",
            size: "md",
            onClick: () => { this.cameraStudioView = "gallery"; this.renderCameraStudio() },
        })
        content.append(icon, heading, desc, reopen)
        exit.appendChild(content)
        container.appendChild(exit)
    }

    renderCameraGallery(container, profiles = normalizeCameraProfiles(this.logicSystem.gameConfig.cameraProfiles)) {
        injectVpSystemStyles()
        this.cameraStudioView = "gallery"
        this.cameraStatusHost = null
        const root = document.createElement("div")
        root.className = "camera-studio-overlay"
        const gallery = document.createElement("main")
        gallery.className = "vp-surface camera-gallery"
        const topbar = document.createElement("header")
        topbar.className = "camera-studio-topbar"
        const brand = document.createElement("div")
        brand.className = "camera-studio-brand"
        const brandIcon = document.createElement("span")
        brandIcon.className = "camera-brand-icon"
        brandIcon.append(createVpIcon("camera", { size: 18 }))
        const brandText = document.createElement("div")
        brandText.className = "camera-brand-text"
        const brandTitle = document.createElement("h1"); brandTitle.textContent = "Camera Studio"
        const brandDesc = document.createElement("p"); brandDesc.textContent = "Explora las vistas del juego y elige una cámara para ajustar."
        brandText.append(brandTitle, brandDesc)
        brand.append(brandIcon, brandText)
        const close = createVpButton({ label: "Volver al mapa", icon: "arrowLeft", variant: "secondary", size: "sm", onClick: () => this.exitCameraStudio() })
        topbar.append(brand, close)
        const scroll = document.createElement("div")
        scroll.className = "camera-gallery-scroll"
        const intro = document.createElement("div")
        intro.className = "vp-card camera-gallery-intro"
        const introEyebrow = document.createElement("small"); introEyebrow.className = "camera-eyebrow"; introEyebrow.textContent = "ESTUDIO DE CÁMARAS"
        const introTitle = document.createElement("h2"); introTitle.textContent = "Elige una perspectiva"
        const introCopy = document.createElement("p"); introCopy.className = "vp-field-hint"; introCopy.textContent = "Elige una plantilla para ajustar su encuadre o vuelve a un perfil de este mapa."
        intro.append(introEyebrow, introTitle, introCopy)
        scroll.appendChild(intro)
        const sequenceEditor = createCameraTimeSequenceEditor({
            config: this.logicSystem.gameConfig,
            profiles,
            onChange: sequence => { this.logicSystem.gameConfig.cameraTimeSequence = sequence; this.syncConfig() },
            onLoadCinematicSequence: () => {
                const ensure = (id: string, presetId: string, name: string, overrides: Record<string, unknown>) => {
                    const existing = profiles.find(profile => profile.id === id)
                    if (existing) return existing
                    const profile = createProfileFromPreset(presetId, profiles, { ...overrides, name } as any, id)
                    if (profile) profiles.push(profile)
                    return profile
                }
                const start = ensure("camera-time-start", "open-world-drive", "Apertura · vista amplia", { distance: 8, height: 2.25, fov: 76, speedFov: 4, transitionSeconds: 0.8 })
                const pursuit = ensure("camera-time-pursuit", "open-world-drive", "Persecución · lectura de ruta", { distance: 5.6, height: 1.85, fov: 70, speedFov: 9, anticipationSeconds: 0.24, transitionSeconds: 0.75 })
                const sprint = ensure("camera-time-sprint", "chase", "Cierre · seguimiento cercano", { distance: 3.9, height: 1.55, fov: 74, speedFov: 11, anticipationSeconds: 0.3, transitionSeconds: 0.6 })
                this.logicSystem.gameConfig.cameraProfiles = profiles
                this.logicSystem.gameConfig.cameraTimeSequence = {
                    enabled: true,
                    phases: [start, pursuit, sprint].flatMap((profile: any, index) => profile ? [{ startSeconds: [0, 12, 35][index], profileId: profile.id }] : []),
                }
                this.syncConfig()
                this.renderCameraStudio()
            },
            onSave: async () => {
                if (!this.game.roomId) throw new Error("Guarda o abre un mapa antes de guardar la secuencia.")
                await savePlatformMapForRoom(this.game.roomId, this.game.saveMap())
            },
        })
        scroll.appendChild(sequenceEditor)
        const thumbnailItems: any[] = []
        const section = (title: string, description: string) => {
            const wrap = document.createElement("section")
            wrap.className = "camera-gallery-section"
            const heading = document.createElement("div")
            heading.className = "camera-section-heading"
            const h = document.createElement("h3"); h.textContent = title
            const note = document.createElement("span"); note.textContent = description
            heading.append(h, note)
            const grid = document.createElement("div"); grid.className = "camera-gallery-grid"
            wrap.append(heading, grid); scroll.appendChild(wrap)
            return grid
        }
        const filters = document.createElement("nav"); filters.className = "vp-tabs camera-gallery-filters"; filters.setAttribute("aria-label", "Experiencias de cámara"); scroll.append(filters)
        const templateGrid = section("Plantillas · borradores", "Ver y ajustar antes de crear un perfil")
        for (const preset of CAMERA_PRESETS) {
            const profile = createProfileFromPreset(preset.id, profiles) ?? { ...preset.profile, id: preset.id, name: preset.name }
            const card = document.createElement("button")
            card.type = "button"; card.className = "vp-card camera-card"; card.setAttribute("aria-label", `Ver plantilla ${preset.name}`)
            const thumb = document.createElement("span"); thumb.className = "camera-card-thumb"
            thumb.setAttribute("aria-hidden","true")
            const copy = document.createElement("span"); copy.className = "camera-card-copy"
            const name = document.createElement("span"); name.className = "camera-card-title"; name.textContent = preset.name
            const meta = document.createElement("span"); meta.className = "camera-card-meta"; meta.textContent = `${preset.experience} · ${this.cameraStyleName(profile.style)}`
            const desc = document.createElement("span"); desc.className = "camera-card-desc"; desc.textContent = preset.description
            copy.append(name, meta, desc); card.append(thumb, copy)
            card.onclick = () => { this.closeCameraStudioPreview(); this.cameraStudioView = "detail"; this.cameraPresetDraftId = preset.id; this.cameraPresetDraft = createProfileFromPreset(preset.id, profiles); if (this.cameraPresetDraft?.style === "fixed" && !this.cameraPresetDraft.anchorCameraId) this.cameraPresetDraft.anchorCameraId = this.game.logicCameraSystem?.getLogicCameras?.()[0]?.userData?.uuid ?? ""; this.selectedCameraProfileId = null; this.cameraNotice = null; this.renderCameraStudio() }
            card.dataset.experience = preset.experience
            templateGrid.appendChild(card)
            thumbnailItems.push({ card, profile, demo: preset.demo, template: true })
        }
        const profileGrid = section("Mis perfiles · editables", "Perfiles que ya pertenecen a este mapa")
        for (const profile of profiles) {
            const preset = matchCameraPreset(profile) ?? CAMERA_PRESETS.find(item => item.profile.style === profile.style) ?? CAMERA_PRESETS[0]
            const card = document.createElement("button")
            card.type = "button"; card.className = "vp-card camera-card"; card.setAttribute("aria-label", `Editar perfil ${profile.name}`)
            const thumb = document.createElement("span"); thumb.className = "camera-card-thumb"
            const tag = createVpBadge({ text: "EDITABLE", tone: "accent", size: "compact", className: "camera-profile-badge" })
            thumb.appendChild(tag)
            const copy = document.createElement("span"); copy.className = "camera-card-copy"
            const name = document.createElement("span"); name.className = "camera-card-title"; name.textContent = profile.name
            const uses = cameraProfileUsage(profile.id, this.game.playerConfigManager?.profiles)
            const meta = document.createElement("span"); meta.className = "camera-card-meta"; meta.textContent = `${this.cameraStyleName(profile.style)} · ${uses.length ? "Asignada a un rol" : "Sin asignar"}`
            const desc = document.createElement("span"); desc.className = "camera-card-desc"; desc.textContent = `FOV ${Math.round(profile.fov ?? 70)}° · ${Number(profile.distance ?? 0).toFixed(1)} m de distancia · ${preset.experience}`
            copy.append(name, meta, desc); card.append(thumb, copy)
            card.onclick = () => { this.closeCameraStudioPreview(); this.cameraStudioView = "detail"; this.cameraPresetDraftId = null; this.cameraPresetDraft = null; this.selectedCameraProfileId = profile.id; this.cameraNotice = null; this.renderCameraStudio() }
            profileGrid.appendChild(card)
            thumbnailItems.push({ card, profile, demo: preset.demo, template: false })
        }
        const create = document.createElement("button")
        create.type = "button"; create.className = "vp-card camera-card camera-create-card"
        const createInner = document.createElement("span")
        const createIcon = createVpIcon("add", { size: 30, color: "var(--vp-cyan)" })
        const createTitle = document.createElement("strong"); createTitle.textContent = "Crear perfil vacío"
        const createHint = document.createElement("small"); createHint.className = "vp-field-hint"; createHint.textContent = "Empieza con una cámara editable"
        createInner.append(createIcon, createTitle, createHint)
        create.appendChild(createInner)
        create.onclick = () => { const profile = createCameraProfile(); this.logicSystem.gameConfig.cameraProfiles = [...profiles, profile]; this.cameraStudioView = "detail"; this.cameraPresetDraftId = null; this.cameraPresetDraft = null; this.selectedCameraProfileId = profile.id; this.syncConfig(); this.renderCameraStudio() }
        profileGrid.appendChild(create)
        const groups = new Map([["Todas", []], ["Carreras", ["Carreras"]], ["Mundo abierto", ["mundo abierto"]], ["Aventura", ["Acción y aventura", "Exploración y disparos", "Terror y presentación", "Escenas dirigidas"]], ["Acción", ["Acción y suspenso", "Lucha", "Plataformas"]], ["Estrategia", ["Acción y rol vistos desde arriba", "Estrategia"]], ["Mis perfiles", []]])
        for (const [name, experiences] of groups) {
            const filter = document.createElement("button"); filter.type = "button"; const isAll = name === "Todas"; filter.className = "vp-tab" + (isAll ? " is-active" : ""); filter.textContent = name; filter.setAttribute("aria-pressed", String(isAll));
            filter.onclick = () => {
                for (const button of filters.querySelectorAll("button")) { const on = button === filter; button.setAttribute("aria-pressed", String(on)); button.classList.toggle("is-active", on) }
                templateGrid.parentElement.hidden = name === "Mis perfiles"; profileGrid.parentElement.hidden = name !== "Mis perfiles";
                for (const card of templateGrid.querySelectorAll("button")) card.hidden = !!experiences.length && !experiences.some(experience => card.dataset.experience?.includes(experience))
            }
            filters.append(filter)
        }
        profileGrid.parentElement.hidden = true
        gallery.append(topbar, scroll); root.appendChild(gallery); document.body.appendChild(root)
        this.cameraStudioRoot = root
        this.renderCameraGalleryThumbnails(root, thumbnailItems)
    }

    cameraStyleName(style: string) {
        return ({ "third-person": "Tercera persona", "first-person": "Primera persona", "top-down": "Vista superior", fixed: "Cámara fija" } as any)[style] ?? style
    }

    renderCameraGalleryThumbnails(root: HTMLElement, items: any[]) {
        const renderer = this.game.sceneManager?.renderer
        if (!renderer || !items.length) return
        const generation = ++this.cameraThumbGeneration
        const host = document.createElement("div")
        host.className = "camera-studio-thumb-stage"
        document.body.appendChild(host)
        this.cameraThumbHost = host
        this.game.cameraPreviewStage ??= new CameraPreviewStage(renderer)
        const stage: CameraPreviewStage = this.game.cameraPreviewStage
        let index = 0
        const next = () => {
            if (!root.isConnected || generation !== this.cameraThumbGeneration) { stage.stop(host); host.remove(); return }
            if (index >= items.length) { stage.stop(host); host.remove(); if (this.cameraThumbHost === host) this.cameraThumbHost = null; return }
            const item = items[index++]
            const cameras = this.game.logicCameraSystem?.getLogicCameras?.() ?? []
            const anchor = item.profile.style === "fixed"
                ? findAnchorCamera(cameras, item.profile.anchorCameraId) ?? (item.template ? cameras[0] ?? null : null)
                : null
            stage.setRuntimeCameraContext(this.game.sceneManager?.scene ?? null, anchor, this.game.logicCameraSystem ?? null, () => this.cameraPreviewRuntimePose())
            stage.start(host, item.profile, item.demo)
            let frames = 0
            const capture = () => {
                if (!root.isConnected || generation !== this.cameraThumbGeneration) { stage.stop(host); host.remove(); return }
                frames++
                if (stage.frames < 2 && frames < 12) { requestAnimationFrame(capture); return }
                const canvas = host.querySelector<HTMLCanvasElement>("canvas[data-camera-preview-canvas]")
                const thumb = item.card.querySelector<HTMLElement>(".camera-card-thumb")
                if (canvas && thumb) {
                    try {
                        canvas.toBlob(blob => {
                            if (!blob || !root.isConnected || generation !== this.cameraThumbGeneration || !thumb.isConnected) return
                            const url = URL.createObjectURL(blob)
                            thumb.style.backgroundImage = `url("${url}")`
                            thumb.classList.add("is-ready")
                            // The browser decodes this small thumbnail before the next
                            // generated image replaces it; revoke old URLs on gallery rebuild.
                            thumb.dataset.previewObjectUrl = url
                        }, "image/jpeg", .78)
                    } catch { /* Canvas may be unavailable in a software-only renderer. */ }
                }
                stage.stop(host)
                requestAnimationFrame(next)
            }
            requestAnimationFrame(capture)
        }
        next()
    }

    private revokeCameraThumbnailUrls(root: HTMLElement | null) {
        root?.querySelectorAll<HTMLElement>(".camera-card-thumb[data-preview-object-url]").forEach(thumb => {
            const url = thumb.dataset.previewObjectUrl
            if (url) URL.revokeObjectURL(url)
            delete thumb.dataset.previewObjectUrl
        })
    }

    renderCameraRoleSection(container, profiles = normalizeCameraProfiles(this.logicSystem.gameConfig.cameraProfiles)) {
        const manager = this.game.playerConfigManager
        renderCameraRoles(container, { profiles, roles: manager?.profiles ?? [], getMapCameras: () => this.game.logicCameraSystem?.getLogicCameras?.() ?? [], simulatingRoleId: this.simulatingRoleId ?? null,
            onUpdate: (roleId, patch) => { manager?.updateProfile(roleId, patch); this.updateCameraStatus(); this.renderCameraRoleSection(container, normalizeCameraProfiles(this.logicSystem.gameConfig.cameraProfiles)) },
            onStop: () => { this.stopCameraTest(); this.renderCameraRoleSection(container, normalizeCameraProfiles(this.logicSystem.gameConfig.cameraProfiles)) },
            onSimulate: (role) => { this.stopCameraTest(); this.simulatingRoleId = role.id; const result = resolveRoleCamera({ profiles, roleProfile: role }); if (!result.profile) this.game.cameraController?.applyProfile(null); else if (result.profile.style === "fixed") { const anchor = findAnchorCamera(this.game.logicCameraSystem?.getLogicCameras?.() ?? [], result.profile.anchorCameraId); if (anchor) this.game.logicCameraSystem.activateCamera(anchor, { gameplay: true }); else this.game.cameraController?.applyProfile(null) } else this.game.cameraController?.applyProfile(result.profile); this.renderCameraRoleSection(container, profiles) }
        })
    }

    /** "Probar en mi mapa": hides the menu so the creator can move with the tested camera; nothing is saved until Aplicar. */
    showCameraTestBar(preset, draft, profiles) {
        injectVpSystemStyles()
        this.hideCameraTestBar()
        const menu = this.game.constructionMenu
        this.onCameraPreviewClose?.()
        if (menu?.isVisible) menu.toggle()
        const bar = document.createElement("div")
        bar.dataset.cameraTestBar = ""
        bar.className = "vp-surface camera-quick"
        const title = document.createElement("strong")
        title.className = "camera-quick-title"
        title.textContent = draft.name || preset.name
        const intro = createVpBadge({ text: "Prueba en el mapa · Ajustes sin guardar", tone: "warning", size: "compact" })
        bar.append(title, intro)
        if (draft.style !== "fixed") {
            for (const [key, label, min, max, step, unit] of [
                ["distance", "Distancia", 1.5, 20, 0.1, " m"],
                ["fov", "Campo de visión", 30, 120, 1, "°"],
            ]) {
                if (key === "distance" && draft.style === "first-person") continue
                const row = document.createElement("label")
                row.className = "camera-quick-row"
                const caption = document.createElement("span")
                caption.className = "vp-field-label"
                caption.textContent = label
                const output = document.createElement("output")
                const slider = document.createElement("input")
                slider.className = "vp-range"
                slider.type = "range"; slider.min = String(min); slider.max = String(max); slider.step = String(step)
                slider.value = String(draft[key]); slider.setAttribute("aria-label", label)
                syncVpRange(slider)
                const update = () => { output.textContent = slider.value + unit; syncVpRange(slider) }
                update()
                slider.oninput = () => {
                    draft[key] = Number(slider.value)
                    update()
                    if (this.testingCameraProfileId) {
                        this.applyEditedProfile(draft)
                    } else this.applyCameraPreviewDraft(draft)
                }
                row.append(caption, output, slider); bar.append(row)
            }
        }
        const back = createVpButton({
            label: "Volver al panel",
            icon: "arrowLeft",
            variant: "secondary",
            size: "sm",
            onClick: () => {
                this.stopCameraTest()
                if (!menu?.isVisible) menu?.toggle()
                this.renderCameraProfiles()
            },
        })
        bar.append(back)
        const currentRole = this.game.playerConfigManager?.getCurrentProfile()
        const apply = createVpButton({
            label: currentRole ? `Usar en mi rol: ${currentRole.name}` : "Crear perfil",
            icon: "checkCircle",
            variant: "primary",
            size: "sm",
            onClick: () => {
                const selected = profiles.find(profile => profile.id === this.selectedCameraProfileId)
                if (selected) {
                    Object.assign(selected, { distance: draft.distance, fov: draft.fov })
                    this.syncConfig()
                    const manager = this.game.playerConfigManager
                    const role = manager?.getCurrentProfile?.()
                    back.click()
                    if (role) this.assignInitialCamera(selected, role.id)
                } else {
                    if (currentRole) this.applyPresetToRole(preset, draft, profiles, currentRole.id)
                    else {
                        const profile = createProfileFromPreset(preset.id, profiles, draft)
                        if (profile) this.createStudioProfile(profile, profiles)
                        back.click()
                    }
                    if (!menu?.isVisible) menu?.toggle()
                }
            },
        })
        bar.append(apply)
        document.body.appendChild(bar)
        this.cameraTestBar = bar
    }

    hideCameraTestBar() {
        this.cameraTestBar?.remove()
        this.cameraTestBar = null
    }

    applyCameraPreviewDraft(draft) {
        if (draft?.style === "fixed") {
            const anchor = findAnchorCamera(this.game.logicCameraSystem?.getLogicCameras?.() ?? [], draft.anchorCameraId)
            if (anchor) this.game.logicCameraSystem.activateCamera(anchor, { gameplay: true })
            else { this.cameraNotice = "Elige una cámara del mapa para probar este encuadre."; this.updateCameraStatus() }
            return
        }
        // Exactly the profile "Aplicar" would create (normalized and validated), not an approximation.
        this.game.cameraController?.applyProfile(createProfileFromPreset(this.testingCameraPresetId, [], draft, "camera-test") ?? draft)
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
        this.title=title
        title.textContent = "Configuración de Partida"
        header.appendChild(title)

        // Clear Button
        const clearBtn = this.clearBtn = createVpButton({
            label: "Limpiar Todo",
            icon: "delete",
            variant: "danger",
            size: "xs",
        })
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

        // Tabs bar (unified `.vp-tabs` + right-aligned Emote Studio shortcut)
        const tabBar = document.createElement('div')
        tabBar.className = 'vp-config-tabbar'

        const switchTab = (id) => {
            this.onCameraPreviewClose?.()
            this.stopCameraTest()
            this.contentCameras.style.display = id === 'cameras' ? 'flex' : 'none'
            if (id === 'cameras') this.renderCameraProfiles()
            if (id === 'sequences') this.flowEditor?.render()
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
                { id: 'cameras', label: 'Cámaras' },
            ],
            onChange: switchTab,
        })
        tabBar.appendChild(tabs.element)

        this.tabSeq = tabs.element.children[0]
        this.tabServer = tabs.element.children[1]
        this.tabModes = tabs.element.children[2]
        this.tabCameras = tabs.element.children[3]

        this.container.appendChild(tabBar)

        // Content Containers
        this.contentSequences = document.createElement('div')
        this.contentSequences.className = "match-config"
        this.contentSequences.style.cssText = "display: flex; flex-direction: column; gap: 10px; flex: 1; min-height: 0;"

        this.contentServerSettings = document.createElement('div')
        this.contentServerSettings.className = 'vp-config-pane vp-config-scroll'
        this.contentServerSettings.style.display = "none"

        this.contentModes = document.createElement('div')
        this.contentModes.className = "vp-config-scroll"
        this.contentModes.style.cssText = "display: none; flex-direction: column; gap: 10px; flex: 1; min-height: 0; overflow-y: auto;"
        this.contentCameras = document.createElement('div')
        this.contentCameras.style.cssText = "display: none; flex-direction: column; gap: 10px; flex: 1; min-height: 0; min-width: 0; overflow: hidden; padding: 10px; background: transparent; border: 0;"

        this.container.appendChild(this.contentSequences)
        this.container.appendChild(this.contentServerSettings)
        this.container.appendChild(this.contentModes)
        this.container.appendChild(this.contentCameras)

        const bar=this.profileBar=document.createElement("div")
        bar.className="rs-flow-profile"
        const choice=this.profileChoice=document.createElement("select")
        choice.className = "vp-select"
        choice.setAttribute("aria-label","Secuencias de la configuración")
        choice.onchange=()=>this.editProfile(choice.value)
        const back=this.backToLobby=document.createElement("button")
        back.className = "vp-btn vp-btn--secondary vp-btn--xs"
        back.textContent="Volver al lobby"
        back.onclick=()=>{
            const group=this.fromSpawnGroup
            this.fromSpawnGroup=false
            if(!group)this.game.roomMaps.edit("lobby")
            this.tabServer.click()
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

        createCtrlBtn("prev", "Ver paso anterior del recorrido", "#fff", () => this.flowEditor?.browse(-1))
        createCtrlBtn("next", "Ver paso siguiente del recorrido", "#fff", () => this.flowEditor?.browse(1))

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
        if (this.contentCameras?.style.display === "flex") this.renderCameraProfiles()
        this.flowEditor?.render()
    }

    createTextInput(val, onChange, sync = true) {
        const input = document.createElement('input')
        input.type = 'text'
        input.className = 'vp-input'
        input.value = val
        input.style.cssText = "padding: 4px 8px; width: 130px; font-size: var(--vp-text-md);"
        input.onchange = (e) => { onChange(e.target.value); if (sync) this.syncConfig(); }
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
            inp.className = 'vp-input'
            inp.type = 'number'
            inp.value = val
            inp.min = 0
            inp.placeholder = placeholder
            inp.style.cssText = "width: 48px; text-align: center; padding: 4px; font-size: var(--vp-text-sm);"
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
        lblStart.textContent = isDay ? "INICIO DEL ESTADO" : "INICIO DEL BLOQUE"
        lblStart.style.cssText = "flex:1; color: var(--vp-muted); font-size: var(--vp-text-sm); font-weight: 700;"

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
                const accentVar = isOutOfRange ? "var(--vp-warning)" : "var(--vp-indigo)"

                row.className = 'vp-accent-tinted'
                row.style.setProperty('--vp-item-accent', accentVar)
                row.style.cssText += `padding: 8px 10px; border-radius: var(--vp-radius); border-left: 6px solid ${accentVar}; display: flex; flex-wrap: wrap; align-items: center; gap: 10px;`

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
                modeSel.onchange = (e) => { intSig.mode = e.target.value; sync(); if (onSaveState) renderIntervals(); }
                if (isSelectionMode) modeSel.disabled = true;

                // Signal Name
                const sIn = this.createTextInput(intSig.signal, (v) => intSig.signal = v, !onSaveState)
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
                        sync()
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
                    sync()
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
        lblEnd.textContent = isDay ? "FINAL DEL ESTADO" : "FINAL DEL BLOQUE"
        lblEnd.style.cssText = "flex:1; color: var(--vp-muted); font-size: var(--vp-text-sm); font-weight: 700;"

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
        footer.style.cssText = "display: flex; justify-content: flex-end;"
        const closeBtn = createVpButton({
            label: isSelectionMode ? "Cancelar / Cerrar" : "Guardar y Cerrar",
            icon: isSelectionMode ? "close" : "check",
            variant: "primary",
            onClick: () => {
                this.onCameraPreviewClose?.()
                this.stopCameraTest()
                document.body.removeChild(overlay)
                if (onSaveState) onSaveState(block)
                else if (!isSelectionMode) this.render()
            },
        })
        if (onSaveState) footer.appendChild(createVpButton({ label: "Cancelar", variant: "secondary", onClick: () => overlay.remove() }))
        footer.appendChild(closeBtn)
        panel.appendChild(footer)

        document.body.appendChild(overlay)
    }
}
