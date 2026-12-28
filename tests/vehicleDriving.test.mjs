import assert from "node:assert/strict";
import test, { after } from "node:test";
import * as THREE from "three";
import { createServer } from "vite";
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
const load = (p) => vite.ssrLoadModule(p);
const { drivingClean, cleanDriving } = await load("/src/client/vehicles/cleanDriving.ts");
const { CameraController } = await load("/src/client/camera/CameraController.ts");
const { VehicleFeedback } = await load("/src/client/vehicles/VehicleFeedback.ts");
const { freshVehicle } = await load("/src/client/vehicles/vehicleTemplates.ts");
const { VehicleBody } = await load("/src/client/vehicles/VehicleBody.ts");
const { seatFrom } = await load("/src/client/vehicles/vehicleDefinition.ts");
const { VehicleDurability } = await load("/src/client/vehicles/VehicleDurability.ts");
const { VehicleBoost } = await load("/src/client/vehicles/VehicleBoost.ts");
const { VehicleSystem } = await load("/src/client/vehicles/VehicleSystem.ts");
const { rigOnFile } = await load("/src/client/ui/vehicles/vehicleFiles.ts");
after(() => vite.close());

const editing = () => {
	const scene = new THREE.Scene(), grid = new THREE.Object3D(), aerial = new THREE.Object3D(), helper = new THREE.Object3D(); grid.name = "mapGrid"; scene.add(grid);
	return { grid, aerial, helper, game: { gameMode: "editor", vehicleSystem: { isDriver: true }, constructionMenu: { isVisible: false }, cameraController: { isUIOpen: false }, sceneManager: { scene }, placementManager: { aerialVisual: aerial }, objectInspector: { transformGizmo: { helper } } } };
};
test("driving from the editor hides grid and gizmos for the frame and gives them back", () => {
	const { game, grid, aerial, helper } = editing(), restore = cleanDriving(game);
	assert.deepEqual([grid.visible, aerial.visible, helper.visible], [false, false, false]);
	restore();
	assert.deepEqual([grid.visible, aerial.visible, helper.visible], [true, true, true]);
});
test("a grid its owner had turned off stays off", () => {
	const { game, grid } = editing(); grid.visible = false; cleanDriving(game)(); assert.equal(grid.visible, false);
});
test("nothing is hidden for passengers, on foot, with a menu open or while playing", () => {
	for (const change of [(g) => { g.vehicleSystem.isDriver = false; }, (g) => { g.gameMode = "play"; }, (g) => { g.constructionMenu.isVisible = true; }, (g) => { g.cameraController.isUIOpen = true; }]) {
		const { game, grid } = editing(); change(game); assert.equal(drivingClean(game), false); cleanDriving(game); assert.equal(grid.visible, true);
	}
});
test("another vehicle blocks the camera on foot and on the original motorcycle, not at the wheel of a rigged one", () => {
	const controller = Object.assign(Object.create(CameraController.prototype), { passVehicles: false, collisionIgnoreRoot: null, character: null });
	const parked = new THREE.Group(), mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()); parked.userData.mapObjectType = "motorbike"; parked.add(mesh);
	const feedback = new VehicleFeedback({ cameraController: controller, sceneManager: { scene: new THREE.Scene() } });
	const own = (vehicle) => { const o = new THREE.Group(); o.userData = { mapObjectType: "motorbike", originalScale: new THREE.Vector3(1, 1, 2), logicProperties: vehicle ? { vehicle } : {} }; return o; };
	assert.equal(controller.isCollisionExcluded(mesh), false);
	feedback.mount(own(freshVehicle("buggy").definition), "driver"); assert.equal(controller.isCollisionExcluded(mesh), true);
	feedback.dismount(); assert.equal(controller.isCollisionExcluded(mesh), false);
	feedback.mount(own(null), "driver"); assert.equal(controller.isCollisionExcluded(mesh), false);
});

const parked = (id, change = () => {}) => { const o = new THREE.Group(), { definition } = freshVehicle(id); change(definition); o.userData = { originalScale: new THREE.Vector3(...definition.size), logicProperties: { vehicle: definition } }; return o; };
test("the door opens only for who gets on or off, and closes by itself", () => {
	const car = parked("auto"), scene = new THREE.Scene(), door = car.userData.logicProperties.vehicle.doors[0]; scene.add(car); let seats = ["", "", "", ""], open = 0;
	car.setLamps = () => {}; car.openDoor = (id, amount) => { assert.equal(id, door.id); open = amount; return true; };
	const body = new VehicleBody(scene, () => seats), run = (s) => { for (let i = 0; i < s * 60; i++) body.update([car], 1 / 60, null, null); };
	run(0.5); assert.equal(open, 0);
	seats = ["", "ana", "", ""]; run(0.3); assert.equal(open, 0, "the passenger is not the driver's door");
	seats = ["leo", "ana", "", ""]; run(0.4); assert.equal(open, 1); run(1.5); assert.equal(open, 0);
	seats = ["", "ana", "", ""]; run(0.4); assert.equal(open, 1);
});
test("one real light, made with the first use and dimmed afterwards", () => {
	const scene = new THREE.Scene(), a = parked("buggy"), b = parked("auto"); scene.add(a, b); const body = new VehicleBody(scene, () => []), lights = () => scene.children.filter((o) => o.isLight);
	body.update([a, b], 0.016, a, { on: false, braking: true, turbo: false }); assert.equal(lights().length, 0);
	assert.equal(body.toggle(a), true); body.update([a, b], 0.016, a, { on: body.wanted, braking: false, turbo: false }); assert.equal(lights().length, 1); assert.ok(lights()[0].intensity > 0);
	body.update([a, b], 0.016, b, { on: true, braking: false, turbo: false }); assert.equal(lights().length, 1);
	body.update([a, b], 0.016, null, null); assert.equal(lights()[0].intensity, 0);
	body.dispose(); assert.equal(scene.children.length, 2);
	assert.equal(body.toggle(new THREE.Group()), false, "the original motorcycle has no lamps, and the key keeps its old meaning");
});
test("with entry points the nearest one decides the seat; without them, the first free one as always", () => {
	const plain = parked("auto", (d) => { d.seats.forEach((s) => delete s.entry); }); assert.equal(seatFrom(plain, new THREE.Vector3(5, 0, 0)), "driver");
	const car = parked("auto", (d) => { d.seats.forEach((s) => { s.entry = [Math.sign(s.position[0]) * 1.2, 0, s.position[2]]; }); }), [driver, passenger] = car.userData.logicProperties.vehicle.seats;
	assert.equal(seatFrom(car, new THREE.Vector3(...driver.entry)), "driver"); assert.equal(seatFrom(car, new THREE.Vector3(...passenger.entry)), "passenger");
});

const hurt = (life = 40) => { const v = parked("buggy"); Object.assign(v.userData, { uuid: "a", rigidBody: { isValid: () => true } }); Object.assign(v.userData.logicProperties, { durabilityEnabled: true, durability: life, maxDurability: 100, impact: { profile: "custom", repair: 20 } }); return v; };
const room = () => { const sent = []; return { sent, game: { sceneManager: { scene: new THREE.Scene() }, networkManager: { isConnected: true, playerId: "a", remotePlayers: new Map(), sendPlayerAction: (type, data) => sent.push([type, data]) } } }; };
test("a parked vehicle that repairs itself tells the room, once a second and at the end", () => {
	const { game, sent } = room(), v = hurt(), d = new VehicleDurability(game); for (let i = 0; i < 60 * 12; i++) d.update([v], 1 / 60);
	assert.equal(v.userData.logicProperties.durability, 100); assert.ok(sent.length >= 2 && sent.length <= 9, `${sent.length}`); assert.equal(sent.at(-1)[1].durability, 100);
});
test("an invented revision does not leave the room deaf to the next true one", () => {
	const { game } = room(), v = hurt(90), d = new VehicleDurability(game);
	d.receive(v, { durability: 10, durabilityRevision: Number.MAX_SAFE_INTEGER }); assert.equal(v.userData.logicProperties.durability, 90);
	d.receive(v, { durability: 70, durabilityRevision: 3 }); assert.equal(v.userData.logicProperties.durability, 70);
});
test("the boost stops pushing the moment there is no fuel or it is broken", () => {
	const v = parked("buggy"); v.userData.logicProperties.turbo = { mode: "recharge", power: 9, speed: 8, duration: 3, recharge: 5 };
	const boost = new VehicleBoost(), step = (able) => boost.step(v, 1 / 60, { key: true, speed: 15, grounded: true, able, fuel: 50 }); let last; for (let i = 0; i < 40; i++) last = step(true);
	assert.ok(last.power > 8); last = step(false); assert.equal(last.power, 0); assert.ok(last.speed > 0 && last.speed < 8, "the speed it had fades, it is not cut");
});
test("whoever drives can tell where another vehicle they pushed ended, and never park the one somebody drives", () => {
	const v = parked("buggy"), moved = []; Object.assign(v.userData, { uuid: "b" });
	const system = Object.assign(Object.create(VehicleSystem.prototype), { validNetworkState: () => true, game: { networkManager: { remotePlayers: new Map([["ana", { state: { motorbike: { uuid: "a", seat: "driver" } } }]]) } }, durability: { receive() {} }, boost: { receive() {} }, remoteMotionSamples: new Map(), mounted: null, networkGravityFrame: () => new THREE.Quaternion(), applyRemoteTransform: (_, p) => moved.push(p), physicsOf: () => ({ reset() {} }), startCoasting() {} });
	Object.defineProperty(system, "bikes", { value: [v] }); const packet = { uuid: "b", position: { x: 1, y: 0, z: 0 }, yaw: 0, speed: 0, fuel: 10 };
	system.receivePark("ana", packet); assert.equal(moved.length, 1);
	v.userData.vehicleDriver = "leo"; system.receivePark("ana", packet); assert.equal(moved.length, 1);
	delete v.userData.vehicleDriver; system.game.networkManager.remotePlayers.get("ana").state.motorbike.uuid = "b"; system.receivePark("ana", packet); assert.equal(moved.length, 1, "the vehicle they are riding is not parked by a packet without a seat");
});
test("what a changed file no longer brings is said, piece by piece", () => {
	const doc = freshVehicle("auto"), look = { kind: "glb", path: "", rotation: [0, 0, 0], scale: 1, offset: [0, 0, 0], hidden: [], tints: {} };
	doc.definition.wheels.forEach((w) => { w.style = "none"; }); const { lost } = rigOnFile(doc, look, []); assert.ok(lost.some((l) => /rueda/.test(l)) && lost.some((l) => /puerta/.test(l)), lost.join());
	const wheels = doc.definition.wheels; wheels[0].id = "a.b"; wheels[1].id = "a_b"; const tree = [{ ref: "0", name: "viper_wheel_a_2eb" }, { ref: "1", name: "viper_wheel_a_b" }], back = rigOnFile(doc, look, tree).definition.wheels; assert.equal(back[0].node, "0"); assert.equal(back[1].node, "1");
});
