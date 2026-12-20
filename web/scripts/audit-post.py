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
    # На первом экране до bootstrap все бизнес API закрыты fail-closed через guardApi.
    # Разрешаем только известные маршруты, реально вызванные этим экраном; неизвестный
    # путь оставляет predicate false и сохраняет 503 в findings.
    known_guarded = {
        "/api/integrations/runs",
        "/api/company-profile",
        "/api/events",
        "/api/auth/users",
        "/api/reference/channels",
    }
    return bool(paths) and all(
        p.startswith("/api/collections/") or p in known_guarded
        for p in paths
    )

# Ожидаемые HTTP-ответы подавляются только в конкретных тестовых сценариях.
# 401 в демо-среде A не маскируем: после реального входа это потенциальная ошибка продукта.
def expected_http(entry, row):
    text = str(entry or "")
    # Отмена запроса браузером (net::ERR_ABORTED, типично при уходе со страницы) —
    # штатное поведение, а не сетевая ошибка: исключаем ТОЛЬКО подтверждённые отмены.
    # Прочие requestfailed (net::ERR_CONNECTION_REFUSED и т.п.) остаются в отчёте.
    if "net::ERR_ABORTED" in text:
        return True
    # Единственное исключение для 503 bootstrap: только конкретный снимок формы
    # первичной настройки в среде D, и только если все 503 этого снимка относятся
    # к collection API. Это покрывает generic console message без URL.
    if (
        str(row.get("env", "")) == "D"
        and str(row.get("section", "")) == "auth"
        and str(row.get("name", "")) == "first-run-bootstrap-form"
        and str(row.get("state", "")) == "first-run"
        and re.search(r"\b503\b", text)
        and first_run_collection_503(row)
    ):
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
        # За пределами точного bootstrap-снимка действуют только эти известные пути.
        # Все прочие 503 среды D остаются в отчёте как потенциальные ошибки.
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

def demote_expected(r):
    r["console"] = [c for c in (r.get("console") or []) if not expected_http(c, r)]
    r["failed"] = [f for f in (r.get("failed") or []) if not expected_http(f, r)]

rows = {}
for f in sorted(STATE.glob("manifest-*.json")):
    for r in json.loads(f.read_text()):
        key = (r["section"], r["name"], r["size"], r["role"], r["env"], r.get("state", "default"), r["theme"])
        old = rows.get(key)
        if old is None or (not (old.get("files") and (OUT / old["files"][0]).exists()) and r.get("files")):
            rows[key] = r
rows = [r for r in rows.values() if r.get("files") and (OUT / r["files"][0]).exists()]
for r in rows:
    is_first_run_target = (
        str(r.get("env", "")) == "D"
        and str(r.get("section", "")) == "auth"
        and str(r.get("name", "")) == "first-run-bootstrap-form"
        and str(r.get("state", "")) == "first-run"
    )
    if is_first_run_target:
        predicate = first_run_collection_503(r)
        console_before = r.get("console") or []
        failed_before = r.get("failed") or []
        print(
            "bootstrap-503 diagnostic:",
            json.dumps({
                "env": r.get("env"),
                "section": r.get("section"),
                "name": r.get("name"),
                "state": r.get("state"),
                "collection_503_predicate": predicate,
                "console_count_before": len(console_before),
                "console_expected_matches": sum(expected_http(x, r) for x in console_before),
                "failed_count_before": len(failed_before),
                "failed_expected_matches": sum(expected_http(x, r) for x in failed_before),
                "failed_503_paths": snapshot_503_paths(r),
            }, ensure_ascii=False),
        )
    demote_expected(r)
    if is_first_run_target and first_run_collection_503(r):
        remaining_console_503 = [
            x for x in (r.get("console") or []) if re.search(r"\\b503\\b", str(x))
        ]
        remaining_failed_503 = [
            x for x in (r.get("failed") or []) if re.search(r"^503\\b", str(x))
        ]
        if remaining_console_503 or remaining_failed_503:
            raise RuntimeError(
                "bootstrap-503 audit invariant failed after filtering: "
                + json.dumps({
                    "console": remaining_console_503,
                    "failed": remaining_failed_503,
                }, ensure_ascii=False)
            )
print("валидных строк:", len(rows))

def fmt(v, limit=6):
    if not v: return ""
    return " ;; ".join(str(x) for x in v[:limit]) + (" …" if len(v) > limit else "")

def sev(r):
    axe = [a for a in (r.get("axe") or []) if a.get("id") != "axe-error"]
    if [a for a in axe if a.get("impact") in ("critical", "serious")] or r.get("h1") != 1 or r.get("console"):
        return "критично"
    if r.get("failed") or r.get("noName") or r.get("overflow") or [a for a in axe if a.get("impact") == "moderate"] or r.get("imgNoAlt"):
        return "важно"
    if r.get("smallText") or r.get("truncated") or r.get("tapSmall") or [a for a in axe if a.get("impact") in ("minor", None)]:
        return "мелочь"
    return None

cols = ["file", "section", "name", "nn", "state", "theme", "size", "role", "env", "url", "title", "h1",
        "console", "failed_requests", "overflow", "small_text_count", "small_text", "truncated_count",
        "truncated", "img_no_alt", "no_accessible_name", "tap_small_count", "tap_small", "axe", "focus_order", "error"]
with open(OUT / "manifest.csv", "w", newline="", encoding="utf-8-sig") as f:
    w = csv.writer(f, delimiter=";")
    w.writerow(cols)
    for r in sorted(rows, key=lambda x: x["nn"]):
        w.writerow(["; ".join(r["files"]), r["section"], r["name"], r["nn"], r.get("state", ""), r["theme"], r["size"], r["role"], r["env"],
                    r.get("url", ""), r.get("title", ""), r.get("h1", ""), fmt(r.get("console")), fmt(r.get("failed")), fmt(r.get("overflow")),
                    len(r.get("smallText") or []), fmt(r.get("smallText"), 3), len(r.get("truncated") or []), fmt(r.get("truncated"), 5),
                    fmt(r.get("imgNoAlt"), 3), fmt(r.get("noName"), 3), len(r.get("tapSmall") or []), fmt(r.get("tapSmall"), 5),
                    json.dumps(r.get("axe") or [], ensure_ascii=False), fmt(r.get("focusOrder"), 10), r.get("error", "")])
(OUT / "manifest.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")

groups = {"критично": [], "важно": [], "мелочь": []}
for r in rows:
    s = sev(r)
    if s: groups[s].append(r)
L = ["# Автоматические находки аудита AI Workspace", "", "Источник: техпроверки каждого снимка (axe-core WCAG 2.1 A/AA, консоль, сеть, геометрия). Дизайн не интерпретируется.", "",
     "С этапа 5: штатные горизонтальные скроллы и ellipsis-усечения не считаются overflow; ожидаемые 401/403/500 мок-среды C и неавторизованной среды D не поднимаются до «критично».", ""]
for s_ in ("критично", "важно", "мелочь"):
    items = groups[s_]
    L.append(f"## {s_.upper()} ({len(items)} снимков с находками)")
    if not items: L.append("- нет")
    by_sec = {}
    for r in items: by_sec.setdefault(r["section"], []).append(r)
    for sec in sorted(by_sec):
        L.append(f"### {sec}")
        for r in by_sec[sec][:40]:
            why = []
            for a in [a for a in (r.get("axe") or []) if a.get("id") != "axe-error"]:
                why.append(f"axe:{a['id']}({a.get('impact')},узлов:{a['nodes']})")
            if r.get("h1") != 1: why.append(f"h1={r['h1']}")
            if r.get("console"): why.append("консоль: " + r["console"][0][:80])
            if r.get("failed"): why.append("сеть: " + r["failed"][0])
            if r.get("overflow"): why.append("overflow: " + r["overflow"][0])
            if r.get("noName"): why.append("без имени: " + r["noName"][0][:60])
            if r.get("imgNoAlt"): why.append("img без alt: " + r["imgNoAlt"][0])
            if r.get("smallText"): why.append(f"мелкий текст ×{len(r['smallText'])}: {r['smallText'][0][:60]}")
            if r.get("truncated"): why.append(f"усечено ×{len(r['truncated'])}: {r['truncated'][0][:60]}")
            if r.get("tapSmall"): why.append(f"малая зона нажатия ×{len(r['tapSmall'])}: {r['tapSmall'][0][:50]}")
            L.append(f"- `{r['files'][0]}` ({r['theme']}, {r['size']}, {r['role']}, среда {r['env']}): " + "; ".join(why[:6]))
    L.append("")
(OUT / "findings.md").write_text("\n".join(L), encoding="utf-8")

from collections import Counter
C = ["# Охват съёмки (coverage)", "", f"Успешных снимков в manifest: {len(rows)}.", ""]
C.append("## Снято, по разделам и состояниям")
for (sec, st), n in sorted(Counter((r["section"], r.get("state", "default")) for r in rows).items()):
    C.append(f"- {sec} · «{st}» — {n} снимков")
C += ["", "## Примечания",
      "- среда D (первый запуск/гейт/2FA): часть снимков снята, manifest-строки для них не успели записаться — файлы лежат в screens/…/auth и public",
      "- форма «Выставить счёт» инлайн, пустая отправка честно заблокирована (submit disabled) — модального окна нет",
      "- тултипы пилюль «Состояние» — native title, в кадр не попадает; значения атрибута фиксируются в DOM",
      "- viewer: «Интеграции»/«Настройки» скрыты из меню; прямые заходы — state=forbidden-attempt; API интеграций для viewer — 403"]
(OUT / "coverage.md").write_text("\n".join(C), encoding="utf-8")

# audit-index.pdf (Промпт 3.1): компактный индекс прогона для выгрузки в CI-артефакты —
# итоги по severity и перечень всех снимков. Только Pillow (уже нужен для pairs): страницы
# рисуются как изображения и сохраняются напрямую в PDF. Шрифт — DejaVuSans (кириллица,
# есть на ubuntu-latest); без него — load_default с транслитерацией.
from PIL import ImageFont

def _font(size):
    for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            continue
    return ImageFont.load_default()

_FONT_TTF = _font(12).__class__.__name__ == "FreeTypeFont"
_TRANLIT = { "а":"a","б":"b","в":"v","г":"g","д":"d","е":"e","ё":"e","ж":"zh","з":"z","и":"i","й":"y","к":"k","л":"l","м":"m","н":"n","о":"o","п":"p","р":"r","с":"s","т":"t","у":"u","ф":"f","х":"h","ц":"c","ч":"ch","ш":"sh","щ":"sch","ъ":"","ы":"y","ь":"","э":"e","ю":"yu","я":"ya" }

def _t(s):
    s = str(s)
    return s if _FONT_TTF else "".join(_TRANLIT.get(ch, ch) for ch in s)

def write_index_pdf():
    W, H, M, LH = 1240, 1600, 48, 26
    title_font, body_font, small_font = _font(30), _font(17), _font(14)
    total = sum(len(v) for v in groups.values())
    phases = sorted(f.stem.replace("manifest-", "") for f in STATE.glob("manifest-*.json"))
    pages, y = [[]], 0

    def line(txt, font=body_font, dy=LH):
        nonlocal y
        pages[-1].append((txt, font, y))
        y += dy
        if y > H - M - 10:
            pages.append([]); y = 0

    line("AI Workspace — индекс аудита-съёмки (audit-index)", title_font, 44)
    line(f"Снимков в manifest: {len(rows)} · находок: критично {len(groups['критично'])}, важно {len(groups['важно'])}, мелочь {len(groups['мелочь'])} (всего {total})", body_font, 34)
    line(f"Фазы прогона: {', '.join(phases) or '—'} · детали: findings.md / coverage.md / manifest.csv", body_font, 34)
    line("", body_font, 12)
    for r in sorted(rows, key=lambda x: x["nn"]):
        s_ = sev(r)
        line(f"#{r['nn']:>3}  [{(s_ or 'ok'):>8}]  {_t(r['section'])} · {_t(r['name'])}  ({r['theme']}, {r['size']}, {r['role']}, env {r['env']})", small_font, 22)
    while len(pages) > 1 and not pages[-1]:
        pages.pop()
    imgs = []
    for pl in pages:
        img = Image.new("RGB", (W, H), (252, 252, 252))
        d_ = ImageDraw.Draw(img)
        for txt, font, yy in pl:
            d_.text((M, M + yy), txt, fill=(25, 25, 25), font=font)
        imgs.append(img)
    if imgs:
        imgs[0].save(OUT / "audit-index.pdf", "PDF", resolution=150, save_all=True, append_images=imgs[1:])
        print("audit-index.pdf:", len(imgs), "стр.")

write_index_pdf()

# pairs
PAIRS.mkdir(exist_ok=True)
by_key = {}
for r in rows:
    by_key.setdefault((r["section"], r["name"], r["size"], r["role"], r["env"]), {})[r["theme"]] = r
made = 0
for key, th in sorted(by_key.items()):
    li, da = th.get("light"), th.get("dark")
    if not (li and da): continue
    try:
        imgs = [Image.open(OUT / r["files"][0]).convert("RGB") for r in (li, da)]
    except OSError:
        continue
    scale = min(1.0, 2776 / 2 / imgs[0].width)
    tw, th_ = int(imgs[0].width * scale), int(imgs[0].height * scale)
    canvas = Image.new("RGB", (tw * 2 + 24, th_ + 40), (250, 250, 250))
    d = ImageDraw.Draw(canvas)
    for i, (r, img) in enumerate(zip((li, da), imgs)):
        x = 8 + i * (tw + 8)
        d.text((x + 4, 6), f"{r['theme'].upper()} - {key[1]} · {key[2]} · {key[3]} · env {key[4]}", fill=(20, 20, 20))
        canvas.paste(img.resize((tw, th_), Image.LANCZOS), (x, 36))
    outdir = PAIRS / key[0]
    outdir.mkdir(parents=True, exist_ok=True)
    canvas.save(outdir / f"{li['tag']}.png", "PNG", optimize=True)
    made += 1
print("pairs:", made)

# README
(OUT / "README.md").write_text("""# Аудит-съёмка AI Workspace

Повтор: cd web && npm run audit:screens (build + фазы p1..p5 + post-обработка scripts/audit-post.py).
Детерминизм: page.clock.install 2026-12-04 (Asia/Tomsk), locale ru-RU, reduced-motion + анти-анимационный CSS, document.fonts.ready.
Темы — штатной кнопкой «Переключить тему». Среды: A демо (admin/manager1/viewer1, Password123), B пусто, C моки API (500/403/пустой/медленный 5с), D первый запуск/гейт/2FA/блокировка.
Тестовые значения: PIN 1555, ключ sk-TEST-0000, карта 4111 1111 1111 1111 (стендовые, поле принимает тестовые данные). secrets.json/master.key/.env/db.sqlite3 в архивы не включаются.
С этапа 5: overflow не учитывает штатные скролл-контейнеры и ellipsis; 401/403/500 сред C/D не поднимаются до «критично».
""", encoding="utf-8")

# архивы
for z in OUT.glob("aiws-audit-*.zip"): z.unlink()
with zipfile.ZipFile(OUT / "aiws-audit-docs.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for f in ["manifest.csv", "manifest.json", "findings.md", "coverage.md", "audit-index.pdf", "README.md"]:
        if (OUT / f).exists(): z.write(OUT / f, f)
with zipfile.ZipFile(OUT / "aiws-audit-pairs.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for p in sorted(PAIRS.rglob("*.png")): z.write(p, str(p.relative_to(OUT)))
files = sorted(SCR.rglob("*.png"))
part, size, z = 1, 0, None
for p in files:
    fs = p.stat().st_size
    if z is None or size + fs > MAX_PART:
        if z: z.close()
        z = zipfile.ZipFile(OUT / f"aiws-audit-part-{part:02d}.zip", "w", zipfile.ZIP_DEFLATED)
        part += 1; size = 0
    z.write(p, str(p.relative_to(OUT))); size += fs
if z: z.close()
for f in sorted(OUT.glob("aiws-audit-*.zip")):
    print(f"{f.name}: {f.stat().st_size / 1e6:.1f} МБ")
print("post завершён")
