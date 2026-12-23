# Referencia Viper Motion

## layers

- Tipos: title, subtitle, panel, divider, image, respawn_countdown, remaining_lives, killer_info, stats, action_button, text, shape, badge, container, progress_bar, killfeed, effect_overlay, vector, spatial, precomp
- Campos schema: id, type, content, assetId, alt, fit, anchor, keepAspect, particles, life, x, y, width, height, action, group, style, editable, split, folder, colorTag, locked, hidden, mask, trackMatte, precompId, paramOverrides, viewBox, shapes, spatial, gradients, patterns

## tracks

- Propiedades: opacity, translateX, translateY, translateZ, scale, scaleX, scaleY, rotate, rotateX, rotateY, rotateZ, skewX, skewY, color, backgroundColor, borderColor, letterSpacing, blur, brightness, clipPath, scramble, fill, stroke, strokeWidth, strokeDashoffset, radialRadius, radialRotation, radialOrientation, radialScale, radialPhase, radialInstanceRotation, radialInstanceScale, radialInstanceOffset, spatialX, spatialY, spatialZ, spatialRotationX, spatialRotationY, spatialRotationZ, spatialScale, spatialRadius, spatialInstanceRotation, spatialInstanceScale, spatialInstanceOffset, spatialMaterialColor, spatialMetalness, spatialRoughness, spatialEmissiveIntensity, spatialMaterialOpacity, sceneAmbientIntensity, sceneKeyIntensity, sceneFillIntensity, sceneKeyPositionX, sceneKeyPositionY, sceneKeyPositionZ, sceneFillPositionX, sceneFillPositionY, sceneFillPositionZ, sceneAmbientColor, sceneKeyColor, sceneFillColor, cameraPositionX, cameraPositionY, cameraPositionZ, cameraTargetX, cameraTargetY, cameraTargetZ, cameraFov, draw, morph, motionPath
- Easing: linear, inQuad, outQuad, inOutQuad, outInQuad, inCubic, outCubic, inOutCubic, outInCubic, inQuart, outQuart, inOutQuart, outInQuart, inQuint, outQuint, inOutQuint, outInQuint, inSine, outSine, inOutSine, outInSine, inExpo, outExpo, inOutExpo, outInExpo, inCirc, outCirc, inOutCirc, outInCirc, inBack, outBack, inOutBack, outInBack, inElastic, outElastic, inOutElastic, outInElastic, inBounce, outBounce, inOutBounce, outInBounce
- Stagger schema: {"type":"object","additionalProperties":false,"properties":{"each":{"type":"number","minimum":0,"maximum":6000},"start":{"type":"number","minimum":0,"maximum":10000},"from":{"anyOf":[{"enum":["first","last","center","edges","random"]},{"type":"integer","minimum":0,"maximum":1000}]},"grid":{"anyOf":[{"const":"auto"},{"type":"array","items":{"type":"integer","minimum":1,"maximum":200},"minItems":2,"maxItems":2}]},"axis":{"enum":["x","y"]},"reversed":{"type":"boolean"},"pattern":{"enum":["alternate","wave"]},"wave":{"type":"object","additionalProperties":false,"required":["amplitude","frequency"],"properties":{"amplitude":{"type":"number","minimum":0,"maximum":1000},"frequency":{"type":"number","minimum":0.1,"maximum":8}}},"ease":{"enum":["linear","inQuad","outQuad","inOutQuad","inCubic","outCubic","inOutCubic","inQuart","outQuart","inOutQuart","inQuint","outQuint","inOutQuint","inSine","outSine","inOutSine","inExpo","outExpo","inOutExpo","inCirc","outCirc","inOutCirc"]},"seed":{"type":"integer","minimum":0}}}

## spatial

- Primitivas: box, sphere, torus, cylinder, cone, icosahedron, octahedron, dodecahedron, capsule, plane, ring, torusKnot
- Instancias/distribuciones/paleta/path/extrude/model/cámara/luces: primitive, dimensions, position, rotation, scale, instances, material, lighting, pivot, parent, model, extrude, materialOptions

## particles

- Shapes: dot, square, spark
- Orígenes: center, top, bottom, area
- Campos: seed, phase, burst, rate, startMs, durationMs, lifeMs, speed, angle, spread, gravity, size, colors, shape, origin, fade

## audio

- Campos de cada pista de audio: id, assetId, phase, at, volume, fadeInMs, fadeOutMs, trimStartMs, durationMs, loop
- Fases: enter, ambient, exit · volumen 0–1 · assetId de un sonido de la biblioteca

## css

- CSS: máximo 8192 bytes; validar con el contrato
- Estilos seguros, propiedades: opacity, translateX, translateY, translateZ, scale, scaleX, scaleY, rotate, rotateX, rotateY, rotateZ, skewX, skewY, color, backgroundColor, borderColor, letterSpacing, blur, brightness, clipPath, scramble, fill, stroke, strokeWidth, strokeDashoffset, radialRadius, radialRotation, radialOrientation, radialScale, radialPhase, radialInstanceRotation, radialInstanceScale, radialInstanceOffset, spatialX, spatialY, spatialZ, spatialRotationX, spatialRotationY, spatialRotationZ, spatialScale, spatialRadius, spatialInstanceRotation, spatialInstanceScale, spatialInstanceOffset, spatialMaterialColor, spatialMetalness, spatialRoughness, spatialEmissiveIntensity, spatialMaterialOpacity, sceneAmbientIntensity, sceneKeyIntensity, sceneFillIntensity, sceneKeyPositionX, sceneKeyPositionY, sceneKeyPositionZ, sceneFillPositionX, sceneFillPositionY, sceneFillPositionZ, sceneAmbientColor, sceneKeyColor, sceneFillColor, cameraPositionX, cameraPositionY, cameraPositionZ, cameraTargetX, cameraTargetY, cameraTargetZ, cameraFov, draw, morph, motionPath

## data

- Variables por contexto: death=killer_name|killer_weapon|cause|details|remaining_lives|countdown|title|message|accentColor|damage_dealt|damage_taken|distance|placement|time_alive|role|game_mode|score|victim_name|killer_clan|headshot|kill_count|match_time|xp_gained; loading=map_name|mode|percent|stage|progress_label; transition=map_name|from_map|to_map|mode; hud=map_name|mode|player_name|health|max_health|last_signal|time_remaining|phase
- Claves autorizadas: health, max_health, health_ratio, shield, resources, team, time_remaining, score, phase, map_name, progress, player_name
- Eventos: logic_signal, phase_change, countdown_tick, damage_taken, health_critical, resource_gained, objective_complete, victory, defeat, zone_enter
- Bindings: text, opacity, scaleX, scaleY, widthPct, color, backgroundColor
- Máquina de estados (stateMachine): initial, states, transitions

## limits

- cssBytes: 8192
- jsonBytes: 49152
- layers: 48
- tracks: 96
- visibleLayers: 32
- activeTracks: 64
- durationMs: 30000
- depth: 10
- listLength: 256
- stringLength: 2000
- contentLength: 500
- propertiesPerTrack: 8
- keyframes: 12
- targetsPerTrack: 200
- animatedTargets: 1500
- segmentsPerLayer: 160
- segments: 400
- variableLength: 32
- shapesPerLayer: 48
- shapes: 96
- generatedShapeInstances: 256
- radialInstancesPerLayer: 64
- spatialInstancesPerLayer: 64
- spatialInstances: 256
- spatialModels: 4
- pathCommands: 300
- pathChars: 2000
- polygonPoints: 64
- morphTracks: 8
- motionPathTracks: 8
- gradientsPerLayer: 8
- gradientStops: 8
- patternsPerLayer: 4
- ambientTracks: 24
- loops: 5
- params: 16
- labels: 16
- effects: 24
- blurLayers: 6
- blurPx: 16
- cssDeclarations: 128
- cssKeyframes: 16
- cssIterations: 5
- precomps: 8
- precompLayers: 16
- precompMaxDepth: 3
- expandedLayers: 64
- dataBindings: 24
- states: 12
- stateTransitions: 32
- particlesPerLayer: 300
- particles: 600
