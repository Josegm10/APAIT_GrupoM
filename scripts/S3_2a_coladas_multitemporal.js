/*******************************************************************************
 * APAIT · Proyecto GEE · Grupo M · Script S3_2a (basado en la Demo 3.2a)
 * CARTOGRAFÍA MULTITEMPORAL: AVANCE DE LAS COLADAS DEL TAJOGAITE
 *
 * Caso: erupción del Tajogaite (Cumbre Vieja, La Palma),
 *       19 de septiembre – 13 de diciembre de 2021 (85 días; IGN).
 * Los umbrales de lava son orientativos: ajustadlos con el Inspector
 * (y con el histograma y Otsu del script S2_3).
 ******************************************************************************/

// ===== 0. ZONA DE ESTUDIO Y PARÁMETROS ======================================
// Del cono (este) a la costa de Tazacorte (oeste): Las Manchas, Todoque, La Laguna
var aoi = ee.Geometry.Polygon([[
  [-17.97, 28.595], [-17.85, 28.595], [-17.85, 28.655], [-17.97, 28.655], [-17.97, 28.595]
]]);
var PRE      = ['2021-07-01', '2021-09-18'];   // antes de la erupción
var ERUPCION = ['2021-09-19', '2021-12-14'];   // la fecha final de filterDate no se incluye
var ESCALA   = 20;
var INICIO_ERUPCION = ee.Date(ERUPCION[0]);

Map.centerObject(aoi, 12);
Map.addLayer(ee.Image().paint(aoi, 0, 2), {palette: ['yellow']}, '0. AOI');

// ===== 1. DATOS: SENTINEL-2 NIVEL 2A ========================================
// En España en 2021 el nivel 2A tiene cobertura completa (en el ejemplo de
// Kīlauea se usaba el 1C porque en 2018, fuera de Europa, no la tenía).
var S2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED');
var CS = ee.ImageCollection('GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED');
var BANDAS = ['B2', 'B3', 'B4', 'B8', 'B11', 'B12'];
var visSWIR = {bands: ['B12', 'B8', 'B4'], min: 0, max: 0.5};

function mascaraS2(img) {
  return img.select(BANDAS).divide(10000)
    .updateMask(img.select('cs_cdf').gte(0.60))
    .set('system:time_start', img.get('system:time_start'));
}

var preLava = S2.filterBounds(aoi).filterDate(PRE[0], PRE[1])
  .linkCollection(CS, ['cs_cdf']).map(mascaraS2).median().clip(aoi);
Map.addLayer(preLava, visSWIR, '1. S2 L2A antes de la erupción ' + PRE[0] + '/' + PRE[1] + ' (SWIR)');

var escenas = S2.filterBounds(aoi).filterDate(ERUPCION[0], ERUPCION[1])
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 80))
  .linkCollection(CS, ['cs_cdf'])
  .map(mascaraS2);
print('1. Nº de escenas antes de la erupción:',
  S2.filterBounds(aoi).filterDate(PRE[0], PRE[1]).size());
print('1. Nº de escenas durante la erupción (nubosidad < 80 %):', escenas.size());

// ===== 2. UNA ESCENA DURANTE LA ERUPCIÓN ====================================
var escenaEj = mascaraS2(ee.Image(
  S2.filterBounds(aoi).filterDate('2021-10-01', '2021-12-01')
    .linkCollection(CS, ['cs_cdf'])
    .sort('CLOUDY_PIXEL_PERCENTAGE').first())).clip(aoi);
print('2. Fecha de la escena de ejemplo:',
  ee.Date(escenaEj.get('system:time_start')).format('YYYY-MM-dd'));
Map.addLayer(escenaEj, visSWIR, '2. S2 durante la erupción (lava caliente en rojo-amarillo)');

// ===== 3. CLASIFICACIÓN DE LAVA EN UNA FECHA ================================
// Lava caliente: emite en el SWIR, así que B12 supera al NIR (B8)
// Lava fría nueva: muy oscura en NIR y mucho más oscura que antes
var UMBRAL_B12      = 0.30;
var UMBRAL_NIR_LAVA = 0.08;   // ajustado: B8 mediana lava 0.057, ceniza 0.10–0.16 (tabla de sensibilidad)
var CAIDA_NIR       = 0.15;   // ajustado con el Inspector: mar cae 0.09, lava 0.34
var MIN_DETECCIONES = 5;      // ajustado: la ceniza persiste pocas fechas, la lava muchas (tabla de sensibilidad)

function lava(img) {
  var caliente = img.select('B12').gt(img.select('B8'))
    .and(img.select('B12').gt(UMBRAL_B12));
  var fria = img.select('B8').lt(UMBRAL_NIR_LAVA)
    .and(preLava.select('B8').subtract(img.select('B8')).gt(CAIDA_NIR));
  // 2 = caliente, 1 = fría, 0 = no lava
  return caliente.multiply(2).add(fria.and(caliente.not())).rename('lava');
}
Map.addLayer(lava(escenaEj).selfMask(), {min: 1, max: 2, palette: ['444444', 'ff4500']},
  '3. Lava en esa fecha (gris = fría, naranja = caliente)');

// ===== 4. MISMA CLASIFICACIÓN EN TODAS LAS FECHAS ===========================
var lavaPorFecha = escenas.map(function (img) {
  var dia = ee.Date(img.get('system:time_start')).difference(INICIO_ERUPCION, 'day');
  return ee.Image.constant(dia).toInt16().rename('dia')
    .updateMask(lava(img).gt(0))
    .set('system:time_start', img.get('system:time_start'));
});

// ===== 5. MAPA DE PRIMERA DETECCIÓN =========================================
var llegada = lavaPorFecha.min().clip(aoi);
var visLlegada = {min: 0, max: 85, palette: ['ffff00', 'ff8000', 'ff0000', '800000', '000000']};
Map.addLayer(llegada, visLlegada,
  '5. Día de primera detección (amarillo = 19 sep · negro = 13 dic)');

var nDetecciones = lavaPorFecha.count().clip(aoi);
Map.addLayer(nDetecciones, {min: 1, max: 10, palette: ['ffffcc', 'fd8d3c', '800026']},
  '5b. Nº de detecciones por píxel', false);
var llegadaFiable = llegada.updateMask(nDetecciones.gte(MIN_DETECCIONES));
Map.addLayer(llegadaFiable, visLlegada, '5c. Primera detección (al menos ' + MIN_DETECCIONES + ' detecciones)', false);

// Limpieza del script S2_4a: filtro de moda 3x3 y fuera grupos de menos de 1 ha
var MIN_PIXELES = 25;                        // 25 píxeles de 20 m = 1 ha
var bruta = llegadaFiable.mask().gt(0).unmask(0).toByte().clip(aoi);   // la máscara es decimal: se pasa a 0/1 entero
var moda = bruta.focalMode({radius: 1, kernelType: 'square', units: 'pixels'});
var tam = moda.selfMask().connectedPixelCount({maxSize: 100, eightConnected: true});
var limpia = moda.updateMask(tam.gte(MIN_PIXELES)).unmask(0).clip(aoi);
llegadaFiable = llegadaFiable.updateMask(limpia);
Map.addLayer(llegadaFiable, visLlegada, '5d. Primera detección tras la limpieza (moda 3x3, grupos ≥ 1 ha)');

// ===== 6. SUPERFICIE ACUMULADA DE LAVA ======================================
var HA = ee.Image.pixelArea().divide(1e4);
var porDia = ee.List(HA.addBands(llegadaFiable).reduceRegion({
  reducer: ee.Reducer.sum().group({groupField: 1, groupName: 'dia'}),
  geometry: aoi, scale: ESCALA, maxPixels: 1e10, tileScale: 4
}).get('groups'));

var diasOrdenados = ee.FeatureCollection(porDia.map(function (g) {
  g = ee.Dictionary(g);
  return ee.Feature(null, {dia: g.get('dia'), ha: g.get('sum')});
})).sort('dia').toList(500);

var acumulada = ee.FeatureCollection(ee.List(diasOrdenados.iterate(function (f, lista) {
  f = ee.Feature(f);
  lista = ee.List(lista);
  var anterior = ee.Number(ee.Algorithms.If(lista.size().gt(0),
    ee.Feature(lista.get(-1)).get('ha_acumuladas'), 0));
  var dia = ee.Number(f.get('dia'));
  return lista.add(ee.Feature(null, {
    'system:time_start': INICIO_ERUPCION.advance(dia, 'day').millis(),
    dia: dia,
    ha_nuevas: f.get('ha'),
    ha_acumuladas: anterior.add(f.get('ha'))
  }));
}, ee.List([]))));

print('6. Superficie de lava acumulada:', acumulada);
print(ui.Chart.feature.byFeature({
  features: acumulada, xProperty: 'system:time_start', yProperties: ['ha_acumuladas']
}).setChartType('LineChart').setOptions({
  title: '6. Superficie cubierta por lava (ha acumuladas), Sentinel-2 L2A, 19 sep – 13 dic 2021',
  vAxis: {title: 'ha'}, pointSize: 3, lineWidth: 2, legend: {position: 'none'}, colors: ['b22222']
}));

// ===== 7. NUEVA TIERRA GANADA AL MAR (fajanas) ===============================
// Píxeles que eran agua antes (MNDWI > 0) y que ya no lo son después.
// No se usa la detección de lava: al entrar en el mar la lava genera vapor,
// que Cloud Score+ enmascara como nube, y esos píxeles casi no se detectan.
// Las medianas antes/después también eliminan los reflejos del sol en el mar.
var POST_COSTA = ['2022-01-01', '2022-03-31'];
var postCosta = S2.filterBounds(aoi).filterDate(POST_COSTA[0], POST_COSTA[1])
  .linkCollection(CS, ['cs_cdf']).map(mascaraS2).median().clip(aoi);
var mar = preLava.normalizedDifference(['B3', 'B11']).gt(0);
var marPost = postCosta.normalizedDifference(['B3', 'B11']).gt(0);
Map.addLayer(mar.selfMask(), {palette: ['1e90ff']}, '7a. Agua antes de la erupción', false);
// Limpieza (S2_4a): fuera grupos de menos de 1 ha (espuma y oleaje en la orilla)
var nueva = mar.and(marPost.not()).unmask(0).toByte();
var tamNueva = nueva.selfMask().connectedPixelCount({maxSize: 100, eightConnected: true});
var tierraNueva = nueva.updateMask(tamNueva.gte(MIN_PIXELES)).selfMask().rename('ha');
Map.addLayer(tierraNueva, {palette: ['00ff00']}, '7b. Tierra nueva ganada al mar (S2, mediana jul–sep 2021 frente a ene–mar 2022)');
print('7. Tierra nueva ganada al mar (ha):', tierraNueva.multiply(HA).reduceRegion({
  reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA, maxPixels: 1e10, tileScale: 4
}).get('ha'));

// ===== 8. SUPERFICIE TOTAL Y COBERTURA AFECTADA =============================
var lavaFinal = llegadaFiable.mask().rename('ha').selfMask();
print('8. Superficie total cubierta por lava (ha):', lavaFinal.multiply(HA).reduceRegion({
  reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA, maxPixels: 1e10, tileScale: 4
}).get('ha'));

// En La Palma, WorldCover 2020 es ANTERIOR a la erupción y sí sirve: el
// desglose por cobertura se hace en el script S3_1. Aquí se deja la
// aproximación con NDVI previo de la demo.
var vegetacionPrevia = preLava.normalizedDifference(['B8', 'B4']).gt(0.5);
Map.addLayer(lavaFinal.and(vegetacionPrevia).selfMask(), {palette: ['006400']},
  '8. Lava sobre vegetación densa previa', false);
