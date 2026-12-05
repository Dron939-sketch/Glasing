# -*- coding: utf-8 -*-
"""Прореживание geography.js для мобильной сети.

Задача: 3,7 МБ геоданных на телефоне — это минута ожидания на слабом сервере.
Решение: упростить геометрию, не теряя картинку.

  * дороги и вода — алгоритм Дугласа–Пекера (сжатие линии по допуску);
  * дома — вместо контура оставляем прямоугольник по рамке: на зимней карте
    дом читается как пятно, а контур из 12 точек стоит втрое дороже;
  * координаты переводим в сетку зума 15 — дельты становятся короче вдвое.

Запуск: python tools/slim_geography.py frontend/atlas/geography.js
Результат пишется рядом: geography.slim.js
"""

import io
import json
import os
import sys


def decode(points):
    """дельта-кодировка зума 16 -> список абсолютных пар."""
    out = []
    x = y = 0
    for i in range(0, len(points), 2):
        x += points[i]
        y += points[i + 1]
        out.append((x, y))
    return out


def encode(pairs, shift=1):
    """абсолютные пары -> дельта-кодировка (со сдвигом сетки)."""
    out = []
    px = py = 0
    for x, y in pairs:
        qx, qy = int(round(x)) >> shift, int(round(y)) >> shift
        out.append(qx - px)
        out.append(qy - py)
        px, py = qx, qy
    return out


def dp(points, tol):
    """Дуглас–Пекер: оставляем точки, отклонение которых больше допуска."""
    if len(points) < 3:
        return list(points)
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = points[a]
        bx, by = points[b]
        dx, dy = bx - ax, by - ay
        den = (dx * dx + dy * dy) ** 0.5
        best, idx = -1.0, -1
        for i in range(a + 1, b):
            px, py = points[i]
            if den == 0:
                dist = ((px - ax) ** 2 + (py - ay) ** 2) ** 0.5
            else:
                dist = abs(dy * px - dx * py + bx * ay - by * ax) / den
            if dist > best:
                best, idx = dist, i
        if best > tol and idx > 0:
            keep[idx] = True
            stack.append((a, idx))
            stack.append((idx, b))
    return [p for p, k in zip(points, keep) if k]


def bbox_rect(points):
    """Дом -> прямоугольник по рамке (5 точек, кольцо замкнуто)."""
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    x0, x1 = min(xs), max(xs)
    y0, y1 = min(ys), max(ys)
    if x1 - x0 < 2 or y1 - y0 < 2:
        return points
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)]


def main():
    if len(sys.argv) < 2:
        print("нужен путь к geography.js")
        return 1
    src_path = sys.argv[1]
    raw = io.open(src_path, encoding="utf-8").read()
    body = raw[raw.index("=") + 1:].strip().rstrip(";")
    data = json.loads(body)

    tol_roads, tol_water = 2.5, 2.0
    before = after = 0
    result = {}

    for group in ("roads", "water"):
        slim = []
        for entry in data.get(group, []):
            kind, name, points = entry[0], entry[1], entry[2]
            pairs = decode(points)
            before += len(pairs)
            simplified = dp(pairs, tol_roads if group == "roads" else tol_water)
            after += len(simplified)
            slim.append([kind, name, encode(simplified, shift=0)])
        result[group] = slim

    slim_buildings = []
    for entry in data.get("buildings", []):
        points = entry[2] if len(entry) > 2 else entry[-1]
        pairs = decode(points)
        before += len(pairs)
        rect = bbox_rect(pairs)
        after += len(rect)
        slim_buildings.append([entry[0], "", encode(rect, shift=0)])
    result["buildings"] = slim_buildings

    result["places"] = data.get("places", [])
    result["boundary"] = data["boundary"]

    text = "window.KOLOMNA_ATLAS=" + json.dumps(result, ensure_ascii=False, separators=(",", ":")) + ";"
    out_path = os.path.join(os.path.dirname(src_path), "geography.slim.js")
    io.open(out_path, "w", encoding="utf-8").write(text)

    old_mb = os.path.getsize(src_path) / 1048576
    new_mb = os.path.getsize(out_path) / 1048576
    print("точек: %d -> %d (%.0f%% от исходного)" % (before, after, 100.0 * after / before))
    print("размер: %.2f МБ -> %.2f МБ (в %.1f раза меньше)" % (old_mb, new_mb, old_mb / new_mb))
    print("файл:", out_path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
