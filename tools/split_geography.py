# -*- coding: utf-8 -*-
"""Делит geography.js на каркас и дома.

Дома — это 2,3 МБ из 3,7 и рисуются только с 15-го зума. Держать их в
первом запросе незачем: город виден и без них, а на слабом канале каждая
сотня килобайт — это секунды.

  geography.js            — граница, реки, дороги, населённые пункты
  geography-buildings.js  — только дома, грузятся при приближении

Геометрия не упрощается ни на точку: качество то же.

Запуск: python tools/split_geography.py frontend/atlas/geography.js
"""

import io
import json
import os
import sys


def main():
    if len(sys.argv) < 2:
        print("нужен путь к geography.js")
        return 1
    src = sys.argv[1]
    base_dir = os.path.dirname(src)
    raw = io.open(src, encoding="utf-8").read()
    body = raw[raw.index("=") + 1:].strip().rstrip(";")
    data = json.loads(body)

    buildings = data.pop("buildings", [])

    core = "window.KOLOMNA_ATLAS=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";"
    io.open(src, "w", encoding="utf-8").write(core)

    only = "window.KOLOMNA_BUILDINGS=" + json.dumps(buildings, ensure_ascii=False, separators=(",", ":")) + ";"
    out = os.path.join(base_dir, "geography-buildings.js")
    io.open(out, "w", encoding="utf-8").write(only)

    print("каркас:         %.2f МБ (дорог %d, рек %d)"
          % (os.path.getsize(src) / 1048576, len(data.get("roads", [])), len(data.get("water", []))))
    print("дома отдельно:  %.2f МБ (%d штук)" % (os.path.getsize(out) / 1048576, len(buildings)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
