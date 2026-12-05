# -*- coding: utf-8 -*-
"""Собирает ориентиры округа из OpenStreetMap: школы, садики, поликлиники,
больницы, пожарные части. Нужны, чтобы житель искал «Школа №16», а не только
улицу или остановку.

Данные © OpenStreetMap contributors, ODbL 1.0.
Запуск: python tools/build_landmarks.py frontend/atlas/landmarks.json
"""

import json
import sys
import urllib.parse
import urllib.request

OVERPASS = "https://overpass-api.de/api/interpreter"

QUERY = """
[out:json][timeout:90];
area["name"="Коломна"]["boundary"="administrative"]->.a;
(
  node(area.a)["amenity"~"^(school|kindergarten|clinic|hospital|police|fire_station|pharmacy)$"];
  way(area.a)["amenity"~"^(school|kindergarten|clinic|hospital|police|fire_station)$"];
  node(area.a)["healthcare"="hospital"];
);
out center tags;
"""

KIND = {
    "school": "Школа",
    "kindergarten": "Детский сад",
    "clinic": "Поликлиника",
    "hospital": "Больница",
    "police": "Полиция",
    "fire_station": "Пожарная часть",
    "pharmacy": "Аптека",
}


def main():
    out_path = sys.argv[1] if len(sys.argv) > 1 else "frontend/atlas/landmarks.json"
    body = urllib.parse.urlencode({"data": QUERY}).encode("utf-8")
    request = urllib.request.Request(
        OVERPASS,
        data=body,
        headers={"User-Agent": "uborka-ryadom/1.0 (map for residents)"},
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        payload = json.loads(response.read().decode("utf-8"))

    items = []
    seen = set()
    for element in payload.get("elements", []):
        tags = element.get("tags") or {}
        name = (tags.get("name") or "").strip()
        amenity = tags.get("amenity") or ("hospital" if tags.get("healthcare") == "hospital" else "")
        if not name or amenity not in KIND:
            continue
        if element["type"] == "node":
            lat, lon = element.get("lat"), element.get("lon")
        else:
            center = element.get("center") or {}
            lat, lon = center.get("lat"), center.get("lon")
        if lat is None or lon is None:
            continue
        key = (name.lower(), KIND[amenity])
        if key in seen:
            continue
        seen.add(key)
        items.append([name, KIND[amenity], round(lat, 6), round(lon, 6)])

    items.sort(key=lambda row: (row[1], row[0]))
    with open(out_path, "w", encoding="utf-8") as handle:
        json.dump(items, handle, ensure_ascii=False, separators=(",", ":"))

    counts = {}
    for row in items:
        counts[row[1]] = counts.get(row[1], 0) + 1
    print("ориентиров: %d" % len(items))
    for kind, count in sorted(counts.items(), key=lambda pair: -pair[1]):
        print("  %-16s %d" % (kind, count))
    return 0


if __name__ == "__main__":
    sys.exit(main())
