/*******************************************************************************
 * APAIT · Proyecto GEE · Grupo M · Script S2_3 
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

var caidaNIR = pre.select('B8').subtract(post.select('B8')).rename('caidaNIR');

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

// ===== 4. SUPERFICIE CON CADA UMBRAL ========================================
var lavaRef  = caidaNIR.gt(UMBRAL_REF).rename('lava');
var lavaOtsu = caidaNIR.gt(umbralOtsu).rename('lava');

function hectareas(mascara) {
  return mascara.selfMask().multiply(ee.Image.pixelArea()).divide(1e4).reduceRegion({
    reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA, maxPixels: 1e10
  }).get('lava');
}
print('4. Superficie con caída de NIR > 0.08 (ha):', hectareas(lavaRef));
print('4. Superficie con caída de NIR > Otsu (ha):', hectareas(lavaOtsu));
