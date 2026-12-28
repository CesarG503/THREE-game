import { prisma } from "../db/prisma.js"
import { AuthError } from "../services/AuthService.js"
import { ENGINE_AREAS, FEEDBACK_CHOICES, INSIGHT_PERIODS, MIN_PEOPLE, type EngineHealthReport, type GameInsights, type InsightPeriod } from "../shared/platformContract.js"

function since(days: number) { const day = new Date(); day.setUTCHours(0, 0, 0, 0); day.setUTCDate(day.getUTCDate() - days + 1); return day }
export function period(value: unknown): InsightPeriod {
  const n = Number(value ?? 28)
  if (!(INSIGHT_PERIODS as readonly number[]).includes(n)) throw new AuthError(400, "Período inválido")
  return n as InsightPeriod
}
export async function insights(ownerId: string, mapId: string, days: InsightPeriod, version: number | null): Promise<GameInsights> {
  days = period(days)
  if (version !== null && (!Number.isInteger(version) || version < 1)) throw new AuthError(400, "Versión inválida")
  const map = await prisma.gameMap.findFirst({ where: { id: mapId, ownerId }, select: { id: true, name: true, versions: { select: { version: true }, orderBy: { version: "desc" } } } })
  if (!map) throw new AuthError(404, "Mapa no encontrado")
  const start = since(days)
  const [metrics, matches, favorites, feedback] = await Promise.all([
    prisma.platformMetricDaily.findMany({ where: { scope: "map", subject: mapId, day: { gte: start }, ...(version === null ? {} : { version }) } }),
    prisma.match.findMany({ where: { mapId, startedAt: { gte: start }, ...(version === null ? {} : { mapVersion: version }) }, select: { startedAt: true, endedAt: true, players: { select: { userId: true } } } }),
    prisma.mapFavorite.count({ where: { mapId } }),
    prisma.mapFeedback.findMany({ where: { mapId, updatedAt: { gte: start }, ...(version === null ? {} : { mapVersion: version }) }, select: { choice: true } }),
  ])
  const funnel = { impression: 0, open: 0, join_attempt: 0, join_ok: 0, join_fail: 0 }
  let dismissed = 0, sumMs = 0
  const daily = Array.from({ length: days }, (_, i) => ({ day: new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10), open: 0, join_ok: 0 }))
  for (const row of metrics) {
    if (row.metric in funnel) funnel[row.metric as keyof typeof funnel] += row.count
    if (row.metric === "dismiss") dismissed += row.count
    if (row.metric === "join_ok") sumMs += Number(row.sumMs)
    const d = daily.find((item) => item.day === row.day.toISOString().slice(0, 10))
    if (d && (row.metric === "open" || row.metric === "join_ok")) d[row.metric] += row.count
  }
  const people = new Set(matches.flatMap((match) => match.players.map((p) => p.userId).filter((id): id is string => !!id && id !== ownerId)))
  const durations = matches.filter((m) => m.endedAt).map((m) => Math.max(0, (m.endedAt!.getTime() - m.startedAt.getTime()) / 60_000)).sort((a, b) => a - b)
  const middle = Math.floor(durations.length / 2)
  const median = durations.length ? (durations.length % 2 ? durations[middle]! : (durations[middle - 1]! + durations[middle]!) / 2) : null
  const opinions = Object.fromEntries(FEEDBACK_CHOICES.map((choice) => [choice, feedback.filter((f) => f.choice === choice).length])) as NonNullable<GameInsights["opinions"]>
  const notes: string[] = []
  if (funnel.join_attempt >= 20 && funnel.join_fail > 0) notes.push(`Se registraron ${funnel.join_attempt} intentos de entrar y ${funnel.join_fail} entradas fallidas. Revisá la carga antes de cambiar el juego.`)
  return { mapId, name: map.name, days, version, versions: map.versions.map((v) => v.version), funnel, dismissed, avgLoadMs: funnel.join_ok ? sumMs / funnel.join_ok : null, matches: matches.length, favorites, uniquePlayers: people.size >= MIN_PEOPLE ? people.size : null, medianMinutes: people.size >= MIN_PEOPLE ? median : null, opinions: people.size >= MIN_PEOPLE && feedback.length >= MIN_PEOPLE ? opinions : null, daily, notes }
}
export async function engineHealth(days: InsightPeriod): Promise<EngineHealthReport> {
  days = period(days)
  const start = since(days)
  const rows = await prisma.platformMetricDaily.findMany({ where: { scope: "engine", day: { gte: start } } })
  return { days, areas: ENGINE_AREAS.map((area) => { const items = rows.filter((r) => r.subject === area); const codes = [...new Set(items.map((r) => r.metric))].map((code) => ({ code, count: items.filter((r) => r.metric === code).reduce((n, r) => n + r.count, 0) })); return { area, total: codes.reduce((n, c) => n + c.count, 0), codes } }), daily: Array.from({ length: days }, (_, i) => { const day = new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10); return { day, count: rows.filter((r) => r.day.toISOString().slice(0, 10) === day).reduce((n, r) => n + r.count, 0) } }) }
}
