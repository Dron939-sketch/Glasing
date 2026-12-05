# -*- coding: utf-8 -*-
"""Ограничение частоты запросов.

Публичные ручки принимают фотографии до 4 МБ. Без ограничения один скрипт
заполнит диск за минуты. Здесь простой счётчик в памяти процесса: для одного
экземпляра приложения этого достаточно, а Redis понадобится только при
горизонтальном масштабировании.
"""

import time
from collections import defaultdict, deque


def make_limiter(limit, window_seconds):
    """Возвращает функцию check(key) -> bool: пропустить или отклонить."""
    hits = defaultdict(deque)

    def check(key):
        now = time.time()
        queue = hits[key]
        while queue and now - queue[0] > window_seconds:
            queue.popleft()
        if len(queue) >= limit:
            return False
        queue.append(now)
        return True

    def reset():
        hits.clear()

    check.reset = reset
    return check
