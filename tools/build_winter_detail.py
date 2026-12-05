"""Extract public OSM bus stops, park contours and building attributes for the winter atlas."""
import sys,json,math
import xml.etree.ElementTree as ET
from pathlib import Path
folder=Path(sys.argv[1])
atlas=Path(__file__).resolve().parents[1]/"frontend/atlas"
def xy(lon,lat):
    return [round((lon+180)/360*2**24),round((1-math.asinh(math.tan(math.radians(lat)))/math.pi)*2**23)]
stops,trees,parks,houses={},{},{},{}
for f in sorted(folder.glob("block*.osm")):
    root=ET.parse(f)
    nodes={}
    for n in root.findall("node"):
        lat,lon=float(n.get("lat")),float(n.get("lon"))
        pos=xy(lon,lat);nodes[n.get("id")]=pos
        tags={t.get("k"):t.get("v") for t in n.findall("tag")}
        if tags.get("natural")=="tree":trees[n.get("id")]=pos
        if tags.get("highway")=="bus_stop" and tags.get("name"):stops[n.get("id")]=[tags["name"],lat,lon]
    for w in root.findall("way"):
        tags={t.get("k"):t.get("v") for t in w.findall("tag")}
        if tags.get("leisure") not in ("park","garden","pitch") and tags.get("landuse") not in ("forest","grass") and tags.get("natural")!="wood":continue
        points=[nodes.get(n.get("ref")) for n in w.findall("nd")]
        if len(points)>3 and all(points) and points[0]==points[-1]:parks[w.get("id")]=[tags.get("leisure") or tags.get("landuse") or "wood",points]
for b in json.loads((folder/"buildings.json").read_bytes())["elements"]:
    tags=b.get("tags",{});geom=b.get("geometry",[])
    if not geom:continue
    number=tags.get("addr:housenumber","");levels=tags.get("building:levels","")
    if number or levels:
        first=geom[0];x,y=xy(first["lon"],first["lat"]);houses[f"{x},{y}"]=[number,int(levels) if levels.isdigit() else 0]
details=dict(stops=list(stops.values()),trees=list(trees.values()),parks=list(parks.values()),houses=houses)
(atlas/"winter-detail.js").write_text("const winterDetail="+json.dumps(details,ensure_ascii=False,separators=(",",":"))+";\n",encoding="utf8")
print("OSM",len(stops),len(trees),len(parks),len(houses))
