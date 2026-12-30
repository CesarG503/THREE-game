import type { VehicleHud, VehicleHudLayout, VehicleHudPiece } from '../../../server/shared/vehicleHud';
import { VEHICLE_FAMILIES, type VehicleDefinition } from '../../../server/shared/vehicleContract';
import { normalizeTurbo } from '../../../server/shared/vehicleGameplay';
import { ENGINES, GEARED, normalizeGearbox } from '../../../server/shared/vehicleGearbox';
import type { DashData } from './VehicleDash';

export function vehicleHudSelection(hud: VehicleHud | undefined, passenger: boolean, inside: boolean) {
 return passenger ? hud?.passenger : inside ? hud?.interior ?? hud : hud;
}
type Data = VehicleHudPiece['data'];
/** Why an instrument would stay empty in this vehicle, or null when it has something to tell. */
export function hudLacks(d: VehicleDefinition, logic: Record<string, any>, data: Data): string | null {
 const turbo = normalizeTurbo(logic.turbo);
 if (data === 'turbo') return !turbo ? 'No tiene turbo. Se agrega en Conducción.' : turbo.mode === 'fuel' ? 'Su turbo gasta combustible: no tiene reserva propia que mostrar.' : null;
 if (data === 'marcha' || data === 'revoluciones') return !GEARED.includes(d.controller) ? 'Este tipo de vehículo no tiene marchas.' : normalizeGearbox(logic.gearbox) ? null : 'No tiene marchas. Se agregan en Conducción, Marchas y RPM.';
 if (data === 'durabilidad') return logic.durabilityEnabled ? null : 'Es invulnerable. Se cambia en Conducción, Golpes y resistencia.';
 if (data === 'altitud') return VEHICLE_FAMILIES[d.controller].medium === 'air' ? null : 'No vuela, así que no mide altura.';
 if (data === 'motor') return d.craft ? null : 'Este tipo de vehículo no mide potencia.';
 return data === 'luces' || data === 'freno' ? 'Ese dato todavía no se muestra.' : null;
}
/** What it would read halfway through a ride: its own top speed, and nothing it does not have. */
export function hudSample(d: VehicleDefinition, logic: Record<string, any>): DashData {
 const top = Math.max(1, Math.round(((logic.maxSpeed ?? 22) + (normalizeTurbo(logic.turbo)?.speed ?? 0)) * 3.6)), { medium } = VEHICLE_FAMILIES[d.controller], maxDurability = logic.maxDurability ?? 100, box = normalizeGearbox(logic.gearbox);
 return { speed: Math.round(top * 0.6), maxSpeed: top, fuel: 60, maxFuel: 100, turbo: 0.5, durability: maxDurability * 0.8, maxDurability, durabilityEnabled: true, jetpack: false, altitude: 42, heading: 45, power: 0.7, ...(box ? { gear: String(Math.min(3, box.gears)), revs: 0.7, rpm: Math.round(box.redline * 0.7), red: ENGINES[box.engine].red, redline: box.redline } : {}), family: d.controller, medium, status: medium === 'air' ? 'EN VUELO' : '' };
}
const FITS: Record<VehicleDefinition['controller'], VehicleHudLayout['preset'][]> = { motorbike: ['compacto', 'deportivo'], wheeled: ['compacto', 'deportivo', 'pesado'], tracked: ['pesado', 'compacto'], helicopter: ['aeronave'], plane: ['aeronave'], boat: ['barco'], hover: ['fantastico', 'aeronave'], creature: ['criatura', 'fantastico'] };
/** The styles made with this kind of vehicle in mind. The rest are still there for whoever wants them. */
export const hudFits = (d: VehicleDefinition): VehicleHudLayout['preset'][] => ['clasico', ...FITS[d.controller], 'minimo', 'ninguno'];
