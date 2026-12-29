/**
 * LandscapePicker — chooses the viper.io landscape (skybox) a death
 * experience shows as its sky. A grid of panorama thumbnails; the first tile
 * keeps the map's own sky.
 */

import { DEATH_LANDSCAPES, DEATH_SKY_MAP, deathLandscapeName, deathLandscapeThumb } from "../../types/deathLandscapes";
import { StudioTokens } from "../studio/StudioTokens";

export function renderLandscapePicker(value: string | undefined, onPick: (id: string | null) => void): HTMLElement {
	const root = document.createElement("div");
	root.className = "death-landscape-picker";
	root.style.cssText = "display:flex;flex-direction:column;gap:6px;";

	const current = document.createElement("span");
	current.textContent = `Actual: ${deathLandscapeName(value)}`;
	current.style.cssText = `font-size:10px;color:${StudioTokens.colors.textSecondary};`;
	root.appendChild(current);

	const grid = document.createElement("div");
	grid.setAttribute("role", "listbox");
	grid.setAttribute("aria-label", "Paisaje de fondo");
	grid.style.cssText = "display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;max-height:220px;overflow-y:auto;padding:2px;";

	const tile = (id: string | null, label: string, title: string, thumb: string | null) => {
		const selected = (id ?? DEATH_SKY_MAP) === (value ?? DEATH_SKY_MAP);
		const b = document.createElement("button");
		b.type = "button";
		b.className = "death-landscape-tile";
		b.dataset.sky = id ?? DEATH_SKY_MAP;
		b.setAttribute("role", "option");
		b.setAttribute("aria-selected", String(selected));
		b.title = title;
		b.style.cssText = [
			"position:relative;height:42px;border-radius:5px;cursor:pointer;overflow:hidden;padding:0;",
			`border:${selected ? `2px solid ${StudioTokens.colors.accent}` : `1px solid ${StudioTokens.colors.borderNormal}`};`,
			thumb ? `background:var(--vp-bg) url("${thumb}") center/cover no-repeat;` : `background:repeating-linear-gradient(135deg,${StudioTokens.colors.surface1} 0 6px,${StudioTokens.colors.surface2} 6px 12px);`,
		].join("");
		const name = document.createElement("span");
		name.textContent = label;
		name.style.cssText = "position:absolute;left:0;right:0;bottom:0;padding:2px 4px;font-size:8.5px;font-weight:700;line-height:1.2;color:var(--vp-text);text-align:left;background:linear-gradient(transparent,color-mix(in srgb, var(--vp-ink) 78%, transparent));white-space:nowrap;overflow:hidden;text-overflow:ellipsis;";
		b.appendChild(name);
		b.onclick = () => onPick(id);
		return b;
	};

	grid.appendChild(tile(null, "Cielo del mapa", "Mantiene el cielo del mapa", null));
	for (const l of DEATH_LANDSCAPES) grid.appendChild(tile(l.id, l.name, `${l.name} · ${l.mood}`, deathLandscapeThumb(l.id)));
	root.appendChild(grid);
	return root;
}
