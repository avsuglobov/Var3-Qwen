#!/usr/bin/env bash
# Промпт 3.2 (Этап 3, Шаг 2/2): восстановление AI Workspace из архива backup.sh
# на чистом или существующем сервере.
#
# Использование:
#   ./deploy/scripts/restore.sh <архив> --check      # ТОЛЬКО проверка архива:
#                                                    # расшифровка, tar-листинг,
#                                                    # валидность дампа — без изменений
#   ./deploy/scripts/restore.sh <архив>              # восстановление (спросит подтверждение)
#   ./deploy/scripts/restore.sh <архив> --force      # восстановление без вопроса
#
# Что делает при восстановлении:
#   1) расшифровывает архив (если .enc — нужен BACKUP_ENCRYPTION_KEY из .env/окружения);
#   2) восстанавливает БД PostgreSQL: пересоздание aiws + pg_restore из database.dump;
#   3) восстанавливает файлы .data (secrets.json, secrets-ws/, attachments/);
#      текущие файлы сначала сохраняются в $DATA_DIR.pre-restore-<ts>;
#   4) чинит владельца файлов под uid контейнера app и перезапускает приложение.
#
# ПРЕДУСЛОВИЯ / ВАЖНО:
#   - docker-compose.prod.yml запущен (как минимум db; для chown/restart — и app);
#   - POSTGRES_USER/POSTGRES_DB в .env совпадают с теми, что были при бэкапе;
#   - AIWS_MASTER_KEY должен быть ТЕМ ЖЕ, что при создании бэкапа — иначе
#     secrets-файлы восстановятся, но расшифровать их будет нельзя (Проверка:
#     docker compose logs app | grep -i "master");
#   - master.key / AIWS_MASTER_KEY в архив не входят и не восстанавливаются.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$REPO_ROOT/docker-compose.prod.yml}"
COMPOSE="docker compose -f $COMPOSE_FILE"

ENV_FILE="$(dirname "$COMPOSE_FILE")/.env"
if [[ -f "$ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  set -a; . "$ENV_FILE"; set +a
fi
export BACKUP_ENCRYPTION_KEY

DATA_DIR="${AIWS_DATA_DIR:-$REPO_ROOT/volumes/app-data}"
PGUSER="${POSTGRES_USER:-aiws}"
PGDB="${POSTGRES_DB:-aiws}"

log() { printf '[restore %s] %s\n' "$(date '+%F %T')" "$*"; }
fail() { log "ОШИБКА: $*"; exit 1; }

ARCHIVE="${1:-}"
MODE="${2:-}"
[[ -n "$ARCHIVE" ]] || fail "использование: $0 <архив-бэкапа> [--check|--force]"
[[ -f "$ARCHIVE" ]] || fail "архив не найден: $ARCHIVE"
ARCHIVE="$(readlink -f "$ARCHIVE")"

command -v docker >/dev/null 2>&1 || fail "docker не найден в PATH"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/aiws-restore.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

# --- 1. Расшифровка (если зашифрован) -----------------------------------------
PLAIN="$WORK/archive.tar.gz"
if [[ "$ARCHIVE" == *.enc ]]; then
  [[ -n "${BACKUP_ENCRYPTION_KEY:-}" ]] || \
    fail "архив зашифрован, но BACKUP_ENCRYPTION_KEY не задан (задайте в .env или export)"
  log "Расшифровка архива (AES-256-CBC, PBKDF2)..."
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 \
    -in "$ARCHIVE" -out "$PLAIN" -pass env:BACKUP_ENCRYPTION_KEY \
    || fail "расшифровка не удалась — неверный BACKUP_ENCRYPTION_KEY?"
else
  cp "$ARCHIVE" "$PLAIN"
fi
tar -tzf "$PLAIN" >/dev/null || fail "архив повреждён (tar -tzf не прошёл)"

# --- 2. Распаковка и валидация содержимого --------------------------------------
tar -xzf "$PLAIN" -C "$WORK"
for f in MANIFEST.txt database.dump files.tgz; do
  [[ -f "$WORK/$f" ]] || fail "в архиве нет $f — это архив AI Workspace backup.sh?"
done
head -c 5 "$WORK/database.dump" | grep -q "PGDMP" || fail "database.dump не является pg_dump (custom-формат)"

log "Содержимое MANIFEST:"
sed 's/^/    /' "$WORK/MANIFEST.txt"

# --- Режим --check: только проверка --------------------------------------------
if [[ "$MODE" == "--check" ]]; then
  log "Проверка файлов .data в files.tgz:"
  tar -tzf "$WORK/files.tgz" | sed 's/^/    /'
  log "Проверка архива: OK — расшифровка, tar-структура и pg_dump-сигнатура валидны."
  log "БД $(du -h "$WORK/database.dump" | cut -f1), файлы $(du -h "$WORK/files.tgz" | cut -f1)."
  exit 0
fi

# --- 3. Подтверждение -----------------------------------------------------------
if [[ "$MODE" != "--force" ]]; then
  log "ВНИМАНИЕ: текущая БД '$PGDB' будет ПЕРЕЗАПИСАНА, файлы .data заменены."
  log "Архив: $ARCHIVE"
  read -r -p "Продолжить восстановление? Наберите YES: " ANSWER
  [[ "$ANSWER" == "YES" ]] || fail "отменено пользователем"
fi

$COMPOSE ps --status running -q db 2>/dev/null | grep -q . \
  || fail "контейнер db не запущен — сначала: docker compose -f docker-compose.prod.yml up -d"

# --- 4. Файлы .data: сохраняем текущие, разворачиваем из files.tgz ---------------
if [[ -d "$DATA_DIR" ]]; then
  KEEP="$DATA_DIR.pre-restore-$(date +%Y%m%d-%H%M%S)"
  log "Текущие файлы .data сохраняю в: $KEEP"
  cp -a "$DATA_DIR" "$KEEP"
else
  mkdir -p "$DATA_DIR"
  log "Каталог $DATA_DIR создан (чистый сервер)"
fi
tar -xzf "$WORK/files.tgz" -C "$DATA_DIR"
log "Файлы .data восстановлены: secrets.json, secrets-ws/, attachments/ (из MANIFEST)"

# --- 5. БД: пересоздание и pg_restore -------------------------------------------
log "Разрываю подключения к $PGDB и пересоздаю базу..."
$COMPOSE exec -T db psql -U "$PGUSER" -d postgres -v ON_ERROR_STOP=1 <<SQL
SELECT pg_terminate_backend(pid) FROM pg_stat_activity
 WHERE datname = '${PGDB}' AND pid <> pg_backend_pid();
DROP DATABASE IF EXISTS ${PGDB};
CREATE DATABASE ${PGDB};
SQL
# дамп передаём через stdin (файл на хосте, контейнер его не видит);
# custom-формат pg_restore принимает из stdin
cat "$WORK/database.dump" | $COMPOSE exec -T db pg_restore -U "$PGUSER" -d "$PGDB" --no-owner --exit-on-error \
  || fail "pg_restore завершился с ошибкой (проверьте POSTGRES_USER/POSTGRES_DB и совместимость версии)"
log "База данных восстановлена из дампа."

# --- 6. Владелец файлов под uid контейнера app -----------------------------------
APP_UID="$($COMPOSE exec -T app id -u 2>/dev/null || true)"
if [[ -n "$APP_UID" ]]; then
  chown -R "$APP_UID:$APP_UID" "$DATA_DIR" 2>/dev/null \
    || log "ПРЕДУПРЕЖДЕНИЕ: chown -R $APP_UID не удался (нужен root) — проверьте права $DATA_DIR"
  chmod 700 "$DATA_DIR"
else
  log "ПРЕДУПРЕЖДЕНИЕ: контейнер app не запущен — владелец $DATA_DIR не определён."
  log "После запуска app выполните: chown -R \$(docker compose -f $COMPOSE_FILE exec -T app id -u) $DATA_DIR"
fi

# --- 7. Перезапуск приложения ------------------------------------------------------
$COMPOSE ps --status running -q app 2>/dev/null | grep -q . && $COMPOSE restart app \
  && log "Приложение перезапущено." \
  || log "Приложение не запущено — запустите: docker compose -f $COMPOSE_FILE up -d"

# --- 8. Пост-проверка ---------------------------------------------------------------
sleep 5
HEALTH="$($COMPOSE exec -T app node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>r.ok?console.log('ok'):process.exit(1)).catch(()=>process.exit(1))" 2>/dev/null || true)"
if [[ "$HEALTH" == "ok" ]]; then
  log "Готово: /api/health отвечает ok. Проверьте вход администратора и ключи интеграций."
else
  log "ВНИМАНИЕ: /api/health пока не отвечает ok — смотрите docker compose logs app."
  log "Частая причина: не совпал AIWS_MASTER_KEY (secrets-файлы не расшифровываются)."
fi
