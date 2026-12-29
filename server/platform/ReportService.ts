import { prisma } from "../db/prisma.js"
import { AuthError } from "../services/AuthService.js"
import { REPORT_REASONS, isOneOf, type ReportDto, type ReportReason } from "../shared/platformContract.js"
import { areBlocked } from "./blocks.js"

export async function requireModerator(id: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id }, select: { isModerator: true } })
  if (!user?.isModerator) throw new AuthError(404, "No encontrado")
}
export async function createReport(reporterId: string, input: Record<string, unknown>) {
  const { targetType, targetId, reason, details } = input
  if ((targetType !== "user" && targetType !== "map") || typeof targetId !== "string" || !targetId || !isOneOf(REPORT_REASONS, reason) || (details !== undefined && (typeof details !== "string" || details.length > 500))) throw new AuthError(400, "Reporte inválido")
  let label: string
  if (targetType === "user") {
    const user = await prisma.user.findUnique({ where: { id: targetId }, select: { id: true, username: true, displayName: true } })
    if (!user || await areBlocked(reporterId, targetId)) throw new AuthError(404, "Destino no encontrado")
    if (user.id === reporterId) throw new AuthError(400, "No podés reportarte a vos mismo")
    label = user.displayName ?? user.username
  } else {
    const map = await prisma.gameMap.findUnique({ where: { id: targetId }, select: { ownerId: true, isPublished: true, name: true } })
    if (!map || (!map.isPublished && map.ownerId !== reporterId) || (map.ownerId && await areBlocked(reporterId, map.ownerId))) throw new AuthError(404, "Destino no encontrado")
    if (map.ownerId === reporterId) throw new AuthError(400, "No podés reportar tu propio mapa")
    label = map.name
  }
  const target = targetType === "user" ? { targetUserId: targetId } : { targetMapId: targetId }
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${reporterId}))`
    const existing = await tx.report.findFirst({ where: { reporterId, status: "OPEN", ...target }, select: { id: true } })
    if (existing) { await tx.report.update({ where: { id: existing.id }, data: { reason, details: typeof details === "string" ? details.trim() || null : null, targetLabel: label } }); return { ok: true } }
    const day = new Date(); day.setUTCHours(0, 0, 0, 0)
    if (await tx.report.count({ where: { reporterId, createdAt: { gte: day } } }) >= 10) throw new AuthError(429, "Llegaste al límite de reportes por hoy. Probá mañana.")
    await tx.report.create({ data: { reporterId, ...target, targetLabel: label, reason, details: typeof details === "string" ? details.trim() || null : null } })
    return { ok: true }
  })
}
export async function listReports(moderatorId: string, status: string | null, cursor: string | null) {
  await requireModerator(moderatorId)
  if (status !== null && status !== "OPEN" && status !== "RESOLVED" && status !== "DISMISSED") throw new AuthError(400, "Estado inválido")
  const rows = await prisma.report.findMany({ where: status ? { status } : {}, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 51, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), include: { reporter: { select: { id: true, username: true, displayName: true } } } })
  const ids = rows.slice(0, 50).flatMap((r) => r.targetMapId ? [r.targetMapId] : [])
  const maps = await prisma.gameMap.findMany({ where: { id: { in: ids } }, select: { id: true, slug: true } })
  const reports: ReportDto[] = rows.slice(0, 50).map((r) => ({ id: r.id, targetType: r.targetMapId ? "map" : "user", targetId: r.targetMapId ?? r.targetUserId, targetLabel: r.targetLabel, targetSlug: maps.find((m) => m.id === r.targetMapId)?.slug ?? null, reason: r.reason as ReportReason, details: r.details, status: r.status, resolution: r.resolution, reporter: r.reporter ? { ...r.reporter, displayName: r.reporter.displayName ?? r.reporter.username } : null, createdAt: r.createdAt.toISOString(), resolvedAt: r.resolvedAt?.toISOString() ?? null }))
  return { reports, nextCursor: rows.length > 50 ? reports[reports.length - 1]!.id : null }
}
export async function resolveReport(moderatorId: string, id: string, status: unknown, resolution?: unknown) {
  await requireModerator(moderatorId)
  if ((status !== "RESOLVED" && status !== "DISMISSED") || (resolution !== undefined && (typeof resolution !== "string" || resolution.length > 500))) throw new AuthError(400, "Resolución inválida")
  const result = await prisma.report.updateMany({ where: { id, status: "OPEN" }, data: { status, resolution: typeof resolution === "string" ? resolution.trim() || null : null, resolvedById: moderatorId, resolvedAt: new Date() } })
  if (!result.count) { if (await prisma.report.findUnique({ where: { id }, select: { id: true } })) throw new AuthError(409, "El reporte ya está cerrado"); throw new AuthError(404, "Reporte no encontrado") }
  return { ok: true }
}
