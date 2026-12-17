/**
 * A vector layer (shapes in its viewBox) as a solid for Spatial Motion: Three's own SVGLoader reads the SVG the
 * 2D renderer would draw, and ExtrudeGeometry gives it depth. Filled paths only; strokes stay 2D.
 */
import * as THREE from "three";
import { SVGLoader } from "three/addons/loaders/SVGLoader.js";
import type { MotionLayer, SpatialMotionLayer } from "../../../../server/shared/viperMotionContract";
import { buildMotionVector } from "./MotionVector";

/** Above this the extrusion is replaced by the layer's primitive: a detailed logo must not stall a frame. */
export const SPATIAL_EXTRUDE_MAX_TRIANGLES = 60000;

type ExtrudeConfig = NonNullable<SpatialMotionLayer["extrude"]>;

/** Identifies the geometry: changes to the extrusion or to the source drawing rebuild it, nothing else does. */
export function spatialExtrudeKey(extrude: ExtrudeConfig | undefined, source: MotionLayer | undefined): string {
	if (!extrude) return "";
	return JSON.stringify([extrude, source?.viewBox ?? null, source?.shapes ?? null]);
}

export function extrudedVectorGeometry(source: MotionLayer, extrude: ExtrudeConfig): THREE.BufferGeometry | null {
	if (typeof document === "undefined" || typeof XMLSerializer === "undefined") return null;
	const { svg } = buildMotionVector(source);
	const data = new SVGLoader().parse(new XMLSerializer().serializeToString(svg));
	const shapes = data.paths.flatMap((path) => {
		const fill = path.userData?.style?.fill;
		return fill && fill !== "none" ? SVGLoader.createShapes(path) : [];
	});
	if (!shapes.length) {
		console.warn(`[Spatial Motion] La capa vectorial «${source.id}» no tiene formas rellenas que extruir; se usa la primitiva.`);
		return null;
	}
	// Measure the drawing in viewBox units first, so depth, bevel and size are in scene units.
	const flat = new THREE.ShapeGeometry(shapes, 4);
	flat.computeBoundingBox();
	const box = flat.boundingBox!;
	flat.dispose();
	const width = Math.max(box.max.x - box.min.x, box.max.y - box.min.y, 1e-6);
	const scale = (extrude.size ?? 4) / width;
	const bevel = extrude.bevel ?? 0;
	const geometry = new THREE.ExtrudeGeometry(shapes, {
		depth: extrude.depth / scale,
		curveSegments: 10,
		bevelEnabled: bevel > 0,
		bevelThickness: bevel / scale,
		bevelSize: bevel / scale,
		bevelSegments: 2,
	});
	const triangles = geometry.index ? geometry.index.count / 3 : geometry.getAttribute("position").count / 3;
	if (triangles > SPATIAL_EXTRUDE_MAX_TRIANGLES) {
		geometry.dispose();
		console.warn(`[Spatial Motion] La extrusión de «${source.id}» tendría ${Math.round(triangles)} triángulos (máximo ${SPATIAL_EXTRUDE_MAX_TRIANGLES}); se usa la primitiva. Simplifica el dibujo.`);
		return null;
	}
	// SVG grows downwards: a half turn around X flips it upright and keeps the faces' winding (a negative scale would not).
	geometry.rotateX(Math.PI);
	geometry.scale(scale, scale, scale);
	geometry.center();
	geometry.computeVertexNormals();
	return geometry;
}
