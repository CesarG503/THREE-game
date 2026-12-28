import { waitLimit } from "../../../../server/shared/flowGraph"
import type { DayBlock, FlowView } from "../../../../server/shared/daySync"
import "./MatchTimers.css"

type Thread = FlowView["threads"][number]
type Clock = {
    block: DayBlock
    thread: Thread
    duration: number
    card: HTMLElement
    digits: HTMLElement
    seconds: number
}

export const timerPositions = [
    { id: "top-left", arrow: "↖", label: "Arriba izquierda" },
    { id: "top-center", arrow: "↑", label: "Arriba centro" },
    { id: "top-right", arrow: "↗", label: "Arriba derecha" },
    { id: "middle-left", arrow: "←", label: "Centro izquierda" },
    { id: "center", arrow: "●", label: "Centro" },
    { id: "middle-right", arrow: "→", label: "Centro derecha" },
    { id: "bottom-left", arrow: "↙", label: "Abajo izquierda" },
    { id: "bottom-center", arrow: "↓", label: "Abajo centro" },
    { id: "bottom-right", arrow: "↘", label: "Abajo derecha" }
]

export function countdownDuration(block?: DayBlock) {
    if (block?.type === "time_wait") return block.duration
    if (block) return waitLimit(block) || undefined
}

export function countdownSeconds(duration: number, thread: Thread, elapsed: number) {
    const age = Math.max(0, (thread.held ?? elapsed) - thread.at)
    return Math.max(0, Math.ceil(duration - age - 1e-9))
}

function formatClock(seconds: number) {
    const pad = (n: number) => String(n).padStart(2, "0")
    const hours = Math.floor(seconds / 3600)
    return (hours ? pad(hours) + ":" : "") + pad(Math.floor(seconds / 60) % 60) + ":" + pad(seconds % 60)
}

// The room owns all deadlines. Reconcile cards on snapshots, then only
// update digits when the displayed second actually changes.
export class MatchTimers {
    readonly element = document.createElement("div")
    private slots = new Map<string, HTMLElement>()
    private clocks = new Map<number, Clock>()
    private race?: HTMLElement
    private threads?: Thread[]
    private blocks?: DayBlock[]

    constructor() {
        this.element.id = "game-timer-display"
        this.element.hidden = true
        for (const {id: position} of timerPositions) {
            const slot = document.createElement("div")
            slot.dataset.position = position
            this.slots.set(position, slot)
            this.element.append(slot)
        }
    }

    update(blocks: DayBlock[], threads: Thread[] | undefined, elapsed: number) {
        if (!threads?.length) {
            if (this.threads) this.clear()
            return
        }
        if (this.threads !== threads || this.blocks !== blocks) {
            this.reconcile(blocks, threads)
            this.threads = threads
            this.blocks = blocks
        }
        for (const clock of this.clocks.values()) {
            const seconds = countdownSeconds(clock.duration, clock.thread, elapsed)
            if (clock.seconds === seconds) continue
            clock.seconds = seconds
            clock.digits.textContent = formatClock(seconds)
            clock.card.classList.toggle("with-hours", seconds >= 3600)
        }
    }

    private reconcile(blocks: DayBlock[], threads: Thread[]) {
        const keep = new Set<number>()
        for (const thread of threads) {
            const block = blocks[thread.index]
            if (!block?.showTimer) continue
            const duration = countdownDuration(block)
            if (!duration || duration <= 0) continue
            keep.add(thread.thread)
            const existing = this.clocks.get(thread.thread)
            if (existing?.block === block) {
                existing.thread = thread
                continue
            }
            existing?.card.remove()
            const slot = this.slots.get(block.timerPosition ?? "") ?? this.slots.get("top-center")!
            const card = document.createElement("div")
            card.className = "match-clock"
            card.dataset.thread = String(thread.thread)
            card.dataset.style = block.timerStyle ?? "style1"
            card.setAttribute("role", "timer")
            if (typeof block.timerLabel === "string" && block.timerLabel) {
                const label = document.createElement("span")
                label.textContent = block.timerLabel.slice(0, 40)
                card.append(label)
            }
            const digits = document.createElement("strong")
            card.append(digits)
            // Keep the same stack order on late joins and when a lane starts another timer.
            card.style.order = String(thread.thread)
            slot.append(card)
            this.clocks.set(thread.thread, { block, thread, duration, card, digits, seconds: -1 })
        }
        for (const [id, clock] of this.clocks) {
            if (keep.has(id)) continue
            clock.card.remove()
            this.clocks.delete(id)
        }
        this.refreshSlots()
    }

    // A race can run alongside any number of flow clocks.
    setRaceTime(time?: number) {
        if (time === undefined) {
            this.race?.remove()
            this.race = undefined
            this.refreshSlots()
            return
        }
        if (!this.race) {
            const card = this.race = document.createElement("div")
            card.className = "match-clock"
            card.dataset.style = "style3"
            card.setAttribute("role", "timer")
            card.setAttribute("aria-label", "Carrera")
            card.append(document.createElement("strong"))
            this.slots.get("top-center")!.append(card)
            this.refreshSlots()
        }
        const seconds = Math.max(0, Math.floor(time))
        if (this.race.dataset.seconds === String(seconds)) return
        this.race.dataset.seconds = String(seconds)
        this.race.firstElementChild!.textContent = formatClock(seconds)
        this.race.classList.toggle("with-hours", seconds >= 3600)
    }

    private refreshSlots() {
        for (const slot of this.slots.values()) {
            if (slot.childElementCount) slot.style.setProperty("--count", String(slot.childElementCount))
        }
        this.element.hidden = !this.clocks.size && !this.race
    }

    clear() {
        for (const clock of this.clocks.values()) clock.card.remove()
        this.clocks.clear()
        this.threads = this.blocks = undefined
        this.refreshSlots()
    }
}
