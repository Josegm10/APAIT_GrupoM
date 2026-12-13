# APAIT · Proyecto GEE · Grupo M

Erupción del Tajogaite (La Palma), 19 de septiembre – 13 de diciembre de 2021. Proyecto de **Algoritmos de procesado y análisis de imagen. Aplicación a teledetección** (Grado en Ingeniería Informática).

**Integrantes:** José Gómez, Martín Garrido, Andrés Chamoso

**Objetivo:** ¿cómo avanzaron las coladas del Tajogaite durante los 85 días de erupción, qué superficie cubrieron al final y qué coberturas sepultaron?

## Cómo usarlos

1. Abrid el [Code Editor de Earth Engine](https://code.earthengine.google.com/) con vuestra cuenta.
2. Cread un script nuevo por cada archivo `.js` de la carpeta `scripts/` y pegad su contenido completo.
3. Ejecutadlos en el orden de la tabla (pulsad **Run**). Cada script funciona solo: no hace falta exportar nada entre ellos.
4. Revisad los resultados en tres sitios:
   - **Layers** (panel del mapa): las capas van numeradas en el orden del proceso (`1.`, `2a.`, `2b.`…).
   - **Console**: cifras, umbrales y gráficos. Cada cifra va precedida del número de bloque que la calcula.
   - **Inspector**: haced clic en el mapa para ver el valor de cada capa en ese píxel.

## Scripts

| Orden | Archivo | Qué hace | Cifras y figuras de la presentación (consola) |
| --- | --- | --- | --- |
| 1 | [`S3_2a_coladas_multitemporal.js`](scripts/S3_2a_coladas_multitemporal.js) | Lava caliente y fría en cada fecha, mapa de primera detección, filtro de detecciones y limpieza, superficie acumulada con `iterate()` y tierra nueva ganada al mar | Nº de escenas 32 / 30 (`1.`) · mapa de llegada (capa `5.`) · curva acumulada (gráfico `6.`) · tierra ganada al mar 36 ha (`7.`) · superficie total 1099 ha (`8.`) |
| 2 | [`S2_3_otsu_caida_nir.js`](scripts/S2_3_otsu_caida_nir.js) | Histograma de la caída de NIR y umbral de Otsu frente al umbral de referencia | Histograma (gráfico `2.`) · Otsu 0,142 (`3.`) · 3821 / 1061 ha (`4.`) |
| 3 | [`S2_4b_sar_coladas.js`](scripts/S2_4b_sar_coladas.js) | Radar Sentinel-1 en la fecha con penacho: órbita, filtro del *speckle*, cambio en dB, Otsu y comparación con el perímetro de Copernicus EMS del 28 sep | Órbita 60 (26 sep): 207 / 267 / 15 ha, 6 % (`8.`). Con `ORBITA = null` y `POST = ['2021-09-27', '2021-10-02']`, órbita 169 (28 sep): 63 / 267 / 3 ha, 1 % |
| 4 | [`S3_1_superficies.js`](scripts/S3_1_superficies.js) | Superficie con `pixelArea` y efecto de la escala; hectáreas por mes de llegada y por cobertura previa | 1099 / 1048 / 1091 ha a 20 / 60 / 200 m (`3.`) · por mes 425 / 410 / 264 / 0 ha (`5.`) · por cobertura (`6.`) |
| 5 | [`S3_3_validacion.js`](scripts/S3_3_validacion.js) | Matriz de confusión con los puntos de validación, comparación con Copernicus EMS en 4 fechas, falsos positivos en zonas de ceniza y Random Forest | Matriz [[51, 11], [10, 29]], global 79,2 %, kappa 0,56, productor / usuario (`4.`) · comparación con EMS (`5.`) · 354 de 381 ha en ceniza, 93 % (`5b.`) · Random Forest 96,2 % frente a 73,1 % del umbral (`6.`) |
| 6 | [`S3_4_mapa_final.js`](scripts/S3_4_mapa_final.js) | Mapa final por mes de llegada, perímetro, leyenda, panel lateral y exportación del día y el mes de llegada en EPSG:32628 | Mapa final con panel |

Los scripts S3_1, S3_3 y S3_4 empiezan repitiendo, de forma condensada, la cadena de S3_2a (datos → lava por fecha → día de llegada → filtro y limpieza). Así funcionan solos y parten del mismo resultado: 1099 ha.

**Puntos de validación (`S3_3_validacion.js`).** Se dibujaron a mano y se fotointerpretaron sobre las imágenes de antes y después (39 de lava y 63 sin lava; 101 dentro de la zona de estudio). Están guardados como asset compartido y S3_3 los lee de ahí, así que el script reproduce las mismas cifras en cualquier cuenta.

## Assets propios (compartidos con permiso de lectura)

| Asset | Contenido |
| --- | --- |
| `projects/healthy-area-510015-a6/assets/Finales_septiembre` | Copernicus EMS EMSR546, colada · imagen del 28 sep 2021 |
| `projects/healthy-area-510015-a6/assets/Mediados_octubre` | Copernicus EMS EMSR546, colada y caída de ceniza · imagen del 15 oct 2021 |
| `projects/healthy-area-510015-a6/assets/Mediados_noviembre` | Copernicus EMS EMSR546, colada · imagen del 15 nov 2021 |
| `projects/healthy-area-510015-a6/assets/Finales_diciembre` | Copernicus EMS EMSR546, colada · imagen del 17 dic 2021 |
| `projects/healthy-area-510015-a6/assets/puntos_validacion_lapalma` | Puntos de validación (`clase` = 1 lava, 0 sin lava) |

## Datos utilizados

| Colección en GEE | Para qué |
| --- | --- |
| `COPERNICUS/S2_SR_HARMONIZED` | Sentinel-2 nivel 2A: antes (1 jul – 18 sep 2021), durante (19 sep – 13 dic 2021) y después (1 ene – 31 mar 2022) |
| `GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED` | Máscara de nubes y penacho Cloud Score+ |
| `COPERNICUS/S1_GRD` | Sentinel-1 radar (VV, en dB) en la fecha con penacho |
| `ESA/WorldCover/v100` | Cobertura del suelo 2020 a 10 m, anterior a la erupción |
| `JRC/GSW1_4/GlobalSurfaceWater` | Agua permanente (Sentinel-1) |
| `USGS/SRTMGL1_003` | Pendiente (Sentinel-1) |

## Fuentes

- Instituto Geográfico Nacional (IGN). *Erupción La Palma 2021: infografía del primer aniversario* (fechas, 1219 ha de coladas, 48 ha de fajanas).
- Copernicus Emergency Management Service. *EMSR546: Volcano eruption in La Palma, Spain* (perímetros de colada y caída de ceniza).
- Copernicus Sentinel-2 y Sentinel-1 (ESA); Cloud Score+ (Google); ESA WorldCover 2020.
