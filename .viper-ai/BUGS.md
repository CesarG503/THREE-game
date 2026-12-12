# Viper Motion 1.1 — riesgos abiertos

- No existe `.viper-ai/` previo ni logs de sesión previos en este checkout; se inicia este registro.
- Sin golden visual/temporal histórica, la migración Anime.js no puede declararse compatible.
- El modelo Motion v2 contiene capas/pistas y helper de repetición, pero no un generador procedural paramétrico enlazado a una pieza maestra.
- No hay runtime Viper Motion Three.js; el player construye DOM/SVG. Spatial Motion debe esperar a que radial y el Reactor prueben una necesidad que SVG no cubra.
- La instalación actual 4.3.6 no incluye la API de adaptador Three incorporada a partir de Anime.js 4.5.
