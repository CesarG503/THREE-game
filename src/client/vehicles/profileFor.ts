import type { Vec3, VehicleController, VehicleProfileId } from "../../../server/shared/vehicleContract";

/** An absent profile leaves the importer's existing choice intact. */
export function profileFor({ controller, name, size, mass }: { controller: VehicleController; name?: string; size?: Vec3; mass?: number }): { profile?: VehicleProfileId; reason: string } {
	const n = (name ?? "").toLocaleLowerCase(), large = (size && Math.max(...size) >= 6) || (mass !== undefined && mass >= 3000);
	if (controller === "wheeled") {
		if (/camión|camion|truck|lorry|tractor/.test(n) || large) return { profile: "car-truck", reason: "Parece un vehículo pesado" };
		if (/sport|deportivo|supercar|racing|carreras/.test(n)) return { profile: "car-sport", reason: "El nombre indica un deportivo" };
		if (/sedan|sedán|hatchback|street|calle/.test(n)) return { profile: "car-street", reason: "Parece un auto de calle" };
	} else if (controller === "motorbike") {
		if (/chopper|cruiser|touring|pesada/.test(n) || (mass !== undefined && mass >= 350)) return { profile: "bike-heavy", reason: "Parece una moto pesada" };
		if (/cross|enduro|dirt|campo/.test(n)) return { profile: "bike-field", reason: "Parece una moto de campo" };
		if (/futur|cyber|\btron\b/.test(n)) return { profile: "bike-future", reason: "El nombre indica una moto futurista" };
		if (/sport|deportiva|racing|race/.test(n)) return { profile: "bike-sport", reason: "El nombre indica una moto deportiva" };
		if (/scooter|urban|urbana/.test(n)) return { profile: "bike-urban", reason: "Parece una moto urbana" };
	} else if (controller === "creature") {
		if (large || /elephant|elefante|mammoth|mamut|gigante|worm|gusano/.test(n)) return { profile: "heavy", reason: "Parece una criatura grande" };
		if (/horse|caballo|raptor|lobo|wolf/.test(n)) return { profile: "race", reason: "Parece una criatura ágil" };
	} else if (controller === "hover") {
		if (/board|tabla/.test(n)) return { profile: "hover-board", reason: "Parece una tabla" };
		if (/platform|plataforma/.test(n)) return { profile: "hover-platform", reason: "Parece una plataforma" };
		if (/ship|nave/.test(n)) return { profile: "hover-ship", reason: "Parece una nave" };
	}
	return { reason: "Sin certeza: conserva el perfil de siempre" };
}
