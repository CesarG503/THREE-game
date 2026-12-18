import { MathUtils } from "three";
import { createRoadCurve } from "./RoadPathPlanner";
import type { RoadTrackSettings } from "./RoadTrackData";

type Point = { x: number; z: number };
type Section = { id: string; start: number; end: number };
type Drag<T> = { pointer: number; anchor: number; section: T; edge?: "start" | "end"; fresh: boolean };

export abstract class RoadSectionBrush<T extends Section> {
    brush = false;
    protected drag?: Drag<T>;
    protected preview?: T;
    protected curve;
    protected samples;
    protected length;
    protected bar: HTMLCanvasElement;

    constructor(
        protected settings: RoadTrackSettings,
        protected selected: string | undefined,
        timeline: HTMLElement,
        protected commit: (sections: T[], selected?: string) => void,
        protected select: (id?: string) => void,
        protected redraw: () => void,
        protected message: (s: string) => void,
        label: string,
        help: string,
    ) {
        this.curve = createRoadCurve(settings);
        this.length = this.curve.getLength();
        this.samples = this.curve.getSpacedPoints(Math.min(6000, Math.max(50, Math.ceil(this.length / 0.5))));
        this.bar = document.createElement("canvas");
        this.bar.style.cssText = "display:block;width:100%;height:38px;cursor:crosshair;touch-action:none";
        this.bar.setAttribute("aria-label", label);
        this.bar.title = help;
        timeline.replaceChildren(this.bar);
        const uAt = (e: PointerEvent) => {
            const box = this.bar.getBoundingClientRect();
            return MathUtils.clamp((e.clientX - box.left) / box.width, 0, 1);
        };
        this.bar.onpointerdown = (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            this.bar.setPointerCapture(e.pointerId);
            this.begin(e.pointerId, uAt(e), 8 / this.bar.clientWidth);
        };
        this.bar.onpointermove = (e) => {
            const u = uAt(e);
            const item = this.hit(u, 8 / this.bar.clientWidth);
            this.bar.style.cursor = item.edge ? "ew-resize" : item.section ? "grab" : "crosshair";
            this.move(e.pointerId, u);
        };
        this.bar.onpointerup = (e) => this.end(e.pointerId);
        this.bar.onpointercancel = (e) => this.cancel(e.pointerId);
        this.bar.onlostpointercapture = (e) => this.cancel(e.pointerId);
    }

    sync(settings: RoadTrackSettings) {
        this.settings = settings;
    }

    protected abstract get sections(): T[];
    protected abstract create(u: number): T;
    protected abstract save(item: T): void;

    protected hit(u: number, tolerance: number): { section?: T; edge?: "start" | "end" } {
        for (const section of this.sections) {
            const edge = Math.abs(u - section.start) < Math.abs(u - section.end) ? "start" : "end";
            if (Math.abs(u - section[edge]) <= Math.min(tolerance, (section.end - section.start) * 0.3))
                return { section, edge };
        }
        return { section: this.sections.find((b) => u >= b.start && u <= b.end) };
    }
    protected begin(pointer: number, u: number, tolerance: number) {
        this.message("");
        const { section, edge } = this.hit(u, tolerance);
        const item = section ?? this.create(u);
        this.drag = { pointer, anchor: u, section: item, edge, fresh: !section };
        this.preview = item;
        this.redraw();
    }
    protected move(pointer: number, u: number) {
        const drag = this.drag;
        if (!drag || drag.pointer !== pointer) return;
        const { section, anchor, edge, fresh } = drag;
        const start = MathUtils.clamp(section.start + u - anchor, 0, 1 - (section.end - section.start));
        this.preview = fresh
            ? { ...section, start: Math.min(anchor, u), end: Math.max(anchor, u) }
            : edge
              ? { ...section, [edge]: edge === "start" ? Math.min(u, section.end) : Math.max(u, section.start) }
              : { ...section, start, end: Math.min(1, start + section.end - section.start) };
        this.redraw();
    }
    end(pointer: number) {
        const drag = this.drag,
            item = this.preview;
        if (!drag || drag.pointer !== pointer || !item) return;
        this.drag = undefined;
        if (!drag.fresh && Math.abs(item.start - drag.section.start) + Math.abs(item.end - drag.section.end) < 0.001)
            this.select(item.id);
        else this.save(item);
    }
    cancel(pointer: number) {
        if (this.drag?.pointer !== pointer) return;
        this.drag = this.preview = undefined;
        this.redraw();
    }

    onPlan(pointer: number, point: Point, zoom: number, down: boolean) {
        if (!this.brush || (!down && this.drag?.pointer !== pointer)) return false;
        let best = Infinity,
            u = 0;
        this.samples.forEach((p, i) => {
            const d = (p.x - point.x) ** 2 + (p.z - point.z) ** 2;
            if (d < best) {
                best = d;
                u = i / (this.samples.length - 1);
            }
        });
        if (down && Math.sqrt(best) > this.settings.width / 2 + 10 / zoom) {
            this.message("Empieza a arrastrar sobre la calzada.");
            return true;
        }
        if (down) this.begin(pointer, u, 9 / (zoom * this.length));
        else this.move(pointer, u);
        return true;
    }
}
