# 家庭平台部署清单

孩子端：`https://yuhui0531.github.io/kids-typing/`（GitHub Pages，push 到 main 自动发布）
接口和管理后台：`https://8.137.110.203`（`/api` 家庭接口、`/v1` 旧同步接口、`/admin/` 管理后台）

## 服务器现状（2026-11-30 只读检查）

- 在跑的容器：`kt-caddy`（caddy:2.10-alpine）、`kt-sync`（node:22-alpine，旧同步服务）。
- `/opt/kids-typing-sync/data`：旧同步数据 7 个文件，112K。每天 3:30 自动打包到 `backups/`。
- 磁盘剩 11G，内存 1.7G（新服务限 384M）。
- 配了国内镜像加速，`node:24.22.0-slim` 能拉到（alpine 版在这台 CentOS 7 上打不开 SQLite，见下）。

## 部署前（你来做）

1. 本机默认 Node 是 24（`node -v` → v24.22.0）。✅ 已完成。
2. 手工备份旧数据：

   ```bash
   ssh root@8.137.110.203 'tar czf /root/kids-typing-sync-before-family.tgz -C /opt/kids-typing-sync data app'
   ```

3. 在服务器上写管理员初始账号（密码自己定，至少 10 位；第一次登录后台会强制改密码）：

   ```bash
   ssh root@8.137.110.203 'umask 077; printf "ADMIN_USER=admin\nADMIN_INITIAL_PASSWORD=<你定的临时密码>\n" > /opt/kids-typing-sync/app/admin.env'
   ```

## 部署（我来执行，需要你说"开始部署"）

```bash
deploy/deploy.sh root@8.137.110.203 8.137.110.203
```

脚本做的事，按顺序：

1. 本机构建管理后台和服务端。
2. 服务器上先拉新镜像（拉不到就停下，旧服务不受影响），把旧 `Caddyfile` 存成 `Caddyfile.old`。
3. 上传后台静态文件、`server.mjs`、`backup.mjs`、新 `Caddyfile`。旧的 `sync.mjs` 留着不删。
4. 停掉旧的 `kt-sync`、`kt-caddy`，用新配置重新启动：
   - 新库放在 `db/`；
   - 旧数据 `data/` 挂进去，`/v1` 继续可用。

   **中断大约 5–10 秒**（Caddy 重新申请 IP 证书可能多几秒）。
5. 换成新的定时备份：SQLite 一份，旧数据打包一份，都保留 14 天。
6. 健康检查，打印接口日志。

## 部署后检查（我来做）

- `https://8.137.110.203/api/health` 返回 `{"ok":true}`。
- 旧同步还能用：现有设备在家长区点「立即同步」正常。
- `https://8.137.110.203/admin/` 能打开，用 `admin.env` 里的账号登录，被要求改密码。改完后把 `admin.env` 删掉。
- 从 github.io 跨站调用：本机先用正式接口地址构建一次孩子端，注册一个测试家庭走一遍，之后在后台删掉它。

## 然后发布孩子端（需要你同意 push）

把 `family-platform` 合并到 `main` 再 push，GitHub Actions 自动发布。**一定要在接口部署成功之后**，否则新版孩子端点「登录家庭账户」会连不上（不登录的本机模式不受影响）。

## 2026-11-30 第一次部署失败记录

- 用 `node:24.22.0-alpine` 启动后，SQLite 一打开库就报 `disk I/O error`，容器反复重启。已按下面的回滚步骤恢复旧服务，中断约 3 分钟，旧数据没受影响。
- 原因：服务器是 CentOS 7（内核 3.10）+ Docker 24，Docker 默认的系统调用限制（seccomp）拦住了 alpine（musl）版 Node 用到的调用。放开限制或换成 Debian 版镜像都能正常工作。
- 处理：改用 `node:24.22.0-slim`，不放开安全限制。

## 回滚

接口服务出问题时，回到旧同步服务（旧数据一直没动过）：

```bash
ssh root@8.137.110.203 'set -e; D=/opt/kids-typing-sync
docker rm -f kt-sync kt-caddy
cp $D/app/Caddyfile.old $D/app/Caddyfile
docker run -d --name kt-sync --network kt-sync --network-alias sync --restart unless-stopped \
  -v $D/app:/app:ro -v $D/data:/data -e DATA_DIR=/data --memory 256m node:22-alpine node /app/sync.mjs
docker run -d --name kt-caddy --network kt-sync --restart unless-stopped -p 80:80 -p 443:443 -e SYNC_HOST=8.137.110.203 \
  -v $D/app/Caddyfile:/etc/caddy/Caddyfile:ro -v $D/caddy:/data --memory 128m caddy:2.10-alpine'
```

回滚后新家庭账户的数据还在 `db/` 里，只是暂时用不了；修好后重新部署就回来了。如果孩子端已经发布，回滚接口期间家庭账户功能连不上，本机模式和旧同步码照常可用。
