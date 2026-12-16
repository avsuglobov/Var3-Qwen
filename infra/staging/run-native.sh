#!/usr/bin/env bash
# W-0.1.2: нативная альтернатива Docker-staging для сред без Docker.
# Разворачивает изолированный кластер PostgreSQL 16 или 17 (Zonky-бинарники,
# без root) в отдельном каталоге. Каждое invocation создаёт ОДИН контур
# (16 или 17) — как и compose-файл, не трогает production.
#
# Использование:
#   ./run-native.sh 16            # поднять staging PG16 (порт 54316)
#   ./run-native.sh 17            # поднять staging PG17 (порт 54317)
#   ./run-native.sh 16 stop       # остановить контур
#
# Каталоги: $W01_NATIVE_ROOT/<ver>/bin (бинарники), $W01_NATIVE_ROOT/<ver>/data.
# Подключение: postgresql://postgres@127.0.0.1:<порт>/postgres (trust, только loopback).
set -euo pipefail
VER="${1:-}"
MODE="${2:-start}"
ROOT="${W01_NATIVE_ROOT:-/tmp/w01-native}"
V16="${W01_NATIVE_PG16_VERSION:-16.16.0}"
V17="${W01_NATIVE_PG17_VERSION:-17.12.0}"
M=https://repo1.maven.org/maven2/io/zonky/test/postgres/embedded-postgres-binaries-linux-amd64
case "$VER" in 16) FULL="$V16"; PORT=54316;; 17) FULL="$V17"; PORT=54317;; *) echo "использование: $0 <16|17> [stop]"; exit 2;; esac

DATA="$ROOT/$VER/data"
BIN="$ROOT/$VER/bin"
SOCK="$ROOT/$VER/sock"
mkdir -p "$ROOT"

if [[ "$MODE" == "stop" ]]; then
  "$BIN/pg_ctl" -D "$DATA" stop -m fast -w && echo "staging PG$VER остановлен" || echo "staging PG$VER не запущен"
  exit 0
fi

if [[ ! -x "$BIN/pg_ctl" ]]; then
  echo "== Скачивание PostgreSQL $FULL (Zonky, без root) =="
  mkdir -p "$BIN" "$ROOT/dl"
  curl -sSfL -o "$ROOT/dl/pg-$FULL.jar" "$M/$FULL/embedded-postgres-binaries-linux-amd64-$FULL.jar"
  python3 - "$ROOT/dl/pg-$FULL.jar" "$ROOT/dl/x$VER" <<'PY'
import zipfile, sys, os
zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])
PY
  tar -xJf "$ROOT/dl/x$VER/postgres-linux-x86_64.txz" -C "$BIN"
  chmod +x "$BIN/bin/"* 2>/dev/null || true
fi

if [[ ! -f "$DATA/PG_VERSION" ]]; then
  mkdir -p "$DATA" "$SOCK"
  "$BIN/bin/initdb" -D "$DATA" -U postgres --auth=trust --no-locale \
    --encoding=UTF8 --data-checksums >/dev/null
  cat >> "$DATA/postgresql.conf" <<CONF
listen_addresses = '127.0.0.1'
port = $PORT
unix_socket_directories = '$SOCK'
CONF
  echo "staging PG$VER: кластер создан в $DATA (checksums on)"
fi

if "$BIN/bin/pg_ctl" -D "$DATA" status >/dev/null 2>&1; then
  echo "staging PG$VER уже запущен (порт $PORT)"
else
  "$BIN/bin/pg_ctl" -D "$DATA" -l "$ROOT/pg$VER-log.txt" \
    -o "-c listen_addresses='127.0.0.1' -p $PORT -c unix_socket_directories='$SOCK'" start >/dev/null
  echo "staging PG$VER запущен (порт $PORT)"
fi
"$BIN/bin/pg_isready" -h "$SOCK" -p "$PORT" && echo "OK: postgresql://postgres@127.0.0.1:$PORT/postgres"
