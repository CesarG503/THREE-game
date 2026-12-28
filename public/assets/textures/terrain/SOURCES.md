# Materiales PBR del terreno

Texturas de Rob Tuytel y, en Rock Face, de Greg Zaal y Dario Barresi en [Poly Haven](https://polyhaven.com), distribuidas bajo [CC0](https://polyhaven.com/license).

| Capa | Conjunto | Origen de la normal |
| --- | --- | --- |
| Tierra | [Grass Path 3](https://polyhaven.com/a/grass_path_3) | Normal OpenGL |
| Césped | [Aerial Grass Rock](https://polyhaven.com/a/aerial_grass_rock) | Desplazamiento |
| Roca | [Rock Wall 02](https://polyhaven.com/a/rock_wall_02) | Normal OpenGL |
| Arena | [Aerial Beach 01](https://polyhaven.com/a/aerial_beach_01) | Normal OpenGL |
| Grava | [Rocks Ground 05](https://polyhaven.com/a/rocks_ground_05) | Desplazamiento |
| Barro | [Brown Mud 03](https://polyhaven.com/a/brown_mud_03) | Desplazamiento |
| Nieve | [Snow 02](https://polyhaven.com/a/snow_02) | Desplazamiento |
| Vegetación | [Forest Ground 01](https://polyhaven.com/a/forrest_ground_01) | Desplazamiento |
| Sendero | [Grass Path 2](https://polyhaven.com/a/grass_path_2) | Normal OpenGL |
| Pedregal | [Rocks Ground 04](https://polyhaven.com/a/rocks_ground_04) | Desplazamiento |
| Tierra seca | [Brown Mud Dry](https://polyhaven.com/a/brown_mud_dry) | Desplazamiento |
| Acantilado | [Rock Face](https://polyhaven.com/a/rock_face) | Desplazamiento |
| Duna | [Coast Sand 01](https://polyhaven.com/a/coast_sand_01) | Desplazamiento |

Cada conjunto usa dos archivos WebP de 512 × 512. El primero contiene el albedo sRGB ajustado para teñirlo desde el editor y la oclusión ambiental en alfa. El otro guarda XY de la normal y rugosidad en RGB lineal. En los conjuntos que usan desplazamiento, la normal se obtiene con diferencias centrales y bordes periódicos. El suelo se trata como dieléctrico.

Para volver a empaquetar los materiales desde la raíz del proyecto, ejecuta `node scripts/pack-terrain-pbr.mjs <directorio>`. El script utiliza Sharp y espera en ese directorio los JPG de cada conjunto nombrados con su ID de Poly Haven seguido de `_col.jpg` (difuso), `_arm.jpg` (oclusión, rugosidad y metalicidad) y `_nor.jpg` (normal OpenGL) o `_disp.jpg` (desplazamiento) según la tabla. Los archivos empaquetados son suficientes para ejecutar el proyecto.
