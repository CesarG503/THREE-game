// @ts-nocheck
import { LogicItem } from "./LogicItem"

export class DianaLogic extends LogicItem {
    render(container, props, updateCallback) {
        if (!props) return

        // Name
        if (props.name !== undefined) {
            const row = document.createElement('div')
            row.className = "vp-logic-field";
            const label = document.createElement('label')
            label.textContent = "Nombre"
            row.appendChild(label)

            const input = document.createElement('input')
            input.type = 'text'
            input.value = props.name || ""
            input.className = "vp-input";
            input.onchange = (e) => updateCallback('name', e.target.value)
            row.appendChild(input)
            container.appendChild(row)
        }

        // Radius
        if (props.radius !== undefined) {
            const row = document.createElement('div')
            row.className = "vp-logic-field";
            const label = document.createElement('label')
            label.textContent = "Radio"
            row.appendChild(label)

            const input = document.createElement('input')
            input.type = 'number'
            input.step = '0.1'
            input.min = '0.1'
            input.value = props.radius
            input.className = "vp-input";
            input.onchange = (e) => {
                const val = parseFloat(e.target.value)
                updateCallback('radius', val)
            }
            row.appendChild(input)
            container.appendChild(row)
        }

        // Rings
        if (props.rings !== undefined) {
            const row = document.createElement('div')
            row.className = "vp-logic-field";
            const label = document.createElement('label')
            label.textContent = "Anillos"
            row.appendChild(label)

            const input = document.createElement('input')
            input.type = 'number'
            input.step = '1'
            input.min = '1'
            input.max = '10'
            input.value = props.rings
            input.className = "vp-input";
            input.onchange = (e) => {
                const val = parseInt(e.target.value)
                updateCallback('rings', val)
            }
            row.appendChild(input)
            container.appendChild(row)
        }

        // Base Damage
        if (props.baseDamage !== undefined) {
            const row = document.createElement('div')
            row.className = "vp-logic-field";
            const label = document.createElement('label')
            label.textContent = "Daño Base"
            row.appendChild(label)

            const input = document.createElement('input')
            input.type = 'number'
            input.step = '1'
            input.min = '0'
            input.value = props.baseDamage
            input.className = "vp-input";
            input.onchange = (e) => {
                const val = parseFloat(e.target.value)
                updateCallback('baseDamage', val)
            }
            row.appendChild(input)
            container.appendChild(row)
        }

        // Use Projectile Damage
        if (props.useProjectileDamage !== undefined) {
            const row = document.createElement('div')
            row.className = "vp-check-row";
            const chk = document.createElement('input')
            chk.type = "checkbox";
            chk.className = "vp-check";
            chk.checked = props.useProjectileDamage
            chk.onchange = (e) => updateCallback('useProjectileDamage', e.target.checked)

            const label = document.createElement('label')
            label.textContent = "Daño de Bala (Usar daño del arma)"

            row.appendChild(chk)
            row.appendChild(label)
            container.appendChild(row)
        }
    }
}
