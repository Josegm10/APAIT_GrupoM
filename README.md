# APAIT · Proyecto GEE · Grupo M
## Erupción del Tajogaite (La Palma), 19 de septiembre – 13 de diciembre de 2021

**Asignatura:** Algoritmos de procesado y análisis de imagen. Aplicación a teledetección (APAIT), curso 2026–2027
**Integrantes:** José Gómez, Martín Garrido, Andrés Chamoso

### Objetivo
¿Cómo avanzaron las coladas del Tajogaite durante los 85 días de erupción, qué superficie cubrieron al final y qué coberturas sepultaron?

Se mide: mapa de día de llegada de la lava, curva de superficie acumulada, superficie final por cobertura previa (ESA WorldCover 2020) y superficie ganada al mar (fajanas). La validación se hace con perímetros de Copernicus EMS (EMSR546) de cuatro fechas y con 102 puntos fotointerpretados.

---

## 1. Cómo reproducir los resultados

1. Abrir el [Code Editor de Google Earth Engine](https://code.earthengine.google.com/).
2. Crear un script nuevo por cada archivo de la carpeta `scripts/` y pegar su contenido.
3. Ejecutarlos **en este orden** (cada uno es independiente: repite la cadena de S3_2a, así que no hace falta exportar nada entre ellos):

| Orden | Script | Qué genera |
|---|---|---|
| 1 | `scripts/S3_2a_coladas_multitemporal.js` | Clasificación de lava por fecha, mapa de primera detección, curva de superficie acumulada, tierra ganada al mar y superficie total |
| 2 | `scripts/S2_3_otsu_caida_nir.js` | Histograma de la caída de NIR y comparación del umbral de referencia con Otsu |
| 3 | `scripts/S2_4b_sar_coladas.js` | Sentinel-1 (VV) en la fecha con penacho (26–28 sep 2021), comparado con el perímetro de Copernicus EMS del 28 sep |
| 4 | `scripts/S3_1_superficies.js` | Superficie total, efecto de la escala, superficie por mes de llegada, por cobertura previa y por celdas de 1 km |
| 5 | `scripts/S3_3_validacion.js` | Matriz de confusión con puntos fotointerpretados, comparación con Copernicus EMS en cuatro fechas, análisis de falsos positivos y Random Forest |
| 6 | `scripts/S3_4_mapa_final.js` | Mapa final con leyenda y panel, perímetro vectorial y exportaciones (EPSG:32628) |

Todos los scripts comparten la misma zona de estudio, fechas y parámetros (bloque 0 y bloque 1), por lo que las cifras coinciden entre ellos.

### Puntos de validación (S3_3)
Los puntos fotointerpretados (39 de lava, `clase = 1`; 63 sin lava, `clase = 0`; 101 dentro de la zona de estudio) están compartidos con permiso de lectura como asset:

`projects/healthy-area-510015-a6/assets/puntos_validacion_lapalma`

S3_3 valida siempre con ese asset, así que el archivo del repositorio reproduce la matriz de confusión y el Random Forest en cualquier cuenta. Se guardaron con el bloque 7 de S3_3 a partir de las capas dibujadas `puntosAfectado` y `puntosNoAfectado`.

---

## 2. Datos

| Dato | Colección / fuente | Uso |
|---|---|---|
| Sentinel-2 L2A | `COPERNICUS/S2_SR_HARMONIZED` (Copernicus / ESA) | Composite previo (32 escenas, 2021-07-01 a 2021-09-18) y escenas durante la erupción (30 escenas con nubosidad < 80 %, 2021-09-19 a 2021-12-13) |
| Sentinel-1 GRD | `COPERNICUS/S1_GRD` (Copernicus / ESA), polarización VV, modo IW | Fecha con penacho: mediana previa (1 ago – 18 sep 2021) frente a la pasada del 26 sep (órbita 60) o del 28 sep (órbita 169) |
| Máscara de nubes | `GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED` (Google), `cs_cdf ≥ 0.60` | Enmascarar nubes, sombras y penacho |
| Cobertura previa | `ESA/WorldCover/v100` (ESA WorldCover 2020) | Coberturas sepultadas (anterior a la erupción) |
| Perímetros de referencia | Copernicus EMS, activación EMSR546, capa `observedEventA`, filtrada por `obj_desc = "Lava flow"` | Validación en cuatro fechas |
| Caída de ceniza | Copernicus EMS, EMSR546, `observedEventA` con `obj_desc = "Ash fall"` (producto de mediados de octubre) | Análisis de falsos positivos |

### Assets propios (compartidos con permiso de lectura)
| Asset | Fecha de la imagen usada | Contenido |
|---|---|---|
| `projects/healthy-area-510015-a6/assets/Finales_septiembre` | 2021-09-28 | 267,5 ha |
| `projects/healthy-area-510015-a6/assets/Mediados_octubre` | 2021-10-15 | 734,4 ha |
| `projects/healthy-area-510015-a6/assets/Mediados_noviembre` | 2021-11-15 | 1042,3 ha |
| `projects/healthy-area-510015-a6/assets/Finales_diciembre` | 2021-12-17 | 1241,3 ha |
| `projects/healthy-area-510015-a6/assets/puntos_validacion_lapalma` | — | 102 puntos de validación (39 lava, 63 sin lava) |

---

## 3. Parámetros

| Parámetro | Valor | Justificación |
|---|---|---|
| Zona de estudio | `[-17.97, 28.595]` a `[-17.85, 28.655]` | Engloba las coladas del cono a la costa y de Las Manchas a La Laguna; excluye el casco de Los Llanos y el pinar de la cumbre, donde solo hubo ceniza |
| `PRE` | 2021-07-01 a 2021-09-18 | Antes de la erupción |
| `ERUPCION` | 2021-09-19 a 2021-12-13 | Duración de la erupción (IGN) |
| `ESCALA` | 20 m | Resolución de B11 y B12 |
| `UMBRAL_B12` | 0.30 | Lava caliente: B12 > B8 y B12 > 0.30 (demo de Kīlauea) |
| `UMBRAL_NIR_LAVA` | 0.08 | B8 mediana durante la erupción: lava 0.057; zonas con ceniza 0.10–0.16 |
| `CAIDA_NIR` | 0.15 | Caída de B8 respecto al composite previo: mar 0.09 (se excluye), lava 0.34 (Inspector). El umbral de Otsu sobre el histograma da 0.142 (S2_3), coherente con el valor elegido |
| `MIN_DETECCIONES` | 5 | La ceniza oscurece pocas fechas; la lava, muchas (lava de Todoque: 12 detecciones). Ver tabla de sensibilidad |
| Limpieza | Moda 3×3 y grupos ≥ 25 píxeles (1 ha) | Script S2_4a de la sesión 2 |

### Tabla de sensibilidad (superficie en ha, sin limpieza)
| `UMBRAL_NIR_LAVA` | ≥ 3 detecciones | ≥ 4 detecciones | ≥ 5 detecciones |
|---|---|---|---|
| 0.06 | 2000 | 1751 | 1107 |
| 0.08 | 2211 | 1942 | **1279** |
| 0.10 | 2370 | 2103 | 1445 |
| 0.12 | 2527 | 2263 | 1615 |

---

## 4. Qué script genera cada cifra y figura de la presentación

| Cifra / figura | Valor | Script · salida |
|---|---|---|
| Nº de escenas antes / durante | 32 / 30 | S3_2a · consola `1.` |
| Curva de superficie acumulada | figura | S3_2a · gráfico `6.` |
| Mapa de día de llegada | figura | S3_2a · capa `5d.` |
| Tierra ganada al mar | 36 ha | S3_2a · consola `7.` |
| Superficie total cubierta por lava | 1099 ha | S3_2a · consola `8.` / S3_1 · consola `3.` |
| Superficie a 20 / 60 / 200 m | 1099 / 1048 / 1091 ha | S3_1 · consola `3.` |
| Hectáreas por mes de llegada | sep 425 · oct 410 · nov 264 | S3_1 · consola y gráfico `5.` |
| Hectáreas por cobertura previa | suelo desnudo 447 · árboles 266 · pastizal 181 · urbano 161 · matorral 40 · agua 4 | S3_1 · consola y gráfico `6.` |
| Umbral de Otsu para la caída de NIR | 0.142 | S2_3 · consola `3.` |
| Superficie con caída > 0.08 (referencia) / > Otsu | 3821 / 1061 ha | S2_3 · consola `4.` |
| Histograma de la caída de NIR | figura | S2_3 · gráfico `2.` |
| Matriz de confusión | [[51, 11], [10, 29]] | S3_3 · consola `4.` |
| Exactitud global / kappa | 79,2 % / 0,56 | S3_3 · consola `4.` |
| Exactitud del productor / usuario (lava) | 74,4 % / 72,5 % | S3_3 · consola `4.` |
| Comparación con EMS por fecha | ver tabla 5 | S3_3 · consola y gráfico `5.` |
| Falsos positivos en zonas de ceniza de EMS | 354 de 381 ha (93 %) | S3_3 · consola `5b.` |
| Random Forest frente a umbral (26 puntos de prueba) | 96,2 % frente a 73,1 % | S3_3 · consola `6.` |
| Sentinel-1, órbita 60 (26 sep): S1 / EMS / ambos | 207 / 267 / 15 ha (6 % de EMS detectado) | S2_4b con `ORBITA = 60`, `POST = ['2021-09-26', '2021-09-27']` · consola `9.` |
| Sentinel-1, órbita 169 (28 sep): S1 / EMS / ambos | 63 / 267 / 3 ha (1 % de EMS detectado) | S2_4b con `ORBITA = null`, `POST = ['2021-09-27', '2021-10-02']` · consola `9.` |
| Mapa final con leyenda | figura | S3_4 · mapa y panel |

### Comparación con Copernicus EMS (S3_3, bloque 5)
| Fecha | Nuestro mapa (ha) | EMS (ha) | Ambos (ha) | % de EMS detectado | % de nuestro mapa confirmado |
|---|---|---|---|---|---|
| 2021-09-28 | 102 | 267 | 58 | 22 | 57 |
| 2021-10-15 | 767 | 734 | 445 | 61 | 58 |
| 2021-11-15 | 1044 | 1041 | 621 | 60 | 59 |
| 2021-12-17 | 1099 | 1239 | 718 | 58 | 65 |

---

## 5. Exportaciones (S3_4)
Ráster del día de llegada, ráster del mes de llegada, perímetro (Shapefile), tabla de hectáreas por mes (CSV) y composite posterior en RGB, todo en **EPSG:32628** (WGS84 / UTM 28N). Se lanzan desde la pestaña *Tasks* del Code Editor y se guardan en la carpeta `APAIT` de Google Drive.

---

## 6. Cambios respecto a los scripts de clase

Todos los scripts parten de las demos de las sesiones 2 y 3. Se ha cambiado solo lo necesario para el evento; cada cambio está comentado en el propio código.

| Script (demo base) | Cambio | Motivo |
|---|---|---|
| S3_2a (3.2a, Kīlauea) | Sentinel-2 L2A en lugar de L1C | En España en 2021 el nivel 2A tiene cobertura completa; el enunciado pide L2A |
| S3_2a | `UMBRAL_NIR_LAVA` 0.12 → 0.08, `CAIDA_NIR` 0.08 → 0.15, mínimo de detecciones 2 → 5 (`MIN_DETECCIONES`) | Con los valores de la demo salían 12 043 ha: el mar (caída 0.09) y la ceniza contaban como lava. Valores medidos con el Inspector, tabla de sensibilidad y Otsu (0.142) |
| S3_2a | Limpieza de la demo S2_4a (moda 3×3, grupos ≥ 1 ha) tras el filtro de detecciones | Quitar píxeles sueltos de ceniza y tejados oscuros |
| S3_2a, bloque 7 | Tierra nueva = agua en la mediana previa que deja de serlo en la mediana de ene–mar 2022 (MNDWI), en lugar de agua + lava detectada | El vapor de la entrada de la lava en el mar se enmascara como nube: con la versión de la demo salían 2.8 ha frente a 48 |
| S3_1 (3.1) | Clases de severidad → mes de llegada; WorldCover v200 → v100 (2020); malla de 2 km → 1 km | No hay severidad en una colada; WorldCover 2020 es anterior a la erupción; la zona es más pequeña |
| S3_3 (3.3) | Referencia MODIS MCD64A1 → perímetros de Copernicus EMS en 4 fechas, filtrados por `obj_desc = "Lava flow"`; pseudo-referencia con caída de NIR | MCD64A1 es de área quemada; el enunciado pide EMS para el grupo M |
| S3_3 | Añadidos: porcentajes de acuerdo con EMS, bloque 5b (falsos positivos dentro de las zonas «Ash fall» de EMS), exactitud del umbral en los mismos puntos de prueba que el Random Forest, puntos guardados y leídos desde un asset compartido | Análisis de errores y comparación justa umbral / Random Forest, como pide la rúbrica |
| S3_4 (3.4) | Mapa por mes de llegada, leyenda y panel del evento; exportación en EPSG:32628 | Lo pide el enunciado para el grupo M |
| S2_3 (2.3) | Índice dNBR → caída de NIR; umbral de bibliografía 0.10 → 0.08 (valor de la demo 3.2a); sin clases de severidad | Justificar con histograma y dos métodos el umbral de lava fría que usa S3_2a |
| S2_4b (2.4b, inundación) | Valor absoluto del cambio de VV; pendiente máxima 5° → 20° (`PENDIENTE_MAX`); parámetro `ORBITA`; bloque 9 de comparación con EMS del 28 sep | La lava puede subir o bajar la señal; la colada baja por una ladera; el enunciado recomienda probar las dos órbitas |

## 7. Fuentes
- Instituto Geográfico Nacional (IGN). *Erupción La Palma 2021: infografía del primer aniversario.* https://www.ign.es/resources/erupcion-la-palma-2021/Infografia-primer-aniversario.pdf (fechas, 1219 ha de coladas, 48 ha de fajanas).
- Copernicus Emergency Management Service. *EMSR546: Volcano eruption in La Palma, Spain.* https://mapping.emergency.copernicus.eu/activations/EMSR546/ (perímetros de colada y de caída de ceniza).
- Copernicus Sentinel-2 y Sentinel-1 (ESA), procesados en Google Earth Engine.
- Pasquarella, V. J. et al. (2023). *Cloud Score+* (Google), máscara de nubes de Sentinel-2.
- Zanaga, D. et al. (2021). *ESA WorldCover 10 m 2020 v100.*
- Ezquerro, P. et al. (2023). Analysis of SAR-derived products to support emergency management during volcanic crisis: La Palma case study. *Remote Sensing of Environment*.
- Kyriou, A. y Nikolakopoulos, K. G. (2022). Lava Mapping Using Sentinel-1 Data after the Occurrence of a Volcanic Eruption: The Case of Cumbre Vieja Eruption on La Palma. *Sensors*, 22, 8768.
- Scripts base: demos de las sesiones 2 y 3 de APAIT (S2_3, S2_4a, S2_4b, S3_1, S3_2a, S3_3, S3_4).
