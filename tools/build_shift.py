"""Rebuild demo shortest paths: python tools/build_shift.py (requires networkx)."""
import json
import math
from pathlib import Path
import networkx as nx

atlas = Path(__file__).resolve().parents[1] / "frontend" / "atlas"
data = json.loads((atlas / "geography.js").read_text(encoding="utf-8-sig").split("=", 1)[1].strip().rstrip(";"))
scale = 2**24
lat, lon = 55.09, 38.77
cx = (lon + 180) / 360 * scale
cy = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * scale / 2
meters = 40075017 * math.cos(math.radians(lat)) / scale
graphs = [nx.Graph(), nx.Graph()]
streets = {}
# Keep six urban vehicles and assign the last four ploughs to separate settlements.
villages = ("Черкизово", "Пирочи", "Апраксино", "Шеметово")
rural = {}
for name, kind, la, lo in data["places"]:
    if name in villages:
        center = ((lo+180)/360*scale, (1-math.asinh(math.tan(math.radians(la)))/math.pi)*scale/2)
        rural[name] = (center, nx.Graph(), {})
assert set(rural) == set(villages)
vehicle_roads = {"primary", "secondary", "tertiary", "residential", "unclassified", "living_street"}
for kind, name, points in data["roads"]:
    x, y = points[:2]
    for dx, dy in zip(points[2::2], points[3::2]):
        a, b = (x, y), (x + dx, y + dy)
        x, y = b
        if a != b and kind in vehicle_roads:
            for center, graph, names in rural.values():
                if max(math.dist(a,center), math.dist(b,center))*meters <= 1400:
                    graph.add_edge(a,b,weight=math.dist(a,b)*meters)
                    if name:
                        names[a] = names[b] = name
        if math.dist(b, (cx, cy)) * meters > 5200 or a == b:
            continue
        if name and kind not in ("path","track"):
            streets[b] = name
        if kind in ("primary","secondary","tertiary","residential","unclassified","living_street"):
            g = graphs[0]
        elif kind in ("footway","pedestrian","path","steps"):
            g = graphs[1]
        else:
            continue
        g.add_edge(a,b,weight=math.dist(a,b)*meters)

def latlon(p):
    return [round(math.degrees(math.atan(math.sinh(math.pi*(1-2*p[1]/scale)))),6),
            round(p[0]/scale*360-180,6)]

def address(p):
    q=min(streets,key=lambda v:math.dist(p,v))
    return streets[q] if p==q else "ориентир — "+streets[q]

shift=[]
for group,(graph,count) in enumerate(zip(graphs,(10,))):
    usable = set().union(*(c for c in nx.connected_components(graph) if len(c)>=30))
    for i in range(count-len(villages)):
        angle = 2*math.pi*(i+.3)/count
        target=(cx+1500*math.cos(angle), cy+1200*math.sin(angle))
        start=min(usable,key=lambda p:math.dist(p,target))
        limit=750 if group else 2200
        distances=nx.single_source_dijkstra_path_length(graph,start,cutoff=limit,weight="weight")
        end=max(distances,key=distances.get)
        path=nx.shortest_path(graph,start,end,weight="weight")
        assert len(path)>1 and distances[end]>50
        shift.append(dict(walk=bool(group),number=i+1,start=address(start),end=address(end),
                          points=[latlon(p) for p in path]))
for number, village in enumerate(villages, 7):
    center, graph, names = rural[village]
    network = graph.subgraph(max(nx.connected_components(graph), key=len))
    start = min(network, key=lambda p:math.dist(p, center))
    distances = nx.single_source_dijkstra_path_length(network, start, cutoff=2400, weight="weight")
    candidates = [p for p,d in distances.items() if d>=600 and p in names and names[p]!=names.get(start)]
    end = max(candidates or distances, key=distances.get)
    path = nx.shortest_path(network, start, end, weight="weight")
    assert distances[end] >= 600 and math.dist(start,center)*meters < 350, village
    shift.append(dict(walk=False, number=number, locality=village,
                      start=village+" · "+names.get(start,"центр населённого пункта"),
                      end=village+" · "+names.get(end,"конец участка уборки"),
                      points=[latlon(p) for p in path]))
# Two mapped stops per crew. Snap platforms to the connected street network.
stops=json.loads((atlas/"winter-detail.js").read_text(encoding="utf8").split("=",1)[1].strip().rstrip(";"))["stops"]
roads=graphs[0].subgraph(max(nx.connected_components(graphs[0]),key=len))
pairs=[("Уманская улица","Красная заря"),("Гостиница Советская","Музей боевой славы"),
       ("Парк мира","Магазин «Спорттовары»"),("Школа № 24","Профилакторий"),
       ("Автостанция «Старая Коломна»","Площадь Двух Революций")]
def platform(name):
    for n,la,lo in stops:
        if n==name:
            point=((lo+180)/360*scale,(1-math.asinh(math.tan(math.radians(la)))/math.pi)*scale/2)
            return min(roads,key=lambda p:math.dist(p,point)),[la,lo]
    raise ValueError(name)
for i,(first,last) in enumerate(pairs,1):
    a,pa=platform(first);b,pb=platform(last)
    path=nx.shortest_path(roads,a,b,weight="weight")
    assert len(path)>1
    shift.append(dict(walk=True,number=i,start=first,end=last,platforms=[pa,pb],points=[latlon(p) for p in path]))
(atlas/"shift-routes.js").write_text("const shiftRoutes="+json.dumps(shift,ensure_ascii=False,separators=(",",":"))+";\n",encoding="utf8")
print([(r["number"],r["start"],r["end"]) for r in shift])
