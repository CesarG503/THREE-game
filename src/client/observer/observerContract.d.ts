export type ObserverShot = "overview" | "follow" | "orbit" | "closeup" | "camera";
export interface ObserverRequest { shot: ObserverShot; target?: string; cameraId?: string; durationSeconds?: number; }
export function validateObserverRequest(request: unknown, allowedTargetIds: Set<string>, allowedCameraIds: Set<string>): Readonly<ObserverRequest>;
export function canOpenObserver(input: { gameMode: string; canEdit: boolean; spectatorAllowed: boolean }): boolean;
export function chooseDirectorShot(event: string): ObserverShot | null;
