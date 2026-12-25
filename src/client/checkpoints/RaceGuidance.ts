import * as THREE from "three";
import { requiredForLap, type Point } from "./CheckpointCircuit";
import { RaceCourse } from "./RaceCourse";

export type RaceDirection = { angle: number; next?: string; missing?: string; distance?: number };
type Progress = { route: string; visited: string[]; passedAt: number; laps: number; goal: number };

/** Local navigation only. Never infer movement from the camera or another player's report. */
export class RaceGuidance {
    private focus?: string;
    private missed?: string;
    private route?: string;
    private previous?: THREE.Vector3;
    private elapsed = 0;
    private backwards = 0;
    private idle = 0;
    private visible = false;

    constructor(private game: any) {}

    clear() {
        this.focus = this.missed = this.route = undefined;
        this.pause();
    }

    pause() {
        this.previous = undefined;
        this.elapsed = this.backwards = this.idle = 0;
        this.display();
    }

    private display(value?: RaceDirection) {
        if (value || this.visible) this.game.hud?.updateRaceDirection?.(value);
        this.visible = !!value;
    }

    contact(point: Point, state: Progress, missing?: Point) {
        const id = point.userData.logicProperties.circuitId;
        if (this.focus !== id || this.route !== state.route) this.clear();
        this.focus = id;
        this.route = state.route;
        if (missing) this.missed = missing.userData.uuid;
        else if (point.userData.uuid === this.missed) this.missed = undefined;
        this.elapsed = 0;
        this.previous = undefined;
        this.backwards = 0;
    }

    update(dt: number, pos: THREE.Vector3, groups: Map<string, Point[]>, states: Map<string, Progress>,
        tests?: Set<string>) {
        const hud = this.game.hud;
        if (!hud?.updateRaceDirection || hud.settings?.showRaceDirection === false) {
            if (this.visible || this.previous) this.pause();
            return;
        }
        const always = hud.settings?.raceDirectionAlways === true;
        let id = this.focus ?? tests?.values().next().value;
        // Rejoin the most recently touched, unfinished lap on map reload.
        if (!id && !tests) {
            let latest = -1;
            let nearest = Infinity;
            for (const [key, race] of states) {
                if (race.goal && race.laps >= race.goal) continue;
                const start = groups.get(key)?.find(requiredForLap);
                if (!start) continue;
                if (race.visited.length && race.passedAt > latest) {
                    latest = race.passedAt;
                    id = key;
                } else if (always && latest < 0 && start.position.distanceToSquared(pos) < nearest) {
                    // Before any local contacts, guide the player to the nearest start.
                    nearest = start.position.distanceToSquared(pos);
                    id = key;
                }
            }
        }
        if (!id) return;
        const state = states.get(id);
        const points = groups.get(id);
        if (!state || !points || (tests && !tests.has(id)) || (state.goal && state.laps >= state.goal) ||
            (this.route && this.route !== state.route)) return this.clear();

        this.elapsed += dt;
        if (this.previous && this.elapsed < 0.075) return;
        const seconds = this.elapsed;
        this.elapsed = 0;
        const previous = this.previous;
        this.previous = pos.clone();
        this.focus = id;
        this.route = state.route;
        const route = points.filter(requiredForLap);
        if (!route.length) return this.clear();
        const props = route[0]!.userData.logicProperties;
        const road = props.roadId && this.game.resolveObject3D?.(props.roadId);
        const motion = previous && pos.clone().sub(previous);
        const moved = motion?.length() ?? 0;
        const continuous = previous && seconds < 0.5 && moved < Math.max(5, 250 * seconds);
        const sign = props.reversed ? -1 : 1;

        // A bypass just outside the sensor also counts as a miss. The normal
        // contact sweep has already run, so a real hit advances the target first.
        const next = props.ordered ? route[state.visited.length]
            : route.find(p => !state.visited.includes(p.userData.uuid));
        if (!this.missed && continuous && road && next && props.ordered && state.visited.length) {
            const inverse = next.quaternion.clone().invert();
            const local = pos.clone().sub(next.position).applyQuaternion(inverse);
            const size = next.userData.originalScale;
            if (local.z * sign < 0 && Math.abs(local.x) < size.x / 2 + 10 && Math.abs(local.y) < size.y / 2 + 4 &&
                previous.clone().sub(next.position).applyQuaternion(inverse).z * sign >= 0) {
                this.missed = next.userData.uuid;
            }
        }
        const missing = this.missed && route.find(p => p.userData.uuid === this.missed && !state.visited.includes(p.userData.uuid));
        if (missing) {
            this.backwards = 0;
            if (hud.settings?.raceDirectionMissing !== false) return this.pointTo(missing, pos, true);
            return always ? this.pointTo(missing, pos) : this.display();
        }
        this.missed = undefined;
        // After the last mandatory gate a closed lap must return to its stripe.
        const target = next ?? route[0]!;
        const guide = () => always ? this.pointTo(target, pos) : this.display();
        if (!continuous || !motion) {
            this.backwards = 0;
            return guide();
        }
        if (moved < seconds * 0.6) {
            this.idle += seconds;
            if (this.idle > 0.35) this.backwards = 0;
            if (this.backwards < 0.4) guide();
            return;
        }
        this.idle = 0;
        let heading: THREE.Vector3;
        if (road?.geometry?.userData.roadRings > 1) {
            const course = RaceCourse.for(road);
            const marker = course.project(pos);
            if (marker.distance > road.roadSettings.width / 2 + 4) {
                this.backwards = 0;
                return guide();
            }
            heading = course.tangentAt(marker.u).multiplyScalar(sign);
        } else {
            // Independent gates have no mesh. The list already includes reversal.
            if (!props.ordered || !state.visited.length) {
                this.backwards = 0;
                return guide();
            }
            heading = target.position.clone().sub(pos).normalize();
        }
        const alignment = motion.dot(heading) / moved;
        if (alignment < -0.55) this.backwards += seconds;
        else if (alignment > -0.15) this.backwards = 0;
        if (this.backwards >= 0.4) this.show(heading);
        else guide();
    }

    private pointTo(point: Point, pos: THREE.Vector3, missed = false) {
        const target = point.position.clone().sub(pos);
        const name = point.userData.logicProperties.name;
        this.show(target, missed ? { missing: name } : { next: name });
    }

    private show(target: THREE.Vector3, gate?: Pick<RaceDirection, "missing" | "next">) {
        const camera = this.game.cameraController;
        const forward = camera?.getForwardDirection?.();
        const right = camera?.getRightDirection?.();
        if (!forward || !right) return this.display();
        this.display({ angle: Math.atan2(target.dot(right), target.dot(forward)),
            ...gate, distance: gate ? Math.round(target.length()) : undefined });
    }
}
