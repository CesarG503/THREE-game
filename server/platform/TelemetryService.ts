import { Prisma } from "@prisma/client"
import { prisma } from "../db/prisma.js"
import { AuthError } from "../services/AuthService.js"
import { ENGINE_CODES, MAP_METRICS, METRIC_RETENTION_DAYS, TELEMETRY_LIMITS, TELEMETRY_VERSION, isOneOf, type EngineArea } from "../shared/platformContract.js"
import { rateLimit } from "./rateLimit.js"

type Entry = { day: string; scope: string; subject: string; version: number; metric: string; count: number; sumMs: number; retries: number }
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)
const only = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).every((key) => keys.includes(key))

export class TelemetryService {
  private buffer = new Map<string, Entry>()
  private batches = new Map<string, number>()
  private cache = new Map<string, { until: number; versions: number[] }>()
  private flushing: Promise<void> | null = null
  private timers: NodeJS.Timeout[] = []

  async accept(batch: unknown, key: string): Promise<{ accepted: number }> {
    if (process.env.TELEMETRY_ENABLED === "false") return { accepted: 0 }
    rateLimit(`telemetry:${key}`, 120, 60_000)
    if (!object(batch) || !only(batch, ["v", "id", "events"]) || batch.v !== TELEMETRY_VERSION || typeof batch.id !== "string" || !batch.id.trim() || batch.id.length > 128 || !Array.isArray(batch.events) || batch.events.length > TELEMETRY_LIMITS.maxEvents) throw new AuthError(400, "Lote de telemetría inválido")
    const now = Date.now()
    for (const [id, until] of this.batches) if (until <= now) this.batches.delete(id)
    if (this.batches.has(batch.id)) return { accepted: 0 }
    const events = batch.events.filter((event): event is Record<string, unknown> => {
      if (!object(event)) return false
      if (event.kind === "engine") return only(event, ["kind", "area", "code"]) && typeof event.area === "string" && Object.prototype.hasOwnProperty.call(ENGINE_CODES, event.area) && typeof event.code === "string" && ENGINE_CODES[event.area as EngineArea].includes(event.code)
      return event.kind === "map" && only(event, ["kind", "metric", "mapId", "version", "ms"]) && isOneOf(MAP_METRICS, event.metric) && typeof event.mapId === "string" && event.mapId.length > 0 && event.mapId.length <= 128 && (event.version === undefined || (Number.isInteger(event.version) && (event.version as number) > 0)) && (event.ms === undefined || (Number.isInteger(event.ms) && (event.ms as number) >= 0 && (event.ms as number) <= TELEMETRY_LIMITS.maxDurationMs))
    })
    const ids = [...new Set(events.filter((e) => e.kind === "map").map((e) => e.mapId as string))]
    const missing = ids.filter((id) => (this.cache.get(id)?.until ?? 0) <= now)
    if (missing.length) {
      const maps = await prisma.gameMap.findMany({ where: { id: { in: missing }, isPublished: true }, select: { id: true, versions: { select: { version: true } } } })
      for (const id of missing) {
        if (this.cache.size >= 5000) this.cache.delete(this.cache.keys().next().value!)
        this.cache.set(id, { until: now + 5_000, versions: maps.find((m) => m.id === id)?.versions.map((v) => v.version) ?? [] })
      }
    }
    // Recheck after the database await to deduplicate concurrent retries.
    if (this.batches.has(batch.id)) return { accepted: 0 }
    if (this.batches.size >= 20_000) return { accepted: 0 }
    this.batches.set(batch.id, now + 600_000)
    let accepted = 0
    const day = new Date(now).toISOString().slice(0, 10)
    for (const event of events) {
      if (event.kind === "map" && (!this.cache.get(event.mapId as string)?.versions.length || (event.version !== undefined && !this.cache.get(event.mapId as string)?.versions.includes(event.version as number)))) continue
      const scope = event.kind as string
      const subject = (scope === "map" ? event.mapId : event.area) as string
      const version = scope === "map" ? (event.version as number | undefined) ?? 0 : 0
      const metric = (scope === "map" ? event.metric : event.code) as string
      const id = JSON.stringify([day, scope, subject, version, metric])
      let entry = this.buffer.get(id)
      if (!entry) {
        if (this.buffer.size >= 5000) continue
        entry = { day, scope, subject, version, metric, count: 0, sumMs: 0, retries: 0 }
        this.buffer.set(id, entry)
      }
      entry.count++
      entry.sumMs += (event.ms as number | undefined) ?? 0
      accepted++
    }
    return { accepted }
  }

  flush(): Promise<void> {
    if (this.flushing) return this.flushing
    if (!this.buffer.size) return Promise.resolve()
    const snapshot = [...this.buffer.entries()].map(([key, entry]) => [key, { ...entry }] as const)
    // Keep keys reserved until the transaction finishes so the buffer remains bounded.
    for (const [, entry] of this.buffer) { entry.count = 0; entry.sumMs = 0 }
    this.flushing = (async () => {
      try {
        await prisma.$executeRaw(Prisma.sql`INSERT INTO "PlatformMetricDaily" ("day", "scope", "subject", "version", "metric", "count", "sumMs") VALUES ${Prisma.join(snapshot.map(([, e]) => Prisma.sql`(${new Date(e.day)}::date, ${e.scope}, ${e.subject}, ${e.version}, ${e.metric}, ${e.count}, ${BigInt(e.sumMs)})`))} ON CONFLICT ("day", "scope", "subject", "version", "metric") DO UPDATE SET "count" = "PlatformMetricDaily"."count" + EXCLUDED."count", "sumMs" = "PlatformMetricDaily"."sumMs" + EXCLUDED."sumMs"`)
        for (const [key] of snapshot) { const entry = this.buffer.get(key); if (entry && !entry.count) this.buffer.delete(key); else if (entry) entry.retries = 0 }
      } catch {
        for (const [key, old] of snapshot) {
          const entry = this.buffer.get(key)!
          if (old.retries + 1 >= 5) { console.warn("[Telemetry] Métricas descartadas después de cinco intentos"); entry.retries = 0 }
          else { entry.count += old.count; entry.sumMs += old.sumMs; entry.retries = old.retries + 1 }
          if (!entry.count) this.buffer.delete(key)
        }
      }
    })().finally(() => { this.flushing = null })
    return this.flushing
  }

  async purge(): Promise<void> {
    const day = new Date(); day.setUTCHours(0, 0, 0, 0); day.setUTCDate(day.getUTCDate() - METRIC_RETENTION_DAYS)
    await prisma.platformMetricDaily.deleteMany({ where: { day: { lt: day } } })
    await prisma.report.deleteMany({ where: { status: { in: ["RESOLVED", "DISMISSED"] }, resolvedAt: { lt: new Date(Date.now() - 180 * 86_400_000) } } })
  }

  start(): void {
    if (this.timers.length || process.env.TELEMETRY_ENABLED === "false") return
    void this.purge().catch(() => console.warn("[Telemetry] No se pudo completar la retención"))
    this.timers = [setInterval(() => void this.flush(), 10_000), setInterval(() => void this.purge().catch(() => console.warn("[Telemetry] No se pudo completar la retención")), 12 * 3_600_000)]
    this.timers.forEach((timer) => timer.unref())
  }

  async stop(): Promise<void> {
    this.timers.forEach(clearInterval); this.timers = []
    await Promise.race([(async () => { if (this.flushing) await this.flushing; if (this.buffer.size) await this.flush() })(), new Promise<void>((resolve) => { const timer = setTimeout(resolve, 3000); timer.unref() })])
  }
}
export const telemetry = new TelemetryService()
