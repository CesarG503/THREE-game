// @ts-nocheck

import { UIPositionSelector } from "./UIPositionSelector"
import { ExperienceModeEditor } from "./ExperienceModeEditor"
import { normalizeExperienceModesConfig } from "../types/experienceMode.types"
import { roleCameraCleanup, createCameraProfile, deleteCameraProfile, duplicateCameraProfile, findAnchorCamera, normalizeCameraProfiles, renameCameraProfile } from "../camera/cameraProfiles"
import { CAMERA_PRESETS, createProfileFromPreset, createStandardCameraProfile, matchCameraPreset } from "../camera/cameraPresets"
import "./camera/cameraStudio.css"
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
        if (save) { save.textContent = typeof this.game.cameraSavedSnapshot !== "string" ? "Sin conexión de mapa" : unsaved ? "Cambios sin guardar" : "Guardado en servidor"; save.dataset.state = unsaved ? "unsaved" : "saved"; save.style.color = unsaved ? "#fbbf24" : "#86efac" }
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
            assign.textContent = alreadyAssigned ? "Ya es la cámara inicial" : "Usar como cámara inicial"
            if (vehicleAssign) {
                const style = host.dataset.cameraStyle
                const compatible = style === "third-person" || style === "first-person"
                const assignedVehicle = Boolean(host.dataset.cameraProfile) && role?.vehicleCameraProfileId === host.dataset.cameraProfile
                vehicleAssign.disabled = !role || !compatible || assignedVehicle
                vehicleAssign.textContent = assignedVehicle ? "Ya es la cámara de vehículo" : "Usar al conducir"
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
        const box = document.createElement("div")
        box.dataset.cameraStatus = ""
        box.style.cssText = "display:flex;flex-direction:column;gap:6px;padding:10px;border:1px solid #3b82f6;border-radius:6px;background:#0f172a"
        const active = document.createElement("strong"); active.dataset.cameraActive = ""
        const row = document.createElement("div"); row.style.cssText = "display:flex;gap:8px;align-items:center;flex-wrap:wrap"
        const save = document.createElement("span"); save.dataset.cameraSaveState = ""
        const saveBtn = document.createElement("button"); saveBtn.textContent = "Guardar en el mapa"; saveBtn.dataset.cameraSaveAction = "save"
        saveBtn.onclick = async () => {
            saveBtn.disabled = true; this.cameraNotice = "Guardando…"; this.updateCameraStatus()
            try { await savePlatformMapForRoom(this.game.roomId, this.game.saveMap()) } // the map-saved event confirms it
            catch (err) { this.cameraNotice = `No se pudo guardar: ${err instanceof Error ? err.message : "error"}`; this.updateCameraStatus() }
        }
        const discard = document.createElement("button"); discard.textContent = "Descartar cambios"; discard.dataset.cameraSaveAction = "discard"
        discard.onclick = () => { if (confirm("¿Volver a las cámaras guardadas en el servidor?")) this.discardCameraChanges() }
        row.append(save, saveBtn, discard)
        const notice = document.createElement("small"); notice.dataset.cameraNotice = ""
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

        const studio=document.createElement("div");studio.className="camera-detail"
        if (this.cameraStudioView !== "detail") { this.renderCameraGallery(container, profiles); return }
        const overlay=document.createElement("div");overlay.className="camera-studio-overlay";this.cameraStudioRoot=overlay
        const topbar=document.createElement("header");topbar.className="camera-studio-topbar"
        const back=document.createElement("button");back.className="camera-back";back.textContent="‹ Todas las cámaras";back.onclick=()=>{this.closeCameraStudioPreview();this.cameraStudioView="gallery";this.renderCameraStudio()}
        const brand=document.createElement("div");brand.className="camera-studio-brand";const brandTitle=document.createElement("h1");brandTitle.textContent="Camera Studio";const brandCopy=document.createElement("p");brandCopy.textContent="Ajusta el encuadre y comprueba el resultado antes de guardarlo.";brand.append(brandTitle,brandCopy)
        const closeStudio=document.createElement("button");closeStudio.textContent="Cerrar";closeStudio.onclick=()=>this.exitCameraStudio();topbar.append(back,brand,closeStudio);studio.appendChild(topbar)
        const stage = document.createElement("section")
        stage.className = "camera-stage"
        const heading = document.createElement("div")
        heading.className = "camera-stage-header"
        const title = document.createElement("strong")
        title.textContent = selected?.name ?? preset.name
        const subtitle = document.createElement("span")
        subtitle.className = "camera-muted"
        subtitle.textContent = selected ? "Perfil editable" : "Plantilla · borrador"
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
        const action = (text, onClick) => {
            const button = document.createElement("button")
            button.type = "button"
            button.textContent = text
            button.onclick = onClick
            return button
        }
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
        }))
        actions.append(action("Configurar secuencia de carrera", () => {
            this.closeCameraStudioPreview()
            this.cameraStudioView = "gallery"
            this.renderCameraStudio()
            this.cameraStudioRoot?.querySelector(".camera-time-sequence")?.scrollIntoView({ block: "start", behavior: "smooth" })
        }))
        const assignment = document.createElement("div")
        assignment.className = "camera-assignment-controls"
        const roleLabel = document.createElement("label")
        roleLabel.append("Rol del jugador")
        const roleSelect = document.createElement("select")
        roleSelect.dataset.cameraTargetRole = ""
        roleLabel.append(roleSelect)
        const initialCamera = document.createElement("small")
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
        })
        assign.dataset.cameraAssign = ""
        const assignVehicle = action("Usar al conducir", () => {
            this.cameraTargetRoleId = roleSelect.value
            if (selected) { this.assignVehicleCamera(selected, roleSelect.value); this.renderCameraRoleSection(roleHost, profiles) }
            else this.applyPresetToRole(preset, preview, profiles, roleSelect.value, true)
        })
        assignVehicle.dataset.cameraAssignVehicle = ""
        roleSelect.onchange = () => {
            this.cameraTargetRoleId = roleSelect.value
            this.updateCameraStatus()
        }
        const assignmentHint = document.createElement("small")
        assignmentHint.className = "camera-assignment-hint"
        assignmentHint.textContent = "Afecta a todos los jugadores del rol. Un vehículo o una secuencia puede cambiar su cámara en partida."
        assignment.append(roleLabel, assign, assignVehicle, initialCamera, assignmentHint)
        if (!selected) actions.append(action("Crear perfil sin asignar", () => {
            const profile = createProfileFromPreset(preset.id, profiles, preview)
            if (!profile) return
            this.createStudioProfile(profile, profiles)
            this.renderCameraStudio()
        }))
        actions.append(assignment)
        const inspector=document.createElement("aside");inspector.className="camera-inspector";const ih=document.createElement("strong");ih.textContent="Inspector";inspector.appendChild(ih);const profileName=document.createElement("input");profileName.type="text";profileName.maxLength=64;profileName.value=selected?.name??preview.name??preset.name;profileName.placeholder="Nombre del perfil";profileName.setAttribute("aria-label","Nombre del perfil de cámara");profileName.style.cssText="width:100%;padding:8px;background:#080e14;color:#edf5fb;border:1px solid #34495c;border-radius:6px";profileName.onchange=()=>{if(selected){this.logicSystem.gameConfig.cameraProfiles=renameCameraProfile(profiles,selected.id,profileName.value);this.syncConfig();this.renderCameraStudio()}else{preview.name=profileName.value.trim().slice(0,64)||preset.name;this.cameraPresetDraft=preview;title.textContent=preview.name}};inspector.appendChild(profileName)
        if(preset.needs==="map-camera"){const cameraLabel=document.createElement("label");cameraLabel.className="camera-help";cameraLabel.append(document.createTextNode("Cámara del mapa para el encuadre"));const cameraSelect=document.createElement("select");cameraSelect.setAttribute("aria-label","Cámara del mapa para el encuadre");const empty=document.createElement("option");empty.value="";empty.textContent="Elige una cámara del mapa";cameraSelect.appendChild(empty);for(const anchor of this.game.logicCameraSystem?.getLogicCameras?.()??[]){const id=anchor.userData?.uuid;if(!id)continue;const option=document.createElement("option");option.value=id;option.textContent=anchor.name??id;cameraSelect.appendChild(option)}cameraSelect.value=preview.anchorCameraId??"";cameraSelect.onchange=()=>{preview.anchorCameraId=cameraSelect.value;if(selected)this.syncConfig();this.onCameraPreviewDraft?.(preview);this.updateCameraStatus()};cameraLabel.appendChild(cameraSelect);inspector.appendChild(cameraLabel)}
        let depth="essential";const depthBar=document.createElement("div");depthBar.className="camera-depth";([["essential","Esencial"],["creative","Creativo"],["professional","Profesional"]] as const).forEach(([key,text])=>{const b=document.createElement("button");b.textContent=text;b.setAttribute("aria-pressed",String(key===depth));b.onclick=()=>{depth=key;depthBar.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));inspector.querySelectorAll<HTMLElement>("[data-depth]").forEach(x=>x.hidden=(x.dataset.depth==="creative"&&depth==="essential")||(x.dataset.depth==="professional"&&depth!=="professional"))};depthBar.appendChild(b)});inspector.appendChild(depthBar)
        const groups:any=[["Encuadre",[["distance","Distancia","m",1.5,20,.1,"essential"],["height","Altura","m",.5,10,.1,"essential"],["shoulder","Desplazamiento lateral","m",-10,10,.1,"creative"],["fov","Campo de visión","°",30,120,1,"essential"]]],["Movimiento y seguimiento",[["smoothing","Suavizado","",0,1,.01,"essential"],["anticipationSeconds","Anticipación","s",0,1,.02,"essential"],["transitionSeconds","Transición","s",0,5,.1,"creative"],["recenterDelaySeconds","Retraso","s",0,10,.1,"creative"],["recenterSpeed","Velocidad","rad/s",.2,12,.1,"creative"]]],["Orientación",[["yawLock","Ángulo fijo","°",-180,180,1,"creative"],["pitchMin","Inclinación mínima","°",-90,90,1,"creative"],["pitchMax","Inclinación máxima","°",-90,90,1,"creative"],["recenterDeadZoneDeg","Zona muerta","°",0,30,1,"creative"]]],["Obstáculos",[["collisionMinDistance","Distancia mínima","m",.3,6,.1,"creative"],["collisionMaxRise","Elevación máxima","m",0,8,.1,"creative"],["collisionRecoverSpeed","Recuperación","m/s",.5,20,.5,"creative"]]],["Efectos",[["speedFov","Apertura con velocidad","°",0,30,1,"creative"]]]]
        for(const [name,fields] of groups){const d=document.createElement("details");d.open=name==="Encuadre";const sum=document.createElement("summary");sum.textContent=name;d.appendChild(sum);const controls=document.createElement("div");controls.className="camera-controls";const unsupported=preview?.style==="fixed"||((preview?.style==="first-person"||preview?.style==="top-down")&&(name==="Orientación"||name==="Obstáculos"));for(const [key,label,unit,min,max,step,level] of fields){if(key==="anticipationSeconds"&&preview?.style!=="third-person")continue;const row=document.createElement("label");row.className="camera-control";row.dataset.depth=level;const caption=document.createElement("span");caption.textContent=label;caption.title=key==="anticipationSeconds"?"Inclina el punto de mira hacia la dirección de avance para dejar espacio a la ruta.":`Ajusta ${label.toLowerCase()} de la cámara.`;const range=document.createElement("input");range.type="range";range.min=min;range.max=max;range.step=step;range.disabled=!!unsupported;const num=document.createElement("input");num.type="number";num.min=min;num.max=max;num.step=step;num.disabled=!!unsupported;const val=()=>key.startsWith("pitch")?Number(preview[key]??0)*180/Math.PI:Number(preview[key]??({recenterDelaySeconds:1.5,recenterSpeed:3,recenterDeadZoneDeg:4,collisionMinDistance:1.5,collisionMaxRise:3,collisionRecoverSpeed:6}[key]??0));range.value=String(val());num.value=range.value;const update=()=>{let n=Math.min(max,Math.max(min,Number(num.value)||0));num.value=range.value=String(n);preview[key]=key.startsWith("pitch")?n*Math.PI/180:n;this.onCameraPreviewDraft?.(preview);if(selected)this.applyEditedProfile(preview)};range.oninput=()=>{num.value=range.value;update()};range.onchange=()=>{update();if(selected)this.syncConfig();this.updateCameraStatus()};num.onchange=()=>{update();if(selected)this.syncConfig();this.updateCameraStatus()};row.append(caption,range,num);if(unit){const u=document.createElement("small");u.textContent=unit;u.style.cssText="grid-column:3;text-align:right;color:#8fa2b7;margin-top:-7px";row.appendChild(u)}controls.appendChild(row)}if(unsupported){const note=document.createElement("p");note.className="camera-help";note.textContent=`Este estilo (${preview?.style}) no usa los controles de ${name.toLowerCase()}.`;controls.appendChild(note)}d.appendChild(controls);inspector.appendChild(d)}
        const roles=document.createElement("details");roles.dataset.depth="professional";const rs=document.createElement("summary");rs.textContent="Cámaras por rol · Tab y vehículo";roles.appendChild(rs);const roleHost=document.createElement("div");roleHost.className="camera-controls";roles.appendChild(roleHost);this.renderCameraRoleSection(roleHost,profiles);inspector.appendChild(roles)
        inspector.querySelectorAll<HTMLElement>("[data-depth]").forEach(el=>el.hidden=el.dataset.depth!=="essential")
        const profileActions=document.createElement("div");profileActions.style.cssText="display:flex;gap:6px";if(selected){const duplicate=action("Duplicar",()=>{this.logicSystem.gameConfig.cameraProfiles=duplicateCameraProfile(profiles,selected!.id);this.syncConfig();this.renderCameraStudio()});const remove=action("Eliminar",()=>{const result=deleteCameraProfile(profiles,selected!.id,this.game.playerConfigManager?.profiles);this.logicSystem.gameConfig.cameraProfiles=result.profiles;const manager=this.game.playerConfigManager;for(const role of manager?.profiles??[]){const patch=roleCameraCleanup(role,selected!.id);if(Object.keys(patch).length)manager.updateProfile(role.id,patch)}this.selectedCameraProfileId=null;this.syncConfig();this.renderCameraStudio()});profileActions.append(duplicate,remove)}inspector.appendChild(profileActions);studio.appendChild(inspector)
        const status=document.createElement("div");status.className="camera-status";status.dataset.cameraStatus="";status.dataset.cameraProfile=selected?.id??"";status.dataset.cameraStyle=preview?.style??"";const active=document.createElement("span");active.className="camera-chip";active.dataset.cameraActive="";const assigned=document.createElement("span");assigned.className="camera-chip";assigned.dataset.cameraAssignment="";const saved=document.createElement("span");saved.className="camera-chip";saved.dataset.cameraSaveState="";const save=action("Guardar mapa",async()=>{try{await savePlatformMapForRoom(this.game.roomId,this.game.saveMap())}catch(err){this.cameraNotice=`No se pudo guardar: ${err instanceof Error?err.message:"error"}`;this.updateCameraStatus()}});save.dataset.cameraSaveAction="save";const discard=action("Recargar guardado",()=>this.discardCameraChanges());discard.title="Restaura perfiles y asignaciones de cámara desde el último guardado del mapa.";discard.dataset.cameraSaveAction="discard";const reset=action("Restablecer",()=>{if(selected){Object.assign(selected,preset.profile);this.syncConfig()}else this.cameraPresetDraft=createProfileFromPreset(preset.id,profiles);this.renderCameraStudio()});const notice=document.createElement("small");notice.dataset.cameraNotice="";notice.setAttribute("role","status");const mapActions=document.createElement("div");mapActions.className="camera-map-actions";mapActions.append(reset,discard,save);status.append(actions,active,assigned,saved,notice,mapActions);studio.appendChild(status);overlay.appendChild(studio);document.body.appendChild(overlay);this.cameraStudioRoot=overlay;this.cameraStatusHost=status;requestAnimationFrame(()=>{if(overlay.isConnected){this.onCameraPreviewSelect?.(preset,host,preview);const controls=host.querySelector("[data-camera-preview-overlay]");if(controls)transport.append(controls)}});this.updateCameraStatus()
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
        this.closeCameraStudioPreview()
        const container = this.contentCameras
        if (!container) return
        container.replaceChildren()
        const exit = document.createElement("section")
        exit.style.cssText = "display:grid;place-items:center;min-height:50vh;text-align:center;color:#dce8f3;font:14px Inter,system-ui,sans-serif"
        const content = document.createElement("div")
        content.innerHTML = "<h2 style='margin:0 0 8px'>Camera Studio</h2><p style='color:#93a8ba;margin:0 0 18px'>Abre la galería para explorar plantillas y perfiles.</p>"
        const reopen = document.createElement("button")
        reopen.textContent = "Abrir galería de cámaras"
        reopen.style.cssText = "padding:10px 16px;border-radius:8px;border:1px solid #16718a;background:#075d77;color:#fff;cursor:pointer"
        reopen.onclick = () => { this.cameraStudioView = "gallery"; this.renderCameraStudio() }
        content.appendChild(reopen); exit.appendChild(content); container.appendChild(exit)
    }

    renderCameraGallery(container, profiles = normalizeCameraProfiles(this.logicSystem.gameConfig.cameraProfiles)) {
        this.cameraStudioView = "gallery"
        this.cameraStatusHost = null
        const root = document.createElement("div")
        root.className = "camera-studio-overlay"
        const gallery = document.createElement("main")
        gallery.className = "camera-gallery"
        const topbar = document.createElement("header")
        topbar.className = "camera-studio-topbar"
        const brand = document.createElement("div")
        brand.className = "camera-studio-brand"
        brand.innerHTML = "<h1>Camera Studio</h1><p>Explora las vistas del juego y elige una cámara para ajustar.</p>"
        const close = document.createElement("button")
        close.textContent = "Volver al mapa"
        close.onclick = () => this.exitCameraStudio()
        topbar.append(brand, close)
        const scroll = document.createElement("div")
        scroll.className = "camera-gallery-scroll"
        const intro = document.createElement("div")
        intro.className = "camera-gallery-intro"
        intro.innerHTML = "<h2>Elige una perspectiva</h2><p>Elige una plantilla para ajustar su encuadre o vuelve a un perfil de este mapa.</p>"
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
        const filters = document.createElement("nav"); filters.className = "camera-gallery-filters"; filters.setAttribute("aria-label", "Experiencias de cámara"); scroll.append(filters)
        const templateGrid = section("Plantillas · borradores", "Ver y ajustar antes de crear un perfil")
        for (const preset of CAMERA_PRESETS) {
            const profile = createProfileFromPreset(preset.id, profiles) ?? { ...preset.profile, id: preset.id, name: preset.name }
            const card = document.createElement("button")
            card.type = "button"; card.className = "camera-card"; card.setAttribute("aria-label", `Ver plantilla ${preset.name}`)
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
            card.type = "button"; card.className = "camera-card"; card.setAttribute("aria-label", `Editar perfil ${profile.name}`)
            const thumb = document.createElement("span"); thumb.className = "camera-card-thumb"
            const tag = document.createElement("span"); tag.className = "camera-profile-badge"; tag.textContent = "EDITABLE"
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
        create.type = "button"; create.className = "camera-card camera-create-card"
        create.innerHTML = "<span><span aria-hidden='true' style='font-size:30px'>＋</span><strong>Crear perfil vacío</strong><small>Empieza con una cámara editable</small></span>"
        create.onclick = () => { const profile = createCameraProfile(); this.logicSystem.gameConfig.cameraProfiles = [...profiles, profile]; this.cameraStudioView = "detail"; this.cameraPresetDraftId = null; this.cameraPresetDraft = null; this.selectedCameraProfileId = profile.id; this.syncConfig(); this.renderCameraStudio() }
        profileGrid.appendChild(create)
        const groups = new Map([["Todas", []], ["Carreras", ["Carreras"]], ["Mundo abierto", ["mundo abierto"]], ["Aventura", ["Acción y aventura", "Exploración y disparos", "Terror y presentación", "Escenas dirigidas"]], ["Acción", ["Acción y suspenso", "Lucha", "Plataformas"]], ["Estrategia", ["Acción y rol vistos desde arriba", "Estrategia"]], ["Mis perfiles", []]])
        for (const [name, experiences] of groups) {
            const filter = document.createElement("button"); filter.type = "button"; filter.textContent = name; filter.setAttribute("aria-pressed", String(name === "Todas"));
            filter.onclick = () => {
                for (const button of filters.querySelectorAll("button")) button.setAttribute("aria-pressed", String(button === filter))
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
        this.hideCameraTestBar()
        const menu = this.game.constructionMenu
        this.onCameraPreviewClose?.()
        if (menu?.isVisible) menu.toggle()
        const bar = document.createElement("div")
        bar.dataset.cameraTestBar = ""
        bar.className = "camera-quick"
        const title = document.createElement("strong")
        title.textContent = draft.name || preset.name
        const intro = document.createElement("small")
        intro.textContent = "Prueba en el mapa · Ajustes sin guardar"
        bar.append(title, intro)
        if (draft.style !== "fixed") {
            for (const [key, label, min, max, step, unit] of [
                ["distance", "Distancia", 1.5, 20, 0.1, " m"],
                ["fov", "Campo de visión", 30, 120, 1, "°"],
            ]) {
                if (key === "distance" && draft.style === "first-person") continue
                const row = document.createElement("label")
                const output = document.createElement("output")
                const slider = document.createElement("input")
                slider.type = "range"; slider.min = String(min); slider.max = String(max); slider.step = String(step)
                slider.value = String(draft[key]); slider.setAttribute("aria-label", label)
                const update = () => { output.textContent = slider.value + unit }
                update()
                slider.oninput = () => {
                    draft[key] = Number(slider.value)
                    update()
                    if (this.testingCameraProfileId) {
                        this.applyEditedProfile(draft)
                    } else this.applyCameraPreviewDraft(draft)
                }
                row.append(label, output, slider); bar.append(row)
            }
        }
        const back = document.createElement("button")
        back.textContent = "Volver al panel"
        back.onclick = () => {
            this.stopCameraTest()
            if (!menu?.isVisible) menu?.toggle()
            this.renderCameraProfiles()
        }
        bar.append(back)
        const apply = document.createElement("button")
        const currentRole = this.game.playerConfigManager?.getCurrentProfile()
        apply.textContent = currentRole ? `Usar en mi rol: ${currentRole.name}` : "Crear perfil"
        apply.onclick = () => {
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
        }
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
        title.textContent = "Configuración de Partida"
        title.style.margin = "0"
        header.appendChild(title)

        // Clear Button
        const clearBtn = document.createElement('button')
        clearBtn.textContent = "Limpiar Todo"
        clearBtn.style.cssText = "background: #622; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer;"
        clearBtn.onclick = () => {
            if (confirm("¿Borrar toda la configuración de la partida?")) {
                this.logicSystem.gameConfig.sequences = []
                this.syncConfig()
                this.render()
            }
        }
        header.appendChild(clearBtn)
        this.container.appendChild(header)

        // Tabs
        const tabContainer = document.createElement('div')
        tabContainer.style.cssText = "display: flex; gap: 20px; border-bottom: 2px solid #444; margin-bottom: 10px; padding-bottom: 5px; margin-top: 5px;"
        
        const tabSeq = document.createElement('button')
        tabSeq.textContent = "Secuencias Lógicas"
        tabSeq.style.cssText = "background: none; border: none; color: white; font-weight: bold; font-size: 16px; cursor: pointer; border-bottom: 2px solid white; padding: 5px;"
        
        const tabServer = document.createElement('button')
        tabServer.textContent = "Ajustes de Servidor"
        tabServer.style.cssText = "background: none; border: none; color: #888; font-size: 16px; cursor: pointer; padding: 5px;"

        const tabModes = document.createElement('button')
        tabModes.textContent = "Modos y Pantallas"
        tabModes.title = "Pantallas de carga, transición, muerte y HUD; reglas de cada modo"
        tabModes.style.cssText = "background: none; border: none; color: #888; font-size: 16px; cursor: pointer; padding: 5px;"
        
        tabContainer.appendChild(tabSeq)
        tabContainer.appendChild(tabServer)
        tabContainer.appendChild(tabModes)

        const tabCameras = document.createElement('button')
        tabCameras.textContent = "Cámaras"
        tabCameras.style.cssText = "background: none; border: none; color: #888; font-size: 16px; cursor: pointer; padding: 5px;"
        tabContainer.appendChild(tabCameras)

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
        this.contentSequences.style.cssText = "display: flex; flex-direction: column; gap: 10px; flex: 1; min-height: 0;"

        this.contentServerSettings = document.createElement('div')
        this.contentServerSettings.style.cssText = "display: none; flex-direction: column; gap: 15px; flex: 1; overflow-y: auto; padding: 10px; background: #1a1a1a; border-radius: 8px; border: 1px solid #333;"

        this.contentModes = document.createElement('div')
        this.contentModes.style.cssText = "display: none; flex-direction: column; gap: 10px; flex: 1; min-height: 0; overflow-y: auto;"
        this.contentCameras = document.createElement('div')
        this.contentCameras.style.cssText = "display: none; flex-direction: column; gap: 10px; flex: 1; min-height: 0; min-width: 0; overflow: hidden; padding: 10px; background: transparent; border: 0;"
        
        this.container.appendChild(this.contentSequences)
        this.container.appendChild(this.contentServerSettings)
        this.container.appendChild(this.contentModes)
        this.container.appendChild(this.contentCameras)

        // Tab Switching Logic
        tabSeq.onclick = () => {
            this.onCameraPreviewClose?.(); this.stopCameraTest(); tabCameras.style.color = "#888"; tabCameras.style.fontWeight = "normal"; tabCameras.style.borderBottom = "none";
            tabSeq.style.color = "white"; tabSeq.style.fontWeight = "bold"; tabSeq.style.borderBottom = "2px solid white";
            tabServer.style.color = "#888"; tabServer.style.fontWeight = "normal"; tabServer.style.borderBottom = "none";
            tabModes.style.color = "#888"; tabModes.style.fontWeight = "normal"; tabModes.style.borderBottom = "none";
            this.contentSequences.style.display = "flex";
            this.contentServerSettings.style.display = "none";
            this.contentModes.style.display = "none";
            this.contentCameras.style.display = "none";
        }
        tabServer.onclick = () => {
            this.onCameraPreviewClose?.(); this.stopCameraTest(); tabCameras.style.color = "#888"; tabCameras.style.fontWeight = "normal"; tabCameras.style.borderBottom = "none";
            tabServer.style.color = "white"; tabServer.style.fontWeight = "bold"; tabServer.style.borderBottom = "2px solid white";
            tabSeq.style.color = "#888"; tabSeq.style.fontWeight = "normal"; tabSeq.style.borderBottom = "none";
            tabModes.style.color = "#888"; tabModes.style.fontWeight = "normal"; tabModes.style.borderBottom = "none";
            this.contentSequences.style.display = "none";
            this.contentServerSettings.style.display = "flex";
            this.contentModes.style.display = "none";
            this.contentCameras.style.display = "none";
            this.renderServerSettings();
        }
        tabModes.onclick = () => {
            this.onCameraPreviewClose?.(); this.stopCameraTest(); tabCameras.style.color = "#888"; tabCameras.style.fontWeight = "normal"; tabCameras.style.borderBottom = "none";
            tabModes.style.color = "white"; tabModes.style.fontWeight = "bold"; tabModes.style.borderBottom = "2px solid white";
            tabSeq.style.color = "#888"; tabSeq.style.fontWeight = "normal"; tabSeq.style.borderBottom = "none";
            tabServer.style.color = "#888"; tabServer.style.fontWeight = "normal"; tabServer.style.borderBottom = "none";
            this.contentSequences.style.display = "none";
            this.contentServerSettings.style.display = "none";
            this.contentModes.style.display = "flex";
            this.contentCameras.style.display = "none";
            this.renderExperienceModes();
        }
        tabCameras.onclick = () => {
            [tabSeq, tabServer, tabModes, tabCameras].forEach(tab => { tab.style.color = "#888"; tab.style.fontWeight = "normal"; tab.style.borderBottom = "none"; })
            tabCameras.style.color = "white"; tabCameras.style.fontWeight = "bold"; tabCameras.style.borderBottom = "2px solid white"
            this.contentSequences.style.display = this.contentServerSettings.style.display = this.contentModes.style.display = "none"
            this.contentCameras.style.display = "flex"
            this.renderCameraProfiles()
        }

        // Toolbar (Add Blocks)
        const toolbar = document.createElement('div')
        toolbar.style.cssText = "display: flex; gap: 10px; flex-wrap: wrap;"

        this.createAddBtn(toolbar, "+ Señal", "#00aa00", () => this.addBlock('emit_signal'))
        this.createAddBtn(toolbar, "+ Cambiar c\u00e1mara", "#5555aa", () => this.addBlock('camera_profile'))
        this.createAddBtn(toolbar, "+ Tiempo", "#4444ff", () => this.addBlock('time_wait'))
        // Loop and End are still useful structure blocks
        this.createAddBtn(toolbar, "+ Fin Partida", "#aa0000", () => this.addBlock('end_game'))
        this.createAddBtn(toolbar, "+ Trampa Mortal", "#cc2222", () => this.addBlock('kill_player'))
        this.createAddBtn(toolbar, "+ Checkpoint", "#0088cc", () => this.addBlock('checkpoint'))
        this.createAddBtn(toolbar, "+ Loop (Reiniciar)", "#880088", () => this.addBlock('loop_game'))

        this.contentSequences.appendChild(toolbar)

        // Simulation Controls
        this.createSimulationControls(this.contentSequences)

        // Sequence List Area
        this.sequenceList = document.createElement('div')
        this.sequenceList.className = "game-config-scroll" // Apply scroll class
        this.sequenceList.style.cssText = `
            flex: 1; overflow-y: auto; 
            background: #1a1a1a; border: 1px solid #333; border-radius: 8px;
            padding: 10px; display: flex; flex-direction: column; gap: 5px;
        `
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

        const title = document.createElement('h4')
        title.textContent = "Ajustes del Servidor"
        title.style.margin = "0 0 10px 0"
        title.style.color = "#0ff"
        title.style.borderBottom = "1px solid #333"
        title.style.paddingBottom = "5px"
        container.appendChild(title)

        // Live Stats Panel (Auto-Updating)
        this.statsPanel = document.createElement('div')
        this.statsPanel.style.cssText = "font-size: 13px; margin-bottom: 10px; color: #ddd;"
        container.appendChild(this.statsPanel)

        // Auto-update stats every 1s if visible
        setInterval(() => {
            if (this.contentServerSettings && this.contentServerSettings.style.display !== "none") {
                this.renderServerSettings()
            }
        }, 1000)

        // Settings Fields
        this.createSettingInput(container, settings, 'matchName', "Nombre de la Partida", "text")
        
        this.renderMaxPlayersConfig(container, settings)

        this.createSettingInput(container, settings, 'lobbyMode', "Modo Sala (Esperar que se llene)", "boolean")
        this.createSettingInput(container, settings, 'allowLateJoin', "Permitir unión iniciada la partida (Late Join)", "boolean")
        
        // Default Spawn Custom Logic
        this.renderDefaultSpawnConfig(container, settings)
        
        this.createSettingInput(container, settings, 'globalGravity', "Gravedad Global", "number", { step: 0.1 })
    }

    renderDefaultSpawnConfig(container, settings) {
        const row = document.createElement('div')
        row.style.cssText = "display: flex; flex-direction: column; gap: 5px; background: #222; padding: 8px 12px; border-radius: 6px; border: 1px solid #444;"

        const topRow = document.createElement('div')
        topRow.style.cssText = "display: flex; justify-content: space-between; align-items: center;"

        const label = document.createElement('label')
        label.textContent = "Punto de Aparición Default (si no hay Spawns)"
        label.style.color = "#ccc"
        label.style.fontSize = "14px"
        label.style.flex = "1"

        const modeSelect = document.createElement('select')
        modeSelect.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 5px; border-radius: 4px; min-width: 150px; max-width: 250px;"
        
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
        customContainer.style.cssText = "display: flex; justify-content: center; align-items: center; margin-top: 5px; padding-top: 5px; border-top: 1px dashed #555;"
        
        const spawnBtn = document.createElement('button')
        spawnBtn.textContent = "+ Colocar Objeto Spawnpoint Default"
        spawnBtn.style.cssText = "background: #33a; border: 1px solid #55f; color: white; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 13px; width: 100%; font-weight: bold;"
        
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
        row.style.cssText = "display: flex; flex-direction: column; gap: 5px; background: #222; padding: 8px 12px; border-radius: 6px; border: 1px solid #444;"

        const topRow = document.createElement('div')
        topRow.style.cssText = "display: flex; justify-content: space-between; align-items: center;"

        const label = document.createElement('label')
        label.textContent = "Límite de Jugadores"
        label.style.color = "#ccc"
        label.style.fontSize = "14px"
        label.style.flex = "1"

        const modeSelect = document.createElement('select')
        modeSelect.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 5px; border-radius: 4px; min-width: 150px;"
        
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
        manualContainer.style.cssText = "display: flex; justify-content: space-between; align-items: center; margin-top: 5px; padding-top: 5px; border-top: 1px dashed #555;"
        
        const manualLabel = document.createElement('label')
        manualLabel.textContent = "Cantidad Máxima:"
        manualLabel.style.color = "#aaa"
        manualLabel.style.fontSize = "12px"
        
        const manualInput = document.createElement('input')
        manualInput.type = "number"
        manualInput.min = 1
        manualInput.value = settings.maxPlayersManualValue
        manualInput.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 3px; border-radius: 4px; width: 60px; text-align: center;"
        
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
        row.style.cssText = "display: flex; justify-content: space-between; align-items: center; background: #222; padding: 8px 12px; border-radius: 6px; border: 1px solid #444;"

        const label = document.createElement('label')
        label.textContent = labelText
        label.style.color = "#ccc"
        label.style.fontSize = "14px"
        label.style.flex = "1"

        row.appendChild(label)

        let input
        if (type === 'boolean') {
            input = document.createElement('input')
            input.type = "checkbox"
            input.checked = settingsObj[key]
            input.style.transform = "scale(1.2)"
            input.style.cursor = "pointer"
            input.onchange = (e) => { settingsObj[key] = e.target.checked; this.syncConfig() }
        } else if (type === 'select') {
            input = document.createElement('select')
            input.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 5px; border-radius: 4px; min-width: 120px;"
            extraOptions.forEach(opt => {
                const optEl = document.createElement('option')
                optEl.value = opt
                optEl.textContent = opt.charAt(0).toUpperCase() + opt.slice(1)
                if (settingsObj[key] === opt) optEl.selected = true
                input.appendChild(optEl)
            })
            input.onchange = (e) => { settingsObj[key] = e.target.value; this.syncConfig() }
        } else {
            input = document.createElement('input')
            input.type = type
            input.value = settingsObj[key]
            input.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 5px; border-radius: 4px; width: 150px;"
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
        }

        row.appendChild(input)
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
            <strong style="color: #fff;">Estadísticas del Mapa:</strong><br/>
            <span style="color:#0f0; margin-left: 5px;">• Puntos de Aparición (Spawn):</span> ${spawnCount} (Capacidad total: ${totalSpawnCapacity})<br/>
            <span style="color:#fa0; margin-left: 5px;">• Objetos Inteligentes/Colisiones:</span> ${interactiveCount}
        `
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

        createCtrlBtn("⏮", "Bloque Anterior", "#fff", () => this.logicSystem.stepConfig(-1))
        createCtrlBtn("⏭", "Bloque Siguiente", "#fff", () => this.logicSystem.stepConfig(1))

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
    }

    updatePlayState(isPlaying, isPaused) {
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

    createAddBtn(container, text, color, onClick) {
        const btn = document.createElement('button')
        btn.textContent = text
        btn.style.cssText = `
            background: ${color}; color: white; border: none; padding: 8px 12px; 
            border-radius: 4px; cursor: pointer; font-weight: bold; flex: 1; min-width: 100px;
        `
        btn.onclick = onClick
        container.appendChild(btn)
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
        } else if (type === 'camera_profile') {
            block.profileId = ""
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
            this.sequenceList.innerHTML = "<div style='color:#666; text-align:center; padding:20px;'>No hay bloques de lógica. Agrega uno arriba.</div>"
            return
        }

        seq.forEach((block, idx) => {
            const item = document.createElement('div')
            item.className = 'game-config-block'
            item.style.cssText = `
                background: #333; padding: 10px; border-radius: 6px; 
                display: flex; align-items: center; gap: 10px; position: relative;
                border-left: 5px solid #555;
            `

            // Color Coding
            if (block.type === 'start_signal' || block.type === 'emit_signal') item.style.borderLeftColor = "#00aa00"
            if (block.type === 'time_wait') item.style.borderLeftColor = "#4444ff"
            if (block.type === 'end_game') item.style.borderLeftColor = "#aa0000"
            if (block.type === 'loop_game') item.style.borderLeftColor = "#880088"

            // Index
            const idxSpan = document.createElement('span')
            idxSpan.textContent = `#${idx + 1}`
            idxSpan.style.color = "#888"
            idxSpan.style.width = "30px"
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

            } else if (block.type === 'camera_profile') {
                item.style.borderLeftColor = "#5555aa";
                content.innerHTML = "<strong>Cambiar cámara:</strong> ";
                const select = document.createElement('select');
                select.style.cssText = "background:#222;color:white;border:1px solid #555;padding:4px";
                const reset = document.createElement('option'); reset.value = ""; reset.textContent = "Volver a la cámara del rol"; select.appendChild(reset);
                normalizeCameraProfiles(this.logicSystem.gameConfig.cameraProfiles).forEach((profile) => { const option = document.createElement('option'); option.value = profile.id; option.textContent = profile.name; select.appendChild(option); });
                select.value = block.profileId || "";
                select.onchange = () => { block.profileId = select.value; this.syncConfig(); };
                content.appendChild(select);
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
                    lbl.style.color = "#888"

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
                const signalBtn = document.createElement('button')
                signalBtn.innerHTML = "Editar Señales"
                signalBtn.style.cssText = `
                    margin-top: 5px; width: 100%; background: #333; color: #ddd; 
                    border: 1px dashed #555; padding: 4px; border-radius: 4px; 
                    cursor: pointer; font-size: 11px;
                `
                signalBtn.onmouseenter = () => signalBtn.style.background = "#444"
                signalBtn.onmouseleave = () => signalBtn.style.background = "#333"
                signalBtn.onclick = () => this.openSignalConfig(block)

                content.appendChild(signalBtn)

                // --- Row 2: HUD Options ---
                const optionsRow = document.createElement('div')
                optionsRow.style.display = "flex"
                optionsRow.style.gap = "15px"
                optionsRow.style.alignItems = "center"
                optionsRow.style.marginTop = "5px"

                // Checkbox
                const chkLabel = document.createElement('label')
                chkLabel.style.display = "flex"
                chkLabel.style.alignItems = "center"
                chkLabel.style.gap = "5px"
                chkLabel.style.fontSize = "12px"
                chkLabel.style.color = "#ddd"
                chkLabel.style.cursor = "pointer"

                const chk = document.createElement('input')
                chk.type = "checkbox"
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
                    selLabel.style.display = "flex"
                    selLabel.style.alignItems = "center"
                    selLabel.style.gap = "5px"
                    selLabel.style.fontSize = "12px"
                    selLabel.style.color = "#ddd"

                    selLabel.appendChild(document.createTextNode("Estilo:"))

                    const sel = document.createElement('select')
                    sel.style.background = "#222"
                    sel.style.color = "white"
                    sel.style.border = "1px solid #555"
                    sel.style.fontSize = "11px"
                    sel.style.padding = "2px"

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
                    const posBtn = document.createElement('button')
                    posBtn.textContent = `Posición: ${this.getReadablePosition(block.timerPosition)}`
                    posBtn.style.cssText = "background: #444; color: #fff; border: 1px dashed #777; padding: 2px 8px; font-size: 11px; cursor: pointer; border-radius: 4px;"
                    posBtn.onclick = () => {
                        this.positionSelector.open(block.timerPosition, (newPos) => {
                            block.timerPosition = newPos
                            this.syncConfig()
                            this.render()
                        })
                    }
                    optionsRow.appendChild(posBtn)
                }

                content.appendChild(optionsRow)

            } else if (block.type === 'kill_player') {
                item.style.borderLeftColor = "#cc2222";
                content.innerHTML = "<strong>Eliminar Jugador (Trampa/Lógica):</strong> ";
                const input = this.createTextInput(block.message || "Eliminado por trampa", (val) => { block.message = val; this.syncConfig(); });
                content.appendChild(input);
            } else if (block.type === 'checkpoint') {
                item.style.borderLeftColor = "#0088cc";
                content.innerHTML = "<strong>Guardar Checkpoint en Posición Actual</strong>";
            } else if (block.type === 'end_game') {
                content.innerHTML = `<strong>Fin de Partida</strong>`
                const trigger = document.createElement("select")
                trigger.setAttribute("aria-label", "Activador de fin de partida")
                trigger.add(new Option("Al ejecutar la secuencia", ""))
                this.game.sceneManager?.scene?.traverse((object) => {
                    const { mapObjectType, uuid, customName } = object.userData
                    if (typeof uuid !== "string" || !uuid.trim() ||
                        (mapObjectType !== "interaction_button" && mapObjectType !== "interactive_collision")) return
                    const kind = mapObjectType === "interaction_button" ? "Botón" : "Zona"
                    trigger.add(new Option(`${kind}: ${customName || object.userData.logicProperties?.name || uuid}`, uuid))
                })
                if (block.triggerObjectId && !Array.from(trigger.options).some(option => option.value === block.triggerObjectId)) {
                    trigger.add(new Option("Activador no encontrado", block.triggerObjectId))
                }
                trigger.value = block.triggerObjectId ?? ""
                trigger.onchange = () => {
                    if (trigger.value) block.triggerObjectId = trigger.value
                    else delete block.triggerObjectId
                    this.syncConfig()
                }
                content.appendChild(trigger)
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
        btn.style.cssText = `
            background: ${isDelete ? '#622' : '#333'}; color: white; border: 1px solid #555; padding: 2px 6px;
            cursor: pointer; border-radius: 4px; font-size: 12px;
        `
    }

    createTextInput(val, onChange) {
        const input = document.createElement('input')
        input.type = 'text'
        input.value = val
        input.style.cssText = "background: #222; border: 1px solid #555; color: white; padding: 2px 5px; width: 120px;"
        input.onchange = (e) => { onChange(e.target.value); this.syncConfig(); }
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
            inp.type = 'number'
            inp.value = val
            inp.min = 0
            inp.placeholder = placeholder
            inp.style.cssText = "background: #222; border: 1px solid #555; color: white; width: 40px; text-align: center; padding: 2px;"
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
        overlay.style.cssText = `
            position: fixed; top: 0; left: 0; width: 100%; height: 100%;
            background: rgba(0, 0, 0, 0.85); z-index: 6000;
            display: flex; align-items: center; justify-content: center;
        `

        const panel = document.createElement('div')
        panel.style.cssText = `
            background: #222; border: 1px solid #444; border-radius: 12px;
            width: 700px; max-height: 80vh; padding: 25px; display: flex; flex-direction: column; gap: 15px;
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

        header.appendChild(title)
        header.appendChild(durationInfo)
        panel.appendChild(header)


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
        lblStart.textContent = "INICIO DEL BLOQUE"
        lblStart.style.cssText = "flex:1; color: #888; font-size: 12px; font-style: italic;"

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
                const borderColor = isOutOfRange ? "#cc0" : "#aaa"
                const bgColor = isOutOfRange ? "#332" : "#2a2a2a"

                row.style.cssText = `background: ${bgColor}; padding: 8px; border-radius: 6px; border-left: 4px solid ${borderColor}; display: flex; align-items: center; gap: 10px;`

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
                modeSel.style.cssText = `background: #222; color: ${isOutOfRange ? '#cc0' : '#ddd'}; border: 1px solid #555; font-size: 11px; width: 130px;`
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
                if (isOutOfRange) sIn.style.color = "#cc0"
                if (isSelectionMode) sIn.disabled = true;

                // Delete
                const del = document.createElement('button')
                del.textContent = "🗑"
                del.style.cssText = "background: #422; color: #fcc; border: none; padding: 5px; border-radius: 4px; cursor: pointer;"
                del.onclick = () => {
                    block.intervalSignals.splice(idx, 1)
                    this.syncConfig()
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
                this.syncConfig()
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
        lblEnd.textContent = "FINAL DEL BLOQUE"
        lblEnd.style.cssText = "flex:1; color: #888; font-size: 12px; font-style: italic;"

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
        footer.style.textAlign = "right"
        const closeBtn = document.createElement('button')
        // Changes text if selecting or editing
        closeBtn.textContent = isSelectionMode ? "Cancelar / Cerrar" : "Guardar y Cerrar"
        closeBtn.style.cssText = "background: #44f; color: white; border: none; padding: 10px 20px; font-size: 14px; border-radius: 4px; cursor: pointer;"
        closeBtn.onclick = () => {
            this.onCameraPreviewClose?.(); this.stopCameraTest()
            document.body.removeChild(overlay)
            if (!isSelectionMode) this.render()
        }
        footer.appendChild(closeBtn)
        panel.appendChild(footer)

        document.body.appendChild(overlay)
    }
}
