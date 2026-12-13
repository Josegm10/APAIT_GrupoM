/*******************************************************************************
 * APAIT · Proyecto GEE · Grupo M · Script S2_4b 
 * CARTOGRAFÍA DE COLADAS CON SENTINEL-1 (SAR) EN UNA FECHA CON PENACHO
 *
 * Caso: erupción del Tajogaite (La Palma), 19 sep – 13 dic 2021 (IGN).
 * El enunciado pide Sentinel-1 en las fechas con ceniza o nubes. A finales de
 * septiembre el penacho tapa Sentinel-2 (S3_2a detecta solo el 22 % de la
 * colada de Copernicus EMS del 28 sep); el radar atraviesa la ceniza.
 *
 * Cambios mínimos respecto a la demo de inundación:
 *  - El agua baja la señal, pero la lava puede subirla o bajarla: se umbraliza
 *    el VALOR ABSOLUTO del cambio en lugar de VV post.
 *  - La pendiente máxima pasa de 5° a un parámetro: con 5° se perdería casi
 *    toda la ladera de Cumbre Vieja por la que bajan las coladas.
 ******************************************************************************/

// ===== 0. ZONA DE ESTUDIO Y PARÁMETROS ======================================
var aoi = ee.Geometry.Polygon([[
  [-17.97, 28.595], [-17.85, 28.595], [-17.85, 28.655], [-17.97, 28.655], [-17.97, 28.595]
]]);
var PRE  = ['2021-08-01', '2021-09-18'];   // referencia antes de la erupción
// Dos configuraciones probadas (perímetro EMS del 28 sep):
//  - órbita 60 (ascendente):  POST = ['2021-09-26', '2021-09-27'], ORBITA = 60   → pasada del 26 sep
//  - órbita 169 (descendente): POST = ['2021-09-27', '2021-10-02'], ORBITA = null → pasada del 28 sep
var POST = ['2021-09-26', '2021-09-27'];
var ESCALA = 20;
var CAMBIO_DB = 3;                         // cambio mínimo de VV (dB, en valor absoluto)
var PENDIENTE_MAX = 20;                    // grados
var ORBITA = 60;                           // null = la de la primera pasada post; o un número de órbita

// ===== 1. COLECCIÓN SENTINEL-1 GRD ==========================================
var s1 = ee.ImageCollection('COPERNICUS/S1_GRD')
  .filterBounds(aoi)
  .filter(ee.Filter.eq('instrumentMode', 'IW'))
  .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VV'))
  .select('VV');

// ===== 2. MISMA GEOMETRÍA DE ADQUISICIÓN EN PRE Y POST =======================
var primeraPost = ee.Image((ORBITA === null ? s1 : s1.filter(ee.Filter.eq('relativeOrbitNumber_start', ORBITA)))
  .filterDate(POST[0], POST[1]).sort('system:time_start').first());
var orbita = primeraPost.get('relativeOrbitNumber_start');
var fechaPost = ee.Date(primeraPost.get('system:time_start'));
print('2. Órbita elegida:', orbita, 'Fecha post:', fechaPost.format('YYYY-MM-dd'));

var s1Orb = s1.filter(ee.Filter.eq('relativeOrbitNumber_start', orbita));

var vvPre = s1Orb.filterDate(PRE[0], PRE[1]).median().clip(aoi);
var vvPost = s1Orb.filterDate(fechaPost, fechaPost.advance(1, 'day')).mosaic().clip(aoi);

// ===== 3. FILTRO DEL SPECKLE ================================================
var suav = function (img) { return img.focalMedian(50, 'circle', 'meters'); };
var vvPreS  = suav(vvPre);
var vvPostS = suav(vvPost);

// ===== 4. CAMBIO ENTRE FECHAS ===============================================
var cambio = vvPostS.subtract(vvPreS).rename('cambio');
var absCambio = cambio.abs().rename('abs');

// ===== 5. UMBRAL DE OTSU SOBRE |CAMBIO| =====================================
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

var umbralAbs = ee.Number(otsu(absCambio.reduceRegion({
  reducer: ee.Reducer.histogram(255, 0.1),
  geometry: aoi, scale: ESCALA, maxPixels: 1e10, bestEffort: true
}).get('abs')));

// ===== 6. CONDICIONES POR SEPARADO ==========================================
var cambioOtsu = absCambio.gt(umbralAbs).rename('m');
var cambioMin  = absCambio.gt(CAMBIO_DB).rename('m');
var aguaPerm = ee.Image('JRC/GSW1_4/GlobalSurfaceWater').select('occurrence')
  .gt(80).unmask(0).clip(aoi);
var pendiente = ee.Terrain.slope(ee.Image('USGS/SRTMGL1_003')).clip(aoi);
var valida = pendiente.lt(PENDIENTE_MAX);

// ===== 7. COLADAS FINAL =====================================================
var coladas = cambioOtsu.and(cambioMin).and(aguaPerm.not()).and(valida).rename('m');
var tam = coladas.selfMask().connectedPixelCount({maxSize: 50, eightConnected: true});
var coladasLimpio = coladas.updateMask(tam.gte(10)).selfMask();

// ===== 8. COMPARACIÓN CON COPERNICUS EMS EN LA MISMA FECHA ===================
// Perímetro de colada de Copernicus EMS (EMSR546) con imagen del 28 sep 2021.
var lavaEMS = ee.FeatureCollection('projects/healthy-area-510015-a6/assets/Finales_septiembre')
  .filter(ee.Filter.eq('obj_desc', 'Lava flow'));
var ref = ee.Image(0).paint(lavaEMS, 1).rename('ref').clip(aoi);
var nuestro = coladasLimpio.unmask(0).gt(0).rename('pred').clip(aoi);

var HA = ee.Image.pixelArea().divide(1e4);
var s9 = HA.multiply(nuestro).rename('s1')
  .addBands(HA.multiply(ref).rename('ems'))
  .addBands(HA.multiply(nuestro.and(ref)).rename('ambos'))
  .reduceRegion({reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA, maxPixels: 1e10, tileScale: 4});
print('8. Superficie Sentinel-1 / EMS / ambos (ha):',
  ee.Number(s9.get('s1')).round(), ee.Number(s9.get('ems')).round(), ee.Number(s9.get('ambos')).round());
print('8. % de la colada de EMS detectado por Sentinel-1:',
  ee.Number(s9.get('ambos')).divide(s9.get('ems')).multiply(100).round());
print('8. % del mapa Sentinel-1 confirmado por EMS:',
  ee.Number(s9.get('ambos')).divide(s9.get('s1')).multiply(100).round());
