# -*- coding: utf-8 -*-
"""audit-post.py — пост-обработка аудита: pairs, manifest, findings, coverage, PDF-оглавление, архивы.
Запуск: python3 scripts/audit-post.py   (после фаз p1..p5, из каталога web/)"""
import csv, json, os, re, shutil, subprocess, sys, zipfile
from pathlib import Path

ROOT = Path("/home/z/my-project/web")
OUT = ROOT.parent / "audit-output"
SCR, PAIRS, STATE = OUT / "screens", OUT / "pairs", OUT / "state"
MAX_PART = 20 * 1024 * 1024

SECTIONS = ["overview", "agents", "dialogs", "crm", "leads", "docs", "calendar", "tasks", "storage",
            "team", "supply", "training", "analytics", "integrations", "settings", "help", "shell", "public", "auth"]

def load_rows():
    rows = {}
    for f in sorted(STATE.glob("manifest-*.json")):
        for r in json.loads(f.read_text()):
            # дедупликация: ключ без NN (NN растёт между прогонами); приоритет — строка с файлами
            key = (r["section"], r["name"], r["size"], r["role"], r["env"], r.get("state", "default"), r["theme"])
            old = rows.get(key)
            if old is None or (not old.get("files") and r.get("files")):
                rows[key] = r
    return sorted(rows.values(), key=lambda r: r["nn"])

def fmt_list(v, limit=6):
    if not v: return ""
    items = [str(x) for x in v][:limit]
    return " ;; ".join(items) + (" …" if len(v) > limit else "")

def severity_of(r):
    """Критично / важно / мелочь / ок — по техпроверкам снимка."""
    axe = r.get("axe") or []
    bad = [a for a in axe if a.get("impact") in ("critical", "serious") and a.get("id") != "axe-error"]
    if r.get("error"): return None
    if bad or r.get("h1") != 1 or len(r.get("console") or []) > 0:
        return "критично"
    mod = [a for a in axe if a.get("impact") in ("moderate",)]
    if r.get("failed") or (r.get("noName") or []) or (r.get("overflow") or []) or mod or (r.get("imgNoAlt") or []):
        return "важно"
    if (r.get("smallText") or []) or (r.get("truncated") or []) or (r.get("tapSmall") or []) or [a for a in axe if a.get("impact") in ("minor", None)]:
        return "мелочь"
    return None

def main():
    from PIL import Image, ImageDraw, ImageFont
    rows = load_rows()
    ok_rows = [r for r in rows if r.get("files")]
    print(f"строк в manifest: {len(rows)}, с файлами: {len(ok_rows)}")

    # ---------- pairs: светлая слева, тёмная справа
    by_key = {}
    for r in ok_rows:
        key = (r["section"], r["name"], r["size"], r["role"], r["env"], r.get("state", "default"))
        by_key.setdefault(key, {})[r["theme"]] = r
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 22)
    pairs_made = 0
    missing = []
    for key, themes in sorted(by_key.items()):
        li, da = themes.get("light"), themes.get("dark")
        if not (li and da and li["files"] and da["files"]):
            continue
        section = key[0]
        outdir = PAIRS / section
        outdir.mkdir(parents=True, exist_ok=True)
        fname = f"{li['tag']}.png"
        imgs = []
        try:
            for r in (li, da):
                f = OUT / r["files"][0]
                if not f.exists():
                    raise FileNotFoundError(f)
                img = Image.open(f).convert("RGB")
            # part-файлы пары не склеиваем — берём первый кадр, в подписи пометка
            imgs.append(img)
        W = 2800
        scale = min(1.0, (W - 24) / 2 / imgs[0].width)
        tw = int(imgs[0].width * scale)
        th = int(imgs[0].height * scale)
        canvas = Image.new("RGB", (tw * 2 + 24, th + 40), (250, 250, 250))
        d = ImageDraw.Draw(canvas)
        for i, (r, img) in enumerate(zip((li, da), imgs)):
            small = img.resize((tw, th), Image.LANCZOS)
            x = 8 + i * (tw + 8)
            d.text((x + 4, 4), f"{r['theme'].upper()} — {key[1]} · {key[2]} · {key[3]} · среда {key[4]}", fill=(20, 20, 20), font=font)
            canvas.paste(small, (x, 36))
        except (FileNotFoundError, OSError) as e:
            missing.append((key, str(e).slice(0, 80) if hasattr(e, "slice") else str(e)[:80]))
            continue
        canvas.save(outdir / fname, "PNG", optimize=True)
        pairs_made += 1
    print(f"pairs собрано: {pairs_made}, пропущено (файл отсутствует): {len(missing)}")
    if missing:
        (OUT / "pairs-missing.txt").write_text("\n".join(f"{k}: {m}" for k, m in missing), encoding="utf-8")

    # ---------- manifest.csv / manifest.json
    cols = ["file", "section", "name", "nn", "state", "theme", "size", "role", "env", "url", "title",
            "h1", "console", "failed_requests", "overflow", "small_text_count", "small_text",
            "truncated_count", "truncated", "img_no_alt", "no_accessible_name", "tap_small_count",
            "tap_small", "axe", "focus_order", "modal", "error"]
    with open(OUT / "manifest.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(cols)
        for r in sorted(ok_rows, key=lambda x: x["nn"]):
            w.writerow([
                "; ".join(r["files"]), r["section"], r["name"], r["nn"], r.get("state", ""), r["theme"],
                r["size"], r["role"], r["env"], r.get("url", ""), r.get("title", ""), r.get("h1", ""),
                fmt_list(r.get("console")), fmt_list(r.get("failed")), fmt_list(r.get("overflow")),
                len(r.get("smallText") or []), fmt_list(r.get("smallText"), 3),
                len(r.get("truncated") or []), fmt_list(r.get("truncated"), 5),
                fmt_list(r.get("imgNoAlt"), 3), fmt_list(r.get("noName"), 3),
                len(r.get("tapSmall") or []), fmt_list(r.get("tapSmall"), 5),
                json.dumps(r.get("axe") or [], ensure_ascii=False), fmt_list(r.get("focusOrder"), 10),
                r.get("modal", False), r.get("error", ""),
            ])
    (OUT / "manifest.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")

    # ---------- findings.md
    groups = {"критично": [], "важно": [], "мелочь": []}
    for r in ok_rows:
        sev = severity_of(r)
        if sev:
            groups[sev].append(r)
    lines = ["# Автоматические находки аудита AI Workspace", "",
             "Источник: техпроверки каждого снимка (axe-core WCAG 2.1 A/AA, консоль, сеть, геометрия).",
             "Дизайн не интерпретируется — оценку делает аудитор по снимкам.", ""]
    for sev in ("критично", "важно", "мелочь"):
        items = groups[sev]
        lines.append(f"## {sev.upper()} ({len(items)} снимков с находками)")
        if not items:
            lines.append("- нет")
        by_sec = {}
        for r in items:
            by_sec.setdefault(r["section"], []).append(r)
        for sec in sorted(by_sec):
            lines.append(f"### {sec}")
            for r in by_sec[sec][:40]:
                reasons = []
                axe = [a for a in (r.get("axe") or []) if a.get("id") != "axe-error"]
                for a in axe:
                    reasons.append(f"axe:{a['id']}({a.get('impact')},узлов:{a['nodes']})")
                if r.get("h1") != 1: reasons.append(f"h1={r['h1']}")
                if r.get("console"): reasons.append(f"консоль: {r['console'][0][:80]}")
                if r.get("failed"): reasons.append(f"сеть: {r['failed'][0]}")
                if r.get("overflow"): reasons.append("overflow: " + r["overflow"][0])
                if r.get("noName"): reasons.append("без имени: " + r["noName"][0][:60])
                if r.get("imgNoAlt"): reasons.append("img без alt: " + r["imgNoAlt"][0])
                if r.get("smallText"): reasons.append(f"мелкий текст ×{len(r['smallText'])}: {r['smallText'][0][:60]}")
                if r.get("truncated"): reasons.append(f"усечено ×{len(r['truncated'])}: {r['truncated'][0][:60]}")
                if r.get("tapSmall"): reasons.append(f"малая зона нажатия ×{len(r['tapSmall'])}: {r['tapSmall'][0][:50]}")
                shot_ref = "; ".join(r["files"][:1])
                lines.append(f"- `{shot_ref}` ({r['theme']}, {r['size']}, {r['role']}, среда {r['env']}): " + "; ".join(reasons[:6]))
        lines.append("")
    (OUT / "findings.md").write_text("\n".join(lines), encoding="utf-8")

    # ---------- coverage.md
    cov = ["# Охват съёмки (coverage)", "",
           f"Всего строк manifest: {len(rows)}; успешных снимков: {len(ok_rows)}; пропусков: {len(rows) - len(ok_rows)}.", ""]
    skipped = [r for r in rows if not r.get("files")]
    if skipped:
        cov.append("## Не снято (причина)")
        for r in skipped:
            cov.append(f"- {r['section']}/{r['name']} ({r['theme']}, {r['size']}, среда {r['env']}): {r.get('error', 'нет файлов')}")
        cov.append("")
    cov.append("## Снято, по разделам")
    from collections import Counter
    cnt = Counter((r["section"], r.get("state", "default")) for r in ok_rows)
    for (sec, st), n in sorted(cnt.items()):
        cov.append(f"- {sec} · состояние «{st}» — {n} снимков")
    cov += ["", "## Роли и доступ (особо по ТЗ)",
            "- viewer: пункты «Интеграции» и «Настройки» скрыты из меню; попытка прямого открытия — см. state=forbidden-attempt",
            "- manager: настройки доступны, админ-действия (пользователи, сброс) скрыты на вкладках",
            "- журналы/секреты интеграций API для viewer возвращают 403 (проверено в R6 блоке D)", ""]
    (OUT / "coverage.md").write_text("\n".join(cov), encoding="utf-8")

    # ---------- audit-index.pdf
    make_index_pdf(ok_rows, pairs_made)

    # ---------- README
    (OUT / "README.md").write_text("""# Аудит-съёмка AI Workspace — как повторить

## Повторная съёмка
```bash
cd web
npm run audit:screens     # build + фазы p1..p5 + post (пары, manifest, findings, coverage, PDF, архивы)
```
Пост-обработка отдельно: `python3 scripts/audit-post.py`.

## Условия съёмки
- production-сборка (`npm run build && npm start`), без dev-индикатора Next.js.
- Детерминизм: page.clock.install (2026-12-04 10:30, Asia/Tomsk), locale ru-RU, prefers-reduced-motion: reduce,
  стиль `*{animation:none!important;transition:none!important;caret-color:transparent!important}`,
  ожидание document.fonts.ready и networkidle перед каждым снимком.
- Темы переключаются штатной кнопкой «Переключить тему» (dropdown «Светлая/Тёмная»), не подменой CSS.
- Сервер тестового стенда запускается с AIWS_DEBUG=1 (нужен для загрузки демо-данных через API; в кадр не попадает)
  и AIWS_REQUIRE_SETUP_CODE=0, кроме среды D — там код установки берётся из консоли сервера (.data/setup-token), как ТЗ.

## Среды
- A «Демо»: чистая установка → администратор (admin/Password123) → «Загрузить демо-данные» → пользователи manager1/viewer1 (Password123).
- B «Пусто»: чистая установка, только администратор.
- C «Ошибки»: поверх A подменяются ответы API (500 / 403 / пустой массив / медленный 5 с) через page.route.
- D «Первый запуск/Вход»: открытый режим с формой и кодом установки, экран «Приложение закрыто»,
  включение 2FA (TOTP), шаг «Код из аутентификатора», повторно использованный код, блокировка после 5 неверных паролей.

## Тестовые значения (только стенд, не настоящие)
- пароли пользователей: Password123; PIN миграции: 1555; API-ключ в диалоге «Ключи»: sk-TEST-0000;
- карта получателя биллинга: 4111 1111 1111 1111, TEST HOLDER (поле принимает тестовые данные).

## Приватность
- В каталог audit-output не попадают secrets.json, master.key, .env и db.sqlite3 (снимки состояния сред хранятся в
  audit-output/state/env и в архивы не включаются). Перед упаковкой выполняется grep-проверка текстовых файлов
  архивов по маркерам секретов.
""", encoding="utf-8")

    # ---------- архивы
    make_zips()
    print("post завершён")

def make_index_pdf(rows, pairs_count):
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.units import cm
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image as RLImage, PageBreak
    pdfmetrics.registerFont(TTFont("NotoSansSC", "/usr/share/fonts/truetype/chinese/NotoSansSC-Regular.ttf"))
    pdfmetrics.registerFont(TTFont("NotoSansSC-B", "/usr/share/fonts/truetype/chinese/NotoSansSC-Bold.ttf"))
    H = ParagraphStyle("h", fontName="NotoSansSC-B", fontSize=15, spaceAfter=8, leading=20)
    N = ParagraphStyle("n", fontName="NotoSansSC", fontSize=9.5, leading=13)
    S = ParagraphStyle("s", fontName="NotoSansSC", fontSize=8, leading=11, textColor="#444444")
    doc = SimpleDocTemplate(str(OUT / "audit-index.pdf"), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.5 * cm, bottomMargin=1.5 * cm, title="AI Workspace — аудит-съёмка: оглавление")
    story = [Paragraph("AI Workspace — аудит-съёмка интерфейса: оглавление", H),
             Paragraph("Полная инвентаризация экранов в двух темах. Основной материал для просмотра — pairs/ (светлая и тёмная рядом). "
                       "Технические проверки каждого снимка — manifest.csv; находки — findings.md; охват — coverage.md.", S), Spacer(1, 10)]
    by_key = {}
    for r in rows:
        by_key.setdefault((r["section"], r["name"], r["size"], r["role"], r["env"], r.get("state", "default")), {})[r["theme"]] = r
    cur = None
    cell_style = TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("BOX", (0, 0), (-1, -1), 0.4, "#BBBBBB"), ("INNERGRID", (0, 0), (-1, -1), 0.4, "#DDDDDD")])
    for key, themes in sorted(by_key.items()):
        sec, name, size, role, env, state = key
        if sec != cur:
            cur = sec
            story += [Spacer(1, 6), Paragraph(f"Раздел: {sec}", H)]
        li, da = themes.get("light"), themes.get("dark")
        if not (li and da):
            continue
        thumb_row = []
        for r in (li, da):
            p = OUT / r["files"][0]
            thumb_row.append(RLImage(str(p), width=4.2 * cm, height=2.62 * cm) if p.exists() else Paragraph("—", N))
        cap = Paragraph(f"<b>{name}</b> · {size} · роль {role} · среда {env} · состояние «{state}»<br/><font size=7 color=#666666>{'; '.join(li['files'])}</font>", N)
        t = Table([thumb_row, [cap, ""]], colWidths=[8.9 * cm, 8.9 * cm], style=cell_style)
        story.append(t)
        if len(story) % 14 == 0:
            story.append(PageBreak())
    doc.build(story)
    print("audit-index.pdf готов")

def secret_scan(dirs):
    """Grep текстовых файлов по маркерам секретов. Возвращает список подозрений."""
    markers = [re.compile(rb"sk-[A-Za-z0-9_-]{16,}"), re.compile(rb"\b\d{4}[ -]\d{4}[ -]\d{4}[ -]\d{4}\b"),
               re.compile(rb"xoxb-"), re.compile(rb"AKIA[0-9A-Z]{16}"), re.compile(rb"bot\d+:"), re.compile(rb"ghp_[A-Za-z0-9]{20,}")]
    hits = []
    for d in dirs:
        for p in Path(d).rglob("*"):
            if p.is_file() and p.suffix in (".md", ".csv", ".json", ".txt"):
                data = p.read_bytes()
                for m in markers:
                    if m.search(data):
                        hits.append(f"{p.name}: {m.pattern[:30]}")
    return hits

def make_zips():
    zips = OUT.glob("aiws-audit-*.zip")
    for z in zips: z.unlink()
    hits = secret_scan([OUT / "screens", OUT / "pairs", OUT])
    if hits:
        print("ВНИМАНИЕ, маркеры секретов в текстах:", hits[:5])
    # docs-архив: manifest, findings, coverage, README, PDF
    with zipfile.ZipFile(OUT / "aiws-audit-docs.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for f in ["manifest.csv", "manifest.json", "findings.md", "coverage.md", "README.md", "audit-index.pdf"]:
            if (OUT / f).exists(): z.write(OUT / f, f)
    # pairs-архив
    with zipfile.ZipFile(OUT / "aiws-audit-pairs.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for p in sorted((OUT / "pairs").rglob("*.png")):
            z.write(p, str(p.relative_to(OUT)))
    # screens по частям ≤20 МБ
    files = sorted((OUT / "screens").rglob("*.png"))
    part, size, z = 1, 0, None
    for p in files:
        fsz = p.stat().st_size
        if z is None or size + fsz > MAX_PART:
            if z: z.close()
            z = zipfile.ZipFile(OUT / f"aiws-audit-part-{part:02d}.zip", "w", zipfile.ZIP_DEFLATED)
            part += 1; size = 0
        z.write(p, str(p.relative_to(OUT)))
        size += fsz
    if z: z.close()
    for f in sorted(OUT.glob("aiws-audit-*.zip")):
        print(f"{f.name}: {f.stat().st_size / 1e6:.1f} МБ")

if __name__ == "__main__":
    main()
