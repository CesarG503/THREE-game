# Anime.js en Viper Motion — matriz accionable

Versión instalada y fijada: **4.3.6**. Base de código revisada: `MotionTimeline.ts`, `ViperMotion.ts`, `MotionVector.ts`, `MotionCompositionRenderer.ts`, contrato compartido.

| Capacidad | Estado en Viper Motion | Acción 1.1 |
|---|---|---|
| Keyframes / valores múltiples / duración y posición | Implementada en tracks v2 y runner | Mantener; agregar referencia de seek/loops antes de motor update |
| Easing, steps, cubic Bézier, spring | Implementada (`toAnimeEase`) | Probar equivalencia editor/runtime, accesibilidad |
| Stagger por targets/segmentos, grupos | Implementada con cálculo propio de distribución | Revisar contra API real; no afirmar jitter/seed 3D existente |
| Morph SVG, draw, motion path | Implementada por Anime SVG helpers | Añadir pruebas históricas de scrubbing y morph |
| Labels/posiciones temporales | Labels soportados por el contrato; `at` por label | Verificar referencias inválidas y dependencias; aún no es coreografía relativa general |
| Composición simultánea sobre misma propiedad | Runner serializa/compone valores por código propio | No exponer modos de composición 5.x hasta definir semántica/reversibilidad |
| Modificadores de movimiento | No hay API declarativa general para ondas/oscilaciones deterministas | Añadir solo si Reactor demuestra necesidad |
| DOM y SVG | Implementados; CSS validado/aislado | Base inicial del Reactor |
| Three.js, materiales, cámara, luces, instancias | No expuesto al runtime Motion | Diferir prototipo espacial hasta demostrar que SVG no basta |
| Editor Anime.js | No usado; es herramienta externa/editor aparte | No integrar dependencia comercial ni segundo timeline |

## Versiones recientes

- Local: 4.3.6.
- Changelog oficial: 4.5.0 añadió adaptadores, adaptador Three, stagger 3D/jitter/seed; 5.0.0 es major con cambios incompatibles; 5.0.1 corrige retraso de un frame al escribir `InstancedMesh` a través de `getInstances()`.
- Decisión: permanecer en 4.3.6 durante baseline y primer Reactor SVG. Probar 4.5/5 de forma aislada antes de proponer migración.
