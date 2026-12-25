# Decisiones de Viper Motion 1.1

- **Anime.js queda fijado en 4.5.0.** El release oficial incluye `animejs/adapters/three`; las peer dependencies admiten Three.js y sus tipos desde 0.150.0, y VIPER IO está en 0.182.0. El paquete directo no aparece en `npm audit --omit=dev`. No se salta a 4.7 ni a Anime.js 5 durante esta migración.
- **La migración está separada y es reversible.** Commit `20f0bea` contiene solo `package.json` y `package-lock.json`; respaldo previo: `backup/viper-motion-1.1-pre-anime-4.5.0-20261212`. Playwright y el test de contrato pasaron con 4.5.0. La actualización cambió la firma tipada de `morphTo` para recibir el array de objetivos; MotionTimeline ya pasa `[probe]`.
- **Auditoría de seguridad acotada.** Anime.js no tiene avisos en el informe auditado. El audit completo registra 20 avisos (1 bajo, 6 moderados, 11 altos y 2 críticos) de otras dependencias. `fflate` quedó en 0.8.4 en el lockfile; una alerta pública cubre versiones hasta 0.8.3, pero no declara versión corregida, así que no se presenta 0.8.4 como corrección confirmada por el proveedor. No se ejecutó `npm audit fix`.
- **No migrar a Anime.js 5.** La versión 5 es mayor y no es necesaria para validar el adaptador oficial; se conserva el alcance solicitado a 4.5.0.
- **No usar el editor visual comercial de Anime.js.** El brief pide extender el Studio propio; no se añade dependencia comercial.
- **Reutilizar `MotionTimeline` y el contrato v2.** El Graphify confirma que `MotionTimeline` es el runner común de DeathScreen, QuickEditor y MotionCompositionRenderer. No crear un motor paralelo.
- **Geometría procedural SVG y Spatial Motion coexisten.** El SVG mantiene el runtime existente; la coreografía de instancias añade rotación, escala y offset radial declarativos mediante la misma MotionTimeline. El prototipo Three.js permanece aislado y experimental.
- **Conservar cambios del usuario y no hacer push.** Esta iteración permanece local; cada commit contiene solo archivos propios de 1.1.

## Spatial Studio · 12 de diciembre de 2026

- El modelo espacial es configuración declarativa validada; Three.js se queda detrás del preview. Se usan listas cerradas y presupuestos antes de reservar recursos; ninguna composición recibe objetos de escena del juego ni APIs arbitrarias.
- Inspector existente contiene controles estáticos y preview 3D contextual. La cámara y renderer WebGL son locales al preview; el cierre libera recursos. No se agrega otra ventana persistente ni timeline paralelo.
- Las pistas espaciales reutilizan MotionTimeline/Anime.js. V2 todavía no tiene keyframe timestamps, así que Auto-Key se deshabilita en vez de crear datos que parezcan animables y se pierdan al reabrir.
- Runtime normal de juego/DeathScreen todavía no consume spatial; esta iteración se considera integración de autoría/preview, no release completo de Spatial Motion.
- Las corridas de persistencia usan localStorage mock de Playwright. Con Docker/PostgreSQL/MinIO levantados pero sin mapa QA autenticado, no se escribe a mapas existentes ni se reporta persistencia real.
- Dependencias vulnerables: se hicieron updates puntuales; se mantiene Prisma 7.10.1 porque el arreglo sugerido rebaja el major. `fflate` 0.8.4 no se llama versión confirmada como corregida.

## Integración espacial compartida · 12 de diciembre de 2026
- Se añadió `type: "spatial"` en Motion v2, compatible con `layer.spatial` en vectores antiguos. El validador y el esquema mantienen límites de 64 instancias por capa y 256 por composición.
- Un `SpatialCompositionScene` monta un renderer y una cámara por composición, no por objeto. El WebGL se dibuja detrás de DOM/SVG; el texto y los vectores no se intercalan entre objetos 3D.
- Studio, preview y runtime usan la misma escena espacial; MotionTimeline coordina las pistas en preview. La salida espacial del snapshot de muerte sigue limitada y queda documentada.
- Commit local `e407462` en Walter; sin push. Contrato 16/16, suite 368/368, E2E espacial 3/3, build OK. La autenticación API de la cuenta facilitada falló; pendiente prueba de mapa autenticado.

## Tiempos exactos · 12 de diciembre de 2026
- Ampliar Motion v2 con `keyframeTimes` por propiedad, sin convertir composiciones antiguas ni crear Motion v3. Un solo MotionTimeline/Anime.js sigue coordinando DOM, SVG, radial y spatial.
- Auto-Key del arrastre se habilita inicialmente solo para translateX/translateY; el editor de código conserva el control de tiempos para el resto. Las limitaciones se documentan explícitamente hasta ampliar Inspector y Graph Editor.
- Persistencia de QA en mapa privado y cuenta desechable autorizada por el usuario; `swing` intacto. Sin assets nuevos ni escritura a MinIO para esta prueba.

## Salida espacial y control real · 12 de diciembre de 2026
- Mantener la escena WebGL viva al salir y transferirla al snapshot visual no interactivo. Respawn conserva autoridad e inmediatez; la escena se dispone al concluir o cancelar. Una interrupción durante enter conserva pose y se desvanece para evitar salto temporal.
- Liberar Pointer Lock en `DeathManager.presentDeath` antes de mostrar acciones. Es corrección de controles necesaria para muertes consecutivas, confirmada mediante tres clics físicos en mapa QA.
- El recorrido QA temporal no justifica afirmar rendimiento suave en GPU real: WebGL software y video a 25 FPS. Priorizar calidad artística sin introducir renderers nuevos.

## Núcleo temporal y escena persistente · 13 dic 2026

- `segmentEases` es aditivo a Motion v2; cada propiedad tiene una curva por intervalo, con `null` para heredar `ease`. Se conserva la semántica de pistas existentes y Anime.js aplica easing por tween. El servidor y el cliente usan el mismo validador. No se habilita overshoot en propiedades numéricas acotadas.
- El arrastre múltiple inicial se limita a fotogramas interiores de una sola propiedad. Una operación que colisiona se rechaza completa; no sobrescribe el valor existente.
- El canvas del Studio mantiene un renderer WebGL en cambios compatibles. Un cambio de cantidad o distribución de instancias sigue usando reconstrucción hasta tener una actualización de matrices y targets segura.

## EDD · editor rápido adaptable · 13 dic 2026

- Resolver la vista previa ilegible a 510 px mediante disposición vertical del editor rápido existente. Se conservaron composición, campos, transporte y guardado; no se creó otro editor ni otro modelo de datos.
