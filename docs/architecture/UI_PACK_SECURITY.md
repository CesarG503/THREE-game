# Seguridad y Propiedad de Paquetes UI (`UiPack`)

> [Guía de relevo para agentes](UI_COMPONENT_ENGINE_PLAN_HANDOFF.md) · Responsabilidades, ejemplos, migración por fases y pruebas de intercambio.

Este documento describe cómo se garantiza que cada paquete `UiPack` subido por un creador **pertenezca exclusivamente a su cuenta** y que ningún otro usuario pueda reutilizarlo en sus propias experiencias.

---

## Límite entre servicio y experiencia

El [plan de temas](VP_DESIGN_SYSTEM_PLAN.md) distingue dos autoridades. Los paquetes de creadores y los IDs de `hudSettings.themeId` se resuelven exclusivamente dentro del HUD y su vista previa. Los IDs reservados por el servidor no acreditan que exista un tema global instalado. El formato de mapa y la propiedad de los paquetes permanecen iguales.

El registro de `SystemTheme` admite código y CSS de confianza incluidos en la aplicación. No pasarle JSON, CSS, ZIP ni identificadores arbitrarios procedentes de un mapa, almacenamiento local o API de UiPacks. El atributo `data-vp-system-theme` identifica el tema renderizado y carece de autoridad de acceso.

La futura publicación global requiere autorización administrativa comprobada en servidor, lista de versiones admitidas, revisión contra escrituras concurrentes y reversión. El cliente público recibirá la elección publicada antes del login. Un fallo debe conservar la última versión válida o Vanilla al arrancar. La selección local para pruebas no constituye una publicación. Esta API administrativa sigue pendiente.

## 1. Modelo de datos (Prisma)

Definido en [schema.prisma](../../prisma/schema.prisma):

- **`UiPack`**:
  - `ownerId` obligatorio (FK a `User`, `onDelete: Cascade`).
  - `@@unique([ownerId, slug])` — cada creador tiene su propio espacio de nombres; dos usuarios distintos pueden usar el mismo `slug` sin colisionar ni revelar IDs ajenos.
  - No existe bandera pública: **todo `UiPack` subido es privado por defecto**.
- **`UiPackVersion`**:
  - Guarda el documento JSON versionado (`data`) con `@@unique([packId, version])`.

> **Despliegue de esquema:** tras actualizar `prisma/schema.prisma`, aplica los cambios a tu PostgreSQL local con `npm run db:push` (dev) o `npm run db:migrate` (migración versionada). El cliente Prisma (`v7.10.1`) ya se generó con `npm run db:generate`.

---

## 2. Reglas de validación y propiedad en servidor

Módulos: [uiPackRules.ts](../../server/shared/uiPackRules.ts), [UiPackService.ts](../../server/services/UiPackService.ts) y [ApiServer.ts](../../server/http/ApiServer.ts).

| Endpoint | Autenticación | Comportamiento de seguridad |
|---|---|---|
| `GET /api/ui-packs` | Requerida (`401` si falta) | Solo devuelve packs con `where: { ownerId: user.id }`. |
| `POST /api/ui-packs` | Requerida | Fuerza `ownerId = user.id` (ignora cualquier `ownerId` en el body). Valida esquema, tokens `--vp-*`, tamaño (`256 KB` total / `128 KB` CSS / `32 KB` por plantilla), límite (`50` packs/usuario) y rechaza IDs reservados (`vanilla`, `minimal-amber`, `solar-amber`). |
| `GET /api/ui-packs/:id` | Requerida | Busca por `ownerId + (id \| slug)`. Responde **`404`** tanto si no existe como si pertenece a otro usuario (evita sondeo de IDs). |
| `DELETE /api/ui-packs/:id` | Requerida | Solo borra si `ownerId === user.id`; de lo contrario responde **`404`**. |
| `GET /api/maps/:id/ui-packs` | Opcional | Comprueba acceso de lectura al mapa (`isPublished \|\| ownerId === user.id`). Devuelve **únicamente** los packs del `map.ownerId` que ese mapa referencia explícitamente (nunca lista otros packs del creador). |

### Guardia crítico al guardar mapas (`MapService`)
Tanto `createMap` como `updateMap` en [MapService.ts](../../server/services/MapService.ts) ejecutan:

```ts
await assertUiPacksUsableForMap(data, ownerId)
```

`extractReferencedUiPackIds(mapData)` revisa:
- `mapData.uiPackId`
- `mapData.environmentConfig.uiPackId`
- `mapData.playerConfig.profiles[].hudSettings.themeId`

Los temas base del sistema (`vanilla`, `minimal-amber`, `solar-amber`) siempre están permitidos. Cualquier otro ID debe existir en `UiPack` con `ownerId === map.ownerId`; en caso contrario el servidor **bloquea el guardado con `403`**.

---

## 3. Aislamiento en cliente

- **Caché local por usuario** ([UiPackStorage.ts](../../src/client/ui/UiPackStorage.ts)): la clave de `localStorage` está separada por cuenta (`viper_custom_uipacks_v1:<userId>`). Sin sesión iniciada devuelve `[]`.
- **Subida y borrado autoritativos:** [UiPackUploadPanel.ts](../../src/client/ui/UiPackUploadPanel.ts) exige sesión iniciada, llama a `POST /api/ui-packs` / `DELETE /api/ui-packs/:id`, sincroniza la pestaña *Mis Temas* desde `GET /api/ui-packs` y muestra el indicador `🔒 Privado · solo tu cuenta (@usuario)`.
- **Carga en contexto de mapa:** [GameHUDBridge.ts](../../src/client/ui/GameHUDBridge.ts) expone `syncMyUiPacks()` (para el editor del creador) y `loadMapUiPacks(mapId)` (para jugadores que entran a una experiencia ajena).
- **Sanitización en cliente:** [sanitize.ts](../../packages/ui-engine/src/pack/sanitize.ts) elimina `<script>`, `<iframe>`, atributos `on*`, URLs `javascript:` / `vbscript:` y reglas `@import` / `expression()`, y encapsula todo CSS bajo `[data-ui-theme="<id>"]`.

---

## 4. Qué garantiza este modelo (y su límite natural)

- **Sí garantiza estrictamente:**
  - Nadie más puede ver tu biblioteca de packs privados ni editarlos/eliminarlos.
  - Nadie más puede vincular tu `uiPackId` o `slug` en sus propios mapas (`403` en servidor).
  - Ningún creador puede inyectar JavaScript ejecutable en el navegador de los jugadores.
- **Límite natural de la web:**
  - Cuando un jugador entra a jugar tu mapa, su navegador necesita recibir el HTML/CSS para renderizar tu HUD, por lo que técnicamente puede inspeccionarlo en DevTools (igual que cualquier sitio web). Esto es esperado y no compromete la autorización del servidor.
