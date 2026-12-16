#!/usr/bin/env bash
# pitr-safety.sh — fail-closed библиотека безопасной очистки staging-каталогов
# (исправление замечания №3 независимого аудита PR #61).
#
# ГАРАНТИИ (библиотека не делает ничего вне этих правил):
#   * удаление разрешено ТОЛЬКО строго внутри специализированного staging root
#     (pitr_safety_in_staging_root); путь вне root, сам root и его родитель —
#     отказ без каких-либо изменений на диске;
#   * PITR_WORKDIR/стaging root обязаны пройти валидацию ДО любых
#     mkdir/rm/pg_ctl (pitr_safety_validate_workdir): непустое абсолютное
#     значение, канонический путь БЕЗ симлинков, не '/', не $HOME, не
#     системный каталог (/bin,/etc,/usr,/var,/tmp,...), не корень репозитория
#     и не CI-воркспейс, не путь с компонентом 'production';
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
  # чёрный список канонических путей (по одному на строку)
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
/tmp
/usr
/var
BL
  # домашний каталог пользователя
  if [[ -n "${HOME:-}" ]]; then pitr_safety_canonical "$HOME" 2>/dev/null || true; fi
  # CI-воркспейс
  if [[ -n "${GITHUB_WORKSPACE:-}" ]]; then pitr_safety_canonical "$GITHUB_WORKSPACE" 2>/dev/null || true; fi
  # корень репозитория, если pitr-safety.sh лежит внутри git-репозитория
  local gr
  gr=$(git -C "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)" rev-parse --show-toplevel 2>/dev/null) || gr=""
  if [[ -n "$gr" ]]; then pitr_safety_canonical "$gr" 2>/dev/null || true; fi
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
    if [[ "$canon" == "$bl" ]]; then
      pitr_say_err "SAFETY: WORKDIR '$canon' входит в чёрный список системных/домашних/проектных каталогов — отказ"
      return 1
    fi
  done < <(pitr_safety_blacklist)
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
  local target="$1" root="$2" pgctl="$3" logf="$4" tmo="${5:-30}" canon
  if [[ ! -x "$pgctl" ]]; then
    pitr_say_err "SAFETY: pg_ctl недоступен ('$pgctl') — безопасное удаление невозможно, отказ"
    return 1
  fi
  canon=$(pitr_safety_canonical "$target") \
    || { pitr_say_err "SAFETY: не удалось канонизировать путь '$target' — отказ"; return 1; }
  if ! pitr_safety_in_staging_root "$canon" "$root"; then
    pitr_say_err "SAFETY: отказ от удаления '$canon' — путь вне staging root '$root' (разрешено удалять только внутри специализированного staging root)"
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
