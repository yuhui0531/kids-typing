#!/bin/sh
# 部署家庭平台（需要 Docker）。用法：deploy/deploy.sh root@1.2.3.4 kids.example.com [旧同步服务的 IP]
# 给了旧 IP 时，旧 GitHub Pages 站还能通过 https://<IP>/v1 同步（迁移窗口内）。
# 本机先构建：孩子端（BASE=/）、管理后台、服务端单文件。服务器目录：/opt/kids-typing/{site,admin,app,data,caddy,backups}
# 旧同步服务的数据目录 /opt/kids-typing-sync/data 挂成 /legacy，迁移窗口内 /v1 继续可用。
# 注意：会停掉旧的 kt-sync / kt-caddy 容器（80/443 端口要让出来）。上线前先在服务器上手工备份旧数据。
set -eu
TARGET=${1:?ssh 目标，如 root@1.2.3.4}
SITE=${2:?网站域名}
LEGACY_HOST=${3:-}
DIR=/opt/kids-typing
LEGACY=/opt/kids-typing-sync/data
NODE_IMAGE=node:24.22.0-alpine
cd "$(dirname "$0")/.."

BASE=/ npm run build
npm run build:admin
npm run build:server

ssh "$TARGET" "mkdir -p $DIR/site $DIR/admin $DIR/app $DIR/data $DIR/caddy $DIR/backups"
# 先传到临时目录再整体替换，避免传一半时页面引用到不存在的文件
ssh "$TARGET" "rm -rf $DIR/site.new $DIR/admin.new && mkdir -p $DIR/site.new $DIR/admin.new"
scp -qr dist/. "$TARGET:$DIR/site.new/"
scp -qr dist-admin/. "$TARGET:$DIR/admin.new/"
# 没给旧 IP：去掉 Caddyfile 里旧接口的站点块
CADDY=$(mktemp)
if [ -n "$LEGACY_HOST" ]; then cp deploy/Caddyfile "$CADDY"
else sed -e '/# legacy-begin/,/# legacy-end/d' -e '/# legacy$/d' deploy/Caddyfile > "$CADDY"; fi
scp -q dist-server/server.mjs deploy/backup.mjs "$TARGET:$DIR/app/"
scp -q "$CADDY" "$TARGET:$DIR/app/Caddyfile"
rm -f "$CADDY"
ssh "$TARGET" sh -s <<REMOTE
set -eu
rm -rf $DIR/site.old $DIR/admin.old
mv $DIR/site $DIR/site.old && mv $DIR/site.new $DIR/site
mv $DIR/admin $DIR/admin.old && mv $DIR/admin.new $DIR/admin
docker network inspect kt >/dev/null 2>&1 || docker network create kt >/dev/null
docker rm -f kt-app kt-web kt-sync kt-caddy >/dev/null 2>&1 || true
# 管理员账号只在第一次启动时创建：把 ADMIN_USER / ADMIN_INITIAL_PASSWORD 写在 $DIR/app/admin.env（不进仓库）
ENVFILE=""
[ -f $DIR/app/admin.env ] && ENVFILE="--env-file $DIR/app/admin.env"
docker run -d --name kt-app --network kt --network-alias app --restart unless-stopped \
  -v $DIR/app:/app:ro -v $DIR/data:/data -v $LEGACY:/legacy -v $DIR/backups:/backups \
  -e DATA_DIR=/data -e LEGACY_SYNC_DIR=/legacy \$ENVFILE \
  --memory 384m $NODE_IMAGE node /app/server.mjs >/dev/null
docker run -d --name kt-web --network kt --restart unless-stopped \
  -p 80:80 -p 443:443 -e SITE_HOST=$SITE -e LEGACY_HOST=$LEGACY_HOST \
  -v $DIR/app/Caddyfile:/etc/caddy/Caddyfile:ro -v $DIR/site:/srv/site:ro -v $DIR/admin:/srv/admin:ro \
  -v $DIR/caddy:/data --memory 128m caddy:2.10-alpine >/dev/null
# 每天 3:30 一致性备份，保留 14 天
cat > /etc/cron.d/kids-typing <<'CRON'
30 3 * * * root docker exec kt-app node /app/backup.mjs /data/kids-typing.db /backups >/dev/null
CRON
rm -f /etc/cron.d/kids-typing-sync
echo deployed
REMOTE
