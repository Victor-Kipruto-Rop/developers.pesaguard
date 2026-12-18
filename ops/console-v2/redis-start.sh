#!/bin/sh
set -eu
umask 077
key=$(cat /run/secrets/queue_password)
case "$key" in ''|*[!0-9a-f]*) exit 1 ;; esac
test "${#key}" -eq 64
{
  printf '%s\n' 'bind 0.0.0.0' 'protected-mode yes' 'port 6379' 'save ""' 'appendonly no'
  printf 'requirepass %s\n' "$key"
} >/tmp/v2-redis.conf
unset key
exec redis-server /tmp/v2-redis.conf
