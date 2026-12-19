# -*- coding: utf-8 -*-
"""audit-post.py — пост-обработка аудита: manifest, findings, coverage, pairs, архивы.

Этап 5 (приборка инструмента): объединяет работавший audit-post2.py с исправлениями —
- OUT определяется от расположения скрипта (не хардкодом),
- ожидаемые ответы HTTP 401/403/500 в мок-среде C и в среде D до авторизации
  не поднимаются до «критично» (они отражают штатное поведение тестовых сред).
Запуск: python3 scripts/audit-post.py (последний шаг npm run audit:screens).
"""
import csv, json, re, zipfile
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[2] / "audit-output"
SCR, PAIRS, STATE = OUT / "screens", OUT / "pairs", OUT / "state"
MAX_PART = 20 * 1024 * 1024

def snapshot_503_paths(row):
    """Пути всех 503-ответов, зафиксированных в том же снимке: список row['failed']
    содержит записи «503 /api/...» от обработчика page.on('response') этого снимка."""
    paths = []
    for f in (row.get("failed") or []):
        m = re.match(r"^503 (/api/\S+)", str(f))
        if m:
            paths.append(m.group(1).split("?")[0])
    return paths

def first_run_collection_503(row):
    """503 ожидаем только в контексте первого запуска, все условия одновременно:
    среда D; состояние «first-run» (снимки формы bootstrap, фаза P5 — audit-phases.mjs);
    каждый 503-ответ этого снимка пришёл от collection API до завершения первоначальной
    настройки. Подтверждено кодом: guardApi при отсутствии auth-блока (до bootstrap) и
    AIWS_ALLOW_OPEN_MODE=0 отвечает 503 fail-closed — web/lib/server/auth.ts,
    authNotConfiguredResponse(); /api/collections/[collection] проходит guardApi.
    Generic console-сообщение о 503 связывается с реальными HTTP-ответами того же снимка:
    без соответствующих 503-ответов ничего не подавляется (текст консоли сам по себе —
    не основание). Все прочие 503 остаются в отчёте как потенциальные ошибки."""
    if str(row.get("env", "")) != "D" or str(row.get("state", "")) != "first-run":
        return False
    paths = snapshot_503_paths(row)
    return bool(paths) and all(p.startswith("/api/collections/") for p in paths)

# Ожидаемые HTTP-ответы подавляются только в конкретных тестовых сценариях.
# 401 в демо-среде A не маскируем: после реального входа это потенциальная ошибка продукта.
def expected_http(entry, row):
    text = str(entry or "")
    # Отмена запроса браузером (net::ERR_ABORTED, типично при уходе со страницы) —
    # штатное поведение, а не сетевая ошибка: исключаем ТОЛЬКО подтверждённые отмены.
    # Прочие requestfailed (net::ERR_CONNECTION_REFUSED и т.п.) остаются в отчёте.
    if "net::ERR_ABORTED" in text:
        return True
    match = re.search(r"(?:status of |^)(401|403|404|500|503)\b", text)
    if not match:
        return False
    status = int(match.group(1))
    path_match = re.search(r"(/api/[^\s]+|/no-such-page-000)", text + " " + str(row.get("url", "")))
    path = path_match.group(1) if path_match else ""
    env = str(row.get("env", ""))
    role = str(row.get("role", "admin"))
    if env == "C" and status in (403, 500):
        return True
    if env == "D" and status in (401, 403):
        return True
    if env == "D" and status == 503:
        # 503 первого запуска — только с контекстом снимка (first_run_collection_503:
        # замена прежней записи «/api/collections/onboarding» в статичном наборе).
        # Прочие 503 среды D — прежний узкий набор путей; всё остальное остаётся находкой.
        if first_run_collection_503(row):
            return True
        return path in {
            "/api/integrations/runs",
            "/api/company-profile",
            "/api/events",
            "/api/auth/users",
            "/api/reference/channels",
        }
    if env == "A" and role == "viewer" and status == 403 and (path == "/api/integrations/runs" or not path):
        return True
    if status == 404 and path == "/no-such-page-000":
        return True
    return False
