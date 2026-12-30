import { createVpIcon, type VpIconName } from '@viper/ui-engine/core';
import {
  applyVpItemAccent,
  createVpButton,
  createVpCallout,
  injectVpSystemStyles,
} from '@viper/ui-components';
import { GRAVITY_ORIENTATION_OPTIONS } from '../../utils/GravityOrientation';
import { MOTORBIKE_FIELDS, normalizeMotorbikeSettings } from '../../vehicles/MotorbikeSettings';
import { SectionedItemEditor, SECTION_ICONS, type EditorSectionDef } from '../components/SectionedItemEditor';

export interface MotorbikeBuiltSections {
  section2Seats: HTMLElement;
  section3: HTMLElement;
  section4: HTMLElement;
  section5: HTMLElement;
  section6: HTMLElement;
  section7: HTMLElement;
  section8: HTMLElement;
  section9Score: HTMLElement;
}

/** Used by both the library draft and the placed-object inspector. */
export class MotorbikeLogic {
  /**
   * Builds the individual DOM containers and control bindings for vehicle sections 2 to 9.
   * Can be combined with Appearance and Dimension controls in ConstructionMenu.
   */
  public buildSections(props: any, update: (key: string, value: number | boolean | string) => void): MotorbikeBuiltSections {
    injectVpSystemStyles();
    const settings = normalizeMotorbikeSettings(props);
    const inputs = new Map<string, HTMLInputElement>();

    const makeHeading = (text: string, icon?: VpIconName, accent?: string) => {
      const heading = document.createElement('div');
      heading.className = 'vp-veh-heading';
      if (accent) applyVpItemAccent(heading, accent);
      if (icon) heading.appendChild(createVpIcon(icon, { size: 15 }));
      const span = document.createElement('span');
      span.textContent = text;
      heading.appendChild(span);
      return heading;
    };

    const makeHint = (text: string, tone: 'accent' | 'warning' | 'danger' | 'success' = 'accent') => {
      const callout = createVpCallout({ text, tone });
      callout.classList.add('vp-veh-hint');
      return callout;
    };

    const makeCheckbox = (label: string, checked: boolean, onChange: (val: boolean) => void, icon?: VpIconName, accent?: string) => {
      const lbl = document.createElement('label');
      lbl.className = 'vp-check-row vp-veh-check';
      if (accent) applyVpItemAccent(lbl, accent);

      const input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'vp-check';
      input.checked = checked;
      input.onchange = () => onChange(input.checked);

      const textWrap = document.createElement('span');
      textWrap.className = 'vp-veh-check-label';
      if (icon) textWrap.appendChild(createVpIcon(icon, { size: 15 }));
      const textSpan = document.createElement('span');
      textSpan.textContent = label;
      textWrap.appendChild(textSpan);

      lbl.append(input, textWrap);
      return { container: lbl, input };
    };

    const makeSelectField = (
      labelText: string,
      options: Array<[string, string]>,
      value: string,
      onChange: (val: string) => void,
    ) => {
      const label = document.createElement('label');
      label.className = 'vp-veh-field';
      label.textContent = labelText;

      const select = document.createElement('select');
      select.className = 'vp-select';
      for (const [val, txt] of options) {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = txt;
        select.appendChild(opt);
      }
      select.value = value;
      select.onchange = () => onChange(select.value);
      label.appendChild(select);
      return { label, select };
    };

    const makeColorRow = (labelText: string, value: string, onChange: (val: string) => void, accent?: string) => {
      const row = document.createElement('label');
      row.className = 'vp-veh-color-row';
      if (accent) applyVpItemAccent(row, accent);

      const span = document.createElement('span');
      span.textContent = labelText;

      const input = document.createElement('input');
      input.type = 'color';
      input.className = 'vp-color';
      input.value = value;
      input.onchange = () => onChange(input.value);

      row.append(span, input);
      return { row, input };
    };

    const createField = (key: string, targetContainer: HTMLElement) => {
      const field = MOTORBIKE_FIELDS.find(f => f.key === key);
      if (!field) return null;
      const label = document.createElement('label');
      label.className = 'vp-veh-field';
      label.textContent = field.label;

      const input = document.createElement('input');
      input.type = 'number';
      input.className = 'vp-input';
      input.min = String(field.min);
      input.max = String(field.max);
      input.step = String(field.step);
      input.value = String(normalizeMotorbikeSettings(props)[field.key]);
      input.onchange = () => {
        if (input.value.trim() === '' || !Number.isFinite(input.valueAsNumber)) {
          input.value = String(normalizeMotorbikeSettings(props)[field.key]);
          return;
        }
        const normalized = normalizeMotorbikeSettings({ ...props, [field.key]: input.valueAsNumber });
        for (const definition of MOTORBIKE_FIELDS) {
          if (props[definition.key] !== normalized[definition.key]) update(definition.key, normalized[definition.key]);
          const control = inputs.get(definition.key);
          if (control) control.value = String(normalized[definition.key]);
        }
      };
      inputs.set(field.key, input);
      label.appendChild(input);
      targetContainer.appendChild(label);
      return { label, input };
    };

    // ==========================================
    // SECCIÓN 2: Asientos (Geometría complementaria)
    // ==========================================
    const section2Seats = document.createElement('div');
    section2Seats.className = 'vp-veh-section vp-veh-card';
    applyVpItemAccent(section2Seats, 'var(--vp-amber)');
    section2Seats.appendChild(makeHeading('Posición de Asientos y Alturas', 'users', 'var(--vp-amber)'));
    createField('seatHeight', section2Seats);
    createField('seatOffsetZ', section2Seats);
    createField('passengerSeatHeight', section2Seats);
    createField('passengerSeatOffsetZ', section2Seats);

    // ==========================================
    // SECCIÓN 3: Conducción y rendimiento
    // ==========================================
    const section3 = document.createElement('div');
    section3.className = 'vp-veh-section vp-veh-card';
    applyVpItemAccent(section3, 'var(--vp-cyan)');
    createField('maxSpeed', section3);
    createField('reverseSpeed', section3);
    createField('acceleration', section3);
    createField('braking', section3);
    createField('turnSpeed', section3);
    createField('driftTurnMultiplier', section3);
    createField('driftBrakeMultiplier', section3);
    createField('driftMarkDuration', section3);
    createField('stationaryTurnSpeed', section3);

    // ==========================================
    // SECCIÓN 4: Asientos y controles
    // ==========================================
    const section4 = document.createElement('div');
    section4.className = 'vp-veh-section vp-veh-card';
    applyVpItemAccent(section4, 'var(--vp-purple)');

    const twoSeatsCb = makeCheckbox('Modo de dos asientos (permite pasajero)', settings.twoSeatsEnabled, (val) => {
      update('twoSeatsEnabled', val);
    }, 'users', 'var(--vp-purple)');
    section4.appendChild(twoSeatsCb.container);

    createField('riderLean', section4);
    createField('maxLean', section4);
    createField('holdTime', section4);
    createField('dismountFallSpeed', section4);

    const controlsHint = makeHint('Controles: F para subir / bajar · R cambiar asiento · W/S acelerar / reversa · A/D girar · Shift freno / drift con marcas · Espacio saltar (o jetpack si está equipado) · Con moto detenida: Shift + A/D gira en el sitio. Pasajero puede disparar y construir; Mayús + R recarga/rota.');
    section4.appendChild(controlsHint);

    // ==========================================
    // SECCIÓN 5: Física, gravedad y estabilidad
    // ==========================================
    const section5 = document.createElement('div');
    section5.className = 'vp-veh-section vp-veh-card';
    applyVpItemAccent(section5, 'var(--vp-green)');

    const stabilizeCb = makeCheckbox('Estabilización automática al tocar el suelo', settings.autoStabilize, (val) => {
      update('autoStabilize', val);
    }, 'shield', 'var(--vp-green)');
    section5.appendChild(stabilizeCb.container);

    const landingCb = makeCheckbox('Aterrizaje asistido con Shift en el aire', settings.landingAssistEnabled, (val) => {
      update('landingAssistEnabled', val);
      landingMode.disabled = !val;
    }, 'ascent', 'var(--vp-green)');
    section5.appendChild(landingCb.container);

    const landingField = makeSelectField(
      'Cuándo permitir la ayuda con Shift:',
      [
        ['any-airborne', 'En cualquier salto o caída libre'],
        ['inverted-detach', 'Solo al soltarse de una superficie de cabeza'],
      ],
      settings.landingAssistMode,
      (val) => update('landingAssistMode', val),
    );
    const landingMode = landingField.select;
    landingMode.disabled = !landingCb.input.checked;
    section5.appendChild(landingField.label);

    const gravityField = makeSelectField(
      'Eje de gravedad inicial:',
      [
        ['inherit', 'Gravedad del jugador al colocar'],
        ...GRAVITY_ORIENTATION_OPTIONS.map((entry): [string, string] => [entry.value, entry.label]),
      ],
      settings.gravityOrientation,
      (val) => update('gravityOrientation', val),
    );
    section5.appendChild(gravityField.label);

    createField('jumpForce', section5);
    createField('jumpCooldown', section5);

    const recoveryHint = makeHint('Estabilización: mantiene la moto nivelada. Si se desactiva, un vuelco te desmonta y F la pone de pie. Shift asistido te permite orientar la moto en el aire hacia la superficie de apoyo.', 'success');
    section5.appendChild(recoveryHint);

    // ==========================================
    // SECCIÓN 6: Durabilidad y daños
    // ==========================================
    const section6 = document.createElement('div');
    section6.className = 'vp-veh-section';
    applyVpItemAccent(section6, 'var(--vp-danger)');

    const durabilityCb = makeCheckbox('Activar durabilidad (en 0 la moto queda averiada)', settings.durabilityEnabled, (val) => {
      update('durabilityEnabled', val);
      refreshDurability();
    }, 'shield', 'var(--vp-indigo)');
    section6.appendChild(durabilityCb.container);

    const durabilitySettings = document.createElement('div');
    durabilitySettings.className = 'vp-veh-subgroup';
    applyVpItemAccent(durabilitySettings, 'var(--vp-indigo)');
    createField('maxDurability', durabilitySettings);
    createField('durability', durabilitySettings);
    section6.appendChild(durabilitySettings);

    const penaltyCb = makeCheckbox('Daño por caída y al bajar a alta velocidad', settings.dismountPenaltyEnabled, (val) => {
      update('dismountPenaltyEnabled', val);
      refreshPenalty();
    }, 'warning', 'var(--vp-amber)');
    section6.appendChild(penaltyCb.container);

    const crashSettings = document.createElement('div');
    crashSettings.className = 'vp-veh-subgroup';
    applyVpItemAccent(crashSettings, 'var(--vp-amber)');
    const crashModeField = makeSelectField(
      'Tipo de cálculo del daño por caída:',
      [
        ['percent', 'Porcentaje de durabilidad máxima'],
        ['fixed', 'Cantidad fija de puntos'],
      ],
      settings.crashDamageMode,
      () => {},
    );
    const crashMode = crashModeField.select;
    crashSettings.appendChild(crashModeField.label);

    createField('crashDamagePercent', crashSettings);
    createField('crashDamageFixed', crashSettings);
    createField('dismountDamagePercent', crashSettings);
    section6.appendChild(crashSettings);

    const explosionCb = makeCheckbox('Daño por explosión al llegar a 0 de durabilidad', settings.explosionDamageEnabled, (val) => {
      update('explosionDamageEnabled', val);
      refreshDurability();
    }, 'fire', 'var(--vp-danger)');
    section6.appendChild(explosionCb.container);

    const explosionSettings = document.createElement('div');
    explosionSettings.className = 'vp-veh-subgroup';
    applyVpItemAccent(explosionSettings, 'var(--vp-danger)');
    createField('explosionDamage', explosionSettings);
    createField('explosionRadius', explosionSettings);
    section6.appendChild(explosionSettings);

    const crashHint = makeHint('Al activar el daño por caída, los choques fuertes a alta velocidad o vuelcos dañan tanto la moto como al jugador que la conduce.', 'danger');
    section6.appendChild(crashHint);

    // ==========================================
    // SECCIÓN 7: Jetpack y combustible
    // ==========================================
    const section7 = document.createElement('div');
    section7.className = 'vp-veh-section vp-veh-card';
    applyVpItemAccent(section7, 'var(--vp-indigo)');
    createField('jetpackAccelerationBonus', section7);
    createField('jetpackMaxSpeedBonus', section7);
    createField('maxConsumableUse', section7);
    createField('consumableUse', section7);
    createField('fuelConsumption', section7);
    const fuelHint = makeHint('El combustible se consume progresivamente al acelerar. Si el conductor tiene un jetpack equipado, mantener Espacio consume combustible del jetpack e impulsa la moto hacia el frente.');
    section7.appendChild(fuelHint);

    // ==========================================
    // SECCIÓN 8: Efectos visuales y velocidad
    // ==========================================
    const section8 = document.createElement('div');
    section8.className = 'vp-veh-section';
    applyVpItemAccent(section8, 'var(--vp-cyan)');

    // 8.1 Speed lines
    const speedEffectCb = makeCheckbox('Efecto de velocidad en pantalla (Speed Lines y FOV)', settings.speedEffectEnabled, (val) => {
      update('speedEffectEnabled', val);
      refreshSpeedEffect();
    }, 'bolt', 'var(--vp-cyan)');
    section8.appendChild(speedEffectCb.container);

    const speedEffectSettings = document.createElement('div');
    speedEffectSettings.className = 'vp-veh-subgroup';
    applyVpItemAccent(speedEffectSettings, 'var(--vp-cyan)');
    section8.appendChild(speedEffectSettings);

    const colorRowCtrl = makeColorRow(
      'Color de las líneas en pantalla:',
      settings.speedEffectColor || '#d4ecff',
      (val) => update('speedEffectColor', val),
      'var(--vp-cyan)',
    );
    const colorInput = colorRowCtrl.input;
    speedEffectSettings.appendChild(colorRowCtrl.row);

    createField('speedEffectThreshold', speedEffectSettings);
    createField('speedEffectMax', speedEffectSettings);
    createField('speedEffectLines', speedEffectSettings);
    createField('speedEffectFovBonus', speedEffectSettings);
    createField('speedEffectOpacity', speedEffectSettings);

    // 8.2 Estelas 3D
    const speedTrailsCb = makeCheckbox('Estelas 3D en vehículo y personaje (visibles por otros)', settings.speedTrailsEnabled, (val) => {
      update('speedTrailsEnabled', val);
      refreshSpeedEffect();
    }, 'sparkles', 'var(--vp-cyan)');
    speedEffectSettings.appendChild(speedTrailsCb.container);

    const trailsColorCtrl = makeColorRow(
      'Color de las estelas 3D:',
      settings.speedTrailsColor || settings.speedEffectColor || '#d4ecff',
      (val) => update('speedTrailsColor', val),
      'var(--vp-cyan)',
    );
    const trailsColorRow = trailsColorCtrl.row;
    const trailsColorInput = trailsColorCtrl.input;
    speedEffectSettings.appendChild(trailsColorRow);

    createField('speedTrailsCount', speedEffectSettings);
    createField('speedTrailsLength', speedEffectSettings);
    createField('speedTrailsWidth', speedEffectSettings);

    const speedTrailsDynamicCb = makeCheckbox('Ráfagas dinámicas (desactivado: estelas fijas)', settings.speedTrailsDynamic, (val) => {
      update('speedTrailsDynamic', val);
      refreshSpeedEffect();
    }, 'shuffle', 'var(--vp-purple)');
    speedEffectSettings.appendChild(speedTrailsDynamicCb.container);
    createField('speedTrailsInterval', speedEffectSettings);

    const speedTrailsCustomSpeedCb = makeCheckbox('Rango de velocidad independiente para estelas', settings.speedTrailsCustomSpeed, (val) => {
      update('speedTrailsCustomSpeed', val);
      refreshSpeedEffect();
    }, 'clock', 'var(--vp-indigo)');
    speedEffectSettings.appendChild(speedTrailsCustomSpeedCb.container);
    createField('speedTrailsThreshold', speedEffectSettings);
    createField('speedTrailsMax', speedEffectSettings);

    // 8.3 Muro Tron
    const tronWallCb = makeCheckbox('Muro de luz temporal (estilo Tron)', settings.tronWallEnabled, (val) => {
      update('tronWallEnabled', val);
      refreshTronWall();
    }, 'bolt', 'var(--vp-indigo)');
    section8.appendChild(tronWallCb.container);

    const tronWallSettings = document.createElement('div');
    tronWallSettings.className = 'vp-veh-subgroup';
    applyVpItemAccent(tronWallSettings, 'var(--vp-indigo)');
    section8.appendChild(tronWallSettings);

    const tronColorCtrl = makeColorRow(
      'Color del muro de luz:',
      settings.tronWallColor || '#00f0ff',
      (val) => update('tronWallColor', val),
      'var(--vp-indigo)',
    );
    const tronColorInput = tronColorCtrl.input;
    tronWallSettings.appendChild(tronColorCtrl.row);

    const tronCollisionCb = makeCheckbox('Colisión física sólida (bloquea paso)', settings.tronWallCollision, (val) => {
      update('tronWallCollision', val);
      refreshTronWall();
    }, 'shield', 'var(--vp-indigo)');
    tronWallSettings.appendChild(tronCollisionCb.container);

    const tronAnimField = makeSelectField(
      'Animación de salida:',
      [
        ['grow', 'Elevación progresiva (crece)'],
        ['instant', 'Aparición directa (completa)'],
      ],
      settings.tronWallAnimMode || 'grow',
      (val) => update('tronWallAnimMode', val),
    );
    const tronAnimSelect = tronAnimField.select;
    tronWallSettings.appendChild(tronAnimField.label);

    createField('tronWallHeight', tronWallSettings);
    createField('tronWallDuration', tronWallSettings);
    createField('tronWallSinkDuration', tronWallSettings);
    createField('tronWallMinSpeed', tronWallSettings);

    // 8.4 Controlador de Daño del Muro Tron
    const tronDmgGroup = document.createElement('div');
    tronDmgGroup.className = 'vp-veh-damage-group';
    tronWallSettings.appendChild(tronDmgGroup);

    tronDmgGroup.appendChild(makeHeading('Controlador de Daño del Muro Tron', 'fire', 'var(--vp-danger)'));

    const tronDmgEnableCb = makeCheckbox('Habilitar Daño por Colisión', settings.tronWallDamageEnabled, (val) => {
      update('tronWallDamageEnabled', val);
      tronDmgContent.style.display = (tronWallCb.input.checked && val) ? 'flex' : 'none';
    }, 'warning', 'var(--vp-danger)');
    tronDmgGroup.appendChild(tronDmgEnableCb.container);

    const tronDmgContent = document.createElement('div');
    tronDmgContent.className = 'vp-veh-subgroup';
    applyVpItemAccent(tronDmgContent, 'var(--vp-danger)');
    tronDmgGroup.appendChild(tronDmgContent);

    // Targets
    const targetsRow = document.createElement('div');
    targetsRow.className = 'vp-veh-card';
    applyVpItemAccent(targetsRow, 'var(--vp-danger)');
    const targetTitle = document.createElement('span');
    targetTitle.className = 'vp-veh-targets-label';
    targetTitle.textContent = 'Objetivos afectados:';
    targetsRow.appendChild(targetTitle);

    const dmgPlayersCb = makeCheckbox('Dañar Jugadores (Personajes)', settings.tronWallDamagePlayers, (v) => update('tronWallDamagePlayers', v), 'user', 'var(--vp-danger)');
    const dmgVehiclesCb = makeCheckbox('Dañar Vehículos (Durabilidad)', settings.tronWallDamageVehicles, (v) => update('tronWallDamageVehicles', v), 'bolt', 'var(--vp-danger)');
    targetsRow.append(dmgPlayersCb.container, dmgVehiclesCb.container);
    tronDmgContent.appendChild(targetsRow);

    // Daño base y porcentual
    const makeDmgNumInput = (labelText: string, val: number, onChange: (v: number) => void, min = 0, max?: number, step = 1) => {
      const wrap = document.createElement('label');
      wrap.className = 'vp-veh-field';
      wrap.textContent = labelText;
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.className = 'vp-input';
      inp.min = String(min);
      if (max !== undefined) inp.max = String(max);
      inp.step = String(step);
      inp.value = String(val);
      inp.onchange = () => onChange(parseFloat(inp.value) || 0);
      wrap.appendChild(inp);
      return { wrap, inp };
    };

    const baseDmgInput = makeDmgNumInput('Daño Base:', settings.tronWallDamage, (v) => update('tronWallDamage', Math.max(0, v)));
    tronDmgContent.appendChild(baseDmgInput.wrap);

    const pctDmgInput = makeDmgNumInput('Daño Porcentual (%):', settings.tronWallPercentDamage, (v) => update('tronWallPercentDamage', Math.max(0, Math.min(100, v))), 0, 100);
    tronDmgContent.appendChild(pctDmgInput.wrap);

    const ikCb = makeCheckbox('Muerte Instantánea', settings.tronWallInstantKill, (v) => update('tronWallInstantKill', v), 'error', 'var(--vp-danger)');
    tronDmgContent.appendChild(ikCb.container);

    const maxDmgInput = makeDmgNumInput('Límite Máximo Daño (por golpe):', settings.tronWallMaxDamage, (v) => update('tronWallMaxDamage', Math.max(1, v)), 1);
    tronDmgContent.appendChild(maxDmgInput.wrap);

    const cdDmgInput = makeDmgNumInput('Intervalo Cooldown (s):', settings.tronWallDamageCooldown, (v) => update('tronWallDamageCooldown', Math.max(0.05, v)), 0.05, undefined, 0.1);
    tronDmgContent.appendChild(cdDmgInput.wrap);

    // Stop limit
    const slCheckCb = makeCheckbox('Límite de Daño Total Acumulado (Stop)', settings.tronWallEnableDamageStopLimit, (v) => {
      update('tronWallEnableDamageStopLimit', v);
      slInputRow.style.display = v ? 'flex' : 'none';
    }, 'stop', 'var(--vp-amber)');
    tronDmgContent.appendChild(slCheckCb.container);

    const slInput = makeDmgNumInput('Límite Daño Acumulado:', settings.tronWallDamageStopLimit, (v) => update('tronWallDamageStopLimit', Math.max(1, v)), 1);
    const slInputRow = slInput.wrap;
    slInputRow.style.display = slCheckCb.input.checked ? 'flex' : 'none';
    tronDmgContent.appendChild(slInputRow);

    // Total damage & reset
    const accRow = document.createElement('div');
    accRow.className = 'vp-veh-stat-row';
    const accText = document.createElement('span');
    accText.textContent = `Daño total hecho: ${settings.tronWallAccumulatedDamage || 0}`;
    const accBtn = createVpButton({
      label: 'Reset',
      icon: 'restart',
      variant: 'secondary',
      size: 'xs',
      onClick: (e) => {
        e.preventDefault();
        update('tronWallAccumulatedDamage', 0);
        accText.textContent = 'Daño total hecho: 0';
      },
    });
    accRow.append(accText, accBtn);
    tronDmgContent.appendChild(accRow);

    // Knockback
    const kbCheckCb = makeCheckbox('Activar Retroceso (Knockback)', settings.tronWallEnableKnockback, (v) => {
      update('tronWallEnableKnockback', v);
      kbInputRow.style.display = v ? 'flex' : 'none';
    }, 'moveHorizontal', 'var(--vp-amber)');
    tronDmgContent.appendChild(kbCheckCb.container);

    const kbInput = makeDmgNumInput('Fuerza de Retroceso:', settings.tronWallKnockbackForce, (v) => update('tronWallKnockbackForce', Math.max(0, v)), 0);
    const kbInputRow = kbInput.wrap;
    kbInputRow.style.display = kbCheckCb.input.checked ? 'flex' : 'none';
    tronDmgContent.appendChild(kbInputRow);

    // Refresh Handlers
    const refreshCrash = () => {
      crashMode.disabled = !penaltyCb.input.checked || !durabilityCb.input.checked;
      for (const [key, mode] of [['crashDamagePercent', 'percent'], ['crashDamageFixed', 'fixed']]) {
        const input = inputs.get(key);
        if (input) {
          input.disabled = crashMode.disabled || crashMode.value !== mode;
          input.parentElement!.style.display = crashMode.value === mode ? 'flex' : 'none';
        }
      }
    };
    crashMode.onchange = () => { update('crashDamageMode', crashMode.value); refreshCrash(); };

    const refreshPenalty = () => {
      refreshCrash();
      for (const key of ['dismountFallSpeed', 'dismountDamagePercent']) {
        const input = inputs.get(key);
        if (input) input.disabled = !penaltyCb.input.checked;
      }
    };

    const refreshDurability = () => {
      refreshCrash();
      explosionCb.input.disabled = !durabilityCb.input.checked;
      for (const key of ['explosionDamage', 'explosionRadius']) {
        const input = inputs.get(key);
        if (input) input.disabled = !durabilityCb.input.checked || !explosionCb.input.checked;
      }
      for (const key of ['maxDurability', 'durability']) {
        const input = inputs.get(key);
        if (input) input.disabled = !durabilityCb.input.checked;
      }
    };

    const refreshSpeedEffect = () => {
      speedEffectSettings.style.display = speedEffectCb.input.checked ? 'flex' : 'none';
      colorInput.disabled = !speedEffectCb.input.checked;
      speedTrailsCb.input.disabled = !speedEffectCb.input.checked;
      const trailsActive = speedEffectCb.input.checked && speedTrailsCb.input.checked;
      speedTrailsDynamicCb.input.disabled = !trailsActive;
      speedTrailsCustomSpeedCb.input.disabled = !trailsActive;
      trailsColorInput.disabled = !trailsActive;
      trailsColorRow.style.display = trailsActive ? 'flex' : 'none';
      speedTrailsDynamicCb.container.style.display = trailsActive ? 'flex' : 'none';
      speedTrailsCustomSpeedCb.container.style.display = trailsActive ? 'flex' : 'none';

      const trailFields = ['speedTrailsCount', 'speedTrailsLength', 'speedTrailsWidth'];
      for (const key of trailFields) {
        const inp = inputs.get(key);
        if (inp) {
          inp.disabled = !trailsActive;
          inp.parentElement!.style.display = trailsActive ? 'flex' : 'none';
        }
      }

      const intervalInp = inputs.get('speedTrailsInterval');
      if (intervalInp) {
        const show = trailsActive && speedTrailsDynamicCb.input.checked;
        intervalInp.disabled = !show;
        intervalInp.parentElement!.style.display = show ? 'flex' : 'none';
      }

      for (const key of ['speedTrailsThreshold', 'speedTrailsMax']) {
        const inp = inputs.get(key);
        if (inp) {
          const show = trailsActive && speedTrailsCustomSpeedCb.input.checked;
          inp.disabled = !show;
          inp.parentElement!.style.display = show ? 'flex' : 'none';
        }
      }

      for (const key of ['speedEffectThreshold', 'speedEffectMax', 'speedEffectLines', 'speedEffectFovBonus', 'speedEffectOpacity']) {
        const inp = inputs.get(key);
        if (inp) {
          inp.disabled = !speedEffectCb.input.checked;
          inp.parentElement!.style.display = speedEffectCb.input.checked ? 'flex' : 'none';
        }
      }
    };

    const refreshTronWall = () => {
      tronWallSettings.style.display = tronWallCb.input.checked ? 'flex' : 'none';
      tronColorInput.disabled = !tronWallCb.input.checked;
      tronCollisionCb.input.disabled = !tronWallCb.input.checked;
      tronAnimSelect.disabled = !tronWallCb.input.checked;
      tronDmgGroup.style.display = tronWallCb.input.checked ? 'flex' : 'none';
      tronDmgContent.style.display = (tronWallCb.input.checked && tronDmgEnableCb.input.checked) ? 'flex' : 'none';
      for (const key of ['tronWallHeight', 'tronWallDuration', 'tronWallSinkDuration', 'tronWallMinSpeed']) {
        const inp = inputs.get(key);
        if (inp) {
          inp.disabled = !tronWallCb.input.checked;
          inp.parentElement!.style.display = tronWallCb.input.checked ? 'flex' : 'none';
        }
      }
    };

    // ==========================================
    // SECCIÓN 9: Puntaje y acrobacias
    // ==========================================
    const section9Score = document.createElement('div');
    section9Score.className = 'vp-veh-section';
    applyVpItemAccent(section9Score, 'var(--vp-success)');

    section9Score.appendChild(makeHeading('Sistema de Puntuación de Saltos', 'trophy', 'var(--vp-cyan)'));

    const scoreSystemCb = makeCheckbox('Habilitar sistema de puntaje', settings.scoreSystemEnabled, val => {
      update('scoreSystemEnabled', val);
      refreshScoreSection();
    }, 'star', 'var(--vp-cyan)');
    section9Score.appendChild(scoreSystemCb.container);

    const stuntHUDCb = makeCheckbox('Mostrar medidor de acrobacias en pantalla (HUD)', settings.showStuntHUD, val => update('showStuntHUD', val), 'widget', 'var(--vp-success)');
    section9Score.appendChild(stuntHUDCb.container);

    const scoreSettingsGroup = document.createElement('div');
    scoreSettingsGroup.className = 'vp-veh-section vp-veh-section--divider';

    scoreSettingsGroup.appendChild(makeHint('Puntaje en vivo por tiempo en el aire, mortales (flips), giros laterales y trompos 360°.', 'success'));

    // Air time & Threshold
    createField('airTimePointsPerSecond', scoreSettingsGroup);
    createField('minAirTimeToScore', scoreSettingsGroup);

    // Flips & Spins card
    const tricksCard = document.createElement('div');
    tricksCard.className = 'vp-veh-card';
    applyVpItemAccent(tricksCard, 'var(--vp-amber)');
    tricksCard.appendChild(makeHeading('Puntajes por Acrobacias (Flips / Giros)', 'sparkles', 'var(--vp-amber)'));
    createField('frontflipPoints', tricksCard);
    createField('backflipPoints', tricksCard);
    createField('barrelRollPoints', tricksCard);
    createField('spin360Points', tricksCard);
    scoreSettingsGroup.appendChild(tricksCard);

    // Combos & Landing card
    const comboCard = document.createElement('div');
    comboCard.className = 'vp-veh-card';
    applyVpItemAccent(comboCard, 'var(--vp-green)');
    comboCard.appendChild(makeHeading('Multiplicador y Aterrizaje', 'checkCircle', 'var(--vp-green)'));

    const comboCb = makeCheckbox('Multiplicador de combo por encadenar trucos', settings.comboMultiplierEnabled, val => {
      update('comboMultiplierEnabled', val);
      const multInput = inputs.get('comboMultiplierStep');
      if (multInput) multInput.disabled = !val;
    }, 'bolt', 'var(--vp-green)');
    comboCard.appendChild(comboCb.container);

    createField('comboMultiplierStep', comboCard);
    createField('perfectLandingBonus', comboCard);

    const crashResetCb = makeCheckbox('Anular puntaje al chocar o volcar en aterrizaje', settings.crashResetsScore, val => update('crashResetsScore', val), 'warning', 'var(--vp-danger)');
    comboCard.appendChild(crashResetCb.container);

    scoreSettingsGroup.appendChild(comboCard);
    section9Score.appendChild(scoreSettingsGroup);

    const refreshScoreSection = () => {
      const active = scoreSystemCb.input.checked;
      scoreSettingsGroup.style.display = active ? 'flex' : 'none';
      stuntHUDCb.input.disabled = !active;
    };

    refreshPenalty();
    refreshDurability();
    refreshSpeedEffect();
    refreshTronWall();
    refreshScoreSection();

    return {
      section2Seats,
      section3,
      section4,
      section5,
      section6,
      section7,
      section8,
      section9Score
    };
  }

  /**
   * Standalone render method (used by ObjectInspector or when called directly).
   */
  public render(container: HTMLElement, props: any, update: (key: string, value: number | boolean | string) => void) {
    if (props?.vehicleKind !== 'motorbike' && props?.mapObjectType !== 'motorbike') return;

    container.innerHTML = '';
    const sections = this.buildSections(props, update);
    const editor = new SectionedItemEditor();

    const defs: EditorSectionDef[] = [
      {
        id: 'dimensions',
        number: 2,
        title: 'Dimensiones y geometría',
        subtitle: 'Tamaño y forma física del vehículo.',
        iconSvg: SECTION_ICONS.dimensions,
        content: sections.section2Seats
      },
      {
        id: 'driving',
        number: 3,
        title: 'Conducción y rendimiento',
        subtitle: 'Velocidad, aceleración y maniobrabilidad.',
        iconSvg: SECTION_ICONS.speedometer,
        content: sections.section3
      },
      {
        id: 'seats',
        number: 4,
        title: 'Asientos y controles',
        subtitle: 'Ocupantes, animaciones y comportamiento al montar.',
        iconSvg: SECTION_ICONS.seats,
        content: sections.section4
      },
      {
        id: 'physics',
        number: 5,
        title: 'Física, gravedad y estabilidad',
        subtitle: 'Equilibrio, saltos y comportamiento en el aire.',
        iconSvg: SECTION_ICONS.physics,
        content: sections.section5
      },
      {
        id: 'durability',
        number: 6,
        title: 'Durabilidad y daños',
        subtitle: 'Resistencia del vehículo y consecuencias de los accidentes.',
        iconSvg: SECTION_ICONS.durability,
        content: sections.section6
      },
      {
        id: 'jetpack',
        number: 7,
        title: 'Jetpack y combustible',
        subtitle: 'Propulsión adicional y gestión de energía.',
        iconSvg: SECTION_ICONS.jetpack,
        content: sections.section7
      },
      {
        id: 'effects',
        number: 8,
        title: 'Efectos visuales y velocidad',
        subtitle: 'Efectos cinematográficos y estelas visibles en el mundo.',
        iconSvg: SECTION_ICONS.effects,
        content: sections.section8
      },
      {
        id: 'score',
        number: 9,
        title: 'Puntaje y acrobacias',
        subtitle: 'Tiempo en el aire, giros, piruetas y recompensas.',
        iconSvg: SECTION_ICONS.trophy,
        content: sections.section9Score
      }
    ];

    editor.setSections(defs);
    container.appendChild(editor.getElement());
  }
}
