/*******************************************************************************
 * APAIT · Proyecto GEE · Grupo M · Script S2_3 (basado en la Demo 2.3)
 * HISTOGRAMA Y UMBRAL DE OTSU PARA LA LAVA FRÍA (CAÍDA DE NIR)
 *
 * Caso: erupción del Tajogaite (La Palma), 19 sep – 13 dic 2021.
 *
 * Se usa el mismo procedimiento de la demo (histograma, Otsu, comparación con
 * un umbral de referencia), pero sobre el índice que usa S3_2a para la lava
 * fría: la caída de reflectancia NIR (B8) entre antes y después.
 * Las clases de severidad USGS de la demo se omiten: son de incendios.
 ******************************************************************************/

// ===== 0. ZONA DE ESTUDIO Y PARÁMETROS ======================================
var aoi = ee.Geometry.Polygon([[
  [-17.97, 28.595], [-17.85, 28.595], [-17.85, 28.655], [-17.97, 28.655], [-17.97, 28.595]
]]);
var PRE    = ['2021-07-01', '2021-09-18'];
var POST   = ['2022-01-01', '2022-03-31'];   // tras el fin de la erupción
var ESCALA = 20;
var UMBRAL_REF = 0.08;                       // CAIDA_NIR del script S3_2a (demo de Kīlauea)

Map.centerObject(aoi, 12);
Map.addLayer(ee.Image().paint(aoi, 0, 2), {palette: ['yellow']}, '0. AOI');

// ===== 1. COMPOSITES Y CAÍDA DE NIR ==========================================
var S2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED');
var CS = ee.ImageCollection('GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED');
function mascaraS2(img) {
  return img.select(['B2', 'B3', 'B4', 'B8', 'B11', 'B12']).divide(10000)
    .updateMask(img.select('cs_cdf').gte(0.60))
    .set('system:time_start', img.get('system:time_start'));
}
function compositeS2(fechas) {
  return S2.filterBounds(aoi).filterDate(fechas[0], fechas[1])
    .linkCollection(CS, ['cs_cdf']).map(mascaraS2).median().clip(aoi);
}
var pre  = compositeS2(PRE);
var post = compositeS2(POST);
print('1. Nº de escenas antes / después:',
  S2.filterBounds(aoi).filterDate(PRE[0], PRE[1]).size(),
  S2.filterBounds(aoi).filterDate(POST[0], POST[1]).size());
Map.addLayer(post, {bands: ['B12', 'B8', 'B4'], min: 0, max: 0.5},
  '1a. S2 L2A después ' + POST[0] + '/' + POST[1] + ' (SWIR)', false);

var caidaNIR = pre.select('B8').subtract(post.select('B8')).rename('caidaNIR');
Map.addLayer(caidaNIR, {min: -0.1, max: 0.3,
  palette: ['1a9850', 'ffffbf', 'fdae61', 'd73027', '7b3294']}, '1b. Caída de NIR (antes − después)');

// ===== 2. HISTOGRAMA ========================================================
print(ui.Chart.image.histogram({
  image: caidaNIR, region: aoi, scale: ESCALA, maxBuckets: 200, maxPixels: 1e9
}).setOptions({
  title: '2. Histograma de la caída de NIR, S2 L2A (antes ' + PRE[0] + '/' + PRE[1] +
         ', después ' + POST[0] + '/' + POST[1] + ')',
  hAxis: {title: 'caída de reflectancia B8'}, vAxis: {title: 'nº de píxeles'}, legend: {position: 'none'}
}));

// ===== 3. UMBRAL DE OTSU ====================================================
function otsu(histograma) {
  histograma = ee.Dictionary(histograma);
  var cuentas = ee.Array(histograma.get('histogram'));
  var medias  = ee.Array(histograma.get('bucketMeans'));
  var n       = medias.length().get([0]);
  var total   = cuentas.reduce(ee.Reducer.sum(), [0]).get([0]);
  var suma    = medias.multiply(cuentas).reduce(ee.Reducer.sum(), [0]).get([0]);
  var media   = suma.divide(total);

  var varEntre = ee.List.sequence(1, n.subtract(1)).map(function (i) {
    var cA = cuentas.slice(0, 0, i);
    var nA = cA.reduce(ee.Reducer.sum(), [0]).get([0]);
    var mA = medias.slice(0, 0, i).multiply(cA)
      .reduce(ee.Reducer.sum(), [0]).get([0]).divide(nA);
    var nB = total.subtract(nA);
    var mB = suma.subtract(nA.multiply(mA)).divide(nB);
    return nA.multiply(mA.subtract(media).pow(2))
      .add(nB.multiply(mB.subtract(media).pow(2)));
  });
  return medias.slice(0, 0, n.subtract(1)).sort(varEntre).get([-1]);
}

var hist = caidaNIR.reduceRegion({
  reducer: ee.Reducer.histogram(255, 0.005),
  geometry: aoi, scale: ESCALA, maxPixels: 1e10, bestEffort: true
}).get('caidaNIR');
var umbralOtsu = ee.Number(otsu(hist));
print('3. Umbral de Otsu para la caída de NIR:', umbralOtsu);
print('3. Umbral de referencia (S3_2a):', UMBRAL_REF);

// ===== 4. LAS DOS MÁSCARAS Y SU COMPARACIÓN ==================================
var lavaRef  = caidaNIR.gt(UMBRAL_REF).rename('lava');
var lavaOtsu = caidaNIR.gt(umbralOtsu).rename('lava');
Map.addLayer(lavaRef.selfMask(),  {palette: ['ff8c00']}, '4a. Lava fría (umbral 0.08)', false);
Map.addLayer(lavaOtsu.selfMask(), {palette: ['ff0000']}, '4b. Lava fría (Otsu)', false);

// 1 = solo referencia, 2 = solo Otsu, 3 = ambos
var comparacion = lavaRef.add(lavaOtsu.multiply(2)).selfMask();
Map.addLayer(comparacion, {min: 1, max: 3, palette: ['ffd700', '00bfff', 'b22222']},
  '4c. Comparación (amarillo: solo 0.08 · azul: solo Otsu · rojo: ambos)');

function hectareas(mascara) {
  return mascara.selfMask().multiply(ee.Image.pixelArea()).divide(1e4).reduceRegion({
    reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA, maxPixels: 1e10
  }).get('lava');
}
print('4. Superficie con caída de NIR > 0.08 (ha):', hectareas(lavaRef));
print('4. Superficie con caída de NIR > Otsu (ha):', hectareas(lavaOtsu));
// Si el umbral de Otsu resulta mejor (comprobadlo con S3_3), usad su valor
// como CAIDA_NIR en S3_2a, S3_1, S3_3 y S3_4.
