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
        # Опустевшие очереди других адресов выметаем изредка, иначе словарь
        # растёт на каждый новый адрес и не уменьшается никогда.
        if len(hits) > 5000:
            for stale in [k for k, q in hits.items() if not q or now - q[-1] > window_seconds]:
                del hits[stale]
        return True

    def reset():
        hits.clear()

    check.reset = reset
    return check


def client_key(request):
    """Адрес жителя, по которому считаем лимит.

    На Amvera перед приложением стоит прокси: request.client.host у всех
    запросов — его адрес, и лимит «20 записей за 10 минут» делился на весь
    город. Настоящий адрес прокси дописывает в конец X-Forwarded-For. Берём
    самый правый элемент: его вписал наш прокси, а левые житель может
    подставить сам, чтобы обойти лимит.
    """
    forwarded = request.headers.get("x-forwarded-for") or ""
    last = forwarded.split(",")[-1].strip()
    if last:
        return last
    real = (request.headers.get("x-real-ip") or "").strip()
    if real:
        return real
    return request.client.host if request.client else "unknown"
