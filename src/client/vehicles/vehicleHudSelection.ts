import type { VehicleHud } from '../../../server/shared/vehicleHud';

export function vehicleHudSelection(hud: VehicleHud | undefined, passenger: boolean, inside: boolean) {
 return passenger ? hud?.passenger : inside ? hud?.interior ?? hud : hud;
}
