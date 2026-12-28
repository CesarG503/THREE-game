import { normalizeCameraProfiles } from "../camera/cameraProfiles"
import { profileFlow } from "../platform/profileFlow"
import { signalPicker } from "./MatchSignalPicker"
import { countdownDuration, countdownSeconds, timerPositions } from "./modules/MatchTimers"
import { metrics, comparisons, countsTeams } from "../../../server/shared/playerConditions"
import { flowGraph, isSignalTrap, MAX_THREADS, waitLimit, waitsForInput } from "../../../server/shared/flowGraph"
import type { DayBlock, FlowVisit, FlowView } from "../../../server/shared/daySync"
import { dataSources, type Source, type Reading } from "../../../server/shared/flowData"
import { paintTargets, matchSignals, type MatchSignal } from "../platform/matchSignals"
import "./MatchFlowEditor.css"

type Block = DayBlock & { id: string; x: number; y: number }
type Port = "next" | "alternate"
const types: Record<string, [string,string]> = {
  emit_signal: ["Emitir", "#66e8b7"], wait_signal: ["Escuchar", "#66cee9"], time_wait: ["Tiempo", "#86aaff"],
  camera_profile: ["Cámara", "#d3a4ff"], query: ["Consultar", "#58d7eb"], condition: ["Condición", "#f5c268"], fork: ["Paralelo", "#b097f8"], join: ["Unir", "#b097f8"],
  loop_game: ["Bucle", "#f0a570"], property: ["Propiedad", "#66e8b7"], logic_trap: ["Trampa lógica", "#fa8d98"],
  checkpoint: ["Checkpoint", "#7dc3fe"], end_thread: ["Fin de hilo", "#b7bbc7"], end_game: ["Fin de partida", "#fa8d98"]
}
const aliases: Record<string,string> = { start_signal:"emit_signal", kill_player:"logic_trap", trap_kill:"logic_trap", set_checkpoint:"checkpoint" }
const title = (b: Block) => b.label || types[b.type]?.[0] || b.type
const uid = () => crypto.randomUUID()
const ports = (b: Block): string[] => {
  switch (b.type) {
    case "fork": return ["Hilo A", "Hilo B"]
    case "condition": return ["Sí", "No"]
    case "wait_signal": return ["Recibida", "Sin señal"]
    case "logic_trap": return isSignalTrap(b) && b.target !== "inactive" ? ["Con señal", "Sin señal"] : ["Seguir"]
    case "loop_game": return ["Salir", "Repetir"]
    case "end_thread": case "end_game": return []
    default: return ["Seguir"]
  }
}
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = text
  return node
}
function button(text: string, fn: () => void, cls = "", tooltip?: string) {
  const b = make("button", cls, text)
  b.type = "button"
  if (tooltip) { b.title = tooltip; b.setAttribute("aria-label", tooltip) }
  b.onclick = e => { e.stopPropagation(); fn() }
  return b
}
function block(type: string, x: number, y: number, extras: Partial<DayBlock> = {}): Block {
  const defaults: Record<string,Partial<DayBlock>> = {
    time_wait: { duration: 5, timerStyle: "style1", timerPosition: "top-center", showTimer: true, intervalSignals: [] },
    wait_signal: { timeout: 10, showTimer: false }, emit_signal: { signalName: "evento" }, condition: { condition: "heard" },
    loop_game: { loopMode: "count", count: 3, delay: 1 }, property: { target: "actor", flag: "listo" },
    logic_trap: { target: "all", message: "Trampa lógica" }, checkpoint: { target: "all", checkpointMode: "current" }
  }
  return { id: uid(), type, x, y, next: null, alternate: null, ...defaults[type], ...extras }
}
const thresholdText = (b: Block) => {
  const op = b.compare ?? ">="
  const symbol = {">=":"≥", "<=":"≤", "==":"=", "!=":"≠", ">":">", "<":"<"}[op]
  const label = { players:"Jugadores", alive:"Vivos", dead:"Muertos", teams:"Equipos",
    aliveTeams:"Equipos vivos", deadTeams:"Equipos fuera" }[b.metric ?? "players"]
  const scope = !countsTeams(b.metric) && b.team ? " · E" + b.team : ""
  return label + " " + symbol + " " + (b.count ?? 1) + scope
}
function survivorRule(team: boolean): Partial<DayBlock> {
  return {condition:"players", metric:team ? "aliveTeams" : "alive", compare:"==", count:1,
    minContenders:2, role:undefined, team:undefined, conditionMode:"wait", timeout:undefined}
}

const examples: [string, string, () => Block[]][] = [
  ["Puerta con límite", "Escucha un botón durante 10 s. Abre la puerta o avisa que se acabó el tiempo.", () => {
    const ok = block("emit_signal", 260, 0, { signalName:"abrir_puerta" })
    const no = block("emit_signal", 260, 146, { signalName:"tiempo_agotado" })
    return [block("wait_signal", 0, 68, { listen:"boton", next:ok.id, alternate:no.id }), ok, no]
  }],
  ["Dos hilos y una meta", "Ejecuta un reloj y una escucha a la vez. Guarda el checkpoint cuando ambos terminen.", () => {
    const cp = block("checkpoint", 738, 78, { result:"meta_guardada" })
    const join = block("join", 496, 78, { next:cp.id })
    const a = block("time_wait", 250, 0, { duration:15, next:join.id })
    const b = block("wait_signal", 250, 155, { timeout:undefined, listen:"meta", next:join.id })
    return [block("fork", 0, 78, { next:a.id, alternate:b.id }), a, b, join, cp]
  }],
  ["Dos de tres", "Al llegar el segundo reloj, se abre la puerta. El tercero sigue hasta Unir.", () => {
    const open = block("emit_signal", 980, 150, { signalName:"abrir_puerta" })
    const join = block("join", 740, 150, { joinMode:"count", count:2, remaining:"continue", next:open.id })
    const timers = [4, 8, 12].map((duration, i) =>
      block("time_wait", 490, 150*i, { duration, timerLabel:"Reloj " + (i+1), next:join.id }))
    const pair = block("fork", 245, 225, { next:timers[1].id, alternate:timers[2].id })
    return [block("fork", 0, 110, { next:timers[0].id, alternate:pair.id }), pair, ...timers, join, open]
  }],
  ["Tres rondas", "Repite tres veces una señal con un segundo de pausa y después anuncia el final.", () => {
    const end = block("emit_signal", 272, 0, { signalName:"victoria" })
    const loop = block("loop_game", 0, 0, { next:end.id })
    const turn = block("emit_signal", 272, 158, { signalName:"ronda", next:loop.id })
    loop.alternate = turn.id
    return [loop, turn, end]
  }],
  ["Reloj y último jugador", "Un reloj se repite cada 5 s. Otro inicio vigila la victoria desde que hay dos jugadores vivos.", () => {
    const clock = block("time_wait",0,0,{duration:5,signalEnd:"pulso_reloj"})
    const loop = block("loop_game",260,0,{loopMode:"forever",delay:0,alternate:clock.id})
    clock.next = loop.id
    const end = block("end_game",260,190)
    const watcher = block("condition",0,190,{...survivorRule(false),playStart:true,next:end.id})
    return [clock,loop,watcher,end]
  }],
  ["Zona segura", "Da 20 s para cruzar una colisión. La trampa alcanza solo a quienes no la cruzaron.", () => {
    const trap = block("logic_trap", 255, 0, { target:"inactive", listen:"zona_segura" })
    return [block("time_wait", 0, 0, { duration:20, signalStart:"correr", next:trap.id }), trap]
  }]
]

export class MatchFlowEditor {
  readonly element = make("div", "match-flow")
  private viewport = make("div", "mf-viewport")
  private stage = make("div", "mf-stage")
  private side = make("div", "mf-side")
  private palette = make("div", "mf-palette")
  private tools = make("div", "mf-tools")
  private hint = make("output")
  private status = make("strong")
  private svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
  private nodes = new Map<string, HTMLElement>()
  private selected = new Set<string>()
  private wiring?: { b: Block; port: Port }
  private clipboard: Block[] = []
  private undo: Block[][] = []
  private redo: Block[][] = []
  private pan = { x:36, y:62, z:1 }
  private signals: MatchSignal[] = []
  private source?: DayBlock[]
  private blocks: Block[] = []
  private reachable = new Set<number>()
  private starts: number[] = []
  private focused?: FlowVisit
  private lock = false
  private lastFlow?: FlowView
  private lastSecond = -1
  private examplesOpen = false
  private inspectedId?: string

  constructor(private panel: any) {
    const head = make("div","mf-head")
    head.append(this.palette, this.tools)
    for (const [type, [label, color]] of Object.entries(types)) {
      const item = button(label, () => this.add(type))
      item.style.setProperty("--tone", color)
      item.draggable = true
      item.ondragstart = e => e.dataTransfer?.setData("application/x-match-block", type)
      this.palette.append(item)
    }
    const grid = make("div","mf-grid")
    grid.append(this.viewport, this.side)
    this.viewport.tabIndex = 0
    this.viewport.setAttribute("aria-label","Lienzo de secuencias")
    this.viewport.append(this.stage)
    this.svg.setAttribute("width","1")
    this.svg.setAttribute("height","1")
    this.viewport.ondragover = e => e.preventDefault()
    this.viewport.ondrop = e => {
      e.preventDefault()
      const type = e.dataTransfer?.getData("application/x-match-block")
      const r = this.viewport.getBoundingClientRect()
      if (type && types[type]) this.add(type, (e.clientX - r.left - this.pan.x) / this.pan.z - 92, (e.clientY - r.top - this.pan.y) / this.pan.z - 32)
    }
    this.viewport.onpointerdown = e => this.drag(e)
    this.viewport.onwheel = e => {
      e.preventDefault()
      const r = this.viewport.getBoundingClientRect()
      this.zoom(e.deltaY < 0 ? 1.12 : 1/1.12, e.clientX-r.left, e.clientY-r.top)
    }
    this.element.onkeydown = e => {
      if ((e.target as Element).closest("input,select,textarea")) return
      e.stopPropagation()
      if (e.key === "Escape") { this.wiring = undefined; this.render() }
      if (this.lock) return
      if (e.key === "Delete" || e.key === "Backspace") this.remove()
      if (!e.ctrlKey && !e.metaKey) return
      if (e.key === "c") this.copy()
      if (e.key === "v") this.paste()
      if (e.key.toLowerCase() === "z") this.history(e.shiftKey)
    }
    const foot = make("div","mf-foot")
    foot.append(this.status,this.hint,make("span","","Rueda · Zoom   /   Mayús · Selección múltiple"))
    this.element.append(head,grid,foot)
  }

  private get logic() { return this.panel.logicSystem }
  private get game() { return this.panel.game }
  private get current() { return this.blocks.find(b => this.selected.has(b.id)) }

  render() {
    const authored: DayBlock[] = this.panel.sequenceConfig.sequences ??= []
    const live: DayBlock[] | undefined = this.logic.configRuntime.hasStarted ? this.game.roomDay?.activeBlocks : undefined
    const source = live ?? authored
    const graph = flowGraph(source, { includeDormant: true })
    this.reachable = graph.reachable
    this.starts = graph.starts
    if (source !== this.source) {
      this.source = source
      this.blocks = structuredClone(graph.blocks).map((b, i) => ({
        ...b, type: aliases[b.type] || b.type, x: b.x ?? i*246, y: b.y ?? 0
      }))
      this.selected.clear()
      this.focused = undefined
      this.wiring = undefined
      if (!live && !this.lock) {
        this.undo = []
        this.redo = []
      }
      this.fit()
    }
    this.lock = !!this.logic.configRuntime.hasStarted
    this.signals = matchSignals(this.game, this.blocks)
    this.palette.querySelectorAll("button").forEach(b => b.disabled = this.lock)
    this.tools.replaceChildren()
    const tool = (label: string, name: string, fn: () => void, disabled = false) => {
      const b = button(label, fn, "", name)
      b.disabled = disabled
      this.tools.append(b)
    }
    tool("Ejemplos", "Ver ejemplos", () => { this.examplesOpen = !this.examplesOpen; this.inspector() }, this.lock)
    tool("↶", "Deshacer", () => this.history(false), this.lock || !this.undo.length)
    tool("↷", "Rehacer", () => this.history(true), this.lock || !this.redo.length)
    tool("−","Alejar", () => this.zoom(0.8))
    tool("+","Acercar", () => this.zoom(1.25))
    tool("Encajar","Encajar flujo", () => this.fit())
    this.nodes.clear()
    this.stage.replaceChildren(this.svg)
    this.viewport.querySelector(".mf-empty")?.remove()
    if (!this.blocks.length) {
      const empty = make("div","mf-empty")
      const preview = make("div","mf-preview")
      for (const s of ["Play", "Escuchar", "Actuar"]) preview.append(make("span","",s))
      empty.append(preview,make("h3","","¿Cómo empieza tu partida?"), make("p","","Arrastra un bloque al lienzo o elige un ejemplo. El primer bloque se ejecuta al iniciar Play."))
      if (!this.lock) empty.append(button("Añadir primer bloque", () => this.add("wait_signal"),"mf-main"))
      this.viewport.append(empty)
    }
    const variant=this.panel.variantFlow
    for (const [i,b] of this.blocks.entries()) this.card(b,i,variant)
    this.lines()
    this.inspector()
    this.transform()
    this.lastSecond = -1
    this.progress()
  }

  private mutate(fn: () => void, fit = false) {
    if (this.lock) return
    this.undo.push(structuredClone(this.blocks))
    if (this.undo.length > 40) this.undo.shift()
    this.redo = []
    fn()
    this.commit(fit)
  }

  private commit(fit: boolean) {
    this.wiring = undefined
    this.examplesOpen = false
    this.source = this.panel.saveSequences(this.blocks)
    if (this.panel.editingProfile) this.blocks = structuredClone(this.source) as Block[]
    this.panel.syncConfig()
    this.render()
    if (fit) this.fit()
  }

  private history(redo: boolean) {
    const next = (redo ? this.redo : this.undo).pop()
    if (!next || this.lock) return
    ;(redo ? this.undo : this.redo).push(this.blocks)
    this.blocks = next
    this.selected.clear()
    this.commit(true)
  }

  private copy(all = false) {
    this.clipboard = structuredClone(this.blocks.filter(b => all || this.selected.has(b.id)))
    this.inspector()
    this.hint.textContent = this.clipboard.length === 1 ? "Bloque copiado" : this.clipboard.length + " bloques copiados"
  }

  private paste() {
    if (!this.clipboard.length) return
    const ids = new Map(this.clipboard.map(b => [b.id,uid()]))
    const left = Math.min(...this.clipboard.map(b => b.x))
    const top = Math.min(...this.clipboard.map(b => b.y))
    const items = structuredClone(this.clipboard).map(b => ({ ...b, autoCircuit:undefined, playStart:undefined, id:ids.get(b.id)!, x:b.x-left, y:b.y-top,
      queryId:ids.get(b.queryId ?? "") ?? b.queryId, next:ids.get(b.next ?? "") ?? null, alternate:ids.get(b.alternate ?? "") ?? null }))
    this.insert(items, false, this.clipboard.some(b => b.playStart))
  }

  private insert(items: Block[], placed = false, detached = false) {
    const variant = this.panel.variantFlow
    const last = this.blocks.at(-1)
    const parent = this.wiring?.b ?? this.current ?? (variant?.base.has(last?.id) ? undefined : last)
    const port = this.wiring?.port ?? "next"
    const independent = items.some(b => b.playStart) || !!variant && !parent && !detached
    if (independent && this.starts.length + flowGraph(items).starts.length > MAX_THREADS) {
      this.hint.textContent = "El ejemplo superaría el máximo de 32 inicios."
      return
    }
    this.mutate(() => {
      if (!placed && this.blocks.length) {
        const x = parent ? parent.x + 250 : 0
        let y = (parent?.y ?? 0) + (port === "alternate" ? 154 : 0)
        while (items.some(item => this.blocks.some(b => Math.abs(b.x-item.x-x)<212 && Math.abs(b.y-item.y-y)<136))) y += 155
        for (const item of items) { item.x += x; item.y += y }
      }
      if (parent && ports(parent).length && !detached && !independent) {
        if (items.length === 1 && ports(items[0]).length) items[0].next = parent[port]
        parent[port] = items[0].id
      }
      if (this.blocks.length && independent) items[0].playStart = true
      this.blocks.push(...items)
      this.selected = new Set([items[0].id])
    }, !placed)
  }

  add(type: string, x?: number, y?: number) {
    this.insert([block(aliases[type] || type, x ?? 0, y ?? 0)], x !== undefined)
  }

  private remove() {
    if (!this.selected.size) return
    this.mutate(() => {
      const removed = new Map(this.blocks.filter(b => this.selected.has(b.id)).map(b => [b.id,b]))
      const first=this.blocks[0]
      this.blocks = this.blocks.filter(b => !this.selected.has(b.id))
      if (this.panel.editingProfile && removed.has(first.id) && this.blocks.length) {
        const start=this.blocks.findIndex(b=>b.playStart)
        if (start>=0) this.blocks.unshift(...this.blocks.splice(start,1))
        else this.blocks.unshift(block("end_thread",first.x,first.y))
      }
      if (this.blocks[0]) delete this.blocks[0].playStart
      for (const b of this.blocks) for (const key of ["next","alternate"] as const) {
        let n = removed.size
        while (b[key] && removed.has(b[key]) && n-- > 0) {
          const cut=removed.get(b[key])!
          // Deleting a victory check must not wire Play straight to End.
          b[key] = this.panel.editingProfile && (["condition","wait_signal"].includes(cut.type) ||
            this.blocks.some(item=>item.id===cut.next && item.type==="end_game")) ? null : cut.next
        }
        if (b[key] && removed.has(b[key])) b[key] = null
      }
      this.selected.clear()
    })
  }

  private sourceOptions() {
    const sources:Record<string,string>={}
    for (const a of paintTargets(this.game)) sources["paint:"+a.id]="Pintura · "+a.name
    for (const s of this.signals) if (s.start) sources["race:"+s.id.slice("raceStart:".length)]="Pista · "+s.name.replace(/^Iniciar · /,"")
    return sources
  }

  private describeReading(b:Block,r?:Reading) {
    if (!r) return "Pendiente de ejecución"
    const roles=this.game.playerConfigManager?.profiles ?? []
    const paint=b.query?.source==="paint"
    const header=paint ? r.values.coverage+" % del suelo · "+r.values.teams+" roles"+(r.values.tie ? " · Empate" : "") :
      r.values.started ? r.values.finishers+" en meta · "+r.values.goal+" vueltas para ganar" : "Sin iniciar"
    return [header,...r.roles.map(([id,row])=>{
      const name=roles.find((p:any)=>p.id===id)?.name ?? id
      return (row.leads || row.winner ? "★ " : "")+name+" · "+(paint ? row.coverage+" % · "+row.marks+" marcas"+(row.mostMarks ? " ★" : "") :
        row.laps+" vueltas · "+row.finishers+" en meta")
    })].join("\n")
  }

  private summary(b: Block) {
    const lap = b.listen?.match(/^(lap:.+)\/(\d+)$/)
    const source = this.signals.find(s => s.id === (lap?.[1] ?? b.listen))
    const circuit = source?.group === "Circuitos" && source.name.split(" · ")
    const signal = circuit && circuit.length > 1 ? circuit.slice(1).join(" · ") + (lap ? " " + lap[2] : "") + " · " + circuit[0]
      : source?.input ? source.name : b.listen || "Elige una señal"
    const limit = waitLimit(b)
    const timing = limit == null ? "∞ · " : limit === 0 ? "Al instante · " : limit + " s · "
    switch (b.type) {
      case "query": return b.query ? this.sourceOptions()[b.query.source+":"+b.query.id] ?? "Origen no disponible" : "Elige un origen"
      case "camera_profile": return b.profileId ?
        normalizeCameraProfiles(this.logic.gameConfig.cameraProfiles).find(p=>p.id===b.profileId)?.name || "Perfil no disponible" :
        "Volver a la cámara del rol"
      case "emit_signal": return b.paint ? "Limpiar "+b.paint.percent+" % · "+(b.paint.role ? "Un rol" : "Todos") : this.signals.find(s => s.start && s.id === b.signalName)?.name || b.signalName || "evento"
      case "time_wait": {
        const n = [b.signalStart, b.signalEnd, ...(b.intervalSignals ?? [])].filter(Boolean).length
        return (b.duration ?? 0) + " s · " + n + (n === 1 ? " pulso" : " pulsos")
      }
      case "wait_signal": return timing + signal
      case "condition": return timing +
        (b.condition === "query" ? this.querySummary(b) : b.condition === "players" ? thresholdText(b) : b.condition === "flag" ? b.flag || "Propiedad" : signal)
      case "fork": return b.next && b.alternate ? "Dos hilos simultáneos" : b.next || b.alternate ? "Una salida conectada" : "Sin salidas conectadas"
      case "join": return !b.joinMode || b.joinMode === "all" ? "Esperar a todos" :
        (b.joinMode === "any" ? "Cualquiera" : b.count + " hilos") + (b.remaining === "continue" ? " · Seguir" : " · Cancelar")
      case "loop_game": return b.loopMode === "until" ? "Hasta · " + (b.condition === "query" ? this.querySummary(b) : b.condition === "players" ? thresholdText(b) : b.condition === "flag" ? b.flag : signal) : b.loopMode === "count" ? "Repetir × " + b.count : "Continuo"
      case "property": return (b.remove ? "Quitar " : "Asignar ") + (b.flag ?? "")
      case "logic_trap": case "checkpoint": return (isSignalTrap(b) ? timing : "") + ({ all:"Todos", actor:"Quien activó", role:"Rol · " + (b.role ?? "…"),
        random:(b.count ?? 1) + " al azar", missing:"Sin " + (b.flag ?? ""), marked:"Con " + (b.flag ?? ""), inactive:"Sin activar · " + signal })[b.target ?? "all"]
      default: return b.type === "end_thread" ? "Cerrar este camino" : "Terminar todos los hilos"
    }
  }

  private querySummary(b:Block) {
    const source=this.blocks.find(n=>n.id===b.queryId)?.query?.source
    if (!source || !b.field) return "Elige una consulta"
    const s=dataSources[source]
    const labels:Record<string,string>={...s.totals,...s.shared,...s.roles}
    return (labels[b.field] ?? "Dato")+" "+(b.compare ?? ">=")+" "+(b.count ?? 1)
  }

  private card(b: Block, i: number, variant?:ReturnType<typeof profileFlow>) {
    const node = make("div","mf-node")
    node.dataset.id = b.id
    if (variant) {
      const origin=variant.base.has(b.id) ? variant.changes.has(b.id) ? "Ajustado" : "Mapa" :
        variant.victoryIds.has(b.id) ? "Victoria" : "Propio"
      node.dataset.origin=origin
      node.append(make("span","mf-origin",origin))
    }
    node.dataset.selected = String(this.selected.has(b.id))
    node.style.cssText = "left:"+b.x+"px;top:"+b.y+"px;--tone:"+(types[b.type]?.[1] ?? "#c4d5e3")
    node.tabIndex = 0
    node.setAttribute("aria-label", (i+1) + " · " + title(b))
    node.onkeydown = e => { if (e.key === "Enter" && e.target === node) this.choose(b, e.shiftKey) }
    if (!this.reachable.has(i)) {
      node.dataset.offline = "true"
      node.title = "Sin camino desde Inicio. Este bloque se ignora durante Play."
      node.append(make("span","mf-entry","SIN CONEXIÓN"))
    }
    if (i === 0) node.append(make("span","mf-entry","▶  INICIO · PLAY"))
    else if (b.playStart) node.append(make("span","mf-entry mf-extra","▶  PLAY + · HILO " + (this.starts.indexOf(i)+1)))
    const row = make("div","mf-row")
    row.append(make("span","mf-dot"), make("b","",title(b)), make("span","mf-id",String(i+1).padStart(2,"0")))
    row.lastElementChild!.setAttribute("style","margin-left:auto")
    const sub = make("div","mf-summary",this.summary(b))
    sub.title = sub.textContent
    node.append(make("span","mf-in"),row,sub)
    ports(b).forEach((name,n) => {
      const port = n ? "alternate" : "next"
      const chosen = this.wiring?.b === b && this.wiring.port === port
      const dest = this.blocks.findIndex(d => d.id === b[port])
      const out = button(name + (dest < 0 ? "  ＋" : "   → " + (dest+1)), () => {
        this.wiring = chosen ? undefined : { b, port }
        this.selected = new Set([b.id])
        this.render()
      }, "mf-out" + (chosen ? " on" : ""), "Conectar " + name + " de " + (i+1))
      out.disabled = this.lock
      out.onpointerdown = ev => this.wireDrag(ev, b, port)
      out.style.setProperty("--wire", n ? "#ffbf73" : "#76dec9")
      node.append(out)
    })
    this.stage.append(node)
    this.nodes.set(b.id,node)
  }

  private choose(b: Block, multi: boolean) {
    const wire = this.wiring
    if (wire && !this.lock) {
      this.mutate(() => { wire.b[wire.port] = b.id })
      return
    }
    if (!multi) this.selected.clear()
    if (multi && this.selected.has(b.id)) this.selected.delete(b.id)
    else this.selected.add(b.id)
    this.examplesOpen = false
    this.render()
    this.viewport.focus({preventScroll:true})
  }

  private lines() {
    this.svg.replaceChildren()
    const all = new Map(this.blocks.map(b => [b.id,b]))
    for (const [index,b] of this.blocks.entries()) ports(b).forEach((_,i) => {
      const dest = all.get((i ? b.alternate : b.next) ?? "")
      if (!dest) return
      const x = b.x+184, y = b.y+62+i*24, tx = dest.x, ty = dest.y+35
      const gap = (tx-x)*0.55
      const bottom = Math.max(b.y,dest.y)+128
      const d = tx > x+38 ? "M"+x+" "+y+" C"+(x+gap)+" "+y+" "+(tx-gap)+" "+ty+" "+tx+" "+ty :
        "M"+x+" "+y+" C"+(x+44)+" "+y+" "+(x+44)+" "+bottom+" "+x+" "+bottom+
        " H"+tx+" C"+(tx-40)+" "+bottom+" "+(tx-40)+" "+ty+" "+tx+" "+ty
      const path = document.createElementNS("http://www.w3.org/2000/svg","path")
      path.dataset.edge = index + ":" + i
      if (!this.reachable.has(index)) path.setAttribute("opacity",".32")
      path.setAttribute("d",d+" m-10 -4 l6 4 -6 4")
      path.setAttribute("fill","none")
      path.setAttribute("stroke",i ? "#e9a95f" : "#55c6b3")
      path.setAttribute("stroke-width",this.selected.has(b.id) ? "2.6" : "1.7")
      if (i) path.setAttribute("stroke-dasharray","6 3")
      this.svg.append(path)
    })
  }

  private wireDrag(e: PointerEvent, b: Block, port: Port) {
    if (this.lock || e.button !== 0) return
    const source = e.currentTarget as HTMLElement
    const r = this.viewport.getBoundingClientRect()
    const wire = document.createElementNS("http://www.w3.org/2000/svg","path")
    wire.setAttribute("stroke", port === "next" ? "#76dec9" : "#ffbf73")
    wire.setAttribute("stroke-width","2.5")
    wire.setAttribute("fill","none")
    source.setPointerCapture(e.pointerId)
    source.onpointermove = ev => {
      if (Math.hypot(e.clientX-ev.clientX,e.clientY-ev.clientY) < 5) return
      const x = b.x+184, y = b.y+(port === "next" ? 62 : 86)
      const tx = (ev.clientX-r.left-this.pan.x)/this.pan.z, ty = (ev.clientY-r.top-this.pan.y)/this.pan.z
      wire.setAttribute("d","M"+x+" "+y+" C"+(x+60)+" "+y+" "+(tx-60)+" "+ty+" "+tx+" "+ty)
      this.svg.append(wire)
    }
    source.onpointerup = source.onpointercancel = ev => {
      source.onpointermove = source.onpointerup = source.onpointercancel = null
      if (!wire.isConnected) return
      wire.remove()
      const target = document.elementFromPoint(ev.clientX,ev.clientY)?.closest<HTMLElement>(".mf-node")
      if (target && target.dataset.id !== b.id) this.mutate(() => { b[port] = target.dataset.id })
    }
  }

  private drag(e: PointerEvent) {
    const el = e.target as Element
    if (el.closest("button,.mf-empty") || e.button !== 0) return
    const id = el.closest<HTMLElement>(".mf-node")?.dataset.id
    const b = this.blocks.find(b => b.id === id)
    if (b && this.wiring) { this.choose(b,false); return }
    const pan = { ...this.pan }
    const moving = b && !this.lock ? this.blocks.filter(item => this.selected.has(b.id) ? this.selected.has(item.id) : item === b) : []
    const starts = moving.map(item => ({x:item.x,y:item.y}))
    const before = moving.length ? structuredClone(this.blocks) : []
    let moved = false
    this.viewport.setPointerCapture(e.pointerId)
    this.viewport.onpointermove = ev => {
      const dx = ev.clientX-e.clientX, dy = ev.clientY-e.clientY
      if (!moved && Math.hypot(dx,dy) < 4) return
      moved = true
      if (!moving.length) { this.pan.x = pan.x+dx; this.pan.y = pan.y+dy; this.transform(); return }
      moving.forEach((item,i) => {
        item.x = Math.round((starts[i].x+dx/pan.z)/5)*5
        item.y = Math.round((starts[i].y+dy/pan.z)/5)*5
        const node = this.nodes.get(item.id)!
        node.style.left = item.x+"px"
        node.style.top = item.y+"px"
      })
      this.lines()
    }
    this.viewport.onpointerup = this.viewport.onpointercancel = () => {
      this.viewport.onpointermove = this.viewport.onpointerup = this.viewport.onpointercancel = null
      if (moved && moving.length) {
        this.selected = new Set(moving.map(item => item.id))
        this.undo.push(before)
        if (this.undo.length > 40) this.undo.shift()
        this.redo = []
        this.commit(false)
      } else if (!moved && b) this.choose(b,e.shiftKey)
      else if (!moved) { this.selected.clear(); this.wiring = undefined; this.render() }
    }
  }

  private transform() {
    const {x,y,z} = this.pan
    this.stage.style.transform = "translate("+x+"px,"+y+"px) scale("+z+")"
    this.viewport.style.backgroundPosition = x+"px "+y+"px"
    this.viewport.style.backgroundSize = 20*z+"px "+20*z+"px"
  }

  private zoom(factor: number, cx = this.viewport.clientWidth/2, cy = this.viewport.clientHeight/2) {
    const { x,y,z } = this.pan
    const next = Math.max(.25, Math.min(2, z*factor))
    this.pan = { x:cx-(cx-x)*next/z, y:cy-(cy-y)*next/z, z:next }
    this.transform()
  }

  private fit() {
    if (!this.blocks.length) return
    const xs = this.blocks.map(b => b.x), ys = this.blocks.map(b => b.y)
    const x = Math.min(...xs), y = Math.min(...ys)
    const w = Math.max(...xs)-x+184, h = Math.max(...ys)-y+132
    const width = this.viewport.clientWidth || 750, height = this.viewport.clientHeight || 360
    const z = Math.max(.25,Math.min(1.12,(width-70)/w,(height-60)/h))
    this.pan = { x: Math.max(28,(width-w*z)/2)-x*z, y: Math.max(35,(height-h*z)/2)-y*z+12, z }
    this.transform()
  }

  browse(direction: number) {
    const trace: FlowVisit[] = this.game.roomDay?.flow?.trace ?? []
    if (!this.lock || !trace.length) return
    const i = this.focused ? trace.indexOf(this.focused) : -1
    const next = i < 0 ? (direction < 0 ? trace.length-1 : 0) : Math.max(0, Math.min(trace.length-1, i+direction))
    this.focusVisit(trace[next])
  }

  private focusVisit(visit: FlowVisit) {
    const b = this.blocks[visit.index]
    if (!b) return
    this.focused = visit
    this.selected = new Set([b.id])
    this.pan.x = this.viewport.clientWidth/2 - (b.x + 92) * this.pan.z
    this.pan.y = this.viewport.clientHeight/2 - (b.y + 46) * this.pan.z
    this.render()
    this.side.querySelector(".mf-trace .on")?.scrollIntoView({block:"nearest"})
  }

  private paintTrace(trace: FlowVisit[]) {
    const log = this.side.querySelector(".mf-trace")
    if (!log) return
    if (this.focused && !trace.includes(this.focused)) this.focused = undefined
    const edges = new Set<string>()
    const visited = new Set<number>()
    const rows: HTMLElement[] = []
    for (const step of trace) {
      const b = this.blocks[step.index]
      if (!b) continue
      const port = step.alternate ? 1 : 0
      const exit = ports(b)[port]
      const key = step.index + ":" + port
      visited.add(step.index)
      edges.add(key)
      const row = button("", () => this.focusVisit(step), step === this.focused ? "on" : "")
      const name = b.type === "emit_signal" ? this.summary(b) : title(b)
      const dest = step.to < 0 ? "Fin" : String(step.to + 1).padStart(2,"0")
      row.append(make("small","",step.at.toFixed(2)+" s  ·  H"+step.thread),
        make("b","",String(step.index+1).padStart(2,"0")+"  "+name),
        make("span","",exit ? (exit === "Seguir" ? "" : exit+" ")+"→ "+dest : "■"))
      row.title = row.textContent ?? ""
      rows.push(row)
    }
    log.replaceChildren(...rows.reverse())
    if (!rows.length) log.textContent = "Aquí verás cada salida al completarse el bloque."
    this.blocks.forEach((b,i) => {
      const node = this.nodes.get(b.id)!
      node.dataset.visited = String(visited.has(i))
      node.querySelectorAll<HTMLElement>(".mf-out").forEach((port, n) => {
        port.dataset.taken = String(edges.has(i + ":" + n))
      })
    })
    this.svg.querySelectorAll("path").forEach(path => {
      path.dataset.taken = String(edges.has(path.dataset.edge!))
    })
  }

  progress() {
    const flow: FlowView | undefined = this.game.roomDay?.flow
    const second = Math.floor(this.logic.configRuntime.totalTime ?? 0)
    if (this.lastSecond === second && this.lastFlow === flow) return
    const traceChanged = this.lastFlow?.trace !== flow?.trace || this.lastSecond < 0
    const changed = this.lastFlow !== flow || this.lastSecond < 0
    this.lastFlow = flow
    this.lastSecond = second
    const threads = flow?.threads ?? []
    this.status.textContent = this.lock ? (this.game.roomDay?.status === "finished" ? "Finalizada" : this.logic.configRuntime.isPaused ? "Pausa" : "En curso") +
      " · " + threads.length + " hilos" : this.blocks.length + " bloques"
    if (!this.lock && this.starts.length > 1) this.status.textContent += " · " + this.starts.length + " inicios"
    const highlights = new Set(threads.map(t => this.blocks[t.index]?.id))
    this.nodes.forEach((node,id) => node.dataset.running = String(highlights.has(id)))
    if (traceChanged && this.lock) this.paintTrace(flow?.trace ?? [])
    this.element.dataset.playing = String(this.lock && this.game.roomDay?.status === "playing")
    let latest: FlowView["heard"][number] | undefined
    for (const pulse of flow?.heard ?? []) if (!latest || pulse[2] >= latest[2]) latest = pulse
    this.hint.textContent = this.game.roomDay?.flowWarning ?? flow?.error ?? (this.wiring ? "Selecciona el bloque de destino o añade uno nuevo. Esc para cancelar." :
      this.lock ? latest ? "Último pulso · " + latest[0] + " × " + latest[1] : "Esperando el primer pulso" :
        "Arrastra un bloque para moverlo o una salida para conectarla.")
    const result=this.side.querySelector(".mf-reading")
    if (result && this.current) result.textContent=this.describeReading(this.current,flow?.readings?.find(([id])=>id===this.current?.id)?.[1])
    const live = this.side.querySelector(".mf-running")
    if (live) {
      if (changed || !live.childElementCount) {
        live.replaceChildren()
        if (!threads.length) live.textContent = flow?.error || (this.game.roomDay?.status === "finished" ? "Partida finalizada" : "Sin hilos activos")
        for (const t of threads) {
          const row = make("div","mf-lane")
          const held = t.held !== undefined
          const action = (action:"hold"|"release"|"cancelThread") => this.game.roomDay.control(action,true,t.thread)
          row.append(make("span"), button(held ? "▶" : "Ⅱ", () => action(held ? "release":"hold"), "",
            (held ? "Reanudar":"Pausar") + " hilo " + t.thread), button("×",() => action("cancelThread"),"mf-danger","Terminar hilo " + t.thread))
          live.append(row)
        }
      }
      live.querySelectorAll("span").forEach((el,i) => {
        const t = threads[i]
        const block = this.blocks[t.index]
        const duration = countdownDuration(block)
        const time = t.join ? t.join.arrived + "/" + t.join.required + " en Unir" : duration ? countdownSeconds(duration, t, this.logic.configRuntime.totalTime) + " s restantes" :
          block && waitsForInput(block) ? (block.type === "condition" ? "En espera" : "Esperando señal") : Math.floor(Math.max(0,(t.held ?? this.logic.configRuntime.totalTime)-t.at)) + " s"
        const count = t.measured == null ? "" : " · " + t.measured + " ahora" +
          (t.armed === false ? " · esperando " + block.minContenders + " para activar" : "")
        el.textContent = "Hilo " + t.thread + " · Nº " + (t.index+1) + " · " + time + count +
          (t.iteration ? " · vuelta " + t.iteration : "")
      })
    }
  }


  // A wire coming back from the start's own branch can be a deliberate loop.
  // Only offer to remove inputs from outside the branch.
  private externalInputs(start: Block) {
    const reachable = new Set<Block>()
    const byId = new Map(this.blocks.map(b => [b.id,b]))
    const pending = [start]
    while (pending.length) {
      const item = pending.pop()!
      if (reachable.has(item)) continue
      reachable.add(item)
      for (const dest of [item.next,item.alternate]) {
        const next = dest && byId.get(dest)
        if (next) pending.push(next)
      }
    }
    return this.blocks.filter(item => !reachable.has(item) && (item.next === start.id || item.alternate === start.id))
  }

  private startControls(box: HTMLElement, b: Block, index: number) {
    const row = make("div","mf-starts")
    if (index === 0) {
      if (this.starts.length > 1) row.append(make("strong","","▶ Inicio principal · Hilo 1"))
      else return
    } else {
      const replace = button("Iniciar Play aquí", () => this.mutate(() => {
        delete b.playStart
        this.blocks.splice(index,1)
        this.blocks.unshift(b)
      }),"mf-replace")
      replace.title = "Cambiar el inicio principal"
      if (b.playStart) {
        row.append(make("strong","","▶ Play + · Hilo " + (this.starts.indexOf(index)+1)),
          button("Quitar inicio adicional",()=>this.mutate(()=>{ delete b.playStart })),replace)
        const incoming = this.externalInputs(b)
        if (incoming.length) {
          row.append(make("p","","También llegan cables de otros bloques. Cada llegada puede ejecutar este camino otra vez."),
            button("Separar entradas externas",()=>this.mutate(()=>{
              for (const other of incoming) {
                if (other.next === b.id) other.next = null
                if (other.alternate === b.id) other.alternate = null
              }
            })))
        }
      } else {
        const add = button("Iniciar Play aquí +",()=>this.mutate(()=>{ b.playStart = true }),"mf-add-start")
        add.disabled = this.starts.length >= MAX_THREADS
        add.title = add.disabled ? "Máximo de 32 inicios" : "Añadir un hilo al iniciar la partida"
        row.append(replace,add,make("p","","Con + se inicia otro hilo al mismo tiempo que el principal."))
      }
    }
    box.append(row)
  }

  private inspector() {
    const box = this.side
    box.replaceChildren()
    const note = (text: string) => box.append(make("p","",text))
    const caption = (text: string) => box.append(make("div","mf-kicker",text))
    const b = this.current
    if (this.inspectedId !== b?.id) box.scrollTop = 0
    this.inspectedId = b?.id
    if (this.lock) {
      box.append(make("div","mf-running","En ejecución"))
      caption("Recorrido · último paso arriba")
      box.append(make("div","mf-trace"))
    }
    const variant=this.panel.variantFlow
    if (variant && !this.lock && !this.examplesOpen) {
      if (!b) {
        caption("Herencia del mapa")
        note("Los bloques del mapa se actualizan con el original. Todo lo que edites aquí se guarda solo en esta configuración.")
        if (this.blocks.some((item,i)=>variant.base.has(item.id) && item.type==="end_game" && this.reachable.has(i)))
          note("El mapa también tiene un fin de partida. El primero que se alcance detiene todos los hilos.")
        if (variant.changes.size || this.panel.editingProfile.flowEdits?.primary) {
          box.append(button("Restaurar herencia",()=>this.mutate(()=>{
            const profile=this.panel.editingProfile
            const local=variant.blocks.filter(n=>!variant.base.has(n.id)).map(n=>
              n===variant.blocks[0] ? {...n,playStart:true} : n)
            const {blocks}=profileFlow(this.logic.gameConfig.sequences,{
              ...profile,sequences:local,flowEdits:{patches:[],victoryIds:[...variant.victoryIds]}
            })
            this.blocks=blocks as Block[]
          },true)))
        }
      } else if (variant.base.has(b.id)) {
        caption(variant.changes.has(b.id) ? "Mapa · Ajustado aquí" : "Heredado del mapa principal")
        note("Los cambios en este bloque solo afectan a esta configuración.")
      }
      if (variant.adapted && (!b || b.id===variant.adapted.id))
        note(variant.adapted.adjusted.count===0 ? "Una plaza · Termina al caer el jugador." :
          "El reparto actual usa una victoria individual.")
      if (variant.victoryIds.size && (!b || variant.victoryIds.has(b.id))) {
        box.append(button("Quitar hilo de victoria",()=>{
          this.selected=new Set(variant.victoryIds)
          this.remove()
        },"mf-danger"))
      }
    }
    if ((!b || this.examplesOpen) && !this.lock) {
      caption("Biblioteca")
      box.append(make("h3","","Ejemplos editables"))
      note("Elige un flujo y sustituye las señales de ejemplo por las de tu mapa.")
      const area=paintTargets(this.game)[0]
      if (area) {
        const item=button("",()=>{
          const done=block("emit_signal",510,0,{signalName:"mitad_pintada"})
          const query=block("query",0,0,{query:{source:"paint",id:area.id}})
          const check=block("condition",255,0,{condition:"query",queryId:query.id,field:"coverage",compare:">=",count:50,
            conditionMode:"wait",next:done.id})
          query.next=check.id
          this.insert([query,check,done])
        },"mf-example")
        item.append(make("strong","","Mitad del suelo pintado"),make("span","","Consulta "+area.name+" y avisa al alcanzar el 50 %."))
        box.append(item)
      }
      for (const [name, hint, makeBlocks] of examples) {
        const item = button("", () => this.insert(makeBlocks()),"mf-example")
        item.append(make("strong","",name),make("span","",hint))
        box.append(item)
      }
      if (this.blocks.length) box.append(button("Copiar todo el flujo", () => this.copy(true)))
      if (this.clipboard.length) box.append(button("Pegar " + this.clipboard.length + (this.clipboard.length === 1 ? " bloque" : " bloques"), () => this.paste()))
      return
    }
    if (!b) { note("Selecciona un bloque para inspeccionarlo."); return }
    const index = this.blocks.indexOf(b)
    caption("Bloque " + (index+1) + "  /  " + (types[b.type]?.[0] ?? b.type))
    box.append(make("h3","",title(b)))
    if (!this.lock) this.startControls(box,b,index)
    if (!this.reachable.has(index)) note("Sin conexión. Conecta una salida o añade un inicio con + para activarlo.")
    if (this.lock) note("Detén la simulación para editar el flujo.")
    const field = (label: string, input: HTMLInputElement | HTMLSelectElement) => {
      const group = make("label",input.type === "checkbox" ? "mf-check" : "")
      input.setAttribute("aria-label", label)
      input.disabled = this.lock
      if (input.type === "checkbox") group.append(input, label)
      else group.append(label, input)
      box.append(group)
      return input
    }
    const select = (label: string, value: string, choices: Record<string,string>, save: (v: string) => void) => {
      const el = make("select")
      for (const [key, text] of Object.entries(choices)) el.add(new Option(text,key))
      el.value = value
      el.onchange = () => this.mutate(() => save(el.value))
      field(label,el)
    }
    const input = (label: string, value: string, save: (v:string)=>void, type = "text", hint = "") => {
      const el = make("input")
      el.type = type
      el.value = value
      el.placeholder = hint
      el.maxLength = 256
      if (type === "number") el.step = "any"
      el.onchange = () => this.mutate(() => save(el.value.trim()))
      field(label,el)
      return el
    }
    const num = (label: string, value: number, save: (v:number) => void, min=0, integer=false) => {
      const el = input(label,String(value),v => save(Math.max(min,integer ? Math.floor(+v) : +v)), "number")
      el.min = String(min)
      el.step = integer ? "1" : "0.1"
    }
    const check = (label: string, value: boolean, save: (v:boolean)=>void) => {
      const el = make("input")
      el.type = "checkbox"
      el.checked = value
      el.onchange = () => this.mutate(() => save(el.checked))
      field(label,el)
    }
    const flag = () => input("Propiedad del jugador", b.flag ?? "", v => b.flag = v,"text","Ej. tiene_llave")
    const listen = () => {
      const lap = b.listen?.match(/^(lap:.+)\/(\d+)$/)
      const signal = lap?.[1] ?? b.listen ?? ""
      box.append(signalPicker(this.signals, signal, this.lock, id => this.mutate(() => b.listen = id)))
      if (signal.startsWith("lap:")) {
        num("Vuelta concreta (0 = todas)", Number(lap?.[2] ?? 0), n => {
          b.listen = n ? signal + "/" + Math.min(n, 9999) : signal
        }, 0, true)
      }
      if (!b.listen) box.append(make("p","mf-warning","Falta seleccionar la señal."))
    }
    const roles:Record<string,string> = Object.fromEntries((this.game.playerConfigManager?.profiles ?? []).map((r:any)=>[r.id,r.name]))
    const queries=this.blocks.filter(n=>n.type==="query" && n.query)
    const useQuery=(id:string)=>{
      b.queryId=id || undefined
      b.role=undefined
      b.compare=">="
      b.count=1
      b.field=queries.find(n=>n.id===id)?.query?.source==="race" ? "finishers" : "coverage"
    }
    const predicate = () => {
      select("Comprobar", b.condition ?? "heard", { heard:"Se recibió una señal", flag:"Tiene una propiedad", players:"Jugadores y equipos", query:"Resultado de consulta" }, v => {
        if (v==="query") useQuery(queries.at(-1)?.id ?? "")
        if (b.condition==="query" && v!=="query") {
          delete b.role
          delete b.queryId
          delete b.field
          delete b.count
          delete b.compare
        }
        b.condition=v as DayBlock["condition"]
      })
      if (b.condition==="query") {
        const choices:Record<string,string>={"":"Elige una consulta…"}
        for (const q of queries) choices[q.id]=(this.blocks.indexOf(q)+1)+" · "+(q.label || this.summary(q))
        select("Consulta",b.queryId ?? "",choices,useQuery)
        const chosen=queries.find(q=>q.id===b.queryId)
        const query=chosen?.query
        if (chosen && !this.reachable.has(this.blocks.indexOf(chosen))) note("La consulta está desconectada y no se ejecutará.")
        if (!query) {note("Añade y conecta un bloque Consultar antes de esta decisión.");return}
        const source=dataSources[query.source]
        select("Ámbito",b.role ?? "",{"":"Toda la zona o pista",...roles},v=>{
          b.role=v || undefined
          if (!Object.hasOwn(source.shared,b.field ?? "")) b.field=query.source==="paint" ? "coverage" : "finishers"
        })
        const fields={...source.shared,...(b.role ? source.roles : source.totals)}
        select("Dato",b.field ?? "",fields,v=>b.field=v)
        if (!Object.hasOwn(fields,b.field ?? "")) note("Elige un dato compatible con el origen actual.")
        select("Comparación",b.compare ?? ">=",comparisons,v=>b.compare=v as DayBlock["compare"])
        num("Valor",b.count ?? 1,v=>b.count=v)
        note(b.type==="loop_game" || waitsForInput(b) ? "Se actualiza durante la espera. Primero debe ejecutarse Consultar." :
          "Usa la última lectura de ese bloque. Si todavía no se ejecutó, sale por No.")
        return
      }
      if (b.condition === "flag") { flag(); note("Comprueba a quien activó el hilo o, si no hay activador, a cualquier jugador.") }
      else if (b.condition === "players") {
        const teams = countsTeams(b.metric)
        caption("Reglas de victoria")
        if (!this.lock && b.type === "condition") {
          const quick = make("div","mf-row mf-victory")
          for (const team of [false,true]) quick.append(button(team ? "Último equipo vivo" : "Último jugador vivo",
            () => this.mutate(()=>Object.assign(b,survivorRule(team)))))
          box.append(quick)
        }
        select("Contar",b.metric ?? "players",metrics,v=>{
          b.metric = v as DayBlock["metric"]
          if (teams !== countsTeams(b.metric)) {
            delete b.role
            delete b.team
            delete b.minContenders
          }
        })
        const pair = make("div","mf-comparison")
        select("Comparación",b.compare ?? ">=",comparisons,v=>b.compare=v as DayBlock["compare"])
        const operator = box.lastElementChild!
        num("Cantidad",b.count ?? 1,v=>b.count=v,0,true)
        pair.append(operator,box.lastElementChild!)
        box.append(pair)
        if (teams) {
          select("Agrupar por",b.groupBy ?? "team",{team:"Equipo asignado",role:"Cada rol es un equipo"},v=>b.groupBy=v as DayBlock["groupBy"])
          note(b.groupBy === "role" ? "Cada rol presente cuenta como un equipo." :
            "Asigna equipos en Config Jugador → Test Aplicar. También se reconoce un rol vinculado a un único equipo. Quien no tenga equipo queda fuera del recuento.")
          if (b.metric !== "teams") note("Un equipo sigue vivo mientras le quede al menos un jugador vivo.")
        } else {
          const roles: Record<string,string> = {"":"Todos los roles"}
          for (const profile of this.game.playerConfigManager?.profiles ?? []) roles[profile.id] = profile.name
          if (b.role && !roles[b.role]) roles[b.role] = b.role
          select("Filtrar por rol",b.role ?? "",roles,v=>b.role=v || undefined)
          input("Filtrar por equipo",b.team ?? "",v=>b.team=v || undefined,"text","Todos · Ej. 1")
        }
        if (b.type === "condition" && waitsForInput(b)) {
          check("Exigir un mínimo inicial",!!b.minContenders,on=>b.minContenders=on ? 2 : undefined)
          if (b.minContenders) {
            num(teams ? "Equipos vivos para activar" : "Jugadores vivos para activar",b.minContenders,v=>b.minContenders=v,1,true)
            note("La regla se activa al alcanzar ese mínimo simultáneo y sigue activa aunque la cantidad baje.")
          }
        }
        if (b.type === "condition" && waitLimit(b) == null) note("Vigila los cambios durante toda la espera. Al cumplirse, sale por Sí una vez.")
      } else listen()
    }
    const targets = () => {
      const choices: Record<string,string> = { all:"Todos", actor:"Quien activó la señal", role:"Por rol", random:"Cantidad al azar",
        inactive:"Quienes no activaron la señal" }
      if (b.type !== "property") Object.assign(choices, { missing:"Sin la propiedad", marked:"Con la propiedad" })
      select("Jugadores afectados",b.target ?? "all",choices,v => b.target=v as DayBlock["target"])
      if (b.target === "role") {
        const roles: Record<string,string> = { "":"Elige un rol…" }
        for (const p of this.game.playerConfigManager?.profiles ?? []) roles[p.id] = p.name
        select("Rol",b.role ?? "",roles,v => b.role=v)
      } else if (b.target === "random") num("Cantidad de jugadores",b.count ?? 1,v => b.count=v,1,true)
      else if (b.target === "inactive") {
        listen()
        if (b.type !== "logic_trap") note("Se comprueba la participación individual desde el inicio de la partida.")
      }
      else if (b.target === "missing" || b.target === "marked") flag()
      else if (b.target === "actor" && !b.trapSignal) note("Usa antes un listener que reciba un pulso de jugador.")
    }
    input("Nombre del bloque",b.label ?? "",v => b.label=v,"text",types[b.type]?.[0])
    if (b.type==="query") {
      const choices=this.sourceOptions()
      select("Consultar datos de",b.query ? b.query.source+":"+b.query.id : "",{"":"Elige un origen…",...choices},v=>{
        const split=v.indexOf(":")
        b.query=v ? {source:v.slice(0,split) as Source,id:v.slice(split+1)} : undefined
      })
      if (!b.query || !choices[b.query.source+":"+b.query.id]) note("Selecciona un área de pintura activa o una pista con puntos de control.")
      else {
        note(b.query.source==="paint" ? "Consulta quién lidera en suelo pintado o en marcas sobre objetos. Cada marca cuenta si su centro está dentro del área. Un empate deja el liderazgo vacante." :
          "Se consultan las vueltas, los pilotos en meta y la victoria por rol de la carrera actual.")
        note("Conecta una Condición o un Bucle y elige Resultado de consulta.")
        if (this.lock) box.append(make("div","mf-reading",this.describeReading(b,this.game.roomDay?.flow?.readings?.find(([id])=>id===b.id)?.[1])))
      }
    }
    if (b.type === "camera_profile") {
      const profiles = normalizeCameraProfiles(this.logic.gameConfig.cameraProfiles)
      const choices = Object.fromEntries(profiles.map(p=>[p.id,p.name]))
      const missing = b.profileId && !Object.hasOwn(choices,b.profileId)
      if (missing) choices[b.profileId!] = "Perfil no disponible"
      select("Perfil de cámara", b.profileId ?? "", {"":"Volver a la cámara del rol", ...choices}, id=>b.profileId=id)
      if (missing) note("Este perfil ya no existe. Se usará la cámara del rol.")
      else note("Cambia la vista de todos al pasar por aquí. El hilo continúa de inmediato. Otro bloque de cámara puede devolver la vista al rol.")
      note("Las cámaras temporales de carrera y de vehículo tienen prioridad mientras estén activas.")
      if (!this.lock) box.append(button("Abrir Cámaras",()=>this.panel.tabCameras.click()))
    }
    if (b.type === "emit_signal") {
      const areas=paintTargets(this.game)
      const targets = this.signals.filter(s => s.start)
      const target = targets.find(s => s.id === b.signalName)
      if (areas.length || b.paint || targets.length || b.signalName?.startsWith("raceStart:")) {
        const options: Record<string,string> = { "":"Solo emitir una señal" }
        for (const s of targets) options[s.id] = s.name
        if (!target && b.signalName?.startsWith("raceStart:")) options[b.signalName] = "Pista no disponible"
        for (const a of areas) options["paint:"+a.id]="Pintura · "+a.name
        if (b.paint && !options["paint:"+b.paint.area]) options["paint:"+b.paint.area]="Área no disponible"
        select(areas.length || b.paint ? "Objeto de la señal" : "Iniciar objeto", b.paint ? "paint:"+b.paint.area : b.signalName && options[b.signalName] ? b.signalName : "", options, v => {
          if (v.startsWith("paint:")) {
            b.paint={percent:100,...b.paint,area:v.slice(6)}
            if (!b.signalName || b.signalName==="evento" || target) b.signalName="pintura_actualizada"
            return
          }
          delete b.paint
          const prior = b.signalName?.slice("raceStart:".length) || b.autoCircuit
          b.signalName = v || "evento"
          const condition = this.blocks.find(n => n.id === b.next)
          if (v && condition?.autoCircuit && condition.autoCircuit === b.autoCircuit && condition.listen)
            condition.listen = condition.listen.replace(":" + prior, ":" + v.slice("raceStart:".length))
        })
      }
      if (b.paint) {
        const order=b.paint
        caption("Área de pintura")
        select("Afectar a",order.role ?? "",{"":"Todos los roles",...roles},v=>order.role=v || undefined)
        select("Acción de pintura",order.percent===100 ? "clear" : "random",{
          clear:order.role ? "Quitar toda la pintura del rol" : "Limpiar toda el área",random:"Quitar un porcentaje al azar"
        },v=>order.percent=v==="clear" ? 100 : 50)
        if (order.percent!==100) num("Porcentaje a quitar",order.percent,v=>order.percent=Math.min(v,100))
        note("Se aplica sobre la pintura actual del grupo elegido. La señal se emite al terminar.")
      }
      if (target) note("Inicia la pista desde cero al pasar por este bloque. La condición puede esperar una vuelta, una llegada o una victoria.")
      else input("Nombre de la señal",b.signalName ?? "",v => b.signalName=v)
    }
    if (b.type === "logic_trap") {
      targets()
      if (b.target !== "inactive") {
        check("Activar con una señal", !!b.trapSignal, enabled => b.trapSignal = enabled)
        if (b.trapSignal) listen()
      }
    }
    if (b.type === "wait_signal") listen()
    if (b.type === "condition") predicate()
    const limit = waitLimit(b)
    if (b.type === "condition" || b.type === "wait_signal" || isSignalTrap(b)) {
      const individual = isSignalTrap(b) && b.target === "inactive"
      const signal = b.type !== "condition" || !b.condition || b.condition === "heard"
      const setLimit = (seconds?: number) => {
        if (limit && !seconds) b.savedTimeout = limit
        b.conditionMode = seconds === 0 ? "check" : "wait"
        b.timeout = seconds
        if (seconds === 0) delete b.minContenders
      }
      if (!this.lock && b.type === "condition" && limit != null && b.playStart)
        box.append(button("Vigilar sin límite",()=>this.mutate(()=>setLimit()),"mf-add-start"))
      select("Al llegar al bloque", limit === 0 ? "check" : "wait", {
        check:"Solo comprobar", wait:"Esperar hasta que se cumpla"
      }, mode => setLimit(mode === "check" ? 0 : b.savedTimeout || undefined))
      check("Esperar sin límite de tiempo", limit == null, unlimited =>
        setLimit(unlimited ? undefined : b.savedTimeout || 10))
      if (limit != null) num("Tiempo límite en segundos", limit, setLimit)
      if (limit === 0) {
        note("Con 0 segundos se comprueba al instante, sin detener el hilo." +
          (signal ? " Una señal de una vuelta anterior no cuenta." : ""))
      } else {
        if (signal) {
          check("Aceptar si ya ocurrió", !!b.history, v => b.history=v)
          note(b.history ? "También cuenta una activación anterior de esta vuelta." :
            "Solo cuenta una nueva activación mientras el hilo espera.")
        }
        if (!individual) {
          const negative = b.type === "condition" ? "No" : "Sin señal"
          note(limit == null ? "El hilo espera sin vencer. La salida «" + negative + "» conserva su conexión." :
            "Si vence el plazo, continúa por «" + negative + "».")
        }
      }
      if (individual) {
        note(limit == null ? "Cada jugador debe activar la señal para que el hilo continúe." :
          (limit ? "Espera a todos. Al vencer el plazo, " : "Al llegar, ") +
          "solo elimina a quienes no activaron la señal en esta vuelta.")
      }
    }
    if (b.type === "fork") note("A y B empiezan a la vez. Conecta ambos al mismo bloque Unir para continuar juntos.")
    if (b.type === "join") {
      select("Continuar cuando lleguen", b.joinMode ?? "all", {
        all:"Todos los hilos", any:"Cualquier hilo", count:"Una cantidad de hilos"
      }, v => {
        b.joinMode = v as DayBlock["joinMode"]
        if (v === "count") b.count ??= 2
      })
      if (b.joinMode === "count") {
        num("Cantidad de hilos", b.count ?? 2, v => b.count=Math.min(32,v), 1, true)
        note("Cuenta solo los hilos que llegan aquí. Si faltan hilos, la salida no se activa.")
      }
      if (b.joinMode === "count" || b.joinMode === "any") {
        select("Hilos restantes", b.remaining ?? "cancel", {
          cancel:"Cancelar los restantes", continue:"Dejar que sigan"
        }, v => b.remaining=v as DayBlock["remaining"])
        note(b.remaining === "continue" ? "Los demás continúan hasta llegar a este bloque. La salida solo se activa una vez." :
          "Los demás hilos del mismo paralelo se detienen al alcanzar la meta.")
      } else note("Espera a todos los hilos activos del paralelo. La salida se activa una sola vez.")
      input("Señal al unir", b.result ?? "", v => b.result=v, "text", "Opcional")
    }
    if (b.type === "loop_game") {
      select("Repetir",b.loopMode ?? "forever",{ count:"Número de veces", until:"Hasta que ocurra", forever:"Sin límite" },v => b.loopMode=v as DayBlock["loopMode"])
      if (b.loopMode === "count") num("Repeticiones",b.count ?? 1,v => b.count=v,1,true)
      if (b.loopMode === "until") predicate()
      num("Pausa entre vueltas (s)",b.delay ?? 0,v => b.delay=v)
      note("Conecta Repetir al primer bloque de cada vuelta y el último de vuelta al bucle. Salir continúa al cumplirse la condición.")
    }
    if (b.type === "time_wait") {
      num("Duración en segundos",b.duration ?? 5,v => b.duration=v)
      box.append(button("Editar señales cronológicas", () => this.panel.openSignalConfig(structuredClone(b), null,
        (changes: Block) => this.mutate(() => Object.assign(b,changes)), false)))
    }
    if (b.type === "time_wait" || limit) {
      caption("Contador en pantalla")
      check(waitsForInput(b) ? "Mostrar contador de espera" : "Mostrar tiempo en el juego", !!b.showTimer, v => b.showTimer=v)
      if (b.showTimer) {
        input("Etiqueta del contador", b.timerLabel ?? "", v => b.timerLabel=v, "text", "Opcional, ej. Abrir puerta").maxLength = 40
        select("Estilo",b.timerStyle ?? "style1",{ style1:"Digital neón", style2:"Minimalista", style3:"Caja deportiva" },v => b.timerStyle=v)
        const position = timerPositions.find(p => p.id === b.timerPosition) ?? timerPositions[1]
        box.append(button("Posición · " + position.arrow + " " + position.label,
          () => this.panel.positionSelector.open(position.id, (v: string) => this.mutate(() => b.timerPosition=v))))
        note("Los contadores que coincidan en esta posición se apilarán.")
      }
    }
    if (["property","logic_trap","checkpoint"].includes(b.type)) {
      if (b.type !== "logic_trap") targets()
      if (b.type === "property") {
        flag()
        select("Operación", b.remove ? "remove":"add",{add:"Asignar",remove:"Quitar"},v => b.remove=v==="remove")
      }
      if (b.type === "logic_trap") {
        input("Mensaje de eliminación",b.message ?? "",v => b.message=v)
        note("Respeta las reglas de muerte lógica y reaparición del modo de juego.")
      }
      if (b.type === "checkpoint") {
        select("Acción del checkpoint",b.checkpointMode ?? "current",{
          current:"Guardar posición de cada jugador", fixed:"Guardar coordenadas", object:"Usar un punto del mapa",
          clear:"Borrar punto guardado", return:"Volver al punto guardado"
        },v => { b.checkpointMode=v as DayBlock["checkpointMode"]; if (v === "fixed") b.point ??= {x:0,y:1,z:0} })
        if (b.checkpointMode === "object") {
          const points: Record<string,string> = { "":"Elige un punto…" }
          for (const obj of this.game.sceneManager.scene.children) {
            const d = obj.userData
            if (d.uuid && ["checkpoint_collision","interactive_collision","spawn_point"].includes(d.mapObjectType)) {
              points[d.uuid] = d.logicProperties?.name || d.customName || d.mapObjectType + " · " + d.uuid.slice(0,5)
            }
          }
          select("Punto de control",b.pointId ?? "",points,v => b.pointId=v)
        }
        if (b.checkpointMode === "fixed") {
          const p = b.point ?? {x:0,y:1,z:0}
          for (const k of ["x","y","z"] as const) num("Coordenada " + k.toUpperCase(),p[k],v => b.point={...p,[k]:v},-1000000)
          box.append(button("Usar mi posición", () => this.mutate(() => {
            const {x,y,z} = this.game.character.getPosition()
            b.point = {x,y,z}
          })))
        }
        note("Para reaparecer aquí tras morir, usa la política de reaparición en checkpoint.")
      }
      input("Señal al terminar",b.result ?? "",v => b.result=v,"text","Opcional")
    }
    if (ports(b).length) caption("Conexiones")
    ports(b).forEach((name,i) => {
      const port = i ? "alternate" : "next"
      const options: Record<string,string> = { "":"Finalizar este hilo" }
      this.blocks.forEach((item,n) => options[item.id]=(n+1)+" · "+title(item))
      select(name,b[port] ?? "",options,v => b[port]=v || null)
    })
    if (this.lock) {
      box.querySelectorAll("button").forEach(el => el.disabled=true)
      return
    }
    box.append(make("hr"))
    const row = make("div","mf-row")
    row.append(button("Copiar", () => this.copy()),button("Duplicar", () => { this.copy(); this.paste() }),button("Eliminar", () => this.remove(),"mf-danger"))
    box.append(row)
    if (this.clipboard.length) box.append(button("Pegar " + this.clipboard.length + (this.clipboard.length === 1 ? " bloque" : " bloques"), () => this.paste()))
    if (this.selected.size > 1) note(this.selected.size + " bloques seleccionados. Copiar conserva sus conexiones internas.")
  }
}
