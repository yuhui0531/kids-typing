# 系统管理后台

## 本地验收

在 worktree 根目录使用 Node 24。浏览器地址为 `http://localhost:5174/admin/`。

```sh
export PATH=/Users/ronny/.nvm/versions/node/v24.22.0/bin:$PATH
export DATA_DIR="$(mktemp -d)"
node scripts/seed.mjs "$DATA_DIR/kids-typing.db" 50 5000
ADMIN_USER=root ADMIN_INITIAL_PASSWORD=initial-pass-1 npm run server
```

当前冻结的 Vite 字符串代理会改写 Host，与浏览器发来的 Origin 端口不一致。主控需在根目录的 `vite.admin.config.ts` 将现有 `/api` 代理改为对象并设置 `changeOrigin: false`，才能从 5174 端口登录。

另开终端运行 `npm run dev:admin`。在全新的临时库上，`ADMIN_E2E=1 npx playwright test -c admin/playwright.config.ts` 会执行首次改密，创建家庭并验证禁用、启用、重置和删除，截图写到 Playwright 测试输出目录。下次从新的临时库开始。

## 50 万条记录的测量

Apple M2 Max、32 GiB 内存、macOS arm64、Node 24.22.0、SQLite WAL。一次事务写入 5,000 个家庭、14,997 个成员和 500,000 条记录，用时 17.96 秒。

在同一服务进程运行原始请求处理器，用进程管道传递请求，覆盖会话、SQL 和 JSON 响应。Dashboard 查询近 7 天。每次 Dashboard 发出约 10 毫秒后，再提交一条有效加练到 `/api/sync`，检查响应已接受记录。延迟从驱动程序发出各自请求时起算，包含排队时间。

| 场景 | 样本数 | Dashboard p95 | 同期上传 p95 |
| --- | ---: | ---: | ---: |
| 新进程、新 SQLite 连接的首次查询 | 20 | 4,648 ms | 4,641 ms |
| 同一进程预热后重复查询 | 20 | 4,391 ms | 4,381 ms |

新进程等待就绪的 p95 为 90 ms，单独计时。测量保留操作系统文件缓存，未经过 HTTP 网络。进程 RSS 采样峰值为 161 MiB。热态已超过 500 ms 目标，容器限额仍需在目标环境复测。

**优化后（主控，2026-11-30，同一台机器、同样 5000 家庭 / 50 万条，近 7 天）**：加覆盖索引 `records_stats`，统计查询用 `NOT IN` 排除不在集合里的家庭（不再逐行 JOIN），再加 60 秒结果缓存。首次请求约 **1.05–1.2 秒**（原来 4.6–6.6 秒），60 秒内重复请求接近 0。最慢的两项是"累计练习"（扫全部历史）和月活（扫整月），要压到 500 ms 以下需要加按天的汇总表。
