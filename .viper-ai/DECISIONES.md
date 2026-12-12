# Decisiones de Viper Motion 1.1

- **No migrar todavía a Anime.js 5.0.1.** La nueva API Three adapter podría habilitar instancias 3D y el parche 5.0.1 corrige un frame de retraso en `getInstances()`, pero el runtime actual de Motion es DOM/SVG y el objetivo inmediato se puede probar sin el adaptador. Anime 5 es major e incluye cambios de duración, reemplazo de animaciones, promesas, tiempo y easing; actualizar antes de una línea base añade riesgo sin beneficio creativo demostrado en el runtime actual.
- **No usar el editor visual comercial de Anime.js.** El brief pide extender el Studio propio; no se añade dependencia comercial.
- **Reutilizar `MotionTimeline` y el contrato v2.** El Graphify confirma que `MotionTimeline` es el runner común de DeathScreen, QuickEditor y MotionCompositionRenderer. No crear un motor paralelo.
- **Prototipo radial primero.** Radial cubre la necesidad principal del Reactor y prueba un modelo general con superficie menor que un Geometry Lab completo.
- **Conservar cambios del usuario y no hacer push.** Esta iteración permanece local; cada commit contiene solo archivos propios de 1.1.
