# -*- coding: utf-8 -*-
"""Сжимает тяжёлые статические файлы заранее, при сборке образа.

Зачем: geography.js весит 3,7 МБ, а сжатие «на лету» на слабом CPU занимает
десятки секунд на каждый запрос. Здесь файл сжимается один раз при сборке,
а backend отдаёт готовый .gz с заголовком Content-Encoding: gzip.

Запуск при сборке: python tools/precompress.py frontend
"""

import gzip
import os
import sys

MIN_BYTES = 4 * 1024  # мельче 4 КБ сжимать невыгодно
SKIP_SUFFIX = (".gz", ".webp", ".png", ".jpg", ".mp3")


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else "frontend"
    saved = 0
    count = 0
    for base, _, files in os.walk(root):
        for name in files:
            if name.endswith(SKIP_SUFFIX) or not name.endswith((".js", ".css", ".json", ".html")):
                continue
            path = os.path.join(base, name)
            size = os.path.getsize(path)
            if size < MIN_BYTES:
                continue
            with open(path, "rb") as fh:
                data = fh.read()
            packed = gzip.compress(data, 9)
            if len(packed) >= size:
                continue
            with open(path + ".gz", "wb") as fh:
                fh.write(packed)
            saved += size - len(packed)
            count += 1
    print("сжато файлов: %d, сэкономлено %.1f МБ" % (count, saved / 1048576))
    return 0


if __name__ == "__main__":
    sys.exit(main())
