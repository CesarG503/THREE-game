// @ts-nocheck

import * as THREE from "three"
import { LogicItem } from "./LogicItem"

export class InteractiveCollisionLogic extends LogicItem {
    constructor(game, logicSystem) {
        super()
        this.game = game
        this.logicSystem = logicSystem
    }

    render(container, props, updateCallback) {
        if (!props) return

        // Ensure defaults are populated
        if (props.name === undefined) props.name = "Colisión Interactiva";
        if (props.isTraversable === undefined) props.isTraversable = false;
        if (props.triggerOnTouch === undefined) props.triggerOnTouch = false;
        if (props.triggerOnEnter === undefined) props.triggerOnEnter = false;
        if (props.isCheckpoint === undefined) props.isCheckpoint = false;
        if (props.killPlayer === undefined) props.killPlayer = false;
        if (props.trapMessage === undefined) props.trapMessage = "Eliminado por trampa";

        // Name
        if (props.name !== undefined) {
            const row = document.createElement('div')
            row.style.cssText = "display: flex; flex-direction: column; gap: 5px; margin-top: 10px;"

            const label = document.createElement('label')
            label.textContent = "Nombre"
            label.style.color = "#aaa"
            label.style.fontSize = "11px"
            row.appendChild(label)

            const input = document.createElement('input')
            input.type = 'text'
            input.value = props.name
            input.style.cssText = "background: #222; border: 1px solid #555; color: white; padding: 4px;"
            input.onchange = (e) => updateCallback('name', e.target.value)
            row.appendChild(input)

            container.appendChild(row)

        }

        // Traversable
        if (props.isTraversable !== undefined) {
            const row = document.createElement('div')
            row.style.cssText = "display: flex; align-items: center; gap: 8px; margin-top: 10px;"

            const chk = document.createElement('input')
            chk.type = 'checkbox'
            chk.checked = props.isTraversable
            chk.onchange = (e) => updateCallback('isTraversable', e.target.checked)

            const label = document.createElement('label')
            label.textContent = "Atravesable (Sin colisión)"
            label.style.color = "#ccc"
            label.style.fontSize = "11px"

            row.appendChild(chk)
            row.appendChild(label)
            container.appendChild(row)
        }

        // This flag controls only camera raycasts. Physical collision and
        // trigger behavior continue to use their existing settings.
        const cameraRow = document.createElement('div')
        cameraRow.style.cssText = "display: flex; align-items: center; gap: 8px; margin-top: 10px;"
        const cameraCheckbox = document.createElement('input')
        cameraCheckbox.type = 'checkbox'
        cameraCheckbox.checked = props.cameraOcclusion === true
        cameraCheckbox.setAttribute('aria-label', 'Bloquear el paso de la cámara')
        cameraCheckbox.onchange = (e) => updateCallback('cameraOcclusion', e.target.checked)
        const cameraLabel = document.createElement('label')
        cameraLabel.textContent = 'También bloquea la cámara'
        cameraLabel.title = 'Actívalo si este objeto invisible debe acortar o elevar la cámara.'
        cameraLabel.style.cssText = 'color: #ccc; font-size: 11px;'
        cameraRow.append(cameraCheckbox, cameraLabel)
        container.appendChild(cameraRow)

        // Trigger on Touch
        if (props.triggerOnTouch !== undefined) {
            const row = document.createElement('div')
            row.style.cssText = "display: flex; align-items: center; gap: 8px; margin-top: 10px;"

            const chk = document.createElement('input')
            chk.type = 'checkbox'
            chk.checked = props.triggerOnTouch
            chk.onchange = (e) => updateCallback('triggerOnTouch', e.target.checked)

            const label = document.createElement('label')
            label.textContent = "Disparar al Tocar"
            label.style.color = "#ccc"
            label.style.fontSize = "11px"

            row.appendChild(chk)
            row.appendChild(label)
            container.appendChild(row)
        }

        // Trigger on Enter
        if (props.triggerOnEnter !== undefined) {
            const row = document.createElement('div')
            row.style.cssText = "display: flex; align-items: center; gap: 8px; margin-top: 10px;"

            const chk = document.createElement('input')
            chk.type = 'checkbox'
            chk.checked = props.triggerOnEnter
            chk.onchange = (e) => updateCallback('triggerOnEnter', e.target.checked)

            const label = document.createElement('label')
            label.textContent = "Disparar al Entrar"
            label.style.color = "#ccc"
            label.style.fontSize = "11px"

            row.appendChild(chk)
            row.appendChild(label)
            container.appendChild(row)
        }

        // Race nodes reuse persisted interactive collision volumes. A shared race id
        // joins one start, ordered checkpoints, and a finish into a playable course.
        const race = props.race && typeof props.race === "object" ? props.race : null
        const raceRow = document.createElement('div')
        raceRow.style.cssText = "display: flex; align-items: center; gap: 8px; margin-top: 14px; padding-top: 10px; border-top: 1px solid #343b46;"
        const raceToggle = document.createElement('input')
        raceToggle.type = 'checkbox'
        raceToggle.checked = !!race
        raceToggle.setAttribute('aria-label', 'Usar como nodo de carrera')
        const raceLabel = document.createElement('label')
        raceLabel.textContent = 'Nodo de carrera'
        raceLabel.title = 'Une una salida, checkpoints numerados desde 0 y una meta usando el mismo ID.'
        raceLabel.style.cssText = 'color: #7dd3fc; font-size: 12px; font-weight: 700;'
        raceRow.append(raceToggle, raceLabel)
        container.appendChild(raceRow)

        const raceEditor = document.createElement('div')
        raceEditor.style.cssText = 'display: flex; flex-direction: column; gap: 7px; margin: 6px 0 4px 22px;'
        raceEditor.hidden = !race
        const raceIdLabel = document.createElement('label')
        raceIdLabel.textContent = 'ID compartido de carrera'
        raceIdLabel.style.cssText = 'color: #aaa; font-size: 11px;'
        const raceIdInput = document.createElement('input')
        raceIdInput.type = 'text'
        raceIdInput.maxLength = 64
        raceIdInput.pattern = '[A-Za-z0-9_-]{1,64}'
        raceIdInput.value = race?.id ?? 'carrera-1'
        raceIdInput.setAttribute('aria-label', 'ID compartido de carrera')
        raceIdInput.title = 'Usa el mismo ID en todos los nodos de esta carrera (letras, números, guion o guion bajo).'
        raceIdInput.style.cssText = 'background: #222; border: 1px solid #555; color: white; padding: 5px;'
        raceIdLabel.appendChild(raceIdInput)

        const raceRoleLabel = document.createElement('label')
        raceRoleLabel.textContent = 'Función'
        raceRoleLabel.style.cssText = 'color: #aaa; font-size: 11px;'
        const raceRole = document.createElement('select')
        raceRole.setAttribute('aria-label', 'Función del nodo de carrera')
        raceRole.style.cssText = 'display: block; width: 100%; margin-top: 4px; background: #222; border: 1px solid #555; color: white; padding: 5px;'
        for (const [value, label] of [['start', 'Salida'], ['checkpoint', 'Checkpoint'], ['finish', 'Meta']]) {
            raceRole.add(new Option(label, value))
        }
        raceRole.value = race?.role ?? 'start'
        raceRoleLabel.appendChild(raceRole)

        const raceExtraLabel = document.createElement('label')
        raceExtraLabel.style.cssText = 'color: #aaa; font-size: 11px;'
        const raceExtra = document.createElement('input')
        raceExtra.type = 'number'
        raceExtra.min = '0'
        raceExtra.max = '99'
        raceExtra.step = '1'
        raceExtra.style.cssText = 'display: block; width: 100%; margin-top: 4px; background: #222; border: 1px solid #555; color: white; padding: 5px;'
        raceExtraLabel.appendChild(raceExtra)

        const syncRaceExtra = () => {
            const isCheckpoint = raceRole.value === 'checkpoint'
            raceExtraLabel.hidden = !isCheckpoint && raceRole.value !== 'start'
            if (isCheckpoint) {
                raceExtraLabel.firstChild.textContent = 'Orden del checkpoint (empieza en 0)'
                raceExtra.min = '0'; raceExtra.max = '99'; raceExtra.step = '1'
                raceExtra.value = String(race?.index ?? 0)
            } else if (raceRole.value === 'start') {
                raceExtraLabel.firstChild.textContent = 'Cuenta atrás (segundos)'
                raceExtra.min = '0'; raceExtra.max = '60'; raceExtra.step = '0.5'
                raceExtra.value = String(race?.countdownSeconds ?? 3)
            }
        }
        const commitRace = (patch = {}) => {
            const current = props.race && typeof props.race === 'object' ? props.race : { id: 'carrera-1', role: 'start', countdownSeconds: 3 }
            const next = { ...current, ...patch, id: String(patch.id ?? current.id ?? 'carrera-1').trim(), role: patch.role ?? current.role ?? 'start' }
            if (next.role === 'checkpoint') {
                next.index = Number.isInteger(Number(next.index)) ? Math.max(0, Math.min(99, Number(next.index))) : 0
                delete next.countdownSeconds
            } else {
                delete next.index
                if (next.role === 'start') {
                    const value = Number(next.countdownSeconds)
                    next.countdownSeconds = Number.isFinite(value) ? Math.max(0, Math.min(60, value)) : 3
                } else delete next.countdownSeconds
            }
            updateCallback('race', next)
        }
        const commitRaceExtra = () => commitRace(raceRole.value === 'checkpoint'
            ? { index: raceExtra.valueAsNumber }
            : { countdownSeconds: raceExtra.valueAsNumber })
        raceToggle.onchange = () => {
            raceEditor.hidden = !raceToggle.checked
            updateCallback('race', raceToggle.checked ? { id: 'carrera-1', role: 'start', countdownSeconds: 3 } : undefined)
        }
        raceIdInput.onchange = () => commitRace({ id: raceIdInput.value })
        raceRole.onchange = () => {
            syncRaceExtra()
            commitRace({ role: raceRole.value })
        }
        raceExtra.onchange = commitRaceExtra
        syncRaceExtra()
        raceEditor.append(raceIdLabel, raceRoleLabel, raceExtraLabel)
        const raceHint = document.createElement('small')
        raceHint.textContent = 'Cruza la salida, completa los checkpoints en orden y atraviesa la meta. El mismo ID conecta el recorrido.'
        raceHint.style.cssText = 'color: #94a3b8; line-height: 1.35;'
        raceEditor.appendChild(raceHint)
        container.appendChild(raceEditor)

        // Camera zone: the camera is resolved locally from the active map camera objects.
        const cameraZone = props.cameraZone || null
        const zoneRow = document.createElement('div')
        zoneRow.style.cssText = "display: flex; flex-direction: column; gap: 5px; margin-top: 10px;"
        const zoneLabel = document.createElement('label')
        zoneLabel.textContent = "Cámara de zona"
        zoneLabel.style.color = "#aaa"
        zoneLabel.style.fontSize = "11px"
        const zoneSelect = document.createElement('select')
        zoneSelect.setAttribute('aria-label', 'Cámara de zona')
        zoneSelect.style.cssText = "background: #222; border: 1px solid #555; color: white; padding: 4px;"
        const noneOption = document.createElement('option')
        noneOption.value = ""
        noneOption.textContent = "Sin cámara de zona"
        zoneSelect.appendChild(noneOption)
        const cameras = this.game?.logicCameraSystem?.getLogicCameras?.() ?? []
        cameras.forEach((camera, index) => {
            const option = document.createElement('option')
            option.value = camera.userData.uuid
            option.textContent = camera.userData.logicProperties?.name || camera.userData.customName || `Cámara ${index + 1}`
            zoneSelect.appendChild(option)
        })
        zoneSelect.value = cameraZone?.cameraId || ""
        zoneSelect.onchange = () => {
            if (zoneSelect.value) updateCallback('isTraversable', true)
            updateCallback('cameraZone', zoneSelect.value ? { cameraId: zoneSelect.value, restore: "on-exit" } : undefined)
        }
        zoneLabel.appendChild(zoneSelect)
        const restoreLabel = document.createElement('label')
        restoreLabel.textContent = "Al salir"
        restoreLabel.style.color = "#aaa"
        restoreLabel.style.fontSize = "11px"
        restoreLabel.style.display = cameraZone ? "flex" : "none"
        const restoreSelect = document.createElement('select')
        restoreSelect.setAttribute('aria-label', 'Restaurar cámara al salir')
        restoreSelect.style.cssText = "background: #222; border: 1px solid #555; color: white; padding: 4px;"
        const restoreOption = document.createElement('option')
        restoreOption.value = "on-exit"
        restoreOption.textContent = "Re-resolver cámara actual"
        restoreSelect.appendChild(restoreOption)
        restoreSelect.value = cameraZone?.restore || "on-exit"
        restoreSelect.onchange = () => { if (cameraZone) updateCallback('cameraZone', { ...cameraZone, restore: restoreSelect.value }) }
        restoreLabel.appendChild(restoreSelect)
        zoneRow.append(zoneLabel, restoreLabel)
        container.appendChild(zoneRow)

        // Checkpoint
        if (props.isCheckpoint !== undefined) {
            const row = document.createElement('div')
            row.style.cssText = "display: flex; align-items: center; gap: 8px; margin-top: 10px;"

            const chk = document.createElement('input')
            chk.type = 'checkbox'
            chk.checked = props.isCheckpoint
            chk.onchange = (e) => updateCallback('isCheckpoint', e.target.checked)

            const label = document.createElement('label')
            label.textContent = "Actuar como Checkpoint (Punto de Reaparición)"
            label.style.color = "#00d2ff"
            label.style.fontSize = "11px"
            label.style.fontWeight = "bold"

            row.appendChild(chk)
            row.appendChild(label)
            container.appendChild(row)
        }

        // Kill Player / Trampa mortal
        if (props.killPlayer !== undefined) {
            const row = document.createElement('div')
            row.style.cssText = "display: flex; align-items: center; gap: 8px; margin-top: 10px;"

            const chk = document.createElement('input')
            chk.type = 'checkbox'
            chk.checked = props.killPlayer
            chk.onchange = (e) => updateCallback('killPlayer', e.target.checked)

            const label = document.createElement('label')
            label.textContent = "Trampa Mortal (Eliminar Jugador - Causa Lógica)"
            label.style.color = "#ff4d4d"
            label.style.fontSize = "11px"
            label.style.fontWeight = "bold"

            row.appendChild(chk)
            row.appendChild(label)
            container.appendChild(row)
        }

        // Trap Message
        if (props.killPlayer && props.trapMessage !== undefined) {
            const row = document.createElement('div')
            row.style.cssText = "display: flex; flex-direction: column; gap: 5px; margin-top: 6px; padding-left: 20px;"

            const label = document.createElement('label')
            label.textContent = "Mensaje de la Trampa"
            label.style.color = "#aaa"
            label.style.fontSize = "10px"
            row.appendChild(label)

            const input = document.createElement('input')
            input.type = 'text'
            input.value = props.trapMessage
            input.style.cssText = "background: #222; border: 1px solid #555; color: white; padding: 4px; font-size: 11px;"
            input.onchange = (e) => updateCallback('trapMessage', e.target.value)
            row.appendChild(input)

            container.appendChild(row)
        }

        // Movement Speed
        if (props.speed !== undefined) {
            const row = document.createElement('div')
            row.style.cssText = "display: flex; flex-direction: column; gap: 5px; margin-top: 10px;"

            const label = document.createElement('label')
            label.textContent = "Velocidad Movimiento"
            label.style.color = "#aaa"
            label.style.fontSize = "11px"
            row.appendChild(label)

            const input = document.createElement('input')
            input.type = 'number'
            input.step = '0.1'
            input.value = props.speed
            input.style.cssText = "background: #222; border: 1px solid #555; color: white; padding: 4px;"
            input.onchange = (e) => updateCallback('speed', parseFloat(e.target.value))
            row.appendChild(input)

            container.appendChild(row)
        }

        // Easing
        if (props.easing !== undefined) {
            const row = document.createElement('div')
            row.style.cssText = "display: flex; flex-direction: column; gap: 5px; margin-top: 10px;"

            const label = document.createElement('label')
            label.textContent = "Tipo de Movimiento"
            label.style.color = "#aaa"
            label.style.fontSize = "11px"
            row.appendChild(label)

            const select = document.createElement('select')
            select.style.cssText = "background: #222; border: 1px solid #555; color: white; padding: 4px;"

            const options = [
                { id: 'linear', name: 'Lineal' },
                { id: 'smooth', name: 'Suavizado' }
            ]

            options.forEach(opt => {
                const o = document.createElement('option')
                o.value = opt.id
                o.textContent = opt.name
                if (props.easing === opt.id) o.selected = true
                select.appendChild(o)
            })

            select.onchange = (e) => updateCallback('easing', e.target.value)
            row.appendChild(select)

            container.appendChild(row)
        }

        // 4. Rotation Toggle (New)
        if (props.followRotation !== undefined) {
            const row = document.createElement('div')
            row.style.cssText = "display: flex; align-items: center; gap: 8px; margin-top: 10px;"

            const chk = document.createElement('input')
            chk.type = 'checkbox'
            chk.checked = props.followRotation
            chk.onchange = (e) => updateCallback('followRotation', e.target.checked)

            const label = document.createElement('label')
            label.textContent = "Mover con Rotación"
            label.style.color = "#ccc"
            label.style.fontSize = "11px"

            row.appendChild(chk)
            row.appendChild(label)
            container.appendChild(row)
        }

        // 5. Direction Line Visual (Optional in UI)
        if (this.game && this.game.sceneManager && props.direction !== undefined) {
            const row = document.createElement('div')
            row.style.cssText = "display: flex; align-items: center; gap: 8px; margin-top: 10px;"

            const btn = document.createElement('button')
            btn.textContent = "Visualizar Dirección"
            btn.style.cssText = "background: #333; border: 1px solid #555; color: white; padding: 4px 8px; cursor: pointer; font-size: 10px;"

            btn.onclick = () => {
                if (!props.direction) return
                const dir = new THREE.Vector3(props.direction.x, props.direction.y, props.direction.z)

                const arrow = new THREE.ArrowHelper(dir.normalize(), new THREE.Vector3(), 3, 0xff0000)
                this.game.sceneManager.scene.add(arrow)

                setTimeout(() => {
                    this.game.sceneManager.scene.remove(arrow)
                }, 2000)
            }

            row.appendChild(btn)
            container.appendChild(row)
        }
    }
}
