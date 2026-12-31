#!/bin/sh
# 部署接口服务器（需要 Docker）。by AI.Coding
# 用法：deploy/deploy.sh <SSH 目标> <公开主机> [异机挂载目录 | --local-replica]
# 孩子端照旧由 GitHub Pages 发布（push 到 main 自动部署），这里只部署接口和管理后台。
# 服务器目录沿用 /opt/kids-typing-sync：
#   db/      新的 SQLite 库
#   releases/ 分版本保存服务、后台静态文件和运维命令
#   backups/ 每天的备份，保留 14 天
#   journal/ 独立于数据库卷的删除日志和水位
set -eu
TARGET=${1:?ssh 目标，如 root@8.137.110.203}
HOST=${2:?对外的 IP 或域名}
case "$HOST" in
  *[!a-zA-Z0-9.-]*) echo '公开主机须为 IPv4 地址或域名' >&2; exit 1 ;;
esac
DIR=/opt/kids-typing-sync
MODE=offsite
REPLICA_DIR=${3:-${KIDS_TYPING_REPLICA_DIR:-}}
if [ "${3:-}" = --local-replica ]; then
  MODE=local
  REPLICA_DIR=$DIR/journal-local-replica
fi
case "$REPLICA_DIR" in
  *[!a-zA-Z0-9_./-]*) echo '副本目录包含不允许的字符' >&2; exit 1 ;;
esac
# 不用 alpine：CentOS 7（内核 3.10）+ Docker 默认 seccomp 下，alpine 版 node:sqlite 打开库就报 disk I/O error
NODE_IMAGE=node:24.22.0-slim
CADDY_IMAGE=caddy:2.10-alpine
cd "$(dirname "$0")/.."

# 两个远端阶段写共享目录前都使用同一把锁；构建和复制只处理独立的发布目录。
release_guard_script() {
  cat <<'GUARD'
release_fail() { echo "$1" >&2; exit 1; }
lock_release() {
  (umask 077; mkdir -p "$1")
  exec 9>"$1/.deploy.lock"
  flock -n 9 || release_fail '已有家庭打字部署正在执行，稍后重试'
}
release_baseline() {
  instances=$(docker ps -a --no-trunc --format '{{.Names}} {{.ID}}') ||
    release_fail '未能核对现役打字容器，停止部署'
  printf '%s\n' "$instances" | awk '
    $1 == "kt-sync" { sync = $2 }
    $1 == "kt-front" { front = $2 }
    END { printf "%s,%s\n", (sync ? sync : "-"), (front ? front : "-") }
  '
}
verify_baseline() {
  current=$(release_baseline) || exit 1
  [ "$current" = "$1" ] || release_fail '构建期间打字容器已切换，请按新基线重新发布'
}
check_edge() {
  edge=$(docker inspect --type container --format \
    '{{.State.Running}}|{{index .Config.Labels "io.pine.family-edge"}}|{{with index .NetworkSettings.Networks "kt-sync"}}{{.NetworkID}}{{end}}' family-edge) ||
    release_fail '未能核对公网网关 family-edge，停止部署'
  case "$edge" in
    'true|v1|'?*) ;;
    *) release_fail '公网网关 family-edge 须运行并连接 kt-sync，标签 io.pine.family-edge=v1' ;;
  esac
  legacy=$(docker ps --filter 'name=^/kt-caddy$' --format '{{.Names}}') ||
    release_fail '未能核对旧公网入口，停止部署'
  [ -z "$legacy" ] || release_fail '旧公网入口 kt-caddy 仍在运行，请先完成网关迁移'
}
GUARD
}
RELEASE_GUARD=$(release_guard_script)

# 构建前、切换前共用真实挂载检查。不把 inspect 或 Docker 守护进程失败当成首次安装。
mount_check_script() {
  cat <<'CHECK'
dir=$1
mode=$2
replica=$3
local_replica=$dir/journal-local-replica
fail() { echo "$1" >&2; exit 1; }
sync_mount() {
  docker inspect --format "{{range .Mounts}}{{if eq .Destination \"$1\"}}{{.Source}}{{end}}{{end}}" kt-sync
}
expect_live=
active_replica=
containers=$(docker ps -a --format '{{.Names}}')
if printf '%s\n' "$containers" | grep -qx kt-sync; then
  active_data=$(sync_mount /data)
  active_primary=$(sync_mount /journal)
  active_replica=$(sync_mount /journal-replica)
  [ "$active_data" = "$dir/db" ] || fail '现役家庭库挂载与部署目录不符，请核对数据卷后再部署'
  [ -z "$active_primary" ] || [ "$active_primary" = "$dir/journal" ] ||
    fail '现役主删除日志挂载与部署目录不符，停止部署'
  [ -z "$active_replica" ] || [ -n "$active_primary" ] || fail '现役副本没有对应的主删除日志挂载'
  expect_live=live
fi

if [ "$mode" = local ]; then
  [ -z "$active_replica" ] || [ "$active_replica" = "$local_replica" ] ||
    fail '已有独立副本挂载，不能切换到同机副本'
  # 路径固定且只允许显式选择。上次部署使用异机副本时不会自动降级。
  [ ! -L "$local_replica" ] || fail '同机副本目录不能是符号链接'
  (umask 077; mkdir -p "$local_replica")
else
  replica=${replica:-${active_replica:-/mnt/kids-typing-disaster}}
  case "$replica" in
    *[!a-zA-Z0-9_./-]*) fail '副本目录包含不允许的字符' ;;
    /|[!/]*) fail '请使用专用的异机灾备绝对路径' ;;
  esac
  [ "$replica" != "$local_replica" ] || fail '同机副本必须通过 --local-replica 显式启用'
  [ -z "$active_replica" ] || [ "$active_replica" = "$replica" ] ||
    fail '现役删除日志副本挂载与本次指定目录不符，停止部署'
  mountpoint -q "$replica" || fail '异机灾备目录未挂载，停止部署'
fi

[ -w "$replica" ] || fail '副本目录不可写'
# 验证早期显式选中的空目录及实际被挂入容器的目录都彼此独立。
mkdir -p "$dir/app" "$dir/db" "$dir/journal" "$dir/backups"
resolved_replica=$(readlink -f "$replica")
[ "$resolved_replica" != / ] || fail '请使用专用的异机灾备绝对路径'
# 首次异机部署没有同机目录；只有现存目录才能与异机路径指向同一位置。
if [ "$mode" = offsite ] && [ -e "$local_replica" ]; then
  resolved_local=$(readlink -f "$local_replica")
  [ "$resolved_replica" != "$resolved_local" ] || fail '同机副本必须通过 --local-replica 显式启用'
fi
[ ! -L "$replica/backups" ] || fail '镜像备份目录不能是符号链接'
(umask 077; mkdir -p "$replica/backups")
for primary in "$dir/db" "$dir/journal" "$dir/backups"; do
  primary_id=$(stat -c '%d:%i' "$primary")
  for copy in "$replica" "$replica/backups"; do
    copy_id=$(stat -c '%d:%i' "$copy")
    [ "$primary_id" != "$copy_id" ] ||
      fail '待使用的副本与主数据目录指向同一位置'
    if [ "$mode" = offsite ]; then
      [ "${primary_id%%:*}" != "${copy_id%%:*}" ] ||
        fail '异机副本与主数据位于同一文件系统'
    fi
  done
done
CHECK
}
CHECK_MOUNTS=$(mount_check_script)

PREFLIGHT=$(ssh "$TARGET" "sh -s -- '$DIR' '$MODE' '$REPLICA_DIR'" <<REMOTE
set -eu
$RELEASE_GUARD
check_edge
lock_release '$DIR'
command -v systemd-run >/dev/null && command -v systemctl >/dev/null ||
  release_fail '服务器须支持 systemd 独立切换单元，停止部署'
$CHECK_MOUNTS
# 已有镜像可以离线升级，缺少时才在停机前拉取。
docker image inspect '$NODE_IMAGE' >/dev/null 2>&1 || docker pull '$NODE_IMAGE' >/dev/null
docker image inspect '$CADDY_IMAGE' >/dev/null 2>&1 || docker pull '$CADDY_IMAGE' >/dev/null
baseline=\$(release_baseline)
printf '%s|%s\n' "\$replica" "\$baseline"
REMOTE
)
REPLICA_DIR=${PREFLIGHT%%|*}
BASELINE=${PREFLIGHT#*|}
case "$BASELINE" in
  *[!a-f0-9,-]*) echo '打字容器基线格式不符，停止部署' >&2; exit 1 ;;
  *,*) ;;
  *) echo '未能读取打字容器基线，停止部署' >&2; exit 1 ;;
esac

# 同机上的其他发布可独立构建，不共享会被覆盖的文件。
BUILD=$(mktemp -d "${TMPDIR:-/tmp}/kids-typing-release.XXXXXX")
trap 'rm -rf -- "$BUILD"' EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
npm run build:admin -- --outDir "$BUILD/admin"
npm run build:server -- --outDir "$BUILD/server"

# 每次部署使用独立产物目录，保留上次的容器和产物用于人工核对回退。
RELEASE=$(node -e 'const {createHash,randomUUID}=require("node:crypto"); const {readFileSync}=require("node:fs"); console.log(createHash("sha256").update(readFileSync(process.argv[1])).digest("hex").slice(0,12)+"-"+randomUUID());' "$BUILD/server/server.mjs")
ARTIFACTS=$DIR/releases/$RELEASE
ssh "$TARGET" "set -eu; mkdir -p '$DIR/releases'; mkdir '$ARTIFACTS'; mkdir '$ARTIFACTS/admin'"
scp -qr "$BUILD/admin/." "$TARGET:$ARTIFACTS/admin/"
scp -q "$BUILD/server/server.mjs" deploy/backup.mjs deploy/deletion-journal.mjs deploy/sqlite-meta.mjs deploy/probe.mjs deploy/Caddyfile "$TARGET:$ARTIFACTS/"
# 上传完整脚本后交由 systemd 独立执行。连接中断时不重复提交切换。
cat > "$BUILD/activate.sh" <<REMOTE
set -eu
umask 077
exec >'$ARTIFACTS/activate.log' 2>&1
CRON_TEMP=
finish_release() {
  result=\$?
  trap - 0
  if [ -n "\$CRON_TEMP" ]; then rm -f "\$CRON_TEMP" || :; fi
  printf '%s\n' "\$result" >'$ARTIFACTS/activate.result.tmp'
  mv '$ARTIFACTS/activate.result.tmp' '$ARTIFACTS/activate.result'
  exit "\$result"
}
trap finish_release 0
trap 'exit 143' TERM
trap 'exit 130' INT
$RELEASE_GUARD
lock_release '$DIR'
verify_baseline '$BASELINE'
printf '切换基线（kt-sync,kt-front） %s\n' '$BASELINE'
check_edge
# 临近切换再检查挂载，构建期间掉线时仍保留原服务。
$CHECK_MOUNTS
docker run --rm --network none \
  --mount type=bind,source=$ARTIFACTS/Caddyfile,target=/etc/caddy/Caddyfile,readonly \
  --mount type=bind,source=$ARTIFACTS/admin,target=/srv/admin,readonly \
  $CADDY_IMAGE caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker run --rm --network none --mount type=bind,source=$ARTIFACTS,target=/app,readonly \
  --mount type=bind,source=$DIR/db,target=/data --mount type=bind,source=$DIR/journal,target=/journal,readonly \
  --mount type=bind,source=$REPLICA_DIR,target=/journal-replica,readonly \
  $NODE_IMAGE node /app/backup.mjs preflight /data/kids-typing.db /journal/tombstones.log /journal-replica/tombstones.log \$expect_live
# 旧服务仍运行时先保存独立命名的恢复点。每日备份不会覆盖或清理这些目录。
old_backup=/backups/predeploy/$RELEASE
replica_backup=/journal-replica/backups/predeploy/$RELEASE
(umask 077; mkdir -p '$DIR/backups/predeploy' '$REPLICA_DIR/backups/predeploy';
  mkdir '$DIR/backups/predeploy/$RELEASE' '$REPLICA_DIR/backups/predeploy/$RELEASE')
if [ -f '$DIR/db/kids-typing.db' ] || [ -n "\$expect_live" ]; then
  docker run --rm --network none --mount type=bind,source=$ARTIFACTS,target=/app,readonly \
    --mount type=bind,source=$DIR/db,target=/data --mount type=bind,source=$DIR/journal,target=/journal,readonly \
    --mount type=bind,source=$REPLICA_DIR,target=/journal-replica --mount type=bind,source=$DIR/backups,target=/backups \
    $NODE_IMAGE node /app/backup.mjs preupgrade /data/kids-typing.db "\$old_backup" \
    /journal/tombstones.log /journal-replica/tombstones.log "\$replica_backup"
  echo '升级前的备份已保存至 $DIR/backups/predeploy/$RELEASE 及副本目录'
fi
# 备份期间如变更挂载，原服务仍未停止。副本中本次唯一的发布目录也用于限制容器直启。
$CHECK_MOUNTS
[ -d '$REPLICA_DIR/backups/predeploy/$RELEASE' ] || fail '副本挂载已改变，停止部署'
check_edge
verify_baseline '$BASELINE'
echo '上一版容器如存在，将保留为 kt-sync-before-$RELEASE 和 kt-front-before-$RELEASE'
for service in kt-front kt-sync; do
  if printf '%s\n' "\$containers" | grep -qx "\$service"; then
    docker stop "\$service" >/dev/null
    docker rename "\$service" "\$service-before-$RELEASE"
  fi
done
# 管理员账号只在第一次启动时创建：把 ADMIN_USER / ADMIN_INITIAL_PASSWORD 写在 $DIR/app/admin.env（不进仓库）
ENVFILE=""
[ -f $DIR/app/admin.env ] && ENVFILE="--env-file $DIR/app/admin.env"
docker run -d --name kt-sync --network kt-sync --network-alias sync --restart unless-stopped \
  --mount type=bind,source=$ARTIFACTS,target=/app,readonly --mount type=bind,source=$DIR/db,target=/data \
  --mount type=bind,source=$DIR/backups,target=/backups --mount type=bind,source=$DIR/journal,target=/journal \
  --mount type=bind,source=$REPLICA_DIR,target=/journal-replica \
  -e DATA_DIR=/data -e DELETION_JOURNAL=/journal/tombstones.log \
  -e DELETION_JOURNAL_REPLICA=/journal-replica/tombstones.log -e DEPLOY_RELEASE=$RELEASE \$ENVFILE \
  --memory 384m $NODE_IMAGE sh -ec 'test -d "\$1"; exec node /app/server.mjs' sh "\$replica_backup" >/dev/null
# 验证新容器的库和删除日志后，才把新实例接入公网。
i=0
until docker exec kt-sync node /app/probe.mjs http://127.0.0.1:8787 '' '$RELEASE'; do
  i=\$((i + 1))
  [ "\$i" -lt 10 ] || exit 1
  sleep 2
done
docker exec kt-sync node /app/backup.mjs verify /journal/tombstones.log /journal-replica/tombstones.log
docker exec kt-sync node --input-type=module -e "import { DatabaseSync } from 'node:sqlite'; const db = new DatabaseSync('/data/kids-typing.db'); db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE; UPDATE metrics_revision SET revision=revision+1; ROLLBACK'); db.close();"
# 公网入口启用前完成定时任务切换与首份备份，外部证书或探针故障不能阻断每日备份。
CRON_FILE=/etc/cron.d/kids-typing-sync
CRON_TEMP=\$(mktemp "\$CRON_FILE.tmp.XXXXXX")
cat > "\$CRON_TEMP" <<'CRON'
30 3 * * * root docker exec kt-sync node /app/backup.mjs backup /data/kids-typing.db /backups /journal/tombstones.log /journal-replica/tombstones.log /journal-replica/backups >/dev/null
CRON
mv "\$CRON_TEMP" "\$CRON_FILE"
# 新库首次快照与每日备份隔离，升级不覆盖当天旧快照，也不触发日常过期清理。
(umask 077; mkdir '$DIR/backups/predeploy/$RELEASE/activated' '$REPLICA_DIR/backups/predeploy/$RELEASE/activated')
docker exec kt-sync node /app/backup.mjs backup /data/kids-typing.db "\$old_backup/activated" /journal/tombstones.log /journal-replica/tombstones.log "\$replica_backup/activated"
docker run -d --name kt-front --network kt-sync --restart unless-stopped \
  --mount type=bind,source=$ARTIFACTS/Caddyfile,target=/etc/caddy/Caddyfile,readonly \
  --mount type=bind,source=$ARTIFACTS/admin,target=/srv/admin,readonly \
  --memory 128m $CADDY_IMAGE >/dev/null
docker logs kt-sync 2>&1 | tail -5
REMOTE
scp -q "$BUILD/activate.sh" "$TARGET:$ARTIFACTS/activate.sh"
UNIT=kids-typing-deploy-$RELEASE
printf '远端切换单元 %s，日志 %s/activate.log\n' "$UNIT" "$ARTIFACTS"
if ! ssh "$TARGET" "systemd-run --unit='$UNIT' /bin/sh '$ARTIFACTS/activate.sh' '$DIR' '$MODE' '$REPLICA_DIR'"; then
  echo '未能确认远端切换提交结果，正在读取已记录的状态。' >&2
fi
show_release_log() {
  ssh "$TARGET" "cat '$ARTIFACTS/activate.log'" ||
    printf '请在服务器核对 %s/activate.log\n' "$ARTIFACTS" >&2
}
lost=0
while :; do
  if state=$(ssh "$TARGET" "if [ -f '$ARTIFACTS/activate.result' ]; then
      cat '$ARTIFACTS/activate.result'
    else
      active=\$(systemctl show --property=ActiveState '$UNIT' 2>/dev/null || :)
      if [ -f '$ARTIFACTS/activate.result' ]; then cat '$ARTIFACTS/activate.result'
      else printf '%s\n' \"\$active\"; fi
    fi"); then
    lost=0
    case "$state" in
      0) show_release_log; break ;;
      ActiveState=active|ActiveState=activating|ActiveState=deactivating|ActiveState=reloading) ;;
      [0-9]|[0-9][0-9]|[0-9][0-9][0-9])
        show_release_log >&2
        printf '远端切换失败（退出状态 %s），请核对 %s。\n' "$state" "$UNIT" >&2
        exit 1 ;;
      *)
        show_release_log >&2
        printf '远端切换状态待核对，请检查 %s 和 %s/activate.result。\n' "$UNIT" "$ARTIFACTS" >&2
        exit 1 ;;
    esac
  else
    lost=$((lost + 1))
    if [ "$lost" -ge 6 ]; then
      printf 'SSH 中断，远端切换可能仍在运行。请在服务器核对 %s 和 %s/activate.result。\n' "$UNIT" "$ARTIFACTS" >&2
      exit 1
    fi
  fi
  sleep 2
done

# 从公网验证 Caddy、两个鉴权入口、后台静态入口及所有构建分片。
node deploy/probe.mjs "https://$HOST" "$BUILD/admin" "$RELEASE"
echo "deployed $RELEASE"
