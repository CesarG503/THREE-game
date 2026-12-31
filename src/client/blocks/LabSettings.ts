export const labControls = {
  normal: ['Intensidad del relieve', 2.5, 1.25],
  depth: ['Profundidad y sombras', 3, 1.5],
  occlusion: ['Oclusión en hendiduras', 2, 1],
  reflection: ['Reflejos', 2, 1],
  emission: ['Emisión', 5, 1.5],
  wetness: ['Humedad', 1, 0],
} as const;
export type LabKey = keyof typeof labControls;
export type LabSettings = { enabled: boolean } & Record<LabKey, number>;
export const labKeys = Object.keys(labControls) as LabKey[];
export function normalizeLab(input?: Partial<LabSettings> | null): LabSettings {
  const result = { enabled: input?.enabled === true } as LabSettings;
  for (const key of labKeys) {
    const [, max, fallback] = labControls[key];
    const n = input?.[key];
    result[key] = typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : fallback;
  }
  return result;
}
