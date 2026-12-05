"""Build the routing extract from an Overpass ways export with nodes and geometry."""
import gzip
import json
import sys
from pathlib import Path

def build(source, target):
    nodes, ways = {}, []
    classes = {"motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "living_street"}
    for w in json.loads(Path(source).read_bytes())["elements"]:
        t = w.get("tags", {})
        road = t.get("highway", "").removesuffix("_link")
        if road not in classes or any(t.get(k) in {"no", "private", "destination", "delivery"} for k in ("access", "vehicle", "motor_vehicle","hgv")):
            continue
        if any(k in t for k in ("maxweight","maxheight","maxwidth","maxlength","maxaxleload","access:conditional","motor_vehicle:conditional","hgv:conditional")):
            continue
        points = w.get("geometry", [])
        ids = w.get("nodes", [])
        if len(ids)<2 or len(ids)!=len(points) or not all(points):
            continue
        for node, pt in zip(ids, points):
            nodes[node] = (round(pt["lat"],6), round(pt["lon"],6))
        direction=t.get("oneway","yes" if t.get("junction")=="roundabout" or road=="motorway" else "no")
        if direction=="-1":
            ids=list(reversed(ids));direction="yes"
        if direction not in ("yes","1","true","no","0","false"):
            continue
        name=t.get("name","")
        movable=t.get("bridge") in ("movable","floating","pontoon") or "наплавн" in name.lower()
        ways.append([name,road,direction in ("yes","1","true"),movable,ids])
    with gzip.open(target,"wt",encoding="utf8") as f:
        json.dump([nodes,ways],f,separators=(",",":"),ensure_ascii=False)
if __name__=="__main__":
    build(sys.argv[1],sys.argv[2])
