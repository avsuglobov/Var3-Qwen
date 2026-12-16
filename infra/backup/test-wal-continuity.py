#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""W-0.1 — юнит- и интеграционные тесты проверщика непрерывности WAL-архива
(wal_continuity.py; корректирующий круг W-0.1 №2 — замечания независимого
аудита PR #61 о покрытии START WAL и многоуровневых Timeline history).

НАБОР A — покрытие START WAL (замечание аудита: _gaps() начинала проверку с
первого найденного сегмента >= from_segno и не требовала наличия именно
стартового сегмента — возможен ложный PASS):
  A1. START WAL присутствует, последующие сегменты непрерывны        — PASS
  A2. START WAL отсутствует, следующий сегмент присутствует          — FAIL
  A3. START WAL присутствует, следующий сегмент отсутствует          — FAIL
  A4. START WAL и несколько последующих сегментов присутствуют       — PASS
  A5. Сегменты до START WAL + непрерывная последовательность от него — PASS
  A6. Только сегменты до START WAL                                   — FAIL
  A7. Сегменты до И после старта есть, сам старт отсутствует         — FAIL
      (регрессия точного дефекта аудита)
  A8. Перенос Segment FF -> 00 (+Log) — числовая непрерывность       — PASS
  A9. Перенос Log FF -> 00 (Log+1, Segment 00)                       — PASS
  A10. Разрыв в середине диапазона                                   — FAIL
  A11. Незаконное имя файла в архиве                                 — FAIL
  A12. Пустой архив (START WAL нет вовсе)                            — FAIL

НАБОР B — многоуровневые Timeline history (замечание аудита: использовалась
entries[0] — ПЕРВАЯ запись .history, т.е. старейший предок, а не
непосредственный родитель; в формате PostgreSQL непосредственный родитель —
ПОСЛЕДНЯЯ запись файла, а файл перечисляет ВСЕХ предков от старейшего к
новейшему):
  B1.  Timeline 1 -> 2                                              — PASS
  B2.  Timeline 1 -> 2 -> 3                                         — PASS
  B3.  Timeline 1 -> 2 -> 3 -> 4                                    — PASS
  B4.  Отсутствует история одного из переходов                      — FAIL
  B5.  Неправильный непосредственный родитель                       — FAIL
  B6.  Циклическая (самоссылка) цепочка                             — FAIL
  B6b. Разорванная цепочка (не начинается с timeline 1)             — FAIL
  B7.  Неверный switchpoint                                         — FAIL
  B8.  Дочерний Timeline начинается не с ожидаемого сегмента        — FAIL
  B9.  Отсутствует необходимый родительский WAL                     — FAIL
  B10. Противоречивые цепочки (префикс истории != история родителя) — FAIL
  B11. Не строго возрастающие предки в цепочке                      — FAIL

НАБОР C — юнит-проверки разбора имён/историй (некорректные имена, tli < 1,
пустая/мусорная история, круговой разбор wal_name <-> parse_wal_name).

НАБОР D — интеграция с РЕАЛЬНЫМ PostgreSQL (выполняется только при заданном
PITR_PG_BIN; в CI запускается на PostgreSQL 16 и PostgreSQL 17 отдельными
jobs): реальный initdb + archive_mode=on + pg_switch_wal -> настоящий архив с
настоящими именами WAL; wal_continuity.py обязан PASS, обязан FAIL при
удалении среднего сегмента и обязан FAIL при удалении START WAL (новое
правило) на именах, сгенерированных самим PostgreSQL.

Зависимости: python3 (stdlib only); для набора D — бинарники PostgreSQL
(PITR_PG_BIN: initdb, pg_ctl, postgres, psql). Любая неудача => exit 1.
"""

import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
WALC = os.path.join(HERE, "wal_continuity.py")
sys.path.insert(0, HERE)
import wal_continuity as wc  # noqa: E402

PG_BIN = os.environ.get("PITR_PG_BIN", "")
WORK = os.environ.get("WAL_TEST_WORKDIR", "/tmp/w01-wal-test")

TOTAL = 0
PASSED = 0


def check(name, cond, detail=""):
    global TOTAL, PASSED
    TOTAL += 1
    if cond:
        PASSED += 1
        print("PASS: %s" % name)
    else:
        print("FAIL: %s%s" % (name, (" — " + detail) if detail else ""))


def W(tli, segno):
    return wc.wal_name(tli, segno)


def lsn_text(segno):
    """Номер сегмента -> LSN 'HI/LO' (LSN = segno * 2**24)."""
    return "%X/%X" % (segno >> 8, (segno & 0xFF) << 24)


def H(*pairs):
    """Текст T.history PostgreSQL: 'parentTLI switchpoint причина'."""
    return "\n".join("%d\t%s\tw01-test" % (p, lsn_text(s)) for p, s in pairs) + "\n"


def run_check(start, segments, hists=()):
    """Построить синтетический архив и проверить. segments: [(tli, lo, hi)]."""
    d = tempfile.mkdtemp(prefix="w01-wal-unit-")
    try:
        for tli, lo, hi in segments:
            for s in range(lo, hi + 1):
                with open(os.path.join(d, W(tli, s)), "w") as fh:
                    fh.write("x")
        for name, text in hists:
            with open(os.path.join(d, name), "w") as fh:
                fh.write(text)
        ok, lines = wc.check_archive(d, *wc.parse_wal_name(start))
        return ok, lines
    finally:
        shutil.rmtree(d, ignore_errors=True)


def run_cli(start, archive_dir):
    """Запуск wal_continuity.py как CLI (как это делает pitr-staging.sh)."""
    p = subprocess.run([sys.executable, WALC, "--start", start, "--archive", archive_dir],
                       capture_output=True, text=True, timeout=120)
    return p.returncode, p.stdout + p.stderr


# ============================ НАБОР A ========================================
def suite_a():
    print("-- набор A: покрытие START WAL --")
    ok, _ = run_check(W(1, 0), [(1, 0, 2)])
    check("A1: START присутствует + непрерывные последующие => PASS", ok)

    ok, lines = run_check(W(1, 0), [(1, 1, 2)])
    check("A2: START отсутствует, следующий присутствует => FAIL",
          (not ok) and any("START WAL" in l for l in lines),
          "; ".join(lines[:2]))

    ok, _ = run_check(W(1, 0), [(1, 0, 0), (1, 2, 2)])
    check("A3: START присутствует, следующий отсутствует => FAIL", not ok)

    ok, _ = run_check(W(1, 0), [(1, 0, 4)])
    check("A4: START и несколько последующих => PASS", ok)

    ok, _ = run_check(W(1, 2), [(1, 0, 3)])
    check("A5: сегменты до старта + непрерывно от старта => PASS", ok)

    ok, lines = run_check(W(1, 2), [(1, 0, 1)])
    check("A6: только сегменты до старта => FAIL",
          (not ok) and any("START WAL" in l for l in lines),
          "; ".join(lines[:2]))

    ok, lines = run_check(W(1, 2), [(1, 0, 1), (1, 3, 4)])
    check("A7: до и после старта есть, сам старт отсутствует => FAIL (дефект аудита)",
          (not ok) and any("START WAL" in l for l in lines),
          "; ".join(lines[:2]))

    ok, _ = run_check(W(1, 255), [(1, 255, 255), (1, 256, 256)])
    check("A8: перенос Segment FF->00 (+Log) — непрерывность => PASS", ok)

    ok, _ = run_check(W(1, 65535), [(1, 65535, 65535), (1, 65536, 65536)])
    check("A9: перенос Log FF->00 (Log+1) — непрерывность => PASS", ok)

    ok, _ = run_check(W(1, 0), [(1, 0, 2), (1, 4, 4)])
    check("A10: разрыв в середине диапазона => FAIL", not ok)

    ok, _ = run_check(W(1, 0), [(1, 0, 1)], [])
    d = tempfile.mkdtemp(prefix="w01-wal-unit-")
    try:
        with open(os.path.join(d, W(1, 0)), "w") as fh:
            fh.write("x")
        with open(os.path.join(d, "README.txt"), "w") as fh:
            fh.write("illegal")
        ok2, lines2 = wc.check_archive(d, *wc.parse_wal_name(W(1, 0)))
    finally:
        shutil.rmtree(d, ignore_errors=True)
    check("A11: незаконное имя файла в архиве => FAIL",
          (not ok2) and any("незаконное имя" in l for l in lines2),
          "; ".join(lines2[:2]))

    ok, lines = run_check(W(1, 0), [])
    check("A12: пустой архив (START WAL нет) => FAIL",
          (not ok) and any("нет сегментов timeline" in l for l in lines),
          "; ".join(lines[:2]))


# ============================ НАБОР B ========================================
def suite_b():
    print("-- набор B: многоуровневые Timeline history --")
    h2, h3, h4 = "00000002.history", "00000003.history", "00000004.history"

    ok, _ = run_check(W(1, 0), [(1, 0, 6), (2, 7, 9)], [(h2, H((1, 7)))])
    check("B1: Timeline 1 -> 2 => PASS", ok)

    ok, lines = run_check(W(1, 0), [(1, 0, 6), (2, 7, 11), (3, 12, 15)],
                          [(h2, H((1, 7))), (h3, H((1, 7), (2, 12)))])
    check("B2: Timeline 1 -> 2 -> 3 => PASS", ok,
          "; ".join(lines[:2]))

    ok, lines = run_check(W(1, 0), [(1, 0, 6), (2, 7, 11), (3, 12, 15), (4, 16, 20)],
                          [(h2, H((1, 7))), (h3, H((1, 7), (2, 12))),
                           (h4, H((1, 7), (2, 12), (3, 16)))])
    check("B3: Timeline 1 -> 2 -> 3 -> 4 => PASS", ok,
          "; ".join(lines[:2]))

    ok, lines = run_check(W(1, 0), [(1, 0, 6), (2, 7, 11), (3, 12, 15)],
                          [(h2, H((1, 7)))])
    check("B4: отсутствует история одного из переходов (3.history) => FAIL",
          (not ok) and any("3.history" in l and "отсутствует" in l for l in lines),
          "; ".join(lines[:2]))

    ok, lines = run_check(W(1, 0), [(1, 0, 6), (2, 7, 11), (3, 12, 15)],
                          [(h2, H((1, 7))), (h3, H((1, 12)))])
    check("B5: неправильный непосредственный родитель (TLI3 якобы от TLI1@12) => FAIL",
          (not ok) and any("switchpoint" in l and "переключение невозможно" in l
                           for l in lines),
          "; ".join(lines[:2]))

    ok, lines = run_check(W(1, 0), [(1, 0, 1), (4, 2, 3)],
                          [(h4, H((4, 2)))])
    check("B6: циклическая цепочка (самоссылка parentTLI >= tli) => FAIL",
          (not ok) and any("некорректен" in l for l in lines),
          "; ".join(lines[:2]))

    ok, lines = run_check(W(1, 0), [(1, 0, 1), (3, 2, 3)],
                          [(h3, H((2, 2)))])
    check("B6b: разорванная цепочка (не начинается с timeline 1) => FAIL",
          (not ok) and any("разорванная цепочка" in l for l in lines),
          "; ".join(lines[:2]))

    ok, lines = run_check(W(1, 0), [(1, 0, 6), (2, 7, 11), (3, 12, 15)],
                          [(h2, H((1, 7))), (h3, H((1, 7), (2, 13)))])
    check("B7: неверный switchpoint => FAIL",
          (not ok) and any("начинается с сегмента" in l for l in lines),
          "; ".join(lines[:2]))

    ok, lines = run_check(W(1, 0), [(1, 0, 6), (2, 7, 11), (3, 13, 15)],
                          [(h2, H((1, 7))), (h3, H((1, 7), (2, 12)))])
    check("B8: дочерний Timeline начинается не с ожидаемого сегмента => FAIL",
          (not ok) and any("начинается с сегмента" in l for l in lines),
          "; ".join(lines[:2]))

    ok, lines = run_check(W(1, 0), [(1, 0, 6), (3, 12, 15)],
                          [(h2, H((1, 7))), (h3, H((1, 7), (2, 12)))])
    check("B9: отсутствует необходимый родительский WAL (TLI2) => FAIL",
          (not ok) and any("нет сегментов родительского timeline 2" in l for l in lines),
          "; ".join(lines[:2]))

    ok, lines = run_check(W(1, 0), [(1, 0, 6), (2, 7, 11), (3, 12, 15)],
                          [(h2, H((1, 5))), (h3, H((1, 7), (2, 12)))])
    check("B10: противоречивые цепочки (префикс != история родителя) => FAIL",
          (not ok) and any("противоречивые" in l for l in lines),
          "; ".join(lines[:2]))

    ok, lines = run_check(W(1, 0), [(1, 0, 6), (2, 7, 11), (3, 12, 15), (4, 16, 20)],
                          [(h2, H((1, 7))), (h3, H((1, 7), (2, 12))),
                           (h4, H((1, 7), (1, 16)))])
    check("B11: не строго возрастающие предки в цепочке => FAIL",
          (not ok) and any("не возрастают строго" in l for l in lines),
          "; ".join(lines[:2]))


# ============================ НАБОР C ========================================
def suite_c():
    print("-- набор C: разбор имён и историй --")
    h2 = "00000002.history"
    bad = ["", "XYZ", "0000000100000000Z0000000", "0000000100000000000000",
           "0000000100000000000000000", "000000000000000000000000",
           "0000000A0000000000000000.backup"]
    okall = True
    for n in bad:
        try:
            wc.parse_wal_name(n)
            okall = False
        except wc.WalError:
            pass
    check("C1: некорректные имена отклоняются WalError", okall)

    ok = True
    for tli, seg in ((1, 0), (1, 255), (1, 256), (2, 65535), (0xFFFFFFFE, 123456789)):
        t, s = wc.parse_wal_name(W(tli, seg))
        if (t, s) != (tli, seg) or W(t, s) != W(tli, seg):
            ok = False
    check("C2: wal_name <-> parse_wal_name обратимы (вкл. переносы)", ok)

    try:
        wc.parse_wal_name("000000000000000000000000")
        ok = False
    except wc.WalError:
        ok = True
    check("C3: timeline 0 отклоняется (обязан быть >= 1)", ok)

    d = tempfile.mkdtemp(prefix="w01-wal-unit-")
    try:
        with open(os.path.join(d, h2), "w") as fh:
            fh.write("# только комментарии\n\n")
        try:
            wc.parse_history_text(2, open(os.path.join(d, h2)).read())
            ok = False
        except wc.WalError:
            ok = True
        check("C4: пустая/комментарийная история отклоняется", ok)

        with open(os.path.join(d, h2), "w") as fh:
            fh.write("мусорная строка\n")
        try:
            wc.parse_history_text(2, open(os.path.join(d, h2)).read())
            ok = False
        except wc.WalError:
            ok = True
        check("C5: строка не по формату PostgreSQL отклоняется", ok)

        entries = wc.parse_history_text(3, H((1, 7), (2, 12)))
        check("C6: разбор многоуровневой истории -> [(1,7),(2,12)]",
              entries == [(1, 7), (2, 12)], repr(entries))
    finally:
        shutil.rmtree(d, ignore_errors=True)


# ============================ НАБОР D ========================================
def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def suite_d():
    global TOTAL, PASSED
    if not PG_BIN:
        print("-- набор D: пропущен ТОЛЬКО потому, что PITR_PG_BIN не задан "
              "(в CI выполняется на PG16 и PG17) --")
        return
    pgsql = os.path.join(PG_BIN, "psql")
    needed = ["initdb", "pg_ctl", "postgres", "psql"]
    missing = [t for t in needed if not os.path.exists(os.path.join(PG_BIN, t))]
    if missing:
        raise SystemExit("PITR_PG_BIN=%s: нет %s" % (PG_BIN, ",".join(missing)))
    print("-- набор D: интеграция с реальным PostgreSQL (%s) --" %
          subprocess.run([os.path.join(PG_BIN, "postgres"), "--version"],
                         capture_output=True, text=True).stdout.strip())

    base = os.path.join(WORK, "pg-int")
    shutil.rmtree(base, ignore_errors=True)
    os.makedirs(base)
    data = os.path.join(base, "data")
    sock = os.path.join(base, "sock")
    archive = os.path.join(base, "archive")
    os.makedirs(sock)
    os.makedirs(archive)
    port = free_port()

    r = subprocess.run([os.path.join(PG_BIN, "initdb"), "-D", data, "-U", "postgres",
                        "--auth=trust", "--no-locale", "--encoding=UTF8"],
                       capture_output=True, text=True, timeout=300)
    if r.returncode != 0:
        raise SystemExit("initdb не удался: %s" % r.stderr[-500:])
    with open(os.path.join(data, "postgresql.conf"), "a") as fh:
        fh.write(
            "listen_addresses = '127.0.0.1'\n"
            "port = %d\n"
            "unix_socket_directories = '%s'\n"
            "archive_mode = on\n"
            "archive_command = 'test ! -f %s/%%f && cp %%p %s/%%f'\n"
            "archive_timeout = 5\n" % (port, sock, archive, archive))
    r = subprocess.run([os.path.join(PG_BIN, "pg_ctl"), "-D", data,
                        "-l", os.path.join(base, "pg.log"), "start"],
                       capture_output=True, text=True, timeout=120)
    if r.returncode != 0:
        raise SystemExit("pg_ctl start не удался: %s%s" % (r.stdout[-300:], r.stderr[-300:]))

    def sql(q):
        return subprocess.run([pgsql, "-h", sock, "-p", str(port), "-U", "postgres",
                               "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-tA", "-c", q],
                              capture_output=True, text=True, timeout=60)

    try:
        deadline = time.time() + 60
        while time.time() < deadline:
            if sql("SELECT 1").returncode == 0:
                break
            time.sleep(0.5)
        else:
            raise SystemExit("инстанс не принял соединения за 60 с")

        r1 = sql("SELECT pg_walfile_name(pg_current_wal_lsn())")
        if r1.returncode != 0:
            raise SystemExit("SQL не выполнен: %s" % r1.stderr)
        start_wal = r1.stdout.strip()
        tli_real = int(sql("SELECT timeline_id FROM pg_control_checkpoint()").stdout.strip())
        check("D1: реальное имя WAL от PostgreSQL разбирается корректно",
              wc.parse_wal_name(start_wal)[0] == tli_real,
              start_wal)
        t, s = wc.parse_wal_name(start_wal)
        check("D2: реальное имя WAL совпадает с обратным преобразованием wal_name",
              W(t, s) == start_wal, "%s != %s" % (W(t, s), start_wal))

        # Три ПОЛНОСТЬЮ заархивированных сегмента: каждый switch завершает
        # сегмент с реальной записью (подряд идущие pg_switch_wal() без данных
        # не завершают сегменты — эмпирическое поведение PostgreSQL).
        if sql("CREATE TABLE w01pad(a int)").returncode != 0:
            raise SystemExit("CREATE TABLE w01pad не удался")
        for _ in range(3):
            if sql("INSERT INTO w01pad VALUES (1)").returncode != 0 \
                    or sql("SELECT pg_switch_wal()").returncode != 0:
                raise SystemExit("INSERT/pg_switch_wal не удался")
        n = 0
        deadline = time.time() + 90
        while time.time() < deadline:
            n = len([f for f in os.listdir(archive)
                     if wc.WAL_NAME_RE.match(f)]) if os.path.isdir(archive) else 0
            if n >= 3:
                break
            time.sleep(0.5)
        check("D3: архив получил >= 3 реальных сегментов", n >= 3,
              "сегментов: %d" % n)
        if n < 3:
            return  # дальнейшие шаги невозможны; suite уже зафиксировал FAIL

        rc, out = run_cli(start_wal, archive)
        check("D4: wal_continuity PASS на реальном архиве PostgreSQL (exit 0)",
              rc == 0 and "WAL_CONTINUITY: PASS" in out,
              (out.strip().splitlines() or ["-"])[-1])

        arc_copy = os.path.join(base, "archive-copy-gap")
        shutil.rmtree(arc_copy, ignore_errors=True)
        shutil.copytree(archive, arc_copy)
        segs = sorted(f for f in os.listdir(arc_copy) if wc.WAL_NAME_RE.match(f))
        middle = segs[1]
        os.remove(os.path.join(arc_copy, middle))
        rc, out = run_cli(start_wal, arc_copy)
        check("D5: удаление среднего сегмента реального архива => FAIL (exit 1)",
              rc != 0 and "WAL_CONTINUITY: FAIL" in out,
              (out.strip().splitlines() or ["-"])[-1])

        arc_copy2 = os.path.join(base, "archive-copy-nostart")
        shutil.rmtree(arc_copy2, ignore_errors=True)
        shutil.copytree(archive, arc_copy2)
        os.remove(os.path.join(arc_copy2, start_wal))
        rc, out = run_cli(start_wal, arc_copy2)
        check("D6: удаление START WAL из реального архива => FAIL (exit 1, новое правило)",
              rc != 0 and "START WAL" in out and "WAL_CONTINUITY: FAIL" in out,
              (out.strip().splitlines() or ["-"])[-1])
    finally:
        subprocess.run([os.path.join(PG_BIN, "pg_ctl"), "-D", data, "stop", "-m", "fast"],
                       capture_output=True, text=True, timeout=60)
        shutil.rmtree(base, ignore_errors=True)


def main():
    print("== Тесты wal_continuity.py (W-0.1 корректирующий круг №2) ==")
    suite_a()
    suite_b()
    suite_c()
    suite_d()
    print("== Итог ==")
    print("WAL-TEST: %d/%d PASS" % (PASSED, TOTAL))
    if PASSED == TOTAL and TOTAL >= 25:
        print("WAL-TEST: PASS — парсер WAL подтверждён (START WAL + timeline-цепочки)")
        return 0
    print("WAL-TEST: FAIL")
    return 1


if __name__ == "__main__":
    sys.exit(main())
