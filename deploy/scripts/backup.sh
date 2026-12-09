#!/usr/bin/env bash
# Промпт 3.2 (Этап 3, Шаг 2/2): автоматическая резервная копия AI Workspace.
# Запуск по cron на хосте, рядом с docker-compose.prod.yml (рекомендация — 02:30 nightly):
#   30 2 * * *  cd /opt/aiws && ./deploy/scripts/backup.sh >> /var/log/aiws-backup.log 2>&1
#
# Что делает:
#   1) консистентный дамп PostgreSQL из контейнера db (pg_dump -Fc, custom-формат);
#   2) архивирует файлы .data: secrets.json, secrets-ws/ (уже зашифрованы
#      AIWS_MASTER_KEY, Промпт 1.1) и файловые вложения attachments/ (blobs);
#   3) складывает итоговый архив aiws-backup-<timestamp>.tar.gz[.enc] в BACKUP_DIR,
#      удаляет копии старше RETENTION_DAYS (по умолчанию 14);
#   4) опционально отправляет копию в S3-совместимое облако через rclone
#      (Яндекс Object Storage / Selectel S3 / AWS S3), если задан RCLONE_REMOTE.
#
# Переменные окружения (см. .env.production.example; можно положить в .env рядом
# с docker-compose.prod.yml — скрипт прочитает его автоматически):
#   AIWS_BACKUP_DIR           директория бэкапов (default: ./backups)
#   AIWS_BACKUP_RETENTION_DAYS  retention в днях (default: 14)
#   BACKUP_ENCRYPTION_KEY     hex-ключ шифрования архива (openssl rand -hex 32);
#                             без него архив остаётся в открытом виде + WARNING
#   POSTGRES_USER/POSTGRES_DB дефолты aiws/aiws (или берутся из .env)
#   RCLONE_REMOTE + RCLONE_BUCKET  оффсайт-копия (rclone config)
#
# ВАЖНО: архив НЕ содержит AIWS_MASTER_KEY/master.key — без него восстановить
# содержимое secrets-файлов невозможно. Храните ключ отдельно (менеджер секретов).
# Проверка архива без развёртывания: ./deploy/scripts/restore.sh <архив> --check

set -euo pipefail

# --- Пути -------------------------------------------------------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$REPO_ROOT/docker-compose.prod.yml}"
COMPOSE="docker compose -f $COMPOSE_FILE"

# .env рядом с compose-файлом: подхватываем BACKUP_ENCRYPTION_KEY, пароли, rclone
ENV_FILE="$(dirname "$COMPOSE_FILE")/.env"
if [[ -f "$ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  set -a; . "$ENV_FILE"; set +a
fi
# ключ шифрования используется через `openssl -pass env:...` — должен быть экспортирован
export BACKUP_ENCRYPTION_KEY

DATA_DIR="${AIWS_DATA_DIR:-$REPO_ROOT/volumes/app-data}"
BACKUP_DIR="${AIWS_BACKUP_DIR:-$REPO_ROOT/backups}"
RETENTION_DAYS="${AIWS_BACKUP_RETENTION_DAYS:-14}"
PGUSER="${POSTGRES_USER:-aiws}"
PGDB="${POSTGRES_DB:-aiws}"
TS="$(date +%Y%m%d-%H%M%S)"
HOSTNAME_TAG="$(hostname -s 2>/dev/null || echo host)"

# --- Лог --------------------------------------------------------------------
log() { printf '[backup %s] %s\n' "$(date '+%F %T')" "$*"; }
fail() { log "ОШИБКА: $*"; exit 1; }

# --- Предусловия ------------------------------------------------------------
command -v docker >/dev/null 2>&1 || fail "docker не найден в PATH"
$COMPOSE ps -q db >/dev/null 2>&1 || fail "docker compose недоступен: $COMPOSE_FILE"
[[ "$($COMPOSE ps --status running -q db 2>/dev/null | wc -l)" -ge 1 ]] \
  || fail "контейнер db не запущен — сначала: docker compose -f docker-compose.prod.yml up -d"

mkdir -p "$BACKUP_DIR"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/aiws-backup.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

# --- 1. Дамп PostgreSQL (custom-формат, сжатие самого pg_dump) ---------------
log "Дамп PostgreSQL (pg_dump -Fc, db=$PGDB)..."
$COMPOSE exec -T db pg_dump -U "$PGUSER" -Fc "$PGDB" > "$WORK/database.dump"
[[ -s "$WORK/database.dump" ]] || fail "pg_dump вернул пустой файл"
# маркер custom-формата pg_dump: сигнатура "PGDMP"
if ! head -c 5 "$WORK/database.dump" | grep -q "PGDMP"; then
  fail "файл дампа не похож на pg_dump custom-формат"
fi
log "Дамп готов: $(du -h "$WORK/database.dump" | cut -f1)"

# --- 2. Файлы .data: секреты (уже зашифрованы) + файловые вложения ------------
log "Архивация файлов $DATA_DIR (secrets.json, secrets-ws/, attachments/)..."
FILES_LIST="$WORK/files.list"
: > "$FILES_LIST"
for rel in secrets.json secrets-ws attachments blobs; do
  if [[ -e "$DATA_DIR/$rel" ]]; then
    printf '%s\n' "$rel" >> "$FILES_LIST"
  fi
done
# приложения app-data есть — но secrets.json обязан быть, иначе копия бессмысленна
if ! grep -qx "secrets.json" "$FILES_LIST"; then
  fail "$DATA_DIR/secrets.json не найден — не тот каталог данных?"
fi
if ! grep -qx "secrets-ws" "$FILES_LIST"; then
  log "ПРЕДУПРЕЖДЕНИЕ: secrets-ws/ не найден — нет workspace-секретов? (первый запуск?)"
fi
tar -czf "$WORK/files.tgz" -C "$DATA_DIR" --files-from="$FILES_LIST"
chmod 600 "$WORK/files.tgz" "$WORK/database.dump"

# --- 3. Итоговый архив -------------------------------------------------------
FINAL="$WORK/aiws-backup-${HOSTNAME_TAG}-${TS}.tar.gz"
MANIFEST="$WORK/MANIFEST.txt"
{
  echo "created:  $(date -u '+%F %T UTC')"
  echo "host:     $HOSTNAME_TAG"
  echo "pg_db:    $PGDB (user $PGUSER)"
  echo "data_dir: $DATA_DIR"
  echo "files:    $(tr '\n' ' ' < "$FILES_LIST")"
  echo "contents: database.dump (pg_dump -Fc), files.tgz (secrets + attachments)"
} > "$MANIFEST"
tar -czf "$FINAL" -C "$WORK" MANIFEST.txt database.dump files.tgz
chmod 600 "$FINAL"

# --- 4. Шифрование архива -----------------------------------------------------
OUT_PATH=""
if [[ -n "${BACKUP_ENCRYPTION_KEY:-}" ]]; then
  OUT_PATH="$BACKUP_DIR/aiws-backup-${HOSTNAME_TAG}-${TS}.tar.gz.enc"
  openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt \
    -in "$FINAL" -out "$OUT_PATH" -pass env:BACKUP_ENCRYPTION_KEY
  chmod 600 "$OUT_PATH"
  log "Архив зашифрован (AES-256-CBC, PBKDF2): $OUT_PATH ($(du -h "$OUT_PATH" | cut -f1))"
else
  OUT_PATH="$BACKUP_DIR/aiws-backup-${HOSTNAME_TAG}-${TS}.tar.gz"
  cp "$FINAL" "$OUT_PATH"
  chmod 600 "$OUT_PATH"
  log "ПРЕДУПРЕЖДЕНИЕ: BACKUP_ENCRYPTION_KEY не задан — архив сохранён В ОТКРЫТОМ ВИДЕ (chmod 600)."
  log "                 Задайте ключ (openssl rand -hex 32) в .env — он нужен и для restore."
fi

# --- 5. Retention: удаляем копии старше RETENTION_DAYS ------------------------
log "Retention: удаляю копии старше $RETENTION_DAYS дней в $BACKUP_DIR"
DELETED=$(find "$BACKUP_DIR" -maxdepth 1 -type f \
  \( -name 'aiws-backup-*.tar.gz' -o -name 'aiws-backup-*.tar.gz.enc' \) \
  -mtime "+$RETENTION_DAYS" -print -delete | wc -l)
log "Удалено старых копий: $DELETED"

# --- 6. Оффсайт: S3-совместимое хранилище через rclone (опционально) ----------
if [[ -n "${RCLONE_REMOTE:-}" ]]; then
  if command -v rclone >/dev/null 2>&1; then
    DEST="${RCLONE_REMOTE}:${RCLONE_BUCKET:-aiws-backups}"
    log "Оффсайт-копия: rclone $DEST"
    rclone copy "$OUT_PATH" "$DEST" >/dev/null \
      && log "Оффсайт-копия загружена: $DEST/$(basename "$OUT_PATH")" \
      || log "ПРЕДУПРЕЖДЕНИЕ: rclone не смог загрузить копию в $DEST (проверьте конфиг rclone)"
  else
    log "ПРЕДУПРЕЖДЕНИЕ: RCLONE_REMOTE задан, но rclone не установлен — оффсайт пропущен"
  fi
fi

# --- 7. Самопроверка: структура архива (быстрый тест, без развёртывания) -------
# Неудача самопроверки — фатальна: архив нельзя считать надёжным, cron увидит не-нулевой код.
VERIFY_OK="no"
if command -v openssl >/dev/null 2>&1; then
  if [[ "$OUT_PATH" == *.enc ]]; then
    VERIFY_IN="$OUT_PATH"; VERIFY_WORK="$WORK/verify.enc"
    export VERIFY_KEY="$BACKUP_ENCRYPTION_KEY"
    if openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 \
         -in "$VERIFY_IN" -out "$VERIFY_WORK" -pass env:VERIFY_KEY 2>/dev/null \
       && tar -tzf "$VERIFY_WORK" >/dev/null 2>&1; then
      VERIFY_OK="yes (расшифровка + tar -tzf)"
    fi
  else
    if tar -tzf "$OUT_PATH" >/dev/null 2>&1; then
      VERIFY_OK="yes (tar -tzf)"
    fi
  fi
else
  VERIFY_OK="skip (openssl недоступен)"
fi
if [[ "$VERIFY_OK" == no ]]; then
  fail "самопроверка архива не прошла — архив повреждён, проверьте диск и ключ"
fi
log "Самопроверка архива: $VERIFY_OK"

log "Бэкап завершён: $OUT_PATH"
