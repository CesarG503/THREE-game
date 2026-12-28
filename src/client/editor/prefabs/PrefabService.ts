/**
 * PrefabService.ts
 * VIPER IO — Servicio de cliente para la persistencia de prefabs en PostgreSQL/Prisma
 * con adaptador de fallback offline transparente.
 */

import { apiFetch } from "../../platform/api";
import type { PlatformPrefabDto, PrefabDataPayload } from "./PrefabTypes";

const LOCAL_STORAGE_KEY = "viper_prefabs_offline_store";

export class PrefabService {
	/**
	 * Lista unificada de prefabs (servidor + local) diferenciando procedencia y evitando duplicados.
	 */
	static async listPrefabs(
		scope: "public" | "mine" | "all" = "all",
		category?: string
	): Promise<PlatformPrefabDto[]> {
		const localList = this.getLocalPrefabs(scope, category);
		try {
			const params = new URLSearchParams();
			params.set("scope", scope); // without it the server answers with the public ones only
			if (category) params.set("category", category);
			const qs = params.toString() ? `?${params.toString()}` : "";

			const response = await apiFetch<{ prefabs: PlatformPrefabDto[] }>(`/prefabs${qs}`);
			const serverPrefabs = this.withLocalStore(() => { const list = response.prefabs.map((p) => {
				const local = this.getLocalPrefab(p.id) || this.getLocalPrefab(p.slug);
				return {
					...p,
					data: p.data || p.currentVersion?.data || local?.data,
					storageStatus: "server" as const,
				};
			});

			// Actualizar caché local de los prefabs remotos preservando data si existía
			list.forEach((sp) => {
				if (sp.data) {
					this.saveLocalPrefab(sp);
				} else {
					const existing = this.getLocalPrefab(sp.id) || this.getLocalPrefab(sp.slug);
					if (existing?.data) {
						sp.data = existing.data;
					}
				}
			});
			return list; });

			// Combinar con los prefabs locales que no están en el servidor
			const serverIds = new Set(serverPrefabs.map((p) => p.id));
			const serverSlugs = new Set(serverPrefabs.map((p) => p.slug));

			const uniqueLocals = localList.filter(
				(lp) => !serverIds.has(lp.id) && !serverSlugs.has(lp.slug)
			);

			return [...serverPrefabs, ...uniqueLocals];
		} catch (err) {
			console.warn("[PrefabService] Servidor inaccesible. Usando biblioteca local offline:", err);
			return localList;
		}
	}

	/**
	 * Obtiene un prefab por ID o slug con su versión específica o actual.
	 */
	static async getPrefab(identifier: string, version?: number): Promise<PlatformPrefabDto> {
		try {
			const qs = version ? `?version=${version}` : "";
			const prefab = await apiFetch<PlatformPrefabDto>(`/prefabs/${encodeURIComponent(identifier)}${qs}`);
			prefab.data = prefab.data || prefab.currentVersion?.data;
			prefab.storageStatus = "server";
			this.saveLocalPrefab(prefab);
			return prefab;
		} catch (err) {
			console.warn(`[PrefabService] Buscando prefab '${identifier}' en almacenamiento local:`, err);
			const local = this.getLocalPrefab(identifier);
			if (local) return local;
			throw err;
		}
	}

	/**
	 * Crea un nuevo prefab persistente en PostgreSQL con versión inicial inmutable v1.
	 * Diferencia estrictamente errores de autenticación, validación y conexión.
	 */
	static async createPrefab(
		name: string,
		data: PrefabDataPayload,
		options: { description?: string; category?: string; isPublished?: boolean; notes?: string } = {}
	): Promise<PlatformPrefabDto> {
		if (!data || data.format !== "viper-prefab") {
			throw new Error("Formato de datos no reconocido (se requiere 'viper-prefab')");
		}

		const payload = {
			name,
			description: options.description ?? null,
			category: options.category ?? data.category ?? "general",
			isPublished: options.isPublished ?? false,
			data,
			notes: options.notes ?? "Versión inicial",
		};

		try {
			const created = await apiFetch<PlatformPrefabDto>("/prefabs", {
				method: "POST",
				body: JSON.stringify(payload),
			});

			created.storageStatus = "server";
			this.saveLocalPrefab(created);
			return created;
		} catch (err: any) {
			const errMsg = err?.message || String(err);
			const normErr = errMsg.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
			const isAuth = normErr.includes("sesion no autenticada") || normErr.includes("sesion requerida") || normErr.includes("permiso") || normErr.includes("401") || normErr.includes("403");
			const isValidation = normErr.includes("invalid") || normErr.includes("esquema") || normErr.includes("formato no reconocido") || normErr.includes("400");

			if (isValidation) {
				// Errores de validación se lanzan directamente para no engañar al usuario
				throw new Error(`Validación rechazada por el servidor: ${errMsg}`);
			}

			if (isAuth) {
				const local = this.createLocalPrefab(name, data, options);
				local.storageStatus = "auth_error";
				local.syncError = "No autenticado en el servidor. Guardado solo en este navegador.";
				this.saveLocalPrefab(local);
				return local;
			}

			// Error de conexión o servidor no disponible
			console.warn("[PrefabService] Servidor inaccesible. Guardando prefab localmente como pendiente:", err);
			const localPrefab = this.createLocalPrefab(name, data, options);
			localPrefab.storageStatus = "pending_sync";
			localPrefab.syncError = "Pendiente de sincronización con el servidor.";
			this.saveLocalPrefab(localPrefab);
			return localPrefab;
		}
	}

	/**
	 * Sincroniza explícitamente un prefab local con el servidor PostgreSQL.
	 */
	static async syncPrefabToServer(identifier: string): Promise<PlatformPrefabDto> {
		const local = this.getLocalPrefab(identifier);
		if (!local) throw new Error("Prefab no encontrado en el almacenamiento local");
		const data = local.currentVersion?.data;
		if (!data) throw new Error("El prefab local no contiene datos de objetos válidos");

		const payload = {
			name: local.name,
			description: local.description,
			category: local.category,
			isPublished: local.isPublished,
			data,
			notes: local.currentVersion?.notes || "Sincronizado desde navegador",
		};

		const created = await apiFetch<PlatformPrefabDto>("/prefabs", {
			method: "POST",
			body: JSON.stringify(payload),
		});

		created.storageStatus = "server";
		if (created.id !== local.id) {
			this.removeLocalPrefab(local.id);
		}
		this.saveLocalPrefab(created);
		return created;
	}

	/**
	 * Actualiza un prefab o publica una nueva versión inmutable.
	 */
	static async updatePrefab(
		identifier: string,
		options: {
			name?: string;
			description?: string;
			category?: string;
			isPublished?: boolean;
			data?: PrefabDataPayload;
			notes?: string;
		}
	): Promise<PlatformPrefabDto> {
		try {
			const updated = await apiFetch<PlatformPrefabDto>(`/prefabs/${encodeURIComponent(identifier)}`, {
				method: "PUT",
				body: JSON.stringify(options),
			});

			updated.storageStatus = "server";
			this.saveLocalPrefab(updated);
			return updated;
		} catch (err: any) {
			console.warn("[PrefabService] Servidor no disponible. Actualizando prefab localmente:", err);
			return this.updateLocalPrefab(identifier, options);
		}
	}

	/**
	 * Elimina un prefab tanto del servidor como del almacenamiento local.
	 */
	static async deletePrefab(identifier: string): Promise<{ ok: boolean; id: string }> {
		try {
			await apiFetch<{ ok: boolean; id: string }>(`/prefabs/${encodeURIComponent(identifier)}`, {
				method: "DELETE",
			});
		} catch (err) {
			console.warn("[PrefabService] Servidor no disponible o prefab solo local:", err);
		}
		this.removeLocalPrefab(identifier);
		return { ok: true, id: identifier };
	}

	// ── Almacenamiento local (Fallback Offline / Standalone) ──────────────────────

	private static inMemoryStore: Record<string, PlatformPrefabDto> = {};

	/** The local copy while many prefabs are looked up and saved: read once and written once, instead of whole for each. */
	private static held: Record<string, PlatformPrefabDto> | null = null;
	private static withLocalStore(work: () => PlatformPrefabDto[]): PlatformPrefabDto[] {
		const store = this.getRawLocalStore(), before = JSON.stringify(store);
		this.held = store;
		let list: PlatformPrefabDto[];
		try { list = work(); } finally { this.held = null; }
		const after = JSON.stringify(store);
		if (after === before) return list;
		try {
			if (typeof localStorage !== "undefined") localStorage.setItem(LOCAL_STORAGE_KEY, after);
			else this.inMemoryStore = store;
		} catch {
			// No room for all of them: one at a time, as many as fit.
			for (const prefab of list) if (prefab.data) this.saveLocalPrefab(prefab);
		}
		return list;
	}

	private static getRawLocalStore(): Record<string, PlatformPrefabDto> {
		if (this.held) return this.held;
		try {
			if (typeof localStorage !== "undefined") {
				const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
				return raw ? JSON.parse(raw) : {};
			}
			return this.inMemoryStore;
		} catch {
			return this.inMemoryStore;
		}
	}

	private static setRawLocalStore(store: Record<string, PlatformPrefabDto>) {
		if (this.held) return;
		try {
			if (typeof localStorage !== "undefined") {
				localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(store));
			} else {
				this.inMemoryStore = store;
			}
		} catch (e) {
			console.error("[PrefabService] Error escribiendo localStorage:", e);
		}
	}

	private static getLocalPrefabs(scope: string, category?: string): PlatformPrefabDto[] {
		const store = this.getRawLocalStore();
		let list = Object.values(store).map((p) => {
			let data = p.data || p.currentVersion?.data || (p as any).versions?.[0]?.data;
			if (typeof data === "string") {
				try { data = JSON.parse(data); } catch (_) {}
			}
			if (data?.format === "viper-prefab-package" && data.prefab) {
				data = data.prefab;
			}
			return {
				...p,
				data,
			};
		});
		if (category) {
			list = list.filter((p) => p.category === category);
		}
		return list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
	}

	private static getLocalPrefab(identifier: string): PlatformPrefabDto | null {
		const store = this.getRawLocalStore();
		let prefab = store[identifier];
		if (!prefab) {
			prefab = Object.values(store).find((p) => p.slug === identifier) || (null as any);
		}
		if (prefab) {
			let data = prefab.data || prefab.currentVersion?.data || (prefab as any).versions?.[0]?.data;
			if (typeof data === "string") {
				try { data = JSON.parse(data); } catch (_) {}
			}
			if (data?.format === "viper-prefab-package" && data.prefab) {
				data = data.prefab;
			}
			return {
				...prefab,
				data,
			};
		}
		return null;
	}

	private static saveLocalPrefab(prefab: PlatformPrefabDto) {
		const store = this.getRawLocalStore();
		const existing = store[prefab.id] || (prefab.slug ? Object.values(store).find((p) => p.slug === prefab.slug) : null);
		const toSave: PlatformPrefabDto = {
			...prefab,
			data: prefab.data || prefab.currentVersion?.data || existing?.data,
		};
		store[prefab.id] = toSave;
		this.setRawLocalStore(store);
	}

	private static removeLocalPrefab(identifier: string) {
		const store = this.getRawLocalStore();
		delete store[identifier];
		for (const key of Object.keys(store)) {
			if (store[key].slug === identifier) {
				delete store[key];
			}
		}
		this.setRawLocalStore(store);
	}

	private static createLocalPrefab(
		name: string,
		data: PrefabDataPayload,
		options: { description?: string; category?: string; isPublished?: boolean; notes?: string }
	): PlatformPrefabDto {
		const id = `local_prefab_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
		const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
		const now = new Date().toISOString();

		const prefabDto: PlatformPrefabDto = {
			id,
			slug,
			name,
			description: options.description || null,
			category: options.category || data.category || "general",
			isPublished: options.isPublished || false,
			ownerId: "local_user",
			owner: { id: "local_user", username: "LocalUser", displayName: "Local User" },
			storageStatus: "local",
			createdAt: now,
			updatedAt: now,
			currentVersionId: `${id}_v1`,
			version: 1,
			versionCount: 1,
			currentVersion: {
				id: `${id}_v1`,
				version: 1,
				notes: options.notes || "Versión inicial local",
				createdAt: now,
				data,
			},
			data,
		};

		this.saveLocalPrefab(prefabDto);
		return prefabDto;
	}

	private static updateLocalPrefab(
		identifier: string,
		options: {
			name?: string;
			description?: string;
			category?: string;
			isPublished?: boolean;
			data?: PrefabDataPayload;
			notes?: string;
		}
	): PlatformPrefabDto {
		const existing = this.getLocalPrefab(identifier);
		if (!existing) {
			throw new Error("Prefab local no encontrado");
		}

		const now = new Date().toISOString();
		if (options.name) existing.name = options.name;
		if (options.description !== undefined) existing.description = options.description;
		if (options.category) existing.category = options.category;
		if (options.isPublished !== undefined) existing.isPublished = options.isPublished;
		existing.updatedAt = now;

		if (options.data) {
			const nextVersion = existing.version + 1;
			existing.version = nextVersion;
			existing.versionCount += 1;
			existing.currentVersionId = `${existing.id}_v${nextVersion}`;
			existing.currentVersion = {
				id: existing.currentVersionId,
				version: nextVersion,
				notes: options.notes || `Versión ${nextVersion}`,
				createdAt: now,
				data: options.data,
			};
		}

		this.saveLocalPrefab(existing);
		return existing;
	}
}
