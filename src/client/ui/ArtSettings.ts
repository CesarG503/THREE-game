import { artFields, type ArtOptions } from '../../../server/shared/bladeArts';
import { skills } from '../combat/BladeHUD';
import { skillTabs, skillRange, skillReset } from './SkillPanel';

const sections = {
  flying: [
    ['Trayectoria', 'range', 'radius', 'travel'],
    ['Combo', 'interval', 'combo', 'damage', 'finisher', 'push', 'cooldown'],
  ],
  wave: [
    ['Salto y caída', 'range', 'height', 'jump', 'radius', 'damage'],
    ['Abanico', 'delay', 'reach', 'angle', 'blades', 'travel', 'echo', 'push', 'cooldown'],
  ],
} as const;
export function artSettings(name: keyof typeof sections, all: ArtOptions) {
  const root = document.createElement('div');
  const values: Record<string, number> = all[name];
  const caption = document.createElement('small');
  const summary = () => {
    const { wave: w, flying: f } = all;
    caption.textContent =
      name === 'flying'
        ? `Cortes  ${f.damage}  ›  ${f.damage}  ›  ${f.finisher}     ·     ${f.cooldown} s de recarga`
        : `Caída  ${w.damage}   +   Onda  ${w.echo}     ·     ${w.blades} hojas   ·   ${w.cooldown} s`;
  };
  caption.style.color = skills[name][1];
  summary();
  root.append(caption);
  skillTabs(
    root,
    sections[name].map((tab) => tab[0]),
    (title, panel, refresh) => {
      const [, ...keys] = sections[name].find(([tab]) => title === tab)!;
      for (const key of keys) {
        skillRange(panel, artFields[name][key], values[key]!, (value) => {
          values[key] = value;
          summary();
        });
      }
      skillReset(panel, title, () => {
        for (const key of keys) values[key] = artFields[name][key][5];
        summary();
        refresh();
      });
    },
  );
  return root;
}
