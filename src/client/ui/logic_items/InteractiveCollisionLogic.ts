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
            row.className = "vp-logic-field";

            const label = document.createElement('label')
            label.textContent = "Nombre"
            row.appendChild(label)

            const input = document.createElement('input')
            input.type = 'text'
            input.value = props.name
            input.className = "vp-input";
            input.onchange = (e) => updateCallback('name', e.target.value)
            row.appendChild(input)

            container.appendChild(row)
        }

        // Traversable
        if (props.isTraversable !== undefined) {
            const row = document.createElement('div')
            row.className = "vp-check-row";

            const chk = document.createElement('input')
            chk.type = "checkbox";
            chk.className = "vp-check";
            chk.checked = props.isTraversable
            chk.onchange = (e) => updateCallback('isTraversable', e.target.checked)

            const label = document.createElement('label')
            label.textContent = "Atravesable (Sin colisión)"

            row.appendChild(chk)
            row.appendChild(label)
            container.appendChild(row)
        }

        // Trigger on Touch
        if (props.triggerOnTouch !== undefined) {
            const row = document.createElement('div')
            row.className = "vp-check-row";

            const chk = document.createElement('input')
            chk.type = "checkbox";
            chk.className = "vp-check";
            chk.checked = props.triggerOnTouch
            chk.onchange = (e) => updateCallback('triggerOnTouch', e.target.checked)

            const label = document.createElement('label')
            label.textContent = "Disparar al Tocar"

            row.appendChild(chk)
            row.appendChild(label)
            container.appendChild(row)
        }

        // Trigger on Enter
        if (props.triggerOnEnter !== undefined) {
            const row = document.createElement('div')
            row.className = "vp-check-row";

            const chk = document.createElement('input')
            chk.type = "checkbox";
            chk.className = "vp-check";
            chk.checked = props.triggerOnEnter
            chk.onchange = (e) => updateCallback('triggerOnEnter', e.target.checked)

            const label = document.createElement('label')
            label.textContent = "Disparar al Entrar"

            row.appendChild(chk)
            row.appendChild(label)
            container.appendChild(row)
        }

        // Checkpoint
        if (props.isCheckpoint !== undefined) {
            const row = document.createElement('div')
            row.className = "vp-check-row";

            const chk = document.createElement('input')
            chk.type = "checkbox";
            chk.className = "vp-check";
            chk.checked = props.isCheckpoint
            chk.onchange = (e) => updateCallback('isCheckpoint', e.target.checked)

            const label = document.createElement('label')
            label.textContent = "Actuar como Checkpoint (Punto de Reaparición)"

            row.appendChild(chk)
            row.appendChild(label)
            container.appendChild(row)
        }

        // Kill Player / Trampa mortal
        if (props.killPlayer !== undefined) {
            const row = document.createElement('div')
            row.className = "vp-check-row";

            const chk = document.createElement('input')
            chk.type = "checkbox";
            chk.className = "vp-check";
            chk.checked = props.killPlayer
            chk.onchange = (e) => updateCallback('killPlayer', e.target.checked)

            const label = document.createElement('label')
            label.textContent = "Trampa Mortal (Eliminar Jugador - Causa Lógica)"

            row.appendChild(chk)
            row.appendChild(label)
            container.appendChild(row)
        }

        // Trap Message
        if (props.killPlayer && props.trapMessage !== undefined) {
            const row = document.createElement('div')
            row.className = "vp-logic-field";

            const label = document.createElement('label')
            label.textContent = "Mensaje de la Trampa"
            row.appendChild(label)

            const input = document.createElement('input')
            input.type = 'text'
            input.value = props.trapMessage
            input.className = "vp-input";
            input.onchange = (e) => updateCallback('trapMessage', e.target.value)
            row.appendChild(input)

            container.appendChild(row)
        }

        // Movement Speed
        if (props.speed !== undefined) {
            const row = document.createElement('div')
            row.className = "vp-logic-field";

            const label = document.createElement('label')
            label.textContent = "Velocidad Movimiento"
            row.appendChild(label)

            const input = document.createElement('input')
            input.type = 'number'
            input.step = '0.1'
            input.value = props.speed
            input.className = "vp-input";
            input.onchange = (e) => updateCallback('speed', parseFloat(e.target.value))
            row.appendChild(input)

            container.appendChild(row)
        }

        // Easing
        if (props.easing !== undefined) {
            const row = document.createElement('div')
            row.className = "vp-logic-field";

            const label = document.createElement('label')
            label.textContent = "Tipo de Movimiento"
            row.appendChild(label)

            const select = document.createElement('select')
            select.className = "vp-select";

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
            row.className = "vp-check-row";

            const chk = document.createElement('input')
            chk.type = "checkbox";
            chk.className = "vp-check";
            chk.checked = props.followRotation
            chk.onchange = (e) => updateCallback('followRotation', e.target.checked)

            const label = document.createElement('label')
            label.textContent = "Mover con Rotación"

            row.appendChild(chk)
            row.appendChild(label)
            container.appendChild(row)
        }

        // 5. Direction Line Visual (Optional in UI)
        if (this.game && this.game.sceneManager && props.direction !== undefined) {
            const row = document.createElement('div')
            row.className = "vp-logic-line";

            const btn = document.createElement('button')
            btn.textContent = "Visualizar Dirección"
            btn.className = "vp-btn vp-btn--sm vp-btn--secondary";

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
