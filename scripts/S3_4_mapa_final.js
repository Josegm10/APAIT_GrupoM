/*******************************************************************************
 * APAIT · Proyecto GEE · Grupo M · Script S3_4 (basado en la Demo 3.4)
 * MAPA FINAL, PANEL DE RESULTADOS Y EXPORTACIÓN
 *
 * Caso: erupción del Tajogaite (La Palma), 19 sep – 13 dic 2021.
 ******************************************************************************/

// ===== 0. ZONA DE ESTUDIO Y PARÁMETROS ======================================
var aoi = ee.Geometry.Polygon([[
  [-17.97, 28.595], [-17.85, 28.595], [-17.85, 28.655], [-17.97, 28.655], [-17.97, 28.595]
]]);
var PRE      = ['2021-07-01', '2021-09-18'];
var ERUPCION = ['2021-09-19', '2021-12-14'];
var POST     = ['2022-01-01', '2022-03-31'];   // composite para la figura de fondo
var ESCALA   = 20;
var INICIO_ERUPCION = ee.Date(ERUPCION[0]);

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

// Mes de llegada (días desde el 19 sep: 1 oct = 12, 1 nov = 43, 1 dic = 73)
var mesLlegada = ee.Image(0)
  .where(llegadaFiable.gte(0), 1)
  .where(llegadaFiable.gte(12), 2)
  .where(llegadaFiable.gte(43), 3)
  .where(llegadaFiable.gte(73), 4)
  .updateMask(afectado).unmask(0).rename('mes').toByte().clip(aoi);

var PALETA_MES  = ['ffffff', 'ffff00', 'ff8000', 'ff0000', '800000'];
var NOMBRES_MES = ['Sin lava', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

// ===== 2. MAPA LIMPIO PARA PRESENTAR ========================================
Map.layers().reset();
Map.setOptions('SATELLITE');
Map.centerObject(aoi, 13);
Map.addLayer(post, {bands: ['B12', 'B8', 'B4'], min: 0, max: 0.5},
  '2a. S2 L2A después ' + POST[0] + '/' + POST[1] + ' (SWIR)', false);
Map.addLayer(mesLlegada.selfMask(), {min: 0, max: 4, palette: PALETA_MES}, '2b. Mes de llegada de la lava');

// ===== 3. PERÍMETRO VECTORIAL ===============================================
var perimetro = afectado.selfMask().toInt().reduceToVectors({
  geometry: aoi, scale: ESCALA, geometryType: 'polygon',
  eightConnected: true, labelProperty: 'afectado', maxPixels: 1e10, tileScale: 4
});
print('3. Nº de polígonos del perímetro:', perimetro.size());
Map.addLayer(perimetro.style({color: '000000', fillColor: '00000000', width: 1}), {}, '3. Perímetro');
Map.addLayer(ee.Image().paint(aoi, 0, 2), {palette: ['ffff00']}, '3b. AOI', false);

// ===== 4. LEYENDA ===========================================================
var leyenda = ui.Panel({style: {position: 'bottom-left', padding: '8px 12px'}});
leyenda.add(ui.Label('Llegada de la lava (2021)', {fontWeight: 'bold', margin: '0 0 6px 0'}));
NOMBRES_MES.slice(1).forEach(function (nombre, i) {
  leyenda.add(ui.Panel([
    ui.Label('', {backgroundColor: '#' + PALETA_MES[i + 1], padding: '8px', margin: '0 6px 4px 0'}),
    ui.Label(nombre, {margin: '0 0 4px 0'})
  ], ui.Panel.Layout.flow('horizontal')));
});
leyenda.add(ui.Panel([
  ui.Label('', {border: '2px solid black', padding: '6px', margin: '0 6px 4px 0'}),
  ui.Label('Perímetro', {margin: '0 0 4px 0'})
], ui.Panel.Layout.flow('horizontal')));
Map.add(leyenda);

// ===== 5. PANEL LATERAL CON TÍTULO, DATOS, CIFRA Y GRÁFICO =================
var HA = ee.Image.pixelArea().divide(1e4);
var panel = ui.Panel({style: {width: '330px', padding: '10px'}});
panel.add(ui.Label('Erupción del Tajogaite, La Palma (19 sep – 13 dic 2021)',
  {fontSize: '18px', fontWeight: 'bold'}));
panel.add(ui.Label('Sentinel-2 L2A · antes ' + PRE.join(' a ') + ' · erupción 2021-09-19 a 2021-12-13'));
panel.add(ui.Label('Método: lava caliente (B12 > B8) y lava fría (caída de NIR), primera detección ' +
  'fecha a fecha, al menos ' + MIN_DETECCIONES + ' detecciones por píxel y limpieza (moda 3x3, grupos ≥ 1 ha).',
  {fontSize: '12px', color: '555555'}));

var etiquetaArea = ui.Label('Calculando superficie...', {fontSize: '16px', color: 'a50026'});
panel.add(etiquetaArea);

afectado.multiply(HA).rename('ha').reduceRegion({
  reducer: ee.Reducer.sum(), geometry: aoi, scale: ESCALA, maxPixels: 1e10, tileScale: 4
}).get('ha').evaluate(function (v, error) {
  etiquetaArea.setValue(error ? 'Error: ' + error
    : 'Superficie cubierta por lava: ' + Math.round(v).toLocaleString('es-ES') + ' ha');
});

// Hectáreas por mes de llegada para el gráfico del panel
var grupos = ee.List(HA.addBands(mesLlegada.selfMask()).reduceRegion({
  reducer: ee.Reducer.sum().group({groupField: 1, groupName: 'clase'}),
  geometry: aoi, scale: ESCALA, maxPixels: 1e10, tileScale: 4
}).get('groups'));
var haMes = ee.FeatureCollection(grupos.map(function (g) {
  g = ee.Dictionary(g);
  return ee.Feature(null, {
    clase: ee.List(NOMBRES_MES).get(ee.Number(g.get('clase'))),
    ha: ee.Number(g.get('sum')).round()
  });
}));
panel.add(ui.Chart.feature.byFeature({features: haMes, xProperty: 'clase', yProperties: ['ha']})
  .setChartType('ColumnChart')
  .setOptions({title: 'Hectáreas nuevas de lava por mes', legend: {position: 'none'}, colors: ['f46d43'], vAxis: {minValue: 0}}));
panel.add(ui.Label('APAIT · Grado en Ingeniería Informática · Grupo M', {fontSize: '11px', color: '888888'}));
ui.root.insert(0, panel);

// ===== 6. EXPORTACIONES =====================================================
// Sistema de referencia que pide el enunciado para La Palma: WGS84 / UTM 28N
var CRS = 'EPSG:32628';

// 6a. Ráster del día de primera detección (GeoTIFF)
Export.image.toDrive({
  image: llegadaFiable.toInt16(), description: 'dia_llegada_lapalma', folder: 'APAIT',
  region: aoi, scale: ESCALA, crs: CRS, maxPixels: 1e10
});

// 6b. Ráster del mes de llegada (GeoTIFF, 1 byte por píxel)
Export.image.toDrive({
  image: mesLlegada, description: 'mes_llegada_lapalma', folder: 'APAIT',
  region: aoi, scale: ESCALA, crs: CRS, maxPixels: 1e10
});

// 6c. Perímetro (Shapefile)
Export.table.toDrive({
  collection: perimetro, description: 'perimetro_lava_lapalma', folder: 'APAIT', fileFormat: 'SHP'
});

// 6d. Tabla de hectáreas por mes (CSV)
Export.table.toDrive({
  collection: haMes, description: 'ha_mes_lapalma', folder: 'APAIT',
  fileFormat: 'CSV', selectors: ['clase', 'ha']
});

// 6e. Composite después en color SWIR, como imagen RGB de 8 bits para figuras
Export.image.toDrive({
  image: post.visualize({bands: ['B12', 'B8', 'B4'], min: 0, max: 0.5}),
  description: 'composite_post_rgb_lapalma', folder: 'APAIT',
  region: aoi, scale: ESCALA, crs: CRS, maxPixels: 1e10
});

print('6. Exportaciones preparadas: abrid la pestaña Tasks y pulsad Run en cada una.');
