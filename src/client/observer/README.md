# VIPER Observer

## Access rule

The observer opens only in editor mode and only when `interaction.canEdit` grants map editing, or when the active role has `spectator.allowFollow` enabled in its existing experience mode. `DeathManager.getAvailableSpectatorPeers()` filters player targets by the existing alive and role rules; it does not grant permission to open the observer. Hidden or invisible targets are excluded, and the interface exposes no private player state.

## Render and agent contract

`ObserverCamera` owns an independent `PerspectiveCamera`, but uses `SceneManager.renderer` and the shared scene. `GameLoop` draws its picture-in-picture scissor pass after the main scene render, then restores the renderer viewport and scissor state. It creates no WebGL context or animation loop and never assigns the effective player camera.

The page bridge is `window.viperObserver`:

```ts
type ObserverShot = "overview" | "follow" | "orbit" | "closeup" | "camera";
type ObserverRequest = { shot: ObserverShot; target?: string; cameraId?: string; durationSeconds?: number };

observer.request(request: ObserverRequest);
observer.capture()
observer.targets()
observer.cameras()
```

`request` validates the shot, finite duration, target allowlist, and existing logic camera IDs. `capture()` returns `{ mimeType, size, dataUrl }` for a PNG and reveals the explicit **Descargar PNG** link in the viewer. No agent receives Three.js objects. Browser MCP/WebMCP registration is not part of this bridge.

## Limitations

Local video recording is not implemented. The automatic director reacts to race start/checkpoint/finish, map triggers, death, and respawn events; it is deterministic and does not use an AI model. The director's camera selection is a small fixed rule set.
