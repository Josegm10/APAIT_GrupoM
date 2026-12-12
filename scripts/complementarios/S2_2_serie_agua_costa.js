/*******************************************************************************
 * APAIT · Proyecto La Palma · Script 2.2 (basado en la Demo 2.2)
 * SERIE TEMPORAL DE SUPERFICIE DE AGUA EN LA COSTA DE LAS COLADAS
 *
 * Caso: costa de Tazacorte, donde la lava llegó al mar y formó dos fajanas
 *       durante la erupción de La Palma (19 sep – 13 dic 2021).
 ******************************************************************************/

// ===== 0. ZONA DE ESTUDIO Y PARÁMETROS ======================================
// Franja costera donde entraron las coladas en el mar.
var aoi = ee.Geometry.Polygon([[
  [-17.975, 28.600], [-17.925, 28.600], [-17.925, 28.650], [-17.975, 28.650], [-17.975, 28.600]
]]);
// Un año: antes, durante y después de la erupción
var INICIO = '2021-06-01';
var FIN    = '2022-06-30';
var ESCALA = 20;            // m (B11 es de 20 m) para los mapas
var ESCALA_SERIE = 30;      // m para la serie
var UMBRAL_MNDWI = 0;       // punto de partida; ajustar con Otsu (script 2.3)

Map.centerObject(aoi, 14);
Map.addLayer(ee.Image().paint(aoi, 0, 2), {palette: ['yellow']}, '0. AOI');

// ===== 1. ZONA DE ANÁLISIS: AGUA ANTES DE LA ERUPCIÓN ========================
// En la demo se usa JRC (aguas continentales). Aquí el agua es el mar, así que
// se usa la clase 80 (agua) de ESA WorldCover, el mismo producto que las demos
// 2.4a y 2.4b, pero en su versión 2020 (v100), anterior a la erupción.
var wc2020 = ee.ImageCollection('ESA/WorldCover/v100').first().select('Map').clip(aoi);
var zona = wc2020.eq(80).selfMask().rename('zona');
Map.addLayer(zona, {palette: ['00ffff'], opacity: 0.4}, '1. Zona de análisis: agua en WorldCover 2020');

print('1. Superficie de agua en el AOI en 2020 (ha):',
  zona.multiply(ee.Image.pixelArea()).divide(1e4).reduceRegion({
    reducer: ee.Reducer.sum(), geometry: aoi, scale: 30, maxPixels: 1e10
  }).get('zona'));

// ===== 2. COLECCIÓN SENTINEL-2 ENMASCARADA ===================================
var S2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED');
var CS = ee.ImageCollection('GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED');

var BANDAS = ['B2', 'B3', 'B4', 'B8', 'B11', 'B12'];

var s2col = S2.filterBounds(aoi).filterDate(INICIO, FIN)
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 70));   // descarta escenas casi cubiertas
var cscol = CS.filterBounds(aoi).filterDate(INICIO, FIN);
print('2. Nº de escenas Sentinel-2:', s2col.size());

function imagenDia(fecha) {                  // fecha: texto 'YYYY-MM-dd'
  var f = ee.Date.parse('YYYY-MM-dd', fecha);
  var s2 = s2col.filterDate(f, f.advance(1, 'day')).mosaic();
  var cs = cscol.filterDate(f, f.advance(1, 'day')).mosaic();
  return s2.select(BANDAS).divide(10000)
    .updateMask(cs.select('cs_cdf').gte(0.60))   // fuera nubes y sombras
    .clip(aoi)
    .set('system:time_start', f.millis())
    .set('fecha', fecha);
}

function fechas(coleccion) {
  return coleccion.aggregate_array('system:time_start')
    .map(function (t) { return ee.Date(t).format('YYYY-MM-dd'); })
    .distinct();
}
var diasS2 = fechas(s2col);
var diasCS = fechas(cscol);
var dias = diasS2.filter(ee.Filter.inList('item', diasCS));
print('2. Días con Sentinel-2:', diasS2.length());
print('2. Días con Sentinel-2 y Cloud Score+ (mosaicos diarios):', dias.length());

var porDia = ee.ImageCollection.fromImages(dias.map(imagenDia));

// ===== 3. UNA FECHA DE EJEMPLO: IMAGEN, MNDWI Y AGUA ==========================
// Fecha con menos nubes de enero–febrero de 2022 (tras la erupción)
var FECHA_EJEMPLO = s2col.filterDate('2022-01-01', '2022-03-01')
  .sort('CLOUDY_PIXEL_PERCENTAGE')
  .aggregate_array('system:time_start')
  .map(function (t) { return ee.Date(t).format('YYYY-MM-dd'); })
  .filter(ee.Filter.inList('item', dias))
  .get(0);
print('3. Fecha del ejemplo:', FECHA_EJEMPLO);
var ejemplo = imagenDia(FECHA_EJEMPLO);
Map.addLayer(ejemplo, {bands: ['B8', 'B11', 'B4'], min: 0, max: 0.4}, '3a. Imagen ejemplo (agua en negro)');
var mndwiEj = ejemplo.normalizedDifference(['B3', 'B11']).rename('MNDWI');
Map.addLayer(mndwiEj, {min: -0.6, max: 0.6, palette: ['ffffff', '00ffff', '0000ff']}, '3b. MNDWI ejemplo');
Map.addLayer(mndwiEj.gt(UMBRAL_MNDWI).updateMask(zona).selfMask(),
  {palette: ['0000ff']}, '3c. Agua ejemplo (MNDWI > umbral, dentro de la zona)');

// ===== 4. SUPERFICIE DE AGUA Y FRACCIÓN VÁLIDA POR FECHA ======================
var zonaHa = ee.Number(zona.gt(0).multiply(ee.Image.pixelArea()).divide(1e4).reduceRegion({
  reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA_SERIE, maxPixels: 1e10
}).get('zona'));

function superficieAgua(img) {
  var ha = ee.Image.pixelArea().divide(1e4);
  var agua = img.normalizedDifference(['B3', 'B11']).gt(UMBRAL_MNDWI)
    .multiply(ha).rename('agua');
  var valido = img.select('B3').mask().gt(0).multiply(ha).rename('valido');
  var suma = agua.addBands(valido).updateMask(zona).reduceRegion({
    reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA_SERIE,
    maxPixels: 1e10, tileScale: 4
  });
  return ee.Feature(null, {
    'system:time_start': img.get('system:time_start'),
    fecha: img.get('fecha'),
    ha_agua: suma.get('agua'),
    fraccion_valida: ee.Number(suma.get('valido')).divide(zonaHa)
  });
}

var serieTodas = ee.FeatureCollection(porDia.map(superficieAgua));
var serieAgua  = serieTodas.filter(ee.Filter.gt('fraccion_valida', 0.95));
print('4. Fechas válidas (>95 % de la zona sin nubes):', serieAgua.size());

// ===== 5. GRÁFICOS: TODAS LAS FECHAS FRENTE A SOLO LAS VÁLIDAS ================
print(ui.Chart.feature.byFeature({
  features: serieTodas, xProperty: 'system:time_start', yProperties: ['ha_agua']
}).setChartType('ScatterChart').setOptions({
  title: '5a. Superficie de agua (Sentinel-2), todas las fechas ' + INICIO + '/' + FIN,
  vAxis: {title: 'ha'}, pointSize: 2, legend: {position: 'none'}, colors: ['999999']
}));

print(ui.Chart.feature.byFeature({
  features: serieAgua, xProperty: 'system:time_start', yProperties: ['ha_agua']
}).setChartType('LineChart').setOptions({
  title: '5b. Superficie de agua (Sentinel-2), solo fechas válidas ' + INICIO + '/' + FIN,
  vAxis: {title: 'ha'}, pointSize: 3, lineWidth: 1, legend: {position: 'none'}, colors: ['0000ff']
}));

// ===== 6. MAPAS DE LAS FECHAS DE MÁXIMO Y MÍNIMO ==============================
function mapaFecha(fecha, nombre, color) {
  var img = imagenDia(fecha);
  Map.addLayer(img, {bands: ['B8', 'B11', 'B4'], min: 0, max: 0.4}, nombre + ' · imagen', false);
  Map.addLayer(img.normalizedDifference(['B3', 'B11']).gt(UMBRAL_MNDWI)
    .updateMask(zona).selfMask(), {palette: [color]}, nombre);
}

var maximo = ee.Feature(serieAgua.sort('ha_agua', false).first());
var minimo = ee.Feature(serieAgua.sort('ha_agua').first());
ee.Dictionary({
  fechaMax: maximo.get('fecha'), haMax: maximo.get('ha_agua'),
  fechaMin: minimo.get('fecha'), haMin: minimo.get('ha_agua')
}).evaluate(function (e, error) {
  if (error) { print('6. Error al calcular las fechas extremas:', error); return; }
  print('6. Máximo: ' + e.fechaMax + ' · ' + Math.round(e.haMax) + ' ha');
  print('6. Mínimo: ' + e.fechaMin + ' · ' + Math.round(e.haMin) + ' ha');
  print('6. Diferencia máximo − mínimo: ' + Math.round(e.haMax - e.haMin) + ' ha');
  mapaFecha(e.fechaMax, '6a. Agua en la fecha de MÁXIMO (' + e.fechaMax + ')', '08306b');
  mapaFecha(e.fechaMin, '6b. Agua en la fecha de MÍNIMO (' + e.fechaMin + ')', 'ff0000');
});

// ===== 7. FRECUENCIA DE AGUA EN EL PERIODO ===================================
var frecuencia = s2col.linkCollection(CS, ['cs_cdf']).map(function (img) {
  return img.normalizedDifference(['B3', 'B11']).gt(UMBRAL_MNDWI)
    .updateMask(img.select('cs_cdf').gte(0.60));
}).mean().multiply(100).updateMask(zona).clip(aoi);
Map.addLayer(frecuencia, {min: 0, max: 100, palette: ['ffffcc', '41b6c4', '081d58']},
  '7. Frecuencia de agua S2 ' + INICIO + '/' + FIN + ' (%)');

// ===== 8. EXPORTAR LA SERIE (por si el gráfico tarda demasiado) ===============
Export.table.toDrive({
  collection: serieAgua, description: 'serie_agua_costa_LaPalma',
  folder: 'APAIT', fileFormat: 'CSV',
  selectors: ['fecha', 'ha_agua', 'fraccion_valida']
});
