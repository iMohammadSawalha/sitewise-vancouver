"""Apply readable thematic symbols to the saved QGIS project without changing its data."""
import os
from pathlib import Path
from qgis.core import (QgsApplication,QgsProject,QgsSymbol,QgsRendererRange,
    QgsGraduatedSymbolRenderer,QgsCategorizedSymbolRenderer,QgsRendererCategory)
from qgis.PyQt.QtGui import QColor
if 'QGIS_PREFIX_PATH' in os.environ:
    QgsApplication.setPrefixPath(os.environ['QGIS_PREFIX_PATH'],True)
app=QgsApplication([],False)
app.initQgis()
project=QgsProject.instance()
assert project.read(str(Path('gis/Sitewise.qgz').resolve()))
def symbol(color):
    s=QgsSymbol.defaultSymbol(population.geometryType())
    s.setColor(QColor(color))
    s.symbolLayer(0).setStrokeColor(QColor('#ffffff'))
    s.symbolLayer(0).setStrokeWidth(.08)
    return s
population=project.mapLayersByName('population_2021')[0]
population.setRenderer(QgsGraduatedSymbolRenderer('PopPerSqKm2021',[
    QgsRendererRange(0,6000,symbol('#c5e8e4'),'0–6,000 residents/km²'),
    QgsRendererRange(6000,12000,symbol('#42b0c1'),'6,000–12,000 residents/km²'),
    QgsRendererRange(12000,10000000,symbol('#005599'),'Over 12,000 residents/km²')]))
population.setOpacity(.76)
zoning=project.mapLayersByName('zoning')[0]
zoning.setRenderer(QgsCategorizedSymbolRenderer('zoning_district',[
    QgsRendererCategory(code,symbol(color),code or 'Other districts · review required')
    for code,color in [('C-1','#7559d2'),('C-2','#543b9e'),('C-2A','#ab65cc'),('C-2C1','#5746ff'),('','#c3c4cc')]]))
zoning.setOpacity(.7)
assert project.write()
project.clear()
