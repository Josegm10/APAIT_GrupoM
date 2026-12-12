/*******************************************************************************
 * APAIT · Proyecto GEE · Grupo M · Script S3_3 (basado en la Demo 3.3)
 * VALIDACIÓN, PRODUCTO DE REFERENCIA (COPERNICUS EMS) Y RANDOM FOREST
 *
 * Caso: erupción del Tajogaite (La Palma), 19 sep – 13 dic 2021.
 *
 * PUNTOS DE VALIDACIÓN
 * - Modo recomendado: dibujad con las herramientas de geometría dos capas de
 *   puntos de tipo FeatureCollection y renombradlas exactamente
 *   "puntosAfectado" (lava) y "puntosNoAfectado" (sin lava). Unos 30–50 por
 *   clase, fotointerpretados sobre los composites (capas 1a y 2a), distintos
 *   de los usados para ajustar los umbrales. Volved a pulsar Run.
 * - Esas capas se guardan como asset compartido (PUNTOS_ASSET, bloque 0) con
 *   el bloque 7, y la validación se hace siempre desde el asset: cualquier
 *   cuenta que copie este archivo obtiene exactamente las mismas cifras.
 * - Solo si PUNTOS_ASSET es null se genera PSEUDO-REFERENCIA automática.
 *   Esa exactitud sale inflada y NO sirve para el proyecto.
 *
 * REFERENCIA: perímetros de Copernicus EMS (activación EMSR546) de varias
 * fechas, descargados como shapefile y subidos como assets (bloque 5).
 ******************************************************************************/

// ===== 0. ZONA DE ESTUDIO Y PARÁMETROS ======================================
var aoi = ee.Geometry.Polygon([[
  [-17.97, 28.595], [-17.85, 28.595], [-17.85, 28.655], [-17.97, 28.655], [-17.97, 28.595]
]]);
var PRE      = ['2021-07-01', '2021-09-18'];
var ERUPCION = ['2021-09-19', '2021-12-14'];
var POST     = ['2022-01-01', '2022-03-31'];   // solo para fotointerpretar y para RF
var ESCALA   = 20;
var INICIO_ERUPCION = ee.Date(ERUPCION[0]);

// Perímetros de Copernicus EMS subidos como assets, con la fecha de la imagen
// en que se basa cada uno. Ejemplo (cambiad las rutas y fechas por las vuestras):
// {asset: 'projects/TU_PROYECTO/assets/EMSR546_20211012', fecha: '2021-10-12'},
var RUTA = 'projects/healthy-area-510015-a6/assets/';
// Puntos de validación fotointerpretados, compartidos como asset de lectura
var PUNTOS_ASSET = RUTA + 'puntos_validacion_lapalma';
var REFERENCIAS = [
  {asset: RUTA + 'Finales_septiembre', fecha: '2021-09-28'},   // imágenes 27 y 28 sep 2021
  {asset: RUTA + 'Mediados_octubre',   fecha: '2021-10-15'},   // GeoEye 15 oct 2021 (y 13–14 oct)
  {asset: RUTA + 'Mediados_noviembre', fecha: '2021-11-15'},   // imágenes 7 y 15 nov 2021
  {asset: RUTA + 'Finales_diciembre',  fecha: '2021-12-17'}    // imagen 17 dic 2021
];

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
function compositeS2(fechas) {
  return S2.filterBounds(aoi).filterDate(fechas[0], fechas[1])
    .linkCollection(CS, ['cs_cdf']).map(mascaraS2).median().clip(aoi);
}
var preLava = compositeS2(PRE);
var post    = compositeS2(POST);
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
var afectado = llegadaFiable.mask().unmask(0).rename('afectado').clip(aoi);

Map.addLayer(post, {bands: ['B12', 'B8', 'B4'], min: 0, max: 0.5},
  '1a. S2 L2A después ' + POST[0] + '/' + POST[1] + ' (SWIR)', false);
Map.addLayer(afectado.selfMask(), {palette: ['a50026']}, '1c. Cubierto por lava (resultado de S3_2a)');

// ===== 2. PUNTOS DE VALIDACIÓN ==============================================
Map.addLayer(preLava, {bands: ['B12', 'B8', 'B4'], min: 0, max: 0.5},
  '2a. S2 L2A antes ' + PRE[0] + '/' + PRE[1] + ' (SWIR)', false);

var pred = afectado.rename('pred');
var validacion;

// Puntos dibujados en el mapa (solo existen en el script original, en Imports);
// se usan para guardarlos como asset en el bloque 7.
var dibujados = null;
if (typeof puntosAfectado !== 'undefined' && typeof puntosNoAfectado !== 'undefined') {
  dibujados = ee.FeatureCollection(puntosAfectado).map(function (f) { return f.set('clase', 1); })
    .merge(ee.FeatureCollection(puntosNoAfectado).map(function (f) { return f.set('clase', 0); }));
}
// La validación se hace SIEMPRE con el asset compartido: así todas las cuentas
// obtienen las mismas cifras (también el reparto al azar del Random Forest).
if (PUNTOS_ASSET !== null) {
  validacion = ee.FeatureCollection(PUNTOS_ASSET);
  print('2. Validación con los puntos fotointerpretados del asset:', PUNTOS_ASSET);
} else if (dibujados !== null) {
  validacion = dibujados;
  print('2. Validación con puntos DIBUJADOS (fotointerpretados).');
} else {
  // Pseudo-referencia: lava casi segura (NIR muy bajo después y gran caída
  // respecto a antes) y sin cambio casi seguro (NIR estable y vegetación densa)
  var caida = preLava.select('B8').subtract(post.select('B8'));
  var seguroLava    = caida.gt(0.15).and(post.select('B8').lt(0.10));
  var seguroIntacto = caida.abs().lt(0.02)
    .and(preLava.normalizedDifference(['B8', 'B4']).gt(0.5));
  var claseRef = ee.Image(0).where(seguroLava, 1).rename('clase').toInt()
    .updateMask(seguroLava.or(seguroIntacto)).clip(aoi);
  validacion = claseRef.stratifiedSample({
    numPoints: 50, classBand: 'clase', region: aoi, scale: ESCALA,
    seed: 7, geometries: true, tileScale: 4
  });
  print('2. AVISO: validación con PSEUDO-REFERENCIA automática (no sirve para el proyecto).');
}

print('2. Nº de puntos por clase:', validacion.aggregate_histogram('clase'));
Map.addLayer(validacion.filter(ee.Filter.eq('clase', 1)), {color: 'ff0000'}, '2b. Puntos de referencia: lava');
Map.addLayer(validacion.filter(ee.Filter.eq('clase', 0)), {color: '00ff00'}, '2c. Puntos de referencia: sin lava');

var candidatos = pred.toInt().stratifiedSample({   // stratifiedSample exige una banda de clase entera
  numPoints: 40, classBand: 'pred', region: aoi, scale: ESCALA,
  seed: 42, geometries: true, tileScale: 4
});
Map.addLayer(candidatos, {color: 'ffff00'}, '2d. Puntos propuestos para fotointerpretar', false);

// ===== 3. VALOR PREDICHO EN CADA PUNTO ======================================
var muestras = pred.sampleRegions({
  collection: validacion, properties: ['clase'], scale: ESCALA, geometries: true, tileScale: 4
});
print('3. Muestras (clase = referencia, pred = mapa):', muestras.limit(10));

var iguales = ee.Filter.equals({leftField: 'clase', rightField: 'pred'});
Map.addLayer(muestras.filter(iguales),       {color: 'ffffff'}, '3a. Aciertos (blanco)');
Map.addLayer(muestras.filter(iguales.not()), {color: '000000'}, '3b. Errores (negro)');

// ===== 4. MATRIZ DE CONFUSIÓN Y MÉTRICAS ====================================
var matriz = muestras.errorMatrix('clase', 'pred');
print('4. Matriz de confusión (filas = referencia, columnas = mapa; 0 = sin lava, 1 = lava):', matriz);
print('4. Exactitud global:', matriz.accuracy());
print('4. Kappa:', matriz.kappa());
print('4. Exactitud del productor por clase (1 − omisión):', matriz.producersAccuracy());
print('4. Exactitud del usuario por clase (1 − comisión):', matriz.consumersAccuracy());

// ===== 5. PRODUCTO DE REFERENCIA: PERÍMETROS DE COPERNICUS EMS ==============
// Para cada perímetro se compara con NUESTRO mapa en esa misma fecha:
// píxeles cuya primera detección es anterior o igual a la fecha del perímetro.
var HA = ee.Image.pixelArea().divide(1e4);

if (REFERENCIAS.length === 0) {
  print('5. AVISO: no hay perímetros de Copernicus EMS en REFERENCIAS (bloque 0).');
}

var tablaRef = ee.FeatureCollection(REFERENCIAS.map(function (r) {
  // Solo los polígonos de colada (el paquete de EMS puede traer otros objetos)
  var lavaEMS = ee.FeatureCollection(r.asset).filter(ee.Filter.eq('obj_desc', 'Lava flow'));
  var ref = ee.Image(0).paint(lavaEMS, 1).rename('ref').clip(aoi);
  var dia = ee.Date(r.fecha).difference(INICIO_ERUPCION, 'day');
  var nuestro = llegadaFiable.lte(dia).unmask(0).rename('pred').clip(aoi);

  // Mapa de acuerdo: 1 = solo referencia, 2 = solo nuestro mapa, 3 = ambos
  var acuerdo = nuestro.multiply(2).add(ref).selfMask();
  Map.addLayer(acuerdo, {min: 1, max: 3, palette: ['0000ff', 'ff0000', '800080']},
    '5. Acuerdo ' + r.fecha + ' (azul: solo EMS · rojo: solo nuestro · morado: ambos)', false);

  var s = HA.multiply(nuestro).rename('mapa')
    .addBands(HA.multiply(ref).rename('ems'))
    .addBands(HA.multiply(nuestro.and(ref)).rename('ambos'))
    .reduceRegion({reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA,
                   maxPixels: 1e10, tileScale: 4});
  return ee.Feature(null, {
    fecha: r.fecha,
    ha_mapa: ee.Number(s.get('mapa')).round(),
    ha_ems: ee.Number(s.get('ems')).round(),
    ha_ambos: ee.Number(s.get('ambos')).round(),
    // % de la colada de EMS que detecta nuestro mapa (≈ exactitud del productor)
    pct_ems_detectado: ee.Number(s.get('ambos')).divide(s.get('ems')).multiply(100).round(),
    // % de nuestro mapa que confirma EMS (≈ exactitud del usuario)
    pct_mapa_confirmado: ee.Number(s.get('ambos')).divide(s.get('mapa')).multiply(100).round()
  });
}));
print('5. Superficie según nuestro mapa y según Copernicus EMS por fecha (ha):', tablaRef);
print(ui.Chart.feature.byFeature({features: tablaRef, xProperty: 'fecha',
  yProperties: ['ha_mapa', 'ha_ems', 'ha_ambos']})
  .setChartType('ColumnChart')
  .setOptions({title: '5. Superficie de lava: Sentinel-2 L2A (nuestro mapa) frente a Copernicus EMS (EMSR546)',
               vAxis: {title: 'ha'}, colors: ['a50026', '0000ff', '800080']}));

// ===== 5b. ANÁLISIS DE ERRORES: ¿LOS FALSOS POSITIVOS SON CENIZA? ============
// Copernicus EMS cartografió también la caída de ceniza ("Ash fall") en el
// producto de mediados de octubre. Se mide qué parte de lo que solo marca
// nuestro mapa (y no la colada final de EMS) cae dentro de esas zonas.
if (REFERENCIAS.length > 0) {
  var ultima = REFERENCIAS[REFERENCIAS.length - 1];
  var lavaFinalEMS = ee.Image(0).paint(
    ee.FeatureCollection(ultima.asset).filter(ee.Filter.eq('obj_desc', 'Lava flow')), 1).clip(aoi);
  var cenizaEMS = ee.Image(0).paint(
    ee.FeatureCollection(RUTA + 'Mediados_octubre').filter(ee.Filter.eq('obj_desc', 'Ash fall')), 1).clip(aoi);
  var soloNuestro = afectado.and(lavaFinalEMS.not());
  Map.addLayer(cenizaEMS.selfMask(), {palette: ['808080']}, '5b. Caída de ceniza (Copernicus EMS, oct 2021)', false);
  Map.addLayer(soloNuestro.selfMask(), {palette: ['ff0000']}, '5c. Solo en nuestro mapa (posibles falsos positivos)', false);
  var e = HA.multiply(soloNuestro).rename('solo')
    .addBands(HA.multiply(soloNuestro.and(cenizaEMS)).rename('ceniza'))
    .reduceRegion({reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA,
                   maxPixels: 1e10, tileScale: 4});
  print('5b. Hectáreas solo en nuestro mapa (frente a EMS ' + ultima.fecha + '):', ee.Number(e.get('solo')).round());
  print('5b. … de ellas dentro de zonas de ceniza de EMS (ha):', ee.Number(e.get('ceniza')).round());
  print('5b. % de los falsos positivos en zonas de ceniza:',
    ee.Number(e.get('ceniza')).divide(e.get('solo')).multiply(100).round());
}

// ===== 6. (OPCIONAL) RANDOM FOREST ==========================================
var dNBR = preLava.normalizedDifference(['B8', 'B12'])
  .subtract(post.normalizedDifference(['B8', 'B12'])).rename('dNBR');
var predictores = post
  .addBands(post.normalizedDifference(['B8', 'B4']).rename('NDVI_post'))
  .addBands(post.normalizedDifference(['B8', 'B12']).rename('NBR_post'))
  .addBands(dNBR);

var datos = predictores.sampleRegions({
  collection: validacion, properties: ['clase'], scale: ESCALA, tileScale: 4, geometries: true
}).randomColumn('azar', 7);
var entrenamiento = datos.filter(ee.Filter.lt('azar', 0.7));
var prueba        = datos.filter(ee.Filter.gte('azar', 0.7));
print('6. Puntos de entrenamiento / prueba:', entrenamiento.size(), prueba.size());

var rf = ee.Classifier.smileRandomForest(100).train({
  features: entrenamiento, classProperty: 'clase', inputProperties: predictores.bandNames()
});
var clasificado = predictores.classify(rf).clip(aoi);
Map.addLayer(clasificado.selfMask(), {palette: ['ff00ff']}, '6a. Clasificación Random Forest', false);

Map.addLayer(pred.add(clasificado.multiply(2)).selfMask(),
  {min: 1, max: 3, palette: ['ffa500', 'ff00ff', '800000']},
  '6b. Umbral frente a RF (naranja: solo umbral · rosa: solo RF · granate: ambos)', false);

var matrizRF = prueba.classify(rf).errorMatrix('clase', 'classification');
print('6. Matriz RF (puntos de prueba):', matrizRF);
print('6. Exactitud RF (prueba):', matrizRF.accuracy());
// Comparación justa: el método de umbral evaluado en los MISMOS puntos de prueba
var matrizUmbralPrueba = pred.sampleRegions({
  collection: prueba, properties: ['clase'], scale: ESCALA, tileScale: 4
}).errorMatrix('clase', 'pred');
print('6. Matriz UMBRAL (mismos puntos de prueba):', matrizUmbralPrueba);
print('6. Exactitud UMBRAL (mismos puntos de prueba):', matrizUmbralPrueba.accuracy());
print('6. Importancia de las variables:', ee.Dictionary(rf.explain()).get('importance'));

// ===== 7. GUARDAR LOS PUNTOS DE VALIDACIÓN COMO ASSET ========================
// El enunciado pide compartir los puntos propios con permiso de lectura e
// indicar su ruta en el README. Esta tarea (pestaña Tasks) guarda los puntos
// dibujados en PUNTOS_ASSET; después se comparte el asset con "Anyone can read".
if (dibujados !== null) {
  Export.table.toAsset({
    collection: dibujados, description: 'puntos_validacion_lapalma',
    assetId: PUNTOS_ASSET
  });
}
