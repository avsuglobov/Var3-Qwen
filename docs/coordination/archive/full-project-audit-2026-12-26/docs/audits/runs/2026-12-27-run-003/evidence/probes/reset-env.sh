#!/usr/bin/env bash
# RUN-003: сброс тестовой БД + рестарт сервера аудита на PostgreSQL
set -e
pkill -f "next-server" 2>/dev/null || true
sleep 2
cd /home/z/my-project/Var3-Qwen/web
node -e "
const { Client } = require('pg');
(async () => {
  const c = new Client({ host:'127.0.0.1', port:5510, user:'auditpg', database:'postgres' });
  await c.connect();
  await c.query('DROP DATABASE IF EXISTS aiws_app');
  await c.query('CREATE DATABASE aiws_app OWNER aiws_audit');
  console.log('DB_RESET_OK');
  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
"
rm -rf /tmp/aiws-pg-run003
AIWS_TAC_KEYRING_PATH=/tmp/tac-keyring.json AIWS_TAC_ENV=dev AIWS_ALLOW_OPEN_MODE=1 AIWS_DEBUG=1 \
AIWS_REQUIRE_SETUP_CODE=0 AIWS_MASTER_KEY=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa \
AIWS_DB_DRIVER=postgres DATABASE_URL=postgresql://aiws_audit:Var3Audit2026run003@127.0.0.1:5510/aiws_app \
AIWS_DATA_DIR=/tmp/aiws-pg-run003 NEXT_TELEMETRY_DISABLED=1 \
setsid nohup node node_modules/next/dist/bin/next start -p 3211 > /tmp/server-run003.log 2>&1 < /dev/null &
sleep 14
curl -s -o /dev/null -w "HEALTH_STATUS: %{http_code}\n" http://127.0.0.1:3211/api/health
