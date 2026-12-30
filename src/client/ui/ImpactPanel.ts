import { ClimateControls } from './BiomePanel';
import { skies } from '../weather/BiomeManager';
import {
  impactClimate,
  rockControls,
  zoneControls,
  type ImpactClimate,
  type RockShape,
} from '../../../server/shared/impactEnvironment';

const zoneLabels: Record<keyof typeof zoneControls, string> = {
  radius: 'Radio del clima',
  feather: 'Borde gradual',
  delay: 'Retraso',
  fadeIn: 'Aparición',
  hold: 'Duración plena',
  fadeOut: 'Desvanecimiento',
};
const rockLabels: Record<keyof typeof rockControls, string> = {
  small: 'Tamaño mínimo',
  large: 'Tamaño máximo',
  thickness: 'Grosor',
  breadth: 'Anchura',
  embed: 'Hundimiento',
  scatter: 'Dispersión exterior',
  outerShare: 'Rocas hacia el borde',
  outerSize: 'Escala del borde',
  bank: 'Capa exterior',
  solids: 'Colisiones en reposo',
  chips: 'Tamaño de restos',
  bounce: 'Rebote de las rocas',
};

class ImpactControls extends ClimateControls {
  constructor() {
    super(document.createElement('div'));
    this.root.classList.add('impact-controls');
  }
  zone(o: ImpactClimate, vortex: boolean) {
    const { profile: p } = o;
    this.root.replaceChildren();
    this.check(this.root, 'Activar clima tras el impacto', p.enabled, (enabled) => {
      p.enabled = enabled;
      this.zone(o, vortex);
    });
    const intro = document.createElement('small');
    intro.textContent = vortex
      ? 'Solo al explotar. La carga y el recorrido conservan el clima del mapa.'
      : 'Solo dentro del radio elegido. Fuera de la zona se mantiene el clima del mapa.';
    this.root.append(intro);
    if (!p.enabled) return this.root;
    const status = document.createElement('div');
    status.className = 'vp-card biome-heading';
    const title = document.createElement('strong'),
      duration = document.createElement('small');
    const curve = document.createElement('div');
    curve.className = 'impact-curve';
    status.append(title, curve, duration);
    this.root.append(status);
    const update = () => {
      title.textContent = (p.mode === 'auto' ? 'Automático' : skies[p.mode]) + ' · ' + o.radius + ' m';
      const total = o.delay + o.fadeIn + o.hold + o.fadeOut;
      const from = (100 * o.delay) / total,
        peak = (100 * (o.delay + o.fadeIn)) / total,
        end = 100 * (1 - o.fadeOut / total);
      curve.style.clipPath = 'polygon(' + from + '% 100%,' + peak + '% 0,' + end + '% 0,100% 100%)';
      duration.textContent = 'Desde el impacto hasta despejarse · ' + total + ' s';
    };
    update();
    const grid = this.fold('Área y tiempos');
    for (const k of Object.keys(zoneControls) as (keyof typeof zoneControls)[]) {
      this.range(
        grid,
        zoneLabels[k],
        o[k],
        zoneControls[k],
        k === 'radius' ? ' m' : k === 'feather' ? '%' : ' s',
        (n) => {
          o[k] = n;
          update();
        },
        zoneControls[k][2],
      );
    }
    const modes = document.createElement('details'),
      summary = document.createElement('summary');
    modes.className = 'vp-card biome-fold';
    summary.textContent = 'Clima y naturaleza por bioma';
    modes.append(summary);
    modes.open = true;
    // Keep the exact same buttons, advanced controls and probabilities as terrain.
    const container = this.root;
    const climate = document.createElement('div');
    modes.append(climate);
    container.append(modes);
    const paint = () => {
      climate.replaceChildren();
      this.climate(
        p,
        (delta) => {
          Object.assign(p, delta);
          if (delta.mode !== undefined || delta.lightning !== undefined) paint();
          update();
        },
        climate,
      );
    };
    paint();
    this.action(this.root, 'Restablecer clima del impacto', () => {
      Object.assign(o, impactClimate());
      this.zone(o, vortex);
    });
    return this.root;
  }
  rocks(o: RockShape) {
    const grid = this.fold('Capas y forma de los escombros');
    const hint = document.createElement('small');
    hint.textContent =
      'Las rocas chocan al salir. En reposo, las más grandes conservan la colisión hasta el límite elegido. La capa exterior añade piedras decorativas.';
    grid.append(hint);
    const sizes = new Map<string, HTMLInputElement>();
    for (const k of Object.keys(rockControls) as (keyof typeof rockControls)[]) {
      const meters = k === 'small' || k === 'large' || k === 'scatter';
      this.range(
        grid,
        rockLabels[k],
        o[k],
        rockControls[k],
        meters ? ' m' : k === 'solids' ? '' : '%',
        (n) => {
          o[k] = n;
          if (o.small > o.large) {
            const fix = k === 'small' ? 'large' : 'small';
            o[fix] = n;
            const input = sizes.get(fix)!;
            input.value = String(n);
            input.dispatchEvent(new Event('input'));
          }
        },
        rockControls[k][2],
      );
      if (meters) sizes.set(k, grid.lastElementChild!.querySelector('input')!);
    }
    return this.root;
  }
}
export const impactPanel = (o: { impactClimate: ImpactClimate }, vortex: boolean) =>
  new ImpactControls().zone(o.impactClimate, vortex);
export const rockPanel = (o: { rocks: RockShape }) => new ImpactControls().rocks(o.rocks);
