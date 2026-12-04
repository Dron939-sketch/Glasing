"""Build the offline OSM atlas from Overpass JSON and Nominatim relation lookup."""
import json
import math
import sys
from pathlib import Path

source = Path(sys.argv[1])
output = Path(__file__).resolve().parents[1] / 'frontend/atlas/geography.js'
output.parent.mkdir(exist_ok=True)
def read(name):
    return json.loads((source / (name + '.json')).read_bytes())

def xy(lon, lat):
    rad = math.radians(lat)
    return [round((lon + 180) / 360 * 2**24), round((1 - math.asinh(math.tan(rad)) / math.pi) * 2**23)]

def line(points):
    result = []
    prev = None
    for p in points:
        pt = xy(p['lon'], p['lat'])
        if pt != prev:
            result.extend(pt if prev is None else [pt[0]-prev[0], pt[1]-prev[1]])
            prev = pt
    return result

atlas = {}
for name, filename, tag in [('roads','alt','highway'),('water','hydro','waterway'),('buildings','buildings','building')]:
    records=[]
    for feature in read(filename)['elements']:
        if feature['type']!='way': continue
        props=feature['tags']
        coords=line(feature['geometry'])
        if len(coords)>=4:
            records.append([props[tag] if name!='buildings' else '',props.get('name','') if name!='buildings' else '',coords])
    atlas[name]=records
settlements={'city','town','village','hamlet','isolated_dwelling'}
atlas['places']=[[e['tags']['name'],e['tags']['place'],e['lat'],e['lon']] for e in read('places')['elements'] if e['type']=='node' and e['tags'].get('place') in settlements]
atlas['boundary']=read('boundary')[0]['geojson']
output.write_text('window.KOLOMNA_ATLAS='+json.dumps(atlas,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf8')
print({k:len(v) for k,v in atlas.items() if isinstance(v,list)},output.stat().st_size)
