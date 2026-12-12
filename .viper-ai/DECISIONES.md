# Decisiones de Viper Motion 1.1

- **Anime.js queda fijado en 4.5.0.** El release oficial incluye `animejs/adapters/three`; las peer dependencies admiten Three.js y sus tipos desde 0.150.0, y VIPER IO está en 0.182.0. El paquete directo no aparece en `npm audit --omit=dev`. No se salta a 4.7 ni a Anime.js 5 durante esta migración.
- **La migración está separada y es reversible.** Commit `20f0bea` contiene solo `package.json` y `package-lock.json`; respaldo previo: `backup/viper-motion-1.1-pre-anime-4.5.0-20261212`. Playwright y el test de contrato pasaron con 4.5.0. La actualización cambió la firma tipada de `morphTo` para recibir el array de objetivos; MotionTimeline ya pasa `[probe]`.
- **Auditoría de seguridad acotada.** Anime.js no tiene avisos en el informe auditado. El audit completo registra 20 avisos (1 bajo, 6 moderados, 11 altos y 2 críticos) de otras dependencias. `fflate` quedó en 0.8.4 en el lockfile; una alerta pública cubre versiones hasta 0.8.3, pero no declara versión corregida, así que no se presenta 0.8.4 como corrección confirmada por el proveedor. No se ejecutó `npm audit fix`.
- **No migrar a Anime.js 5.** La versión 5 es mayor y no es necesaria para validar el adaptador oficial; se conserva el alcance solicitado a 4.5.0.
- **No usar el editor visual comercial de Anime.js.** El brief pide extender el Studio propio; no se añade dependencia comercial.
- **Reutilizar `MotionTimeline` y el contrato v2.** El Graphify confirma que `MotionTimeline` es el runner común de DeathScreen, QuickEditor y MotionCompositionRenderer. No crear un motor paralelo.
- **Geometría procedural SVG y Spatial Motion coexisten.** El SVG mantiene el runtime existente; la coreografía de instancias añade rotación, escala y offset radial declarativos mediante la misma MotionTimeline. El prototipo Three.js permanece aislado y experimental.
- **Conservar cambios del usuario y no hacer push.** Esta iteración permanece local; cada commit contiene solo archivos propios de 1.1.
