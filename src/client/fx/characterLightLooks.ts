/** Three-point looks for character presentation: key, fill and rim colors and strengths. */
export const CHARACTER_LIGHT_LOOKS = {
	studio: { key: 0xfff4e6, fill: 0xbfd4ff, rim: 0xffffff, k: 2.6, f: 0.9, r: 2.2, ambient: 0.35 },
	neon: { key: 0xff3df0, fill: 0x2a9dff, rim: 0x00e5ff, k: 2.4, f: 1.2, r: 3.2, ambient: 0.2 },
	sunset: { key: 0xffa45c, fill: 0x6a5cff, rim: 0xffd27a, k: 2.8, f: 0.7, r: 2.6, ambient: 0.25 },
	drama: { key: 0xffffff, fill: 0x1a2440, rim: 0x9fb8ff, k: 3.2, f: 0.25, r: 2.8, ambient: 0.08 },
	hero: { key: 0xfff0c8, fill: 0x8fb0ff, rim: 0xffc640, k: 3, f: 0.8, r: 3.4, ambient: 0.3 },
} as const;

export type CharacterLightLook = keyof typeof CHARACTER_LIGHT_LOOKS;
export const CHARACTER_LIGHT_LOOK_IDS = Object.keys(CHARACTER_LIGHT_LOOKS) as CharacterLightLook[];
