// @ts-nocheck
import { LogicItem } from "./LogicItem"

export class DamageLogic extends LogicItem {
    render(container, props, updateCallback, showTitle = true) {
        if (!props) return;

        // Group container for damage controls
        const groupDiv = document.createElement('div');
        groupDiv.className = "vp-logic-stack";

        if (showTitle) {
            const title = document.createElement('div');
            title.textContent = "Controlador de daño";
            title.className = "vp-logic-heading";
            groupDiv.appendChild(title);
        }

        // Checkbox: enableDamage
        const enableRow = document.createElement('div');
        enableRow.className = "vp-check-row";
        const enableChk = document.createElement('input');
        enableChk.type = "checkbox";
        enableChk.className = "vp-check";
        enableChk.checked = !!props.enableDamage;
        enableChk.onchange = (e) => {
            const checked = e.target.checked;
            updateCallback('enableDamage', checked);
            
            // Populate defaults if enabling
            if (checked) {
                if (props.damage === undefined) updateCallback('damage', 10);
                if (props.instantKill === undefined) updateCallback('instantKill', false);
                if (props.percentDamage === undefined) updateCallback('percentDamage', 0);
                if (props.maxDamage === undefined) updateCallback('maxDamage', 100);
                if (props.damageStopLimit === undefined) updateCallback('damageStopLimit', 0);
                if (props.damageCooldown === undefined) updateCallback('damageCooldown', 1.0);
                if (props.accumulatedDamage === undefined) updateCallback('accumulatedDamage', 0);
                if (props.enableKnockback === undefined) updateCallback('enableKnockback', false);
                if (props.knockbackForce === undefined) updateCallback('knockbackForce', 15);
                if (props.knockbackDirection === undefined) updateCallback('knockbackDirection', 'automatic');
            }
        };

        const enableLabel = document.createElement('label');
        enableLabel.textContent = "Habilitar Daño";
        enableLabel.onclick = () => enableChk.click();

        enableRow.appendChild(enableChk);
        enableRow.appendChild(enableLabel);
        groupDiv.appendChild(enableRow);

        if (props.enableDamage) {
            const contentDiv = document.createElement('div');
            contentDiv.className = "vp-logic-stack";

            // Name field (if name property exists)
            if (props.name !== undefined) {
                const nameRow = document.createElement('div');
                nameRow.className = "vp-logic-field";
                const nameLabel = document.createElement('label');
                nameLabel.textContent = "Nombre";
                const nameInput = document.createElement('input');
                nameInput.type = 'text';
                nameInput.value = props.name || "";
                nameInput.className = "vp-input";
                nameInput.onchange = (e) => updateCallback('name', e.target.value);
                nameRow.appendChild(nameLabel);
                nameRow.appendChild(nameInput);
                contentDiv.appendChild(nameRow);
            }

            // 1. Damage input
            const dRow = document.createElement('div');
            dRow.className = "vp-logic-field";
            const dLabel = document.createElement('label');
            dLabel.textContent = "Daño Base";
            const dInput = document.createElement('input');
            dInput.type = 'number';
            dInput.min = '0';
            dInput.value = props.damage !== undefined ? props.damage : 10;
            dInput.className = "vp-input";
            dInput.onchange = (e) => updateCallback('damage', parseFloat(e.target.value) || 0);
            dRow.appendChild(dLabel);
            dRow.appendChild(dInput);
            contentDiv.appendChild(dRow);

            // 2. Percent Damage
            const pdRow = document.createElement('div');
            pdRow.className = "vp-logic-field";
            const pdLabel = document.createElement('label');
            pdLabel.textContent = "Daño Porcentual (%)";
            const pdInput = document.createElement('input');
            pdInput.type = 'number';
            pdInput.min = '0';
            pdInput.max = '100';
            pdInput.value = props.percentDamage !== undefined ? props.percentDamage : 0;
            pdInput.className = "vp-input";
            pdInput.onchange = (e) => updateCallback('percentDamage', parseFloat(e.target.value) || 0);
            pdRow.appendChild(pdLabel);
            pdRow.appendChild(pdInput);
            contentDiv.appendChild(pdRow);

            // 3. Instant Kill Checkbox
            const ikRow = document.createElement('div');
            ikRow.className = "vp-check-row";
            const ikChk = document.createElement('input');
            ikChk.type = "checkbox";
            ikChk.className = "vp-check";
            ikChk.checked = !!props.instantKill;
            ikChk.onchange = (e) => updateCallback('instantKill', e.target.checked);
            const ikLabel = document.createElement('label');
            ikLabel.textContent = "Muerte Instantánea";
            ikLabel.onclick = () => ikChk.click();
            ikRow.appendChild(ikChk);
            ikRow.appendChild(ikLabel);
            contentDiv.appendChild(ikRow);

            // 4. Max Damage Limit
            const mdRow = document.createElement('div');
            mdRow.className = "vp-logic-field";
            const mdLabel = document.createElement('label');
            mdLabel.textContent = "Límite Máximo Daño (por golpe)";
            const mdInput = document.createElement('input');
            mdInput.type = 'number';
            mdInput.min = '0';
            mdInput.value = props.maxDamage !== undefined ? props.maxDamage : 100;
            mdInput.className = "vp-input";
            mdInput.onchange = (e) => updateCallback('maxDamage', parseFloat(e.target.value) || 0);
            mdRow.appendChild(mdLabel);
            mdRow.appendChild(mdInput);
            contentDiv.appendChild(mdRow);

            // 5. Cooldown
            const cdRow = document.createElement('div');
            cdRow.className = "vp-logic-field";
            const cdLabel = document.createElement('label');
            cdLabel.textContent = "Intervalo Cooldown (s)";
            const cdInput = document.createElement('input');
            cdInput.type = 'number';
            cdInput.step = '0.1';
            cdInput.min = '0.05';
            cdInput.value = props.damageCooldown !== undefined ? props.damageCooldown : 1.0;
            cdInput.className = "vp-input";
            cdInput.onchange = (e) => updateCallback('damageCooldown', parseFloat(e.target.value) || 1.0);
            cdRow.appendChild(cdLabel);
            cdRow.appendChild(cdInput);
            contentDiv.appendChild(cdRow);

            // 6. Checkbox: Enable Damage Stop Limit
            const eslRow = document.createElement('div');
            eslRow.className = "vp-check-row";
            const eslChk = document.createElement('input');
            eslChk.type = "checkbox";
            eslChk.className = "vp-check";
            eslChk.checked = !!props.enableDamageStopLimit;
            eslChk.onchange = (e) => {
                updateCallback('enableDamageStopLimit', e.target.checked);
            };
            const eslLabel = document.createElement('label');
            eslLabel.textContent = "Habilitar Límite de Daño (Stop)";
            eslLabel.onclick = () => eslChk.click();
            eslRow.appendChild(eslChk);
            eslRow.appendChild(eslLabel);
            contentDiv.appendChild(eslRow);

            // 6b. Stop Limit Value Input
            if (props.enableDamageStopLimit) {
                const slRow = document.createElement('div');
                slRow.className = "vp-logic-field";
                const slLabel = document.createElement('label');
                slLabel.textContent = "Límite Daño Acumulado";
                const slInput = document.createElement('input');
                slInput.type = 'number';
                slInput.min = '1';
                slInput.placeholder = "Ej: 100";
                slInput.value = props.damageStopLimit !== undefined ? props.damageStopLimit : 100;
                slInput.className = "vp-input";
                slInput.onchange = (e) => {
                    const val = e.target.value;
                    updateCallback('damageStopLimit', parseFloat(val) || 100);
                };
                slRow.appendChild(slLabel);
                slRow.appendChild(slInput);
                contentDiv.appendChild(slRow);
            }

            // 7. Accumulated Damage Display & Reset
            const acRow = document.createElement('div');
            acRow.className = "vp-logic-line";
            const acText = document.createElement('span');
            acText.textContent = `Daño total hecho: ${props.accumulatedDamage || 0}`;
            acText.className = "vp-logic-note";
            this.accumulatedDamageTextSpan = acText;
            const acBtn = document.createElement('button');
            acBtn.textContent = "Reset";
            acBtn.type = "button";
            acBtn.className = "vp-btn vp-btn--xs vp-btn--secondary";
            acBtn.onclick = (e) => {
                e.preventDefault();
                updateCallback('accumulatedDamage', 0);
                acText.textContent = `Daño total hecho: 0`;
            };
            acRow.appendChild(acText);
            acRow.appendChild(acBtn);
            contentDiv.appendChild(acRow);

            // 8. Knockback Toggle
            const kbRow = document.createElement('div');
            kbRow.className = "vp-check-row";
            const kbChk = document.createElement('input');
            kbChk.type = "checkbox";
            kbChk.className = "vp-check";
            kbChk.checked = !!props.enableKnockback;
            kbChk.onchange = (e) => updateCallback('enableKnockback', e.target.checked);
            const kbLabel = document.createElement('label');
            kbLabel.textContent = "Activar Retroceso (Knockback)";
            kbLabel.onclick = () => kbChk.click();
            kbRow.appendChild(kbChk);
            kbRow.appendChild(kbLabel);
            contentDiv.appendChild(kbRow);

            if (props.enableKnockback) {
                const kbContent = document.createElement('div');
                kbContent.className = "vp-logic-stack";

                // Knockback Force
                const kfRow = document.createElement('div');
                kfRow.className = "vp-logic-field";
                const kfLabel = document.createElement('label');
                kfLabel.textContent = "Fuerza de Retroceso";
                const kfInput = document.createElement('input');
                kfInput.type = 'number';
                kfInput.min = '0';
                kfInput.value = props.knockbackForce !== undefined ? props.knockbackForce : 15;
                kfInput.className = "vp-input";
                kfInput.onchange = (e) => updateCallback('knockbackForce', parseFloat(e.target.value) || 0);
                kfRow.appendChild(kfLabel);
                kfRow.appendChild(kfInput);
                kbContent.appendChild(kfRow);

                // Knockback Direction Type
                const kdRow = document.createElement('div');
                kdRow.className = "vp-logic-field";
                const kdLabel = document.createElement('label');
                kdLabel.textContent = "Dirección de Retroceso";
                const kdSelect = document.createElement('select');
                kdSelect.className = "vp-select";
                const options = [
                    { value: "automatic", label: "Automático (Opuesto a colisión)" },
                    { value: "upward", label: "Solo hacia Arriba" },
                    { value: "away", label: "Alejar del centro" },
                    { value: "backward", label: "Empujar hacia atrás" }
                ];
                options.forEach(opt => {
                    const o = document.createElement('option');
                    o.value = opt.value;
                    o.textContent = opt.label;
                    if (props.knockbackDirection === opt.value) o.selected = true;
                    kdSelect.appendChild(o);
                });
                kdSelect.onchange = (e) => updateCallback('knockbackDirection', e.target.value);
                kdRow.appendChild(kdLabel);
                kdRow.appendChild(kdSelect);
                kbContent.appendChild(kdRow);

                contentDiv.appendChild(kbContent);
            }

            groupDiv.appendChild(contentDiv);
        }

        container.appendChild(groupDiv);
    }

    updateAccumulatedDamageDisplay(props) {
        if (this.accumulatedDamageTextSpan && document.body.contains(this.accumulatedDamageTextSpan) && props) {
            const val = props.accumulatedDamage || 0;
            this.accumulatedDamageTextSpan.textContent = `Daño total hecho: ${val}`;
        }
    }
}
