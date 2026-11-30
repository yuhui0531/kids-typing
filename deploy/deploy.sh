#!/bin/sh
# 部署接口服务器（需要 Docker）。用法：deploy/deploy.sh root@8.137.110.203 8.137.110.203
# 孩子端照旧由 GitHub Pages 发布（push 到 main 自动部署），这里只部署接口和管理后台。
# 服务器目录沿用 /opt/kids-typing-sync：
#   data/    旧同步服务的数据（JSON），挂成 /legacy，旧接口 /v1 继续用
#   db/      新的 SQLite 库
#   admin/   管理后台静态文件（https://<IP>/admin/）
#   backups/ 每天的备份，保留 14 天
# 上线前先在服务器上手工备份 data/。
set -eu
TARGET=${1:?ssh 目标，如 root@8.137.110.203}
HOST=${2:?对外的 IP 或域名}
DIR=/opt/kids-typing-sync
# 不用 alpine：CentOS 7（内核 3.10）+ Docker 默认 seccomp 下，alpine 版 node:sqlite 打开库就报 disk I/O error
NODE_IMAGE=node:24.22.0-slim
cd "$(dirname "$0")/.."

npm run build:admin
npm run build:server

# 先把新镜像拉好、旧 Caddyfile 留一份（回滚用），再动正在跑的服务
ssh "$TARGET" "set -e; docker pull -q $NODE_IMAGE >/dev/null; mkdir -p $DIR/app $DIR/data $DIR/db $DIR/caddy $DIR/backups; [ -f $DIR/app/Caddyfile.old ] || cp $DIR/app/Caddyfile $DIR/app/Caddyfile.old; rm -rf $DIR/admin.new; mkdir -p $DIR/admin.new"
scp -qr dist-admin/. "$TARGET:$DIR/admin.new/"
scp -q dist-server/server.mjs deploy/backup.mjs deploy/Caddyfile "$TARGET:$DIR/app/"
ssh "$TARGET" sh -s <<REMOTE
set -eu
rm -rf $DIR/admin.old
[ -d $DIR/admin ] && mv $DIR/admin $DIR/admin.old
mv $DIR/admin.new $DIR/admin
docker network inspect kt-sync >/dev/null 2>&1 || docker network create kt-sync >/dev/null
docker rm -f kt-sync kt-caddy >/dev/null 2>&1 || true
# 管理员账号只在第一次启动时创建：把 ADMIN_USER / ADMIN_INITIAL_PASSWORD 写在 $DIR/app/admin.env（不进仓库）
ENVFILE=""
[ -f $DIR/app/admin.env ] && ENVFILE="--env-file $DIR/app/admin.env"
docker run -d --name kt-sync --network kt-sync --network-alias sync --restart unless-stopped \
  -v $DIR/app:/app:ro -v $DIR/db:/data -v $DIR/data:/legacy -v $DIR/backups:/backups \
  -e DATA_DIR=/data -e LEGACY_SYNC_DIR=/legacy \$ENVFILE \
  --memory 384m $NODE_IMAGE node /app/server.mjs >/dev/null
docker run -d --name kt-caddy --network kt-sync --restart unless-stopped \
  -p 80:80 -p 443:443 -e SYNC_HOST=$HOST \
  -v $DIR/app/Caddyfile:/etc/caddy/Caddyfile:ro -v $DIR/admin:/srv/admin:ro -v $DIR/caddy:/data \
  --memory 128m caddy:2.10-alpine >/dev/null
# 每天 3:30：SQLite 一致性备份 + 旧数据打包，都保留 14 天
cat > /etc/cron.d/kids-typing-sync <<'CRON'
30 3 * * * root docker exec kt-sync node /app/backup.mjs /data/kids-typing.db /backups >/dev/null
35 3 * * * root tar czf $DIR/backups/data-\$(date +\%F).tgz -C $DIR data && find $DIR/backups -name 'data-*.tgz' -mtime +14 -delete
CRON
# 健康检查：接口起来了、旧数据目录能读
sleep 3
docker exec kt-sync node -e 'fetch("http://localhost:8787/api/health").then(r => r.text()).then(console.log)'
docker logs kt-sync 2>&1 | tail -5
echo deployed
REMOTE
