#!/bin/sh
# 部署云同步服务到服务器（需要 Docker）。用法：server/deploy.sh root@1.2.3.4 1.2.3.4
# 服务器上的目录：/opt/kids-typing-sync/{app,data,caddy,backups}
set -eu
TARGET=${1:?ssh 目标，如 root@1.2.3.4}
HOST=${2:?对外的 IP 或域名}
DIR=/opt/kids-typing-sync
cd "$(dirname "$0")"

ssh "$TARGET" "mkdir -p $DIR/app $DIR/data $DIR/caddy $DIR/backups"
scp -q sync.mjs Caddyfile "$TARGET:$DIR/app/"
ssh "$TARGET" sh -s <<REMOTE
set -eu
docker network inspect kt-sync >/dev/null 2>&1 || docker network create kt-sync >/dev/null
docker rm -f kt-sync kt-caddy >/dev/null 2>&1 || true
docker run -d --name kt-sync --network kt-sync --network-alias sync --restart unless-stopped \
  -v $DIR/app:/app:ro -v $DIR/data:/data -e DATA_DIR=/data \
  --memory 128m node:22-alpine node /app/sync.mjs >/dev/null
docker run -d --name kt-caddy --network kt-sync --restart unless-stopped \
  -p 80:80 -p 443:443 -e SYNC_HOST=$HOST \
  -v $DIR/app/Caddyfile:/etc/caddy/Caddyfile:ro -v $DIR/caddy:/data \
  --memory 128m caddy:2.10-alpine >/dev/null
# 每天 3:30 打包一份数据，保留 14 天
cat > /etc/cron.d/kids-typing-sync <<'CRON'
30 3 * * * root tar czf $DIR/backups/data-\$(date +\%F).tgz -C $DIR data && find $DIR/backups -name 'data-*.tgz' -mtime +14 -delete
CRON
echo deployed
REMOTE
