#!/usr/bin/env bash
# Промпт 3.2 (Этап 3, Шаг 2/2): проверка /api/health с алертом в Telegram.
# Запуск по cron на хосте (каждые 2 минуты):
#   */2 * * * *  AIWS_DIR=/opt/aiws /opt/aiws/deploy/scripts/healthcheck-alert.sh >/dev/null 2>&1
#
# Поведение:
#   - сервис отвечает 200 → если раньше был простой, шлёт «восстановился» и сбрасывает счётчик;
#   - сервис не отвечает N раз подряд (ALERT_THRESHOLD, default 2) → один алерт в Telegram;
#   - повторных алертов во время простоя нет (state-файл), чтобы не спамить.
#
# Переменные окружения (см. .env.production.example; скрипт читает .env рядом
# с docker-compose.prod.yml автоматически):
#   ALERT_TG_BOT_TOKEN   токен бота (@BotFather)      — обязателен для алертов
#   ALERT_TG_CHAT_ID     chat_id администратора       — обязателен для алертов
#   HEALTH_URL           проверяемый URL (default http://127.0.0.1:3000/api/health;
#                        для проверки через nginx укажите https://aiws.example.com/api/health)
#   ALERT_THRESHOLD      сколько неудачных проверок подряд до алерта (default 2)
#   ALERT_STATE_DIR      каталог state-файла (default AIWS_DIR/.alert-state)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

ENV_FILE="$REPO_ROOT/.env"
if [[ -f "$ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  set -a; . "$ENV_FILE"; set +a
fi

HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3000/api/health}"
ALERT_THRESHOLD="${ALERT_THRESHOLD:-2}"
STATE_DIR="${ALERT_STATE_DIR:-$REPO_ROOT/.alert-state}"
STATE_FILE="$STATE_DIR/fail-count"
HOSTNAME_TAG="$(hostname -s 2>/dev/null || echo host)"

log() { printf '[healthcheck %s] %s\n' "$(date '+%F %T')" "$*"; }

send_tg() {
  # $1 — текст сообщения; алерт молча не ломает cron-прогон при сбое сети Telegram
  local text="$1"
  [[ -n "${ALERT_TG_BOT_TOKEN:-}" && -n "${ALERT_TG_CHAT_ID:-}" ]] || {
    log "ПРЕДУПРЕЖДЕНИЕ: ALERT_TG_BOT_TOKEN/ALERT_TG_CHAT_ID не заданы — алерт не отправлен: $text"
    return 0
  }
  curl -fsS --max-time 10 -X POST \
    "https://api.telegram.org/bot${ALERT_TG_BOT_TOKEN}/sendMessage" \
    -d chat_id="$ALERT_TG_CHAT_ID" \
    -d text="$text" >/dev/null 2>&1 || log "ПРЕДУПРЕЖДЕНИЕ: Telegram API недоступен, алерт не доставлен"
}

# --- Проверка health -----------------------------------------------------------
HTTP_CODE="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "$HEALTH_URL" 2>/dev/null || echo "000")"

if [[ "$HTTP_CODE" == "200" ]]; then
  # сервис жив: если был простой — сообщаем о восстановлении
  if [[ -f "$STATE_FILE" ]]; then
    FAILED="$(cat "$STATE_FILE" 2>/dev/null || echo 0)"
    if (( FAILED >= ALERT_THRESHOLD )); then
      log "Сервис восстановился после $FAILED неудачных проверок"
      send_tg "[AIWS] ${HOSTNAME_TAG}: сервис восстановился (${HEALTH_URL}), простой ${FAILED} проверок"
    fi
    rm -f "$STATE_FILE"
  fi
  log "OK: $HEALTH_URL → 200"
  exit 0
fi

# --- Сервис не отвечает: считаем подряд и алертим один раз -----------------------
mkdir -p "$STATE_DIR"
FAILED=$(( $(cat "$STATE_FILE" 2>/dev/null || echo 0) + 1 ))
echo "$FAILED" > "$STATE_FILE"
log "FAIL: $HEALTH_URL → HTTP $HTTP_CODE (неудач подряд: $FAILED/$ALERT_THRESHOLD)"

if (( FAILED >= ALERT_THRESHOLD )); then
  # алерт один на период простоя: либо state-файл уже «горел» с >=threshold и
  # мы не перезаписываем текст, отправленный при достижении порога — для простоты
  # шлём алерт ровно при FAILED == ALERT_THRESHOLD
  if (( FAILED == ALERT_THRESHOLD )); then
    send_tg "[AIWS] ${HOSTNAME_TAG}: СЕРВИС НЕДОСТУПЕН — ${HEALTH_URL} → HTTP ${HTTP_CODE}, ${FAILED} неудачных проверок подряд. Проверьте: docker compose -f docker-compose.prod.yml ps && docker compose -f docker-compose.prod.yml logs --tail=50 app"
  fi
  exit 1
fi
exit 0
