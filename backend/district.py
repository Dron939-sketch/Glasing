import json
from pathlib import Path

geometry = json.loads(Path(__file__).with_name("district.json").read_text())
polygons = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]


def inside(lat, lon):
    def contains(ring):
        hit = False
        a, b = ring[-1]
        for c, d in ring:
            if (b > lat) != (d > lat) and lon < (c - a) * (lat - b) / (d - b) + a:
                hit = not hit
            a, b = c, d
        return hit
    return any(contains(p[0]) and not any(contains(hole) for hole in p[1:]) for p in polygons)
