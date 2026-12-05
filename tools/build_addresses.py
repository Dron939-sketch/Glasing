"""Build the local OSM address index from the same buildings export as the winter atlas."""
import json
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "backend"))
from district import inside

rows = set()
for building in json.loads(Path(sys.argv[1]).read_bytes())["elements"]:
    tags = building.get("tags", {})
    street = tags.get("addr:street") or tags.get("addr:place")
    number = tags.get("addr:housenumber")
    if not street or not number or "bounds" not in building:
        continue
    box = building["bounds"]
    lat = round((box["minlat"] + box["maxlat"]) / 2, 5)
    lon = round((box["minlon"] + box["maxlon"]) / 2, 5)
    if inside(lat, lon):
        rows.add((street, number, tags.get("addr:city", ""), lat, lon))
target = root / "frontend/atlas/addresses.json"
target.write_text(json.dumps(sorted(rows), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(len(rows), "addresses")
