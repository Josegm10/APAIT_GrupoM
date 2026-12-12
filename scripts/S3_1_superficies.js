/*******************************************************************************
 * APAIT · Proyecto GEE · Grupo M · Script S3_1 (basado en la Demo 3.1)
 * CÁLCULO DE SUPERFICIES: TOTAL, POR MES DE LLEGADA, POR COBERTURA PREVIA
 * Y POR UNIDAD ESPACIAL
 *
 * Caso: erupción del Tajogaite (La Palma), 19 sep – 13 dic 2021.
 * La superficie se calcula sumando el área real de cada píxel (pixelArea),
 * nunca contando píxeles, y siempre con una escala explícita.
 ******************************************************************************/

// ===== 0. ZONA DE ESTUDIO Y PARÁMETROS ======================================
var aoi = ee.Geometry.Polygon([[
  [-17.97, 28.595], [-17.85, 28.595], [-17.85, 28.655], [-17.97, 28.655], [-17.97, 28.595]
]]);
var PRE      = ['2021-07-01', '2021-09-18'];
var ERUPCION = ['2021-09-19', '2021-12-14'];
var ESCALA   = 20;                            // m
var INICIO_ERUPCION = ee.Date(ERUPCION[0]);
// Límites municipales del IGN subidos como asset (Assets → New → Shape files).
// Si se deja en null se usa FAO GAUL (en España, nivel 2 = provincias).
var MUNICIPIOS_ASSET = null;    // p. ej. 'projects/TU_PROYECTO/assets/municipios_IGN'
var CAMPO_NOMBRE     = 'NAMEUNIT';

Map.centerObject(aoi, 12);
Map.addLayer(ee.Image().paint(aoi, 0, 2), {palette: ['yellow']}, '0. AOI');

// ===== 1. RESULTADO MULTITEMPORAL (cadena del script S3_2a, condensada) ======
var S2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED');
var CS = ee.ImageCollection('GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED');
var BANDAS = ['B2', 'B3', 'B4', 'B8', 'B11', 'B12'];
var UMBRAL_B12      = 0.30;
var UMBRAL_NIR_LAVA = 0.08;   // ajustado: B8 mediana lava 0.057, ceniza 0.10–0.16 (tabla de sensibilidad)
var CAIDA_NIR       = 0.15;   // ajustado con el Inspector: mar cae 0.09, lava 0.34
var MIN_DETECCIONES = 5;      // ajustado: la ceniza persiste pocas fechas, la lava muchas (tabla de sensibilidad)

function mascaraS2(img) {
  return img.select(BANDAS).divide(10000)
    .updateMask(img.select('cs_cdf').gte(0.60))
    .set('system:time_start', img.get('system:time_start'));
}
var preLava = S2.filterBounds(aoi).filterDate(PRE[0], PRE[1])
  .linkCollection(CS, ['cs_cdf']).map(mascaraS2).median().clip(aoi);
var escenas = S2.filterBounds(aoi).filterDate(ERUPCION[0], ERUPCION[1])
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 80))
  .linkCollection(CS, ['cs_cdf']).map(mascaraS2);

function lava(img) {
  var caliente = img.select('B12').gt(img.select('B8'))
    .and(img.select('B12').gt(UMBRAL_B12));
  var fria = img.select('B8').lt(UMBRAL_NIR_LAVA)
    .and(preLava.select('B8').subtract(img.select('B8')).gt(CAIDA_NIR));
  return caliente.multiply(2).add(fria.and(caliente.not())).rename('lava');
}
var lavaPorFecha = escenas.map(function (img) {
  var dia = ee.Date(img.get('system:time_start')).difference(INICIO_ERUPCION, 'day');
  return ee.Image.constant(dia).toInt16().rename('dia')
    .updateMask(lava(img).gt(0))
    .set('system:time_start', img.get('system:time_start'));
});
var llegada = lavaPorFecha.min().clip(aoi);
var nDetecciones = lavaPorFecha.count().clip(aoi);
var llegadaFiable = llegada.updateMask(nDetecciones.gte(MIN_DETECCIONES));

// Limpieza del script S2_4a: filtro de moda 3x3 y fuera grupos de menos de 1 ha
var MIN_PIXELES = 25;                        // 25 píxeles de 20 m = 1 ha
var bruta = llegadaFiable.mask().gt(0).unmask(0).toByte().clip(aoi);   // la máscara es decimal: se pasa a 0/1 entero
var moda = bruta.focalMode({radius: 1, kernelType: 'square', units: 'pixels'});
var tam = moda.selfMask().connectedPixelCount({maxSize: 100, eightConnected: true});
var limpia = moda.updateMask(tam.gte(MIN_PIXELES)).unmask(0).clip(aoi);
llegadaFiable = llegadaFiable.updateMask(limpia);

// Máscara final 0/1 (1 = cubierto por lava)
var afectado = llegadaFiable.mask().unmask(0).rename('afectado').clip(aoi);

// Mes de llegada (días desde el 19 sep: 1 oct = 12, 1 nov = 43, 1 dic = 73)
var mesLlegada = ee.Image(0)
  .where(llegadaFiable.gte(0), 1)
  .where(llegadaFiable.gte(12), 2)
  .where(llegadaFiable.gte(43), 3)
  .where(llegadaFiable.gte(73), 4)
  .updateMask(afectado).unmask(0).rename('mes').toByte().clip(aoi);

var PALETA_MES  = ['ffffff', 'ffff00', 'ff8000', 'ff0000', '800000'];
var NOMBRES_MES = ['Sin lava', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
Map.addLayer(preLava, {bands: ['B12', 'B8', 'B4'], min: 0, max: 0.5},
  '1a. S2 L2A antes de la erupción (SWIR)', false);
Map.addLayer(afectado.selfMask(), {palette: ['a50026']}, '1b. Cubierto por lava (resultado de S3_2a)');

// ===== 2. QUÉ SE SUMA: EL ÁREA DE CADA PÍXEL ================================
print('2. Área media de un píxel a ' + ESCALA + ' m (m²):', ee.Image.pixelArea().reduceRegion({
  reducer: ee.Reducer.mean(), geometry: aoi, scale: ESCALA, maxPixels: 1e10
}).get('area'));

var HA = ee.Image.pixelArea().divide(1e4).rename('ha');

// ===== 3. SUPERFICIE TOTAL ==================================================
var haTotal = afectado.multiply(HA).rename('ha').reduceRegion({
  reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA, maxPixels: 1e10, tileScale: 4
}).get('ha');
print('3. Superficie cubierta por lava (ha):', haTotal);

[20, 60, 200].forEach(function (s) {
  print('3. Superficie a ' + s + ' m (ha):', afectado.multiply(HA).rename('ha').reduceRegion({
    reducer: ee.Reducer.sum(), geometry: aoi, scale: s, maxPixels: 1e10, tileScale: 4
  }).get('ha'));
});

// ===== 4. FUNCIÓN DE SUPERFICIE POR CLASE (reductor agrupado) ================
function areaPorClase(imgClases, banda, nombres) {
  var grupos = HA.addBands(imgClases.select(banda)).reduceRegion({
    reducer: ee.Reducer.sum().group({groupField: 1, groupName: 'clase'}),
    geometry: aoi, scale: ESCALA, maxPixels: 1e10, tileScale: 4
  }).get('groups');
  return ee.FeatureCollection(ee.List(grupos).map(function (g) {
    g = ee.Dictionary(g);
    var clase = ee.Number(g.get('clase'));
    return ee.Feature(null, {
      clase: clase,
      nombre: ee.Dictionary(nombres).get(clase.format('%d'), clase.format('%d')),
      ha: ee.Number(g.get('sum')).round()
    });
  }));
}

// ===== 5. POR MES DE LLEGADA DE LA LAVA ======================================
Map.addLayer(mesLlegada.selfMask(), {min: 0, max: 4, palette: PALETA_MES}, '5. Mes de llegada de la lava');
var nombresMes = {'1': 'Septiembre', '2': 'Octubre', '3': 'Noviembre', '4': 'Diciembre'};
var haMes = areaPorClase(mesLlegada.selfMask(), 'mes', nombresMes);
print('5. Hectáreas por mes de llegada:', haMes);
print(ui.Chart.feature.byFeature({features: haMes, xProperty: 'nombre', yProperties: ['ha']})
  .setChartType('ColumnChart')
  .setOptions({title: '5. Hectáreas nuevas de lava por mes (Sentinel-2 L2A, 2021)', legend: {position: 'none'},
               colors: ['f46d43'], vAxis: {title: 'ha', minValue: 0}}));

// ===== 6. POR COBERTURA DEL SUELO (antes de la erupción) =====================
// WorldCover 2020 (v100) es anterior a la erupción (la v200 es de 2021 y ya
// incluiría parte de las coladas).
var wc = ee.ImageCollection('ESA/WorldCover/v100').first().select('Map').clip(aoi);
var nombresWC = {
  '10': 'Árboles', '20': 'Matorral', '30': 'Pastizal', '40': 'Cultivos', '50': 'Urbano',
  '60': 'Suelo desnudo', '70': 'Nieve', '80': 'Agua', '90': 'Humedal', '95': 'Manglar', '100': 'Musgo'
};
var wcAfectado = wc.updateMask(afectado);
Map.addLayer(wcAfectado, {}, '6. Cobertura previa del área cubierta por lava (WorldCover 2020)');
var haWC = areaPorClase(wcAfectado, 'Map', nombresWC);
print('6. Hectáreas por cobertura previa:', haWC);
print(ui.Chart.feature.byFeature({features: haWC, xProperty: 'nombre', yProperties: ['ha']})
  .setChartType('PieChart')
  .setOptions({title: '6. Superficie cubierta por lava según cobertura previa (ESA WorldCover 2020)'}));

// ===== 7. POR UNIDAD ADMINISTRATIVA ==========================================
var unidades = MUNICIPIOS_ASSET
  ? ee.FeatureCollection(MUNICIPIOS_ASSET).filterBounds(aoi)
  : ee.FeatureCollection('FAO/GAUL/2015/level2').filterBounds(aoi);
var campo = MUNICIPIOS_ASSET ? CAMPO_NOMBRE : 'ADM2_NAME';
var porUnidad = afectado.multiply(HA).rename('ha').reduceRegions({
  collection: unidades, reducer: ee.Reducer.sum(), scale: ESCALA, tileScale: 4
});
print('7. Hectáreas por unidad administrativa:', porUnidad.select([campo, 'sum']));
Map.addLayer(ee.Image().paint(unidades, 0, 2), {palette: ['000000']}, '7. Límites administrativos', false);

// ===== 8. POR CELDAS DE UNA MALLA (distribución espacial) ===================
// Malla de 1 km en WGS84 / UTM 28N (EPSG:32628, el que pide el enunciado)
var c = aoi.centroid(1).coordinates();
var huso = ee.Number(c.get(0)).add(180).divide(6).floor().add(1);
var base = ee.Number(ee.Algorithms.If(ee.Number(c.get(1)).gte(0), 32600, 32700));
var epsg = ee.String('EPSG:').cat(base.add(huso).format('%d'));
print('8. Proyección de la malla:', epsg);
var malla = aoi.coveringGrid(ee.Projection(epsg), 1000);

var porCelda = afectado.multiply(HA).rename('ha').reduceRegions({
  collection: malla, reducer: ee.Reducer.sum(), scale: ESCALA, tileScale: 4
});
print('8. Nº de celdas de 1 km:', malla.size());
// Coropletas: cada celda pintada con su valor (máximo posible: 100 ha)
Map.addLayer(ee.Image().float().paint(porCelda, 'sum').clip(aoi),
  {min: 0, max: 100, palette: ['fff5f0', 'fcbba1', 'fb6a4a', 'cb181d', '67000d']},
  '8a. Hectáreas de lava por celda de 1 km');
Map.addLayer(ee.Image().paint(malla, 0, 1), {palette: ['808080']}, '8b. Malla de 1 km', false);

print(ui.Chart.feature.histogram({features: porCelda.filter(ee.Filter.gt('sum', 0)),
  property: 'sum', maxBuckets: 20})
  .setOptions({title: '8. Celdas según hectáreas de lava', hAxis: {title: 'ha por celda'},
               legend: {position: 'none'}}));

// ===== 9. EXPORTAR LAS TABLAS ===============================================
Export.table.toDrive({collection: haMes, description: 'ha_por_mes_lapalma',
  folder: 'APAIT', fileFormat: 'CSV', selectors: ['nombre', 'ha']});
Export.table.toDrive({collection: haWC, description: 'ha_por_cobertura_lapalma',
  folder: 'APAIT', fileFormat: 'CSV', selectors: ['nombre', 'ha']});
