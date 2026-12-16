#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""W-0.1.4: проверка непрерывности WAL-архива PostgreSQL (исправление
замечания №2 независимого аудита PR #61).

Формат имени WAL-файла (24 шестнадцатеричных символа):
    TTTTTTTT LLLLLLLL SSSSSSSS
      |        |        +-- сегмент (младшие 8 бит номера сегмента)
      |        +----------- log (старшие биты номера сегмента, /256)
      +-------------------- timeline id

Номер сегмента (XlogSegNo) при стандартном размере сегмента 16 MiB:
    segno = log * 256 + segment;   LSN = segno * 2**24 + offset внутри сегмента
(перенос SSSSSSSS FF -> 00 одновременно увеличивает LLLLLLLL на 1 — это +1
номера сегмента, а не скачок; аналогично перенос LLLLLLLL FF -> 00 при
соответствующем увеличении числа.

ПРАВИЛА ПРОВЕРКИ (не менее строгие, чем прежние, но корректные):
  * непрерывность проверяется ВНУТРИ каждого timeline отдельно; сравнение
    номеров сегментов разных timeline как одной линейной последовательности
    ЗАПРЕЩЕНО (это ложные разрывы/ложная непрерывность при переключениях);
  * архив обязан покрывать все сегменты от START WAL до последнего
    заархивированного сегмента timeline старта; ПЕРВЫЙ ОБЯЗАТЕЛЬНЫЙ СЕГМЕНТ
    проверяемого диапазона — РОВНО START WAL: его отсутствие — FAIL, даже
    если более поздние сегменты присутствуют (ложный PASS исключён); если
    первый найденный сегмент позже START WAL — FAIL;
  * сегменты timeline T >= 2 допустимы только при наличии T.history в архиве;
    родительская цепочка .history обязана приводить к timeline 1, формат строк
    обязан соответствовать PostgreSQL (parentTLI switchpoint-LSN [причина]);
    switchpoint обязана находиться в сегменте, с которого начинается дочерний
    timeline (дочерний timeline продолжает писать В ТОМ ЖЕ сегменте);
  * каждое имя файла в архиве обязано быть: сегментом (24 hex),
    метаданными base backup (24 hex + '.' + 8 hex + '.backup') или историей
    (8 hex + '.history'); любое другое имя — незаконно (FAIL);
  * любой разрыв, незаконное имя, отсутствующая/некорректная .history или
    невозможность подтвердить последовательность => FAIL (exit 1).
  Сортировка по словарному порядку сама по себе НЕ считается доказательством
  непрерывности — проверяются числовые последовательности номеров сегментов.

Использование:
    wal_continuity.py --start <24hex WAL-имя> --archive <каталог>
    wal_continuity.py --start-lsn <HI/LO> [--start-tli N] --archive <каталог>
Код выхода: 0 — WAL_CONTINUITY: PASS; 1 — WAL_CONTINUITY: FAIL (детали в выводе).
"""

import argparse
import os
import re
import sys

WAL_NAME_RE = re.compile(r"^[0-9A-F]{24}$")
HISTORY_NAME_RE = re.compile(r"^([0-9A-F]{8})\.history$")
BACKUP_META_RE = re.compile(r"^([0-9A-F]{24})\.([0-9A-F]{8})\.backup$")
HISTORY_LINE_RE = re.compile(r"^([0-9]+)\s+([0-9A-Fa-f]+)/([0-9A-Fa-f]+)(\s|$)")
LSN_RE = re.compile(r"^([0-9A-Fa-f]+)/([0-9A-Fa-f]+)$")

SEG_SIZE = 16 * 1024 * 1024  # 16 MiB — стандартный wal_segment_size
LSN_PER_SEG = SEG_SIZE       # LSN на один сегмент = 2**24


class WalError(Exception):
    """Формальная ошибка разбора имени/файла WAL (=> проверка завершается FAIL)."""


def parse_wal_name(name):
    """'TTTTTTTTLLLLLLLLSSSSSSSS' -> (timeline, segno=log*256+segment)."""
    if not WAL_NAME_RE.match(name or ""):
        raise WalError("некорректное имя WAL-файла: '%s' (ожидается 24 hex: TTTTTTTTLLLLLLLLSSSSSSSS)" % name)
    tli = int(name[0:8], 16)
    log = int(name[8:16], 16)
    seg = int(name[16:24], 16)
    if tli < 1:
        raise WalError("некорректное имя WAL-файла '%s': timeline обязан быть >= 1" % name)
    return tli, log * 256 + seg


def parse_lsn(text):
    """'HI/LO' (hex) -> целое значение LSN."""
    m = LSN_RE.match(text or "")
    if not m:
        raise WalError("некорректный LSN: '%s' (ожидается HI/LO)" % text)
    return (int(m.group(1), 16) << 32) | int(m.group(2), 16)


def segno_of_lsn(lsn):
    return lsn // LSN_PER_SEG


def wal_name(tli, segno):
    """Обратное преобразование (для сообщений о разрывах)."""
    return "%08X%08X%08X" % (tli, segno // 256, segno % 256)


def parse_history_text(tli, text):
    """Разобрать содержимое T.history -> [(parent_tli, switch_segno), ...].

    Формат строки PostgreSQL: parentTLI switchpoint [причина],
    switchpoint — LSN 'HI/LO' в шестнадцатеричном виде.
    """
    entries = []
    saw_content = False
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        saw_content = True
        m = HISTORY_LINE_RE.match(line)
        if not m:
            raise WalError(
                "T%08X.history: строка не соответствует формату PostgreSQL "
                "'parentTLI switchpoint [причина]': '%s'" % (tli, line))
        parent = int(m.group(1))
        switch_lsn = (int(m.group(2), 16) << 32) | int(m.group(3), 16)
        if parent < 1 or parent >= tli:
            raise WalError(
                "T%08X.history: родительский timeline %d некорректен (обязан быть "
                ">= 1 и меньше %d)" % (tli, parent, tli))
        entries.append((parent, segno_of_lsn(switch_lsn)))
    if not saw_content or not entries:
        raise WalError("T%08X.history: файл пуст или не содержит валидных строк" % tli)
    return entries


def scan_archive(archive_dir):
    """Классифицировать файлы архива.

    Возвращает (segments, histories, backup_meta, illegal):
      segments   — {tli: set(segno)}
      histories  — {tli: текст файла T.history}
      backup_meta— список имён метаданных base backup
      illegal    — список (имя, причина) файлов, не являющихся ни сегментом,
                   ни .backup, ни .history
    """
    segments, histories, backup_meta, illegal = {}, {}, [], []
    for name in sorted(os.listdir(archive_dir)):
        if WAL_NAME_RE.match(name):
            tli, segno = parse_wal_name(name)
            segments.setdefault(tli, set()).add(segno)
        elif BACKUP_META_RE.match(name):
            parse_wal_name(name.split(".")[0])  # валидность hex-части
            backup_meta.append(name)
        elif HISTORY_NAME_RE.match(name):
            tli = int(HISTORY_NAME_RE.match(name).group(1), 16)
            if tli < 2:
                illegal.append((name, "история timeline 1 не существует"))
                continue
            with open(os.path.join(archive_dir, name), "r", encoding="utf-8",
                      errors="replace") as fh:
                histories[tli] = fh.read()
        else:
            illegal.append((name, "не является WAL-сегментом (24 hex), "
                                  "метаданными *.backup или историей *.history"))
    return segments, histories, backup_meta, illegal


def _gaps(tli, segs, from_segno):
    """Разрывы в [from_segno .. max(segs)] -> [(от, до)].

    Первый обязательный сегмент проверяемого диапазона — ровно from_segno
    (START WAL). Отсутствие стартового сегмента — это разрыв (from_segno ..
    первый найденный более поздний сегмент - 1), даже если более поздние
    сегменты присутствуют: ложный PASS при отсутствии START WAL исключён.
    Сегменты до START WAL вне проверяемого диапазона (дополнительное покрытие
    архива раньше старта допустимо и не считается разрывом).
    """
    if from_segno not in segs:
        later = sorted(s for s in segs if s > from_segno)
        if later:
            return [(from_segno, later[0] - 1)]
        return [(from_segno, from_segno)]
    gaps = []
    expected = from_segno
    for s in sorted(segs):
        if s < from_segno:
            continue
        if s > expected:
            gaps.append((expected, s - 1))
        expected = s + 1
    return gaps


def check_archive(archive_dir, start_tli, start_segno):
    """Проверить архив. Возвращает (ok, [строки отчёта])."""
    lines = []
    errors = []

    if not os.path.isdir(archive_dir):
        return False, ["WAL_CONTINUITY: FAIL",
                       "архив не существует или не является каталогом: %s" % archive_dir]

    segments, histories, backup_meta, illegal = scan_archive(archive_dir)

    lines.append("сегментов всего: %d (timeline: %s); метаданных backup: %d; историй: %s" % (
        sum(len(s) for s in segments.values()),
        ",".join("%d:%d" % (t, len(segments[t])) for t in sorted(segments)) or "нет",
        len(backup_meta),
        ",".join(str(t) for t in sorted(histories)) or "нет"))

    for name, why in illegal:
        errors.append("незаконное имя файла в архиве: '%s' — %s" % (name, why))

    if start_tli not in segments:
        errors.append("в архиве нет сегментов timeline %d старта backup (%s)" % (
            start_tli, wal_name(start_tli, start_segno)))
    elif start_segno not in segments[start_tli]:
        # Отсутствие именно START WAL не маскируется ни более поздними
        # сегментами, ни сегментами до старта — обязательный диагноз.
        segs_t = segments[start_tli]
        later = sorted(s for s in segs_t if s > start_segno)
        if later:
            errors.append(
                "START WAL %s отсутствует в архиве — есть более поздние сегменты "
                "(%s и далее): непрерывность от START WAL не подтверждена" % (
                    wal_name(start_tli, start_segno), wal_name(start_tli, later[0])))
        else:
            errors.append(
                "START WAL %s отсутствует в архиве — есть только сегменты до "
                "старта (%s и ранее): покрытие не достигает START WAL" % (
                    wal_name(start_tli, start_segno), wal_name(start_tli, max(segs_t))))
    else:
        for lo, hi in _gaps(start_tli, segments[start_tli], start_segno):
            errors.append("разрыв в timeline %d: отсутствуют сегменты %s..%s" % (
                start_tli, wal_name(start_tli, lo), wal_name(start_tli, hi)))

    # Непрерывность каждого прочего timeline внутри его собственного диапазона.
    for tli in sorted(segments):
        if tli == start_tli:
            continue
        for lo, hi in _gaps(tli, segments[tli], min(segments[tli])):
            errors.append("разрыв в timeline %d: отсутствуют сегменты %s..%s" % (
                tli, wal_name(tli, lo), wal_name(tli, hi)))

    # Переключения timeline: сегменты T>=2 требуют T.history и корректной цепочки.
    histories_needed = sorted(t for t in segments if t > 1)
    for tli in histories_needed:
        if tli not in histories:
            errors.append("в архиве есть сегменты timeline %d, но %s.history "
                          "отсутствует — переключение timeline не подтверждено" % (
                              tli, "%08X" % tli))
    # Истории, не привязанные ни к каким сегментам, тоже обязаны быть валидны.
    parent_graph = {}
    for tli, text in sorted(histories.items()):
        try:
            entries = parse_history_text(tli, text)
        except WalError as exc:
            errors.append(str(exc))
            continue
        parent_graph[tli] = entries[0][0] if entries else None
        lines.append("история %08X.history: parent=%s switch_segno=%d" % (
            tli, entries[0][0], entries[0][1]))

    def reachable_to_root(tli, seen=None):
        seen = seen or set()
        if tli == 1:
            return True
        if tli in seen:
            return False
        seen.add(tli)
        parent = parent_graph.get(tli)
        if parent is None:
            return False
        return reachable_to_root(parent, seen)

    for tli in histories_needed:
        if tli in histories:
            if not reachable_to_root(tli):
                errors.append("цепочка родительских .history для timeline %d не "
                              "приводит к timeline 1" % tli)
            else:
                parent = parent_graph[tli]
                _, switch_segno = parse_history_text(tli, histories[tli])[0]
                if min(segments.get(tli, set())) != switch_segno:
                    errors.append("timeline %d начинается с сегмента %s, но switchpoint "
                                  "его истории — сегмент %d (дочерний timeline обязан "
                                  "начинаться с сегмента switchpoint)" % (
                                      tli, wal_name(tli, min(segments[tli])), switch_segno))
                if parent not in segments and parent != 1:
                    errors.append("в архиве нет сегментов родительского timeline %d "
                                  "для переключения на %d" % (parent, tli))
                elif parent in segments and max(segments[parent]) < switch_segno - 1:
                    errors.append("родительский timeline %d заканчивается на сегменте %s, "
                                  "что раньше сегмента switchpoint %s" % (
                                      parent, wal_name(parent, max(segments[parent])),
                                      wal_name(parent, switch_segno)))

    if errors:
        lines.insert(0, "WAL_CONTINUITY: FAIL")
        lines.extend("ERROR: " + e for e in errors)
        return False, lines

    start_segs = segments.get(start_tli, set())
    lines.insert(0, "WAL_CONTINUITY: PASS — от START WAL %s до %s (timeline %d) "
                    "разрывов нет; переключения timeline подтверждены историями" % (
                        wal_name(start_tli, start_segno),
                        wal_name(start_tli, max(start_segs)) if start_segs else "n/a",
                        start_tli))
    return True, lines


def main(argv=None):
    ap = argparse.ArgumentParser(description="Проверка непрерывности WAL-архива PostgreSQL")
    ap.add_argument("--archive", required=True, help="каталог WAL-архива")
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--start", help="START WAL как 24-hex имя файла (из backup_label)")
    g.add_argument("--start-lsn", help="START WAL как LSN 'HI/LO' (timeline 1, если не задан --start-tli)")
    ap.add_argument("--start-tli", type=int, default=1, help="timeline старта для --start-lsn (default 1)")
    args = ap.parse_args(argv)

    try:
        if args.start:
            start_tli, start_segno = parse_wal_name(args.start)
        else:
            start_tli, start_segno = args.start_tli, segno_of_lsn(parse_lsn(args.start_lsn))
        if start_tli < 1 or start_segno < 0:
            raise WalError("некорректный START WAL: tli=%d segno=%d" % (start_tli, start_segno))
    except WalError as exc:
        print("WAL_CONTINUITY: FAIL")
        print("ERROR: %s" % exc)
        return 1

    ok, lines = check_archive(args.archive, start_tli, start_segno)
    for line in lines:
        print(line)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
