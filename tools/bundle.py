# -*- coding: utf-8 -*-
"""Собирает фронтенд карты в два файла: all.js и all.css.

Зачем: каждый HTTP-запрос на слабом контейнере стоит 2–8 секунд ожидания
первого байта. Двенадцать мелких файлов — это десятки секунд, даже если
каждый из них весит килобайты. Один запрос вместо двенадцати решает это
без потери качества: код не сжимается и не меняется, только склеивается.

Порядок важен: на нём держится загрузка (geography → карта → слои → смена).

Запуск: python tools/bundle.py frontend/atlas
"""

import io
import os
import sys

ORDER = [
    "geography.js",        # данные OSM
    "winter-detail.js",    # генератор зимней детализации
    "landmark-data.js",
    "winter.js",           # фон и рельеф
    "map.js",              # карта, слои, подписи
    "search.js",           # поиск по улице и подсветка
    "controls.js",         # «Моё место» и легенда
    "community.js",        # обращения и слои интерфейса
    "sites.js",
    "volunteer.js",
    "dispatch.js",         # техника, бригады, волонтёры, камеры
    "owners.js",           # своя техника жителей: заявка, на линии, слой
    "shift-routes.js",     # маршруты смены
    "place-search.js",
    "landmarks.js",
    "shift.js",            # движение машин и режим погоды
]

CSS_ORDER = ["../vendor/leaflet/leaflet.css", "style.css"]


def read(path):
    return io.open(path, encoding="utf-8").read()


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else "frontend/atlas"
    parts = []
    total = 0
    for name in ORDER:
        path = os.path.join(root, name)
        if not os.path.exists(path):
            print("нет файла:", path)
            raise FileNotFoundError(path)
        text = read(path)
        parts.append("/* ==== %s ==== */\n%s" % (name, text))
        total += len(text.encode("utf-8"))
    bundle = "/* Уборка рядом — сборка карты. Порядок частей важен. */\n" + "\n;\n".join(parts)
    out_js = os.path.join(root, "all.js")
    io.open(out_js, "w", encoding="utf-8").write(bundle)

    css_parts = []
    for name in CSS_ORDER:
        path = os.path.join(root, name)
        if not os.path.exists(path):
            raise FileNotFoundError(path)
        if os.path.exists(path):
            text = read(path)
            # leaflet.css ссылается на свои картинки относительно своей папки;
            # после склейки в /atlas/ путь надо поправить.
            text = text.replace("url(images/", "url(../vendor/leaflet/images/")
            css_parts.append("/* ==== %s ==== */\n%s" % (name, text))
    out_css = os.path.join(root, "all.css")
    io.open(out_css, "w", encoding="utf-8").write("\n".join(css_parts))

    print("all.js:  %.2f МБ (частей %d)" % (os.path.getsize(out_js) / 1048576, len(parts)))
    print("all.css: %.0f КБ" % (os.path.getsize(out_css) / 1024))
    return 0


if __name__ == "__main__":
    sys.exit(main())
