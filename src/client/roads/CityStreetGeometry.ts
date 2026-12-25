import { cityTransitions } from './CityStreetEdits';
import * as THREE from 'three';
import clipping, { type Pair, type Polygon, type MultiPolygon } from 'polygon-clipping';
import { cityDimensions, cityMarkings, markingPieces, type CityPoint, type CityStreetNetwork } from './CityStreetNetwork';

const tau = 2 * Math.PI;
function polar(center: CityPoint, r: number, angle: number): Pair {
    // Quantize shared outline vertices before boolean operations.
    return [Math.round((center.x + r * Math.cos(angle)) * 1e5) / 1e5,
        Math.round((center.z + r * Math.sin(angle)) * 1e5) / 1e5];
}
function outline(city: CityStreetNetwork, sidewalk: boolean): MultiPolygon {
    const parts: Polygon[] = [];
    for (const street of city.streets) {
        const { a, b } = street;
        const dimensions = cityDimensions(city, street);
        const half = dimensions.width / 2 + (sidewalk ? dimensions.sidewalk : 0);
        const angle = Math.atan2(b.z - a.z, b.x - a.x);
        const ring: Pair[] = [];
        for (let i = 0; i <= 8; i++) ring.push(polar(b, half, angle + (i / 8 - 0.5) * Math.PI));
        for (let i = 0; i <= 8; i++) ring.push(polar(a, half, angle + (i / 8 + 0.5) * Math.PI));
        parts.push([ring]);
    }
    for (const ring of city.roundabouts) {
        const { center, radius } = ring;
        const dimensions = cityDimensions(city, ring);
        const half = dimensions.width / 2 + (sidewalk ? dimensions.sidewalk : 0);
        const steps = Math.max(48, Math.ceil(radius * 2));
        const circle = (r: number) => Array.from({ length: steps }, (_, i) => polar(center, r, tau * i / steps));
        parts.push([circle(radius + half), circle(radius - half).reverse()]);
    }
    for (const transition of cityTransitions(city, sidewalk)) {
        parts.push([transition.map(p => polar(p, 0, 0))]);
    }
    return parts.length ? clipping.union(parts[0]!, ...parts.slice(1)) : [];
}

export function buildCityGeometry(city: CityStreetNetwork) {
    const asphalt = outline(city, false);
    const pavement = asphalt.length && [...city.streets, ...city.roundabouts].some(part => cityDimensions(city, part).sidewalk > 0)
        ? clipping.difference(outline(city, true), asphalt) : [];
    const positions: number[] = [], colors: number[] = [], indices: number[] = [];
    const roadColor = new THREE.Color('#494e55'), walkColor = new THREE.Color('#b3ada2');
    function vertex(p: Pair, y: number, color: THREE.Color) {
        const i = positions.length / 3;
        positions.push(p[0], y, p[1]);
        colors.push(color.r, color.g, color.b);
        return i;
    }
    function surface(polygons: MultiPolygon, height: number, color: THREE.Color) {
        for (const polygon of polygons) {
            const rings = polygon.map(ring => ring.slice(0, -1));
            const contours = rings.map(ring => ring.map(([x, z]) => new THREE.Vector2(x, z)));
            const triangles = THREE.ShapeUtils.triangulateShape(contours[0]!, contours.slice(1));
            const offset = positions.length / 3;
            for (const ring of rings) for (const p of ring) vertex(p, height, color);
            // Earcut winds CCW in 2D; on the XZ plane the winding reverses.
            for (const [a, b, c] of triangles) indices.push(offset + c!, offset + b!, offset + a!);
            if (height > 0) {
                for (const ring of rings) {
                    for (let i = 0; i < ring.length; i++) {
                        const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
                        const first = vertex(a, 0, color);
                        vertex(b, 0, color); vertex(b, height, color); vertex(a, height, color);
                        indices.push(first, first + 2, first + 1, first, first + 3, first + 2);
                    }
                }
            }
        }
    }
    surface(asphalt, 0, roadColor);
    surface(pavement, 0.14, walkColor);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

export function buildCityPaint(city: CityStreetNetwork) {
    const positions: number[] = [], colors: number[] = [];
    for (const mark of cityMarkings(city).flatMap(markingPieces)) {
        const color = new THREE.Color(mark.color);
        if (mark.outline) {
            const contour = mark.outline.map(point => new THREE.Vector2(point.x, point.z));
            const triangles = THREE.ShapeUtils.triangulateShape(contour, []);
            for (const [a, b, c] of triangles) for (const index of [c, b, a]) {
                const point = contour[index!]!;
                colors.push(color.r, color.g, color.b);
                positions.push(point.x, 0.012, point.y);
            }
            continue;
        }
        const dx = Math.cos(mark.angle), dz = Math.sin(mark.angle);
        for (const [u, v] of paintCorners) {
            colors.push(color.r, color.g, color.b);
            positions.push(mark.x + u * mark.length * dx - v * mark.width * dz, 0.012,
                mark.z + u * mark.length * dz + v * mark.width * dx);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return geometry;
}

const paintCorners = [[-0.5, -0.5], [-0.5, 0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [0.5, -0.5]] as const;
