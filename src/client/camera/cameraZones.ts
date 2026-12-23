export type CameraZone = { cameraId: string; restore: "on-exit"; name?: string };

export function validateCameraZone(zone: any): string[] {
  if (zone === undefined || zone === null) return [];
  const errors: string[] = [];
  if (!zone || typeof zone !== "object" || Array.isArray(zone)) return ["cameraZone: usa un objeto."];
  if (typeof zone.cameraId !== "string" || !/^[\w-]{1,64}$/.test(zone.cameraId)) errors.push("cameraZone.cameraId: usa 1-64 caracteres alfanuméricos, guion o guion bajo.");
  if (zone.restore !== "on-exit") errors.push("cameraZone.restore: valor desconocido.");
  return errors;
}

export class CameraZoneStack<T extends { cameraId: string; restore: "on-exit"; name?: string }> {
  private active: { id: string; zone: T }[] = [];

  enter(id: string, zone: T) {
    this.active = this.active.filter((item) => item.id !== id);
    this.active.push({ id, zone });
  }

  exit(id: string) {
    this.active = this.active.filter((item) => item.id !== id);
  }

  resolve(cameras: Array<{ userData?: { uuid?: string } }>, sequenceActive = false) {
    if (sequenceActive) return { zone: null, camera: null, reason: null, blockedBySequence: true };
    let reason: string | null = null;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const { zone } = this.active[i];
      const camera = cameras.find((item) => item.userData?.uuid === zone.cameraId) ?? null;
      if (camera) return { zone, camera, reason: null, blockedBySequence: false };
      reason = `zona «${zone.name || this.active[i].id}» ignorada: la cámara ${zone.cameraId} no existe`;
    }
    return { zone: null, camera: null, reason, blockedBySequence: false };
  }
}
