import { Box3, Matrix4, Vector3 } from 'three';
import { createRoadCurve, evaluateRoadHeight } from './RoadPathPlanner';
import type { RoadTrackObject } from './RoadTrackObject';

export function roadEditorFrame(active: RoadTrackObject | null, activeCity: boolean) {
    if (!active || (activeCity && !active.roadSettings.city)) return new Matrix4();
    active.updateWorldMatrix(true, false);
    const center = active.userData.trackCenter;
    return new Matrix4().makeTranslation(center.x, 0, center.z).multiply(active.matrixWorld.clone().invert());
}

interface Overlay {
    geometry: RoadTrackObject['geometry'];
    transform: Matrix4;
    outline: Path2D;
    bounds: Box3;
}

export class RoadEditorContext {
    private endpoints = new WeakMap<RoadTrackObject, { settings: RoadTrackObject['roadSettings']; points: Vector3[] }>();
    private overlays = new WeakMap<RoadTrackObject, Overlay>();

    project(road: RoadTrackObject, frame: Matrix4) {
        road.updateWorldMatrix(true, false);
        const transform = frame.clone().multiply(road.matrixWorld);
        const cached = this.overlays.get(road);
        if (cached?.geometry === road.geometry && cached.transform.equals(transform)) return cached;
        const outline = new Path2D();
        const bounds = new Box3();
        const positions = road.geometry.getAttribute('position');
        if (positions) {
            const points = Array.from({ length: positions.count }, (_, i) =>
                new Vector3().fromBufferAttribute(positions, i).applyMatrix4(transform));
            for (const point of points) bounds.expandByPoint(point);
            const indices = road.geometry.index;
            for (let i = 0; i + 2 < (indices?.count ?? positions.count); i += 3) {
                const a = points[indices?.getX(i) ?? i]!;
                let b = points[indices?.getX(i + 1) ?? i + 1]!, c = points[indices?.getX(i + 2) ?? i + 2]!;
                const signedArea = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
                if (Math.abs(signedArea) < 1e-8) continue;
                if (signedArea < 0) [b, c] = [c, b];
                outline.moveTo(a.x, a.z);
                outline.lineTo(b.x, b.z);
                outline.lineTo(c.x, c.z);
                outline.closePath();
            }
        }
        const overlay = { geometry: road.geometry, transform, outline, bounds };
        this.overlays.set(road, overlay);
        return overlay;
    }

    trackEnds(road: RoadTrackObject, frame: Matrix4) {
        const settings = road.roadSettings;
        if (settings.city || settings.closed || settings.points.length < 2) return [];
        if (Math.abs(settings.banking) > 0.1 || Math.abs(road.rotation.x) > 0.002 || Math.abs(road.rotation.z) > 0.002) return [];
        let ends = this.endpoints.get(road);
        if (ends?.settings !== settings) {
            const curve = createRoadCurve(settings, road.userData.trackCenter);
            const length = curve.getLength();
            const points = [0, 1].map(t => {
                const point = curve.getPointAt(t);
                point.y = evaluateRoadHeight(t, settings, length).height;
                return point;
            });
            ends = { settings, points };
            this.endpoints.set(road, ends);
        }
        road.updateWorldMatrix(true, false);
        const transform = frame.clone().multiply(road.matrixWorld);
        return ends.points.map(point => point.clone().applyMatrix4(transform));
    }
}
