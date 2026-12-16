#!/usr/bin/env bash
# pitr-safety.sh — fail-closed библиотека безопасной очистки staging-каталогов
# (исправление замечания №3 независимого аудита PR #61; усиление корректирующего
# круга W-0.1 №2 — вложенные пути чёрного списка и шлюз разрешённых staging-баз).
#
# ГАРАНТИИ (библиотека не делает ничего вне этих правил):
#   * удаление разрешено ТОЛЬКО строго внутри специализированного staging root
#     (pitr_safety_in_staging_root); путь вне root, сам root и его родитель —
#     отказ без каких-либо изменений на диске;
#   * PITR_WORKDIR/стaging root обязаны пройти валидацию ДО любых
#     mkdir/rm/pg_ctl (pitr_safety_validate_workdir): непустое абсолютное
#     значение, канонический путь БЕЗ симлинков, не '/', не $HOME, не
#     системный каталог (/bin,/etc,/usr,/var,...) И НЕ ЛЮБОЙ ИХ ВЛОЖЕННЫЙ
#     ПУТЬ (например '/etc/some-directory' — отказ: совпадение по префиксу,
#     а не только точное), не корень репозитория и не CI-воркспейс (и все
#     их вложенные пути), не путь с компонентом 'production'; ДОПОЛНИТЕЛЬНО
#     путь обязан лежать СТРОГО ВНУТРИ единственной разрешённой staging-базы
#     /tmp (сам /tmp — отказ); невозможно канонизировать путь — FAIL CLOSED;
#   * при КАЖДОМ удалении (pitr_safety_rm_staging) staging root повторно
#     проходит полную валидацию до любых операций с файловой системой;
#   * остановка кластера PostgreSQL выполняется с проверкой кода возврата
#     pg_ctl (никаких '|| true') и повторной проверкой ФАКТИЧЕСКОЙ остановки
#     (pg_ctl status); pitr_safety_rm_staging отказывается удалять каталог
#     данных, если не удалось ПОДТВЕРДИТЬ остановку (в т.ч. когда stop
#     отчитался успехом, но сервер фактически ещё работает);
#   * cleanup-trap-помощник pitr_safety_cleanup_trap НИКОГДА не удаляет:
#     только останавливает запущенные кластеры с проверкой rc; при неудаче
#     остановки данные остаются на месте (сообщение в stderr и лог);
#   * любой отказ — ненулевой код возврата и явная причина в stderr.
#
# Все функции принимают pg_ctl явным параметром (тестируемо с заглушками).

pitr_say_err() { printf '%s\n' "$*" >&2; }

pitr_safety_canonical() {
  # канонический абсолютный путь; для существующего пути — без симлинков
  local p="$1"
  if [[ -e "$p" || -L "$p" ]]; then
    realpath -e -- "$p" 2>/dev/null || return 1
  else
    realpath -m -- "$p" 2>/dev/null || return 1
  fi
}

pitr_safety_blacklist() {
  # чёрный список ЗАПРЕЩЁННЫХ БАЗ (по одному на строку); запрещены сами базы
  # И ВСЕ ИХ ВЛОЖЕННЫЕ ПУТИ (сравнение по каноническому префиксу).
  # /tmp здесь НЕТ: это единственная разрешённая staging-база, но сам /tmp
  # запрещён отдельно (обязан быть СТРОГО ВНУТРИ базы) — см.
  # pitr_safety_allowed_staging_roots и шлюз в pitr_safety_validate_workdir.
  cat <<'BL'
/
/bin
/boot
/dev
/dev/shm
/etc
/home
/lib
/lib32
/lib64
/libx32
/media
/mnt
/opt
/proc
/root
/run
/sbin
/srv
/sys
/usr
/var
BL
  # домашний каталог пользователя (и все вложенные пути)
  if [[ -n "${HOME:-}" ]]; then pitr_safety_canonical "$HOME" 2>/dev/null || true; fi
  # CI-воркспейс (и все вложенные пути)
  if [[ -n "${GITHUB_WORKSPACE:-}" ]]; then pitr_safety_canonical "$GITHUB_WORKSPACE" 2>/dev/null || true; fi
  # корень репозитория (и все вложенные пути), если pitr-safety.sh внутри git-репозитория
  local gr
  gr=$(git -C "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)" rev-parse --show-toplevel 2>/dev/null) || gr=""
  if [[ -n "$gr" ]]; then pitr_safety_canonical "$gr" 2>/dev/null || true; fi
  return 0
}

pitr_safety_allowed_staging_roots() {
  # Единственная разрешённая база staging-каталогов: /tmp (изолированная
  # временная область CI/локальных прогонов). Сам /tmp разрешённым НЕ является:
  # WORKDIR обязан лежать СТРОГО ВНУТРИ базы. Канонизация обязательна;
  # если канонизировать базу невозможно — она не разрешается (fail-closed).
  local r
  if r=$(pitr_safety_canonical "/tmp" 2>/dev/null) && [[ -n "$r" ]]; then
    printf '%s\n' "$r"
  fi
  return 0
}

pitr_safety_validate_workdir() {
  # $1 — кандидат; на stdout канонический путь; rc!=0 — отказ (причина в stderr)
  local cand="${1:-}"
  if [[ -z "$cand" ]]; then
    pitr_say_err "SAFETY: WORKDIR пустой/не задан — отказ"
    return 1
  fi
  case "$cand" in
    /*) : ;;
    *) pitr_say_err "SAFETY: WORKDIR обязан быть абсолютным путём: '$cand' — отказ"; return 1 ;;
  esac
  local canon
  canon=$(pitr_safety_canonical "$cand") \
    || { pitr_say_err "SAFETY: не удалось вычислить канонический путь '$cand' — отказ"; return 1; }
  local cand_n="${cand%/}"
  [[ -z "$cand_n" ]] && cand_n="/"
  if [[ "$canon" != "$cand_n" ]]; then
    pitr_say_err "SAFETY: WORKDIR '$cand' содержит симлинк/неканонические компоненты (канонический путь: '$canon') — симлинки в WORKDIR запрещены, отказ"
    return 1
  fi
  if [[ "/$canon/" == *"/production/"* ]]; then
    pitr_say_err "SAFETY: WORKDIR затрагивает production-каталог ('$canon') — отказ"
    return 1
  fi
  local bl
  while IFS= read -r bl; do
    [[ -z "$bl" ]] && continue
    # Корень '/' запрещён точным совпадением; прочие базы запрещены ВМЕСТЕ
    # СО ВСЕМИ ВЛОЖЕННЫМИ ПУТЯМИ (замечание аудита круга №2: '/etc/some-directory'
    # не проходит проверку только потому, что он не равен '/etc').
    if [[ "$bl" == "/" ]]; then
      if [[ "$canon" == "/" ]]; then
        pitr_say_err "SAFETY: WORKDIR '$canon' — корень файловой системы — отказ"
        return 1
      fi
    elif [[ "$canon" == "$bl" || "$canon" == "$bl"/* ]]; then
      pitr_say_err "SAFETY: WORKDIR '$canon' входит в чёрный список системных/домашних/проектных каталогов или в их вложенные пути (запрещённая база: '$bl') — отказ"
      return 1
    fi
  done < <(pitr_safety_blacklist)
  # Шлюз разрешённых staging-баз: путь обязан лежать СТРОГО ВНУТРИ разрешённой
  # базы (/tmp; сам /tmp запрещён). Если ни одну разрешённую базу не удалось
  # канонизировать — путь не разрешается (FAIL CLOSED).
  local allowed ok_root=1
  while IFS= read -r allowed; do
    [[ -z "$allowed" ]] && continue
    if [[ "$canon" == "$allowed"/* ]]; then
      ok_root=0
      break
    fi
  done < <(pitr_safety_allowed_staging_roots)
  if (( ok_root != 0 )); then
    pitr_say_err "SAFETY: WORKDIR '$canon' не находится строго внутри разрешённой staging-базы (/tmp) — отказ (разрешены только изолированные staging-каталоги внутри /tmp)"
    return 1
  fi
  printf '%s\n' "$canon"
  return 0
}

pitr_safety_in_staging_root() {
  # $1 — цель (каноническая), $2 — staging root (канонический)
  # rc 0 = цель строго внутри root (не сам root)
  local target="$1" root="$2"
  [[ -n "$target" && -n "$root" ]] || return 1
  [[ "$target" == "$root" ]] && return 1
  [[ "$target" == "$root"/* ]] || return 1
  case "$target" in
    *".."*) return 1 ;;
  esac
  return 0
}

pitr_safety_pg_running() {
  # $1 datadir, $2 pg_ctl; rc 0 = pg_ctl сообщает о запущенном сервере
  "$2" -D "$1" status >/dev/null 2>&1
}

pitr_safety_stop_cluster() {
  # $1 datadir, $2 pg_ctl, $3 лог-файл, $4 таймаут pg_ctl -t (default 30)
  # rc 0 ТОЛЬКО если сервер не был запущен или ПОДТВЕРЖДЁННО остановлен.
  local dd="$1" pgctl="$2" logf="$3" tmo="${4:-30}" i
  if ! pitr_safety_pg_running "$dd" "$pgctl"; then
    return 0
  fi
  # stop обязан завершиться успехом; '|| true' запрещён
  "$pgctl" -D "$dd" stop -m fast -w -t "$tmo" >>"$logf" 2>&1 || return 1
  # вторичная проверка фактической остановки (до 20 с)
  for i in $(seq 1 40); do
    pitr_safety_pg_running "$dd" "$pgctl" || return 0
    sleep 0.5
  done
  pitr_say_err "SAFETY: pg_ctl отчитался об остановке '$dd', но сервер фактически ещё работает — удаление запрещено"
  return 1
}

pitr_safety_rm_staging() {
  # $1 цель, $2 staging root (канонический), $3 pg_ctl, $4 лог-файл,
  # $5 таймаут остановки (default 30)
  # Удаляет цель ТОЛЬКО если она строго внутри staging root; каталог данных
  # PostgreSQL (PG_VERSION или postmaster.pid) — только после ПОДТВЕРЖДЁННОЙ
  # остановки. Любой отказ: rc!=0 и ничего не удалено.
  # Глубокая защита (круг №2): staging root повторно проходит ПОЛНУЮ
  # валидацию (pitr_safety_validate_workdir) до любых операций с файловой
  # системой — включая проверку вложенных путей чёрного списка и шлюза
  # разрешённых staging-баз; невозможно канонизировать — FAIL CLOSED.
  local target="$1" root="$2" pgctl="$3" logf="$4" tmo="${5:-30}" canon root_canon
  if [[ ! -x "$pgctl" ]]; then
    pitr_say_err "SAFETY: pg_ctl недоступен ('$pgctl') — безопасное удаление невозможно, отказ"
    return 1
  fi
  root_canon=$(pitr_safety_validate_workdir "$root") \
    || { pitr_say_err "SAFETY: staging root '$root' не прошёл безопасную валидацию — удаление запрещено"; return 1; }
  canon=$(pitr_safety_canonical "$target") \
    || { pitr_say_err "SAFETY: не удалось канонизировать путь '$target' — отказ"; return 1; }
  if ! pitr_safety_in_staging_root "$canon" "$root_canon"; then
    pitr_say_err "SAFETY: отказ от удаления '$canon' — путь вне staging root '$root_canon' (разрешено удалять только внутри специализированного staging root)"
    return 1
  fi
  if [[ -e "$canon" || -L "$canon" ]]; then
    if [[ -d "$canon" && ! -L "$canon" ]] && { [[ -f "$canon/PG_VERSION" ]] || [[ -f "$canon/postmaster.pid" ]]; }; then
      pitr_safety_stop_cluster "$canon" "$pgctl" "$logf" "$tmo" \
        || { pitr_say_err "SAFETY: не удалось ПОДТВЕРДИТЬ остановку PostgreSQL в '$canon' — удаление ЗАПРЕЩЕНО, данные не тронуты"; return 1; }
    fi
    rm -rf -- "$canon" || { pitr_say_err "SAFETY: rm -rf '$canon' завершился с ошибкой"; return 1; }
  fi
  return 0
}

pitr_safety_cleanup_trap() {
  # Помощник cleanup-ловушки: останавливает запущенные кластеры внутри root.
  # НИКОГДА не удаляет данные. Неудача остановки => громкое предупреждение.
  # $1 root, $2 pg_ctl, $3 лог-файл
  local root="$1" pgctl="$2" logf="$3" dd
  for dd in "$root/data-primary" "$root/data-restore-a" "$root/data-restore-b"; do
    [[ -d "$dd" && -f "$dd/PG_VERSION" ]] || continue
    if pitr_safety_pg_running "$dd" "$pgctl"; then
      if "$pgctl" -D "$dd" stop -m immediate -w -t 30 >>"$logf" 2>&1; then
        printf '%s\n' "cleanup: инстанс $dd остановлен (immediate)" >>"$logf"
      else
        printf '%s\n' "cleanup: ВНИМАНИЕ — не удалось остановить $dd; в безопасном режиме данные НЕ удаляются" | tee -a "$logf" >&2
      fi
    fi
  done
  return 0
}
